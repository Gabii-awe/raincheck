#!/usr/bin/env node
// Settles a market off-chain and prints what the keeper would post onchain.
// Nothing is sent. Use it on a week that has already ended.
//
//   node scripts/settle-dry-run.cjs <town>-<type>-<YYYY-MM-DD> [--threshold N] [--force] [--save]
//
// --threshold  the market's line (default: dry = 10 mm; heat = from data/odds.json)
// --force      settle even before the normal settle time (end + 1 day, 06:00 UTC)
// --save       add the record (memo + snapshot) to data/settlements.json, which the app reads

const fs = require("node:fs");
const path = require("node:path");
const { getType } = require("../lib/towns.cjs");
const { parseMarketId } = require("../lib/weeks.cjs");
const { settleMarket, verifySnapshot } = require("../lib/settle.cjs");

const ROOT = path.join(__dirname, "..");

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
}

function thresholdFor(market) {
  const given = arg("threshold");
  if (given !== undefined) return Number(given);
  const { typeId } = parseMarketId(market);
  const fallback = getType(typeId).defaultThreshold;
  const oddsFile = path.join(ROOT, "data", "odds.json");
  if (fs.existsSync(oddsFile)) {
    const m = JSON.parse(fs.readFileSync(oddsFile, "utf8")).markets.find((x) => x.id === market);
    if (m) return m.threshold;
  }
  if (fallback === null) throw new Error(`no threshold for ${market}: pass --threshold`);
  return fallback;
}

async function main() {
  const market = process.argv[2];
  if (!market || market.startsWith("--")) {
    console.error("usage: settle-dry-run.cjs <town>-<type>-<YYYY-MM-DD> [--threshold N] [--force] [--save]");
    process.exit(2);
  }
  const threshold = thresholdFor(market);
  const r = await settleMarket({ market, threshold, force: process.argv.includes("--force") });
  const v = await verifySnapshot({ snapshot: r.snapshot, memo: r.memo, threshold });

  const values = JSON.parse(r.snapshot).values;
  console.log(`market     ${r.market}  (${r.start} → ${r.end})`);
  console.log(`source     ${r.source}`);
  console.log(`daily      ${values.join(", ")} ${r.unit}`);
  console.log(`${r.aggregate.padEnd(10)} ${r.value} ${r.unit}  vs line ${r.type === "dry" ? "<" : ">"} ${r.threshold} ${r.unit}`);
  console.log(`outcome    ${r.outcome.toUpperCase()}`);
  console.log(`sha256     ${r.sha256}`);
  console.log(`memo       ${r.memo}  (${Buffer.byteLength(r.memo)} bytes)`);
  console.log(`recompute  hash ${v.hashOk ? "matches" : "MISMATCH"}, outcome ${v.outcomeOk ? "matches" : "MISMATCH"}`);

  if (process.argv.includes("--save")) {
    const file = path.join(ROOT, "data", "settlements.json");
    const all = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : [];
    const record = { ...r, settledAt: new Date().toISOString(), onchain: null };
    const next = all.filter((x) => x.market !== r.market).concat(record);
    next.sort((a, b) => (a.start === b.start ? a.market.localeCompare(b.market) : b.start.localeCompare(a.start)));
    fs.writeFileSync(file, JSON.stringify(next, null, 2) + "\n");
    console.log(`saved      ${path.relative(ROOT, file)} (${next.length} records)`);
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
