import { mkdir, writeFile, rename } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { CORPORATE_TAX_GEOS } from "../src/site/types.ts";
import type {
  ComeVaCorporateTaxes,
  ComeVaLabour,
  ComeVaRateSeries,
  ComeVaRatesByGeo,
  ComeVaSnapshot,
  CorporateTaxGeo,
  LabourGeo,
  LabourSex
} from "../src/site/types.ts";
import { GOVERNMENTS, GOVERNMENT_SOURCES } from "./sync-analyses.ts";
import { ScriptError, SnapshotShapeError } from "./errors.ts";
import { officialEurostatUrl as officialEurostatApiUrl } from "./sync-europe.ts";
import { COUNTRIES } from "../src/site/europe-model.ts";

// "Come va l'Italia?": lavoro, crescita e pressione fiscale (con le imposte sui redditi delle società)
// e la cronologia dei governi.
// Fonte esterna a BDAP: Eurostat (API SDMX 2.1, CSV). Le fasce dei governi vengono dalla
// stessa lista di sync-analyses.ts, così la cronologia è una sola in tutto il portale.
const API = "https://ec.europa.eu/eurostat/api/dissemination/sdmx/2.1/data/";
const OUTPUT = fileURLToPath(new URL("../public/data/come-va.json", import.meta.url));
export const AGGREGATES = ["EU27_2020", "EA21"] as const;
export const GEOS = [...COUNTRIES, ...AGGREGATES] as const;
// I paesi di ogni serie stanno nella chiave della query: le serie del lavoro chiedono solo l'Italia e
// l'UE-27, quelle del PIL e della pressione fiscale tutti i paesi (dimensione geo vuota).
export const SOURCE_DATASETS = [
  // Lavoro, trimestrale, Italia e UE-27, totale, donne e uomini: il tasso di occupazione (EMP_LFS) e
  // quello di attività (ACT, occupati più chi cerca lavoro), destagionalizzati, 15-64 anni, in
  // percentuale della popolazione della stessa età (PC_POP). Tassi pubblicati da Eurostat, non
  // ricavati da conteggi: occupati, in cerca e inattivi su 100 persone stanno sulla stessa base.
  { id: "employmentRate", code: "lfsi_emp_q", key: "Q.EMP_LFS.SA.T+F+M.Y15-64.PC_POP.IT+EU27_2020", since: "2009" },
  { id: "activityRate", code: "lfsi_emp_q", key: "Q.ACT.SA.T+F+M.Y15-64.PC_POP.IT+EU27_2020", since: "2009" },
  // Gli occupati in Italia, stessa serie del tasso ma in migliaia di persone (THS_PER), totale, 15-64
  // anni, destagionalizzati: la risposta a «quante persone lavorano», accanto al tasso. Chiave
  // verificata sull'API il 17 dicembre 2026 (2026-Q2: 23.418 migliaia).
  { id: "employedCount", code: "lfsi_emp_q", key: "Q.EMP_LFS.SA.T.Y15-64.THS_PER.IT", since: "2009" },
  // PIL a prezzi costanti, destagionalizzato, indice 2015 = 100: tutti i paesi.
  { id: "gdp", code: "namq_10_gdp", key: "Q.CLV_I15.SCA.B1GQ.", since: "2000" },
  // Pressione fiscale: imposte e contributi sociali in % del PIL, tutti i paesi, annuale.
  { id: "taxes", code: "gov_10a_taxag", key: "A.PC_GDP.S13.D2_D5_D91_D61_M_D995.", since: "1995" },
  // Imposte sui redditi o profitti delle società (D51B_C2, plusvalenze comprese), amministrazioni
  // pubbliche (S13), in % del PIL, annuale: i paesi che /pressione-fiscale confronta (Italia, Germania,
  // Francia, Spagna) e l'UE-27. Chiave verificata sull'API SDMX-CSV il 29 ottobre 2026: freq, unit,
  // sector, na_item, geo.
  { id: "corporateTaxes", code: "gov_10a_taxag", key: "A.PC_GDP.S13.D51B_C2.IT+DE+FR+ES+EU27_2020", since: "1995" }
] as const;

