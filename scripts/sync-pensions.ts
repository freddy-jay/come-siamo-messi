import { mkdir, writeFile, rename } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { fetchEurostatCsv, parseEurostatCsv } from "./sync-households.ts";
import type {
  EurostatDatasetRef,
  EurostatFlags,
  PensionCountry,
  PensionCountryRow,
  PensionExpenditureRow,
  PensionGdpShareRow,
  PensionReceiptsRow,
  PensionsSnapshot,
  PensionWorkersRow
} from "../src/site/types.ts";
import { OfficialHostError, SnapshotShapeError } from "./errors.ts";

const DEFAULT_OUTPUT = resolve(dirname(fileURLToPath(import.meta.url)), "../public/data/pensions.json");
const EUROSTAT_HOST = /(^|\.)ec\.europa\.eu$/i;

// I paesi del confronto fra beneficiari di pensione e occupati (/pensioni, «Quanti pensionati e quanti
// occupati?»): l'Italia e i tre grandi paesi dell'area euro. L'aggregato UE non entra: per Eurostat
// somma i totali nazionali senza togliere chi riceve pensioni da due paesi, quindi non è un termine di
// confronto per un conteggio di persone.
export const PENSION_COUNTRIES = ["IT", "FR", "DE", "ES"] as const satisfies readonly PensionCountry[];
type OtherCountry = Exclude<PensionCountry, "IT">;
const OTHER_COUNTRIES = ["FR", "DE", "ES"] as const satisfies readonly OtherCountry[];

// L'id di una delle serie scaricate: l'insieme è chiuso, e il satisfies sotto
// SOURCE_DATASETS verifica che la tabella non ne inventi altri.
type PensionSeriesId =
  | "expenditureTotal"
  | "expenditureOldAge"
  | "expenditureSurvivors"
  | "expenditureDisability"
  | "expenditureAnticipatedOldAge"
  | "expenditurePartial"
  | "expenditureEarlyReducedCapacity"
  | "expenditureEarlyLabourMarket"
  | "receiptsTotal"
  | "receiptsContributions"
  | "receiptsGeneralGovernment"
  | "receiptsOther"
  | "gdpShareItaly"
  | "gdpShareEu27"
  | "beneficiariesTotal"
  | "employed"
  | `expenditure${OtherCountry}`
  | `beneficiaries${OtherCountry}`
  | `employed${OtherCountry}`;

// Una riga della tabella delle interrogazioni: id interno, codice del dataset Eurostat e
// chiave SDMX che isola la serie italiana.
export interface PensionDataset {
  readonly id: PensionSeriesId;
  readonly code: string;
  readonly key: string;
  readonly label: string;
}

// Un'osservazione annuale come esce dal CSV SDMX di Eurostat: l'anno, il valore e la nota
// di qualità della fonte. Il valore è dichiarato annullabile perché il lettore del CSV
// lo tratta così; le righe senza valore vengono però scartate all'origine.
export interface EurostatObservation {
  readonly year: number;
  readonly value: number | null;
  readonly flag: string | null;
}

// I valori di una colonna, indicizzati per anno. I flag di qualità entrano nello snapshot per la
// quota sul PIL, per i paesi del confronto e per le due serie di workersAndPensioners (vedi
// FlagsByYear): la pagina dice quando un valore è provvisorio, stimato o di definizione nazionale, e
// non inventa una nota dove Eurostat non la mette. Anche la spesa conserva i flag per categoria.
export type SeriesByYear = Readonly<Record<number, number>>;

// I flag di una colonna, per anno: solo gli anni che ne hanno uno.
export type FlagsByYear = Readonly<Record<number, string>>;

// Una riga per anno con una colonna per misura. Le colonne cambiano da tabella a tabella
// (spesa, entrate, quote, conteggi), perciò la riga ha una chiave aperta: quello che resta fisso è
// l'anno. Una colonna manca del tutto quando quell'anno non ha quel valore.
export interface MergedYearRow {
  year: number;
  [column: string]: number;
}

