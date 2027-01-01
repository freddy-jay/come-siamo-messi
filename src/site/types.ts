// Le forme condivise da tutto il sito: uno snapshot per ogni file in public/data/, lo
// stato dell'applicazione, i nodi della pagina e gli insiemi chiusi (modi di lettura,
// scene, misure del conto).
//
// Questo file è l'unica dichiarazione del formato di ogni snapshot: lo script di sync che
// lo scrive importa da qui i tipi che finiscono nel JSON, invece di ridichiararli. Così
// chi produce e chi legge non possono raccontare due cose diverse, e un campo che lo
// script sa emettere nullo è nullo anche qui. Dove un valore può mancare, il null è
// un'informazione da mostrare ("non pubblicato"), non uno zero da sommare.
//
// Le guardie is*Snapshot() stanno accanto alla loro interfaccia e sono l'unico controllo
// che il sito fa sul file scaricato: oltre alle chiavi di primo livello scendono di un
// livello sui campi che le pagine leggono davvero, così uno snapshot che passa non può
// poi far esplodere il disegno su una chiave assente.

// Le etichette che gli snapshot pubblicano nelle due lingue del sito.
export interface Bilingual {
  readonly it: string;
  readonly en: string;
}

// ---------------------------------------------------------------------------
// Insiemi chiusi
// ---------------------------------------------------------------------------

// La funzione di traduzione: si usa come template (t`Testo ${valore}`) e in italiano
// restituisce il testo così com'è.
export type Translate = (strings: TemplateStringsArray, ...values: readonly unknown[]) => string;

// "Come pubblicato" contro "Rivalutato a oggi".
export type ValueMode = "nominal" | "real";

// L'interruttore euro/quota di una scheda: i valori di data-unit. Nessuna pagina lo disegna più
// dal modello A2 (mountUnitSwitch è stato tolto il 14 dicembre 2026); resta il registro in
// AppContext che app.ts legge, da togliere con lui (docs/modularity-review/2026-12-14).
export type UnitMode = "absolute" | "share";

// Le schede che oggi hanno l'interruttore euro/quota.
export type UnitKey = "pension";

// Le grandezze del conto dello Stato: gli id di measures in state-account.json, gli
// stessi che riempiono il menu "Scegli il dato" e BALANCE_MEASURES.
export type AccountMeasure = "finalRevenue" | "finalSpending" | "netBalance" | "primaryBalance" | "publicSaving";

// Il menu "Scegli il conto" della scheda sui motori della variazione ha due sole voci.
export type DriverMeasure = "finalSpending" | "finalRevenue";

// I nodi del diagramma di flusso che si possono aprire in dettaglio.
export type AccountDetailId = "taxRevenue" | "otherRevenue" | "financingGap" | "currentSpending" | "capitalSpending" | "total" | "surplus";

// Il catalogo si guarda per famiglie o per singole pubblicazioni.
export type CatalogMode = "families" | "datasets";

export type ExplorerId = "budget" | "taxes" | "rigidity" | "governments" | "households" | "works" | "territories" | "health";

// Le scene che salvano le loro scelte in explorerSelections: quelle del mazzo di Analisi.
export type ExplorerSelectionId = ExplorerId;

// «accounts» è il conto dello Stato della home, «drivers» il pannello dei movimenti di /analisi.
export type PlaygroundId =
  | "accounts"
  | "execution"
  | "regions"
  | "comuni"
  | "pensions"
  | "debt"
  | "growth"
  | "labour"
  | "taxBurden"
  | "europe"
  | "wealth"
  | "inequality"
  | "savings"
  | "abroad"
  | "savingsDebt"
  | "map";

// Le scelte di una scena: le chiavi sono i data-control del suo markup, i valori
// arrivano dai controlli (stringhe) o dai valori di partenza (numeri, oppure null
// quando "nessuna voce aperta").
export type SceneSelection = Record<string, string | number | null>;

// Che cosa mostra una scheda, per il commutatore «Come pubblicato / Rivalutato a oggi»: le schede in euro lo
// prendono, quelle in quota o in conteggio no, e dicono perché. Dichiarato dalla scena, mai
// dedotto: una scheda che non lo dichiara non prende né l'interruttore né la frase.
export type SceneAmounts = "euro" | "share" | "count";

// Quello che ogni renderer di scena deve restituire: mountPlayground legge questi campi
// senza guardie, quindi non possono mancare.
export interface SceneView {
  title?: string;
  lead?: string;
  amounts?: SceneAmounts;
  // L'importo della risposta come la fonte lo pubblica, prima della rivalutazione: con
  // l'interruttore acceso la risposta lo scrive sotto la cifra rivalutata. derived dice che è un
  // calcolo del portale e non un dato pubblicato.
  money?: { readonly year: number; readonly nominalValue: number | null; readonly derived?: boolean };
  // La fila degli anni sotto una scena che non è una serie storica (una barra di un anno solo):
  // key è la scelta della scena che l'anno scrive.
  year?: { readonly key: string; readonly selected: number; readonly years: readonly number[] };
  controls: string;
  stage: string;
  readout: string;
  boundary: string;
  // La riga sotto il grafico della scheda leggera (D38): che cosa è disegnato, chi l'ha calcolato,
  // il limite principale, in una frase di circa 140 caratteri. Quando c'è, il limite per esteso
  // (boundary) passa dentro «Dettagli, metodo e fonte»; senza, la didascalia è boundary.
  caption?: string;
  // I dettagli del metodo, dentro «Metodo e limiti» nelle schede con l'anatomia; il limite della
  // cifra (boundary) resta invece una frase visibile nel piede.
  method?: string;
  source: string;
  mount?: (stage: HTMLElement) => void;
}

export interface PlaygroundController {
  // Le pagine con più schede ridisegnano solo la scena che è cambiata; senza argomento si
  // ridisegna tutto, perché è cambiato lo stato della pagina (rivalutazione, tema).
  render(sceneId?: string): void;
  bind(): void;
}

// La guardia di uno snapshot: fetchJson non restituisce niente senza averla passata.
export type SnapshotGuard<T> = (value: unknown) => value is T;

// ---------------------------------------------------------------------------
// Aiuti per le guardie
// ---------------------------------------------------------------------------

// Un oggetto, non un array: typeof [] vale "object", quindi senza Array.isArray una
// guardia accetterebbe [] al posto di { source: ... } e la pagina si romperebbe dopo.
function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasRecords(value: Readonly<Record<string, unknown>>, keys: readonly string[]): boolean {
  return keys.every(key => isRecord(value[key]));
}

// Il valore sotto una chiave, se è un oggetto: così una guardia scende di un livello
// senza ripetere il controllo riga per riga.
function recordAt(value: Readonly<Record<string, unknown>>, key: string): Readonly<Record<string, unknown>> | undefined {
  const nested = value[key];
  return isRecord(nested) ? nested : undefined;
}

// Ogni chiave è un elenco di oggetti. È il minimo perché chi disegna la pagina possa
// leggere i campi di una riga senza trovarsi un numero o una stringa al suo posto.
function hasRecordArrays(value: Readonly<Record<string, unknown>>, keys: readonly string[]): boolean {
  return keys.every(key => {
    const list = value[key];
    return Array.isArray(list) && list.every(isRecord);
  });
}

// Un elenco di stringhe: le liste di codici (geografie, livelli, anni come stringa).
function hasStringArrays(value: Readonly<Record<string, unknown>>, keys: readonly string[]): boolean {
  return keys.every(key => {
    const list = value[key];
    return Array.isArray(list) && list.every(item => typeof item === "string");
  });
}

// Un elenco di numeri: gli anni di copertura pubblicati come array.
function hasNumberArrays(value: Readonly<Record<string, unknown>>, keys: readonly string[]): boolean {
  return keys.every(key => {
    const list = value[key];
    return Array.isArray(list) && list.every(item => typeof item === "number");
  });
}

// La fonte dichiarata di uno snapshot esterno: etichetta, nota, indirizzo, data di lettura
// e l'elenco dei dataset interrogati. Ogni pagina le stampa tutte in fondo alla scheda.
function isExternalSource(value: Readonly<Record<string, unknown>>, key: string): boolean {
  const source = recordAt(value, key);
  return source !== undefined && hasStrings(source, ["label", "note", "url", "retrievedAt"]) && hasRecordArrays(source, ["datasets"]);
}

function hasNumbers(value: Readonly<Record<string, unknown>>, keys: readonly string[]): boolean {
  return keys.every(key => typeof value[key] === "number");
}

function hasStrings(value: Readonly<Record<string, unknown>>, keys: readonly string[]): boolean {
  return keys.every(key => typeof value[key] === "string");
}

// ---------------------------------------------------------------------------
// public/data/inflation.json — indice NIC ISTAT, mantenuto a mano
// ---------------------------------------------------------------------------

export interface InflationSource {
  readonly label: string;
  readonly note: string;
  readonly url: string;
  readonly maintained: string;
}

export interface InflationRate {
  readonly year: number;
  readonly rate: number;
}

export interface InflationSnapshot {
  readonly source: InflationSource;
  readonly unit: string;
  readonly startYear: number;
  readonly latestYear: number;
  readonly rates: readonly InflationRate[];
  readonly index: Readonly<Record<string, number>>;
}

export function isInflationSnapshot(value: unknown): value is InflationSnapshot {
  if (!isRecord(value) || !hasNumbers(value, ["startYear", "latestYear"]) || !hasStrings(value, ["unit"])) return false;
  if (!hasRecords(value, ["index"]) || !hasRecordArrays(value, ["rates"])) return false;
  const source = recordAt(value, "source");
  return source !== undefined && hasStrings(source, ["label", "note", "url", "maintained"]);
}

// ---------------------------------------------------------------------------
// public/data/state-account.json — il conto dello Stato
// ---------------------------------------------------------------------------

export interface StateAccountDataset {
  readonly code: string;
  readonly title: string;
  readonly updated: string;
  readonly apiUrl: string;
  readonly resourceUrl: string;
  readonly role: string;
}

export interface StateAccountSource {
  readonly name: string;
  readonly organization: string;
  readonly retrievedAt: string;
  readonly datasets: readonly StateAccountDataset[];
}

export interface StateAccountCoverage {
  readonly startYear: number;
  readonly latestActualYear: number;
  readonly latestBudgetYear: number;
}

export interface AccountMeasureInfo {
  readonly id: AccountMeasure;
  readonly label: Bilingual;
  readonly description: Bilingual;
}

// Gli importi di un anno, nella riga del rendiconto o in quella del bilancio.
export interface AccountAmounts {
  readonly finalRevenue: number;
  readonly finalSpending: number;
  readonly netBalance: number;
  readonly primaryBalance: number;
  readonly publicSaving: number;
  readonly currentSpending: number;
  readonly interestSpending: number;
  readonly capitalSpending: number;
  readonly taxRevenue: number;
  readonly nonTaxRevenue: number;
  readonly assetSaleRevenue: number;
}

// inferred segnala una voce ricostruita dal portale, non pubblicata così da BDAP.
export interface AccountDetailItem {
  readonly code: string;
  readonly label: string;
  readonly value: number;
  readonly inferred?: boolean;
}

export interface AccountDetails {
  readonly taxRevenue: readonly AccountDetailItem[];
  readonly otherRevenue: readonly AccountDetailItem[];
  readonly currentSpending: readonly AccountDetailItem[];
  readonly capitalSpending: readonly AccountDetailItem[];
}

// Il secondo livello: per ogni codice del primo livello le sue voci. I codici presenti
// cambiano da un anno all'altro, quindi la mappa è aperta.
export interface AccountDeepDetails {
  readonly taxRevenue: Readonly<Record<string, readonly AccountDetailItem[]>>;
  readonly otherRevenue: Readonly<Record<string, readonly AccountDetailItem[]>>;
  readonly currentSpending: Readonly<Record<string, readonly AccountDetailItem[]>>;
  readonly capitalSpending: Readonly<Record<string, readonly AccountDetailItem[]>>;
}

// Per ogni gruppo/padre omesso, il motivo: almeno una CP del secondo livello non è pubblicata.
// Il totale del primo livello resta valido; nessun importo parziale viene presentato come completo.
export type AccountDeepDetailsUnavailable = Readonly<Partial<Record<keyof AccountDetails, Readonly<Record<string, "missing-source-values">>>>>;

// budget è nullo negli anni in cui la Legge di Bilancio non ha una riga per l'anno del
// rendiconto: il confronto fra previsione e consuntivo semplicemente non esiste, e uno
// zero al suo posto sarebbe un dato inventato.
export interface StateAccountRow {
  readonly year: number;
  readonly actual: AccountAmounts;
  readonly budget: AccountAmounts | null;
  readonly details: AccountDetails;
  readonly deepDetails: AccountDeepDetails;
  readonly deepDetailsUnavailable?: AccountDeepDetailsUnavailable;
}

export interface StateAccountSnapshot {
  readonly source: StateAccountSource;
  readonly unit: string;
  readonly coverage: StateAccountCoverage;
  readonly measures: readonly AccountMeasureInfo[];
  readonly series: readonly StateAccountRow[];
}

export function isStateAccountSnapshot(value: unknown): value is StateAccountSnapshot {
  if (!isRecord(value) || !hasStrings(value, ["unit"]) || !hasRecordArrays(value, ["measures", "series"])) return false;
  const source = recordAt(value, "source");
  if (source === undefined || !hasStrings(source, ["name", "organization", "retrievedAt"]) || !hasRecordArrays(source, ["datasets"])) return false;
  const coverage = recordAt(value, "coverage");
  return coverage !== undefined && hasNumbers(coverage, ["startYear", "latestActualYear", "latestBudgetYear"]);
}

// ---------------------------------------------------------------------------
// public/data/catalog.json — il catalogo BDAP normalizzato
// ---------------------------------------------------------------------------

export interface CatalogSource {
  readonly name: string;
  readonly organization: string;
  readonly documentationUrl: string;
  readonly apiUrl: string;
  readonly license: string;
  readonly retrievedAt: string;
}

export interface CatalogQuality {
  readonly apiIdentifierCount: number;
  readonly searchableDatasetCount: number;
  readonly unindexedIdentifiers: number;
  readonly note: string;
}

export interface CatalogCount {
  readonly name: string;
  readonly count: number;
}

export interface CatalogStats {
  readonly totalDatasets: number;
  readonly totalResources: number;
  readonly themes: readonly CatalogCount[];
  readonly contentTypes: readonly CatalogCount[];
  readonly formats: readonly CatalogCount[];
  readonly totalFamilies: number;
}

export interface CatalogResource {
  readonly name: string;
  readonly format: string;
  readonly kind: string;
  readonly size: number | null;
  readonly url: string;
}

// cadence è un'inferenza del portale: BDAP dichiara "Sconosciuta" su ogni record.
export interface CatalogTemporal {
  readonly years: readonly number[];
  readonly cadence: string;
}

export interface CatalogDataset {
  readonly id: string;
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly code: string | null;
  readonly theme: string;
  readonly contentType: string;
  readonly temporal: CatalogTemporal;
  readonly created: string;
  readonly updated: string;
  readonly frequency: string;
  readonly tags: readonly string[];
  readonly formats: readonly string[];
  readonly resources: readonly CatalogResource[];
  readonly apiUrl: string;
  readonly familyId: string;
}

export interface CatalogFamily {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly theme: string;
  readonly contentType: string;
  readonly datasetCount: number;
  readonly representativeId: string;
  readonly yearStart: number | null;
  readonly yearEnd: number | null;
  readonly cadences: readonly string[];
  readonly formats: readonly string[];
  readonly tags: readonly string[];
}

// public/data/catalog-families.json: il catalogo senza le 3.659 pubblicazioni, quello che /catalogo
// legge per il primo disegno (conteggi, menu, schede delle famiglie). Lo scrive sync-catalog.ts
// insieme a catalog.json (buildCatalogIndex); le pubblicazioni arrivano da catalog.json solo
// quando il lettore le chiede (vista «Pubblicazioni», scheda di una famiglia o di una pubblicazione).
export interface CatalogIndexSnapshot {
  readonly source: CatalogSource;
  readonly quality: CatalogQuality;
  readonly stats: CatalogStats;
  readonly families: readonly CatalogFamily[];
}

export interface CatalogSnapshot extends CatalogIndexSnapshot {
  readonly datasets: readonly CatalogDataset[];
}

export function isCatalogSnapshot(value: unknown): value is CatalogSnapshot {
  return isRecord(value) && hasRecordArrays(value, ["datasets"]) && isCatalogIndexSnapshot(value);
}

