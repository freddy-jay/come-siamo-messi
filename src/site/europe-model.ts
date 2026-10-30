// Modello puro, condiviso dal client statico e dai test della pipeline: qui non c'è DOM.
// Un dato che manca resta mancante, non diventa mai uno zero.
import type { EuropeMetric, EuropeObservation, EuropeSnapshot, EuropeUnit } from "./types.ts";

// L'unità scelta dal lettore, che non è quella pubblicata da Eurostat: "gdp" legge PC_GDP,
// "spending" legge PC_TOT e "perCapita" è un calcolo del portale (milioni di euro divisi per
// la popolazione). Le unità dello snapshot stanno in EuropeUnit, dentro types.ts.
export type EuropeDisplayUnit = "perCapita" | "gdp" | "spending";

// Lo snapshot come lo legge questo modello: serve solo `series`, e qui può mancare. Il file
// arriva da JSON, dove nessuno garantisce che il campo ci sia: se manca la risposta è "dato
// mancante", non un'eccezione che porta giù la pagina. EuropeSnapshot resta assegnabile a
// questa forma, quindi chi chiama non cambia.
export interface EuropeSeriesHolder {
  readonly series?: EuropeSnapshot["series"] | undefined;
}

// Una riga della classifica: qui il valore c'è per forza, i paesi senza dato finiscono in
// `missing`.
export interface EuropeRankedRow {
  readonly geo: string;
  readonly value: number;
  readonly flag: string;
  readonly rank: number;
  readonly tied: boolean;
}

export interface EuropeRanking {
  readonly rows: readonly EuropeRankedRow[];
  readonly missing: readonly string[];
}

// Una riga prima della classifica: il valore può mancare.
interface EuropeCountryRow {
  readonly geo: string;
  readonly value: number | null;
  readonly flag: string;
}

// La stessa riga dopo il filtro, con il valore garantito.
interface EuropeValuedRow {
  readonly geo: string;
  readonly value: number;
  readonly flag: string;
}

export const COUNTRIES: readonly string[] = [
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
] as const;
export const AGGREGATES: readonly string[] = ["EU27_2020", "EA21"] as const;
// Le funzioni di spesa COFOG, scritte per esteso invece che generate: così l'elenco è un
// insieme chiuso di EuropeMetric, non un elenco di stringhe qualsiasi.
export const FUNCTIONS: readonly EuropeMetric[] = ["TOTAL", "GF01", "GF02", "GF03", "GF04", "GF05", "GF06", "GF07", "GF08", "GF09", "GF10"] as const;
const missing = (): EuropeObservation => ({ value: null, flag: "" });
// Un valore vale solo se c'è ed è finito: null e NaN restano fuori.
const isFiniteNumber = (value: number | null): value is number => Number.isFinite(value);
const cell = (snapshot: EuropeSeriesHolder, metric: EuropeMetric, unit: EuropeUnit, geo: string, year: number): EuropeObservation =>
  snapshot.series?.[metric]?.[unit]?.[geo]?.[year] ?? missing();
