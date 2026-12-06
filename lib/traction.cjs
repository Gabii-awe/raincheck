// Traction from the chain: who traded on Raincheck's pm-AMM markets, how much,
// and what fees the pool earned. Pure functions over parsed transactions, so the
// counting can be tested without an RPC (scripts/traction.cjs does the fetching).

const MICRO = 1e6;

// tUSD balance change per wallet in one transaction, from the token balances
// Solana records before and after it.
function tusdDeltas(tx, mint) {
  const sum = new Map();
  const add = (list, sign) => {
    for (const b of list || []) {
      if (b.mint !== mint || !b.owner) continue;
      const v = Number(b.uiTokenAmount.amount) / MICRO;
      sum.set(b.owner, (sum.get(b.owner) || 0) + sign * v);
    }
  };
  add(tx.meta.preTokenBalances, -1);
  add(tx.meta.postTokenBalances, +1);
  return sum;
}

function signers(tx) {
  return tx.transaction.message.accountKeys.filter((k) => k.signer).map((k) => k.pubkey.toString());
}

// One market transaction → a trade, a claim, or nothing we count.
function classify(tx, { mint, keeper, dao }) {
  if (!tx || !tx.meta || tx.meta.err) return null;
  const logs = tx.meta.logMessages || [];
  const kind = logs.some((l) => l.includes("Instruction: Swap"))
    ? "trade"
    : logs.some((l) => l.includes("Instruction: ClaimWinnings"))
      ? "claim"
      : null;
  if (!kind) return null;
  const user = signers(tx).find((s) => s !== keeper);
  if (!user) return null; // the keeper trading with itself is not traction
  const d = tusdDeltas(tx, mint);
  const userDelta = d.get(user) || 0;
  const fees = kind === "trade" ? Math.max(0, d.get(dao) || 0) + Math.max(0, d.get(keeper) || 0) : 0;
  return { kind, user, amount: Math.abs(userDelta), fees, time: tx.blockTime || 0 };
}

const round = (x) => Math.round(x * 100) / 100;

// Totals over classified events, all of them and without the team's own wallets.
function summarize(events, { team = [] } = {}) {
  const teamSet = new Set(team);
  const tally = (list) => {
    const trades = list.filter((e) => e.kind === "trade");
    const claims = list.filter((e) => e.kind === "claim");
    return {
      users: new Set(list.map((e) => e.user)).size,
      trades: trades.length,
      volume: round(trades.reduce((a, e) => a + e.amount, 0)),
      fees: round(trades.reduce((a, e) => a + e.fees, 0)),
      claims: claims.length,
      paidOut: round(claims.reduce((a, e) => a + e.amount, 0)),
    };
  };
  return {
    all: tally(events),
    outsideTeam: tally(events.filter((e) => !teamSet.has(e.user))),
  };
}

module.exports = { tusdDeltas, classify, summarize };