export function isCatalogIndexSnapshot(value: unknown): value is CatalogIndexSnapshot {
  if (!isRecord(value) || !hasRecordArrays(value, ["families"])) return false;
  const source = recordAt(value, "source");
  if (source === undefined || !hasStrings(source, ["name", "organization", "documentationUrl", "apiUrl", "license", "retrievedAt"])) return false;
  const quality = recordAt(value, "quality");
  if (quality === undefined || !hasNumbers(quality, ["apiIdentifierCount", "searchableDatasetCount", "unindexedIdentifiers"])) return false;
  const stats = recordAt(value, "stats");
  return (
    stats !== undefined &&
    hasNumbers(stats, ["totalDatasets", "totalResources", "totalFamilies"]) &&
    hasRecordArrays(stats, ["themes", "contentTypes", "formats"])
  );
}

// ---------------------------------------------------------------------------
// public/data/atlas.json e atlas.en.json — l'atlante dei sistemi informativi
// ---------------------------------------------------------------------------

export interface AtlasProfile {
  readonly id: string;
  readonly theme: string;
  readonly title: string;
  readonly grain: string;
  readonly coverage: string;
  readonly dimensions: readonly string[];
  readonly measures: readonly string[];
  readonly keys: readonly string[];
  readonly use: string;
  readonly limit: string;
  readonly evidence: readonly string[];
}

export interface AtlasSnapshot {
  readonly title: string;
  readonly method: string;
  readonly profiles: readonly AtlasProfile[];
}

export function isAtlasSnapshot(value: unknown): value is AtlasSnapshot {
  return isRecord(value) && hasStrings(value, ["title", "method"]) && hasRecordArrays(value, ["profiles"]);
}

// ---------------------------------------------------------------------------
// public/data/analyses.json — le analisi trasversali
// ---------------------------------------------------------------------------

export interface AnalysesDataset {
  readonly role: string;
  readonly code: string;
  readonly title: string;
  readonly apiUrl: string;
  readonly resourceUrl: string;
  readonly updated: string;
}

export interface AnalysesSource {
  readonly name: string;
  readonly retrievedAt: string;
  readonly datasets: readonly AnalysesDataset[];
  readonly governments: readonly string[];
}

export interface BudgetExecutionCategory {
  readonly code: string;
  readonly label: string;
  readonly initial: number;
  readonly variations: number;
  readonly definitive: number;
  readonly paidCompetence: number;
  readonly paidResiduals: number;
}

export interface BudgetExecutionYear {
  readonly year: number;
  readonly initial: number;
  readonly variations: number;
  readonly definitive: number;
  readonly paidCompetence: number;
  readonly paidResiduals: number;
  readonly categories: readonly BudgetExecutionCategory[];
}

export interface RevenueCollectionCategory {
  readonly code: string;
  readonly label: string;
  readonly initial: number;
  readonly variations: number;
  readonly definitive: number;
  readonly assessed: number;
  readonly paidToTreasury: number;
  readonly awaitingTransfer: number;
  readonly awaitingCollection: number;
  readonly collected: number;
}

// Una tipologia di imposta del Titolo I «Entrate tributarie» (IVA, IRPEF, registro e bollo…): la
// somma degli articoli del rendiconto delle entrate con lo stesso «Codice Tipologia» e la stessa
// «Tipologia». Si aggrega sulla coppia, non sul solo codice: fino al 2023 la classificazione ripeteva
// gli stessi codici con nomi diversi («1 Imposta sui redditi» e «1 Sostitutive»). Riscosso = Versato CP
// + Rimasto da Versare CP, come per i titoli; sync-analyses.ts controlla che le tipologie tornino ai
// totali del Titolo I dello stesso anno.
export interface RevenueTaxType {
  readonly code: string;
  readonly label: string;
  // Quanti articoli del rendiconto (righe del CSV) ha la tipologia.
  readonly articles: number;
  readonly initial: number;
  readonly definitive: number;
  readonly paidToTreasury: number;
  readonly awaitingTransfer: number;
  readonly collected: number;
}

export interface RevenueCollectionYear {
  readonly year: number;
  readonly initial: number;
  readonly variations: number;
  readonly definitive: number;
  readonly assessed: number;
  readonly paidToTreasury: number;
  readonly awaitingTransfer: number;
  readonly awaitingCollection: number;
  readonly categories: readonly RevenueCollectionCategory[];
  readonly collected: number;
  // Il Titolo I per tipologia di imposta, dalla previsione definitiva più alta.
  readonly taxTypes: readonly RevenueTaxType[];
}

export interface MissionAmount {
  readonly code: string;
  readonly label: string;
  readonly value: number;
}

export interface MonthlySpendingMonth {
  readonly year: number;
  readonly month: number;
  readonly total: number;
  readonly missions: readonly MissionAmount[];
}

export interface MonthlySpendingYear {
  readonly year: number;
  readonly months: readonly MonthlySpendingMonth[];
}

// I mesi che la fonte non pubblica: si dice che mancano, non valgono zero.
export interface MonthlySpendingGap {
  readonly year: number;
  readonly months: readonly number[];
}

export interface MonthlySpending {
  readonly years: readonly MonthlySpendingYear[];
  readonly missing: readonly MonthlySpendingGap[];
}

export interface WorksSector {
  readonly label: string;
  readonly projects: number;
  readonly funding: number;
}

// expectedEnd e actualEnd sono stringhe vuote quando la data non è pubblicata.
export interface WorksProject {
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
  readonly realized: number;
  readonly remaining: number;
  readonly paid: number;
  readonly progress: number | null;
}

export interface WorksRegion {
  readonly code: string;
  readonly label: string;
  readonly projectCount: number;
  readonly funding: number;
  readonly fundingGap: number;
  readonly plannedCost: number;
  readonly effectiveCost: number;
  readonly realized: number;
  readonly remaining: number;
  readonly paid: number;
  readonly completedCount: number;
  readonly delayedCount: number;
  readonly topSectors: readonly WorksSector[];
  readonly topProjects: readonly WorksProject[];
}

export interface MunicipalityTitle {
  readonly code: string;
  readonly label: string;
  readonly value: number;
}

export interface Municipality {
  readonly regionCode: string;
  readonly provinceCode: string;
  readonly province: string;
  readonly provinceShort: string;
  readonly municipalityCode: string;
  readonly name: string;
  readonly population: number;
  readonly total: number;
  readonly perCapita: number;
  readonly band: string;
  readonly percentile: number;
  readonly titles: readonly MunicipalityTitle[];
}

export interface TerritoriesCoverage {
  readonly requestedRegions: number;
  readonly includedRegions: number;
  readonly unavailableRegionCodes: readonly string[];
}

export interface TerritoriesBlock {
  readonly year: number;
  readonly municipalities: readonly Municipality[];
  readonly regions: readonly string[];
  readonly bands: readonly string[];
  readonly regionLabels: Readonly<Record<string, string>>;
  readonly coverage: TerritoriesCoverage;
}

export interface HealthYear {
  readonly year: number;
  readonly total: number;
  readonly personnel: number;
  readonly services: number;
  readonly pharmaceuticals: number;
  readonly depreciation: number;
  readonly other: number;
}

export interface HealthRegion {
  readonly code: string;
  readonly label: string;
  readonly total: number;
  readonly personnel: number;
  readonly services: number;
  readonly pharmaceuticals: number;
  readonly depreciation: number;
  readonly other: number;
}

export interface HealthPharma {
  readonly year: number;
  readonly regionCode: string;
  readonly region: string;
  readonly value: number;
}

export interface HealthBlock {
  readonly series: readonly HealthYear[];
  readonly regions: readonly HealthRegion[];
  readonly pharma: readonly HealthPharma[];
}

export interface EmploymentYear {
  readonly year: number;
  readonly fullTime: number;
  readonly women: number;
  readonly men: number;
  readonly partTime: number;
  readonly flexible: number;
  readonly hires: number;
  readonly exits: number;
  readonly aged55Plus: number;
  readonly ageTotal: number;
}

export interface EmploymentContract {
  readonly label: string;
  readonly value: number;
}

export interface EmploymentBlock {
  readonly series: readonly EmploymentYear[];
  readonly contracts: readonly EmploymentContract[];
}

export interface EuropeanFundsSource {
  readonly label: string;
  readonly value: number;
}

export interface EuropeanFundsQuarter {
  readonly year: number;
  readonly quarter: number;
  readonly total: number;
  readonly sources: readonly EuropeanFundsSource[];
}

export interface EuropeanFundsYear {
  readonly year: number;
  readonly total: number;
  readonly quarters: readonly EuropeanFundsQuarter[];
}

export interface EuropeanFundsBlock {
  readonly years: readonly EuropeanFundsYear[];
}

// end è null solo per il governo in carica.
export interface Government {
  readonly id: string;
  readonly name: string;
  readonly start: string;
  readonly end: string | null;
}

export interface AnalysesSnapshot {
  readonly source: AnalysesSource;
  readonly budgetExecution: readonly BudgetExecutionYear[];
  readonly revenueCollection: readonly RevenueCollectionYear[];
  readonly monthly: MonthlySpending;
  readonly works: readonly WorksRegion[];
  readonly territories: TerritoriesBlock;
  readonly health: HealthBlock;
  readonly employment: EmploymentBlock;
  readonly europeanFunds: EuropeanFundsBlock;
  readonly governments: readonly Government[];
}

// public/data/execution.json: la parte di analyses.json che legge /previsto-e-speso (rendiconto
// voce per voce, spese ed entrate con le tipologie di imposta, e le due pubblicazioni BDAP da citare).
// Lo scrive sync-analyses.ts insieme ad analyses.json (buildExecutionSnapshot): la pagina scaricava
// 4,4 MB per usarne 160 KB. AnalysesSnapshot ha la stessa forma per questi campi.
export interface ExecutionSource {
  readonly name: string;
  readonly retrievedAt: string;
  readonly datasets: readonly AnalysesDataset[];
}

export interface ExecutionSnapshot {
  readonly source: ExecutionSource;
  readonly budgetExecution: readonly BudgetExecutionYear[];
  readonly revenueCollection: readonly RevenueCollectionYear[];
}

// Le tipologie di imposta di ogni anno delle entrate: le legge la quinta domanda di /previsto-e-speso.
function hasTaxTypes(value: Readonly<Record<string, unknown>>): boolean {
  const rows = value["revenueCollection"];
  return (
    Array.isArray(rows) &&
    rows.every(
      row =>
        isRecord(row) &&
        Array.isArray(row["taxTypes"]) &&
        row["taxTypes"].every(
          (item: unknown) =>
            isRecord(item) &&
            hasStrings(item, ["code", "label"]) &&
            hasNumbers(item, ["articles", "initial", "definitive", "paidToTreasury", "awaitingTransfer", "collected"])
        )
    )
  );
}

export function isExecutionSnapshot(value: unknown): value is ExecutionSnapshot {
  if (!isRecord(value) || !hasRecordArrays(value, ["budgetExecution", "revenueCollection"]) || !hasTaxTypes(value)) return false;
  const source = recordAt(value, "source");
  return source !== undefined && hasStrings(source, ["name", "retrievedAt"]) && hasRecordArrays(source, ["datasets"]);
}

export function isAnalysesSnapshot(value: unknown): value is AnalysesSnapshot {
  if (!isRecord(value) || !hasRecordArrays(value, ["budgetExecution", "revenueCollection", "works", "governments"]) || !hasTaxTypes(value)) return false;
  const source = recordAt(value, "source");
  if (source === undefined || !hasStrings(source, ["name", "retrievedAt"]) || !hasRecordArrays(source, ["datasets"])) return false;
  if (!hasStringArrays(source, ["governments"])) return false;
  const monthly = recordAt(value, "monthly");
  if (monthly === undefined || !hasRecordArrays(monthly, ["years", "missing"])) return false;
  const territories = recordAt(value, "territories");
  if (territories === undefined || !hasNumbers(territories, ["year"]) || !hasRecordArrays(territories, ["municipalities"])) return false;
  if (!hasStringArrays(territories, ["regions", "bands"]) || !hasRecords(territories, ["regionLabels", "coverage"])) return false;
  const health = recordAt(value, "health");
  if (health === undefined || !hasRecordArrays(health, ["series", "regions", "pharma"])) return false;
  const employment = recordAt(value, "employment");
  if (employment === undefined || !hasRecordArrays(employment, ["series", "contracts"])) return false;
  const europeanFunds = recordAt(value, "europeanFunds");
  return europeanFunds !== undefined && hasRecordArrays(europeanFunds, ["years"]);
}

// ---------------------------------------------------------------------------
// public/data/debt.json e pensions.json — serie Eurostat dichiarate come esterne
// ---------------------------------------------------------------------------

export interface EurostatDatasetRef {
  readonly id: string;
  readonly code: string;
  readonly label: string;
  readonly apiUrl: string;
}

// Le note di qualità Eurostat (p provvisorio, e stimato, b rottura di serie) per le
// voci dell'anno: la mappa è aperta perché non tutte le voci ne hanno una.
export type EurostatFlags = Readonly<Record<string, string>>;

export interface DebtSource {
  readonly label: string;
  readonly note: string;
  readonly url: string;
  readonly retrievedAt: string;
  readonly datasets: readonly EurostatDatasetRef[];
}

export interface DebtCoverage {
  readonly startYear: number;
  readonly latestYear: number;
  readonly compositionStartYear: number;
  readonly compositionLatestYear: number;
}

export interface DebtStockRow {
  readonly year: number;
  readonly euro: number;
  readonly gdpShare: number;
  readonly flags?: EurostatFlags;
}

// Totale del debito pubblicato insieme alle composizioni (gov_10dd_ggd, GD, S1_S2, TOTAL).
// Può precedere una revisione dello stock EDP: non va sostituito con la serie gov_10dd_edpt1.
export interface DebtCompositionTotalRow {
  readonly year: number;
  readonly euro: number;
  readonly flags?: EurostatFlags;
}

export interface DebtInstrumentsRow {
  readonly year: number;
  readonly securities: number;
  readonly loans: number;
  readonly currencyDeposits: number;
  readonly flags?: EurostatFlags;
}

export interface DebtHoldersRow {
  readonly year: number;
  readonly centralBank: number;
  readonly otherBanks: number;
  readonly otherFinancial: number;
  readonly householdsOther: number;
  readonly nonFinancialCorp: number;
  readonly restOfWorld: number;
  readonly flags?: EurostatFlags;
}

export interface DebtMaturityRow {
  readonly year: number;
  readonly upTo1: number;
  readonly y1to5: number;
  readonly y5to10: number;
  readonly y10to30: number;
  readonly over30: number;
  readonly flags?: EurostatFlags;
}

// Gli interessi passivi di tutta la PA in un anno (Eurostat gov_10a_main, D41PAY, S.13), in euro:
// competenza economica, consolidati. Non sono la voce interessi del bilancio dello Stato (BDAP).
export interface DebtInterestRow {
  readonly year: number;
  readonly euro: number;
  readonly flags?: EurostatFlags;
}

// L'ultimo mese del debito pubblicato dalla Banca d'Italia, che lo calcola con le stesse regole europee
// dello stock Eurostat: due fonti, perciò ha la sua dichiarazione accanto a quella di Eurostat.
export interface DebtMonthlySource {
  readonly label: string;
  readonly note: string;
  // La pagina che chi legge può aprire.
  readonly url: string;
  readonly code: string;
  readonly apiUrl: string;
}

export interface DebtMonthly {
  readonly source: DebtMonthlySource;
  // L'ultimo giorno del mese, «2026-10-31».
  readonly date: string;
  readonly euro: number;
}

export interface DebtSnapshot {
  readonly source: DebtSource;
  readonly coverage: DebtCoverage;
  readonly stock: readonly DebtStockRow[];
  readonly compositionTotals: readonly DebtCompositionTotalRow[];
  readonly instruments: readonly DebtInstrumentsRow[];
  readonly holders: readonly DebtHoldersRow[];
  readonly maturity: readonly DebtMaturityRow[];
  readonly interest: readonly DebtInterestRow[];
  readonly monthly: DebtMonthly;
}

export function isDebtSnapshot(value: unknown): value is DebtSnapshot {
  if (!isRecord(value) || !isExternalSource(value, "source")) return false;
  if (!hasRecordArrays(value, ["stock", "compositionTotals", "instruments", "holders", "maturity", "interest"])) return false;
  const monthly = recordAt(value, "monthly");
  if (monthly === undefined || !hasStrings(monthly, ["date"]) || !hasNumbers(monthly, ["euro"])) return false;
  const monthlySource = recordAt(monthly, "source");
  if (monthlySource === undefined || !hasStrings(monthlySource, ["label", "note", "url", "code", "apiUrl"])) return false;
  const coverage = recordAt(value, "coverage");
  return coverage !== undefined && hasNumbers(coverage, ["startYear", "latestYear", "compositionStartYear", "compositionLatestYear"]);
}

