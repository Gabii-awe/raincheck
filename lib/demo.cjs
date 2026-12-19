// "Watch it settle": a short market on a week that has already happened, so a
// visitor can buy cover, watch the clock run out, see the keeper settle it from
// the real weather data, and claim, all in about six minutes.
//
// One demo market runs at a time and everyone shares it, which keeps the
// keeper's SOL spend bounded. Anyone may trigger the settle once the market has
// closed: the outcome comes from the weather data, not from the caller.

const { PublicKey } = require("@solana/web3.js");
const chain = require("./chain.cjs");
const keeper = require("./keeper.cjs");
const relay = require("./relay.cjs");
const { settleMarket } = require("./settle.cjs");
const odds = require("../data/odds.json");

// Lilongwe, Nov 23–29 2026: 2.9 mm of rain fell, so dry-week cover paid.
const DEMO_ID = "lilongwe-dry-2026-11-23";
const START_GAP_MS = 60 * 1000; // at most one new demo market a minute
const RECENT_SECS = 30 * 60; // a settled demo stays on screen for 30 minutes

let lastStart = 0;
let starting = null;
const settling = new Map();

function oddsFor(id) {
  const m = odds.markets.find((x) => x.id === id);
  if (!m) throw new Error(`${id} missing from data/odds.json`);
  return m;
}

// The latest demo market, with what the page needs to show it.
async function status() {
  const prices = await relay.livePrices();
  const now = Date.now() / 1000;
  const demos = Object.entries(prices)
    .filter(([, p]) => p.demo && p.id === DEMO_ID)
    .sort((a, b) => b[1].startTs - a[1].startTs);
  const o = oddsFor(DEMO_ID);
  const base = {
    id: DEMO_ID,
    town: o.townName,
    start: o.start,
    end: o.end,
    threshold: o.threshold,
    unit: o.unit,
    type: o.type,
    historical: o.historical,
    now: Math.floor(now),
  };
  const latest = demos[0];
  if (!latest || (latest[1].resolved && now - latest[1].endTs > RECENT_SECS)) return { ...base, phase: "none" };
  const [address, p] = latest;
  const phase = p.resolved ? "settled" : now < p.endTs ? "open" : "closed";
  return {
    ...base,
    phase,
    address,
    url: chain.explorerAddress(address),
    price: p.price,
    outcome: p.outcome,
    startTs: p.startTs,
    endTs: p.endTs,
  };
}

// Open a new demo market unless one is already running.
async function start() {
  // Read the chain, not this server's cache: another server copy may have
  // opened a demo market seconds ago, and a second one must not open.
  relay.invalidate();
  const s = await status();
  if (s.phase === "open" || s.phase === "closed") return s;
  if (starting) return starting;
  if (Date.now() - lastStart < START_GAP_MS) throw relay.userError("A demo market just opened. Give it a moment.");
  lastStart = Date.now();
  starting = (async () => {
    try {
      const { pm, mint, conn, kp } = relay.context();
      // A market's rent is never returned: keep the reserve that settlements
      // and buyers' fees need rather than spend it on another demo.
      if (keeper.affordableOpens(await conn.getBalance(kp.publicKey)) < 1) {
        throw relay.userError("The demo is paused: the keeper is low on devnet SOL. Try again later.");
      }
      const plan = keeper.planDemo({ odds, id: DEMO_ID });
      const { marketPda } = await pm.send.createMarket({
        name: plan.name,
        durationSecs: plan.durationSecs,
        initialPriceBps: plan.initialPriceBps,
        depositUsdc: plan.depositUsdc,
        collateralMint: mint,
      });
      // The RPC node that lists accounts can lag the one that confirmed the
      // transaction by a few seconds: wait until it shows the new market.
      for (let i = 0; i < 6; i++) {
        relay.invalidate();
        const next = await status();
        if (next.address === marketPda) return next;
        await new Promise((r) => setTimeout(r, 1500));
      }
      return await status();
    } finally {
      starting = null;
    }
  })();
  return starting;
}

// Settle a closed keeper market from the weather data: memo + resolveMarket in
// one transaction, exactly as `keeper settle` does. Returns the proof.
async function settle(address) {
  const m = await relay.ourMarket(address);
  if (Date.now() / 1000 < m.endTs + 5) throw relay.userError("The market hasn't closed yet");
  if (settling.has(address)) return settling.get(address);
  const job = (async () => {
    const { pm, kp, conn } = relay.context();
    const marketPk = new PublicKey(address);
    const o = oddsFor(m.id);
    let r;
    try {
      r = await settleMarket({ market: m.id, threshold: o.threshold });
    } catch (err) {
      if (/settles after/.test(err.message)) throw relay.userError(err.message);
      throw err;
    }
    const acc = await pm.program.account.market.fetch(marketPk);
    if (acc.resolved) {
      // Settled already: find that transaction by its memo.
      const sigs = await conn.getSignaturesForAddress(marketPk, { limit: 50 });
      const hit = sigs.find((x) => x.memo && x.memo.includes("raincheck v1"));
      return { ...r, onchain: hit ? { tx: hit.signature, url: chain.explorerTx(hit.signature), market: address, demo: m.demo } : null };
    }
    const sig = await pm.sendIxs([
      chain.memoIx(r.memo, kp.publicKey),
      await pm.ix.resolveMarket({ signer: kp.publicKey, market: marketPk, side: r.outcome }),
    ]);
    relay.invalidate();
    return { ...r, onchain: { tx: sig, url: chain.explorerTx(sig), market: address, demo: m.demo } };
  })();
  // Share one settlement between concurrent callers. Keep a success for a
  // minute; forget a failure at once so the next retry runs again.
  settling.set(address, job);
  try {
    const proof = await job;
    setTimeout(() => settling.delete(address), 60 * 1000);
    return proof;
  } catch (err) {
    settling.delete(address);
    throw err;
  }
}

module.exports = { DEMO_ID, status, start, settle };
