// «Su 100 euro che l'azienda spende per te, quanti arrivano sul tuo conto?» (/viaggio-di-un-euro).
// Scarica da Eurostat i redditi dei quattro casi standard del modello fiscale (earn_nt_net) e il
// cuneo fiscale pubblicato (earn_nt_taxwedge), che serve solo a verificare che il costo del lavoro
// letto sia quello su cui Eurostat calcola il cuneo. Non è BDAP: è una fonte esterna dichiarata.
import { mkdir, writeFile, rename } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { EuroJourneyCase, EuroJourneyCaseId, EuroJourneyEarnings, EuroJourneySnapshot } from "../src/site/types.ts";
import { ScriptError, SnapshotShapeError } from "./errors.ts";
import { isoUpdated, officialEurostatUrl } from "./sync-come-va.ts";

const OUTPUT = fileURLToPath(new URL("../public/data/euro-journey.json", import.meta.url));
const API = "https://ec.europa.eu/eurostat/api/dissemination/sdmx/2.1/data/";

// Il primo anno raccontato: il 2002, quando l'euro è arrivato nei portafogli.
export const START_YEAR = 2002;

// Il primo anno stimato dal Centro comune di ricerca della Commissione (EUROMOD) invece che
// dall'OCSE: i metadati di Eurostat (earn_net_esms) dicono che per questo il 2024 è segnato "b".
// La pagina racconta quel passaggio; se Eurostat smettesse di segnarlo, la validazione si ferma.
export const JRC_FIRST_YEAR = 2024;

// I quattro casi del modello fiscale, nell'ordine in cui la pagina li propone.
export const CASES = [
  { id: "low", code: "P1_NCH_AW67" },
  { id: "average", code: "P1_NCH_AW100" },
  { id: "high", code: "P1_NCH_AW167" },
  { id: "family", code: "CPL_CH2_AW100" }
] as const satisfies readonly { readonly id: EuroJourneyCaseId; readonly code: string }[];

// Le serie Eurostat: la chiave SDMX fissa tutte le dimensioni tranne il tempo.
export const SOURCE_DATASETS = [
  { id: "earnings", code: "earn_nt_net", key: `A.EUR.TOTAL+GRS+SOC+TAX+FAM+NET.${CASES.map(item => item.code).join("+")}.IT` },
  // Il cuneo fiscale pubblicato (single al 67% del salario medio): serve a verificare che il
  // costo del lavoro letto in earn_nt_net sia davvero quello su cui Eurostat calcola il cuneo.
  { id: "taxWedge", code: "earn_nt_taxwedge", key: "A.RT.IT" }
] as const;

export type SourceDataset = (typeof SOURCE_DATASETS)[number];
export type DatasetId = SourceDataset["id"];

// ---------------------------------------------------------------------------
// Indirizzi: solo HTTPS sull'host Eurostat, nessuna credenziale né porta
// ---------------------------------------------------------------------------

// Il controllo sull'host Eurostat è quello di sync-come-va.ts, che a sua volta usa quello unico di
// sync-europe.ts con il percorso SDMX 2.1: una sola allowlist per tutto il portale.
export function queryUrl(spec: SourceDataset): string {
  const url = officialEurostatUrl(`${API}${spec.code}/${spec.key}`);
  url.searchParams.set("format", "SDMX-CSV");
  url.searchParams.set("compressed", "false");
  url.searchParams.set("startPeriod", String(START_YEAR));
  return url.href;
}
// Il fetch da usare: i test ne passano uno finto, la sincronizzazione vera usa quello di Node.
export type FetchLike = (input: URL, init: RequestInit) => Promise<Response>;

// Segue al massimo tre redirect, ricontrollando l'host a ogni passo: un redirect verso un altro
// dominio si ferma qui invece di essere seguito in silenzio.
async function fetchChecked(value: string | URL, check: (url: string | URL) => URL, fetchImpl: FetchLike): Promise<Response> {
  let url = check(value);
  for (let redirects = 0; redirects <= 3; redirects += 1) {
    const response = await fetchImpl(url, { redirect: "manual", signal: AbortSignal.timeout(120_000) });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get("location");
      if (!location) throw new ScriptError(`Redirect senza destinazione da ${url.href}`);
      url = check(new URL(location, url));
      continue;
    }
    if (!response.ok) throw new ScriptError(`HTTP ${response.status} da ${url.href}`);
    return response;
  }
  throw new ScriptError(`Troppi redirect da ${String(value)}`);
}

const eurostatCheck = (value: string | URL): URL => officialEurostatUrl(String(value));