export interface PensionsSource {
  readonly label: string;
  readonly note: string;
  readonly url: string;
  readonly retrievedAt: string;
  readonly datasets: readonly EurostatDatasetRef[];
}

export interface PensionsCoverage {
  readonly startYear: number;
  readonly latestYear: number;
}

// Le sette categorie ESSPROS sono componenti della spesa, non conteggi di beneficiari.
// null significa valore non pubblicato: PART manca dal 2021, mentre prima era zero.
export interface PensionExpenditureRow {
  readonly year: number;
  readonly total: number;
  readonly oldAge: number | null;
  readonly survivors: number | null;
  readonly disability: number | null;
  readonly anticipatedOldAge: number | null;
  readonly partial: number | null;
  readonly earlyReducedCapacity: number | null;
  readonly earlyLabourMarket: number | null;
  readonly flags?: EurostatFlags;
}

export interface PensionReceiptsRow {
  readonly year: number;
  readonly total: number;
  readonly contributions: number;
  readonly generalGovernment: number;
  readonly other: number;
}

// La spesa pensionistica in % del PIL (ESSPROS, spr_exp_pens, spdepb=TOTAL, spdepm=TOTAL, PC_GDP),
// dell'Italia e dell'UE-27, con la stessa definizione: la serie di /pensioni, «Quanto pesano le
// pensioni?». null vuol dire che quell'anno Eurostat non pubblica il valore (l'UE-27 parte dopo
// l'Italia), mai uno zero. I flag ("p" provvisorio, "e" stimato, "b" interruzione) stanno per colonna,
// solo dove ce n'è uno.
export interface PensionGdpShareRow {
  readonly year: number;
  readonly italy: number | null;
  readonly eu27: number | null;
  readonly flags?: EurostatFlags;
}

// I quattro paesi del confronto fra beneficiari di pensione e occupati.
export type PensionCountry = "IT" | "FR" | "DE" | "ES";

// Un paese in un anno: i beneficiari di almeno una pensione al 31 dicembre, contati una volta sola
// (ESSPROS, spr_pns_ben, totale, persone, compresi i residenti all'estero) e gli occupati da 15 a 64
// anni, media dell'anno (lfsi_emp_a, già portati da migliaia a persone), e la spesa per tutte le pensioni,
// prima delle tasse, in euro (spr_exp_pens, totale). I rapporti (pensionati ogni 100 occupati, euro al
// mese per pensionato) non stanno qui: sono calcoli del portale, e la pagina li dichiara. null quando una
// serie quell'anno non c'è; i flag di Eurostat per colonna ("beneficiaries", "employed", "expenditure"),
// solo dove ce n'è uno.
export interface PensionCountryRow {
  readonly geo: PensionCountry;
  readonly year: number;
  readonly beneficiaries: number | null;
  readonly employed: number | null;
  readonly expenditure: number | null;
  readonly flags?: EurostatFlags;
}

// Occupati e pensionati nello stesso anno: le due serie che permettono di confrontare quanti occupati
// ci sono per ogni pensionato. Il rapporto non sta qui, perché non è un dato pubblicato: lo calcola
// la pagina dove lo stampa, e lì lo dichiara. Gli anni sono quelli di tutte e due le serie; null
// vuol dire che quell'anno una delle due non è pubblicata, mai uno zero.
export interface PensionWorkersRow {
  readonly year: number;
  // Occupati da 15 a 64 anni, media dell'anno, in persone: indagine sulle forze di lavoro
  // (Eurostat lfsi_emp_a, la serie annuale gemella di quella trimestrale di /lavoro).
  readonly employed: number | null;
  // Persone che al 31 dicembre ricevono almeno una pensione, contate una volta sola anche se ne
  // ricevono più d'una (ESSPROS, spr_pns_ben, totale).
  readonly pensioners: number | null;
  // I flag di Eurostat delle due colonne, solo quando ce n'è uno ("b" = interruzione di serie):
  // un anno senza flag non ha la chiave.
  readonly flags?: EurostatFlags;
}

export interface PensionsSnapshot {
  readonly source: PensionsSource;
  readonly coverage: PensionsCoverage;
  readonly expenditure: readonly PensionExpenditureRow[];
  readonly receipts: readonly PensionReceiptsRow[];
  readonly gdpShare: readonly PensionGdpShareRow[];
  readonly countries: readonly PensionCountryRow[];
  readonly workersAndPensioners: readonly PensionWorkersRow[];
}

export function isPensionsSnapshot(value: unknown): value is PensionsSnapshot {
  if (!isRecord(value) || !isExternalSource(value, "source")) return false;
  if (!hasRecordArrays(value, ["expenditure", "receipts", "gdpShare", "countries", "workersAndPensioners"])) return false;
  const coverage = recordAt(value, "coverage");
  return coverage !== undefined && hasNumbers(coverage, ["startYear", "latestYear"]);
}

// ---------------------------------------------------------------------------
// public/data/households.json — indicatori Eurostat sulle famiglie
// ---------------------------------------------------------------------------

export type HouseholdMeasureId =
  | "gini"
  | "povertyOrExclusion"
  | "employmentRate"
  | "unemploymentRate"
  | "housingCostTotal"
  | "housingCostRentMarket"
  | "housingCostRentReduced"
  | "housingCostOwnerMortgage"
  | "housingCostOwnerOutright";

export interface HouseholdMeasure {
  readonly id: HouseholdMeasureId;
  readonly unit: string;
  readonly label: Bilingual;
  readonly description: Bilingual;
}

export interface HouseholdsSource {
  readonly label: string;
  readonly note: string;
  readonly url: string;
  readonly retrievedAt: string;
  readonly datasets: readonly EurostatDatasetRef[];
}

export interface HouseholdsCoverage {
  readonly startYear: number;
  readonly latestYear: number;
}

// Solo l'anno c'è in ogni riga. Le serie partono da anni diversi e mergeSeries, in
// sync-households.ts, crea la riga per ogni anno che compare in almeno una serie: la
// chiave manca finché il dato non esiste, tasso di occupazione compreso. Oggi il tasso di
// occupazione è la serie più lunga e c'è ovunque, ma questo descrive i dati di oggi,
// non una garanzia della fonte.
export interface HouseholdsRow {
  readonly year: number;
  readonly employmentRate?: number;
  readonly gini?: number;
  readonly povertyOrExclusion?: number;
  readonly unemploymentRate?: number;
  readonly housingCostTotal?: number;
  readonly housingCostRentMarket?: number;
  readonly housingCostRentReduced?: number;
  readonly housingCostOwnerMortgage?: number;
  readonly housingCostOwnerOutright?: number;
  readonly flags?: Readonly<Partial<Record<HouseholdMeasureId, string>>>;
}

export interface HouseholdsSnapshot {
  readonly source: HouseholdsSource;
  readonly measures: readonly HouseholdMeasure[];
  readonly coverage: HouseholdsCoverage;
  readonly series: readonly HouseholdsRow[];
}

export function isHouseholdsSnapshot(value: unknown): value is HouseholdsSnapshot {
  if (!isRecord(value) || !isExternalSource(value, "source") || !hasRecordArrays(value, ["measures", "series"])) return false;
  const coverage = recordAt(value, "coverage");
  return coverage !== undefined && hasNumbers(coverage, ["startYear", "latestYear"]);
}

// ---------------------------------------------------------------------------
// public/data/inequality.json — disuguaglianza dei redditi (Eurostat, EU-SILC)
// ---------------------------------------------------------------------------

// Un anno di una serie EU-SILC come la pubblica Eurostat. flag è la nota della fonte (b
// interruzione di serie, p provvisorio, e stimato), stringa vuota quando non c'è: un anno che
// Eurostat non pubblica non ha una riga, non uno zero. year è l'anno dell'indagine: i redditi che
// l'indagine misura sono quelli dell'anno prima.
export interface InequalityPoint {
  readonly year: number;
  readonly value: number;
  readonly flag: string;
}

// La serie del rapporto S80/S20 di uno dei 27 Stati UE (geo è il codice Eurostat, EL per la Grecia).
export interface InequalityCountrySeries {
  readonly geo: string;
  readonly points: readonly InequalityPoint[];
}

// I cinque quinti della popolazione ordinata per reddito disponibile equivalente, nei codici di
// Eurostat (ilc_di01, quant_inc): QU1 il quinto più povero, QU5 il più ricco.
export type InequalityQuintile = "QU1" | "QU2" | "QU3" | "QU4" | "QU5";

// Le due famiglie di cui il portale legge la soglia di rischio di povertà (ilc_li01, hhcomp): una
// persona sola e due adulti con due figli sotto i 14 anni.
export type InequalityHousehold = "A1" | "A2_CH2_LT14";

// Un dataset letto, con il giorno dell'ultimo aggiornamento dichiarato da Eurostat nel CSV.
export interface InequalityDataset extends EurostatDatasetRef {
  readonly updated: string;
}

export interface InequalitySource {
  readonly label: string;
  readonly note: string;
  readonly url: string;
  readonly retrievedAt: string;
  readonly datasets: readonly InequalityDataset[];
}

// Il primo e l'ultimo anno d'indagine delle serie italiane, tutte dalla prima indagine EU-SILC.
export interface InequalityCoverage {
  readonly startYear: number;
  readonly latestYear: number;
}

export interface InequalitySnapshot {
  readonly source: InequalitySource;
  readonly coverage: InequalityCoverage;
  // Il rapporto S80/S20 del reddito disponibile equivalente (ilc_di11): Italia, UE-27 e i 27 Stati.
  readonly ratio: {
    readonly italy: readonly InequalityPoint[];
    readonly eu27: readonly InequalityPoint[];
    readonly countries: readonly InequalityCountrySeries[];
  };
  // La quota del reddito disponibile equivalente di ogni quinto, in percentuale (ilc_di01), Italia.
  readonly shares: Readonly<Record<InequalityQuintile, readonly InequalityPoint[]>>;
  // Il reddito disponibile equivalente medio, in euro correnti (ilc_di03), Italia.
  readonly meanIncome: readonly InequalityPoint[];
  // Il tasso di rischio di povertà, soglia al 60% della mediana nazionale (ilc_li02): Italia e UE-27.
  readonly poverty: {
    readonly italy: readonly InequalityPoint[];
    readonly eu27: readonly InequalityPoint[];
  };
  // La soglia di rischio di povertà in euro l'anno, per tipo di famiglia (ilc_li01), Italia.
  readonly threshold: Readonly<Record<InequalityHousehold, readonly InequalityPoint[]>>;
}

export function isInequalitySnapshot(value: unknown): value is InequalitySnapshot {
  if (!isRecord(value) || !isExternalSource(value, "source")) return false;
  const coverage = recordAt(value, "coverage");
  const ratio = recordAt(value, "ratio");
  const shares = recordAt(value, "shares");
  const poverty = recordAt(value, "poverty");
  const threshold = recordAt(value, "threshold");
  return (
    coverage !== undefined &&
    hasNumbers(coverage, ["startYear", "latestYear"]) &&
    ratio !== undefined &&
    hasRecordArrays(ratio, ["italy", "eu27", "countries"]) &&
    shares !== undefined &&
    hasRecordArrays(shares, ["QU1", "QU2", "QU3", "QU4", "QU5"]) &&
    hasRecordArrays(value, ["meanIncome"]) &&
    poverty !== undefined &&
    hasRecordArrays(poverty, ["italy", "eu27"]) &&
    threshold !== undefined &&
    hasRecordArrays(threshold, ["A1", "A2_CH2_LT14"])
  );
}

// ---------------------------------------------------------------------------
// public/data/wealth.json — conti distributivi della Banca d'Italia
// ---------------------------------------------------------------------------

export interface WealthSource {
  readonly label: string;
  readonly note: string;
  readonly url: string;
  readonly fileUrl: string;
  readonly retrievedAt: string;
}

// latestQuarter è il trimestre dell'ultimo anno pubblicato: nullo se quell'anno non ha
// la serie della ricchezza netta totale, da cui il trimestre viene letto.
export interface WealthCoverage {
  readonly startYear: number;
  readonly latestYear: number;
  readonly latestQuarter: number | null;
  readonly note: string;
}

// Ogni voce può mancare: il file della Banca d'Italia non pubblica per forza tutte le
// voci di tutti gli anni, e sync-wealth.ts scrive null invece di inventare uno zero. Il
// null è un'informazione da mostrare ("non pubblicato"), non un valore da sommare: le
// pagine devono distinguerlo, perché null * fattore fa 0 e stamperebbe "0 €" come se
// fosse un dato di fonte.
export interface WealthPerHousehold {
  readonly netWealth: number | null;
  readonly housing: number | null;
  readonly deposits: number | null;
}

// Il controllo dell'identità attivita−passivita=ricchezza netta in sync-wealth.ts salta
// gli anni con una voce nulla: la riga resta nello snapshot, è solo la verifica che non
// si può fare. Il tipo lo dice, invece di lasciarlo scoprire alla pagina.
export interface WealthSeriesRow {
  readonly year: number;
  readonly quarter: number | null;
  readonly netWealth: number | null;
  readonly totalAssets: number | null;
  readonly totalLiabilities: number | null;
  readonly housing: number | null;
  readonly deposits: number | null;
  readonly debtSecurities: number | null;
  readonly listedShares: number | null;
  readonly fundShares: number | null;
  readonly insurance: number | null;
  readonly financialBusiness: number | null;
  readonly nonFinancialBusiness: number | null;
  readonly mortgages: number | null;
  readonly otherDebt: number | null;
  readonly perHousehold: WealthPerHousehold;
  readonly meanWealth: number | null;
  readonly medianWealth: number | null;
  readonly gini: number | null;
  readonly top5Share: number | null;
  readonly top10Share: number | null;
  readonly bottom50Share: number | null;
  // Numero di famiglie ricavato dal rapporto fra totale e valore per famiglia: è un
  // calcolo del portale, nullo quando manca uno dei due termini.
  readonly households: number | null;
}

// Le soglie ufficiali dei decili di ricchezza netta: p50 coincide con la mediana.
export interface WealthThresholdsRow {
  readonly year: number;
  readonly p20: number;
  readonly p40: number;
  readonly p50: number;
  readonly p60: number;
  readonly p70: number;
  readonly p80: number;
  readonly p90: number;
}

// netWealth c'è sempre: sync-wealth.ts tiene solo gli anni del gruppo che ce l'hanno.
// totalAssets e totalLiabilities sono somme, e una somma senza addendi vale zero, quindi
// non sono mai nulle. Le altre voci sì, per lo stesso motivo di WealthSeriesRow.
export interface WealthGroupPerHousehold {
  readonly netWealth: number;
  readonly totalAssets: number;
  readonly totalLiabilities: number;
  readonly housing: number | null;
  readonly deposits: number | null;
  readonly debtSecurities: number | null;
  readonly listedShares: number | null;
  readonly fundShares: number | null;
  readonly insurance: number | null;
  readonly financialBusiness: number | null;
  readonly nonFinancialBusiness: number | null;
  readonly mortgages: number | null;
  readonly otherDebt: number | null;
}

export interface WealthGroupYear {
  readonly year: number;
  readonly shareOfNetWealth: number | null;
  readonly perHousehold: WealthGroupPerHousehold;
}

export type WealthGroupKey = "b50" | "d6" | "d7" | "d8" | "d9" | "d10";

export interface WealthGroup {
  readonly key: WealthGroupKey;
  readonly label: string;
  readonly fromPercentile: number;
  readonly toPercentile: number;
  readonly years: readonly WealthGroupYear[];
}

export interface WealthSnapshot {
  readonly source: WealthSource;
  readonly coverage: WealthCoverage;
  readonly series: readonly WealthSeriesRow[];
  readonly thresholds: readonly WealthThresholdsRow[];
  readonly groups: readonly WealthGroup[];
}

export function isWealthSnapshot(value: unknown): value is WealthSnapshot {
  if (!isRecord(value) || !hasRecordArrays(value, ["series", "thresholds", "groups"])) return false;
  const source = recordAt(value, "source");
  if (source === undefined || !hasStrings(source, ["label", "note", "url", "fileUrl", "retrievedAt"])) return false;
  const coverage = recordAt(value, "coverage");
  // latestQuarter può essere nullo: qui si controllano solo gli estremi che non lo sono.
  return coverage !== undefined && hasNumbers(coverage, ["startYear", "latestYear"]) && hasStrings(coverage, ["note"]);
}

