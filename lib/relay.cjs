// The fee-payer relay behind "Buy cover" and "Claim".
//
// The server builds each transaction with the keeper as fee payer (it also pays
// rent for any new token accounts), signs it as fee payer, and hands it to the
// user's wallet to sign as the trader. The user never needs SOL. /api/submit
// only forwards a transaction that still carries a valid keeper signature, so
// the keeper can only ever pay for transactions this file built.

const {
  ComputeBudgetProgram,
  PublicKey,
  Transaction,
  LAMPORTS_PER_SOL,
} = require("@solana/web3.js");
const {
  getAssociatedTokenAddressSync,
  createAssociatedTokenAccountIdempotentInstruction,
} = require("@solana/spl-token");
const { PROTOCOL_DAO, decodeName } = require("@pm-amm/sdk");
const { idFromName } = require("./keeper.cjs");
const math = require("@pm-amm/sdk/math");
const chain = require("./chain.cjs");
const { dripTusd, tusdBalance, DRIP_TUSD } = require("./tusd.cjs");

const MICRO = 10 ** chain.TUSD_DECIMALS;
const FEE = 0.02; // pm-AMM swap fee on the tUSD leg
const MIN_BUY = 1;
const MAX_BUY = 250;
const SLIPPAGE = 0.05; // minOutput = 95% of the quote
const FAUCET_CAP = 50; // no drip while the wallet still holds this much
const FAUCET_COOLDOWN_MS = 10 * 60 * 1000;
const PRICE_TTL_MS = 15 * 1000;

let ctx = null;
function context() {
  if (ctx) return ctx;
  const conn = chain.connection();
  const kp = chain.loadKeypair();
  // TUSD_MINT for hosting, where data/devnet.json may not ship with the server code.
  const mint = process.env.TUSD_MINT || chain.loadState().collateralMint;
  if (!mint) throw new Error("no tUSD mint: run `npm run devnet:setup` or set TUSD_MINT");
  ctx = { conn, kp, mint: new PublicKey(mint), pm: chain.client(conn, kp, mint) };
  return ctx;
}

// Every market the keeper created, read from the chain (authority = keeper), so
// the app needs no state file and sees markets opened anywhere. Cached 10 s.
const MARKETS_TTL_MS = 10 * 1000;
let marketsCache = null;
async function keeperMarkets({ fresh = false } = {}) {
  if (!fresh && marketsCache && Date.now() - marketsCache.at < MARKETS_TTL_MS) return marketsCache.list;
  const { pm, kp } = context();
  const all = await pm.program.account.market.all([{ memcmp: { offset: 8, bytes: kp.publicKey.toBase58() } }]);
  const list = all
    .map(({ publicKey, account }) => {
      const id = idFromName(decodeName(account.name));
      if (!id) return null;
      const start = account.startTs.toNumber();
      const end = account.endTs.toNumber();
      return { address: publicKey.toBase58(), id, account, startTs: start, endTs: end, demo: end - start < 86400 };
    })
    .filter(Boolean);
  marketsCache = { at: Date.now(), list };
  return list;
}

// Only markets the keeper opened can be traded through the relay.
async function ourMarket(address) {
  let m = (await keeperMarkets()).find((x) => x.address === address);
  if (!m) m = (await keeperMarkets({ fresh: true })).find((x) => x.address === address);
  if (!m) throw userError("Unknown market");
  return m;
}

function userError(message) {
  const e = new Error(message);
  e.status = 400;
  return e;
}

function pubkey(s, what = "wallet") {
  try {
    return new PublicKey(s);
  } catch {
    throw userError(`Bad ${what} address`);
  }
}

// --- live prices -----------------------------------------------------------

// Pool state as of `nowSecs`. The stored reserves are from the last trade; since
// then liquidity has decayed as √(time left), and reserves shrink with it at a
// constant price, so scale them by √(left now / left at last accrual).
function priceOf(acc, nowSecs) {
  const end = acc.endTs.toNumber();
  const rem = Math.max(end - nowSecs, 1);
  const remLast = Math.max(end - acc.lastAccrualTs.toNumber(), 1);
  const k = Math.sqrt(Math.min(rem / remLast, 1));
  const x = math.i80f48ToNumber(acc.reserveYes) * k;
  const y = math.i80f48ToNumber(acc.reserveNo) * k;
  const lEff = math.i80f48ToNumber(acc.lZero) * Math.sqrt(rem);
  return { x, y, lEff, price: math.priceFromReserves(x, y, lEff) };
}

