// Date helpers. All dates are "YYYY-MM-DD" strings in the town's local calendar
// (Open-Meteo returns daily values for local days when `timezone` is set).

const { WEEK_DAYS } = require("./towns.cjs");

function addDays(date, n) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function weekEnd(startDate) {
  return addDays(startDate, WEEK_DAYS - 1);
}

function weekDates(startDate) {
  return Array.from({ length: WEEK_DAYS }, (_, i) => addDays(startDate, i));
}

// The Monday on or after `date`.
function nextMonday(date) {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(date, (8 - day) % 7);
}

function todayUtc(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

// Settlement waits until 06:00 UTC the day after the week ends, so the last
// local day (UTC+2 in our towns) is complete and Open-Meteo has updated.
function settleAfter(endDate) {
  return new Date(`${addDays(endDate, 1)}T06:00:00Z`);
}

function marketId(townId, typeId, startDate) {
  return `${townId}-${typeId}-${startDate}`;
}

function parseMarketId(id) {
  const m = /^([a-z]+)-([a-z]+)-(\d{4}-\d{2}-\d{2})$/.exec(id);
  if (!m) throw new Error(`bad market id "${id}" (want town-type-YYYY-MM-DD)`);
  return { townId: m[1], typeId: m[2], startDate: m[3] };
}

// Minutes east of UTC for `tz` on `date` (e.g. 120 for Africa/Harare).
function tzOffsetMinutes(tz, date) {
  const name = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "longOffset" })
    .formatToParts(new Date(`${date}T12:00:00Z`))
    .find((p) => p.type === "timeZoneName").value; // "GMT+02:00" or "GMT"
  const m = /GMT([+-])(\d{2}):(\d{2})/.exec(name);
  return m ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : 0;
}

// The moment the week ends: local midnight after its last day. Trading stops here.
function weekCloseTs(endDate, tz) {
  const next = addDays(endDate, 1);
  return Math.floor(Date.parse(`${next}T00:00:00Z`) / 1000) - tzOffsetMinutes(tz, next) * 60;
}

module.exports = {
  addDays,
  weekEnd,
  weekDates,
  nextMonday,
  todayUtc,
  settleAfter,
  marketId,
  parseMarketId,
  tzOffsetMinutes,
  weekCloseTs,
};
