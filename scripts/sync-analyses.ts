import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseDelimited } from "./sync-state-account.ts";
import { OfficialHostError, ScriptError, SnapshotShapeError } from "./errors.ts";
import { cancelOnFailure, exitOnFailure, fetchBdapCsv, fetchBdapJson, mapLimit } from "./bdap-fetch.ts";
import { isCatalogSnapshot } from "../src/site/types.ts";
import type {
  AnalysesDataset,
  AnalysesSnapshot,
  BudgetExecutionCategory,
  CatalogDataset,
  CatalogResource,
  CatalogSnapshot,
  EmploymentBlock,
  ExecutionSnapshot,
  EmploymentContract,
  EuropeanFundsBlock,
  EuropeanFundsQuarter,
  EuropeanFundsSource,
  HealthBlock,
  HealthPharma,
  HealthRegion,
  HealthYear,
  MissionAmount,
  Municipality,
  MunicipalityTitle,
  MonthlySpending,
  MonthlySpendingMonth,
  RevenueCollectionCategory,
  RevenueTaxType,
  TerritoriesBlock,
  WorksProject,
  WorksRegion,
  WorksSector
} from "../src/site/types.ts";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULT_CATALOG = resolve(ROOT, "public/data/catalog.json");
const DEFAULT_OUTPUT = resolve(ROOT, "public/data/analyses.json");
const DATA_HOST = /(^|\.)rgs\.mef\.gov\.it$/i;
// Quanto si aspetta una risposta prima di ritentarla: i dump CSV delle opere pubbliche sono i
// più pesanti, le pagine OData del SIOPE sono da mille righe.
const CSV_TIMEOUT_MS = 180_000;
const JSON_TIMEOUT_MS = 90_000;

// Cronologia ufficiale dei governi (Presidenza del Consiglio): la stessa lista e le stesse
// fonti sono riusate da sync-come-va.ts, così le fasce dei governi coincidono ovunque.
export const GOVERNMENT_SOURCES = [
  "https://presidenza.governo.it/AmministrazioneTrasparente/Organizzazione/CessatiIncarico/index.html",
  "https://presidenza.governo.it/AmministrazioneTrasparente/Organizzazione/OrganiIndirizzoPolitico/index.html"
] as const;
export const GOVERNMENTS = [
  { id: "berlusconi-ii", name: "Berlusconi II", start: "2001-06-11", end: "2005-04-23" },
  { id: "berlusconi-iii", name: "Berlusconi III", start: "2005-04-23", end: "2006-05-17" },
  { id: "prodi-ii", name: "Prodi II", start: "2006-05-17", end: "2008-05-08" },
  { id: "berlusconi-iv", name: "Berlusconi IV", start: "2008-05-08", end: "2011-11-16" },
  { id: "monti", name: "Monti", start: "2011-11-16", end: "2013-04-28" },
  { id: "letta", name: "Letta", start: "2013-04-28", end: "2014-02-22" },
  { id: "renzi", name: "Renzi", start: "2014-02-22", end: "2016-12-12" },
  { id: "gentiloni", name: "Gentiloni", start: "2016-12-12", end: "2018-06-01" },
  { id: "conte-i", name: "Conte I", start: "2018-06-01", end: "2019-09-05" },
  { id: "conte-ii", name: "Conte II", start: "2019-09-05", end: "2021-02-13" },
  { id: "draghi", name: "Draghi", start: "2021-02-13", end: "2022-10-22" },
  { id: "meloni", name: "Meloni", start: "2022-10-22", end: null }
] as const;

// ---------------------------------------------------------------------------
// Indirizzi ufficiali e rete
// ---------------------------------------------------------------------------

function officialDataUrl(value: string): string {
  const url = new URL(value);
  // Come in sync-catalog.ts: lo schema si controlla prima di forzare https, che su javascript: o
  // data: non avrebbe effetto.
  if ((url.protocol !== "https:" && url.protocol !== "http:") || !DATA_HOST.test(url.hostname))
    throw new OfficialHostError(value, `Fonte dati non ufficiale: ${value}`);
  url.protocol = "https:";
  return url.href;
}

function csvResource(dataset: CatalogDataset): CatalogResource {
  const resource = dataset.resources.find(item => item.kind === "Dati" && item.format === "CSV");
  if (!resource) throw new SnapshotShapeError(dataset.id, `CSV mancante per ${dataset.title}.`);
  return resource;
}

function odataResource(dataset: CatalogDataset): CatalogResource {
  const resource = dataset.resources.find(item => item.kind === "Dati" && item.format === "ODATA");
  if (!resource) throw new SnapshotShapeError(dataset.id, `OData mancante per ${dataset.title}.`);
  return resource;
}

// Un dataset che il catalogo non contiene: prima l'assenza scivolava dentro csvResource, che
// si fermava con questo stesso messaggio. Il controllo ora è esplicito, il messaggio no.
function mustDataset(dataset: CatalogDataset | undefined, familyId: string): CatalogDataset {
  if (!dataset) throw new SnapshotShapeError(familyId, "CSV mancante per dataset sconosciuto.");
  return dataset;
}

function sourceRecord(dataset: CatalogDataset, role: string): AnalysesDataset {
  const resource = csvResource(dataset);
  return {
    role,
    code: dataset.code ?? dataset.familyId,
    title: dataset.title,
    apiUrl: officialDataUrl(dataset.apiUrl),
    resourceUrl: officialDataUrl(resource.url),
    updated: dataset.updated
  };
}

// I CSV e i JSON di BDAP passano da scripts/bdap-fetch.ts: ritenta un 200 con dentro un errore
// (JSON di CKAN, pagina HTML) invece di lasciarlo al parser, e alla fine dice indirizzo e inizio
// del corpo. officialDataUrl resta prima, perché è lui a portare l'indirizzo del catalogo su https.
// `signal` è quello di mapLimit o di cancelOnFailure: quando un fratello fallisce, il download in
// corso e i suoi tentativi si fermano subito.
async function fetchText(url: string, signal?: AbortSignal): Promise<string> {
  return fetchBdapCsv(officialDataUrl(url), { timeoutMs: CSV_TIMEOUT_MS, signal });
}

async function fetchJson(url: URL, signal?: AbortSignal): Promise<unknown> {
  const target = new URL(url);
  if (!DATA_HOST.test(target.hostname)) throw new OfficialHostError(url.href, `Fonte JSON non ufficiale: ${url.href}`);
  target.protocol = "https:";
  return fetchBdapJson(target.href, { timeoutMs: JSON_TIMEOUT_MS, signal });
}

// ---------------------------------------------------------------------------
// Le tabelle CSV di BDAP
// ---------------------------------------------------------------------------

type ColumnIndex = Readonly<Record<string, number>>;

export interface CsvTable {
  readonly headers: readonly string[];
  readonly records: readonly (readonly string[])[];
  readonly columns: ColumnIndex;
}

