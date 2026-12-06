// tUSD: our own devnet test dollar. The pm-AMM accepts any SPL mint as
// collateral, so we don't depend on a shared faucet that runs dry. The keeper
// holds the mint authority and pays the fees, so users never need SOL.

const { PublicKey, Transaction } = require("@solana/web3.js");
const {
  createMint,
  getAssociatedTokenAddressSync,
  createAssociatedTokenAccountIdempotentInstruction,
  createMintToInstruction,
} = require("@solana/spl-token");
const { TUSD_DECIMALS } = require("./chain.cjs");

const DRIP_TUSD = 100; // what a new user gets

async function createTusdMint(conn, keeper) {
  const mint = await createMint(conn, keeper, keeper.publicKey, null, TUSD_DECIMALS);
  return mint.toBase58();
}

// Create the wallet's token account if needed and mint `amount` tUSD into it.
// The keeper signs and pays; the recipient doesn't sign at all.
async function dripTusd(conn, keeper, mint, wallet, amount = DRIP_TUSD) {
  const mintPk = new PublicKey(mint);
  const owner = new PublicKey(wallet);
  const ata = getAssociatedTokenAddressSync(mintPk, owner, true);
  const tx = new Transaction().add(
    createAssociatedTokenAccountIdempotentInstruction(keeper.publicKey, ata, owner, mintPk),
    createMintToInstruction(mintPk, ata, keeper.publicKey, BigInt(Math.round(amount * 10 ** TUSD_DECIMALS))),
  );
  const sig = await conn.sendTransaction(tx, [keeper]);
  await conn.confirmTransaction(sig, "confirmed");
  return { signature: sig, tokenAccount: ata.toBase58() };
}

async function tusdBalance(conn, mint, wallet) {
  const ata = getAssociatedTokenAddressSync(new PublicKey(mint), new PublicKey(wallet), true);
  try {
    return Number((await conn.getTokenAccountBalance(ata)).value.uiAmount);
  } catch {
    return 0;
  }
}

module.exports = { DRIP_TUSD, createTusdMint, dripTusd, tusdBalance };
