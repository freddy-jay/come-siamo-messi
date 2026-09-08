// Spesa Statale Regionalizzata (BDAP, Ragioneria Generale dello Stato): la spesa
// del bilancio dello Stato attribuita a ogni regione, come la pubblica BDAP nella
// tavola "Territorio destinatario finale della spesa consolidata", un dataset per
// anno. Conserviamo le tre misure pubblicate (per abitante, valori assoluti in
// milioni, quota sul PIL regionale) per regioni, ripartizioni e Italia. È spesa
// dello Stato, non spesa pubblica: il perimetro è diverso dai Conti Pubblici
// Territoriali e i due snapshot restano separati apposta.
import { readFile, mkdir, writeFile, rename } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isCatalogSnapshot, type StateSpendingKind, type StateSpendingMeasures, type StateSpendingTerritory } from "../src/site/types.ts";
import { parseDelimited } from "./sync-state-account.ts";
import { OfficialHostError, ScriptError, SnapshotShapeError } from "./errors.ts";

const OFFICIAL_HOST = /(^|\.)rgs\.mef\.gov\.it$/i;
const DEFAULT_CATALOG = fileURLToPath(new URL("../public/data/catalog.json", import.meta.url));
const DEFAULT_OUTPUT = fileURLToPath(new URL("../public/data/state-spending-regions.json", import.meta.url));

export const TITLE_PATTERN = /^(\d{4}) - Territorio destinatario finale della spesa consolidata - Spesa Statale Regionalizzata$/;
export const HEADER = ["Anno di Interesse", "Territorio", "Tipo Misura", "Importo"] as const;
// Le misure pubblicate che teniamo, nell'ordine in cui compaiono nello snapshot; "per Kmq"
// resta fuori perché non risponde a nessuna domanda della pagina.
export const MEASURES = {
  perCapita: "Spesa Complessiva - per abitante (Euro)",
  total: "Spesa Complessiva - Valori Assoluti (mln)",
  gdpShare: "Spesa Complessiva - in rapporto al PIL (%)"
} as const satisfies StateSpendingMeasures;
// L'id di una delle misure qui sopra: l'insieme è chiuso e la tabella lo definisce.
export type SpendingMeasureId = keyof typeof MEASURES;
function isMeasureId(key: string): key is SpendingMeasureId {
  return key in MEASURES;
}
// Gli id ripercorsi da MEASURES, non da un elenco scritto a mano accanto: un elenco
// parallelo non è controllato dal compilatore e una quarta misura aggiunta qui sopra
// resterebbe fuori dalla lettura del CSV e dalla validazione dello snapshot.
export function measureIds(): readonly SpendingMeasureId[] {
  return Object.keys(MEASURES).filter(isMeasureId);
}
export const AREAS = ["NORD-OVEST", "NORD-EST", "CENTRO", "SUD", "ISOLE"] as const;
export const COUNTRY = "ITALIA";
export const REGION_COUNT = 20;

// ---------------------------------------------------------------------------
// Le forme che questo script legge e scrive
// ---------------------------------------------------------------------------

// Il catalogo BDAP visto da qui: solo i campi che questo script legge, e tutti
// facoltativi come li tratta il codice (`?? ""`), perché CKAN può non darli.
export interface SpendingCatalogResource {
  readonly format?: string | undefined;
  readonly url: string;
}

export interface SpendingCatalogDataset {
  readonly id?: string | undefined;
  readonly title?: string | undefined;
  readonly description?: string | undefined;
  readonly resources?: readonly SpendingCatalogResource[] | undefined;
}

export interface SpendingCatalog {
  readonly datasets?: readonly SpendingCatalogDataset[] | undefined;
}

// Il dataset di un anno come lo scegliamo dal catalogo e come finisce dentro
// source.datasets. id è nullo quando il catalogo non dichiara l'identificativo,
// observedAt quando la descrizione non dice a quando risalgono i dati.
export interface SpendingDatasetRef {
  readonly year: number;
  readonly id: string | null;
  readonly title: string;
  readonly url: string;
  readonly observedAt: string | null;
}

