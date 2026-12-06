// Towns Raincheck sells cover for, and the two market types.
// Coordinates are the town centre; Open-Meteo snaps them to its grid cell.

const TOWNS = {
  lilongwe: { name: "Lilongwe", country: "Malawi", lat: -13.97, lon: 33.79, tz: "Africa/Blantyre" },
  harare: { name: "Harare", country: "Zimbabwe", lat: -17.83, lon: 31.05, tz: "Africa/Harare" },
  lusaka: { name: "Lusaka", country: "Zambia", lat: -15.39, lon: 28.32, tz: "Africa/Lusaka" },
};

// dry:  YES if the 7-day rain total is BELOW `threshold` mm.
// heat: YES if the 7-day mean of daily max temperature is ABOVE `threshold` °C.
const MARKET_TYPES = {
  dry: { variable: "precipitation_sum", unit: "mm", aggregate: "sum", compare: "below", defaultThreshold: 10 },
  heat: { variable: "temperature_2m_max", unit: "°C", aggregate: "mean", compare: "above", defaultThreshold: null },
};

const WEEK_DAYS = 7;

function getTown(id) {
  const town = TOWNS[id];
  if (!town) throw new Error(`unknown town "${id}" (known: ${Object.keys(TOWNS).join(", ")})`);
  return town;
}

function getType(id) {
  const type = MARKET_TYPES[id];
  if (!type) throw new Error(`unknown market type "${id}" (known: ${Object.keys(MARKET_TYPES).join(", ")})`);
  return type;
}

module.exports = { TOWNS, MARKET_TYPES, WEEK_DAYS, getTown, getType };