// La scheda di una serie Eurostat e il suo identificativo: l'elenco è chiuso, quindi le
// chiavi delle tabelle intermedie sono quelle di SOURCE_DATASETS e non altre.
export type SourceDataset = (typeof SOURCE_DATASETS)[number];
export type DatasetId = SourceDataset["id"];

// Il CSV scaricato per ogni serie, indicizzato per identificativo.
export type CsvByDataset = Readonly<Record<string, string>>;

// Una osservazione del CSV: paese, periodo e valore già letto come numero.
export interface SdmxObservation {
  readonly geo: string;
  // Il sesso (T, F, M) quando il CSV ha la colonna, altrimenti "".
  readonly sex: string;
  readonly period: string;
  readonly value: number;
  readonly flag: string;
  readonly updated: string;
}

// Le osservazioni di una serie, almeno una: la prima porta la data di aggiornamento.
type Observations = readonly [SdmxObservation, ...SdmxObservation[]];
type ParsedDatasets = Record<DatasetId, Observations>;

// I paesi e i sessi dei tassi del lavoro: le stesse chiavi del tipo dello snapshot.
export const LABOUR_GEOS: readonly LabourGeo[] = ["IT", "EU27_2020"];
export const LABOUR_SEXES: readonly LabourSex[] = ["T", "F", "M"];

export interface SyncComeVaOptions {
  readonly output?: string;
  readonly fetchImpl?: typeof fetch;
}

// Il controllo sull'host è quello unico di sync-europe.ts (protocollo, host, porta,
// credenziali, percorso): qui si passa soltanto il percorso di questo prodotto, SDMX 2.1,
// e il messaggio in italiano che questa pagina scrive. Due copie della stessa allowlist
// vorrebbero dire che una stretta applicata a una lascia larga l'altra.
const COME_VA_API_PATH = new URL(API).pathname;

export function officialEurostatUrl(value: string): URL {
  return officialEurostatApiUrl(value, { pathPrefix: COME_VA_API_PATH, reason: "URL Eurostat non ufficiale" });
}

export function queryUrl(spec: SourceDataset): string {
  const url = officialEurostatUrl(`${API}${spec.code}/${spec.key}`);
  url.searchParams.set("format", "SDMX-CSV");
  url.searchParams.set("compressed", "false");
  url.searchParams.set("startPeriod", spec.since);
  return url.href;
}

// Le posizioni delle colonne che servono dentro una riga del CSV, più la larghezza
// dell'intestazione: una riga con meno campi di così non è una osservazione.
interface SdmxColumns {
  readonly geo: number;
  readonly period: number;
  readonly value: number;
  readonly updated: number;
  readonly flag: number;
  readonly sex: number;
  readonly width: number;
}

// I campi di una riga già estratti, oppure null se la riga è più corta dell'intestazione.
interface SdmxCells {
  readonly geo: string;
  readonly period: string;
  readonly value: string;
  readonly updated: string;
  readonly flag: string;
  readonly sex: string;
}

function readLine(line: string, columns: SdmxColumns): SdmxCells | null {
  const cells = line.split(",");
  if (cells.length < columns.width) return null;
  const geo = cells[columns.geo],
    period = cells[columns.period],
    value = cells[columns.value],
    updated = cells[columns.updated];
  if (geo === undefined || period === undefined || value === undefined || updated === undefined) return null;
  return {
    geo,
    period,
    value,
    updated,
    flag: columns.flag < 0 ? "" : (cells[columns.flag] ?? ""),
    sex: columns.sex < 0 ? "" : (cells[columns.sex] ?? "")
  };
}

// Il risultato della lettura: le osservazioni e quante righe sono state saltate perché
// incomplete. Il conteggio esce di qui perché solo chi chiama sa di quale serie si tratta e
// può dirlo nel messaggio.
export interface ParsedSdmxCsv {
  readonly rows: readonly SdmxObservation[];
  readonly skipped: number;
}