// Le serie scaricate, indicizzate per id di dataset (le chiavi di SOURCE_DATASETS).
export type PensionSeriesByMeasure = Readonly<Record<string, readonly EurostatObservation[]>>;

// La forma dello snapshot è dichiarata una volta sola, in src/site/types.ts: qui restano
// solo i tipi di lavorazione (l'osservazione grezza, la colonna per anno, la riga aperta
// che mergeYearRows costruisce prima di essere completata).

// Serie esterna dichiarata: non proviene da BDAP. Eurostat raccoglie e pubblica, in formato
// armonizzato, i dati che l'Italia (tramite ISTAT) e gli altri paesi trasmettono: ESSPROS (spesa,
// entrate e beneficiari della protezione sociale) e l'indagine sulle forze di lavoro (occupati). La
// chiave di interrogazione (dopo il codice dataset) è la combinazione di dimensioni SDMX verificata per
// isolare una sola serie annuale di un solo paese (o dell'UE-27).
//
// Le due serie del rapporto fra occupati e pensionati:
// - beneficiariesTotal è il totale di spr_pns_ben (spdepb=TOTAL): per la scheda di metadati
//   ESSPROS (spr_esms) conta le persone che al 31 dicembre ricevono almeno una pensione, una volta
//   sola anche se ne ricevono più d'una, compresi i residenti all'estero. Le serie per tipo di
//   pensione conterebbero la stessa persona in ogni tipo che riceve, e non si scaricano.
// - employed è lfsi_emp_a, gli occupati da 15 a 64 anni in migliaia (THS_PER): la serie annuale
//   gemella di lfsi_emp_q, che /lavoro usa per gli stessi occupati trimestre per trimestre
//   (scripts/sync-come-va.ts), con le interruzioni di serie principali già corrette da Eurostat.
//
// Gli importi (spesa ed entrate) sono in MIO_NAC, milioni di moneta nazionale: per l'Italia euro, con
// gli anni della lira convertiti al cambio fisso per tutti gli anni (metadati ESSPROS, spr_esms,
// sezione 4 «Unit of measure»). La serie MIO_EUR converte invece gli anni prima dell'euro in ECU al
// cambio di ogni anno: fra il 1990 e il 1998 saliva e scendeva con la lira (nel 1993 e nel 1995 calava)
// e disegnava come spesa quello che era cambio. Dal 1999 le due serie coincidono.
//
// La quota sul PIL (PC_GDP) è la stessa misura, totale, per l'Italia e l'UE-27: spr_exp_pens con
// spdepb=TOTAL e spdepm=TOTAL. Gli stessi beneficiari e occupati dell'Italia si scaricano anche per
// Francia, Germania e Spagna (PENSION_COUNTRIES), una serie per paese, con la spesa totale: servono ai
// confronti delle ultime due domande della pagina. I quattro paesi hanno l'euro: MIO_NAC sono euro.
export const SOURCE_DATASETS = [
  { id: "expenditureTotal", code: "spr_exp_pens", key: "A.TOTAL.TOTAL.MIO_NAC.IT", label: "Spesa pensionistica, totale" },
  { id: "expenditureOldAge", code: "spr_exp_pens", key: "A.OLD.TOTAL.MIO_NAC.IT", label: "Spesa pensionistica, vecchiaia" },
  { id: "expenditureSurvivors", code: "spr_exp_pens", key: "A.SRV.TOTAL.MIO_NAC.IT", label: "Spesa pensionistica, superstiti" },
  { id: "expenditureDisability", code: "spr_exp_pens", key: "A.DIS.TOTAL.MIO_NAC.IT", label: "Spesa pensionistica, invalidità" },
  { id: "expenditureAnticipatedOldAge", code: "spr_exp_pens", key: "A.AOLD.TOTAL.MIO_NAC.IT", label: "Spesa pensionistica, pensioni anticipate" },
  { id: "expenditurePartial", code: "spr_exp_pens", key: "A.PART.TOTAL.MIO_NAC.IT", label: "Spesa pensionistica, pensioni parziali" },
  {
    id: "expenditureEarlyReducedCapacity",
    code: "spr_exp_pens",
    key: "A.ERRC.TOTAL.MIO_NAC.IT",
    label: "Spesa pensionistica, pensionamento anticipato per ridotta capacità lavorativa"
  },
  {
    id: "expenditureEarlyLabourMarket",
    code: "spr_exp_pens",
    key: "A.ERLM.TOTAL.MIO_NAC.IT",
    label: "Spesa pensionistica, pensionamento anticipato per motivi del mercato del lavoro"
  },
  { id: "receiptsTotal", code: "spr_rec_sumt", key: "A.TOTAL.MIO_NAC.IT", label: "Entrate della protezione sociale, totale" },
  { id: "receiptsContributions", code: "spr_rec_sumt", key: "A.SCO.MIO_NAC.IT", label: "Entrate della protezione sociale, contributi sociali" },
  { id: "receiptsGeneralGovernment", code: "spr_rec_sumt", key: "A.GOV_GEN.MIO_NAC.IT", label: "Entrate della protezione sociale, fiscalità generale" },
  { id: "receiptsOther", code: "spr_rec_sumt", key: "A.REC_OTH.MIO_NAC.IT", label: "Entrate della protezione sociale, altre entrate" },
  { id: "gdpShareItaly", code: "spr_exp_pens", key: "A.TOTAL.TOTAL.PC_GDP.IT", label: "Spesa pensionistica, totale, in % del PIL: Italia" },
  { id: "gdpShareEu27", code: "spr_exp_pens", key: "A.TOTAL.TOTAL.PC_GDP.EU27_2020", label: "Spesa pensionistica, totale, in % del PIL: UE-27" },
  {
    id: "beneficiariesTotal",
    code: "spr_pns_ben",
    key: "A.TOTAL.TOTAL.TOTAL.T.PER.IT",
    label: "Beneficiari di pensione, totale: persone con almeno una pensione, contate una volta"
  },
  { id: "employed", code: "lfsi_emp_a", key: "A.EMP_LFS.T.Y15-64.THS_PER.IT", label: "Occupati da 15 a 64 anni, media annua (indagine sulle forze di lavoro)" },
  ...OTHER_COUNTRIES.flatMap((geo): PensionDataset[] => [
    { id: `expenditure${geo}`, code: "spr_exp_pens", key: `A.TOTAL.TOTAL.MIO_NAC.${geo}`, label: `Spesa pensionistica, totale (${geo})` },
    {
      id: `beneficiaries${geo}`,
      code: "spr_pns_ben",
      key: `A.TOTAL.TOTAL.TOTAL.T.PER.${geo}`,
      label: `Beneficiari di pensione, totale: persone con almeno una pensione, contate una volta (${geo})`
    },
    {
      id: `employed${geo}`,
      code: "lfsi_emp_a",
      key: `A.EMP_LFS.T.Y15-64.THS_PER.${geo}`,
      label: `Occupati da 15 a 64 anni, media annua (indagine sulle forze di lavoro, ${geo})`
    }
  ])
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

// scale: le serie in milioni (MIO_NAC) vanno portate in euro, gli occupati in migliaia (THS_PER) in
// persone; beneficiari e quote sul PIL restano come sono.
function seriesToRows(rows: readonly EurostatObservation[], { scale = 1 }: SeriesScaleOptions = {}): SeriesByYear {
  return Object.fromEntries(
    rows.map((row): readonly [number, number] => {
      // Il lettore del CSV scarta già le osservazioni senza valore: se ne arrivasse una
      // qui, la sincronizzazione si ferma invece di scrivere uno zero inventato.
      if (row.value === null) throw new SnapshotShapeError(DEFAULT_OUTPUT, `Osservazione Eurostat senza valore nell'anno ${row.year}`);
      return [row.year, row.value * scale];
    })
  );
}

export function seriesFlags(rows: readonly EurostatObservation[]): FlagsByYear {
  return Object.fromEntries(rows.flatMap((row): (readonly [number, string])[] => (row.flag ? [[row.year, row.flag]] : [])));
}

// I flag di un anno, colonna per colonna: undefined quando nessuna colonna ne ha uno, così la
// riga di un anno definitivo non porta una chiave vuota.
export function flagsForYear(columns: Readonly<Record<string, FlagsByYear>>, year: number): EurostatFlags | undefined {
  const flags = Object.fromEntries(
    Object.entries(columns).flatMap(([column, byYear]): (readonly [string, string])[] => {
      const flag = byYear[year];
      return flag ? [[column, flag]] : [];
    })
  );
  return Object.keys(flags).length ? flags : undefined;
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

// Una colonna della riga aperta letta come numero: mergeYearRows non scrive la chiave
// quando quell'anno manca nella serie, quindi qui il valore assente si riconosce dal tipo.
function numberColumn(row: MergedYearRow, name: string): number | undefined {
  return row[name];
}

// Tiene solo le righe complete: una riga di composizione con una voce mancante non è un
// dato parziale da mostrare, è un buco che nello snapshot nessuno vedrebbe. flatMap
// invece di filter perché così il tipo esce già completo, senza predicato.
function keepComplete<Row>(rows: readonly MergedYearRow[], complete: (row: MergedYearRow) => Row | null): readonly Row[] {
  return rows.flatMap(row => {
    const built = complete(row);
    return built === null ? [] : [built];
  });
}

// Una tabella vuota non è uno stato pubblicabile: vuol dire che la lettura da Eurostat è
// andata a vuoto. Ci si ferma qui e la scrittura atomica lascia in piedi lo snapshot buono.
function requireRows<Row>(rows: readonly Row[], what: string): readonly Row[] {
  if (!rows.length) throw new SnapshotShapeError(DEFAULT_OUTPUT, `Nessuna riga completa per ${what}: la lettura da Eurostat è incompleta`);
  return rows;
}

// Conserva l'anno del totale anche quando una categoria non è pubblicata. Un dato mancante
// non diventa zero e non fa arretrare tutta la composizione all'ultimo anno completo.
function toExpenditureRow(row: MergedYearRow): PensionExpenditureRow | null {
  const total = numberColumn(row, "total");
  if (total === undefined) return null;
  return {
    year: row.year,
    total,
    oldAge: numberColumn(row, "oldAge") ?? null,
    survivors: numberColumn(row, "survivors") ?? null,
    disability: numberColumn(row, "disability") ?? null,
    anticipatedOldAge: numberColumn(row, "anticipatedOldAge") ?? null,
    partial: numberColumn(row, "partial") ?? null,
    earlyReducedCapacity: numberColumn(row, "earlyReducedCapacity") ?? null,
    earlyLabourMarket: numberColumn(row, "earlyLabourMarket") ?? null
  };
}

// Le sette categorie sono additive per la spesa (ESSPROS), non per i beneficiari.
// Fonte: https://ec.europa.eu/eurostat/statistics-explained/SEPDF/cache/36405.pdf
const EXPENDITURE_COLUMNS = {
  total: "expenditureTotal",
  oldAge: "expenditureOldAge",
  survivors: "expenditureSurvivors",
  disability: "expenditureDisability",
  anticipatedOldAge: "expenditureAnticipatedOldAge",
  partial: "expenditurePartial",
  earlyReducedCapacity: "expenditureEarlyReducedCapacity",
  earlyLabourMarket: "expenditureEarlyLabourMarket"
} as const;

export function buildExpenditure(seriesByMeasure: PensionSeriesByMeasure): readonly PensionExpenditureRow[] {
  const series = Object.entries(EXPENDITURE_COLUMNS).map(([column, id]) => ({ column, rows: seriesFor(seriesByMeasure, id) }));
  const flags = Object.fromEntries(series.map(({ column, rows }) => [column, seriesFlags(rows)]));
  const columns = Object.fromEntries(series.map(({ column, rows }) => [column, seriesToRows(rows, { scale: 1_000_000 })]));
  return requireRows(keepComplete(mergeYearRows(columns), toExpenditureRow), "la spesa pensionistica").map(row => {
    const flagsOfYear = flagsForYear(flags, row.year);
    return flagsOfYear === undefined ? row : { ...row, flags: flagsOfYear };
  });
}

function toReceiptsRow(row: MergedYearRow): PensionReceiptsRow | null {
  const total = numberColumn(row, "total");
  const contributions = numberColumn(row, "contributions");
  const generalGovernment = numberColumn(row, "generalGovernment");
  const other = numberColumn(row, "other");
  if (total === undefined || contributions === undefined || generalGovernment === undefined || other === undefined) return null;
  return { year: row.year, total, contributions, generalGovernment, other };
}

// La quota sul PIL dell'Italia e dell'UE-27 nella stessa riga dell'anno: gli anni di tutte e due le
// serie (l'UE-27 comincia più tardi), con null dove una manca e i flag di Eurostat per colonna.
export function buildGdpShare(seriesByMeasure: PensionSeriesByMeasure): readonly PensionGdpShareRow[] {
  const italySeries = seriesFor(seriesByMeasure, "gdpShareItaly");
  const euSeries = seriesFor(seriesByMeasure, "gdpShareEu27");
  const flags = { italy: seriesFlags(italySeries), eu27: seriesFlags(euSeries) };
  return mergeYearRows({ italy: seriesToRows(italySeries), eu27: seriesToRows(euSeries) }).map((row): PensionGdpShareRow => {
    const values = { year: row.year, italy: numberColumn(row, "italy") ?? null, eu27: numberColumn(row, "eu27") ?? null };
    const flagsOfYear = flagsForYear(flags, row.year);
    return flagsOfYear === undefined ? values : { ...values, flags: flagsOfYear };
  });
}

interface CountrySeriesIds {
  readonly beneficiaries: PensionSeriesId;
  readonly employed: PensionSeriesId;
  readonly expenditure: PensionSeriesId;
}

function countrySeries(geo: PensionCountry): CountrySeriesIds {
  return geo === "IT"
    ? { beneficiaries: "beneficiariesTotal", employed: "employed", expenditure: "expenditureTotal" }
    : { beneficiaries: `beneficiaries${geo}`, employed: `employed${geo}`, expenditure: `expenditure${geo}` };
}

// I beneficiari e gli occupati dei quattro paesi, un paese e un anno per riga, negli anni di tutte e
// due le serie: null dove una manca, mai uno zero. Gli occupati arrivano in migliaia (THS_PER) e
// diventano persone, come i beneficiari: il rapporto della pagina si fa fra persone. La spesa arriva in
// milioni e diventa euro; un anno con la sola spesa non ha niente da dividere e non fa una riga.
export function buildCountries(seriesByMeasure: PensionSeriesByMeasure): readonly PensionCountryRow[] {
  return PENSION_COUNTRIES.flatMap(geo => {
    const ids = countrySeries(geo);
    const beneficiariesSeries = seriesFor(seriesByMeasure, ids.beneficiaries);
    const employedSeries = seriesFor(seriesByMeasure, ids.employed);
    const expenditureSeries = seriesFor(seriesByMeasure, ids.expenditure);
    const expenditureByYear = seriesToRows(expenditureSeries, { scale: 1_000_000 });
    const flags = {
      beneficiaries: seriesFlags(beneficiariesSeries),
      employed: seriesFlags(employedSeries),
      expenditure: seriesFlags(expenditureSeries)
    };
    return mergeYearRows({
      beneficiaries: seriesToRows(beneficiariesSeries),
      employed: seriesToRows(employedSeries, { scale: 1000 })
    }).map((row): PensionCountryRow => {
      const values = {
        geo,
        year: row.year,
        beneficiaries: numberColumn(row, "beneficiaries") ?? null,
        employed: numberColumn(row, "employed") ?? null,
        expenditure: expenditureByYear[row.year] ?? null
      };
      const flagsOfYear = flagsForYear(flags, row.year);
      return flagsOfYear === undefined ? values : { ...values, flags: flagsOfYear };
    });
  });
}

// L'ultimo anno in cui tutti e quattro i paesi hanno beneficiari, occupati e spesa: i confronti si fanno
// sullo stesso anno per tutti, o non si fanno. null se non c'è.
export function commonCountryYear(rows: readonly PensionCountryRow[]): number | null {
  const years = [...new Set(rows.map(row => row.year))].sort((left, right) => right - left);
  return (
    years.find(year =>
      PENSION_COUNTRIES.every(geo => {
        const row = rows.find(item => item.geo === geo && item.year === year);
        return row?.beneficiaries != null && row.employed !== null && row.expenditure !== null;
      })
    ) ?? null
  );
}

// I conteggi devono essere persone, non migliaia: un occupato rimasto in THS_PER darebbe centinaia di
// beneficiari per occupato. Nei quattro paesi i beneficiari stanno fra un quinto e il doppio degli
// occupati; fuori da lì la conversione o la serie è sbagliata, e la sync si ferma.
export function validateCountries(rows: readonly PensionCountryRow[]): void {
  for (const row of rows) {
    if (row.beneficiaries === null || row.employed === null) continue;
    const perHundred = (row.beneficiaries / row.employed) * 100;
    if (!(perHundred > 20 && perHundred < 200))
      throw new SnapshotShapeError(DEFAULT_OUTPUT, `Beneficiari per 100 occupati fuori scala per ${row.geo} nel ${String(row.year)}: ${perHundred.toFixed(1)}`);
    // Una spesa rimasta in milioni darebbe pochi centesimi per pensionato.
    const monthly = row.expenditure === null ? null : row.expenditure / row.beneficiaries / 12;
    if (monthly !== null && !(monthly > 300 && monthly < 10_000))
      throw new SnapshotShapeError(DEFAULT_OUTPUT, `Euro al mese per pensionato fuori scala per ${row.geo} nel ${String(row.year)}: ${monthly.toFixed(0)}`);
  }
}

// Occupati e pensionati nella stessa riga dell'anno. Gli anni sono quelli di tutte e due le serie
// (gli occupati per età partono dal 2009, i pensionati dal 2006 e arrivano un anno prima): dove
// una manca la colonna vale null, e la pagina scrive "n.d." invece di stimare l'anno che non c'è.
// Gli occupati arrivano in migliaia (THS_PER) e diventano persone, come i pensionati.
export function buildWorkersAndPensioners(seriesByMeasure: PensionSeriesByMeasure): readonly PensionWorkersRow[] {
  const employedSeries = seriesFor(seriesByMeasure, "employed");
  const pensionersSeries = seriesFor(seriesByMeasure, "beneficiariesTotal");
  const flags = { employed: seriesFlags(employedSeries), pensioners: seriesFlags(pensionersSeries) };
  return mergeYearRows({
    employed: seriesToRows(employedSeries, { scale: 1000 }),
    pensioners: seriesToRows(pensionersSeries)
  }).map((row): PensionWorkersRow => {
    const values = { year: row.year, employed: numberColumn(row, "employed") ?? null, pensioners: numberColumn(row, "pensioners") ?? null };
    const flagsOfYear = flagsForYear(flags, row.year);
    return flagsOfYear === undefined ? values : { ...values, flags: flagsOfYear };
  });
}

export function buildSnapshot(seriesByMeasure: PensionSeriesByMeasure): PensionsSnapshot {
  const expenditure = buildExpenditure(seriesByMeasure);
  const receipts = requireRows(
    keepComplete(
      mergeYearRows({
        total: seriesToRows(seriesFor(seriesByMeasure, "receiptsTotal"), { scale: 1_000_000 }),
        contributions: seriesToRows(seriesFor(seriesByMeasure, "receiptsContributions"), { scale: 1_000_000 }),
        generalGovernment: seriesToRows(seriesFor(seriesByMeasure, "receiptsGeneralGovernment"), { scale: 1_000_000 }),
        other: seriesToRows(seriesFor(seriesByMeasure, "receiptsOther"), { scale: 1_000_000 })
      }),
      toReceiptsRow
    ),
    "le entrate della protezione sociale"
  );
  const workersAndPensioners = buildWorkersAndPensioners(seriesByMeasure);
  // Senza nemmeno un anno con tutte e due le serie la scheda non ha un rapporto da calcolare: la
  // lettura da Eurostat è andata storta, e la scrittura atomica lascia in piedi lo snapshot buono.
  requireRows(
    workersAndPensioners.filter(row => row.employed !== null && row.pensioners !== null),
    "gli occupati e i pensionati dello stesso anno"
  );
  const gdpShare = buildGdpShare(seriesByMeasure);
  requireRows(
    gdpShare.filter(row => row.italy !== null && row.eu27 !== null),
    "la quota sul PIL dell'Italia e dell'UE-27 dello stesso anno"
  );
  const countries = buildCountries(seriesByMeasure);
  // Senza un anno in comune ai quattro paesi l'ultima domanda della pagina non ha un confronto: la
  // lettura da Eurostat è andata storta, e la scrittura atomica lascia in piedi lo snapshot buono.
  if (commonCountryYear(countries) === null)
    throw new SnapshotShapeError(
      DEFAULT_OUTPUT,
      "Nessun anno con beneficiari, occupati e spesa di tutti e quattro i paesi: la lettura da Eurostat è incompleta"
    );
  validateCountries(countries);
  const observedYears = [...expenditure, ...receipts].map(row => row.year);

  return {
    source: {
      label: "Eurostat · spesa, entrate e beneficiari della protezione sociale; occupati; Italia, UE-27, Francia, Germania e Spagna",
      note: "Serie esterna dichiarata: non proviene da BDAP. Eurostat raccoglie e pubblica, in formato armonizzato, i dati che l'Italia (tramite ISTAT) e gli altri paesi trasmettono nell'ambito di ESSPROS (Sistema europeo di statistiche integrate della protezione sociale) e dell'indagine sulle forze di lavoro (occupati). Le entrate coprono l'intera protezione sociale, non le sole pensioni: il finanziamento è comune a tutte le prestazioni sociali, non tracciabile per singola prestazione.",
      url: "https://ec.europa.eu/eurostat/databrowser/",
      retrievedAt: new Date().toISOString(),
      datasets: SOURCE_DATASETS.map((item): EurostatDatasetRef => ({ id: item.id, code: item.code, label: item.label, apiUrl: eurostatUrl(item) }))
    },
    // requireRows ha già escluso le tabelle vuote: gli estremi esistono sempre.
    coverage: {
      startYear: Math.min(...observedYears),
      latestYear: Math.max(...observedYears)
    },
    expenditure,
    receipts,
    gdpShare,
    countries,
    workersAndPensioners
  };
}

export interface SyncPensionsOptions {
  readonly output?: string;
}

export async function syncPensions({ output = DEFAULT_OUTPUT }: SyncPensionsOptions = {}): Promise<PensionsSnapshot> {
  console.log("Lettura di spesa, quota sul PIL, entrate, beneficiari e occupati da Eurostat…");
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
  const commonYears = snapshot.workersAndPensioners.filter(row => row.employed !== null && row.pensioners !== null).map(row => row.year);
  console.log(
    `Dati pensionistici scritti in ${output}: ${snapshot.coverage.startYear}–${snapshot.coverage.latestYear} (occupati e pensionati insieme ${Math.min(...commonYears)}–${Math.max(...commonYears)}; quattro paesi nel ${String(commonCountryYear(snapshot.countries))}).`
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