// Una riga utile del CSV: territorio, misura riconosciuta e valore.
export interface SpendingRow {
  readonly territory: string;
  readonly measure: SpendingMeasureId;
  readonly value: number;
}

export interface SpendingSource {
  readonly label: string;
  readonly note: string;
  readonly catalogUrl: string;
  readonly retrievedAt: string;
  readonly datasets: readonly SpendingDatasetRef[];
}

export interface SpendingSnapshot {
  readonly source: SpendingSource;
  readonly years: readonly number[];
  readonly measures: StateSpendingMeasures;
  readonly territories: readonly StateSpendingTerritory[];
}

export interface BuildSnapshotOptions {
  readonly datasets: readonly SpendingDatasetRef[];
  readonly rowsByYear: Readonly<Record<string, readonly SpendingRow[]>>;
  readonly retrievedAt?: string;
}

export interface SyncStateSpendingRegionsOptions {
  readonly catalogPath?: string;
  readonly output?: string;
  readonly fetchImpl?: typeof fetch;
}

// Il territorio mentre lo costruiamo: gli anni si aggiungono uno alla volta, perciò
// qui i valori sono scrivibili. Nello snapshot diventa StateSpendingTerritory.
interface DraftTerritory {
  readonly name: string;
  readonly kind: StateSpendingKind;
  readonly values: Record<SpendingMeasureId, Record<string, number>>;
}

// Un territorio dello snapshot dopo il controllo di forma: i valori restano ignoti
// perché è validateSnapshot a guardarli misura per misura.
interface CheckedTerritory {
  readonly name: string;
  readonly kind: string;
  readonly values: Readonly<Record<string, unknown>>;
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null;
}

function isUnknownArray(value: unknown): value is readonly unknown[] {
  return Array.isArray(value);
}

function isNumberArray(value: unknown): value is readonly number[] {
  return isUnknownArray(value) && value.every(item => typeof item === "number");
}

// Il valore rifiutato finisce nel messaggio d'errore com'era scritto nel file, anche
// quando non e' testo: un oggetto si legge meglio come JSON che come "[object Object]".
function describe(value: unknown): string {
  if (typeof value === "string") return value;
  if (value === undefined) return "undefined";
  return JSON.stringify(value);
}

// ---------------------------------------------------------------------------
// Lettura e scelta dei dataset
// ---------------------------------------------------------------------------

export function officialDataUrl(value: string): URL {
  const url = new URL(value);
  if (url.protocol !== "https:" || !OFFICIAL_HOST.test(url.hostname) || url.port || url.username || url.password) {
    throw new OfficialHostError(url.href, `Fonte non ufficiale rifiutata: ${url.origin}${url.pathname}`);
  }
  return url;
}

// Il catalogo entra come valore ignoto e passa dalla guardia condivisa prima che il
// resto del file dia per buoni i suoi campi.
async function readCatalog(path: string): Promise<SpendingCatalog> {
  const parsed: unknown = JSON.parse(await readFile(path, "utf8"));
  if (!isCatalogSnapshot(parsed)) {
    throw new SnapshotShapeError(path, "Il catalogo BDAP non ha la forma attesa: servono source, quality, stats, datasets e families.");
  }
  return parsed;
}

// Dal catalogo BDAP: un dataset per anno, con la risorsa CSV e la data in cui la
// fonte dichiara di aver osservato i dati ("Dati osservati al gg/mm/aaaa").
export function selectDatasets(catalog: SpendingCatalog): SpendingDatasetRef[] {
  const selected: SpendingDatasetRef[] = [];
  for (const dataset of catalog.datasets ?? []) {
    const title = dataset.title ?? "";
    const match = TITLE_PATTERN.exec(title);
    if (!match) continue;
    const csv = (dataset.resources ?? []).find(resource => /^csv$/i.test(resource.format ?? ""));
    if (!csv) throw new ScriptError(`Manca la risorsa CSV per ${title}`);
    const observed = /Dati osservati al (\d{2})\/(\d{2})\/(\d{4})/.exec(dataset.description ?? "");
    selected.push({
      year: Number(match[1]),
      id: dataset.id ?? null,
      title,
      url: officialDataUrl(csv.url).href,
      observedAt: observed ? `${String(observed[3])}-${String(observed[2])}-${String(observed[1])}` : null
    });
  }
  selected.sort((a, b) => a.year - b.year);
  const years = selected.map(item => item.year);
  if (new Set(years).size !== years.length) throw new ScriptError("Anni duplicati nella Spesa Statale Regionalizzata");
  if (!selected.length) throw new ScriptError("Nessun dataset di Spesa Statale Regionalizzata nel catalogo");
  return selected;
}