export function table(text: string): CsvTable {
  const [headers, ...records] = parseDelimited(text.replace(/^\uFEFF/, ""));
  if (!headers || !records.length) throw new ScriptError("CSV privo di righe dati.");
  const columns = Object.fromEntries(headers.map((header, index) => [header, index]));
  return { headers, records, columns };
}

function required(columns: ColumnIndex, name: string): number {
  const index = columns[name];
  if (typeof index !== "number" || !Number.isInteger(index)) throw new ScriptError(`Colonna mancante: ${name}`);
  return index;
}

// Una cella della riga. parseDelimited non allunga le righe più corte dell'intestazione: dove
// la colonna manca il valore era undefined e finiva comunque a zero o all'etichetta di
// ripiego, quindi qui vale stringa vuota.
function cell(record: readonly string[], index: number): string {
  return record[index] ?? "";
}

function numeric(value: string): number {
  const number = Number(value || 0);
  return Number.isFinite(number) ? number : 0;
}

function yearOf(dataset: CatalogDataset): number {
  return Number(/\b(20\d{2})\b/.exec(dataset.title)?.[1] ?? dataset.temporal.years[0]);
}

function datasetsForFamily(catalog: CatalogSnapshot, familyId: string): CatalogDataset[] {
  return catalog.datasets.filter(item => item.familyId === familyId);
}

interface YearDataset {
  readonly dataset: CatalogDataset;
  readonly year: number;
}

function sortedYearDatasets(catalog: CatalogSnapshot, familyId: string): YearDataset[] {
  return datasetsForFamily(catalog, familyId)
    .map(dataset => ({ dataset, year: yearOf(dataset) }))
    .filter(item => Number.isInteger(item.year))
    .sort((left, right) => left.year - right.year);
}

// ---------------------------------------------------------------------------
// Previsione, rendiconto e riscossione (competenza dello Stato)
// ---------------------------------------------------------------------------

interface SpendingStages {
  readonly initial: number;
  readonly variations: number;
  readonly definitive: number;
  readonly paidCompetence: number;
  readonly paidResiduals: number;
  readonly categories: readonly BudgetExecutionCategory[];
}

interface SpendingCategoryDraft {
  readonly code: string;
  readonly label: string;
  initial: number;
  variations: number;
  definitive: number;
  paidCompetence: number;
  paidResiduals: number;
}

interface CollectionStages {
  readonly initial: number;
  readonly variations: number;
  readonly definitive: number;
  readonly assessed: number;
  readonly paidToTreasury: number;
  readonly awaitingTransfer: number;
  readonly awaitingCollection: number;
  readonly categories: readonly RevenueCollectionCategory[];
  readonly collected: number;
  readonly taxTypes: readonly RevenueTaxType[];
}

interface TaxTypeDraft {
  readonly code: string;
  readonly label: string;
  articles: number;
  initial: number;
  definitive: number;
  paidToTreasury: number;
  awaitingTransfer: number;
}

interface CollectionCategoryDraft {
  readonly code: string;
  readonly label: string;
  initial: number;
  variations: number;
  definitive: number;
  assessed: number;
  paidToTreasury: number;
  awaitingTransfer: number;
  awaitingCollection: number;
}

// Le categorie escono ordinate per previsione definitiva, la sola colonna presente in
// entrambe le tabelle.
function aggregateSpendingStages(csv: CsvTable): SpendingStages {
  const initial = required(csv.columns, "Previsioni Iniziali CP");
  const variations = required(csv.columns, "Variazioni CP");
  const definitive = required(csv.columns, "Previsioni Definitive CP");
  const paidCompetence = required(csv.columns, "Pagato CP");
  const paidResiduals = required(csv.columns, "Pagato RS");
  const codeIndex = required(csv.columns, "Codice Categoria");
  const labelIndex = required(csv.columns, "Categoria");
  const total = { initial: 0, variations: 0, definitive: 0, paidCompetence: 0, paidResiduals: 0 };
  const groups = new Map<string, SpendingCategoryDraft>();
  for (const record of csv.records) {
    total.initial += numeric(cell(record, initial));
    total.variations += numeric(cell(record, variations));
    total.definitive += numeric(cell(record, definitive));
    total.paidCompetence += numeric(cell(record, paidCompetence));
    total.paidResiduals += numeric(cell(record, paidResiduals));
    const code = cell(record, codeIndex) || "non-classificato";
    const label = cell(record, labelIndex) || "Non classificato";
    const existing = groups.get(code);
    const group = existing ?? { code, label, initial: 0, variations: 0, definitive: 0, paidCompetence: 0, paidResiduals: 0 };
    if (!existing) groups.set(code, group);
    group.initial += numeric(cell(record, initial));
    group.variations += numeric(cell(record, variations));
    group.definitive += numeric(cell(record, definitive));
    group.paidCompetence += numeric(cell(record, paidCompetence));
    group.paidResiduals += numeric(cell(record, paidResiduals));
  }
  return { ...total, categories: [...groups.values()].sort((left, right) => right.definitive - left.definitive) };
}

// Il Titolo I «Entrate tributarie» nel rendiconto delle entrate per articolo.
export const TAX_TITLE_CODE = "1";
// Quanto possono scostarsi le somme di due raggruppamenti degli stessi articoli: gli importi hanno
// due decimali, e sommare centinaia di righe in virgola mobile lascia qualche frazione di centesimo.
const RECONCILE_TOLERANCE_EUR = 0.01;

// Le tipologie di imposta del Titolo I: gli articoli con lo stesso «Codice Tipologia» e la stessa
// «Tipologia». La chiave è la coppia, non il codice da solo: fino al 2023 la classificazione usava gli
// stessi codici a livelli diversi («1 Imposta sui redditi» e «1 Sostitutive»), e un raggruppamento per
// codice avrebbe sommato imposte diverse. Riscosso = Versato CP + Rimasto da Versare CP, come per i
// titoli. Escono dalla previsione definitiva più alta.
export function aggregateTaxTypes(csv: CsvTable): RevenueTaxType[] {
  const titleIndex = required(csv.columns, "Codice Titolo");
  const codeIndex = required(csv.columns, "Codice Tipologia");
  const labelIndex = required(csv.columns, "Tipologia");
  const initial = required(csv.columns, "Previsioni Iniziali CP");
  const definitive = required(csv.columns, "Previsioni Definitive CP");
  const paidToTreasury = required(csv.columns, "Versato CP");
  const awaitingTransfer = required(csv.columns, "Rimasto da Versare CP");
  const groups = new Map<string, TaxTypeDraft>();
  for (const record of csv.records) {
    if (cell(record, titleIndex) !== TAX_TITLE_CODE) continue;
    const code = cell(record, codeIndex) || "non-classificato";
    const label = cell(record, labelIndex) || "Non classificato";
    const key = `${code}\u0000${label}`;
    const existing = groups.get(key);
    const group = existing ?? { code, label, articles: 0, initial: 0, definitive: 0, paidToTreasury: 0, awaitingTransfer: 0 };
    if (!existing) groups.set(key, group);
    group.articles += 1;
    group.initial += numeric(cell(record, initial));
    group.definitive += numeric(cell(record, definitive));
    group.paidToTreasury += numeric(cell(record, paidToTreasury));
    group.awaitingTransfer += numeric(cell(record, awaitingTransfer));
  }
  return [...groups.values()]
    .map(group => ({ ...group, collected: group.paidToTreasury + group.awaitingTransfer }))
    .sort((left, right) => right.definitive - left.definitive || left.code.localeCompare(right.code));
}

