// Conti Pubblici Territoriali (CPT): entrate e spese del settore pubblico in ogni
// regione, pubblicati dalla Presidenza del Consiglio dei Ministri (Dipartimento per
// le politiche di coesione). NON è una fonte BDAP: è la fonte esterna dichiarata
// della pagina "Regioni". Qui scarichiamo solo le due tavole dei totali per
// tipologia di amministrazione (universo PA consolidato) e conserviamo i valori
// come pubblicati, in milioni di euro. Il residuo fiscale (entrate meno spese) NON
// è in questo file: lo calcola la pagina e lo dichiara come calcolo del portale.
import { mkdir, writeFile, rename } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { must } from "../src/site/errors.ts";
import { ScriptError, OfficialHostError, SnapshotShapeError } from "./errors.ts";
import type { TerritorialAccountsSnapshot, TerritorialDataset, TerritorialLevel, TerritorialSource } from "../src/site/types.ts";

const SNAPSHOT_PATH = "public/data/territorial-accounts.json";
const DEFAULT_OUTPUT = fileURLToPath(new URL(`../${SNAPSHOT_PATH}`, import.meta.url));

export const OFFICIAL_HOST = /(^|\.)politichecoesione\.governo\.it$/i;
export const CATALOG_URL =
  "https://politichecoesione.governo.it/it/politica-di-coesione/misurazione-valutazione-e-trasparenza/la-misurazione-delle-politiche-di-coesione/conti-pubblici-territoriali-cpt/i-dati/catalogo-open-cpt/";
export const METHOD_URL =
  "https://politichecoesione.governo.it/it/politica-di-coesione/misurazione-valutazione-e-trasparenza/la-misurazione-delle-politiche-di-coesione/conti-pubblici-territoriali-cpt/";
// Note legali del sito (verificate il 2026-09-07): contenuti con licenza CC BY 3.0 IT,
// riutilizzabili citando la fonte e, ove possibile, l'indirizzo della pagina originale.
export const LICENSE = {
  name: "CC BY 3.0 IT",
  url: "http://creativecommons.org/licenses/by/3.0/it/legalcode",
  termsUrl: "https://politichecoesione.governo.it/it/note-legali/"
} as const;

// Le due tavole del catalogo: "revenue" sono le entrate, "spending" le spese. Ogni
// riga dello snapshot appartiene a una delle due.
export type DatasetId = "revenue" | "spending";
const DATASET_IDS = ["revenue", "spending"] as const;

// Una tavola del catalogo open CPT: quali colonne leggere e quale riga di totale tenere.
export interface SourceFileSpec {
  readonly id: DatasetId;
  readonly code: string;
  readonly url: string;
  readonly categoryColumn: string;
  readonly category: string;
  readonly valueColumn: string;
}

// Le due tavole del catalogo open CPT con i totali per tipologia di soggetto.
// Gli indirizzi dei file cambiano quando il Dipartimento ripubblica il catalogo:
// aggiornare qui, mai accettare indirizzi letti dai dati.
export const SOURCE_FILES = [
  {
    id: "revenue",
    code: "EN_PA_TS_CETOT",
    url: "https://politichecoesione.governo.it/media/qmdjfuxf/en_pa_ts_cetot.csv",
    categoryColumn: "Categoria Entrate",
    category: "E - 163 - TOTALE ENTRATE",
    valueColumn: "E - Consolidato PA"
  },
  {
    id: "spending",
    code: "SP_PA_TS_CETOT",
    url: "https://politichecoesione.governo.it/media/iw1jis2a/sp_pa_ts_cetot.csv",
    categoryColumn: "Categoria Spese",
    category: "S - 445 - TOTALE SPESA",
    valueColumn: "S - Consolidato PA"
  }
] as const satisfies readonly SourceFileSpec[];

export const LEVELS = {
  "Amministrazioni Centrali": "central",
  "Amministrazioni Regionali": "regional",
  "Amministrazioni Locali": "local"
} as const;
export const LEVEL_IDS = ["central", "regional", "local"] as const;

