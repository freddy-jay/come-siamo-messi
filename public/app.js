// Punto d'ingresso di ogni pagina del sito. Qui si mettono insieme i moduli, si disegna
// l'intestazione condivisa, si raccolgono i nodi della pagina e si carica lo snapshot che
// serve: ogni pagina ha la sua funzione initialize*, chiamata in fondo al file.
//
// I moduli stanno in public/app/ e si importano staticamente: il browser scarica tutto il
// grafo in parallelo e li rivalida a ogni caricamento (Cache-Control su .js), quindi non
// serve propagare il ?v= della pagina fin dentro ogni file.
import { analysisPlaygroundCtl, deepDiveQuestions, explorerQuestions, renderExplorer } from "./app/analyses.js";
import { openDataset, openFamily, readFilters, renderAtlas, renderCatalog, renderSummary } from "./app/catalog.js";
import { debtPlaygroundCtl, debtScenes, renderDebtExplorer, renderInterestMissionCard } from "./app/debt.js";
import { collectElements, elements } from "./app/dom.js";
import { renderExecutionSummary } from "./app/execution.js";
import { closeAccountDetail, homeAnomaliesPlaygroundCtl, renderAccounts, renderAnalyses, renderDriverPanel, renderHeroIntro, renderHistory, renderHomeAnomalies, renderInflationNote, renderSankey } from "./app/home.js";
import { LANG, LOCALE_TAG, t } from "./app/i18n.js";
import { rebuildDisplaySeries } from "./app/inflation.js";
import { renderHomeQuestions, renderRelatedQuestions, renderSiteFooter, renderSiteHeader } from "./app/nav.js";
import { pensionScenes, pensionsPlaygroundCtl, renderPensionMissionCard, renderPensionsExplorer } from "./app/pensions.js";
import { pageSize, state, unitMode, unitModes, unitRenderers } from "./app/state.js";
import { renderTaxReceipt } from "./app/tax-receipt.js";
import { renderWealthExplorer, renderWealthPlacement, wealthPlaygroundCtl, wealthScenes } from "./app/wealth.js";
renderSiteHeader();
renderHomeQuestions();
renderSiteFooter();
renderRelatedQuestions();
// Dopo l'intestazione: il pulsante del menu e la navigazione esistono solo da adesso.
collectElements();
function bindEvents() {
    const groupToggles = () => [...document.querySelectorAll(".nav-group-toggle")];
    const setGroup = (button, open) => {
        button.setAttribute("aria-expanded", String(open));
        const panel = document.getElementById(button.getAttribute("aria-controls"));
        if (panel)
            panel.hidden = !open;
    };
    const closeGroups = () => {
        const open = groupToggles().find(button => button.getAttribute("aria-expanded") === "true");
        groupToggles().forEach(button => setGroup(button, false));
        return open;
    };
    const closeNav = () => {
        elements.primaryNav.classList.remove("open");
        elements.navToggle.setAttribute("aria-expanded", "false");
        elements.navToggle.setAttribute("aria-label", t `Apri il menu`);
        closeGroups();
    };
    elements.navToggle?.addEventListener("click", () => {
        const open = elements.primaryNav.classList.toggle("open");
        elements.navToggle.setAttribute("aria-expanded", String(open));
        elements.navToggle.setAttribute("aria-label", open ? t `Chiudi il menu` : t `Apri il menu`);
        // Nel pannello mobile i gruppi partono tutti aperti: l'elenco completo è a un tocco.
        groupToggles().forEach(button => setGroup(button, open));
    });
    elements.primaryNav?.addEventListener("click", event => {
        const toggle = event.target.closest(".nav-group-toggle");
        if (toggle) {
            const open = toggle.getAttribute("aria-expanded") !== "true";
            // Su desktop si apre un gruppo alla volta; nel pannello mobile ogni gruppo si piega da solo.
            if (!elements.primaryNav.classList.contains("open"))
                closeGroups();
            setGroup(toggle, open);
            return;
        }
        if (event.target.closest("a"))
            closeNav();
    });
    document.addEventListener("keydown", event => {
        if (event.key !== "Escape")
            return;
        if (elements.primaryNav.classList.contains("open")) {
            closeNav();
            elements.navToggle.focus();
            return;
        }
        closeGroups()?.focus();
    });
    document.addEventListener("click", event => {
        if (event.target.closest("#primary-nav") || event.target.closest(".nav-toggle"))
            return;
        if (elements.primaryNav.classList.contains("open"))
            closeNav();
        else
            closeGroups();
    });
    // Su mobile l'header è sticky ma si ritira scendendo, per non coprire i contenuti;
    // riappare appena si scrolla verso l'alto, così menu e navigazione restano a un tocco.
    const header = document.querySelector(".site-header");
    if (header) {
        let lastScrollY = window.scrollY;
        window.addEventListener("scroll", () => {
            const y = window.scrollY;
            const delta = y - lastScrollY;
            lastScrollY = y;
            if (elements.primaryNav?.classList.contains("open"))
                return;
            if (y < 60 || delta < -4)
                header.classList.remove("header-hidden");
            else if (delta > 4 && y > 120)
                header.classList.add("header-hidden");
        }, { passive: true });
    }
    // Un solo ascoltatore per tutti gli interruttori euro/quota, anche per quelli disegnati
    // dopo (le schede si ridisegnano di continuo e riscrivono il proprio markup).
    document.addEventListener("click", event => {
        const button = event.target.closest("button[data-unit]");
        if (!button)
            return;
        const key = button.dataset.unitKey;
        if (!key || unitMode(key) === button.dataset.unit)
            return;
        unitModes[key] = button.dataset.unit;
        unitRenderers[key]?.();
    });
    elements.valueModeSwitch?.addEventListener("click", event => {
        const button = event.target.closest("[data-value-mode]");
        if (!button || button.dataset.valueMode === state.valueMode)
            return;
        state.valueMode = button.dataset.valueMode;
        if (state.valueMode === "real")
            state.inflationPanelDismissed = false;
        rebuildDisplaySeries();
        renderInflationNote();
        if (elements.accountSankey) {
            renderSankey();
            renderHistory();
        }
        if (elements.analysisDeck) {
            renderDriverPanel();
            renderExplorer();
        }
        if (elements.pensionValue)
            renderPensionMissionCard();
        if (elements.pensionsDeck)
            renderPensionsExplorer();
        if (elements.interestValue)
            renderInterestMissionCard();
        if (elements.debtDeck)
            renderDebtExplorer();
        if (elements.wealthDeck)
            renderWealthExplorer();
        if (elements.homeAnomaliesStage)
            renderHomeAnomalies();
    });
    if (elements.accountSankey) {
        // Il click sui nodi/flussi del sankey passa dagli eventi ECharts (in renderSankey).
        elements.sankeyBack.addEventListener("click", closeAccountDetail);
        elements.detailClose.addEventListener("click", closeAccountDetail);
        elements.accountYear.addEventListener("change", () => {
            state.accountYear = Number(elements.accountYear.value);
            renderSankey();
            renderHistory();
        });
        elements.inflationPanelClose?.addEventListener("click", () => {
            state.inflationPanelDismissed = true;
            renderInflationNote();
        });
        elements.historyMeasure.addEventListener("change", () => {
            state.historyMeasure = elements.historyMeasure.value;
            renderHistory();
        });
        // Il grafico storico è gestito da ECharts: selezione anno via updateAxisPointer.
    }
    if (elements.analysisDeck) {
        elements.analysisYear.addEventListener("change", () => {
            state.analysisYear = Number(elements.analysisYear.value);
            state.driverCompareYear = null;
            renderAnalyses();
        });
        elements.analysisCompareYear.addEventListener("change", () => {
            state.driverCompareYear = elements.analysisCompareYear.value ? Number(elements.analysisCompareYear.value) : null;
            renderAnalyses();
        });
        elements.driverMeasure.addEventListener("change", () => {
            state.driverMeasure = elements.driverMeasure.value;
            renderAnalyses();
        });
    }
    analysisPlaygroundCtl.bind();
    pensionsPlaygroundCtl.bind();
    debtPlaygroundCtl.bind();
    wealthPlaygroundCtl.bind();
    homeAnomaliesPlaygroundCtl.bind();
    if (elements.wealthForm) {
        elements.wealthForm.addEventListener("submit", event => event.preventDefault());
        // La riga di risposta è una regione aria-live: ridisegnarla a ogni tasto premuto la
        // faceva rileggere per intero sei volte mentre si scrive "178112". Aspettiamo mezzo
        // secondo dall'ultima cifra; il tocco sul pulsante resta invece immediato.
        let placementTimer = null;
        elements.wealthAmount.addEventListener("input", () => {
            state.wealthAmountTouched = true;
            window.clearTimeout(placementTimer);
            placementTimer = window.setTimeout(renderWealthPlacement, 500);
        });
        elements.wealthMedian.addEventListener("click", () => {
            // Stessa mediana esatta del campo precaricato: arrotondata al migliaio finiva sotto
            // la soglia p50 e il pulsante spingeva il lettore nella metà meno ricca.
            const median = state.wealth?.series.at(-1)?.medianWealth;
            if (!median)
                return;
            window.clearTimeout(placementTimer);
            elements.wealthAmount.value = String(median);
            state.wealthAmountTouched = true;
            renderWealthPlacement();
        });
    }
    // Le schede-missione (pensioni e interessi) sono gestite da ECharts:
    // click, trascinamento e tooltip arrivano dagli eventi della libreria.
    if (elements.taxForm) {
        elements.taxForm.addEventListener("submit", event => event.preventDefault());
        elements.taxIncome.addEventListener("input", () => {
            // Cambiare il reddito riattiva la stima automatica dell'IRPEF.
            elements.taxAmount.dataset.manual = "0";
            renderTaxReceipt();
        });
        elements.taxAmount.addEventListener("input", () => {
            elements.taxAmount.dataset.manual = "1";
            renderTaxReceipt();
        });
        elements.taxReceipt.addEventListener("click", event => {
            const line = event.target.closest("[data-mission]");
            if (!line)
                return;
            const code = line.dataset.mission;
            state.taxFocus = state.taxFocus === code ? null : code;
            renderTaxReceipt();
            // Il render riscrive l'intero scontrino: il pulsante appena premuto viene distrutto
            // e ricreato, quindi senza questa riga il fuoco tornerebbe al body e il nuovo
            // aria-expanded non verrebbe mai annunciato. preventScroll perché la pagina non
            // deve saltare a ogni apertura.
            elements.taxReceipt.querySelector(`[data-mission="${CSS.escape(code)}"]`)?.focus({ preventScroll: true });
        });
        elements.taxAverage?.addEventListener("click", () => {
            elements.taxIncome.value = "25820";
            elements.taxAmount.dataset.manual = "0";
            renderTaxReceipt();
        });
    }
    if (elements.grid) {
        elements.form.addEventListener("input", readFilters);
        elements.form.addEventListener("submit", event => event.preventDefault());
        elements.loadMore.addEventListener("click", () => {
            state.visible += pageSize();
            renderCatalog();
        });
        elements.reset.addEventListener("click", () => {
            elements.form.reset();
            readFilters();
        });
        elements.themeStrip.addEventListener("click", event => {
            const button = event.target.closest("[data-theme]");
            if (!button)
                return;
            elements.themeFilter.value = button.dataset.theme;
            readFilters();
            elements.grid.scrollIntoView({ behavior: "smooth", block: "start" });
        });
        elements.grid.addEventListener("click", event => {
            const familyButton = event.target.closest("[data-family-id]");
            if (familyButton) {
                openFamily(familyButton.dataset.familyId);
                return;
            }
            const button = event.target.closest("[data-dataset-id]");
            if (button)
                openDataset(button.dataset.datasetId);
        });
        // L'interruttore Famiglie/Pubblicazioni cambiava solo la classe .active: al lettore di
        // schermo i due pulsanti sembravano identici e nessuno dei due risultava premuto.
        document.querySelectorAll("[data-mode]").forEach(button => button.addEventListener("click", () => {
            state.mode = button.dataset.mode;
            document.querySelectorAll("[data-mode]").forEach(item => {
                item.classList.toggle("active", item === button);
                item.setAttribute("aria-pressed", String(item === button));
            });
            renderCatalog({ resetVisible: true });
        }));
        document.querySelector(".dialog-close").addEventListener("click", () => elements.dialog.close());
        elements.dialogContent.addEventListener("click", event => {
            const button = event.target.closest("[data-dialog-dataset]");
            if (button)
                openDataset(button.dataset.dialogDataset);
        });
        elements.dialog.addEventListener("click", event => {
            if (event.target === elements.dialog)
                elements.dialog.close();
        });
        document.addEventListener("keydown", event => {
            if ((event.metaKey || event.ctrlKey) && event.key.toLocaleLowerCase() === "k") {
                event.preventDefault();
                elements.search.focus();
            }
        });
    }
}
async function fetchJson(path) {
    const response = await fetch(path, { cache: "no-store" });
    if (!response.ok)
        throw new Error(`HTTP ${response.status} da ${path}`);
    return response.json();
}
async function initializeHome() {
    const analysesRequest = fetchJson("/data/analyses.json");
    const [accounts, inflation] = await Promise.all([
        fetchJson("/data/state-account.json"),
        fetchJson("/data/inflation.json")
    ]);
    state.accounts = accounts;
    state.inflation = inflation;
    state.inflationIndex = inflation.index;
    state.inflationBaseYear = accounts.coverage.latestActualYear;
    rebuildDisplaySeries();
    renderAccounts();
    bindEvents();
    if (window.location.hash) {
        const anchor = document.querySelector(window.location.hash);
        if (anchor)
            requestAnimationFrame(() => anchor.scrollIntoView({ block: "start" }));
    }
    state.analyses = await analysesRequest;
    renderHeroIntro();
    renderHomeAnomalies();
}
async function initializeCatalog() {
    const [catalog, atlas] = await Promise.all([
        fetchJson("/data/catalog.json"),
        // L'atlante è testo scritto dal portale: in inglese c'è la copia tradotta atlas.en.json.
        fetchJson(LANG === "en" ? "/data/atlas.en.json" : "/data/atlas.json")
    ]);
    state.catalog = catalog;
    state.atlas = atlas;
    renderSummary();
    // resetVisible allinea state.visible a pageSize(): lo stato iniziale nasce a modulo
    // caricato, quando la larghezza dello schermo non è ancora stata guardata.
    renderCatalog({ resetVisible: true });
    renderAtlas();
    bindEvents();
    if (window.location.hash) {
        const anchor = document.querySelector(window.location.hash);
        if (anchor)
            requestAnimationFrame(() => anchor.scrollIntoView({ block: "start" }));
    }
}
async function initializeExecution() {
    const [accounts, inflation, households, analyses] = await Promise.all([
        fetchJson("/data/state-account.json"),
        fetchJson("/data/inflation.json"),
        fetchJson("/data/households.json"),
        fetchJson("/data/analyses.json")
    ]);
    state.accounts = accounts;
    state.inflation = inflation;
    state.households = households;
    state.inflationIndex = inflation.index;
    state.inflationBaseYear = accounts.coverage.latestActualYear;
    rebuildDisplaySeries();
    state.analyses = analyses;
    state.explorerId = "budget";
    renderExecutionSummary();
    bindEvents();
    renderExplorer();
}
async function initializeAnalysis() {
    const analysesRequest = fetchJson("/data/analyses.json");
    const [accounts, inflation, households] = await Promise.all([
        fetchJson("/data/state-account.json"),
        fetchJson("/data/inflation.json"),
        fetchJson("/data/households.json")
    ]);
    state.accounts = accounts;
    state.inflation = inflation;
    state.households = households;
    state.inflationIndex = inflation.index;
    state.inflationBaseYear = accounts.coverage.latestActualYear;
    rebuildDisplaySeries();
    const requestedAnalysis = new URLSearchParams(window.location.search).get("analysis");
    if (explorerQuestions.some(item => item.id === requestedAnalysis) || deepDiveQuestions.some(item => item.id === requestedAnalysis))
        state.explorerId = requestedAnalysis;
    renderInflationNote();
    renderDriverPanel();
    bindEvents();
    state.analyses = await analysesRequest;
    renderExplorer();
    if (requestedAnalysis)
        requestAnimationFrame(() => elements.analysisPlayground.scrollIntoView({ block: "center" }));
}
async function initializePensions() {
    const [accounts, inflation, pensions] = await Promise.all([
        fetchJson("/data/state-account.json"),
        fetchJson("/data/inflation.json"),
        fetchJson("/data/pensions.json")
    ]);
    state.accounts = accounts;
    state.inflation = inflation;
    state.pensions = pensions;
    state.inflationIndex = inflation.index;
    state.inflationBaseYear = accounts.coverage.latestActualYear;
    rebuildDisplaySeries();
    const requestedScene = new URLSearchParams(window.location.search).get("scene");
    if (pensionScenes.some(item => item.id === requestedScene))
        state.pensionSceneId = requestedScene;
    renderInflationNote();
    bindEvents();
    renderPensionMissionCard();
    renderPensionsExplorer();
    if (requestedScene)
        requestAnimationFrame(() => elements.pensionsPlayground.scrollIntoView({ block: "center" }));
}
async function initializeDebt() {
    const [accounts, inflation, debt] = await Promise.all([
        fetchJson("/data/state-account.json"),
        fetchJson("/data/inflation.json"),
        fetchJson("/data/debt.json")
    ]);
    state.accounts = accounts;
    state.inflation = inflation;
    state.debt = debt;
    state.inflationIndex = inflation.index;
    state.inflationBaseYear = accounts.coverage.latestActualYear;
    rebuildDisplaySeries();
    const requestedScene = new URLSearchParams(window.location.search).get("scene");
    if (debtScenes.some(item => item.id === requestedScene))
        state.debtSceneId = requestedScene;
    renderInflationNote();
    bindEvents();
    renderInterestMissionCard();
    renderDebtExplorer();
    if (requestedScene)
        requestAnimationFrame(() => elements.debtPlayground.scrollIntoView({ block: "center" }));
}
async function initializeTaxes() {
    state.accounts = await fetchJson("/data/state-account.json");
    bindEvents();
    renderTaxReceipt();
}
async function initializeWealth() {
    const [accounts, inflation, wealth, households] = await Promise.all([
        fetchJson("/data/state-account.json"),
        fetchJson("/data/inflation.json"),
        fetchJson("/data/wealth.json"),
        fetchJson("/data/households.json")
    ]);
    state.accounts = accounts;
    state.inflation = inflation;
    state.wealth = wealth;
    state.households = households;
    state.inflationIndex = inflation.index;
    state.inflationBaseYear = accounts.coverage.latestActualYear;
    rebuildDisplaySeries();
    const requestedScene = new URLSearchParams(window.location.search).get("scene");
    if (wealthScenes.some(item => item.id === requestedScene))
        state.wealthSceneId = requestedScene;
    renderInflationNote();
    bindEvents();
    renderWealthPlacement();
    renderWealthExplorer();
    if (requestedScene)
        requestAnimationFrame(() => elements.wealthPlayground.scrollIntoView({ block: "center" }));
}
async function initialize() {
    try {
        if (document.getElementById("income-form")) {
            bindEvents();
            const { initializeIncome } = await import("./redditi.js");
            await initializeIncome({ t, locale: LOCALE_TAG });
        }
        else if (elements.pensionsDeck)
            await initializePensions();
        else if (elements.debtDeck)
            await initializeDebt();
        else if (elements.wealthDeck)
            await initializeWealth();
        else if (elements.executionSummary)
            await initializeExecution();
        else if (elements.analysisDeck)
            await initializeAnalysis();
        else if (elements.taxForm)
            await initializeTaxes();
        else if (elements.grid)
            await initializeCatalog();
        // La pagina Europa monta il suo modulo a parte (initializeEuropeComparison), ma menu,
        // hamburger e tasti condivisi vivono in bindEvents: senza questa riga il menu resta muto.
        else if (document.querySelector("[data-europe], [data-regions], [data-come-va]"))
            bindEvents();
        else
            await initializeHome();
    }
    catch (error) {
        console.error(error);
        // Sul catalogo il solo riquadro rosso in basso a destra lasciava i puntini nei
        // contatori sopra una griglia vuota: chi ha la connessione lenta non distingue "sta
        // caricando" da "è rotto", e il riquadro non dice cosa fare. Il messaggio va dentro la
        // griglia, dove il lettore sta già guardando, e le righe che resterebbero a "…"
        // spariscono. Sulle altre pagine il riquadro resta l'unico segnale, come prima.
        if (elements.grid) {
            elements.grid.setAttribute("aria-busy", "false");
            elements.grid.innerHTML = `<p class="grid-error" role="alert">${t `Il catalogo non è disponibile in questo momento. Riprova ricaricando la pagina.`}</p>`;
            elements.loadMore.hidden = true;
            document.querySelectorAll(".hero-proof, .results-line, .view-switch-note, .catalog-tools, .theme-strip").forEach(node => { node.hidden = true; });
            return;
        }
        elements.error.hidden = false;
    }
}
initialize();
// Independent loading keeps the domestic debt explorer available if Europe data fails.
async function initializeEuropeComparison() {
    const root = document.querySelector("[data-europe]");
    if (!root)
        return;
    try {
        const [snapshot, { mountEuropeComparison }] = await Promise.all([
            fetchJson("/data/europe.json"), import("./europe.js")
        ]);
        mountEuropeComparison(root, snapshot, { t, locale: LOCALE_TAG });
    }
    catch (error) {
        console.error(error);
        root.textContent = t `Il confronto europeo non è disponibile in questo momento. Riprova ricaricando la pagina.`;
        root.setAttribute("role", "alert");
    }
}
initializeEuropeComparison();
// Pagina Regioni: residuo fiscale (CPT, Presidenza del Consiglio) e spesa dello
// Stato per regione (BDAP). Il modulo è caricato solo qui, come per Europa.
async function initializeRegions() {
    const root = document.querySelector("[data-regions]");
    if (!root)
        return;
    try {
        // L'indice ISTAT serve solo per dire di quanto sono saliti i prezzi nel periodo del
        // grafico: i valori restano quelli pubblicati, non li rivalutiamo.
        const [accounts, stateSpending, inflation, { mountRegionsExplorer }] = await Promise.all([
            fetchJson("/data/territorial-accounts.json"),
            fetchJson("/data/state-spending-regions.json").catch(error => { console.error(error); return null; }),
            fetchJson("/data/inflation.json").catch(error => { console.error(error); return null; }),
            import("./regioni.js")
        ]);
        mountRegionsExplorer(root, { accounts, stateSpending, inflation }, { t, locale: LOCALE_TAG });
    }
    catch (error) {
        console.error(error);
        root.textContent = t `I dati sulle regioni non sono disponibili in questo momento. Riprova ricaricando la pagina.`;
        root.setAttribute("role", "alert");
    }
}
initializeRegions();
// Pagine "Come va l'Italia?" (lavoro, crescita, pressione fiscale): un solo modulo, montato
// sull'elemento [data-come-va] con lo snapshot Eurostat, come per Europa e Regioni.
async function initializeComeVa() {
    const root = document.querySelector("[data-come-va]");
    if (!root)
        return;
    try {
        const [snapshot, { mountComeVa }] = await Promise.all([fetchJson("/data/come-va.json"), import("./come-va.js")]);
        mountComeVa(root, snapshot, { t, locale: LOCALE_TAG });
    }
    catch (error) {
        console.error(error);
        root.textContent = t `I dati su lavoro, crescita e tasse non sono disponibili in questo momento. Riprova ricaricando la pagina.`;
        root.setAttribute("role", "alert");
    }
}
initializeComeVa();
