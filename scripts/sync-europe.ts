// Scarica da Eurostat le serie dei confronti europei (debito, pensioni, spesa per funzione,
// popolazione) e le riscrive in public/data/europe.json. Il JSON che arriva dalla rete entra
// come unknown e diventa una serie solo dopo i controlli di forma: qui sotto nessun campo si
// dà per buono, e ogni guasto si ferma con un errore tipizzato di scripts/errors.ts.
import { mkdir, writeFile, rename } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { COUNTRIES, AGGREGATES, FUNCTIONS, availableYears, type EuropeDisplayUnit } from "../src/site/europe-model.ts";
import { isEuropeSnapshot } from "../src/site/types.ts";
import { decodeEuropeSnapshot, encodeEuropeSnapshot } from "../src/site/europe-wire.ts";
import type { EuropeDataset, EuropeMetric, EuropeObservation, EuropeSnapshot, EuropeUnit, EurostatFlags } from "../src/site/types.ts";
import { OfficialHostError, ScriptError, SnapshotShapeError } from "./errors.ts";
// Le guardie sul JSON non fidato stanno in scripts/guards.ts: una sola versione per CKAN,
// Eurostat e i CSV, così una stretta vale per tutti gli script insieme.
import { isRecord, isUnknownArray } from "./guards.ts";

const API = "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/";
const GEOS = [...COUNTRIES, ...AGGREGATES] as const;
const OUTPUT = fileURLToPath(new URL("../public/data/europe.json", import.meta.url));

// Le grandezze che lo snapshot pubblica: le quattro serie dirette più le funzioni COFOG.
// È l'elenco che il validatore usava scritto a mano dentro la condizione.
const METRICS = ["debt", "pensions", "populationAverage", "populationJanuary", ...FUNCTIONS, "GF0107"] as const;

// Il gruppo degli interessi dentro GF01: /europa lo separa dal resto dei servizi generali. Lo legge
// solo per l'Italia e l'UE-27 e solo in % del PIL, quindi solo quello entra nello snapshot.
const INTEREST_GEOS: readonly string[] = ["IT", "EU27_2020"];

function isPublishedSpending(metric: string, geo: string, unit: EuropeUnit | undefined): boolean {
  return FUNCTIONS.some(code => code === metric) || (metric === "GF0107" && unit === "PC_GDP" && INTEREST_GEOS.includes(geo));
}

// Le grandezze di cui si pretende una copertura comune a tutti i paesi: la popolazione serve
// solo come denominatore, quindi non entra.
const COVERAGE_METRICS = ["debt", "pensions", ...FUNCTIONS] as const;

// I filtri fissati nella query: chiavi e valori sono quelli dell'API Eurostat. `unit` è
// dichiarata a parte perché non è solo un filtro, è anche l'unità con cui la serie
// finisce nello snapshot.
export type EurostatFilters = Readonly<Record<string, string>> & { readonly unit?: EuropeUnit };

// Una tavola Eurostat da scaricare: l'id con cui il portale la chiama, il codice della
// tavola e i filtri della query.
export interface EurostatSpec {
  readonly id: string;
  readonly code: string;
  readonly filters: EurostatFilters;
}

// Una singola osservazione decodificata. `metric` resta una stringa: per la spesa per
// funzione è il codice COFOG grezzo, che può essere più fine di quelli pubblicati.
export interface EurostatObservation {
  readonly metric: string;
  readonly geo: string;
  readonly year: number;
  readonly value: number | null;
  readonly flag: string;
}

// Una dimensione della tavola dopo i controlli: quante posizioni ha e in che ordine.
interface EurostatAxis {
  readonly id: string;
  readonly size: number;
  readonly codes: readonly string[];
}

// Lo snapshot mentre lo si costruisce: qui le mappe si riempiono voce per voce, poi esce
// come EuropeSnapshot, che è di sola lettura.
interface EuropeSnapshotDraft {
  readonly source: { readonly label: string; readonly retrievedAt: string; readonly datasets: EuropeDataset[] };
  readonly geographies: Record<string, string>;
  readonly series: Partial<Record<EuropeMetric, Partial<Record<EuropeUnit, Record<string, Record<string, EuropeObservation>>>>>>;
}

