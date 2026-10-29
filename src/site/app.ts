// Punto d'ingresso di ogni pagina del sito. Qui si mettono insieme i moduli, si disegna
// l'intestazione condivisa, si costruisce il contesto e si carica lo snapshot che serve:
// ogni pagina ha la sua funzione initialize*, chiamata in fondo al file.
//
// I moduli stanno in src/site/app/ e si importano staticamente: il browser scarica tutto
// il grafo in parallelo e li rivalida a ogni caricamento (Cache-Control su .js), quindi
// non serve propagare il ?v= della pagina fin dentro ogni file. Fanno eccezione i moduli di una
// pagina sola (app/home.ts, app/analyses.ts, app/debt.ts, app/wealth.ts, app/catalog.ts,
// app/execution.ts, app/tax-receipt.ts, e quelli di redditi, europa, regioni, crescita, lavoro,
// pressione fiscale, vocabolario e del viaggio di un euro): entrano con import() dalla funzione che carica la pagina, e
// src/site/page-start.ts li fa precaricare solo lì, così le altre pagine non ne scaricano il codice.
// Quello che il ridisegno e i comandi condivisi chiedono a quei moduli passa da ctx.playgrounds,
// dove la pagina li registra appena arrivano (repaintPage, bindEvents).

import { type AppContext, createAppContext, playground } from "./context.ts";
import {
  type CatalogSnapshot,
  type EuropeWireSnapshot,
  type SnapshotGuard,
  type UnitKey,
  type UnitMode,
  type ValueMode,
  isAnalysesSnapshot,
  isAtlasSnapshot,
  isCatalogIndexSnapshot,
  isCatalogSnapshot,
  isComeVaSnapshot,
  isDebtSnapshot,
  isEuroJourneySnapshot,
  isEuropeDebtSnapshot,
  isEuropeWireSnapshot,
  isExecutionSnapshot,
  isHouseholdsSnapshot,
  isInequalitySnapshot,
  isInflationSnapshot,
  isPensionsSnapshot,
  isStateAccountSnapshot,
  isStateSpendingRegionsSnapshot,
  isTerritorialAccountsSnapshot,
  isWealthSnapshot
} from "./types.ts";
import { SnapshotError, assertNever, must, mustBe, mustBeOneOf } from "./errors.ts";
import { mainPage } from "./page-start.ts";
import { echartsReady } from "./echarts.ts";
import { writeValueModeUrl } from "./app/chart-state.ts";
import { renderInflationNote } from "./app/inflation-note.ts";
import { LANG, LOCALE_TAG, t } from "./app/i18n.ts";
import { rebuildDisplaySeries } from "./app/inflation.ts";
import { NAV_LINKS, renderRelatedQuestions, renderSiteFooter, renderSiteHeader, setNavGroup, sharePage } from "./app/nav.ts";
import { unitMode } from "./app/state.ts";
import { applyStoredTheme, bindThemeSwitch, onThemeChange } from "./app/theme-switch.ts";

// Gli insiemi chiusi che arrivano dal DOM (il valore di un menu a tendina, un data-*
// scritto nel markup) elencati una volta sola, per poterli restringere senza asserzioni (quelli dei
// comandi della home stanno in app/home.ts, che li usa).
const VALUE_MODES = ["nominal", "real"] as const satisfies readonly ValueMode[];
const UNIT_KEYS = ["pension"] as const satisfies readonly UnitKey[];
const UNIT_MODES = ["absolute", "share"] as const satisfies readonly UnitMode[];