// ---------------------------------------------------------------------------
// SDMX-CSV: una riga per osservazione, le dimensioni per nome di colonna
// ---------------------------------------------------------------------------

// Una osservazione con tutte le colonne della riga: qui servono anche le dimensioni (il caso, la
// voce del reddito, la voce di bilancio), non solo paese e periodo.
export type SdmxRecord = ReadonlyMap<string, string>;

export function readSdmxTable(text: string): readonly SdmxRecord[] {
  const lines = text
    .replace(/^\uFEFF/, "")
    .trim()
    .split(/\r?\n/)
    .filter(Boolean);
  const [headerLine, ...body] = lines;
  if (headerLine === undefined || body.length === 0) throw new ScriptError("CSV Eurostat vuoto");
  const header = headerLine.split(",").map(cell => cell.trim());
  for (const column of ["TIME_PERIOD", "OBS_VALUE", "LAST UPDATE"]) {
    if (!header.includes(column)) throw new ScriptError(`Colonna ${column} mancante nel CSV Eurostat`);
  }
  // Le etichette delle serie qui interrogate non contengono virgole: una riga di lunghezza
  // diversa dall'intestazione vuol dire che il formato è cambiato, e ci si ferma.
  return body.map(line => {
    const cells = line.split(",");
    if (cells.length !== header.length) throw new ScriptError(`Riga CSV Eurostat con ${cells.length} campi invece di ${header.length}: ${line}`);
    return new Map(header.map((name, index): [string, string] => [name, cells[index] ?? ""]));
  });
}

function cell(record: SdmxRecord, column: string): string {
  const value = record.get(column);
  if (value === undefined) throw new ScriptError(`Colonna ${column} mancante nella riga Eurostat`);
  return value;
}

// Il valore numerico di una riga, oppure null se Eurostat non lo pubblica (cella vuota).
function numberOf(record: SdmxRecord): number | null {
  const text = cell(record, "OBS_VALUE");
  if (text === "") return null;
  const value = Number(text);
  if (!Number.isFinite(value)) throw new ScriptError(`Valore non numerico nel CSV Eurostat: ${text}`);
  return value;
}

function yearOf(record: SdmxRecord): number {
  const period = cell(record, "TIME_PERIOD");
  if (!/^\d{4}$/.test(period)) throw new ScriptError(`Periodo non annuale nel CSV Eurostat: ${period}`);
  return Number(period);
}

// La data di aggiornamento dichiarata: la stessa in ogni riga di un dataset.
function updatedOf(records: readonly SdmxRecord[]): string {
  const [first] = records;
  if (first === undefined) throw new ScriptError("CSV Eurostat senza righe");
  return isoUpdated(cell(first, "LAST UPDATE"));
}

// ---------------------------------------------------------------------------
// Dalle tabelle Eurostat alle serie dello snapshot
// ---------------------------------------------------------------------------

type EarningsItem = "TOTAL" | "GRS" | "SOC" | "TAX" | "FAM" | "NET";
const EARNINGS_ITEMS: readonly EarningsItem[] = ["TOTAL", "GRS", "SOC", "TAX", "FAM", "NET"];

// Gli anni di un caso: le sei voci dell'anno devono esserci tutte, o l'anno resta fuori.
export function buildCase(records: readonly SdmxRecord[], spec: (typeof CASES)[number]): EuroJourneyCase {
  const byYear = new Map<number, Map<EarningsItem, number>>();
  const flags = new Map<number, string>();
  for (const record of records) {
    if (cell(record, "ecase") !== spec.code || cell(record, "currency") !== "EUR" || cell(record, "geo") !== "IT") continue;
    const item = EARNINGS_ITEMS.find(code => code === cell(record, "estruct"));
    const value = numberOf(record);
    if (item === undefined || value === null) continue;
    const year = yearOf(record);
    if (year < START_YEAR) continue;
    const row = byYear.get(year) ?? new Map<EarningsItem, number>();
    row.set(item, value);
    byYear.set(year, row);
    // Il segnale di interruzione vale per l'anno: basta che una voce lo porti.
    const flag = record.get("OBS_FLAG") ?? "";
    if (flag.includes("b")) flags.set(year, "b");
  }
  const years = [...byYear]
    .flatMap(([year, row]): EuroJourneyEarnings[] => {
      const [labourCost, gross, employeeContributions, incomeTax, familyAllowances, net] = EARNINGS_ITEMS.map(item => row.get(item));
      if (
        labourCost === undefined ||
        gross === undefined ||
        employeeContributions === undefined ||
        incomeTax === undefined ||
        familyAllowances === undefined ||
        net === undefined
      )
        return [];
      return [{ year, labourCost, gross, employeeContributions, incomeTax, familyAllowances, net, flag: flags.get(year) ?? "" }];
    })
    .sort((left, right) => left.year - right.year);
  return { id: spec.id, code: spec.code, years };
}

