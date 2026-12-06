// Solana side: connection, keeper key, pm-AMM client, our test-dollar mint,
// the memo instruction, and the devnet state file.
//
// CommonJS on purpose: @anchor-lang/core is CJS, so the SDK's ESM build fails
// under plain Node.

const fs = require("node:fs");
const path = require("node:path");
const { Connection, Keypair, PublicKey, TransactionInstruction } = require("@solana/web3.js");
const { AnchorProvider, Wallet } = require("@anchor-lang/core");
const { PmAmmClient } = require("@pm-amm/sdk");

// The repo root. Inside a Next.js server bundle __dirname points into .next, so
// fall back to the working directory (where `next` runs) when it doesn't hold the data.
const ROOT = fs.existsSync(path.join(__dirname, "..", "data", "odds.json")) ? path.join(__dirname, "..") : process.cwd();
const PROGRAM_ID = new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y"); // PREDICT pm-AMM, same id on devnet and mainnet
const MEMO_PROGRAM_ID = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
const TUSD_DECIMALS = 6;
const STATE_FILE = path.join(ROOT, "data", "devnet.json");
const RPC = process.env.RPC_URL || "https://api.devnet.solana.com";
const KEEPER_WALLET = process.env.KEEPER_WALLET || path.join(ROOT, "keys", "keeper.json");

function connection() {
  return new Connection(RPC, "confirmed");
}

// The keeper key: KEEPER_SECRET (the key file's JSON array, for hosting) or the
// key file. Paths are only known at runtime, so the bundler is told not to trace them.
function loadKeypair(file = KEEPER_WALLET, { create = false } = {}) {
  if (file === KEEPER_WALLET && process.env.KEEPER_SECRET) {
    return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(process.env.KEEPER_SECRET)));
  }
  if (fs.existsSync(/*turbopackIgnore: true*/ file)) {
    return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ file, "utf8"))));
  }
  if (!create) throw new Error(`no keeper key at ${path.relative(ROOT, file)} (set KEEPER_WALLET or run setup)`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const kp = Keypair.generate();
  fs.writeFileSync(file, JSON.stringify(Array.from(kp.secretKey)), { mode: 0o600 });
  return kp;
}

// Public devnet state: which mint we use and which markets the keeper opened.
// Committed to git so the app (and anyone) can find the markets.
function loadState() {
  if (!fs.existsSync(STATE_FILE)) return { cluster: "devnet", programId: PROGRAM_ID.toBase58(), markets: {} };
  return JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
}

function saveState(state) {
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2) + "\n");
}

function client(conn, keypair, collateralMint) {
  const provider = new AnchorProvider(conn, new Wallet(keypair), { commitment: "confirmed" });
  return PmAmmClient.fromProvider(provider, PROGRAM_ID, new PublicKey(collateralMint));
}

function memoIx(text, signer) {
  return new TransactionInstruction({
    programId: MEMO_PROGRAM_ID,
    keys: [{ pubkey: signer, isSigner: true, isWritable: false }],
    data: Buffer.from(text, "utf8"),
  });
}

function explorerTx(sig) {
  return `https://explorer.solana.com/tx/${sig}?cluster=devnet`;
}

function explorerAddress(addr) {
  return `https://explorer.solana.com/address/${addr}?cluster=devnet`;
}

module.exports = {
  ROOT,
  PROGRAM_ID,
  MEMO_PROGRAM_ID,
  TUSD_DECIMALS,
  RPC,
  KEEPER_WALLET,
  connection,
  loadKeypair,
  loadState,
  saveState,
  client,
  memoIx,
  explorerTx,
  explorerAddress,
};
