#!/usr/bin/env node
// The keeper: opens next week's markets and settles finished ones.
//
//   node scripts/keeper.cjs status
//   node scripts/keeper.cjs open   [--seed 500] [--dry-run]
//   node scripts/keeper.cjs demo   <town>-<type>-<YYYY-MM-DD> [--duration 360] [--seed 500] [--dry-run]
//   node scripts/keeper.cjs settle [--dry-run]
//
// open    creates a pm-AMM market for every week in data/odds.json that hasn't
//         started, seeded at its historical odds with `--seed` tUSD of liquidity.
// demo    opens a short market on a week that has already ended, so it can be
//         settled live a few minutes later.
// settle  for each closed market whose data is ready: fetch the weather, then in
//         ONE transaction write the memo (outcome + sha256) and call resolveMarket.
//
// Needs `npm run devnet:setup` first (keeper key with devnet SOL, tUSD mint).

const fs = require("node:fs");
const path = require("node:path");
const { PublicKey } = require("@solana/web3.js");
const chain = require("../lib/chain.cjs");
const keeper = require("../lib/keeper.cjs");
const { settleMarket } = require("../lib/settle.cjs");

const ODDS_FILE = path.join(chain.ROOT, "data", "odds.json");
const SETTLEMENTS_FILE = path.join(chain.ROOT, "data", "settlements.json");
const DRY = process.argv.includes("--dry-run");

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? fallback : process.argv[i + 1];
}

const iso = (ts) => new Date(ts * 1000).toISOString().replace(".000", "");
const sol = (lamports) => `${(lamports / 1e9).toFixed(4)} SOL`;

// A GitHub Actions annotation when running there, a plain line otherwise.
function annotate(level, msg) {
  console.log(process.env.GITHUB_ACTIONS ? `::${level}::${msg}` : `${level}: ${msg}`);
}

function lowSolMessage(address, balance, needed) {
  return (
    `keeper has ${sol(balance)}; ${needed} market(s) to open need ${sol(needed * keeper.OPEN_COST_LAMPORTS)} ` +
    `plus a ${sol(keeper.RESERVE_LAMPORTS)} reserve. Send devnet SOL to ${address} (${keeper.FAUCET_URL})`
  );
}

function setup() {
  const state = chain.loadState();
  if (!state.collateralMint) throw new Error("no tUSD mint yet: run `npm run devnet:setup`");
  const conn = chain.connection();
  const kp = chain.loadKeypair();
  return { state, conn, kp, pm: chain.client(conn, kp, state.collateralMint) };
}

async function openMarkets(plans) {
  if (!plans.length) return console.log("nothing to open");
  if (DRY) {
    for (const p of plans) console.log(`would open ${p.name}  seed ${p.initialPriceBps} bps  ${p.depositUsdc} tUSD  closes ${iso(p.closeTs)}`);
    const { keeper: address } = chain.loadState();
    const balance = await chain.connection().getBalance(new PublicKey(address));
    if (keeper.affordableOpens(balance) < plans.length) annotate("warning", lowSolMessage(address, balance, plans.length));
    return;
  }
  const { state, conn, kp, pm } = setup();
  // Each market costs rent the pm-AMM never returns. Check before every send so
  // a dry keeper stops cleanly with the reason, instead of failing in simulation
  // and spending the reserve that settlements and the buy relay need.
  for (const [i, p] of plans.entries()) {
    const balance = await conn.getBalance(kp.publicKey);
    if (keeper.affordableOpens(balance) < 1) {
      // Low SOL is a refill to do, not a fault. On the schedule it's a warning, so
      // GitHub doesn't email a failure every run; by hand it still exits 1.
      annotate("warning", `stopped before ${p.name}: ${lowSolMessage(kp.publicKey.toBase58(), balance, plans.length - i)}`);
      if (!process.env.GITHUB_ACTIONS) process.exitCode = 1;
      return;
    }
    // Recompute the duration right before sending so the close time stays on the week boundary.
    const durationSecs = p.demo ? p.durationSecs : p.closeTs - Math.floor(Date.now() / 1000);
    const r = await pm.send.createMarket({
      name: p.name,
      durationSecs,
      initialPriceBps: p.initialPriceBps,
      depositUsdc: p.depositUsdc,
      collateralMint: new PublicKey(state.collateralMint),
    });
    const onchain = await pm.fetchMarket(new PublicKey(r.marketPda));
    state.markets[r.marketPda] = {
      id: p.id,
      marketId: r.marketId,
      threshold: p.threshold,
      initialPriceBps: p.initialPriceBps,
      seedTusd: p.depositUsdc,
      closeTs: onchain.endTs.toNumber(),
      openedTx: r.signature,
      demo: p.demo,
      resolved: null,
    };
    chain.saveState(state);
    console.log(`opened ${p.name}  ${r.marketPda}  closes ${iso(onchain.endTs.toNumber())}  ${chain.explorerTx(r.signature)}`);
  }
}

