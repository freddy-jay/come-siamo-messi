import { mkdir, readFile, writeFile, rename } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { fetchEurostatCsv, parseEurostatCsv } from "./sync-households.ts";
import { isDebtSnapshot } from "../src/site/types.ts";
import type {
  DebtCompositionTotalRow,
  DebtHoldersRow,
  DebtInstrumentsRow,
  DebtInterestRow,
  DebtMaturityRow,
  DebtMonthly,
  DebtSnapshot,
  DebtStockRow,
  EurostatDatasetRef
} from "../src/site/types.ts";
import { OfficialHostError, SnapshotShapeError } from "./errors.ts";
import { isRecord, isUnknownArray } from "./guards.ts";
import { fetchOfficialBody, readText } from "./official-fetch.ts";

const DEFAULT_OUTPUT = resolve(dirname(fileURLToPath(import.meta.url)), "../public/data/debt.json");
const EUROSTAT_HOST = /(^|\.)ec\.europa\.eu$/i;

// Il debito dell'ultimo mese: la Banca d'Italia lo calcola per gli stessi enti e con le stesse regole
// europee, e lo pubblica a metà di ogni mese, mentre lo stock di Eurostat è di fine anno. L'API è
// quella che usa la pagina pubblica del portale delle statistiche (MONTHLY_URL): dà gli ultimi due
// mesi della serie. Le cifre scritte dentro il documento di quella pagina NON vanno lette: sono
// quelle del giorno in cui è stata impaginata (a dicembre 2026 dicevano ancora agosto).
export const BANCA_ITALIA_HOST = /(^|\.)bancaditalia\.it$/i;
const PORTAL = "https://statistiche.bancaditalia.it";
export const MONTHLY_CODE = "FPI_FP.M.IT.S13.MGD.SBI3.101.112.FAV.EUR.EDP";
export const MONTHLY_URL = `${PORTAL}/aggiornamenti/debito-e-fabbisogno-delle-amministrazioni-pubbliche`;
const MONTHLY_API = `${PORTAL}/api/indicator/info/BDS/${MONTHLY_CODE}`;
const MONTHLY_QUERY = JSON.stringify({ timeAttribute: "DATA_OSS", measureAttribute: "VALORE" });

interface MonthValue {
  readonly date: string;
  readonly euro: number;
}

function monthValue(item: unknown): MonthValue {
  const fail = (): never => {
    throw new SnapshotShapeError(MONTHLY_API, `Mese del debito non riconosciuto: ${JSON.stringify(item)}`);
  };
  if (!isRecord(item) || typeof item["data"] !== "string" || typeof item["value"] !== "string") return fail();
  const date = /^(\d{4}-\d{2}-\d{2}) 00:00:00$/.exec(item["data"])?.[1];
  const millions = Number(item["value"]);
  if (date === undefined || item["value"].trim() === "" || !Number.isFinite(millions)) return fail();
  // Un dato di fine mese: il giorno dopo è il primo del mese seguente.
  const day = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(day.getTime()) || new Date(day.getTime() + 86_400_000).getUTCDate() !== 1) return fail();
  return { date, euro: Math.round(millions * 1_000_000) };
}

// La risposta dell'API: la serie chiesta, con l'ultimo mese pubblicato e quello prima, in milioni di euro.
export function parseMonthlyDebt(body: string): DebtMonthly {
  const parsed: unknown = JSON.parse(body);
  const structure = isRecord(parsed) ? parsed["structure"] : undefined;
  const data = isRecord(parsed) ? parsed["data"] : undefined;
  const values = isRecord(data) ? data["values"] : undefined;
  if (!isRecord(structure) || structure["cubeId"] !== MONTHLY_CODE || !isUnknownArray(values))
    throw new SnapshotShapeError(MONTHLY_API, "La risposta non è la serie mensile del debito");
  const months = values.map(monthValue).sort((a, b) => a.date.localeCompare(b.date));
  const latest = months.at(-1);
  if (latest === undefined) throw new SnapshotShapeError(MONTHLY_API, "Nessun mese nella serie del debito");
  return {
    source: {
      label: "Banca d'Italia · Debito e fabbisogno delle Amministrazioni pubbliche",
      note: "Debito lordo delle Amministrazioni pubbliche, calcolato ogni mese dalla Banca d'Italia seguendo la metodologia armonizzata a livello europeo. Milioni di euro nella fonte, euro qui. I mesi pubblicati possono essere rivisti.",
      url: MONTHLY_URL,
      code: MONTHLY_CODE,
      apiUrl: MONTHLY_API
    },
    date: latest.date,
    euro: latest.euro
  };
}

