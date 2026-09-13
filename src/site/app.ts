// Punto d'ingresso di ogni pagina del sito. Qui si mettono insieme i moduli, si disegna
// l'intestazione condivisa, si costruisce il contesto e si carica lo snapshot che serve:
// ogni pagina ha la sua funzione initialize*, chiamata in fondo al file.
//
// Menu e tema si legano subito. I renderer delle pagine si importano solo quando
// il relativo nodo esiste: loadPageModules rende esplicito il grafo necessario.
// La rivalidazione HTTP dei moduli resta invariata.

import { type AppContext, createAppContext } from "./context.ts";
import {
  type AccountMeasure,
  type CatalogMode,
  type DriverMeasure,
  type SnapshotGuard,
  type ValueMode,
  isAnalysesSnapshot,
  isAtlasSnapshot,
  isCatalogSnapshot,
  isComeVaSnapshot,
  isDebtSnapshot,
  isEuropeSnapshot,
  isHouseholdsSnapshot,
  isInflationSnapshot,
  isPensionsSnapshot,
  isStateAccountSnapshot,
  isStateSpendingRegionsSnapshot,
  isTerritorialAccountsSnapshot,
  isWealthSnapshot
} from "./types.ts";
import { PortalError, SnapshotError, must, mustBe } from "./errors.ts";

import { LANG, LOCALE_TAG, t } from "./app/i18n.ts";
import { rebuildDisplaySeries } from "./app/inflation.ts";
import { renderHomeQuestions, renderRelatedQuestions, renderSiteFooter, renderSiteHeader, setNavGroup } from "./app/nav.ts";

import { pageSize } from "./app/state.ts";
import { applyStoredTheme, bindThemeSwitch, onThemeChange } from "./app/theme-switch.ts";

// Namespace types describe the optional page code without fetching it. All imports
// start together; the registry contains only the controllers present on this page.
interface PageModules {
  readonly home: typeof import("./app/home.ts") | null;
  readonly analyses: typeof import("./app/analyses.ts") | null;
  readonly pensions: typeof import("./app/pensions.ts") | null;
  readonly debt: typeof import("./app/debt.ts") | null;
  readonly wealth: typeof import("./app/wealth.ts") | null;
  readonly taxes: typeof import("./app/tax-receipt.ts") | null;
  readonly catalog: typeof import("./app/catalog.ts") | null;
  readonly execution: typeof import("./app/execution.ts") | null;
  readonly inflationNote: typeof import("./app/inflation-note.ts") | null;
}

async function loadPageModules(context: AppContext): Promise<PageModules> {
  const { elements } = context;
  const needsHome = Boolean(elements.accountSankey ?? elements.analysisDeck);
  const needsInflationNote = needsHome || Boolean(elements.pensionsDeck ?? elements.debtDeck ?? elements.wealthDeck);
  const [home, analyses, pensions, debt, wealth, taxes, catalog, execution, inflationNote, questions] = await Promise.all([
    needsHome ? import("./app/home.ts") : null,
    elements.analysisPlayground ? import("./app/analyses.ts") : null,
    elements.pensionsDeck ? import("./app/pensions.ts") : null,
    elements.debtDeck ? import("./app/debt.ts") : null,
    elements.wealthDeck ? import("./app/wealth.ts") : null,
    elements.taxForm ? import("./app/tax-receipt.ts") : null,
    elements.grid ? import("./app/catalog.ts") : null,
    elements.executionSummary ? import("./app/execution.ts") : null,
    needsInflationNote ? import("./app/inflation-note.ts") : null,
    document.querySelector("[data-question-carousel]") ? import("./app/questions.ts") : null
  ]);
  if (analyses) context.playgrounds.set("analysis", analyses.createAnalysisPlayground(context));
  if (pensions) context.playgrounds.set("pensions", pensions.createPensionsPlayground(context));
  if (debt) context.playgrounds.set("debt", debt.createDebtPlayground(context));
  if (wealth) context.playgrounds.set("wealth", wealth.createWealthPlayground(context));
  if (home && elements.homeAnomaliesStage) context.playgrounds.set("homeAnomalies", home.createHomeAnomaliesPlayground(context));
  questions?.renderHomeCarousel();
  return { home, analyses, pensions, debt, wealth, taxes, catalog, execution, inflationNote };
}

// Gli insiemi chiusi che arrivano dal DOM (il valore di un menu a tendina, un data-*
// scritto nel markup) elencati una volta sola, per poterli restringere senza asserzioni.
const ACCOUNT_MEASURES = ["finalRevenue", "finalSpending", "netBalance", "primaryBalance", "publicSaving"] as const satisfies readonly AccountMeasure[];
const DRIVER_MEASURES = ["finalSpending", "finalRevenue"] as const satisfies readonly DriverMeasure[];
const CATALOG_MODES = ["families", "datasets"] as const satisfies readonly CatalogMode[];
const VALUE_MODES = ["nominal", "real"] as const satisfies readonly ValueMode[];

