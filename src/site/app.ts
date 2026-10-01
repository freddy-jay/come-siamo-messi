// Punto d'ingresso di ogni pagina del sito. Qui si mettono insieme i moduli, si disegna
// l'intestazione condivisa, si costruisce il contesto e si carica lo snapshot che serve:
// ogni pagina ha la sua funzione initialize*, chiamata in fondo al file.
//
// I moduli stanno in src/site/app/ e si importano staticamente: il browser scarica tutto
// il grafo in parallelo e li rivalida a ogni caricamento (Cache-Control su .js), quindi
// non serve propagare il ?v= della pagina fin dentro ogni file. Fanno eccezione i moduli di una
// pagina sola (app/debt.ts, app/wealth.ts, e quelli di redditi, europa, regioni, come-va): entrano
// con import() dalla funzione che carica la pagina, e src/site/page-start.ts li fa precaricare
// solo lì, così le altre pagine non ne scaricano il codice.

import { createAnalysisPlayground, deepDiveQuestions, explorerQuestions, renderExplorer } from "./app/analyses.ts";
import { openDataset, openFamily, readFilters, renderAtlas, renderCatalog, renderSummary } from "./app/catalog.ts";
import { type AppContext, createAppContext, playground } from "./context.ts";
import {
  type AccountMeasure,
  type CatalogMode,
  type DriverMeasure,
  type EuropeWireSnapshot,
  type SnapshotGuard,
  type UnitKey,
  type UnitMode,
  type ValueMode,
  isAnalysesSnapshot,
  isAtlasSnapshot,
  isCatalogSnapshot,
  isComeVaSnapshot,
  isDebtSnapshot,
  isEuroJourneySnapshot,
  isEuropeDebtSnapshot,
  isEuropeWireSnapshot,
  isHouseholdsSnapshot,
  isInflationSnapshot,
  isPensionsSnapshot,
  isStateAccountSnapshot,
  isStateSpendingRegionsSnapshot,
  isTerritorialAccountsSnapshot,
  isWealthSnapshot
} from "./types.ts";
import { PortalError, SnapshotError, assertNever, must, mustBe } from "./errors.ts";
import { mainPage } from "./page-start.ts";
import { echartsReady } from "./echarts.ts";
import { writeValueModeUrl } from "./app/chart-state.ts";
import { renderExecutionSummary } from "./app/execution.ts";
import { bindHomeMedia, closeAccountDetail, renderAccounts, renderAnalyses, renderDriverPanel, renderHistory, renderSankey } from "./app/home.ts";
import { renderInflationNote } from "./app/inflation-note.ts";
import { LANG, LOCALE_TAG, t } from "./app/i18n.ts";
import { rebuildDisplaySeries } from "./app/inflation.ts";
import { NAV_LINKS, renderRelatedQuestions, renderSiteFooter, renderSiteHeader, setNavGroup } from "./app/nav.ts";
import { renderHomeCarousel } from "./app/questions.ts";
import { createPensionsPlayground, pensionScenes, renderPensionMissionCard, renderPensionsExplorer, restorePensionLocation } from "./app/pensions.ts";
import { pageSize, unitMode } from "./app/state.ts";
import { applyStoredTheme, bindThemeSwitch, onThemeChange } from "./app/theme-switch.ts";
import { renderTaxReceipt } from "./app/tax-receipt.ts";

// Gli insiemi chiusi che arrivano dal DOM (il valore di un menu a tendina, un data-*
// scritto nel markup) elencati una volta sola, per poterli restringere senza asserzioni.
const ACCOUNT_MEASURES = ["finalRevenue", "finalSpending", "netBalance", "primaryBalance", "publicSaving"] as const satisfies readonly AccountMeasure[];
const DRIVER_MEASURES = ["finalSpending", "finalRevenue"] as const satisfies readonly DriverMeasure[];
const CATALOG_MODES = ["families", "datasets"] as const satisfies readonly CatalogMode[];
const VALUE_MODES = ["nominal", "real"] as const satisfies readonly ValueMode[];
const UNIT_KEYS = ["pension"] as const satisfies readonly UnitKey[];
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
// Un link con ?euro=oggi apre la pagina già rivalutata a oggi: è lo stato che Condividi porta dalle
// schede con il commutatore «Come pubblicato / Rivalutato a oggi».
if (new URLSearchParams(window.location.search).get("euro") === "oggi") ctx.state.valueMode = "real";
// I pannelli interattivi vivono nel contesto: nascono qui, con il contesto in mano, e le
// pagine li ritrovano con playground(ctx, ...). Questi due nascono al caricamento, perché
// bindEvents() li lega su ogni pagina. Quelli del debito e della ricchezza nascono con il loro
// modulo, che arriva con import() solo su quelle due pagine (initializeDebt, initializeWealth):
// gli altri li cercano con ctx.playgrounds.get, che sulle altre pagine non trova niente.
ctx.playgrounds.set("analysis", createAnalysisPlayground(ctx));
ctx.playgrounds.set("pensions", createPensionsPlayground(ctx));

