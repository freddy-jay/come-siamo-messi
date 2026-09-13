// Punto d'ingresso di ogni pagina del sito. Qui si mettono insieme i moduli, si disegna
// l'intestazione condivisa, si costruisce il contesto e si carica lo snapshot che serve:
// ogni pagina ha la sua funzione initialize*, chiamata in fondo al file.
//
// I moduli stanno in src/site/app/ e si importano staticamente: il browser scarica tutto
// il grafo in parallelo e li rivalida a ogni caricamento (Cache-Control su .js), quindi
// non serve propagare il ?v= della pagina fin dentro ogni file.

import { createAnalysisPlayground, deepDiveQuestions, explorerQuestions, renderExplorer } from "./app/analyses.ts";
import { openDataset, openFamily, readFilters, renderAtlas, renderCatalog, renderSummary } from "./app/catalog.ts";
import { createDebtPlayground, debtScenes, renderDebtExplorer, renderInterestMissionCard } from "./app/debt.ts";
import { type AppContext, createAppContext, playground } from "./context.ts";
import {
  type AccountMeasure,
  type CatalogMode,
  type CivicMetric,
  type DriverMeasure,
  type SnapshotGuard,
  type UnitKey,
  type UnitMode,
  type ValueMode,
  isAnalysesSnapshot,
  isAtlasSnapshot,
  isCatalogSnapshot,
  isComeVaSnapshot,
  isCivicEvidenceSnapshot,
  isDebtSnapshot,
  isEuropeSnapshot,
  isHouseholdsSnapshot,
  isInflationSnapshot,
  isPensionsSnapshot,
  isPublishedEvidenceSnapshot,
  isStateAccountSnapshot,
  isStateSpendingRegionsSnapshot,
  isTerritorialAccountsSnapshot,
  isWealthSnapshot
} from "./types.ts";
import { PortalError, SnapshotError, must, mustBe } from "./errors.ts";
import { renderExecutionSummary } from "./app/execution.ts";
import {
  bindHomeMedia,
  closeAccountDetail,
  createHomeAnomaliesPlayground,
  renderAccounts,
  renderAnalyses,
  renderDriverPanel,
  renderHistory,
  renderHomeAnomalies,
  renderInflationNote,
  renderSankey
} from "./app/home.ts";
import { LANG, LOCALE_TAG, dataLabel, localHref, pagePath, t } from "./app/i18n.ts";
import { rebuildDisplaySeries } from "./app/inflation.ts";
import { NAV_LINKS, renderHomeQuestions, renderRelatedQuestions, renderSiteFooter, renderSiteHeader, setNavGroup } from "./app/nav.ts";
import { renderHomeCarousel } from "./app/questions.ts";
import { createPensionsPlayground, pensionScenes, renderPensionMissionCard, renderPensionsExplorer } from "./app/pensions.ts";
import { pageSize, unitMode } from "./app/state.ts";
import { applyStoredTheme, bindThemeSwitch, onThemeChange } from "./app/theme-switch.ts";
import { renderTaxReceipt } from "./app/tax-receipt.ts";
import { createWealthPlayground, renderWealthExplorer, renderWealthPlacement, wealthScenes } from "./app/wealth.ts";

// Gli insiemi chiusi che arrivano dal DOM (il valore di un menu a tendina, un data-*
// scritto nel markup) elencati una volta sola, per poterli restringere senza asserzioni.
const ACCOUNT_MEASURES = ["finalRevenue", "finalSpending", "netBalance", "primaryBalance", "publicSaving"] as const satisfies readonly AccountMeasure[];
const DRIVER_MEASURES = ["finalSpending", "finalRevenue"] as const satisfies readonly DriverMeasure[];
const CATALOG_MODES = ["families", "datasets"] as const satisfies readonly CatalogMode[];
const VALUE_MODES = ["nominal", "real"] as const satisfies readonly ValueMode[];
const UNIT_KEYS = ["pension", "interest"] as const satisfies readonly UnitKey[];
const UNIT_MODES = ["absolute", "share"] as const satisfies readonly UnitMode[];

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
// Il carosello vive nell'intestazione della home e non dipende dallo stato: si disegna qui,
// con la domanda e la fonte di ogni scheda, e le cifre gli arrivano dai suoi snapshot.
renderHomeCarousel();
renderSiteFooter();
renderRelatedQuestions();
// Il contesto dell'applicazione nasce qui, una volta sola, dopo l'intestazione: il pulsante
// del menu e la navigazione principale li scrive renderSiteHeader(), e prima non esistono.
// Stato condiviso, nodi della pagina, interruttori euro/quota e pannelli interattivi
// viaggiano da qui in giù come parametro, invece di stare in cima a un modulo.
const ctx = createAppContext(document);
// I pannelli interattivi vivono nel contesto: nascono qui, con il contesto in mano, e le
// pagine li ritrovano con playground(ctx, ...). Nascono tutti e cinque al caricamento, come
// prima, perché bindEvents() li lega tutti su ogni pagina.
ctx.playgrounds.set("analysis", createAnalysisPlayground(ctx));
ctx.playgrounds.set("pensions", createPensionsPlayground(ctx));
ctx.playgrounds.set("debt", createDebtPlayground(ctx));
ctx.playgrounds.set("wealth", createWealthPlayground(ctx));
ctx.playgrounds.set("homeAnomalies", createHomeAnomaliesPlayground(ctx));