// Una stringa presa dal DOM ristretta all'insieme che il markup promette. Se il valore non
// è fra quelli previsti ci si ferma qui dicendo quale controllo lo ha prodotto: vuol dire
// che il markup e il codice non parlano più della stessa cosa.
function mustBeOneOf<T extends string>(value: string | undefined, allowed: readonly T[], what: string): T {
  const match = allowed.find(item => item === value);
  if (match === undefined) throw new PortalError(`Valore inatteso per ${what}: ${String(value)}`);
  return match;
}

// Il tema prima di tutto il resto: lo script in linea nel <head> di ogni pagina ha già scritto
// data-theme prima che arrivasse il foglio di stile, e questa riga rimette le cose a posto se una
// pagina quello script non ce l'ha. Va comunque prima di renderSiteHeader(), che disegna
// l'interruttore leggendo la preferenza.
applyStoredTheme();
renderSiteHeader();
renderHomeQuestions();
renderSiteFooter();
renderRelatedQuestions();
// Il contesto dell'applicazione nasce qui, una volta sola, dopo l'intestazione: il pulsante
// del menu e la navigazione principale li scrive renderSiteHeader(), e prima non esistono.
// Stato condiviso, nodi della pagina, interruttori euro/quota e pannelli interattivi
// viaggiano da qui in giù come parametro, invece di stare in cima a un modulo.
const ctx = createAppContext(document);
// Un link con ?euro=oggi apre la pagina già in euro di oggi: è lo stato che Condividi porta.
if (new URLSearchParams(window.location.search).get("euro") === "oggi") ctx.state.valueMode = "real";
bindThemeSwitch();
bindNavigation(ctx);

// Ridisegna tutto quello che la pagina corrente ha davvero. Serve a due cose che chiedono la
// stessa identica lista: l'interruttore «Come pubblicato / Rivalutato a oggi», che cambia i
// numeri, e il cambio di tema, che cambia i colori. Prima la lista stava dentro il gestore del
// primo, e il secondo l'avrebbe copiata: due elenchi che si allontanano a ogni pagina nuova.
//
// Ogni riga è protetta dal nodo che quella pagina ha: chiamarla su una pagina che non ha il
// pannello corrispondente non fa niente, ed è il motivo per cui una funzione sola basta per
// tutte e tredici le pagine.
// Come pubblicato o in euro di oggi: uno stato per pagina, che cambia tutte le schede in
// euro insieme e va nell'URL come ?euro=oggi, così un link condiviso apre la stessa lettura.
// Non si porta da una pagina all'altra: ogni pagina parte come pubblicata.
function applyValueMode(context: AppContext, modules: PageModules, mode: ValueMode): void {
  const { state } = context;
  if (mode === state.valueMode) return;
  state.valueMode = mode;
  if (state.valueMode === "real") state.inflationPanelDismissed = false;
  const url = new URL(window.location.href);
  if (mode === "real") url.searchParams.set("euro", "oggi");
  else url.searchParams.delete("euro");
  window.history.replaceState(null, "", url);
  rebuildDisplaySeries(context);
  repaintPage(context, modules);
}

function repaintPage(context: AppContext, modules: PageModules): void {
  const { elements } = context;
  const { home, analyses, pensions, debt, wealth, taxes, inflationNote } = modules;
  inflationNote?.renderInflationNote(context);
  if (home && elements.accountSankey) {
    home.renderSankey(context);
    home.renderHistory(context);
  }
  if (home && elements.analysisDeck) home.renderDriverPanel(context);
  if (analyses && elements.analysisPlayground) analyses.renderExplorer(context);
  if (pensions) {
    if (elements.pensionValue) pensions.renderPensionMissionCard(context);
    if (elements.pensionsDeck) pensions.renderPensionsExplorer(context);
  }
  if (debt) {
    if (elements.interestValue) debt.renderInterestMissionCard(context);
    if (elements.debtDeck) debt.renderDebtExplorer(context);
  }
  if (wealth) {
    if (elements.wealthDeck) wealth.renderWealthExplorer(context);
    if (elements.wealthPlacement) wealth.renderWealthPlacement(context);
  }
  if (home && elements.homeAnomaliesStage) home.renderHomeAnomalies(context);
  if (taxes && elements.taxReceipt) taxes.renderTaxReceipt(context);
}

