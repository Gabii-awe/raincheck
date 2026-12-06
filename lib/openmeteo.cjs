// Open-Meteo URL builders and fetch. Free, no API key.
//
// Settlement uses the archive API. Its URL is built the same way every time
// (fixed parameter order) so the URL itself can be written onchain and
// re-fetched by anyone.

const ARCHIVE = "https://archive-api.open-meteo.com/v1/archive";
const ENSEMBLE = "https://ensemble-api.open-meteo.com/v1/ensemble";
const ENSEMBLE_MODEL = "gfs_seamless"; // 31 members (control + 30), 16 days

function archiveUrl(town, variables, startDate, endDate) {
  const daily = Array.isArray(variables) ? variables.join(",") : variables;
  return (
    `${ARCHIVE}?latitude=${town.lat}&longitude=${town.lon}` +
    `&start_date=${startDate}&end_date=${endDate}` +
    `&daily=${daily}&timezone=${encodeURIComponent(town.tz)}`
  );
}

function ensembleUrl(town, variable, forecastDays = 8) {
  return (
    `${ENSEMBLE}?latitude=${town.lat}&longitude=${town.lon}` +
    `&daily=${variable}&timezone=${encodeURIComponent(town.tz)}` +
    `&models=${ENSEMBLE_MODEL}&forecast_days=${forecastDays}`
  );
}

async function fetchJson(url, { retries = 3 } = {}) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, { headers: { accept: "application/json" } });
      const body = await res.text();
      if (!res.ok) throw new Error(`HTTP ${res.status} from ${url}: ${body.slice(0, 200)}`);
      const json = JSON.parse(body);
      if (json.error) throw new Error(`Open-Meteo error: ${json.reason}`);
      return json;
    } catch (err) {
      lastErr = err;
      if (attempt < retries) await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
    }
  }
  throw lastErr;
}

// Ensemble response → { dates, members: [[...per day], ...] } for one variable.
// Member keys look like `precipitation_sum` (control) and
// `precipitation_sum_member01` … `_member30`.
function ensembleMembers(json, variable) {
  const daily = json.daily || {};
  const keys = Object.keys(daily).filter((k) => k === variable || k.startsWith(`${variable}_member`));
  if (!keys.length) throw new Error(`ensemble response has no ${variable}`);
  keys.sort();
  return { dates: daily.time, members: keys.map((k) => daily[k]) };
}

module.exports = { ARCHIVE, ENSEMBLE, ENSEMBLE_MODEL, archiveUrl, ensembleUrl, fetchJson, ensembleMembers };