// L'etichetta della tavola tradotta nel livello di amministrazione: una sola tabella,
// letta una volta per riga. undefined vuol dire "tipologia di soggetti che non teniamo".
function levelFromLabel(label: string): TerritorialLevel | undefined {
  for (const [name, id] of Object.entries(LEVELS)) if (name === label) return id;
  return undefined;
}

// I 21 territori dei CPT: 19 regioni più le due province autonome (il codice 04,
// Trentino-Alto Adige, non esiste perché è sostituito da 21 e 22).
export const REGION_CODES = [
  "01",
  "02",
  "03",
  "05",
  "06",
  "07",
  "08",
  "09",
  "10",
  "11",
  "12",
  "13",
  "14",
  "15",
  "16",
  "17",
  "18",
  "19",
  "20",
  "21",
  "22"
] as const;
export const FIRST_YEAR = 2000;

// Una riga di una tavola CPT, già riconosciuta: macro è l'area (Centro-Nord o
// Mezzogiorno) come è scritta nel file, senza controllarne il valore: quello lo fa
// validateSnapshot() alla fine, come prima.
export interface CptRow {
  readonly macro: string;
  readonly code: string;
  readonly name: string;
  readonly level: TerritorialLevel;
  readonly year: number;
  readonly value: number;
}

// Lo snapshot mentre lo si costruisce: la forma è quella finale, ma i valori non sono
// ancora verificati (l'area è una stringa qualsiasi e le serie possono avere buchi).
// validateSnapshot() lo restringe a TerritorialAccountsSnapshot.
export interface TerritorialSeriesDraft {
  readonly central: readonly (number | null)[];
  readonly regional: readonly (number | null)[];
  readonly local: readonly (number | null)[];
  readonly total: readonly number[];
}

export interface TerritorialRegionDraft {
  readonly code: string;
  readonly name: string;
  readonly macro: string;
  readonly revenue: TerritorialSeriesDraft;
  readonly spending: TerritorialSeriesDraft;
}

export interface TerritorialAccountsDraft {
  readonly source: TerritorialSource;
  readonly years: readonly number[];
  readonly levels: readonly TerritorialLevel[];
  readonly regions: readonly TerritorialRegionDraft[];
}

// La stessa serie mentre la si riempie riga per riga: qui gli array si scrivono.
interface SeriesAccumulator {
  readonly central: (number | null)[];
  readonly regional: (number | null)[];
  readonly local: (number | null)[];
  total: number[];
}

interface RegionAccumulator {
  readonly code: string;
  readonly name: string;
  readonly macro: string;
  readonly revenue: SeriesAccumulator;
  readonly spending: SeriesAccumulator;
}

export function officialCptUrl(value: string | URL): URL {
  const url = new URL(value);
  if (url.protocol !== "https:" || !OFFICIAL_HOST.test(url.hostname) || url.port || url.username || url.password) {
    throw new OfficialHostError(url.href, `Fonte non ufficiale rifiutata: ${url.origin}${url.pathname}`);
  }
  return url;
}

export async function fetchOfficialText(value: string | URL, fetchImpl: typeof fetch = fetch): Promise<string> {
  let url = officialCptUrl(value);
  for (let redirects = 0; redirects <= 3; redirects += 1) {
    const response = await fetchImpl(url, { redirect: "manual", signal: AbortSignal.timeout(120_000) });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get("location");
      if (!location) throw new ScriptError("Redirect CPT senza destinazione");
      url = officialCptUrl(new URL(location, url));
      continue;
    }
    if (!response.ok) throw new ScriptError(`CPT HTTP ${response.status} per ${url.pathname}`);
    const text = new TextDecoder("utf-8", { fatal: true }).decode(await response.arrayBuffer());
    return text;
  }
  throw new ScriptError("Troppi redirect CPT");
}

// Le sei colonne di una riga CPT: il controllo sul numero di campi è lo stesso di
// prima, detto in modo che il compilatore sappia che i sei campi ci sono davvero.
function hasSixCells(cells: readonly string[]): cells is readonly [string, string, string, string, string, string] {
  return cells.length === 6;
}