function bindNavigation(context: AppContext): void {
  const { elements } = context;
  const header = document.querySelector(".site-header");
  const groupToggles = (): HTMLElement[] => [...document.querySelectorAll(".nav-group-toggle")].map(node => mustBe(node, HTMLElement, ".nav-group-toggle"));
  const closeGroups = (): HTMLElement | undefined => {
    const open = groupToggles().find(button => button.getAttribute("aria-expanded") === "true");
    groupToggles().forEach(button => {
      setNavGroup(button, false);
    });
    return open;
  };
  // Sotto i 992px il pannello copre la pagina: mentre è aperto la pagina sotto non scorre e non
  // prende il fuoco (inert), così Tab e il lettore di schermo restano nel menu invece di perdersi
  // dietro il foglio. L'intestazione è figlia diretta di <body> e resta viva.
  const lockPage = (locked: boolean): void => {
    document.documentElement.classList.toggle("nav-locked", locked);
    header?.classList.toggle("menu-open", locked);
    for (const node of document.body.children) {
      if (node !== header && node instanceof HTMLElement) node.inert = locked;
    }
  };
  const closeNav = (): void => {
    must(elements.primaryNav, "#primary-nav").classList.remove("open");
    must(elements.navToggle, ".nav-toggle").setAttribute("aria-expanded", "false");
    must(elements.navToggle, ".nav-toggle").setAttribute("aria-label", t`Apri il menu`);
    lockPage(false);
    closeGroups();
  };
  elements.navToggle?.addEventListener("click", () => {
    const nav = must(elements.primaryNav, "#primary-nav");
    if (nav.classList.contains("open")) {
      closeNav();
      return;
    }
    nav.classList.add("open");
    const toggle = must(elements.navToggle, ".nav-toggle");
    toggle.setAttribute("aria-expanded", "true");
    toggle.setAttribute("aria-label", t`Chiudi il menu`);
    lockPage(true);
    // Il pannello si apre con un gruppo solo aperto, quello della pagina corrente: gli altri sono
    // righe da 56px con il numero delle pagine, a un tocco. Prima partivano tutti aperti, dodici
    // voci, e il pannello scorreva dentro se stesso.
    groupToggles().forEach(button => {
      setNavGroup(button, button.classList.contains("is-current"));
    });
  });
  elements.primaryNav?.addEventListener("click", event => {
    const target = mustBe(event.target, Element, "bersaglio del click sul menu");
    const toggle = target.closest(".nav-group-toggle");
    if (toggle) {
      const open = toggle.getAttribute("aria-expanded") !== "true";
      // Su desktop si apre un gruppo alla volta; nel pannello mobile ogni gruppo si piega da solo.
      if (!must(elements.primaryNav, "#primary-nav").classList.contains("open")) closeGroups();
      setNavGroup(toggle, open);
      return;
    }
    if (target.closest("a")) closeNav();
  });
  // Il pannello esiste solo sotto i 992px: se la finestra si allarga con il menu aperto si chiude,
  // altrimenti la pagina resterebbe bloccata e i gruppi aperti finirebbero nella barra.
  window.matchMedia("(min-width: 992px)").addEventListener("change", event => {
    if (event.matches && elements.primaryNav?.classList.contains("open")) closeNav();
  });
  document.addEventListener("keydown", event => {
    if (event.key !== "Escape") return;
    if (must(elements.primaryNav, "#primary-nav").classList.contains("open")) {
      closeNav();
      must(elements.navToggle, ".nav-toggle").focus();
      return;
    }
    closeGroups()?.focus();
  });
  document.addEventListener("click", event => {
    const target = mustBe(event.target, Element, "bersaglio del click sulla pagina");
    if (target.closest("#primary-nav") || target.closest(".nav-toggle")) return;
    if (must(elements.primaryNav, "#primary-nav").classList.contains("open")) closeNav();
    else closeGroups();
  });
  // Su mobile l'header è sticky ma si ritira scendendo, per non coprire i contenuti;
  // riappare appena si scrolla verso l'alto, così menu e navigazione restano a un tocco.
  if (header) {
    let lastScrollY = window.scrollY;
    window.addEventListener(
      "scroll",
      () => {
        const y = window.scrollY;
        const delta = y - lastScrollY;
        lastScrollY = y;
        if (elements.primaryNav?.classList.contains("open")) return;
        if (y < 60 || delta < -4) header.classList.remove("header-hidden");
        else if (delta > 4 && y > 120) header.classList.add("header-hidden");
      },
      { passive: true }
    );
  }
}