// ---------------------------------------------------------------------------
// public/data/income.json — dichiarazioni dei redditi, MEF Dipartimento delle Finanze
// ---------------------------------------------------------------------------

export interface IncomeSources {
  readonly distribution: string;
  readonly ageTotals: string;
  readonly catalog: string;
  readonly methodology: string;
}

// lower e upper sono nulli agli estremi: la prima classe non ha un limite sotto,
// l'ultima non ne ha uno sopra.
export interface IncomeBand {
  readonly label: string;
  readonly lower: number | null;
  readonly upper: number | null;
}

// counts porta null dove la fonte non pubblica il conteggio, che non è uno zero. amounts è la colonna
// ufficiale «Reddito complessivo - Ammontare in euro» della stessa cella, in euro (non in migliaia,
// come invece il CSV dell'IRPEF), anch'essa null dove la fonte non la pubblica: la fonte nasconde
// conteggio e ammontare insieme. Un gruppo è completo quando non ha celle null; solo allora la media
// del gruppo (ammontari / contribuenti) si può calcolare.
export interface IncomeGroup {
  readonly key: string;
  readonly total: number;
  readonly counts: readonly (number | null)[];
  readonly amounts: readonly (number | null)[];
}

export interface IncomeSnapshot {
  readonly taxYear: number;
  readonly declarationYear: number;
  readonly sourceUpdatedAt: string;
  readonly fetchedAt: string;
  readonly source: string;
  readonly sources: IncomeSources;
  readonly measure: string;
  readonly total: number;
  readonly bands: readonly IncomeBand[];
  readonly groups: readonly IncomeGroup[];
}

// sources non viene sceso di un livello di proposito: nessuna pagina legge i suoi campi,
// e i quattro indirizzi li controlla uno per uno validateIncomeSnapshot in
// scripts/sync-income.ts, che tiene anche l'elenco degli host ammessi.
export function isIncomeSnapshot(value: unknown): value is IncomeSnapshot {
  if (!isRecord(value) || !hasNumbers(value, ["taxYear", "declarationYear", "total"]) || !hasRecordArrays(value, ["bands", "groups"])) return false;
  return hasStrings(value, ["sourceUpdatedAt", "fetchedAt", "source", "measure"]) && hasRecords(value, ["sources"]);
}

// ---------------------------------------------------------------------------
// public/data/irpef.json — il calcolo dell'IRPEF per classe di reddito complessivo, MEF
// Dipartimento delle Finanze (dichiarazioni 2025, anno d'imposta 2024)
// ---------------------------------------------------------------------------

// classes è il CSV, table la stessa tabella da leggere nel sito del MEF, methodology le definizioni.
export interface IrpefSources {
  readonly classes: string;
  readonly table: string;
  readonly methodology: string;
}

// Le colonne del CSV che legge /le-mie-tasse, per una classe o per la riga ufficiale TOTALE. Gli
// ammontari sono in MIGLIAIA di euro, come li pubblica il MEF (a differenza del CSV dei redditi per
// età, in euro): «Reddito complessivo - Ammontare», «Reddito complessivo al netto della cedolare secca -
// Ammontare» e «Imposta netta - Ammontare». Le frequenze sono numeri di contribuenti: quanti hanno un
// reddito complessivo diverso da zero e quanti un'imposta netta.
export interface IrpefFigures {
  readonly taxpayers: number;
  readonly incomeCount: number;
  readonly income: number;
  readonly incomeNetOfFlatTaxCount: number;
  readonly incomeNetOfFlatTax: number;
  readonly netTaxCount: number;
  readonly netTax: number;
}

// Una classe ufficiale del reddito complessivo: l'etichetta della fonte e i suoi limiti (nulli agli
// estremi, come in IncomeBand). Le classi sono le stesse 34 di income.json.
export interface IrpefClass extends IrpefFigures {
  readonly label: string;
  readonly lower: number | null;
  readonly upper: number | null;
}

export interface IrpefSnapshot {
  readonly taxYear: number;
  readonly declarationYear: number;
  readonly sourceUpdatedAt: string;
  readonly fetchedAt: string;
  readonly source: string;
  readonly sources: IrpefSources;
  // L'unità degli ammontari, scritta nel CSV sotto la tabella e controllata dalla sync.
  readonly amountUnit: "migliaia di euro";
  readonly measure: string;
  readonly classes: readonly IrpefClass[];
  // La riga ufficiale TOTALE: non la somma delle classi, che per l'arrotondamento alle migliaia può
  // differire di qualche migliaio di euro.
  readonly total: IrpefFigures;
}

const IRPEF_FIGURES = ["taxpayers", "incomeCount", "income", "incomeNetOfFlatTaxCount", "incomeNetOfFlatTax", "netTaxCount", "netTax"] as const;

// Le cifre e i limiti delle classi li controlla uno per uno validateIrpefSnapshot in
// scripts/sync-irpef.ts; qui basta che la pagina trovi i campi che legge.
export function isIrpefSnapshot(value: unknown): value is IrpefSnapshot {
  if (!isRecord(value) || !hasNumbers(value, ["taxYear", "declarationYear"]) || !hasRecordArrays(value, ["classes"])) return false;
  const total = recordAt(value, "total");
  const classes = value["classes"];
  return (
    value["amountUnit"] === "migliaia di euro" &&
    hasStrings(value, ["sourceUpdatedAt", "fetchedAt", "source", "measure"]) &&
    hasRecords(value, ["sources"]) &&
    total !== undefined &&
    hasNumbers(total, IRPEF_FIGURES) &&
    Array.isArray(classes) &&
    classes.every(item => isRecord(item) && typeof item["label"] === "string" && hasNumbers(item, IRPEF_FIGURES))
  );
}

// ---------------------------------------------------------------------------
// public/data/come-va.json — lavoro, crescita e pressione fiscale (Eurostat)
// ---------------------------------------------------------------------------

export interface ComeVaDataset {
  readonly id: string;
  readonly code: string;
  readonly apiUrl: string;
  readonly updated: string;
}

export interface ComeVaSource {
  readonly label: string;
  readonly retrievedAt: string;
  readonly datasets: readonly ComeVaDataset[];
  readonly governments: readonly string[];
}

// /lavoro: i tassi trimestrali di Eurostat lfsi_emp_q, destagionalizzati (SA), 15-64 anni, in
// percentuale della popolazione della stessa età (PC_POP), per l'Italia e l'UE-27 e per sesso. Due
// indicatori sulla stessa base: occupati (EMP_LFS) e forze di lavoro, cioè occupati più chi cerca
// lavoro (ACT). Sono tassi pubblicati, non ricavati da conteggi.
export type LabourGeo = "IT" | "EU27_2020";
export type LabourSex = "T" | "F" | "M";

// Una serie allineata ai trimestri del blocco: null dove Eurostat non pubblica il trimestre. I flag
// della fonte (b = rottura di serie) stanno solo dove ci sono, per trimestre.
export interface ComeVaRateSeries {
  readonly values: readonly (number | null)[];
  readonly flags?: Readonly<Record<string, string>>;
}

export type ComeVaRatesBySex = Readonly<Record<LabourSex, ComeVaRateSeries>>;
export type ComeVaRatesByGeo = Readonly<Record<LabourGeo, ComeVaRatesBySex>>;

export interface ComeVaLabour {
  readonly quarters: readonly string[];
  readonly employment: ComeVaRatesByGeo;
  readonly activity: ComeVaRatesByGeo;
}

// Le serie per paese hanno un buco (null) dove Eurostat non pubblica il trimestre.
export interface ComeVaGdp {
  readonly quarters: readonly string[];
  readonly series: Readonly<Record<string, readonly (number | null)[]>>;
}

export interface ComeVaTaxes {
  readonly years: readonly string[];
  readonly series: Readonly<Record<string, readonly (number | null)[]>>;
}

// /pressione-fiscale, «Quanto pesano le imposte sui redditi delle società?»: Eurostat gov_10a_taxag,
// voce D51B_C2 (imposte sui redditi o profitti delle società, plusvalenze comprese), settore S13
// (amministrazioni pubbliche), in % del PIL (PC_GDP), annuale, per i paesi che la pagina confronta.
// Una sola voce del prelievo, non tutte le imposte pagate dalle imprese. I flag della fonte (p =
// provvisorio) stanno solo dove ci sono, per paese e per anno.
export type CorporateTaxGeo = "IT" | "DE" | "FR" | "ES" | "EU27_2020";

export interface ComeVaCorporateTaxes {
  readonly years: readonly string[];
  readonly series: Readonly<Record<CorporateTaxGeo, readonly (number | null)[]>>;
  readonly flags: Readonly<Record<CorporateTaxGeo, Readonly<Record<string, string>>>>;
}

export interface ComeVaSnapshot {
  readonly source: ComeVaSource;
  readonly governments: readonly Government[];
  readonly geographies: readonly string[];
  readonly labour: ComeVaLabour;
  readonly gdp: ComeVaGdp;
  readonly taxes: ComeVaTaxes;
  readonly corporateTaxes: ComeVaCorporateTaxes;
}

export const CORPORATE_TAX_GEOS: readonly CorporateTaxGeo[] = ["IT", "DE", "FR", "ES", "EU27_2020"];

// Le imposte societarie: per ogni paese una serie di numeri o null lunga quanto gli anni, e i flag come testi.
function isCorporateTaxes(value: unknown): boolean {
  if (!isRecord(value) || !hasStringArrays(value, ["years"])) return false;
  const years = value["years"];
  const series = value["series"];
  const flags = value["flags"];
  if (!Array.isArray(years) || !isRecord(series) || !isRecord(flags)) return false;
  return CORPORATE_TAX_GEOS.every(geo => {
    const values = series[geo];
    const marks = flags[geo];
    return (
      Array.isArray(values) &&
      values.length === years.length &&
      values.every(item => item === null || typeof item === "number") &&
      isRecord(marks) &&
      Object.values(marks).every(flag => typeof flag === "string")
    );
  });
}

// Un tasso del lavoro per paese e per sesso: valori numerici o null, e i flag (se ci sono) come testi.
function isRateSeries(value: unknown): boolean {
  if (!isRecord(value) || !Array.isArray(value["values"])) return false;
  if (!value["values"].every(item => item === null || typeof item === "number")) return false;
  const flags = value["flags"];
  return flags === undefined || (isRecord(flags) && Object.values(flags).every(flag => typeof flag === "string"));
}

function isRatesByGeo(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (["IT", "EU27_2020"] as const).every(geo => {
    const bySex = value[geo];
    return isRecord(bySex) && (["T", "F", "M"] as const).every(sex => isRateSeries(bySex[sex]));
  });
}

export function isComeVaSnapshot(value: unknown): value is ComeVaSnapshot {
  if (!isRecord(value) || !hasRecordArrays(value, ["governments"]) || !hasStringArrays(value, ["geographies"])) return false;
  const source = recordAt(value, "source");
  if (source === undefined || !hasStrings(source, ["label", "retrievedAt"]) || !hasRecordArrays(source, ["datasets"])) return false;
  if (!hasStringArrays(source, ["governments"])) return false;
  const labour = recordAt(value, "labour");
  if (labour === undefined || !hasStringArrays(labour, ["quarters"]) || !isRatesByGeo(labour["employment"]) || !isRatesByGeo(labour["activity"])) return false;
  const gdp = recordAt(value, "gdp");
  if (gdp === undefined || !hasStringArrays(gdp, ["quarters"]) || !hasRecords(gdp, ["series"])) return false;
  const taxes = recordAt(value, "taxes");
  return taxes !== undefined && hasStringArrays(taxes, ["years"]) && hasRecords(taxes, ["series"]) && isCorporateTaxes(value["corporateTaxes"]);
}

// ---------------------------------------------------------------------------
// public/data/euro-journey.json — il viaggio di un euro, dal costo del lavoro al carrello
// (Eurostat, Bollettino petrolifero della Commissione europea, aliquote di legge curate a mano)
// ---------------------------------------------------------------------------

// I quattro casi standard del modello fiscale che Eurostat pubblica: single senza figli al 67%,
// al 100% e al 167% del salario medio, coppia monoreddito con due figli al salario medio.
export type EuroJourneyCaseId = "low" | "average" | "high" | "family";

// Un dataset Eurostat interrogato: il nome che gli dà la pagina, il codice, la query esatta e
// la data di aggiornamento dichiarata dalla fonte.
export interface EuroJourneyDataset {
  readonly id: string;
  readonly code: string;
  readonly apiUrl: string;
  readonly updated: string;
}

// Il Bollettino petrolifero settimanale della Commissione europea (DG Energia): la pagina da cui
// si ricava il file, il file letto e la settimana più recente che contiene.
export interface EuroJourneyOilBulletin {
  readonly pageUrl: string;
  readonly fileUrl: string;
  readonly latestWeek: string;
}

// Le due regole di legge che la scomposizione del litro usa senza essere aliquote della serie: la
// benzina paga l'IVA ordinaria (non è fra i beni ad aliquota ridotta) e l'IVA si calcola sul prezzo
// che comprende l'accisa.
export type EuroJourneyLawId = "petrolVat" | "vatOnExcise";

// Una regola di legge: la norma con articolo e comma, e l'indirizzo del testo ufficiale.
export interface EuroJourneyLaw {
  readonly id: EuroJourneyLawId;
  readonly reference: string;
  readonly url: string;
}

export interface EuroJourneySource {
  readonly label: string;
  readonly retrievedAt: string;
  readonly datasets: readonly EuroJourneyDataset[];
  readonly oilBulletin: EuroJourneyOilBulletin;
  readonly laws: readonly EuroJourneyLaw[];
}

// Un anno di uno dei casi: importi annui in euro, come li pubblica Eurostat (earn_nt_net).
// labourCost è il costo totale del lavoro (lordo più contributi del datore); net è il netto
// pubblicato, che comprende gli assegni familiari.
export interface EuroJourneyEarnings {
  readonly year: number;
  readonly labourCost: number;
  readonly gross: number;
  readonly employeeContributions: number;
  readonly incomeTax: number;
  readonly familyAllowances: number;
  readonly net: number;
  // "b" dove Eurostat segnala un'interruzione di serie: dal 2024 le stime sono del Centro comune
  // di ricerca della Commissione (EUROMOD), fino al 2023 dell'OCSE.
  readonly flag: string;
}

export interface EuroJourneyCase {
  readonly id: EuroJourneyCaseId;
  readonly code: string;
  readonly years: readonly EuroJourneyEarnings[];
}

// Un anno dei consumi: gettito di IVA (D211) e di accise e imposte di consumo (D214A) di tutte le
// amministrazioni pubbliche, e spesa per consumi finali delle famiglie (P31_S14). Milioni di euro
// correnti, come pubblicati.
export interface EuroJourneyConsumption {
  readonly year: number;
  readonly vat: number;
  readonly excise: number;
  readonly householdSpending: number;
}

// Il prezzo medio di un litro di benzina, con e senza tasse, in euro al litro. La pagina chiede
// quante tasse ci sono in un litro di benzina: il gasolio non entra nello snapshot.
export interface EuroJourneyFuelPrice {
  readonly withTaxes: number;
  readonly withoutTaxes: number;
}

// La media delle settimane di un anno solare completo: weeks dice quante ne ha pubblicate la fonte.
export interface EuroJourneyFuelYear {
  readonly year: number;
  readonly weeks: number;
  readonly petrol: EuroJourneyFuelPrice;
}

// L'ultima settimana pubblicata, che può cadere in un anno non ancora concluso.
export interface EuroJourneyFuelWeek {
  readonly date: string;
  readonly petrol: EuroJourneyFuelPrice;
}

export interface EuroJourneyFuel {
  readonly years: readonly EuroJourneyFuelYear[];
  readonly latest: EuroJourneyFuelWeek;
}

// Il rendimento medio annuo del titolo di Stato decennale (criterio di convergenza), in percento.
export interface EuroJourneyYield {
  readonly year: number;
  readonly value: number;
}

// Un'aliquota di legge: la data da cui vale (null se era già in vigore all'inizio della serie),
// la misura in percento, la norma che la fissa (con articolo e comma) e l'indirizzo del testo
// ufficiale su cui la si ritrova. Sono parametri curati a mano, non una serie scaricata.
export interface EuroJourneyRate {
  readonly since: string | null;
  readonly rate: number;
  readonly reference: string;
  readonly url: string;
}