// I CSV del catalogo CPT: separatore ";", decimali con la virgola, nessuna
// virgoletta. Restituisce righe {macro, code, name, level, year, value}; le righe
// vuote (il file delle entrate ne contiene una) vengono ignorate, ogni altra
// anomalia è un errore: meglio nessuno snapshot che uno snapshot sbagliato.
export function parseCptCsv(text: string, spec: SourceFileSpec): CptRow[] {
  const lines = text.split(/\r?\n/);
  const header = must(lines[0], `riga di intestazione di ${spec.code}`)
    .split(";")
    .map(cell => cell.trim());
  const expected = ["Territorio", "Regione per Dettaglio", "Tipologia di Soggetti", spec.categoryColumn, "Anno", spec.valueColumn];
  if (header.join("|") !== expected.join("|")) throw new SnapshotShapeError(spec.url, `Intestazione inattesa in ${spec.code}: ${header.join(";")}`);
  const rows: CptRow[] = [];
  for (const [index, line] of lines.slice(1).entries()) {
    const cells = line.split(";").map(cell => cell.trim());
    if (cells.every(cell => cell === "")) continue;
    if (!hasSixCells(cells)) throw new SnapshotShapeError(spec.url, `${spec.code}, riga ${index + 2}: ${cells.length} campi invece di ${expected.length}`);
    const [macroRaw, regionRaw, levelRaw, category, yearRaw, valueRaw] = cells;
    if (category !== spec.category)
      throw new SnapshotShapeError(spec.url, `${spec.code}, riga ${index + 2}: categoria "${category}" invece di "${spec.category}"`);
    const region = /^(\d{2}) - (.+)$/.exec(regionRaw);
    const macro = /^\d{2} - (.+)$/.exec(macroRaw);
    const level = levelFromLabel(levelRaw);
    const year = Number(yearRaw);
    const value = Number(valueRaw.replace(",", "."));
    if (!region || !macro || !level || !/^\d{4}$/.test(yearRaw) || !/^-?\d+(,\d+)?$/.test(valueRaw) || !Number.isFinite(value)) {
      throw new SnapshotShapeError(spec.url, `${spec.code}, riga ${index + 2}: valori non riconosciuti (${line})`);
    }
    rows.push({
      macro: must(macro[1], `area della riga ${index + 2} di ${spec.code}`),
      code: must(region[1], `codice del territorio alla riga ${index + 2} di ${spec.code}`),
      name: must(region[2], `nome del territorio alla riga ${index + 2} di ${spec.code}`),
      level,
      year,
      value
    });
  }
  if (!rows.length) throw new SnapshotShapeError(spec.url, `${spec.code}: nessuna riga di dati`);
  return rows;
}

export interface BuildSnapshotOptions {
  readonly revenueRows: readonly CptRow[];
  readonly spendingRows: readonly CptRow[];
  readonly retrievedAt?: string;
}