// Il mese deve avere la stessa grandezza dell'ultimo fine anno di Eurostat ed essere recente:
// un'unità cambiata o una serie ferma non devono arrivare alla pagina.
const MAX_DISTANCE = 0.2;
const MAX_AGE_DAYS = 200;

export function validateMonthlyDebt(monthly: DebtMonthly, stock: readonly DebtStockRow[], now: Date = new Date()): void {
  const last = stock.at(-1);
  if (last === undefined) throw new SnapshotShapeError(DEFAULT_OUTPUT, "Nessuno stock con cui confrontare il debito mensile");
  if (Math.abs(monthly.euro - last.euro) > last.euro * MAX_DISTANCE)
    throw new SnapshotShapeError(DEFAULT_OUTPUT, `Debito mensile fuori scala: ${monthly.euro} contro ${last.euro} a fine ${last.year}`);
  const age = (now.getTime() - Date.parse(`${monthly.date}T00:00:00Z`)) / 86_400_000;
  if (age < 0 || age > MAX_AGE_DAYS) throw new SnapshotShapeError(DEFAULT_OUTPUT, `Debito mensile di una data inattesa: ${monthly.date}`);
}

// Un'osservazione annuale come esce dal CSV SDMX di Eurostat: l'anno, il valore e la nota
// di qualità della fonte. Il valore è dichiarato annullabile perché il lettore del CSV
// lo tratta così; le righe senza valore vengono però scartate all'origine.
export interface EurostatObservation {
  readonly year: number;
  readonly value: number | null;
  readonly flag: string | null;
}

// Una cella di colonna dopo la conversione di scala: il valore e il flag che lo accompagna.
export interface SeriesCell {
  readonly value: number;
  readonly flag: string | null;
}

// Le celle di una colonna, indicizzate per anno.
export type SeriesByYear = Readonly<Record<number, SeriesCell>>;

// Le note di qualità di Eurostat per le voci di un anno ("p" provvisorio, "b" rottura di
// serie): la mappa è aperta perché non tutte le voci ne hanno una.
export type EurostatFlagMap = Record<string, string>;

// Una riga per anno con una colonna per misura. Le colonne cambiano da tabella a tabella
// (euro e quota sul PIL per lo stock, gli strumenti per la composizione), perciò la riga
// ha una chiave aperta: quello che resta fisso è l'anno, e i flag quando ce ne sono.
export interface MergedYearRow {
  year: number;
  flags?: EurostatFlagMap;
  [column: string]: number | EurostatFlagMap | undefined;
}

// Le serie scaricate, indicizzate per id di dataset (le chiavi di SOURCE_DATASETS).
export type DebtSeriesByMeasure = Readonly<Record<string, readonly EurostatObservation[]>>;

// La forma dello snapshot è dichiarata una volta sola, in src/site/types.ts: qui restano
// solo i tipi di lavorazione (l'osservazione grezza, la cella di colonna, la riga aperta
// che mergeYearRows costruisce prima di essere completata).

