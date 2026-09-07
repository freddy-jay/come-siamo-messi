import { mkdir, writeFile, rename } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseEurostatCsv } from "./sync-households.ts";
import { OfficialHostError, SnapshotShapeError } from "./errors.ts";

const DEFAULT_OUTPUT = resolve(dirname(fileURLToPath(import.meta.url)), "../public/data/pensions.json");
const EUROSTAT_HOST = /(^|\.)ec\.europa\.eu$/i;
const COHORT_AGES = [65, 66, 67] as const;

// Le eta' seguite dalle coorti: aggiungerne una qui obbliga il compilatore a chiedere anche
// la serie corrispondente, invece di lasciare una colonna muta nello snapshot.
type CohortAge = (typeof COHORT_AGES)[number];

// L'id di una delle serie scaricate: l'insieme e' chiuso, e il satisfies sotto
// SOURCE_DATASETS verifica che la tabella non ne inventi altri.
type PensionSeriesId =
  | "expenditureTotal"
  | "expenditureOldAge"
  | "expenditureSurvivors"
  | "expenditureDisability"
  | "receiptsTotal"
  | "receiptsContributions"
  | "receiptsGeneralGovernment"
  | "receiptsOther"
  | "beneficiariesOldAge"
  | "beneficiariesSurvivors"
  | "beneficiariesDisability"
  | `population${CohortAge}`
  | `projection${CohortAge}`;

// Una riga della tabella delle interrogazioni: id interno, codice del dataset Eurostat e
// chiave SDMX che isola la serie italiana.
export interface PensionDataset {
  readonly id: PensionSeriesId;
  readonly code: string;
  readonly key: string;
  readonly label: string;
}

// Un'osservazione annuale come esce dal CSV SDMX di Eurostat: l'anno, il valore e la nota
// di qualita' della fonte. Il valore e' dichiarato annullabile perche' il lettore del CSV
// lo tratta cosi'; le righe senza valore vengono pero' scartate all'origine.
export interface EurostatObservation {
  readonly year: number;
  readonly value: number | null;
  readonly flag: string | null;
}

// I valori di una colonna, indicizzati per anno. Qui, a differenza del debito, i flag di
// qualita' non entrano nello snapshot: la pagina delle pensioni non li mostra.
export type SeriesByYear = Readonly<Record<number, number>>;

// Una riga per anno con una colonna per misura. Le colonne cambiano da tabella a tabella
// (spesa, entrate, beneficiari), percio' la riga ha una chiave aperta: quello che resta
// fisso e' l'anno. Una colonna manca del tutto quando quell'anno non ha quel valore.
export interface MergedYearRow {
  year: number;
  [column: string]: number;
}

// La chiave con cui una coorte finisce nello snapshot: age65, age66, age67.
type CohortAgeKey = `age${CohortAge}`;

// Una riga di coorte: le tre eta' sono opzionali perche' l'anno puo' non avere il dato,
// mentre projected distingue gli anni osservati dalla proiezione EUROPOP.
export interface CohortRow extends Partial<Record<CohortAgeKey, number>> {
  year: number;
  projected: boolean;
}

// Le serie scaricate, indicizzate per id di dataset (le chiavi di SOURCE_DATASETS).
export type PensionSeriesByMeasure = Readonly<Record<string, readonly EurostatObservation[]>>;

export interface PensionDatasetRef {
  readonly id: string;
  readonly code: string;
  readonly label: string;
  readonly apiUrl: string;
}

export interface PensionsSnapshotSource {
  readonly label: string;
  readonly note: string;
  readonly url: string;
  readonly retrievedAt: string;
  readonly datasets: readonly PensionDatasetRef[];
}

// Gli estremi restano annullabili: se una serie arrivasse vuota, lo snapshot lo dichiara
// invece di far finta di conoscere il periodo coperto.
export interface PensionsSnapshotCoverage {
  readonly startYear: number | null;
  readonly latestYear: number | null;
  readonly cohortStartYear: number | null;
  readonly cohortLatestObservedYear: number | null;
  readonly cohortLatestProjectedYear: number | null;
}

