// Punto d'ingresso di ogni pagina del sito. Qui si disegnano l'intestazione e il piè di pagina condivisi,
// si costruisce il contesto, si legano menu, tema e «Come pubblicato / Rivalutato a oggi», e si avvia la
// pagina. Come parte ogni pagina non sta più qui: lo dicono src/site/page-start.ts (che cosa chiede) e
// src/site/pages.ts (il giro di avvio, uguale per tutte), e ogni modulo di pagina fa il resto nel suo
// startPage (src/site/page-module.ts).
//
// I moduli condivisi stanno in src/site/app/ e si importano staticamente: il browser scarica tutto il
// grafo in parallelo. Ogni import porta il ?v= della pagina, scritto dopo tsc da scripts/version-modules.ts:
// Safari non rivalida i moduli che ha in memoria e userebbe codice vecchio con l'HTML nuovo. I moduli di una pagina sola entrano con import() da pages.ts,
// e page-start.ts li fa precaricare solo lì. Quello che il ridisegno e i comandi condivisi chiedono a
// quei moduli passa da ctx.playgrounds, dove la pagina li registra appena arrivano (repaintPage).

import { type AppContext, createAppContext } from "./context.ts";
import type { UnitKey, UnitMode, ValueMode } from "./types.ts";
import { must, mustBe, mustBeOneOf } from "./errors.ts";
import { mainPage } from "./page-start.ts";
import { PAGES, startEuropeDebt } from "./pages.ts";
import { writeValueModeUrl } from "./app/chart-state.ts";
import { renderInflationNote } from "./app/inflation-note.ts";
import { t } from "./app/i18n.ts";
import { rebuildDisplaySeries } from "./app/inflation.ts";
import { renderRelatedQuestions, renderSiteFooter, renderSiteHeader, setNavGroup } from "./app/nav.ts";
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
  renderInflationNote(context);
  // Ogni pagina registra in ctx.playgrounds quello che va ridisegnato (il suo startPage): il tema cambia
  // i colori dei grafici, «Rivalutato a oggi» i numeri. Prima qui c'era un elenco a mano di dodici pagine,
  // e /risparmi non c'era.
  for (const page of context.playgrounds.values()) page.render();
}

function bindEvents(context: AppContext): void {
  // Una volta sola per pagina, prima dei dati: menu e tema funzionano anche mentre lo snapshot viaggia o
  // se non arriva. L'attributo sull'elemento html è lo stato, non una variabile di modulo.
  if (document.documentElement.hasAttribute("data-events-bound")) return;
  document.documentElement.setAttribute("data-events-bound", "");
  const { elements } = context;
  // Prima che i dati arrivino ctx.playgrounds è vuoto e repaintPage non ridisegna niente: il tema
  // cambia lo stesso. L'errore di un ridisegno resta in console invece di interrompere gli altri
  // ascoltatori del cambio di tema.
  bindThemeSwitch();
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
  let lastScrollY = window.scrollY;
  let menuScrollY: number | null = null;
  const lockPage = (locked: boolean): void => {
    if (locked) menuScrollY = window.scrollY;
    document.documentElement.classList.toggle("nav-locked", locked);
    header?.classList.toggle("menu-open", locked);
    for (const node of document.body.children) {
      if (node !== header && node instanceof HTMLElement) node.inert = locked;
    }
    // Il browser può scorrere per portare a fuoco il pulsante anche a pagina bloccata.
    // Alla chiusura si torna alla riga di lettura senza far ritirare la barra.
    if (!locked && menuScrollY !== null) {
      window.scrollTo({ top: menuScrollY, behavior: "instant" });
      lastScrollY = window.scrollY;
      menuScrollY = null;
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
  // Su schermo largo un gruppo aperto si chiude quando il fuoco ne esce (Tab oltre l'ultima pagina, o
  // indietro oltre il pulsante): prima restava aperto sopra il grafico mentre il lettore era già oltre.
  // Nel pannello del telefono no: lì i gruppi si piegano uno per uno e il pannello si chiude da sé.
  elements.primaryNav?.addEventListener("focusout", event => {
    if (must(elements.primaryNav, "#primary-nav").classList.contains("open")) return;
    const group = event.target instanceof Element ? event.target.closest(".nav-group") : null;
    const toggle = group?.querySelector(".nav-group-toggle");
    if (toggle?.getAttribute("aria-expanded") !== "true") return;
    if (event.relatedTarget instanceof Node && toggle.parentElement?.contains(event.relatedTarget)) return;
    setNavGroup(toggle, false);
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
    // Il fuoco torna sul pulsante del gruppo solo se era dentro il gruppo: chi legge la pagina non
    // viene riportato in cima.
    const open = closeGroups();
    if (open?.parentElement?.contains(document.activeElement)) open.focus();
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
}

async function initialize(context: AppContext): Promise<void> {
  const { elements } = context;
  try {
    // La pagina si riconosce con i selettori di src/site/page-start.ts, gli stessi da cui
    // scripts/build-preloads.ts ricava i precarichi della testata; il giro di avvio è in pages.ts.
    bindEvents(context);
    await PAGES[mainPage(selector => document.querySelector(selector) !== null)].start(context);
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
      document.querySelectorAll(".results-line, .view-switch-note, .catalog-tools, .theme-strip").forEach(node => {
        mustBe(node, HTMLElement, "sezione del catalogo").hidden = true;
      });
      return;
    }
    must(elements.error, "#error-toast").hidden = false;
  }
}

void initialize(ctx);

// Il confronto europeo dentro /debito-pubblico si carica per conto suo (pages.ts).
void startEuropeDebt();