// Serie esterna dichiarata: non proviene da BDAP. Eurostat raccoglie e pubblica, in formato
// armonizzato, i dati che l'Italia trasmette tramite ISTAT nell'ambito della procedura per
// disavanzi eccessivi (EDP) e delle statistiche finanziarie delle amministrazioni pubbliche.
// La chiave di interrogazione (dopo il codice dataset) è la combinazione di dimensioni SDMX
// verificata per isolare la sola serie annuale italiana. BDAP non contiene lo stock del debito:
// il conto dello Stato copre solo interessi, saldo primario e saldo netto (voci di bilancio).
//
// Attenzione sulla dimensione "maturity": in ESA 2010 Y_LE1/Y_GT1 partizionano il debito per
// scadenza ORIGINARIA (la durata all'emissione), non residua: Y_LE1 + Y_GT1 = TOTAL, ed è la
// definizione europea di breve/lungo termine. Le classi Y1-5…Y_GT30 ripartiscono a loro volta
// Y_GT1. La vita media residua del debito è un'altra misura e questa serie non la contiene:
// leggere questi bucket come "quanto manca al rimborso" sovrastima di molto la durata.
export const SOURCE_DATASETS = [
  { id: "stockEuro", code: "gov_10dd_edpt1", key: "A.MIO_EUR.S13.GD.IT", label: "Debito pubblico, stock a fine anno" },
  { id: "stockGdpShare", code: "gov_10dd_edpt1", key: "A.PC_GDP.S13.GD.IT", label: "Debito pubblico, quota sul PIL" },
  { id: "compositionTotal", code: "gov_10dd_ggd", key: "A.GD.S1_S2.S13.TOTAL.MIO_EUR.IT", label: "Totale del debito nella pubblicazione delle composizioni" },
  { id: "instrumentSecurities", code: "gov_10dd_ggd", key: "A.GD_F3.S1_S2.S13.TOTAL.MIO_EUR.IT", label: "Debito in titoli (BTP, BOT, CCT e altri titoli)" },
  { id: "instrumentLoans", code: "gov_10dd_ggd", key: "A.GD_F4.S1_S2.S13.TOTAL.MIO_EUR.IT", label: "Debito in prestiti" },
  { id: "instrumentCurrencyDeposits", code: "gov_10dd_ggd", key: "A.GD_F2.S1_S2.S13.TOTAL.MIO_EUR.IT", label: "Debito in valuta e depositi" },
  {
    id: "holderCentralBank",
    code: "gov_10dd_ggd",
    key: "A.GD.S121.S13.TOTAL.MIO_EUR.IT",
    label: "Debito detenuto dalla Banca centrale (Banca d'Italia/Eurosistema)"
  },
  {
    id: "holderOtherBanks",
    code: "gov_10dd_ggd",
    key: "A.GD.S122_S123.S13.TOTAL.MIO_EUR.IT",
    label: "Debito detenuto da altre istituzioni finanziarie monetarie (banche)"
  },
  {
    id: "holderOtherFinancial",
    code: "gov_10dd_ggd",
    key: "A.GD.S124-S129.S13.TOTAL.MIO_EUR.IT",
    label: "Debito detenuto da altri intermediari finanziari, assicurazioni e fondi pensione"
  },
  {
    id: "holderHouseholdsOther",
    code: "gov_10dd_ggd",
    key: "A.GD.S14_S15.S13.TOTAL.MIO_EUR.IT",
    label: "Debito detenuto da famiglie e istituzioni senza scopo di lucro"
  },
  { id: "holderNonFinancialCorp", code: "gov_10dd_ggd", key: "A.GD.S11.S13.TOTAL.MIO_EUR.IT", label: "Debito detenuto da società non finanziarie" },
  { id: "holderRestOfWorld", code: "gov_10dd_ggd", key: "A.GD.S2.S13.TOTAL.MIO_EUR.IT", label: "Debito detenuto dal resto del mondo (investitori esteri)" },
  {
    id: "maturityUpTo1",
    code: "gov_10dd_ggd",
    key: "A.GD.S1_S2.S13.Y_LE1.MIO_EUR.IT",
    label: "Debito emesso con durata originaria fino a 1 anno (breve termine)"
  },
  { id: "maturity1to5", code: "gov_10dd_ggd", key: "A.GD.S1_S2.S13.Y1-5.MIO_EUR.IT", label: "Debito emesso con durata originaria tra 1 e 5 anni" },
  { id: "maturity5to10", code: "gov_10dd_ggd", key: "A.GD.S1_S2.S13.Y5-10.MIO_EUR.IT", label: "Debito emesso con durata originaria tra 5 e 10 anni" },
  { id: "maturity10to30", code: "gov_10dd_ggd", key: "A.GD.S1_S2.S13.Y10-30.MIO_EUR.IT", label: "Debito emesso con durata originaria tra 10 e 30 anni" },
  { id: "maturityOver30", code: "gov_10dd_ggd", key: "A.GD.S1_S2.S13.Y_GT30.MIO_EUR.IT", label: "Debito emesso con durata originaria oltre 30 anni" },
  // Il costo annuo del debito per tutta la PA: interessi passivi D.41 di SEC 2010, consolidati
  // (S.13 elimina gli interessi fra enti pubblici) e registrati quando maturano. Non è la voce
  // «interessi» del bilancio dello Stato (BDAP), che è un'autorizzazione del solo Stato centrale.
  { id: "interestPaid", code: "gov_10a_main", key: "A.MIO_EUR.S13.D41PAY.IT", label: "Interessi passivi delle amministrazioni pubbliche (D.41, consolidati)" }
] as const;

