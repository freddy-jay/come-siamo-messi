// Il contesto dell'applicazione: lo stato condiviso, i nodi della pagina, il registro
// degli interruttori euro/quota e i pannelli interattivi. Nasce una volta sola in app.ts
// e viaggia esplicitamente da una funzione all'altra, così nessun modulo tiene stato
// mutabile in cima al file e chi legge una funzione vede da dove arriva quello che tocca.

import { must, mustBe } from "./errors.ts";
import type { AppState, PageElements, PlaygroundController, PlaygroundId, UnitKey, UnitMode } from "./types.ts";
// Solo tipi: a runtime charts.ts e home.ts importano il contesto, non il contrario.
import type { CategoryBarsState, StackState, TimeLineState } from "./app/charts.ts";
import type { ControlHostState } from "./app/controls.ts";
import type { SankeyKeyboardState } from "./app/home.ts";

// Quante schede alla volta nel catalogo: è il valore di partenza di state.visible, che
// poi pageSize() adegua alla larghezza della finestra.
const PAGE_SIZE = 12;

// Quale modo (euro o quota) ha scelto ogni scheda e come si ridisegna. Erano due oggetti
// a livello di modulo in state.ts: qui sono due mappe dentro il contesto.
export interface UnitRegistry {
  readonly modes: Map<UnitKey, UnitMode>;
  readonly renderers: Map<UnitKey, () => void>;
}

// I due anni scelti trascinando su un grafico, come indici nella serie disegnata. Il tipo
// vive qui e non in charts.ts perché il contesto non può dipendere dai grafici: sarebbe
// un ciclo di import fra i due moduli.
export interface CompareRange {
  readonly from: number;
  readonly to: number;
}

export interface AppContext {
  readonly state: AppState;
  readonly elements: PageElements;
  readonly units: UnitRegistry;
  readonly playgrounds: Map<PlaygroundId, PlaygroundController>;
  // Stato appeso ai nodi del DOM, non al modulo: il confronto aperto su ogni grafico. Era
  // una proprietà inventata sul nodo (container._compare), che nessun tipo copriva.
  readonly chartCompare: WeakMap<HTMLElement, CompareRange>;
  readonly chartTimeLines: WeakMap<HTMLElement, TimeLineState>;
  // I chip degli anni e le tab di modo: markup disegnato una volta sola, ascoltatori legati
  // una volta sola, e qui la lista di anni e la funzione di scelta del render corrente.
  readonly chartControls: WeakMap<HTMLElement, ControlHostState>;
  readonly chartStacks: WeakMap<HTMLElement, StackState>;
  readonly chartCategoryBars: WeakMap<HTMLElement, CategoryBarsState>;
  readonly sankeyKeyboard: WeakMap<HTMLElement, SankeyKeyboardState>;
}

// Lo stato di partenza, con gli stessi valori che il sito ha sempre avuto al primo
// caricamento: niente snapshot, valori come pubblicati, prima scena di ogni pagina.
export function createAppState(): AppState {
  return {
    catalog: null,
    atlas: null,
    accounts: null,
    analyses: null,
    households: null,
    pensions: null,
    debt: null,
    inflation: null,
    inflationIndex: null,
    inflationBaseYear: null,
    displaySeries: [],
    valueMode: "nominal",
    accountYear: null,
    accountFlowOpen: false,
    analysisYear: null,
    driverCompareYear: null,
    inflationPanelDismissed: true,
    driverMeasure: "finalSpending",
    explorerId: "budget",
    explorerSelections: {},
    pensionSceneId: "spend",
    pensionSelections: {},
    pensionCardYear: null,
    interestCardYear: null,
    taxFocus: null,
    debtSceneId: "stock",
    debtSelections: {},
    wealth: null,
    wealthSceneId: "quanto",
    wealthSelections: {},
    wealthAmountTouched: false,
    // La scheda "Un dato, tanti anni" apre sulle spese finali: è la grandezza di cui parla
    // il resto della home, si legge senza sapere che cos'è un saldo e non cambia segno, quindi
    // la variazione in percentuale sotto al grafico ha una base sempre valida. Il saldo netto
    // resta la seconda voce del menu.
    historyMeasure: "finalSpending",
    accountDetail: null,
    accountChild: null,
    accountLeaf: null,
    mode: "families",
    visible: PAGE_SIZE,
    filters: { search: "", content: "", theme: "", cadence: "" }
  };
}