// Il cuneo fiscale pubblicato, anno per anno: solo per la verifica in validateSnapshot.
export function buildTaxWedge(records: readonly SdmxRecord[]): ReadonlyMap<number, number> {
  const wedge = new Map<number, number>();
  for (const record of records) {
    const value = numberOf(record);
    if (cell(record, "geo") === "IT" && value !== null) wedge.set(yearOf(record), value);
  }
  return wedge;
}

// ---------------------------------------------------------------------------
// Lo snapshot
// ---------------------------------------------------------------------------

export interface EuroJourneyInputs {
  readonly csvByDataset: Readonly<Record<DatasetId, string>>;
  readonly retrievedAt?: string;
}

export function buildSnapshot({ csvByDataset, retrievedAt = new Date().toISOString() }: EuroJourneyInputs): EuroJourneySnapshot {
  const tables = {
    earnings: readSdmxTable(csvByDataset.earnings),
    taxWedge: readSdmxTable(csvByDataset.taxWedge)
  } as const satisfies Record<DatasetId, readonly SdmxRecord[]>;
  const allCases = CASES.map(spec => buildCase(tables.earnings, spec));
  // L'ultimo anno raccontato è quello che hanno tutti e quattro i casi. Un elenco vuoto ferma la
  // sincronizzazione qui, con il suo nome, invece di diventare un anno inventato.
  const lastYearOf = (years: readonly { readonly year: number }[], what: string): number => {
    const last = years.at(-1);
    if (last === undefined) throw new ScriptError(`Nessun anno pubblicato per ${what}`);
    return last.year;
  };
  const latestYear = Math.min(...allCases.map(item => lastYearOf(item.years, item.code)));
  const cases = allCases.map(item => ({ ...item, years: item.years.filter(row => row.year >= START_YEAR && row.year <= latestYear) }));
  // Tutti gli anni che Eurostat segna come interruzione di serie in almeno un caso, una volta sola
  // e in ordine: la pagina li segna tutti, non solo il primo.
  const breakYears = [...new Set(cases.flatMap(item => item.years.filter(row => row.flag.includes("b")).map(row => row.year)))].sort(
    (left, right) => left - right
  );
  const snapshot: EuroJourneySnapshot = {
    source: {
      label: "Eurostat",
      retrievedAt,
      datasets: SOURCE_DATASETS.map(spec => ({ id: spec.id, code: spec.code, apiUrl: queryUrl(spec), updated: updatedOf(tables[spec.id]) }))
    },
    coverage: { startYear: START_YEAR, latestYear, breakYears },
    cases
  };
  validateSnapshot(snapshot, buildTaxWedge(tables.taxWedge));
  return snapshot;
}

// Gli anni di un elenco sono contigui dal primo all'ultimo, senza buchi né doppioni.
function contiguous(years: readonly number[], first: number, last: number): boolean {
  return years.length === last - first + 1 && years.every((year, index) => year === first + index);
}