// L'id di una delle serie qui sopra: l'insieme è chiuso e la tabella lo definisce.
export type DebtSeriesId = (typeof SOURCE_DATASETS)[number]["id"];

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

// scale: le serie in MIO_EUR vanno portate in euro; la quota sul PIL è già una percentuale.
// Il flag di Eurostat viene trasportato insieme al valore: "p" segnala un dato provvisorio,
// che la fonte può ancora rivedere, e va dichiarato invece di essere mostrato come definitivo.
function seriesToRows(rows: readonly EurostatObservation[], { scale = 1 }: SeriesScaleOptions = {}): SeriesByYear {
  return Object.fromEntries(
    rows.map((row): readonly [number, SeriesCell] => {
      // Il lettore del CSV scarta già le osservazioni senza valore: se ne arrivasse una
      // qui, la sincronizzazione si ferma invece di scrivere uno zero inventato.
      if (row.value === null) throw new SnapshotShapeError(DEFAULT_OUTPUT, `Osservazione Eurostat senza valore nell'anno ${row.year}`);
      return [row.year, { value: row.value * scale, flag: row.flag ?? null }];
    })
  );
}

// La serie chiesta deve esserci: se manca, lo snapshot avrebbe una colonna muta e nessuno
// se ne accorgerebbe leggendo il file.
function seriesFor(seriesByMeasure: DebtSeriesByMeasure, id: DebtSeriesId): readonly EurostatObservation[] {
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
      const flags: EurostatFlagMap = {};
      for (const [columnId, byYear] of Object.entries(columns)) {
        const cell = byYear[year];
        if (cell === undefined) continue;
        row[columnId] = cell.value;
        if (cell.flag) flags[columnId] = cell.flag;
      }
      if (Object.keys(flags).length) row.flags = flags;
      return row;
    });
}

// Una colonna della riga aperta letta come numero: mergeYearRows non scrive la chiave
// quando quell'anno manca nella serie, quindi qui il valore assente si riconosce dal tipo.
function numberColumn(row: MergedYearRow, name: string): number | null {
  const value = row[name];
  return typeof value === "number" ? value : null;
}

// Tiene solo le righe complete. Una riga di composizione esiste per essere impilata: con
// una fetta mancante non è un dato parziale da mostrare, è una riga che la pagina non
// può disegnare, e nello snapshot diventerebbe un buco silenzioso. flatMap invece di
// filter perché così il tipo esce già senza null, senza predicato.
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

function toStockRow(row: MergedYearRow): DebtStockRow | null {
  const euro = numberColumn(row, "euro");
  const gdpShare = numberColumn(row, "gdpShare");
  if (euro === null || gdpShare === null) return null;
  return row.flags ? { year: row.year, euro, gdpShare, flags: row.flags } : { year: row.year, euro, gdpShare };
}

