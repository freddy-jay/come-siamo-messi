// Costruisce public/data/state-account.json a partire dal catalogo BDAP già scaricato:
// scarica i CSV ufficiali del conto dello Stato, li normalizza, verifica le identità
// contabili e riscrive lo snapshot con la solita scrittura atomica (file temporaneo poi
// rinominato). Ogni indirizzo passa da officialUrl(): fuori da rgs.mef.gov.it non si scarica
// nulla.
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type {
  AccountAmounts,
  AccountDetailItem,
  AccountDetails,
  AccountMeasureInfo,
  CatalogSnapshot,
  StateAccountDataset,
  StateAccountRow,
  StateAccountSnapshot
} from "../src/site/types.ts";
import { isCatalogSnapshot } from "../src/site/types.ts";
import { OfficialHostError, ScriptError, SnapshotShapeError } from "./errors.ts";
// Il download da BDAP (tentativi, corpi d'errore con stato 200) sta in scripts/bdap-fetch.ts.
import { exitOnFailure, fetchBdapCsv } from "./bdap-fetch.ts";

const OFFICIAL_HOST = /(^|\.)rgs\.mef\.gov\.it$/i;
// I sei CSV del conto sono piccoli (il catalogo dichiara da 8 KB a 1,9 MB): un tentativo che non
// risponde entro 30 s è un tentativo appeso.
const DUMP_FETCH = { timeoutMs: 30_000 } as const;
const DEFAULT_OUTPUT = resolve(dirname(fileURLToPath(import.meta.url)), "../public/data/state-account.json");
const DEFAULT_CATALOG = resolve(dirname(fileURLToPath(import.meta.url)), "../public/data/catalog.json");

export const SOURCE_CODES = {
  actual: "RND_SAL_CRU_ESERC_001",
  budget: "LBF_SAL_CRU_ESERC_001",
  spendingDetail: "RND_SPE_CRU_TIMAC_001",
  revenueDetail: "RND_ENT_CRU_TITCA_001",
  spendingDeep: "RND_SPE_CRU_MPMAC_001",
  revenueDeep: "RND_ENT_CRU_TNTPR_001"
} as const;

// I nomi di colonna con cui BDAP pubblica ogni grandezza: il primo è quello del dump CSV,
// il secondo quello dell'intestazione leggibile. L'ordine delle chiavi è quello in cui i
// campi vengono cercati e convertiti, quindi decide quale errore si legge per primo.
const FIELD_ALIASES = {
  year: ["ANNO", "Esercizio Finanziario"],
  publicSaving: ["RISPARMIO_PUBBLICO", "Risparmio Pubblico"],
  netBalance: ["SALDO_NETTO", "Saldo Netto da Finanziare"],
  netBorrowing: ["INDEBITAMENTO_NETTO", "Indebitamento Netto"],
  marketBorrowing: ["RICORSO_MERCATO", "Ricorso al Mercato"],
  primaryBalance: ["AVANZO_PRIMARIO", "Avanzo Primario"],
  currentSpending: ["SPESE_CORRENTI", "Spese Correnti"],
  interestSpending: ["SPESE_INTERESSI", "Spese per Interessi"],
  capitalSpending: ["SPESE_CONTO_CAPITALE", "Spese in Conto Capitale"],
  financialAssetPurchases: ["SPESE_ACQ_ATT_FINE", "Spese Acquis, Attività Finanz,"],
  loanRepayments: ["SPESE_RIMBORSO_PRESTITI", "Spese per Rimborso Prestiti"],
  totalSpending: ["SPESE_COMPLESSIVE", "Spese Complessive [2 digits]"],
  finalSpending: ["SPESE_FINALI", "Spese Finali"],
  finalSpendingNetFinancialAssets: ["SPESE_FIN_NETTO_ATT_FIN", "Spese Finali netto Att. Fin."],
  taxRevenue: ["ENTRATE_TRIBUTARIE", "Entrate Tributarie"],
  nonTaxRevenue: ["ENTRATE_EXTRA_TRIBUTARIE", "Entrate Extra-Tributarie"],
  assetSaleRevenue: ["ENTR_ALIEN_PATR_RISCOS", "Entrate Alien Patr e Riscos"],
  creditCollections: ["RISCOSSIONE_CREDITI", "Riscossione Crediti"],
  borrowingRevenue: ["ENTR_ACCENSIONE_PRESTITI", "Entrate Accensione Prestiti"],
  finalRevenue: ["ENTRATE_FINALI", "Entrate Finali"],
  finalRevenueNetCreditCollections: ["ENTR_FIN_NETTO_RISCO_CRED", "Entrate Fin netto Riscos Cred"],
  currentRevenue: ["ENTRATE_CORRENTI", "Entrate Correnti"]
} as const;