export interface PensionsSnapshot {
  readonly source: PensionsSnapshotSource;
  readonly coverage: PensionsSnapshotCoverage;
  readonly expenditure: readonly MergedYearRow[];
  readonly receipts: readonly MergedYearRow[];
  readonly beneficiaries: readonly MergedYearRow[];
  readonly cohorts: readonly CohortRow[];
}

// Serie esterna dichiarata: non proviene da BDAP. Eurostat raccoglie e pubblica, in formato
// armonizzato, i dati che l'Italia trasmette tramite ISTAT: ESSPROS (spesa, entrate e
// beneficiari della protezione sociale) ed EUROPOP (popolazione e previsioni demografiche).
// La chiave di interrogazione (dopo il codice dataset) è la combinazione di dimensioni SDMX
// verificata per isolare la sola serie annuale italiana.
export const SOURCE_DATASETS = [
  { id: "expenditureTotal", code: "spr_exp_pens", key: "A.TOTAL.TOTAL.MIO_EUR.IT", label: "Spesa pensionistica, totale" },
  { id: "expenditureOldAge", code: "spr_exp_pens", key: "A.OLD.TOTAL.MIO_EUR.IT", label: "Spesa pensionistica, vecchiaia" },
  { id: "expenditureSurvivors", code: "spr_exp_pens", key: "A.SRV.TOTAL.MIO_EUR.IT", label: "Spesa pensionistica, superstiti" },
  { id: "expenditureDisability", code: "spr_exp_pens", key: "A.DIS.TOTAL.MIO_EUR.IT", label: "Spesa pensionistica, invalidità" },
  { id: "receiptsTotal", code: "spr_rec_sumt", key: "A.TOTAL.MIO_EUR.IT", label: "Entrate della protezione sociale, totale" },
  { id: "receiptsContributions", code: "spr_rec_sumt", key: "A.SCO.MIO_EUR.IT", label: "Entrate della protezione sociale, contributi sociali" },
  { id: "receiptsGeneralGovernment", code: "spr_rec_sumt", key: "A.GOV_GEN.MIO_EUR.IT", label: "Entrate della protezione sociale, fiscalità generale" },
  { id: "receiptsOther", code: "spr_rec_sumt", key: "A.REC_OTH.MIO_EUR.IT", label: "Entrate della protezione sociale, altre entrate" },
  { id: "beneficiariesOldAge", code: "spr_pns_ben", key: "A.TOTAL.TOTAL.OLD.T.PER.IT", label: "Beneficiari di pensione, vecchiaia" },
  { id: "beneficiariesSurvivors", code: "spr_pns_ben", key: "A.TOTAL.TOTAL.SRV.T.PER.IT", label: "Beneficiari di pensione, superstiti" },
  { id: "beneficiariesDisability", code: "spr_pns_ben", key: "A.TOTAL.TOTAL.DIS.T.PER.IT", label: "Beneficiari di pensione, invalidità" },
  ...COHORT_AGES.map((age): PensionDataset => ({
    id: `population${age}`,
    code: "demo_pjan",
    key: `A.NR.Y${age}.T.IT`,
    label: `Popolazione residente, ${age} anni`
  })),
  ...COHORT_AGES.map((age): PensionDataset => ({
    id: `projection${age}`,
    code: "proj_23np",
    key: `A.BSL.T.Y${age}.PER.IT`,
    label: `Previsione di popolazione (scenario base), ${age} anni`
  }))
] as const satisfies readonly PensionDataset[];

interface EurostatQuery {
  readonly code: string;
  readonly key: string;
}

function eurostatUrl({ code, key }: EurostatQuery): string {
  const url = new URL(`https://ec.europa.eu/eurostat/api/dissemination/sdmx/2.1/data/${code}/${key}`);
  url.searchParams.set("format", "SDMX-CSV");
  if (!EUROSTAT_HOST.test(url.hostname)) throw new OfficialHostError(url.href, `Fonte non ufficiale rifiutata: ${url.href}`);
  return url.href;
}

interface SeriesScaleOptions {
  readonly scale?: number;
}