export interface EuroJourneyRates {
  readonly vatStandard: readonly EuroJourneyRate[];
  readonly vatReduced: readonly EuroJourneyRate[];
  readonly vatSuperReduced: readonly EuroJourneyRate[];
  readonly governmentBonds: readonly EuroJourneyRate[];
  readonly otherInvestments: readonly EuroJourneyRate[];
  readonly stampDuty: readonly EuroJourneyRate[];
}

// Gli anni che la pagina può raccontare: quelli in cui ci sono sia i redditi sia i consumi.
// breakYears sono tutti gli anni segnati "b" nei redditi di almeno un caso, in ordine: la pagina
// li segna tutti, e ferma i confronti prima del primo.
export interface EuroJourneyCoverage {
  readonly startYear: number;
  readonly latestYear: number;
  readonly breakYears: readonly number[];
}

// La spesa di tutte le amministrazioni pubbliche italiane per funzione (Eurostat gov_10a_exp, S13, TE),
// in milioni di euro, nell'ultimo anno in cui ci sono tutte le voci che la pagina legge. oldAge, survivors
// sono parti di socialProtection (GF10); debt (GF0107) è una parte dei servizi generali.
export interface EuroJourneySpending {
  readonly year: number;
  readonly total: number;
  readonly oldAge: number;
  readonly survivors: number;
  readonly socialProtection: number;
  readonly health: number;
  readonly economy: number;
  readonly education: number;
  readonly debt: number;
}

// Lo stesso single con lo stipendio medio del suo paese (P1_NCH_AW100): costo del lavoro e netto annui in
// euro, come pubblicati.
export interface EuroJourneyCountry {
  readonly geo: string;
  readonly labourCost: number;
  readonly net: number;
}

export interface EuroJourneyCountries {
  readonly year: number;
  readonly eu: EuroJourneyCountry;
  readonly rows: readonly EuroJourneyCountry[];
}

export interface EuroJourneySnapshot {
  readonly source: EuroJourneySource;
  readonly coverage: EuroJourneyCoverage;
  readonly cases: readonly EuroJourneyCase[];
  readonly consumption: readonly EuroJourneyConsumption[];
  readonly spending: EuroJourneySpending;
  readonly countries: EuroJourneyCountries;
  readonly fuel: EuroJourneyFuel;
  readonly bondYields: readonly EuroJourneyYield[];
  readonly rates: EuroJourneyRates;
}

const EURO_JOURNEY_RATE_KEYS = ["vatStandard", "vatReduced", "vatSuperReduced", "governmentBonds", "otherInvestments", "stampDuty"] as const;

// Ogni riga di un elenco è un oggetto con i numeri indicati.
function rowsHaveNumbers(list: unknown, keys: readonly string[]): boolean {
  return Array.isArray(list) && list.every(row => isRecord(row) && hasNumbers(row, keys));
}

const EURO_JOURNEY_LAW_IDS = ["petrolVat", "vatOnExcise"] as const satisfies readonly EuroJourneyLawId[];

// La benzina, con il prezzo al litro con e senza tasse.
function hasFuelPrices(value: Readonly<Record<string, unknown>>): boolean {
  const price = recordAt(value, "petrol");
  return price !== undefined && hasNumbers(price, ["withTaxes", "withoutTaxes"]);
}

// Un'aliquota di legge: data di partenza (o null), misura, norma e indirizzo del testo ufficiale.
function isJourneyRate(value: unknown): boolean {
  return (
    isRecord(value) && (value["since"] === null || typeof value["since"] === "string") && hasNumbers(value, ["rate"]) && hasStrings(value, ["reference", "url"])
  );
}

const EURO_JOURNEY_SPENDING_KEYS = ["year", "total", "oldAge", "survivors", "socialProtection", "health", "economy", "education", "debt"] as const;

function isJourneyCountry(value: unknown): boolean {
  return isRecord(value) && hasStrings(value, ["geo"]) && hasNumbers(value, ["labourCost", "net"]);
}

// Le regole di legge della fonte: le due attese, ciascuna con norma e indirizzo.
function hasJourneyLaws(source: Readonly<Record<string, unknown>>): boolean {
  const laws = source["laws"];
  return Array.isArray(laws) && EURO_JOURNEY_LAW_IDS.every(id => laws.some(law => isRecord(law) && law["id"] === id && hasStrings(law, ["reference", "url"])));
}

export function isEuroJourneySnapshot(value: unknown): value is EuroJourneySnapshot {
  if (!isRecord(value) || !hasRecordArrays(value, ["cases", "consumption", "bondYields"])) return false;
  const source = recordAt(value, "source");
  if (source === undefined || !hasStrings(source, ["label", "retrievedAt"]) || !hasRecordArrays(source, ["datasets"])) return false;
  const datasets = source["datasets"];
  if (!Array.isArray(datasets) || !datasets.every(dataset => isRecord(dataset) && hasStrings(dataset, ["id", "code", "apiUrl", "updated"]))) return false;
  const bulletin = recordAt(source, "oilBulletin");
  if (bulletin === undefined || !hasStrings(bulletin, ["pageUrl", "fileUrl", "latestWeek"])) return false;
  if (!hasJourneyLaws(source)) return false;
  const coverage = recordAt(value, "coverage");
  if (coverage === undefined || !hasNumbers(coverage, ["startYear", "latestYear"])) return false;
  const breakYears = coverage["breakYears"];
  if (!Array.isArray(breakYears) || !breakYears.every(year => typeof year === "number")) return false;
  // Ogni caso ha i suoi anni, e ogni anno i sei importi che la pagina legge riga per riga.
  const cases = value["cases"];
  if (!Array.isArray(cases)) return false;
  for (const item of cases) {
    if (!isRecord(item) || !hasStrings(item, ["id", "code"]) || !hasRecordArrays(item, ["years"])) return false;
    const years = item["years"];
    if (!Array.isArray(years)) return false;
    for (const row of years) {
      if (!isRecord(row) || !hasNumbers(row, ["year", "labourCost", "gross", "employeeContributions", "incomeTax", "familyAllowances", "net"])) return false;
      if (!hasStrings(row, ["flag"])) return false;
    }
  }
  // Consumi, rendimenti e carburante entrano nei calcoli della pagina: un campo mancante
  // diventerebbe un NaN a valle invece di un errore sullo snapshot.
  if (!rowsHaveNumbers(value["consumption"], ["year", "vat", "excise", "householdSpending"])) return false;
  if (!rowsHaveNumbers(value["bondYields"], ["year", "value"])) return false;
  const spending = recordAt(value, "spending");
  if (spending === undefined || !hasNumbers(spending, EURO_JOURNEY_SPENDING_KEYS)) return false;
  const countries = recordAt(value, "countries");
  if (countries === undefined || !hasNumbers(countries, ["year"]) || !hasRecordArrays(countries, ["rows"])) return false;
  const countryRows = countries["rows"];
  if (!isJourneyCountry(countries["eu"]) || !Array.isArray(countryRows) || !countryRows.every(isJourneyCountry)) return false;
  const fuel = recordAt(value, "fuel");
  if (fuel === undefined || !rowsHaveNumbers(fuel["years"], ["year", "weeks"])) return false;
  const fuelYears = fuel["years"];
  if (!Array.isArray(fuelYears) || !fuelYears.every(row => isRecord(row) && hasFuelPrices(row))) return false;
  const latest = recordAt(fuel, "latest");
  if (latest === undefined || !hasStrings(latest, ["date"]) || !hasFuelPrices(latest)) return false;
  const rates = recordAt(value, "rates");
  return (
    rates !== undefined &&
    EURO_JOURNEY_RATE_KEYS.every(key => {
      const list = rates[key];
      return Array.isArray(list) && list.every(isJourneyRate);
    })
  );
}

// ---------------------------------------------------------------------------
// public/data/europe.json — confronti europei (Eurostat)
// ---------------------------------------------------------------------------

// Le grandezze pubblicate nello snapshot: debito, pensioni, popolazione e le funzioni
// di spesa COFOG (TOTAL e GF01–GF10). L'elenco è quello del validatore di sync-europe.
export type EuropeMetric =
  | "debt"
  | "pensions"
  | "populationAverage"
  | "populationJanuary"
  | "TOTAL"
  | "GF01"
  | "GF02"
  | "GF03"
  | "GF04"
  | "GF05"
  | "GF06"
  | "GF07"
  | "GF08"
  | "GF09"
  | "GF10"
  // Le operazioni sul debito pubblico (interessi e costi dei prestiti), un gruppo dentro GF01: solo in % del PIL.
  | "GF0107";

// Quota sul PIL, quota sul totale della spesa, milioni di euro, numero di persone.
export type EuropeUnit = "PC_GDP" | "PC_TOT" | "MIO_EUR" | "NR";

export interface EuropeDataset {
  readonly id: string;
  readonly code: string;
  readonly apiUrl: string;
  readonly updated: string;
  readonly flags: EurostatFlags;
}

export interface EuropeSource {
  readonly label: string;
  readonly retrievedAt: string;
  readonly datasets: readonly EuropeDataset[];
}

// Una singola osservazione: il valore e la nota di qualità Eurostat, stringa vuota
// quando non c'è nessuna nota.
export interface EuropeObservation {
  readonly value: number | null;
  readonly flag: string;
}

// Anno (come stringa di quattro cifre) verso osservazione.
export type EuropeYearSeries = Readonly<Record<string, EuropeObservation>>;

// Codice del paese o dell'aggregato verso la sua serie annuale.
export type EuropeGeoSeries = Readonly<Record<string, EuropeYearSeries>>;

// Non tutte le grandezze hanno tutte le unità: le pensioni non hanno PC_TOT.
export type EuropeUnitSeries = Readonly<Partial<Record<EuropeUnit, EuropeGeoSeries>>>;

export interface EuropeSnapshot {
  readonly source: EuropeSource;
  readonly geographies: Readonly<Record<string, string>>;
  readonly series: Readonly<Partial<Record<EuropeMetric, EuropeUnitSeries>>>;
}

export function isEuropeSnapshot(value: unknown): value is EuropeSnapshot {
  if (!isRecord(value) || !hasRecords(value, ["geographies", "series"])) return false;
  const source = recordAt(value, "source");
  return source !== undefined && hasStrings(source, ["label", "retrievedAt"]) && hasRecordArrays(source, ["datasets"]);
}

// europe.json come viaggia: per ogni paese il primo anno e i valori anno per anno (null dove
// Eurostat non pubblica), con le note di qualità solo dove ci sono. È lo stesso contenuto di
// EuropeSnapshot con un quinto dei byte in meno (65 → 51 KB brotli, sotto i 60 KB per pagina di
// D35): una cella {"value":7.2,"flag":""} per ogni anno pesava più del numero. Lo scrive
// encodeEuropeSnapshot (sync-europe.ts), lo legge decodeEuropeSnapshot (europe-model.ts).
export interface EuropeWireSeries {
  readonly from: number;
  readonly values: readonly (number | null)[];
  readonly flags?: Readonly<Record<string, string>>;
}

export type EuropeWireUnitSeries = Readonly<Partial<Record<EuropeUnit, Readonly<Record<string, EuropeWireSeries>>>>>;

export interface EuropeWireSnapshot {
  readonly source: EuropeSource;
  readonly geographies: Readonly<Record<string, string>>;
  readonly series: Readonly<Partial<Record<EuropeMetric, EuropeWireUnitSeries>>>;
}

export function isEuropeWireSnapshot(value: unknown): value is EuropeWireSnapshot {
  if (!isRecord(value) || !hasRecords(value, ["geographies", "series"])) return false;
  const source = recordAt(value, "source");
  if (source === undefined || !hasStrings(source, ["label", "retrievedAt"]) || !hasRecordArrays(source, ["datasets"])) return false;
  const series = recordAt(value, "series");
  if (series === undefined) return false;
  // Ogni serie di paese ha il suo primo anno e un elenco di valori: la forma vecchia (un oggetto per
  // anno) non passa, e la pagina si ferma con un errore leggibile invece di disegnare buchi.
  return Object.values(series).every(
    units =>
      isRecord(units) &&
      Object.values(units).every(
        geos => isRecord(geos) && Object.values(geos).every(entry => isRecord(entry) && typeof entry["from"] === "number" && Array.isArray(entry["values"]))
      )
  );
}

// public/data/europe-debt.json: la fetta di europe.json che legge il confronto dentro
// /debito-pubblico, nella stessa forma compatta, con solo il debito e la popolazione al 1° gennaio
// (scripts/sync-europe.ts, debtSlice). Il file intero porta tredici voci per servirne una.
export type EuropeDebtSnapshot = EuropeWireSnapshot;

export function isEuropeDebtSnapshot(value: unknown): value is EuropeDebtSnapshot {
  return isEuropeWireSnapshot(value) && Object.keys(value.series).every(metric => metric === "debt" || metric === "populationJanuary");
}

// ---------------------------------------------------------------------------
// public/data/state-spending-regions.json — spesa statale regionalizzata (BDAP)
// ---------------------------------------------------------------------------

// observedAt è nullo quando la tavola non dichiara la data di osservazione.
export interface StateSpendingDataset {
  readonly year: number;
  readonly id: string;
  readonly title: string;
  readonly url: string;
  readonly observedAt: string | null;
}

export interface StateSpendingSource {
  readonly label: string;
  readonly note: string;
  readonly catalogUrl: string;
  readonly retrievedAt: string;
  readonly datasets: readonly StateSpendingDataset[];
}

// Il nome ufficiale della colonna BDAP per ogni misura, come pubblicato.
export interface StateSpendingMeasures {
  readonly perCapita: string;
  readonly total: string;
  readonly gdpShare: string;
}

export type StateSpendingKind = "region" | "area" | "country";

// Anno (come stringa) verso valore: le aree non hanno tutti gli anni.
export interface StateSpendingValues {
  readonly perCapita: Readonly<Record<string, number>>;
  readonly total: Readonly<Record<string, number>>;
  readonly gdpShare: Readonly<Record<string, number>>;
}

export interface StateSpendingTerritory {
  readonly name: string;
  readonly kind: StateSpendingKind;
  readonly values: StateSpendingValues;
}

export interface StateSpendingRegionsSnapshot {
  readonly source: StateSpendingSource;
  readonly years: readonly number[];
  readonly measures: StateSpendingMeasures;
  readonly territories: readonly StateSpendingTerritory[];
}

export function isStateSpendingRegionsSnapshot(value: unknown): value is StateSpendingRegionsSnapshot {
  if (!isRecord(value) || !hasNumberArrays(value, ["years"]) || !hasRecordArrays(value, ["territories"])) return false;
  const source = recordAt(value, "source");
  if (source === undefined || !hasStrings(source, ["label", "note", "catalogUrl", "retrievedAt"]) || !hasRecordArrays(source, ["datasets"])) return false;
  const measures = recordAt(value, "measures");
  return measures !== undefined && hasStrings(measures, ["perCapita", "total", "gdpShare"]);
}

// ---------------------------------------------------------------------------
// public/data/territorial-accounts.json — Conti Pubblici Territoriali
// ---------------------------------------------------------------------------

export interface TerritorialDataset {
  readonly id: string;
  readonly code: string;
  readonly url: string;
  readonly category: string;
  readonly rows: number;
}

// La licenza dei CPT è pubblicata come oggetto (nome, testo, note legali), non come stringa
// come nel catalogo: regioni.ts la legge per nome e per termsUrl.
export interface TerritorialLicense {
  readonly name: string;
  readonly url: string;
  readonly termsUrl: string;
}

// Gli abitanti di ogni territorio vengono da Eurostat (popolazione al 1° gennaio per regione NUTS 2,
// dove Bolzano e Trento sono due regioni come nei CPT): servono solo per i valori per abitante, che
// sono un calcolo del portale.
export interface TerritorialPopulationSource {
  readonly label: string;
  readonly code: string;
  readonly url: string;
  readonly note: string;
}

export interface TerritorialSource {
  readonly label: string;
  readonly note: string;
  readonly catalogUrl: string;
  readonly methodUrl: string;
  readonly license: TerritorialLicense;
  readonly universe: string;
  readonly unit: string;
  readonly retrievedAt: string;
  readonly datasets: readonly TerritorialDataset[];
  readonly population: TerritorialPopulationSource;
}

export type TerritorialLevel = "central" | "regional" | "local";

// Un valore per ogni anno di years, nello stesso ordine; total è la somma dei tre livelli.
export interface TerritorialSeries {
  readonly central: readonly number[];
  readonly regional: readonly number[];
  readonly local: readonly number[];
  readonly total: readonly number[];
}