export function observation(snapshot: EuropeSeriesHolder, metric: EuropeMetric, unit: EuropeDisplayUnit, geo: string, year: number): EuropeObservation {
  if (unit === "spending" && ["debt", "TOTAL", "pensions"].includes(metric)) return missing();
  if (unit !== "perCapita") return cell(snapshot, metric, unit === "gdp" ? "PC_GDP" : "PC_TOT", geo, year);
  const amount = cell(snapshot, metric, "MIO_EUR", geo, year);
  // Il debito è di fine anno, quindi si divide per la popolazione al primo gennaio dell'anno
  // dopo. `year` è un numero e resta tale: con una stringa questa somma sarebbe una
  // concatenazione ("2020" + 1 = "20201"), la ricerca mancherebbe e il grafico disegnerebbe
  // un buco dove il dato c'è. Il numero lo garantisce il tipo, non una conversione a
  // runtime: chi chiama passa sempre un numero (europe.ts converte il valore del selettore
  // con Number()) e `Number(year)` qui sarebbe una conversione inutile, vietata dal lint.
  const populationYear: number = metric === "debt" ? year + 1 : year;
  const population = cell(snapshot, metric === "debt" ? "populationJanuary" : "populationAverage", "NR", geo, populationYear);
  const flag = [...new Set(`${amount.flag}${population.flag}`.replaceAll(" ", ""))].sort().join("");
  return {
    value: isFiniteNumber(amount.value) && isFiniteNumber(population.value) && population.value > 0 ? (amount.value * 1_000_000) / population.value : null,
    flag
  };
}
export function historyYears(snapshot: EuropeSeriesHolder, metric: EuropeMetric, unit: EuropeDisplayUnit, geos: readonly string[]): number[] {
  const sourceUnit = unit === "perCapita" ? "MIO_EUR" : unit === "gdp" ? "PC_GDP" : "PC_TOT";
  const years = geos.flatMap(geo => Object.keys(snapshot.series?.[metric]?.[sourceUnit]?.[geo] ?? {}).map(Number));
  if (!years.length) return [];
  const start = Math.min(...years),
    end = Math.max(...years);
  return Array.from({ length: end - start + 1 }, (_, i) => start + i);
}
export function availableYears(snapshot: EuropeSeriesHolder, metric: EuropeMetric, unit: EuropeDisplayUnit, geos: readonly string[]): number[] {
  return historyYears(snapshot, metric, unit, geos).filter(year => geos.every(geo => Number.isFinite(observation(snapshot, metric, unit, geo, year).value)));
}
export function ranking(snapshot: EuropeSeriesHolder, metric: EuropeMetric, unit: EuropeDisplayUnit, year: number): EuropeRanking {
  const all: EuropeCountryRow[] = COUNTRIES.map(geo => ({ geo, ...observation(snapshot, metric, unit, geo, year) }));
  // La posizione si calcola sulla cifra mostrata: due numeri che il lettore vede uguali non
  // possono finire in due posizioni diverse per un decimale che nessuno legge.
  const scale = unit === "perCapita" ? 1 : 10;
  const key = (row: EuropeValuedRow) => Math.round(row.value * scale);
  const rows = all.filter((row): row is EuropeValuedRow => isFiniteNumber(row.value)).sort((a, b) => key(b) - key(a) || a.geo.localeCompare(b.geo));
  let rank = 0;
  // La chiave della riga precedente al posto di rows[i - 1]: è nulla solo alla prima riga.
  let previousKey: number | null = null;
  return {
    rows: rows.map((row, i) => {
      const rowKey = key(row);
      if (previousKey === null || rowKey !== previousKey) rank = i + 1;
      previousKey = rowKey;
      return { ...row, rank, tied: rows.some((other, j) => j !== i && key(other) === rowKey) };
    }),
    missing: all.filter(row => !Number.isFinite(row.value)).map(row => row.geo)
  };
}

// Le due linee di contesto da nominare nella serie storica (l'Italia sopra tutti gli altri Stati):
// fra i paesi passati in `geos` (quelli disegnati chiari, senza l'Italia e senza i paesi scelti dal
// lettore), quello con il valore più alto e quello con il più basso nell'anno `year`, l'ultimo
// dell'asse. Un paese senza dato in quell'anno non concorre: un buco non è uno zero. A pari valore
// decide l'ordine alfabetico del codice, così il nome scritto non cambia da un disegno all'altro.
export function historyExtremes(
  snapshot: EuropeSeriesHolder,
  metric: EuropeMetric,
  unit: EuropeDisplayUnit,
  geos: readonly string[],
  year: number
): { readonly highest: string; readonly lowest: string } | null {
  const valued = geos
    .map(geo => ({ geo, value: observation(snapshot, metric, unit, geo, year).value }))
    .filter((row): row is { geo: string; value: number } => isFiniteNumber(row.value))
    .sort((a, b) => b.value - a.value || a.geo.localeCompare(b.geo));
  const highest = valued[0];
  const lowest = [...valued].sort((a, b) => a.value - b.value || a.geo.localeCompare(b.geo))[0];
  return highest && lowest ? { highest: highest.geo, lowest: lowest.geo } : null;
}

// I paesi della domanda di prima di /europa («E rispetto ai francesi? Ai tedeschi?»), che il confronto
// dentro /debito-pubblico tiene: l'Italia, la Francia e la Germania stanno sempre nella classifica
// breve e nella serie storica di partenza.
export const FEATURED_ANCHORS: readonly string[] = ["IT", "FR", "DE"];