// Le tipologie devono tornare ai totali del Titolo I dello stesso file: previsione iniziale e
// definitiva, versato, rimasto da versare e riscosso. Se non tornano, una riga è finita fuori dai
// gruppi (o dentro due volte) e lo snapshot non si scrive.
export function reconcileTaxTypes(taxTypes: readonly RevenueTaxType[], title: RevenueCollectionCategory, source: string): void {
  if (!taxTypes.length) throw new SnapshotShapeError(source, "Titolo I senza tipologie di imposta.");
  const keys = ["initial", "definitive", "paidToTreasury", "awaitingTransfer", "collected"] as const;
  for (const key of keys) {
    const sum = taxTypes.reduce((total, item) => total + item[key], 0);
    if (Math.abs(sum - title[key]) > RECONCILE_TOLERANCE_EUR)
      throw new SnapshotShapeError(source, `Le tipologie del Titolo I non tornano sul campo ${key}: ${String(sum)} contro ${String(title[key])}.`);
  }
}

export function aggregateCollectionStages(csv: CsvTable, source = "rendiconto delle entrate"): CollectionStages {
  const initial = required(csv.columns, "Previsioni Iniziali CP");
  const variations = required(csv.columns, "Variazioni CP");
  const definitive = required(csv.columns, "Previsioni Definitive CP");
  const assessed = required(csv.columns, "Totale CP");
  const paidToTreasury = required(csv.columns, "Versato CP");
  const awaitingTransfer = required(csv.columns, "Rimasto da Versare CP");
  const awaitingCollection = required(csv.columns, "Rimasto da Riscuotere CP");
  const codeIndex = required(csv.columns, "Codice Titolo");
  const labelIndex = required(csv.columns, "Titolo");
  const total = { initial: 0, variations: 0, definitive: 0, assessed: 0, paidToTreasury: 0, awaitingTransfer: 0, awaitingCollection: 0 };
  const groups = new Map<string, CollectionCategoryDraft>();
  for (const record of csv.records) {
    total.initial += numeric(cell(record, initial));
    total.variations += numeric(cell(record, variations));
    total.definitive += numeric(cell(record, definitive));
    total.assessed += numeric(cell(record, assessed));
    total.paidToTreasury += numeric(cell(record, paidToTreasury));
    total.awaitingTransfer += numeric(cell(record, awaitingTransfer));
    total.awaitingCollection += numeric(cell(record, awaitingCollection));
    const code = cell(record, codeIndex) || "non-classificato";
    const label = cell(record, labelIndex) || "Non classificato";
    const existing = groups.get(code);
    const group = existing ?? {
      code,
      label,
      initial: 0,
      variations: 0,
      definitive: 0,
      assessed: 0,
      paidToTreasury: 0,
      awaitingTransfer: 0,
      awaitingCollection: 0
    };
    if (!existing) groups.set(code, group);
    group.initial += numeric(cell(record, initial));
    group.variations += numeric(cell(record, variations));
    group.definitive += numeric(cell(record, definitive));
    group.assessed += numeric(cell(record, assessed));
    group.paidToTreasury += numeric(cell(record, paidToTreasury));
    group.awaitingTransfer += numeric(cell(record, awaitingTransfer));
    group.awaitingCollection += numeric(cell(record, awaitingCollection));
  }
  // Riscosso: quanto è già arrivato in tesoreria più quanto è stato incassato e non ancora
  // versato. Si aggiunge in coda, come nel file pubblicato.
  const categories = [...groups.values()]
    .sort((left, right) => right.definitive - left.definitive)
    .map(group => ({ ...group, collected: group.paidToTreasury + group.awaitingTransfer }));
  const title = categories.find(item => item.code === TAX_TITLE_CODE);
  if (title === undefined) throw new SnapshotShapeError(source, "Titolo I «Entrate tributarie» mancante.");
  const taxTypes = aggregateTaxTypes(csv);
  reconcileTaxTypes(taxTypes, title, source);
  return { ...total, categories, collected: total.paidToTreasury + total.awaitingTransfer, taxTypes };
}

interface YearlyExecution {
  readonly year: number;
  readonly spending: SpendingStages;
  readonly collection: CollectionStages;
}

async function syncBudgetAndCollection(catalog: CatalogSnapshot, sources: AnalysesDataset[]): Promise<YearlyExecution[]> {
  const spending = sortedYearDatasets(catalog, "RND_SPE_ELB_CAP_001");
  const revenue = new Map(sortedYearDatasets(catalog, "RND_ENT_ELB_CAPAR_001").map(item => [item.year, item.dataset] as const));
  const years = spending.filter(item => revenue.has(item.year));
  const first = years[0];
  const last = years.at(-1);
  if (first === undefined || last === undefined) throw new SnapshotShapeError("RND_SPE_ELB_CAP_001", "Nessun esercizio con spesa ed entrata insieme.");
  console.log(`Analisi previsione/rendiconto e riscossione: ${first.year}–${last.year}…`);
  return mapLimit(years, 3, async ({ year, dataset: spendingDataset }, _index, signal): Promise<YearlyExecution> => {
    const revenueDataset = mustDataset(revenue.get(year), "RND_ENT_ELB_CAPAR_001");
    sources.push(sourceRecord(spendingDataset, "budget-execution"), sourceRecord(revenueDataset, "revenue-collection"));
    const [spendingText, revenueText] = await cancelOnFailure(
      group => Promise.all([fetchText(csvResource(spendingDataset).url, group), fetchText(csvResource(revenueDataset).url, group)]),
      signal
    );
    return {
      year,
      spending: aggregateSpendingStages(table(spendingText)),
      collection: aggregateCollectionStages(table(revenueText), csvResource(revenueDataset).url)
    };
  });
}

// ---------------------------------------------------------------------------
// Esecuzione mensile per missione
// ---------------------------------------------------------------------------

interface MonthDataset {
  readonly dataset: CatalogDataset;
  readonly year: number;
  readonly month: number;
}