export type TerritorialMacro = "Centro-Nord" | "Mezzogiorno";

export interface TerritorialRegion {
  readonly code: string;
  readonly name: string;
  readonly macro: TerritorialMacro;
  readonly revenue: TerritorialSeries;
  readonly spending: TerritorialSeries;
  // Gli interessi sul debito contati nella spesa del territorio (categoria «S - 364 - Interessi e
  // altri oneri finanziari» della tavola SP_PA_CE), in milioni come la spesa: i CPT li attribuiscono
  // alla regione di chi detiene i titoli, e il residuo della pagina li toglie (guida CPT, 5.3).
  readonly interest: readonly number[];
  // Abitanti al 1° gennaio di ogni anno di years (Eurostat); null dove Eurostat non pubblica la
  // regione con i confini di oggi (Emilia-Romagna e Marche nel 2000).
  readonly population: readonly (number | null)[];
}

export interface TerritorialAccountsSnapshot {
  readonly source: TerritorialSource;
  readonly years: readonly number[];
  readonly levels: readonly TerritorialLevel[];
  readonly regions: readonly TerritorialRegion[];
}

export function isTerritorialAccountsSnapshot(value: unknown): value is TerritorialAccountsSnapshot {
  if (!isRecord(value) || !hasNumberArrays(value, ["years"]) || !hasStringArrays(value, ["levels"]) || !hasRecordArrays(value, ["regions"])) return false;
  const source = recordAt(value, "source");
  if (source === undefined || !hasStrings(source, ["label", "note", "catalogUrl", "methodUrl", "universe", "unit", "retrievedAt"])) return false;
  if (!hasRecordArrays(source, ["datasets"])) return false;
  const population = recordAt(source, "population");
  if (population === undefined || !hasStrings(population, ["label", "code", "url", "note"])) return false;
  const license = recordAt(source, "license");
  return license !== undefined && hasStrings(license, ["name", "url", "termsUrl"]);
}

// ---------------------------------------------------------------------------
// public/data/comuni.json, comuni-elenco.json e comuni-voci-<regione>.json — pagamenti dei comuni
// (SIOPE), residenti (ISTAT, Eurostat)
// ---------------------------------------------------------------------------

// Un file della fonte, con la data che il server dichiara (Last-Modified): gli indirizzi «last» di
// SIOPE cambiano contenuto, e la data dice quale copia è stata letta.
export interface ComuniSourceFile {
  readonly label: string;
  readonly url: string;
  readonly lastModified: string;
}

export interface ComuniSource {
  readonly label: string;
  readonly note: string;
  readonly url: string;
  readonly license: { readonly name: string; readonly url: string };
  readonly retrievedAt: string;
  readonly files: readonly ComuniSourceFile[];
  // Gli incassi dell'ultimo anno, dallo stesso archivio SIOPE.
  readonly receipts: ComuniSourceFile;
  // I residenti di ogni comune al 1° gennaio dell'anno (ISTAT, POSAS) e l'elenco dei comuni con
  // nome e sigla della provincia (ISTAT).
  readonly residents: ComuniSourceFile;
  readonly registry: ComuniSourceFile;
  // I confini dei comuni (Eurostat GISCO, versione semplificata): chi confina con chi e dove sta sulla mappa.
  readonly borders: ComuniSourceFile;
  // I residenti dell'Italia al 1° gennaio di ogni anno della serie (Eurostat, demo_pjan, che pubblica
  // i dati ISTAT).
  readonly nationalResidents: { readonly label: string; readonly code: string; readonly url: string };
}

// Una parte dei pagamenti per gestione e investimenti: un macroaggregato SIOPE (1.03, 2.02…) con il
// nome del piano dei conti, o «altro», la somma di tutti gli altri. Euro con i centesimi.
export interface ComuniGroup {
  readonly code: string;
  readonly name: string;
  readonly euros: number;
}

// Un titolo fuori dal perimetro della pagina (rimborsi di prestiti, partite di giro…), in euro.
export interface ComuniExcludedTitle {
  readonly title: string;
  readonly name: string;
  readonly euros: number;
}

// Un anno chiuso: pagamenti dei titoli 1 e 2 dei comuni, in euro, e residenti al 1° gennaio
// (Eurostat), senza le regioni di seriesWithout in nessun anno: ogni anno conta gli stessi comuni.
export interface ComuniYear {
  readonly year: number;
  readonly core: number;
  readonly residents: number;
}

export interface ComuniLeftOut {
  readonly region: string;
  readonly missingIn: readonly number[];
}

// Una voce SIOPE di un comune: il codice gestionale e gli euro pagati.
export type ComuniItemRow = readonly [code: string, euros: number];

// Le voci di un comune: le dodici più alte e la somma di tutte le altre, in euro. Poi gli incassi dei
// titoli 0-4 e 6 per fonte, in euro, nell'ordine di INCOME_SOURCES (src/site/comuni-size.ts).
export type TransferBand = 1 | 2 | 3 | 4;

export interface ComuniItems {
  readonly items: readonly ComuniItemRow[];
  readonly rest: number;
  readonly income: readonly number[];
  // I codici ISTAT dei comuni confinanti, dai confini di Eurostat GISCO.
  readonly near: readonly string[];
  // Dove sta sulla mappa d'Italia: per cento della larghezza e dell'altezza della griglia di population-grid.json.
  readonly at: readonly [left: number, top: number];
  // Quanto degli incassi per funzionare viene da altri enti pubblici, in quarti (transferBand); null: non si può dire.
  readonly band: TransferBand | null;
}

// Quanti comuni hanno incassato di più da ogni fonte (topSource in src/site/comuni-size.ts); undecided: quelli
// con troppi incassi da classificare per dirlo.
export interface ComuniTopSources {
  readonly taxes: number;
  readonly state: number;
  readonly regions: number;
  readonly other: number;
  readonly undecided: number;
}

// Un comune confinante, con quello che serve a confrontarlo: residenti ed euro pagati (titoli 1 e 2).
export interface ComuniNeighbour {
  readonly name: string;
  readonly residents: number | null;
  readonly euros: number;
}

// Una classe di grandezza (residenti da from, compreso, a to, escluso; null: senza limite): quanti comuni
// con pagamenti ha e la mediana dei loro euro per residente.
export interface ComuniSize {
  readonly from: number;
  readonly to: number | null;
  readonly count: number;
  readonly median: number;
}

// Per codice SIOPE, la mediana degli euro per residente dei comuni di una classe di grandezza, al
// centesimo: un comune senza pagamenti con quel codice conta 0. Calcolo del portale.
export type ComuniPeerItems = Readonly<Record<string, number>>;

// Il comune d'esempio dello scontrino quando chi legge non ne ha scelto uno.
export interface ComuniExample extends ComuniItems {
  readonly istat: string;
  readonly name: string;
  readonly province: string;
  readonly residents: number;
  readonly euros: number;
  // I nomi ufficiali SIOPE delle voci dell'esempio, per codice.
  readonly names: Readonly<Record<string, string>>;
  // Le stesse voci nel comune di mezzo fra quelli della sua grandezza.
  readonly peers: ComuniPeerItems;
  readonly neighbours: readonly ComuniNeighbour[];
}

export interface ComuniSnapshot {
  readonly source: ComuniSource;
  // L'ultimo anno completo, quello di tutte le domande tranne la storia.
  readonly year: number;
  // Un anno più recente pubblicato ma ancora aperto, lasciato fuori; null se non c'è.
  readonly partialYear: number | null;
  // Euro pagati da tutti i comuni nell'anno: titoli 1 e 2 (core) e tutti i titoli (all).
  readonly core: number;
  readonly all: number;
  // Residenti in Italia al 1° gennaio dell'anno (Eurostat; uguale alla somma dei comuni ISTAT).
  readonly residents: number;
  // Quanti comuni hanno pagamenti nell'anno, e la mediana dei loro euro per residente (non
  // arrotondata): calcolo del portale.
  readonly count: number;
  readonly median: number;
  // Le classi di grandezza, dalla più piccola alla più grande.
  readonly sizes: readonly ComuniSize[];
  readonly groups: readonly ComuniGroup[];
  readonly excluded: readonly ComuniExcludedTitle[];
  // Gli incassi di tutti i comuni per fonte, come in ComuniItems.
  readonly income: readonly number[];
  readonly topSources: ComuniTopSources;
  readonly series: readonly ComuniYear[];
  // Le regioni tolte da tutti gli anni della serie: quelle che il file SIOPE di qualche anno non ha
  // (nel 2023 la Sardegna), con quegli anni. Vuoto se ogni anno ha tutte le regioni.
  readonly seriesWithout: readonly ComuniLeftOut[];
  readonly example: ComuniExample;
}

export function isComuniSnapshot(value: unknown): value is ComuniSnapshot {
  if (!isRecord(value) || !hasNumbers(value, ["year", "core", "all", "residents", "count", "median"])) return false;
  if (value["partialYear"] !== null && typeof value["partialYear"] !== "number") return false;
  const sizes = value["sizes"];
  if (
    !Array.isArray(sizes) ||
    !sizes.every(row => isRecord(row) && hasNumbers(row, ["from", "count", "median"]) && (row["to"] === null || typeof row["to"] === "number"))
  )
    return false;
  if (!hasRecordArrays(value, ["groups", "excluded", "series"]) || !hasRecordArrays(value, ["seriesWithout"])) return false;
  const without = value["seriesWithout"];
  if (
    !Array.isArray(without) ||
    !without.every(
      row => isRecord(row) && hasStrings(row, ["region"]) && Array.isArray(row["missingIn"]) && row["missingIn"].every(year => typeof year === "number")
    )
  )
    return false;
  const series = value["series"];
  if (!Array.isArray(series) || !series.every(row => isRecord(row) && hasNumbers(row, ["year", "core", "residents"]))) return false;
  const source = recordAt(value, "source");
  if (source === undefined || !hasStrings(source, ["label", "note", "url", "retrievedAt"]) || !hasRecordArrays(source, ["files"])) return false;
  if (!hasRecords(source, ["license", "receipts", "residents", "registry", "borders", "nationalResidents"]) || !isIncome(value["income"])) return false;
  const top = recordAt(value, "topSources");
  if (top === undefined || !hasNumbers(top, ["taxes", "state", "regions", "other", "undecided"])) return false;
  const example = recordAt(value, "example");
  return (
    example !== undefined &&
    hasStrings(example, ["istat", "name", "province"]) &&
    hasNumbers(example, ["residents", "euros", "rest"]) &&
    isItemRows(example["items"]) &&
    isIncome(example["income"]) &&
    hasPlace(example) &&
    Array.isArray(example["neighbours"]) &&
    example["neighbours"].every(
      row => isRecord(row) && hasStrings(row, ["name"]) && hasNumbers(row, ["euros"]) && (row["residents"] === null || typeof row["residents"] === "number")
    ) &&
    isRecord(example["names"]) &&
    isRecord(example["peers"]) &&
    Object.values(example["peers"]).every(peer => typeof peer === "number")
  );
}

function isItemRows(value: unknown): value is readonly ComuniItemRow[] {
  return Array.isArray(value) && value.every(row => Array.isArray(row) && row.length === 2 && typeof row[0] === "string" && typeof row[1] === "number");
}

// I confinanti e il punto sulla mappa di un comune.
function hasPlace(value: Readonly<Record<string, unknown>>): boolean {
  const { near, at } = value;
  return (
    (value["band"] === null || [1, 2, 3, 4].some(band => band === value["band"])) &&
    Array.isArray(near) &&
    near.every(istat => typeof istat === "string") &&
    Array.isArray(at) &&
    at.length === 2 &&
    at.every(part => typeof part === "number")
  );
}

function isIncome(value: unknown): value is readonly number[] {
  return Array.isArray(value) && value.length > 0 && value.every(euros => typeof euros === "number");
}

// Un comune nell'elenco: codice ISTAT, nome, sigla della provincia, codice ISTAT della regione,
// residenti al 1° gennaio (null se ISTAT non li pubblica per quel codice) ed euro pagati (titoli 1 e 2).
export type ComuneRow = readonly [istat: string, name: string, province: string, region: string, residents: number | null, euros: number];

// Quanti comuni di un territorio hanno avuto da altri enti pubblici più di metà degli incassi per funzionare.
export interface TransferTerritory {
  // Il codice CPT, come in territorial-accounts.json: Trento (21) e Bolzano (22) sono due territori.
  readonly code: string;
  readonly comuni: number;
  readonly over: number;
  // Dove guarda la lente della mappa: centro, in per cento di larghezza e altezza, e lato in per cento della larghezza.
  readonly view: readonly [left: number, top: number, size: number];
}

export interface ComuniTransfersSnapshot {
  readonly year: number;
  // La stessa lettura di comuni.json, che dichiara le fonti.
  readonly retrievedAt: string;
  readonly count: number;
  readonly over: number;
  // Quanti comuni in ogni quarto (transferBand), dal più basso: con unknown fanno count.
  readonly bands: readonly [number, number, number, number];
  // Comuni in cui gli incassi da classificare basterebbero a cambiare la risposta: non contati in over.
  readonly unknown: number;
  // Quanti sarebbero contando il fondo di solidarietà comunale fra i soldi del comune.
  readonly overWithoutFund: number;
  readonly territories: readonly TransferTerritory[];
}

export function isComuniTransfersSnapshot(value: unknown): value is ComuniTransfersSnapshot {
  if (!isRecord(value) || !hasStrings(value, ["retrievedAt"]) || !hasNumbers(value, ["year", "count", "over", "unknown", "overWithoutFund"])) return false;
  const { territories, bands } = value;
  return (
    Array.isArray(bands) &&
    bands.length === 4 &&
    bands.every(count => typeof count === "number") &&
    Array.isArray(territories) &&
    territories.length === 21 &&
    territories.every(
      row =>
        isRecord(row) &&
        hasStrings(row, ["code"]) &&
        hasNumbers(row, ["comuni", "over"]) &&
        Array.isArray(row["view"]) &&
        row["view"].length === 3 &&
        row["view"].every(part => typeof part === "number")
    )
  );
}

export interface ComuniListSnapshot {
  readonly year: number;
  // La stessa lettura di comuni.json: quando la sync ha scritto i tre file.
  readonly retrievedAt: string;
  readonly rows: readonly ComuneRow[];
}

function isComuneRow(value: unknown): value is ComuneRow {
  return (
    Array.isArray(value) &&
    value.length === 6 &&
    typeof value[0] === "string" &&
    typeof value[1] === "string" &&
    typeof value[2] === "string" &&
    typeof value[3] === "string" &&
    (value[4] === null || typeof value[4] === "number") &&
    typeof value[5] === "number"
  );
}

export function isComuniListSnapshot(value: unknown): value is ComuniListSnapshot {
  if (!isRecord(value) || typeof value["year"] !== "number" || typeof value["retrievedAt"] !== "string") return false;
  const rows = value["rows"];
  return Array.isArray(rows) && rows.every(isComuneRow);
}

// Le voci dei comuni di una regione: per codice ISTAT del comune le voci, e i nomi ufficiali SIOPE di
// tutti i codici che compaiono.
export interface ComuniItemsSnapshot {
  readonly year: number;
  readonly retrievedAt: string;
  readonly region: string;
  readonly names: Readonly<Record<string, string>>;
  // Per codice, la mediana di ogni classe di grandezza, nell'ordine di ComuniSnapshot.sizes.
  readonly peers: Readonly<Record<string, readonly number[]>>;
  readonly comuni: Readonly<Record<string, ComuniItems>>;
}

export function isComuniItemsSnapshot(value: unknown): value is ComuniItemsSnapshot {
  if (!isRecord(value) || typeof value["year"] !== "number" || typeof value["retrievedAt"] !== "string" || typeof value["region"] !== "string") return false;
  const names = recordAt(value, "names");
  const comuni = recordAt(value, "comuni");
  const peers = recordAt(value, "peers");
  if (names === undefined || comuni === undefined || peers === undefined) return false;
  if (!Object.values(peers).every(row => Array.isArray(row) && row.every(peer => typeof peer === "number"))) return false;
  return Object.values(comuni).every(
    entry => isRecord(entry) && typeof entry["rest"] === "number" && isItemRows(entry["items"]) && isIncome(entry["income"]) && hasPlace(entry)
  );
}

// ---------------------------------------------------------------------------
// Lo stato dell'applicazione e i nodi della pagina
// ---------------------------------------------------------------------------

// Il livello intermedio aperto dentro un dettaglio del diagramma di flusso.
export interface AccountChild {
  readonly parentId: AccountDetailId;
  readonly code: string;
}