// SDMX-CSV: una riga per osservazione, colonne fisse in testa (DATAFLOW, LAST UPDATE, …),
// poi le dimensioni, poi TIME_PERIOD, OBS_VALUE, OBS_FLAG. I valori mancanti restano fuori.
export function readSdmxCsv(text: string): ParsedSdmxCsv {
  const lines = text
    .replace(/^\uFEFF/, "")
    .trim()
    .split(/\r?\n/)
    .filter(Boolean);
  const [headerLine] = lines;
  if (headerLine === undefined || lines.length < 2) throw new ScriptError("CSV Eurostat vuoto");
  const header = headerLine.split(",").map(cell => cell.trim());
  const column = (name: string): number => {
    const index = header.indexOf(name);
    if (index < 0) throw new ScriptError(`Colonna ${name} mancante nel CSV Eurostat`);
    return index;
  };
  const columns: SdmxColumns = {
    geo: column("geo"),
    period: column("TIME_PERIOD"),
    value: column("OBS_VALUE"),
    updated: column("LAST UPDATE"),
    flag: header.indexOf("OBS_FLAG"),
    sex: header.indexOf("sex"),
    width: header.length
  };
  const rows: SdmxObservation[] = [];
  let skipped = 0;
  for (const line of lines.slice(1)) {
    const cells = readLine(line, columns);
    // Una riga più corta dell'intestazione (un campo fra virgolette con la virgola dentro,
    // l'ultima riga troncata, una colonna aggiunta) si salta e si conta: fermare qui tutta
    // la sincronizzazione lascerebbe il sito sullo snapshot vecchio, che è peggio che
    // perdere una osservazione.
    if (cells === null) {
      skipped += 1;
      continue;
    }
    // Una cella vuota è invece un dato che Eurostat non pubblica, non una riga rotta: resta
    // fuori senza finire nel conteggio, come prima.
    const number = cells.value === "" ? null : Number(cells.value);
    if (number === null || !Number.isFinite(number)) continue;
    rows.push({ geo: cells.geo, sex: cells.sex, period: cells.period, value: number, flag: cells.flag, updated: cells.updated });
  }
  return { rows, skipped };
}

// Le sole osservazioni, per chi non ha modo di dire da quale serie viene il CSV.
export function parseSdmxCsv(text: string): readonly SdmxObservation[] {
  return readSdmxCsv(text).rows;
}

// "21/07/26 11:00:00" → "2026-07-21": la data di aggiornamento dichiarata da Eurostat.
export function isoUpdated(text: string): string {
  const match = /^(\d{2})\/(\d{2})\/(\d{2}) /.exec(text);
  const [, day, month, year] = match ?? [];
  if (day === undefined || month === undefined || year === undefined) throw new ScriptError(`Data di aggiornamento Eurostat non riconosciuta: ${text}`);
  return `20${year}-${month}-${day}`;
}

const isQuarter = (period: string): boolean => /^\d{4}-Q[1-4]$/.test(period);
const isYear = (period: string): boolean => /^\d{4}$/.test(period);

function table(rows: readonly SdmxObservation[], geos: readonly string[], periods: readonly string[]): Record<string, (number | null)[]> {
  const byGeo = new Map<string, Map<string, number>>(geos.map((geo): [string, Map<string, number>] => [geo, new Map<string, number>()]));
  for (const row of rows) byGeo.get(row.geo)?.set(row.period, row.value);
  // Si scorre la mappa appena costruita, nell'ordine di geos: cercare di nuovo ogni paese
  // per nome vorrebbe dire rispondere a un "e se mancasse" che qui non può accadere.
  return Object.fromEntries([...byGeo].map(([geo, values]) => [geo, periods.map(period => values.get(period) ?? null)]));
}