function bindEvents(context: AppContext, modules: PageModules): void {
  const { elements, state } = context;
  // Il tema è già utilizzabile durante il caricamento. Si aggiunge il ridisegno
  // soltanto dopo aver caricato i dati che i renderer richiedono.
  onThemeChange(() => {
    repaintPage(context, modules);
  });
  // La soglia compatta del diagramma di flusso: era un ascolto registrato all'import di
  // home.ts, cioè un effetto del modulo. Ora nasce qui, con il contesto in mano.
  modules.home?.bindHomeMedia(context);
  elements.valueModeSwitch?.addEventListener("click", event => {
    const node = mustBe(event.target, Element, "bersaglio del click su Come pubblicato/Rivalutato").closest("[data-value-mode]");
    if (!node) return;
    applyValueMode(context, modules, mustBeOneOf(mustBe(node, HTMLElement, "[data-value-mode]").dataset["valueMode"], VALUE_MODES, "data-value-mode"));
  });
  // Lo stesso cambio arriva dagli interruttori «In euro di oggi» dentro le schede: uno stato
  // per pagina, qualunque scheda lo accenda, e un solo posto che lo applica.
  document.addEventListener("valuemodechange", event => {
    if (!(event instanceof CustomEvent)) return;
    applyValueMode(context, modules, mustBeOneOf(typeof event.detail === "string" ? event.detail : undefined, VALUE_MODES, "valuemodechange"));
  });
  if (elements.accountSankey) {
    const home = must(modules.home, "home page module");
    // Il click sui nodi/flussi del sankey passa dagli eventi ECharts (in renderSankey).
    must(elements.sankeyBack, "#sankey-back").addEventListener("click", () => {
      home.closeAccountDetail(context);
    });
    must(elements.detailClose, "#detail-close").addEventListener("click", () => {
      home.closeAccountDetail(context);
    });
    const accountYear = must(elements.accountYear, "#account-year");
    accountYear.addEventListener("change", () => {
      state.accountYear = Number(accountYear.value);
      home.renderSankey(context);
      home.renderHistory(context);
    });
    elements.inflationPanelClose?.addEventListener("click", () => {
      state.inflationPanelDismissed = true;
      modules.inflationNote?.renderInflationNote(context);
    });
    const historyMeasure = must(elements.historyMeasure, "#history-measure");
    historyMeasure.addEventListener("change", () => {
      state.historyMeasure = mustBeOneOf(historyMeasure.value, ACCOUNT_MEASURES, "#history-measure");
      home.renderHistory(context);
    });
    // Il grafico storico è gestito da ECharts: selezione anno via updateAxisPointer.
  }
  if (elements.analysisDeck) {
    const home = must(modules.home, "home page module");
    const analysisYear = must(elements.analysisYear, "#analysis-year");
    analysisYear.addEventListener("change", () => {
      state.analysisYear = Number(analysisYear.value);
      state.driverCompareYear = null;
      home.renderAnalyses(context);
    });
    const analysisCompareYear = must(elements.analysisCompareYear, "#analysis-compare-year");
    analysisCompareYear.addEventListener("change", () => {
      state.driverCompareYear = analysisCompareYear.value ? Number(analysisCompareYear.value) : null;
      home.renderAnalyses(context);
    });
    const driverMeasure = must(elements.driverMeasure, "#driver-measure");
    driverMeasure.addEventListener("change", () => {
      state.driverMeasure = mustBeOneOf(driverMeasure.value, DRIVER_MEASURES, "#driver-measure");
      home.renderAnalyses(context);
    });
  }
  for (const controller of context.playgrounds.values()) controller.bind();
  if (elements.wealthForm) {
    const wealth = must(modules.wealth, "wealth page module");
    elements.wealthForm.addEventListener("submit", event => {
      event.preventDefault();
    });
    // La riga di risposta è una regione aria-live: ridisegnarla a ogni tasto premuto la
    // faceva rileggere per intero sei volte mentre si scrive "178112". Aspettiamo mezzo
    // secondo dall'ultima cifra; il tocco sul pulsante resta invece immediato.
    let placementTimer: number | undefined;
    const wealthAmount = must(elements.wealthAmount, "#wealth-amount");
    wealthAmount.addEventListener("input", () => {
      state.wealthAmountTouched = true;
      window.clearTimeout(placementTimer);
      placementTimer = window.setTimeout(() => {
        wealth.renderWealthPlacement(context);
      }, 500);
    });
    must(elements.wealthMedian, "#wealth-median").addEventListener("click", () => {
      // Stessa mediana esatta del campo precaricato: arrotondata al migliaio finiva sotto
      // la soglia p50 e il pulsante spingeva il lettore nella metà meno ricca.
      const median = state.wealth?.series.at(-1)?.medianWealth;
      if (!median) return;
      window.clearTimeout(placementTimer);
      wealthAmount.value = String(median);
      state.wealthAmountTouched = true;
      wealth.renderWealthPlacement(context);
    });
  }
  // Le schede-missione (pensioni e interessi) sono gestite da ECharts:
  // click, trascinamento e tooltip arrivano dagli eventi della libreria.
  if (elements.taxForm) {
    const taxes = must(modules.taxes, "taxes page module");
    elements.taxForm.addEventListener("submit", event => {
      event.preventDefault();
    });
    const taxIncome = must(elements.taxIncome, "#tax-income");
    const taxAmount = must(elements.taxAmount, "#tax-amount");
    const taxReceipt = must(elements.taxReceipt, "#tax-receipt");
    taxIncome.addEventListener("input", () => {
      // Cambiare il reddito riattiva la stima automatica dell'IRPEF.
      taxAmount.dataset["manual"] = "0";
      taxes.renderTaxReceipt(context);
    });
    taxAmount.addEventListener("input", () => {
      taxAmount.dataset["manual"] = "1";
      taxes.renderTaxReceipt(context);
    });
    taxReceipt.addEventListener("click", event => {
      const line = mustBe(event.target, Element, "bersaglio del click sullo scontrino").closest("[data-mission]");
      if (!line) return;
      const code = must(mustBe(line, HTMLElement, "[data-mission]").dataset["mission"], "data-mission");
      state.taxFocus = state.taxFocus === code ? null : code;
      taxes.renderTaxReceipt(context);
      // Il render riscrive l'intero scontrino: il pulsante appena premuto viene distrutto
      // e ricreato, quindi senza questa riga il fuoco tornerebbe al body e il nuovo
      // aria-expanded non verrebbe mai annunciato. preventScroll perché la pagina non
      // deve saltare a ogni apertura.
      const reopened = taxReceipt.querySelector(`[data-mission="${CSS.escape(code)}"]`);
      if (reopened) mustBe(reopened, HTMLElement, "[data-mission]").focus({ preventScroll: true });
    });
    elements.taxAverage?.addEventListener("click", () => {
      taxIncome.value = "25820";
      taxAmount.dataset["manual"] = "0";
      taxes.renderTaxReceipt(context);
    });
  }
  if (elements.grid) {
    const catalog = must(modules.catalog, "catalog page module");
    const grid = elements.grid;
    const form = must(elements.form, "#catalog-form");
    form.addEventListener("input", () => {
      catalog.readFilters(context);
    });
    form.addEventListener("submit", event => {
      event.preventDefault();
    });
    must(elements.loadMore, "#load-more").addEventListener("click", () => {
      state.visible += pageSize();
      catalog.renderCatalog(context);
    });
    must(elements.reset, "#reset-filters").addEventListener("click", () => {
      form.reset();
      catalog.readFilters(context);
    });
    must(elements.themeStrip, "#theme-strip").addEventListener("click", event => {
      const node = mustBe(event.target, Element, "bersaglio del click sui temi").closest("[data-theme]");
      if (!node) return;
      must(elements.themeFilter, "#theme-filter").value = must(mustBe(node, HTMLElement, "[data-theme]").dataset["theme"], "data-theme");
      catalog.readFilters(context);
      grid.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    grid.addEventListener("click", event => {
      const target = mustBe(event.target, Element, "bersaglio del click sulla griglia");
      const familyNode = target.closest("[data-family-id]");
      if (familyNode) {
        catalog.openFamily(context, mustBe(familyNode, HTMLElement, "[data-family-id]").dataset["familyId"]);
        return;
      }
      const datasetNode = target.closest("[data-dataset-id]");
      if (datasetNode) catalog.openDataset(context, mustBe(datasetNode, HTMLElement, "[data-dataset-id]").dataset["datasetId"]);
    });
    // L'interruttore Famiglie/Pubblicazioni cambiava solo la classe .active: al lettore di
    // schermo i due pulsanti sembravano identici e nessuno dei due risultava premuto.
    document.querySelectorAll("[data-mode]").forEach(node => {
      const button = mustBe(node, HTMLElement, "[data-mode]");
      button.addEventListener("click", () => {
        state.mode = mustBeOneOf(button.dataset["mode"], CATALOG_MODES, "data-mode");
        document.querySelectorAll("[data-mode]").forEach(item => {
          item.classList.toggle("active", item === button);
          item.setAttribute("aria-pressed", String(item === button));
        });
        catalog.renderCatalog(context, { resetVisible: true });
      });
    });
    must(document.querySelector(".dialog-close"), ".dialog-close").addEventListener("click", () => {
      must(elements.dialog, "#dataset-dialog").close();
    });
    must(elements.dialogContent, "#dialog-content").addEventListener("click", event => {
      const node = mustBe(event.target, Element, "bersaglio del click nella scheda").closest("[data-dialog-dataset]");
      if (node) catalog.openDataset(context, mustBe(node, HTMLElement, "[data-dialog-dataset]").dataset["dialogDataset"]);
    });
    const dialog = must(elements.dialog, "#dataset-dialog");
    dialog.addEventListener("click", event => {
      if (event.target === dialog) dialog.close();
    });
    document.addEventListener("keydown", event => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLocaleLowerCase() === "k") {
        event.preventDefault();
        must(elements.search, "#search").focus();
      }
    });
  }
}