function toInstrumentsRow(row: MergedYearRow): DebtInstrumentsRow | null {
  const securities = numberColumn(row, "securities");
  const loans = numberColumn(row, "loans");
  const currencyDeposits = numberColumn(row, "currencyDeposits");
  if (securities === null || loans === null || currencyDeposits === null) return null;
  const complete = { year: row.year, securities, loans, currencyDeposits };
  return row.flags ? { ...complete, flags: row.flags } : complete;
}

function toHoldersRow(row: MergedYearRow): DebtHoldersRow | null {
  const centralBank = numberColumn(row, "centralBank");
  const otherBanks = numberColumn(row, "otherBanks");
  const otherFinancial = numberColumn(row, "otherFinancial");
  const householdsOther = numberColumn(row, "householdsOther");
  const nonFinancialCorp = numberColumn(row, "nonFinancialCorp");
  const restOfWorld = numberColumn(row, "restOfWorld");
  if (centralBank === null || otherBanks === null || otherFinancial === null) return null;
  if (householdsOther === null || nonFinancialCorp === null || restOfWorld === null) return null;
  const complete = { year: row.year, centralBank, otherBanks, otherFinancial, householdsOther, nonFinancialCorp, restOfWorld };
  return row.flags ? { ...complete, flags: row.flags } : complete;
}

function toEuroRow(row: MergedYearRow): DebtInterestRow | null {
  const euro = numberColumn(row, "euro");
  if (euro === null) return null;
  return row.flags ? { year: row.year, euro, flags: row.flags } : { year: row.year, euro };
}

function toMaturityRow(row: MergedYearRow): DebtMaturityRow | null {
  const upTo1 = numberColumn(row, "upTo1");
  const y1to5 = numberColumn(row, "y1to5");
  const y5to10 = numberColumn(row, "y5to10");
  const y10to30 = numberColumn(row, "y10to30");
  const over30 = numberColumn(row, "over30");
  if (upTo1 === null || y1to5 === null || y5to10 === null || y10to30 === null || over30 === null) return null;
  const complete = { year: row.year, upTo1, y1to5, y5to10, y10to30, over30 };
  return row.flags ? { ...complete, flags: row.flags } : complete;
}

// La composizione si riconcilia con il totale della stessa pubblicazione, non con lo stock EDP
// che Eurostat può avere già rivisto. Solo arrotondamenti alla fonte restano tollerati.
function validateComposition(
  totals: readonly DebtCompositionTotalRow[],
  rows: readonly { readonly year: number; readonly value: number }[],
  label: string
): void {
  for (const row of rows) {
    const total = totals.find(item => item.year === row.year);
    if (total === undefined) throw new SnapshotShapeError(DEFAULT_OUTPUT, `Totale della composizione mancante per ${row.year}.`);
    if (Math.abs(total.euro - row.value) > Math.max(2_000_000, Math.abs(total.euro) * 1e-6)) {
      throw new SnapshotShapeError(DEFAULT_OUTPUT, `La composizione ${label} non riconcilia con gov_10dd_ggd nel ${row.year}.`);
    }
  }
}