// I filtri del catalogo, sempre stringhe: vuota significa "nessun filtro".
export interface CatalogFilters {
  search: string;
  content: string;
  theme: string;
  cadence: string;
}

// Lo stato condiviso da tutte le pagine. I campi sono scrivibili: è il punto in cui il
// sito tiene che cosa è stato caricato e che cosa sta guardando chi legge.
export interface AppState {
  catalog: CatalogSnapshot | null;
  // Il catalogo senza le pubblicazioni, per il primo disegno di /catalogo; catalog arriva dopo.
  catalogIndex: CatalogIndexSnapshot | null;
  // Il catalogo completo mentre arriva: chi lo chiede due volte aspetta la stessa richiesta.
  catalogRequest: Promise<CatalogSnapshot> | null;
  atlas: AtlasSnapshot | null;
  accounts: StateAccountSnapshot | null;
  analyses: AnalysesSnapshot | null;
  households: HouseholdsSnapshot | null;
  debt: DebtSnapshot | null;
  inflation: InflationSnapshot | null;
  inflationIndex: Readonly<Record<string, number>> | null;
  inflationBaseYear: number | null;
  displaySeries: readonly StateAccountRow[];
  valueMode: ValueMode;
  accountYear: number | null;
  analysisYear: number | null;
  driverCompareYear: number | null;
  inflationPanelDismissed: boolean;
  driverMeasure: DriverMeasure;
  explorerId: ExplorerId;
  explorerSelections: Partial<Record<ExplorerSelectionId, SceneSelection>>;
  historyMeasure: AccountMeasure;
  accountDetail: AccountDetailId | null;
  accountChild: AccountChild | null;
  accountLeaf: string | null;
  mode: CatalogMode;
  visible: number;
  filters: CatalogFilters;
}

// I nodi della pagina cercati una volta sola dopo che l'intestazione è stata disegnata.
// Ogni pagina ne ha solo una parte: gli altri sono null, e chi li usa lo sa dal tipo.
export interface PageElements {
  readonly navToggle: HTMLButtonElement | null;
  readonly primaryNav: HTMLElement | null;
  readonly themeStrip: HTMLElement | null;
  readonly form: HTMLFormElement | null;
  readonly search: HTMLInputElement | null;
  readonly contentFilter: HTMLSelectElement | null;
  readonly themeFilter: HTMLSelectElement | null;
  readonly cadenceFilter: HTMLSelectElement | null;
  readonly resultCount: HTMLElement | null;
  readonly resultLabel: HTMLElement | null;
  readonly grid: HTMLElement | null;
  readonly empty: HTMLElement | null;
  readonly loadMore: HTMLButtonElement | null;
  readonly reset: HTMLButtonElement | null;
  readonly dialog: HTMLDialogElement | null;
  readonly dialogContent: HTMLElement | null;
  readonly atlasGrid: HTMLElement | null;
  readonly atlasMethod: HTMLElement | null;
  readonly accountYear: HTMLSelectElement | null;
  readonly accountEdition: HTMLElement | null;
  readonly valueModeSwitch: HTMLElement | null;
  readonly sankeyBack: HTMLButtonElement | null;
  readonly accountSankey: HTMLElement | null;
  readonly sankeySummary: HTMLElement | null;
  readonly sankeyDetail: HTMLElement | null;
  readonly detailClose: HTMLButtonElement | null;
  readonly detailCopy: HTMLElement | null;
  readonly detailChart: HTMLElement | null;
  readonly detailChartSummary: HTMLElement | null;
  readonly detailBreakdown: HTMLElement | null;
  readonly accountSourceLinks: HTMLElement | null;
  readonly historyMeasure: HTMLSelectElement | null;
  readonly historyExplanation: HTMLElement | null;
  readonly historyChart: HTMLElement | null;
  readonly historySummary: HTMLElement | null;
  readonly historyComparison: HTMLElement | null;
  readonly analysisYear: HTMLSelectElement | null;
  readonly analysisCompareYear: HTMLSelectElement | null;
  readonly driverMeasure: HTMLSelectElement | null;
  readonly driverExplanation: HTMLElement | null;
  readonly driverSummary: HTMLElement | null;
  readonly driverList: HTMLElement | null;
  readonly analysisProvenance: HTMLElement | null;
  readonly inflationExample: HTMLElement | null;
  readonly inflationSource: HTMLElement | null;
  readonly inflationPanel: HTMLElement | null;
  readonly inflationPanelClose: HTMLButtonElement | null;
  readonly analysisDeck: HTMLElement | null;
  readonly analysisPlayground: HTMLElement | null;
  readonly playgroundNumber: HTMLElement | null;
  readonly playgroundTitle: HTMLElement | null;
  readonly playgroundLead: HTMLElement | null;
  readonly playgroundControls: HTMLElement | null;
  readonly playgroundStage: HTMLElement | null;
  readonly playgroundReadout: HTMLElement | null;
  readonly playgroundBoundary: HTMLElement | null;
  readonly playgroundSource: HTMLElement | null;
  readonly error: HTMLElement | null;
}

// ---------------------------------------------------------------------------
// public/data/savings-debt.json — risparmio, debito e prestiti fra settori (Eurostat)
// ---------------------------------------------------------------------------

// Un anno dei conti per settore (Eurostat nasa_10_nf_tr, B9: accreditamento o indebitamento netto),
// in milioni di euro correnti, come pubblicati. Positivo: il settore ha prestato agli altri (ha messo
// da parte più di quanto ha investito); negativo: ha preso in prestito. restOfWorld è il resto del mondo
// visto dal paese: positivo quando l'estero presta al paese. gdp è il PIL dello stesso anno (nama_10_gdp,
// B1GQ), per dire le cifre in euro ogni 100 di PIL.
export interface SectorBalanceRow {
  readonly year: number;
  readonly households: number;
  readonly corporations: number;
  readonly government: number;
  readonly restOfWorld: number;
  readonly gdp: number;
}

// Un paese UE in un anno: debito pubblico in % del PIL come pubblicato (gov_10dd_edpt1), risparmio
// lordo dell'economia (S1) e delle amministrazioni pubbliche (S13) e PIL, in milioni di euro. flag
// raccoglie le note Eurostat delle quattro cifre (p provvisorio, e stimato), vuoto se non ce ne sono.
export interface SavingCountryRow {
  readonly geo: string;
  readonly debt: number;
  readonly nationalSaving: number;
  readonly governmentSaving: number;
  readonly gdp: number;
  readonly flag: string;
}

// Le attività finanziarie delle famiglie (nasa_10_f_bs, S14_S15, consistenze a fine anno, milioni di
// euro): il totale (F) e le voci che la pagina mostra; il resto è il totale meno queste quattro.
export interface HouseholdFinancialAssets {
  readonly total: number;
  readonly deposits: number;
  readonly debtSecurities: number;
  readonly sharesAndFunds: number;
  readonly insurancePensions: number;
}

// Quanto risparmiano le famiglie ogni 100 euro di reddito (nasa_10_ki, SRG_S14_S15): il tasso di risparmio
// lordo come pubblicato, Italia e UE-27 negli anni che hanno tutte e due le cifre.
export interface ItalyEuYear {
  readonly year: number;
  readonly italy: number;
  readonly eu: number;
}

export interface HouseholdRateCountry {
  readonly geo: string;
  readonly rate: number;
  readonly flag: string;
}

// Milioni di euro di ogni anno; price è l'indice dei prezzi dei consumi delle famiglie (2015 = 100).
export interface HouseholdBudgetYear {
  readonly year: number;
  readonly income: number;
  readonly spending: number;
  readonly price: number;
}

export interface HouseholdBondsYear {
  readonly year: number;
  readonly millions: number;
}

export interface SavingsDebtDataset extends EurostatDatasetRef {
  readonly updated: string;
}

export interface SavingsDebtSource {
  readonly label: string;
  readonly note: string;
  readonly url: string;
  readonly retrievedAt: string;
  readonly datasets: readonly SavingsDebtDataset[];
}

export interface SavingsDebtSnapshot {
  readonly source: SavingsDebtSource;
  // Il codice Eurostat dell'area dell'euro letta (EA21 dal 2026: con la Bulgaria).
  readonly euroArea: string;
  readonly balances: {
    readonly italy: readonly SectorBalanceRow[];
    readonly euroArea: readonly SectorBalanceRow[];
  };
  // L'ultimo anno in cui tutti gli Stati UE tranne al più uno hanno le quattro cifre; missing sono gli
  // Stati che quell'anno non le hanno (la Bulgaria non pubblica il risparmio per settore).
  readonly countries: {
    readonly year: number;
    readonly rows: readonly SavingCountryRow[];
    readonly missing: readonly string[];
  };
  readonly households: {
    readonly year: number;
    readonly italy: HouseholdFinancialAssets;
    readonly euroArea: HouseholdFinancialAssets;
  };
  readonly householdRate: {
    readonly years: readonly ItalyEuYear[];
    // Gli anni in cui Eurostat segnala un'interruzione (b) nella serie italiana.
    readonly italyBreaks: readonly number[];
    // I paesi UE nell'ultimo anno di years; missing sono quelli che quell'anno non hanno la cifra.
    readonly countries: readonly HouseholdRateCountry[];
    readonly missing: readonly string[];
  };
  // I titoli pubblici italiani in mano alle famiglie a fine anno, a valore di mercato (nasq_10_f_cp).
  readonly householdBonds: readonly HouseholdBondsYear[];
  // Reddito e consumi delle famiglie: la differenza è il risparmio. breaks: gli anni segnati da un'interruzione (b).
  readonly householdBudget: { readonly years: readonly HouseholdBudgetYear[]; readonly breaks: readonly number[] };
  // Interessi passivi delle amministrazioni pubbliche ogni 100 euro di PIL (gov_10a_main, D41PAY).
  readonly interest: { readonly years: readonly ItalyEuYear[]; readonly italyBreaks: readonly number[] };
}

export function isSavingsDebtSnapshot(value: unknown): value is SavingsDebtSnapshot {
  if (!isRecord(value) || !isExternalSource(value, "source") || typeof value["euroArea"] !== "string") return false;
  const balances = recordAt(value, "balances");
  const countries = recordAt(value, "countries");
  const households = recordAt(value, "households");
  const rate = recordAt(value, "householdRate");
  const interest = recordAt(value, "interest");
  const budget = recordAt(value, "householdBudget");
  const assets = ["total", "deposits", "debtSecurities", "sharesAndFunds", "insurancePensions"];
  const italy = households === undefined ? undefined : recordAt(households, "italy");
  const area = households === undefined ? undefined : recordAt(households, "euroArea");
  return (
    balances !== undefined &&
    hasRecordArrays(balances, ["italy", "euroArea"]) &&
    countries !== undefined &&
    hasNumbers(countries, ["year"]) &&
    hasRecordArrays(countries, ["rows"]) &&
    hasStringArrays(countries, ["missing"]) &&
    households !== undefined &&
    hasNumbers(households, ["year"]) &&
    italy !== undefined &&
    hasNumbers(italy, assets) &&
    area !== undefined &&
    hasNumbers(area, assets) &&
    rate !== undefined &&
    hasRecordArrays(rate, ["years", "countries"]) &&
    hasStringArrays(rate, ["missing"]) &&
    hasRecordArrays(value, ["householdBonds"]) &&
    interest !== undefined &&
    hasRecordArrays(interest, ["years"]) &&
    budget !== undefined &&
    hasRecordArrays(budget, ["years"])
  );
}

// ---------------------------------------------------------------------------
// public/data/population-grid.json: gli abitanti d'Italia in quadrati di 1 km (scripts/sync-population-grid.ts)
// ---------------------------------------------------------------------------

export interface PopulationGridSource {
  readonly label: string;
  readonly note: string;
  // L'archivio Eurostat (GISCO) e il file letto dentro l'archivio.
  readonly url: string;
  readonly file: string;
  readonly retrievedAt: string;
  readonly license: string;
  readonly licenseUrl: string;
}

export interface PopulationGridSnapshot {
  readonly source: PopulationGridSource;
  // L'anno del censimento.
  readonly year: number;
  // L'angolo a nord-ovest della griglia, in chilometri della proiezione EPSG:3035: east è il bordo
  // sinistro della prima colonna, north il bordo inferiore della prima riga.
  readonly origin: { readonly east: number; readonly north: number };
  readonly width: number;
  readonly height: number;
  // Una riga per chilometro da nord a sud. Un numero da zero in su sono gli abitanti di un quadrato, da
  // ovest a est; un numero negativo -n salta n quadrati che non sono in Italia.
  readonly rows: readonly (readonly number[])[];
  readonly totals: {
    readonly squares: number;
    // La terra emersa dei quadrati, in km² (un quadrato sulla costa ne ha meno di uno).
    readonly land: number;
    readonly residents: number;
    // Gli abitanti che la fonte non colloca in un quadrato e quelli dei quadrati di confine, che contano
    // anche chi abita oltre: non sono disegnati.
    readonly unallocated: number;
    readonly border: { readonly squares: number; readonly residents: number };
  };
  // Quanti quadrati e quanta terra bastano per arrivare a questa parte degli abitanti, dai più abitati.
  readonly shares: readonly { readonly share: number; readonly squares: number; readonly land: number; readonly threshold: number }[];
  // I quadrati senza residenti.
  readonly empty: { readonly squares: number; readonly land: number };
}

export function isPopulationGridSnapshot(value: unknown): value is PopulationGridSnapshot {
  if (!isRecord(value) || !hasNumbers(value, ["year", "width", "height"]) || !hasRecordArrays(value, ["shares"])) return false;
  const source = recordAt(value, "source");
  const origin = recordAt(value, "origin");
  const totals = recordAt(value, "totals");
  const empty = recordAt(value, "empty");
  if (source === undefined || !hasStrings(source, ["label", "note", "url", "file", "retrievedAt", "license", "licenseUrl"])) return false;
  if (origin === undefined || !hasNumbers(origin, ["east", "north"]) || empty === undefined || !hasNumbers(empty, ["squares", "land"])) return false;
  if (totals === undefined || !hasNumbers(totals, ["squares", "land", "residents", "unallocated"])) return false;
  const border = recordAt(totals, "border");
  const rows = value["rows"];
  return (
    border !== undefined &&
    hasNumbers(border, ["squares", "residents"]) &&
    Array.isArray(rows) &&
    rows.every(row => Array.isArray(row) && row.every(cell => typeof cell === "number"))
  );
}

// public/data/income-map.json: reddito e stipendio medio dichiarati in ogni comune e a quale comune
// appartiene ogni quadrato della griglia (scripts/sync-income-map.ts)

// Nome, sigla della provincia, chi dichiara un reddito, reddito complessivo medio, chi ha un reddito da
// lavoro dipendente e assimilati, il suo importo medio. Gli importi sono in euro, lordi, arrotondati.
export type IncomeMapComune = readonly [name: string, province: string, taxpayers: number, income: number, employees: number, salary: number];

export interface IncomeMapSnapshot {
  readonly source: {
    readonly label: string;
    readonly url: string;
    readonly catalog: string;
    readonly bordersLabel: string;
    readonly bordersUrl: string;
    readonly retrievedAt: string;
  };
  readonly taxYear: number;
  // La griglia è quella di population-grid.json: stesso angolo, stesse misure.
  readonly origin: { readonly east: number; readonly north: number };
  readonly width: number;
  readonly height: number;
  readonly comuni: readonly IncomeMapComune[];
  // Una riga per chilometro da nord a sud: coppie «comune, quanti quadrati» sui soli quadrati italiani, da
  // ovest a est. Il comune è l'indice in `comuni`, -1 per un isolotto che non ne ha.
  readonly rows: readonly (readonly number[])[];
  // Le medie nazionali, su tutto il file, anche i contribuenti senza un comune.
  readonly italy: { readonly taxpayers: number; readonly income: number; readonly employees: number; readonly salary: number };
  // I comuni troppo piccoli per avere il centro di un quadrato: non si vedono sulla mappa.
  readonly hidden: number;
}