async function syncMonthly(catalog: CatalogSnapshot, sources: AnalysesDataset[]): Promise<MonthlySpending> {
  const datasets: MonthDataset[] = datasetsForFamily(catalog, "PBS_SPE_MXX_MISS_001")
    .flatMap(dataset => {
      const match = /(20\d{2})\/(\d{2})/.exec(dataset.title);
      if (!match) return [];
      const year = Number(match[1]);
      return year >= 2024 ? [{ dataset, year, month: Number(match[2]) }] : [];
    })
    .sort((left, right) => left.year - right.year || left.month - right.month);
  console.log(`Esecuzione mensile: ${datasets.length} pubblicazioni…`);
  const rows = await mapLimit(datasets, 6, async (item, _index, signal): Promise<MonthlySpendingMonth> => {
    sources.push(sourceRecord(item.dataset, "monthly-execution"));
    const { records, columns } = table(await fetchText(csvResource(item.dataset).url, signal));
    const totalIndex = required(columns, "Totale Pagato");
    const codeIndex = required(columns, "Codice Missione");
    const labelIndex = required(columns, "Missione");
    const missions: MissionAmount[] = records
      .map(record => ({
        code: cell(record, codeIndex),
        label: cell(record, labelIndex),
        value: numeric(cell(record, totalIndex))
      }))
      .sort((left, right) => right.value - left.value);
    return { year: item.year, month: item.month, total: missions.reduce((sum, mission) => sum + mission.value, 0), missions };
  });
  const years = [...new Set(rows.map(row => row.year))].map(year => ({ year, months: rows.filter(row => row.year === year) }));
  return {
    years,
    missing: [
      { year: 2016, months: [1] },
      { year: 2021, months: [7] }
    ]
  };
}

// ---------------------------------------------------------------------------
// Opere pubbliche (monitoraggio MOP, per regione)
// ---------------------------------------------------------------------------

function validDate(value: string): boolean {
  return value !== "" && !value.startsWith("9999") && !Number.isNaN(Date.parse(value));
}

function regionCode(dataset: CatalogDataset): string | null {
  if (dataset.code === null) return null;
  return /REG(\d{2})/.exec(dataset.code)?.[1] ?? null;
}

// Le famiglie regionali sono indicizzate per codice regione; il codice 00 è il totale Italia
// e resta fuori.
function regionalDatasets(catalog: CatalogSnapshot, familyId: string): Map<string, CatalogDataset> {
  return new Map(
    datasetsForFamily(catalog, familyId).flatMap(item => {
      const code = regionCode(item);
      return code === null || code === "00" ? [] : [[code, item] as const];
    })
  );
}

interface WorksProjectDraft {
  readonly key: string;
  readonly cup: string;
  readonly title: string;
  readonly status: string;
  readonly sector: string;
  readonly funding: number;
  readonly fundingGap: number;
  readonly plannedCost: number;
  readonly effectiveCost: number;
  readonly expectedEnd: string;
  readonly actualEnd: string;
  realized: number;
  remaining: number;
  paid: number;
}

interface WorksSectorDraft {
  readonly label: string;
  projects: number;
  funding: number;
}

type ProjectAmountKey = "funding" | "fundingGap" | "plannedCost" | "effectiveCost" | "realized" | "remaining" | "paid";

async function syncWorks(catalog: CatalogSnapshot, sources: AnalysesDataset[]): Promise<WorksRegion[]> {
  const projectDatasets = regionalDatasets(catalog, "MOP_PRG_MON_REGXX_001");
  const costDatasets = regionalDatasets(catalog, "MOP_PDC_MON_REGXX_001");
  const paymentDatasets = regionalDatasets(catalog, "MOP_SAL_MON_REGXX_001");
  const codes = [...projectDatasets.keys()].filter(code => costDatasets.has(code) && paymentDatasets.has(code)).sort();
  console.log(`Opere pubbliche: aggregazione di ${codes.length} regioni…`);
  return mapLimit(codes, 4, async (code, _index, signal): Promise<WorksRegion> => {
    const projectDataset = mustDataset(projectDatasets.get(code), "MOP_PRG_MON_REGXX_001");
    const costDataset = mustDataset(costDatasets.get(code), "MOP_PDC_MON_REGXX_001");
    const paymentDataset = mustDataset(paymentDatasets.get(code), "MOP_SAL_MON_REGXX_001");
    sources.push(sourceRecord(projectDataset, "works-projects"), sourceRecord(costDataset, "works-costs"), sourceRecord(paymentDataset, "works-payments"));
    const [projectText, costText, paymentText] = await cancelOnFailure(
      group =>
        Promise.all([
          fetchText(csvResource(projectDataset).url, group),
          fetchText(csvResource(costDataset).url, group),
          fetchText(csvResource(paymentDataset).url, group)
        ]),
      signal
    );
    const projectsTable = table(projectText);
    const costsTable = table(costText);
    const paymentsTable = table(paymentText);
    const p = projectsTable.columns;
    const projectMap = new Map<string, WorksProjectDraft>();
    const fundingColumns = [
      "Finanziamenti Statali",
      "Finanziamenti Europei",
      "Finanziamenti Enti Territorial",
      "Finanziamenti Privati",
      "Altre fonti di finanziamento"
    ];
    for (const record of projectsTable.records) {
      const key = cell(record, required(p, "Codice Locale Progetto"));
      const funding = fundingColumns.reduce((sum, name) => sum + numeric(cell(record, required(p, name))), 0);
      projectMap.set(key, {
        key,
        cup: cell(record, required(p, "Codice CUP")),
        title: cell(record, required(p, "Descrizione CUP Integrale")),
        status: cell(record, required(p, "Descrizione Stato CUP")),
        sector: cell(record, required(p, "Settore Interv Inv")) || "Non classificato",
        funding,
        fundingGap: numeric(cell(record, required(p, "Finanziamenti da reperire"))),
        plannedCost: ["Costo Lavori Previsto", "Somme a disposizione Previste", "Oneri Investimento Previsti"].reduce(
          (sum, name) => sum + numeric(cell(record, required(p, name))),
          0
        ),
        effectiveCost: ["Costo Lavori Effettivo", "Somme a disposizione Effettive", "Oneri Investimento Effettivi"].reduce(
          (sum, name) => sum + numeric(cell(record, required(p, name))),
          0
        ),
        expectedEnd: cell(record, required(p, "Fine esecuzione prevista")),
        actualEnd: cell(record, required(p, "Fine esecuzione effettiva")),
        realized: 0,
        remaining: 0,
        paid: 0
      });
    }
    const c = costsTable.columns;
    for (const record of costsTable.records) {
      const project = projectMap.get(cell(record, required(c, "Codice Locale Progetto")));
      if (!project) continue;
      project.remaining += numeric(cell(record, required(c, "Importo da Realizzare")));
      project.realized += numeric(cell(record, required(c, "Importo Realizzato")));
    }
    const s = paymentsTable.columns;
    for (const record of paymentsTable.records) {
      const project = projectMap.get(cell(record, required(s, "Codice Locale Progetto")));
      if (project) project.paid += numeric(cell(record, required(s, "Importo Pagamenti")));
    }
    const projects = [...projectMap.values()];
    const aggregate = (key: ProjectAmountKey): number => projects.reduce((sum, project) => sum + project[key], 0);
    const now = Date.now();
    const delayed = projects.filter(project => validDate(project.expectedEnd) && Date.parse(project.expectedEnd) < now && !validDate(project.actualEnd));
    const sectors = new Map<string, WorksSectorDraft>();
    for (const project of projects) {
      const existing = sectors.get(project.sector);
      const sector = existing ?? { label: project.sector, projects: 0, funding: 0 };
      if (!existing) sectors.set(project.sector, sector);
      sector.projects += 1;
      sector.funding += project.funding;
    }
    const topProjects: WorksProject[] = [...projects]
      .sort((left, right) => Math.max(right.funding, right.realized + right.remaining) - Math.max(left.funding, left.realized + left.remaining))
      .slice(0, 8)
      .map(project => ({ ...project, progress: project.realized + project.remaining > 0 ? project.realized / (project.realized + project.remaining) : null }));
    console.log(`  Opere regione ${code}: ${projects.length} progetti collegati.`);
    const topSectors: WorksSector[] = [...sectors.values()].sort((left, right) => right.funding - left.funding).slice(0, 6);
    return {
      code,
      label: projectDataset.title.replace(/^.* - /, ""),
      projectCount: projects.length,
      funding: aggregate("funding"),
      fundingGap: aggregate("fundingGap"),
      plannedCost: aggregate("plannedCost"),
      effectiveCost: aggregate("effectiveCost"),
      realized: aggregate("realized"),
      remaining: aggregate("remaining"),
      paid: aggregate("paid"),
      completedCount: projects.filter(project => validDate(project.actualEnd)).length,
      delayedCount: delayed.length,
      topSectors,
      topProjects
    };
  });
}