// Un nodo cercato per selettore e ristretto al tipo che l'HTML gli dà. Assente vuol dire
// "questa pagina non ha quella parte": è il caso normale, non un errore. Un nodo presente
// ma di un altro tag invece si ferma qui, perché vorrebbe dire che la pagina è cambiata
// sotto al codice.
function query<T extends Element>(root: Document, selector: string, constructor: new () => T): T | null {
  const node = root.querySelector(selector);
  return node === null ? null : mustBe(node, constructor, selector);
}

// I nodi della pagina, cercati una volta sola. Va chiamata dopo renderSiteHeader(): il
// pulsante del menu e la navigazione principale li scrive quella funzione, e prima non
// esistono.
export function collectElements(root: Document): PageElements {
  return {
    navToggle: query(root, ".nav-toggle", HTMLButtonElement),
    primaryNav: query(root, "#primary-nav", HTMLElement),
    datasetCount: query(root, "#dataset-count", HTMLElement),
    familyCount: query(root, "#family-count", HTMLElement),
    themeCount: query(root, "#theme-count", HTMLElement),
    themeStrip: query(root, "#theme-strip", HTMLElement),
    form: query(root, "#catalog-form", HTMLFormElement),
    search: query(root, "#search", HTMLInputElement),
    contentFilter: query(root, "#content-filter", HTMLSelectElement),
    themeFilter: query(root, "#theme-filter", HTMLSelectElement),
    cadenceFilter: query(root, "#cadence-filter", HTMLSelectElement),
    resultCount: query(root, "#result-count", HTMLElement),
    resultLabel: query(root, "#result-label", HTMLElement),
    grid: query(root, "#dataset-grid", HTMLElement),
    empty: query(root, "#empty-state", HTMLElement),
    loadMore: query(root, "#load-more", HTMLButtonElement),
    reset: query(root, "#reset-filters", HTMLButtonElement),
    dialog: query(root, "#dataset-dialog", HTMLDialogElement),
    dialogContent: query(root, "#dialog-content", HTMLElement),
    retrievedAt: query(root, "#retrieved-at", HTMLElement),
    license: query(root, "#license", HTMLElement),
    atlasGrid: query(root, "#atlas-grid", HTMLElement),
    atlasMethod: query(root, "#atlas-method", HTMLElement),
    accountYear: query(root, "#account-year", HTMLElement),
    accountEdition: query(root, "#account-edition", HTMLElement),
    valueModeSwitch: query(root, "#value-mode-switch", HTMLElement),
    pageAnswer: query(root, "[data-page-answer]", HTMLElement),
    sankeyBack: query(root, "#sankey-back", HTMLButtonElement),
    accountSankey: query(root, "#account-sankey", HTMLElement),
    sankeySummary: query(root, "#sankey-summary", HTMLElement),
    sankeyDetail: query(root, "#sankey-detail", HTMLElement),
    detailClose: query(root, "#detail-close", HTMLButtonElement),
    detailCopy: query(root, "#detail-copy", HTMLElement),
    detailChart: query(root, "#detail-chart", HTMLElement),
    detailChartSummary: query(root, "#detail-chart-summary", HTMLElement),
    detailBreakdown: query(root, "#detail-breakdown", HTMLElement),
    accountKpis: query(root, "#account-kpis", HTMLElement),
    accountSourceLinks: query(root, "#account-source-links", HTMLElement),
    historyMeasure: query(root, "#history-measure", HTMLSelectElement),
    historyExplanation: query(root, "#history-explanation", HTMLElement),
    historyChart: query(root, "#history-chart", HTMLElement),
    historySummary: query(root, "#history-summary", HTMLElement),
    historyComparison: query(root, "#history-comparison", HTMLElement),
    analysisYear: query(root, "#analysis-year", HTMLSelectElement),
    analysisCompareYear: query(root, "#analysis-compare-year", HTMLSelectElement),
    driverMeasure: query(root, "#driver-measure", HTMLSelectElement),
    driverExplanation: query(root, "#driver-explanation", HTMLElement),
    driverSummary: query(root, "#driver-summary", HTMLElement),
    driverList: query(root, "#driver-list", HTMLElement),
    pensionValue: query(root, "#pension-value", HTMLElement),
    pensionUnits: query(root, "#pension-units", HTMLElement),
    interestUnits: query(root, "#interest-units", HTMLElement),
    pensionChart: query(root, "#pension-chart", HTMLElement),
    pensionSummary: query(root, "#pension-summary", HTMLElement),
    pensionStory: query(root, "#pension-story", HTMLElement),
    pensionSource: query(root, "#pension-source", HTMLElement),
    interestValue: query(root, "#interest-value", HTMLElement),
    interestStory: query(root, "#interest-story", HTMLElement),
    interestChart: query(root, "#interest-chart", HTMLElement),
    interestSummary: query(root, "#interest-summary", HTMLElement),
    interestSource: query(root, "#interest-source", HTMLElement),
    analysisProvenance: query(root, "#analysis-provenance", HTMLElement),
    inflationExample: query(root, "#inflation-example", HTMLElement),
    inflationSource: query(root, "#inflation-source", HTMLElement),
    inflationPanel: query(root, "#inflation-panel", HTMLElement),
    inflationPanelClose: query(root, "#inflation-panel-close", HTMLButtonElement),
    analysisDeck: query(root, "#analysis-deck", HTMLElement),
    analysisPlayground: query(root, "#analysis-playground", HTMLElement),
    executionSummary: query(root, "#execution-summary", HTMLElement),
    executionBoundary: query(root, "#execution-boundary", HTMLElement),
    playgroundNumber: query(root, "#playground-number", HTMLElement),
    playgroundTitle: query(root, "#playground-title", HTMLElement),
    playgroundLead: query(root, "#playground-lead", HTMLElement),
    playgroundControls: query(root, "#playground-controls", HTMLElement),
    playgroundStage: query(root, "#playground-stage", HTMLElement),
    playgroundReadout: query(root, "#playground-readout", HTMLElement),
    playgroundBoundary: query(root, "#playground-boundary", HTMLElement),
    playgroundSource: query(root, "#playground-source", HTMLElement),
    taxForm: query(root, "#tax-form", HTMLFormElement),
    taxIncome: query(root, "#tax-income", HTMLInputElement),
    taxAmount: query(root, "#tax-amount", HTMLInputElement),
    taxNote: query(root, "#tax-note", HTMLElement),
    taxReceipt: query(root, "#tax-receipt", HTMLElement),
    taxLive: query(root, "#tax-live", HTMLElement),
    taxAverage: query(root, "#tax-average", HTMLButtonElement),
    taxFacts: query(root, "#tax-facts", HTMLElement),
    taxContrib: query(root, "#tax-contrib", HTMLElement),
    taxBoundary: query(root, "#tax-boundary", HTMLElement),
    heroIntro: query(root, "#hero-intro", HTMLElement),
    homeAnomaliesLead: query(root, "#home-anomalies-lead", HTMLElement),
    homeAnomaliesControls: query(root, "#home-anomalies-controls", HTMLElement),
    homeAnomaliesStage: query(root, "#home-anomalies-stage", HTMLElement),
    homeAnomaliesReadout: query(root, "#home-anomalies-readout", HTMLElement),
    homeAnomaliesBoundary: query(root, "#home-anomalies-boundary", HTMLElement),
    homeAnomaliesSource: query(root, "#home-anomalies-source", HTMLElement),
    debtDeck: query(root, "#debt-deck", HTMLElement),
    debtIntroAnswer: query(root, "#debito-intro-answer", HTMLElement),
    debtPlayground: query(root, "#debt-playground", HTMLElement),
    debtPlaygroundNumber: query(root, "#debt-playground-number", HTMLElement),
    debtPlaygroundTitle: query(root, "#debt-playground-title", HTMLElement),
    debtPlaygroundLead: query(root, "#debt-playground-lead", HTMLElement),
    debtPlaygroundControls: query(root, "#debt-playground-controls", HTMLElement),
    debtPlaygroundStage: query(root, "#debt-playground-stage", HTMLElement),
    debtPlaygroundReadout: query(root, "#debt-playground-readout", HTMLElement),
    debtPlaygroundBoundary: query(root, "#debt-playground-boundary", HTMLElement),
    debtPlaygroundSource: query(root, "#debt-playground-source", HTMLElement),
    pensionsDeck: query(root, "#pensions-deck", HTMLElement),
    pensionsPlayground: query(root, "#pensions-playground", HTMLElement),
    pensionsPlaygroundNumber: query(root, "#pensions-playground-number", HTMLElement),
    pensionsPlaygroundTitle: query(root, "#pensions-playground-title", HTMLElement),
    pensionsPlaygroundLead: query(root, "#pensions-playground-lead", HTMLElement),
    pensionsPlaygroundControls: query(root, "#pensions-playground-controls", HTMLElement),
    pensionsPlaygroundStage: query(root, "#pensions-playground-stage", HTMLElement),
    pensionsPlaygroundReadout: query(root, "#pensions-playground-readout", HTMLElement),
    pensionsPlaygroundBoundary: query(root, "#pensions-playground-boundary", HTMLElement),
    pensionsPlaygroundSource: query(root, "#pensions-playground-source", HTMLElement),
    wealthDeck: query(root, "#wealth-deck", HTMLElement),
    wealthPlayground: query(root, "#wealth-playground", HTMLElement),
    wealthPlaygroundNumber: query(root, "#wealth-playground-number", HTMLElement),
    wealthPlaygroundTitle: query(root, "#wealth-playground-title", HTMLElement),
    wealthPlaygroundLead: query(root, "#wealth-playground-lead", HTMLElement),
    wealthPlaygroundControls: query(root, "#wealth-playground-controls", HTMLElement),
    wealthPlaygroundStage: query(root, "#wealth-playground-stage", HTMLElement),
    wealthPlaygroundReadout: query(root, "#wealth-playground-readout", HTMLElement),
    wealthPlaygroundBoundary: query(root, "#wealth-playground-boundary", HTMLElement),
    wealthPlaygroundSource: query(root, "#wealth-playground-source", HTMLElement),
    wealthForm: query(root, "#wealth-form", HTMLFormElement),
    wealthAmount: query(root, "#wealth-amount", HTMLInputElement),
    wealthMedian: query(root, "#wealth-median", HTMLButtonElement),
    wealthPlacement: query(root, "#wealth-placement", HTMLElement),
    wealthPlacementHeadline: query(root, "#wealth-placement-headline", HTMLElement),
    wealthPlacementGroup: query(root, "#wealth-placement-group", HTMLElement),
    wealthLead: query(root, "[data-wealth-lead]", HTMLElement),
    wealthEstimateMethod: query(root, "#wealth-estimate-method", HTMLElement),
    wealthLocatorBoundary: query(root, "#wealth-locator-boundary", HTMLElement),
    error: query(root, "#error-toast", HTMLElement)
  };
}

// Il contesto completo, costruito una volta sola dopo che l'intestazione è stata disegnata.
export function createAppContext(root: Document): AppContext {
  return {
    state: createAppState(),
    elements: collectElements(root),
    units: { modes: new Map(), renderers: new Map() },
    playgrounds: new Map(),
    chartCompare: new WeakMap(),
    chartTimeLines: new WeakMap(),
    chartControls: new WeakMap(),
    chartStacks: new WeakMap(),
    chartCategoryBars: new WeakMap(),
    sankeyKeyboard: new WeakMap()
  };
}

// Il pannello interattivo di una pagina, preso dal contesto. Erano cinque controller a
// livello di modulo (uno per pagina): chi li usava dava per scontato che esistessero, e un
// undefined sarebbe esploso alla prima chiamata a render(). Qui ci si ferma subito, dicendo
// quale pannello non è stato registrato da initialize*().
export function playground(ctx: AppContext, id: PlaygroundId): PlaygroundController {
  return must(ctx.playgrounds.get(id), `pannello interattivo ${id}`);
}
