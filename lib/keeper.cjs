// Keeper planning: which markets to open and which to settle. Pure functions,
// no network, so they can be tested offline. scripts/keeper.cjs does the sends.

const { getTown } = require("./towns.cjs");
const { settleAfter, weekCloseTs, parseMarketId, weekEnd } = require("./weeks.cjs");
const { localToday } = require("./forecast.cjs");

// The pm-AMM rejects markets of 300 s or less, checked against the chain clock,
// which can run a few seconds ahead of ours. 360 s leaves a margin.
const MIN_DURATION_SECS = 360;
const NAME_PREFIX = "Raincheck ";
const DEFAULT_SEED_TUSD = 500;

function onchainName(id) {
  const name = `${NAME_PREFIX}${id}`;
  if (Buffer.byteLength(name) > 64) throw new Error(`market name too long: ${name}`);
  return name;
}

function idFromName(name) {
  return name.startsWith(NAME_PREFIX) ? name.slice(NAME_PREFIX.length) : null;
}

const nowSecs = (now) => Math.floor(now.getTime() / 1000);

// Markets from odds.json whose week has not started yet (in the town's own
// calendar) and that the keeper has not opened. Each runs until the week closes.
function planOpen({ odds, state, now = new Date(), seedTusd = DEFAULT_SEED_TUSD }) {
  const opened = new Set(Object.values(state.markets || {}).filter((m) => !m.demo).map((m) => m.id));
  const plan = [];
  for (const m of odds.markets) {
    const tz = getTown(m.town).tz;
    if (opened.has(m.id)) continue;
    if (m.start <= localToday(tz, now)) continue; // already started: opening at history odds would be stale
    const closeTs = weekCloseTs(m.end, tz);
    const durationSecs = closeTs - nowSecs(now);
    if (durationSecs < MIN_DURATION_SECS) continue;
    plan.push({
      id: m.id,
      name: onchainName(m.id),
      threshold: m.threshold,
      initialPriceBps: m.initialPriceBps,
      depositUsdc: seedTusd,
      durationSecs,
      closeTs,
      demo: false,
    });
  }
  return plan;
}

// A short market on a week that has already ended, for the live demo: it
// opens now, closes after `durationSecs`, and can be settled straight away.
function planDemo({ odds, id, durationSecs = MIN_DURATION_SECS, now = new Date(), seedTusd = DEFAULT_SEED_TUSD }) {
  const m = odds.markets.find((x) => x.id === id);
  if (!m) throw new Error(`${id} is not in data/odds.json (build odds for that week first)`);
  if (durationSecs < MIN_DURATION_SECS) throw new Error(`duration must be at least ${MIN_DURATION_SECS}s`);
  return {
    id,
    name: onchainName(id),
    threshold: m.threshold,
    initialPriceBps: m.initialPriceBps,
    depositUsdc: seedTusd,
    durationSecs,
    closeTs: nowSecs(now) + durationSecs,
    demo: true,
  };
}

// Opened, unresolved markets whose data is ready and whose pool has closed.
function planSettle({ state, now = new Date() }) {
  const t = nowSecs(now);
  return Object.entries(state.markets || {})
    .filter(([, m]) => !m.resolved)
    .map(([pda, m]) => {
      const { startDate } = parseMarketId(m.id);
      const dataReady = Math.floor(settleAfter(weekEnd(startDate)).getTime() / 1000);
      return { pda, ...m, dueAt: Math.max(dataReady, m.closeTs + 5) };
    })
    .filter((m) => t >= m.dueAt);
}

module.exports = { MIN_DURATION_SECS, NAME_PREFIX, DEFAULT_SEED_TUSD, onchainName, idFromName, planOpen, planDemo, planSettle };