export function buildSnapshot(seriesByMeasure: DebtSeriesByMeasure, monthly: DebtMonthly): DebtSnapshot {
  const stock = requireRows(
    keepComplete(
      mergeYearRows({
        euro: seriesToRows(seriesFor(seriesByMeasure, "stockEuro"), { scale: 1_000_000 }),
        gdpShare: seriesToRows(seriesFor(seriesByMeasure, "stockGdpShare"))
      }),
      toStockRow
    ),
    "lo stock del debito"
  );
  const compositionTotals = requireRows(
    keepComplete(mergeYearRows({ euro: seriesToRows(seriesFor(seriesByMeasure, "compositionTotal"), { scale: 1_000_000 }) }), toEuroRow),
    "il totale della composizione"
  );
  const instruments = requireRows(
    keepComplete(
      mergeYearRows({
        securities: seriesToRows(seriesFor(seriesByMeasure, "instrumentSecurities"), { scale: 1_000_000 }),
        loans: seriesToRows(seriesFor(seriesByMeasure, "instrumentLoans"), { scale: 1_000_000 }),
        currencyDeposits: seriesToRows(seriesFor(seriesByMeasure, "instrumentCurrencyDeposits"), { scale: 1_000_000 })
      }),
      toInstrumentsRow
    ),
    "la composizione per strumento"
  );
  const holders = requireRows(
    keepComplete(
      mergeYearRows({
        centralBank: seriesToRows(seriesFor(seriesByMeasure, "holderCentralBank"), { scale: 1_000_000 }),
        otherBanks: seriesToRows(seriesFor(seriesByMeasure, "holderOtherBanks"), { scale: 1_000_000 }),
        otherFinancial: seriesToRows(seriesFor(seriesByMeasure, "holderOtherFinancial"), { scale: 1_000_000 }),
        householdsOther: seriesToRows(seriesFor(seriesByMeasure, "holderHouseholdsOther"), { scale: 1_000_000 }),
        nonFinancialCorp: seriesToRows(seriesFor(seriesByMeasure, "holderNonFinancialCorp"), { scale: 1_000_000 }),
        restOfWorld: seriesToRows(seriesFor(seriesByMeasure, "holderRestOfWorld"), { scale: 1_000_000 })
      }),
      toHoldersRow
    ),
    "la composizione per detentore"
  );
  const maturity = requireRows(
    keepComplete(
      mergeYearRows({
        upTo1: seriesToRows(seriesFor(seriesByMeasure, "maturityUpTo1"), { scale: 1_000_000 }),
        y1to5: seriesToRows(seriesFor(seriesByMeasure, "maturity1to5"), { scale: 1_000_000 }),
        y5to10: seriesToRows(seriesFor(seriesByMeasure, "maturity5to10"), { scale: 1_000_000 }),
        y10to30: seriesToRows(seriesFor(seriesByMeasure, "maturity10to30"), { scale: 1_000_000 }),
        over30: seriesToRows(seriesFor(seriesByMeasure, "maturityOver30"), { scale: 1_000_000 })
      }),
      toMaturityRow
    ),
    "la composizione per scadenza"
  );
  const interest = requireRows(
    keepComplete(mergeYearRows({ euro: seriesToRows(seriesFor(seriesByMeasure, "interestPaid"), { scale: 1_000_000 }) }), toEuroRow),
    "gli interessi passivi della PA"
  );
  validateComposition(
    compositionTotals,
    instruments.map(row => ({ year: row.year, value: row.securities + row.loans + row.currencyDeposits })),
    "per strumento"
  );
  validateComposition(
    compositionTotals,
    holders.map(row => ({
      year: row.year,
      value: row.centralBank + row.otherBanks + row.otherFinancial + row.householdsOther + row.nonFinancialCorp + row.restOfWorld
    })),
    "per detentore"
  );
  validateComposition(
    compositionTotals,
    maturity.map(row => ({ year: row.year, value: row.upTo1 + row.y1to5 + row.y5to10 + row.y10to30 + row.over30 })),
    "per durata originaria"
  );
  const stockYears = stock.map(row => row.year);
  const compositionYears = [...instruments, ...holders, ...maturity].map(row => row.year);

  return {
    source: {
      label: "Eurostat · stock, composizione per strumento, detentore e scadenza del debito pubblico italiano, interessi passivi della PA",
      note: "Serie esterna dichiarata: non proviene da BDAP. Eurostat raccoglie e pubblica, in formato armonizzato, i dati che l'Italia trasmette tramite ISTAT nell'ambito della procedura per i disavanzi eccessivi (EDP) e delle statistiche finanziarie delle amministrazioni pubbliche. Il conto dello Stato (BDAP) copre solo interessi, saldo primario e saldo netto: non contiene lo stock del debito né la sua composizione. Stock (gov_10dd_edpt1) e composizioni (gov_10dd_ggd) sono pubblicati separatamente: i totali possono differire dopo una revisione; ogni composizione è verificata sul totale della propria pubblicazione.",
      url: "https://ec.europa.eu/eurostat/databrowser/",
      retrievedAt: new Date().toISOString(),
      datasets: SOURCE_DATASETS.map((item): EurostatDatasetRef => ({ id: item.id, code: item.code, label: item.label, apiUrl: eurostatUrl(item) }))
    },
    // requireRows ha già escluso le tabelle vuote: gli estremi esistono sempre.
    coverage: {
      startYear: Math.min(...stockYears),
      latestYear: Math.max(...stockYears),
      compositionStartYear: Math.min(...compositionYears),
      compositionLatestYear: Math.max(...compositionYears)
    },
    stock,
    compositionTotals,
    instruments,
    holders,
    maturity,
    interest,
    monthly
  };
}

