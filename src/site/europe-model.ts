// Pure model shared by the static client and pipeline tests. Missing is never zero.
export const COUNTRIES = [
  "AT",
  "BE",
  "BG",
  "HR",
  "CY",
  "CZ",
  "DK",
  "EE",
  "FI",
  "FR",
  "DE",
  "EL",
  "HU",
  "IE",
  "IT",
  "LV",
  "LT",
  "LU",
  "MT",
  "NL",
  "PL",
  "PT",
  "RO",
  "SK",
  "SI",
  "ES",
  "SE"
];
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
  return {
    value: Number.isFinite(amount.value) && Number.isFinite(population.value) && population.value > 0 ? (amount.value * 1_000_000) / population.value : null,
    flag
  };
}
export function historyYears(snapshot, metric, unit, geos) {
  const sourceUnit = unit === "perCapita" ? "MIO_EUR" : unit === "gdp" ? "PC_GDP" : "PC_TOT";
  const years = geos.flatMap(geo => Object.keys(snapshot.series?.[metric]?.[sourceUnit]?.[geo] ?? {}).map(Number));
  if (!years.length) return [];
  const start = Math.min(...years),
    end = Math.max(...years);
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
  return {
    rows: rows.map((row, i) => {
      if (i === 0 || key(row) !== key(rows[i - 1])) rank = i + 1;
      return { ...row, rank, tied: rows.some((other, j) => j !== i && key(other) === key(row)) };
    }),
    missing: all.filter(row => !Number.isFinite(row.value)).map(row => row.geo)
  };
}

// Keep the original EU positions when Italy sits outside the first five.
export function featuredCountries(rows) {
  const first = rows.slice(0, 5);
  const italy = rows.find(row => row.geo === "IT");
  return italy && !first.some(row => row.geo === "IT") ? [...first.slice(0, 4), italy] : first;
}

// --- colori dei confronti fra paesi ------------------------------------------------------------
// Le tinte non stanno piu' qui: questo file e' un modello puro, importato anche dagli script di
// sync e dai test, dove non c'e' un DOM da cui leggere il CSS. I colori (azzurro dell'Italia,
// grigio degli aggregati, le quattro tinte dei paesi e la mappa paese-tinta) stanno in
// public/theme.js, che li legge dal blocco :root di public/styles.css.
//
// Assegna una tinta a ogni paese selezionato, data la palette. I paesi con una tinta fissa
// (`fixed`, la mappa DE/FR/ES/NL di theme.js) prendono sempre la loro, anche se la teneva un
// paese senza tinta fissa: e' l'unico caso in cui una linea gia' disegnata cambia colore. Gli
// altri tengono quella che avevano e chi resta prende la prima libera, cosi' aggiungere o
// togliere una linea non ricolora le altre. Italia e aggregati hanno colori propri e non
// consumano la palette; finite le tinte il selettore blocca l'aggiunta (il limite e' la
// lunghezza di `palette`).
export function assignCountryColors(geos, previous, palette, fixed) {
  const colors = new Map();
  const pool = [...palette];
  const take = color => {
    pool.splice(pool.indexOf(color), 1);
    return color;
  };
  const list = geos.filter(geo => geo !== "IT" && !AGGREGATES.includes(geo));
  for (const geo of list) if (pool.includes(fixed[geo])) colors.set(geo, take(fixed[geo]));
  for (const geo of list) if (!colors.has(geo) && pool.includes(previous.get(geo))) colors.set(geo, take(previous.get(geo)));
  for (const geo of list) if (!colors.has(geo) && pool.length) colors.set(geo, pool.shift());
  return colors;
}
