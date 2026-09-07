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

// --- colori dei confronti fra paesi ------------------------------------------------------------
// Dove ci sono altri paesi l'Italia si disegna in azzurro, "siamo gli Azzurri": e' il Blu Italia
// primario del design system della Pubblica Amministrazione (Designers Italia, scala Blu Italia,
// tinta 7). Il verde #164f36 e' il colore del sito, non il colore dell'Italia: resta su tutte le
// pagine dove altri paesi non compaiono (home, regioni, pensioni, debito in euro, lavoro).
export const ITALY_COLOR = "#0066cc";
// Gli aggregati (UE-27, area euro) stanno sul grigio neutro e si distinguono dal tratto
// (tratteggiato o punteggiato): non sono paesi e non devono sembrarlo.
export const AGGREGATE_COLOR = "#5f6c65";
// Quattro tinte per gli altri paesi: viola, mattone, ocra, verde smeraldo. Nessun blu e nessun
// azzurro, cosi' l'unica linea azzurra resta l'Italia; nessun rosso, che nel sito e' il rosso
// della bandiera (#b64b3e) e la linea del puntatore nei tooltip.
// Verificata con il validatore della skill dataviz:
//   node validate_palette.js "#0066cc,#76388d,#8d2e12,#c17501,#0da26b,#5f6c65" --mode light --pairs all --surface "#f7f5ef"
// Esito: CVD separation PASS (peggior coppia #0da26b/#c17501, deltaE 9,4 in deuteranopia),
// Normal-vision floor PASS (peggior coppia #5f6c65/#0da26b, deltaE 16,4), Contrast vs surface
// PASS. Il verdetto complessivo resta FAILED per il solo Chroma floor di #5f6c65, che e' grigio
// per scelta: gli aggregati non sono paesi. Senza il grigio la stessa palette da' ALL CHECKS PASS.
// Cinque tinte non reggono: le uniche combinazioni valide mettevano insieme due rosa e un rosso,
// con margini appena sopra la soglia. Meglio quattro paesi per volta che colori confondibili.
export const COUNTRY_PALETTE = ["#76388d", "#8d2e12", "#c17501", "#0da26b"];
// Il colore segue il paese su tutte le pagine: la Germania e' viola su /europa come su /crescita.
export const COUNTRY_COLORS = { DE: "#76388d", FR: "#8d2e12", ES: "#c17501", NL: "#0da26b" };
// Assegna una tinta a ogni paese selezionato. I paesi della mappa prendono sempre la loro, anche
// se la teneva un paese senza tinta fissa: e' l'unico caso in cui una linea gia' disegnata cambia
// colore. Gli altri tengono quella che avevano e chi resta prende la prima libera, cosi'
// aggiungere o togliere una linea non ricolora le altre. Italia e aggregati hanno colori propri e
// non consumano la palette; finite le tinte il selettore blocca l'aggiunta (il limite e' la
// lunghezza di COUNTRY_PALETTE).
export function assignCountryColors(geos, previous = new Map()) {
  const colors = new Map();
  const pool = [...COUNTRY_PALETTE];
  const take = color => { pool.splice(pool.indexOf(color), 1); return color; };
  const list = geos.filter(geo => geo !== "IT" && !AGGREGATES.includes(geo));
  for (const geo of list) if (pool.includes(COUNTRY_COLORS[geo])) colors.set(geo, take(COUNTRY_COLORS[geo]));
  for (const geo of list) if (!colors.has(geo) && pool.includes(previous.get(geo))) colors.set(geo, take(previous.get(geo)));
  for (const geo of list) if (!colors.has(geo) && pool.length) colors.set(geo, pool.shift());
  return colors;
}