// Il fetch da usare: i test ne passano uno finto, la sincronizzazione vera usa quello di Node.
export type FetchLike = (input: URL, init: RequestInit) => Promise<Response>;

export const SOURCE_DATASETS: readonly EurostatSpec[] = [
  ...(["PC_GDP", "MIO_EUR"] as const).map(unit => ({
    id: `pensions_${unit}`,
    code: "spr_exp_pens",
    filters: { freq: "A", spdepb: "TOTAL", spdepm: "TOTAL", unit }
  })),
  ...(["PC_GDP", "MIO_EUR"] as const).map(unit => ({ id: `debt_${unit}`, code: "gov_10dd_edpt1", filters: { freq: "A", unit, sector: "S13", na_item: "GD" } })),
  ...(["PC_GDP", "PC_TOT", "MIO_EUR"] as const).map(unit => ({
    id: `spending_${unit}`,
    code: "gov_10a_exp",
    filters: { freq: "A", unit, sector: "S13", na_item: "TE" }
  })),
  { id: "populationAverage", code: "demo_gind", filters: { freq: "A", indic_de: "AVG" } },
  { id: "populationJanuary", code: "demo_pjan", filters: { freq: "A", unit: "NR", age: "TOTAL", sex: "T" } }
];

// --- porte sul JSON non fidato ------------------------------------------------------------
// Il payload di Eurostat entra come unknown: queste sono le uniche porte per guardarci dentro,
// così ogni controllo che c'era prima resta un controllo vero e non una formalità.
function isStringArray(value: unknown): value is readonly string[] {
  return isUnknownArray(value) && value.every(item => typeof item === "string");
}
function isStringRecord(value: unknown): value is Readonly<Record<string, string>> {
  return isRecord(value) && Object.values(value).every(item => typeof item === "string");
}
function isPositionRecord(value: unknown): value is Readonly<Record<string, number>> {
  return isRecord(value) && Object.values(value).every(item => typeof item === "number");
}
// La dimensione dichiarata da Eurostat: un intero maggiore di zero.
function isDimensionSize(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1;
}
// Il valore di un'osservazione: manca (null) oppure è un numero finito.
function isObservationValue(value: unknown): value is number | null {
  return value === null || Number.isFinite(value);
}
function isEuropeMetric(value: string): value is EuropeMetric {
  return METRICS.some(metric => metric === value);
}

// Quello che il codice dava già per scontato, detto una volta sola: se manca ci si ferma qui
// con il nome del campo, invece di proseguire con un undefined.
function mustHave<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new SnapshotShapeError(OUTPUT, what);
  return value;
}
function mustRecord(value: unknown, what: string): Readonly<Record<string, unknown>> {
  if (!isRecord(value)) throw new SnapshotShapeError(OUTPUT, what);
  return value;
}
function mustStringRecord(value: unknown, what: string): Readonly<Record<string, string>> {
  if (!isStringRecord(value)) throw new SnapshotShapeError(OUTPUT, what);
  return value;
}

// L'allowlist di Eurostat per tutto il portale: la regola 2 di CLAUDE.md la chiama il
// meccanismo che tiene fuori le fonti non ufficiali, quindi ne esiste una sola e ogni
// stretta scritta qui vale anche per sync-come-va.ts, che la importa.
export interface OfficialEurostatUrlOptions {
  // Il percorso ammesso. Ogni prodotto Eurostat ha il suo (qui statistics/1.0, in
  // sync-come-va.ts sdmx/2.1): si passa, non si indovina, perché accettare il tratto
  // comune /eurostat/api/dissemination/ allargherebbe il controllo di entrambi.
  readonly pathPrefix?: string;
  // L'inizio del messaggio d'errore, nella lingua di chi chiama.
  readonly reason?: string;
}

// Il valore predefinito è il percorso di questa sincronizzazione: così le chiamate con un
// solo argomento (qui sotto e in test/europe.test.ts) restano quelle di prima.
const EUROPE_API_PATH = new URL(API).pathname;