// scale: le serie in MIO_EUR vanno portate in euro; beneficiari e popolazione sono gia'
// conteggi di persone e restano come sono.
function seriesToRows(rows: readonly EurostatObservation[], { scale = 1 }: SeriesScaleOptions = {}): SeriesByYear {
  return Object.fromEntries(
    rows.map((row): readonly [number, number] => {
      // Il lettore del CSV scarta gia' le osservazioni senza valore: se ne arrivasse una
      // qui, la sincronizzazione si ferma invece di scrivere uno zero inventato.
      if (row.value === null) throw new SnapshotShapeError(DEFAULT_OUTPUT, `Osservazione Eurostat senza valore nell'anno ${row.year}`);
      return [row.year, row.value * scale];
    })
  );
}

// La serie chiesta deve esserci: se manca, lo snapshot avrebbe una colonna muta e nessuno
// se ne accorgerebbe leggendo il file.
function seriesFor(seriesByMeasure: PensionSeriesByMeasure, id: PensionSeriesId): readonly EurostatObservation[] {
  const series = seriesByMeasure[id];
  if (series === undefined) throw new SnapshotShapeError(DEFAULT_OUTPUT, `Serie Eurostat mancante: ${id}`);
  return series;
}

export function mergeYearRows(columns: Readonly<Record<string, SeriesByYear>>): MergedYearRow[] {
  const years = new Set<number>();
  for (const byYear of Object.values(columns)) for (const year of Object.keys(byYear)) years.add(Number(year));
  return [...years]
    .sort((left, right) => left - right)
    .map(year => {
      const row: MergedYearRow = { year };
      for (const [columnId, byYear] of Object.entries(columns)) {
        const value = byYear[year];
        if (value !== undefined) row[columnId] = value;
      }
      return row;
    });
}

// Le due colonne di una coorte: la popolazione osservata e la previsione EUROPOP, tenute
// insieme all'eta' cosi' che la riga finale sappia da quale delle due sta leggendo.
interface CohortColumns {
  readonly age: CohortAge;
  readonly observed: SeriesByYear;
  readonly projected: SeriesByYear;
}

export function buildCohorts(seriesByMeasure: PensionSeriesByMeasure): CohortRow[] {
  const columns: readonly CohortColumns[] = COHORT_AGES.map(age => ({
    age,
    observed: seriesToRows(seriesFor(seriesByMeasure, `population${age}`)),
    projected: seriesToRows(seriesFor(seriesByMeasure, `projection${age}`))
  }));
  const lastObservedYear = Math.max(...columns.flatMap(column => Object.keys(column.observed).map(Number)));
  const years = new Set<number>();
  for (const column of columns) for (const byYear of [column.observed, column.projected]) for (const year of Object.keys(byYear)) years.add(Number(year));
  return [...years]
    .sort((left, right) => left - right)
    .map(year => {
      const projected = year > lastObservedYear;
      const row: CohortRow = { year, projected };
      for (const column of columns) {
        const value = (projected ? column.projected : column.observed)[year];
        if (value !== undefined) row[`age${column.age}`] = value;
      }
      return row;
    })
    .filter(row => columns.some(column => row[`age${column.age}`] !== undefined));
}