// Le grandezze di una riga del conto: le chiavi sono quelle di FIELD_ALIASES, niente di più.
export type AccountFieldKey = keyof typeof FIELD_ALIASES;

// Una riga normalizzata del CSV dei saldi. interestSpending viene riscritto quando la cella
// di riepilogo non riconcilia (vedi normalizeRows), quindi la riga non è di sola lettura.
export type NormalizedAccountRow = Record<AccountFieldKey, number>;

// La posizione di ogni colonna nell'intestazione del CSV dei saldi.
type ColumnIndexes = Record<AccountFieldKey, number>;

// Le quattro voci di primo livello del conto: entrate tributarie, altre entrate, spesa
// corrente, spesa in conto capitale.
type DetailKey = keyof AccountDetails;

const DETAIL_KEYS = ["taxRevenue", "otherRevenue", "currentSpending", "capitalSpending"] as const;

// I due file di dettaglio hanno colonne diverse ma la stessa struttura.
type BreakdownKind = "spending" | "revenue";

// Il dataset BDAP scelto per un ruolo, prima che buildSnapshot gli aggiunga il ruolo stesso.
type AccountDatasetSource = Omit<StateAccountDataset, "role">;

// Una riga del file di dettaglio di primo livello.
interface BreakdownRow {
  readonly year: number;
  readonly titleCode: string;
  readonly code: string;
  readonly label: string;
  readonly value: number;
}

// Una riga del secondo livello: gli importi delle righe con la stessa identità si sommano,
// quindi value è mutabile.
interface DeepBreakdownRow {
  readonly year: number;
  readonly parentCode: string;
  readonly code: string;
  readonly label: string;
  // Null conserva una CP non pubblicata: anche una sola riga assente rende incompleto il padre.
  value: number | null;
}

// L'identità di una voce di secondo livello: a quale voce padre appartiene, con quale
// codice e con quale etichetta viene pubblicata.
interface DetailIdentity {
  readonly parentCode: string;
  readonly code: string;
  readonly label: string;
}

// La posizione delle colonne nei file di secondo livello.
interface DeepColumnIndexes {
  readonly year: number;
  readonly parentCode: number;
  readonly code: number;
  readonly label: number;
  readonly value: number;
}

export const MEASURES: readonly AccountMeasureInfo[] = [
  {
    id: "finalRevenue",
    label: { it: "Entrate finali", en: "Final revenue" },
    description: {
      it: "Entrate tributarie, extra-tributarie e da alienazioni; non include i prestiti accesi. Previsione definitiva di competenza del rendiconto, non l’incassato.",
      en: "Tax, non-tax and asset-sale revenue; new borrowing is excluded. Final accruals forecast from the final accounts, not the amount collected."
    }
  },
  {
    id: "finalSpending",
    label: { it: "Spese finali", en: "Final expenditure" },
    description: {
      it: "Spesa corrente e in conto capitale; non include il rimborso dei prestiti. Previsione definitiva di competenza del rendiconto, cioè la spesa autorizzata, non il pagato.",
      en: "Current and capital expenditure; loan repayments are excluded. Final accruals forecast from the final accounts, that is authorised spending, not payments."
    }
  },
  {
    id: "netBalance",
    label: { it: "Saldo netto", en: "Net balance" },
    description: {
      it: "Entrate finali meno spese finali. Un valore negativo indica fabbisogno da finanziare. Calcolato sulle previsioni definitive.",
      en: "Final revenue minus final expenditure. A negative value is a financing requirement. Calculated on the final forecasts."
    }
  },
  {
    id: "primaryBalance",
    label: { it: "Saldo primario", en: "Primary balance" },
    description: {
      it: "Risultato primario pubblicato dal MEF, prima dell’effetto degli oneri finanziari.",
      en: "The primary result published by the MEF, before the effect of financing costs."
    }
  },
  {
    id: "publicSaving",
    label: { it: "Risparmio pubblico", en: "Public saving" },
    description: {
      it: "Entrate correnti meno spese correnti: mostra se la gestione ordinaria si finanzia da sé.",
      en: "Current revenue minus current expenditure, showing whether ordinary operations fund themselves."
    }
  }
] as const;