export function officialEurostatUrl(
  value: string | URL,
  { pathPrefix = EUROPE_API_PATH, reason = "Non-official Eurostat API URL" }: OfficialEurostatUrlOptions = {}
): URL {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.hostname !== "ec.europa.eu" || url.port || url.username || url.password || !url.pathname.startsWith(pathPrefix))
    throw new OfficialHostError(url.href, `${reason}: ${url.origin}${url.pathname}`);
  return url;
}
function queryUrl(spec: EurostatSpec): string {
  const url = officialEurostatUrl(API + spec.code);
  for (const [key, value] of Object.entries({ lang: "EN", ...spec.filters, sinceTimePeriod: "2000" })) url.searchParams.set(key, value);
  return url.href;
}
export async function fetchOfficialJson(value: string | URL, fetchImpl: FetchLike = fetch): Promise<unknown> {
  let url = officialEurostatUrl(value);
  for (let redirects = 0; redirects <= 3; redirects++) {
    const response = await fetchImpl(url, { redirect: "manual", signal: AbortSignal.timeout(60_000) });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get("location");
      if (!location) throw new ScriptError("Eurostat redirect without location");
      url = officialEurostatUrl(new URL(location, url));
      continue;
    }
    if (!response.ok) throw new ScriptError(`Eurostat HTTP ${response.status}`);
    const payload: unknown = await response.json();
    return payload;
  }
  throw new ScriptError("Too many Eurostat redirects");
}

export function decodeDataset(data: unknown, spec: EurostatSpec): readonly EurostatObservation[] {
  const expectedIds = [...Object.keys(spec.filters), ...(spec.code === "gov_10a_exp" ? ["cofog99"] : []), "geo", "time"];
  const dataset = mustRecord(data, `Unexpected dimensions or dataset: ${spec.code}`);
  const extension = dataset["extension"];
  const extensionId = isRecord(extension) ? extension["id"] : undefined;
  const ids = dataset["id"];
  const sizes = dataset["size"];
  if (
    typeof extensionId !== "string" ||
    extensionId.toLowerCase() !== spec.code ||
    !isStringArray(ids) ||
    !isUnknownArray(sizes) ||
    new Set(ids).size !== ids.length ||
    [...ids].sort().join() !== expectedIds.sort().join() ||
    sizes.length !== ids.length
  )
    throw new SnapshotShapeError(OUTPUT, `Unexpected dimensions or dataset: ${spec.code}`);
  const dimension = dataset["dimension"];
  const dimensions = isRecord(dimension) ? dimension : undefined;
  const axes: readonly EurostatAxis[] = ids.map((id, i) => {
    const entry = dimensions?.[id];
    const category = isRecord(entry) ? entry["category"] : undefined;
    const positions = isRecord(category) ? category["index"] : undefined;
    const size = sizes[i];
    if (
      !isDimensionSize(size) ||
      !isPositionRecord(positions) ||
      Object.keys(positions).length !== size ||
      [...Object.values(positions)].sort((a, b) => a - b).some((v, j) => v !== j)
    )
      throw new SnapshotShapeError(OUTPUT, `Invalid dimension ${id}`);
    // Object.entries invece di Object.keys: così la posizione arriva al comparatore senza
    // dover rileggere l'indice, che con noUncheckedIndexedAccess sarebbe number | undefined.
    const ordered = Object.entries(positions)
      .sort((a, b) => a[1] - b[1])
      .map(([code]) => code);
    const filter = spec.filters[id];
    if (filter && (ordered.length !== 1 || ordered[0] !== filter)) throw new SnapshotShapeError(OUTPUT, `Unexpected filter ${id}`);
    return { id, size, codes: ordered };
  });
  const values = dataset["value"];
  if (!isRecord(values)) throw new SnapshotShapeError(OUTPUT, "Missing Eurostat values");
  const statusValue = dataset["status"];
  const status = isRecord(statusValue) ? statusValue : undefined;
  const total = axes.reduce((product, axis) => product * axis.size, 1);
  const entries = [...new Set([...Object.keys(values), ...Object.keys(status ?? {})])].sort((a, b) => Number(a) - Number(b));
  return entries.map(index => {
    let offset = Number(index);
    if (!Number.isInteger(offset) || offset < 0 || offset >= total) throw new SnapshotShapeError(OUTPUT, "Invalid observation index");
    // Le dimensioni si srotolano dall'ultima alla prima, come faceva il ciclo all'indietro.
    const codes = new Map<string, string>();
    for (const axis of [...axes].reverse()) {
      codes.set(axis.id, mustHave(axis.codes[offset % axis.size], `Missing code for dimension ${axis.id}`));
      offset = Math.floor(offset / axis.size);
    }
    const value = values[index] ?? null;
    const flag = status?.[index] ?? "";
    const time = mustHave(codes.get("time"), "Missing time dimension");
    const geo = mustHave(codes.get("geo"), "Missing geo dimension");
    if (!isObservationValue(value) || typeof flag !== "string" || !/^[a-z ]*$/.test(flag) || !/^\d{4}$/.test(time))
      throw new SnapshotShapeError(OUTPUT, "Invalid observation value/flag/year");
    const metric =
      spec.code === "gov_10a_exp"
        ? mustHave(codes.get("cofog99"), "Missing cofog99 dimension")
        : spec.code === "gov_10dd_edpt1"
          ? "debt"
          : spec.code === "spr_exp_pens"
            ? "pensions"
            : spec.id;
    return { metric, geo, year: Number(time), value, flag };
  });
}