// Il confine dei dati: nessuno snapshot entra nel sito senza la sua guardia. La guardia
// controlla le chiavi di primo livello (la validazione profonda l'ha già fatta lo script
// di sync) e chi chiama riceve un valore già del tipo giusto, senza asserzioni.
export async function fetchJson<T>(path: string, guard: SnapshotGuard<T>): Promise<T> {
  const response = await fetch(path, { cache: "no-store" });
  if (!response.ok) throw new SnapshotError(path, `HTTP ${response.status} da ${path}`);
  const payload: unknown = await response.json();
  if (!guard(payload)) throw new SnapshotError(path, `Struttura inattesa nello snapshot ${path}`);
  return payload;
}

async function initializeHome(context: AppContext, modules: PageModules): Promise<void> {
  const { renderAccounts, renderHomeAnomalies } = must(modules.home, "home page module");
  const { state } = context;
  const analysesRequest = fetchJson("/data/analyses.json", isAnalysesSnapshot).catch((error: unknown) => {
    console.error(error);
    return null;
  });
  const [accounts, inflation] = await Promise.all([
    fetchJson("/data/state-account.json", isStateAccountSnapshot),
    fetchJson("/data/inflation.json", isInflationSnapshot)
  ]);
  state.accounts = accounts;
  state.inflation = inflation;
  state.inflationIndex = inflation.index;
  state.inflationBaseYear = accounts.coverage.latestActualYear;
  rebuildDisplaySeries(context);
  renderAccounts(context);
  bindEvents(context, modules);
  if (window.location.hash) {
    const anchor = document.querySelector(window.location.hash);
    if (anchor)
      requestAnimationFrame(() => {
        anchor.scrollIntoView({ block: "start" });
      });
  }
  state.analyses = await analysesRequest;
  renderHomeAnomalies(context);
}