export function validateSnapshot(snapshot: EuroJourneySnapshot, publishedWedge: ReadonlyMap<number, number>): void {
  const fail = (message: string): never => {
    throw new SnapshotShapeError(OUTPUT, message);
  };
  const { coverage } = snapshot;
  if (!Number.isFinite(Date.parse(snapshot.source.retrievedAt))) fail("retrievedAt non valido");
  if (coverage.startYear !== START_YEAR || coverage.latestYear < 2024) fail(`Copertura inattesa: ${coverage.startYear}–${coverage.latestYear}`);
  // Le interruzioni di serie: in ordine, una volta sola, dentro la finestra; fra queste il
  // passaggio al Centro comune di ricerca; e ogni anno segnato "b" in un caso è nell'elenco.
  const { breakYears } = coverage;
  const ordered = breakYears.every(
    (year, index) => year >= coverage.startYear && year <= coverage.latestYear && (index === 0 || year > (breakYears[index - 1] ?? Number.POSITIVE_INFINITY))
  );
  if (!ordered) fail(`Interruzioni di serie non valide: ${breakYears.join(", ")}`);
  if (!breakYears.includes(JRC_FIRST_YEAR)) fail(`Manca l'interruzione di serie del ${JRC_FIRST_YEAR}, il passaggio dall'OCSE al Centro comune di ricerca`);
  for (const item of snapshot.cases) {
    for (const row of item.years) {
      if (row.flag.includes("b") && !breakYears.includes(row.year)) fail(`Interruzione di serie del ${row.year} (${item.code}) non segnata`);
    }
  }
  if (snapshot.source.datasets.length !== SOURCE_DATASETS.length) fail("Elenco delle fonti cambiato");
  for (const spec of SOURCE_DATASETS) {
    const dataset = snapshot.source.datasets.find(item => item.id === spec.id);
    if (dataset?.code !== spec.code || dataset.apiUrl !== queryUrl(spec) || !/^\d{4}-\d{2}-\d{2}$/.test(dataset.updated)) fail(`Fonte non valida: ${spec.id}`);
  }
  // I quattro casi, nell'ordine dello script, con tutti gli anni della finestra.
  if (JSON.stringify(snapshot.cases.map(item => [item.id, item.code])) !== JSON.stringify(CASES.map(item => [item.id, item.code])))
    fail("Elenco dei casi cambiato");
  for (const item of snapshot.cases) {
    if (
      !contiguous(
        item.years.map(row => row.year),
        coverage.startYear,
        coverage.latestYear
      )
    )
      fail(`Anni incompleti per ${item.code}`);
    for (const row of item.years) {
      const values = [row.labourCost, row.gross, row.employeeContributions, row.incomeTax, row.familyAllowances, row.net];
      if (!values.every(value => Number.isFinite(value) && value >= 0) || !(row.net > 0) || row.labourCost < row.gross)
        fail(`Importi non validi per ${item.code} ${row.year}`);
      // Il netto pubblicato è lordo meno imposte e contributi più assegni: dal 2025 Eurostat vi
      // somma altri trasferimenti che non scompone. Si accetta la differenza se è positiva e
      // piccola rispetto al costo del lavoro; un salto più grande vuol dire che le voci sono cambiate.
      const residual = row.net - (row.gross - row.incomeTax - row.employeeContributions + row.familyAllowances);
      if (residual < -1 || residual > row.labourCost * 0.06) fail(`Netto incoerente con le voci per ${item.code} ${row.year}: ${residual.toFixed(2)}`);
    }
  }
  // La verifica incrociata: il cuneo ricalcolato dai redditi del single al 67% coincide con quello
  // pubblicato da Eurostat, che ha un decimale. Se non coincide, TOTAL non è il costo del lavoro.
  const low = snapshot.cases.find(item => item.id === "low");
  if (low === undefined) return fail("Caso al 67% mancante");
  for (const row of low.years) {
    const published = publishedWedge.get(row.year);
    if (published === undefined) fail(`Cuneo fiscale pubblicato mancante per il ${row.year}`);
    const computed = ((row.labourCost - row.gross + row.employeeContributions + row.incomeTax) / row.labourCost) * 100;
    if (published !== undefined && Math.abs(computed - published) > 0.06)
      fail(`Cuneo ricalcolato ${computed.toFixed(2)} diverso da quello pubblicato ${published} nel ${row.year}`);
  }
}

// ---------------------------------------------------------------------------
// La sincronizzazione
// ---------------------------------------------------------------------------

export interface SyncEuroJourneyOptions {
  readonly output?: string;
  readonly fetchImpl?: FetchLike;
}

export async function syncEuroJourney({ output = OUTPUT, fetchImpl = fetch }: SyncEuroJourneyOptions = {}): Promise<EuroJourneySnapshot> {
  const csvByDataset: Record<string, string> = {};
  for (const spec of SOURCE_DATASETS) {
    csvByDataset[spec.id] = await (await fetchChecked(queryUrl(spec), eurostatCheck, fetchImpl)).text();
    console.log(`Eurostat: ${spec.code}`);
  }
  const { earnings, taxWedge } = csvByDataset;
  if (earnings === undefined || taxWedge === undefined) throw new ScriptError("CSV Eurostat mancante");
  const snapshot = buildSnapshot({ csvByDataset: { earnings, taxWedge } });
  await mkdir(dirname(output), { recursive: true });
  const temporary = `${output}.${process.pid}.tmp`;
  await writeFile(temporary, `${JSON.stringify(snapshot)}\n`, "utf8");
  await rename(temporary, output);
  console.log(`Dall'azienda al conto: redditi ${snapshot.coverage.startYear}–${snapshot.coverage.latestYear} → ${output}`);
  return snapshot;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  syncEuroJourney().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