export function buildSnapshot(datasets: Readonly<Record<string, unknown>>): EuropeSnapshot {
  const snapshot: EuropeSnapshotDraft = {
    source: { label: "Eurostat · European Commission", retrievedAt: new Date().toISOString(), datasets: [] },
    geographies: {},
    series: {}
  };
  for (const spec of SOURCE_DATASETS) {
    const data = datasets[spec.id];
    const rows = decodeDataset(data, spec);
    // decodeDataset si è già fermato se il payload non era un oggetto: qui si rilegge solo
    // per dirlo al compilatore.
    const dataset = mustRecord(data, `Unexpected dimensions or dataset: ${spec.code}`);
    const dimension = dataset["dimension"];
    const geoDimension = isRecord(dimension) ? dimension["geo"] : undefined;
    const geoCategory = mustRecord(isRecord(geoDimension) ? geoDimension["category"] : undefined, `Missing official geography dimension: ${spec.id}`);
    const geoIndex = geoCategory["index"];
    const geoLabels = geoCategory["label"];
    for (const geo of GEOS) {
      const label = isRecord(geoLabels) ? geoLabels[geo] : undefined;
      if (!isRecord(geoIndex) || !(geo in geoIndex) || typeof label !== "string" || !label)
        throw new SnapshotShapeError(OUTPUT, `Missing official geography: ${geo}`);
      const known = snapshot.geographies[geo];
      if (known !== undefined && known !== label) throw new SnapshotShapeError(OUTPUT, `Geography label mismatch: ${geo}`);
      snapshot.geographies[geo] = label;
    }
    const extension = dataset["extension"];
    const status = isRecord(extension) ? extension["status"] : undefined;
    const flagLabels = isRecord(status) ? status["label"] : undefined;
    const flags: EurostatFlags =
      flagLabels === undefined || flagLabels === null ? {} : mustStringRecord(flagLabels, `Invalid Eurostat flag labels: ${spec.id}`);
    const updated = dataset["updated"];
    snapshot.source.datasets.push({
      id: spec.id,
      code: spec.code,
      apiUrl: queryUrl(spec),
      updated: mustHave(typeof updated === "string" ? updated : undefined, `Missing update date: ${spec.id}`),
      flags
    });
    for (const { metric, geo, year, value, flag } of rows) {
      if (!GEOS.includes(geo) || year < 2000 || (spec.code === "gov_10a_exp" && !isPublishedSpending(metric, geo, spec.filters.unit))) continue;
      // Le grandezze fuori elenco si fermavano più avanti, dentro validateSnapshot: si
      // fermano qui, con lo stesso esito.
      if (!isEuropeMetric(metric)) throw new SnapshotShapeError(OUTPUT, "Invalid snapshot observation");
      const unit = spec.filters.unit ?? "NR";
      const units = (snapshot.series[metric] ??= {});
      const geos = (units[unit] ??= {});
      const years = (geos[geo] ??= {});
      years[year] = { value, flag };
    }
  }
  validateSnapshot(snapshot);
  return snapshot;
}