async function fetchMonthlyDebt(): Promise<DebtMonthly> {
  return parseMonthlyDebt(await fetchOfficialBody(MONTHLY_API, readText, { host: BANCA_ITALIA_HOST, timeoutMs: 30_000, jsonBody: MONTHLY_QUERY }));
}

async function readPreviousMonth(file: string): Promise<DebtMonthly> {
  const previous: unknown = JSON.parse(await readFile(file, "utf8"));
  if (!isDebtSnapshot(previous)) throw new SnapshotShapeError(file, "Nessun debito mensile da tenere nello snapshot precedente");
  return previous.monthly;
}

// Un guasto della Banca d'Italia non deve fermare i dati Eurostat, che sono il resto della pagina: si
// tiene il mese già pubblicato, che porta la sua data. Senza un mese da tenere vale il primo errore.
export async function latestOrPreviousMonth(latest: () => Promise<DebtMonthly>, previous: () => Promise<DebtMonthly>): Promise<DebtMonthly> {
  try {
    return await latest();
  } catch (error) {
    const kept = await previous().catch((): null => null);
    if (kept === null) throw error;
    console.warn(`Debito mensile non aggiornato, resta quello del ${kept.date}: ${error instanceof Error ? error.message : String(error)}`);
    return kept;
  }
}

export interface SyncDebtOptions {
  readonly output?: string;
}

export async function syncDebt({ output = DEFAULT_OUTPUT }: SyncDebtOptions = {}): Promise<DebtSnapshot> {
  console.log("Lettura di stock, composizione e scadenze del debito pubblico da Eurostat, dell'ultimo mese dalla Banca d'Italia…");
  const results = await Promise.all(
    SOURCE_DATASETS.map(async (item): Promise<readonly [DebtSeriesId, readonly EurostatObservation[]]> => {
      const text = await fetchEurostatCsv(eurostatUrl(item));
      return [item.id, parseEurostatCsv(text)];
    })
  );
  const monthly = await latestOrPreviousMonth(fetchMonthlyDebt, () => readPreviousMonth(output));
  const snapshot = buildSnapshot(Object.fromEntries(results), monthly);
  // Vale anche per il mese tenuto da prima: dopo MAX_AGE_DAYS il sync si ferma e il guasto si vede.
  validateMonthlyDebt(monthly, snapshot.stock);

  await mkdir(dirname(output), { recursive: true });
  const temporary = `${output}.tmp`;
  await writeFile(temporary, `${JSON.stringify(snapshot, null, 2)}\n`);
  await rename(temporary, output);
  console.log(
    `Dati sul debito pubblico scritti in ${output}: ${snapshot.coverage.startYear}–${snapshot.coverage.latestYear} (composizione dal ${snapshot.coverage.compositionStartYear}), ultimo mese ${snapshot.monthly.date}.`
  );
  return snapshot;
}

const isDirectRun = process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isDirectRun) {
  syncDebt().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}