export function parseDelimited(text: string, delimiter = ";"): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text.charAt(index);
    if (quoted) {
      if (character === '"' && text.charAt(index + 1) === '"') {
        field += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        field += character;
      }
    } else if (character === '"') {
      quoted = true;
    } else if (character === delimiter) {
      row.push(field.trim());
      field = "";
    } else if (character === "\n") {
      row.push(field.replace(/\r$/, "").trim());
      if (row.some(value => value !== "")) rows.push(row);
      row = [];
      field = "";
    } else {
      field += character;
    }
  }
  row.push(field.replace(/\r$/, "").trim());
  if (row.some(value => value !== "")) rows.push(row);
  return rows;
}

function officialUrl(value: string): string {
  const url = new URL(value);
  if (!OFFICIAL_HOST.test(url.hostname)) throw new OfficialHostError(value, `Fonte non ufficiale rifiutata: ${value}`);
  url.protocol = "https:";
  return url.href;
}

function datasetForCode(catalog: CatalogSnapshot, code: string): AccountDatasetSource {
  const dataset = catalog.datasets.find(item => item.code === code);
  if (!dataset) throw new ScriptError(`Dataset ${code} non trovato nel catalogo locale.`);
  const resource = dataset.resources.find(item => item.kind === "Dati" && item.format === "CSV");
  if (!resource) throw new ScriptError(`Risorsa CSV non trovata per ${code}.`);
  return {
    code,
    title: dataset.title,
    updated: dataset.updated,
    apiUrl: officialUrl(dataset.apiUrl),
    resourceUrl: officialUrl(resource.url)
  };
}

// La colonna di una grandezza, cercata con gli alias di FIELD_ALIASES.
function columnFor(headers: readonly string[], key: AccountFieldKey): number {
  const aliases: readonly string[] = FIELD_ALIASES[key];
  const index = headers.findIndex(header => aliases.some(alias => alias === header));
  if (index < 0) throw new ScriptError(`Colonna mancante per ${key}: ${aliases.join(" / ")}`);
  return index;
}

// Le colonne sono elencate una per una, nell'ordine di FIELD_ALIASES: così il tipo sa che
// ci sono tutte e la prima colonna mancante segnalata resta la stessa di prima.
function columnIndexes(headers: readonly string[]): ColumnIndexes {
  return {
    year: columnFor(headers, "year"),
    publicSaving: columnFor(headers, "publicSaving"),
    netBalance: columnFor(headers, "netBalance"),
    netBorrowing: columnFor(headers, "netBorrowing"),
    marketBorrowing: columnFor(headers, "marketBorrowing"),
    primaryBalance: columnFor(headers, "primaryBalance"),
    currentSpending: columnFor(headers, "currentSpending"),
    interestSpending: columnFor(headers, "interestSpending"),
    capitalSpending: columnFor(headers, "capitalSpending"),
    financialAssetPurchases: columnFor(headers, "financialAssetPurchases"),
    loanRepayments: columnFor(headers, "loanRepayments"),
    totalSpending: columnFor(headers, "totalSpending"),
    finalSpending: columnFor(headers, "finalSpending"),
    finalSpendingNetFinancialAssets: columnFor(headers, "finalSpendingNetFinancialAssets"),
    taxRevenue: columnFor(headers, "taxRevenue"),
    nonTaxRevenue: columnFor(headers, "nonTaxRevenue"),
    assetSaleRevenue: columnFor(headers, "assetSaleRevenue"),
    creditCollections: columnFor(headers, "creditCollections"),
    borrowingRevenue: columnFor(headers, "borrowingRevenue"),
    finalRevenue: columnFor(headers, "finalRevenue"),
    finalRevenueNetCreditCollections: columnFor(headers, "finalRevenueNetCreditCollections"),
    currentRevenue: columnFor(headers, "currentRevenue")
  };
}

// Una cella vuota non è uno zero: Number("") vale 0, e una cella mancante diventerebbe 0 € di
// spese autorizzate nello snapshot. Vuota o assente, la riga si ferma come un valore non numerico.
function numberFrom(value: string | undefined, field: string, year: number | string): number {
  if (value === undefined || value.trim() === "") throw new ScriptError(`Valore non numerico in ${field}, anno ${year}: cella vuota`);
  const number = Number(value);
  if (!Number.isFinite(number)) throw new ScriptError(`Valore non numerico in ${field}, anno ${year}: ${value}`);
  return number;
}

// Una cella di testo della riga: il CSV BDAP è rettangolare, ma il tipo non lo sa.
function cell(record: readonly string[], index: number, what: string): string {
  const value = record[index];
  if (value === undefined) throw new ScriptError(`Cella mancante per ${what} alla colonna ${index}.`);
  return value;
}