// Le osservazioni di una serie, filtrate come le vuole la sua scheda.
function datasetRows(spec: SourceDataset, csvByDataset: CsvByDataset): Observations {
  const csv = csvByDataset[spec.id];
  if (csv === undefined) throw new SnapshotShapeError(OUTPUT, `CSV mancante per ${spec.code}`);
  const parsed = readSdmxCsv(csv);
  // Le righe saltate non spariscono in silenzio: se il CSV cambia forma il conteggio lo dice
  // qui, senza fermare la sincronizzazione.
  if (parsed.skipped > 0) console.warn(`${spec.code}: ${parsed.skipped} righe incomplete saltate nel CSV Eurostat.`);
  const rows = parsed.rows.filter(row => row.period >= spec.since);
  const [first, ...rest] = rows;
  if (first === undefined) throw new SnapshotShapeError(OUTPUT, `Nessuna osservazione per ${spec.code}`);
  return [first, ...rest];
}

// Un indicatore del lavoro per paese e per sesso, allineato ai trimestri dati: null dove il trimestre
// manca, e i flag della fonte solo dove ci sono. Il flag non toglie il valore: la rottura di serie del
// T1 2018 italiano resta un'osservazione, e il grafico interrompe la linea lì.
function rateTable(rows: Observations, quarters: readonly string[]): ComeVaRatesByGeo {
  const series = (geo: LabourGeo, sex: LabourSex): ComeVaRateSeries => {
    const mine = new Map(rows.filter(row => row.geo === geo && row.sex === sex).map((row): [string, SdmxObservation] => [row.period, row]));
    const flags = Object.fromEntries(
      quarters.flatMap((quarter): [string, string][] => {
        const flag = mine.get(quarter)?.flag.trim() ?? "";
        return flag ? [[quarter, flag]] : [];
      })
    );
    const values = quarters.map(quarter => mine.get(quarter)?.value ?? null);
    return Object.keys(flags).length ? { values, flags } : { values };
  };
  const bySex = (geo: LabourGeo): Readonly<Record<LabourSex, ComeVaRateSeries>> => ({ T: series(geo, "T"), F: series(geo, "F"), M: series(geo, "M") });
  return { IT: bySex("IT"), EU27_2020: bySex("EU27_2020") };
}

// Le imposte societarie: gli anni in cui almeno uno dei paesi ha il dato, in ordine, una serie per
// paese (null dove l'anno manca) e i flag della fonte solo dove ci sono (p = provvisorio).
export function corporateTaxBlock(rows: readonly SdmxObservation[]): ComeVaCorporateTaxes {
  const years = [...new Set(rows.filter(row => CORPORATE_TAX_GEOS.some(geo => geo === row.geo)).map(row => row.period))].filter(isYear).sort();
  const of = (geo: CorporateTaxGeo): Map<string, SdmxObservation> =>
    new Map(rows.filter(row => row.geo === geo).map((row): [string, SdmxObservation] => [row.period, row]));
  const pick = <T>(read: (mine: Map<string, SdmxObservation>) => T): Record<CorporateTaxGeo, T> => ({
    IT: read(of("IT")),
    DE: read(of("DE")),
    FR: read(of("FR")),
    ES: read(of("ES")),
    EU27_2020: read(of("EU27_2020"))
  });
  return {
    years,
    series: pick(mine => years.map(year => mine.get(year)?.value ?? null)),
    flags: pick(mine =>
      Object.fromEntries(
        years.flatMap((year): [string, string][] => {
          const flag = mine.get(year)?.flag.trim() ?? "";
          return flag ? [[year, flag]] : [];
        })
      )
    )
  };
}

// I trimestri del blocco del lavoro: tutti quelli che compaiono in una delle due serie, in ordine.
// Gli occupati italiani si allineano agli stessi trimestri: un trimestre che c'è solo nel conteggio non
// entra, uno che manca nel conteggio resta null.
function labourBlock(employment: Observations, activity: Observations, employed: Observations): ComeVaLabour {
  const quarters = [...new Set([...employment, ...activity].map(row => row.period))].filter(isQuarter).sort();
  return {
    quarters,
    employment: rateTable(employment, quarters),
    activity: rateTable(activity, quarters),
    employedItaly: rateTable(employed, quarters).IT.T
  };
}