// Il tema prima di tutto il resto: lo script in linea nel <head> di ogni pagina ha già scritto
// data-theme prima che arrivasse il foglio di stile, e questa riga rimette le cose a posto se una
// pagina quello script non ce l'ha. Va comunque prima di renderSiteHeader(), che disegna
// l'interruttore leggendo la preferenza.
applyStoredTheme();
renderSiteHeader();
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
// I pannelli interattivi vivono nel contesto, in ctx.playgrounds. Nascono tutti con il loro modulo,
// che arriva con import() solo sulla pagina che li mostra: il conto dello Stato della home
// (initializeHome), «Voce per voce» di /previsto-e-speso e /analisi (initializeExecution,
// initializeAnalysis), pensioni, debito, ricchezza e disuguaglianza. repaintPage e bindEvents li
// cercano con ctx.playgrounds.get, che sulle altre pagine non trova niente. Fino a ottobre 2026 la
// home e le analisi stavano nel grafo di app.js e ogni pagina ne scaricava il codice.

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
  // La scheda scura della home (src/site/home-page.ts) e il pannello dei movimenti di /analisi: i loro
  // moduli arrivano con import() solo lì (initializeHome, initializeAnalysis).
  context.playgrounds.get("accounts")?.render();
  if (elements.analysisDeck) {
    context.playgrounds.get("drivers")?.render();
    context.playgrounds.get("analysis")?.render();
  }
  // Senza argomento il pannello delle pensioni ridisegna anche la frase d'apertura e la scheda del
  // bilancio in «Altre domande».
  if (elements.pensionsPlayground) context.playgrounds.get("pensions")?.render();
  // /debito-pubblico (src/site/debt-page.ts): il tema cambia i colori dei suoi quattro grafici.
  context.playgrounds.get("debt")?.render();
  // /crescita (src/site/growth-page.ts): il tema cambia i colori del grafico del ritorno al 2008.
  context.playgrounds.get("growth")?.render();
  // /lavoro (src/site/labour-page.ts): il tema cambia i colori dei suoi quattro grafici.
  context.playgrounds.get("labour")?.render();
  // /pressione-fiscale (src/site/tax-burden-page.ts): il tema cambia i colori del grafico della storia.
  context.playgrounds.get("taxBurden")?.render();
  // /europa (src/site/europe-page.ts): il tema cambia i colori del grafico della storia.
  context.playgrounds.get("europe")?.render();
  if (elements.wealthPlayground) context.playgrounds.get("wealth")?.render();
  // La riga «Dove ti collochi?» disegna anche lei dei grafici, e l'interruttore euro/quota non la
  // toccava perché i suoi numeri non dipendono dalla rivalutazione. Il tema sì: qui c'è perché ci
  // sono dei colori, non dei numeri. Lo scontrino delle tasse si ridisegna dal suo modulo
  // (initializeTaxes), che le altre pagine non caricano.
  if (elements.wealthPlacement) context.playgrounds.get("wealthLocator")?.render();
  // /disuguaglianza (src/site/inequality-page.ts): il tema cambia i colori dei suoi quattro grafici.
  context.playgrounds.get("inequality")?.render();
}

// L'elemento nominato dall'ancora dell'indirizzo, o null. querySelector con l'ancora «2024» lancia (un id
// non può iniziare con una cifra, come selettore), e l'errore finiva nel catch di initialize():
// la home mostrava il riquadro d'errore e il catalogo «non disponibile» a dati arrivati.
// getElementById accetta qualunque id; decodeURIComponent lancia su un % spaiato.
function hashTarget(): HTMLElement | null {
  try {
    return document.getElementById(decodeURIComponent(window.location.hash.slice(1)));
  } catch {
    return null;
  }
}