// La riga che il tipo non può garantire esistere (serie già contate a monte).
function requireRow<T>(row: T | undefined, what: string): T {
  if (row === undefined) throw new ScriptError(`Riga mancante: ${what}.`);
  return row;
}

function closeEnough(left: number, right: number): boolean {
  return Math.abs(left - right) <= Math.max(1, Math.abs(left) * 1e-10);
}

export function normalizeRows(text: string): NormalizedAccountRow[] {
  const [headers, ...records] = parseDelimited(text.replace(/^\uFEFF/, ""));
  if (!headers || records.length === 0) throw new ScriptError("Il CSV non contiene righe dati.");
  const columns = columnIndexes(headers);
  const normalized = records.map(record => {
    const year = numberFrom(record[columns.year], "year", "sconosciuto");
    const result: NormalizedAccountRow = {
      year,
      publicSaving: numberFrom(record[columns.publicSaving], "publicSaving", year),
      netBalance: numberFrom(record[columns.netBalance], "netBalance", year),
      netBorrowing: numberFrom(record[columns.netBorrowing], "netBorrowing", year),
      marketBorrowing: numberFrom(record[columns.marketBorrowing], "marketBorrowing", year),
      primaryBalance: numberFrom(record[columns.primaryBalance], "primaryBalance", year),
      currentSpending: numberFrom(record[columns.currentSpending], "currentSpending", year),
      interestSpending: numberFrom(record[columns.interestSpending], "interestSpending", year),
      capitalSpending: numberFrom(record[columns.capitalSpending], "capitalSpending", year),
      financialAssetPurchases: numberFrom(record[columns.financialAssetPurchases], "financialAssetPurchases", year),
      loanRepayments: numberFrom(record[columns.loanRepayments], "loanRepayments", year),
      totalSpending: numberFrom(record[columns.totalSpending], "totalSpending", year),
      finalSpending: numberFrom(record[columns.finalSpending], "finalSpending", year),
      finalSpendingNetFinancialAssets: numberFrom(record[columns.finalSpendingNetFinancialAssets], "finalSpendingNetFinancialAssets", year),
      taxRevenue: numberFrom(record[columns.taxRevenue], "taxRevenue", year),
      nonTaxRevenue: numberFrom(record[columns.nonTaxRevenue], "nonTaxRevenue", year),
      assetSaleRevenue: numberFrom(record[columns.assetSaleRevenue], "assetSaleRevenue", year),
      creditCollections: numberFrom(record[columns.creditCollections], "creditCollections", year),
      borrowingRevenue: numberFrom(record[columns.borrowingRevenue], "borrowingRevenue", year),
      finalRevenue: numberFrom(record[columns.finalRevenue], "finalRevenue", year),
      finalRevenueNetCreditCollections: numberFrom(record[columns.finalRevenueNetCreditCollections], "finalRevenueNetCreditCollections", year),
      currentRevenue: numberFrom(record[columns.currentRevenue], "currentRevenue", year)
    };

    if (!closeEnough(result.netBalance, result.finalRevenue - result.finalSpending)) {
      throw new ScriptError(`Identità del saldo netto non rispettata per il ${year}.`);
    }
    if (!closeEnough(result.publicSaving, result.currentRevenue - result.currentSpending)) {
      throw new ScriptError(`Identità del risparmio pubblico non rispettata per il ${year}.`);
    }
    if (!closeEnough(result.finalSpending, result.currentSpending + result.capitalSpending)) {
      throw new ScriptError(`Composizione delle spese finali non rispettata per il ${year}.`);
    }
    if (!closeEnough(result.finalRevenue, result.taxRevenue + result.nonTaxRevenue + result.assetSaleRevenue)) {
      throw new ScriptError(`Composizione delle entrate finali non rispettata per il ${year}.`);
    }
    if (!closeEnough(result.primaryBalance, result.netBalance + result.interestSpending)) {
      // La cella "Spese per Interessi" del riepilogo MEF occasionalmente non riconcilia con
      // saldo netto/primario (osservato: consuntivo 2023, previsione 2023 e 2024). In questi
      // casi il valore ricavato dai due saldi coincide esattamente con la categoria "Interessi
      // passivi" pubblicata separatamente nel rendiconto/bilancio per lo stesso anno, quindi
      // trattiamo la cella di riepilogo come quella errata.
      result.interestSpending = result.primaryBalance - result.netBalance;
    }
    return result;
  });

  normalized.sort((left, right) => left.year - right.year);
  if (new Set(normalized.map(row => row.year)).size !== normalized.length) throw new ScriptError("La serie contiene anni duplicati.");
  return normalized;
}

