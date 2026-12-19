const test = require("node:test");
const assert = require("node:assert/strict");
const keeper = require("../lib/keeper.cjs");
const { memoIx, MEMO_PROGRAM_ID } = require("../lib/chain.cjs");
const { Keypair } = require("@solana/web3.js");

test("affordableOpens keeps the reserve and counts whole markets", () => {
  const { affordableOpens, RESERVE_LAMPORTS: R, OPEN_COST_LAMPORTS: C } = keeper;
  assert.equal(affordableOpens(24_475_875), 0); // the balance that stalled the keeper on Dec 15
  assert.equal(affordableOpens(R + C - 1), 0);
  assert.equal(affordableOpens(R + C), 1);
  assert.equal(affordableOpens(R + 6 * C + 5), 6);
  assert.equal(affordableOpens(1_000_000_000), 31);
});

const odds = {
  markets: [
    { id: "lilongwe-dry-2026-11-23", town: "lilongwe", type: "dry", threshold: 10, start: "2026-11-23", end: "2026-11-29", initialPriceBps: 3378 },
    { id: "lilongwe-dry-2026-12-07", town: "lilongwe", type: "dry", threshold: 10, start: "2026-12-07", end: "2026-12-13", initialPriceBps: 2778 },
    { id: "harare-heat-2026-12-07", town: "harare", type: "heat", threshold: 29.5, start: "2026-12-07", end: "2026-12-13", initialPriceBps: 1000 },
  ],
};
const SUN_EVENING = new Date("2026-12-06T17:30:00Z"); // 19:30 local, before the Dec 7 week

test("open: only weeks that haven't started, closing at local midnight after Sunday", () => {
  const plan = keeper.planOpen({ odds, state: { markets: {} }, now: SUN_EVENING, seedTusd: 200 });
  assert.deepEqual(plan.map((p) => p.id), ["lilongwe-dry-2026-12-07", "harare-heat-2026-12-07"]);
  const p = plan[0];
  assert.equal(p.name, "Raincheck lilongwe-dry-2026-12-07");
  assert.equal(p.initialPriceBps, 2778);
  assert.equal(p.depositUsdc, 200);
  assert.equal(new Date(p.closeTs * 1000).toISOString(), "2026-12-13T22:00:00.000Z");
  assert.equal(p.durationSecs, p.closeTs - Math.floor(SUN_EVENING.getTime() / 1000));
});

test("open: skips markets already opened, and weeks already under way", () => {
  const state = { markets: { PDA1: { id: "lilongwe-dry-2026-12-07", demo: false } } };
  const plan = keeper.planOpen({ odds, state, now: SUN_EVENING });
  assert.deepEqual(plan.map((p) => p.id), ["harare-heat-2026-12-07"]);

  // Monday 00:30 local = Sunday 22:30 UTC: the Dec 7 week has started in Harare.
  const monday = new Date("2026-12-06T22:30:00Z");
  assert.deepEqual(keeper.planOpen({ odds, state: { markets: {} }, now: monday }), []);
});

test("open: a demo market of the same week doesn't block the real one", () => {
  const state = { markets: { PDA1: { id: "lilongwe-dry-2026-12-07", demo: true } } };
  const plan = keeper.planOpen({ odds, state, now: SUN_EVENING });
  assert.ok(plan.some((p) => p.id === "lilongwe-dry-2026-12-07"));
});

test("demo: short market on a finished week", () => {
  const d = keeper.planDemo({ odds, id: "lilongwe-dry-2026-11-23", now: SUN_EVENING });
  assert.equal(d.demo, true);
  assert.equal(d.durationSecs, 360);
  assert.equal(d.closeTs, Math.floor(SUN_EVENING.getTime() / 1000) + 360);
  assert.throws(() => keeper.planDemo({ odds, id: "lusaka-dry-2030-01-07" }), /not in data\/odds.json/);
  assert.throws(() => keeper.planDemo({ odds, id: "lilongwe-dry-2026-11-23", durationSecs: 60 }), /at least 360/);
});

test("settle: waits for both the pool to close and the data to be ready", () => {
  const closeTs = Math.floor(Date.parse("2026-12-13T22:00:00Z") / 1000);
  const state = {
    markets: {
      A: { id: "lilongwe-dry-2026-12-07", closeTs, resolved: null },
      B: { id: "lilongwe-dry-2026-11-23", closeTs: Math.floor(SUN_EVENING.getTime() / 1000) + 300, resolved: null, demo: true },
      C: { id: "harare-heat-2026-12-07", closeTs, resolved: { outcome: "no" } },
    },
  };
  // Sunday evening: demo not closed yet, real week far off.
  assert.deepEqual(keeper.planSettle({ state, now: SUN_EVENING }), []);
  // 6 minutes later: the demo is closed and its data (Nov 23–29) was ready long ago.
  const later = new Date(SUN_EVENING.getTime() + 6 * 60 * 1000);
  assert.deepEqual(keeper.planSettle({ state, now: later }).map((m) => m.pda), ["B"]);
  // Monday 05:59 UTC: the Dec 7 pool closed at 22:00 but data isn't ready until 06:00.
  assert.deepEqual(keeper.planSettle({ state, now: new Date("2026-12-14T05:59:00Z") }).map((m) => m.pda), ["B"]);
  // 06:00 UTC: due. C is already resolved and never comes back.
  assert.deepEqual(keeper.planSettle({ state, now: new Date("2026-12-14T06:00:00Z") }).map((m) => m.pda), ["A", "B"]);
});

test("names fit the 64-byte onchain limit and round-trip", () => {
  const longest = "lilongwe-heat-2026-12-14";
  const name = keeper.onchainName(longest);
  assert.ok(Buffer.byteLength(name) <= 64);
  assert.equal(keeper.idFromName(name), longest);
  assert.equal(keeper.idFromName("Some other market"), null);
});

test("memo instruction carries the text and the keeper as signer", () => {
  const kp = Keypair.generate();
  const ix = memoIx("raincheck v1 x yes value=1 sha256=ab", kp.publicKey);
  assert.ok(ix.programId.equals(MEMO_PROGRAM_ID));
  assert.equal(ix.data.toString("utf8"), "raincheck v1 x yes value=1 sha256=ab");
  assert.equal(ix.keys[0].isSigner, true);
});
