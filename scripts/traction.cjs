#!/usr/bin/env node
// Count real use of Raincheck from devnet: wallets, trades, volume, fees and
// payouts on every pm-AMM market the keeper opened. Read-only, needs no key.
//
//   npm run traction            print the numbers
//   npm run traction -- --write also save them to data/traction.json
//   npm run traction -- --users list each wallet with its first trade
//
// Wallets listed in data/team-wallets.json (our own test wallets) are counted
// in "all" and left out of "outside the team".

const fs = require("node:fs");
const path = require("node:path");
const { Keypair, PublicKey } = require("@solana/web3.js");
const { PROTOCOL_DAO, decodeName } = require("@pm-amm/sdk");
const chain = require("../lib/chain.cjs");
const { idFromName } = require("../lib/keeper.cjs");
const { classify, summarize } = require("../lib/traction.cjs");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function withRetry(fn, tries = 6) {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (err) {
      if (i >= tries || !/429|Too Many|fetch failed|timeout/i.test(String(err.message))) throw err;
      await sleep(1000 * 2 ** i);
    }
  }
}

async function allSignatures(conn, address) {
  const out = [];
  let before;
  for (;;) {
    const page = await withRetry(() => conn.getSignaturesForAddress(address, { before, limit: 1000 }));
    out.push(...page);
    if (page.length < 1000) return out;
    before = page[page.length - 1].signature;
  }
}

async function main() {
  const state = chain.loadState();
  const keeper = state.keeper;
  const mint = state.collateralMint;
  const team = JSON.parse(fs.readFileSync(path.join(chain.ROOT, "data", "team-wallets.json"), "utf8")).wallets;
  const conn = chain.connection();
  const pm = chain.client(conn, Keypair.generate(), mint); // read-only: the wallet never signs
  const dao = (PROTOCOL_DAO instanceof PublicKey ? PROTOCOL_DAO : new PublicKey(PROTOCOL_DAO)).toBase58();

  const markets = (await withRetry(() => pm.program.account.market.all([{ memcmp: { offset: 8, bytes: keeper } }])))
    .map(({ publicKey, account }) => ({
      address: publicKey,
      id: idFromName(decodeName(account.name)),
      demo: account.endTs.toNumber() - account.startTs.toNumber() < 86400,
    }))
    .filter((m) => m.id);

  const events = [];
  for (const m of markets) {
    const sigs = (await allSignatures(conn, m.address)).filter((s) => !s.err).map((s) => s.signature);
    for (let i = 0; i < sigs.length; i += 10) {
      const txs = await withRetry(() =>
        conn.getParsedTransactions(sigs.slice(i, i + 10), { maxSupportedTransactionVersion: 0, commitment: "confirmed" }),
      );
      for (const tx of txs) {
        const e = classify(tx, { mint, keeper, dao });
        if (e) events.push({ ...e, market: m.id, demo: m.demo });
      }
      await sleep(250);
    }
  }

  const result = {
    at: new Date().toISOString(),
    cluster: "devnet",
    markets: { total: markets.length, weekly: markets.filter((m) => !m.demo).length, demo: markets.filter((m) => m.demo).length },
    ...summarize(events, { team }),
    weekly: summarize(events.filter((e) => !e.demo), { team }),
    demo: summarize(events.filter((e) => e.demo), { team }),
  };

  const row = (label, t) =>
    `${label.padEnd(20)} ${String(t.users).padStart(6)} ${String(t.trades).padStart(7)} ${t.volume.toFixed(2).padStart(10)} ${t.fees.toFixed(2).padStart(8)} ${String(t.claims).padStart(7)} ${t.paidOut.toFixed(2).padStart(10)}`;
  console.log(`Raincheck on devnet, ${result.at}: ${result.markets.total} markets (${result.markets.weekly} weekly, ${result.markets.demo} demo)\n`);
  console.log(`${"".padEnd(20)} ${"users".padStart(6)} ${"trades".padStart(7)} ${"volume".padStart(10)} ${"fees".padStart(8)} ${"claims".padStart(7)} ${"paid out".padStart(10)}`);
  console.log(row("all wallets", result.all));
  console.log(row("outside the team", result.outsideTeam));
  console.log(row("  weekly markets", result.weekly.outsideTeam));
  console.log(row("  demo markets", result.demo.outsideTeam));
  console.log("\nAmounts in tUSD. Fees are the pm-AMM's 2% on the tUSD leg (protocol + market creator).");

  if (process.argv.includes("--users")) {
    const by = new Map();
    for (const e of events) {
      const u = by.get(e.user) || { first: Infinity, trades: 0, volume: 0 };
      u.first = Math.min(u.first, e.time);
      if (e.kind === "trade") (u.trades += 1), (u.volume += e.amount);
      by.set(e.user, u);
    }
    console.log("\nwallet                                         first seen (UTC)   trades   volume  team");
    for (const [w, u] of [...by].sort((a, b) => a[1].first - b[1].first)) {
      const when = new Date(u.first * 1000).toISOString().slice(0, 16).replace("T", " ");
      console.log(`${w.padEnd(46)} ${when}  ${String(u.trades).padStart(6)} ${u.volume.toFixed(2).padStart(8)}  ${team.includes(w) ? "yes" : ""}`);
    }
  }

  if (process.argv.includes("--write")) {
    fs.writeFileSync(path.join(chain.ROOT, "data", "traction.json"), JSON.stringify(result, null, 2) + "\n");
    console.log("saved data/traction.json");
  }
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