function bindEvents(context: AppContext): void {
  // Una volta sola per pagina: si chiama a dati arrivati e, se i dati non arrivano, dal catch di
  // initialize(), che prima lasciava menu e tema senza ascoltatori (sul telefono non si usciva
  // dalla pagina). L'attributo sull'elemento html è lo stato, non una variabile di modulo.
  if (document.documentElement.hasAttribute("data-events-bound")) return;
  document.documentElement.setAttribute("data-events-bound", "");
  const { elements } = context;
  // L'interruttore del tema e il ridisegno che ne consegue si legano qui, non al caricamento del
  // modulo: bindEvents() gira dopo che lo snapshot e' arrivato, e repaintPage() disegna con i dati
  // in mano. Legarlo prima vorrebbe dire un ridisegno su uno stato ancora vuoto.
  bindThemeSwitch();
  // Se i dati non sono arrivati (bindEvents dal catch di initialize) non c'è niente da ridisegnare:
  // il tema cambia lo stesso, e l'errore del ridisegno resta in console invece di interrompere gli
  // altri ascoltatori del cambio di tema.
  onThemeChange(() => {
    try {
      repaintPage(context);
    } catch (error) {
      console.error(error);
    }
  });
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
  // I comandi del conto dello Stato (home) e dei movimenti (/analisi) stanno in app/home.ts, con i
  // loro moduli: initializeHome e initializeAnalysis registrano i pannelli prima di chiamare
  // bindEvents. Così «Voce per voce» (initializeExecution e initializeAnalysis).
  context.playgrounds.get("accounts")?.bind();
  context.playgrounds.get("drivers")?.bind();
  context.playgrounds.get("analysis")?.bind();
  context.playgrounds.get("pensions")?.bind();
  // Debito e ricchezza (schede e «Dove si colloca la tua famiglia?») esistono solo sulle loro
  // pagine, dove initializeDebt e initializeWealth li creano prima di chiamare bindEvents.
  context.playgrounds.get("debt")?.bind();
  context.playgrounds.get("wealth")?.bind();
  context.playgrounds.get("wealthLocator")?.bind();
  context.playgrounds.get("inequality")?.bind();
  // Le schede-missione (pensioni e interessi) sono gestite da ECharts:
  // click, trascinamento e tooltip arrivano dagli eventi della libreria.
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
//
// Una richiesta che non risponde più lasciava le sagome accese per sempre, senza un messaggio: chi
// aspetta deve sapere che cosa succede (Apple HIG, Loading: «Clearly communicate that content is
// loading», https://developer.apple.com/design/human-interface-guidelines/loading). Dopo 15 secondi
// senza risposta la richiesta si interrompe e arriva agli stessi rami d'errore di un HTTP 500 (il
// toast con «Ricarica la pagina per riprovare»). Il limite vale fino all'arrivo della risposta, non
// per tutto il download: analyses.json pesa 7 MB e su una rete lenta il corpo può impiegarne di più
// senza essere appeso. Un segnale non cambia la richiesta agli occhi del precarico, che resta riusato.
const RESPONSE_TIMEOUT_MS = 15_000;

export async function fetchJson<T>(path: string, guard: SnapshotGuard<T>): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new SnapshotError(path, `Nessuna risposta da ${path} in ${RESPONSE_TIMEOUT_MS / 1000} secondi`));
  }, RESPONSE_TIMEOUT_MS);
  const response = await fetch(path, { signal: controller.signal }).finally(() => {
    clearTimeout(timer);
  });
  if (!response.ok) throw new SnapshotError(path, `HTTP ${response.status} da ${path}`);
  const payload: unknown = await response.json();
  if (!guard(payload)) throw new SnapshotError(path, `Struttura inattesa nello snapshot ${path}`);
  return payload;
}

async function initializeHome(context: AppContext): Promise<void> {
  const { state } = context;
  // Il conto e l'inflazione e basta. Frase, cifre e barre sono già nell'HTML (scripts/build-leads.ts):
  // il modulo della home (src/site/home-page.ts) disegna solo la scheda scura e le fonti, e arriva con
  // import() insieme ai dati (page-start.ts lo precarica solo qui).
  const [accounts, inflation, { createHomeController }] = await Promise.all([
    fetchJson("/data/state-account.json", isStateAccountSnapshot),
    fetchJson("/data/inflation.json", isInflationSnapshot),
    import("./home-page.ts")
  ]);
  state.accounts = accounts;
  state.inflation = inflation;
  state.inflationIndex = inflation.index;
  state.inflationBaseYear = accounts.coverage.latestActualYear;
  const home = createHomeController(context);
  context.playgrounds.set("accounts", home);
  home.render();
  // «Come pubblicato / Rivalutato a oggi» nella scheda scura segue la scelta arrivata con ?euro=oggi.
  renderInflationNote(context);
  bindEvents(context);
  if (window.location.hash) {
    const anchor = hashTarget();
    if (anchor)
      requestAnimationFrame(() => {
        anchor.scrollIntoView({ block: "start" });
      });
  }
}

// Il catalogo completo (catalog.json, 6,4 MB, 330 KB compresso) serve solo a chi apre le
// pubblicazioni: la vista «Pubblicazioni» e la finestra di una famiglia. La richiesta è una sola
// anche se il lettore tocca due volte; se fallisce si può riprovare, e la pagina lo dice invece
// di restare in attesa.
function loadFullCatalog(context: AppContext): Promise<CatalogSnapshot> {
  const { state, elements } = context;
  if (state.catalog !== null) return Promise.resolve(state.catalog);
  if (state.catalogRequest !== null) return state.catalogRequest;
  const request = fetchJson("/data/catalog.json", isCatalogSnapshot).then(
    catalog => {
      state.catalog = catalog;
      state.catalogRequest = null;
      return catalog;
    },
    (error: unknown) => {
      state.catalogRequest = null;
      const grid = must(elements.grid, "#dataset-grid");
      grid.innerHTML = `<p class="playground-empty">${t`Le pubblicazioni non sono arrivate. Ricarica la pagina per riprovare.`}</p>`;
      grid.setAttribute("aria-busy", "false");
      throw error;
    }
  );
  state.catalogRequest = request;
  return request;
}