export function validateSnapshot(snapshot: unknown): void {
  const root = mustRecord(snapshot, "Invalid source metadata");
  const source = root["source"];
  const sourceRecord = isRecord(source) ? source : undefined;
  const retrievedAt = sourceRecord?.["retrievedAt"];
  const datasets = sourceRecord?.["datasets"];
  if (
    !retrievedAt ||
    typeof retrievedAt !== "string" ||
    !Number.isFinite(Date.parse(retrievedAt)) ||
    !isUnknownArray(datasets) ||
    datasets.length !== SOURCE_DATASETS.length
  )
    throw new SnapshotShapeError(OUTPUT, "Invalid source metadata");
  for (const spec of SOURCE_DATASETS) {
    const found = datasets.find(candidate => isRecord(candidate) && candidate["id"] === spec.id);
    const dataset = isRecord(found) ? found : undefined;
    const apiUrl = dataset?.["apiUrl"];
    const updated = dataset?.["updated"];
    if (
      !dataset ||
      typeof apiUrl !== "string" ||
      officialEurostatUrl(apiUrl).href !== queryUrl(spec) ||
      dataset["code"] !== spec.code ||
      typeof updated !== "string" ||
      !Number.isFinite(Date.parse(updated))
    )
      throw new SnapshotShapeError(OUTPUT, "Invalid official source");
  }
  const geographies = root["geographies"];
  const geographiesRecord = isRecord(geographies) ? geographies : undefined;
  for (const geo of GEOS) if (!geographiesRecord?.[geo]) throw new SnapshotShapeError(OUTPUT, `Missing geography ${geo}`);
  for (const [metric, units] of Object.entries(mustRecord(root["series"], "Invalid snapshot observation")))
    for (const [unit, geos] of Object.entries(mustRecord(units, "Invalid snapshot observation")))
      for (const [geo, years] of Object.entries(mustRecord(geos, "Invalid snapshot observation")))
        for (const [year, cell] of Object.entries(mustRecord(years, "Invalid snapshot observation"))) {
          const observation = mustRecord(cell, "Invalid snapshot observation");
          const value = observation["value"];
          if (
            !METRICS.some(known => known === metric) ||
            !["PC_GDP", "PC_TOT", "MIO_EUR", "NR"].includes(unit) ||
            !GEOS.includes(geo) ||
            !/^\d{4}$/.test(year) ||
            (value !== null && !Number.isFinite(value)) ||
            typeof observation["flag"] !== "string"
          )
            throw new SnapshotShapeError(OUTPUT, "Invalid snapshot observation");
        }
  // I controlli di forma sono finiti: da qui in poi lo snapshot si legge con il modello
  // condiviso, che vuole il tipo pubblicato.
  if (!isEuropeSnapshot(snapshot)) throw new SnapshotShapeError(OUTPUT, "Invalid snapshot observation");
  for (const metric of COVERAGE_METRICS) {
    const units: readonly EuropeDisplayUnit[] = ["gdp", "perCapita", ...(["debt", "TOTAL", "pensions"].includes(metric) ? [] : (["spending"] as const))];
    for (const unit of units) {
      if (!availableYears(snapshot, metric, unit, GEOS).length) throw new SnapshotShapeError(OUTPUT, `No common EU coverage: ${metric}/${unit}`);
    }
  }
  if (!availableYears(snapshot, "GF0107", "gdp", INTEREST_GEOS).length) throw new SnapshotShapeError(OUTPUT, "No coverage for Italy and the EU: GF0107/gdp");
}

// La fetta di europe.json che legge il confronto dentro /debito-pubblico ([data-europe="debt"]):
// solo il debito (in % del PIL e in milioni) e la popolazione al 1° gennaio, che fa il valore per
// abitante. Lì la voce è fissa sul debito, e il file intero (13 voci, 51 KB compressi) portava la
// pagina oltre i 60 KB di dati di D35 per servire 11 KB.
const DEBT_OUTPUT = fileURLToPath(new URL("../public/data/europe-debt.json", import.meta.url));
const DEBT_DATASET_IDS: readonly string[] = ["debt_PC_GDP", "debt_MIO_EUR", "populationJanuary"];