export function buildSnapshot(csvByDataset: CsvByDataset, retrievedAt: string = new Date().toISOString()): ComeVaSnapshot {
  const parsed: ParsedDatasets = {
    employmentRate: datasetRows(SOURCE_DATASETS[0], csvByDataset),
    activityRate: datasetRows(SOURCE_DATASETS[1], csvByDataset),
    employedCount: datasetRows(SOURCE_DATASETS[2], csvByDataset),
    gdp: datasetRows(SOURCE_DATASETS[3], csvByDataset),
    taxes: datasetRows(SOURCE_DATASETS[4], csvByDataset),
    corporateTaxes: datasetRows(SOURCE_DATASETS[5], csvByDataset)
  };
  const gdpQuarters = [...new Set(parsed.gdp.filter(row => row.geo === "IT").map(row => row.period))].filter(isQuarter).sort();
  const taxYears = [...new Set(parsed.taxes.filter(row => row.geo === "IT").map(row => row.period))].filter(isYear).sort();
  const snapshot: ComeVaSnapshot = {
    source: {
      label: "Eurostat · European Commission",
      retrievedAt,
      datasets: SOURCE_DATASETS.map(spec => ({ id: spec.id, code: spec.code, apiUrl: queryUrl(spec), updated: isoUpdated(parsed[spec.id][0].updated) })),
      governments: GOVERNMENT_SOURCES
    },
    governments: GOVERNMENTS,
    geographies: GEOS,
    labour: labourBlock(parsed.employmentRate, parsed.activityRate, parsed.employedCount),
    gdp: { quarters: gdpQuarters, series: table(parsed.gdp, GEOS, gdpQuarters) },
    taxes: { years: taxYears, series: table(parsed.taxes, GEOS, taxYears) },
    corporateTaxes: corporateTaxBlock(parsed.corporateTaxes)
  };
  validateSnapshot(snapshot);
  return snapshot;
}

// I tassi del lavoro: una serie per paese e per sesso, lunga quanto i trimestri, valori fra 0 e 100;
// l'Italia senza buchi, l'UE-27 con al più due trimestri mancanti (può arrivare dopo). Gli occupati
// non superano mai le forze di lavoro (ACT comprende gli occupati): se succede, la serie è cambiata.
function validateLabour(labour: ComeVaLabour): void {
  for (const [name, table] of [
    ["employment", labour.employment],
    ["activity", labour.activity]
  ] as const) {
    for (const geo of LABOUR_GEOS) {
      for (const sex of LABOUR_SEXES) {
        const series = table[geo][sex];
        const values = series.values;
        if (values.length !== labour.quarters.length || !values.every(value => value === null || (Number.isFinite(value) && value > 0 && value < 100)))
          throw new SnapshotShapeError(OUTPUT, `Serie ${name} ${geo} ${sex} incompleta`);
        const missing = values.filter(value => value === null).length;
        if (geo === "IT" ? missing > 0 : missing > 2) throw new SnapshotShapeError(OUTPUT, `Serie ${name} ${geo} ${sex} con trimestri mancanti`);
        for (const [quarter, flag] of Object.entries(series.flags ?? {}))
          if (!labour.quarters.includes(quarter) || !/^[a-z]+$/.test(flag)) throw new SnapshotShapeError(OUTPUT, `Flag non valido in ${name} ${geo} ${sex}`);
      }
    }
  }
  for (const geo of LABOUR_GEOS)
    for (const sex of LABOUR_SEXES)
      labour.quarters.forEach((_quarter, index) => {
        const employed = labour.employment[geo][sex].values[index];
        const active = labour.activity[geo][sex].values[index];
        if (employed != null && active != null && employed > active) throw new SnapshotShapeError(OUTPUT, `Occupati sopra le forze di lavoro: ${geo} ${sex}`);
      });
  // Gli occupati: migliaia di persone, positivi, lunghi quanto i trimestri, senza buchi dove c'è il tasso
  // italiano. Diviso per il tasso danno la popolazione di 15-64 anni, che in Italia sta fra 30 e 45
  // milioni: fuori, l'unità o la voce sono cambiate.
  const counts = labour.employedItaly.values;
  if (counts.length !== labour.quarters.length || !counts.every(value => value === null || (Number.isFinite(value) && value > 0)))
    throw new SnapshotShapeError(OUTPUT, "Occupati italiani incompleti");
  labour.quarters.forEach((quarter, index) => {
    const count = counts[index];
    const rate = labour.employment.IT.T.values[index];
    if (rate == null) return;
    if (count == null) throw new SnapshotShapeError(OUTPUT, `Occupati italiani mancanti nel ${quarter}`);
    const population = count / (rate / 100);
    if (population < 30_000 || population > 45_000) throw new SnapshotShapeError(OUTPUT, `Occupati e tasso non coerenti nel ${quarter}`);
  });
}

