// Server-side market list for the app: the odds file, plus live forecast odds.
// Open-Meteo responses are cached in memory for 30 minutes.

const fs = require("node:fs");
const path = require("node:path");
const odds = require("../data/odds.json");
const { getTown } = require("./towns.cjs");
const { fetchJson } = require("./openmeteo.cjs");
const { fairValue, localToday } = require("./forecast.cjs");

const TTL_MS = 30 * 60 * 1000;
const cache = new Map();

function cachedFetch(url) {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.promise;
  const promise = fetchJson(url).catch((err) => {
    cache.delete(url);
    throw err;
  });
  cache.set(url, { at: Date.now(), promise });
  return promise;
}

// Markets whose week has not ended yet in the town's own calendar.
function openMarkets(now = new Date()) {
  return odds.markets.filter((m) => m.end >= localToday(getTown(m.town).tz, now));
}

async function withForecast(markets, now = new Date()) {
  return Promise.all(
    markets.map(async (m) => {
      try {
        const f = await fairValue({ market: m.id, threshold: m.threshold, now, fetcher: cachedFetch });
        return { ...m, forecast: { p: f.p, yes: f.yes, n: f.n, observedDays: f.observedDays, observed: f.observed, values: f.values ?? [] } };
      } catch (err) {
        return { ...m, forecast: { error: err.message } };
      }
    }),
  );
}

// The keeper's record of what it opened on devnet (data/devnet.json), read
// fresh on each request so new markets show up without a rebuild.
function devnetState() {
  try {
    return JSON.parse(fs.readFileSync(path.join(process.cwd(), "data", "devnet.json"), "utf8"));
  } catch {
    return null;
  }
}

// Adds { address, url } for markets that are live on devnet (demo markets excluded).
function withOnchain(markets) {
  const state = devnetState();
  if (!state) return markets;
  const byId = new Map();
  for (const [address, m] of Object.entries(state.markets || {})) {
    if (!m.demo) byId.set(m.id, { address, url: `https://explorer.solana.com/address/${address}?cluster=devnet` });
  }
  return markets.map((m) => (byId.has(m.id) ? { ...m, onchain: byId.get(m.id) } : m));
}

// [{ start, end, status, towns: [{ town, townName, markets: [...] }] }], soonest week first.
function groupByWeek(markets, now = new Date()) {
  const weeks = new Map();
  for (const m of markets) {
    if (!weeks.has(m.start)) weeks.set(m.start, { start: m.start, end: m.end, towns: new Map() });
    const w = weeks.get(m.start);
    if (!w.towns.has(m.town)) w.towns.set(m.town, { town: m.town, townName: m.townName, country: getTown(m.town).country, markets: [] });
    w.towns.get(m.town).markets.push(m);
  }
  return [...weeks.values()]
    .sort((a, b) => a.start.localeCompare(b.start))
    .map((w) => {
      const today = localToday(getTown([...w.towns.keys()][0]).tz, now);
      return { start: w.start, end: w.end, status: w.start <= today ? "in-play" : "open", towns: [...w.towns.values()] };
    });
}

module.exports = { openMarkets, withForecast, withOnchain, groupByWeek, devnetState, generatedAt: odds.generatedAt, method: odds.method };