// ---------------------------------------------------------------------------
// SIOPE: pagamenti dei comuni, letti dall'OData di BDAP
// ---------------------------------------------------------------------------

type ODataRecord = Readonly<Record<string, unknown>>;

interface ODataResults {
  readonly results: readonly ODataRecord[];
}

interface ODataPage {
  readonly d: ODataResults;
}

// Come i guardiani degli snapshot: si controlla la forma di primo livello, non ogni campo.
function isODataPage(value: unknown): value is ODataPage {
  if (typeof value !== "object" || value === null || !("d" in value)) return false;
  const payload = value.d;
  return typeof payload === "object" && payload !== null && "results" in payload && Array.isArray(payload.results);
}

async function fetchODataPage(url: URL, signal: AbortSignal): Promise<ODataPage> {
  const payload = await fetchJson(url, signal);
  if (!isODataPage(payload)) throw new SnapshotShapeError(url.href, "Risposta OData senza d.results.");
  return payload;
}

// I campi anagrafici finiscono nello snapshot come testo: se la fonte cambia tipo la
// sincronizzazione si ferma invece di scrivere un numero dove serve un codice.
function textField(record: ODataRecord, key: string, source: string): string {
  const value = record[key];
  if (typeof value !== "string") throw new SnapshotShapeError(source, `Campo SIOPE non testuale: ${key}.`);
  return value;
}

// Gli importi e la popolazione arrivano come numero o come stringa: entrambi valgono zero
// quando mancano, come faceva Number(valore || 0).
function numericField(record: ODataRecord, key: string): number {
  const value = record[key];
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  if (typeof value === "string") return numeric(value);
  return 0;
}

interface SiopeKeys {
  readonly provinceCode: string;
  readonly provinceShort: string;
  readonly province: string;
  readonly municipalityCode: string;
  readonly entityType: string;
  readonly entityName: string;
  readonly monthKey: string;
  readonly titleCode: string;
  readonly titleLabel: string;
  readonly population: string;
  readonly amount: string;
}

// L'OData del SIOPE non dà nomi parlanti alle colonne: si leggono dalla prima riga e si
// riconoscono per posizione. Se lo schema non ha più 17 campi la sincronizzazione si ferma.
function siopeKeys(sample: ODataRecord, dataset: CatalogDataset): SiopeKeys {
  const keys = Object.keys(sample).filter(key => key !== "row_id" && !key.startsWith("__"));
  if (keys.length !== 17) throw new SnapshotShapeError(dataset.id, `Schema SIOPE inatteso per ${dataset.title}.`);
  const at = (index: number): string => {
    const key = keys[index];
    if (key === undefined) throw new SnapshotShapeError(dataset.id, `Schema SIOPE inatteso per ${dataset.title}.`);
    return key;
  };
  return {
    provinceCode: at(0),
    provinceShort: at(1),
    province: at(2),
    municipalityCode: at(3),
    entityType: at(4),
    entityName: at(6),
    monthKey: at(9),
    titleCode: at(11),
    titleLabel: at(12),
    population: at(15),
    amount: at(16)
  };
}

interface SiopeRow {
  readonly provinceCode: string;
  readonly provinceShort: string;
  readonly province: string;
  readonly municipalityCode: string;
  readonly name: string;
  readonly titleCode: string;
  readonly titleLabel: string;
  readonly population: number;
  readonly amount: number;
}

async function fetchSiopeDecember(dataset: CatalogDataset, year: number, signal: AbortSignal): Promise<SiopeRow[]> {
  const resource = odataResource(dataset);
  const firstUrl = new URL(officialDataUrl(resource.url));
  firstUrl.searchParams.set("$top", "1");
  const first = await fetchODataPage(firstUrl, signal);
  const sample = first.d.results[0];
  if (sample === undefined) throw new SnapshotShapeError(dataset.id, `Schema SIOPE inatteso per ${dataset.title}.`);
  const keys = siopeKeys(sample, dataset);
  const results: SiopeRow[] = [];
  for (let skip = 0; ; skip += 1000) {
    const url = new URL(officialDataUrl(resource.url));
    url.searchParams.set("$filter", `${keys.monthKey} eq '${year}/12' and ${keys.entityType} eq 'CO'`);
    url.searchParams.set("$top", "1000");
    url.searchParams.set("$skip", String(skip));
    const page = await fetchODataPage(url, signal);
    results.push(
      ...page.d.results.map(record => ({
        provinceCode: textField(record, keys.provinceCode, url.href),
        provinceShort: textField(record, keys.provinceShort, url.href),
        province: textField(record, keys.province, url.href),
        municipalityCode: textField(record, keys.municipalityCode, url.href),
        name: textField(record, keys.entityName, url.href),
        titleCode: textField(record, keys.titleCode, url.href),
        titleLabel: textField(record, keys.titleLabel, url.href),
        population: numericField(record, keys.population),
        amount: numericField(record, keys.amount)
      }))
    );
    if (page.d.results.length < 1000) break;
  }
  return results;
}

function populationBand(population: number): string {
  if (population < 5_000) return "Meno di 5 mila abitanti";
  if (population < 20_000) return "5–20 mila abitanti";
  if (population < 100_000) return "20–100 mila abitanti";
  return "Oltre 100 mila abitanti";
}

interface RegionDataset {
  readonly dataset: CatalogDataset;
  readonly code: string;
}

interface TitleDraft {
  readonly code: string;
  readonly label: string;
  value: number;
}

interface MunicipalityDraft {
  readonly regionCode: string;
  readonly provinceCode: string;
  readonly province: string;
  readonly provinceShort: string;
  readonly municipalityCode: string;
  readonly name: string;
  population: number;
  total: number;
  readonly titles: Map<string, TitleDraft>;
}