function requiredColumn(headers: readonly string[], name: string): number {
  const index = headers.indexOf(name);
  if (index < 0) throw new ScriptError(`Colonna mancante: ${name}`);
  return index;
}

function friendlyLabel(value: string): string {
  const label = value.replace(/^CATEGORIA\s+[IVXLCDM]+\s*-\s*/i, "").trim();
  if (label !== label.toLocaleUpperCase("it")) return label;
  const lower = label.toLocaleLowerCase("it");
  return lower.replace(/^./, character => character.toLocaleUpperCase("it"));
}

function revenueDetailIdentity(rawCode: string, rawLabel: string): DetailIdentity {
  const normalized = rawLabel
    .toLocaleLowerCase("it")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  const rules: readonly (readonly [string, string, string, RegExp])[] = [
    ["1", "irpef", "Imposta sul reddito delle persone fisiche", /imposta sui redditi$|imposta sul reddito delle persone fisiche/],
    ["1", "ires", "Imposta sul reddito delle società", /imposta sul reddito delle societa/],
    ["1", "sostitutive-redditi", "Imposte sostitutive sui redditi", /^sostitutive$|imposte sostitutive di imposte sui redditi/],
    ["1", "altre-redditi", "Altre imposte su patrimonio e reddito", /altre imposte dirette|altre tasse e imposte sul patrimonio e sul reddito/],
    ["1", "condoni-redditi", "Condoni e sanatorie sui redditi", /condoni dirette|condoni e sanatorie.*patrimonio e sul reddito/],
    ["2", "iva", "Imposta sul valore aggiunto", /valore aggiunto/],
    ["2", "registro-bollo", "Registro e bollo", /registro.*bollo/],
    ["2", "altre-affari", "Altre imposte sugli affari", /altre imposte indirette|altre tasse e imposte sugli affari/],
    ["2", "condoni-affari", "Condoni e sanatorie sugli affari", /condoni indirette|condoni e sanatorie.*affari/],
    ["3", "accise-energia", "Accise su energia e oli minerali", /oli minerali|prodotti energetici/],
    ["3", "altre-accise", "Altre imposte su produzione e consumi", /accisa.*altri prodotti|altre tasse e imposte sulla produzione e sui consumi/],
    ["4", "monopoli", "Monopoli", /monopol/],
    ["5", "giochi", "Giochi e lotterie", /lotto|lotterie|gioch/]
  ];
  const match = rules.find(([, , , expression]) => expression.test(normalized));
  if (match) return { parentCode: match[0], code: match[1], label: match[2] };
  const parentCode = rawCode.length > 1 ? rawCode.slice(0, -1) : "";
  const slug = normalized.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return { parentCode, code: `${parentCode}:${slug}`, label: friendlyLabel(rawLabel) };
}

export function normalizeBreakdownRows(text: string, kind: BreakdownKind): BreakdownRow[] {
  const [headers, ...records] = parseDelimited(text.replace(/^\uFEFF/, ""));
  if (!headers || records.length === 0) throw new ScriptError(`Il CSV di dettaglio ${kind} non contiene righe dati.`);
  const config =
    kind === "spending"
      ? {
          year: "Esercizio Finanziario",
          titleCode: "Codice Titolo",
          itemCode: "Codice Macroaggregato",
          label: "Macroaggregato",
          value: "Previsioni Definitive CP"
        }
      : {
          year: "Esercizio Finanziario",
          titleCode: "Codice Titolo",
          itemCode: "Codice Categoria",
          label: "Categoria",
          value: "Previsioni Definitive CP A1"
        };
  const columns = {
    year: requiredColumn(headers, config.year),
    titleCode: requiredColumn(headers, config.titleCode),
    itemCode: requiredColumn(headers, config.itemCode),
    label: requiredColumn(headers, config.label),
    value: requiredColumn(headers, config.value)
  };
  return records.map(record => {
    const year = numberFrom(record[columns.year], "year", "sconosciuto");
    return {
      year,
      titleCode: cell(record, columns.titleCode, config.titleCode),
      code: cell(record, columns.itemCode, config.itemCode),
      label: friendlyLabel(cell(record, columns.label, config.label)),
      value: numberFrom(record[columns.value], config.value, year)
    };
  });
}