async function initializeCatalog(context: AppContext, modules: PageModules): Promise<void> {
  const { renderSummary, renderCatalog, renderAtlas } = must(modules.catalog, "catalog page module");
  const { state } = context;
  const [catalog, atlas] = await Promise.all([
    fetchJson("/data/catalog.json", isCatalogSnapshot),
    // L'atlante è testo scritto dal portale: in inglese c'è la copia tradotta atlas.en.json.
    fetchJson(LANG === "en" ? "/data/atlas.en.json" : "/data/atlas.json", isAtlasSnapshot)
  ]);
  state.catalog = catalog;
  state.atlas = atlas;
  renderSummary(context);
  // resetVisible allinea state.visible a pageSize(): lo stato iniziale nasce a modulo
  // caricato, quando la larghezza dello schermo non è ancora stata guardata.
  renderCatalog(context, { resetVisible: true });
  renderAtlas(context);
  bindEvents(context, modules);
  if (window.location.hash) {
    const anchor = document.querySelector(window.location.hash);
    if (anchor)
      requestAnimationFrame(() => {
        anchor.scrollIntoView({ block: "start" });
      });
  }
}

async function initializeExecution(context: AppContext, modules: PageModules): Promise<void> {
  const { renderExplorer } = must(modules.analyses, "analyses page module");
  const { state } = context;
  const [accounts, inflation, households, analyses] = await Promise.all([
    fetchJson("/data/state-account.json", isStateAccountSnapshot),
    fetchJson("/data/inflation.json", isInflationSnapshot),
    fetchJson("/data/households.json", isHouseholdsSnapshot),
    fetchJson("/data/analyses.json", isAnalysesSnapshot)
  ]);
  state.accounts = accounts;
  state.inflation = inflation;
  state.households = households;
  state.inflationIndex = inflation.index;
  state.inflationBaseYear = accounts.coverage.latestActualYear;
  rebuildDisplaySeries(context);
  state.analyses = analyses;
  state.explorerId = "budget";
  must(modules.execution, "execution page module").renderExecutionSummary(context);
  bindEvents(context, modules);
  renderExplorer(context);
}

async function initializeAnalysis(context: AppContext, modules: PageModules): Promise<void> {
  const { explorerQuestions, deepDiveQuestions, renderExplorer } = must(modules.analyses, "analyses page module");
  const { elements, state } = context;
  const analysesRequest = fetchJson("/data/analyses.json", isAnalysesSnapshot);
  const [accounts, inflation, households] = await Promise.all([
    fetchJson("/data/state-account.json", isStateAccountSnapshot),
    fetchJson("/data/inflation.json", isInflationSnapshot),
    fetchJson("/data/households.json", isHouseholdsSnapshot)
  ]);
  state.accounts = accounts;
  state.inflation = inflation;
  state.households = households;
  state.inflationIndex = inflation.index;
  state.inflationBaseYear = accounts.coverage.latestActualYear;
  rebuildDisplaySeries(context);
  const requestedAnalysis = new URLSearchParams(window.location.search).get("analysis");
  const requestedQuestion = explorerQuestions.find(item => item.id === requestedAnalysis) ?? deepDiveQuestions.find(item => item.id === requestedAnalysis);
  if (requestedQuestion) state.explorerId = requestedQuestion.id;
  modules.inflationNote?.renderInflationNote(context);
  must(modules.home, "home page module").renderDriverPanel(context);
  bindEvents(context, modules);
  state.analyses = await analysesRequest;
  renderExplorer(context);
  if (requestedAnalysis)
    requestAnimationFrame(() => {
      must(elements.analysisPlayground, "#analysis-playground").scrollIntoView({ block: "center" });
    });
}

async function initializePensions(context: AppContext, modules: PageModules): Promise<void> {
  const { pensionScenes, renderPensionMissionCard, renderPensionsExplorer, restorePensionLocation } = must(modules.pensions, "pensions page module");
  const { state } = context;
  const [accounts, inflation, pensions] = await Promise.all([
    fetchJson("/data/state-account.json", isStateAccountSnapshot),
    fetchJson("/data/inflation.json", isInflationSnapshot),
    fetchJson("/data/pensions.json", isPensionsSnapshot)
  ]);
  state.accounts = accounts;
  state.inflation = inflation;
  state.pensions = pensions;
  state.inflationIndex = inflation.index;
  state.inflationBaseYear = accounts.coverage.latestActualYear;
  rebuildDisplaySeries(context);
  const requestedScene = new URLSearchParams(window.location.search).get("scene");
  const pensionScene = pensionScenes.find(item => item.id === requestedScene);
  if (pensionScene) state.pensionSceneId = pensionScene.id;
  modules.inflationNote?.renderInflationNote(context);
  bindEvents(context, modules);
  renderPensionMissionCard(context);
  renderPensionsExplorer(context);
  restorePensionLocation();
}