// /catalogo disegna conteggi, menu e schede delle famiglie da catalog-families.json (il catalogo
// senza le 3.659 pubblicazioni, scritto da sync-catalog.ts): 18 KB compressi invece di 330.
async function initializeCatalog(context: AppContext): Promise<void> {
  const { state } = context;
  const [catalogIndex, atlas, { bindCatalog, renderAtlas, renderCatalog, renderSummary }] = await Promise.all([
    fetchJson("/data/catalog-families.json", isCatalogIndexSnapshot),
    // L'atlante è testo scritto dal portale: in inglese c'è la copia tradotta atlas.en.json.
    fetchJson(LANG === "en" ? "/data/atlas.en.json" : "/data/atlas.json", isAtlasSnapshot),
    // Il modulo del catalogo lo carica solo questa pagina (page-start.ts lo precarica).
    import("./app/catalog.ts")
  ]);
  state.catalogIndex = catalogIndex;
  state.atlas = atlas;
  renderSummary(context);
  // resetVisible allinea state.visible a pageSize(): lo stato iniziale nasce a modulo
  // caricato, quando la larghezza dello schermo non è ancora stata guardata.
  renderCatalog(context, { resetVisible: true });
  renderAtlas(context);
  bindEvents(context);
  bindCatalog(context, loadFullCatalog);
  if (window.location.hash) {
    const anchor = hashTarget();
    if (anchor)
      requestAnimationFrame(() => {
        anchor.scrollIntoView({ block: "start" });
      });
  }
}

// /previsto-e-speso legge solo il rendiconto voce per voce: execution.json, il ritaglio di
// analyses.json che scrive sync-analyses.ts (circa 20 KB compressi invece di 557). Conto dello
// Stato, inflazione e famiglie non servono a nessuna delle sue cifre, e sul telefono lento
// la frase-risposta aspettava tutti e quattro i file.
async function initializeExecution(context: AppContext): Promise<void> {
  const { state } = context;
  // I moduli delle schede del rendiconto e di «Voce per voce» (app/analyses.ts) li carica solo questa
  // pagina, e /analisi il secondo (page-start.ts li precarica solo lì).
  try {
    const [execution, { renderExecutionSummary }, { createAnalysisPlayground }] = await Promise.all([
      fetchJson("/data/execution.json", isExecutionSnapshot),
      import("./app/execution.ts"),
      import("./app/analyses.ts")
    ]);
    context.playgrounds.set("analysis", createAnalysisPlayground(context));
    state.execution = execution;
    state.explorerId = "budget";
    renderExecutionSummary(context);
  } finally {
    // Le due schede smettono di aspettare a disegno finito, o se i dati non arrivano: le sagome non
    // restano a pulsare su una pagina ferma.
    document.querySelectorAll("#execution-summary [aria-busy]").forEach(card => {
      card.removeAttribute("aria-busy");
    });
  }
  // «Condividi» delle due schede del rendiconto: l'indirizzo della pagina con l'ancora della scheda.
  // Il contenitore resta, le schede si riscrivono: l'ascolto sta sul contenitore.
  must(context.elements.executionSummary, "#execution-summary").addEventListener("click", event => {
    const button = mustBe(event.target, Element, "bersaglio del click sulle schede del rendiconto").closest("[data-share-card]");
    if (!(button instanceof HTMLButtonElement)) return;
    const url = new URL(window.location.href);
    url.hash = must(button.dataset["shareCard"], "data-share-card");
    sharePage(url.href, button);
  });
  bindEvents(context);
  playground(context, "analysis").render();
}

// /analisi (non pubblicata): il pannello dei movimenti vive in app/home.ts, le schede del mazzo in
// app/analyses.ts; arrivano entrambi con import() solo qui.
async function initializeAnalysis(context: AppContext): Promise<void> {
  const { elements, state } = context;
  const analysesRequest = fetchJson("/data/analyses.json", isAnalysesSnapshot);
  const [accounts, inflation, households, { createAnalysisPlayground, deepDiveQuestions, explorerQuestions }, { createDriversController, renderDriverPanel }] =
    await Promise.all([
      fetchJson("/data/state-account.json", isStateAccountSnapshot),
      fetchJson("/data/inflation.json", isInflationSnapshot),
      fetchJson("/data/households.json", isHouseholdsSnapshot),
      import("./app/analyses.ts"),
      import("./app/home.ts")
    ]);
  context.playgrounds.set("analysis", createAnalysisPlayground(context));
  context.playgrounds.set("drivers", createDriversController(context));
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
  playground(context, "analysis").render();
  if (requestedAnalysis)
    requestAnimationFrame(() => {
      must(elements.analysisPlayground, "#analysis-playground").scrollIntoView({ block: "center" });
    });
}