// ---------------------------------------------------------------------------
// Lettura del CSV di un anno
// ---------------------------------------------------------------------------

// Alcune annate (2008 compresa) chiudono ogni riga con un ";" in più: il campo
// vuoto finale non è un dato e viene tolto prima di ogni controllo.
const trimTrailing = (cells: readonly string[]): string[] => {
  const copy = [...cells];
  while (copy.length && copy.at(-1) === "") copy.pop();
  return copy;
};

// parseDelimited vive in sync-state-account.ts, che non è ancora tipizzato: la sua
// risposta rientra qui come valore ignoto e viene riconosciuta come righe di testo
// prima dell'uso.
function delimitedRows(text: string): string[][] {
  const rows: unknown = parseDelimited(text);
  if (!isUnknownArray(rows)) throw new ScriptError("Il lettore CSV non ha restituito un elenco di righe");
  return rows.map(row => {
    if (!isUnknownArray(row)) throw new ScriptError("Il lettore CSV ha restituito una riga che non è un elenco di campi");
    return row.map(cell => {
      if (typeof cell !== "string") throw new ScriptError("Il lettore CSV ha restituito un campo che non è testo");
      return cell;
    });
  });
}

// Una riga con tutti e quattro i campi dell'intestazione: il controllo è quello di
// prima, ma detto in modo che i quattro campi risultino presenti.
function hasHeaderCells(cells: readonly string[]): cells is readonly [string, string, string, string] {
  return cells.length === HEADER.length;
}

export function parseRegionalSpending(text: string, year: number): SpendingRow[] {
  const rows = delimitedRows(text).map(trimTrailing);
  const header = rows[0] ?? [];
  if (header.join("|") !== HEADER.join("|")) throw new ScriptError(`Intestazione inattesa per il ${year}: ${header.join(";")}`);
  const wanted = new Map<string, SpendingMeasureId>(measureIds().map((id): readonly [string, SpendingMeasureId] => [MEASURES[id], id]));
  const parsed: SpendingRow[] = [];
  for (const [index, cells] of rows.slice(1).entries()) {
    if (!hasHeaderCells(cells)) throw new ScriptError(`${year}, riga ${index + 2}: ${cells.length} campi invece di ${HEADER.length}`);
    const [rowYear, territory, measureLabel, valueRaw] = cells;
    if (Number(rowYear) !== year) throw new ScriptError(`${year}, riga ${index + 2}: anno ${rowYear}`);
    const measure = wanted.get(measureLabel);
    if (!measure) continue;
    const value = Number(valueRaw);
    if (!territory || !/^-?\d+(\.\d+)?$/.test(valueRaw) || !Number.isFinite(value) || value < 0)
      throw new ScriptError(`${year}, riga ${index + 2}: valore non riconosciuto (${cells.join(";")})`);
    parsed.push({ territory, measure, value });
  }
  if (!parsed.length) throw new ScriptError(`${year}: nessuna riga utile`);
  return parsed;
}

export function territoryKind(name: string): StateSpendingKind {
  if (name === COUNTRY) return "country";
  if (AREAS.some(area => area === name)) return "area";
  return "region";
}

// ---------------------------------------------------------------------------
// Costruzione e validazione dello snapshot
// ---------------------------------------------------------------------------