let priceCache = null;
// { [address]: { id, demo, price, resolved, outcome, startTs, endTs } } for every keeper market.
// The program stores winning_side as 1 = YES, 2 = NO.
async function livePrices() {
  if (priceCache && Date.now() - priceCache.at < PRICE_TTL_MS) return priceCache.data;
  const now = Date.now() / 1000;
  const data = {};
  for (const m of await keeperMarkets()) {
    const acc = m.account;
    data[m.address] = {
      id: m.id,
      demo: m.demo,
      price: acc.resolved ? null : priceOf(acc, now).price,
      resolved: acc.resolved,
      outcome: acc.resolved ? (acc.winningSide === 1 ? "yes" : "no") : null,
      startTs: m.startTs,
      endTs: m.endTs,
    };
  }
  priceCache = { at: Date.now(), data };
  return data;
}

function invalidate() {
  priceCache = null;
  marketsCache = null;
}

// --- quotes and transactions -------------------------------------------------

function ataIx(payer, owner, mint) {
  const ata = getAssociatedTokenAddressSync(mint, owner, true);
  return { ata, ix: createAssociatedTokenAccountIdempotentInstruction(payer, ata, owner, mint) };
}

async function finish(ixs, signer) {
  const { conn, kp } = context();
  const tx = new Transaction();
  tx.add(ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }), ...ixs);
  tx.feePayer = kp.publicKey;
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
  tx.recentBlockhash = blockhash;
  tx.partialSign(kp);
  return {
    tx: tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64"),
    lastValidBlockHeight,
    signer: signer.toBase58(),
  };
}

// Buy `amount` tUSD of cover (YES) in `market` for `owner`.
async function buildBuy({ owner, market, amount }) {
  const user = pubkey(owner);
  const marketPk = pubkey(market, "market");
  const rec = await ourMarket(market);
  amount = Number(amount);
  if (!(amount >= MIN_BUY && amount <= MAX_BUY)) throw userError(`Buy between ${MIN_BUY} and ${MAX_BUY} tUSD`);

  const { conn, kp, mint, pm } = context();
  const acc = await pm.program.account.market.fetch(marketPk);
  const now = Date.now() / 1000;
  if (acc.resolved || now > acc.endTs.toNumber() - 30) throw userError("This market has closed");

  const have = await tusdBalance(conn, mint.toBase58(), user.toBase58());
  if (have < amount) throw userError(have ? `You have ${have.toFixed(2)} tUSD` : "Get test dollars first");

  const amountIn = Math.round(amount * MICRO);
  const { x, y, lEff, price } = priceOf(acc, now);
  const est = math.estimateSwapOutput(x, y, lEff, amountIn * (1 - FEE), "yes");
  const minOutput = Math.floor(est.output * (1 - SLIPPAGE));

  const yesMint = pm.yesMint(marketPk);
  const noMint = pm.noMint(marketPk);
  const ixs = [
    ataIx(kp.publicKey, user, yesMint).ix,
    ataIx(kp.publicKey, user, noMint).ix,
    ataIx(kp.publicKey, PROTOCOL_DAO, mint).ix,
    ataIx(kp.publicKey, acc.authority, mint).ix,
    await pm.ix.swap({
      signer: user,
      market: marketPk,
      direction: "usdcToYes",
      amountIn,
      minOutput,
      creatorAuthority: acc.authority,
      collateralMint: mint,
    }),
  ];
  const out = await finish(ixs, user);
  return {
    ...out,
    quote: {
      market: rec.id,
      pay: amount,
      fee: Math.round(amount * FEE * 100) / 100,
      get: Math.floor((est.output / MICRO) * 100) / 100,
      priceBefore: price,
      priceAfter: est.priceAfter,
    },
  };
}