// Ridisegna tutto quello che la pagina corrente ha davvero. Serve a due cose che chiedono la
// stessa identica lista: l'interruttore «Come pubblicato / Rivalutato a oggi», che cambia i
// numeri, e il cambio di tema, che cambia i colori. Prima la lista stava dentro il gestore del
// primo, e il secondo l'avrebbe copiata: due elenchi che si allontanano a ogni pagina nuova.
//
// Ogni riga è protetta dal nodo che quella pagina ha: chiamarla su una pagina che non ha il
// pannello corrispondente non fa niente, ed è il motivo per cui una funzione sola basta per
// tutte e tredici le pagine.
// Il commutatore «Come pubblicato / Rivalutato a oggi» dentro le schede: uno stato per pagina, che cambia tutte le
// schede in euro insieme e va nell'URL come ?euro=oggi, così un link condiviso apre la stessa
// lettura. Non si porta da una pagina all'altra: ogni pagina parte come pubblicata. Il comando in
// cima alla home, l'unica pagina che lo ha ancora, passa di qui anche lui: con un corpo suo lasciava
// ?euro=oggi nell'URL dopo «Come pubblicato», e il link dell'altra lingua lo portava con sé.
function applyValueMode(context: AppContext, mode: ValueMode): void {
  const { state } = context;
  if (mode === state.valueMode) return;
  state.valueMode = mode;
  if (state.valueMode === "real") state.inflationPanelDismissed = false;
  const url = new URL(window.location.href);
  writeValueModeUrl(url.searchParams, mode);
  window.history.replaceState(null, "", url);
  rebuildDisplaySeries(context);
  repaintPage(context);
}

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
  if (elements.pensionsPlayground) renderPensionsExplorer(context);
  // Senza argomento render ridisegna tutte le schede della pagina. La frase d'apertura del debito
  // resta com'è: è «come pubblicato», non cambia con la rivalutazione né con il tema.
  if (elements.debtPlayground) context.playgrounds.get("debt")?.render();
  if (elements.wealthPlayground) context.playgrounds.get("wealth")?.render();
  // La ricevuta delle tasse e la riga «Dove ti collochi?» disegnano anche loro dei grafici, e
  // l'interruttore euro/quota non le toccava perché i loro numeri non dipendono dalla
  // rivalutazione. Il tema sì: qui ci sono perché ci sono dei colori, non dei numeri.
  if (elements.taxReceipt) renderTaxReceipt(context);
  if (elements.wealthPlacement) context.playgrounds.get("wealthLocator")?.render();
}