export function isIncomeMapSnapshot(value: unknown): value is IncomeMapSnapshot {
  if (!isRecord(value) || !hasNumbers(value, ["taxYear", "width", "height", "hidden"])) return false;
  const source = recordAt(value, "source");
  const origin = recordAt(value, "origin");
  const italy = recordAt(value, "italy");
  const { comuni, rows } = value;
  return (
    source !== undefined &&
    hasStrings(source, ["label", "url", "catalog", "bordersLabel", "bordersUrl", "retrievedAt"]) &&
    origin !== undefined &&
    hasNumbers(origin, ["east", "north"]) &&
    italy !== undefined &&
    hasNumbers(italy, ["taxpayers", "income", "employees", "salary"]) &&
    Array.isArray(comuni) &&
    comuni.every(
      item => Array.isArray(item) && item.length === 6 && item.every((cell, index) => (index < 2 ? typeof cell === "string" : typeof cell === "number"))
    ) &&
    Array.isArray(rows) &&
    rows.every(row => Array.isArray(row) && row.length % 2 === 0 && row.every(cell => typeof cell === "number"))
  );
}

// --- Italiani all'estero (/italiani-nel-mondo, scripts/sync-italians-abroad.ts) ---

// Codice ISO del paese, 1 se è in Europa, il punto sulla carta, i residenti a fine anno e, regione per
// regione, gli iscritti al 1° gennaio.
export type AbroadCountry = readonly [iso: string, europe: number, longitude: number, latitude: number, residents: number, byRegion: readonly number[]];

// Le forme dei paesi per il rilievo di /italiani-nel-mondo (scripts/build-world-shapes.ts).
export interface WorldRaster {
  readonly width: number;
  readonly height: number;
  // Coppie «paese, quanti quadrati di fila», riga dopo riga da nord: 0 è il mare, gli altri numeri sono il
  // posto del paese in `ids` contando da uno.
  readonly runs: readonly number[];
}

export interface WorldShapes {
  readonly source: { readonly label: string; readonly url: string; readonly retrievedAt: string };
  // I codici ISO dei paesi e dei territori disegnati.
  readonly ids: readonly string[];
  readonly world: WorldRaster;
  readonly europe: WorldRaster;
}

function isWorldRaster(value: unknown): value is WorldRaster {
  if (!isRecord(value) || !hasNumbers(value, ["width", "height"])) return false;
  const { width, height, runs } = value;
  if (typeof width !== "number" || typeof height !== "number" || !Array.isArray(runs) || runs.length % 2 !== 0) return false;
  let cells = 0;
  for (const [index, run] of runs.entries()) {
    if (typeof run !== "number") return false;
    if (index % 2 === 1) cells += run;
  }
  return cells === width * height;
}

export function isWorldShapes(value: unknown): value is WorldShapes {
  if (!isRecord(value)) return false;
  const source = recordAt(value, "source");
  const { ids, world, europe } = value;
  return (
    source !== undefined &&
    hasStrings(source, ["label", "url", "retrievedAt"]) &&
    Array.isArray(ids) &&
    ids.every(id => typeof id === "string") &&
    isWorldRaster(world) &&
    isWorldRaster(europe)
  );
}

export interface ItaliansAbroadSnapshot {
  readonly source: {
    readonly label: string;
    readonly url: string;
    readonly balanceUrl: string;
    readonly regionsUrl: string;
    readonly bornUrl: string;
    readonly placesUrl: string;
    readonly residentsUrl: string;
    readonly graduatesUrl: string;
    readonly residentGraduatesUrl: string;
    readonly retrievedAt: string;
  };
  readonly year: number;
  // Al 31 dicembre e al 1° gennaio dell'anno.
  readonly total: number;
  readonly start: number;
  // Chi si è trasferito dall'Italia all'estero e chi è tornato, anno per anno; l'ultimo è l'anno dello snapshot.
  readonly moves: readonly { readonly year: number; readonly left: number; readonly returned: number }[];
  // Chi è partito nell'anno, per età: il posto nell'elenco è l'età in anni compiuti.
  readonly leaversByAge: readonly number[];
  // Dove è andato chi è partito nell'anno: codice ISO e persone, dal paese con più arrivi.
  readonly leaversTo: readonly (readonly [iso: string, people: number])[];
  // Laureati ogni 100 cittadini italiani della stessa età (da from a to anni): chi è partito nell'anno (ISTAT)
  // e chi vive in Italia (Eurostat).
  readonly graduates: {
    readonly from: number;
    readonly to: number;
    readonly leavers: readonly { readonly year: number; readonly share: number }[];
    readonly residents: readonly { readonly year: number; readonly share: number }[];
  };
  readonly born: { readonly year: number; readonly italy: number; readonly abroad: number };
  readonly regions: readonly string[];
  // Gli abitanti di ogni regione al 1° gennaio dell'anno (Eurostat), nell'ordine di regions.
  readonly regionResidents: readonly number[];
  // Dal paese con più italiani.
  readonly countries: readonly AbroadCountry[];
}

export function isItaliansAbroadSnapshot(value: unknown): value is ItaliansAbroadSnapshot {
  if (!isRecord(value) || !hasNumbers(value, ["year", "total", "start"])) return false;
  const source = recordAt(value, "source");
  const born = recordAt(value, "born");
  const { regions, countries, moves, leaversByAge, leaversTo, regionResidents } = value;
  const graduates = recordAt(value, "graduates");
  const shares = (list: unknown): boolean =>
    Array.isArray(list) && list.length > 0 && list.every((item: unknown) => isRecord(item) && hasNumbers(item, ["year", "share"]));
  const allNumbers = (list: unknown): list is readonly number[] => Array.isArray(list) && list.length > 0 && list.every(cell => typeof cell === "number");
  return (
    source !== undefined &&
    hasStrings(source, [
      "label",
      "url",
      "balanceUrl",
      "regionsUrl",
      "bornUrl",
      "placesUrl",
      "residentsUrl",
      "graduatesUrl",
      "residentGraduatesUrl",
      "retrievedAt"
    ]) &&
    born !== undefined &&
    hasNumbers(born, ["year", "italy", "abroad"]) &&
    graduates !== undefined &&
    hasNumbers(graduates, ["from", "to"]) &&
    shares(graduates["leavers"]) &&
    shares(graduates["residents"]) &&
    Array.isArray(moves) &&
    moves.length > 0 &&
    moves.every((item: unknown) => isRecord(item) && hasNumbers(item, ["year", "left", "returned"])) &&
    allNumbers(leaversByAge) &&
    Array.isArray(leaversTo) &&
    leaversTo.length > 0 &&
    leaversTo.every((item: unknown) => Array.isArray(item) && item.length === 2 && typeof item[0] === "string" && typeof item[1] === "number") &&
    Array.isArray(regions) &&
    allNumbers(regionResidents) &&
    regionResidents.length === regions.length &&
    regions.every(region => typeof region === "string") &&
    Array.isArray(countries) &&
    countries.length > 0 &&
    countries.every((item: unknown) => {
      if (!Array.isArray(item) || item.length !== 6) return false;
      const iso: unknown = item[0];
      const numbers: readonly unknown[] = item.slice(1, 5);
      const parts: unknown = item[5];
      return (
        typeof iso === "string" &&
        numbers.every(cell => typeof cell === "number") &&
        Array.isArray(parts) &&
        parts.length === regions.length &&
        parts.every(cell => typeof cell === "number")
      );
    })
  );
}

// ---------------------------------------------------------------------------
// public/data/wages.json — stipendi medi e prezzi al consumo (Eurostat), scripts/sync-wages.ts
// ---------------------------------------------------------------------------

export interface YearPoint {
  readonly year: number;
  readonly value: number;
  readonly flag: string;
}

export interface YearPair {
  readonly italy: readonly YearPoint[];
  readonly eu27: readonly YearPoint[];
}

export interface WagesSnapshot {
  readonly source: {
    readonly label: string;
    readonly note: string;
    readonly url: string;
    readonly retrievedAt: string;
    readonly datasets: readonly { readonly id: string; readonly code: string; readonly label: string; readonly apiUrl: string; readonly updated: string }[];
  };
  // Euro lordi l'anno per dipendente, equivalente a tempo pieno.
  readonly wages: YearPair;
  // Indice, 2015 = 100.
  readonly prices: YearPair;
}

export function isWagesSnapshot(value: unknown): value is WagesSnapshot {
  if (!isRecord(value) || !isExternalSource(value, "source")) return false;
  const wages = recordAt(value, "wages");
  const prices = recordAt(value, "prices");
  return wages !== undefined && prices !== undefined && hasRecordArrays(wages, ["italy", "eu27"]) && hasRecordArrays(prices, ["italy", "eu27"]);
}

// ---------------------------------------------------------------------------
// public/data/public-spending.json — la spesa pubblica per funzione (Eurostat), scripts/sync-public-spending.ts
// ---------------------------------------------------------------------------

// Il totale, poi le voci: la vecchiaia e i superstiti, insieme, sono la voce delle pensioni.
export const SPENDING_SERIES = ["total", "oldAge", "survivors", "health", "school", "interest"] as const;
export type SpendingSeries = (typeof SPENDING_SERIES)[number];

export interface PublicSpendingSnapshot {
  readonly source: WagesSnapshot["source"];
  // Milioni di euro, tutte le amministrazioni pubbliche.
  readonly series: Readonly<Record<SpendingSeries, YearPair>>;
}

export function isPublicSpendingSnapshot(value: unknown): value is PublicSpendingSnapshot {
  if (!isRecord(value) || !isExternalSource(value, "source")) return false;
  const series = recordAt(value, "series");
  if (series === undefined) return false;
  return SPENDING_SERIES.every(id => {
    const pair = recordAt(series, id);
    return pair !== undefined && hasRecordArrays(pair, ["italy", "eu27"]);
  });
}

// ---------------------------------------------------------------------------
// public/data/tax-items.json — tasse e contributi per voce, Italia e UE-27, in % del PIL (Eurostat
// gov_10a_taxag, S13), scripts/sync-tax-items.ts
// ---------------------------------------------------------------------------

export const TAX_ITEM_KEYS = ["total", "contributions", "personal", "vat", "corporate"] as const;
export type TaxItemKey = (typeof TAX_ITEM_KEYS)[number];

export interface TaxItemPoint {
  readonly year: number;
  readonly value: number;
  // Il flag della fonte (p = provvisorio), "" se non c'è.
  readonly flag: string;
}

export interface TaxItemPair {
  readonly italy: readonly TaxItemPoint[];
  readonly eu27: readonly TaxItemPoint[];
}

export interface TaxItemsSnapshot {
  readonly source: {
    readonly label: string;
    readonly note: string;
    readonly url: string;
    readonly retrievedAt: string;
    readonly datasets: readonly { readonly id: string; readonly code: string; readonly label: string; readonly apiUrl: string; readonly updated: string }[];
  };
  readonly items: Readonly<Record<TaxItemKey, TaxItemPair>>;
}

export function isTaxItemsSnapshot(value: unknown): value is TaxItemsSnapshot {
  if (!isRecord(value) || !isExternalSource(value, "source")) return false;
  const items = recordAt(value, "items");
  return (
    items !== undefined &&
    TAX_ITEM_KEYS.every(key => {
      const pair = recordAt(items, key);
      return pair !== undefined && hasRecordArrays(pair, ["italy", "eu27"]);
    })
  );
}

// ---------------------------------------------------------------------------
// public/data/growth-rates.json — PIL reale per abitante e per ora lavorata (Eurostat), scripts/sync-growth-rates.ts
// ---------------------------------------------------------------------------

// Un valore per anno di years (null dove manca) e i flag della fonte solo dove ci sono.
export interface AnnualSeries {
  readonly values: readonly (number | null)[];
  readonly flags: Readonly<Record<string, string>>;
}

export interface GrowthRatesSnapshot {
  readonly source: WagesSnapshot["source"];
  readonly years: readonly number[];
  // Euro a prezzi del 2020 per abitante: i 27 paesi e l'UE-27.
  readonly perPerson: Readonly<Record<string, AnnualSeries>>;
  // Indice, 2020 = 100: Italia e UE-27.
  readonly perHour: Readonly<Record<string, AnnualSeries>>;
}

export function isGrowthRatesSnapshot(value: unknown): value is GrowthRatesSnapshot {
  if (!isRecord(value) || !isExternalSource(value, "source") || !Array.isArray(value["years"])) return false;
  return ["perPerson", "perHour"].every(name => {
    const block = recordAt(value, name);
    return block !== undefined && Object.values(block).every(item => isRecord(item) && Array.isArray(item["values"]) && isRecord(item["flags"]));
  });
}

// ---------------------------------------------------------------------------
// public/data/inactivity.json — perché le persone inattive non lavorano (ISTAT) e tasso di
// disoccupazione (Eurostat), scripts/sync-inactivity.ts
// ---------------------------------------------------------------------------

export const INACTIVITY_REASONS = ["study", "family", "retired", "waiting", "discouraged", "other"] as const;
export type InactivityReason = (typeof INACTIVITY_REASONS)[number];

// Migliaia di persone da 15 a 64 anni per motivo dichiarato, non destagionalizzate.
export interface InactivityQuarter {
  readonly quarter: string;
  readonly women: Readonly<Record<InactivityReason, number>>;
  readonly men: Readonly<Record<InactivityReason, number>>;
}

export interface InactivitySnapshot {
  readonly source: {
    readonly label: string;
    readonly note: string;
    readonly url: string;
    readonly retrievedAt: string;
    readonly datasets: readonly { readonly id: "reasons" | "unemploymentRate"; readonly code: string; readonly apiUrl: string; readonly updated?: string }[];
  };
  readonly quarters: readonly InactivityQuarter[];
  // Il tasso per trimestre («2026-Q2»), in % delle forze di lavoro da 15 a 74 anni, destagionalizzato.
  readonly unemployment: Readonly<Record<string, number>>;
}

export function isInactivitySnapshot(value: unknown): value is InactivitySnapshot {
  if (!isRecord(value) || !isExternalSource(value, "source") || !hasRecordArrays(value, ["quarters"])) return false;
  const rates = recordAt(value, "unemployment");
  return rates !== undefined && hasNumbers(rates, Object.keys(rates));
}

// ---------------------------------------------------------------------------
// public/data/transaction-tax.json — l'imposta sulle transazioni finanziarie, la «Tobin tax»: aliquote di
// legge e incassi del Dipartimento delle Finanze, copiati a mano, scripts/sync-transaction-tax.ts
// ---------------------------------------------------------------------------

// «law»: aliquota in vigore. «passed»: approvata dal Parlamento, vale dal 1° gennaio di quell'anno.
export type TaxRateStatus = "law" | "passed";

// Le aliquote sui trasferimenti di azioni, in % del valore dell'acquisto, valide dal 1° gennaio dell'anno.
export interface TransactionTaxRate {
  readonly year: number;
  readonly status: TaxRateStatus;
  // Mercati regolamentati e sistemi multilaterali di negoziazione: la metà dell'aliquota ordinaria.
  readonly onExchange: number;
  readonly offExchange: number;
  readonly reference: string;
  readonly url: string;
}

export interface TransactionTaxSnapshot {
  readonly source: {
    readonly label: string;
    readonly note: string;
    readonly url: string;
    readonly retrievedAt: string;
    readonly datasets: readonly { readonly id: "revenue" | "law" | "budgetLaw" | "bill"; readonly code: string; readonly url: string }[];
  };
  // Sotto questa capitalizzazione media (milioni di euro) le azioni quotate non pagano.
  readonly capitalisationThreshold: number;
  readonly rates: readonly TransactionTaxRate[];
  // La stima del governo sull'aliquota di quell'anno, milioni di euro l'anno, sulle sole azioni: base è la
  // previsione dell'anno prima, extra quello che si aggiunge.
  readonly forecast: { readonly year: number; readonly base: number; readonly extra: number; readonly url: string };
  // Accertamenti dell'anno intero, milioni di euro, con il bollettino da cui vengono.
  readonly yearly: readonly { readonly year: number; readonly millions: number; readonly url: string }[];
  // Accertamenti mese per mese, da gennaio, milioni di euro: l'ultimo anno e quello prima.
  readonly monthly: {
    readonly year: number;
    readonly url: string;
    readonly millions: readonly number[];
    readonly yearBefore: readonly number[];
  };
}

function isNumberList(value: unknown): boolean {
  return Array.isArray(value) && value.every(item => typeof item === "number");
}

export function isTransactionTaxSnapshot(value: unknown): value is TransactionTaxSnapshot {
  if (!isRecord(value) || !isExternalSource(value, "source") || !hasRecordArrays(value, ["rates", "yearly"])) return false;
  const monthly = recordAt(value, "monthly");
  const forecast = recordAt(value, "forecast");
  if (forecast === undefined || !hasNumbers(forecast, ["year", "base", "extra"])) return false;
  return hasNumbers(value, ["capitalisationThreshold"]) && monthly !== undefined && isNumberList(monthly["millions"]) && isNumberList(monthly["yearBefore"]);
}