// percentile si calcola dopo, quando tutti i comuni della fascia sono noti: parte da zero e
// viene riscritto per ognuno.
interface MunicipalityRow {
  readonly regionCode: string;
  readonly provinceCode: string;
  readonly province: string;
  readonly provinceShort: string;
  readonly municipalityCode: string;
  readonly name: string;
  readonly population: number;
  readonly total: number;
  readonly titles: readonly MunicipalityTitle[];
  readonly perCapita: number;
  readonly band: string;
  percentile: number;
}

async function syncTerritories(catalog: CatalogSnapshot, sources: AnalysesDataset[]): Promise<TerritoriesBlock> {
  const year = 2025;
  const datasets: RegionDataset[] = datasetsForFamily(catalog, "RND_SPE_SIO_REGXX_001")
    .filter(item => yearOf(item) === year)
    .flatMap(item => {
      const code = regionCode(item);
      return code === null ? [] : [{ dataset: item, code }];
    })
    .sort((left, right) => left.code.localeCompare(right.code));
  console.log(`SIOPE comuni ${year}: ${datasets.length} regioni…`);
  const regionalRows = await mapLimit(datasets, 3, async (item, _index, signal) => {
    sources.push(sourceRecord(item.dataset, "territories"));
    const rows = await fetchSiopeDecember(item.dataset, year, signal);
    console.log(`  SIOPE regione ${item.code}: ${rows.length} righe di dicembre.`);
    return { code: item.code, rows };
  });
  const municipalities: MunicipalityRow[] = [];
  for (const region of regionalRows) {
    const grouped = new Map<string, MunicipalityDraft>();
    for (const row of region.rows) {
      const key = `${row.provinceCode}:${row.municipalityCode}:${row.name}`;
      const existing = grouped.get(key);
      const municipality = existing ?? {
        regionCode: region.code,
        provinceCode: row.provinceCode,
        province: row.province,
        provinceShort: row.provinceShort,
        municipalityCode: row.municipalityCode,
        name: row.name,
        population: row.population,
        total: 0,
        titles: new Map<string, TitleDraft>()
      };
      if (!existing) grouped.set(key, municipality);
      municipality.population = Math.max(municipality.population, row.population);
      municipality.total += row.amount;
      const title = municipality.titles.get(row.titleCode);
      if (title) title.value += row.amount;
      else municipality.titles.set(row.titleCode, { code: row.titleCode, label: row.titleLabel, value: row.amount });
    }
    for (const municipality of grouped.values()) {
      if (municipality.population <= 0) continue;
      const total = municipality.total;
      municipalities.push({
        regionCode: municipality.regionCode,
        provinceCode: municipality.provinceCode,
        province: municipality.province,
        provinceShort: municipality.provinceShort,
        municipalityCode: municipality.municipalityCode,
        name: municipality.name,
        population: municipality.population,
        total,
        titles: [...municipality.titles.values()].sort((left, right) => right.value - left.value).slice(0, 6),
        perCapita: total / municipality.population,
        band: populationBand(municipality.population),
        percentile: 0
      });
    }
  }
  for (const band of new Set(municipalities.map(item => item.band))) {
    const peers = municipalities.filter(item => item.band === band).sort((left, right) => left.perCapita - right.perCapita);
    peers.forEach((item, index) => {
      item.percentile = peers.length > 1 ? (index / (peers.length - 1)) * 100 : 50;
    });
  }
  const regions = [...new Set(municipalities.map(item => item.regionCode))].sort();
  const requestedCodes = datasets.map(item => item.code);
  const rows: Municipality[] = municipalities.map(({ titles, ...item }) => ({ ...item, titles }));
  return {
    year,
    municipalities: rows,
    regions,
    regionLabels: Object.fromEntries(
      datasets.flatMap(item => {
        const label = item.dataset.title.split(" - ")[1];
        return label === undefined ? [] : [[item.code, label] as const];
      })
    ),
    bands: [...new Set(municipalities.map(item => item.band))],
    coverage: {
      requestedRegions: requestedCodes.length,
      includedRegions: regions.length,
      unavailableRegionCodes: requestedCodes.filter(code => !regions.includes(code))
    }
  };
}

// ---------------------------------------------------------------------------
// Sanità: conto economico nazionale, confronto regionale, farmaceutica
// ---------------------------------------------------------------------------

interface HealthRegionDraft {
  readonly code: string;
  readonly label: string;
  readonly values: Map<string, number>;
}

async function syncHealth(catalog: CatalogSnapshot, sources: AnalysesDataset[]): Promise<HealthBlock> {
  const nationalDatasets = sortedYearDatasets(catalog, "SSN_CCE_NAZ_VOCCN_001");
  const regionalDataset = sortedYearDatasets(catalog, "SSN_CCE_REG_VOCCN_001").at(-1)?.dataset;
  const pharmaDataset = datasetsForFamily(catalog, "SSN_CCE_SFC_REGVA_001").sort((a, b) => b.updated.localeCompare(a.updated))[0];
  console.log(`Sanità: ${nationalDatasets.length} esercizi e confronto regionale…`);
  const series = await mapLimit(nationalDatasets, 5, async ({ year, dataset }, _index, signal): Promise<HealthYear> => {
    sources.push(sourceRecord(dataset, "health-national"));
    const { records, columns } = table(await fetchText(csvResource(dataset).url, signal));
    const code = required(columns, "Codice Voce Contabile");
    const value = required(columns, "Importo Totale");
    const wanted = new Map(records.map(record => [cell(record, code), numeric(cell(record, value))] as const));
    const total = wanted.get("BZ9999") ?? 0;
    const personnel = wanted.get("BA2080") ?? 0;
    const services = wanted.get("BA0390") ?? 0;
    const pharmaceuticals = wanted.get("BA0030") ?? 0;
    const depreciation = wanted.get("BA2560") ?? 0;
    return { year, total, personnel, services, pharmaceuticals, depreciation, other: total - personnel - services - pharmaceuticals - depreciation };
  });
  const regional = mustDataset(regionalDataset, "SSN_CCE_REG_VOCCN_001");
  const pharmaceutical = mustDataset(pharmaDataset, "SSN_CCE_SFC_REGVA_001");
  sources.push(sourceRecord(regional, "health-regional"), sourceRecord(pharmaceutical, "health-pharma"));
  const regionalTable = table(await fetchText(csvResource(regional).url));
  const rc = regionalTable.columns;
  const regionCodeIndex = required(rc, "Codice Regione");
  const regionLabelIndex = required(rc, "Descrizione Regione");
  const voiceIndex = required(rc, "Codice Voce Contabile");
  const valueIndex = required(rc, "Importo Totale");
  const byRegion = new Map<string, HealthRegionDraft>();
  for (const record of regionalTable.records) {
    const code = cell(record, regionCodeIndex);
    const existing = byRegion.get(code);
    const region = existing ?? { code, label: cell(record, regionLabelIndex), values: new Map<string, number>() };
    if (!existing) byRegion.set(code, region);
    region.values.set(cell(record, voiceIndex), numeric(cell(record, valueIndex)));
  }
  const regions: HealthRegion[] = [...byRegion.values()]
    .map(region => {
      const total = region.values.get("BZ9999") ?? 0;
      const personnel = region.values.get("BA2080") ?? 0;
      const services = region.values.get("BA0390") ?? 0;
      const pharmaceuticals = region.values.get("BA0030") ?? 0;
      const depreciation = region.values.get("BA2560") ?? 0;
      return {
        code: region.code,
        label: region.label,
        total,
        personnel,
        services,
        pharmaceuticals,
        depreciation,
        other: total - personnel - services - pharmaceuticals - depreciation
      };
    })
    .filter(region => region.total > 0)
    .sort((left, right) => left.label.localeCompare(right.label, "it"));
  const pharmaTable = table(await fetchText(csvResource(pharmaceutical).url));
  const pc = pharmaTable.columns;
  const pharma: HealthPharma[] = pharmaTable.records.map(record => ({
    year: numeric(cell(record, required(pc, "Anno di Riferimento"))),
    regionCode: cell(record, required(pc, "Codice Regione")),
    region: cell(record, required(pc, "Descrizione Regione")),
    value: numeric(cell(record, required(pc, "Importo Totale")))
  }));
  return { series: series.filter(item => item.total > 0), regions, pharma };
}