export function buildSnapshot({ datasets, rowsByYear, retrievedAt = new Date().toISOString() }: BuildSnapshotOptions): SpendingSnapshot {
  const territories = new Map<string, DraftTerritory>();
  for (const dataset of datasets) {
    const rows = rowsByYear[dataset.year];
    if (!rows) throw new SnapshotShapeError(DEFAULT_OUTPUT, `Mancano le righe del ${dataset.year}`);
    for (const row of rows) {
      const existing = territories.get(row.territory);
      const territory: DraftTerritory = existing ?? {
        name: row.territory,
        kind: territoryKind(row.territory),
        values: { perCapita: {}, total: {}, gdpShare: {} }
      };
      if (!existing) territories.set(row.territory, territory);
      const slot = territory.values[row.measure];
      if (dataset.year in slot) throw new SnapshotShapeError(DEFAULT_OUTPUT, `Valore duplicato: ${row.territory} ${row.measure} ${dataset.year}`);
      slot[dataset.year] = row.value;
    }
  }
  const snapshot: SpendingSnapshot = {
    source: {
      label: "BDAP · Ragioneria Generale dello Stato, Spesa Statale Regionalizzata",
      note: 'Spesa del bilancio dello Stato attribuita ai territori (quota regionalizzata, al netto degli interessi sul debito pubblico), come pubblicata da BDAP nella tavola "Territorio destinatario finale della spesa consolidata". È spesa dello Stato, non spesa pubblica: non comprende Regioni, enti locali e previdenza e non è confrontabile con i Conti Pubblici Territoriali.',
      catalogUrl: "https://bdap-opendata.rgs.mef.gov.it/",
      retrievedAt,
      datasets
    },
    years: datasets.map(dataset => dataset.year),
    measures: MEASURES,
    territories: [...territories.values()].sort((a, b) => a.name.localeCompare(b.name, "it"))
  };
  validateSnapshot(snapshot);
  return snapshot;
}

// Lo snapshot arriva anche dal disco, dove nessuno garantisce la forma: entra come
// valore ignoto e ogni controllo dice cosa manca, come prima.
function checkedTerritory(value: unknown): CheckedTerritory {
  if (!isRecord(value) || typeof value["name"] !== "string" || typeof value["kind"] !== "string" || !isRecord(value["values"]))
    throw new SnapshotShapeError(DEFAULT_OUTPUT, "Territorio fuori forma");
  return { name: value["name"], kind: value["kind"], values: value["values"] };
}

export function validateSnapshot(value: unknown): void {
  if (!isRecord(value)) throw new SnapshotShapeError(DEFAULT_OUTPUT, "Snapshot fuori forma");
  const source = value["source"];
  if (!isRecord(source)) throw new SnapshotShapeError(DEFAULT_OUTPUT, "Data di acquisizione mancante");
  const retrievedAt = source["retrievedAt"];
  if (typeof retrievedAt !== "string" || !retrievedAt || !Number.isFinite(Date.parse(retrievedAt)))
    throw new SnapshotShapeError(DEFAULT_OUTPUT, "Data di acquisizione mancante");
  const note = source["note"];
  if (typeof note !== "string" || !note.includes("spesa dello Stato, non spesa pubblica"))
    throw new SnapshotShapeError(DEFAULT_OUTPUT, "Il perimetro va dichiarato");
  const datasets = source["datasets"];
  if (!isUnknownArray(datasets) || !datasets.length) throw new SnapshotShapeError(DEFAULT_OUTPUT, "Dataset di origine mancanti");
  for (const dataset of datasets) {
    if (!isRecord(dataset)) throw new SnapshotShapeError(DEFAULT_OUTPUT, "Dataset di origine fuori forma");
    const url = dataset["url"];
    if (typeof url !== "string") throw new SnapshotShapeError(DEFAULT_OUTPUT, "Dataset di origine senza indirizzo");
    officialDataUrl(url);
    const title = dataset["title"];
    const titleMatch = typeof title === "string" ? TITLE_PATTERN.exec(title) : null;
    const year = dataset["year"];
    if (!titleMatch || typeof year !== "number" || Number(titleMatch[1]) !== year)
      throw new SnapshotShapeError(DEFAULT_OUTPUT, `Dataset incoerente: ${describe(title)}`);
    const observedAt = dataset["observedAt"];
    if (observedAt !== null && (typeof observedAt !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(observedAt)))
      throw new SnapshotShapeError(DEFAULT_OUTPUT, `Data di osservazione non valida: ${describe(observedAt)}`);
  }
  const years = value["years"];
  if (!isNumberArray(years) || years.length < 5 || years.some((year, index) => index > 0 && year - 1 !== years[index - 1]))
    throw new SnapshotShapeError(DEFAULT_OUTPUT, "Anni non contigui");
  if (JSON.stringify(value["measures"]) !== JSON.stringify(MEASURES)) throw new SnapshotShapeError(DEFAULT_OUTPUT, "Misure inattese");
  const listed = value["territories"];
  if (!isUnknownArray(listed)) throw new SnapshotShapeError(DEFAULT_OUTPUT, "Territori mancanti");
  const territories = listed.map(checkedTerritory);
  const regions = territories.filter(territory => territory.kind === "region");
  const country = territories.find(territory => territory.kind === "country");
  if (regions.length !== REGION_COUNT || !country)
    throw new SnapshotShapeError(DEFAULT_OUTPUT, `Territori inattesi: ${regions.length} regioni, Italia ${country ? "presente" : "assente"}`);
  for (const territory of territories) {
    if (territoryKind(territory.name) !== territory.kind) throw new SnapshotShapeError(DEFAULT_OUTPUT, `Tipo di territorio incoerente: ${territory.name}`);
    for (const measure of measureIds()) {
      const values = territory.values[measure];
      if (!isRecord(values)) throw new SnapshotShapeError(DEFAULT_OUTPUT, `Misura mancante: ${territory.name} ${measure}`);
      for (const [year, amount] of Object.entries(values)) {
        if (!years.includes(Number(year)) || typeof amount !== "number" || !Number.isFinite(amount) || amount < 0)
          throw new SnapshotShapeError(DEFAULT_OUTPUT, `Valore non valido: ${territory.name} ${measure} ${year}`);
      }
      if (territory.kind !== "area")
        for (const year of years) if (!(year in values)) throw new SnapshotShapeError(DEFAULT_OUTPUT, `Manca ${measure} per ${territory.name} nel ${year}`);
    }
  }
}

