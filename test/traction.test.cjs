const test = require("node:test");
const assert = require("node:assert");
const { classify, summarize } = require("../lib/traction.cjs");

const MINT = "Mint1";
const KEEPER = "Keeper1";
const DAO = "Dao1";
const bal = (owner, amount) => ({ mint: MINT, owner, uiTokenAmount: { amount: String(amount * 1e6) } });
const tx = ({ logs, pre, post, signers, err = null }) => ({
  blockTime: 1,
  meta: { err, logMessages: logs, preTokenBalances: pre, postTokenBalances: post },
  transaction: { message: { accountKeys: signers.map((s) => ({ pubkey: s, signer: true })) } },
});
const ctx = { mint: MINT, keeper: KEEPER, dao: DAO };

test("a buy counts the user's tUSD as volume and both fee halves as fees", () => {
  const e = classify(
    tx({
      logs: ["Program log: Instruction: Swap"],
      signers: [KEEPER, "User1"],
      pre: [bal("User1", 100), bal(DAO, 0), bal(KEEPER, 50)],
      post: [bal("User1", 90), bal(DAO, 0.1), bal(KEEPER, 50.1)],
    }),
    ctx,
  );
  assert.deepStrictEqual({ ...e, fees: Math.round(e.fees * 100) / 100 }, { kind: "trade", user: "User1", amount: 10, fees: 0.2, time: 1 });
});

test("claims, failed transactions and keeper-only transactions", () => {
  const claim = classify(
    tx({ logs: ["Program log: Instruction: ClaimWinnings"], signers: [KEEPER, "User1"], pre: [bal("User1", 90)], post: [bal("User1", 108.96)] }),
    ctx,
  );
  assert.strictEqual(claim.kind, "claim");
  assert.strictEqual(Math.round(claim.amount * 100) / 100, 18.96);
  assert.strictEqual(classify(tx({ logs: ["Program log: Instruction: Swap"], signers: [KEEPER], pre: [], post: [] }), ctx), null);
  assert.strictEqual(classify(tx({ logs: ["Program log: Instruction: Swap"], signers: [KEEPER, "U"], pre: [], post: [], err: {} }), ctx), null);
  assert.strictEqual(classify(tx({ logs: ["Program log: Instruction: ResolveMarket"], signers: [KEEPER], pre: [], post: [] }), ctx), null);
});

test("summarize separates the team's own wallets", () => {
  const events = [
    { kind: "trade", user: "Team1", amount: 10, fees: 0.2 },
    { kind: "trade", user: "User1", amount: 5, fees: 0.1 },
    { kind: "claim", user: "User1", amount: 9 },
  ];
  const s = summarize(events, { team: ["Team1"] });
  assert.deepStrictEqual(s.all, { users: 2, trades: 2, volume: 15, fees: 0.3, claims: 1, paidOut: 9 });
  assert.deepStrictEqual(s.outsideTeam, { users: 1, trades: 1, volume: 5, fees: 0.1, claims: 1, paidOut: 9 });
});