export function buildSnapshot({ revenueRows, spendingRows, retrievedAt = new Date().toISOString() }: BuildSnapshotOptions): TerritorialAccountsSnapshot {
  const years = [...new Set([...revenueRows, ...spendingRows].map(row => row.year))].sort((a, b) => a - b);
  const regions = new Map<string, RegionAccumulator>();
  const ensure = (row: CptRow): RegionAccumulator => {
    const region = regions.get(row.code);
    if (!region) {
      const created: RegionAccumulator = { code: row.code, name: row.name, macro: row.macro, revenue: emptySeries(years), spending: emptySeries(years) };
      regions.set(row.code, created);
      return created;
    }
    if (region.name !== row.name || region.macro !== row.macro)
      throw new SnapshotShapeError(SNAPSHOT_PATH, `Nome o area incoerente per il territorio ${row.code}`);
    return region;
  };
  const sources: readonly (readonly [DatasetId, readonly CptRow[]])[] = [
    ["revenue", revenueRows],
    ["spending", spendingRows]
  ];
  for (const [field, rows] of sources) {
    for (const row of rows) {
      const series = ensure(row)[field];
      const index = years.indexOf(row.year);
      if (series[row.level][index] !== null) throw new SnapshotShapeError(SNAPSHOT_PATH, `Valore duplicato: ${field} ${row.code} ${row.level} ${row.year}`);
      series[row.level][index] = row.value;
    }
  }
  for (const region of regions.values()) {
    for (const field of DATASET_IDS) {
      const series = region[field];
      series.total = years.map((year, index) => {
        const parts = LEVEL_IDS.map(level => series[level][index]);
        if (parts.some(part => part === null)) throw new SnapshotShapeError(SNAPSHOT_PATH, `Manca un livello: ${field} ${region.code} ${year}`);
        return Number(parts.reduce<number>((sum, part) => sum + must(part, `valore di ${field} ${region.code} ${year}`), 0).toFixed(6));
      });
    }
  }
  const snapshot: TerritorialAccountsDraft = {
    source: {
      label: "Conti Pubblici Territoriali (CPT) · Presidenza del Consiglio dei Ministri, Dipartimento per le politiche di coesione",
      note: "Non proviene da BDAP: è una fonte esterna dichiarata. Entrate e spese consolidate del settore Pubblica Amministrazione (Stato, Regioni, enti locali, enti di previdenza) attribuite a ogni regione dal Sistema CPT, in milioni di euro correnti, come pubblicate. Il residuo fiscale (entrate meno spese) non è pubblicato dalla fonte: lo calcola il portale.",
      catalogUrl: CATALOG_URL,
      methodUrl: METHOD_URL,
      license: LICENSE,
      universe: "PA",
      unit: "MIO_EUR",
      retrievedAt,
      datasets: SOURCE_FILES.map(spec => ({
        id: spec.id,
        code: spec.code,
        url: spec.url,
        category: spec.category,
        rows: (spec.id === "revenue" ? revenueRows : spendingRows).length
      }))
    },
    years,
    levels: LEVEL_IDS,
    regions: [...regions.values()].sort((a, b) => a.code.localeCompare(b.code))
  };
  validateSnapshot(snapshot);
  return snapshot;
}

function emptySeries(years: readonly number[]): SeriesAccumulator {
  return {
    central: years.map((): number | null => null),
    regional: years.map((): number | null => null),
    local: years.map((): number | null => null),
    total: []
  };
}