async function initializeDebt(context: AppContext, modules: PageModules): Promise<void> {
  const { debtScenes, renderInterestMissionCard, renderDebtExplorer, restoreDebtLocation } = must(modules.debt, "debt page module");
  const { state } = context;
  const [accounts, inflation, debt] = await Promise.all([
    fetchJson("/data/state-account.json", isStateAccountSnapshot),
    fetchJson("/data/inflation.json", isInflationSnapshot),
    fetchJson("/data/debt.json", isDebtSnapshot)
  ]);
  state.accounts = accounts;
  state.inflation = inflation;
  state.debt = debt;
  state.inflationIndex = inflation.index;
  state.inflationBaseYear = accounts.coverage.latestActualYear;
  rebuildDisplaySeries(context);
  const requestedScene = new URLSearchParams(window.location.search).get("scene");
  const debtScene = debtScenes.find(item => item.id === requestedScene);
  if (debtScene) {
    state.debtSceneId = debtScene.id;
    if (debtScene.id !== "stock") state.debtCompositionSceneId = debtScene.id;
  }
  modules.inflationNote?.renderInflationNote(context);
  bindEvents(context, modules);
  renderInterestMissionCard(context);
  renderDebtExplorer(context);
  restoreDebtLocation(context);
}

async function initializeTaxes(context: AppContext, modules: PageModules): Promise<void> {
  const { renderTaxReceipt } = must(modules.taxes, "taxes page module");
  context.state.accounts = await fetchJson("/data/state-account.json", isStateAccountSnapshot);
  bindEvents(context, modules);
  renderTaxReceipt(context);
}

async function initializeWealth(context: AppContext, modules: PageModules): Promise<void> {
  const { wealthScenes, renderWealthPlacement, renderWealthExplorer, restoreWealthLocation } = must(modules.wealth, "wealth page module");
  const { state } = context;
  const [accounts, inflation, wealth, households] = await Promise.all([
    fetchJson("/data/state-account.json", isStateAccountSnapshot),
    fetchJson("/data/inflation.json", isInflationSnapshot),
    fetchJson("/data/wealth.json", isWealthSnapshot),
    fetchJson("/data/households.json", isHouseholdsSnapshot)
  ]);
  state.accounts = accounts;
  state.inflation = inflation;
  state.wealth = wealth;
  state.households = households;
  state.inflationIndex = inflation.index;
  state.inflationBaseYear = accounts.coverage.latestActualYear;
  rebuildDisplaySeries(context);
  const requestedScene = new URLSearchParams(window.location.search).get("scene");
  const wealthScene = wealthScenes.find(item => item.id === requestedScene);
  if (wealthScene) state.wealthSceneId = wealthScene.id;
  modules.inflationNote?.renderInflationNote(context);
  bindEvents(context, modules);
  renderWealthPlacement(context);
  renderWealthExplorer(context);
  restoreWealthLocation(context);
}

async function initialize(context: AppContext): Promise<void> {
  const { elements } = context;
  try {
    const modules = await loadPageModules(context);
    if (document.getElementById("income-form")) {
      bindEvents(context, modules);
      const { initializeIncome } = await import("./redditi.ts");
      await initializeIncome({ t, locale: LOCALE_TAG });
    } else if (elements.pensionsDeck) await initializePensions(context, modules);
    else if (elements.debtDeck) await initializeDebt(context, modules);
    else if (elements.wealthDeck) await initializeWealth(context, modules);
    else if (elements.executionSummary) await initializeExecution(context, modules);
    else if (elements.analysisDeck) await initializeAnalysis(context, modules);
    else if (elements.taxForm) await initializeTaxes(context, modules);
    else if (elements.grid) await initializeCatalog(context, modules);
    // La pagina Europa monta il suo modulo a parte (initializeEuropeComparison), ma menu,
    // hamburger e tasti condivisi vivono in bindEvents: senza questa riga il menu resta muto.
    else if (document.querySelector("[data-europe], [data-regions], [data-come-va]")) bindEvents(context, modules);
    else await initializeHome(context, modules);
  } catch (error) {
    console.error(error);
    if (elements.accountSankey) {
      const answer = document.querySelector("[data-account-answer]");
      if (answer) answer.textContent = t`Il conto dello Stato non è disponibile in questo momento. Le altre domande restano consultabili.`;
    }
    // Sul catalogo il solo riquadro rosso in basso a destra lasciava i puntini nei
    // contatori sopra una griglia vuota: chi ha la connessione lenta non distingue "sta
    // caricando" da "è rotto", e il riquadro non dice cosa fare. Il messaggio va dentro la
    // griglia, dove il lettore sta già guardando, e le righe che resterebbero a "…"
    // spariscono. Sulle altre pagine il riquadro resta l'unico segnale, come prima.
    if (elements.grid) {
      elements.grid.setAttribute("aria-busy", "false");
      elements.grid.innerHTML = `<p class="grid-error" role="alert">${t`Il catalogo non è disponibile in questo momento. Riprova ricaricando la pagina.`}</p>`;
      must(elements.loadMore, "#load-more").hidden = true;
      document.querySelectorAll(".hero-proof, .results-line, .view-switch-note, .catalog-tools, .theme-strip").forEach(node => {
        mustBe(node, HTMLElement, "sezione del catalogo").hidden = true;
      });
      return;
    }
    must(elements.error, "#error-toast").hidden = false;
  }
}

