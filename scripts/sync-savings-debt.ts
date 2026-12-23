import { mkdir, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { COUNTRIES } from "../src/site/europe-model.ts";
import type { HouseholdFinancialAssets, ItalyEuYear, SavingCountryRow, SavingsDebtDataset, SavingsDebtSnapshot, SectorBalanceRow } from "../src/site/types.ts";
import { ScriptError, SnapshotShapeError } from "./errors.ts";
import { isoUpdated, readSdmxCsv, type SdmxObservation } from "./sync-come-va.ts";
import { officialEurostatUrl as officialEurostatApiUrl } from "./sync-europe.ts";
import { fetchOfficialText, splitByColumn } from "./sync-inequality.ts";

// /risparmio-e-debito: chi presta a chi in un anno (famiglie, imprese, enti pubblici, resto del mondo),
// in Italia e nell'area dell'euro; debito pubblico e risparmio privato nei paesi UE; dove tengono le
// attività finanziarie le famiglie. Serie esterne dichiarate, non BDAP: conti nazionali per settore di
// Eurostat (SEC 2010). Il controllo sull'host è quello unico di sync-europe.ts: un indirizzo che non è
// l'API SDMX 2.1 di Eurostat ferma lo script.
const API = "https://ec.europa.eu/eurostat/api/dissemination/sdmx/2.1/data/";
const API_PATH = new URL(API).pathname;
const OUTPUT = fileURLToPath(new URL("../public/data/savings-debt.json", import.meta.url));

// L'area dell'euro come la chiama Eurostat dal 2026, con la Bulgaria: se il codice cambia, lo script
// si ferma (nessuna riga) invece di leggere un aggregato diverso.
export const EURO_AREA = "EA21";
// Il primo anno dei confronti fra paesi e delle attività delle famiglie: basta l'ultimo anno comune,
// ma qualche anno in più tiene il confronto anche quando un paese è in ritardo.
const RECENT = "2015";
// L'Unione europea a 27 come la chiama Eurostat, per il tasso di risparmio delle famiglie.
export const EU = "EU27_2020";

// Le chiavi SDMX verificate sull'API Eurostat il 14 dicembre 2026:
// nasa_10_nf_tr freq.unit.direct.na_item.sector.geo; B9 accreditamento (+) o indebitamento (−) netto,
//   B8G risparmio lordo, PAID (per i saldi Eurostat pubblica lo stesso valore in PAID e RECV);
// nama_10_gdp freq.unit.na_item.geo, B1GQ PIL a prezzi correnti;
// gov_10dd_edpt1 freq.unit.sector.na_item.geo, GD debito delle amministrazioni pubbliche in % del PIL;
// nasa_10_f_bs freq.unit.co_nco.sector.finpos.na_item.geo, attività finanziarie delle famiglie
//   (S14_S15, ASS, non consolidate): F totale, F2 contante e depositi, F3 titoli di debito, F5 azioni e
//   quote di fondi, F6 assicurazioni, pensioni e garanzie;
// nasa_10_ki freq.unit.na_item.sector.geo, SRG_S14_S15 tasso di risparmio lordo delle famiglie: risparmio
//   lordo ogni 100 di reddito disponibile lordo (verificata il 23 dicembre 2026);
// nasq_10_f_cp freq.unit.sector2.sector.stk_flow.finpos.na_item.geo, titoli di debito (F3) emessi dalle
//   amministrazioni pubbliche italiane (S13) che le famiglie (S14_S15) hanno fra le attività: consistenze a
//   valore di mercato, trimestrali dal 2012 (la versione annuale non pubblica l'Italia; verificata lo stesso giorno);
// gov_10a_main freq.unit.sector.na_item.geo, D41PAY interessi passivi delle amministrazioni pubbliche in % del
//   PIL, con un decimale come li pubblica Eurostat (verificata lo stesso giorno);
// nasa_10_nf_tr delle famiglie: B6G reddito disponibile lordo, D8 correzione per i diritti pensionistici (quella
//   ricevuta meno quella pagata), P31 consumi, B8G risparmio; B6G + D8 − P31 = B8G, controllato ogni anno;
// nama_10_gdp PD15_EUR di P31_S14_S15, i prezzi dei consumi delle famiglie nei conti nazionali (2015 = 100).
export const SOURCE_DATASETS = [
  {
    id: "balances",
    code: "nasa_10_nf_tr",
    key: `A.CP_MEUR.PAID.B9.S11+S12+S13+S14_S15+S2.IT+${EURO_AREA}`,
    start: "1995",
    label: "Accreditamento (+) o indebitamento (−) netto per settore, milioni di euro (conti non finanziari per settore)"
  },
  {
    id: "gdp",
    code: "nama_10_gdp",
    key: "A.CP_MEUR.B1GQ.",
    start: "1995",
    label: "Prodotto interno lordo a prezzi correnti, milioni di euro"
  },
  {
    id: "saving",
    code: "nasa_10_nf_tr",
    key: "A.CP_MEUR.PAID.B8G.S1+S13.",
    start: RECENT,
    label: "Risparmio lordo dell’economia (S1) e delle amministrazioni pubbliche (S13), milioni di euro"
  },
  {
    id: "debt",
    code: "gov_10dd_edpt1",
    key: "A.PC_GDP.S13.GD.",
    start: RECENT,
    label: "Debito delle amministrazioni pubbliche, % del PIL (procedura per i disavanzi eccessivi)"
  },
  {
    id: "households",
    code: "nasa_10_f_bs",
    key: `A.MIO_EUR.NCO.S14_S15.ASS.F+F2+F3+F5+F6.IT+${EURO_AREA}`,
    start: RECENT,
    label: "Attività finanziarie delle famiglie per strumento, consistenze di fine anno, milioni di euro"
  },
  {
    id: "householdRate",
    code: "nasa_10_ki",
    key: "A.PC.SRG_S14_S15.S14_S15.",
    start: "1995",
    label: "Tasso di risparmio lordo delle famiglie, % del reddito disponibile lordo"
  },
  {
    id: "householdBonds",
    code: "nasq_10_f_cp",
    key: "Q.MIO_EUR.S13.S14_S15.STK.ASS.F3.IT",
    start: "1995",
    label: "Titoli di debito delle amministrazioni pubbliche in mano alle famiglie, consistenze trimestrali, milioni di euro"
  },
  {
    id: "interest",
    code: "gov_10a_main",
    key: `A.PC_GDP.S13.D41PAY.IT+${EU}`,
    start: "1995",
    label: "Interessi passivi delle amministrazioni pubbliche, % del PIL"
  },
  {
    id: "budget",
    code: "nasa_10_nf_tr",
    key: "A.CP_MEUR.PAID+RECV.B6G+B8G+D8+P31.S14_S15.IT",
    start: "1995",
    label: "Reddito disponibile, consumi e risparmio delle famiglie, milioni di euro"
  },
  {
    id: "consumerPrices",
    code: "nama_10_gdp",
    key: "A.PD15_EUR.P31_S14_S15.IT",
    start: "1995",
    label: "Prezzi impliciti dei consumi delle famiglie, 2015 = 100"
  }
] as const;

export type SavingsDebtDatasetId = (typeof SOURCE_DATASETS)[number]["id"];
export type CsvByDataset = Readonly<Partial<Record<SavingsDebtDatasetId, string>>>;

export function officialEurostatUrl(value: string): URL {
  return officialEurostatApiUrl(value, { pathPrefix: API_PATH, reason: "URL Eurostat non ufficiale" });
}

export function queryUrl(spec: (typeof SOURCE_DATASETS)[number]): string {
  const url = officialEurostatUrl(`${API}${spec.code}/${spec.key}`);
  url.searchParams.set("format", "SDMX-CSV");
  url.searchParams.set("startPeriod", spec.start);
  return url.href;
}

function csvOf(csvByDataset: CsvByDataset, id: SavingsDebtDatasetId): string {
  const csv = csvByDataset[id];
  if (csv === undefined) throw new SnapshotShapeError(OUTPUT, `CSV mancante per ${id}`);
  return csv;
}

function rowsOf(csv: string, what: string): readonly SdmxObservation[] {
  const parsed = readSdmxCsv(csv);
  if (parsed.skipped > 0) console.warn(`${what}: ${parsed.skipped} righe incomplete saltate nel CSV Eurostat.`);
  return parsed.rows;
}

// Le osservazioni annuali di un CSV per codice di una colonna (sector, na_item): geo → anno → valore.
type Table = ReadonlyMap<string, ReadonlyMap<number, SdmxObservation>>;

function tableOf(rows: readonly SdmxObservation[]): Table {
  const table = new Map<string, Map<number, SdmxObservation>>();
  for (const row of rows) {
    if (!/^\d{4}$/.test(row.period)) continue;
    const byYear = table.get(row.geo) ?? new Map<number, SdmxObservation>();
    byYear.set(Number(row.period), row);
    table.set(row.geo, byYear);
  }
  return table;
}

function tablesBy(csv: string, column: string, what: string): ReadonlyMap<string, Table> {
  return new Map([...splitByColumn(csv, column)].map(([code, part]) => [code, tableOf(rowsOf(part, `${what} ${code}`))]));
}

function pick(tables: ReadonlyMap<string, Table>, code: string, geo: string, year: number): SdmxObservation | undefined {
  return tables.get(code)?.get(geo)?.get(year);
}

function balancesFor(sectors: ReadonlyMap<string, Table>, gdp: Table, geo: string): SectorBalanceRow[] {
  const years = [...(gdp.get(geo)?.keys() ?? [])].sort((a, b) => a - b);
  return years.flatMap(year => {
    const value = (code: string): number | undefined => pick(sectors, code, geo, year)?.value;
    const [s11, s12, s13, s14, s2] = ["S11", "S12", "S13", "S14_S15", "S2"].map(value);
    const product = gdp.get(geo)?.get(year)?.value;
    if (s11 === undefined || s12 === undefined || s13 === undefined || s14 === undefined || s2 === undefined || product === undefined) return [];
    return [{ year, households: s14, corporations: s11 + s12, government: s13, restOfWorld: s2, gdp: product }];
  });
}

// L'ultimo anno in cui tutti gli Stati UE che pubblicano le quattro cifre, tranne al più uno, hanno
// debito, risparmio dell'economia, risparmio pubblico e PIL: un paese in ritardo non fa scendere il
// confronto agli anni prima, e la pagina scrive quale manca.
function countriesFor(saving: ReadonlyMap<string, Table>, debt: Table, gdp: Table): SavingsDebtSnapshot["countries"] {
  const years = [...new Set([...debt.values()].flatMap(byYear => [...byYear.keys()]))].sort((a, b) => b - a);
  const rowsIn = (year: number): SavingCountryRow[] =>
    COUNTRIES.flatMap(geo => {
      const national = pick(saving, "S1", geo, year);
      const government = pick(saving, "S13", geo, year);
      const ratio = debt.get(geo)?.get(year);
      const product = gdp.get(geo)?.get(year);
      if (national === undefined || government === undefined || ratio === undefined || product === undefined) return [];
      const flag = [...new Set([national, government, ratio, product].map(item => item.flag).filter(Boolean))].join("");
      return [{ geo, debt: ratio.value, nationalSaving: national.value, governmentSaving: government.value, gdp: product.value, flag }];
    });
  const best = Math.max(...years.map(year => rowsIn(year).length));
  const year = years.find(item => rowsIn(item).length >= best - 1);
  if (year === undefined) throw new SnapshotShapeError(OUTPUT, "Nessun anno con debito e risparmio dei paesi UE");
  const rows = rowsIn(year);
  return { year, rows, missing: COUNTRIES.filter(geo => !rows.some(row => row.geo === geo)) };
}

function assetsFor(items: ReadonlyMap<string, Table>, geo: string, year: number): HouseholdFinancialAssets | null {
  const value = (code: string): number | undefined => pick(items, code, geo, year)?.value;
  const [total, deposits, debtSecurities, sharesAndFunds, insurancePensions] = ["F", "F2", "F3", "F5", "F6"].map(value);
  if (total === undefined || deposits === undefined || debtSecurities === undefined || sharesAndFunds === undefined || insurancePensions === undefined)
    return null;
  return { total, deposits, debtSecurities, sharesAndFunds, insurancePensions };
}

function householdsFor(items: ReadonlyMap<string, Table>): SavingsDebtSnapshot["households"] {
  const years = [...(items.get("F")?.get("IT")?.keys() ?? [])].sort((a, b) => b - a);
  for (const year of years) {
    const italy = assetsFor(items, "IT", year);
    const euroArea = assetsFor(items, EURO_AREA, year);
    if (italy !== null && euroArea !== null) return { year, italy, euroArea };
  }
  throw new SnapshotShapeError(OUTPUT, "Nessun anno con le attività finanziarie delle famiglie di Italia e area dell’euro");
}

// Gli anni in cui l'Italia e l'UE hanno tutte e due la cifra.
function italyAndEu(table: Table): readonly ItalyEuYear[] {
  return [...(table.get("IT") ?? [])]
    .flatMap(([year, own]) => {
      const union = table.get(EU)?.get(year);
      return union === undefined ? [] : [{ year, italy: own.value, eu: union.value }];
    })
    .sort((a, b) => a.year - b.year);
}

function flaggedBreaks(table: Table, years: readonly ItalyEuYear[]): readonly number[] {
  return years.map(row => row.year).filter(year => table.get("IT")?.get(year)?.flag.includes("b") === true);
}

// Le due linee, e i paesi nell'ultimo di quegli anni, dal tasso più alto.
function householdRateFor(rates: Table): SavingsDebtSnapshot["householdRate"] {
  const years = italyAndEu(rates);
  const last = years.at(-1)?.year;
  if (last === undefined) throw new SnapshotShapeError(OUTPUT, "Nessun anno con il tasso di risparmio delle famiglie di Italia e UE");
  const countries = COUNTRIES.flatMap(geo => {
    const item = rates.get(geo)?.get(last);
    return item === undefined ? [] : [{ geo, rate: item.value, flag: item.flag }];
  }).sort((a, b) => b.rate - a.rate);
  return { years, italyBreaks: flaggedBreaks(rates, years), countries, missing: COUNTRIES.filter(geo => !countries.some(row => row.geo === geo)) };
}

// I titoli pubblici delle famiglie a fine anno: di ogni anno si tiene il quarto trimestre.
function householdBondsFor(rows: readonly SdmxObservation[]): SavingsDebtSnapshot["householdBonds"] {
  return rows
    .flatMap(({ period, value }) => (/^\d{4}-Q4$/.test(period) ? [{ year: Number(period.slice(0, 4)), millions: value }] : []))
    .sort((a, b) => a.year - b.year);
}

function interestFor(table: Table): SavingsDebtSnapshot["interest"] {
  const years = italyAndEu(table);
  return { years, italyBreaks: flaggedBreaks(table, years) };
}

// Reddito (B6G più la correzione D8 netta) e consumi delle famiglie, a prezzi di ogni anno, con i prezzi dei
// consumi: la loro differenza è il risparmio pubblicato (B8G), entro due milioni di arrotondamenti.
function budgetFor(csv: string, prices: Table): SavingsDebtSnapshot["householdBudget"] {
  const received = tablesBy(splitByColumn(csv, "direct").get("RECV") ?? "", "na_item", "bilancio delle famiglie, entrate");
  const paid = tablesBy(splitByColumn(csv, "direct").get("PAID") ?? "", "na_item", "bilancio delle famiglie, uscite");
  const years = [...(paid.get("P31")?.get("IT")?.values() ?? [])].flatMap(({ period, flag }) => {
    const year = Number(period);
    const [disposable, pensionsIn, pensionsOut, spending, saving] = [
      pick(received, "B6G", "IT", year)?.value,
      pick(received, "D8", "IT", year)?.value,
      pick(paid, "D8", "IT", year)?.value,
      pick(paid, "P31", "IT", year)?.value,
      pick(paid, "B8G", "IT", year)?.value
    ];
    const price = prices.get("IT")?.get(year)?.value;
    if (
      disposable === undefined ||
      pensionsIn === undefined ||
      pensionsOut === undefined ||
      spending === undefined ||
      saving === undefined ||
      price === undefined
    )
      return [];
    const income = disposable + pensionsIn - pensionsOut;
    if (Math.abs(income - spending - saving) > 2) throw new SnapshotShapeError(OUTPUT, `Reddito meno consumi non è il risparmio pubblicato: ${year}`);
    return [{ year, income, spending, price, breaks: flag.includes("b") }];
  });
  return {
    years: years.map(({ year, income, spending, price }) => ({ year, income, spending, price })).sort((a, b) => a.year - b.year),
    breaks: years.filter(row => row.breaks).map(row => row.year)
  };
}

function updatedOf(rows: readonly SdmxObservation[], id: string): string {
  const first = rows[0];
  if (first === undefined) throw new SnapshotShapeError(OUTPUT, `Nessuna osservazione per ${id}`);
  return isoUpdated(first.updated);
}

export function buildSnapshot(csvByDataset: CsvByDataset, retrievedAt: string = new Date().toISOString()): SavingsDebtSnapshot {
  const sectors = tablesBy(csvOf(csvByDataset, "balances"), "sector", "saldi");
  const gdp = tableOf(rowsOf(csvOf(csvByDataset, "gdp"), "PIL"));
  const saving = tablesBy(csvOf(csvByDataset, "saving"), "sector", "risparmio");
  const debt = tableOf(rowsOf(csvOf(csvByDataset, "debt"), "debito"));
  const items = tablesBy(csvOf(csvByDataset, "households"), "na_item", "attività delle famiglie");
  const datasets: SavingsDebtDataset[] = SOURCE_DATASETS.map(spec => ({
    id: spec.id,
    code: spec.code,
    label: spec.label,
    apiUrl: queryUrl(spec),
    updated: updatedOf(rowsOf(csvOf(csvByDataset, spec.id), spec.id), spec.id)
  }));
  const snapshot: SavingsDebtSnapshot = {
    source: {
      label: "Eurostat · conti nazionali per settore: prestiti fra settori, risparmio, debito pubblico e attività finanziarie delle famiglie",
      note: "Serie esterna dichiarata: non proviene da BDAP. Eurostat pubblica in forma armonizzata (SEC 2010) i conti nazionali che l’Italia trasmette tramite ISTAT e Banca d’Italia; per l’area dell’euro l’aggregato è calcolato da Eurostat e dalla Banca centrale europea.",
      url: "https://ec.europa.eu/eurostat/databrowser/",
      retrievedAt,
      datasets
    },
    euroArea: EURO_AREA,
    balances: { italy: balancesFor(sectors, gdp, "IT"), euroArea: balancesFor(sectors, gdp, EURO_AREA) },
    countries: countriesFor(saving, debt, gdp),
    households: householdsFor(items),
    householdRate: householdRateFor(tableOf(rowsOf(csvOf(csvByDataset, "householdRate"), "tasso di risparmio"))),
    householdBonds: householdBondsFor(rowsOf(csvOf(csvByDataset, "householdBonds"), "titoli pubblici delle famiglie")),
    interest: interestFor(tableOf(rowsOf(csvOf(csvByDataset, "interest"), "interessi"))),
    householdBudget: budgetFor(csvOf(csvByDataset, "budget"), tableOf(rowsOf(csvOf(csvByDataset, "consumerPrices"), "prezzi dei consumi")))
  };
  validateSnapshot(snapshot);
  return snapshot;
}

// Lo scarto ammesso fra i saldi dei settori e quello del resto del mondo, in % del PIL: famiglie,
// imprese ed enti pubblici sono tutta l'economia, e quello che l'economia presta il resto del mondo lo
// prende in prestito. Eurostat pubblica i saldi in milioni arrotondati: lo scarto è di qualche milione.
export const IDENTITY_TOLERANCE = 0.1;

// Prima di scrivere: saldi dal 1995 per l'Italia e almeno dieci anni per l'area dell'euro, ogni anno
// con l'identità dei settori rispettata, almeno 25 Stati UE nel confronto con l'Italia presente, debito
// e risparmio in misura, attività delle famiglie con le quattro voci non più grandi del totale.
export function validateSnapshot(snapshot: SavingsDebtSnapshot): void {
  const fail = (reason: string): never => {
    throw new SnapshotShapeError(OUTPUT, reason);
  };
  const { italy, euroArea } = snapshot.balances;
  if (italy.length < 20 || italy[0]?.year !== 1995) fail("Saldi dei settori italiani mancanti o non dal 1995");
  if (euroArea.length < 10) fail("Saldi dei settori dell’area dell’euro mancanti");
  for (const [name, rows] of [
    ["Italia", italy],
    ["area dell’euro", euroArea]
  ] as const) {
    for (const row of rows) {
      if (!(row.gdp > 0)) fail(`PIL non positivo: ${name} ${row.year}`);
      const gap = row.households + row.corporations + row.government + row.restOfWorld;
      if (Math.abs(gap / row.gdp) * 100 > IDENTITY_TOLERANCE) fail(`I saldi dei settori non sommano a zero: ${name} ${row.year} (${gap} milioni)`);
    }
  }
  const { rows } = snapshot.countries;
  if (rows.length < 25) fail(`Solo ${rows.length} Stati UE nel confronto fra debito e risparmio`);
  if (!rows.some(row => row.geo === "IT")) fail("Italia assente dal confronto fra paesi");
  for (const row of rows) {
    if (!(row.debt > 0 && row.debt < 300)) fail(`Debito fuori misura: ${row.geo}`);
    const share = ((row.nationalSaving - row.governmentSaving) / row.gdp) * 100;
    if (!(row.gdp > 0) || share < -20 || share > 60) fail(`Risparmio privato fuori misura: ${row.geo}`);
  }
  for (const [name, assets] of [
    ["Italia", snapshot.households.italy],
    ["area dell’euro", snapshot.households.euroArea]
  ] as const) {
    const parts = assets.deposits + assets.debtSecurities + assets.sharesAndFunds + assets.insurancePensions;
    if (
      !(assets.total > 0) ||
      parts > assets.total ||
      [assets.deposits, assets.debtSecurities, assets.sharesAndFunds, assets.insurancePensions].some(v => v < 0)
    )
      fail(`Attività finanziarie delle famiglie incoerenti: ${name}`);
  }
  // Una riga per anno, senza salti: la pagina ne fa due linee. Il tasso può essere negativo.
  const { years, countries } = snapshot.householdRate;
  if (years.length < 20 || years.some((row, index) => row.year !== (years[0]?.year ?? 0) + index)) fail("Tasso di risparmio delle famiglie con anni mancanti");
  if (years.some(row => [row.italy, row.eu].some(rate => !(rate > -50 && rate < 60)))) fail("Tasso di risparmio delle famiglie fuori misura");
  if (countries.length < 20) fail(`Solo ${countries.length} Stati UE con il tasso di risparmio delle famiglie`);
  const bonds = snapshot.householdBonds;
  if (bonds.length < 10 || bonds.some((row, index) => row.year !== (bonds[0]?.year ?? 0) + index)) fail("Titoli pubblici delle famiglie con anni mancanti");
  if (bonds.some(row => !(row.millions > 10_000 && row.millions < 1_500_000))) fail("Titoli pubblici delle famiglie fuori misura");
  const interest = snapshot.interest.years;
  if (interest.length < 20 || interest.some((row, index) => row.year !== (interest[0]?.year ?? 0) + index)) fail("Interessi con anni mancanti");
  if (interest.some(row => [row.italy, row.eu].some(share => !(share > 0 && share < 20)))) fail("Interessi fuori misura");
  const budget = snapshot.householdBudget.years;
  if (budget.length < 20 || budget.some((row, index) => row.year !== (budget[0]?.year ?? 0) + index)) fail("Bilancio delle famiglie con anni mancanti");
  if (budget.some(row => !(row.income > 0 && row.spending > 0 && row.price > 0))) fail("Bilancio delle famiglie fuori misura");
}

export interface SyncSavingsDebtOptions {
  readonly output?: string;
  readonly fetchImpl?: typeof fetch;
}

export async function syncSavingsDebt({ output = OUTPUT, fetchImpl = fetch }: SyncSavingsDebtOptions = {}): Promise<SavingsDebtSnapshot> {
  const csvByDataset: Partial<Record<SavingsDebtDatasetId, string>> = {};
  for (const spec of SOURCE_DATASETS) {
    csvByDataset[spec.id] = await fetchOfficialText(queryUrl(spec), fetchImpl);
    console.log(`Eurostat: ${spec.code} (${spec.id})`);
  }
  const snapshot = buildSnapshot(csvByDataset);
  await mkdir(dirname(output), { recursive: true });
  const temporary = `${output}.${process.pid}.tmp`;
  await writeFile(temporary, `${JSON.stringify(snapshot)}\n`, "utf8");
  await rename(temporary, output);
  const last = snapshot.balances.italy.at(-1);
  if (last === undefined) throw new ScriptError("Saldi italiani vuoti");
  console.log(`Risparmio e debito: saldi fino al ${last.year}, paesi nel ${snapshot.countries.year} → ${output}`);
  return snapshot;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  syncSavingsDebt().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