export function buildSnapshot(seriesByMeasure: PensionSeriesByMeasure): PensionsSnapshot {
  const expenditure = mergeYearRows({
    total: seriesToRows(seriesFor(seriesByMeasure, "expenditureTotal"), { scale: 1_000_000 }),
    oldAge: seriesToRows(seriesFor(seriesByMeasure, "expenditureOldAge"), { scale: 1_000_000 }),
    survivors: seriesToRows(seriesFor(seriesByMeasure, "expenditureSurvivors"), { scale: 1_000_000 }),
    disability: seriesToRows(seriesFor(seriesByMeasure, "expenditureDisability"), { scale: 1_000_000 })
  });
  const receipts = mergeYearRows({
    total: seriesToRows(seriesFor(seriesByMeasure, "receiptsTotal"), { scale: 1_000_000 }),
    contributions: seriesToRows(seriesFor(seriesByMeasure, "receiptsContributions"), { scale: 1_000_000 }),
    generalGovernment: seriesToRows(seriesFor(seriesByMeasure, "receiptsGeneralGovernment"), { scale: 1_000_000 }),
    other: seriesToRows(seriesFor(seriesByMeasure, "receiptsOther"), { scale: 1_000_000 })
  });
  const beneficiaries = mergeYearRows({
    oldAge: seriesToRows(seriesFor(seriesByMeasure, "beneficiariesOldAge")),
    survivors: seriesToRows(seriesFor(seriesByMeasure, "beneficiariesSurvivors")),
    disability: seriesToRows(seriesFor(seriesByMeasure, "beneficiariesDisability"))
  });
  const cohorts = buildCohorts(seriesByMeasure);
  const observedYears = [...expenditure, ...receipts, ...beneficiaries].map(row => row.year);
  const cohortObservedYears = cohorts.filter(row => !row.projected).map(row => row.year);

  return {
    source: {
      label: "Eurostat · spesa, entrate e beneficiari della protezione sociale; popolazione e previsioni demografiche per l'Italia",
      note: "Serie esterna dichiarata: non proviene da BDAP. Eurostat raccoglie e pubblica, in formato armonizzato, i dati che l'Italia trasmette tramite ISTAT nell'ambito di ESSPROS (Sistema europeo di statistiche integrate della protezione sociale) ed EUROPOP (previsioni di popolazione). Le entrate coprono l'intera protezione sociale, non le sole pensioni: il finanziamento è comune a tutte le prestazioni sociali, non tracciabile per singola prestazione.",
      url: "https://ec.europa.eu/eurostat/databrowser/",
      retrievedAt: new Date().toISOString(),
      datasets: SOURCE_DATASETS.map(item => ({ id: item.id, code: item.code, label: item.label, apiUrl: eurostatUrl(item) }))
    },
    coverage: {
      startYear: observedYears.length ? Math.min(...observedYears) : null,
      latestYear: observedYears.length ? Math.max(...observedYears) : null,
      cohortStartYear: cohortObservedYears.length ? Math.min(...cohortObservedYears) : null,
      cohortLatestObservedYear: cohortObservedYears.length ? Math.max(...cohortObservedYears) : null,
      cohortLatestProjectedYear: cohorts.length ? Math.max(...cohorts.map(row => row.year)) : null
    },
    expenditure,
    receipts,
    beneficiaries,
    cohorts
  };
}

async function fetchEurostatCsv(url: string, attempt = 1): Promise<string> {
  try {
    const response = await fetch(url, {
      headers: { Accept: "*/*", "User-Agent": "come-siamo-messi/0.2" },
      signal: AbortSignal.timeout(20_000)
    });
    if (!response.ok) throw new Error(`HTTP ${response.status} da ${url}`);
    return await response.text();
  } catch (error) {
    if (attempt >= 3) throw error;
    await new Promise(resolvePromise => setTimeout(resolvePromise, attempt * 800));
    return fetchEurostatCsv(url, attempt + 1);
  }
}

export interface SyncPensionsOptions {
  readonly output?: string;
}

export async function syncPensions({ output = DEFAULT_OUTPUT }: SyncPensionsOptions = {}): Promise<PensionsSnapshot> {
  console.log("Lettura di spesa, entrate, beneficiari e demografia pensionistica da Eurostat…");
  const results = await Promise.all(
    SOURCE_DATASETS.map(async (item): Promise<readonly [PensionSeriesId, readonly EurostatObservation[]]> => {
      const text = await fetchEurostatCsv(eurostatUrl(item));
      return [item.id, parseEurostatCsv(text)];
    })
  );
  const snapshot = buildSnapshot(Object.fromEntries(results));

  await mkdir(dirname(output), { recursive: true });
  const temporary = `${output}.tmp`;
  await writeFile(temporary, `${JSON.stringify(snapshot, null, 2)}\n`);
  await rename(temporary, output);
  console.log(
    `Dati pensionistici scritti in ${output}: ${String(snapshot.coverage.startYear)}–${String(snapshot.coverage.latestYear)} (coorti fino al ${String(snapshot.coverage.cohortLatestProjectedYear)}).`
  );
  return snapshot;
}

const isDirectRun = process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isDirectRun) {
  syncPensions().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}