// ---------------------------------------------------------------------------
// Sincronizzazione
// ---------------------------------------------------------------------------

async function fetchCsv(value: string, fetchImpl: typeof fetch = fetch, attempt = 1): Promise<string> {
  const url = officialDataUrl(value);
  try {
    const response = await fetchImpl(url, { redirect: "manual", signal: AbortSignal.timeout(120_000) });
    if (!response.ok) throw new ScriptError(`BDAP HTTP ${response.status} per ${url.pathname}`);
    return new TextDecoder("windows-1252").decode(await response.arrayBuffer());
  } catch (error) {
    if (attempt >= 3) throw error;
    await new Promise(resolve => setTimeout(resolve, attempt * 2000));
    return fetchCsv(value, fetchImpl, attempt + 1);
  }
}

export async function syncStateSpendingRegions({
  catalogPath = DEFAULT_CATALOG,
  output = DEFAULT_OUTPUT,
  fetchImpl = fetch
}: SyncStateSpendingRegionsOptions = {}): Promise<SpendingSnapshot> {
  const catalog = await readCatalog(catalogPath);
  const datasets = selectDatasets(catalog);
  const rowsByYear: Record<string, readonly SpendingRow[]> = {};
  for (const dataset of datasets) {
    const rows = parseRegionalSpending(await fetchCsv(dataset.url, fetchImpl), dataset.year);
    rowsByYear[dataset.year] = rows;
    console.log(`BDAP Spesa Statale Regionalizzata: ${dataset.year} (${rows.length} valori)`);
  }
  const snapshot = buildSnapshot({ datasets, rowsByYear });
  await mkdir(dirname(output), { recursive: true });
  const temporary = `${output}.${process.pid}.tmp`;
  await writeFile(temporary, JSON.stringify(snapshot) + "\n", "utf8");
  await rename(temporary, output);
  console.log(`Snapshot Spesa Statale Regionalizzata validato: ${output} (${String(snapshot.years[0])}-${String(snapshot.years.at(-1))})`);
  return snapshot;
}

const entryPoint = process.argv[1];
if (entryPoint && import.meta.url === pathToFileURL(entryPoint).href) {
  await syncStateSpendingRegions();
}
