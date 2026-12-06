// Settlement: decide a market's outcome from public weather data and produce a
// fingerprint anyone can recompute.
//
// The fingerprint is sha256 over a canonical JSON of the source URL, the
// variable, and the dates and values only. The raw Open-Meteo response also
// carries `generationtime_ms`, which changes on every call, so hashing the raw
// bytes would never match twice.
//
// Works in Node and in the browser (uses Web Crypto `crypto.subtle`).

const { getTown, getType, WEEK_DAYS } = require("./towns.cjs");
const { archiveUrl, fetchJson } = require("./openmeteo.cjs");
const { weekValue, isYes } = require("./odds.cjs");
const { weekEnd, weekDates, settleAfter, marketId, parseMarketId } = require("./weeks.cjs");

const SCHEMA = "raincheck-settlement-v1";

function sourceUrl(townId, typeId, startDate) {
  return archiveUrl(getTown(townId), getType(typeId).variable, startDate, weekEnd(startDate));
}

// Fixed key order; numbers as JSON numbers. Same input → same string, in any JS engine.
function canonicalSnapshot({ url, variable, time, values }) {
  return JSON.stringify({ schema: SCHEMA, source: url, variable, time, values });
}

async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(text);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

// Pull the week's values out of an archive response and check they're complete.
function extractWeek(json, variable, startDate) {
  const want = weekDates(startDate);
  const time = json?.daily?.time;
  const values = json?.daily?.[variable];
  if (!Array.isArray(time) || !Array.isArray(values)) throw new Error(`response has no daily.${variable}`);
  if (time.length !== WEEK_DAYS || time.some((t, i) => t !== want[i])) {
    throw new Error(`response dates ${time[0]}..${time.at(-1)} do not match week ${want[0]}..${want.at(-1)}`);
  }
  const missing = time.filter((_, i) => values[i] === null || values[i] === undefined);
  if (missing.length) throw new Error(`no value yet for ${missing.join(", ")}: too early to settle`);
  return { time, values };
}

// Pure part: response JSON in, settlement record out. `threshold` comes from the market.
async function settleFromResponse({ townId, typeId, startDate, threshold, json }) {
  const type = getType(typeId);
  const url = sourceUrl(townId, typeId, startDate);
  const { time, values } = extractWeek(json, type.variable, startDate);
  const snapshot = canonicalSnapshot({ url, variable: type.variable, time, values });
  const sha256 = await sha256Hex(snapshot);
  const value = weekValue(typeId, values);
  const outcome = isYes(typeId, threshold, value) ? "yes" : "no";
  const id = marketId(townId, typeId, startDate);
  return {
    market: id,
    town: townId,
    type: typeId,
    start: startDate,
    end: weekEnd(startDate),
    threshold,
    unit: type.unit,
    aggregate: type.aggregate,
    value: Math.round(value * 100) / 100,
    outcome,
    source: url,
    sha256,
    snapshot,
    memo: memoText({ market: id, outcome, value, sha256 }),
  };
}

// Fetch + settle. Refuses before the settle time unless `force` (dry runs).
async function settleMarket({ market, threshold, now = new Date(), force = false, fetcher = fetchJson }) {
  const { townId, typeId, startDate } = parseMarketId(market);
  const after = settleAfter(weekEnd(startDate));
  if (!force && now < after) throw new Error(`${market} settles after ${after.toISOString()}`);
  const json = await fetcher(sourceUrl(townId, typeId, startDate));
  return settleFromResponse({ townId, typeId, startDate, threshold, json });
}

// One line for an SPL Memo tx, well under the memo size limit.
function memoText({ market, outcome, value, sha256 }) {
  return `raincheck v1 ${market} ${outcome} value=${Math.round(value * 100) / 100} sha256=${sha256}`;
}

function parseMemo(text) {
  const m = /^raincheck v1 (\S+) (yes|no) value=(-?[\d.]+) sha256=([0-9a-f]{64})$/.exec(text.trim());
  if (!m) return null;
  return { market: m[1], outcome: m[2], value: Number(m[3]), sha256: m[4] };
}

// Recompute: given a published snapshot, check it hashes to the memo's sha256
// and that its values give the memo's outcome.
async function verifySnapshot({ snapshot, memo, threshold }) {
  const parsed = typeof memo === "string" ? parseMemo(memo) : memo;
  if (!parsed) throw new Error("not a raincheck memo");
  const data = JSON.parse(snapshot);
  if (data.schema !== SCHEMA) throw new Error(`unknown snapshot schema ${data.schema}`);
  const { typeId } = parseMarketId(parsed.market);
  const hashOk = (await sha256Hex(snapshot)) === parsed.sha256;
  const outcome = isYes(typeId, threshold, weekValue(typeId, data.values)) ? "yes" : "no";
  return { hashOk, outcomeOk: outcome === parsed.outcome, outcome };
}

module.exports = {
  SCHEMA,
  sourceUrl,
  canonicalSnapshot,
  sha256Hex,
  extractWeek,
  settleFromResponse,
  settleMarket,
  memoText,
  parseMemo,
  verifySnapshot,
};