// ---------------------------------------------------------------------------
// Pubblico impiego: occupazione, ricambio, anzianità
// ---------------------------------------------------------------------------

interface EmploymentYearDraft {
  readonly year: number;
  fullTime: number;
  women: number;
  men: number;
  partTime: number;
  flexible: number;
  hires: number;
  exits: number;
  aged55Plus: number;
  ageTotal: number;
}

async function employmentText(dataset: CatalogDataset, sources: AnalysesDataset[], signal: AbortSignal): Promise<string> {
  sources.push(sourceRecord(dataset, "employment"));
  return fetchText(csvResource(dataset).url, signal);
}

async function syncEmployment(catalog: CatalogSnapshot, sources: AnalysesDataset[]): Promise<EmploymentBlock> {
  const fullDataset = mustDataset(datasetsForFamily(catalog, "PCA_OCC_DIP_STOR_001")[0], "PCA_OCC_DIP_STOR_001");
  const partDataset = mustDataset(datasetsForFamily(catalog, "PCA_OCC_DIP_STPT_001")[0], "PCA_OCC_DIP_STPT_001");
  const flexibleDataset = mustDataset(datasetsForFamily(catalog, "PCA_LVF_DIP_STOR_001")[0], "PCA_LVF_DIP_STOR_001");
  const hiresDataset = mustDataset(datasetsForFamily(catalog, "PCA_ASS_STO_CONTR_001")[0], "PCA_ASS_STO_CONTR_001");
  const exitsDataset = mustDataset(datasetsForFamily(catalog, "PCA_CES_STO_CONTR_001")[0], "PCA_CES_STO_CONTR_001");
  const agesDataset = mustDataset(datasetsForFamily(catalog, "PCA_ANZ_DIP_STOR_001")[0], "PCA_ANZ_DIP_STOR_001");
  console.log("Pubblico impiego: occupazione, ricambio e anzianità…");
  const [fullText, partText, flexibleText, hiresText, exitsText, agesText] = await cancelOnFailure(group =>
    Promise.all([
      employmentText(fullDataset, sources, group),
      employmentText(partDataset, sources, group),
      employmentText(flexibleDataset, sources, group),
      employmentText(hiresDataset, sources, group),
      employmentText(exitsDataset, sources, group),
      employmentText(agesDataset, sources, group)
    ])
  );
  const yearly = new Map<number, EmploymentYearDraft>();
  const ensure = (year: number): EmploymentYearDraft => {
    const existing = yearly.get(year);
    if (existing) return existing;
    const created = { year, fullTime: 0, women: 0, men: 0, partTime: 0, flexible: 0, hires: 0, exits: 0, aged55Plus: 0, ageTotal: 0 };
    yearly.set(year, created);
    return created;
  };
  const full = table(fullText);
  const latestContracts = new Map<string, number>();
  for (const record of full.records) {
    const year = numeric(cell(record, required(full.columns, "Anno Rilevazione")));
    const row = ensure(year);
    row.women += numeric(cell(record, required(full.columns, "Numero Dipendenti Donne Tempo Pieno")));
    row.men += numeric(cell(record, required(full.columns, "Numero Dipendenti Uomini Tempo Pieno")));
    row.fullTime += numeric(cell(record, required(full.columns, "Numero Dipendenti Tempo Pieno")));
    const contract = cell(record, required(full.columns, "Descrizione Contratto Lavoro"));
    const key = `${year}:${contract}`;
    latestContracts.set(key, (latestContracts.get(key) ?? 0) + numeric(cell(record, required(full.columns, "Numero Dipendenti Tempo Pieno"))));
  }
  const part = table(partText);
  for (const record of part.records)
    ensure(numeric(cell(record, required(part.columns, "Anno Rilevazione")))).partTime += numeric(
      cell(record, required(part.columns, "Numero Dipendenti Part Time"))
    );
  const flexible = table(flexibleText);
  const flexibleFields = [
    "Numero Dipendenti Tempo Determinato",
    "Numero Dipendenti Formazione Lavoro",
    "Numero Dipendenti Contratto Interinale",
    "Numero Dipendenti Contratto Socialmete Utile"
  ];
  for (const record of flexible.records)
    ensure(numeric(cell(record, required(flexible.columns, "Anno Rilevazione")))).flexible += flexibleFields.reduce(
      (sum, name) => sum + numeric(cell(record, required(flexible.columns, name))),
      0
    );
  for (const [source, key, womenField, menField] of [
    [table(hiresText), "hires", "Numero Dipendenti Donne Assunte", "Numero Dipendenti Uomini Assunti"],
    [table(exitsText), "exits", "Numero Dipendenti Donne Cessate", "Numero Dipendenti Uomini Cessati"]
  ] as const) {
    for (const record of source.records)
      ensure(numeric(cell(record, required(source.columns, "Anno Rilevazione"))))[key] +=
        numeric(cell(record, required(source.columns, womenField))) + numeric(cell(record, required(source.columns, menField)));
  }
  const ages = table(agesText);
  for (const record of ages.records) {
    const row = ensure(numeric(cell(record, required(ages.columns, "Anno Rilevazione"))));
    const count = numeric(cell(record, required(ages.columns, "Donne"))) + numeric(cell(record, required(ages.columns, "Uomini")));
    row.ageTotal += count;
    const label = cell(record, required(ages.columns, "Fascia di Eta'"));
    if (/55|60|65|oltre/i.test(label)) row.aged55Plus += count;
  }
  const series = [...yearly.values()].sort((left, right) => left.year - right.year);
  const latest = series.at(-1);
  if (latest === undefined) throw new SnapshotShapeError("PCA_OCC_DIP_STOR_001", "Nessun anno di rilevazione nel pubblico impiego.");
  const latestYear = latest.year;
  const contracts: EmploymentContract[] = [...latestContracts.entries()]
    .filter(([key]) => key.startsWith(`${latestYear}:`))
    .map(([key, value]) => ({ label: key.slice(String(latestYear).length + 1), value }))
    .sort((left, right) => right.value - left.value)
    .slice(0, 8);
  return { series, contracts };
}