export function validateSnapshot(snapshot: TerritorialAccountsDraft): asserts snapshot is TerritorialAccountsSnapshot {
  if (!snapshot.source.retrievedAt || !Number.isFinite(Date.parse(snapshot.source.retrievedAt)))
    throw new SnapshotShapeError(SNAPSHOT_PATH, "Data di acquisizione mancante");
  if (!snapshot.source.note.toLowerCase().includes("non proviene da bdap")) throw new SnapshotShapeError(SNAPSHOT_PATH, "La fonte esterna va dichiarata");
  officialCptUrl(snapshot.source.catalogUrl);
  officialCptUrl(snapshot.source.methodUrl);
  // Array.isArray() su una lista di sola lettura la restringe a una lista senza tipo: il
  // controllo resta sul campo, l'uso passa dall'alias tipizzato. Stessa cosa per years,
  // levels e le serie.
  const datasets: readonly TerritorialDataset[] = snapshot.source.datasets;
  if (!Array.isArray(snapshot.source.datasets) || datasets.length !== SOURCE_FILES.length)
    throw new SnapshotShapeError(SNAPSHOT_PATH, "Tavole di origine incomplete");
  for (const spec of SOURCE_FILES) {
    const dataset = datasets.find(item => item.id === spec.id);
    // Due if invece di un solo || perché il primo restringe dataset: il controllo e il
    // messaggio sono gli stessi di prima.
    if (dataset === undefined) throw new SnapshotShapeError(SNAPSHOT_PATH, `Tavola di origine non ufficiale: ${spec.id}`);
    if (dataset.code !== spec.code || officialCptUrl(dataset.url).href !== spec.url || dataset.category !== spec.category)
      throw new SnapshotShapeError(SNAPSHOT_PATH, `Tavola di origine non ufficiale: ${spec.id}`);
  }
  const years: readonly number[] = snapshot.years;
  if (!Array.isArray(snapshot.years) || years.length < 10 || years[0] !== FIRST_YEAR || years.some((year, index) => year !== FIRST_YEAR + index))
    throw new SnapshotShapeError(SNAPSHOT_PATH, "Anni non contigui dal 2000");
  const levels: readonly TerritorialLevel[] = snapshot.levels;
  if (!Array.isArray(snapshot.levels) || levels.join() !== LEVEL_IDS.join()) throw new SnapshotShapeError(SNAPSHOT_PATH, "Livelli di amministrazione inattesi");
  const codes = snapshot.regions.map(region => region.code);
  if (codes.join() !== REGION_CODES.join()) throw new SnapshotShapeError(SNAPSHOT_PATH, `Territori inattesi: ${codes.join(",")}`);
  for (const region of snapshot.regions) {
    if (typeof region.name !== "string" || !region.name.trim() || !["Centro-Nord", "Mezzogiorno"].includes(region.macro))
      throw new SnapshotShapeError(SNAPSHOT_PATH, `Territorio non valido: ${region.code}`);
    for (const field of DATASET_IDS) {
      const series = region[field];
      for (const key of ["total", ...LEVEL_IDS] as const) {
        const values: readonly (number | null)[] = series[key];
        if (!Array.isArray(series[key]) || values.length !== years.length || values.some(value => !Number.isFinite(value)))
          throw new SnapshotShapeError(SNAPSHOT_PATH, `Serie incompleta: ${field}.${key} per ${region.name}`);
      }
      series.total.forEach((total, index) => {
        const year = must(years[index], `anno ${index} di ${field} per ${region.name}`);
        const sum = LEVEL_IDS.reduce((acc, level) => acc + must(series[level][index], `${field}.${level} ${index} per ${region.name}`), 0);
        if (Math.abs(total - sum) > 0.001) throw new SnapshotShapeError(SNAPSHOT_PATH, `Identità violata: ${field} ${region.name} ${year} (${total} ≠ ${sum})`);
        if (total <= 0) throw new SnapshotShapeError(SNAPSHOT_PATH, `Totale non positivo: ${field} ${region.name} ${year}`);
      });
    }
  }
}

export interface SyncTerritorialAccountsOptions {
  readonly output?: string;
  readonly fetchImpl?: typeof fetch;
}

// Una tavola scaricata e contata: il messaggio è lo stesso per entrambe.
async function fetchSource(spec: SourceFileSpec, fetchImpl: typeof fetch): Promise<string> {
  const text = await fetchOfficialText(spec.url, fetchImpl);
  console.log(`CPT: ${spec.code} (${text.length} caratteri)`);
  return text;
}

export async function syncTerritorialAccounts({
  output = DEFAULT_OUTPUT,
  fetchImpl = fetch
}: SyncTerritorialAccountsOptions = {}): Promise<TerritorialAccountsSnapshot> {
  const [revenueSpec, spendingSpec] = SOURCE_FILES;
  const revenueText = await fetchSource(revenueSpec, fetchImpl);
  const spendingText = await fetchSource(spendingSpec, fetchImpl);
  const snapshot = buildSnapshot({
    revenueRows: parseCptCsv(revenueText, revenueSpec),
    spendingRows: parseCptCsv(spendingText, spendingSpec)
  });
  await mkdir(dirname(output), { recursive: true });
  const temporary = `${output}.${process.pid}.tmp`;
  await writeFile(temporary, JSON.stringify(snapshot) + "\n", "utf8");
  await rename(temporary, output);
  const firstYear = must(snapshot.years[0], "primo anno dello snapshot CPT");
  const lastYear = must(snapshot.years.at(-1), "ultimo anno dello snapshot CPT");
  console.log(`Snapshot CPT validato: ${output} (${snapshot.regions.length} territori, ${firstYear}-${lastYear})`);
  return snapshot;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await syncTerritorialAccounts();
}
