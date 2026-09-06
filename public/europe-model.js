// Pure model shared by the static client and pipeline tests. Missing is never zero.
export const COUNTRIES = ["AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "EL", "HU", "IE", "IT", "LV", "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE"];
export const AGGREGATES = ["EU27_2020", "EA21"];
export const FUNCTIONS = ["TOTAL", ...Array.from({ length: 10 }, (_, i) => `GF${String(i + 1).padStart(2, "0")}`)];
const missing = () => ({ value: null, flag: "" });
const cell = (snapshot, metric, unit, geo, year) => snapshot.series?.[metric]?.[unit]?.[geo]?.[year] ?? missing();
export function observation(snapshot, metric, unit, geo, year) {
  if (unit === "spending" && ["debt", "TOTAL", "pensions"].includes(metric)) return missing();
  if (unit !== "perCapita") return cell(snapshot, metric, unit === "gdp" ? "PC_GDP" : "PC_TOT", geo, year);
  const amount = cell(snapshot, metric, "MIO_EUR", geo, year);
  const population = cell(snapshot, metric === "debt" ? "populationJanuary" : "populationAverage", "NR", geo, Number(year) + (metric === "debt" ? 1 : 0));
  const flag = [...new Set(`${amount.flag}${population.flag}`.replaceAll(" ", ""))].sort().join("");
  return { value: Number.isFinite(amount.value) && Number.isFinite(population.value) && population.value > 0 ? amount.value * 1_000_000 / population.value : null, flag };
}
export function historyYears(snapshot, metric, unit, geos) {
  const sourceUnit = unit === "perCapita" ? "MIO_EUR" : unit === "gdp" ? "PC_GDP" : "PC_TOT";
  const years = geos.flatMap(geo => Object.keys(snapshot.series?.[metric]?.[sourceUnit]?.[geo] ?? {}).map(Number));
  if (!years.length) return [];
  const start = Math.min(...years), end = Math.max(...years);
  return Array.from({ length: end - start + 1 }, (_, i) => start + i);
}
export function availableYears(snapshot, metric, unit, geos) {
  return historyYears(snapshot, metric, unit, geos).filter(year => geos.every(geo => Number.isFinite(observation(snapshot, metric, unit, geo, year).value)));
}
export function ranking(snapshot, metric, unit, year) {
  const all = COUNTRIES.map(geo => ({ geo, ...observation(snapshot, metric, unit, geo, year) }));
  // Rank at the displayed precision, so two equal displayed numbers cannot get different ranks.
  const scale = unit === "perCapita" ? 1 : 10;
  const key = row => Math.round(row.value * scale);
  const rows = all.filter(row => Number.isFinite(row.value)).sort((a, b) => key(b) - key(a) || a.geo.localeCompare(b.geo));
  let rank = 0;
  return { rows: rows.map((row, i) => {
    if (i === 0 || key(row) !== key(rows[i - 1])) rank = i + 1;
    return { ...row, rank, tied: rows.some((other, j) => j !== i && key(other) === key(row)) };
  }), missing: all.filter(row => !Number.isFinite(row.value)).map(row => row.geo) };
}

// Keep the original EU positions when Italy sits outside the first five.
export function featuredCountries(rows) {
  const first = rows.slice(0, 5);
  const italy = rows.find(row => row.geo === "IT");
  return italy && !first.some(row => row.geo === "IT") ? [...first.slice(0, 4), italy] : first;
}