export function normalizeDeepBreakdownRows(text: string, kind: BreakdownKind): DeepBreakdownRow[] {
  const [headers, ...records] = parseDelimited(text.replace(/^\uFEFF/, ""));
  if (!headers || records.length === 0) throw new ScriptError(`Il CSV di secondo livello ${kind} non contiene righe dati.`);
  const spending = kind === "spending";
  const columns: DeepColumnIndexes = spending
    ? {
        year: requiredColumn(headers, "Esercizio Finanziario"),
        parentCode: requiredColumn(headers, "Codice Macroaggregato"),
        code: requiredColumn(headers, "Codice Missione"),
        label: requiredColumn(headers, "Missione"),
        value: requiredColumn(headers, "Previsioni Definitive CP")
      }
    : {
        year: requiredColumn(headers, "Esercizio Finanziario"),
        parentCode: requiredColumn(headers, "Codice Tipologia"),
        code: requiredColumn(headers, "Codice Tipologia"),
        label: requiredColumn(headers, "Tipologia"),
        value: requiredColumn(headers, "Previsioni Definitive CP A1")
      };
  const grouped = new Map<string, DeepBreakdownRow>();
  for (const record of records) {
    const year = numberFrom(record[columns.year], "year", "sconosciuto");
    const rawCode = cell(record, columns.code, "codice di secondo livello");
    const rawLabel = cell(record, columns.label, "etichetta di secondo livello");
    const identity = spending
      ? { parentCode: cell(record, columns.parentCode, "codice della voce padre"), code: rawCode, label: friendlyLabel(rawLabel) }
      : revenueDetailIdentity(rawCode, rawLabel);
    const { parentCode, code, label } = identity;
    // BDAP pubblica CP vuote anche quando la cassa CS è valorizzata (2015): non sono zero.
    // Solo la cella presente ma vuota è un dato assente; una riga troncata o testo invalido resta errore.
    const rawValue = record[columns.value];
    const value = rawValue?.trim() === "" ? null : numberFrom(rawValue, "previsioni definitive", year);
    const key = `${year}\u0000${parentCode}\u0000${code}`;
    const existing = grouped.get(key);
    if (existing) existing.value = existing.value === null || value === null ? null : existing.value + value;
    else grouped.set(key, { year, parentCode, code, label, value });
  }
  return [...grouped.values()];
}

// Le sole grandezze che finiscono nello snapshot pubblicato, nell'ordine in cui il JSON le
// scrive.
function pickPublicMeasures(row: NormalizedAccountRow): AccountAmounts {
  return {
    finalRevenue: row.finalRevenue,
    finalSpending: row.finalSpending,
    netBalance: row.netBalance,
    primaryBalance: row.primaryBalance,
    publicSaving: row.publicSaving,
    currentSpending: row.currentSpending,
    interestSpending: row.interestSpending,
    capitalSpending: row.capitalSpending,
    taxRevenue: row.taxRevenue,
    nonTaxRevenue: row.nonTaxRevenue,
    assetSaleRevenue: row.assetSaleRevenue
  };
}

function breakdown(rows: readonly BreakdownRow[], year: number, titleCodes: readonly string[]): AccountDetailItem[] {
  const allowed = new Set(titleCodes);
  return rows
    .filter(row => row.year === year && allowed.has(row.titleCode))
    .map(({ code, label, value }) => ({ code, label, value }))
    .sort((left, right) => right.value - left.value || left.label.localeCompare(right.label, "it"));
}

function breakdownTotal(items: readonly AccountDetailItem[]): number {
  return items.reduce((total, item) => total + item.value, 0);
}

function deepBreakdown(rows: readonly DeepBreakdownRow[], year: number, parentCode: string): AccountDetailItem[] {
  return rows
    .filter(row => row.year === year && row.parentCode === parentCode && row.value !== 0)
    .flatMap(({ code, label, value }) => (value === null ? [] : [{ code, label, value }]))
    .sort((left, right) => right.value - left.value || left.label.localeCompare(right.label, "it"));
}

export interface BuildSnapshotOptions {
  readonly actualRows: readonly NormalizedAccountRow[];
  readonly budgetRows: readonly NormalizedAccountRow[];
  readonly spendingRows: readonly BreakdownRow[];
  readonly revenueRows: readonly BreakdownRow[];
  readonly spendingDeepRows: readonly DeepBreakdownRow[];
  readonly revenueDeepRows: readonly DeepBreakdownRow[];
  readonly actualSource: AccountDatasetSource;
  readonly budgetSource: AccountDatasetSource;
  readonly spendingSource: AccountDatasetSource;
  readonly revenueSource: AccountDatasetSource;
  readonly spendingDeepSource: AccountDatasetSource;
  readonly revenueDeepSource: AccountDatasetSource;
  readonly retrievedAt?: string;
}