function bindEvents(context: AppContext): void {
  const { elements, state } = context;
  // L'interruttore del tema e il ridisegno che ne consegue si legano qui, non al caricamento del
  // modulo: bindEvents() gira dopo che lo snapshot e' arrivato, e repaintPage() disegna con i dati
  // in mano. Legarlo prima vorrebbe dire un ridisegno su uno stato ancora vuoto.
  bindThemeSwitch();
  onThemeChange(() => {
    repaintPage(context);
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
    applyValueMode(context, mustBeOneOf(mustBe(node, HTMLElement, "[data-value-mode]").dataset["valueMode"], VALUE_MODES, "data-value-mode"));
  });
  // Lo stesso cambio dai commutatori «Come pubblicato / Rivalutato a oggi» dentro le schede: qualunque scheda lo
  // accenda, lo stato è uno e lo applica un posto solo.
  document.addEventListener("valuemodechange", event => {
    if (!(event instanceof CustomEvent)) return;
    applyValueMode(context, mustBeOneOf(typeof event.detail === "string" ? event.detail : undefined, VALUE_MODES, "valuemodechange"));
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
  // Debito e ricchezza (schede e «Dove si colloca la tua famiglia?») esistono solo sulle loro
  // pagine, dove initializeDebt e initializeWealth li creano prima di chiamare bindEvents.
  context.playgrounds.get("debt")?.bind();
  context.playgrounds.get("wealth")?.bind();
  context.playgrounds.get("wealthLocator")?.bind();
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
//
// La richiesta è quella predefinita, senza opzioni di cache: è identica al <link rel="preload"
// as="fetch" crossorigin> che la testata di ogni pagina apre per lo stesso indirizzo, e il browser
// riusa la risposta già partita invece di scaricarla una seconda volta. Con cache: "no-store" il
// precarico andava sprecato e ogni visita riscaricava il JSON intero; ora il server lo manda con
// no-cache e il browser lo rivalida (un 304 di poche centinaia di byte se non è cambiato).
export async function fetchJson<T>(path: string, guard: SnapshotGuard<T>): Promise<T> {
  const response = await fetch(path);
  if (!response.ok) throw new SnapshotError(path, `HTTP ${response.status} da ${path}`);
  const payload: unknown = await response.json();
  if (!guard(payload)) throw new SnapshotError(path, `Struttura inattesa nello snapshot ${path}`);
  return payload;
}

async function initializeHome(context: AppContext): Promise<void> {
  const { state } = context;
  // Il conto, l'inflazione e basta: analyses.json (7 MB) serviva solo alle bolle dei movimenti,
  // che la home non ha più.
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
  bindEvents(context);
  if (window.location.hash) {
    const anchor = document.querySelector(window.location.hash);
    if (anchor)
      requestAnimationFrame(() => {
        anchor.scrollIntoView({ block: "start" });
      });
  }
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
  bindEvents(context);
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
  bindEvents(context);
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
  bindEvents(context);
  state.analyses = await analysesRequest;
  renderExplorer(context);
  if (requestedAnalysis)
    requestAnimationFrame(() => {
      must(elements.analysisPlayground, "#analysis-playground").scrollIntoView({ block: "center" });
    });
}

async function initializePensions(context: AppContext): Promise<void> {
  const { state } = context;
  // La scheda degli occupati per pensionato ha un modulo suo, chiesto insieme ai dati: su ogni altra
  // pagina il suo codice non si scarica (page-start.ts lo precarica solo qui).
  const [accounts, inflation, pensions, { renderWorkersScene }] = await Promise.all([
    fetchJson("/data/state-account.json", isStateAccountSnapshot),
    fetchJson("/data/inflation.json", isInflationSnapshot),
    fetchJson("/data/pensions.json", isPensionsSnapshot),
    import("./app/pensions-workers.ts")
  ]);
  context.lazyScenes.set("pensionWorkers", renderWorkersScene);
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
  bindEvents(context);
  renderPensionMissionCard(context);
  renderPensionsExplorer(context);
  // Un link a una scheda (?scene= o l'ancora) porta a quella scheda, e apre il dettaglio che la
  // contiene se è chiuso.
  restorePensionLocation();
}

// Disegnate o fallite, le schede non sono più in attesa. Il primo disegno di ogni scheda toglie già
// aria-busy (mountPlayground), ma se i dati non arrivano non disegna nessuno: senza questo
// main:has([aria-busy]) in styles.css terrebbe la pagina alta uno schermo, con le sagome accese.
function releaseWaitingCards(): void {
  for (const card of document.querySelectorAll('.analysis-playground[aria-busy="true"]')) card.removeAttribute("aria-busy");
}

async function initializeDebt(context: AppContext): Promise<void> {
  const { state } = context;
  try {
    // I dati partono subito; il modulo della pagina arriva intanto (import(), solo su questa
    // pagina: le altre non scaricano il codice del debito) e le schede nascono prima dei dati.
    const data = Promise.all([
      fetchJson("/data/state-account.json", isStateAccountSnapshot),
      fetchJson("/data/inflation.json", isInflationSnapshot),
      fetchJson("/data/debt.json", isDebtSnapshot)
    ]);
    const { createDebtPlayground, debtScenes, renderDebtExplorer, restoreDebtLocation } = await import("./app/debt.ts");
    context.playgrounds.set("debt", createDebtPlayground(context));
    const [accounts, inflation, debt] = await data;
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
    bindEvents(context);
    renderDebtExplorer(context);
    // Un link a una scheda (?scene= o l'ancora) porta a quella scheda, e apre il dettaglio che la
    // contiene se è chiuso.
    restoreDebtLocation();
  } finally {
    releaseWaitingCards();
  }
}

async function initializeTaxes(context: AppContext): Promise<void> {
  context.state.accounts = await fetchJson("/data/state-account.json", isStateAccountSnapshot);
  bindEvents(context);
  renderTaxReceipt(context);
}

async function initializeWealth(context: AppContext): Promise<void> {
  const { state } = context;
  try {
    // Come per il debito: i dati partono, il modulo della pagina arriva con import(), le schede e
    // la riga «Dove si colloca la tua famiglia?» nascono prima dei dati.
    const data = Promise.all([
      fetchJson("/data/state-account.json", isStateAccountSnapshot),
      fetchJson("/data/inflation.json", isInflationSnapshot),
      fetchJson("/data/wealth.json", isWealthSnapshot),
      fetchJson("/data/households.json", isHouseholdsSnapshot)
    ]);
    const { createWealthLocator, createWealthPlayground, renderWealthExplorer, restoreWealthLocation, wealthScenes } = await import("./app/wealth.ts");
    context.playgrounds.set("wealth", createWealthPlayground(context));
    context.playgrounds.set("wealthLocator", createWealthLocator(context));
    const [accounts, inflation, wealth, households] = await data;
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
    bindEvents(context);
    playground(context, "wealthLocator").render();
    renderWealthExplorer(context);
    // Come su /pensioni e /debito-pubblico: ?scene= o l'ancora portano alla scheda, e aprono il
    // dettaglio delle altre domande se la scheda sta lì dentro.
    restoreWealthLocation();
  } finally {
    releaseWaitingCards();
  }
}

// Pagina "Che cosa vuol dire?": il vocabolario ha un modulo suo, caricato solo qui come quelli
// di redditi e regioni. Menu e tasti condivisi vivono in bindEvents; i dati degli esempi il
// modulo li chiede da sé, e solo quando il lettore apre un esempio: la pagina si apre senza
// scaricare nessuno snapshot.
async function initializeVocabulary(context: AppContext): Promise<void> {
  bindEvents(context);
  const root = mustBe(document.querySelector("[data-vocabulary]"), HTMLElement, "[data-vocabulary]");
  const { mountVocabulary } = await import("./vocabolario.ts");
  mountVocabulary(root, { t, locale: LOCALE_TAG, pages: NAV_LINKS, fetchJson });
}

async function initializeIncomePage(context: AppContext): Promise<void> {
  bindEvents(context);
  const { initializeIncome } = await import("./redditi.ts");
  await initializeIncome({ t, locale: LOCALE_TAG });
}

async function initialize(context: AppContext): Promise<void> {
  const { elements } = context;
  try {
    // La pagina si riconosce con i selettori di src/site/page-start.ts, gli stessi da cui
    // scripts/build-preloads.ts ricava i precarichi della testata.
    const page = mainPage(selector => document.querySelector(selector) !== null);
    switch (page) {
      case "income":
        await initializeIncomePage(context);
        break;
      case "pensions":
        await initializePensions(context);
        break;
      case "debt":
        await initializeDebt(context);
        break;
      case "wealth":
        await initializeWealth(context);
        break;
      case "execution":
        await initializeExecution(context);
        break;
      case "analysis":
        await initializeAnalysis(context);
        break;
      case "taxes":
        await initializeTaxes(context);
        break;
      case "catalog":
        await initializeCatalog(context);
        break;
      case "vocabulary":
        await initializeVocabulary(context);
        break;
      // Europa, regioni e come-va montano il loro modulo a parte (initializeEuropeComparison e
      // le altre qui sotto), ma menu, hamburger e tasti condivisi vivono in bindEvents: senza
      // questa riga il menu resta muto.
      // Le pagine senza dati (static, la 404) uguale: menu e piè di pagina e basta.
      case "ownModule":
      case "static":
        bindEvents(context);
        break;
      case "home":
        await initializeHome(context);
        break;
      default:
        assertNever(page, "pagina");
    }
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
      return;
    }
    must(elements.error, "#error-toast").hidden = false;
  }
}

void initialize(ctx);

// Il confronto europeo si carica per conto suo: se i dati Eurostat non arrivano, la pagina
// del debito pubblico resta comunque utilizzabile con i soli dati italiani. /europa legge
// europe.json intero; il confronto dentro /debito-pubblico, fermo sul debito, legge la sua fetta
// (europe-debt.json, 11 KB invece di 51): due funzioni, una per indirizzo, come in page-start.ts.
async function initializeEuropeComparison(): Promise<void> {
  const root = document.querySelector("[data-europe-full]");
  if (root) await mountEurope(root, fetchJson("/data/europe.json", isEuropeWireSnapshot));
}

async function initializeEuropeDebt(): Promise<void> {
  const root = document.querySelector("[data-europe-debt]");
  if (root) await mountEurope(root, fetchJson("/data/europe-debt.json", isEuropeDebtSnapshot));
}

async function mountEurope(root: Element, data: Promise<EuropeWireSnapshot>): Promise<void> {
  try {
    // Il confronto è fatto di grafici: la libreria parte insieme ai dati, non dopo.
    const [snapshot, { mountEuropeComparison }] = await Promise.all([data, import("./europe.ts"), echartsReady()]);
    // Il restringimento sta dentro il try apposta: se [data-europe] non fosse un nodo HTML
    // il codice di prima falliva qui su root.dataset, e il catch mostrava il messaggio di
    // ripiego. Con mustBe cambia il tipo dell'errore, non la strada che prende.
    const europeRoot = mustBe(root, HTMLElement, "[data-europe]");
    // Il montaggio restituisce la sua pulizia (l'osservatore delle misure e le istanze ECharts): si
    // chiama prima di rimontare, o a ogni cambio di tema restavano in memoria i grafici di prima.
    let disposeEurope: (() => void) | null = null;
    const drawEurope = (): void => {
      disposeEurope?.();
      disposeEurope = mountEuropeComparison(europeRoot, snapshot, { t, locale: LOCALE_TAG });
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
  } finally {
    // Disegnato o fallito, il riquadro non è più in attesa: main:has([aria-busy]) in styles.css
    // smette di tenere uno schermo intero per lui.
    root.removeAttribute("aria-busy");
  }
}

void initializeEuropeComparison();
void initializeEuropeDebt();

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
      import("./regioni.ts"),
      // La pagina è un grafico: la libreria parte insieme ai dati, non dopo.
      echartsReady()
    ]);
    // Come per Europa: la pulizia del montaggio di prima (osservatore e tre istanze ECharts) si
    // chiama prima di rimontare, altrimenti ogni cambio di tema lasciava tre grafici in memoria.
    let disposeRegions: (() => void) | null = null;
    const drawRegions = (): void => {
      disposeRegions?.();
      disposeRegions = mountRegionsExplorer(root, { accounts, stateSpending, inflation }, { t, locale: LOCALE_TAG });
    };
    drawRegions();
    onThemeChange(drawRegions);
  } catch (error) {
    console.error(error);
    root.textContent = t`I dati sulle regioni non sono disponibili in questo momento. Riprova ricaricando la pagina.`;
    root.setAttribute("role", "alert");
  } finally {
    // Come per il confronto europeo: finita l'attesa, il riquadro non tiene più il posto.
    root.removeAttribute("aria-busy");
  }
}