// Claim the winning side of a settled market for `owner`.
async function buildClaim({ owner, market }) {
  const user = pubkey(owner);
  const marketPk = pubkey(market, "market");
  const rec = await ourMarket(market);
  const { conn, kp, mint, pm } = context();
  const acc = await pm.program.account.market.fetch(marketPk);
  if (!acc.resolved) throw userError("This market hasn't settled yet");
  const winMint = acc.winningSide === 1 ? pm.yesMint(marketPk) : pm.noMint(marketPk);
  const winAta = getAssociatedTokenAddressSync(winMint, user, true);
  let held = 0;
  try {
    held = Number((await conn.getTokenAccountBalance(winAta)).value.uiAmount);
  } catch {}
  if (!held) throw userError("Nothing to claim in this market");

  const ixs = [
    ataIx(kp.publicKey, user, pm.yesMint(marketPk)).ix,
    ataIx(kp.publicKey, user, pm.noMint(marketPk)).ix,
    ataIx(kp.publicKey, user, mint).ix,
    await pm.ix.claimWinnings({ signer: user, market: marketPk, collateralMint: mint }),
  ];
  return { ...(await finish(ixs, user)), claim: { market: rec.id, amount: held } };
}

// Forward a transaction the user has signed. It must be fully signed and still
// carry a valid keeper signature, i.e. be exactly a message built above.
async function submit(base64) {
  const { conn, kp } = context();
  let tx;
  try {
    tx = Transaction.from(Buffer.from(String(base64), "base64"));
  } catch {
    throw userError("Not a transaction");
  }
  if (!tx.feePayer || !tx.feePayer.equals(kp.publicKey)) throw userError("Not a Raincheck transaction");
  if (!tx.verifySignatures(true)) throw userError("Signature check failed");
  let sig;
  try {
    sig = await conn.sendRawTransaction(tx.serialize(), { skipPreflight: false });
  } catch (err) {
    const logs = (err.transactionLogs || err.logs || []).join("\n");
    if (/SlippageExceeded/.test(logs)) throw userError("The price moved before your order landed. Try again.");
    if (/blockhash not found|expired/i.test(String(err.message))) throw userError("That took too long to sign. Try again.");
    throw err;
  }
  const res = await conn.confirmTransaction(sig, "confirmed");
  if (res.value.err) throw userError(`Transaction failed: ${JSON.stringify(res.value.err)}`);
  invalidate();
  return { signature: sig, url: chain.explorerTx(sig) };
}

// --- faucet and account view ------------------------------------------------

const lastDrip = new Map();
async function faucet(owner) {
  const user = pubkey(owner);
  const { conn, kp, mint } = context();
  const key = user.toBase58();
  const have = await tusdBalance(conn, mint.toBase58(), key);
  if (have >= FAUCET_CAP) throw userError(`You already have ${have.toFixed(2)} tUSD`);
  const last = lastDrip.get(key);
  if (last && Date.now() - last < FAUCET_COOLDOWN_MS) throw userError("One top-up every 10 minutes");
  lastDrip.set(key, Date.now());
  const { signature } = await dripTusd(conn, kp, mint.toBase58(), key, DRIP_TUSD);
  return { amount: DRIP_TUSD, signature, url: chain.explorerTx(signature), balance: have + DRIP_TUSD };
}

// tUSD balance and cover held in every keeper market.
async function account(owner) {
  const user = pubkey(owner);
  const { conn, mint, pm } = context();
  const [tokens, prices] = await Promise.all([
    conn.getParsedTokenAccountsByOwner(user, { programId: new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA") }),
    livePrices(),
  ]);
  const bal = new Map(tokens.value.map((t) => [t.account.data.parsed.info.mint, Number(t.account.data.parsed.info.tokenAmount.uiAmount)]));
  const positions = [];
  for (const [address, p] of Object.entries(prices)) {
    const yes = bal.get(pm.yesMint(new PublicKey(address)).toBase58()) || 0;
    if (yes <= 0) continue;
    positions.push({
      address,
      id: p.id,
      demo: p.demo,
      cover: yes,
      price: p.price,
      resolved: p.resolved,
      outcome: p.outcome,
      claimable: p.resolved && p.outcome === "yes",
      endTs: p.endTs,
    });
  }
  return { owner: user.toBase58(), tusd: bal.get(mint.toBase58()) || 0, positions };
}

async function keeperSol() {
  const { conn, kp } = context();
  return (await conn.getBalance(kp.publicKey)) / LAMPORTS_PER_SOL;
}

module.exports = { context, keeperMarkets, ourMarket, invalidate, userError, livePrices, buildBuy, buildClaim, submit, faucet, account, keeperSol, MIN_BUY, MAX_BUY };