// Le imposte societarie: anni in ordine dal 1995, una serie per paese lunga quanto gli anni, valori
// positivi e sotto il 20% del PIL (la voce vale qualche punto: un valore fuori vuol dire un'altra
// unità o un'altra voce), flag di sole lettere, e almeno un anno con il dato di tutti i paesi.
export function validateCorporateTaxes(block: ComeVaCorporateTaxes): void {
  const { years, series, flags } = block;
  if (!years.length || years[0] !== "1995" || !years.every(isYear) || !years.every((year, index) => index === 0 || (years[index - 1] ?? "") < year))
    throw new SnapshotShapeError(OUTPUT, "Anni delle imposte societarie non validi");
  for (const geo of CORPORATE_TAX_GEOS) {
    const values = series[geo];
    if (values.length !== years.length || !values.every(value => value === null || (Number.isFinite(value) && value > 0 && value < 20)))
      throw new SnapshotShapeError(OUTPUT, `Imposte societarie non valide per ${geo}`);
    for (const [year, flag] of Object.entries(flags[geo]))
      if (!years.includes(year) || !/^[a-z]+$/.test(flag)) throw new SnapshotShapeError(OUTPUT, `Flag non valido nelle imposte societarie di ${geo}`);
  }
  if (!years.some((_year, index) => CORPORATE_TAX_GEOS.every(geo => series[geo][index] != null)))
    throw new SnapshotShapeError(OUTPUT, "Imposte societarie senza un anno comune a tutti i paesi");
}