async function initializePensions(context: AppContext): Promise<void> {
  const { state } = context;
  // La scheda degli occupati per pensionato ha un modulo suo, chiesto insieme ai dati: su ogni altra
  // pagina il suo codice non si scarica (page-start.ts lo precarica solo qui).
  const [inflation, pensions, { renderWorkersScene }, { createPensionsPlayground, pensionScenes, renderPensionsExplorer, restorePensionLocation }] =
    await Promise.all([
      fetchJson("/data/inflation.json", isInflationSnapshot),
      fetchJson("/data/pensions.json", isPensionsSnapshot),
      import("./app/pensions-workers.ts"),
      import("./app/pensions.ts")
    ]);
  context.lazyScenes.set("pensionWorkers", renderWorkersScene);
  context.playgrounds.set("pensions", createPensionsPlayground(context));
  state.inflation = inflation;
  state.pensions = pensions;
  state.inflationIndex = inflation.index;
  // Il conto dello Stato (state-account.json, il file più pesante del sito) qui serve solo dietro un
  // dettaglio: la scheda del bilancio in «Altre domande», la missione 025 e il ritardo di Eurostat
  // nei «Dettagli» delle schede. Non si chiede più all'avvio: arriva la prima volta che un dettaglio
  // della pagina si apre (anche da un link). L'anno base della rivalutazione, che sulle altre pagine
  // è l'ultimo anno del rendiconto, qui è l'ultimo anno dell'indice ISTAT, che oggi è lo stesso.
  state.inflationBaseYear = Math.max(...Object.keys(inflation.index).map(Number).filter(Number.isFinite));
  rebuildDisplaySeries(context);
  let accountsRequested = false;
  const loadAccounts = (): void => {
    if (accountsRequested) return;
    accountsRequested = true;
    fetchJson("/data/state-account.json", isStateAccountSnapshot)
      .then(accounts => {
        state.accounts = accounts;
        rebuildDisplaySeries(context);
        context.playgrounds.get("pensions")?.render();
      })
      .catch((error: unknown) => {
        console.error(error);
        must(context.elements.error, "#error-toast").hidden = false;
      });
  };
  const pageDetails = [...document.querySelectorAll("#pensioni details")];
  pageDetails.forEach(details => {
    details.addEventListener("toggle", loadAccounts);
  });
  const requestedScene = new URLSearchParams(window.location.search).get("scene");
  const pensionScene = pensionScenes.find(item => item.id === requestedScene);
  if (pensionScene) state.pensionSceneId = pensionScene.id;
  renderInflationNote(context);
  bindEvents(context);
  renderPensionsExplorer(context);
  // Un link a una scheda (?scene= o l'ancora) porta a quella scheda, e apre il dettaglio che la
  // contiene se è chiuso.
  restorePensionLocation();
  if (pageDetails.some(details => details instanceof HTMLDetailsElement && details.open)) loadAccounts();
}

// Disegnate o fallite, le schede non sono più in attesa. Il primo disegno di ogni scheda toglie già
// aria-busy (mountPlayground), ma se i dati non arrivano non disegna nessuno: senza questo
// main:has([aria-busy]) in styles.css terrebbe la pagina alta uno schermo, con le sagome accese.
function releaseWaitingCards(): void {
  for (const card of document.querySelectorAll('.analysis-playground[aria-busy="true"]')) card.removeAttribute("aria-busy");
}