export function buildSnapshot({
  actualRows,
  budgetRows,
  spendingRows,
  revenueRows,
  spendingDeepRows,
  revenueDeepRows,
  actualSource,
  budgetSource,
  spendingSource,
  revenueSource,
  spendingDeepSource,
  revenueDeepSource,
  retrievedAt = new Date().toISOString()
}: BuildSnapshotOptions): StateAccountSnapshot {
  if (actualRows.length < 2) throw new ScriptError("Servono almeno due anni di rendiconto per mostrare un andamento.");
  const budgetByYear = new Map(budgetRows.map((row): [number, NormalizedAccountRow] => [row.year, row]));
  const series = actualRows.map((actual): StateAccountRow => {
    const details: Record<DetailKey, AccountDetailItem[]> = {
      taxRevenue: breakdown(revenueRows, actual.year, ["1"]),
      otherRevenue: breakdown(revenueRows, actual.year, ["2", "3"]),
      currentSpending: breakdown(spendingRows, actual.year, ["1"]),
      capitalSpending: breakdown(spendingRows, actual.year, ["2"])
    };
    const expected: Record<DetailKey, number> = {
      taxRevenue: actual.taxRevenue,
      otherRevenue: actual.nonTaxRevenue + actual.assetSaleRevenue,
      currentSpending: actual.currentSpending,
      capitalSpending: actual.capitalSpending
    };
    for (const key of DETAIL_KEYS) {
      const items = details[key];
      if (!items.length) throw new ScriptError(`Il dettaglio ${key} è vuoto per il ${actual.year}.`);
      const difference = expected[key] - breakdownTotal(items);
      if (!closeEnough(difference, 0))
        items.push({
          code: "reconciliation",
          label: difference > 0 ? "Somme non separate nel file di dettaglio" : "Rettifica tra i file MEF",
          value: difference,
          inferred: true
        });
      if (!closeEnough(breakdownTotal(items), expected[key])) throw new ScriptError(`Il dettaglio ${key} non riconcilia con i saldi per il ${actual.year}.`);
    }
    const deepDetails: Record<DetailKey, Record<string, AccountDetailItem[]>> = {
      taxRevenue: {},
      otherRevenue: {},
      currentSpending: {},
      capitalSpending: {}
    };
    const deepDetailsUnavailable: Partial<Record<DetailKey, Record<string, "missing-source-values">>> = {};
    for (const key of DETAIL_KEYS) {
      const items = details[key];
      const rows = key.endsWith("Spending") ? spendingDeepRows : revenueDeepRows;
      for (const item of items.filter(detail => !detail.inferred)) {
        // Non pubblichiamo somme parziali né una rettifica inferita che nasconda le CP mancanti.
        if (rows.some(row => row.year === actual.year && row.parentCode === item.code && row.value === null)) {
          const unavailable = deepDetailsUnavailable[key] ?? {};
          unavailable[item.code] = "missing-source-values";
          deepDetailsUnavailable[key] = unavailable;
          continue;
        }
        const children = deepBreakdown(rows, actual.year, item.code);
        if (!children.length) continue;
        const difference = item.value - breakdownTotal(children);
        if (!closeEnough(difference, 0))
          children.push({
            code: "reconciliation",
            label: difference > 0 ? "Somme non separate nel secondo livello" : "Rettifica tra i file MEF",
            value: difference,
            inferred: true
          });
        if (!closeEnough(breakdownTotal(children), item.value))
          throw new ScriptError(`Il secondo livello ${key}/${item.code} non riconcilia per il ${actual.year}.`);
        deepDetails[key][item.code] = children;
      }
    }
    const budgetRow = budgetByYear.get(actual.year);
    return {
      year: actual.year,
      actual: pickPublicMeasures(actual),
      budget: budgetRow === undefined ? null : pickPublicMeasures(budgetRow),
      details,
      deepDetails,
      ...(Object.keys(deepDetailsUnavailable).length > 0 ? { deepDetailsUnavailable } : {})
    };
  });
  const latestActualYear = requireRow(series.at(-1), "ultimo anno del rendiconto").year;
  const latestBudgetYear = requireRow(budgetRows.at(-1), "ultimo anno del bilancio").year;

  return {
    source: {
      name: "BDAP Open Data · Ragioneria Generale dello Stato",
      organization: "Ministero dell'Economia e delle Finanze",
      retrievedAt,
      datasets: [
        { ...actualSource, role: "actual" },
        { ...budgetSource, role: "budget" },
        { ...spendingSource, role: "spending-detail" },
        { ...revenueSource, role: "revenue-detail" },
        { ...spendingDeepSource, role: "spending-deep" },
        { ...revenueDeepSource, role: "revenue-deep" }
      ]
    },
    unit: "EUR",
    coverage: {
      startYear: requireRow(series[0], "primo anno della serie").year,
      latestActualYear,
      latestBudgetYear
    },
    measures: MEASURES,
    series
  };
}

