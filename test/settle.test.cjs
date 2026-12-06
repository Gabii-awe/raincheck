const test = require("node:test");
const assert = require("node:assert/strict");
const settle = require("../lib/settle.cjs");

const fixture = require("./fixtures/archive-lilongwe-dry-2026-11-29.json");
const clone = (x) => JSON.parse(JSON.stringify(x));
const base = { townId: "lilongwe", typeId: "dry", startDate: "2026-11-29", threshold: 10 };

test("settles a real week: 31.5 mm is not a dry week", async () => {
  const r = await settle.settleFromResponse({ ...base, json: fixture });
  assert.equal(r.market, "lilongwe-dry-2026-11-29");
  assert.equal(r.value, 31.5);
  assert.equal(r.outcome, "no");
  assert.match(r.sha256, /^[0-9a-f]{64}$/);
  assert.equal(
    r.source,
    "https://archive-api.open-meteo.com/v1/archive?latitude=-13.97&longitude=33.79&start_date=2026-11-29&end_date=2026-12-05&daily=precipitation_sum&timezone=Africa%2FBlantyre",
  );
});

test("hash ignores response noise (generationtime_ms, key order)", async () => {
  const a = await settle.settleFromResponse({ ...base, json: fixture });
  const noisy = clone(fixture);
  noisy.generationtime_ms = 123.456;
  const reordered = { daily: noisy.daily, ...noisy };
  const b = await settle.settleFromResponse({ ...base, json: reordered });
  assert.equal(a.sha256, b.sha256);
});

test("hash changes if any value changes", async () => {
  const a = await settle.settleFromResponse({ ...base, json: fixture });
  const edited = clone(fixture);
  edited.daily.precipitation_sum[3] = 8.1;
  const b = await settle.settleFromResponse({ ...base, json: edited });
  assert.notEqual(a.sha256, b.sha256);
});

test("dry week resolves yes", async () => {
  const dry = clone(fixture);
  dry.daily.precipitation_sum = [0, 1, 0, 2, 0, 3, 1];
  const r = await settle.settleFromResponse({ ...base, json: dry });
  assert.equal(r.outcome, "yes");
  assert.equal(r.value, 7);
});

test("refuses incomplete or mismatched data", async () => {
  const gap = clone(fixture);
  gap.daily.precipitation_sum[6] = null;
  await assert.rejects(settle.settleFromResponse({ ...base, json: gap }), /too early to settle/);

  const short = clone(fixture);
  short.daily.time.pop();
  short.daily.precipitation_sum.pop();
  await assert.rejects(settle.settleFromResponse({ ...base, json: short }), /do not match week/);

  await assert.rejects(
    settle.settleFromResponse({ ...base, typeId: "heat", threshold: 30, json: fixture }),
    /no daily.temperature_2m_max/,
  );
});

test("memo round-trips and fits easily in one memo instruction", async () => {
  const r = await settle.settleFromResponse({ ...base, json: fixture });
  assert.ok(Buffer.byteLength(r.memo) < 200);
  assert.deepEqual(settle.parseMemo(r.memo), {
    market: "lilongwe-dry-2026-11-29",
    outcome: "no",
    value: 31.5,
    sha256: r.sha256,
  });
  assert.equal(settle.parseMemo("hello"), null);
});

test("recompute catches a tampered snapshot or a wrong outcome", async () => {
  const r = await settle.settleFromResponse({ ...base, json: fixture });
  const ok = await settle.verifySnapshot({ snapshot: r.snapshot, memo: r.memo, threshold: 10 });
  assert.deepEqual(ok, { hashOk: true, outcomeOk: true, outcome: "no" });

  const tampered = r.snapshot.replace("9.4", "0.4");
  const bad = await settle.verifySnapshot({ snapshot: tampered, memo: r.memo, threshold: 10 });
  assert.equal(bad.hashOk, false);

  const lie = r.memo.replace(" no ", " yes ");
  const wrong = await settle.verifySnapshot({ snapshot: r.snapshot, memo: lie, threshold: 10 });
  assert.equal(wrong.hashOk, true);
  assert.equal(wrong.outcomeOk, false);
});

test("settleMarket waits for the settle time and fetches the pinned URL", async () => {
  let fetched;
  const fetcher = async (url) => {
    fetched = url;
    return fixture;
  };
  const market = "lilongwe-dry-2026-11-29";
  await assert.rejects(
    settle.settleMarket({ market, threshold: 10, now: new Date("2026-12-06T05:59:59Z"), fetcher }),
    /settles after 2026-12-06T06:00:00.000Z/,
  );
  const r = await settle.settleMarket({ market, threshold: 10, now: new Date("2026-12-06T06:00:00Z"), fetcher });
  assert.equal(fetched, r.source);
  assert.equal(r.outcome, "no");
});