// /debito-pubblico sul modello A2: frasi e barre sono già nell'HTML (scripts/build-leads.ts); il
// modulo della pagina (import(), solo qui) disegna i quattro grafici a linee quando arrivano i dati.
async function initializeDebt(context: AppContext): Promise<void> {
  const { state } = context;
  const data = Promise.all([
    fetchJson("/data/state-account.json", isStateAccountSnapshot),
    fetchJson("/data/debt.json", isDebtSnapshot),
    fetchJson("/data/europe-debt.json", isEuropeDebtSnapshot)
  ]);
  const { createDebtController, restoreDebtLocation } = await import("./debt-page.ts");
  const [account, debt, europe] = await data;
  state.accounts = account;
  state.debt = debt;
  const page = createDebtController(context, { account, debt, europe });
  context.playgrounds.set("debt", page);
  bindEvents(context);
  page.render();
  restoreDebtLocation();
}

// /crescita sul modello A2: frasi, barre e schede dei governi sono già nell'HTML (scripts/build-leads.ts);
// il modulo della pagina (import(), solo qui) disegna il grafico della seconda domanda e scrive le
// tabelle dei dettagli quando arrivano i dati, e ridisegna il grafico quando arriva ECharts.
async function initializeGrowth(context: AppContext): Promise<void> {
  try {
    const data = fetchJson("/data/come-va.json", isComeVaSnapshot);
    const { createGrowthController, restoreGrowthLocation } = await import("./growth-page.ts");
    const snapshot = await data;
    const page = createGrowthController(snapshot);
    context.playgrounds.set("growth", page);
    bindEvents(context);
    page.render();
    restoreGrowthLocation();
    void echartsReady().then(() => {
      page.render();
    });
  } catch (error) {
    // Le frasi e le barre restano quelle scritte nell'HTML; il riquadro del grafico non aspetta più e
    // dice che il grafico non c'è, invece di tenere il posto per sempre. Il riquadro d'errore lo
    // accende initialize().
    const chart = document.getElementById("growth-recovery-chart");
    if (chart) chart.textContent = t`Il grafico non è disponibile in questo momento. Riprova ricaricando la pagina.`;
    chart?.closest(".chart-panel")?.removeAttribute("aria-busy");
    throw error;
  }
}

// /lavoro sul modello A2, come /crescita: frasi e barre sono già nell'HTML (scripts/build-leads.ts); il
// modulo della pagina (import(), solo qui) disegna i quattro grafici a linee e scrive le tabelle dei
// dettagli quando arrivano i dati, e ridisegna i grafici quando arriva ECharts.
async function initializeLabour(context: AppContext): Promise<void> {
  try {
    const data = fetchJson("/data/come-va.json", isComeVaSnapshot);
    const { createLabourController, restoreLabourLocation } = await import("./labour-page.ts");
    const snapshot = await data;
    const page = createLabourController(snapshot);
    context.playgrounds.set("labour", page);
    bindEvents(context);
    page.render();
    restoreLabourLocation();
    void echartsReady().then(() => {
      page.render();
    });
  } catch (error) {
    // Le frasi e le barre restano quelle scritte nell'HTML; i riquadri dei grafici non aspettano più e
    // dicono che il grafico non c'è, invece di tenere il posto per sempre. Il riquadro d'errore lo
    // accende initialize().
    for (const panel of document.querySelectorAll("#contenuto .chart-panel[aria-busy]")) {
      const chart = panel.querySelector(".chart-panel-chart");
      if (chart) chart.textContent = t`Il grafico non è disponibile in questo momento. Riprova ricaricando la pagina.`;
      panel.removeAttribute("aria-busy");
    }
    throw error;
  }
}

// /pressione-fiscale sul modello A2, come /crescita: frasi, barre e schede dei governi sono già nell'HTML
// (scripts/build-leads.ts); il modulo della pagina (import(), solo qui) disegna il grafico della storia e
// scrive le tabelle dei dettagli quando arrivano i dati, e ridisegna il grafico quando arriva ECharts.
async function initializeTaxBurden(context: AppContext): Promise<void> {
  try {
    const data = fetchJson("/data/come-va.json", isComeVaSnapshot);
    const { createTaxBurdenController, restoreTaxBurdenLocation } = await import("./tax-burden-page.ts");
    const snapshot = await data;
    const page = createTaxBurdenController(snapshot);
    context.playgrounds.set("taxBurden", page);
    bindEvents(context);
    page.render();
    restoreTaxBurdenLocation();
    void echartsReady().then(() => {
      page.render();
    });
  } catch (error) {
    // Le frasi e le barre restano quelle scritte nell'HTML; il riquadro del grafico non aspetta più e
    // dice che il grafico non c'è, invece di tenere il posto per sempre. Il riquadro d'errore lo
    // accende initialize().
    const chart = document.getElementById("tax-history-chart");
    if (chart) chart.textContent = t`Il grafico non è disponibile in questo momento. Riprova ricaricando la pagina.`;
    chart?.closest(".chart-panel")?.removeAttribute("aria-busy");
    throw error;
  }
}