export interface SyncStateAccountOptions {
  readonly catalogPath?: string;
  readonly output?: string;
}

export async function syncStateAccount({
  catalogPath = DEFAULT_CATALOG,
  output = DEFAULT_OUTPUT
}: SyncStateAccountOptions = {}): Promise<StateAccountSnapshot> {
  // Il catalogo letto dal disco entra come unknown: la guardia condivisa controlla le chiavi
  // di primo livello prima che i dataset vengano cercati.
  const catalog: unknown = JSON.parse(await readFile(catalogPath, "utf8"));
  if (!isCatalogSnapshot(catalog)) {
    throw new SnapshotShapeError(catalogPath, "Il catalogo locale non ha la forma attesa: servono source, quality, stats, datasets e families.");
  }
  const actualSource = datasetForCode(catalog, SOURCE_CODES.actual);
  const budgetSource = datasetForCode(catalog, SOURCE_CODES.budget);
  const spendingSource = datasetForCode(catalog, SOURCE_CODES.spendingDetail);
  const revenueSource = datasetForCode(catalog, SOURCE_CODES.revenueDetail);
  const spendingDeepSource = datasetForCode(catalog, SOURCE_CODES.spendingDeep);
  const revenueDeepSource = datasetForCode(catalog, SOURCE_CODES.revenueDeep);
  console.log("Lettura delle serie ufficiali del conto dello Stato BDAP…");
  // Uno dopo l'altro, non in parallelo: sono sei file piccoli, BDAP riceve una richiesta alla volta
  // e al primo che non si scarica lo script si ferma subito, senza lasciare gli altri cinque a
  // ritentare per minuti dopo l'errore (misurato: 246 s in parallelo, di cui l'errore già a 62 s).
  // Con un file alla volta il timeout di un tentativo conta per intero: 30 s, non i 120 s di
  // default, perché un dump sano risponde in meno di un secondo.
  const actualCsv = await fetchBdapCsv(actualSource.resourceUrl, DUMP_FETCH);
  const budgetCsv = await fetchBdapCsv(budgetSource.resourceUrl, DUMP_FETCH);
  const spendingCsv = await fetchBdapCsv(spendingSource.resourceUrl, DUMP_FETCH);
  const revenueCsv = await fetchBdapCsv(revenueSource.resourceUrl, DUMP_FETCH);
  const spendingDeepCsv = await fetchBdapCsv(spendingDeepSource.resourceUrl, DUMP_FETCH);
  const revenueDeepCsv = await fetchBdapCsv(revenueDeepSource.resourceUrl, DUMP_FETCH);
  const snapshot = buildSnapshot({
    actualRows: normalizeRows(actualCsv),
    budgetRows: normalizeRows(budgetCsv),
    spendingRows: normalizeBreakdownRows(spendingCsv, "spending"),
    revenueRows: normalizeBreakdownRows(revenueCsv, "revenue"),
    spendingDeepRows: normalizeDeepBreakdownRows(spendingDeepCsv, "spending"),
    revenueDeepRows: normalizeDeepBreakdownRows(revenueDeepCsv, "revenue"),
    actualSource,
    budgetSource,
    spendingSource,
    revenueSource,
    spendingDeepSource,
    revenueDeepSource
  });

  await mkdir(dirname(output), { recursive: true });
  const temporary = `${output}.tmp`;
  await writeFile(temporary, `${JSON.stringify(snapshot, null, 2)}\n`);
  await rename(temporary, output);
  console.log(`Conto dello Stato scritto in ${output}: ${snapshot.coverage.startYear}–${snapshot.coverage.latestActualYear}.`);
  return snapshot;
}

const entryPoint = process.argv[1];
const isDirectRun = entryPoint !== undefined && entryPoint !== "" && import.meta.url === pathToFileURL(resolve(entryPoint)).href;
if (isDirectRun) {
  syncStateAccount().catch(exitOnFailure);
}
