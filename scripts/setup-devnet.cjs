#!/usr/bin/env node
// One-time devnet setup: keeper key, tUSD mint, and a float of tUSD for the
// keeper to seed pools with. Safe to re-run: it skips what already exists.
//
//   node scripts/setup-devnet.cjs [--float 100000]
//
// The keeper needs devnet SOL first (about 0.5 SOL covers setup and a few weeks
// of markets). Get it from https://faucet.solana.com.

const { LAMPORTS_PER_SOL } = require("@solana/web3.js");
const chain = require("../lib/chain.cjs");
const { createTusdMint, dripTusd, tusdBalance } = require("../lib/tusd.cjs");

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? fallback : process.argv[i + 1];
}

async function main() {
  const conn = chain.connection();
  const keeper = chain.loadKeypair(undefined, { create: true });
  const state = chain.loadState();
  state.keeper = keeper.publicKey.toBase58();
  console.log(`keeper   ${state.keeper}`);

  const sol = (await conn.getBalance(keeper.publicKey)) / LAMPORTS_PER_SOL;
  console.log(`balance  ${sol.toFixed(3)} SOL`);
  if (sol < 0.05) {
    chain.saveState(state);
    console.log(`\nThe keeper needs devnet SOL. Paste ${state.keeper} into https://faucet.solana.com, then re-run.`);
    process.exit(1);
  }

  if (!state.collateralMint) {
    state.collateralMint = await createTusdMint(conn, keeper);
    state.collateralSymbol = "tUSD";
    chain.saveState(state);
    console.log(`tUSD     created ${state.collateralMint}`);
  } else {
    console.log(`tUSD     ${state.collateralMint}`);
  }

  const float = Number(arg("float", 100000));
  const have = await tusdBalance(conn, state.collateralMint, state.keeper);
  if (have < float) {
    const { signature } = await dripTusd(conn, keeper, state.collateralMint, state.keeper, float - have);
    console.log(`float    minted ${float - have} tUSD to the keeper (${chain.explorerTx(signature)})`);
  } else {
    console.log(`float    ${have} tUSD`);
  }
  chain.saveState(state);
  console.log(`\nsaved ${require("node:path").relative(chain.ROOT, require("node:path").join(chain.ROOT, "data", "devnet.json"))}`);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