// /europa sul modello A2, come /pressione-fiscale: frasi e barre sono già nell'HTML (scripts/build-leads.ts);
// il modulo della pagina (import(), solo qui) disegna il grafico della storia e scrive le tabelle dei
// dettagli quando arrivano i dati, e ridisegna il grafico quando arriva ECharts. Il confronto europeo
// dentro /debito-pubblico resta di src/site/europe.ts (initializeEuropeDebt).
async function initializeEurope(context: AppContext): Promise<void> {
  try {
    const data = fetchJson("/data/europe.json", isEuropeWireSnapshot);
    const { createEuropeController, restoreEuropeLocation } = await import("./europe-page.ts");
    const snapshot = await data;
    const page = createEuropeController(snapshot);
    context.playgrounds.set("europe", page);
    bindEvents(context);
    page.render();
    restoreEuropeLocation();
    void echartsReady().then(() => {
      page.render();
    });
  } catch (error) {
    // Le frasi e le barre restano quelle scritte nell'HTML; il riquadro del grafico non aspetta più e
    // dice che il grafico non c'è, invece di tenere il posto per sempre. Il riquadro d'errore lo
    // accende initialize().
    const chart = document.getElementById("europe-history-chart");
    if (chart) chart.textContent = t`Il grafico non è disponibile in questo momento. Riprova ricaricando la pagina.`;
    chart?.closest(".chart-panel")?.removeAttribute("aria-busy");
    throw error;
  }
}

