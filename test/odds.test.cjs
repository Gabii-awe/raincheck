const test = require("node:test");
const assert = require("node:assert/strict");
const odds = require("../lib/odds.cjs");
const { ensembleMembers } = require("../lib/openmeteo.cjs");
const weeks = require("../lib/weeks.cjs");

// Synthetic history: `years` years of daily data where the value depends on the year.
function synthHistory(years, valueForYear) {
  const time = [];
  const values = [];
  for (let y = 2000; y < 2000 + years; y++) {
    let d = `${y}-01-01`;
    while (d.startsWith(String(y))) {
      time.push(d);
      values.push(valueForYear(y));
      d = weeks.addDays(d, 1);
    }
  }
  return { daily: { time, precipitation_sum: values, temperature_2m_max: values } };
}

test("aggregate sums and averages, rejects gaps", () => {
  assert.equal(odds.aggregate([1, 2, 3], "sum"), 6);
  assert.equal(odds.aggregate([1, 2, 3], "mean"), 2);
  assert.throws(() => odds.aggregate([1, null, 3], "sum"), /missing value/);
  assert.throws(() => odds.aggregate([], "sum"), /no values/);
});

test("isYes is strict at the line", () => {
  assert.equal(odds.isYes("dry", 10, 9.99), true);
  assert.equal(odds.isYes("dry", 10, 10), false);
  assert.equal(odds.isYes("heat", 30, 30), false);
  assert.equal(odds.isYes("heat", 30, 30.01), true);
});

test("monthDayDistance wraps the year end", () => {
  assert.equal(odds.monthDayDistance("12-28", "01-03"), 6);
  assert.equal(odds.monthDayDistance("12-07", "12-14"), 7);
  assert.equal(odds.monthDayDistance("06-01", "06-01"), 0);
});

test("historicalProbability counts windows near the date across years", () => {
  // Daily rain 1 mm in even years (week = 7 mm, dry) and 2 mm in odd years (14 mm, wet).
  const h = synthHistory(10, (y) => (y % 2 === 0 ? 1 : 2));
  const r = odds.historicalProbability(h, "dry", 10, "06-15", 7);
  assert.equal(r.n, 10 * 15); // 15 start days (±7) per year
  assert.equal(r.p, 0.5);
});

test("historicalWindows skips windows with missing days", () => {
  const h = synthHistory(1, () => 1);
  const i = h.daily.time.indexOf("2000-06-15");
  h.daily.precipitation_sum[i] = null;
  const w = odds.historicalWindows(h, "dry", "06-15", 7);
  // Each of the 7 windows covering June 15 is dropped; 15 - 7 = 8 remain.
  assert.equal(w.length, 8);
});

test("percentileThreshold gives a line about pct of weeks stay under", () => {
  // Year y has a flat temperature of y - 2000 (0..19).
  const h = synthHistory(20, (y) => y - 2000);
  const line = odds.percentileThreshold(h, "heat", "03-10", 0.9, 7);
  assert.equal(line, 18);
  const p = odds.historicalProbability(h, "heat", line, "03-10", 7).p;
  assert.equal(p, 0.05); // only year 19 is strictly above 18
});

test("ensembleProbability mixes observed days with member forecasts", () => {
  const observed = [0, 0, 0]; // first 3 days dry
  const members = [
    [1, 1, 1, 1], // total 4 → dry
    [3, 3, 3, 3], // 12 → wet
    [2, 2, 2, 3], // 9 → dry
    [2, null, 2, 2], // dropped
  ];
  const r = odds.ensembleProbability("dry", 10, observed, members);
  assert.deepEqual(r, { p: 2 / 3, yes: 2, n: 3 });
});

test("ensembleProbability works on a real ensemble response", () => {
  const json = require("./fixtures/ensemble-lilongwe-precip.json");
  const ens = ensembleMembers(json, "precipitation_sum");
  assert.equal(ens.members.length, 31);
  const r = odds.ensembleProbability("dry", 10, [], ens.members);
  assert.equal(r.n, 31);
  assert.ok(r.p >= 0 && r.p <= 1);
});

test("toBps clamps to the pm-AMM range 100..9900", () => {
  assert.equal(odds.toBps(0), 100);
  assert.equal(odds.toBps(1), 9900);
  assert.equal(odds.toBps(0.1944), 1944);
});

test("week helpers", () => {
  assert.equal(weeks.nextMonday("2026-12-06"), "2026-12-07"); // Sunday → Monday
  assert.equal(weeks.nextMonday("2026-12-07"), "2026-12-07"); // Monday stays
  assert.equal(weeks.weekEnd("2026-12-28"), "2027-01-03");
  assert.equal(weeks.settleAfter("2026-12-13").toISOString(), "2026-12-14T06:00:00.000Z");
  assert.deepEqual(weeks.parseMarketId("lusaka-heat-2026-12-14"), {
    townId: "lusaka",
    typeId: "heat",
    startDate: "2026-12-14",
  });
  assert.throws(() => weeks.parseMarketId("lusaka-2026-12-14"), /bad market id/);
});