// Cinque righe della classifica, nell'ordine vero: i tre paesi della domanda (quelli con un dato) e,
// fino a cinque, i primi della classifica. Prima erano i primi cinque con l'Italia al posto del
// quinto, e la Germania, undicesima per debito, non compariva.
export function featuredCountries<Row extends { readonly geo: string }>(rows: readonly Row[], size = 5): readonly Row[] {
  const picked = new Set(rows.filter(row => FEATURED_ANCHORS.includes(row.geo)).map(row => row.geo));
  for (const row of rows) {
    if (picked.size >= size) break;
    picked.add(row.geo);
  }
  return rows.filter(row => picked.has(row.geo));
}

// --- colori dei confronti fra paesi ------------------------------------------------------------
// Le tinte non stanno più qui: questo file è un modello puro, importato anche dagli script di
// sync e dai test, dove non c'è un DOM da cui leggere il CSS. I colori (azzurro dell'Italia,
// grigio degli aggregati, le quattro tinte dei paesi e la mappa paese-tinta) stanno in
// public/theme.js, che li legge dal blocco :root di public/styles.css.
//
// La tinta di ogni paese come la chiede il design system (D22): segue il paese, mai il posto in
// lista. I quattro paesi con una tinta fissa (`fixed`: Germania, Francia, Spagna, Paesi Bassi)
// prendono la loro; tutti gli altri la tinta neutra, e si riconoscono dal nome scritto in fondo
// alla linea. Con assignCountryColors la Grecia, in elenco prima della Germania, prendeva il viola
// che sulle altre pagine è della Germania. Italia e aggregati hanno colori propri e non passano
// di qui.
export function fixedCountryColors(geos: readonly string[], fixed: Readonly<Record<string, string>>, neutral: string): Map<string, string> {
  return new Map(geos.filter(geo => geo !== "IT" && !AGGREGATES.includes(geo)).map(geo => [geo, fixed[geo] ?? neutral]));
}

// Assegna una tinta a ogni paese selezionato, data la palette. I paesi con una tinta fissa
// (`fixed`, la mappa DE/FR/ES/NL di theme.js) prendono sempre la loro, anche se la teneva un
// paese senza tinta fissa: è l'unico caso in cui una linea già disegnata cambia colore. Gli
// altri tengono quella che avevano e chi resta prende la prima libera, così aggiungere o
// togliere una linea non ricolora le altre. Italia e aggregati hanno colori propri e non
// consumano la palette; finite le tinte il selettore blocca l'aggiunta (il limite è la
// lunghezza di `palette`).
export function assignCountryColors(
  geos: readonly string[],
  previous: ReadonlyMap<string, string>,
  palette: readonly string[],
  fixed: Readonly<Record<string, string>>
): Map<string, string> {
  const colors = new Map<string, string>();
  const pool = [...palette];
  const take = (color: string) => {
    pool.splice(pool.indexOf(color), 1);
    return color;
  };
  const list = geos.filter(geo => geo !== "IT" && !AGGREGATES.includes(geo));
  for (const geo of list) {
    const fixedColor = fixed[geo];
    if (fixedColor !== undefined && pool.includes(fixedColor)) colors.set(geo, take(fixedColor));
  }
  for (const geo of list) {
    const previousColor = previous.get(geo);
    if (!colors.has(geo) && previousColor !== undefined && pool.includes(previousColor)) colors.set(geo, take(previousColor));
  }
  // pool.shift() su una palette esaurita restituisce undefined e non toglie nulla: il paese
  // resta senza tinta, come quando si controllava pool.length prima di servirlo.
  for (const geo of list) {
    if (colors.has(geo)) continue;
    const free = pool.shift();
    if (free !== undefined) colors.set(geo, free);
  }
  return colors;
}

// Le voci del menu "Che cosa confrontiamo": lo snapshot pubblica anche le due serie di
// popolazione, che servono solo al calcolo per abitante.
export type EuropeChartMetric = Exclude<EuropeMetric, "populationAverage" | "populationJanuary">;