void initializeRegions();

// Pagine "Come va l'Italia?" (lavoro, crescita, pressione fiscale): un solo modulo, montato
// sull'elemento [data-come-va] con lo snapshot Eurostat, come per Europa e Regioni.
async function initializeComeVa(): Promise<void> {
  const root = document.querySelector("[data-come-va]");
  if (!root) return;
  try {
    // La frase d'apertura è già nell'HTML, il resto sono grafici: la libreria parte insieme ai dati.
    const [snapshot, { mountComeVa }] = await Promise.all([fetchJson("/data/come-va.json", isComeVaSnapshot), import("./come-va.ts"), echartsReady()]);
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

void initializeComeVa();

// Pagina «Il viaggio di un euro»: dal costo del lavoro al carrello (Eurostat e Bollettino
// petrolifero della Commissione europea). Si monta come Europa, Regioni e «Come va»: un modulo
// suo, caricato solo qui. L'indice ISTAT serve alla scheda del risparmio: se non arriva, quella
// scheda lo dice e il resto della pagina funziona lo stesso.
async function initializeEuroJourney(): Promise<void> {
  const root = document.querySelector("[data-euro-journey]");
  if (!root) return;
  try {
    const [snapshot, inflation, { mountEuroJourney, euroJourneyLead }] = await Promise.all([
      fetchJson("/data/euro-journey.json", isEuroJourneySnapshot),
      fetchJson("/data/inflation.json", isInflationSnapshot).catch((error: unknown) => {
        console.error(error);
        return null;
      }),
      import("./euro-journey.ts")
    ]);
    const journeyRoot = mustBe(root, HTMLElement, "[data-euro-journey]");
    // La frase d'apertura sta nell'intestazione, fuori dal nodo che il modulo riscrive: il testo
    // di riserva nell'HTML ha i numeri dell'ultima sincronizzazione, questa li rilegge dallo snapshot.
    const lead = document.querySelector("[data-euro-lead]");
    const sentence = euroJourneyLead(snapshot, { t, locale: LOCALE_TAG });
    if (lead && sentence) lead.textContent = sentence;
    const drawJourney = (): void => {
      mountEuroJourney(journeyRoot, { snapshot, inflation }, { t, locale: LOCALE_TAG });
    };
    drawJourney();
    onThemeChange(drawJourney);
  } catch (error) {
    console.error(error);
    root.textContent = t`I dati sul viaggio di un euro non sono disponibili in questo momento. Riprova ricaricando la pagina.`;
    root.setAttribute("role", "alert");
  }
}

void initializeEuroJourney();
