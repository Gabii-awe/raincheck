// Odds engine: turns weather history and ensemble forecasts into the
// probability a Raincheck market resolves YES.
//
// Two numbers per market:
//   historical  – how often this town × week × type was YES over the last 30 years.
//                 This seeds the pm-AMM pool (`initialPriceBps`).
//   fair value  – observed days so far + each ensemble member's forecast for the
//                 remaining days; the share of members that end YES.

const { WEEK_DAYS, getType } = require("./towns.cjs");

// pm-AMM accepts initialPriceBps in 100..9900 (1%..99%).
const MIN_BPS = 100;
const MAX_BPS = 9900;

function aggregate(values, how) {
  if (!values.length) throw new Error("aggregate: no values");
  if (values.some((v) => v === null || v === undefined || Number.isNaN(v))) {
    throw new Error("aggregate: missing value");
  }
  const sum = values.reduce((a, b) => a + b, 0);
  if (how === "sum") return sum;
  if (how === "mean") return sum / values.length;
  throw new Error(`aggregate: unknown "${how}"`);
}

// Strict comparison: a dry week at exactly the threshold is NOT dry.
function isYes(typeId, threshold, value) {
  const type = getType(typeId);
  if (type.compare === "below") return value < threshold;
  if (type.compare === "above") return value > threshold;
  throw new Error(`isYes: unknown compare "${type.compare}"`);
}

function weekValue(typeId, values) {
  return aggregate(values, getType(typeId).aggregate);
}

// Calendar distance in days between two month-day pairs, wrapping the year end
// (Dec 28 and Jan 3 are 6 days apart).
function monthDayDistance(a, b) {
  const doy = (md) => {
    const [m, d] = md.split("-").map(Number);
    return Math.round((Date.UTC(2001, m - 1, d) - Date.UTC(2001, 0, 1)) / 86400000);
  };
  const diff = Math.abs(doy(a) - doy(b));
  return Math.min(diff, 365 - diff);
}

// Every 7-day window in `history` that starts within ±`spreadDays` calendar days
// of `startMonthDay` (e.g. "12-14"), in any year. Windows with gaps are skipped.
function historicalWindows(history, typeId, startMonthDay, spreadDays = 7) {
  const type = getType(typeId);
  const times = history.daily.time;
  const vals = history.daily[type.variable];
  if (!times || !vals) throw new Error(`history has no daily.${type.variable}`);
  const out = [];
  for (let i = 0; i + WEEK_DAYS <= times.length; i++) {
    if (monthDayDistance(times[i].slice(5), startMonthDay) > spreadDays) continue;
    const window = vals.slice(i, i + WEEK_DAYS);
    if (window.some((v) => v === null || v === undefined)) continue;
    out.push({ start: times[i], value: weekValue(typeId, window) });
  }
  return out;
}

function historicalProbability(history, typeId, threshold, startMonthDay, spreadDays = 7) {
  const windows = historicalWindows(history, typeId, startMonthDay, spreadDays);
  if (!windows.length) throw new Error(`no historical windows near ${startMonthDay}`);
  const yes = windows.filter((w) => isYes(typeId, threshold, w.value)).length;
  return { p: yes / windows.length, yes, n: windows.length };
}

// The heat line for a town and season: the `pct` percentile of weekly mean max temp.
function percentileThreshold(history, typeId, startMonthDay, pct = 0.9, spreadDays = 7) {
  const values = historicalWindows(history, typeId, startMonthDay, spreadDays)
    .map((w) => w.value)
    .sort((a, b) => a - b);
  if (!values.length) throw new Error(`no historical windows near ${startMonthDay}`);
  const idx = Math.min(values.length - 1, Math.floor(pct * values.length));
  return Math.round(values[idx] * 10) / 10;
}

// Ensemble fair value. `observed` = values for the days of the week already past
// (may be empty); `memberForecasts` = one array per ensemble member covering the
// remaining days, in order. Members with missing values are dropped.
function ensembleProbability(typeId, threshold, observed, memberForecasts) {
  const remaining = WEEK_DAYS - observed.length;
  if (remaining < 0) throw new Error("more observed days than a week");
  let yes = 0;
  let used = 0;
  for (const member of memberForecasts) {
    const tail = member.slice(0, remaining);
    if (tail.length < remaining || tail.some((v) => v === null || v === undefined)) continue;
    used++;
    if (isYes(typeId, threshold, weekValue(typeId, [...observed, ...tail]))) yes++;
  }
  if (!used) throw new Error("no usable ensemble members");
  return { p: yes / used, yes, n: used };
}

function toBps(p) {
  const bps = Math.round(p * 10000);
  return Math.max(MIN_BPS, Math.min(MAX_BPS, bps));
}

module.exports = {
  MIN_BPS,
  MAX_BPS,
  aggregate,
  isYes,
  weekValue,
  monthDayDistance,
  historicalWindows,
  historicalProbability,
  percentileThreshold,
  ensembleProbability,
  toBps,
};