// Ridisegna tutto quello che la pagina corrente ha davvero. Serve a due cose che chiedono la
// stessa identica lista: l'interruttore «Come pubblicato / Rivalutato a oggi», che cambia i
// numeri, e il cambio di tema, che cambia i colori. Prima la lista stava dentro il gestore del
// primo, e il secondo l'avrebbe copiata: due elenchi che si allontanano a ogni pagina nuova.
//
// Ogni riga è protetta dal nodo che quella pagina ha: chiamarla su una pagina che non ha il
// pannello corrispondente non fa niente, ed è il motivo per cui una funzione sola basta per
// tutte e tredici le pagine.
function repaintPage(context: AppContext): void {
  const { elements } = context;
  renderInflationNote(context);
  if (elements.accountSankey) {
    renderSankey(context);
    renderHistory(context);
  }
  if (elements.analysisDeck) {
    renderDriverPanel(context);
    renderExplorer(context);
  }
  if (elements.pensionValue) renderPensionMissionCard(context);
  if (elements.pensionsDeck) renderPensionsExplorer(context);
  if (elements.interestValue) renderInterestMissionCard(context);
  if (elements.debtDeck) renderDebtExplorer(context);
  if (elements.wealthDeck) renderWealthExplorer(context);
  if (elements.homeAnomaliesStage) renderHomeAnomalies(context);
  // La ricevuta delle tasse e la riga «Dove ti collochi?» disegnano anche loro dei grafici, e
  // l'interruttore euro/quota non le toccava perché i loro numeri non dipendono dalla
  // rivalutazione. Il tema sì: qui ci sono perché ci sono dei colori, non dei numeri.
  if (elements.taxReceipt) renderTaxReceipt(context);
  if (elements.wealthPlacement) renderWealthPlacement(context);
}