export function debtSlice(snapshot: EuropeSnapshot): EuropeSnapshot {
  const debt = snapshot.series.debt;
  const populationJanuary = snapshot.series.populationJanuary;
  if (!debt || !populationJanuary) throw new SnapshotShapeError(DEBT_OUTPUT, "Missing debt or population series");
  return {
    source: { ...snapshot.source, datasets: snapshot.source.datasets.filter(dataset => DEBT_DATASET_IDS.includes(dataset.id)) },
    geographies: snapshot.geographies,
    series: { debt, populationJanuary }
  };
}

// La fetta ha le sue regole: le tre fonti ufficiali e nient'altro, le due serie e nient'altro, e il
// debito leggibile per tutti i paesi in % del PIL e per abitante, come lo chiede il confronto.
export function validateDebtSnapshot(snapshot: unknown): void {
  if (!isEuropeSnapshot(snapshot)) throw new SnapshotShapeError(DEBT_OUTPUT, "Invalid debt snapshot");
  const ids = snapshot.source.datasets.map(dataset => dataset.id).sort();
  if (ids.join(",") !== [...DEBT_DATASET_IDS].sort().join(",")) throw new SnapshotShapeError(DEBT_OUTPUT, "Unexpected debt snapshot sources");
  for (const dataset of snapshot.source.datasets) {
    const spec = SOURCE_DATASETS.find(candidate => candidate.id === dataset.id);
    if (spec?.code !== dataset.code || officialEurostatUrl(dataset.apiUrl).href !== queryUrl(spec))
      throw new SnapshotShapeError(DEBT_OUTPUT, "Invalid official source");
  }
  for (const geo of GEOS) if (!snapshot.geographies[geo]) throw new SnapshotShapeError(DEBT_OUTPUT, `Missing geography ${geo}`);
  if (Object.keys(snapshot.series).sort().join(",") !== "debt,populationJanuary") throw new SnapshotShapeError(DEBT_OUTPUT, "Unexpected debt snapshot series");
  for (const unit of ["gdp", "perCapita"] as const)
    if (!availableYears(snapshot, "debt", unit, GEOS).length) throw new SnapshotShapeError(DEBT_OUTPUT, `No common EU coverage: debt/${unit}`);
}

async function writeAtomically(path: string, text: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const temporary = `${path}.${process.pid}.tmp`;
  await writeFile(temporary, text, "utf8");
  await rename(temporary, path);
}

export async function syncEurope(output: string = OUTPUT, debtOutput: string = DEBT_OUTPUT): Promise<void> {
  const datasets: Record<string, unknown> = {};
  // Poche richieste delimitate, non una dipendenza dall'API lato browser.
  for (const spec of SOURCE_DATASETS) {
    datasets[spec.id] = await fetchOfficialJson(queryUrl(spec));
    console.log(`Eurostat: ${spec.id}`);
  }
  const snapshot = buildSnapshot(datasets);
  // I file viaggiano nella forma compatta (EuropeWireSnapshot): si scrivono solo se, riletti come li
  // rilegge la pagina, sono di nuovo snapshot validi. Prima si controllano tutti e due, poi si scrivono.
  const wire = encodeEuropeSnapshot(snapshot);
  validateSnapshot(decodeEuropeSnapshot(wire));
  const debtWire = encodeEuropeSnapshot(debtSlice(snapshot));
  validateDebtSnapshot(decodeEuropeSnapshot(debtWire));
  await writeAtomically(output, JSON.stringify(wire) + "\n");
  await writeAtomically(debtOutput, JSON.stringify(debtWire) + "\n");
  console.log(`Validated Eurostat snapshots: ${output}, ${debtOutput}`);
}
const entryPoint = process.argv[1];
if (entryPoint && import.meta.url === pathToFileURL(resolve(entryPoint)).href)
  syncEurope().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
