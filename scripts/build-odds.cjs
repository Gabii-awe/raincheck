#!/usr/bin/env node
// Builds data/odds.json: the historical odds that seed each market's pm-AMM pool.
//
//   node scripts/build-odds.cjs [--from YYYY-MM-DD] [--weeks 4] [--refetch]
//
// --from     first week start (default: the next Monday)
// --weeks    how many consecutive weeks to price (default 4)
// --refetch  re-download 30 years of daily history from Open-Meteo first
// --keep     keep the weeks already in odds.json and add only new ones; writes
//            nothing if every week is already there (the scheduled keeper uses this,
//            so markets already opened keep the odds they were seeded at)

const fs = require("node:fs");
const path = require("node:path");
const { TOWNS, MARKET_TYPES } = require("../lib/towns.cjs");
const { archiveUrl, fetchJson } = require("../lib/openmeteo.cjs");
const { historicalProbability, historicalWindows, percentileThreshold, toBps } = require("../lib/odds.cjs");
const { addDays, weekEnd, nextMonday, todayUtc, marketId } = require("../lib/weeks.cjs");

const ROOT = path.join(__dirname, "..");
const HISTORY_DIR = path.join(ROOT, "data", "history");
const OUT = path.join(ROOT, "data", "odds.json");
const HISTORY_START = "1996-01-01";
const HISTORY_END = "2025-12-31";
const SPREAD_DAYS = 7;
const HEAT_PERCENTILE = 0.9;

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? fallback : process.argv[i + 1];
}

async function refetchHistory() {
  fs.mkdirSync(HISTORY_DIR, { recursive: true });
  const variables = Object.values(MARKET_TYPES).map((t) => t.variable);
  for (const [id, town] of Object.entries(TOWNS)) {
    const url = archiveUrl(town, variables, HISTORY_START, HISTORY_END);
    process.stdout.write(`fetching ${id} history… `);
    const json = await fetchJson(url);
    fs.writeFileSync(path.join(HISTORY_DIR, `${id}.json`), JSON.stringify(json));
    console.log(`${json.daily.time.length} days`);
  }
}

function loadHistory(id) {
  const file = path.join(HISTORY_DIR, `${id}.json`);
  if (!fs.existsSync(file)) {
    throw new Error(`missing ${path.relative(ROOT, file)}: run \`npm run odds:fetch-history\``);
  }
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

// Counts of past weeks per bin, for the app's history chart. Rain: 5 mm bins
// with a last "100+" bin. Heat: 0.5 °C bins across the observed range.
function histogram(values, typeId) {
  if (typeId === "dry") {
    const width = 5;
    const counts = Array(21).fill(0);
    for (const v of values) counts[Math.min(20, Math.floor(v / width))]++;
    return { start: 0, width, counts, openEnded: true };
  }
  const width = 0.5;
  const start = Math.floor(Math.min(...values) / width) * width;
  const n = Math.floor((Math.max(...values) - start) / width) + 1;
  const counts = Array(n).fill(0);
  for (const v of values) counts[Math.floor((v - start) / width)]++;
  return { start, width, counts, openEnded: false };
}

async function main() {
  if (process.argv.includes("--refetch")) await refetchHistory();

  const from = arg("from", nextMonday(todayUtc()));
  const weeks = Number(arg("weeks", 4));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !(weeks > 0)) throw new Error("usage: --from YYYY-MM-DD --weeks N");

  const markets = [];
  for (const [townId, town] of Object.entries(TOWNS)) {
    const history = loadHistory(townId);
    for (let w = 0; w < weeks; w++) {
      const start = addDays(from, 7 * w);
      const md = start.slice(5);
      for (const [typeId, type] of Object.entries(MARKET_TYPES)) {
        const threshold =
          type.defaultThreshold ?? percentileThreshold(history, typeId, md, HEAT_PERCENTILE, SPREAD_DAYS);
        const { p, yes, n } = historicalProbability(history, typeId, threshold, md, SPREAD_DAYS);
        const hist = histogram(historicalWindows(history, typeId, md, SPREAD_DAYS).map((w) => w.value), typeId);
        markets.push({
          id: marketId(townId, typeId, start),
          town: townId,
          townName: town.name,
          type: typeId,
          threshold,
          unit: type.unit,
          start,
          end: weekEnd(start),
          historical: { p: Math.round(p * 1000) / 1000, yes, n },
          initialPriceBps: toBps(p),
          histogram: hist,
        });
      }
    }
  }

  let all = markets;
  if (process.argv.includes("--keep") && fs.existsSync(OUT)) {
    const old = JSON.parse(fs.readFileSync(OUT, "utf8")).markets;
    const have = new Set(old.map((m) => m.id));
    const added = markets.filter((m) => !have.has(m.id));
    if (!added.length) return console.log(`${path.relative(ROOT, OUT)} already has every week from ${from} (${weeks} weeks)`);
    const townOrder = Object.keys(TOWNS);
    const typeOrder = Object.keys(MARKET_TYPES);
    all = old.concat(added).sort(
      (a, b) =>
        townOrder.indexOf(a.town) - townOrder.indexOf(b.town) ||
        a.start.localeCompare(b.start) ||
        typeOrder.indexOf(a.type) - typeOrder.indexOf(b.type),
    );
    console.log(`adding ${added.map((m) => m.id).join(", ")}`);
  }

  const out = {
    generatedAt: new Date().toISOString(),
    method: `7-day windows starting within ±${SPREAD_DAYS} days of the same calendar date, ${HISTORY_START.slice(0, 4)}–${HISTORY_END.slice(0, 4)}, Open-Meteo archive (ERA5-based reanalysis)`,
    markets: all,
  };
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2) + "\n");

  console.log(`wrote ${path.relative(ROOT, OUT)} (${all.length} markets)\n`);
  console.log("market                          line        history      seed");
  for (const m of markets) {
    const line = `${m.type === "dry" ? "<" : ">"} ${m.threshold} ${m.unit}`;
    const hist = `${(m.historical.p * 100).toFixed(1)}% (${m.historical.yes}/${m.historical.n})`;
    console.log(`${m.id.padEnd(31)} ${line.padEnd(11)} ${hist.padEnd(12)} ${m.initialPriceBps} bps`);
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