export function validateSnapshot(snapshot: ComeVaSnapshot): void {
  if (!Number.isFinite(Date.parse(snapshot.source.retrievedAt))) throw new SnapshotShapeError(OUTPUT, "retrievedAt non valido");
  if (snapshot.source.datasets.length !== SOURCE_DATASETS.length) throw new SnapshotShapeError(OUTPUT, "Elenco dataset incompleto");
  for (const spec of SOURCE_DATASETS) {
    const dataset = snapshot.source.datasets.find(item => item.id === spec.id);
    if (!dataset) throw new SnapshotShapeError(OUTPUT, `Fonte non valida: ${spec.id}`);
    if (dataset.code !== spec.code || officialEurostatUrl(dataset.apiUrl).href !== queryUrl(spec) || !/^\d{4}-\d{2}-\d{2}$/.test(dataset.updated))
      throw new SnapshotShapeError(OUTPUT, `Fonte non valida: ${spec.id}`);
  }
  if (JSON.stringify(snapshot.source.governments) !== JSON.stringify(GOVERNMENT_SOURCES))
    throw new SnapshotShapeError(OUTPUT, "Fonti dei governi diverse da sync-analyses");
  if (JSON.stringify(snapshot.governments) !== JSON.stringify(GOVERNMENTS))
    throw new SnapshotShapeError(OUTPUT, "Cronologia dei governi diversa da sync-analyses");
  snapshot.governments.forEach((government, index) => {
    const next = snapshot.governments[index + 1];
    if (!Number.isFinite(Date.parse(government.start))) throw new SnapshotShapeError(OUTPUT, `Inizio non valido: ${government.id}`);
    if (next ? government.end !== next.start : government.end !== null)
      throw new SnapshotShapeError(OUTPUT, `I governi devono essere contigui: ${government.id}`);
  });
  // Un elenco è in ordine se ogni voce viene dopo la precedente; la prima non ne ha una.
  const ordered = (list: readonly string[]): boolean =>
    list.every((item, index) => {
      const previous = list[index - 1];
      return previous === undefined || previous < item;
    });
  const { labour, gdp, taxes } = snapshot;
  if (!labour.quarters.length || !labour.quarters.every(isQuarter) || !ordered(labour.quarters))
    throw new SnapshotShapeError(OUTPUT, "Trimestri del lavoro non validi");
  validateLabour(labour);
  if (labour.quarters.length < 60 || labour.quarters[0] !== "2009-Q1") throw new SnapshotShapeError(OUTPUT, "Copertura del lavoro cambiata");
  if (!gdp.quarters.every(isQuarter) || !ordered(gdp.quarters) || gdp.quarters.length < 100 || gdp.quarters[0] !== "2000-Q1")
    throw new SnapshotShapeError(OUTPUT, "Trimestri del PIL non validi");
  if (!taxes.years.every(isYear) || !ordered(taxes.years) || taxes.years.length < 25 || taxes.years[0] !== "1995")
    throw new SnapshotShapeError(OUTPUT, "Anni della pressione fiscale non validi");
  validateCorporateTaxes(snapshot.corporateTaxes);
  if (JSON.stringify(snapshot.geographies) !== JSON.stringify(GEOS)) throw new SnapshotShapeError(OUTPUT, "Elenco dei paesi cambiato");
  const blocks: readonly (readonly [string, Readonly<Record<string, readonly (number | null)[]>>, readonly string[]])[] = [
    ["gdp", gdp.series, gdp.quarters],
    ["taxes", taxes.series, taxes.years]
  ];
  for (const [name, block, periods] of blocks) {
    for (const geo of GEOS) {
      const values = block[geo];
      if (!Array.isArray(values) || values.length !== periods.length || !values.every(value => value === null || Number.isFinite(value)))
        throw new SnapshotShapeError(OUTPUT, `Serie ${name} non valida per ${geo}`);
    }
    // Il ciclo qui sopra ha già preteso una serie per ogni paese dell'elenco, Italia e UE-27
    // comprese: qui si guarda soltanto se hanno buchi.
    const italy = block["IT"],
      union = block["EU27_2020"];
    if (!italy || !union || italy.some(value => value === null) || union.filter(value => value !== null).length < periods.length - 2)
      throw new SnapshotShapeError(OUTPUT, `Italia o UE-27 incompleta in ${name}`);
  }
}

export async function fetchOfficialText(value: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  const url = officialEurostatUrl(value);
  const response = await fetchImpl(url, { redirect: "error", signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new ScriptError(`Eurostat HTTP ${response.status} per ${url.pathname}`);
  return response.text();
}

export async function syncComeVa({ output = OUTPUT, fetchImpl = fetch }: SyncComeVaOptions = {}): Promise<void> {
  const csvByDataset: Record<string, string> = {};
  for (const spec of SOURCE_DATASETS) {
    csvByDataset[spec.id] = await fetchOfficialText(queryUrl(spec), fetchImpl);
    console.log(`Eurostat: ${spec.code}`);
  }
  const snapshot = buildSnapshot(csvByDataset);
  await mkdir(dirname(output), { recursive: true });
  const temporary = `${output}.${process.pid}.tmp`;
  await writeFile(temporary, `${JSON.stringify(snapshot)}\n`, "utf8");
  await rename(temporary, output);
  // L'ultimo periodo di ogni serie: validateSnapshot le ha già volute non vuote.
  const lastPeriod = (periods: readonly string[]): string => {
    const period = periods.at(-1);
    if (period === undefined) throw new SnapshotShapeError(output, "Serie senza periodi nello snapshot");
    return period;
  };
  console.log(
    `Come va l'Italia: lavoro ${lastPeriod(snapshot.labour.quarters)}, PIL ${lastPeriod(snapshot.gdp.quarters)}, pressione fiscale ${lastPeriod(snapshot.taxes.years)}, imposte societarie ${lastPeriod(snapshot.corporateTaxes.years)} → ${output}`
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  syncComeVa().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