// ---------------------------------------------------------------------------
// Fondi europei accreditati, per trimestre
// ---------------------------------------------------------------------------

function quarterNumber(roman: string): number | null {
  switch (roman) {
    case "I":
      return 1;
    case "II":
      return 2;
    case "III":
      return 3;
    case "IV":
      return 4;
    default:
      return null;
  }
}

interface QuarterDataset {
  readonly dataset: CatalogDataset;
  readonly year: number;
  readonly quarter: number;
}

async function syncEuropeanFunds(catalog: CatalogSnapshot, sources: AnalysesDataset[]): Promise<EuropeanFundsBlock> {
  const datasets: QuarterDataset[] = datasetsForFamily(catalog, "UEU_ENT_TXX_QUIET_001")
    .flatMap(dataset => {
      const match = /(20\d{2})\/(I{1,3}|IV) Trim/.exec(dataset.title);
      if (!match) return [];
      const quarter = quarterNumber(match[2] ?? "");
      return quarter === null ? [] : [{ dataset, year: Number(match[1]), quarter }];
    })
    .sort((left, right) => left.year - right.year || left.quarter - right.quarter);
  console.log(`Fondi UE: ${datasets.length} trimestri…`);
  const quarters = await mapLimit(datasets, 6, async (item, _index, signal): Promise<EuropeanFundsQuarter> => {
    sources.push(sourceRecord(item.dataset, "eu-funds"));
    const { records, columns } = table(await fetchText(csvResource(item.dataset).url, signal));
    const valueIndex = required(columns, "Importo Accreditato UE");
    const sourceIndex = required(columns, "Descr Estesa Fonte Finanziaria");
    const sourceTotals = new Map<string, number>();
    let total = 0;
    for (const record of records) {
      const value = numeric(cell(record, valueIndex));
      total += value;
      const label = cell(record, sourceIndex) || "Non classificato";
      sourceTotals.set(label, (sourceTotals.get(label) ?? 0) + value);
    }
    const fundSources: EuropeanFundsSource[] = [...sourceTotals.entries()]
      .map(([label, value]) => ({ label, value }))
      .sort((left, right) => right.value - left.value);
    return { year: item.year, quarter: item.quarter, total, sources: fundSources };
  });
  const years = [...new Set(quarters.map(item => item.year))].map(year => ({
    year,
    total: quarters.filter(item => item.year === year).reduce((sum, item) => sum + item.total, 0),
    quarters: quarters.filter(item => item.year === year)
  }));
  return { years };
}

// ---------------------------------------------------------------------------
// Snapshot
// ---------------------------------------------------------------------------

function deduplicateSources(sources: readonly AnalysesDataset[]): AnalysesDataset[] {
  const seen = new Set<string>();
  return sources.filter(source => {
    const key = `${source.role}:${source.resourceUrl}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function readCatalog(path: string): Promise<CatalogSnapshot> {
  const payload: unknown = JSON.parse(await readFile(path, "utf8"));
  if (!isCatalogSnapshot(payload)) throw new SnapshotShapeError(path, "Catalogo BDAP fuori forma.");
  return payload;
}

// Le pubblicazioni che /previsto-e-speso cita: le stesse due che legge (rendiconto delle spese e
// delle entrate).
const EXECUTION_ROLES: readonly string[] = ["budget-execution", "revenue-collection"];

// execution.json: la parte di analyses.json che legge /previsto-e-speso, così la pagina scarica il
// rendiconto voce per voce e non i 4,4 MB delle altre analisi. Stessi valori, nessun calcolo: un
// test controlla che il file pubblicato sia proprio questo ritaglio di analyses.json.
export function buildExecutionSnapshot(analyses: ExecutionSnapshot): ExecutionSnapshot {
  return {
    source: {
      name: analyses.source.name,
      retrievedAt: analyses.source.retrievedAt,
      datasets: analyses.source.datasets.filter(dataset => EXECUTION_ROLES.includes(dataset.role))
    },
    budgetExecution: analyses.budgetExecution,
    revenueCollection: analyses.revenueCollection
  };
}

export interface SyncAnalysesOptions {
  readonly catalogPath?: string;
  readonly output?: string;
  // Il ritaglio per /previsto-e-speso; di norma accanto ad analyses.json.
  readonly executionOutput?: string;
}

export async function syncAnalyses({
  catalogPath = DEFAULT_CATALOG,
  output = DEFAULT_OUTPUT,
  executionOutput = resolve(dirname(output), "execution.json")
}: SyncAnalysesOptions = {}): Promise<AnalysesSnapshot> {
  const catalog = await readCatalog(catalogPath);
  const sources: AnalysesDataset[] = [];
  const budgetCollection = await syncBudgetAndCollection(catalog, sources);
  const monthly = await syncMonthly(catalog, sources);
  const health = await syncHealth(catalog, sources);
  const employment = await syncEmployment(catalog, sources);
  const europeanFunds = await syncEuropeanFunds(catalog, sources);
  const works = await syncWorks(catalog, sources);
  const territories = await syncTerritories(catalog, sources);
  const snapshot: AnalysesSnapshot = {
    source: {
      name: "BDAP Open Data · Ragioneria Generale dello Stato",
      retrievedAt: new Date().toISOString(),
      datasets: deduplicateSources(sources),
      governments: GOVERNMENT_SOURCES
    },
    budgetExecution: budgetCollection.map(item => ({ year: item.year, ...item.spending })),
    revenueCollection: budgetCollection.map(item => ({ year: item.year, ...item.collection })),
    monthly,
    works,
    territories,
    health,
    employment,
    europeanFunds,
    governments: GOVERNMENTS
  };
  await mkdir(dirname(output), { recursive: true });
  const temporary = `${output}.tmp`;
  await writeFile(temporary, `${JSON.stringify(snapshot, null, 2)}\n`);
  await rename(temporary, output);
  console.log(`Snapshot analisi scritto in ${output}.`);
  // Stessa scrittura atomica per il ritaglio: compatto, perché lo scarica il telefono.
  const executionTemporary = `${executionOutput}.tmp`;
  await writeFile(executionTemporary, `${JSON.stringify(buildExecutionSnapshot(snapshot))}\n`);
  await rename(executionTemporary, executionOutput);
  console.log(`Ritaglio per /previsto-e-speso scritto in ${executionOutput}.`);
  return snapshot;
}

const entryPoint = process.argv[1];
const isDirectRun = entryPoint !== undefined && import.meta.url === pathToFileURL(resolve(entryPoint)).href;
if (isDirectRun) syncAnalyses().catch(exitOnFailure);