void initialize(ctx);

// Il confronto europeo si carica per conto suo: se i dati Eurostat non arrivano, la pagina
// del debito pubblico resta comunque utilizzabile con i soli dati italiani.
async function initializeEuropeComparison(): Promise<void> {
  const root = document.querySelector("[data-europe]");
  if (!root) return;
  try {
    const [snapshot, inflation, { mountEuropeComparison }, { mountYearControls }, { createModeTabs, mountEuroSwitch }] = await Promise.all([
      fetchJson("/data/europe.json", isEuropeSnapshot),
      fetchJson("/data/inflation.json", isInflationSnapshot).catch(() => null),
      import("./europe.ts"),
      import("./app/chart-controls.ts"),
      import("./app/charts.ts")
    ]);
    // Il restringimento sta dentro il try apposta: se [data-europe] non fosse un nodo HTML
    // il codice di prima falliva qui su root.dataset, e il catch mostrava il messaggio di
    // ripiego. Con mustBe cambia il tipo dell'errore, non la strada che prende.
    const europeRoot = mustBe(root, HTMLElement, "[data-europe]");
    const europe = mountEuropeComparison(europeRoot, snapshot, {
      t,
      locale: LOCALE_TAG,
      years: mountYearControls,
      modes: createModeTabs,
      euro: mountEuroSwitch,
      inflation
    });
    onThemeChange(europe.render);
  } catch (error) {
    console.error(error);
    root.textContent = t`Il confronto europeo non è disponibile in questo momento. Riprova ricaricando la pagina.`;
    root.setAttribute("role", "alert");
  }
}

void initializeEuropeComparison();

// Pagina Regioni: residuo fiscale (CPT, Presidenza del Consiglio) e spesa dello
// Stato per regione (BDAP). Il modulo è caricato solo qui, come per Europa.
async function initializeRegions(): Promise<void> {
  const root = document.querySelector("[data-regions]");
  if (!root) return;
  try {
    const [accounts, stateSpending, inflation, { mountRegionsExplorer }, { mountYearControls }, { createModeTabs, mountEuroSwitch }] = await Promise.all([
      fetchJson("/data/territorial-accounts.json", isTerritorialAccountsSnapshot),
      fetchJson("/data/state-spending-regions.json", isStateSpendingRegionsSnapshot).catch((error: unknown) => {
        console.error(error);
        return null;
      }),
      fetchJson("/data/inflation.json", isInflationSnapshot).catch((error: unknown) => {
        console.error(error);
        return null;
      }),
      import("./regioni.ts"),
      import("./app/chart-controls.ts"),
      import("./app/charts.ts")
    ]);
    const regions = mountRegionsExplorer(
      root,
      { accounts, stateSpending, inflation },
      { t, locale: LOCALE_TAG },
      { years: mountYearControls, modes: createModeTabs, euro: mountEuroSwitch }
    );
    onThemeChange(regions.render);
  } catch (error) {
    console.error(error);
    root.textContent = t`I dati sulle regioni non sono disponibili in questo momento. Riprova ricaricando la pagina.`;
    root.setAttribute("role", "alert");
  }
}

void initializeRegions();

// Pagine "Come va l'Italia?" (lavoro, crescita, pressione fiscale): un solo modulo, montato
// sull'elemento [data-come-va] con lo snapshot Eurostat, come per Europa e Regioni.
async function initializeComeVa(): Promise<void> {
  const root = document.querySelector("[data-come-va]");
  if (!root) return;
  try {
    const [snapshot, { mountComeVa }] = await Promise.all([fetchJson("/data/come-va.json", isComeVaSnapshot), import("./come-va.ts")]);
    const comeVa = mountComeVa(root, snapshot, { t, locale: LOCALE_TAG });
    onThemeChange(comeVa.render);
  } catch (error) {
    console.error(error);
    root.textContent = t`I dati su lavoro, crescita e tasse non sono disponibili in questo momento. Riprova ricaricando la pagina.`;
    root.setAttribute("role", "alert");
  }
}

void initializeComeVa();