function bindEvents(context: AppContext): void {
  const { elements, state } = context;
  // Menu e tema sono disponibili anche prima di aprire i dati.
  bindThemeSwitch();
  onThemeChange(() => {
    if (state.dataInitialized) repaintPage(context);
  });
  // La soglia compatta del diagramma di flusso: era un ascolto registrato all'import di
  // home.ts, cioè un effetto del modulo. Ora nasce qui, con il contesto in mano.
  bindHomeMedia(context);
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
  // Un solo ascoltatore per tutti gli interruttori euro/quota, anche per quelli disegnati
  // dopo (le schede si ridisegnano di continuo e riscrivono il proprio markup).
  document.addEventListener("click", event => {
    const node = mustBe(event.target, Element, "bersaglio del click sugli interruttori").closest("button[data-unit]");
    if (!node) return;
    const button = mustBe(node, HTMLElement, "button[data-unit]");
    const key = button.dataset["unitKey"];
    if (!key) return;
    const unitKey = mustBeOneOf(key, UNIT_KEYS, "data-unit-key");
    const mode = mustBeOneOf(button.dataset["unit"], UNIT_MODES, "data-unit");
    if (unitMode(context, unitKey) === mode) return;
    context.units.modes.set(unitKey, mode);
    context.units.renderers.get(unitKey)?.();
  });
  elements.valueModeSwitch?.addEventListener("click", event => {
    const node = mustBe(event.target, Element, "bersaglio del click su Come pubblicato/Rivalutato").closest("[data-value-mode]");
    if (!node) return;
    const mode = mustBeOneOf(mustBe(node, HTMLElement, "[data-value-mode]").dataset["valueMode"], VALUE_MODES, "data-value-mode");
    if (mode === state.valueMode) return;
    state.valueMode = mode;
    if (state.valueMode === "real") state.inflationPanelDismissed = false;
    rebuildDisplaySeries(context);
    repaintPage(context);
  });
  if (elements.accountSankey) {
    // Il click sui nodi/flussi del sankey passa dagli eventi ECharts (in renderSankey).
    must(elements.sankeyBack, "#sankey-back").addEventListener("click", () => {
      closeAccountDetail(context);
    });
    must(elements.detailClose, "#detail-close").addEventListener("click", () => {
      closeAccountDetail(context);
    });
    const accountYear = must(elements.accountYear, "#account-year");
    accountYear.addEventListener("change", () => {
      state.accountYear = Number(accountYear.value);
      renderSankey(context);
      renderHistory(context);
    });
    elements.inflationPanelClose?.addEventListener("click", () => {
      state.inflationPanelDismissed = true;
      renderInflationNote(context);
    });
    const historyMeasure = must(elements.historyMeasure, "#history-measure");
    historyMeasure.addEventListener("change", () => {
      state.historyMeasure = mustBeOneOf(historyMeasure.value, ACCOUNT_MEASURES, "#history-measure");
      renderHistory(context);
    });
    // Il grafico storico è gestito da ECharts: selezione anno via updateAxisPointer.
  }
  if (elements.analysisDeck) {
    const analysisYear = must(elements.analysisYear, "#analysis-year");
    analysisYear.addEventListener("change", () => {
      state.analysisYear = Number(analysisYear.value);
      state.driverCompareYear = null;
      renderAnalyses(context);
    });
    const analysisCompareYear = must(elements.analysisCompareYear, "#analysis-compare-year");
    analysisCompareYear.addEventListener("change", () => {
      state.driverCompareYear = analysisCompareYear.value ? Number(analysisCompareYear.value) : null;
      renderAnalyses(context);
    });
    const driverMeasure = must(elements.driverMeasure, "#driver-measure");
    driverMeasure.addEventListener("change", () => {
      state.driverMeasure = mustBeOneOf(driverMeasure.value, DRIVER_MEASURES, "#driver-measure");
      renderAnalyses(context);
    });
  }
  playground(context, "analysis").bind();
  playground(context, "pensions").bind();
  playground(context, "debt").bind();
  playground(context, "wealth").bind();
  playground(context, "homeAnomalies").bind();
  if (elements.wealthForm) {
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
        renderWealthPlacement(context);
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
      renderWealthPlacement(context);
    });
  }
  // Le schede-missione (pensioni e interessi) sono gestite da ECharts:
  // click, trascinamento e tooltip arrivano dagli eventi della libreria.
  if (elements.taxForm) {
    elements.taxForm.addEventListener("submit", event => {
      event.preventDefault();
    });
    const taxIncome = must(elements.taxIncome, "#tax-income");
    const taxAmount = must(elements.taxAmount, "#tax-amount");
    const taxReceipt = must(elements.taxReceipt, "#tax-receipt");
    taxIncome.addEventListener("input", () => {
      // Cambiare il reddito riattiva la stima automatica dell'IRPEF.
      taxAmount.dataset["manual"] = "0";
      renderTaxReceipt(context);
    });
    taxAmount.addEventListener("input", () => {
      taxAmount.dataset["manual"] = "1";
      renderTaxReceipt(context);
    });
    taxReceipt.addEventListener("click", event => {
      const line = mustBe(event.target, Element, "bersaglio del click sullo scontrino").closest("[data-mission]");
      if (!line) return;
      const code = must(mustBe(line, HTMLElement, "[data-mission]").dataset["mission"], "data-mission");
      state.taxFocus = state.taxFocus === code ? null : code;
      renderTaxReceipt(context);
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
      renderTaxReceipt(context);
    });
  }
  if (elements.grid) {
    const grid = elements.grid;
    const form = must(elements.form, "#catalog-form");
    form.addEventListener("input", () => {
      readFilters(context);
    });
    form.addEventListener("submit", event => {
      event.preventDefault();
    });
    must(elements.loadMore, "#load-more").addEventListener("click", () => {
      state.visible += pageSize();
      renderCatalog(context);
    });
    must(elements.reset, "#reset-filters").addEventListener("click", () => {
      form.reset();
      readFilters(context);
    });
    must(elements.themeStrip, "#theme-strip").addEventListener("click", event => {
      const node = mustBe(event.target, Element, "bersaglio del click sui temi").closest("[data-theme]");
      if (!node) return;
      must(elements.themeFilter, "#theme-filter").value = must(mustBe(node, HTMLElement, "[data-theme]").dataset["theme"], "data-theme");
      readFilters(context);
      grid.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    grid.addEventListener("click", event => {
      const target = mustBe(event.target, Element, "bersaglio del click sulla griglia");
      const familyNode = target.closest("[data-family-id]");
      if (familyNode) {
        openFamily(context, mustBe(familyNode, HTMLElement, "[data-family-id]").dataset["familyId"]);
        return;
      }
      const datasetNode = target.closest("[data-dataset-id]");
      if (datasetNode) openDataset(context, mustBe(datasetNode, HTMLElement, "[data-dataset-id]").dataset["datasetId"]);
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
        renderCatalog(context, { resetVisible: true });
      });
    });
    must(document.querySelector(".dialog-close"), ".dialog-close").addEventListener("click", () => {
      must(elements.dialog, "#dataset-dialog").close();
    });
    must(elements.dialogContent, "#dialog-content").addEventListener("click", event => {
      const node = mustBe(event.target, Element, "bersaglio del click nella scheda").closest("[data-dialog-dataset]");
      if (node) openDataset(context, mustBe(node, HTMLElement, "[data-dialog-dataset]").dataset["dialogDataset"]);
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

async function initializeHome(context: AppContext): Promise<void> {
  const { state } = context;
  const analysesRequest = fetchJson("/data/analyses.json", isAnalysesSnapshot);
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

async function initializeCatalog(context: AppContext): Promise<void> {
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
  if (window.location.hash) {
    const anchor = document.querySelector(window.location.hash);
    if (anchor)
      requestAnimationFrame(() => {
        anchor.scrollIntoView({ block: "start" });
      });
  }
}

async function initializeExecution(context: AppContext): Promise<void> {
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
  renderExecutionSummary(context);
  renderExplorer(context);
}

async function initializeAnalysis(context: AppContext): Promise<void> {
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
  renderInflationNote(context);
  renderDriverPanel(context);
  state.analyses = await analysesRequest;
  renderExplorer(context);
  if (requestedAnalysis)
    requestAnimationFrame(() => {
      must(elements.analysisPlayground, "#analysis-playground").scrollIntoView({ block: "center" });
    });
}

async function initializePensions(context: AppContext): Promise<void> {
  const { elements, state } = context;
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
  renderInflationNote(context);
  renderPensionMissionCard(context);
  renderPensionsExplorer(context);
  if (requestedScene)
    requestAnimationFrame(() => {
      must(elements.pensionsPlayground, "#pensions-playground").scrollIntoView({ block: "center" });
    });
}

async function initializeDebt(context: AppContext): Promise<void> {
  const { elements, state } = context;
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
  if (debtScene) state.debtSceneId = debtScene.id;
  renderInflationNote(context);
  renderInterestMissionCard(context);
  renderDebtExplorer(context);
  if (requestedScene)
    requestAnimationFrame(() => {
      must(elements.debtPlayground, "#debt-playground").scrollIntoView({ block: "center" });
    });
}

async function initializeTaxes(context: AppContext): Promise<void> {
  context.state.accounts = await fetchJson("/data/state-account.json", isStateAccountSnapshot);
  renderTaxReceipt(context);
}

async function initializeWealth(context: AppContext): Promise<void> {
  const { elements, state } = context;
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
  renderInflationNote(context);
  renderWealthPlacement(context);
  renderWealthExplorer(context);
  if (requestedScene)
    requestAnimationFrame(() => {
      must(elements.wealthPlayground, "#wealth-playground").scrollIntoView({ block: "center" });
    });
}

async function initialize(context: AppContext): Promise<void> {
  const { elements } = context;
  try {
    if (document.getElementById("income-form")) {
      const { initializeIncome } = await import("./redditi.ts");
      await initializeIncome({ t, locale: LOCALE_TAG });
    } else if (elements.pensionsDeck) await initializePensions(context);
    else if (elements.debtDeck) await initializeDebt(context);
    else if (elements.wealthDeck) await initializeWealth(context);
    else if (elements.executionSummary) await initializeExecution(context);
    else if (elements.analysisDeck) await initializeAnalysis(context);
    else if (elements.taxForm) await initializeTaxes(context);
    else if (elements.grid) await initializeCatalog(context);
    else if (!document.querySelector("[data-europe], [data-regions], [data-come-va], [data-civic-evidence]")) await initializeHome(context);
  } catch (error) {
    console.error(error);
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
      throw error;
    }
    must(elements.error, "#error-toast").hidden = false;
    throw error;
  }
}

// Il confronto europeo si carica per conto suo: se i dati Eurostat non arrivano, la pagina
// del debito pubblico resta comunque utilizzabile con i soli dati italiani.
async function initializeEuropeComparison(): Promise<void> {
  const root = document.querySelector("[data-europe]");
  if (!root) return;
  try {
    const [snapshot, { mountEuropeComparison }] = await Promise.all([fetchJson("/data/europe.json", isEuropeSnapshot), import("./europe.ts")]);
    // Il restringimento sta dentro il try apposta: se [data-europe] non fosse un nodo HTML
    // il codice di prima falliva qui su root.dataset, e il catch mostrava il messaggio di
    // ripiego. Con mustBe cambia il tipo dell'errore, non la strada che prende.
    const europeRoot = mustBe(root, HTMLElement, "[data-europe]");
    const drawEurope = (): void => {
      mountEuropeComparison(europeRoot, snapshot, { t, locale: LOCALE_TAG });
    };
    drawEurope();
    // I colori dei grafici ECharts sono cotti dentro setOption: cambiare il tema senza ridisegnare
    // lascerebbe una pagina scura con dentro un grafico chiaro. Le pagine con un modulo proprio si
    // rimontano per intero, che e' anche l'unico modo per cui non serve toccare quel modulo.
    onThemeChange(drawEurope);
  } catch (error) {
    console.error(error);
    root.textContent = t`Il confronto europeo non è disponibile in questo momento. Riprova ricaricando la pagina.`;
    root.setAttribute("role", "alert");
  }
}

// Pagina Regioni: residuo fiscale (CPT, Presidenza del Consiglio) e spesa dello
// Stato per regione (BDAP). Il modulo è caricato solo qui, come per Europa.
async function initializeRegions(): Promise<void> {
  const root = document.querySelector("[data-regions]");
  if (!root) return;
  try {
    // L'indice ISTAT serve solo per dire di quanto sono saliti i prezzi nel periodo del
    // grafico: i valori restano quelli pubblicati, non li rivalutiamo.
    const [accounts, stateSpending, inflation, { mountRegionsExplorer }] = await Promise.all([
      fetchJson("/data/territorial-accounts.json", isTerritorialAccountsSnapshot),
      fetchJson("/data/state-spending-regions.json", isStateSpendingRegionsSnapshot).catch((error: unknown) => {
        console.error(error);
        return null;
      }),
      fetchJson("/data/inflation.json", isInflationSnapshot).catch((error: unknown) => {
        console.error(error);
        return null;
      }),
      import("./regioni.ts")
    ]);
    const drawRegions = (): void => {
      mountRegionsExplorer(root, { accounts, stateSpending, inflation }, { t, locale: LOCALE_TAG });
    };
    drawRegions();
    onThemeChange(drawRegions);
  } catch (error) {
    console.error(error);
    root.textContent = t`I dati sulle regioni non sono disponibili in questo momento. Riprova ricaricando la pagina.`;
    root.setAttribute("role", "alert");
  }
}

// Pagine "Come va l'Italia?" (lavoro, crescita, pressione fiscale): un solo modulo, montato
// sull'elemento [data-come-va] con lo snapshot Eurostat, come per Europa e Regioni.
async function initializeComeVa(): Promise<void> {
  const root = document.querySelector("[data-come-va]");
  if (!root) return;
  try {
    const [snapshot, { mountComeVa }] = await Promise.all([fetchJson("/data/come-va.json", isComeVaSnapshot), import("./come-va.ts")]);
    const drawComeVa = (): void => {
      mountComeVa(root, snapshot, { t, locale: LOCALE_TAG });
    };
    drawComeVa();
    onThemeChange(drawComeVa);
  } catch (error) {
    console.error(error);
    root.textContent = t`I dati su lavoro, crescita e tasse non sono disponibili in questo momento. Riprova ricaricando la pagina.`;
    root.setAttribute("role", "alert");
  }
}

async function initializeCivicEvidence(): Promise<void> {
  const root = document.querySelector("[data-civic-evidence]");
  if (!(root instanceof HTMLElement)) return;
  const kind = root.dataset["civicEvidence"];
  const metrics: readonly CivicMetric[] =
    kind === "health"
      ? ["unmetCare", "waitingCare", "costCare", "treatableMortality"]
      : kind === "debt"
        ? ["interest", "deficit"]
        : kind === "employment"
          ? ["employment"]
          : ["employment", "unmetCare", "treatableMortality"];
  try {
    const [snapshot, { mountCivicData }] = await Promise.all([
      fetchJson("/data/civic-evidence.json", isCivicEvidenceSnapshot),
      import("./learning/civic-data.ts")
    ]);
    mountCivicData(root, snapshot, metrics, { t, locale: LOCALE_TAG });
  } catch (error) {
    console.error(error);
    root.textContent = t`I dati di questo confronto non sono disponibili in questo momento.`;
    root.setAttribute("role", "alert");
  }
}

async function initializePublishedEvidence(): Promise<void> {
  const root = document.querySelector("[data-published-evidence]");
  if (!(root instanceof HTMLElement)) return;
  const kind = mustBeOneOf(root.dataset["publishedEvidence"], ["pensions", "wages"] as const, "published evidence");
  try {
    const [snapshot, { mountPublishedData }] = await Promise.all([
      fetchJson("/data/published-evidence.json", isPublishedEvidenceSnapshot),
      import("./learning/published-data.ts")
    ]);
    mountPublishedData(root, snapshot, kind, { t, locale: LOCALE_TAG });
  } catch (error) {
    console.error(error);
    root.textContent = t`Gli scenari pubblicati non sono disponibili in questo momento.`;
    root.setAttribute("role", "alert");
  }
}

// Un ingresso comune: il lettore monta le lezioni; ogni modulo dati mantiene il
// proprio contratto e parte solo quando il suo contenitore è visibile.
async function startDataView(): Promise<void> {
  await Promise.all([
    initialize(ctx),
    initializeEuropeComparison(),
    initializeRegions(),
    initializeComeVa(),
    initializeCivicEvidence(),
    initializePublishedEvidence()
  ]);
  ctx.state.dataInitialized = true;
}

async function startPage(): Promise<void> {
  bindEvents(ctx);
  const main = document.querySelector("main");
  if (!(main instanceof HTMLElement)) return;
  const copy = { t, locale: LOCALE_TAG, dataLabel };
  if (main.hasAttribute("data-learning-home")) {
    if (["#conti", "#andamento", "#movimenti"].includes(window.location.hash)) {
      const url = new URL(localHref("/conti"), window.location.origin);
      url.search = window.location.search;
      url.searchParams.set("vista", "dati");
      url.hash = window.location.hash;
      window.location.replace(url.href);
      return;
    }
    const { mountLearningHome } = await import("./learning/home.ts");
    await mountLearningHome(main, copy, fetchJson);
    return;
  }
  const { courseIdFromPath, loadCourse } = await import("./learning/loader.ts");
  const id = courseIdFromPath(pagePath());
  if (!id) {
    await startDataView();
    return;
  }
  const params = new URLSearchParams(window.location.search);
  const hasDataAnchor = window.location.hash && !["#top", "#contenuto"].includes(window.location.hash);
  if (!params.has("vista") && !params.has("passo") && (hasDataAnchor || params.has("scene") || params.has("analysis"))) {
    params.set("vista", "dati");
    window.history.replaceState(null, "", window.location.pathname + "?" + params.toString() + window.location.hash);
  }
  const { createReadingHost, mountCourseReader, showCourseError, showCourseLoading } = await import("./learning/reader.ts");
  const host = createReadingHost(main, copy, localHref("/"), startDataView);
  showCourseLoading(host, NAV_LINKS.find(link => link.href === "/" + id)?.question ?? t`Da dove vengono questi dati?`);
  try {
    mountCourseReader(host, await loadCourse(id, copy, fetchJson));
  } catch (error) {
    console.error(error);
    showCourseError(host);
  }
}

void startPage();
