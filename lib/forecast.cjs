// Forecast odds for a market. Days of the week already past come from the
// archive (the same source settlement uses); the rest come from each of the 31
// GFS ensemble members. Fair value = the share of members whose week ends YES.

const { getTown, getType } = require("./towns.cjs");
const { archiveUrl, ensembleUrl, fetchJson, ensembleMembers } = require("./openmeteo.cjs");
const { ensembleProbability, toBps, weekValue } = require("./odds.cjs");
const { addDays, weekDates, parseMarketId } = require("./weeks.cjs");

const FORECAST_DAYS = 16;

// "Today" in the town's own calendar.
function localToday(tz, now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(now);
}

async function fairValue({ market, threshold, now = new Date(), fetcher = fetchJson }) {
  const { townId, typeId, startDate } = parseMarketId(market);
  const town = getTown(townId);
  const type = getType(typeId);
  const dates = weekDates(startDate);
  const today = localToday(town.tz, now);
  const pastDates = dates.filter((d) => d < today);

  let observed = [];
  if (pastDates.length) {
    const json = await fetcher(archiveUrl(town, type.variable, pastDates[0], pastDates.at(-1)));
    observed = json.daily[type.variable];
    if (observed.some((v) => v === null)) throw new Error(`archive has gaps for ${pastDates.join(", ")}`);
  }
  if (pastDates.length === dates.length) {
    return { market, threshold, observedDays: pastDates.length, observed, p: null, note: "week is over" };
  }

  const ens = ensembleMembers(await fetcher(ensembleUrl(town, type.variable, FORECAST_DAYS)), type.variable);
  const firstFuture = dates[pastDates.length];
  const offset = ens.dates.indexOf(firstFuture);
  if (offset === -1) throw new Error(`ensemble starts ${ens.dates[0]}, need ${firstFuture}`);
  const members = ens.members.map((m) => m.slice(offset));
  const { p, yes, n } = ensembleProbability(typeId, threshold, observed, members);
  // Each run's whole-week value (measured days + that run's forecast), for charts.
  const remaining = dates.length - pastDates.length;
  const values = members
    .map((mm) => mm.slice(0, remaining))
    .filter((tail) => tail.length === remaining && tail.every((v) => v !== null && v !== undefined))
    .map((tail) => Math.round(weekValue(typeId, [...observed, ...tail]) * 10) / 10);
  return {
    market,
    threshold,
    observedDays: pastDates.length,
    observed,
    forecastFrom: firstFuture,
    forecastTo: addDays(firstFuture, dates.length - pastDates.length - 1),
    p,
    yes,
    n,
    values,
    bps: toBps(p),
  };
}

module.exports = { FORECAST_DAYS, localToday, fairValue };