async function initializeTaxes(context: AppContext): Promise<void> {
  // Lo scontrino è un modulo della sola /le-mie-tasse (page-start.ts lo precarica).
  const [accounts, { bindTaxReceipt, renderTaxReceipt }] = await Promise.all([
    fetchJson("/data/state-account.json", isStateAccountSnapshot),
    import("./app/tax-receipt.ts")
  ]);
  context.state.accounts = accounts;
  bindEvents(context);
  bindTaxReceipt(context);
  renderTaxReceipt(context);
  // Lo scontrino disegna anche delle barre: al cambio di tema si ridisegna con i colori nuovi.
  onThemeChange(() => {
    renderTaxReceipt(context);
  });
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

// /disuguaglianza sul modello A2, come /europa: frasi e barre sono già nell'HTML (scripts/build-leads.ts);
// il modulo della pagina (import(), solo qui) disegna i quattro grafici e scrive le tabelle dei
// dettagli quando arrivano i dati, e ridisegna i grafici quando arriva ECharts.
async function initializeInequality(context: AppContext): Promise<void> {
  try {
    const data = fetchJson("/data/inequality.json", isInequalitySnapshot);
    const { createInequalityController, restoreInequalityLocation } = await import("./inequality-page.ts");
    const snapshot = await data;
    const page = createInequalityController(snapshot);
    context.playgrounds.set("inequality", page);
    bindEvents(context);
    page.render();
    restoreInequalityLocation();
    void echartsReady().then(() => {
      page.render();
    });
  } catch (error) {
    // Le frasi e le barre restano quelle scritte nell'HTML; i riquadri dei grafici non aspettano più e
    // dicono che il grafico non c'è, invece di tenere il posto per sempre. Il riquadro d'errore lo
    // accende initialize().
    for (const panel of document.querySelectorAll("main .chart-panel[aria-busy]")) {
      const chart = panel.querySelector(".chart-panel-chart");
      if (chart) chart.textContent = t`Il grafico non è disponibile in questo momento. Riprova ricaricando la pagina.`;
      panel.removeAttribute("aria-busy");
    }
    throw error;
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

// Pagina «Che cosa dicono i conti, in un grafico?»: sette fatti, uno per scheda. Qui i tre snapshot
// delle schede in vista; quelli delle quattro schede dietro «Altri quattro fatti» li chiede il modulo
// quando il lettore apre il dettaglio. Titoli e didascalie sono già nell'HTML (build-leads): il
// modulo disegna i grafici e i dettagli, e si ridisegna al cambio di tema e quando ECharts arriva.
async function initializeInsights(context: AppContext): Promise<void> {
  bindEvents(context);
  const root = mustBe(document.querySelector("[data-insights]"), HTMLElement, "[data-insights]");
  const [stateAccount, comeVa, europeDebt, { mountInsights }] = await Promise.all([
    fetchJson("/data/state-account.json", isStateAccountSnapshot),
    fetchJson("/data/come-va.json", isComeVaSnapshot),
    fetchJson("/data/europe-debt.json", isEuropeDebtSnapshot),
    import("./in-un-grafico.ts")
  ]);
  const page = mountInsights(root, { stateAccount, comeVa, europeDebt }, { t, locale: LOCALE_TAG, fetchJson });
  onThemeChange(page.redraw);
  void echartsReady().then(() => {
    page.redraw();
  });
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
      case "growth":
        await initializeGrowth(context);
        break;
      case "labour":
        await initializeLabour(context);
        break;
      case "taxBurden":
        await initializeTaxBurden(context);
        break;
      case "europe":
        await initializeEurope(context);
        break;
      case "wealth":
        await initializeWealth(context);
        break;
      case "inequality":
        await initializeInequality(context);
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
      case "insights":
        await initializeInsights(context);
        break;
      // Regioni e il viaggio di un euro montano il loro modulo a parte (initializeRegions e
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
    // Menu, hamburger, Esc e tema funzionano anche quando i dati non arrivano.
    bindEvents(context);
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

// Il confronto europeo dentro /debito-pubblico si carica per conto suo: se i dati Eurostat non arrivano,
// la pagina del debito resta comunque utilizzabile con i soli dati italiani. Fermo sul debito, legge la
// sua fetta di europe.json (europe-debt.json, 11 KB invece di 51), come in page-start.ts.
async function initializeEuropeDebt(): Promise<void> {
  const root = document.querySelector("[data-europe-debt]");
  if (root) await mountEurope(root, fetchJson("/data/europe-debt.json", isEuropeDebtSnapshot));
}

async function mountEurope(root: Element, data: Promise<EuropeWireSnapshot>): Promise<void> {
  try {
    // La risposta, la classifica in parole e le tabelle non aspettano la libreria dei grafici:
    // europe.ts scrive tutto appena arrivano i dati e chiede ECharts al primo grafico, che si disegna
    // quando la libreria è pronta (D35).
    const [snapshot, { mountEuropeComparison }] = await Promise.all([data, import("./europe.ts")]);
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
      // Le cifre e le tabelle non aspettano la libreria dei grafici: regioni.ts la chiede al
      // montaggio e disegna i grafici quando è pronta.
      import("./regioni.ts")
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

// Pagina «Il viaggio di un euro»: dal costo del lavoro al carrello (Eurostat e Bollettino
// petrolifero della Commissione europea). Si monta come Europa e Regioni: un modulo
// suo, caricato solo qui.
async function initializeEuroJourney(): Promise<void> {
  const root = document.querySelector("[data-euro-journey]");
  if (!root) return;
  try {
    const [snapshot, { mountEuroJourney, refreshEuroJourneyLead }] = await Promise.all([
      fetchJson("/data/euro-journey.json", isEuroJourneySnapshot),
      import("./euro-journey.ts")
    ]);
    const journeyRoot = mustBe(root, HTMLElement, "[data-euro-journey]");
    // La frase d'apertura è già nell'HTML (scripts/build-leads.ts, dalla stessa euroJourneyLead):
    // qui si riscrive solo se lo snapshot arrivato dice altro, così la pagina non si muove.
    refreshEuroJourneyLead(snapshot, { t, locale: LOCALE_TAG });
    const drawJourney = (): void => {
      mountEuroJourney(journeyRoot, { snapshot }, { t, locale: LOCALE_TAG });
    };
    drawJourney();
    onThemeChange(drawJourney);
    // Le schede non aspettano la libreria dei grafici: si rimontano una volta quando è pronta (o,
    // se non arriva, per scrivere «grafico non disponibile» al posto del disegno).
    void echartsReady().then(() => {
      if (journeyRoot.isConnected) drawJourney();
    });
  } catch (error) {
    console.error(error);
    root.textContent = t`I dati sul viaggio di un euro non sono disponibili in questo momento. Riprova ricaricando la pagina.`;
    root.setAttribute("role", "alert");
  } finally {
    // Le sagome dell'HTML tengono il posto finché la pagina non è disegnata, anche se fallisce.
    root.removeAttribute("aria-busy");
  }
}

void initializeEuroJourney();
