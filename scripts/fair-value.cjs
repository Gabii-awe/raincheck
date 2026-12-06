#!/usr/bin/env node
// Forecast odds for a market: days of the week already past come from the
// archive (the same source settlement uses); the rest come from each of the 31
// GFS ensemble members. Fair value = the share of members whose week ends YES.
//
//   node scripts/fair-value.cjs <town>-<type>-<YYYY-MM-DD> [--threshold N]
//   node scripts/fair-value.cjs --all      (every market in data/odds.json)

const fs = require("node:fs");
const path = require("node:path");
const { getType } = require("../lib/towns.cjs");
const { fairValue } = require("../lib/forecast.cjs");
const { parseMarketId } = require("../lib/weeks.cjs");

const ROOT = path.join(__dirname, "..");

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
}

function loadOdds() {
  const file = path.join(ROOT, "data", "odds.json");
  if (!fs.existsSync(file)) throw new Error("no data/odds.json: run `npm run odds:build` first");
  return JSON.parse(fs.readFileSync(file, "utf8")).markets;
}

async function main() {
  let targets;
  if (process.argv.includes("--all")) {
    targets = loadOdds().map((m) => ({ market: m.id, threshold: m.threshold, historical: m.historical.p }));
  } else {
    const market = process.argv[2];
    if (!market || market.startsWith("--")) {
      console.error("usage: fair-value.cjs <town>-<type>-<YYYY-MM-DD> [--threshold N] | --all");
      process.exit(2);
    }
    const known = fs.existsSync(path.join(ROOT, "data", "odds.json")) ? loadOdds().find((m) => m.id === market) : null;
    const given = arg("threshold");
    const threshold = given !== undefined ? Number(given) : known?.threshold ?? getType(parseMarketId(market).typeId).defaultThreshold;
    if (threshold === null || threshold === undefined) throw new Error(`no threshold for ${market}: pass --threshold`);
    targets = [{ market, threshold, historical: known?.historical.p }];
  }

  console.log("market                          history  forecast   members  observed days");
  for (const t of targets) {
    try {
      const r = await fairValue(t);
      const hist = t.historical === undefined ? "  —  " : `${(t.historical * 100).toFixed(0)}%`.padStart(5);
      const fc = r.p === null ? r.note : `${(r.p * 100).toFixed(0)}%`.padStart(5);
      const mem = r.p === null ? "" : `${r.yes}/${r.n}`;
      console.log(`${t.market.padEnd(31)} ${hist}    ${String(fc).padEnd(9)}  ${mem.padEnd(8)} ${r.observedDays ?? 7}`);
    } catch (err) {
      console.log(`${t.market.padEnd(31)} error: ${err.message}`);
    }
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});