function recordSettlement(result, onchain) {
  const all = fs.existsSync(SETTLEMENTS_FILE) ? JSON.parse(fs.readFileSync(SETTLEMENTS_FILE, "utf8")) : [];
  const record = { ...result, settledAt: new Date().toISOString(), onchain };
  const next = all.filter((x) => x.market !== result.market).concat(record);
  next.sort((a, b) => b.start.localeCompare(a.start) || a.market.localeCompare(b.market));
  fs.writeFileSync(SETTLEMENTS_FILE, JSON.stringify(next, null, 2) + "\n");
}

async function settleDue() {
  const state = chain.loadState();
  const due = keeper.planSettle({ state });
  if (!due.length) return console.log("nothing to settle");
  const ctx = DRY ? null : setup();
  for (const m of due) {
    const r = await settleMarket({ market: m.id, threshold: m.threshold });
    console.log(`${m.id}: ${r.value} ${r.unit} → ${r.outcome.toUpperCase()}  sha256 ${r.sha256.slice(0, 12)}…`);
    if (DRY) {
      console.log(`  would send: memo "${r.memo}" + resolveMarket(${m.pda}, ${r.outcome})`);
      continue;
    }
    const market = new PublicKey(m.pda);
    const ixs = [
      chain.memoIx(r.memo, ctx.kp.publicKey),
      await ctx.pm.ix.resolveMarket({ signer: ctx.kp.publicKey, market, side: r.outcome }),
    ];
    const sig = await ctx.pm.sendIxs(ixs);
    ctx.state.markets[m.pda].resolved = { outcome: r.outcome, value: r.value, sha256: r.sha256, tx: sig, at: new Date().toISOString() };
    chain.saveState(ctx.state);
    recordSettlement(r, { tx: sig, url: chain.explorerTx(sig), market: m.pda, demo: !!m.demo });
    console.log(`  resolved in ${chain.explorerTx(sig)}`);
  }
}

async function status() {
  const state = chain.loadState();
  console.log(`keeper ${state.keeper ?? "(not set up)"}  tUSD ${state.collateralMint ?? "(no mint)"}`);
  if (state.keeper) {
    const balance = await chain.connection().getBalance(new PublicKey(state.keeper));
    const opens = keeper.affordableOpens(balance);
    console.log(`balance ${sol(balance)}: enough for ${opens} market(s) after the ${sol(keeper.RESERVE_LAMPORTS)} reserve`);
    // Six markets open each week; warn when less than two weeks are left.
    if (opens < 12) annotate("warning", `keeper SOL runs low: ${sol(balance)}, ${opens} market(s) left. Send devnet SOL to ${state.keeper} (${keeper.FAUCET_URL})`);
  }
  const entries = Object.entries(state.markets || {});
  if (!entries.length) return console.log("no markets opened yet");
  for (const [pda, m] of entries) {
    const st = m.resolved ? `resolved ${m.resolved.outcome.toUpperCase()}` : Date.now() / 1000 > m.closeTs ? "closed, awaiting settle" : "trading";
    console.log(`${m.id.padEnd(26)} ${m.demo ? "demo " : "     "}${st.padEnd(24)} closes ${iso(m.closeTs)}  ${pda}`);
  }
}

async function main() {
  const cmd = process.argv[2];
  const odds = JSON.parse(fs.readFileSync(ODDS_FILE, "utf8"));
  const seedTusd = Number(arg("seed", keeper.DEFAULT_SEED_TUSD));
  if (cmd === "status") return status();
  if (cmd === "open") return openMarkets(keeper.planOpen({ odds, state: chain.loadState(), seedTusd }));
  if (cmd === "demo") {
    const id = process.argv[3];
    return openMarkets([keeper.planDemo({ odds, id, seedTusd, durationSecs: Number(arg("duration", keeper.MIN_DURATION_SECS)) })]);
  }
  if (cmd === "settle") return settleDue();
  console.error("usage: keeper.cjs status | open [--seed N] [--dry-run] | demo <market-id> [--duration S] | settle [--dry-run]");
  process.exit(2);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
