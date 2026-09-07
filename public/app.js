// La lingua la decide <html lang>. L'italiano è il testo sorgente: in inglese
// ogni t`…` cerca la traduzione in /i18n/en.js e, se manca, resta in italiano
// (la copertura la controlla test/i18n.test.mjs). Il file inglese viene caricato
// solo sulle pagine /en/, con lo stesso ?v= di app.js.
const LANG = document.documentElement.lang === "en" ? "en" : "it";
const LOCALE_TAG = LANG === "en" ? "en-GB" : "it-IT";
const TRANSLATIONS = LANG === "en" ? (await import(`/i18n/en.js${new URL(import.meta.url).search}`)).EN : {};

// I colori dei grafici stanno nel blocco :root di styles.css e li legge theme.js: qui dentro non
// si scrive nessun esadecimale, cosi' pagina e grafico non possono piu' scivolare l'uno dall'altro.
const { THEME } = await import(`./theme.js${new URL(import.meta.url).search}`);

// t`Altre ${n} pubblicazioni` → chiave "Altre {0} pubblicazioni", tradotta con i
// valori rimessi al loro posto (anche in ordine diverso, se l'inglese lo richiede).
function t(strings, ...values) {
  const key = strings.reduce((text, part, index) => text + (index ? `{${index - 1}}` : "") + part, "");
  const template = TRANSLATIONS[key] ?? key;
  return template.replace(/\{(\d+)\}/g, (_, index) => String(values[Number(index)] ?? ""));
}

// I collegamenti interni sono scritti una volta sola, in italiano (/pensioni):
// in inglese vanno sotto /en (/en/pensioni). pagePath toglie quel prefisso, così
// menu e selettore lingua ragionano sullo stesso indirizzo in entrambe le lingue.
function localHref(path) {
  if (LANG !== "en" || !path.startsWith("/") || path.startsWith("//")) return path;
  return path === "/" ? "/en/" : `/en${path}`;
}

// Numero ordinale: "12°" in italiano, "12th" in inglese (st/nd/rd secondo la regola inglese).
function ordinal(value) {
  const number = Math.round(value);
  if (LANG !== "en") return `${number}°`;
  const tens = number % 100;
  const suffix = tens >= 11 && tens <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[number % 10] ?? "th");
  return `${number}${suffix}`;
}

// Etichette bilingui negli snapshot ({ it, en }): la lingua della pagina, altrimenti l'italiano.
function localized(text) {
  return text?.[LANG] ?? text?.it ?? "";
}

// Etichette inferite dal portale nel catalogo (tema, tipo di contenuto, cadenza): parole
// scelte da sync-catalog.mjs, non testo BDAP, quindi si traducono come il resto della copia.
function dataLabel(text) {
  return TRANSLATIONS[text] ?? text;
}

function pagePath() {
  const path = window.location.pathname.replace(/\/index\.html$/, "/").replace(/\.html$/, "");
  return path.replace(/^\/en(?=\/|$)/, "") || "/";
}

function otherLanguageHref(path) {
  if (LANG === "en") return path;
  return path === "/" ? "/en/" : `/en${path}`;
}

const numberFormatter = new Intl.NumberFormat(LOCALE_TAG);
const dateFormatter = new Intl.DateTimeFormat(LOCALE_TAG, { day: "2-digit", month: "short", year: "numeric" });
const decimalFormatter = new Intl.NumberFormat(LOCALE_TAG, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
// Le tacche dell'asse verticale sono numeri di riferimento, non misure: il decimale
// sempre a zero ("0,0 mld", "350,0 mld") è rumore ripetuto su ogni riga della griglia.
const axisNumberFormatter = new Intl.NumberFormat(LOCALE_TAG, { maximumFractionDigits: 1 });
const PAGE_SIZE = 12;

// Quante schede alla volta nel catalogo. Sul telefono la griglia è a una colonna e dodici
// schede sono già quattro schermate; su desktop sono tre colonne, quindi dodici riempiono
// quattro righe e il pulsante "Mostra altre" arriva subito. La funzione è dichiarata (non
// una const) perché lo stato iniziale si costruisce prima che questa riga venga eseguita.
function pageSize() {
  return window.innerWidth >= 1050 ? PAGE_SIZE * 2 : PAGE_SIZE;
}

const state = {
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
  // La scheda "Un dato, tanti anni" apre sulle spese finali: e' la grandezza di cui parla
  // il resto della home, si legge senza sapere che cos'e' un saldo e non cambia segno, quindi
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

// Il registro delle pagine: ogni pagina pubblicata è una voce qui, con il gruppo del
// menu, la domanda a cui risponde e una riga di presentazione. Da questo elenco nascono
// il menu a gruppi dell'header, la griglia "Le altre domande" in home e i controlli dei
// test (menu statico, sitemap, manifest di pubblicazione). Aggiungere una pagina =
// aggiungere una voce qui, poi allineare i file elencati in AGENTS.md.
// Le pagine contengono solo <header class="site-header" data-source="…"> con il menu
// statico per i crawler: app.js lo riscrive.
const NAV_GROUPS = [
  { id: "stato", label: t`Lo Stato` },
  { id: "tu", label: t`Dove ti collochi?` },
  { id: "confronti", label: t`E rispetto agli altri?` }
];

const NAV_LINKS = [
  { href: "/#conti", group: "stato", label: t`I conti`, question: t`Da dove arrivano i soldi e dove finiscono?`, blurb: t`Entrate previste e spese autorizzate del bilancio dello Stato, voce per voce, con i dati del MEF.` },
  { href: "/previsto-e-speso", group: "stato", label: t`Previsto e speso`, question: t`Quanto era previsto e quanto è uscito davvero?`, blurb: t`Legge di bilancio, spese autorizzate e pagamenti a confronto, anno per anno.` },
  { href: "/debito-pubblico", group: "stato", label: t`Debito pubblico`, question: t`Quanto debito abbiamo e chi lo possiede?`, blurb: t`Quanto è, in che forma, chi lo detiene e quanto costa in interessi, con i dati Eurostat.` },
  { href: "/pensioni", group: "stato", label: t`Pensioni`, question: t`Quanto costano le pensioni e chi le paga?`, blurb: t`Spesa pensionistica, finanziamento e beneficiari, con i dati Eurostat trasmessi da ISTAT.` },
  { href: "/regioni", group: "confronti", label: t`Regioni`, question: t`Quali regioni versano più di quanto ricevono?`, blurb: t`Residuo fiscale regione per regione dal 2000, con i Conti Pubblici Territoriali della Presidenza del Consiglio.` },
  { href: "/europa", group: "confronti", label: t`Europa`, question: t`E rispetto ai francesi? Ai tedeschi?`, blurb: t`Debito, sanità, scuola: confronta tutti i 27 Stati UE, con classifica e valori per abitante.` },
  { href: "/lavoro", group: "stato", label: t`Lavoro`, question: t`Chi ha creato più posti di lavoro?`, blurb: t`Occupati, disoccupati e inattivi trimestre per trimestre dal 2009, con i governi in carica sullo sfondo. Dati Eurostat.` },
  { href: "/crescita", group: "confronti", label: t`Crescita`, question: t`L’Italia cresce meno degli altri?`, blurb: t`Il PIL italiano contro la media europea e gli altri paesi dal 2000, governo per governo. Dati Eurostat.` },
  { href: "/pressione-fiscale", group: "confronti", label: t`Pressione fiscale`, question: t`Le tasse sono salite o scese, e con chi al governo?`, blurb: t`Tasse e contributi in rapporto al PIL dal 1995, Italia ed Europa, con i governi in carica sullo sfondo. Dati Eurostat.` },
  { href: "/le-mie-tasse", group: "tu", label: t`Le mie tasse`, question: t`Dove vanno le mie tasse?`, blurb: t`Stima la tua IRPEF e vedi come si divide tra le voci di spesa del bilancio dello Stato.` },
  { href: "/redditi", group: "tu", label: t`Redditi`, question: t`Quanto dichiarano gli italiani, e tu dove ti collochi?`, blurb: t`Le classi di reddito per fascia d’età nelle dichiarazioni raccolte dal MEF, con il tuo confronto.` },
  { href: "/ricchezza", group: "tu", label: t`Ricchezza`, question: t`Quanto sono ricche le famiglie italiane?`, blurb: t`Patrimonio per decili e dove ti collochi, con i conti distributivi della Banca d’Italia.` }
];

const NAV_SOURCES = {
  finanze: { href: "https://www1.finanze.gov.it/finanze/analisi_stat/public/index.php?opendata=yes", label: "MEF · Finanze" },
  mef: { href: "https://bdap-opendata.rgs.mef.gov.it/content/api", label: "MEF" },
  eurostat: { href: "https://ec.europa.eu/eurostat/databrowser/", label: "Eurostat" },
  bancaditalia: { href: "https://www.bancaditalia.it/statistiche/tematiche/conti-patrimoniali/conti-distributivi/index.html", label: "Banca d’Italia" },
  // Conti Pubblici Territoriali: Presidenza del Consiglio, Dipartimento per le politiche di coesione.
  cpt: { href: "https://politichecoesione.governo.it/it/politica-di-coesione/misurazione-valutazione-e-trasparenza/la-misurazione-delle-politiche-di-coesione/conti-pubblici-territoriali-cpt/i-dati/catalogo-open-cpt/", label: "Palazzo Chigi" }
};

function renderSiteHeader() {
  const header = document.querySelector(".site-header[data-source]");
  if (!header) return;
  const source = NAV_SOURCES[header.dataset.source] ?? NAV_SOURCES.mef;
  const path = pagePath();
  const isHome = path === "/";
  const switchHref = otherLanguageHref(path);
  const isCurrent = link => link.href === path || (isHome && link.href === "/#conti");
  const navHref = link => isHome && link.href.startsWith("/#") ? link.href.slice(1) : localHref(link.href);
  // Il menu è a gruppi: ogni gruppo è un pulsante che apre l'elenco delle sue pagine,
  // con la domanda accanto al nome. Così la barra resta corta anche quando le pagine crescono.
  const groups = NAV_GROUPS.map(group => {
    const links = NAV_LINKS.filter(link => link.group === group.id);
    return `<div class="nav-group">
        <button type="button" class="nav-group-toggle${links.some(isCurrent) ? " is-current" : ""}" aria-expanded="false" aria-controls="nav-group-${group.id}">${group.label} <span aria-hidden="true">▾</span></button>
        <div class="nav-group-links" id="nav-group-${group.id}" hidden>
          ${links.map(link => `<a href="${navHref(link)}"${isCurrent(link) ? ' aria-current="page"' : ""}><strong>${link.label}</strong><span>${link.question}</span></a>`).join("\n          ")}
        </div>
      </div>`;
  }).join("\n      ");
  header.innerHTML = `
    <a class="brand" href="${isHome ? "#top" : localHref("/")}" aria-label="${isHome ? t`Come siamo messi, torna all’inizio` : t`Come siamo messi, torna alla home`}">
      <span class="brand-mark" aria-hidden="true"><i></i><i></i><i></i></span>
      <span>Come siamo messi?</span>
    </a>
    <nav aria-label="${t`Navigazione principale`}" id="primary-nav">
      ${groups}
    </nav>
    <div class="header-tools">
      <div class="lang-toggle" role="group" aria-label="Lingua / Language">
        ${LANG === "en"
          ? `<a href="${switchHref}" hreflang="it" lang="it" title="Versione italiana">IT</a><span aria-current="true" lang="en">EN</span>`
          : `<span aria-current="true" lang="it">IT</span><a href="${switchHref}" hreflang="en" lang="en" title="English version">EN</a>`}
      </div>
      <a class="source-link" href="${source.href}" target="_blank" rel="noreferrer">${t`Fonte:`} ${source.label} <span aria-hidden="true">↗</span></a>
      <button type="button" class="nav-toggle" aria-label="${t`Apri il menu`}" aria-expanded="false" aria-controls="primary-nav"><span></span><span></span><span></span></button>
    </div>
  `;
}

// Stessa logica per il footer: la pagina fornisce solo il paragrafo descrittivo,
// marchio e collegamenti comuni (catalogo, atlante, copertura, fonte) arrivano da qui.
function renderSiteFooter() {
  const footer = document.querySelector("footer[data-footer]");
  if (!footer) return;
  // I link statici nell'HTML servono a chi non esegue JavaScript: qui li sostituiamo.
  footer.querySelector("[data-static-links]")?.remove();
  const sourceKey = document.querySelector(".site-header[data-source]")?.dataset.source ?? "mef";
  const sourceLink = sourceKey === "finanze"
    ? `<a href="${NAV_SOURCES.finanze.href}" target="_blank" rel="noreferrer">${t`Statistiche fiscali del Dipartimento delle Finanze`} ↗</a>`
    : sourceKey === "eurostat"
    ? `<a href="${NAV_SOURCES.eurostat.href}" target="_blank" rel="noreferrer">${t`Banca dati Eurostat`} ↗</a>`
    : sourceKey === "bancaditalia"
      ? `<a href="${NAV_SOURCES.bancaditalia.href}" target="_blank" rel="noreferrer">${t`Conti distributivi Banca d’Italia`} ↗</a>`
      : sourceKey === "cpt"
        ? `<a href="${NAV_SOURCES.cpt.href}" target="_blank" rel="noreferrer">${t`Catalogo open dei Conti Pubblici Territoriali`} ↗</a>`
        : `<a href="${NAV_SOURCES.mef.href}" target="_blank" rel="noreferrer">${t`API ufficiali BDAP`} ↗</a>`;
  // In fondo a ogni pagina, l'elenco completo delle pagine per gruppo, dallo stesso registro del menu.
  const path = pagePath();
  const pages = NAV_GROUPS.map(group => `<div class="footer-group"><p>${group.label}</p>${NAV_LINKS.filter(link => link.group === group.id).map(link =>
    `<a href="${localHref(link.href)}"${link.href === path ? ' aria-current="page"' : ""}>${link.label}<span>${link.question}</span></a>`).join("")}</div>`).join("");
  footer.insertAdjacentHTML("afterbegin", `<nav class="footer-pages" aria-label="${t`Tutte le pagine`}">${pages}</nav><a class="brand footer-brand" href="${localHref("/")}"><span class="brand-mark" aria-hidden="true"><i></i><i></i><i></i></span><span>Come siamo messi?</span></a>`);
  footer.insertAdjacentHTML("beforeend", `
      <a href="${localHref("/catalogo")}">${t`Catalogo dei dati`}</a>
      <a href="${localHref("/catalogo#atlante")}">${t`Atlante dei sistemi`}</a>
      <a href="${localHref("/catalogo#copertura")}">${t`Quali domande reggono i dati`}</a>
      ${sourceLink}`);
}

// La griglia "Le altre domande" in home elenca tutte le pagine del registro: l'HTML ne
// contiene una copia statica per i crawler, riscritta qui così resta allineata al menu.
function renderHomeQuestions() {
  const grid = document.querySelector(".next-grid");
  if (!grid) return;
  grid.innerHTML = NAV_LINKS.filter(link => !link.href.startsWith("/#")).map(link =>
    `<a href="${localHref(link.href)}"><span>${link.label}</span><h4>${link.question}</h4><p>${link.blurb}</p></a>`
  ).join("\n");
}

renderSiteHeader();
renderHomeQuestions();
renderSiteFooter();

// In fondo a ogni pagina (home esclusa: ha già la griglia), sopra il footer, le altre
// domande dello stesso gruppo del menu. Chi arriva da un link esterno non vede mai la
// home: a fine lettura trova il passo successivo senza aprire il menu.
function renderRelatedQuestions() {
  const footer = document.querySelector("footer[data-footer]");
  const path = pagePath();
  if (!footer || path === "/") return;
  const current = NAV_LINKS.find(link => link.href === path);
  if (!current) return;
  const group = NAV_GROUPS.find(item => item.id === current.group);
  const others = NAV_LINKS.filter(link => link.group === current.group && link.href !== path);
  if (!group || !others.length) return;
  footer.insertAdjacentHTML("beforebegin", `<section class="related-questions" aria-label="${t`Altre domande`}">
      <p class="eyebrow"><span></span> ${t`Altre domande`} · ${group.label}</p>
      <div class="next-grid">${others.map(link => `<a href="${localHref(link.href)}"><span>${link.label}</span><h4>${link.question}</h4></a>`).join("")}</div>
    </section>`);
}
renderRelatedQuestions();

const elements = {
  navToggle: document.querySelector(".nav-toggle"),
  primaryNav: document.querySelector("#primary-nav"),
  datasetCount: document.querySelector("#dataset-count"),
  familyCount: document.querySelector("#family-count"),
  themeCount: document.querySelector("#theme-count"),
  themeStrip: document.querySelector("#theme-strip"),
  form: document.querySelector("#catalog-form"),
  search: document.querySelector("#search"),
  contentFilter: document.querySelector("#content-filter"),
  themeFilter: document.querySelector("#theme-filter"),
  cadenceFilter: document.querySelector("#cadence-filter"),
  resultCount: document.querySelector("#result-count"),
  resultLabel: document.querySelector("#result-label"),
  grid: document.querySelector("#dataset-grid"),
  empty: document.querySelector("#empty-state"),
  loadMore: document.querySelector("#load-more"),
  reset: document.querySelector("#reset-filters"),
  dialog: document.querySelector("#dataset-dialog"),
  dialogContent: document.querySelector("#dialog-content"),
  retrievedAt: document.querySelector("#retrieved-at"),
  license: document.querySelector("#license"),
  atlasGrid: document.querySelector("#atlas-grid"),
  atlasMethod: document.querySelector("#atlas-method"),
  accountYear: document.querySelector("#account-year"),
  accountEdition: document.querySelector("#account-edition"),
  valueModeSwitch: document.querySelector("#value-mode-switch"),
  sankeyBack: document.querySelector("#sankey-back"),
  accountSankey: document.querySelector("#account-sankey"),
  sankeySummary: document.querySelector("#sankey-summary"),
  sankeyDetail: document.querySelector("#sankey-detail"),
  detailClose: document.querySelector("#detail-close"),
  detailCopy: document.querySelector("#detail-copy"),
  detailChart: document.querySelector("#detail-chart"),
  detailChartSummary: document.querySelector("#detail-chart-summary"),
  detailBreakdown: document.querySelector("#detail-breakdown"),
  accountKpis: document.querySelector("#account-kpis"),
  accountSourceLinks: document.querySelector("#account-source-links"),
  historyMeasure: document.querySelector("#history-measure"),
  historyExplanation: document.querySelector("#history-explanation"),
  historyChart: document.querySelector("#history-chart"),
  historySummary: document.querySelector("#history-summary"),
  historyComparison: document.querySelector("#history-comparison"),
  analysisYear: document.querySelector("#analysis-year"),
  analysisCompareYear: document.querySelector("#analysis-compare-year"),
  driverMeasure: document.querySelector("#driver-measure"),
  driverExplanation: document.querySelector("#driver-explanation"),
  driverSummary: document.querySelector("#driver-summary"),
  driverList: document.querySelector("#driver-list"),
  pensionValue: document.querySelector("#pension-value"),
  pensionUnits: document.querySelector("#pension-units"),
  interestUnits: document.querySelector("#interest-units"),
  pensionChart: document.querySelector("#pension-chart"),
  pensionSummary: document.querySelector("#pension-summary"),
  pensionStory: document.querySelector("#pension-story"),
  pensionSource: document.querySelector("#pension-source"),
  interestValue: document.querySelector("#interest-value"),
  interestStory: document.querySelector("#interest-story"),
  interestChart: document.querySelector("#interest-chart"),
  interestSummary: document.querySelector("#interest-summary"),
  interestSource: document.querySelector("#interest-source"),
  analysisProvenance: document.querySelector("#analysis-provenance"),
  inflationExample: document.querySelector("#inflation-example"),
  inflationSource: document.querySelector("#inflation-source"),
  inflationPanel: document.querySelector("#inflation-panel"),
  inflationPanelClose: document.querySelector("#inflation-panel-close"),
  analysisDeck: document.querySelector("#analysis-deck"),
  analysisPlayground: document.querySelector("#analysis-playground"),
  executionSummary: document.querySelector("#execution-summary"),
  executionBoundary: document.querySelector("#execution-boundary"),
  playgroundNumber: document.querySelector("#playground-number"),
  playgroundTitle: document.querySelector("#playground-title"),
  playgroundLead: document.querySelector("#playground-lead"),
  playgroundControls: document.querySelector("#playground-controls"),
  playgroundStage: document.querySelector("#playground-stage"),
  playgroundReadout: document.querySelector("#playground-readout"),
  playgroundBoundary: document.querySelector("#playground-boundary"),
  playgroundSource: document.querySelector("#playground-source"),
  taxForm: document.querySelector("#tax-form"),
  taxIncome: document.querySelector("#tax-income"),
  taxAmount: document.querySelector("#tax-amount"),
  taxNote: document.querySelector("#tax-note"),
  taxReceipt: document.querySelector("#tax-receipt"),
  taxLive: document.querySelector("#tax-live"),
  taxAverage: document.querySelector("#tax-average"),
  taxFacts: document.querySelector("#tax-facts"),
  taxContrib: document.querySelector("#tax-contrib"),
  taxBoundary: document.querySelector("#tax-boundary"),
  heroIntro: document.querySelector("#hero-intro"),
  homeAnomaliesLead: document.querySelector("#home-anomalies-lead"),
  homeAnomaliesControls: document.querySelector("#home-anomalies-controls"),
  homeAnomaliesStage: document.querySelector("#home-anomalies-stage"),
  homeAnomaliesReadout: document.querySelector("#home-anomalies-readout"),
  homeAnomaliesBoundary: document.querySelector("#home-anomalies-boundary"),
  homeAnomaliesSource: document.querySelector("#home-anomalies-source"),
  debtDeck: document.querySelector("#debt-deck"),
  debtIntroAnswer: document.querySelector("#debito-intro-answer"),
  debtPlayground: document.querySelector("#debt-playground"),
  debtPlaygroundNumber: document.querySelector("#debt-playground-number"),
  debtPlaygroundTitle: document.querySelector("#debt-playground-title"),
  debtPlaygroundLead: document.querySelector("#debt-playground-lead"),
  debtPlaygroundControls: document.querySelector("#debt-playground-controls"),
  debtPlaygroundStage: document.querySelector("#debt-playground-stage"),
  debtPlaygroundReadout: document.querySelector("#debt-playground-readout"),
  debtPlaygroundBoundary: document.querySelector("#debt-playground-boundary"),
  debtPlaygroundSource: document.querySelector("#debt-playground-source"),
  pensionsDeck: document.querySelector("#pensions-deck"),
  pensionsPlayground: document.querySelector("#pensions-playground"),
  pensionsPlaygroundNumber: document.querySelector("#pensions-playground-number"),
  pensionsPlaygroundTitle: document.querySelector("#pensions-playground-title"),
  pensionsPlaygroundLead: document.querySelector("#pensions-playground-lead"),
  pensionsPlaygroundControls: document.querySelector("#pensions-playground-controls"),
  pensionsPlaygroundStage: document.querySelector("#pensions-playground-stage"),
  pensionsPlaygroundReadout: document.querySelector("#pensions-playground-readout"),
  pensionsPlaygroundBoundary: document.querySelector("#pensions-playground-boundary"),
  pensionsPlaygroundSource: document.querySelector("#pensions-playground-source"),
  wealthDeck: document.querySelector("#wealth-deck"),
  wealthPlayground: document.querySelector("#wealth-playground"),
  wealthPlaygroundNumber: document.querySelector("#wealth-playground-number"),
  wealthPlaygroundTitle: document.querySelector("#wealth-playground-title"),
  wealthPlaygroundLead: document.querySelector("#wealth-playground-lead"),
  wealthPlaygroundControls: document.querySelector("#wealth-playground-controls"),
  wealthPlaygroundStage: document.querySelector("#wealth-playground-stage"),
  wealthPlaygroundReadout: document.querySelector("#wealth-playground-readout"),
  wealthPlaygroundBoundary: document.querySelector("#wealth-playground-boundary"),
  wealthPlaygroundSource: document.querySelector("#wealth-playground-source"),
  wealthForm: document.querySelector("#wealth-form"),
  wealthAmount: document.querySelector("#wealth-amount"),
  wealthMedian: document.querySelector("#wealth-median"),
  wealthPlacement: document.querySelector("#wealth-placement"),
  wealthPlacementHeadline: document.querySelector("#wealth-placement-headline"),
  wealthPlacementGroup: document.querySelector("#wealth-placement-group"),
  wealthLead: document.querySelector("[data-wealth-lead]"),
  wealthLocatorBoundary: document.querySelector("#wealth-locator-boundary"),
  error: document.querySelector("#error-toast")
};

function normalizeSearch(value) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("it");
}

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"]/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[character]);
}

// BDAP pubblica le etichette senza accenti: "Competitivita'", "mobilita'", "MONDOVI'".
// Qui rimettiamo l'accento giusto: è lo stesso testo della fonte, scritto in italiano
// corretto. Solo a, i, o, u: in italiano il loro accento non è ambiguo, mentre per la e
// servirebbe scegliere fra è ed é (perché, né) e non possiamo indovinarlo.
const VOWEL_ACCENTS = { a: "à", i: "ì", o: "ò", u: "ù", A: "À", I: "Ì", O: "Ò", U: "Ù" };
function tidyLabel(value = "") {
  return String(value).replace(/([aiouAIOU])'(?=$|[\s,.;:)\]])/g, (_, vowel) => VOWEL_ACCENTS[vowel]);
}

function escapeLabel(value = "") {
  return escapeHtml(tidyLabel(value));
}

// Chiamata a ogni render, non solo al primo: se il punto selezionato è già visibile
// (per esempio dopo un tocco su un punto già a schermo) non tocchiamo lo scroll, altrimenti
// la vista scatterebbe sotto il dito dell'utente a ogni interazione.
function scrollChartToLatest(container) {
  if (!container) return;
  requestAnimationFrame(() => {
    const selected = container.querySelector(".selected");
    if (!selected) {
      container.scrollLeft = container.scrollWidth;
      return;
    }
    const containerBox = container.getBoundingClientRect();
    const targetBox = selected.getBoundingClientRect();
    const alreadyVisible = targetBox.left >= containerBox.left - 1 && targetBox.right <= containerBox.right + 1;
    // Solo scroll orizzontale del contenitore: scrollIntoView sposterebbe anche la pagina
    // in verticale, facendola saltare fino al grafico appena aperta.
    if (!alreadyVisible) container.scrollLeft += targetBox.left + targetBox.width / 2 - (containerBox.left + containerBox.width / 2);
  });
}

function formatDate(value) {
  if (!value) return t`Non dichiarata`;
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? t`Non dichiarata` : dateFormatter.format(date);
}

function formatBytes(value) {
  if (!value) return null;
  const units = ["B", "KB", "MB", "GB"];
  const exponent = Math.min(Math.floor(Math.log(value) / Math.log(1024)), units.length - 1);
  return `${new Intl.NumberFormat(LOCALE_TAG, { maximumFractionDigits: 1 }).format(value / 1024 ** exponent)} ${units[exponent]}`;
}

function formatBillions(value, { signed = false } = {}) {
  const amount = value / 1_000_000_000;
  const sign = signed && amount > 0 ? "+" : "";
  return t`${sign}${decimalFormatter.format(amount)} mld €`;
}

// L'articolo davanti a un numero segue la pronuncia, non la cifra: "l'11,1%", "il 3%",
// "lo 0,9%". Con la virgola conta la parte intera ("undici virgola uno"). Si inserisce
// dentro il t`…` come segnaposto: in inglese la traduzione lo lascia cadere.
// Stessa regola già scritta in public/europe.js, qui per le schede di app.js.
function numberArticle(value) {
  if (LANG !== "it" || !Number.isFinite(value)) return "";
  const whole = Math.floor(Math.abs(value));
  if (whole === 0) return "lo ";
  const vowelSound = whole === 1 || whole === 8 || whole === 11 || (whole >= 80 && whole <= 89) || (whole >= 800 && whole <= 899) || (whole >= 8000 && whole <= 8999) || (whole >= 11000 && whole <= 11999);
  return vowelSound ? "l’" : "il ";
}

function changePercent(current, previous) {
  if (!Number.isFinite(current) || !Number.isFinite(previous) || previous === 0) return null;
  return ((current - previous) / Math.abs(previous)) * 100;
}

function formatPercent(value) {
  if (!Number.isFinite(value)) return t`n.d.`;
  const sign = value > 0 ? "+" : "";
  return `${sign}${decimalFormatter.format(value)}%`;
}

// Su un saldo (entrate meno spese) la percentuale non significa niente: la base cambia
// segno da un anno all'altro e un disavanzo che raddoppia non è "+100%". Sono le tre
// misure del menu "Scegli il dato" che possono attraversare lo zero.
const BALANCE_MEASURES = new Set(["netBalance", "primaryBalance", "publicSaving"]);

// La variazione di un saldo si scrive in euro e a parole, mai in percentuale.
function balanceChangeNote(current, previous, previousYear) {
  if (!Number.isFinite(current) || !Number.isFinite(previous)) return t`nessun confronto`;
  const currentGap = current < 0;
  const previousGap = previous < 0;
  if (currentGap !== previousGap) {
    return previousGap
      ? t`nel ${previousYear} c’erano ${formatBillions(-previous)} da finanziare`
      : t`nel ${previousYear} c’era un avanzo di ${formatBillions(previous)}`;
  }
  const difference = Math.abs(current) - Math.abs(previous);
  const amount = formatBillions(Math.abs(difference));
  if (currentGap) {
    return difference < 0
      ? t`${amount} in meno da finanziare rispetto al ${previousYear}`
      : t`${amount} in più da finanziare rispetto al ${previousYear}`;
  }
  return difference < 0
    ? t`${amount} di avanzo in meno rispetto al ${previousYear}`
    : t`${amount} di avanzo in più rispetto al ${previousYear}`;
}

// Solo la direzione, senza ripetere la cifra già stampata in grande accanto.
function balanceDirectionNote(current, previous) {
  if (!Number.isFinite(current) || !Number.isFinite(previous)) return t`nessun confronto`;
  const currentBelow = current < 0;
  const previousBelow = previous < 0;
  if (currentBelow !== previousBelow) {
    return currentBelow ? t`passa da sopra zero a sotto zero` : t`passa da sotto zero a sopra zero`;
  }
  const difference = Math.abs(current) - Math.abs(previous);
  if (currentBelow) {
    return difference < 0 ? t`resta sotto zero, ma più vicino al pareggio` : difference > 0 ? t`resta sotto zero, e più lontano dal pareggio` : t`resta sotto zero, allo stesso livello`;
  }
  return difference < 0 ? t`resta sopra zero, ma è calato` : difference > 0 ? t`resta sopra zero, ed è cresciuto` : t`resta sopra zero, allo stesso livello`;
}

// Quanto vale un euro di quell'anno in euro di oggi, secondo l'indice ISTAT.
// null quando l'anno non è coperto dall'indice: chi lo usa deve dirlo, non arrotondare a 1.
function realFactor(year) {
  if (!state.inflationIndex) return null;
  const base = state.inflationIndex[state.inflationBaseYear];
  const at = state.inflationIndex[year];
  return Number.isFinite(base) && Number.isFinite(at) && at > 0 ? base / at : null;
}

function inflationFactor(year) {
  if (state.valueMode !== "real") return 1;
  return realFactor(year) ?? 1;
}

// L'indice ISTAT parte dal 2003, come il conto dello Stato. Le serie Eurostat però risalgono
// più indietro (il debito pubblico parte dal 1995): per quegli anni un fattore non esiste, e
// il fallback a 1 di inflationFactor mescolerebbe valori nominali e rivalutati nella stessa
// serie, inventando un salto che nei dati non c'è. Chi disegna serie più lunghe del 2003 deve
// tagliarle qui e dirlo, invece di lasciar credere che siano tutte "rivalutate a oggi".
function inflationCoverageStartYear() {
  if (!state.inflationIndex) return null;
  const years = Object.keys(state.inflationIndex).map(Number).filter(Number.isFinite);
  return years.length ? Math.min(...years) : null;
}

// Taglia una serie al primo anno coperto dall'indice, ma solo in modalità "rivalutato":
// "come pubblicato" deve continuare a mostrare tutto quello che la fonte pubblica.
function trimToInflationCoverage(rows) {
  if (state.valueMode !== "real") return { rows, trimmed: 0 };
  const start = inflationCoverageStartYear();
  if (start === null) return { rows, trimmed: 0 };
  const kept = rows.filter(row => row.year >= start);
  return { rows: kept, trimmed: rows.length - kept.length };
}

// Ogni renderer di scena deve restituire una view completa: render() legge view.title,
// view.stage e compagnia senza guardie, quindi un null farebbe saltare l'intero pannello.
function unavailableScene(message, source) {
  return {
    controls: "",
    stage: `<p class="playground-empty">${escapeHtml(message)}</p>`,
    readout: metric(t`Dati`, t`n.d.`, t`serie non disponibile`),
    boundary: "",
    source
  };
}

function inflationTrimNote(trimmed, sourceStartYear, shownStartYear) {
  if (!trimmed) return "";
  return ` ${t`Con “Rivalutato a oggi” la serie parte dal ${shownStartYear}: l’indice ISTAT dei prezzi al consumo che usiamo comincia da lì, e gli anni precedenti (dal ${sourceStartYear} al ${shownStartYear - 1}) sono nascosti invece di comparire non rivalutati accanto a quelli rivalutati. Per l’intera serie, usa “Come pubblicato”.`}`;
}

function scaleAmounts(values, factor) {
  if (factor === 1) return values;
  return Object.fromEntries(Object.entries(values).map(([key, value]) => [key, Number.isFinite(value) ? value * factor : value]));
}

function scaleItemList(items, factor) {
  if (!items || factor === 1) return items;
  return items.map(item => ({ ...item, value: item.value * factor }));
}

function scaleDeepDetails(deepDetails, factor) {
  if (!deepDetails || factor === 1) return deepDetails;
  return Object.fromEntries(Object.entries(deepDetails).map(([group, byCode]) =>
    [group, Object.fromEntries(Object.entries(byCode).map(([code, items]) => [code, scaleItemList(items, factor)]))]
  ));
}

function scaleAccountRow(row) {
  const factor = inflationFactor(row.year);
  if (factor === 1) return row;
  return {
    ...row,
    actual: scaleAmounts(row.actual, factor),
    budget: row.budget ? scaleAmounts(row.budget, factor) : row.budget,
    details: Object.fromEntries(Object.entries(row.details ?? {}).map(([key, items]) => [key, scaleItemList(items, factor)])),
    deepDetails: scaleDeepDetails(row.deepDetails, factor)
  };
}

function rebuildDisplaySeries() {
  state.displaySeries = (state.accounts?.series ?? []).map(scaleAccountRow);
}

function valueModeNote() {
  return state.valueMode === "real" ? t`euro rivalutati a oggi (${state.inflationBaseYear}), corretti per l’inflazione` : t`euro come pubblicati dal MEF, senza rivalutazione`;
}

function populateSelect(select, values) {
  select.insertAdjacentHTML("beforeend", values.map(({ name, count }) =>
    `<option value="${escapeHtml(name)}">${escapeHtml(dataLabel(name))} · ${numberFormatter.format(count)}</option>`
  ).join(""));
}

function renderSummary() {
  const { stats, source } = state.catalog;
  elements.datasetCount.textContent = numberFormatter.format(stats.totalDatasets);
  elements.familyCount.textContent = numberFormatter.format(stats.totalFamilies);
  elements.themeCount.textContent = numberFormatter.format(stats.themes.length);
  elements.retrievedAt.textContent = source.retrievedAt ? formatDate(source.retrievedAt) : t`Snapshot non ancora sincronizzato`;
  elements.license.textContent = source.license;
  populateSelect(elements.contentFilter, stats.contentTypes);
  populateSelect(elements.themeFilter, stats.themes);

  // data-theme porta il nome grezzo del tema, non quello tradotto: è il valore con cui
  // populateSelect riempie #theme-filter ed è il campo su cui filtra filteredItems. In
  // inglese la tessera scriveva l'etichetta tradotta, nessuna opzione combaciava e il
  // filtro si azzerava invece di applicarsi. La traduzione resta solo nel testo visibile.
  elements.themeStrip.innerHTML = stats.themes.slice(0, 6).map((theme, index) => `
    <button class="theme-pill" type="button" data-theme="${escapeHtml(theme.name)}">
      <span>0${index + 1}</span>
      <strong>${escapeHtml(dataLabel(theme.name))}</strong>
      <small>${numberFormatter.format(theme.count)}</small>
    </button>
  `).join("");
}

function countLabel(count, singular, plural) {
  return `${numberFormatter.format(count)} ${count === 1 ? singular : plural}`;
}

function shortLabel(rawValue, maximum = 31) {
  const value = tidyLabel(rawValue);
  return value.length <= maximum ? value : `${value.slice(0, maximum - 1).trim()}…`;
}

// Sotto questa soglia il sankey passa a una geometria compatta che sta tutta nello schermo,
// invece di allargarsi oltre il bordo e costringere allo scroll orizzontale.
const compactSankeyQuery = window.matchMedia("(max-width: 760px)");

function expandedSankeyItems(items, selected, side) {
  // Quattro gradini per famiglia, tutti sopra 3:1 sul fondo var(--card): la scala lunga
  // arrivava a toni quasi bianchi (1,3:1) proprio sulle voci più piccole, che il pavimento del
  // layout disegna già larghe. Il colore non porta informazione, l'identità della voce sta
  // nell'etichetta accanto al nodo, quindi i toni si riciclano. Le tinte stanno in :root.
  const palettes = THEME.sankey.ramp;
  return items.flatMap(item => {
    if (item.id !== state.accountDetail || !selected.details?.[item.id]) return item;
    return compactBreakdown(netGroupItems(selected.details[item.id])).flatMap((detail, index) => {
      const rawChildren = selected.deepDetails?.[item.id]?.[detail.code];
      const children = rawChildren ? netGroupItems(rawChildren) : rawChildren;
      const drillThisNode = state.accountChild?.parentId === item.id && state.accountChild.code === detail.code && children?.length;
      if (drillThisNode) return children.map((child, childIndex) => ({
        id: item.id,
        childCode: detail.code,
        leafCode: child.code,
        label: shortLabel(child.label, compactSankeyQuery.matches ? 18 : side === "destination" ? 47 : 31),
        fullLabel: child.label,
        value: child.value,
        color: palettes[item.id]?.[childIndex % palettes[item.id].length] ?? item.color,
        expanded: true,
        depth: 2,
        side
      }));
      return {
        id: item.id,
        childCode: detail.code === "other" ? null : detail.code,
        label: shortLabel(detail.label, compactSankeyQuery.matches ? 18 : 31),
        fullLabel: detail.label,
        value: detail.value,
        color: palettes[item.id]?.[index % palettes[item.id].length] ?? item.color,
        expanded: true,
        depth: 1,
        side
      };
    });
  });
}

// La frase sotto il titolo: prima le cifre autorizzate (subito disponibili), poi, appena
// arrivano i capitoli del rendiconto (analyses.json), anche i soldi mossi davvero.
function renderHeroIntro() {
  if (!elements.heroIntro) return;
  const latest = state.accounts.series.at(-1);
  const missing = Math.max(0, -latest.actual.netBalance);
  const authorised = missing > 0
    ? t`Nel ${latest.year} il bilancio dello Stato autorizzava ${formatBillions(latest.actual.finalSpending)} di spese a fronte di ${formatBillions(latest.actual.finalRevenue)} di entrate previste: ${formatBillions(missing)} da finanziare.`
    : t`Nel ${latest.year} il bilancio dello Stato prevedeva ${formatBillions(latest.actual.finalRevenue)} di entrate e autorizzava ${formatBillions(latest.actual.finalSpending)} di spese.`;
  const execution = state.analyses?.budgetExecution.find(row => row.year === latest.year);
  const collection = state.analyses?.revenueCollection.find(row => row.year === latest.year);
  let moved = "";
  if (execution && collection) {
    const spent = executionTotals(execution, true);
    const collected = executionTotals(collection, false);
    moved = ` ${t`Alla fine ne sono usciti davvero ${formatBillions(spent.paidCompetence + spent.paidResiduals)} e ne sono entrati ${formatBillions(collected.collected)}.`}`;
  }
  elements.heroIntro.textContent = `${authorised}${moved} ${t`Qui vedi da dove arrivano quei soldi e dove finiscono, voce per voce.`}`;
}



function renderAccountLedger(selected, previous, sourceItems, destinationItems, total) {
  const ledger = document.querySelector("[data-account-ledger]");
  if (!ledger) return;
  const toggle = document.querySelector("[data-flow-toggle]");
  ledger.closest(".sankey-shell").classList.toggle("show-full-flow", state.accountFlowOpen);
  toggle.textContent = state.accountFlowOpen ? t`Torna all’elenco` : t`Vedi il flusso completo`;
  toggle.setAttribute("aria-expanded", String(state.accountFlowOpen));
  toggle.onclick = () => { state.accountFlowOpen = !state.accountFlowOpen; renderSankey(); };
  if (!compactSankeyQuery.matches || state.accountFlowOpen) return;
  const values = selected.actual;
  const gap = Math.max(0, -values.netBalance), surplus = Math.max(0, values.netBalance);
  // "Da finanziare" chiude la colonna delle entrate: senza quella riga le due colonne
  // non quadrano a vista e la barra più lunga delle entrate sembrava fermarsi all'80%
  // per un errore. Resta rossa, come nel diagramma di flusso, e non è un'entrata.
  const groups = [
    { label: t`Entrate previste`, value: values.finalRevenue, previous: previous?.actual.finalRevenue, items: sourceItems.filter(item => item.id !== "financingGap"), tail: sourceItems.filter(item => item.id === "financingGap") },
    { label: t`Spese autorizzate`, value: values.finalSpending, previous: previous?.actual.finalSpending, items: destinationItems.filter(item => item.id !== "surplus"), tail: destinationItems.filter(item => item.id === "surplus") }
  ];
  const items = [];
  const rowMarkup = (item, tail) => {
    const index = items.push(item) - 1;
    const share = shareOf(item.value, total);
    const shareText = share === null ? "" : ` · ${decimalFormatter.format(share)}%`;
    // Una sola tinta per tutte le barre (il verde del sito), rossa solo per la parte
    // non coperta: le tinte chiare del sankey non arrivavano a 3:1 su un segno alto 6 px.
    return `<button type="button" data-ledger-row="${index}" data-account-id="${escapeHtml(item.id)}" aria-controls="sankey-detail"><span>${escapeHtml(item.fullLabel ?? item.label)} <b>${escapeHtml(formatBillions(item.value))}${escapeHtml(shareText)}</b></span><span class="account-ledger-bar${tail ? (item.id === "surplus" ? " surplus" : " uncovered") : ""}" aria-hidden="true"><i style="width:${share === null ? 0 : share}%"></i></span><span class="account-ledger-action">${tail ? t`Come si calcola` : t`Vedi dettaglio`} <i aria-hidden="true">→</i></span></button>`;
  };
  // Su telefono la frase dell'attacco è nascosta e il sankey non c'è: senza questa riga
  // il lettore arriva su "Entrate previste 754,6 mld €" senza sapere che cosa sta guardando.
  const lead = `<p class="account-ledger-lead">${escapeHtml(t`Nel ${selected.year} il bilancio dello Stato autorizzava ${formatBillions(values.finalSpending)} di spese a fronte di ${formatBillions(values.finalRevenue)} di entrate previste. Tocca una voce per vedere che cosa c’è dentro.`)}</p>`;
  ledger.innerHTML = lead + groups.map((group, groupIndex) => {
    const realNote = state.valueMode === "real" ? ` · ${t`al netto dell’inflazione`}` : "";
    const change = previous ? t`${formatPercent(changePercent(group.value, group.previous))} rispetto al ${previous.year}` + realNote : "";
    // Il denominatore delle barre è dichiarato una volta sola, sopra la prima colonna:
    // è il totale del conto, non il totale del gruppo, così le due colonne si confrontano.
    const base = groupIndex === 0 ? `<p class="account-ledger-base">${escapeHtml(t`Ogni barra è in proporzione al totale del conto, ${formatBillions(total)}: le due colonne si leggono sulla stessa scala.`)}</p>` : "";
    return `<section class="account-ledger-group"><h3>${escapeHtml(group.label)} <strong>${escapeHtml(formatBillions(group.value))}</strong></h3><p class="account-ledger-change">${escapeHtml(change)}</p>${base}${group.items.map(item => rowMarkup(item, false)).join("")}${group.tail.map(item => rowMarkup(item, true)).join("")}</section>`;
  }).join("") + `<div class="account-ledger-balance"><p>${escapeHtml(gap ? t`“Da finanziare” è la differenza tra spese autorizzate ed entrate previste: non è un’entrata e non è automaticamente nuovo debito.` : t`Le entrate previste superano le spese autorizzate: la differenza è l’avanzo.`)}</p></div>`;
  ledger.onclick = event => {
    const row = event.target.closest("[data-ledger-row]");
    if (!row) return;
    const item = items[Number(row.dataset.ledgerRow)];
    openAccountDetail(item.id, item.childCode ?? null, item.leafCode ?? null);
    elements.sankeyDetail.scrollIntoView({ block: "start", behavior: "instant" });
    elements.detailClose.focus({ preventScroll: true });
  };
}

function renderSankey() {
  const index = state.displaySeries.findIndex(item => item.year === state.accountYear);
  const selected = state.displaySeries[index];
  const previous = state.displaySeries[index - 1] ?? null;
  if (!selected) return;
  const values = selected.actual;
  const financingGap = Math.max(0, -values.netBalance);
  const surplus = Math.max(0, values.netBalance);
  const total = Math.max(values.finalRevenue, values.finalSpending);
  const sourceItems = expandedSankeyItems([
    { id: "taxRevenue", label: t`Entrate tributarie`, value: values.taxRevenue, color: THEME.sankey.node.taxRevenue },
    { id: "otherRevenue", label: t`Altre entrate`, value: values.nonTaxRevenue + values.assetSaleRevenue, color: THEME.sankey.node.otherRevenue },
    ...(financingGap ? [{ id: "financingGap", label: t`Da finanziare`, value: financingGap, color: THEME.italyRed }] : [])
  ], selected, "source");
  const destinationItems = expandedSankeyItems([
    { id: "currentSpending", label: t`Spesa corrente`, value: values.currentSpending, color: THEME.sankey.node.currentSpending },
    { id: "capitalSpending", label: t`Spesa in conto capitale`, value: values.capitalSpending, color: THEME.sankey.node.capitalSpending },
    ...(surplus ? [{ id: "surplus", label: t`Avanzo`, value: surplus, color: THEME.sankey.node.surplus }] : [])
  ], selected, "destination");
  const maximumItems = Math.max(sourceItems.length, destinationItems.length);
  const compact = compactSankeyQuery.matches;
  renderAccountLedger(selected, previous, sourceItems, destinationItems, total);
  const container = elements.accountSankey;
  if (!window.echarts || !container) return;
  if (!compact || state.accountFlowOpen) {
  const chart = window.echarts.getInstanceByDom(container) ?? window.echarts.init(container, null, { renderer: "svg" });
  // L'altezza cresce con le corsie del drill-down, così le etichette non si accavallano.
  const containerHeight = Math.max(compact ? 400 : 500, maximumItems * (compact ? 40 : 48) + 130);
  container.style.height = `${containerHeight}px`;
  // Una voce piccolissima diventerebbe una striscia di pochi pixel con l'etichetta sopra
  // quella accanto: nel layout ogni voce vale almeno quanto serve a un'altezza leggibile.
  // Etichette e tooltip mostrano sempre il valore vero (_meta.value), non quello del layout.
  const usableHeight = containerHeight - 30 - (compact ? 10 : 16) * Math.max(0, maximumItems - 1);
  const layoutFloor = total * (compact ? 28 : 34) / usableHeight;
  const layoutValue = item => Math.max(item.value, layoutFloor, 1);
  container.setAttribute("aria-label", t`Flusso dalle entrate alle spese dello Stato nel ${selected.year}`);
  chart.resize();
  const nodeLabel = side => ({
    position: side === "source" ? "left" : "right",
    fontSize: compact ? 10 : 12,
    fontWeight: 700,
    color: THEME.ink,
    lineHeight: compact ? 13 : 16,
    width: compact ? 88 : 175,
    overflow: "truncate",
    formatter: params => `${params.data._meta.label}\n{value|${formatBillions(params.data._meta.value)}}`,
    rich: { value: { color: THEME.sankey.note, fontSize: compact ? 9 : 11, fontWeight: 600 } }
  });
  const selectedBorder = item => item.leafCode && item.leafCode === state.accountLeaf
    ? { borderColor: THEME.italyRed, borderWidth: 2 }
    : {};
  const nodes = [
    ...sourceItems.map((item, position) => ({ name: `s${position}`, itemStyle: { color: item.color, ...selectedBorder(item) }, label: nodeLabel("source"), _meta: item })),
    {
      name: "centro",
      itemStyle: { color: THEME.greenDark },
      label: {
        // Il nodo centrale è largo pochi pixel: la scritta sta in una scatola verde tutta sua,
        // così resta leggibile anche sopra i flussi chiari.
        position: "inside", color: THEME.white, fontWeight: 800,
        fontSize: compact ? 11 : 15, lineHeight: compact ? 14 : 20,
        backgroundColor: THEME.greenDark, padding: compact ? [6, 8] : [10, 14], borderRadius: 12,
        // Il numero al centro è il massimo fra entrate previste e spese autorizzate, cioè
        // tutto quello che attraversa il conto: ripetere qui il nome del grafico lo faceva
        // sembrare un terzo totale, uguale alla tessera "Spese autorizzate" ma con altro nome.
        formatter: () => `${t`Quanto passa\ndal conto`}\n{value|${formatBillions(total)}}`,
        rich: { value: { color: THEME.lime, fontSize: compact ? 9 : 12, fontWeight: 800 } }
      },
      _meta: { id: "total", label: t`Conto dello Stato`, fullLabel: t`Conto dello Stato`, value: total }
    },
    ...destinationItems.map((item, position) => ({ name: `d${position}`, itemStyle: { color: item.color, ...selectedBorder(item) }, label: nodeLabel("destination"), _meta: item }))
  ];
  const links = [
    ...sourceItems.map((item, position) => ({ source: `s${position}`, target: "centro", value: layoutValue(item), lineStyle: { color: item.color, opacity: 0.58 }, _meta: item })),
    ...destinationItems.map((item, position) => ({ source: "centro", target: `d${position}`, value: layoutValue(item), lineStyle: { color: item.color, opacity: 0.58 }, _meta: item }))
  ];
  const columnTitle = (text, align) => ({
    type: "text",
    top: 2,
    ...(align === "left" ? { left: 4 } : align === "right" ? { right: 4 } : { left: "center" }),
    // Il grigio piu' chiaro di prima, a 8-10px, dava 3,3:1 sul fondo carta: sono i testi che
    // spiegano la grammatica del disegno, quindi passano al grigio verde dei testi secondari.
    style: { text, fill: THEME.muted, fontSize: compact ? 10 : 11, fontWeight: 800 },
    silent: true
  });
  chart.setOption({
    animation: false,
    // "Da dove arrivano / dove vanno" al presente faceva credere a soldi già incassati e
    // già usciti: sono previsioni definitive di competenza. Sul telefono le tre scritte
    // non stanno affiancate, e quella centrale ripete il nodo che le sta sotto.
    graphic: compact
      ? [columnTitle(t`ENTRATE PREVISTE`, "left"), columnTitle(t`SPESE AUTORIZZATE`, "right")]
      : [columnTitle(t`ENTRATE PREVISTE`, "left"), columnTitle(t`CONTO DELLO STATO`, "center"), columnTitle(t`SPESE AUTORIZZATE`, "right")],
    tooltip: {
      trigger: "item", confine: true,
      backgroundColor: THEME.greenDark, borderWidth: 0, textStyle: { color: THEME.white, fontSize: 12 },
      formatter: params => {
        const meta = params.data?._meta;
        return meta ? `${escapeLabel(meta.fullLabel ?? meta.label)}: ${formatBillions(meta.value)}` : "";
      }
    },
    series: [{
      type: "sankey",
      left: compact ? 98 : 190, right: compact ? 104 : 200, top: 20, bottom: 10,
      nodeWidth: compact ? 12 : 18,
      nodeGap: compact ? 10 : 16,
      nodeAlign: "justify",
      // Zero iterazioni di layout: i nodi restano nell'ordine dei dati
      // (entrate sopra, "da finanziare" in fondo), come nel sankey originale.
      layoutIterations: 0,
      draggable: false,
      cursor: "pointer",
      emphasis: { focus: "adjacency" },
      data: nodes,
      links
    }]
  }, { notMerge: true });
  // Il diagramma è governabile anche da tastiera: senza questo blocco l'unico modo di
  // aprire una voce era il click del mouse, e tutto il secondo livello della home restava
  // fuori portata per chi naviga con Tab e frecce.
  container._sankeyNodes = nodes.map((node, dataIndex) => ({ meta: node._meta, dataIndex }));
  const focusSankeyNode = position => {
    const list = container._sankeyNodes ?? [];
    if (!list.length) return;
    const index = Math.min(Math.max(position, 0), list.length - 1);
    container._sankeyFocus = index;
    const entry = list[index];
    chart.dispatchAction({ type: "downplay", seriesIndex: 0 });
    chart.dispatchAction({ type: "highlight", seriesIndex: 0, dataIndex: entry.dataIndex });
    container.setAttribute("aria-label", t`${tidyLabel(entry.meta.fullLabel ?? entry.meta.label)}: ${formatBillions(entry.meta.value)}. Frecce per scorrere le voci, Invio per aprire il dettaglio.`);
  };
  if (!container.dataset.sankeyBound) {
    container.dataset.sankeyBound = "1";
    container.tabIndex = 0;
    chart.on("click", params => {
      const meta = params.data?._meta;
      if (!meta?.id) return;
      openAccountDetail(meta.id, meta.childCode ?? null, meta.leafCode ?? null);
    });
    container.addEventListener("keydown", event => {
      const list = container._sankeyNodes ?? [];
      if (!list.length) return;
      const current = container._sankeyFocus ?? 0;
      if (event.key === "ArrowDown" || event.key === "ArrowRight") { event.preventDefault(); focusSankeyNode(current + 1); return; }
      if (event.key === "ArrowUp" || event.key === "ArrowLeft") { event.preventDefault(); focusSankeyNode(current - 1); return; }
      if (event.key === "Home") { event.preventDefault(); focusSankeyNode(0); return; }
      if (event.key === "End") { event.preventDefault(); focusSankeyNode(list.length - 1); return; }
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        const meta = list[Math.min(current, list.length - 1)]?.meta;
        if (meta?.id) openAccountDetail(meta.id, meta.childCode ?? null, meta.leafCode ?? null);
      }
    });
    container.addEventListener("focus", () => focusSankeyNode(container._sankeyFocus ?? 0));
    new ResizeObserver(() => chart.resize()).observe(container);
  }
  if (document.activeElement === container) focusSankeyNode(container._sankeyFocus ?? 0);
  }
  elements.accountEdition.textContent = t`Rendiconto ${selected.year}`;
  elements.sankeyBack.hidden = !state.accountDetail;
  elements.sankeyBack.textContent = state.accountChild ? t`← Torna alle categorie` : t`× Chiudi dettaglio`;
  const realMode = state.valueMode === "real";
  const revaluedNote = realMode ? ` ${t`Importi rivalutati a euro ${state.inflationBaseYear}.`}` : "";
  elements.sankeySummary.textContent = `${t`Nel ${selected.year}, ${formatBillions(values.finalRevenue)} di entrate finali e ${formatBillions(financingGap)} da finanziare coprono ${formatBillions(values.finalSpending)} di spese finali.`}${revaluedNote}`;

  const previousValues = previous?.actual;
  const kpis = [
    { label: t`Entrate previste`, value: values.finalRevenue, previous: previousValues?.finalRevenue },
    { label: t`Spese autorizzate`, value: values.finalSpending, previous: previousValues?.finalSpending },
    // Il saldo non porta percentuale: la base cambia segno e la scheda storica più in basso
    // parlerebbe dello stesso anno con il segno opposto. Qui la differenza si scrive in euro.
    { label: financingGap ? t`Da finanziare` : t`Avanzo`, value: financingGap || surplus, previous: previousValues?.netBalance ?? null, tone: financingGap ? "negative" : "positive", balance: true }
  ];
  elements.accountKpis.innerHTML = kpis.map(item => {
    const change = changePercent(item.value, item.previous);
    const realNote = realMode ? ` · ${t`al netto dell’inflazione`}` : "";
    const comparison = !previous ? t`Primo anno disponibile`
      : item.balance
        ? `${balanceChangeNote(values.netBalance, item.previous, previous.year)}${realNote}`
        : `${t`${formatPercent(change)} rispetto al ${previous.year}`}${realNote}`;
    return `<div class="account-kpi"><small>${item.label}</small><strong class="${item.tone ?? ""}">${escapeHtml(formatBillions(item.value))}</strong><p>${escapeHtml(comparison)}</p></div>`;
  }).join("");
  if (state.accountDetail) renderAccountDetail(state.accountDetail);
}

compactSankeyQuery.addEventListener("change", () => {
  if (elements.accountSankey && state.displaySeries?.length) renderSankey();
});

const accountDetailConfig = {
  taxRevenue: {
    label: t`Entrate tributarie`,
    getValue: values => values.taxRevenue,
    breakdown: "taxRevenue",
    sourceRole: "revenue-detail",
    description: t`Imposte e tasse che finanziano la parte più grande del conto dello Stato.`
  },
  otherRevenue: {
    label: t`Altre entrate`,
    getValue: values => values.nonTaxRevenue + values.assetSaleRevenue,
    breakdown: "otherRevenue",
    sourceRole: "revenue-detail",
    description: t`Entrate non tributarie, recuperi, rimborsi, contributi e proventi del patrimonio pubblico.`
  },
  financingGap: {
    label: t`Da finanziare`,
    getValue: values => Math.max(0, -values.netBalance),
    sourceRole: "actual",
    description: t`È la distanza tra entrate finali e spese finali. Indica quanto del conto non è coperto dalle entrate dell’anno.`
  },
  currentSpending: {
    label: t`Spesa corrente`,
    getValue: values => values.currentSpending,
    breakdown: "currentSpending",
    sourceRole: "spending-detail",
    description: t`La gestione ordinaria dello Stato: stipendi e funzionamento della macchina pubblica, interventi economici e sociali, spese comuni a più amministrazioni e interessi sul debito.`
  },
  capitalSpending: {
    label: t`Spesa in conto capitale`,
    getValue: values => values.capitalSpending,
    breakdown: "capitalSpending",
    sourceRole: "spending-detail",
    description: t`Risorse destinate a investimenti e ad altre operazioni che incidono sul patrimonio pubblico.`
  },
  total: {
    label: t`Conto dello Stato`,
    getValue: values => values.finalSpending,
    sourceRole: "actual",
    description: t`Il totale delle spese finali: spesa corrente più spesa in conto capitale, senza i rimborsi dei prestiti.`
  },
  surplus: {
    label: t`Avanzo`,
    getValue: values => Math.max(0, values.netBalance),
    sourceRole: "actual",
    description: t`La parte delle entrate finali che supera le spese finali nell’anno selezionato.`
  }
};

function compactBreakdown(items, limit = 7) {
  if (items.length <= limit) return items;
  const inferred = items.filter(item => item.inferred);
  const reported = items.filter(item => !item.inferred);
  const visibleCount = Math.max(1, limit - inferred.length - 1);
  const visible = reported.slice(0, visibleCount);
  const remaining = reported.slice(visibleCount);
  return [...visible, {
    code: "other",
    label: remaining.length === 1 ? t`Un’altra voce` : t`Altre ${remaining.length} voci`,
    value: remaining.reduce((total, item) => total + item.value, 0),
    // La riga aggregata è una somma costruita dal portale, non una categoria del
    // rendiconto: chi la disegna deve poterla marcare come tale.
    aggregate: true,
    aggregateCount: remaining.length
  }, ...inferred];
}

function netDeepChildren(row, id, code) {
  const raw = row.deepDetails?.[id]?.[code];
  return raw ? netGroupItems(raw) : [];
}

function resolvedAccountDetail(id) {
  const parent = accountDetailConfig[id];
  if (!parent || state.accountChild?.parentId !== id) return parent;
  const selectedRow = state.displaySeries.find(item => item.year === state.accountYear);
  const child = selectedRow?.details?.[id] && netGroupItems(selectedRow.details[id]).find(item => item.code === state.accountChild.code);
  if (!child) return parent;
  const spending = id.endsWith("Spending");
  const leaf = state.accountLeaf
    ? netDeepChildren(selectedRow, id, state.accountChild.code).find(item => item.code === state.accountLeaf)
    : null;
  if (leaf) return {
    label: leaf.label,
    sourceRole: spending ? "spending-deep" : "revenue-deep",
    description: spending
      ? t`Questa missione fa parte di “${child.label}”. Il grafico mostra solo la sua evoluzione.`
      : t`Questa classificazione fa parte di “${child.label}”. Il grafico mostra solo la sua evoluzione.`,
    getRowValue: row => netDeepChildren(row, id, state.accountChild.code).find(item => item.code === state.accountLeaf)?.value ?? null,
    getBreakdown: () => [],
    getRawBreakdown: () => []
  };
  return {
    label: child.label,
    sourceRole: spending ? "spending-deep" : "revenue-deep",
    description: spending
      ? t`Dentro “${parent.label}”, questa voce è distribuita tra le missioni dello Stato.`
      : t`Dentro “${parent.label}”, questa voce è distribuita nelle classificazioni di entrata più specifiche.`,
    getRowValue: row => (row.details?.[id] ? netGroupItems(row.details[id]) : []).find(item => item.code === state.accountChild.code)?.value ?? null,
    getBreakdown: row => netDeepChildren(row, id, state.accountChild.code),
    // Le righe come le pubblica il MEF, prima del raccordo del portale: servono a dire
    // quale voce pubblicata il netting ha azzerato, invece di farla sparire in silenzio.
    getRawBreakdown: row => row.deepDetails?.[id]?.[state.accountChild.code] ?? []
  };
}

function accountSeriesValue(config, row) {
  const value = config.getRowValue ? config.getRowValue(row) : config.getValue(row.actual);
  return Number.isFinite(value) ? value : null;
}

function renderDetailChart(config) {
  const points = state.displaySeries.map(item => {
    const value = accountSeriesValue(config, item);
    return { year: item.year, value: Number.isFinite(value) ? value : null, flag: null };
  });
  renderEchartsTimeLine(elements.detailChart, points, state.accountYear, {
    formatValue: formatBillions,
    shortFormat: value => t`${axisNumberFormatter.format(value / 1_000_000_000)} mld`,
    zeroBased: false,
    money: true,
    ariaTitle: t`Andamento di ${config.label}`,
    // Senza onSelectYear tutto il blocco tastiera di renderEchartsTimeLine (tabIndex,
    // frecce, Home/End, Maiusc+frecce per il confronto, Esc) resta spento: il grafico
    // sarebbe governabile solo con un puntatore, mentre il gemello storico no.
    onSelectYear: year => {
      if (state.accountYear === year) return;
      state.accountYear = year;
      elements.accountYear.value = String(year);
      renderSankey();
      renderHistory();
    }
  });
}

function renderAccountDetail(id) {
  const config = resolvedAccountDetail(id);
  const row = state.displaySeries.find(item => item.year === state.accountYear);
  if (!config || !row) return;
  const value = accountSeriesValue(config, row);
  const firstRow = state.displaySeries.find(item => Number.isFinite(accountSeriesValue(config, item)));
  if (!firstRow) return;
  const firstValue = accountSeriesValue(config, firstRow);
  const hasValue = Number.isFinite(value);
  const longChange = hasValue ? value - firstValue : null;
  const longChangePercent = hasValue ? changePercent(value, firstValue) : null;
  const items = config.getBreakdown
    ? compactBreakdown(config.getBreakdown(row))
    : config.breakdown ? compactBreakdown(row.details?.[config.breakdown] ?? []) : [];
  // "Da finanziare" mostrava solo entrate e spese finali, cioè due barre quasi uguali:
  // la storia è la differenza, quindi la differenza è una riga con il rosso del sankey.
  const fallbackItems = id === "total" ? [
    { label: t`Spesa corrente`, value: row.actual.currentSpending },
    { label: t`Spesa in conto capitale`, value: row.actual.capitalSpending }
  ] : id === "financingGap" ? [
    { label: t`Spese finali`, value: row.actual.finalSpending },
    { label: t`Entrate finali`, value: row.actual.finalRevenue },
    { label: t`Da finanziare`, value: Math.max(0, -row.actual.netBalance), uncovered: true }
  ] : [];
  const fallbackTitle = id === "total" ? t`Com’è divisa la spesa` : id === "financingGap" ? t`Spese autorizzate, entrate previste e differenza` : t`Il confronto`;
  const breakdownItems = items.length ? items : fallbackItems;
  const maximum = Math.max(...breakdownItems.map(item => Math.abs(item.value)), 1);
  const source = state.accounts.source.datasets.find(item => item.role === config.sourceRole);
  // Il netting azzera una riga pubblicata dal MEF quando lo stesso importo compare in due
  // file: senza questa nota la riga sparirebbe dall'elenco senza che nulla lo dica.
  const rawBreakdown = config.getRawBreakdown ? config.getRawBreakdown(row) : [];
  const rawTotals = new Map();
  for (const raw of rawBreakdown) {
    if (raw.inferred) continue;
    const key = `${raw.code}:${raw.label}`;
    rawTotals.set(key, { label: raw.label, value: (rawTotals.get(key)?.value ?? 0) + raw.value });
  }
  const keptKeys = new Set((config.getBreakdown ? config.getBreakdown(row) : []).map(item => `${item.code}:${item.label}`));
  const nettedAway = [...rawTotals.entries()].filter(([key, entry]) => entry.value > 1 && !keptKeys.has(key)).map(([, entry]) => entry);
  // Una sola sotto-voce che vale l'intero titolo non è un grafico: è lo stesso numero,
  // disegnato come barra piena, con quasi lo stesso nome.
  const singleRow = items.length === 1 && hasValue && Math.abs(items[0].value - value) <= Math.max(1_000_000, Math.abs(value) * 1e-6);

  const realSuffix = state.valueMode === "real" ? ` · ${t`rivalutato a oggi`}` : "";
  elements.detailCopy.innerHTML = `
    <p class="detail-kicker">${t`${row.year} · rendiconto`}</p>
    <h3>${escapeLabel(config.label)}</h3>
    <strong>${hasValue ? escapeHtml(formatBillions(value)) : t`Dato non disponibile`}</strong>
    <p>${escapeLabel(config.description)}</p>
    <div class="detail-change"><span>${t`Dal ${firstRow.year} al ${row.year}`}${realSuffix}</span><b>${hasValue ? `${escapeHtml(formatBillions(longChange, { signed: true }))} · ${escapeHtml(formatPercent(longChangePercent))}` : t`Nessun dato per il ${row.year}`}</b></div>
    ${source ? `<a href="${escapeHtml(source.apiUrl)}" target="_blank" rel="noreferrer">${t`Apri i dati MEF`} ↗</a>` : ""}
    ${/debito/i.test(config.label) ? `<p class="detail-next"><a href="${localHref("/debito-pubblico")}">${t`Questo è il costo di un anno solo. Quanto debito abbiamo in tutto?`} →</a></p>` : ""}
  `;
  elements.detailClose.textContent = state.accountChild ? "←" : "×";
  elements.detailClose.setAttribute("aria-label", state.accountChild ? t`Torna al livello precedente` : t`Chiudi approfondimento`);
  renderDetailChart(config);
  elements.detailChartSummary.textContent = hasValue
    ? `${config.label}: ${t`${formatBillions(firstValue)} nel ${firstRow.year} e ${formatBillions(value)} nel ${row.year}, una variazione di ${formatBillions(longChange, { signed: true })}.`}`
    : `${config.label}: ${t`serie disponibile dal ${firstRow.year}; dato non disponibile per il ${row.year}.`}`;
  // La nota di confine vale su tutte le viste, anche su "Da finanziare" e "Conto dello
  // Stato" dove non c'è un ripartito: sono proprio le due voci che si leggono come soldi
  // spesi e soldi mancati davvero, quindi la nota lì serve di più, non di meno.
  const aggregate = breakdownItems.find(item => item.aggregate);
  const boundaryNote = [
    t`Sono gli importi definitivi autorizzati per l’anno, non i pagamenti effettivamente usciti.`,
    items.length && !singleRow ? t`Le quote sono calcolate dal portale sul totale della voce aperta.` : "",
    aggregate ? t`“${aggregate.label}” è una somma che facciamo noi: ${countLabel(aggregate.aggregateCount, t`riga minore accorpata`, t`righe minori accorpate`)}, non una categoria del rendiconto.` : "",
    breakdownItems.some(item => item.inferred) ? t`La riga “raccordo” la aggiungiamo noi per far quadrare il totale: non è pubblicata così dal MEF.` : "",
    nettedAway.length ? t`Abbiamo tolto ${nettedAway.map(entry => `“${escapeLabel(entry.label)}” (${formatBillions(entry.value)})`).join(", ")}: il MEF pubblica lo stesso importo in due file diversi. È un calcolo del portale, nel rendiconto quella riga c’è.` : ""
  ].filter(Boolean).join(" ");
  elements.detailBreakdown.innerHTML = breakdownItems.length ? `
    <h4>${items.length ? t`Dentro i ${formatBillions(value)}` : escapeHtml(fallbackTitle)}</h4>
    ${singleRow
      ? `<p class="detail-single">${t`Questa voce non è scomposta oltre nel rendiconto: l’unica riga pubblicata è “${escapeLabel(items[0].label)}” e vale l’intero importo.`}</p>`
      : `<ul>${breakdownItems.map(item => {
        const share = items.length ? shareOf(Math.abs(item.value), Math.abs(value)) : null;
        const shareText = share === null ? "" : ` · ${decimalFormatter.format(share)}%`;
        const chip = item.inferred ? ` <em>${t`raccordo`}</em>` : item.aggregate ? ` <em class="sum">${t`somma`}</em>` : "";
        const barClass = item.aggregate ? " class=\"aggregate\"" : item.uncovered ? " class=\"uncovered\"" : "";
        return `<li><div><span>${escapeLabel(item.label)}${chip}</span><b>${escapeHtml(formatBillions(item.value))}${escapeHtml(shareText)}</b></div><i${barClass}><span style="width:${Math.max(2, (Math.abs(item.value) / maximum) * 100)}%"></span></i></li>`;
      }).join("")}</ul>`}
    <p>${boundaryNote}</p>
  ` : "";
  elements.sankeyDetail.hidden = false;
}

function openAccountDetail(id, childCode = null, leafCode = null) {
  if (childCode) {
    state.accountChild = { parentId: id, code: childCode };
    state.accountLeaf = leafCode;
  } else if (state.accountDetail !== id) {
    state.accountChild = null;
    state.accountLeaf = null;
  }
  state.accountDetail = id;
  renderSankey();
  const url = new URL(window.location.href);
  url.searchParams.set("detail", id);
  if (state.accountChild) url.searchParams.set("child", state.accountChild.code);
  else url.searchParams.delete("child");
  if (state.accountLeaf) url.searchParams.set("leaf", state.accountLeaf);
  else url.searchParams.delete("leaf");
  window.history.replaceState(null, "", url);
  // Niente scroll automatico verso il dettaglio: la vista resta sul sankey,
  // il pannello che si apre subito sotto si nota da solo.
}

function closeAccountDetail() {
  const url = new URL(window.location.href);
  if (state.accountChild) {
    state.accountChild = null;
    state.accountLeaf = null;
    url.searchParams.delete("child");
    url.searchParams.delete("leaf");
    window.history.replaceState(null, "", url);
    renderSankey();
    return;
  }
  state.accountDetail = null;
  elements.sankeyDetail.hidden = true;
  renderSankey();
  url.searchParams.delete("detail");
  window.history.replaceState(null, "", url);
}

function renderHistory() {
  const measure = state.accounts.measures.find(item => item.id === state.historyMeasure);
  const series = state.displaySeries;
  if (!measure || !series.length) return;
  const points = series.map(item => ({ year: item.year, value: item.actual[measure.id], flag: null }));
  renderEchartsTimeLine(elements.historyChart, points, state.accountYear, {
    formatValue: formatBillions,
    shortFormat: value => t`${axisNumberFormatter.format(value / 1_000_000_000)} mld`,
    zeroBased: false,
    dark: true,
    money: true,
    ariaTitle: `${localized(measure.label)}: ${t`andamento dal ${series[0].year} al ${series.at(-1).year}`}`,
    onSelectYear: year => {
      state.accountYear = year;
      elements.accountYear.value = String(year);
      renderSankey();
      renderHistory();
    }
  });
  const realSeriesNote = state.valueMode === "real" ? ` ${t`Serie in euro ${state.inflationBaseYear}, corretta per l’inflazione.`}` : "";
  // Un verbo che vale sia col dito sia col mouse, e il gesto del confronto dichiarato:
  // il trascinamento è già attivo su questo grafico ma nessuna scritta lo diceva.
  elements.historyExplanation.textContent = `${localized(measure.description)} ${t`Scegli un anno sul grafico, oppure trascina da un anno all’altro per confrontarli.`}${realSeriesNote}`;
  elements.historySummary.textContent = `${localized(measure.label)}: ${t`${formatBillions(series[0].actual[measure.id])} nel ${series[0].year} e ${formatBillions(series.at(-1).actual[measure.id])} nel ${series.at(-1).year}.`}`;

  const selectedIndex = series.findIndex(item => item.year === state.accountYear);
  const row = series[selectedIndex];
  const previous = series[selectedIndex - 1];
  const budget = row.budget?.[measure.id];
  const yearDelta = previous ? row.actual[measure.id] - previous.actual[measure.id] : null;
  const budgetDelta = Number.isFinite(budget) ? row.actual[measure.id] - budget : null;
  const previousYearLabel = previous?.year ?? t`n.d.`;
  const yearDeltaText = yearDelta === null ? t`n.d.` : escapeHtml(formatBillions(yearDelta, { signed: true }));
  // Saldo netto, saldo primario e risparmio pubblico attraversano lo zero: la percentuale
  // sarebbe calcolata su una base che cambia segno, quindi si scrive la direzione a parole.
  const isBalance = BALANCE_MEASURES.has(measure.id);
  const yearCompareNote = !previous ? t`nessun confronto`
    : isBalance ? balanceDirectionNote(row.actual[measure.id], previous.actual[measure.id])
    : formatPercent(changePercent(row.actual[measure.id], previous.actual[measure.id]));
  // Sotto i 50 milioni la differenza con la legge di bilancio sparisce nell'arrotondamento
  // ai decimi di miliardo: stampare "+0,0 mld €" sembra un dato non caricato.
  const budgetTiny = budgetDelta !== null && Math.abs(budgetDelta) < 50_000_000;
  const budgetDeltaText = budgetDelta === null ? t`n.d.` : budgetTiny ? t`nessuna differenza` : escapeHtml(formatBillions(budgetDelta, { signed: true }));
  const budgetNote = budgetDelta === null ? t`dato non disponibile`
    : budgetTiny ? t`scarto di ${formatCompactMoney(Math.abs(budgetDelta))}, sotto la soglia di 50 milioni che usiamo noi`
    : t`previsione definitiva meno legge di bilancio`;
  const publishedNote = state.valueMode === "real" ? t`rendiconto MEF · in euro ${state.inflationBaseYear}` : t`rendiconto MEF, competenza`;
  elements.historyComparison.innerHTML = `
    <div><span>${t`${row.year}, previsione definitiva`}</span><b>${escapeHtml(formatBillions(row.actual[measure.id]))}</b><small>${publishedNote}</small></div>
    <div><span>${t`Rispetto al ${previousYearLabel}`}</span><b>${yearDeltaText}</b><small>${yearCompareNote}</small></div>
    <div><span>${t`Rispetto alla legge`}</span><b>${budgetDeltaText}</b><small>${budgetNote}</small></div>
    <p class="history-comparison-note">${t`I due confronti sono calcoli del portale sulle cifre del rendiconto: differenza con l’anno prima e con la legge di bilancio.`}</p>
  `;
}

const driverMeasureConfig = {
  finalSpending: {
    label: t`Spese finali`,
    parts(row) {
      return ["currentSpending", "capitalSpending"].flatMap(group => (row.details?.[group] ?? []).map(item => ({
        key: `${group}:${item.code}`,
        label: item.label,
        value: item.value
      })));
    }
  },
  finalRevenue: {
    label: t`Entrate finali`,
    parts(row) {
      return [
        ...(row.details?.taxRevenue ?? []).map(item => ({ key: `tax:${item.code}`, label: item.label, value: item.value })),
        {
          key: "other-revenue",
          label: t`Entrate extra-tributarie e patrimoniali`,
          value: row.actual.nonTaxRevenue + row.actual.assetSaleRevenue
        }
      ];
    }
  }
};

function driverChanges(row, previous, measureId) {
  const config = driverMeasureConfig[measureId];
  const current = new Map(config.parts(row).map(item => [item.key, item]));
  const prior = new Map(config.parts(previous).map(item => [item.key, item]));
  return [...new Set([...current.keys(), ...prior.keys()])].map(key => {
    const currentItem = current.get(key);
    const previousItem = prior.get(key);
    const currentValue = currentItem?.value ?? 0;
    const previousValue = previousItem?.value ?? 0;
    return {
      key,
      label: currentItem?.label ?? previousItem?.label ?? key,
      currentValue,
      previousValue,
      delta: currentValue - previousValue
    };
  }).sort((left, right) => Math.abs(right.delta) - Math.abs(left.delta));
}

// "Dove finiscono le mie tasse": stima IRPEF con gli scaglioni in vigore dal 2026 e scontrino che
// ripartisce l'importo sulle missioni di spesa del rendiconto. La stima è dichiarata
// tale nel testo a fianco; la ripartizione è un esercizio illustrativo, perché
// l'IRPEF finanzia il bilancio insieme a tutte le altre entrate.
const IRPEF_BRACKETS = [
  { upTo: 28_000, rate: 0.23 },
  { upTo: 50_000, rate: 0.33 },
  { upTo: Infinity, rate: 0.43 }
];

function estimateIrpef(income) {
  let remaining = Math.max(0, income);
  let previousCap = 0;
  let tax = 0;
  for (const bracket of IRPEF_BRACKETS) {
    const slice = Math.min(remaining, bracket.upTo - previousCap);
    if (slice <= 0) break;
    tax += slice * bracket.rate;
    remaining -= slice;
    previousCap = bracket.upTo;
  }
  return tax;
}

function stateMissions(row) {
  const missions = new Map();
  for (const group of ["currentSpending", "capitalSpending"]) {
    for (const items of Object.values(row.deepDetails?.[group] ?? {})) {
      for (const item of items) {
        const key = `${item.code}|${item.label}`;
        missions.set(key, (missions.get(key) ?? 0) + item.value);
      }
    }
  }
  return [...missions.entries()]
    .map(([key, value]) => ({ code: key.split("|")[0], label: key.split("|")[1], value }))
    .filter(item => item.value > 0)
    .sort((a, b) => b.value - a.value);
}

// I nomi ufficiali delle missioni sono scritti per la contabilità pubblica
// ("Relazioni finanziarie con le autonomie territoriali"), non per chi legge lo
// scontrino. Qui ognuna ha un nome in italiano corrente; il nome ufficiale resta
// visibile quando si apre la voce, così la riga del rendiconto è sempre ritrovabile.
const MISSION_LABELS = {
  "001": t`Presidenza, Parlamento e organi dello Stato`,
  "002": t`Prefetture e uffici dello Stato sul territorio`,
  "003": t`Soldi a Regioni e Comuni (dentro c’è la sanità)`,
  "004": t`Unione europea, ambasciate e cooperazione`,
  "005": t`Difesa e Forze armate`,
  "006": t`Giustizia: tribunali e carceri`,
  "007": t`Polizia e Carabinieri`,
  "008": t`Vigili del fuoco e Protezione civile`,
  "009": t`Agricoltura e pesca`,
  "010": t`Energia`,
  "011": t`Incentivi e sostegni alle imprese`,
  "012": t`Regole e vigilanza sui mercati`,
  "013": t`Treni, autobus e strade`,
  "014": t`Opere pubbliche e infrastrutture`,
  "015": t`Poste, editoria e banda larga`,
  "016": t`Export e imprese italiane all’estero`,
  "017": t`Ricerca e innovazione`,
  "018": t`Ambiente e difesa del territorio`,
  "019": t`Casa e riqualificazione delle città`,
  "020": t`Sanità gestita direttamente dallo Stato`,
  "021": t`Cultura, musei e spettacolo`,
  "022": t`Scuola`,
  "023": t`Università e diritto allo studio`,
  "024": t`Assegno unico, povertà e disabilità`,
  "025": t`Pensioni: i trasferimenti dello Stato all’INPS`,
  "026": t`Lavoro: cassa integrazione e disoccupazione`,
  "027": t`Immigrazione e accoglienza`,
  "028": t`Fondi per il Sud e le aree in ritardo`,
  "029": t`Fisco, rimborsi d’imposta e macchina finanziaria`,
  "030": t`Giovani e sport`,
  "031": t`Turismo`,
  "032": t`Funzionamento dei ministeri`,
  "033": t`Fondi ancora da assegnare`,
  "034": t`Interessi sul debito pubblico`
};

// Esempi concreti per ogni missione di spesa: linguaggio quotidiano, dichiaratamente
// indicativi (le missioni contengono centinaia di capitoli). Le chiavi sono i codici
// missione del rendiconto.
const MISSION_EXAMPLES = {
  "001": t`Il funzionamento delle istituzioni: Parlamento, Presidenza della Repubblica, Corte costituzionale, Presidenza del Consiglio.`,
  "002": t`La presenza dello Stato sul territorio: prefetture e uffici territoriali del Governo.`,
  "003": t`I soldi che lo Stato gira a Regioni e Comuni. Qui dentro c’è soprattutto il finanziamento della sanità regionale (ospedali, medici di famiglia, farmaci), più i fondi per i servizi dei Comuni.`,
  "004": t`Il contributo dell’Italia al bilancio dell’Unione europea, le ambasciate e i consolati, la cooperazione allo sviluppo.`,
  "005": t`Gli stipendi dei militari, i mezzi e le missioni delle Forze armate.`,
  "006": t`Tribunali e processi: stipendi di giudici e personale, funzionamento delle carceri.`,
  "007": t`Polizia e Carabinieri: stipendi, volanti, commissariati, sicurezza nelle città.`,
  "008": t`Vigili del fuoco e Protezione civile: soccorsi, emergenze, terremoti e alluvioni.`,
  "009": t`Sostegni all’agricoltura e alla pesca, controlli sulla qualità del cibo.`,
  "010": t`Politiche per l’energia: sicurezza degli approvvigionamenti e transizione energetica.`,
  "011": t`Incentivi alle imprese: crediti d’imposta, fondi di garanzia per i prestiti, sostegni a settori in crisi o strategici.`,
  "012": t`La regolazione dei mercati: tutela dei consumatori e vigilanza sulla concorrenza.`,
  "013": t`Treni, autobus e strade: i contratti con le ferrovie, il fondo per il trasporto pubblico locale, la sicurezza stradale.`,
  "014": t`Opere pubbliche: cantieri di strade, dighe, edilizia pubblica e caserme.`,
  "015": t`Poste e comunicazioni: contributi all’editoria, banda larga, servizi postali.`,
  "016": t`Il sostegno alle esportazioni e alle imprese italiane all’estero.`,
  "017": t`La ricerca: enti come il CNR, progetti scientifici e tecnologici.`,
  "018": t`L’ambiente: parchi nazionali, difesa del suolo, lotta al dissesto idrogeologico.`,
  "019": t`Le politiche per la casa e la riqualificazione delle città.`,
  "020": t`La quota di sanità gestita direttamente dallo Stato: è piccola perché quasi tutta la sanità passa dai trasferimenti alle Regioni (la voce “Soldi a Regioni e Comuni”).`,
  "021": t`Musei, siti archeologici, biblioteche, cinema e spettacolo dal vivo.`,
  "022": t`La scuola: gli stipendi di maestri e professori, il funzionamento degli istituti, il sostegno agli alunni con disabilità.`,
  "023": t`L’università: il fondo di finanziamento degli atenei, le borse di studio, il diritto allo studio.`,
  "024": t`I sostegni alle persone: assegno unico per i figli, misure contro la povertà come l’assegno di inclusione, sostegni per la disabilità e la non autosufficienza.`,
  "025": t`I trasferimenti dello Stato all’INPS: coprono la parte di pensioni e assegni sociali che i contributi dei lavoratori non bastano a pagare.`,
  "026": t`Il lavoro: cassa integrazione e NASpI (la disoccupazione), incentivi alle assunzioni, formazione.`,
  "027": t`L’accoglienza dei migranti e la gestione delle domande di asilo.`,
  "028": t`I fondi per ridurre il divario tra Nord e Sud: coesione territoriale e investimenti nelle aree in ritardo.`,
  "029": t`La macchina fiscale e finanziaria dello Stato: Agenzia delle Entrate e riscossione, rimborsi d’imposta ai contribuenti, gestione delle partecipazioni pubbliche.`,
  "030": t`Politiche per i giovani e per lo sport: impianti sportivi, servizio civile.`,
  "031": t`La promozione del turismo.`,
  "032": t`Il funzionamento quotidiano dei ministeri: personale amministrativo, sedi, acquisti.`,
  "033": t`Accantonamenti ancora da distribuire: per esempio i fondi messi da parte per i rinnovi dei contratti pubblici, in attesa di essere assegnati ai ministeri.`,
  "034": t`Gli interessi pagati a chi ha prestato soldi allo Stato comprando BTP, BOT e altri titoli.`,
  others: t`Le voci più piccole del bilancio messe insieme. Dentro ci sono anche polizia e carabinieri, tribunali e università, che da sole non entrano nelle prime dodici righe. Le maggiori sono elencate sotto con il loro importo.`
};

const euroFormatter = new Intl.NumberFormat(LOCALE_TAG, { style: "currency", currency: "EUR", maximumFractionDigits: 0 });

// Sottovoci di una missione: quanto passa da ciascuna categoria economica del
// rendiconto (interventi, funzionamento, investimenti…). Dati BDAP, non stime.
function missionBreakdown(row, missionCode) {
  const parts = new Map();
  for (const group of ["currentSpending", "capitalSpending"]) {
    for (const [detailCode, items] of Object.entries(row.deepDetails?.[group] ?? {})) {
      const value = items.filter(item => item.code === missionCode).reduce((sum, item) => sum + item.value, 0);
      if (value <= 0) continue;
      const label = (row.details?.[group] ?? []).find(item => item.code === detailCode)?.label ?? detailCode;
      parts.set(label, (parts.get(label) ?? 0) + value);
    }
  }
  return [...parts.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
}

function renderTaxReceipt() {
  if (!elements.taxReceipt || !state.accounts) return;
  const row = state.accounts.series.at(-1);
  const missions = stateMissions(row);
  const total = missions.reduce((sum, item) => sum + item.value, 0);
  if (!missions.length || total <= 0) return;
  const income = Math.max(0, Number(elements.taxIncome.value) || 0);
  if (elements.taxAmount.dataset.manual !== "1") elements.taxAmount.value = String(Math.round(estimateIrpef(income)));
  const amount = Math.max(0, Number(elements.taxAmount.value) || 0);
  // Come nel sito che ha ispirato la pagina: lo Stato spende più di quanto incassa,
  // quindi la spesa fatta "a tuo nome" è la tua IRPEF più una parte presa in prestito,
  // nella stessa proporzione del rendiconto (spese finali / entrate finali).
  const spendRatio = row.actual.finalRevenue > 0 ? row.actual.finalSpending / row.actual.finalRevenue : 1;
  const spendShare = amount * spendRatio;
  const borrowed = Math.max(0, spendShare - amount);
  const shown = missions.slice(0, 12);
  const rest = missions.slice(12);
  const lines = [
    ...shown,
    ...(rest.length ? [{ code: "others", label: t`Tutte le altre voci (${rest.length})`, value: rest.reduce((sum, item) => sum + item.value, 0) }] : [])
  ];
  // Fondo scala della barra: il valore più alto dell'elenco, non il 100%. Con il 100%
  // la voce maggiore (16%) riempiva un sesto della riga e le ultime erano monconi da
  // pochi pixel, cioè la forma appiattiva proprio le differenze che deve mostrare.
  // È la stessa scelta di mountCategoryBars, dove l'asse si adatta al massimo.
  const maxValue = Math.max(...lines.map(item => item.value));
  const monthly = amount / 12;
  // Quando l'importo è scritto a mano, la nota non può continuare a chiamarlo "la nostra
  // stima": è un numero dell'utente, e il portale non spaccia per proprio un dato altrui.
  elements.taxNote.textContent = income <= 0
    ? t`Scrivi un reddito, oppure direttamente l’IRPEF che paghi.`
    : elements.taxAmount.dataset.manual === "1"
      ? t`Stai usando ${euroFormatter.format(amount)} l’anno, l’importo scritto da te. La nostra stima a scaglioni sarebbe ${euroFormatter.format(Math.round(estimateIrpef(income)))}.`
      : t`Stima a scaglioni: ${euroFormatter.format(amount)} l’anno, circa ${euroFormatter.format(monthly)} al mese. Se conosci la tua IRPEF, correggila nel campo qui sopra.`;
  // Con l'IRPEF a zero (campo svuotato per scrivere il proprio importo) l'elenco
  // diventerebbe tredici righe da 0 €, con le loro percentuali, mentre il resto della
  // pagina sparisce: una frase sola dentro la stessa card è più onesta e non fa
  // sgonfiare la pagina sotto le dita.
  elements.taxReceipt.innerHTML = amount <= 0 ? `
    <p class="tax-receipt-empty">${t`Scrivi il tuo reddito e lo scontrino si compila da solo.`}</p>
  ` : `
    <header>
      <p>${t`La spesa pubblica fatta a tuo nome · calcolo del portale sul rendiconto ${row.year}`}</p>
      <b>${euroFormatter.format(spendShare)}</b>
      <small>${borrowed > 0
        ? t`la tua IRPEF (${euroFormatter.format(amount)}) più ${euroFormatter.format(borrowed)} presi in prestito: il bilancio autorizzava ${formatBillions(row.actual.finalSpending)} di spese a fronte di ${formatBillions(row.actual.finalRevenue)} di entrate previste`
        : t`la tua IRPEF, divisa come la spesa dello Stato`} · ${t`tocca una voce per capire che cosa contiene`}</small>
    </header>
    <ul>${lines.map(item => {
      const share = item.value / total;
      const open = state.taxFocus === item.code;
      return `<li class="${open ? "open" : ""}">
        <button type="button" data-mission="${escapeHtml(item.code)}" aria-expanded="${open}">
          <span>${escapeLabel(MISSION_LABELS[item.code] ?? item.label)}</span>
          <b>${euroFormatter.format(spendShare * share)}</b>
          <small>${decimalFormatter.format(share * 100)}%</small>
          <span class="tax-line-bar" aria-hidden="true"><i style="width:${(item.value / maxValue * 100).toFixed(2)}%"></i></span>
        </button>
        ${open ? (() => {
          // Per il gruppo "tutte le altre voci" le sottovoci sono le missioni escluse
          // dalle prime dodici: senza, la quarta riga per importo restava l'unica muta,
          // e polizia, giustizia e università sparivano dalla pagina.
          const parts = item.code === "others"
            ? rest.map(mission => ({ label: MISSION_LABELS[mission.code] ?? mission.label, value: mission.value }))
            : missionBreakdown(row, item.code);
          const subList = parts.length > 1 ? `<p class="tax-line-sub-title">${item.code === "others" ? t`Le maggiori di queste voci:` : t`Com’è composta nel rendiconto:`}</p><ul class="tax-line-sub">${parts.slice(0, 5).map(part => `<li><span>${escapeLabel(part.label)}</span><b>${euroFormatter.format(spendShare * part.value / total)}</b></li>`).join("")}</ul>` : "";
          // Il nome che il rendiconto usa davvero: senza, la riga riscritta in italiano
          // corrente non sarebbe più ritrovabile nella fonte.
          const official = MISSION_LABELS[item.code] ? `<p class="tax-line-official">${t`Nel rendiconto: “${escapeLabel(item.label)}”`}</p>` : "";
          return `<div class="tax-line-detail"><p>${escapeHtml(MISSION_EXAMPLES[item.code] ?? t`Una delle voci più specifiche del bilancio: la trovi per esteso nel rendiconto, dal catalogo dei dati.`)}</p>${official}${subList}</div>`;
        })() : ""}
      </li>`;
    }).join("")}</ul>
  `;
  // Area viva ridotta al solo totale: prima l'annuncio copriva tutto lo scontrino e a
  // ogni cifra digitata il lettore di schermo rileggeva titolo, totale e tredici voci.
  if (elements.taxLive) {
    elements.taxLive.textContent = amount > 0
      ? t`Spesa pubblica fatta a tuo nome: ${euroFormatter.format(spendShare)} l’anno.`
      : t`Scrivi il tuo reddito e lo scontrino si compila da solo.`;
  }
  if (elements.taxFacts) {
    // Equivalenze concrete calcolate solo dai dati del rendiconto già caricati.
    const secondsPerYear = 365 * 24 * 3600;
    // Gli interessi vengono presi dalla missione "Debito pubblico", la stessa riga che
    // compare nello scontrino: usare qui l'aggregato "Spese per interessi" darebbe due
    // numeri diversi per la stessa cosa nella stessa pagina.
    const interest = missions.find(item => item.code === "034")?.value ?? row.actual.interestSpending;
    const spendPerSecond = row.actual.finalSpending / secondsPerYear;
    const userInterest = spendShare * (interest / total);
    const burnSeconds = spendShare / spendPerSecond;
    // Sotto il decimo di secondo decimalFormatter stampa "0,0" e il titolo dichiarerebbe
    // zero, proprio sui redditi bassi. Lì si dice la soglia, non lo zero.
    const burnLabel = burnSeconds >= 0.1
      ? t`${decimalFormatter.format(burnSeconds)} secondi`
      : t`meno di un decimo di secondo`;
    // La missione 020 "Tutela della salute" entra nello scontrino solo se sta nelle prime
    // dodici: nel rendiconto 2025 è la venticinquesima su trentaquattro e finisce dentro
    // "Tutte le altre voci". Citarla come riga visibile manderebbe il lettore a cercare
    // qualcosa che nell'elenco non c'è.
    const healthShare = (missions.find(item => item.code === "020")?.value ?? 0) / total * 100;
    const healthShown = shown.some(item => item.code === "020");
    elements.taxFacts.innerHTML = amount > 0 ? `
      <p class="eyebrow"><span></span> ${t`Lo sapevi?`}</p>
      <div class="tax-facts-grid">
        <article>
          <span>${t`Interessi sul debito`}</span>
          <h4>${t`${escapeHtml(euroFormatter.format(userInterest))} non comprano niente`}</h4>
          <p>${t`Lo Stato paga ${escapeHtml(formatBillions(interest))} l’anno di interessi sul debito: circa ${escapeHtml(numberFormatter.format(Math.round(interest / secondsPerYear)))} € al secondo. Questa parte della tua quota non paga strade, scuole o stipendi: salda i prestiti già fatti.`} <a href="${localHref("/debito-pubblico")}">${t`Quanto debito abbiamo in tutto, e chi lo possiede`} →</a></p>
        </article>
        <article>
          <span>${t`Velocità della spesa`}</span>
          <h4>${t`Il tuo versamento dura ${escapeHtml(burnLabel)}`}</h4>
          <p>${t`Lo Stato spende circa ${escapeHtml(numberFormatter.format(Math.round(spendPerSecond)))} € al secondo: l’intera spesa fatta a tuo nome (${escapeHtml(euroFormatter.format(spendShare))}) si esaurisce in ${escapeHtml(burnLabel)}.`}</p>
        </article>
        <article>
          <span>${t`Giorno per giorno`}</span>
          <h4>${t`${escapeHtml(euroFormatter.format(spendShare / 365))} al giorno`}</h4>
          <p>${t`Spalmata sull’anno, la spesa pubblica a tuo nome vale ${escapeHtml(euroFormatter.format(spendShare / 365))} al giorno, circa ${escapeHtml(euroFormatter.format(spendShare / 12))} al mese.`}</p>
        </article>
        <article>
          <span>${t`Dov’è la sanità?`}</span>
          <h4>${t`La sanità non ha una riga sua`}</h4>
          <p>${healthShown
            ? t`Ospedali, medici di famiglia e farmaci non compaiono come voce a sé: lo Stato finanzia la sanità girando i soldi alle Regioni, quindi stanno quasi tutti nella voce “Soldi a Regioni e Comuni”. La riga “Sanità gestita direttamente dallo Stato” vale lo ${escapeHtml(decimalFormatter.format(healthShare))}% per questo, non perché la sanità costi poco.`
            : t`Ospedali, medici di famiglia e farmaci non compaiono come voce a sé: lo Stato finanzia la sanità girando i soldi alle Regioni, quindi stanno quasi tutti nella voce “Soldi a Regioni e Comuni”. La sanità gestita direttamente dallo Stato vale lo ${escapeHtml(decimalFormatter.format(healthShare))}% e nell’elenco è dentro “Tutte le altre voci”: è piccola per questo, non perché la sanità costi poco.`}</p>
        </article>
      </div>` : "";
  }
  // Fonte e metodo come nella pagina Redditi: la fonte dichiarata in grassetto, la data di
  // acquisizione, i collegamenti al CSV originale e al JSON della pagina. Prima erano dodici
  // righe di grigio senza un solo link per risalire ai dati.
  const spendingDataset = state.accounts.source.datasets.find(item => item.role === "spending-deep");
  elements.taxBoundary.innerHTML = `
    <p>${t`<b>Come leggerlo.</b> La stima dell’IRPEF usa i tre scaglioni in vigore dal 2026 (23% fino a 28.000 €, 33% fino a 50.000 €, 43% oltre), senza detrazioni, addizionali o bonus: la tua imposta reale può essere diversa.`}</p>
    <p>${t`Il “reddito medio” del pulsante è il reddito complessivo medio dichiarato ai fini IRPEF: 25.820 €, statistiche del MEF sulle dichiarazioni 2025 (redditi 2024).`}</p>
    <p>${t`Lo scontrino divide la spesa fatta a tuo nome (la tua IRPEF più la parte presa in prestito) nelle proporzioni del rendiconto ${row.year}: le proporzioni sono del MEF, la divisione è un calcolo del portale. È un esercizio illustrativo, perché l’IRPEF finanzia il bilancio insieme a tutte le altre entrate. I nomi delle voci sono riscritti in italiano corrente: quello ufficiale del rendiconto compare quando apri la riga.`}</p>
    <div class="tax-sources" id="tax-fonti">
      <strong>${t`MEF · Rendiconto generale dello Stato ${row.year}`}</strong>
      <p>${t`BDAP · Ragioneria Generale dello Stato · dati acquisiti il ${formatDate(state.accounts.source.retrievedAt)}.`}</p>
      ${spendingDataset ? `<a href="${escapeHtml(spendingDataset.resourceUrl)}">${t`Spese per missione: CSV originale`} ↗</a>` : ""}
      <a href="/data/state-account.json" download>${t`Scarica i dati della pagina (JSON)`} ↓</a>
    </div>`;
  if (elements.taxContrib) {
    // I contributi previdenziali non passano dal bilancio dello Stato ripartito qui
    // sopra: vanno al sistema pensionistico. Tre carte separate rendono visibile
    // il doppio binario, che a parole restava confuso.
    const workerShare = income * 0.0919;
    const employerShare = income * 0.2381;
    elements.taxContrib.innerHTML = income > 0 ? `
      <p class="eyebrow"><span></span> ${t`E la pensione?`}</p>
      <h3>${t`Dal tuo lavoro escono due prelievi diversi.`}</h3>
      <p class="tax-contrib-intro">${t`Lo scontrino di questa pagina riguarda solo l’IRPEF. I contributi previdenziali sono un’altra cosa: non vanno allo Stato ma all’INPS, e pagano le pensioni di chi è in pensione oggi, costruendo intanto il tuo diritto alla pensione di domani.`}</p>
      <div class="tax-contrib-cards">
        <div>
          <span>IRPEF</span>
          <b>${escapeHtml(euroFormatter.format(amount))}</b>
          <p>${t`va allo Stato e finanzia le voci dello scontrino.`}</p>
        </div>
        <div>
          <span>${t`Contributi · tua quota (9,19%)`}</span>
          <b>${escapeHtml(euroFormatter.format(workerShare))}</b>
          <p>${t`trattenuti in busta paga e versati all’INPS a tuo nome.`}</p>
        </div>
        <div>
          <span>${t`Contributi · quota del datore (23,81%)`}</span>
          <b>${escapeHtml(euroFormatter.format(employerShare))}</b>
          <p>${t`li versa il datore di lavoro all’INPS, in aggiunta al tuo lordo.`}</p>
        </div>
      </div>
      ${employerShare > amount ? `<p class="tax-contrib-punch">${t`Messi uno accanto all’altro: il tuo datore di lavoro versa per la tua pensione ${escapeHtml(euroFormatter.format(employerShare))} l’anno, più dei ${escapeHtml(euroFormatter.format(amount))} che tu paghi di IRPEF. È un costo del tuo lavoro che in busta paga non vedi.`}</p>` : ""}
      <p class="tax-contrib-note">${t`Stima per il lavoro dipendente su ${escapeHtml(euroFormatter.format(income))} di reddito; artigiani, commercianti e autonomi hanno aliquote diverse.`} <a href="${localHref("/pensioni")}">${t`Come funziona il sistema pensionistico`} →</a></p>
    ` : "";
  }
}

function missionValue(row, missionCode) {
  return ["currentSpending", "capitalSpending"].reduce((total, group) => total + Object.values(row.deepDetails?.[group] ?? {})
    .flat()
    .filter(item => item.code === missionCode)
    .reduce((sum, item) => sum + item.value, 0), 0);
}

// Fabbrica condivisa da analisi/pensioni/debito/anomalie in home: stessa struttura
// (mazzo di schede opzionale, controlli, stage, readout) dietro nomi di elementi diversi.
// deckScenes finiscono nel mazzo cliccabile; deepScenes restano raggiungibili solo da URL.
function mountPlayground({ deckEl, deckAttr, urlParam, deckScenes, deepScenes = [], sceneField, selectionsField, renderers, els, guard, onControlChange }) {
  const allScenes = [...deckScenes, ...deepScenes];

  function activeSceneId() {
    if (!sceneField) return allScenes[0].id;
    return allScenes.some(item => item.id === state[sceneField]) ? state[sceneField] : allScenes[0].id;
  }

  function render() {
    if (!els.stage || !guard()) return;
    const sceneId = activeSceneId();
    const scene = allScenes.find(item => item.id === sceneId) ?? allScenes[0];
    if (deckEl) {
      if (!deckEl.children.length) {
        deckEl.innerHTML = deckScenes.map(item => `<button class="question-card" type="button" role="tab" aria-controls="${els.playground.id}" aria-selected="${item.id === scene.id}" data-${deckAttr}="${item.id}"><b>${escapeHtml(item.short)}</b></button>`).join("");
      } else {
        deckEl.querySelectorAll(`[data-${deckAttr}]`).forEach(button => button.setAttribute("aria-selected", String(button.getAttribute(`data-${deckAttr}`) === scene.id)));
      }
    }
    const view = renderers[scene.id]();
    if (els.number) els.number.textContent = t`Analisi interattiva`;
    if (els.title) els.title.textContent = view.title ?? scene.title;
    if (els.lead) els.lead.textContent = view.lead ?? scene.lead;
    els.controls.innerHTML = view.controls;
    // Premendo Invio su un pulsante dello stage il markup viene riscritto e quel pulsante
    // sparisce: il fuoco tornerebbe al body a ogni scelta. Ce lo ricordiamo per rimetterlo
    // sull'equivalente nel markup nuovo.
    const focused = document.activeElement;
    const focusedValue = focused && els.stage.contains(focused) ? focused.dataset?.stageValue ?? null : null;
    // Se il markup dello stage non cambia (scene ECharts: contenitore stabile, dati via
    // setOption) il DOM resta al suo posto e l'istanza del grafico sopravvive al render.
    if (els.stage._markup !== view.stage) {
      els.stage.querySelectorAll(".stage-echart").forEach(node => window.echarts?.getInstanceByDom(node)?.dispose());
      els.stage.innerHTML = view.stage;
      els.stage._markup = view.stage;
      scrollChartToLatest(els.stage);
    }
    view.mount?.(els.stage);
    if (focusedValue !== null) {
      const selector = window.CSS?.escape ? window.CSS.escape(focusedValue) : focusedValue;
      els.stage.querySelector(`[data-stage-value="${selector}"]`)?.focus({ preventScroll: true });
    }
    els.readout.innerHTML = view.readout;
    els.boundary.textContent = view.boundary;
    els.source.innerHTML = view.source;
  }

  function bind() {
    if (!els.stage) return;
    if (deckEl) {
      deckEl.addEventListener("click", event => {
        const button = event.target.closest(`[data-${deckAttr}]`);
        if (!button) return;
        state[sceneField] = button.getAttribute(`data-${deckAttr}`);
        const url = new URL(window.location.href);
        url.searchParams.set(urlParam, state[sceneField]);
        window.history.replaceState(null, "", url);
        render();
        els.playground.scrollIntoView({ behavior: "smooth", block: "nearest" });
      });
    }
    const changeControl = event => {
      const control = event.target.closest("[data-control]");
      if (!control) return;
      const sceneId = activeSceneId();
      const selection = state[selectionsField][sceneId] ?? {};
      selection[control.dataset.control] = control.value;
      onControlChange?.(sceneId, control.dataset.control, selection);
      state[selectionsField][sceneId] = selection;
      render();
    };
    els.controls.addEventListener("input", changeControl);
    els.controls.addEventListener("change", changeControl);
    const selectStageTarget = event => {
      const target = event.target.closest("[data-stage-key]");
      if (!target || (event.type === "keydown" && !["Enter", " "].includes(event.key))) return;
      if (event.type === "keydown") event.preventDefault();
      const sceneId = activeSceneId();
      const selection = state[selectionsField][sceneId] ?? {};
      selection[target.dataset.stageKey] = target.dataset.stageValue;
      state[selectionsField][sceneId] = selection;
      render();
    };
    els.stage.addEventListener("click", selectStageTarget);
    els.stage.addEventListener("keydown", selectStageTarget);
  }

  return { render, bind };
}

// Primo passo della migrazione dei grafici a ECharts (vendorizzato in /vendor/echarts.min.js,
// niente npm né build: un solo file statico). Le schede-missione usano la libreria; gli altri
// grafici seguiranno. L'istanza vive sul contenitore e si aggiorna con setOption; la selezione
// dell'anno passa da onSelectYear, così lo stato resta l'unica fonte di verità come per l'SVG.
// Confronto fra due anni: si trascina da un punto all'altro del grafico e sotto compare
// la differenza. Per gli importi in euro aggiungiamo anche il confronto a parità di potere
// d'acquisto, perché fra il 2003 e oggi metà della crescita nominale è inflazione.
function compareSummary(points, fromIndex, toIndex, { formatValue, money, share }) {
  const [start, end] = fromIndex <= toIndex ? [points[fromIndex], points[toIndex]] : [points[toIndex], points[fromIndex]];
  if (!start || !end || !Number.isFinite(start.value) || !Number.isFinite(end.value)) return null;
  const delta = end.value - start.value;
  const sign = delta > 0 ? "+" : "";
  // Su una serie di quote la differenza si misura in punti percentuali, non in percentuale:
  // dal 12,3% al 13,0% sono 0,7 punti, non "+5,7%", che sarebbe la variazione della quota.
  const projectedNote = points.slice(Math.min(fromIndex, toIndex), Math.max(fromIndex, toIndex) + 1).some(item => item.projected)
    ? `<small>${t`Nell’intervallo scelto ci sono anni di previsione, non solo dati osservati.`}</small>`
    : "";
  if (share) {
    return `<b>${start.year} → ${end.year}</b><span>${escapeHtml(t`${sign}${decimalFormatter.format(delta)} punti`)}</span>`
      + `<small>${t`La quota passa da ${escapeHtml(formatValue(start.value))} a ${escapeHtml(formatValue(end.value))}. Essendo un rapporto, non cambia con la rivalutazione per l’inflazione.`}</small>`
      + projectedNote;
  }
  // Su una serie di saldi negativi (il fabbisogno) una percentuale col segno mentirebbe:
  // un disavanzo che raddoppia è "+100%" di disavanzo, non un calo. Quando i due valori
  // hanno segno diverso la percentuale non significa niente e non la mostriamo.
  const bothPositive = start.value > 0 && end.value > 0;
  const bothNegative = start.value < 0 && end.value < 0;
  const percent = bothPositive ? changePercent(end.value, start.value)
    : bothNegative ? changePercent(Math.abs(end.value), Math.abs(start.value))
      : null;
  const lines = [`<b>${start.year} → ${end.year}</b><span>${escapeHtml(`${sign}${formatValue(delta)}`)}</span>${percent === null ? "" : `<span>${escapeHtml(formatPercent(percent))}</span>`}`];
  if (bothNegative) lines.push(`<small>${t`La percentuale misura quanto è cresciuto o calato il saldo negativo, non un guadagno.`}</small>`);
  if (percent === null) lines.push(`<small>${t`Il valore cambia segno tra i due anni: una variazione percentuale qui non direbbe nulla.`}</small>`);
  if (projectedNote) lines.push(projectedNote);
  if (money) {
    if (state.valueMode === "real") {
      lines.push(`<small>${t`Valori già rivalutati a euro ${state.inflationBaseYear}: la differenza è al netto dell’inflazione.`}</small>`);
    } else {
      const startFactor = realFactor(start.year);
      const endFactor = realFactor(end.year);
      if (startFactor && endFactor) {
        const realStart = start.value * startFactor;
        const realEnd = end.value * endFactor;
        const realDelta = realEnd - realStart;
        const realSign = realDelta > 0 ? "+" : "";
        // Stessa regola di sopra: su valori negativi la percentuale si legge sulla grandezza.
        const realPercent = bothPositive ? changePercent(realEnd, realStart)
          : bothNegative ? changePercent(Math.abs(realEnd), Math.abs(realStart))
            : null;
        lines.push(`<small>${t`In euro di oggi il ${start.year} vale ${escapeHtml(formatValue(realStart))}: al netto dell’inflazione la differenza è ${escapeHtml(`${realSign}${formatValue(realDelta)}`)}${realPercent === null ? "" : ` (${escapeHtml(formatPercent(realPercent))})`}.`}</small>`);
      } else {
        lines.push(`<small>${t`L’indice ISTAT non copre uno dei due anni: qui il confronto resta in euro come pubblicati.`}</small>`);
      }
    }
  }
  return lines.join("");
}

function renderEchartsTimeLine(container, points, selectedYear, options) {
  const {
    formatValue, ariaTitle, onSelectYear = null,
    shortFormat = formatValue,
    zeroBased = true,
    dark = false,
    money = false,
    share = false,
    breakLabel = t`interruzione di serie`
  } = options;
  if (!window.echarts || !container) return;
  // Su fondi scuri (pannello storico, scheda interessi) la palette si inverte:
  // linea lime, testi bianchi attenuati, punto selezionato bianco.
  const palette = dark
    ? { line: THEME.lime, area: THEME.limeArea, axis: THEME.onDarkAxis, axisLine: THEME.onDarkAxisLine, grid: THEME.onDarkGrid, selected: { color: THEME.white, borderColor: THEME.italyRed, borderWidth: 2 } }
    : { line: THEME.green, area: THEME.greenArea, axis: THEME.axisText, axisLine: THEME.hairline, grid: THEME.grid, selected: { color: THEME.italyRed, borderColor: THEME.white, borderWidth: 2 } };
  const chart = window.echarts.getInstanceByDom(container) ?? window.echarts.init(container, null, { renderer: "svg" });
  const years = points.map(item => item.year);
  // Interruzioni di serie (cambi di definizione, inizio delle previsioni): una linea
  // verticale tratteggiata, come nella versione SVG fatta a mano.
  const breakLines = points
    .map((item, index) => item.flag ? { xAxis: index, label: { show: false } } : null)
    .filter(Boolean);
  // Gli anni previsti (non osservati) hanno una fascia di sfondo dedicata e ogni
  // punto lo dichiara nel tooltip: un dato stimato non deve sembrare un dato rilevato.
  const firstProjected = points.findIndex(item => item.projected);
  // Cambiando misura o scena la serie non è più la stessa: un confronto ereditato
  // punterebbe ad anni che non ci sono più.
  const signature = years.join(",");
  if (container._compareSignature !== signature) {
    container._compareSignature = signature;
    container._compare = null;
  }
  container._timeline = { years, selectedYear, onSelectYear, points, formatValue, money, share, dark };
  container.setAttribute("aria-label", ariaTitle);
  const markAreas = () => {
    const ranges = [];
    if (firstProjected >= 0) ranges.push([
      { name: t`Previsione`, xAxis: Math.max(firstProjected - 1, 0), itemStyle: { color: THEME.forecastBand } },
      { xAxis: points.length - 1 }
    ]);
    const compare = container._compare;
    if (compare) ranges.push([
      { xAxis: Math.min(compare.from, compare.to), itemStyle: { color: dark ? THEME.compareBandDark : THEME.compareBand } },
      { xAxis: Math.max(compare.from, compare.to) }
    ]);
    return ranges.length ? {
      silent: true,
      label: { show: true, position: "insideTop", color: dark ? THEME.onDarkLabel : THEME.forecastLabel, fontSize: 11, fontWeight: 700 },
      data: ranges
    } : undefined;
  };
  chart.setOption({
    animation: false,
    grid: { left: 10, right: 16, top: 26, bottom: 6, containLabel: true },
    tooltip: {
      trigger: "axis",
      triggerOn: "mousemove|click",
      axisPointer: { type: "line", lineStyle: { color: THEME.italyRed, width: 1 } },
      formatter: params => {
        const point = points[params[0].dataIndex];
        if (!point || !Number.isFinite(point.value)) return t`${params[0].axisValue}: dato non disponibile`;
        return `${params[0].axisValue}: ${formatValue(point.value)}${point.projected ? `<br>${t`previsione, non dato osservato`}` : ""}${point.flag ? `<br>${breakLabel}` : ""}`;
      },
      backgroundColor: THEME.greenDark,
      borderWidth: 0,
      textStyle: { color: THEME.white, fontSize: 12 }
    },
    xAxis: {
      type: "category", data: years, boundaryGap: false,
      axisLine: { lineStyle: { color: palette.axisLine } }, axisTick: { show: false },
      axisLabel: { color: palette.axis, fontSize: 11 }
    },
    yAxis: {
      type: "value",
      // Con serie lontane dallo zero (tassi, quote sul PIL) l'asse si adatta ai dati;
      // per gli importi di bilancio invece lo zero resta il riferimento.
      min: zeroBased ? 0 : undefined,
      scale: !zeroBased,
      axisLabel: { color: palette.axis, fontSize: 11, formatter: value => shortFormat(value) },
      splitLine: { lineStyle: { color: palette.grid } }
    },
    series: [{
      type: "line", symbol: "circle",
      data: points.map(item => ({
        value: Number.isFinite(item.value) ? item.value : null,
        symbolSize: item.year === selectedYear ? 11 : 6,
        itemStyle: item.year === selectedYear ? palette.selected : { color: item.projected ? THEME.orange : palette.line }
      })),
      lineStyle: { color: palette.line, width: 2.5 },
      areaStyle: zeroBased ? { color: palette.area } : undefined,
      markLine: breakLines.length ? {
        silent: true, symbol: "none",
        lineStyle: { color: THEME.orange, type: "dashed", width: 1.5, opacity: .6 },
        data: breakLines
      } : undefined,
      markArea: markAreas()
    }]
  });
  // Il pannello del confronto vive accanto al grafico: così ogni serie del sito lo eredita
  // senza che ciascuna pagina debba aggiungerlo al proprio markup.
  let panel = container.nextElementSibling?.classList.contains("timeline-compare") ? container.nextElementSibling : null;
  if (!panel) {
    panel = document.createElement("div");
    panel.className = "timeline-compare";
    panel.hidden = true;
    container.insertAdjacentElement("afterend", panel);
    panel.addEventListener("click", event => {
      if (!event.target.closest("[data-compare-clear]")) return;
      container._compare = null;
      container._renderCompare?.();
    });
  }
  if (dark) panel.classList.add("dark");
  container._renderCompare = () => {
    const meta = container._timeline;
    const compare = container._compare;
    const summary = compare ? compareSummary(meta.points, compare.from, compare.to, meta) : null;
    panel.hidden = !summary;
    if (summary) panel.innerHTML = `<div>${summary}</div><button type="button" data-compare-clear aria-label="${t`Azzera il confronto`}">×</button>`;
    chart.setOption({ series: [{ markArea: markAreas() }] });
  };
  container._renderCompare();
  if (!container.dataset.timelineBound) {
    container.dataset.timelineBound = "1";
    // Trascinando da un punto all'altro si confrontano due anni; mentre il dito o il mouse
    // sono giù la selezione dell'anno resta ferma, altrimenti il grafico farebbe due cose
    // insieme e l'anno finirebbe sempre sull'estremo del trascinamento.
    let dragOrigin = null;
    const indexAt = event => {
      const box = container.getBoundingClientRect();
      const point = chart.convertFromPixel({ seriesIndex: 0 }, [event.clientX - box.left, event.clientY - box.top]);
      const total = container._timeline?.years.length ?? 0;
      if (!point || !total) return null;
      return Math.max(0, Math.min(total - 1, Math.round(point[0])));
    };
    container.addEventListener("pointerdown", event => {
      if (event.button != null && event.button !== 0) return;
      dragOrigin = indexAt(event);
      container._dragging = false;
      // Con la cattura del puntatore il trascinamento sopravvive anche se il dito esce dal
      // grafico o se la libreria ridisegna l'SVG sotto di lui: senza, un pointerleave a
      // metà corsa interromperebbe il confronto a un anno a caso.
      try { container.setPointerCapture(event.pointerId); } catch { /* niente cattura: si continua con gli eventi normali */ }
    });
    container.addEventListener("pointermove", event => {
      if (dragOrigin === null) return;
      const index = indexAt(event);
      if (index === null || index === dragOrigin) return;
      container._dragging = true;
      container._compare = { from: dragOrigin, to: index };
      container._renderCompare();
    });
    const endDrag = event => {
      // Una pressione senza trascinamento è un tocco: azzera il confronto e lascia che
      // sia la selezione dell'anno a rispondere.
      if (dragOrigin !== null && !container._dragging && container._compare) {
        container._compare = null;
        container._renderCompare();
      }
      dragOrigin = null;
      container._dragging = false;
      if (event?.pointerId != null && container.hasPointerCapture?.(event.pointerId)) {
        container.releasePointerCapture(event.pointerId);
      }
    };
    container.addEventListener("pointerup", endDrag);
    container.addEventListener("pointercancel", endDrag);
    // updateAxisPointer copre sia il tocco singolo sia il passaggio sul grafico:
    // sostituisce il vecchio scrub manuale. Il confronto con selectedYear evita re-render a vuoto.
    chart.on("updateAxisPointer", event => {
      const meta = container._timeline;
      const axisInfo = event.axesInfo?.[0];
      if (!meta || !meta.onSelectYear || !axisInfo || container._dragging) return;
      const year = meta.years[axisInfo.value];
      if (year != null && year !== meta.selectedYear) meta.onSelectYear(year);
    });
    // Da tastiera: frecce per muoversi di anno in anno, Home/End per gli estremi.
    // Con l'SVG fatto a mano ogni punto era tabbabile; qui il grafico è un unico stop.
    if (onSelectYear) {
      container.tabIndex = 0;
      container.setAttribute("role", "slider");
      container.addEventListener("keydown", event => {
        const meta = container._timeline;
        if (!meta?.onSelectYear) return;
        const index = meta.years.indexOf(meta.selectedYear);
        // Con Maiusc le frecce allargano il confronto invece di spostare l'anno: è
        // l'equivalente da tastiera del trascinamento fra due punti. Esc lo azzera.
        if (event.key === "Escape" && container._compare) {
          event.preventDefault();
          container._compare = null;
          container._renderCompare();
          return;
        }
        if (event.shiftKey && ["ArrowLeft", "ArrowRight"].includes(event.key)) {
          event.preventDefault();
          const from = container._compare?.from ?? index;
          const current = container._compare?.to ?? index;
          const to = event.key === "ArrowLeft" ? Math.max(0, current - 1) : Math.min(meta.years.length - 1, current + 1);
          if (to === from && !container._compare) return;
          container._compare = { from, to };
          container._renderCompare();
          return;
        }
        let next = null;
        if (event.key === "ArrowLeft" || event.key === "ArrowDown") next = Math.max(0, index - 1);
        else if (event.key === "ArrowRight" || event.key === "ArrowUp") next = Math.min(meta.years.length - 1, index + 1);
        else if (event.key === "Home") next = 0;
        else if (event.key === "End") next = meta.years.length - 1;
        if (next === null || meta.years[next] === meta.selectedYear) return;
        event.preventDefault();
        meta.onSelectYear(meta.years[next]);
      });
    }
    new ResizeObserver(() => chart.resize()).observe(container);
  }
  const currentPoint = points.find(item => item.year === selectedYear);
  container.setAttribute("aria-valuetext", `${selectedYear}: ${currentPoint && Number.isFinite(currentPoint.value) ? formatValue(currentPoint.value) : t`dato non disponibile`}`);
  // Con role="slider" lo screen reader annuncia una posizione: senza aria-valuenow e senza gli
  // estremi resta un cursore che non dice su quale anno si trova ne' quanti anni ha davanti.
  if (onSelectYear && years.length && Number.isFinite(selectedYear)) {
    container.setAttribute("aria-orientation", "horizontal");
    container.setAttribute("aria-valuemin", String(years[0]));
    container.setAttribute("aria-valuemax", String(years.at(-1)));
    container.setAttribute("aria-valuenow", String(selectedYear));
  }
}

// Stage dei playground basato su ECharts: il markup resta stabile tra i render della stessa
// scena, così il factory riusa il contenitore e l'istanza si aggiorna con setOption.
function echartsStage(ariaLabel) {
  return `<p class="analysis-play-hint"><span aria-hidden="true">↔</span> ${t`Tocca un anno per sceglierlo · trascina da un anno all’altro per confrontarli`}</p><div class="stage-echart analysis-echart" role="img" aria-label="${escapeHtml(ariaLabel)}"></div>`;
}

function mountStageTimeLine(stage, points, selectedYear, options) {
  renderEchartsTimeLine(stage.querySelector(".stage-echart"), points, selectedYear, options);
}

function missionSeriesPoints(series, valueForRow) {
  return series
    .map(row => ({ year: row.year, value: valueForRow(row) }))
    .filter(item => Number.isFinite(item.value) && item.value > 0);
}

function inflationRateBetween(yearA, yearB) {
  if (!state.inflationIndex) return null;
  const a = state.inflationIndex[yearA];
  const b = state.inflationIndex[yearB];
  return Number.isFinite(a) && Number.isFinite(b) && a > 0 ? (b / a - 1) * 100 : null;
}

function renderDrivers(row, previous) {
  const config = driverMeasureConfig[state.driverMeasure];
  const drivers = driverChanges(row, previous, state.driverMeasure);
  const total = row.actual[state.driverMeasure];
  const previousTotal = previous.actual[state.driverMeasure];
  const totalDelta = total - previousTotal;
  const largest = drivers[0];
  const displayedDrivers = drivers.length > 5
    ? [...drivers.slice(0, 4), {
      key: "other-drivers",
      label: t`Tutte le altre voci`,
      currentValue: drivers.slice(4).reduce((sum, item) => sum + item.currentValue, 0),
      previousValue: drivers.slice(4).reduce((sum, item) => sum + item.previousValue, 0),
      delta: drivers.slice(4).reduce((sum, item) => sum + item.delta, 0)
    }]
    : drivers;
  const maximum = Math.max(...displayedDrivers.map(item => Math.abs(item.delta)), 1);
  const direction = totalDelta >= 0 ? t`aumentate` : t`diminuite`;
  const inflationRate = state.valueMode === "real" ? inflationRateBetween(previous.year, row.year) : null;
  const inflationNote = Number.isFinite(inflationRate)
    ? t` Tra il ${previous.year} e il ${row.year} i prezzi sono ${inflationRate >= 0 ? t`saliti` : t`scesi`} del ${decimalFormatter.format(Math.abs(inflationRate))}% (indice ISTAT): i valori qui sotto sono già rivalutati a euro di oggi, per confrontare a parità di potere d’acquisto.`
    : "";

  elements.driverExplanation.textContent = t`${config.label} ${direction} di ${formatBillions(Math.abs(totalDelta))}. Le barre mostrano quali voci hanno spinto il cambiamento in alto o in basso.${inflationNote}`;
  elements.driverSummary.innerHTML = `
    <div><span>${t`${row.year}, rendiconto`}</span><b>${escapeHtml(formatBillions(total))}</b><small>${escapeHtml(config.label.toLocaleLowerCase(LANG))}</small></div>
    <div><span>${t`Rispetto al ${previous.year}`}</span><b>${escapeHtml(formatBillions(totalDelta, { signed: true }))}</b><small>${escapeHtml(formatPercent(changePercent(total, previousTotal)))}</small></div>
    <div><span>${t`Impatto maggiore`}</span><b>${escapeHtml(formatBillions(largest.delta, { signed: true }))}</b><small>${escapeLabel(largest.label)}</small></div>
  `;
  elements.driverList.innerHTML = displayedDrivers.map(item => {
    const percent = changePercent(item.currentValue, item.previousValue);
    const width = Math.max(1.5, (Math.abs(item.delta) / maximum) * 49.5);
    return `
      <li title="${escapeLabel(item.label)}">
        <div class="driver-row"><span>${escapeLabel(item.label)}</span><b>${escapeHtml(formatBillions(item.delta, { signed: true }))}</b><small>${Number.isFinite(percent) ? t`${escapeHtml(formatPercent(percent))} sulla voce` : t`base precedente non confrontabile`}</small></div>
        <div class="driver-track" aria-hidden="true"><i class="${item.delta >= 0 ? "positive" : "negative"}" style="width:${width}%"></i></div>
      </li>`;
  }).join("");
}

function renderPensionMissionCard() {
  if (!elements.pensionValue) return;
  const series = state.displaySeries;
  if (!series.length) return;
  const selectedYear = state.pensionCardYear ?? series.at(-1).year;
  const row = series.find(item => item.year === selectedYear) ?? series.at(-1);
  renderPensionAnalysis(row);
}

function renderPensionAnalysis(row) {
  if (!elements.pensionValue) return;
  const series = state.displaySeries;
  const value = missionValue(row, "025");
  const firstRow = series.find(item => missionValue(item, "025") > 0);
  const firstValue = firstRow ? missionValue(firstRow, "025") : null;
  const longDelta = Number.isFinite(firstValue) ? value - firstValue : null;
  const share = shareOf(value, row.actual.finalSpending);
  const firstShare = firstRow ? shareOf(firstValue, firstRow.actual.finalSpending) : null;
  const shareDelta = Number.isFinite(share) && Number.isFinite(firstShare) ? share - firstShare : null;
  // In euro la spesa previdenziale sale sempre; in quota sulle spese finali si vede
  // un'altra cosa, cioè se sta prendendo più o meno posto nel bilancio.
  const view = unitView("pension", "finalSpending");
  mountUnitSwitch(elements.pensionUnits, { key: "pension", baseId: "finalSpending", onChange: renderPensionMissionCard });
  // "+78,7% dal 2008" in euro come pubblicati dice più del doppio della crescita reale
  // (+32,6%). Il pannello del confronto trascinato lo sa già dire, ma solo a chi scopre il
  // gesto: qui la riga piccola lo dice a tutti, con la stessa formula.
  const realChangeNote = (() => {
    if (state.valueMode === "real") return t`già in euro di oggi, corretti per l’inflazione`;
    if (!firstRow || !Number.isFinite(firstValue) || !Number.isFinite(value)) return "";
    const factorNow = realFactor(row.year);
    const factorThen = realFactor(firstRow.year);
    if (!Number.isFinite(factorNow) || !Number.isFinite(factorThen)) return "";
    const realDelta = value * factorNow - firstValue * factorThen;
    const realPercent = changePercent(value * factorNow, firstValue * factorThen);
    return t`euro come pubblicati: in euro di oggi sono ${escapeHtml(formatBillions(realDelta, { signed: true }))} (${escapeHtml(formatPercent(realPercent))})`;
  })();
  elements.pensionValue.innerHTML = view.isShare
    ? `
    <div><span>${t`${row.year}, stanziato nel bilancio dello Stato`}</span><b>${escapeHtml(view.formatValue(share))}</b><small>${t`delle spese finali autorizzate · ${escapeHtml(formatBillions(value))}`}</small></div>
    <div><span>${t`Dal ${firstRow?.year ?? t`n.d.`}`}</span><b>${Number.isFinite(shareDelta) ? escapeHtml(t`${shareDelta > 0 ? "+" : ""}${decimalFormatter.format(shareDelta)} punti`) : t`n.d.`}</b><small>${Number.isFinite(firstShare) ? t`dal ${escapeHtml(view.formatValue(firstShare))} di allora` : t`serie non disponibile`}</small></div>
  `
    : `
    <div><span>${t`${row.year}, stanziato nel bilancio dello Stato`}</span><b>${escapeHtml(formatBillions(value))}</b><small>${t`${escapeHtml(decimalFormatter.format(share))}% delle spese finali autorizzate`}</small></div>
    <div><span>${t`Dal ${firstRow?.year ?? t`n.d.`}`}</span><b>${Number.isFinite(longDelta) ? escapeHtml(formatBillions(longDelta, { signed: true })) : t`n.d.`}</b><small>${Number.isFinite(firstValue) ? escapeHtml(formatPercent(changePercent(value, firstValue))) : t`serie non disponibile`}${realChangeNote ? ` · ${realChangeNote}` : ""}</small></div>
  `;
  // La missione 025 vale zero fino al 2007: in quota deve sparire negli stessi anni in cui
  // sparisce in euro, o i due modi coprirebbero anni diversi e il confronto trascinato si
  // azzererebbe a ogni pressione dell'interruttore.
  const points = missionSeriesPoints(series, item => {
    const amount = missionValue(item, "025");
    return amount ? view.value(amount, item) : null;
  });
  renderEchartsTimeLine(elements.pensionChart, points, row.year, {
    formatValue: view.formatValue,
    shortFormat: view.shortFormat,
    zeroBased: view.zeroBased,
    money: view.money,
    share: view.share,
    ariaTitle: view.isShare
      ? t`Quota delle politiche previdenziali sulle spese finali dello Stato`
      : t`Politiche previdenziali nel bilancio dello Stato`,
    onSelectYear: year => {
      state.pensionCardYear = year;
      renderPensionMissionCard();
    }
  });
  elements.pensionSummary.textContent = view.isShare
    ? t`Politiche previdenziali: stanziamento pari al ${view.formatValue(share)} delle spese finali nel ${row.year}, cioè ${formatBillions(value)}${firstRow ? t`; era il ${view.formatValue(firstShare)} nel ${firstRow.year}` : ""}.`
    : t`Politiche previdenziali: stanziati ${formatBillions(value)} nel ${row.year}, pari al ${decimalFormatter.format(share)}% delle spese finali${firstRow ? t`; ${formatBillions(longDelta, { signed: true })} dal ${firstRow.year}` : ""}.`;
  // La parola "stanziati" viveva solo nel riassunto per lo screen reader: chi vede lo schermo
  // leggeva 122,2 mld senza sapere che è spesa autorizzata, e poche schermate sotto trovava
  // 331,9 mld di spesa davvero sostenuta. La stessa frase, in chiaro, come nella scheda interessi.
  if (elements.pensionStory) {
    const opening = t`Nel ${row.year} per la missione “Politiche previdenziali” erano stanziati ${formatBillions(value)}, il ${decimalFormatter.format(share)}% delle spese finali autorizzate: è spesa che il bilancio autorizza, non spesa già sostenuta.`;
    // Il titolo della scheda chiede quanto pesano le pensioni sul bilancio, ma la vista che si
    // apre per prima è in euro: la riga dice subito com'è andata la quota, senza obbligare a
    // premere l'interruttore.
    const bothViews = firstRow && Number.isFinite(firstShare) && Number.isFinite(share) && firstRow.year !== row.year
      ? ` ${t`In euro la voce sale; in quota sulle spese finali è passata dal ${decimalFormatter.format(firstShare)}% del ${firstRow.year} al ${decimalFormatter.format(share)}% del ${row.year}: le due letture stanno nell’interruttore qui sopra.`}`
      : "";
    elements.pensionStory.textContent = `${opening}${bothViews} ${t`Questo grafico misura solo la voce “Politiche previdenziali” del bilancio dello Stato, non il costo dell’intero sistema pensionistico: per quello, guarda le schede qui sotto.`}`;
  }
  // È l'unico grafico della pagina senza fonte accanto: sul telefono il piè di pagina è a
  // diverse schermate di distanza, quindi lì la fonte in pratica non è raggiungibile.
  if (elements.pensionSource) {
    const dataset = state.accounts?.source?.datasets?.find(item => item.role === "spending-deep");
    elements.pensionSource.innerHTML = dataset
      ? t`Fonte: BDAP, bilancio dello Stato, missione 025 “Politiche previdenziali” · <a href="${escapeHtml(dataset.apiUrl)}" target="_blank" rel="noreferrer">apri il dataset ↗</a>`
      : t`Fonte: BDAP, bilancio dello Stato, missione 025 “Politiche previdenziali”.`;
  }
  elements.pensionValue.removeAttribute("aria-busy");
  elements.pensionChart?.removeAttribute("aria-busy");
  elements.pensionChart?.classList.remove("is-loading");
}

function renderInterestMissionCard() {
  if (!elements.interestValue) return;
  const series = state.displaySeries;
  if (!series.length) return;
  const selectedYear = state.interestCardYear ?? series.at(-1).year;
  const row = series.find(item => item.year === selectedYear) ?? series.at(-1);
  renderInterestAnalysis(row);
}

function renderInterestAnalysis(row) {
  if (!elements.interestValue) return;
  const series = state.displaySeries;
  const value = row.actual.interestSpending;
  const share = shareOf(value, row.actual.finalSpending);
  // Gli interessi in euro sono tornati sopra i livelli di vent'anni fa, ma la quota che si
  // prendono del bilancio no: senza l'interruttore le due letture non si vedono insieme.
  const view = unitView("interest", "finalSpending");
  mountUnitSwitch(elements.interestUnits, { key: "interest", baseId: "finalSpending", onChange: renderInterestMissionCard });
  // Il secondo riquadro resta in euro nei due modi: il saldo primario non è una variante
  // della voce ma un'altra grandezza, e su un saldo negativo una quota non vuol dire nulla.
  // Il verdetto sta dentro il valore: "-82,2 mld €" accanto a "104,8 mld €" si legge come
  // una sottrazione, e affidare a un segno meno la tesi della scheda non basta.
  const primary = row.actual.primaryBalance;
  const primaryText = primary < 0
    ? t`In rosso di ${formatBillions(Math.abs(primary))}`
    : t`In attivo di ${formatBillions(primary)}`;
  const primaryBox = `<div><span>${t`Il conto senza gli interessi`}</span><b class="wordy">${escapeHtml(primaryText)}</b><small>${t`in gergo: saldo primario`}</small></div>`;
  elements.interestValue.innerHTML = view.isShare
    ? `<div><span>${t`${row.year}, interessi`}</span><b>${escapeHtml(view.formatValue(share))}</b><small>${t`delle spese finali dello Stato · ${escapeHtml(formatBillions(value))}`}</small></div>${primaryBox}`
    : `<div><span>${t`${row.year}, interessi`}</span><b>${escapeHtml(formatBillions(value))}</b><small>${t`${escapeHtml(decimalFormatter.format(share))}% delle spese finali dello Stato`}</small></div>${primaryBox}`;
  // La fonte accanto al grafico: il resto della pagina parla del debito di tutto il settore
  // pubblico (Eurostat), questa scheda del solo conto dello Stato (BDAP). Sul telefono il
  // piè di pagina, dove la distinzione è scritta, sta cinquemila pixel più in basso.
  if (elements.interestSource) {
    const dataset = state.accounts?.source?.datasets?.find(item => item.role === "actual");
    const text = t`Fonte: BDAP, conto dello Stato (solo amministrazione centrale, non Regioni, Comuni ed enti di previdenza)`;
    const portalNote = t` · la quota sulle spese finali è un calcolo del portale`;
    elements.interestSource.innerHTML = dataset
      ? `${escapeHtml(text)} · <a href="${escapeHtml(dataset.apiUrl)}" target="_blank" rel="noreferrer">${t`apri la pubblicazione ↗`}</a>${escapeHtml(portalNote)}`
      : `${escapeHtml(text)}${escapeHtml(portalNote)}`;
  }
  // La storia che i tre numeri raccontano insieme, invece di lasciarla alla sottrazione
  // del lettore: il conto sarebbe in rosso comunque, gli interessi lo raddoppiano.
  if (elements.interestStory) {
    const net = row.actual.netBalance;
    // "il 11,1%" si legge come una frase scritta da una macchina: l'articolo davanti a un
    // numero segue la pronuncia, quindi "l'11,1%".
    const shareArticle = numberArticle(share);
    elements.interestStory.textContent = primary < 0
      ? t`Nel ${row.year} per gli interessi sul debito erano stanziati ${formatBillions(value)}, ${shareArticle}${decimalFormatter.format(share)}% delle spese finali autorizzate. Anche senza contare gli interessi il conto sarebbe già in rosso di ${formatBillions(Math.abs(primary))}: con gli interessi si arriva a ${formatBillions(Math.abs(net))} da finanziare. Per sapere quanto debito c’è in tutto, com’è fatto e chi lo possiede, guarda le schede qui sotto.`
      : t`Nel ${row.year} per gli interessi sul debito erano stanziati ${formatBillions(value)}, ${shareArticle}${decimalFormatter.format(share)}% delle spese finali autorizzate. Senza contare gli interessi il conto sarebbe in attivo di ${formatBillions(primary)}: sono gli interessi a portarlo a ${formatBillions(net)}. Per sapere quanto debito c’è in tutto, com’è fatto e chi lo possiede, guarda le schede qui sotto.`;
  }
  const interestPoints = missionSeriesPoints(series, item => view.value(item.actual.interestSpending, item));
  renderEchartsTimeLine(elements.interestChart, interestPoints, row.year, {
    formatValue: view.formatValue,
    shortFormat: view.shortFormat,
    zeroBased: view.zeroBased,
    money: view.money,
    share: view.share,
    dark: true,
    ariaTitle: view.isShare
      ? t`Quota degli interessi sulle spese finali dello Stato`
      : t`Spesa per interessi del conto dello Stato`,
    onSelectYear: year => {
      state.interestCardYear = year;
      renderInterestMissionCard();
    }
  });
  elements.interestSummary.textContent = `${view.isShare
    ? t`Spesa per interessi: ${view.formatValue(share)} delle spese finali nel ${row.year}, pari a ${formatBillions(value)}.`
    : t`Spesa per interessi: ${formatBillions(value)} nel ${row.year}, pari al ${decimalFormatter.format(share)}% delle spese finali.`} ${t`Il MEF pubblica inoltre un saldo primario di ${formatBillions(row.actual.primaryBalance)} e un saldo netto di ${formatBillions(row.actual.netBalance)}.`}`;
}

function renderAnalyses() {
  const series = state.displaySeries;
  const index = series.findIndex(item => item.year === state.analysisYear);
  const row = series[index];
  if (!row) return;
  const compareOptions = series.filter(item => item.year !== row.year);
  if (!compareOptions.length) return;
  const autoPrevious = series[index - 1] ?? compareOptions.at(-1);
  const requestedCompare = state.driverCompareYear != null ? compareOptions.find(item => item.year === state.driverCompareYear) : null;
  const previous = requestedCompare ?? autoPrevious;
  if (elements.analysisCompareYear) {
    const optionsHtml = [`<option value="">${t`Anno precedente (${autoPrevious.year})`}</option>`, ...[...compareOptions].reverse().map(item => `<option value="${item.year}">${item.year}</option>`)].join("");
    if (elements.analysisCompareYear.dataset.forYear !== String(row.year)) {
      elements.analysisCompareYear.innerHTML = optionsHtml;
      elements.analysisCompareYear.dataset.forYear = String(row.year);
    }
    elements.analysisCompareYear.value = requestedCompare ? String(requestedCompare.year) : "";
  }
  renderDrivers(row, previous);
  const actualSource = state.accounts.source.datasets.find(item => item.role === "actual");
  elements.analysisProvenance.innerHTML = actualSource
    ? t`Fonte comune: Rendiconto generale dello Stato · <a href="${escapeHtml(actualSource.apiUrl)}" target="_blank" rel="noreferrer">${escapeHtml(actualSource.code)} ↗</a>. Valori in ${escapeHtml(valueModeNote())}.`
    : t`Fonte comune: Rendiconto generale dello Stato. Valori in ${escapeHtml(valueModeNote())}.`;
}

const explorerQuestions = [
  { id: "budget", short: t`Previsto o incassato?`, title: t`Lo Stato ha speso quanto aveva previsto?`, lead: t`Seguiamo i soldi dal piano di inizio anno fino ai pagamenti effettivi.` },
  { id: "taxes", short: t`Quali imposte?`, title: t`Quali imposte sostengono le entrate?`, lead: t`Ogni blocco è un’imposta: toccalo per vedere quanto porta allo Stato e come sta cambiando.` },
  { id: "rigidity", short: t`Spese rigide`, title: t`Quali spese sono meno modificabili nel breve?`, lead: t`Dividiamo la spesa tra ciò che è difficile toccare e ciò che si può cambiare, e proviamo uno scenario sulla carta.` },
  { id: "governments", short: t`Confronta periodi`, title: t`Come si confrontano due periodi di governo?`, lead: t`Confrontiamo i numeri di due periodi di governo, senza dare pagelle.` },
  { id: "households", short: t`Come stanno le famiglie?`, title: t`Come stanno famiglie, occupazione e redditi?`, lead: t`Reddito, occupazione e rischio di povertà arrivano da Eurostat, non da BDAP: stipendi individuali e patrimoni restano fuori.` }
];

// Non fanno parte del mazzo minimo "Tocca a te": si raggiungono solo in link diretto
// (percorsi tematici in home, parametro ?analysis=), non compaiono come schede del mazzo.
const deepDiveQuestions = [
  { id: "works", short: t`Opere pubbliche`, title: t`Le opere finanziate vengono realizzate e pagate?`, lead: t`Dal finanziamento al pagamento: seguiamo ogni opera attraverso il suo codice di progetto (CUP).` },
  { id: "territories", short: t`Il mio Comune`, title: t`Il tuo Comune spende più o meno dei suoi pari?`, lead: t`Confrontiamo il tuo Comune solo con Comuni di dimensioni simili.` },
  { id: "health", short: t`Costi della sanità`, title: t`Come sono composti i costi della sanità?`, lead: t`Una barra unica mostra quanto pesa ogni voce di costo della sanità regionale.` }
];

function formatCompactMoney(value, { signed = false } = {}) {
  if (!Number.isFinite(value)) return t`n.d.`;
  const sign = signed && value > 0 ? "+" : "";
  if (Math.abs(value) >= 1_000_000_000) return t`${sign}${decimalFormatter.format(value / 1_000_000_000)} mld €`;
  if (Math.abs(value) >= 1_000_000) return t`${sign}${decimalFormatter.format(value / 1_000_000)} mln €`;
  return t`${sign}${numberFormatter.format(Math.round(value))} €`;
}

// "In quota" significa una cosa sola in tutto il sito: quanto pesa una voce sul totale
// del suo stesso conto, nello stesso anno e nella stessa riga di dati. Il denominatore
// non si deduce, sta scritto qui ed è nominato sul pulsante: due schede o usano la stessa
// base o la dichiarano da sole, e nessuno somma quote costruite su basi diverse.
const SHARE_BASES = {
  finalSpending: {
    button: t`In % delle spese finali`,
    of: row => row.actual.finalSpending,
    long: t`delle spese finali dello Stato`,
    // Numeratore e denominatore escono dalla stessa riga, che scaleAccountRow scala con
    // lo stesso fattore: in quota "Come pubblicato" e "Rivalutato a oggi" danno la stessa
    // curva. Se non lo diciamo, il lettore prova l'altro interruttore e lo crede rotto.
    note: t`La quota mette a rapporto due importi dello stesso anno: non cambia se scegli “Rivalutato a oggi”. E può scendere anche quando la spesa in euro sale, se il resto del bilancio cresce di più: è successo nel 2020.`
  }
};

const unitModes = {};
const unitRenderers = {};

function unitMode(key) {
  return unitModes[key] === "share" ? "share" : "absolute";
}

// Quota in punti percentuali, oppure null quando il totale manca o non è positivo: su un
// saldo (netBalance, saldo primario, "da finanziare") una quota non significa niente, e
// la guardia sta qui una volta sola invece che in ogni scheda.
function shareOf(amount, total) {
  if (!Number.isFinite(amount) || !Number.isFinite(total) || total <= 0) return null;
  return (amount / total) * 100;
}

// Tutto quello che cambia fra i due modi in un oggetto solo, così una scheda non tiene
// due rami di opzioni copiati che col tempo divergono.
// zeroBased anche in quota è una scelta di merito, non estetica: con l'asse adattivo la
// quota delle pensioni (12,3–17,0%) diventa una montagna russa, mentre la storia vera è
// che è quasi ferma. Qui l'asse deciderebbe la conclusione di chi legge.
function shareView(base) {
  return {
    isShare: true, base, share: true, money: false, zeroBased: true,
    value: (amount, row) => shareOf(amount, base.of(row)),
    formatValue: value => `${decimalFormatter.format(value)}%`,
    shortFormat: value => `${Number.isInteger(value) ? value : decimalFormatter.format(value)}%`
  };
}

function euroView() {
  return {
    isShare: false, base: null, share: false, money: true, zeroBased: true,
    value: amount => amount,
    formatValue: formatBillions,
    // Stessa regola già usata da shareView: niente decimale sui valori interi. "150,0 mld"
    // ripete su ogni tacca un decimale sempre a zero, cioè precisione che non c'è.
    shortFormat: billionsAxisLabel
  };
}

function unitView(key, baseId) {
  return unitMode(key) === "share" ? shareView(SHARE_BASES[baseId]) : euroView();
}

// L'interruttore si disegna una volta sola. Le schede si ridisegnano a ogni cambio d'anno,
// che parte da updateAxisPointer, cioè a ogni passaggio del puntatore sul grafico:
// riscrivere l'innerHTML porterebbe via il focus dal pulsante appena premuto e farebbe
// cadere nel vuoto un tocco arrivato fra due ridisegni.
function mountUnitSwitch(container, { key, baseId, absoluteLabel = t`In euro`, onChange }) {
  if (!container) return;
  const base = SHARE_BASES[baseId];
  unitRenderers[key] = onChange;
  if (container.dataset.unitHost !== key) {
    container.dataset.unitHost = key;
    const button = (mode, text) => `<button type="button" data-unit-key="${escapeHtml(key)}" data-unit="${mode}">${escapeHtml(text)}</button>`;
    container.innerHTML = `<div class="view-switch unit-switch" role="group" aria-label="${t`Unità di misura del grafico: in euro o in quota ${escapeHtml(base.long)}`}">${button("absolute", absoluteLabel)}${button("share", base.button)}</div><p class="unit-note" hidden></p>`;
  }
  const isShare = unitMode(key) === "share";
  container.querySelectorAll("button[data-unit]").forEach(item => {
    const active = (item.dataset.unit === "share") === isShare;
    item.classList.toggle("active", active);
    item.setAttribute("aria-pressed", String(active));
  });
  const note = container.querySelector(".unit-note");
  note.textContent = isShare ? base.note : "";
  note.hidden = !isShare;
}

function metric(label, value, note = "") {
  // Alcune metriche riportano una frase e non una cifra (il nome di un'opera, una
  // definizione): col corpo da numerone finirebbero su tre righe, più grandi del titolo.
  const wordy = String(value).length > 18 ? " class=\"wordy\"" : "";
  return `<div><span>${escapeLabel(label)}</span><b${wordy}>${escapeLabel(value)}</b>${note ? `<small>${escapeLabel(note)}</small>` : ""}</div>`;
}

function controlSelect(key, label, options, selected) {
  return `<label><span>${escapeHtml(label)}</span><select data-control="${escapeHtml(key)}">${options.map(option => {
    const value = typeof option === "object" ? option.value : option;
    const text = typeof option === "object" ? option.label : option;
    return `<option value="${escapeHtml(value)}"${String(value) === String(selected) ? " selected" : ""}>${escapeLabel(text)}</option>`;
  }).join("")}</select></label>`;
}

function explorerSelection(id, defaults) {
  state.explorerSelections[id] = { ...defaults, ...(state.explorerSelections[id] ?? {}) };
  return state.explorerSelections[id];
}

function analysisSource(role) {
  return state.analyses.source.datasets.filter(item => item.role === role).at(-1);
}

function sourceMarkup(role, customText = t`Fonte: BDAP · Ragioneria Generale dello Stato`, { respectsMode = false } = {}) {
  const source = analysisSource(role);
  const base = source ? `${escapeHtml(customText)} · <a href="${escapeHtml(source.apiUrl)}" target="_blank" rel="noreferrer">${t`apri la pubblicazione ↗`}</a>` : escapeHtml(customText);
  const note = !respectsMode && state.valueMode === "real" ? t` Questa scheda resta come pubblicata, senza rivalutazione.` : "";
  return base + note;
}

function flowMarkup(steps) {
  return `<div class="flow-steps" style="--steps:${steps.length}">${steps.map((step, index) => `<div class="flow-step${step.accent ? " accent" : ""}"><span>${escapeHtml(step.label)}</span><b>${escapeHtml(step.value)}</b><small>${escapeHtml(step.note ?? (index < steps.length - 1 ? t`passaggio successivo` : t`dato osservato`))}</small></div>`).join("")}</div>`;
}

// Barra unica a tasselli in ECharts (imposte, blocchi di spesa, costi sanità): ogni
// tassello è cliccabile con tooltip; la legenda sotto resta in HTML e continua a passare
// dal click del factory (data-stage-key), così tutte le voci hanno un bersaglio comodo.
const STACK_COLORS = [THEME.green, THEME.greenMid, THEME.blue];

function stackedBarStage(items, total, selected, key = "focus") {
  return `<div class="stack-board"><div class="stack-total"><b>${escapeHtml(formatCompactMoney(total))}</b><span>${t`tocca un colore per aprirlo`}</span></div><div class="stage-echart stack-echart" role="img" aria-label="${t`Composizione per voce`}"></div><div class="stack-legend">${items.map(item => `<button type="button" class="${item.key === selected ? "selected" : ""}" data-stage-key="${key}" data-stage-value="${escapeHtml(item.key)}">${escapeLabel(item.short ?? item.label)}</button>`).join("")}</div></div>`;
}

function mountStackedBar(stage, items, selectedKey, onSelectKey) {
  const container = stage.querySelector(".stack-echart");
  if (!window.echarts || !container) return;
  const chart = window.echarts.getInstanceByDom(container) ?? window.echarts.init(container, null, { renderer: "svg" });
  const total = items.reduce((sum, item) => sum + item.value, 0) || 1;
  // Sui contenitori stretti i nomi non stanno dentro i tasselli e si accavallano:
  // lì restano solo colori e tooltip, i nomi sono già tutti nella legenda sotto.
  const narrow = container.clientWidth > 0 && container.clientWidth < 560;
  chart.setOption({
    animation: false,
    grid: { left: 0, right: 0, top: 4, bottom: 4 },
    xAxis: { type: "value", show: false, max: total },
    yAxis: { type: "category", show: false, data: [""] },
    tooltip: {
      trigger: "item", confine: true,
      formatter: params => { const item = items[params.seriesIndex]; return `${escapeLabel(item.short ?? item.label)}: ${formatCompactMoney(item.value)} · ${decimalFormatter.format(item.value / total * 100)}%`; },
      backgroundColor: THEME.greenDark, borderWidth: 0, textStyle: { color: THEME.white, fontSize: 12 }
    },
    series: items.map((item, index) => {
      const share = item.value / total;
      return {
        name: item.short ?? item.label,
        type: "bar", stack: "totale", barWidth: 72, cursor: "pointer",
        data: [item.value],
        itemStyle: {
          color: STACK_COLORS[index % STACK_COLORS.length],
          borderColor: item.key === selectedKey ? THEME.white : THEME.onDarkBorder,
          borderWidth: item.key === selectedKey ? 3 : 1,
          borderRadius: items.length === 1 ? 18 : index === 0 ? [18, 0, 0, 18] : index === items.length - 1 ? [0, 18, 18, 0] : 0
        },
        label: {
          show: !narrow && share >= 0.16,
          color: index % STACK_COLORS.length === 2 ? THEME.ink : THEME.white,
          fontSize: 11, fontWeight: 700,
          overflow: "truncate", width: 150,
          formatter: () => item.short ?? item.label
        }
      };
    })
  });
  container._stack = { items, onSelectKey, narrow };
  container._remount = () => mountStackedBar(stage, items, selectedKey, onSelectKey);
  if (!container.dataset.stackBound) {
    container.dataset.stackBound = "1";
    chart.on("click", params => {
      const meta = container._stack;
      const item = meta.items[params.seriesIndex];
      if (item) meta.onSelectKey(item.key);
    });
    new ResizeObserver(() => {
      // Stessa guardia dei grafici a barre: l'ultima osservazione di un contenitore
      // rimosso dal DOM non deve rimontare la scena vecchia su quella nuova.
      if (!container.isConnected) return;
      chart.resize();
      const isNarrow = container.clientWidth > 0 && container.clientWidth < 560;
      if (isNarrow !== container._stack?.narrow) container._remount?.();
    }).observe(container);
  }
}

// Barre orizzontali ECharts per la scomposizione in categorie (finanziamento pensioni,
// strumenti/detentori/durate del debito). Il tocco su una barra o sulla sua etichetta
// apre la spiegazione nel riquadro sotto il grafico.
function categoryBarStage(items, selected, ariaLabel, key = "slice") {
  const total = items.reduce((sum, item) => sum + item.value, 0) || 1;
  // Il grafico ECharts e' un'immagine sola: senza questi pulsanti la scelta di una voce
  // passerebbe solo dal click, e su schermo stretto la barra mostra la sola percentuale.
  const legend = items.map(item => `<button type="button" data-stage-key="${escapeHtml(key)}" data-stage-value="${escapeHtml(item.key)}" aria-pressed="${item.key === selected.key}"><b>${escapeHtml(item.short)}</b><span>${escapeHtml(formatCompactMoney(item.value))} · ${escapeHtml(decimalFormatter.format(item.value / total * 100))}%</span></button>`).join("");
  return `<div class="stage-echart analysis-echart stage-echart-bars" role="img" aria-label="${escapeHtml(ariaLabel)}. ${escapeHtml(t`Ogni voce è anche un pulsante qui sotto, con importo e quota.`)}" style="height:${items.length * 52 + 30}px"></div><div class="bar-list-legend">${legend}</div><div class="bar-list-detail"><b>${escapeHtml(selected.short)} · ${escapeHtml(formatCompactMoney(selected.value))}</b><p>${escapeHtml(selected.label)}</p></div>`;
}

function mountCategoryBars(stage, items, selectedKey, onSelectKey) {
  const container = stage.querySelector(".stage-echart");
  if (!window.echarts || !container) return;
  const chart = window.echarts.getInstanceByDom(container) ?? window.echarts.init(container, null, { renderer: "svg" });
  const total = items.reduce((sum, item) => sum + item.value, 0) || 1;
  // Su contenitori stretti "1063,2 mld € · 34,3%" non sta né dentro né fuori dalla barra:
  // resta solo la percentuale, l'importo completo è nel riquadro di spiegazione e nei numeri sotto.
  const narrow = container.clientWidth > 0 && container.clientWidth < 520;
  chart.setOption({
    animation: false,
    grid: { left: 8, right: 12, top: 6, bottom: 6, containLabel: true },
    xAxis: { type: "value", show: false, max: total },
    yAxis: {
      type: "category", inverse: true, triggerEvent: true,
      data: items.map(item => item.short ?? item.label),
      axisLine: { show: false }, axisTick: { show: false },
      axisLabel: { color: THEME.ink, fontWeight: 700, fontSize: 12 }
    },
    tooltip: { show: false },
    series: [{
      type: "bar",
      barWidth: 24,
      cursor: "pointer",
      showBackground: true,
      backgroundStyle: { color: THEME.trackFill, borderRadius: 999 },
      data: items.map(item => {
        // L'etichetta sta fuori a destra, tranne sulle barre che occupano quasi tutta la
        // traccia, dove fuori non ci starebbe. Il confronto e' sul totale, cioe' sul fondo
        // scala dell'asse: misurandolo sulla barra piu' lunga, una barra al 20% del totale
        // finiva "dentro" pur essendo lunga pochi pixel, e a 390px l'importo si sovrapponeva
        // al nome della voce (")0,0%" su "Banche italiane").
        const inside = item.value / total > 0.72;
        return {
          value: item.value,
          itemStyle: { color: item.key === selectedKey ? THEME.italyRed : THEME.green, borderRadius: 999 },
          label: { position: inside ? "insideRight" : "right", color: inside ? THEME.white : THEME.ink, distance: inside ? 10 : 5 }
        };
      }),
      label: {
        show: true, fontWeight: 700, fontSize: 11,
        formatter: params => {
          const share = `${decimalFormatter.format(items[params.dataIndex].value / total * 100)}%`;
          return narrow ? share : `${formatCompactMoney(items[params.dataIndex].value)} · ${share}`;
        }
      }
    }, {
      // Zona di tocco invisibile larga quanto tutta la riga: una barra dell'1,8%
      // sarebbe altrimenti quasi impossibile da centrare col dito.
      type: "bar", barWidth: 24, barGap: "-100%", z: 10, cursor: "pointer",
      itemStyle: { color: "transparent" },
      label: { show: false },
      data: items.map(() => total)
    }]
  });
  container._bars = { items, onSelectKey };
  container._narrow = narrow;
  container._remount = () => mountCategoryBars(stage, items, selectedKey, onSelectKey);
  if (!container.dataset.barsBound) {
    container.dataset.barsBound = "1";
    chart.on("click", params => {
      const meta = container._bars;
      const index = params.componentType === "yAxis" ? meta.items.findIndex(item => (item.short ?? item.label) === params.value) : params.dataIndex;
      const item = meta.items[index];
      if (item) meta.onSelectKey(item.key);
    });
    new ResizeObserver(() => {
      // Quando la scena cambia il contenitore esce dal DOM ma l'osservatore scatta
      // un'ultima volta (larghezza 0): senza questa guardia rimonterebbe i dati della
      // scena vecchia sopra il grafico nuovo, che vive in un contenitore diverso.
      if (!container.isConnected) return;
      chart.resize();
      // Ruotando il telefono o ridimensionando la finestra il formato delle etichette
      // (solo percentuale vs importo completo) va ricalcolato.
      const isNarrow = container.clientWidth > 0 && container.clientWidth < 520;
      if (isNarrow !== container._narrow) container._remount?.();
    }).observe(container);
  }
}

// Le categorie economiche del bilancio hanno nomi da contabilità pubblica, in maiuscolo.
// Nel menu diventano leggibili; il nome ufficiale resta nei dati e nella fonte collegata.
const BUDGET_CATEGORY_LABELS = {
  "1": t`Stipendi dei dipendenti pubblici`,
  "2": t`Acquisti di beni e servizi`,
  "3": t`Imposte che lo Stato paga a sé stesso`,
  "4": t`Soldi girati a Regioni, Comuni e altri enti`,
  "5": t`Sussidi e trasferimenti alle famiglie`,
  "6": t`Trasferimenti alle imprese`,
  "7": t`Trasferimenti all’estero`,
  "8": t`Contributo dell’Italia al bilancio europeo`,
  "9": t`Interessi sul debito`,
  "10": t`Rimborsi d’imposta ai contribuenti`,
  "12": t`Altre spese correnti`,
  "13": t`Fondi non ancora assegnati (spesa corrente)`,
  "21": t`Opere, immobili e terreni`,
  "22": t`Contributi agli investimenti di enti pubblici`,
  "23": t`Contributi agli investimenti delle imprese`,
  "24": t`Contributi a investimenti di famiglie e no profit`,
  "25": t`Contributi a investimenti all’estero`,
  "26": t`Altri trasferimenti per investimenti`,
  "27": t`Fondi non ancora assegnati (investimenti)`,
  "31": t`Acquisto di partecipazioni e crediti`,
  "61": t`Rimborso di prestiti in scadenza`
};

const REVENUE_CATEGORY_LABELS = {
  "1": t`Imposte e tasse`,
  "2": t`Entrate non tributarie`,
  "3": t`Vendita di beni pubblici e crediti riscossi`,
  "4": t`Nuovi prestiti accesi dallo Stato`
};

function budgetCategoryLabel(item, isSpesa) {
  const map = isSpesa ? BUDGET_CATEGORY_LABELS : REVENUE_CATEGORY_LABELS;
  return map[String(item.code)] ?? tidyLabel(item.label);
}

// Spese finali ed entrate finali dai capitoli: il rendiconto per capitolo include anche
// il rimborso dei prestiti (categoria 61) e i nuovi prestiti (titolo IV), che nel resto
// del sito restano fuori dai totali "finali". Qui si sommano le voci senza quelle due.
const EXECUTION_EXCLUDED = { spesa: ["61"], entrate: ["4"] };

function executionTotals(row, isSpesa) {
  const excluded = EXECUTION_EXCLUDED[isSpesa ? "spesa" : "entrate"];
  const fields = isSpesa
    ? ["initial", "variations", "definitive", "paidCompetence", "paidResiduals"]
    : ["initial", "variations", "definitive", "assessed", "paidToTreasury", "awaitingTransfer", "awaitingCollection", "collected"];
  const totals = Object.fromEntries(fields.map(field => [field, 0]));
  for (const item of row.categories) {
    if (excluded.includes(String(item.code))) continue;
    for (const field of fields) totals[field] += item[field] ?? 0;
  }
  return totals;
}

// Pagina "Previsto e speso": i tre numeri dell'ultimo anno, per spese finali ed entrate finali.
function renderExecutionSummary() {
  const spending = state.analyses.budgetExecution.at(-1);
  const revenue = state.analyses.revenueCollection.find(row => row.year === spending.year) ?? state.analyses.revenueCollection.at(-1);
  const out = executionTotals(spending, true);
  const inc = executionTotals(revenue, false);
  // La terza tessera porta il pagato di sola competenza, cioè la stessa base su cui è calcolato
  // "rimasto sulla carta": con il pagato comprensivo di arretrati la sottrazione che il lettore
  // fa a mente non tornava (941,6 meno 884,3 fa 57,3, ma la riga sotto dichiarava 97,6). Gli
  // arretrati e il totale di cassa restano, dichiarati, nel sottotitolo della tessera.
  const paid = out.paidCompetence + out.paidResiduals;
  const unspent = out.definitive - out.paidCompetence;
  const unspentShare = out.definitive ? unspent / out.definitive * 100 : null;
  const uncollected = inc.assessed - inc.collected;
  const uncollectedShare = inc.assessed ? uncollected / inc.assessed * 100 : null;
  const shortfall = inc.definitive - inc.collected;
  const card = (kicker, cells, note) => `<article class="execution-card"><p class="analysis-number">${kicker}</p><div class="execution-grid">${cells.map(([label, value, small]) => `<div><span>${label}</span><b>${escapeHtml(value)}</b><small>${small}</small></div>`).join("")}</div><p>${note}</p></article>`;
  const spendingNote = (unspentShare === null ? "" : t`Rimasto sulla carta: ${formatBillions(unspent)}, cioè ${decimalFormatter.format(unspentShare)} euro ogni 100 autorizzati non sono stati pagati nell’anno. `)
    + t`Somme e scarti sono calcoli del portale.`;
  // Le entrate usano la stessa terna della spesa (legge di bilancio, autorizzato, incassato).
  // Con l'accertato al centro la sequenza a schermo era 728,8 poi 783,2 poi 728,4: primo e
  // ultimo numero quasi uguali, e il lettore ne ricavava che lo Stato ha incassato esattamente
  // quanto previsto. Accertato e versato stanno nella riga di lettura, dove c'è spazio per
  // spiegarli invece di infilarli nel testo piccolo di una casella.
  const revenueNote = t`Accertato, cioè il diritto a incassare maturato nell’anno: ${formatBillions(inc.assessed)}. `
    + (uncollectedShare === null ? "" : t`Di questi, ${decimalFormatter.format(uncollectedShare)} euro ogni 100 non sono ancora entrati in cassa. `)
    + (shortfall >= 0
      ? t`La riscossione resta ${formatBillions(shortfall)} sotto quanto il bilancio prevedeva a fine anno. `
      : t`La riscossione supera di ${formatBillions(-shortfall)} quanto il bilancio prevedeva a fine anno. `)
    + t`Dei soldi riscossi, ${formatBillions(inc.paidToTreasury)} sono già arrivati in Tesoreria (il conto dello Stato in Banca d’Italia) e ${formatBillions(inc.awaitingTransfer)} sono ancora per strada. Somme e scarti sono calcoli del portale.`;
  elements.executionSummary.innerHTML = card(
    t`Spese finali · ${spending.year}`,
    [
      [t`Legge di bilancio`, formatBillions(out.initial), t`previsione iniziale, votata dal Parlamento`],
      [t`Autorizzato`, formatBillions(out.definitive), t`previsione definitiva, dopo le variazioni in corso d’anno`],
      [t`Pagato nell’anno`, formatBillions(out.paidCompetence), t`più ${formatBillions(out.paidResiduals)} di impegni di anni precedenti saldati adesso: ${formatBillions(paid)} in tutto`]
    ],
    spendingNote
  ) + card(
    t`Entrate finali · ${revenue.year}`,
    [
      [t`Legge di bilancio`, formatBillions(inc.initial), t`previsione iniziale, votata dal Parlamento`],
      [t`Autorizzato`, formatBillions(inc.definitive), t`previsione definitiva, dopo le variazioni in corso d’anno`],
      [t`Riscosso`, formatBillions(inc.collected), t`incassato davvero nell’anno`]
    ],
    revenueNote
  );
  // Due schede, due pubblicazioni: chi vuole verificare i numeri delle entrate non deve
  // finire sul rendiconto delle spese, quindi i link stanno tutti e due qui.
  const publicationLink = (role, label) => {
    const source = analysisSource(role);
    return source ? ` · <a href="${escapeHtml(source.apiUrl)}" target="_blank" rel="noreferrer">${escapeHtml(label)}</a>` : "";
  };
  elements.executionBoundary.innerHTML = escapeHtml(t`Somme dei capitoli del rendiconto ${spending.year} pubblicato dal MEF; spese finali ed entrate finali come nel resto del sito (senza rimborso e accensione di prestiti). Le somme, gli scarti e le percentuali sono calcoli del portale, fatti sui valori pieni: una sottrazione fra i numeri arrotondati qui sopra può discostarsi di 0,1.`)
    + " " + escapeHtml(t`Fonte: BDAP · Ragioneria Generale dello Stato`)
    + publicationLink("budget-execution", t`apri la pubblicazione sulle spese ↗`)
    + publicationLink("revenue-collection", t`apri la pubblicazione sulle entrate ↗`);
}

function renderBudgetExplorer() {
  const defaults = { year: state.analyses.budgetExecution.at(-1).year, category: "total", mode: "spesa" };
  const selection = explorerSelection("budget", defaults);
  const isSpesa = selection.mode !== "entrate";
  const rows = isSpesa ? state.analyses.budgetExecution : state.analyses.revenueCollection;
  const row = rows.find(item => item.year === Number(selection.year)) ?? rows.at(-1);
  const categories = row.categories.filter(item => isSpesa ? item.definitive > 0 : (item.definitive > 0 || item.assessed > 0));
  const data = selection.category === "total" ? executionTotals(row, isSpesa) : categories.find(item => item.code === selection.category) ?? executionTotals(row, isSpesa);
  const controls = controlSelect("mode", t`Ambito`, [{ value: "spesa", label: t`Spesa` }, { value: "entrate", label: t`Entrate` }], selection.mode)
    + controlSelect("year", t`Anno`, [...rows].reverse().map(item => item.year), row.year)
    + controlSelect("category", isSpesa ? t`Voce` : t`Entrata`, [{ value: "total", label: isSpesa ? t`Tutte le spese finali` : t`Tutte le entrate finali` }, ...categories.map(item => ({ value: item.code, label: budgetCategoryLabel(item, isSpesa) }))], selection.category);
  // Le tessere sotto il percorso vanno lette anche da sole: sul telefono il menu che sceglie
  // anno e voce è già fuori schermo quando si arriva ai numeri, quindi l'anno entra
  // nell'etichetta e la voce nella nota della prima tessera.
  const scopeItem = selection.category === "total" ? null : categories.find(item => item.code === selection.category);
  const scopeLabel = scopeItem ? budgetCategoryLabel(scopeItem, isSpesa) : (isSpesa ? t`tutte le spese finali` : t`tutte le entrate finali`);
  // Una differenza calcolata sui valori pieni e stampata arrotondata non coincide sempre con
  // la sottrazione dei due numeri arrotondati a schermo: lo diciamo invece di far dubitare
  // il lettore, e non ricalcoliamo lo scarto sugli arrotondati (falserebbe la cifra vera).
  const roundingNote = t` Le differenze sono calcolate sui valori pieni: una sottrazione fra i numeri arrotondati a schermo può discostarsi di 0,1.`;
  if (isSpesa) {
    const realization = data.definitive ? data.paidCompetence / data.definitive * 100 : null;
    const unspent = data.definitive - data.paidCompetence;
    return {
      title: t`Lo Stato ha speso quanto aveva previsto?`,
      lead: t`Seguiamo i soldi dal piano di inizio anno fino ai pagamenti effettivi.`,
      controls,
      // Ogni tappa porta una nota vera: il ripiego "passaggio successivo" descriveva la
      // freccia e non la cifra sopra, e "dato osservato" sulla sola ultima casella faceva
      // sembrare previsioni anche le altre.
      stage: flowMarkup([
        { label: t`Previsione iniziale`, value: formatCompactMoney(data.initial), note: t`votata dal Parlamento` },
        { label: t`Variazioni`, value: formatCompactMoney(data.variations, { signed: true }), note: data.variations >= 0 ? t`aggiunte durante l’anno` : t`riduzioni durante l’anno` },
        { label: t`Previsione definitiva`, value: formatCompactMoney(data.definitive), note: t`dopo le variazioni in corso d’anno` },
        { label: t`Pagato nell’anno`, value: formatCompactMoney(data.paidCompetence), note: t`uscito davvero dalle casse`, accent: true }
      ]),
      readout: metric(t`Quota pagata · ${row.year}`, Number.isFinite(realization) ? `${decimalFormatter.format(realization)}%` : t`n.d.`, t`pagato diviso previsione definitiva su ${scopeLabel}: calcolo del portale`) + metric(t`Rimasto sulla carta · ${row.year}`, formatCompactMoney(unspent, { signed: false }), t`previsione definitiva meno pagato nell’anno: calcolo del portale`) + metric(t`Arretrati pagati · ${row.year}`, formatCompactMoney(data.paidResiduals), t`impegni presi negli anni scorsi e saldati adesso: si sommano al pagato nell’anno, che con loro arriva a ${formatCompactMoney(data.paidCompetence + data.paidResiduals)}`),
      // La frase che il lettore cercherebbe da solo con una sottrazione: la facciamo noi.
      boundary: (unspent > 0 && data.definitive > 0
        ? t`Di ${formatCompactMoney(data.definitive)} previsti a fine anno ne sono stati pagati ${formatCompactMoney(data.paidCompetence)}: ${decimalFormatter.format(unspent / data.definitive * 100)} euro ogni 100 sono rimasti sulla carta. `
        : "")
        + t`Spendere meno del previsto non significa automaticamente risparmiare: può indicare efficienza, rinvio o mancata attuazione.`
        + (selection.category === "total" ? t` “Tutte le spese finali” lascia fuori il rimborso dei prestiti in scadenza, che trovi come voce a sé: sono le stesse spese finali del resto del sito.` : "")
        + roundingNote,
      source: sourceMarkup("budget-execution", t`Fonte: BDAP · Ragioneria Generale dello Stato; quota pagata e rimasto sulla carta sono calcoli del portale`)
    };
  }
  const collectionShare = data.assessed ? data.collected / data.assessed * 100 : null;
  const assessedGap = data.assessed - data.definitive;
  return {
    title: t`Lo Stato incassa ciò che accerta di dover incassare?`,
    lead: t`Accertato, riscosso, versato: quanto resta sulla carta a ogni passaggio.`,
    controls,
    stage: flowMarkup([
      { label: t`Previsione definitiva`, value: formatCompactMoney(data.definitive), note: t`quanto il bilancio prevedeva a fine anno` },
      { label: t`Accertato`, value: formatCompactMoney(data.assessed), note: t`il diritto a incassare maturato nell’anno` },
      { label: t`Riscosso`, value: formatCompactMoney(data.collected), note: t`incassato davvero nell’anno` },
      { label: t`Versato`, value: formatCompactMoney(data.paidToTreasury), note: t`arrivato in Tesoreria`, accent: true }
    ]),
    // Stesso ordine e stessa grammatica del ramo Spesa: il rapporto per primo, con un nome
    // e non una formula, così cambiando Ambito il numero confrontabile resta al suo posto.
    readout: metric(t`Quota riscossa · ${row.year}`, collectionShare === null ? t`n.d.` : `${decimalFormatter.format(collectionShare)}%`, t`riscosso diviso accertato su ${scopeLabel}: calcolo del portale`) + metric(t`Accertato ma non riscosso · ${row.year}`, formatCompactMoney(data.awaitingCollection), t`maturato nell’anno e non ancora entrato in cassa`) + metric(t`Riscosso ma non versato · ${row.year}`, formatCompactMoney(data.awaitingTransfer), t`già incassato, non ancora in Tesoreria (il conto dello Stato in Banca d’Italia)`),
    boundary: (collectionShare === null
      ? ""
      : t`Di ${formatCompactMoney(data.assessed)} accertati ne sono stati riscossi ${formatCompactMoney(data.collected)}: ${decimalFormatter.format(100 - collectionShare)} euro ogni 100 non sono stati riscossi nell’anno. `)
      // Il primo passaggio del percorso sale invece di scendere, e succede quasi ogni anno:
      // se non lo diciamo la freccia fa credere che a ogni tappa si perda qualcosa.
      + (data.definitive > 0 && assessedGap !== 0
        ? (assessedGap > 0
          ? t`L’accertato supera di ${formatCompactMoney(assessedGap)} la previsione definitiva: il diritto a incassare maturato nell’anno non è un tetto di bilancio, quindi il primo passaggio del percorso può salire. `
          : t`L’accertato resta ${formatCompactMoney(-assessedGap)} sotto la previsione definitiva. `)
        : "")
      + t`Le somme da riscuotere non coincidono con l’evasione: contano tempi, residui e regole di contabilizzazione.`
      + (selection.category === "total" ? t` “Tutte le entrate finali” lascia fuori i nuovi prestiti accesi dallo Stato, che trovi come voce a sé: sono le stesse entrate finali del resto del sito.` : "")
      + roundingNote,
    source: sourceMarkup("revenue-collection", t`Fonte: BDAP · Ragioneria Generale dello Stato; il riscosso è la somma di versato e rimasto da versare, e la quota riscossa è un calcolo del portale`)
  };
}

// I macroaggregati del rendiconto arrivano col nome tecnico e con l'abbreviazione
// "c/capitale": nelle bolle li scriviamo in italiano corrente, e la riga di lettura
// tiene visibile il nome ufficiale ("Nel rendiconto: …") come nella ricevuta delle tasse.
const SPENDING_MACRO_LABELS = {
  "currentSpending:1": t`Funzionamento dello Stato`,
  "currentSpending:2": t`Interventi e trasferimenti`,
  "currentSpending:5": t`Oneri comuni di parte corrente`,
  "currentSpending:7": t`Interessi e oneri sul debito`,
  "capitalSpending:3": t`Investimenti`,
  "capitalSpending:4": t`Altre spese in conto capitale`,
  "capitalSpending:10": t`Oneri comuni in conto capitale`
};

function anomalyRows(year, measure) {
  const series = state.displaySeries;
  const index = series.findIndex(row => row.year === year);
  if (index < 1) return [];
  const currentDrivers = driverChanges(series[index], series[index - 1], measure);
  return currentDrivers.map(driver => {
    const history = [];
    for (let cursor = 1; cursor < index; cursor += 1) {
      const found = driverChanges(series[cursor], series[cursor - 1], measure).find(item => item.key === driver.key);
      if (found) history.push(found.delta);
    }
    const mean = history.length ? history.reduce((sum, value) => sum + value, 0) / history.length : 0;
    const variance = history.length ? history.reduce((sum, value) => sum + (value - mean) ** 2, 0) / history.length : 0;
    const deviation = Math.sqrt(variance);
    const score = deviation > 0 ? Math.abs(driver.delta - mean) / deviation : 0;
    const share = Math.abs(driver.delta) / Math.max(series[index].actual[measure], 1);
    const readableLabel = SPENDING_MACRO_LABELS[driver.key];
    return { ...driver, officialLabel: driver.label, label: readableLabel ?? driver.label, score, share, historyCount: history.length, attention: score * Math.sqrt(share * 100) };
  }).filter(item => item.historyCount >= 3).sort((a, b) => b.attention - a.attention);
}

function renderAnomaliesExplorer() {
  const years = state.displaySeries.slice(4).map(item => item.year);
  const selection = explorerSelection("anomalies", { year: years.at(-1), measure: "finalSpending", focus: null });
  const items = anomalyRows(Number(selection.year), selection.measure).slice(0, 7);
  const focus = items.find(item => item.key === selection.focus) ?? items[0];
  const maximum = Math.max(...items.map(item => item.attention), 1);
  const bubbleMarkup = item => {
    // Pavimento più alto del cerchio: il nome della voce sta dentro la bolla e a 95px,
    // con il corpo del testo portato a una misura leggibile, usciva dal bordo.
    const size = 110 + item.attention / maximum * 75;
    return `<button type="button" class="data-bubble ${item.delta >= 0 ? "up" : "down"}${item.key === focus?.key ? " selected" : ""}" style="--size:${size}px" data-stage-key="focus" data-stage-value="${escapeHtml(item.key)}"><b>${escapeHtml(formatCompactMoney(item.delta, { signed: true }))}</b><span>${escapeLabel(item.label)}</span></button>`;
  };
  const increases = items.filter(item => item.delta >= 0);
  const decreases = items.filter(item => item.delta < 0);
  const bubbleGroup = (label, group) => group.length
    ? `<div class="bubble-group"><p>${label}</p><div class="bubble-field">${group.map(bubbleMarkup).join("")}</div></div>`
    : "";
  // Il diametro non misura solo lo scostamento: è attention = scostamento × peso sul conto.
  // Dirne solo metà faceva sembrare rotta la scheda, perché la bolla più grande può essere
  // quella che il riquadro di lettura dichiara "vicino al solito".
  const bubbles = `<p class="bubble-note">${t`Il cerchio è grande quanto il movimento è insolito per quella voce e quanto pesa sul bilancio: è un punteggio calcolato dal portale, non la cifra in euro. Apri una bolla per leggerne i numeri.`} ${t`Mostriamo le sette voci col punteggio più alto, fra quelle che hanno alle spalle almeno tre variazioni annuali.`}</p><div class="bubble-columns">${bubbleGroup(t`In aumento`, increases)}${bubbleGroup(t`In calo`, decreases)}</div>`;
  const tierFor = item => item.score >= 3 ? t`Molto insolito` : item.score >= 2 ? t`Piuttosto insolito` : t`Vicino al solito`;
  const tier = focus ? tierFor(focus) : null;
  const headline = items[0];
  const headlineClaim = headline
    ? headline.score >= 2
      ? t`Un movimento molto lontano dal solito di questa voce: ${decimalFormatter.format(headline.score)} volte la sua oscillazione abituale.`
      : t`Grande in euro, ma nella norma per questa voce: ${decimalFormatter.format(headline.score)} volte la sua oscillazione abituale.`
    : null;
  return {
    // headline è items[0], cioè la voce col punteggio più alto: non è quasi mai la voce
    // che si è mossa di più in euro, e dirlo era un'affermazione falsa stampata come fatto.
    lead: headline
      ? t`Nel ${selection.year} la voce col punteggio più alto è “${headline.label}”: ${formatCompactMoney(headline.delta, { signed: true })}. ${headlineClaim}`
      : t`Qui mettiamo in evidenza le voci che quest’anno sono cambiate molto più del loro solito.`,
    controls: controlSelect("year", t`Anno`, [...years].reverse(), selection.year) + controlSelect("measure", t`Conto`, [{ value: "finalSpending", label: t`Spese finali` }, { value: "finalRevenue", label: t`Entrate finali` }], selection.measure),
    stage: bubbles,
    readout: focus ? metric(t`Movimento`, formatCompactMoney(focus.delta, { signed: true }), focus.officialLabel !== focus.label ? t`Nel rendiconto: ${focus.officialLabel}` : focus.label) + metric(t`Quanto è insolito`, tier, t`${decimalFormatter.format(focus.score)}× la variazione tipica di questa voce · punteggio della bolla ${decimalFormatter.format(focus.attention)}`) + metric(t`Peso sul totale`, `${decimalFormatter.format(focus.share * 100)}%`, t`quanto pesa il movimento sul totale del conto scelto`) : metric(t`Risultato`, t`Nessun segnale`, t`storia insufficiente`),
    boundary: t`Insolito non significa sbagliato o sprecato. Il punteggio è un calcolo del portale: combina la distanza dalla storia della voce e il suo peso sul bilancio. Nei primi anni disponibili nasce da pochissime variazioni ed è quindi poco affidabile, e i cambi di classificazione possono ancora influire.${state.valueMode === "real" ? t` Valori corretti per l’inflazione.` : t` Un’inflazione alta può far sembrare insolito un anno che non lo è: prova “Rivalutato a oggi”, l’interruttore nella barra della scheda del rendiconto, in cima alla pagina.`}`,
    source: sourceMarkup("budget-execution", t`Elaborazione su Rendiconto generale dello Stato`, { respectsMode: true })
  };
}

function netGroupItems(items) {
  const EPS = 1;
  const byKey = new Map();
  for (const item of items) {
    const key = `${item.code}:${item.label}`;
    if (!byKey.has(key)) byKey.set(key, { key, code: item.code, label: item.label, inferred: Boolean(item.inferred), value: 0 });
    byKey.get(key).value += item.value;
  }
  const entries = [...byKey.values()];
  // MEF sometimes republishes a category through two files; the sync script marks its own
  // reconciliation line with code "reconciliation" so it nets here without label-matching.
  const negatives = entries.filter(item => item.value < -EPS).sort((a, b) => a.value - b.value);
  const positiveCandidate = () => entries.filter(item => !item.inferred && item.value > EPS).sort((a, b) => b.value - a.value)[0];
  for (const negative of negatives) {
    const tolerance = Math.max(2, Math.abs(negative.value) * 1e-6);
    const exactMatch = entries.find(item => !item.inferred && Math.abs(item.value + negative.value) <= tolerance);
    if (exactMatch) {
      exactMatch.value = 0;
      negative.value = 0;
      continue;
    }
    let residual = -negative.value;
    while (residual > EPS) {
      const top = positiveCandidate();
      if (!top) break;
      const cut = Math.min(top.value, residual);
      top.value -= cut;
      residual -= cut;
    }
    negative.value = -residual;
  }
  return entries.filter(item => item.value > EPS).map(({ key, code, label, value, inferred }) => ({ key, code, label, value, inferred }));
}

function netTaxGroups(taxGroups) {
  const netted = [];
  for (const [group, values] of Object.entries(taxGroups)) {
    netted.push(...netGroupItems(values).map(item => ({ ...item, group })));
  }
  return netted;
}

function taxItems(row) {
  const items = netTaxGroups(row.deepDetails?.taxRevenue ?? {}).sort((a, b) => b.value - a.value);
  if (items.length) return items;
  return (row.details?.taxRevenue ?? []).map(item => ({ key: item.code, ...item }));
}

const taxCategoryExplainers = {
  irpef: t`La principale imposta sul reddito delle persone: si paga a scaglioni su stipendi, pensioni e altri redditi individuali.`,
  ires: t`L’imposta sul reddito delle società: colpisce l’utile di imprese e altri enti, non i redditi delle persone fisiche.`,
  "sostitutive-redditi": t`Imposte che sostituiscono l’IRPEF o l’IRES ordinarie per specifici redditi, come cedolari secche o regimi agevolati.`,
  "altre-redditi": t`Altre imposte dirette minori su patrimonio e reddito, raggruppate perché singolarmente di peso ridotto.`,
  "condoni-redditi": t`Gettito da sanatorie e condoni fiscali su imposte dirette: un’entrata straordinaria, non strutturale.`,
  iva: t`L’imposta sul valore aggiunto: si paga sulla maggior parte degli acquisti di beni e servizi, non solo sui redditi.`,
  "registro-bollo": t`Imposte su atti, contratti e documenti: registrazione di compravendite, bolli su conti e documenti ufficiali.`,
  "altre-affari": t`Altre imposte indirette minori sugli scambi economici, raggruppate perché singolarmente di peso ridotto.`,
  "condoni-affari": t`Gettito da sanatorie e condoni fiscali su imposte indirette: un’entrata straordinaria, non strutturale.`,
  "accise-energia": t`Accise su benzina, gasolio e altri prodotti energetici: incluse nel prezzo pagato alla pompa o in bolletta.`,
  "altre-accise": t`Altre accise su produzione e consumi (es. tabacchi, alcolici), raggruppate perché singolarmente di peso ridotto.`,
  monopoli: t`Gettito dai monopoli di Stato, storicamente legato a tabacchi e gestioni riservate.`,
  giochi: t`Prelievo su scommesse, lotterie e apparecchi da intrattenimento.`,
  "5:tasse-e-imposte-da-attivita-di-gioco": t`Prelievo su scommesse, lotterie e apparecchi da intrattenimento.`
};


function renderTaxesExplorer() {
  const series = state.accounts.series;
  const selection = explorerSelection("taxes", { year: series.at(-1).year, focus: null });
  const index = series.findIndex(item => item.year === Number(selection.year));
  const row = series[index] ?? series.at(-1);
  const previous = series[index - 1];
  const allItems = taxItems(row);
  const items = allItems.length > 9
    ? [...allItems.slice(0, 8), { key: "other-taxes", code: "other-taxes", label: t`Altre imposte`, value: allItems.slice(8).reduce((sum, item) => sum + item.value, 0) }]
    : allItems;
  const focus = items.find(item => item.key === selection.focus) ?? items[0];
  const previousFocus = previous && focus?.key !== "other-taxes" ? taxItems(previous).find(item => item.code === focus?.code || item.label === focus?.label) : null;
  const parentCategory = focus?.group ? row.details.taxRevenue.find(item => item.code === focus.group) : null;
  const explainer = focus ? taxCategoryExplainers[focus.code] : null;
  const categoryPanel = focus && (parentCategory || explainer) ? `<div class="tax-category-panel">${parentCategory ? `<p class="tax-category-label">${escapeHtml(parentCategory.label)} <span>${escapeHtml(formatCompactMoney(parentCategory.value))}</span></p>` : ""}${explainer ? `<p>${escapeHtml(explainer)}</p>` : ""}</div>` : "";
  return {
    controls: controlSelect("year", t`Anno`, [...series].reverse().map(item => item.year), row.year),
    stage: stackedBarStage(items, row.actual.taxRevenue, focus?.key) + categoryPanel,
    mount: stage => mountStackedBar(stage, items, focus?.key, key => {
      selection.focus = key;
      renderExplorer();
    }),
    readout: focus ? metric(t`Voce scelta`, formatCompactMoney(focus.value), focus.label) + metric(t`Peso`, `${decimalFormatter.format(focus.value / row.actual.taxRevenue * 100)}%`, t`delle entrate tributarie`) + metric(t`Dal ${previous?.year ?? t`n.d.`}`, previousFocus ? formatCompactMoney(focus.value - previousFocus.value, { signed: true }) : t`n.d.`, previousFocus ? formatPercent(changePercent(focus.value, previousFocus.value)) : t`non confrontabile`) : "",
    boundary: t`La composizione del gettito non dice chi sostiene davvero il carico fiscale: per famiglie e imprese servirebbero dati più dettagliati, che qui non ci sono.`,
    source: sourceMarkup("revenue-collection", t`Rendiconto generale dello Stato`)
  };
}

function spendingBlocks(row) {
  const items = [...(row.details?.currentSpending ?? []), ...(row.details?.capitalSpending ?? [])];
  const blocks = [
    { key: "operations", label: t`Funzionamento`, pattern: /^funzionamento$/i },
    { key: "transfers", label: t`Trasferimenti`, pattern: /^interventi$/i },
    { key: "interest", label: t`Interessi`, pattern: /oneri del debito/i },
    { key: "investment", label: t`Investimenti`, pattern: /^investimenti$/i }
  ].map(block => ({ ...block, value: 0 }));
  let other = 0;
  for (const item of items) {
    const block = blocks.find(candidate => candidate.pattern.test(item.label));
    if (block) block.value += item.value;
    else other += item.value;
  }
  return [...blocks, { key: "other", label: t`Altre voci`, value: other }].filter(item => item.value > 0);
}

function renderRigidityExplorer() {
  const series = state.accounts.series;
  const selection = explorerSelection("rigidity", { year: series.at(-1).year, rate: 5, focus: "operations" });
  const row = series.find(item => item.year === Number(selection.year)) ?? series.at(-1);
  const items = spendingBlocks(row);
  const focus = items.find(item => item.key === selection.focus) ?? items[0];
  const lessFlexible = items.filter(item => ["operations", "transfers", "interest"].includes(item.key)).reduce((sum, item) => sum + item.value, 0);
  const scenarioBase = row.actual.finalSpending - lessFlexible;
  const scenarioSaving = scenarioBase * Number(selection.rate) / 100;
  const controls = controlSelect("year", t`Anno`, [...series].reverse().map(item => item.year), row.year) + `<label><span>${t`Scenario: −${escapeHtml(selection.rate)}%`}</span><input type="range" min="0" max="20" step="1" value="${escapeHtml(selection.rate)}" data-control="rate"></label>`;
  return {
    controls,
    stage: stackedBarStage(items, row.actual.finalSpending, focus.key),
    mount: stage => mountStackedBar(stage, items, focus.key, key => {
      selection.focus = key;
      renderExplorer();
    }),
    readout: metric(t`Meno flessibili`, `${decimalFormatter.format(lessFlexible / row.actual.finalSpending * 100)}%`, t`già impegnati in funzionamento, interessi e trasferimenti, prima di ogni decisione`) + metric(t`Blocco scelto`, formatCompactMoney(focus.value), focus.label) + metric(t`Effetto dello scenario`, formatCompactMoney(-scenarioSaving, { signed: true }), t`tagliando solo la spesa flessibile (${decimalFormatter.format(scenarioBase / row.actual.finalSpending * 100)}% del totale)`),
    boundary: t`È una lente contabile, non un elenco di spese buone o cattive. Lo scenario applica la stessa percentuale al blocco restante e non è una proposta di taglio. Quanto costeranno in futuro pensioni e interessi non è stimabile con questi soli dati: servirebbero demografia, occupazione e regole non presenti nel rendiconto.`,
    source: sourceMarkup("budget-execution", t`Elaborazione sul Rendiconto generale dello Stato`)
  };
}

function overlapDays(government, year) {
  const start = Math.max(Date.parse(government.start), Date.parse(`${year}-01-01T00:00:00Z`));
  const end = Math.min(government.end ? Date.parse(government.end) : Date.now(), Date.parse(`${year + 1}-01-01T00:00:00Z`));
  return Math.max(0, end - start);
}

function governmentRows(government) {
  return state.displaySeries.filter(row => overlapDays(government, row.year) === Math.max(...state.analyses.governments.map(item => overlapDays(item, row.year))));
}

function governmentCard(government, measure) {
  const rows = governmentRows(government);
  if (!rows.length) return { government, rows, first: null, last: null, cagr: null };
  const first = rows[0].actual[measure];
  const last = rows.at(-1).actual[measure];
  const cagr = rows.length > 1 && first > 0 ? (Math.pow(last / first, 1 / (rows.length - 1)) - 1) * 100 : null;
  return { government, rows, first, last, cagr };
}

function renderGovernmentsExplorer() {
  const available = state.analyses.governments.filter(item => governmentRows(item).length);
  const defaults = { first: available.at(-2)?.id ?? available[0].id, second: available.at(-1).id, measure: "finalSpending" };
  const selection = explorerSelection("governments", defaults);
  const firstGovernment = available.find(item => item.id === selection.first) ?? available.at(-2);
  const secondGovernment = available.find(item => item.id === selection.second) ?? available.at(-1);
  const first = governmentCard(firstGovernment, selection.measure);
  const second = governmentCard(secondGovernment, selection.measure);
  const options = available.map(item => ({ value: item.id, label: item.name }));
  const card = item => `<div class="flow-step${item === second ? " accent" : ""}"><span>${escapeHtml(item.government.name)} · ${item.rows[0]?.year ?? t`n.d.`}–${item.rows.at(-1)?.year ?? t`n.d.`}</span><b>${escapeHtml(formatCompactMoney(item.last))}</b><small>${Number.isFinite(item.cagr) ? t`${escapeHtml(formatPercent(item.cagr))} medio annuo` : t`un solo anno fiscale`}</small></div>`;
  return {
    controls: controlSelect("first", t`Primo periodo`, options, firstGovernment.id) + controlSelect("second", t`Secondo periodo`, options, secondGovernment.id) + controlSelect("measure", t`Misura`, [{ value: "finalSpending", label: t`Spese finali` }, { value: "finalRevenue", label: t`Entrate finali` }, { value: "interestSpending", label: t`Interessi` }], selection.measure),
    stage: `<div class="flow-steps" style="--steps:2">${card(first)}${card(second)}</div>`,
    readout: metric(firstGovernment.name, Number.isFinite(first.cagr) ? formatPercent(first.cagr) : t`n.d.`, t`variazione media annua`) + metric(secondGovernment.name, Number.isFinite(second.cagr) ? formatPercent(second.cagr) : t`n.d.`, t`variazione media annua`) + metric(t`Differenza finale`, formatCompactMoney((second.last ?? 0) - (first.last ?? 0), { signed: true }), valueModeNote()),
    boundary: t`Ogni anno è assegnato al governo in carica per più giorni. Il primo bilancio può essere ereditato; shock esterni e composizione del Parlamento non sono attribuiti automaticamente al governo.${state.valueMode === "real" ? t` Valori corretti per l’inflazione: periodi lontani nel tempo restano confrontabili a parità di potere d’acquisto.` : t` Sono euro come pubblicati: per periodi con inflazione molto diversa, prova “Rivalutato a oggi” qui sopra.`}`,
    source: t`Rendiconto generale dello Stato · <a href="${escapeHtml(state.analyses.source.governments[0])}" target="_blank" rel="noreferrer">cronologia ufficiale dei governi ↗</a>`
  };
}

function renderWorksExplorer() {
  const regions = state.analyses.works;
  const selection = explorerSelection("works", { region: regions[0].code, project: "total" });
  const region = regions.find(item => item.code === selection.region) ?? regions[0];
  const project = selection.project === "total" ? null : region.topProjects.find(item => item.key === selection.project);
  const data = project ?? region;
  const realizedBase = project ? project.realized + project.remaining : region.realized + region.remaining;
  return {
    controls: controlSelect("region", t`Territorio`, regions.map(item => ({ value: item.code, label: item.label })), region.code) + controlSelect("project", t`Opera`, [{ value: "total", label: t`Tutte le opere` }, ...region.topProjects.map(item => ({ value: item.key, label: item.title }))], project?.key ?? "total"),
    stage: flowMarkup([
      { label: t`Finanziamenti`, value: formatCompactMoney(data.funding) },
      { label: t`Costo pianificato`, value: formatCompactMoney(data.plannedCost) },
      { label: t`Realizzato`, value: formatCompactMoney(data.realized) },
      { label: t`Pagato`, value: formatCompactMoney(data.paid), accent: true }
    ]),
    readout: project
      ? metric(t`Opera`, project.title, project.cup ? t`CUP ${project.cup}` : project.status) + metric(t`Avanzamento`, realizedBase ? `${decimalFormatter.format(project.realized / realizedBase * 100)}%` : t`n.d.`, t`quota già realizzata sul totale dell’opera (fatto più da fare)`) + metric(t`Fine`, project.actualEnd || project.expectedEnd || t`n.d.`, project.actualEnd ? t`data effettiva` : t`data prevista`)
      : metric(t`Progetti collegati`, numberFormatter.format(region.projectCount), t`tramite CUP`) + metric(t`Conclusi`, numberFormatter.format(region.completedCount), `${region.projectCount ? decimalFormatter.format(region.completedCount / region.projectCount * 100) : "0"}%`) + metric(t`Oltre la data prevista`, numberFormatter.format(region.delayedCount), t`senza fine effettiva registrata`),
    boundary: t`Gli aggregati collegano programmazione, avanzamento e pagamenti. Una data superata non basta a dire che il ritardo sia colpa dell’amministrazione.`,
    source: sourceMarkup("works-projects", t`Monitoraggio opere pubbliche`)
  };
}

function municipalityKey(item) {
  return `${item.provinceCode}-${item.municipalityCode}`;
}

function renderTerritoriesExplorer() {
  const data = state.analyses.territories;
  const defaultMunicipality = data.municipalities.find(item => item.name.toUpperCase() === "ROMA CAPITALE") ?? data.municipalities[0];
  const selection = explorerSelection("territories", { region: defaultMunicipality.regionCode, municipality: municipalityKey(defaultMunicipality) });
  const municipalities = data.municipalities.filter(item => item.regionCode === selection.region).sort((a, b) => a.name.localeCompare(b.name, "it"));
  const municipality = municipalities.find(item => municipalityKey(item) === selection.municipality) ?? municipalities[0];
  const position = Math.max(1, Math.min(99, municipality.percentile));
  const regionOptions = data.regions.map(value => ({ value, label: data.regionLabels?.[value] ?? state.analyses.works.find(item => item.code === value)?.label ?? t`Regione ${value}` }));
  const unavailable = data.coverage?.unavailableRegionCodes.map(code => data.regionLabels?.[code] ?? code).join(", ");
  return {
    controls: controlSelect("region", t`Regione`, regionOptions, selection.region) + controlSelect("municipality", t`Comune`, municipalities.map(item => ({ value: municipalityKey(item), label: item.name })), municipalityKey(municipality)),
    stage: `<div class="meter-board"><div class="big-story-number"><b>${escapeHtml(formatCompactMoney(municipality.perCapita))}</b><span>${t`pagamenti per abitante nel ${data.year}`}</span></div><div class="meter-line"><div class="meter-marker" style="left:${position}%"><b>${ordinal(municipality.percentile)}</b></div></div><div class="meter-labels"><span>${t`meno dei pari`}</span><span>${escapeHtml(municipality.band)}</span><span>${t`più dei pari`}</span></div></div>`,
    readout: metric(t`Comune`, municipality.name, municipality.provinceShort) + metric(t`Pagamenti`, formatCompactMoney(municipality.total), t`${numberFormatter.format(municipality.population)} abitanti`) + metric(t`Posizione`, t`${ordinal(municipality.percentile)} percentile`, municipality.band),
    boundary: t`Il confronto usa Comuni della stessa fascia di popolazione. Più spesa non significa automaticamente servizi migliori; qui osserviamo solo i pagamenti di cassa. Copertura ${data.coverage?.includedRegions ?? data.regions.length}/${data.coverage?.requestedRegions ?? data.regions.length} regioni${unavailable ? t`; escluse per dati di dicembre o popolazione mancanti: ${unavailable}` : ""}.`,
    source: sourceMarkup("territories", t`SIOPE · pagamenti dei Comuni`)
  };
}

function renderHealthExplorer() {
  const data = state.analyses.health;
  const selection = explorerSelection("health", { region: data.regions[0].code, focus: "personnel" });
  const region = data.regions.find(item => item.code === selection.region) ?? data.regions[0];
  const definitions = [
    { key: "personnel", label: t`Personale` },
    { key: "services", label: t`Servizi` },
    { key: "pharmaceuticals", label: t`Farmaci` },
    { key: "depreciation", label: t`Ammortamenti` },
    { key: "other", label: t`Altri costi` }
  ];
  const items = definitions.map(item => ({ ...item, value: Math.max(0, region[item.key]) })).filter(item => item.value > 0);
  const focus = items.find(item => item.key === selection.focus) ?? items[0];
  const national = data.series.at(-1);
  const firstNational = data.series[0];
  return {
    controls: controlSelect("region", t`Regione`, data.regions.map(item => ({ value: item.code, label: item.label })), region.code),
    stage: stackedBarStage(items, region.total, focus.key),
    mount: stage => mountStackedBar(stage, items, focus.key, key => {
      selection.focus = key;
      renderExplorer();
    }),
    readout: metric(focus.label, formatCompactMoney(focus.value), t`${decimalFormatter.format(focus.value / region.total * 100)}% dei costi regionali`) + metric(t`Totale regionale`, formatCompactMoney(region.total), t`valore contabile, non pro capite`) + metric(t`Italia ${firstNational.year}–${national.year}`, formatCompactMoney(national.total - firstNational.total, { signed: true }), formatPercent(changePercent(national.total, firstNational.total))),
    boundary: t`Sono costi contabili del Servizio sanitario: da soli, senza dati su popolazione, bisogni ed esiti clinici, non dicono nulla sull’efficienza o sulla qualità delle cure.`,
    source: sourceMarkup("health-regional", t`Conti economici degli enti sanitari`)
  };
}

function formatHouseholdValue(value, unit) {
  return unit === "index" ? decimalFormatter.format(value) : `${decimalFormatter.format(value)}%`;
}

function formatHouseholdDelta(value, unit) {
  const sign = value > 0 ? "+" : "";
  return t`${sign}${decimalFormatter.format(value)} ${unit === "index" ? t`punti indice` : t`punti`}`;
}

function renderHouseholdsExplorer() {
  const data = state.households;
  const selection = explorerSelection("households", { measure: "employmentRate", focus: null });
  const measure = data.measures.find(item => item.id === selection.measure) ?? data.measures[0];
  const points = data.series
    .filter(row => row[measure.id] != null)
    .map(row => ({ year: row.year, value: row[measure.id], flag: row.flags?.[measure.id] ?? null }));
  const latest = points.at(-1);
  const first = points[0];
  const selectedYear = Number(selection.focus) || latest.year;
  const selected = points.find(item => item.year === selectedYear) ?? latest;
  const delta = selected.value - first.value;
  const crossesBreak = points.some(item => item.year > first.year && item.year <= selected.year && item.flag);
  const currentYearLag = state.accounts.coverage.latestActualYear - latest.year;
  const dataset = data.source.datasets.find(item => item.id === measure.id);
  return {
    controls: controlSelect("measure", t`Indicatore`, data.measures.map(item => ({ value: item.id, label: localized(item.label) })), measure.id),
    stage: echartsStage(t`${localized(measure.label)} dal ${first.year} al ${latest.year}`),
    mount: stage => mountStageTimeLine(stage, points, selected.year, {
      formatValue: value => formatHouseholdValue(value, measure.unit),
      zeroBased: false,
      breakLabel: t`interruzione di serie segnalata da Eurostat`,
      ariaTitle: t`${localized(measure.label)} dal ${first.year} al ${latest.year}`,
      onSelectYear: year => {
        selection.focus = String(year);
        renderExplorer();
      }
    }),
    readout: metric(`${selected.year}`, formatHouseholdValue(selected.value, measure.unit), selected.flag ? t`interruzione di serie segnalata da Eurostat` : t`dato Eurostat`) +
      metric(t`Dal ${first.year} al ${selected.year}`, formatHouseholdDelta(delta, measure.unit), crossesBreak ? t`attraversa una o più interruzioni di serie segnalate da Eurostat` : t`${first.year} è il primo anno pubblicato per questo indicatore`) +
      metric(t`Copertura`, `${first.year}–${latest.year}`, currentYearLag > 0 ? t`dato più recente con ${currentYearLag} ${currentYearLag === 1 ? t`anno` : t`anni`} di ritardo rispetto al conto dello Stato` : t`aggiornato all’ultimo anno del conto`),
    boundary: t`${localized(measure.description)} Non misura salari individuali né patrimonio delle famiglie: servirebbero rispettivamente dati INPS e l’indagine sui bilanci delle famiglie di Banca d’Italia, fonti diverse da questa e non ancora integrate.`,
    source: dataset ? t`Fonte: Eurostat, dati trasmessi dall’Italia tramite ISTAT · <a href="${escapeHtml(dataset.apiUrl)}" target="_blank" rel="noreferrer">apri la serie ↗</a>` : t`Fonte: Eurostat, dati trasmessi dall’Italia tramite ISTAT.`
  };
}


const pensionScenes = [
  { id: "spend", short: t`Quanto spendiamo`, title: t`Quanto spende l’Italia in pensioni?`, lead: t`La spesa pensionistica complessiva rilevata da Eurostat, non solo la quota che compare nel bilancio dello Stato.` },
  { id: "funding", short: t`Come si finanzia`, title: t`Da dove arrivano i soldi delle pensioni?`, lead: t`Contributi di lavoratori e datori di lavoro, fiscalità generale e altre entrate: il finanziamento è comune a tutta la protezione sociale, non solo alle pensioni.` },
  // Il titolo chiedeva "quante persone" ma il dato conta prestazioni: chi prende due pensioni
  // conta due volte. La frase di lettura dice quello che il grafico disegna davvero (una sola
  // linea, la somma) e chiama il flusso dei 65 anni per quello che è.
  { id: "pensioners", short: t`Chi le riceve`, title: t`Quanti beneficiari, per tipo di pensione?`, lead: t`Quanti beneficiari, sommando vecchiaia, superstiti e invalidità: chi riceve due pensioni conta due volte. Accanto, quante persone compiono 65 anni ogni anno: è un flusso annuale, non la popolazione già in pensione.` },
  // "L'età della pensione" era un'inferenza del portale, smentita dalla nota di confine della
  // stessa scheda; il grafico mostra un decennio, non "i prossimi decenni".
  { id: "retirement", short: t`Chi si avvicina`, title: t`Quante persone si avvicinano alla pensione?`, lead: t`Quante persone compiono l’età scelta ogni anno, oggi e nel prossimo decennio, secondo le previsioni di popolazione di Eurostat. È un’indicazione di chi si avvicina alla pensione, non il numero di pensioni che verranno liquidate.` }
];

function pensionSelection(id, defaults) {
  state.pensionSelections[id] = { ...defaults, ...(state.pensionSelections[id] ?? {}) };
  return state.pensionSelections[id];
}

function formatPersonCount(value) {
  return Number.isFinite(value) ? numberFormatter.format(Math.round(value)) : t`n.d.`;
}

// "16.856.954" va letto cifra per cifra e promette una precisione che il dato non ha: i
// beneficiari sono contati per prestazione. Nei riquadri sta il numero arrotondato, il
// conteggio esatto resta nella riga sotto.
function formatPersonRound(value) {
  if (!Number.isFinite(value)) return t`n.d.`;
  if (Math.abs(value) >= 1_000_000) return t`${decimalFormatter.format(value / 1_000_000)} milioni`;
  if (Math.abs(value) >= 10_000) return t`${numberFormatter.format(Math.round(value / 1000))} mila`;
  return numberFormatter.format(Math.round(value));
}

// Le tacche dell'asse di un conteggio di persone: per esteso ("17.400.000") si prendono un
// quinto della larghezza a 390px e dicono l'unità da nessuna parte.
function personAxisLabel(value) {
  return t`${decimalFormatter.format(value / 1_000_000)} mln`;
}

// Le tacche degli importi devono essere numeri tondi: "350,0 mld €" ripete sette volte un
// decimale sempre a zero e l'unità, e a 390px quella colonna è larghezza rubata al disegno.
function billionsAxisLabel(value) {
  const billions = value / 1_000_000_000;
  return t`${Number.isInteger(billions) ? billions : decimalFormatter.format(billions)} mld`;
}

function pensionLagNote(latestYear) {
  const lag = state.accounts.coverage.latestActualYear - latestYear;
  return lag > 0
    ? t`Eurostat pubblica questi dati con un ritardo di ${lag} ${lag === 1 ? t`anno` : t`anni`} rispetto al conto dello Stato: il ${latestYear} è l’anno più recente disponibile.`
    : t`Il ${latestYear} è l’anno più recente pubblicato da Eurostat.`;
}

function pensionValueModeNote() {
  return state.valueMode === "real" ? t`euro rivalutati a oggi (${state.inflationBaseYear}), corretti per l’inflazione` : t`euro come pubblicati da Eurostat, senza rivalutazione`;
}

function pensionDatasetSource(id, { via = "Eurostat" } = {}) {
  const dataset = state.pensions.source.datasets.find(item => item.id === id);
  return dataset
    ? t`Fonte: ${via}, dati trasmessi dall’Italia tramite ISTAT · <a href="${escapeHtml(dataset.apiUrl)}" target="_blank" rel="noreferrer">apri la serie ↗</a>`
    : t`Fonte: ${via}, dati trasmessi dall’Italia tramite ISTAT.`;
}

function renderPensionSpendScene() {
  const data = state.pensions;
  const selection = pensionSelection("spend", { focus: null });
  const available = data.expenditure.filter(row => row.total != null);
  // ESSPROS parte dal 1990, l'indice ISTAT dal 2003: senza taglio la modalità "rivalutato"
  // affiancherebbe anni nominali e anni corretti, inventando un salto che nei dati non c'è.
  const { rows: covered, trimmed } = trimToInflationCoverage(available);
  const points = covered.map(row => {
    const factor = inflationFactor(row.year);
    return {
      year: row.year,
      value: row.total * factor,
      oldAge: row.oldAge != null ? row.oldAge * factor : null,
      survivors: row.survivors != null ? row.survivors * factor : null,
      disability: row.disability != null ? row.disability * factor : null,
      flag: null
    };
  });
  if (!points.length) return unavailableScene(t`Nessun anno di questa serie è coperto dall’indice ISTAT: passa a “Come pubblicato” per vederla intera.`, pensionDatasetSource("expenditureTotal", { via: "Eurostat (ESSPROS)" }));
  const latest = points.at(-1);
  const first = points[0];
  const selectedYear = Number(selection.focus) || latest.year;
  const selected = points.find(item => item.year === selectedYear) ?? latest;
  const delta = selected.value - first.value;
  const oldAgeShare = selected.oldAge != null ? (selected.oldAge / selected.value) * 100 : null;
  const survivorsShare = selected.survivors != null ? (selected.survivors / selected.value) * 100 : null;
  const disabilityShare = selected.disability != null ? (selected.disability / selected.value) * 100 : null;
  // Vecchiaia, superstiti e invalidità non fanno il totale: nel 2023 restano fuori 12 punti
  // di altre prestazioni pensionistiche rilevate da ESSPROS. Dire "il resto è superstiti e
  // invalidità" faceva concludere che valessero il 30,7% invece del 18,7%.
  const otherShare = [oldAgeShare, survivorsShare, disabilityShare].every(Number.isFinite)
    ? 100 - oldAgeShare - survivorsShare - disabilityShare
    : null;
  return {
    controls: "",
    stage: echartsStage(t`Spesa pensionistica dal ${first.year} al ${latest.year}`),
    mount: stage => mountStageTimeLine(stage, points, selected.year, {
      formatValue: value => formatCompactMoney(value),
      // Stessa convenzione del grafico in cima alla pagina: con l'asse tagliato a 100 mld la
      // salita 1990-2023 sembrava molto più ripida di quella della scheda "Politiche
      // previdenziali", e le due pendenze non erano confrontabili.
      zeroBased: true,
      shortFormat: billionsAxisLabel,
      money: true,
      ariaTitle: t`Spesa pensionistica dal ${first.year} al ${latest.year}`,
      onSelectYear: year => {
        selection.focus = String(year);
        renderPensionsExplorer();
      }
    }),
    readout: metric(`${selected.year}`, formatCompactMoney(selected.value), t`spesa pensionistica totale (ESSPROS)`)
      + metric(t`Quota vecchiaia`, oldAgeShare != null ? `${decimalFormatter.format(oldAgeShare)}%` : t`n.d.`, Number.isFinite(otherShare)
        ? t`calcolo del portale sul totale ESSPROS: superstiti ${decimalFormatter.format(survivorsShare)}%, invalidità ${decimalFormatter.format(disabilityShare)}%, altre prestazioni pensionistiche ${decimalFormatter.format(otherShare)}%`
        : t`calcolo del portale sul totale ESSPROS`)
      + metric(t`Dal ${first.year} al ${selected.year}`, formatCompactMoney(delta, { signed: true }), pensionValueModeNote()),
    // Il lettore ha appena visto 122 mld nella scheda sopra e ora ne legge 331: il ponte
    // fra i due numeri deve stare qui, non in fondo, o il sito sembra contraddirsi.
    boundary: `${(() => {
      // Il numeratore stava fisso sull'ultimo anno del bilancio mentre il denominatore
      // seguiva l'anno toccato sul grafico: sul 1990 la frase diceva "se ne vede il 106,4%".
      // Ora i due termini sono dello stesso anno, e se per quell'anno il bilancio non c'è
      // la percentuale non si stampa.
      const budgetRow = state.displaySeries.find(item => item.year === selected.year);
      const budgetAmount = budgetRow ? missionValue(budgetRow, "025") : null;
      if (!budgetAmount || !(selected.value > 0)) return "";
      return t`Calcolo del portale: nel bilancio dello Stato se ne vede il ${decimalFormatter.format(budgetAmount / selected.value * 100)}%, cioè ${formatBillions(budgetAmount)} stanziati nel ${budgetRow.year} sui ${formatBillions(selected.value)} spesi nel ${selected.year} secondo Eurostat. Al numeratore c’è una spesa autorizzata dal bilancio, al denominatore una spesa rilevata: il resto passa dall’INPS e dagli altri enti previdenziali. `;
    })()}${pensionLagNote(latest.year)} ${t`Include tutte le prestazioni pensionistiche italiane rilevate da Eurostat (INPS e altri enti), non solo la quota che compare nel bilancio dello Stato.`}${(() => {
      // +217,1 mld dal 1990 è in buona parte aumento dei prezzi, e il portale non può
      // correggerlo: l'indice ISTAT parte dal 2003. "Senza rivalutazione" non basta, non
      // dice la conseguenza.
      const indexStart = inflationCoverageStartYear();
      if (state.valueMode === "real" || indexStart === null || first.year >= indexStart) return "";
      return ` ${t`Una parte dell’aumento dal ${first.year} è aumento dei prezzi, non più pensioni pagate: l’indice ISTAT del portale parte dal ${indexStart}, quindi per gli anni precedenti non possiamo tradurre gli importi in euro di oggi.`}`;
    })()}${inflationTrimNote(trimmed, available[0].year, first.year)}`,
    source: pensionDatasetSource("expenditureTotal", { via: "Eurostat (ESSPROS)" })
  };
}

function renderPensionFundingScene() {
  const data = state.pensions;
  const available = data.receipts.filter(row => row.total != null);
  // Stessa ragione della scheda sulla spesa: in "rivalutato" il selettore non deve offrire
  // anni per cui un fattore di rivalutazione non esiste.
  const { rows, trimmed } = trimToInflationCoverage(available);
  if (!rows.length) return unavailableScene(t`Nessun anno di questa serie è coperto dall’indice ISTAT: passa a “Come pubblicato” per vederla intera.`, pensionDatasetSource("receiptsTotal", { via: "Eurostat (ESSPROS)" }));
  const latest = rows.at(-1);
  const selection = pensionSelection("funding", { year: String(latest.year), slice: "contributions" });
  const row = rows.find(item => item.year === Number(selection.year)) ?? latest;
  const factor = inflationFactor(row.year);
  const items = [
    {
      key: "contributions",
      short: t`Contributi`,
      label: t`Contributi obbligatori versati da lavoratori e datori di lavoro, calcolati sul reddito da lavoro: finanziano tutta la protezione sociale, non solo le pensioni`,
      value: row.contributions * factor
    },
    {
      key: "generalGovernment",
      short: t`Fiscalità generale`,
      label: t`Fondi trasferiti dalle amministrazioni pubbliche, finanziati dalle imposte generali (IRPEF, IVA e altre), non da un contributo specifico legato al lavoro`,
      value: row.generalGovernment * factor
    },
    {
      key: "other",
      short: t`Altro`,
      label: t`Rendimenti da investimenti e altre entrate minori dei sistemi di protezione sociale`,
      value: row.other * factor
    }
  ];
  const total = row.total * factor;
  const selected = items.find(item => item.key === selection.slice) ?? items[0];
  const accountRow = state.displaySeries.find(item => item.year === row.year);
  const missionAmount = accountRow ? missionValue(accountRow, "025") : null;
  return {
    controls: controlSelect("year", t`Anno`, [...rows].reverse().map(item => item.year), row.year),
    // Con una frase fissa il grafico era muto per chi usa uno screen reader: role="img"
    // nasconde l'SVG sotto, e due voci su tre non erano raggiungibili in nessun modo.
    stage: categoryBarStage(items, selected, t`Entrate della protezione sociale nel ${row.year}, ${formatCompactMoney(total)} in tutto: ${items.map(item => t`${item.short} ${formatCompactMoney(item.value)} (${decimalFormatter.format(item.value / total * 100)}%)`).join(", ")}`),
    mount: stage => mountCategoryBars(stage, items, selected.key, key => {
      selection.slice = key;
      renderPensionsExplorer();
    }),
    readout: metric(`${row.year}`, formatCompactMoney(total), t`entrate totali della protezione sociale, non solo pensioni`)
      + metric(`${selected.short}`, `${decimalFormatter.format(selected.value / total * 100)}%`, t`quota sul totale delle entrate, calcolo del portale`)
      + metric(t`Bilancio dello Stato`, missionAmount ? formatCompactMoney(missionAmount) : t`n.d.`, t`missione “Politiche previdenziali”: parte della fiscalità generale qui sopra, non un importo separato`),
    boundary: `${pensionLagNote(latest.year)} ${t`Le entrate mostrate coprono l’intera protezione sociale (pensioni, sanità, disoccupazione, famiglia…), non le sole pensioni: il finanziamento è comune, non tracciabile prestazione per prestazione. La fiscalità generale qui sopra comprende la missione “Politiche previdenziali” del bilancio dello Stato, ma è più ampia: la missione è una singola voce di spesa statale, la fiscalità generale è tutto quello che le amministrazioni pubbliche trasferiscono al sistema di protezione sociale.`}${inflationTrimNote(trimmed, available[0].year, rows[0].year)}`,
    source: pensionDatasetSource("receiptsTotal", { via: "Eurostat (ESSPROS)" })
  };
}

function renderPensionersScene() {
  const data = state.pensions;
  const selection = pensionSelection("pensioners", { focus: null });
  // Senza le tre componenti la somma non si può fare: con `?? 0` un anno a cui ne mancasse
  // una verrebbe disegnato come un crollo invece che come un buco.
  const points = data.beneficiaries
    .filter(row => row.oldAge != null && row.survivors != null && row.disability != null)
    .map(row => ({
      year: row.year,
      value: row.oldAge + row.survivors + row.disability,
      oldAge: row.oldAge,
      flag: null
    }));
  const latest = points.at(-1);
  const first = points[0];
  const selectedYear = Number(selection.focus) || latest.year;
  const selected = points.find(item => item.year === selectedYear) ?? latest;
  const population65 = data.cohorts.find(item => item.year === selected.year && !item.projected)?.age65 ?? null;
  return {
    controls: "",
    stage: echartsStage(t`Beneficiari di pensione dal ${first.year} al ${latest.year}`),
    mount: stage => mountStageTimeLine(stage, points, selected.year, {
      formatValue: value => formatPersonCount(value),
      // Un conteggio di persone è una quantità come un importo, non un tasso: con l'asse
      // adattivo un'escursione del 5,4% riempiva tutta l'altezza e la serie, che è quasi
      // ferma, sembrava un boom seguito da un crollo.
      zeroBased: true,
      shortFormat: personAxisLabel,
      ariaTitle: t`Beneficiari di pensione dal ${first.year} al ${latest.year}`,
      onSelectYear: year => {
        selection.focus = String(year);
        renderPensionsExplorer();
      }
    }),
    readout: metric(`${selected.year}`, formatPersonRound(selected.value), t`pensioni per vecchiaia, superstiti e invalidità: ${formatPersonCount(selected.value)} in tutto, somma calcolata dal portale`)
      + metric(t`Di cui vecchiaia`, formatPersonRound(selected.oldAge), t`la componente più numerosa: ${formatPersonCount(selected.oldAge)} prestazioni`)
      + metric(t`Persone di 65 anni`, population65 != null ? formatPersonRound(population65) : t`n.d.`, t`quante ne compiono in un anno: è un flusso annuale, non coincide con i beneficiari, si può andare in pensione prima o dopo`),
    boundary: t`I beneficiari sono conteggiati per tipo di prestazione, non per persona: chi riceve più pensioni (per esempio vecchiaia e superstiti insieme) può comparire in più conteggi. Il confronto con le persone che compiono 65 anni in un anno è solo illustrativo: l’età pensionabile effettiva varia in base alla storia contributiva. Questa scheda conta persone, non euro: l’interruttore “Rivalutato a oggi” non la cambia.`,
    // La linea non è una serie pubblicata da Eurostat: è la somma di tre serie distinte,
    // e il collegamento portava a una sola delle tre.
    source: `${pensionDatasetSource("beneficiariesOldAge")} ${t`La linea è la somma, calcolata dal portale, delle tre serie Eurostat vecchiaia, superstiti e invalidità: il collegamento apre la prima.`}`
  };
}

function renderRetirementWaveScene() {
  const data = state.pensions;
  const selection = pensionSelection("retirement", { age: "67", focus: null });
  const ageKey = `age${selection.age}`;
  const lastObserved = data.coverage.cohortLatestObservedYear;
  const windowStart = lastObserved - 14;
  const windowEnd = Math.min(data.coverage.cohortLatestProjectedYear, lastObserved + 10);
  const points = data.cohorts
    .filter(row => row.year >= windowStart && row.year <= windowEnd && row[ageKey] != null)
    .map(row => ({ year: row.year, value: row[ageKey], projected: Boolean(row.projected), flag: row.projected && row.year === lastObserved + 1 ? "b" : null }));
  const latest = points.at(-1);
  const first = points[0];
  const selectedYear = Number(selection.focus) || latest.year;
  const selected = points.find(item => item.year === selectedYear) ?? latest;
  const isProjected = selected.year > lastObserved;
  const peak = points.reduce((best, item) => (best === null || item.value > best.value ? item : best), null);
  return {
    controls: controlSelect("age", t`Età`, [{ value: "65", label: t`65 anni` }, { value: "66", label: t`66 anni` }, { value: "67", label: t`67 anni` }], selection.age),
    stage: echartsStage(t`Persone che compiono ${selection.age} anni dal ${first.year} al ${latest.year}`),
    mount: stage => mountStageTimeLine(stage, points, selected.year, {
      formatValue: value => formatPersonCount(value),
      // Con l'asse tagliato a 500.000 la distanza fra il minimo e il massimo era cinque volte
      // quella vera: la serie cresce del 61%, non del 400%. Un conteggio di persone è una
      // quantità, non un tasso, quindi lo zero resta il riferimento.
      zeroBased: true,
      shortFormat: personAxisLabel,
      breakLabel: t`da qui in poi previsione Eurostat`,
      ariaTitle: t`Persone che compiono ${selection.age} anni dal ${first.year} al ${latest.year}`,
      onSelectYear: year => {
        selection.focus = String(year);
        renderPensionsExplorer();
      }
    }),
    readout: metric(`${selected.year}`, formatPersonCount(selected.value), isProjected ? t`persone che compiono ${selection.age} anni · previsione Eurostat, scenario base` : t`persone che compiono ${selection.age} anni · dato osservato`)
      + metric(t`Ultimo anno osservato`, String(lastObserved), t`da qui in poi: previsione, non dato rilevato`)
      // La finestra si ferma dieci anni dopo l'ultimo osservato: il colmo dell'onda cade
      // dentro la finestra ma prima dell'ultimo anno, e il confronto fra i due estremi da
      // solo faceva leggere una salita continua dove il grafico mostra già la discesa.
      + metric(t`Dal ${first.year} al ${latest.year}`, `${formatPersonCount(first.value)} → ${formatPersonCount(latest.value)}`, peak && peak.year !== latest.year
        ? t`persone che compiono ${selection.age} anni: l’anno più alto della finestra è il ${peak.year}, con ${formatPersonCount(peak.value)}`
        : t`persone che compiono ${selection.age} anni, non spesa pensionistica`),
    boundary: t`L’età pensionabile effettiva non è un singolo numero: dipende dalla storia contributiva. Questa scheda mostra quante persone compiono ${escapeHtml(selection.age)} anni ogni anno, come indicazione approssimativa di chi si avvicina alla pensione, non una previsione di quante pensioni verranno effettivamente liquidate. Gli anni dopo il ${lastObserved} sono la previsione di popolazione di Eurostat (scenario base), non un dato osservato né una stima del portale.`,
    source: pensionDatasetSource(`projection${selection.age}`, { via: "Eurostat (EUROPOP)" })
  };
}

const debtScenes = [
  // Il selettore della scena si chiama "Valore assoluto" e "% del PIL": l'occhiello usa le
  // stesse parole, altrimenti sono due nomi per la stessa scelta a dieci centimetri l'uno
  // dall'altro. È la frase di riserva: appena i dati arrivano il lead lo riscrive con i numeri.
  { id: "stock", short: t`Quanto debito`, title: t`Quanto debito pubblico abbiamo?`, lead: t`Quanto debito ha in tutto il settore pubblico italiano, in valore assoluto o in % del PIL.` },
  { id: "instruments", short: t`In che forma`, title: t`In che forma è il debito?`, lead: t`Titoli di Stato, prestiti, valuta e depositi: la scomposizione per strumento finanziario.` },
  { id: "holders", short: t`Chi lo possiede`, title: t`Chi possiede il debito pubblico italiano?`, lead: t`Banca d’Italia, banche e assicurazioni italiane, famiglie, investitori esteri: chi detiene i titoli.` },
  { id: "maturity", short: t`Con che durata`, title: t`Con quale durata è emesso il debito?`, lead: t`La distribuzione per scadenza originaria: la durata con cui il debito è stato emesso, non quanto manca al rimborso.` }
];

function debtSelection(id, defaults) {
  state.debtSelections[id] = { ...defaults, ...(state.debtSelections[id] ?? {}) };
  return state.debtSelections[id];
}

// Eurostat può pubblicare un anno di scomposizione a pezzi (una controparte sospesa, le altre
// no). Filtrare su una sola chiave lascerebbe passare la riga incompleta e le quote sul totale
// diventerebbero "NaN%": si tengono solo gli anni in cui la scomposizione è completa, così
// quello che resta somma sempre allo stock.
// Eurostat marca con "p" i dati ancora provvisori: l'anno più recente lo è quasi sempre.
// Mostrarli come definitivi sarebbe la stessa scorciatoia che il portale evita altrove, e
// households.json li dichiara già: qui vale la stessa regola.
function debtProvisionalNote(row, keys) {
  return keys.some(key => row?.flags?.[key] === "p") ? t` · dato provvisorio, Eurostat può ancora rivederlo` : "";
}

function debtCompositionRows(rows, keys) {
  return rows.filter(row => keys.every(key => Number.isFinite(row[key])));
}

function debtUnavailableScene(what) {
  const view = unavailableScene(t`Nessun anno con la scomposizione ${what} completa in questi dati.`, debtDatasetSource(null));
  view.boundary = t`La scomposizione viene mostrata solo per gli anni in cui Eurostat pubblica tutte le sue componenti: una riga incompleta darebbe quote che non sommano al totale.`;
  return view;
}

function debtDatasetSource(id, { via = "Eurostat" } = {}) {
  const dataset = state.debt.source.datasets.find(item => item.id === id);
  return dataset
    ? `${t`Fonte: ${via}, dati trasmessi dall’Italia tramite ISTAT`} · <a href="${escapeHtml(dataset.apiUrl)}" target="_blank" rel="noreferrer">${t`apri la serie`} ↗</a>`
    : t`Fonte: ${via}, dati trasmessi dall’Italia tramite ISTAT.`;
}

// Le scene di scomposizione disegnano più serie Eurostat insieme (una per barra): un solo
// collegamento ne rendeva verificabile una e apriva una serie diversa da quelle mostrate.
// Ogni voce del grafico porta qui il suo indirizzo, così il lettore apre la barra che guarda.
function debtDatasetSources(items, { via = "Eurostat" } = {}) {
  const links = items
    .map(item => ({ label: item.short, dataset: state.debt.source.datasets.find(entry => entry.id === item.sourceId) }))
    .filter(item => item.dataset)
    .map(item => `<a href="${escapeHtml(item.dataset.apiUrl)}" target="_blank" rel="noreferrer">${escapeLabel(item.label)} ↗</a>`);
  if (!links.length) return t`Fonte: ${via}, dati trasmessi dall’Italia tramite ISTAT.`;
  return `${t`Fonte: ${via}, dati trasmessi dall’Italia tramite ISTAT`} · ${t`apri le serie`}: ${links.join(" · ")}`;
}

function renderDebtStockScene() {
  const data = state.debt;
  const selection = debtSelection("stock", { unit: "gdpShare", focus: null });
  const isGdp = selection.unit === "gdpShare";
  // La quota sul PIL è già un rapporto: rivalutarla non ha senso e resta identica nei due modi.
  // Il valore assoluto invece sì, ma solo dagli anni coperti dall'indice ISTAT.
  const available = data.stock.filter(row => row[selection.unit] != null);
  const { rows: covered, trimmed: trimmedYears } = isGdp ? { rows: available, trimmed: 0 } : trimToInflationCoverage(available);
  const points = covered.map(row => {
    const factor = isGdp ? 1 : inflationFactor(row.year);
    return { year: row.year, value: row[selection.unit] * factor, flag: null };
  });
  if (!points.length) return unavailableScene(t`Nessun anno di questa serie è disponibile in questi dati.`, debtDatasetSource(isGdp ? "stockGdpShare" : "stockEuro"));
  const latest = points.at(-1);
  const first = points[0];
  const selectedYear = Number(selection.focus) || latest.year;
  const selected = points.find(item => item.year === selectedYear) ?? latest;
  const delta = selected.value - first.value;
  const formatValue = value => isGdp ? `${decimalFormatter.format(value)}%` : formatCompactMoney(value);
  // Sulle tacche dell'asse il decimale è rumore e ruba larghezza al disegno: "100,0%" e
  // "3.095,9 mld €" diventano "100%" e "3.100 mld". Stessa regola già usata da shareView.
  const shortFormat = value => isGdp ? `${Number.isInteger(value) ? value : decimalFormatter.format(value)}%` : billionsAxisLabel(value);
  const unitPhrase = isGdp ? t`quota sul PIL` : t`valore assoluto`;
  // L'altra misura dello stesso anno, per la terza tessera e per la frase d'apertura: la
  // quota sul PIL può scendere mentre il debito in euro sale, ed è l'equivoco più comune
  // su questo numero. In "Rivalutato a oggi" l'indice ISTAT parte dopo la serie del debito:
  // se l'anno scelto non è coperto la cifra in euro non si mostra, invece di spacciare per
  // rivalutato un euro nominale.
  const euroAt = year => {
    const source = data.stock.find(item => item.year === year);
    const factor = state.valueMode === "real" ? realFactor(year) : 1;
    return source && Number.isFinite(source.euro) && factor != null ? source.euro * factor : null;
  };
  const stockRow = data.stock.find(item => item.year === selected.year);
  const selectedEuro = euroAt(selected.year);
  const selectedGdp = Number.isFinite(stockRow?.gdpShare) ? stockRow.gdpShare : null;
  const peakRow = data.stock.reduce((best, item) => Number.isFinite(item.gdpShare) && (!best || item.gdpShare > best.gdpShare) ? item : best, null);
  const peakEuro = peakRow ? euroAt(peakRow.year) : null;
  // Con l'interruttore su "Rivalutato a oggi" le cifre in euro della frase sono corrette per
  // l'inflazione: dirlo qui, non solo nelle tessere, o sono numeri Eurostat solo all'aspetto.
  const euroModeNote = state.valueMode === "real" ? t` Gli importi in euro sono rivalutati a oggi con l’indice ISTAT dei prezzi.` : "";
  const lead = selectedGdp != null && peakRow && selected.year > peakRow.year && peakRow.gdpShare > selectedGdp && selectedEuro != null && peakEuro != null && selectedEuro > peakEuro
    ? t`Nel ${selected.year} il debito pubblico vale ${numberArticle(selectedGdp)}${decimalFormatter.format(selectedGdp)}% del PIL: ${decimalFormatter.format(peakRow.gdpShare - selectedGdp)} punti percentuali sotto il massimo del ${peakRow.year}, mentre in euro nello stesso periodo è cresciuto di ${formatCompactMoney(selectedEuro - peakEuro)}. La quota scende quando il PIL cresce più del debito: le due differenze sono un calcolo del portale.${euroModeNote}`
    : selectedGdp != null && selectedEuro != null
      ? t`Nel ${selected.year} il debito pubblico vale ${numberArticle(selectedGdp)}${decimalFormatter.format(selectedGdp)}% del PIL, pari a ${formatCompactMoney(selectedEuro)}.${euroModeNote}`
      : undefined;
  // La terza tessera portava una definizione che il riquadro di confine, due righe sotto,
  // ripete quasi parola per parola: qui dice l'altra misura dello stesso anno, così le due
  // letture stanno sotto gli occhi senza cambiare il selettore.
  const otherMeasure = isGdp
    ? (selectedEuro != null ? metric(t`In euro`, formatCompactMoney(selectedEuro), t`stesso anno, ${pensionValueModeNote()}`) : null)
    : (selectedGdp != null ? metric(t`In % del PIL`, `${decimalFormatter.format(selectedGdp)}%`, t`stesso anno, quota del debito sul PIL`) : null);
  return {
    lead,
    controls: controlSelect("unit", t`Misura`, [{ value: "gdpShare", label: t`% del PIL` }, { value: "euro", label: t`Valore assoluto` }], selection.unit)
      // Sul telefono 31 anni stanno in 250px: 8px per anno, meno di un polpastrello. Il menu
      // sceglie l'anno come nelle altre tre scene, il tocco sul grafico resta com'è.
      + controlSelect("focus", t`Anno`, [...points].reverse().map(item => item.year), selected.year),
    stage: echartsStage(t`Debito pubblico dal ${first.year} al ${latest.year} (${unitPhrase})`),
    mount: stage => mountStageTimeLine(stage, points, selected.year, {
      formatValue,
      shortFormat,
      // L'asse parte da zero anche per la quota sul PIL: con l'asse adattivo lo stesso dato
      // sembrava un'impennata verticale qui e una salita graduale nel riquadro Europa, che
      // lo disegna da zero ottocento pixel più in basso. Sarebbe l'asse a decidere la
      // conclusione di chi legge.
      zeroBased: true,
      money: !isGdp,
      ariaTitle: t`Debito pubblico dal ${first.year} al ${latest.year}`,
      onSelectYear: year => {
        selection.focus = String(year);
        renderDebtExplorer();
      }
    }),
    readout: metric(`${selected.year}`, formatValue(selected.value), (isGdp ? t`quota del debito pubblico sul PIL` : t`stock del debito pubblico consolidato`) + debtProvisionalNote(available.find(item => item.year === selected.year), [selection.unit]))
      + metric(t`Dal ${first.year} al ${selected.year}`, isGdp ? t`${delta >= 0 ? "+" : ""}${decimalFormatter.format(delta)} punti percentuali` : formatCompactMoney(delta, { signed: true }), isGdp ? t`variazione della quota sul PIL, calcolo del portale` : t`variazione dello stock (calcolo del portale), ${pensionValueModeNote()}`)
      + (otherMeasure ?? metric(t`Che debito è`, t`Il debito di tutto il settore pubblico`, t`Stato, Regioni, Comuni ed enti di previdenza messi insieme`)),
    boundary: t`È il debito di tutto il settore pubblico italiano messo insieme (Stato, Regioni, Comuni, enti di previdenza), contando una sola volta i debiti che questi enti hanno tra loro. È la misura che l’Europa usa per confrontare i paesi: in gergo si chiama debito di Maastricht. Attenzione: è il totale accumulato in decenni, non quanto lo Stato prende in prestito quest’anno, e non coincide con i titoli emessi nell’anno.`
      + inflationTrimNote(trimmedYears, available[0].year, first.year),
    source: debtDatasetSource(isGdp ? "stockGdpShare" : "stockEuro")
  };
}

function renderDebtInstrumentScene() {
  const data = state.debt;
  const rows = debtCompositionRows(data.instruments, ["securities", "loans", "currencyDeposits"]);
  if (!rows.length) return debtUnavailableScene(t`per strumento`);
  const latest = rows.at(-1);
  const selection = debtSelection("instruments", { year: String(latest.year), slice: "securities" });
  const row = rows.find(item => item.year === Number(selection.year)) ?? latest;
  const factor = inflationFactor(row.year);
  const items = [
    {
      key: "securities",
      sourceId: "instrumentSecurities",
      short: t`Titoli di Stato`,
      label: t`BTP, BOT, CCT e altri titoli negoziabili emessi sul mercato: la grande maggioranza del debito italiano.`,
      value: row.securities * factor
    },
    {
      key: "loans",
      sourceId: "instrumentLoans",
      short: t`Prestiti`,
      label: t`Prestiti ricevuti da banche, altri Stati o istituzioni internazionali (per esempio i fondi europei), non negoziati come titoli.`,
      value: row.loans * factor
    },
    {
      key: "currencyDeposits",
      sourceId: "instrumentCurrencyDeposits",
      short: t`Valuta e depositi`,
      label: t`Banconote, monete e depositi che rientrano nella definizione statistica di debito pubblico.`,
      value: row.currencyDeposits * factor
    }
  ];
  const total = items.reduce((sum, item) => sum + item.value, 0);
  const selected = items.find(item => item.key === selection.slice) ?? items[0];
  // Quanto scende, al minimo, la quota dei titoli negli anni pubblicati: serve al riquadro
  // di confine per dire quello che i dati mostrano invece di un "da sempre" non verificabile.
  const minSecuritiesShare = Math.min(...rows.map(item => item.securities / (item.securities + item.loans + item.currencyDeposits) * 100));
  return {
    controls: controlSelect("year", t`Anno`, [...rows].reverse().map(item => item.year), row.year),
    stage: categoryBarStage(items, selected, t`Composizione del debito per strumento`),
    mount: stage => mountCategoryBars(stage, items, selected.key, key => {
      selection.slice = key;
      renderDebtExplorer();
    }),
    readout: metric(`${row.year}`, formatCompactMoney(total), t`stock totale nella scomposizione per strumento, ${pensionValueModeNote()}` + debtProvisionalNote(row, ["securities", "loans", "currencyDeposits"]))
      + metric(`${selected.short}`, `${decimalFormatter.format(selected.value / total * 100)}%`, t`quota sul totale`)
      + metric(t`Copertura`, t`dal ${data.coverage.compositionStartYear}`, t`lo stock totale copre dal ${data.coverage.startYear}, la scomposizione per strumento solo dal ${data.coverage.compositionStartYear}`),
    // "I titoli dominano da sempre" era un'affermazione storica che sei anni di dati non
    // possono sostenere: al suo posto quello che le righe pubblicate dicono davvero.
    boundary: t`La scomposizione per strumento è disponibile su un periodo più corto dello stock totale: Eurostat la pubblica dal ${data.coverage.compositionStartYear}. Nei ${countLabel(rows.length, t`anno pubblicato`, t`anni pubblicati`)} i titoli di Stato non scendono mai sotto ${numberArticle(minSecuritiesShare)}${Math.floor(minSecuritiesShare)}% del totale: è un conto del portale sulle quote Eurostat.`,
    source: debtDatasetSources(items)
  };
}

function renderDebtHolderScene() {
  const data = state.debt;
  const rows = debtCompositionRows(data.holders, ["centralBank", "otherBanks", "otherFinancial", "householdsOther", "nonFinancialCorp", "restOfWorld"]);
  if (!rows.length) return debtUnavailableScene(t`per detentore`);
  const latest = rows.at(-1);
  const selection = debtSelection("holders", { year: String(latest.year), slice: null });
  const row = rows.find(item => item.year === Number(selection.year)) ?? latest;
  const factor = inflationFactor(row.year);
  const items = [
    {
      key: "centralBank",
      sourceId: "holderCentralBank",
      short: t`Banca d’Italia`,
      label: t`Banca d’Italia, come parte dell’Eurosistema: titoli acquistati nell’ambito dei programmi di politica monetaria della BCE.`,
      value: row.centralBank * factor
    },
    {
      key: "otherBanks",
      sourceId: "holderOtherBanks",
      short: t`Banche italiane`,
      label: t`Banche italiane e altre istituzioni finanziarie monetarie.`,
      value: row.otherBanks * factor
    },
    {
      key: "otherFinancial",
      sourceId: "holderOtherFinancial",
      short: t`Assicurazioni e fondi`,
      label: t`Assicurazioni, fondi pensione, fondi comuni e altri intermediari finanziari italiani.`,
      value: row.otherFinancial * factor
    },
    {
      key: "householdsOther",
      sourceId: "holderHouseholdsOther",
      short: t`Famiglie italiane`,
      label: t`Famiglie italiane e istituzioni senza scopo di lucro, compresi i risparmiatori che comprano BTP direttamente.`,
      value: row.householdsOther * factor
    },
    {
      key: "nonFinancialCorp",
      sourceId: "holderNonFinancialCorp",
      short: t`Imprese italiane`,
      label: t`Società italiane non finanziarie.`,
      value: row.nonFinancialCorp * factor
    },
    {
      key: "restOfWorld",
      sourceId: "holderRestOfWorld",
      short: t`Investitori esteri`,
      label: t`Governi, banche centrali, fondi e altri investitori fuori dall’Italia.`,
      value: row.restOfWorld * factor
    }
  ]
    // L'ordine delle righe segue l'ultimo anno pubblicato e non cambia con il menu Anno:
    // riordinando a ogni anno le barre saltavano di posto (Banca d'Italia terza nel 2020,
    // seconda nel 2021, terza nel 2022) e spariva l'unico appiglio per confrontare due anni.
    .sort((left, right) => latest[right.key] - latest[left.key]);
  const total = items.reduce((sum, item) => sum + item.value, 0);
  const selected = items.find(item => item.key === selection.slice) ?? items[0];
  const domesticShare = (total - items.find(item => item.key === "restOfWorld").value) / total * 100;
  return {
    controls: controlSelect("year", t`Anno`, [...rows].reverse().map(item => item.year), row.year),
    stage: categoryBarStage(items, selected, t`Chi possiede il debito pubblico`),
    mount: stage => mountCategoryBars(stage, items, selected.key, key => {
      selection.slice = key;
      renderDebtExplorer();
    }),
    readout: metric(`${row.year}`, formatCompactMoney(total), t`stock totale nella scomposizione per detentore, ${pensionValueModeNote()}` + debtProvisionalNote(row, ["centralBank", "otherBanks", "otherFinancial", "householdsOther", "nonFinancialCorp", "restOfWorld"]))
      + metric(`${selected.short}`, `${decimalFormatter.format(selected.value / total * 100)}%`, t`quota sul totale`)
      // Eurostat pubblica le sei controparti, non un aggregato interno/estero: la somma delle
      // cinque italiane la fa il portale, ed è la cifra che il lettore riporterà per prima.
      + metric(t`Detenuto in Italia`, `${decimalFormatter.format(domesticShare)}%`, t`somma delle cinque componenti italiane, calcolo del portale; il resto è in mano a investitori esteri`),
    boundary: t`La scomposizione per detentore è disponibile solo dal ${data.coverage.compositionStartYear}: Eurostat non la pubblica per gli anni precedenti, mentre lo stock totale parte dal ${data.coverage.startYear}. La classificazione segue la residenza del proprietario finale dichiarata a Eurostat, non chi ha collocato il titolo sul mercato. Banca d’Italia è qui separata dalle altre banche perché i suoi acquisti rispondono alla politica monetaria comune, non a una scelta di investimento.`,
    source: debtDatasetSources(items)
  };
}

function renderDebtMaturityScene() {
  const data = state.debt;
  const rows = debtCompositionRows(data.maturity, ["upTo1", "y1to5", "y5to10", "y10to30", "over30"]);
  if (!rows.length) return debtUnavailableScene(t`per durata all’emissione`);
  const latest = rows.at(-1);
  const selection = debtSelection("maturity", { year: String(latest.year), slice: "upTo1" });
  const row = rows.find(item => item.year === Number(selection.year)) ?? latest;
  const factor = inflationFactor(row.year);
  const items = [
    { key: "upTo1", sourceId: "maturityUpTo1", short: t`Fino a 1 anno`, label: t`Emesso con durata originaria non superiore a un anno: BOT e altri strumenti a breve. Nella classificazione europea è la definizione di “debito a breve termine”.`, value: row.upTo1 * factor },
    { key: "y1to5", sourceId: "maturity1to5", short: t`1-5 anni`, label: t`Emesso con durata originaria tra 1 e 5 anni.`, value: row.y1to5 * factor },
    { key: "y5to10", sourceId: "maturity5to10", short: t`5-10 anni`, label: t`Emesso con durata originaria tra 5 e 10 anni: la classe in cui rientra il BTP decennale, il titolo di riferimento del debito italiano.`, value: row.y5to10 * factor },
    { key: "y10to30", sourceId: "maturity10to30", short: t`10-30 anni`, label: t`Emesso con durata originaria tra 10 e 30 anni.`, value: row.y10to30 * factor },
    { key: "over30", sourceId: "maturityOver30", short: t`Oltre 30 anni`, label: t`Emesso con durata originaria superiore a 30 anni: la parte più lontana nel tempo al momento dell’emissione.`, value: row.over30 * factor }
  ];
  const total = items.reduce((sum, item) => sum + item.value, 0);
  const selected = items.find(item => item.key === selection.slice) ?? items[0];
  const shortTermShare = items[0].value / total * 100;
  // La terza tessera ripeteva la seconda finché la voce scelta era "Fino a 1 anno", cioè
  // all'apertura: qui porta invece il confronto con il primo anno pubblicato, che è la sola
  // notizia contenuta in una serie di sei anni.
  const firstRow = rows[0];
  const shareIn = (source, key) => source[key] / ["upTo1", "y1to5", "y5to10", "y10to30", "over30"].reduce((sum, field) => sum + source[field], 0) * 100;
  const shortTermThen = firstRow.year === row.year ? null : shareIn(firstRow, "upTo1");
  return {
    controls: controlSelect("year", t`Anno`, [...rows].reverse().map(item => item.year), row.year),
    stage: categoryBarStage(items, selected, t`Durata all’emissione del debito`),
    mount: stage => mountCategoryBars(stage, items, selected.key, key => {
      selection.slice = key;
      renderDebtExplorer();
    }),
    readout: metric(`${row.year}`, formatCompactMoney(total), t`stock totale nella scomposizione per durata all’emissione, ${pensionValueModeNote()}` + debtProvisionalNote(row, ["upTo1", "y1to5", "y5to10", "y10to30", "over30"]))
      + metric(`${selected.short}`, `${decimalFormatter.format(selected.value / total * 100)}%`, t`quota sul totale`)
      + metric(t`Debito a breve termine`, `${decimalFormatter.format(shortTermShare)}%`, shortTermThen === null
        ? t`emesso con durata originaria entro l’anno; è il primo anno pubblicato`
        : t`emesso con durata originaria entro l’anno; era ${decimalFormatter.format(shortTermThen)}% nel ${firstRow.year} (calcolo del portale)`),
    // Due paragrafi invece di un muro di nove righe sul telefono, e senza la prima frase:
    // l'occhiello sopra il grafico dice già che è la durata all'emissione.
    boundary: t`Un BTP trentennale emesso anni fa resta in “oltre 30 anni” anche quando manca poco al rimborso. Questa scheda non dice quindi quanto debito va rifinanziato nei prossimi dodici mesi: quella è la vita media residua, una misura diversa che questa serie non contiene.`
      + "\n\n"
      + t`Una quota più alta a breve termine espone a rifinanziamenti più frequenti, non necessariamente a un costo maggiore: il tasso pagato dipende dalle condizioni di mercato al momento dell’emissione.`,
    source: debtDatasetSources(items)
  };
}

const analysisPlaygroundCtl = mountPlayground({
  deckEl: elements.analysisDeck,
  deckAttr: "explorer-id",
  urlParam: "analysis",
  deckScenes: explorerQuestions,
  deepScenes: deepDiveQuestions,
  sceneField: "explorerId",
  selectionsField: "explorerSelections",
  renderers: {
    budget: renderBudgetExplorer,
    taxes: renderTaxesExplorer,
    rigidity: renderRigidityExplorer,
    governments: renderGovernmentsExplorer,
    households: renderHouseholdsExplorer,
    works: renderWorksExplorer,
    territories: renderTerritoriesExplorer,
    health: renderHealthExplorer
  },
  els: {
    number: elements.playgroundNumber, title: elements.playgroundTitle, lead: elements.playgroundLead,
    controls: elements.playgroundControls, stage: elements.playgroundStage, readout: elements.playgroundReadout,
    boundary: elements.playgroundBoundary, source: elements.playgroundSource, playground: elements.analysisPlayground
  },
  guard: () => !!(state.analyses && state.households),
  onControlChange: (sceneId, key, selection) => {
    if (sceneId === "territories" && key === "region") delete selection.municipality;
    if (sceneId === "works" && key === "region") selection.project = "total";
    if (sceneId === "households" && key === "measure") delete selection.focus;
  }
});
function renderExplorer() { analysisPlaygroundCtl.render(); }

const pensionsPlaygroundCtl = mountPlayground({
  deckEl: elements.pensionsDeck,
  deckAttr: "pension-scene-id",
  urlParam: "scene",
  deckScenes: pensionScenes,
  sceneField: "pensionSceneId",
  selectionsField: "pensionSelections",
  renderers: {
    spend: renderPensionSpendScene,
    funding: renderPensionFundingScene,
    pensioners: renderPensionersScene,
    retirement: renderRetirementWaveScene
  },
  els: {
    number: elements.pensionsPlaygroundNumber, title: elements.pensionsPlaygroundTitle, lead: elements.pensionsPlaygroundLead,
    controls: elements.pensionsPlaygroundControls, stage: elements.pensionsPlaygroundStage, readout: elements.pensionsPlaygroundReadout,
    boundary: elements.pensionsPlaygroundBoundary, source: elements.pensionsPlaygroundSource, playground: elements.pensionsPlayground
  },
  guard: () => !!state.pensions,
  onControlChange: (sceneId, key, selection) => {
    if (sceneId === "funding" && key === "year") delete selection.slice;
    if (sceneId === "retirement" && key === "age") delete selection.focus;
  }
});
function renderPensionsExplorer() {
  pensionsPlaygroundCtl.render();
  // L'HTML spedisce mazzo e pannello con le sagome di attesa e aria-busy: su rete lenta la
  // pagina dice che sta caricando invece di restare vuota sotto la domanda.
  elements.pensionsDeck?.removeAttribute("aria-busy");
  elements.pensionsPlayground?.removeAttribute("aria-busy");
}

const debtPlaygroundCtl = mountPlayground({
  deckEl: elements.debtDeck,
  deckAttr: "debt-scene-id",
  urlParam: "scene",
  deckScenes: debtScenes,
  sceneField: "debtSceneId",
  selectionsField: "debtSelections",
  renderers: {
    stock: renderDebtStockScene,
    instruments: renderDebtInstrumentScene,
    holders: renderDebtHolderScene,
    maturity: renderDebtMaturityScene
  },
  els: {
    number: elements.debtPlaygroundNumber, title: elements.debtPlaygroundTitle, lead: elements.debtPlaygroundLead,
    controls: elements.debtPlaygroundControls, stage: elements.debtPlaygroundStage, readout: elements.debtPlaygroundReadout,
    boundary: elements.debtPlaygroundBoundary, source: elements.debtPlaygroundSource, playground: elements.debtPlayground
  },
  guard: () => !!state.debt,
  onControlChange: (sceneId, key, selection) => {
    if (key === "year") delete selection.slice;
    if (sceneId === "stock" && key === "unit") delete selection.focus;
  }
});
// La domanda del titolo ("quanto debito?") ha la sua risposta nella prima frase della
// sezione: senza, il primo numero grande della pagina è quello degli interessi e un lettore
// che scorre legge 104,8 mld € come se fosse il debito. Lo scrive il codice dai dati, non
// l'HTML, così non resta indietro quando Eurostat pubblica un anno nuovo.
function renderDebtIntroAnswer() {
  if (!elements.debtIntroAnswer || !state.debt) return;
  const row = [...state.debt.stock].reverse().find(item => Number.isFinite(item.euro) && Number.isFinite(item.gdpShare));
  const factor = row ? (state.valueMode === "real" ? realFactor(row.year) : 1) : null;
  elements.debtIntroAnswer.textContent = row && factor != null
    ? t`A fine ${row.year} il debito pubblico italiano vale ${formatCompactMoney(row.euro * factor)}, ${numberArticle(row.gdpShare)}${decimalFormatter.format(row.gdpShare)}% del PIL.`
    : "";
}

function renderDebtExplorer() {
  renderDebtIntroAnswer();
  debtPlaygroundCtl.render();
  // L'HTML spedisce mazzo e pannello già scritti, con la prima domanda e la riga di attesa:
  // finché debt.json non arriva al posto del cuore della pagina c'era un rettangolo bianco
  // alto 450px, e per chi non esegue JavaScript le quattro domande non esistevano.
  if (!state.debt) return;
  elements.debtDeck?.removeAttribute("aria-busy");
  elements.debtPlayground?.removeAttribute("aria-busy");
}

// ── Ricchezza delle famiglie (Banca d'Italia, conti distributivi DWA) ──
// Terza fonte esterna dichiarata del portale, accanto a ISTAT (inflazione) ed
// Eurostat: le soglie dei decili sono pubblicate dalla fonte, la posizione fra
// una soglia e l'altra è una stima del portale per interpolazione, detta come tale.

const wealthScenes = [
  { id: "quanto", short: t`Quanta ricchezza`, title: t`Quanto possiedono le famiglie italiane?`, lead: t`Il patrimonio netto, cioè tutto quello che le famiglie possiedono meno i debiti, nel tempo: mediana (la famiglia di mezzo), media (totale diviso famiglie) e totale nazionale.` },
  { id: "composizione", short: t`Com’è fatta`, title: t`Com’è fatta questa ricchezza?`, lead: t`Case, conti, titoli, imprese: di che cosa è composto il patrimonio delle famiglie, e quanto pesano i debiti.` },
  { id: "distribuzione", short: t`Chi ha quanto`, title: t`Come è divisa tra le famiglie?`, lead: t`La ricchezza ripartita per fasce: quanto possiede la metà meno ricca e quanto il 10% più ricco.` },
  { id: "distanza", short: t`Quanto è lontana la cima`, title: t`Quanto è lontana la cima?`, lead: t`La distanza in euro fra una famiglia media del 10% più ricco e una della metà meno ricca, anno per anno: un altro modo, oltre all’indice di Gini, di leggere la stessa disuguaglianza.` },
  { id: "scenario", short: t`E se le case…`, title: t`E se le case valessero di più?`, lead: t`Una simulazione del portale: se tutte le case valessero il 10, 20 o 30% in più, quanto guadagnerebbe la famiglia media di ogni fascia, e chi ci guadagnerebbe davvero?` },
  { id: "gradino", short: t`Chi fatica con la casa`, title: t`Chi fatica a pagare la casa?`, lead: t`Comprare casa è il primo gradino della scala della ricchezza. Eurostat conta chi spende più del 40% del reddito per l’abitazione: in affitto capita molto più spesso che in una casa di proprietà.` },
  { id: "conti", short: t`Conti e depositi`, title: t`Quanto c’è su conti e depositi?`, lead: t`I soldi che le famiglie tengono liquidi: quanti sono in tutto, quanti in media a famiglia, e come sono distribuiti.` }
];

function wealthSelection(id, defaults) {
  state.wealthSelections[id] = { ...defaults, ...(state.wealthSelections[id] ?? {}) };
  return state.wealthSelections[id];
}

function wealthSource() {
  const source = state.wealth.source;
  const link = source.fileUrl ? ` · <a href="${escapeHtml(source.fileUrl)}" target="_blank" rel="noreferrer">${t`apri i dati`} ↗</a>` : "";
  return `${t`Fonte: Banca d’Italia, Conti distributivi sulla ricchezza delle famiglie (statistiche sperimentali)`}${link}`;
}

function wealthValueModeNote() {
  return state.valueMode === "real" ? t`euro rivalutati a oggi (${state.inflationBaseYear}), corretti per l’inflazione` : t`euro come pubblicati dalla Banca d’Italia, senza rivalutazione`;
}

// Le fasce della classifica come le pubblica la fonte: la metà meno ricca in un
// blocco unico, poi un gradino per ogni decile dal sesto in su.
function wealthGroupShort(group) {
  if (group.key === "b50") return t`Metà meno ricca`;
  if (group.key === "d10") return t`10% più ricco`;
  return t`Fascia ${group.fromPercentile}–${group.toPercentile}%`;
}

const WEALTH_PERCENTILES = [20, 40, 50, 60, 70, 80, 90];

// Posizione nella classifica ufficiale: sopra o sotto ogni soglia pubblicata il dato
// è della fonte; fra due soglie interpoliamo linearmente, ed è una stima del portale.
function wealthPercentileFor(amount, thresholds) {
  if (!Number.isFinite(amount)) return null;
  if (amount < thresholds.p20) return { kind: "bottom", percentile: 20 };
  if (amount >= thresholds.p90) return { kind: "top", percentile: 90 };
  for (let i = 1; i < WEALTH_PERCENTILES.length; i += 1) {
    const lower = WEALTH_PERCENTILES[i - 1];
    const upper = WEALTH_PERCENTILES[i];
    const lowerValue = thresholds[`p${lower}`];
    const upperValue = thresholds[`p${upper}`];
    if (amount >= lowerValue && amount < upperValue) {
      const t = (amount - lowerValue) / (upperValue - lowerValue);
      return { kind: "mid", percentile: lower + t * (upper - lower) };
    }
  }
  return null;
}

function wealthGroupForPercentile(percentile) {
  const groups = state.wealth.groups;
  if (percentile < 50) return groups.find(group => group.key === "b50");
  return groups.find(group => percentile >= group.fromPercentile && percentile < group.toPercentile) ?? groups.find(group => group.key === "d10");
}

function wealthQuarterLabel(coverage) {
  return coverage.latestQuarter ? t`${coverage.latestQuarter}° trimestre ${coverage.latestYear}` : `${coverage.latestYear}`;
}

// "il 50%" ma "l'81%": l'articolo segue il suono del numero letto ad alta voce
// (uno, otto, undici e le decine ottanta–ottantanove iniziano per vocale).
function percentText(value) {
  const vowelSound = value === 1 || value === 8 || value === 11 || (value >= 80 && value <= 89);
  return vowelSound ? t`l’${value}%` : t`il ${value}%`;
}

// La frase di apertura della pagina: nel sorgente c'e' una copia con i numeri dello
// snapshot (per chi legge prima che i dati arrivino), qui la riscriviamo dai dati veri.
function renderWealthLead() {
  if (!elements.wealthLead || !state.wealth) return;
  const data = state.wealth;
  const latest = data.series.at(-1);
  const top = data.groups.find(group => group.key === "d10")?.years.at(-1);
  const bottom = data.groups.find(group => group.key === "b50")?.years.at(-1);
  if (!latest || top?.shareOfNetWealth == null || bottom?.shareOfNetWealth == null) return;
  elements.wealthLead.textContent = t`La famiglia italiana a metà classifica possiede ${formatCompactMoney(latest.medianWealth)} fra casa, conti e titoli, tolti i debiti. Il 10% più ricco possiede il ${decimalFormatter.format(top.shareOfNetWealth)}% di tutta la ricchezza netta, la metà meno ricca il ${decimalFormatter.format(bottom.shareOfNetWealth)}%. Qui puoi vedere quanta ricchezza c’è, come è divisa, e dove ti collochi tu.`;
}

function renderWealthPlacement() {
  if (!elements.wealthPlacement || !state.wealth) return;
  renderWealthLead();
  const data = state.wealth;
  const thresholds = data.thresholds.at(-1);
  const latest = data.series.find(row => row.year === thresholds.year) ?? data.series.at(-1);
  // La mediana va usata esatta: arrotondata al migliaio per difetto cadeva 112 € sotto la
  // soglia p50 pubblicata, quindi il caso base della pagina finiva nella metà meno ricca
  // mentre il titolo grande diceva “circa il 50%”.
  const median = latest.medianWealth;
  elements.wealthMedian.textContent = t`Usa il patrimonio mediano (${formatCompactMoney(median)})`;
  if (!state.wealthAmountTouched && elements.wealthAmount.value === "") elements.wealthAmount.value = String(median);
  const amount = Number.parseFloat(elements.wealthAmount.value);
  // Un pulsante che riscrive il numero già presente nel campo non fa niente: resta in
  // pagina, perché è anche il modo in cui il lettore legge la mediana, ma disattivato.
  elements.wealthMedian.disabled = amount === median;
  const position = wealthPercentileFor(amount, thresholds);
  if (!position) {
    elements.wealthPlacementHeadline.innerHTML = `<p class="wealth-placement-empty">${t`Scrivi il patrimonio netto della tua famiglia per vedere dove si colloca.`}</p>`;
    elements.wealthPlacementGroup.hidden = true;
    elements.wealthPlacementGroup.innerHTML = "";
    return;
  }
  const percentile = Math.round(position.percentile);
  const millions = share => decimalFormatter.format(latest.households * share / 100 / 1_000_000);
  let headline;
  let detail;
  if (position.kind === "top") {
    headline = t`La tua famiglia è nel 10% più ricco`;
    detail = t`Possiede più del 90% delle famiglie italiane, circa ${millions(90)} milioni. Oltre la soglia dei ${formatCompactMoney(thresholds.p90)} i dati pubblici non distinguono di più.`;
  } else if (position.kind === "bottom") {
    headline = t`La tua famiglia è nel 20% meno ricco`;
    detail = t`Almeno l’80% delle famiglie, circa ${millions(80)} milioni, possiede più della tua. Sotto la soglia dei ${formatCompactMoney(thresholds.p20)} i dati pubblici non distinguono di più.`;
  } else {
    headline = t`Più ricca di circa ${percentText(percentile)} delle famiglie`;
    detail = t`E circa ${percentText(100 - percentile)} (${millions(100 - percentile)} milioni di famiglie) possiede più della tua.`;
  }
  // Il gruppo si legge sullo stesso percentile arrotondato che scrive il titolo grande: con
  // quello grezzo (49,977) titolo e riquadro potevano cadere in due fasce diverse.
  const group = wealthGroupForPercentile(percentile);
  const groupRow = group.years.at(-1);
  const averages = groupRow.perHousehold;
  const withoutHousing = averages.netWealth - averages.housing;
  const housingShare = shareOf(averages.housing, averages.totalAssets);
  // Il nome del gruppo entra nella frase come complemento ("le famiglie della metà meno
  // ricca"), quindi porta con sé la preposizione articolata: con l'articolo semplice la
  // frase leggeva "le famiglie di la metà meno ricca".
  const groupName = group.key === "b50" ? t`della metà meno ricca` : group.key === "d10" ? t`del 10% più ricco` : t`della fascia ${group.fromPercentile}–${group.toPercentile}% della classifica`;
  const withoutHousingText = withoutHousing >= 0
    ? t`la media della fascia scende a ${formatCompactMoney(withoutHousing)} a famiglia, di cui ${formatCompactMoney(averages.deposits)} su conti e depositi`
    : t`la media della fascia scende sotto zero: mutui e altri debiti superano tutto il resto`;
  const housingShareText = housingShare === null ? t`n.d.` : `${decimalFormatter.format(housingShare)}%`;
  // La metà meno ricca va da zero alla soglia mediana: la sua media non descrive una
  // famiglia che sta in cima alla fascia, e va detto invece di lasciarlo intendere.
  const wideNote = group.key === "b50"
    ? ` ${t`Questa fascia è larghissima, da 0 a ${formatCompactMoney(thresholds.p50)}: la media vale per l’insieme, non per una singola famiglia.`}`
    : "";
  elements.wealthPlacementHeadline.innerHTML = `<span>${t`Con ${escapeHtml(formatCompactMoney(amount))}`}</span><b>${escapeHtml(headline)}</b><small>${escapeHtml(detail)}</small>`;
  elements.wealthPlacementGroup.hidden = false;
  elements.wealthPlacementGroup.innerHTML = `<b>${t`E senza contare la casa?`}</b><p>${escapeHtml(t`Una classifica ufficiale senza gli immobili non esiste: le soglie valgono solo sul patrimonio totale. Le famiglie ${groupName} possiedono in media ${formatCompactMoney(averages.totalAssets)} fra casa, conti, titoli e imprese, e di questi ${formatCompactMoney(averages.housing)} sono case e immobili: il ${housingShareText}. Tolti mutui e altri debiti restano in media ${formatCompactMoney(averages.netWealth)} a famiglia; tolti anche gli immobili, ${withoutHousingText}.${wideNote}`)}</p>`;
  elements.wealthLocatorBoundary.textContent = t`Le soglie sono pubblicate dalla Banca d’Italia (${wealthQuarterLabel(data.coverage)}) e valgono per il patrimonio netto dell’intera famiglia, non della singola persona. Il patrimonio mediano del pulsante è quello della famiglia a metà classifica: metà delle famiglie possiede meno, metà possiede di più. Fra una soglia e l’altra la posizione è stimata dal portale per interpolazione: per questo diciamo “circa”. Le medie di gruppo vengono dalla stessa fonte; la quota della casa e il patrimonio senza immobili sono calcoli del portale su quelle medie. Questa scheda resta come pubblicata, senza rivalutazione: soglie e medie sono dell’ultimo anno disponibile, quindi l’interruttore “Rivalutato a oggi” non le cambia.`;
}

function renderWealthTotalScene() {
  const data = state.wealth;
  const selection = wealthSelection("quanto", { measure: "median", focus: null });
  const measures = {
    median: { label: t`Mediana per famiglia`, note: t`metà delle famiglie possiede meno, metà possiede di più`, value: row => row.medianWealth },
    mean: { label: t`Media per famiglia`, note: t`il totale nazionale diviso per il numero di famiglie`, value: row => row.perHousehold.netWealth },
    total: { label: t`Totale nazionale`, note: t`il patrimonio netto di tutte le famiglie messe insieme`, value: row => row.netWealth }
  };
  const measure = measures[selection.measure] ?? measures.median;
  const points = data.series
    .map(row => ({ year: row.year, value: measure.value(row) }))
    .filter(item => Number.isFinite(item.value))
    .map(item => ({ ...item, value: item.value * inflationFactor(item.year) }));
  if (!points.length) return unavailableScene(t`Nessun anno di questa serie è disponibile in questi dati.`, wealthSource());
  const latestPoint = points.at(-1);
  const selectedYear = Number(selection.focus) || latestPoint.year;
  const selected = points.find(item => item.year === selectedYear) ?? latestPoint;
  const row = data.series.find(item => item.year === selected.year);
  const meanOverMedian = row.medianWealth ? row.perHousehold.netWealth / row.medianWealth : null;
  return {
    // Le voci portano il nome della misura e basta: la glossa fra parentesi ("quella di
    // mezzo") non entrava nel selettore chiuso, che è quello che il lettore vede quasi
    // sempre, e restava "Mediana per famig". Le tre glosse sono già nell'introduzione
    // della scena e nella nota sotto il numero grande, dove hanno tutta la riga.
    controls: controlSelect("measure", t`Misura`, Object.entries(measures).map(([value, item]) => ({ value, label: item.label })), selection.measure),
    stage: echartsStage(t`Patrimonio netto delle famiglie dal ${points[0].year} al ${latestPoint.year} (${measure.label.toLocaleLowerCase(LANG)})`),
    mount: stage => mountStageTimeLine(stage, points, selected.year, {
      formatValue: formatCompactMoney,
      money: true,
      // Stesso testo dello stage, misura compresa: senza, lo screen reader sentiva lo stesso
      // nome per una serie in euro per famiglia e per una in miliardi nazionali.
      ariaTitle: t`Patrimonio netto delle famiglie dal ${points[0].year} al ${latestPoint.year} (${measure.label.toLocaleLowerCase(LANG)})`,
      onSelectYear: year => {
        selection.focus = String(year);
        renderWealthExplorer();
      }
    }),
    readout: metric(`${measure.label}, ${selected.year}`, formatCompactMoney(selected.value), `${measure.note} · ${wealthValueModeNote()}`)
      + metric(t`Media contro mediana`, meanOverMedian === null ? t`n.d.` : t`${decimalFormatter.format(meanOverMedian)} volte`, t`rapporto fra la media e la mediana pubblicate, calcolato dal portale: i patrimoni grandi tirano su la media`)
      + metric(t`Famiglie`, t`${decimalFormatter.format(row.households / 1_000_000)} milioni`, t`numero ricavato dal rapporto fra totale e valore per famiglia`),
    boundary: t`Patrimonio netto: tutto quello che le famiglie possiedono (case e immobili a valore di mercato, conti, titoli, imprese) meno mutui e altri debiti. Ogni anno mostra il valore di fine anno (ultimo trimestre pubblicato). La mediana dice com’è messa la famiglia “di mezzo”; la media risente dei patrimoni più grandi, e la distanza fra le due è già una misura di quanto la ricchezza è concentrata.`,
    source: wealthSource()
  };
}

// La stessa scomposizione per voce vale per il totale nazionale e, in media per
// famiglia, per ogni fascia della classifica: il selettore "Chi guardiamo" cambia
// solo la riga di dati, le voci restano quelle pubblicate dalla fonte.
function wealthCompositionItems(values, factor) {
  return [
    { key: "housing", short: t`Case e immobili`, label: t`Abitazioni e altri immobili delle famiglie, al valore di mercato stimato nei conti patrimoniali.`, value: values.housing * factor },
    { key: "business", short: t`Imprese e partecipazioni`, label: t`Il valore delle imprese, delle partecipazioni e delle azioni non quotate in mano alle famiglie: due voci della fonte sommate qui, dichiarandolo.`, value: (values.financialBusiness + values.nonFinancialBusiness) * factor },
    { key: "deposits", short: t`Conti e depositi`, label: t`Conti correnti, depositi a risparmio e strumenti simili: la parte più liquida del patrimonio.`, value: values.deposits * factor },
    { key: "funds", short: t`Fondi comuni`, label: t`Quote di fondi comuni di investimento.`, value: values.fundShares * factor },
    { key: "insurance", short: t`Assicurazioni e rendite`, label: t`Assicurazioni sulla vita e diritti a rendite accumulati dalle famiglie.`, value: values.insurance * factor },
    { key: "securities", short: t`Titoli e obbligazioni`, label: t`Titoli di Stato e obbligazioni possedute direttamente.`, value: values.debtSecurities * factor },
    { key: "shares", short: t`Azioni quotate`, label: t`Azioni di società quotate in borsa possedute direttamente.`, value: values.listedShares * factor }
  ].sort((left, right) => right.value - left.value);
}

// La vista "Confronta le fasce" è la figura più efficace dell'analisi neozelandese
// rifatta sui dati italiani: una barra al 100% per fascia, e si vede a colpo
// d'occhio che la ricchezza di mezzo sta nel mattone e quella in cima altrove.
function renderWealthBandMixScene(data, rows, selection) {
  const row = rows.find(item => item.year === Number(selection.year)) ?? rows.at(-1);
  const mixes = data.groups.map(group => {
    const groupRow = group.years.find(item => item.year === row.year);
    if (!groupRow || !(groupRow.perHousehold.totalAssets > 0)) return null;
    const values = groupRow.perHousehold;
    return {
      short: wealthGroupShort(group),
      housing: values.housing / values.totalAssets * 100,
      business: (values.financialBusiness + values.nonFinancialBusiness) / values.totalAssets * 100,
      financial: (values.deposits + values.debtSecurities + values.listedShares + values.fundShares + values.insurance) / values.totalAssets * 100
    };
  }).filter(Boolean);
  if (!mixes.length) return unavailableScene(t`Nessun anno con le medie di tutte le fasce in questi dati.`, wealthSource());
  const national = { housing: row.housing / row.totalAssets * 100 };
  const last = mixes.at(-1);
  // La fascia con la quota più alta in case non è la prima barra: nel 2025 è la 50–60%.
  // Dire "la metà meno ricca" davanti a un grafico che mostra un picco altrove sembrava
  // un errore di calcolo.
  const peak = mixes.reduce((best, mix) => mix.housing > best.housing ? mix : best);
  // I tre segmenti in ordine: case a sinistra e imprese a destra, cioè le due metà della
  // tesi, entrambe allineate a un bordo. In mezzo la finanza, che varia meno.
  const stage = `<div class="bandmix-board">
    <p class="scenario-legend"><span><i class="mix-housing"></i>${t`Case e immobili`}</span><span><i class="mix-financial"></i>${t`Conti, titoli, fondi e assicurazioni`}</span><span><i class="mix-business"></i>${t`Imprese e partecipazioni`}</span><span class="bandmix-legend-note">${t`le sette voci della fonte, qui raccolte in tre gruppi`}</span></p>
    ${mixes.map(mix => `<div class="bandmix-row">
      <span>${escapeLabel(mix.short)}</span>
      <div class="bandmix-bar" aria-hidden="true"><i class="mix-housing" style="width:${mix.housing}%"></i><i class="mix-financial" style="width:${mix.financial}%"></i><i class="mix-business" style="width:${mix.business}%"></i></div>
      <b><span>${t`${Math.round(mix.housing)}% case`}</span><span>${t`${Math.round(mix.financial)}% conti e titoli`}</span><span>${t`${Math.round(mix.business)}% imprese`}</span></b>
    </div>`).join("")}
  </div>`;
  return {
    controls: null,
    lead: t`Di che cosa sono fatte le attività di ogni fascia: il mattone in mezzo alla classifica, imprese e finanza in cima. Qui i debiti non entrano: si confrontano le attività.`,
    stage,
    readout: metric(peak.short, t`${Math.round(peak.housing)}% in case`, t`la fascia con la quota più alta in case e immobili`)
      + metric(t`Il 10% più ricco`, t`${Math.round(last.housing)}% in case`, t`il resto è soprattutto in imprese, partecipazioni e attività finanziarie`)
      + metric(t`Tutte le famiglie`, t`${Math.round(national.housing)}% in case`, t`totale nazionale nel ${row.year}: è una media pesata sul patrimonio, e il 10% più ricco, che possiede la fetta più grande, la tira verso il basso`),
    boundary: t`Ogni barra somma al 100% le attività medie di una famiglia della fascia; le quote sono rapporti fra le voci pubblicate, calcolati dal portale. “Imprese e partecipazioni” somma due voci della fonte, dichiarandolo; “conti, titoli, fondi e assicurazioni” raggruppa le attività finanziarie restanti. I debiti qui non compaiono: si confrontano le attività, il patrimonio netto li sottrae. È il motivo per cui un rincaro delle case ridistribuisce le quote: la ricchezza di mezzo sta nel mattone, quella in cima nelle imprese e nella finanza. Sono quote, cioè rapporti fra voci dello stesso anno: l’interruttore “Rivalutato a oggi” non le cambia.`,
    source: wealthSource()
  };
}

function renderWealthCompositionScene() {
  const data = state.wealth;
  const rows = data.series.filter(row => Number.isFinite(row.totalAssets));
  const latest = rows.at(-1);
  const selection = wealthSelection("composizione", { year: String(latest.year), band: "all", slice: "housing" });
  const row = rows.find(item => item.year === Number(selection.year)) ?? latest;
  const factor = inflationFactor(row.year);
  const group = data.groups.find(item => item.key === selection.band);
  const bandControl = controlSelect("band", t`Chi guardiamo`, [
    { value: "all", label: t`Tutte le famiglie (totale)` },
    { value: "confronto", label: t`Confronta le fasce` },
    ...data.groups.map(item => ({ value: item.key, label: item.label }))
  ], group ? group.key : (selection.band === "confronto" ? "confronto" : "all"));
  const yearControl = controlSelect("year", t`Anno`, [...rows].reverse().map(item => item.year), row.year);
  if (selection.band === "confronto") return { ...renderWealthBandMixScene(data, rows, selection), controls: bandControl + yearControl };
  const groupRow = group?.years.find(item => item.year === row.year);
  const values = groupRow ? groupRow.perHousehold : row;
  const items = wealthCompositionItems(values, factor);
  const debts = (values.mortgages + values.otherDebt) * factor;
  const selected = items.find(item => item.key === selection.slice) ?? items[0];
  const housingShare = shareOf(values.housing, values.totalAssets);
  // La frase di lettura diceva “più di metà della ricchezza è nelle case”: vero nel 2010
  // (55,7%), falso dal 2021 in poi (46,0% nel 2025), e sotto una barra etichettata 46,0%.
  // Ora la quota si calcola e si dice accanto a quella del primo anno pubblicato.
  const firstRow = rows[0];
  const firstShare = shareOf(firstRow.housing, firstRow.totalAssets);
  const shareText = value => value === null ? t`n.d.` : `${decimalFormatter.format(value)}%`;
  const housingTrend = firstShare === null || housingShare === null || firstRow.year === row.year
    ? t`Le case e gli altri immobili sono la voce più grande: da soli pesano ${shareText(housingShare)} delle attività delle famiglie nel ${row.year}.`
    : t`Le case e gli altri immobili sono la voce più grande, ma pesano meno di una volta: ${shareText(housingShare)} delle attività delle famiglie nel ${row.year}, erano ${shareText(firstShare)} nel ${firstRow.year}.`;
  return {
    controls: bandControl + yearControl,
    stage: categoryBarStage(items, selected, group ? t`Composizione del patrimonio, in media per famiglia: ${group.label}` : t`Composizione del patrimonio delle famiglie`),
    mount: stage => mountCategoryBars(stage, items, selected.key, key => {
      selection.slice = key;
      renderWealthExplorer();
    }),
    readout: group
      ? metric(`${row.year}`, formatCompactMoney(values.totalAssets * factor), t`attività in media per una famiglia della fascia · ${wealthValueModeNote()}`)
        + metric(t`Di cui case e immobili`, housingShare === null ? t`n.d.` : `${decimalFormatter.format(housingShare)}%`, t`rapporto fra due voci pubblicate, calcolato dal portale`)
        + metric(t`Patrimonio netto`, formatCompactMoney(values.netWealth * factor), t`attività meno debiti, in media per famiglia della fascia`)
      : metric(`${row.year}`, formatCompactMoney(values.totalAssets * factor), t`tutte le attività delle famiglie · ${wealthValueModeNote()}`)
        + metric(t`Debiti`, `−${formatCompactMoney(debts)}`, t`mutui e altri debiti, già sottratti nel patrimonio netto`)
        + metric(t`Patrimonio netto`, formatCompactMoney(values.netWealth * factor), t`attività meno debiti`),
    boundary: group
      ? t`${housingTrend} Il patrimonio cambia faccia lungo la classifica: dalla metà meno ricca fino al nono decile la voce più grande è quella delle case, mentre per il 10% più ricco la maggior parte sta in imprese, partecipazioni e attività finanziarie. È la chiave della domanda «E se le case valessero di più?». I valori sono medie per famiglia della fascia; “Imprese e partecipazioni” somma due voci della fonte (partecipazioni finanziarie e ricchezza d’impresa non finanziaria), le altre voci sono come pubblicate. Gli importi sono come pubblicati; le percentuali sono il loro rapporto sul totale delle sette voci, calcolato dal portale.`
      : t`${housingTrend} Per questo la domanda “e senza la casa?” cambia così tanto le classifiche. “Imprese e partecipazioni” somma due voci della fonte (partecipazioni finanziarie e ricchezza d’impresa non finanziaria); le altre voci sono come pubblicate. I depositi comprendono conti correnti e depositi a risparmio. Gli importi sono come pubblicati; le percentuali sono il loro rapporto sul totale delle sette voci, calcolato dal portale.`,
    source: wealthSource()
  };
}

function renderWealthDistributionScene() {
  const data = state.wealth;
  const years = data.series.filter(row => Number.isFinite(row.netWealth)).map(row => row.year);
  const selection = wealthSelection("distribuzione", { year: String(years.at(-1)), slice: "d10" });
  const year = years.includes(Number(selection.year)) ? Number(selection.year) : years.at(-1);
  const row = data.series.find(item => item.year === year);
  const factor = inflationFactor(year);
  const items = data.groups.map(group => {
    const groupRow = group.years.find(item => item.year === year);
    if (!(groupRow && groupRow.shareOfNetWealth !== null)) return null;
    const who = group.key === "b50"
      ? t`Le famiglie dalla prima alla 50ª su cento nella classifica del patrimonio`
      : t`Le famiglie fra la ${group.fromPercentile}ª e la ${group.toPercentile}ª posizione su cento`;
    return {
      key: group.key,
      short: wealthGroupShort(group),
      label: t`${who}: in media ${formatCompactMoney(groupRow.perHousehold.netWealth * factor)} a famiglia.`,
      value: row.netWealth * groupRow.shareOfNetWealth / 100 * factor,
      share: groupRow.shareOfNetWealth
    };
  }).filter(Boolean);
  if (!items.length) return unavailableScene(t`Nessun anno con la ripartizione per fasce completa in questi dati.`, wealthSource());
  const selected = items.find(item => item.key === selection.slice) ?? items.at(-1);
  const topShare = items.at(-1).share;
  // Le quote pubblicate sono arrotondate a un decimale e sommano a 99,9, non a 100: la
  // percentuale stampata sulla barra (rapporto sul totale delle sei fasce) e quella del
  // riquadro (la quota pubblicata) possono quindi differire di un decimo. Se un anno
  // sommasse a 100 la frase non servirebbe, quindi si accende solo quando serve.
  const shareSum = items.reduce((sum, item) => sum + item.share, 0);
  const roundingNote = Math.abs(shareSum - 100) < 0.05
    ? ""
    : ` ${t`Le quote pubblicate sono arrotondate a un decimale e sommano a ${decimalFormatter.format(shareSum)}: la percentuale scritta sulla barra, che è il rapporto sul totale delle sei fasce, può differire di un decimo dalla quota pubblicata qui sotto.`}`;
  return {
    controls: controlSelect("year", t`Anno`, [...years].reverse(), year),
    stage: categoryBarStage(items, selected, t`Ricchezza netta per fascia di famiglie`),
    mount: stage => mountCategoryBars(stage, items, selected.key, key => {
      selection.slice = key;
      renderWealthExplorer();
    }),
    readout: metric(selected.short, `${decimalFormatter.format(selected.share)}%`, t`quota di tutta la ricchezza netta nel ${year}`)
      + metric(t`Il 5% più ricco`, row.top5Share === null ? t`n.d.` : `${decimalFormatter.format(row.top5Share)}%`, t`cinque famiglie su cento, cioè la metà di sopra del 10% più ricco: da sole hanno quasi tutto quel ${decimalFormatter.format(topShare)}%`)
      + metric(t`Indice di Gini`, row.gini === null ? t`n.d.` : decimalFormatter.format(row.gini), t`da 0 (patrimoni tutti uguali) a 100 (tutto a una famiglia sola)`),
    boundary: t`Le fasce non contengono lo stesso numero di famiglie: la metà meno ricca ne raggruppa cinquanta su cento, le altre dieci ciascuna. Per questo la prima barra va confrontata con la somma delle altre cinque, non con una sola. Se la ricchezza fosse distribuita in parti uguali, la metà meno ricca ne avrebbe il 50% e il 10% più ricco il 10%: le barre mostrano quanto la realtà si discosta da lì.${roundingNote} Le fasce sono ordinate per patrimonio, non per reddito: una famiglia con stipendio alto e casa in affitto può stare in basso.`,
    source: wealthSource()
  };
}

// Le viste per fascia rispondono a "quanto tiene sui conti chi sta in cima?":
// il 10% più ricco è pubblicato come decile, la parte bassa solo come metà
// meno ricca in blocco: un "10% meno ricco" in questi dati non esiste.
const WEALTH_DEPOSIT_VIEWS = [
  { key: "perFamily", label: t`Media per famiglia`, note: t`in media per famiglia` },
  { key: "total", label: t`Totale nazionale`, note: t`in tutto, su conti e depositi` },
  { key: "d10", label: t`Media nel 10% più ricco`, note: t`in media per una famiglia del 10% più ricco` },
  { key: "b50", label: t`Media nella metà meno ricca`, note: t`in media per una famiglia della metà meno ricca` }
];

function renderWealthDepositsScene() {
  const data = state.wealth;
  const selection = wealthSelection("conti", { measure: "perFamily", focus: null });
  const view = WEALTH_DEPOSIT_VIEWS.find(item => item.key === selection.measure) ?? WEALTH_DEPOSIT_VIEWS[0];
  const group = data.groups.find(item => item.key === view.key);
  const baseRows = group
    ? group.years.map(item => ({ year: item.year, value: item.perHousehold.deposits }))
    : data.series.map(row => ({ year: row.year, value: view.key === "perFamily" ? row.perHousehold.deposits : row.deposits }));
  const points = baseRows
    .filter(item => Number.isFinite(item.value))
    .map(item => ({ ...item, value: item.value * inflationFactor(item.year) }));
  if (!points.length) return unavailableScene(t`Nessun anno di questa serie è disponibile in questi dati.`, wealthSource());
  const latestPoint = points.at(-1);
  const selectedYear = Number(selection.focus) || latestPoint.year;
  const selected = points.find(item => item.year === selectedYear) ?? latestPoint;
  const row = data.series.find(item => item.year === selected.year);
  const factor = inflationFactor(selected.year);
  const topGroup = data.groups.find(item => item.key === "d10")?.years.find(item => item.year === selected.year);
  const bottomGroup = data.groups.find(item => item.key === "b50")?.years.find(item => item.year === selected.year);
  // "Il 10% più ricco ha solo 235.000 €?" No: qui si contano solo i depositi.
  // Titoli, fondi, azioni e polizze della stessa famiglia stanno in questa cifra,
  // mostrata accanto per non far leggere i conti correnti come tutta la liquidità.
  const investmentsOf = groupRow => groupRow ? (groupRow.perHousehold.debtSecurities + groupRow.perHousehold.listedShares + groupRow.perHousehold.fundShares + groupRow.perHousehold.insurance) * factor : null;
  const bandInvestments = view.key === "d10" ? investmentsOf(topGroup) : view.key === "b50" ? investmentsOf(bottomGroup) : null;
  // In "Come pubblicato" la linea sale e chi non tocca niente conclude che le famiglie
  // tengono sempre più soldi sul conto. In euro di oggi la stessa serie è quasi ferma:
  // la nota lo dice con i numeri, invece di lasciarlo scoprire all'interruttore.
  const firstPoint = points[0];
  const inTodayEuros = point => {
    if (state.valueMode === "real") return point.value;
    const factorAt = realFactor(point.year);
    return factorAt === null ? null : point.value * factorAt;
  };
  const realStart = inTodayEuros(firstPoint);
  const realEnd = inTodayEuros(latestPoint);
  const realChange = realStart !== null && realEnd !== null && realStart > 0 ? changePercent(realEnd, realStart) : null;
  const inflationNote = realChange === null
    ? t`L’indice ISTAT non copre tutti gli anni della serie: qui il confronto resta in euro come pubblicati.`
    : state.valueMode === "real"
      ? t`I valori sono già corretti per l’inflazione, in euro ${state.inflationBaseYear}: dal ${firstPoint.year} al ${latestPoint.year} la variazione è ${formatPercent(realChange)}.`
      : t`Sono euro come pubblicati: in euro di oggi il ${firstPoint.year} varrebbe ${formatCompactMoney(realStart)}, quindi dal ${firstPoint.year} al ${latestPoint.year} la variazione al netto dell’inflazione è ${formatPercent(realChange)}. Per vederla sul grafico usa “Rivalutato a oggi”, nella barra “Leggi i valori” in cima alla pagina.`;
  return {
    controls: controlSelect("measure", t`Misura`, WEALTH_DEPOSIT_VIEWS.map(item => ({ value: item.key, label: item.label })), view.key),
    stage: echartsStage(t`Conti e depositi delle famiglie dal ${points[0].year} al ${latestPoint.year} (${view.label.toLocaleLowerCase(LANG)})`),
    mount: stage => mountStageTimeLine(stage, points, selected.year, {
      formatValue: formatCompactMoney,
      money: true,
      // Con la misura nel nome: le quattro viste vanno da 54 mila euro per famiglia a
      // 1.360 miliardi nazionali, e senza dirlo lo screen reader le annuncia uguali.
      ariaTitle: t`Conti e depositi delle famiglie dal ${points[0].year} al ${latestPoint.year} (${view.label.toLocaleLowerCase(LANG)})`,
      onSelectYear: year => {
        selection.focus = String(year);
        renderWealthExplorer();
      }
    }),
    readout: metric(`${selected.year}`, formatCompactMoney(selected.value), `${view.note} · ${wealthValueModeNote()}`)
      + (bandInvestments !== null
        ? metric(t`In titoli, fondi e polizze`, formatCompactMoney(bandInvestments), t`la stessa famiglia media, oltre ai conti: somma di quattro voci della fonte (titoli di debito, azioni quotate, quote di fondi e riserve assicurative), calcolata dal portale. Il quadro completo è in «Com’è fatta questa ricchezza?»`)
        : metric(t`Nel 10% più ricco`, topGroup ? formatCompactMoney(topGroup.perHousehold.deposits * factor) : t`n.d.`, t`solo depositi medi per famiglia della fascia: i suoi investimenti sono contati a parte`))
      + (view.key === "b50" ? metric(t`Nel 10% più ricco`, topGroup ? formatCompactMoney(topGroup.perHousehold.deposits * factor) : t`n.d.`, t`depositi medi per famiglia della fascia`) : metric(t`Nella metà meno ricca`, bottomGroup ? formatCompactMoney(bottomGroup.perHousehold.deposits * factor) : t`n.d.`, t`depositi medi per famiglia della fascia`)),
    boundary: t`Qui si contano solo i soldi tenuti liquidi: conti correnti, depositi a risparmio e strumenti simili (la voce “Depositi” dei conti finanziari). Titoli, fondi, azioni e polizze non ci sono: sono contati a parte, e per le fasce si vedono in «Com’è fatta questa ricchezza?» scegliendo chi guardare. La media nasconde distanze grandi: una famiglia del 10% più ricco tiene sui conti molte volte quello che tiene una famiglia della metà meno ricca. Un “10% meno ricco” non esiste in questi dati: la fonte pubblica la parte bassa della classifica come metà meno ricca, in blocco unico. ${inflationNote}`,
    source: wealthSource()
  };
}

// La distanza in euro fra le medie di due fasce è aritmetica su valori pubblicati
// (la sottrazione è del portale, detta come tale). Va letta accanto al Gini: il
// Gini guarda le proporzioni, la distanza gli euro, e possono muoversi in
// direzioni diverse; idea ripresa da un'analisi del Tesoro neozelandese (AN 21/01).
function renderWealthGapScene() {
  const data = state.wealth;
  const selection = wealthSelection("distanza", { focus: null });
  const top = data.groups.find(item => item.key === "d10");
  const bottom = data.groups.find(item => item.key === "b50");
  const points = data.series.map(row => {
    const topRow = top?.years.find(item => item.year === row.year);
    const bottomRow = bottom?.years.find(item => item.year === row.year);
    if (!topRow || !bottomRow) return null;
    return { year: row.year, value: (topRow.perHousehold.netWealth - bottomRow.perHousehold.netWealth) * inflationFactor(row.year) };
  }).filter(Boolean);
  if (!points.length) return unavailableScene(t`Nessun anno con le medie di entrambe le fasce in questi dati.`, wealthSource());
  const latestPoint = points.at(-1);
  const selectedYear = Number(selection.focus) || latestPoint.year;
  const selected = points.find(item => item.year === selectedYear) ?? latestPoint;
  const row = data.series.find(item => item.year === selected.year);
  const topRow = top.years.find(item => item.year === selected.year);
  const bottomRow = bottom.years.find(item => item.year === selected.year);
  const ratio = bottomRow.perHousehold.netWealth > 0 ? topRow.perHousehold.netWealth / bottomRow.perHousehold.netWealth : null;
  return {
    controls: "",
    stage: echartsStage(t`Distanza fra il patrimonio medio del 10% più ricco e quello della metà meno ricca, dal ${points[0].year} al ${latestPoint.year}`),
    mount: stage => mountStageTimeLine(stage, points, selected.year, {
      formatValue: formatCompactMoney,
      // Senza un formato d'asse fisso le tacche sopra il milione leggono "3,0 mln €" e
      // quelle sotto "500.000 €": stessa colonna, due unità di misura.
      shortFormat: value => t`${decimalFormatter.format(value / 1_000_000)} mln €`,
      money: true,
      ariaTitle: t`Distanza fra il patrimonio medio del 10% più ricco e quello della metà meno ricca, dal ${points[0].year} al ${latestPoint.year}`,
      onSelectYear: year => {
        selection.focus = String(year);
        renderWealthExplorer();
      }
    }),
    readout: metric(`${selected.year}`, formatCompactMoney(selected.value), t`distanza fra il patrimonio medio delle due fasce · ${wealthValueModeNote()}`)
      + metric(t`In proporzione`, ratio === null ? t`n.d.` : t`${decimalFormatter.format(ratio)} volte`, t`il patrimonio medio del 10% più ricco rispetto a quello della metà meno ricca: divisione fra due medie pubblicate, calcolo del portale`)
      + metric(t`Indice di Gini`, row?.gini == null ? t`n.d.` : decimalFormatter.format(row.gini), t`la misura ufficiale di concentrazione nello stesso anno`),
    boundary: t`Gini e distanza in euro rispondono a domande diverse: il Gini guarda le proporzioni (se tutti i patrimoni raddoppiassero non si muoverebbe), la distanza guarda gli euro (raddoppierebbe anche lei). Per questo possono raccontare storie diverse sullo stesso anno. In Italia dal 2010 sono saliti entrambi. Ogni anno è fotografato al quarto trimestre, come pubblica la Banca d’Italia. Le medie per fascia sono pubblicate dalla fonte; la sottrazione e il rapporto in volte sono calcoli del portale.`,
    source: wealthSource()
  };
}

// Simulazione dichiarata, ispirata all'analisi del Tesoro neozelandese "The Wealth
// Ladder" (AN 21/01): rincariamo solo le abitazioni sull'ultimo anno pubblicato e
// ripartiamo di nuovo il totale. Niente Gini qui: dalle sei fasce non si può
// ricalcolare l'indice ufficiale, quindi mostriamo solo quote e distanze.
function renderWealthScenarioScene() {
  const data = state.wealth;
  const years = data.series.filter(row => Number.isFinite(row.netWealth) && Number.isFinite(row.households));
  const row = years.at(-1);
  const selection = wealthSelection("scenario", { pct: "10" });
  const pct = [10, 20, 30].includes(Number(selection.pct)) ? Number(selection.pct) : 10;
  const bands = data.groups.map(group => {
    const groupRow = group.years.find(item => item.year === row.year);
    if (!groupRow || groupRow.shareOfNetWealth === null) return null;
    const weight = (group.toPercentile - group.fromPercentile) / 100;
    return {
      key: group.key,
      short: wealthGroupShort(group),
      share: groupRow.shareOfNetWealth,
      netWealth: row.netWealth * groupRow.shareOfNetWealth / 100,
      housing: groupRow.perHousehold.housing * row.households * weight,
      perHousehold: groupRow.perHousehold
    };
  }).filter(Boolean);
  if (!bands.length) return unavailableScene(t`Nessun anno con la ripartizione per fasce completa in questi dati.`, wealthSource());
  const housingTotal = bands.reduce((sum, band) => sum + band.housing, 0);
  const newTotal = row.netWealth + housingTotal * pct / 100;
  const factor = inflationFactor(row.year);
  for (const band of bands) {
    band.newShare = (band.netWealth + band.housing * pct / 100) / newTotal * 100;
    band.gain = band.perHousehold.housing * pct / 100 * factor;
    band.relGain = band.perHousehold.netWealth > 0 ? band.perHousehold.housing * pct / 100 / band.perHousehold.netWealth * 100 : null;
  }
  const topBand = bands.find(band => band.key === "d10");
  const bottomBand = bands.find(band => band.key === "b50");
  // Fondo scala fisso sul rincaro più alto simulabile (+30%): normalizzando sul massimo
  // dello scenario scelto la percentuale si semplificava e il disegno restava identico
  // passando da +10% a +30%, cioè il comando principale della scena sembrava rotto.
  const fullScaleGain = Math.max(...bands.map(band => band.perHousehold.housing * 0.30 * factor));
  const stage = `<div class="scenario-board">
    <p class="scenario-legend"><span>${t`Quanto guadagnerebbe la famiglia media di ogni fascia nel ${row.year}, in euro (${wealthValueModeNote()})`}</span><span>${t`fondo scala: il guadagno più alto con le case a +30%, ${formatCompactMoney(fullScaleGain)}`}</span></p>
    ${bands.map(band => `<div class="scenario-row">
      <span>${escapeLabel(band.short)}</span>
      <div class="scenario-bars" aria-hidden="true"><i class="after" style="width:${Math.max(band.gain / fullScaleGain * 100, 1)}%"></i></div>
      <b><span>+${formatCompactMoney(band.gain)}</span>${band.relGain === null ? "" : `<span>${t`+${decimalFormatter.format(band.relGain)}% del patrimonio che ha già`}</span>`}</b>
    </div>`).join("")}
  </div>`;
  return {
    controls: controlSelect("pct", t`Rincaro simulato`, [
      { value: "10", label: t`Case a +10%` },
      { value: "20", label: t`Case a +20%` },
      { value: "30", label: t`Case a +30%` }
    ], String(pct)),
    stage,
    readout: metric(t`La metà meno ricca`, `+${formatCompactMoney(bottomBand.gain)}`, bottomBand.relGain === null ? t`per la famiglia media della fascia · ${wealthValueModeNote()}` : t`pochi euro ma pari a +${decimalFormatter.format(bottomBand.relGain)}% del patrimonio netto della famiglia media: quel poco che le resta, tolti i debiti, è quasi tutto casa · ${wealthValueModeNote()}`)
      + metric(t`Il 10% più ricco`, `+${formatCompactMoney(topBand.gain)}`, topBand.relGain === null ? t`per la famiglia media della fascia` : t`molti euro ma solo +${decimalFormatter.format(topBand.relGain)}% del patrimonio netto della famiglia media: il grosso non è in case`)
      // "po’" con l'apostrofo tipografico: tidyLabel rimette gli accenti alle etichette BDAP
      // scritte "Competitivita'", e con l'apostrofo dritto trasformava "un po'" in "un pò".
      + metric(t`Le quote`, `${decimalFormatter.format(topBand.share)}% → ${decimalFormatter.format(topBand.newShare)}%`, t`la fetta del totale in mano al 10% più ricco scenderebbe un po’: in proporzione guadagna meno delle altre fasce`),
    boundary: t`È una simulazione del portale, non un dato pubblicato: prendiamo l'ultimo anno disponibile e aumentiamo solo il valore delle abitazioni, tenendo fermo tutto il resto (affitti, mutui, altri prezzi, comportamenti). Chi ha quasi tutto in case guadagna pochi euro ma tanto in proporzione; chi ha molto altro guadagna molti euro ma pochi punti. Per questo un rincaro allarga le distanze in euro mentre avvicina le quote: lo stesso risultato trovato dal Tesoro della Nuova Zelanda, da cui viene l'idea. La percentuale è calcolata sul patrimonio netto, cioè dopo aver tolto mutui e altri debiti: per la metà meno ricca la casa da sola vale già più di tutto il patrimonio netto della fascia, quindi quel numero misura anche quanto la fascia è indebitata. Nella domanda «Com'è fatta questa ricchezza?» lo stesso rapporto è calcolato sulle attività totali, e viene più basso. E le fasce non distinguono chi la casa la possiede da chi è in affitto: per chi non possiede nulla, ogni rincaro allontana il primo gradino della scala.`,
    source: `${wealthSource()} · ${t`guadagni simulati: calcolo del portale`}`
  };
}

// Unica scena della pagina che non usa la Banca d'Italia: l'indicatore Eurostat di
// "sovraccarico dei costi abitativi" (EU-SILC), ripartito per titolo di godimento.
// Chiude il discorso della scala: chi non è sul primo gradino paga di più per
// abitare e intanto non accumula il patrimonio che la casa rappresenta.
const WEALTH_LADDER_TENURES = [
  { id: "housingCostRentMarket", label: t`In affitto a prezzo di mercato`, note: t`persone in affitto a prezzo di mercato` },
  { id: "housingCostRentReduced", label: t`In affitto ridotto o gratuito`, note: t`persone in affitto a canone ridotto o in alloggio gratuito` },
  { id: "housingCostOwnerMortgage", label: t`Proprietari con mutuo`, note: t`persone in case di proprietà con un mutuo in corso` },
  { id: "housingCostOwnerOutright", label: t`Proprietari senza mutuo`, note: t`persone in case di proprietà senza mutuo` },
  { id: "housingCostTotal", label: t`Tutta la popolazione`, note: t`tutte le persone, qualunque sia il titolo di godimento` }
];

function renderWealthLadderScene() {
  const data = state.households;
  if (!data) return unavailableScene(t`Gli indicatori Eurostat su chi fatica a pagare la casa non sono disponibili in questi dati.`, t`Fonte: Eurostat, EU-SILC`);
  const selection = wealthSelection("gradino", { tenure: "housingCostRentMarket", focus: null });
  const tenure = WEALTH_LADDER_TENURES.find(item => item.id === selection.tenure) ?? WEALTH_LADDER_TENURES[0];
  const points = data.series
    .filter(row => row[tenure.id] != null)
    .map(row => ({ year: row.year, value: row[tenure.id], flag: row.flags?.[tenure.id] ?? null }));
  if (!points.length) return unavailableScene(t`Nessun anno di questa serie è disponibile in questi dati.`, t`Fonte: Eurostat, EU-SILC`);
  const first = points[0];
  const latestPoint = points.at(-1);
  const selectedYear = Number(selection.focus) || latestPoint.year;
  const selected = points.find(item => item.year === selectedYear) ?? latestPoint;
  const sameYear = data.series.find(item => item.year === selected.year) ?? {};
  // Il divario si misura sul gruppo scelto, non sempre sugli affittuari: con "Proprietari
  // con mutuo" selezionato il riquadro continuava a parlare di affittuari mentre il
  // grafico disegnava un'altra curva.
  const owners = sameYear.housingCostOwnerOutright;
  const isReference = tenure.id === "housingCostOwnerOutright";
  const gapRatio = !isReference && selected.value != null && owners > 0 ? selected.value / owners : null;
  const percent = value => `${decimalFormatter.format(value)}%`;
  const peak = points.reduce((best, item) => item.value > best.value ? item : best);
  const dataset = data.source.datasets.find(item => item.id === tenure.id);
  return {
    controls: controlSelect("tenure", t`Chi guardiamo`, WEALTH_LADDER_TENURES.map(item => ({ value: item.id, label: item.label })), tenure.id),
    stage: echartsStage(t`Quota di persone con costi della casa oltre il 40% del reddito, dal ${first.year} al ${latestPoint.year}: ${tenure.label}`),
    mount: stage => mountStageTimeLine(stage, points, selected.year, {
      formatValue: percent,
      // Sull'asse le tacche sono multipli di cinque: il decimale ("35,0%") allargava la
      // colonna senza aggiungere niente, e la larghezza andava via al grafico.
      shortFormat: value => Number.isInteger(value) ? `${value}%` : percent(value),
      // È una quota: fra due anni la differenza si misura in punti, non in percentuale.
      share: true,
      zeroBased: true,
      breakLabel: t`interruzione di serie segnalata da Eurostat`,
      ariaTitle: t`Quota di persone con costi della casa oltre il 40% del reddito, dal ${first.year} al ${latestPoint.year}: ${tenure.label}`,
      onSelectYear: year => {
        selection.focus = String(year);
        renderWealthExplorer();
      }
    }),
    readout: metric(`${selected.year}`, percent(selected.value), t`${tenure.note} con costi della casa oltre il 40% del reddito disponibile`)
      + (isReference
        ? metric(t`Il divario`, t`gruppo di riferimento`, t`i proprietari senza mutuo sono il gruppo con cui si confrontano gli altri: chi possiede già una casa raramente supera la soglia, chi è in affitto ci finisce molte volte più spesso e intanto non accumula il patrimonio che per le altre famiglie è fatto proprio di case`)
        : metric(t`Il divario`, gapRatio === null ? t`n.d.` : t`${decimalFormatter.format(gapRatio)} volte`, t`quante volte capita più spesso nel gruppo scelto che ai proprietari senza mutuo, nel ${selected.year}: divisione fra due quote pubblicate, calcolo del portale. Chi possiede già una casa raramente supera la soglia, e intanto accumula il patrimonio che per le altre famiglie è fatto proprio di case`))
      + metric(t`Dal ${first.year}`, t`${selected.value - first.value >= 0 ? "+" : "−"}${decimalFormatter.format(Math.abs(selected.value - first.value))} punti`, t`variazione della quota dal primo anno pubblicato al ${selected.year}; nel mezzo il massimo è ${percent(peak.value)} nel ${peak.year}`),
    boundary: t`Nei costi dell’abitazione Eurostat conta quanto si spende per abitare (affitto o interessi del mutuo, utenze, manutenzione), non il prezzo per comprare casa, né la parte di rata che ripaga il capitale. La curva dice solo quante persone spendono oltre il 40% del proprio reddito per abitare, e non scende in modo regolare: nel gruppo scelto sale fino al ${peak.year} (${percent(peak.value)}) e nel ${latestPoint.year} è ${percent(latestPoint.value)}. Da questi dati non si legge il perché (redditi, canoni e tassi dei mutui si muovono insieme), e non significa che comprare la prima casa sia diventato più facile: il prezzo d’acquisto qui non entra. Questa scena usa Eurostat, non la Banca d’Italia: il patrimonio delle persone in affitto non si può incrociare con i decili delle altre domande di questa pagina.`,
    source: `${dataset ? `${t`Fonte: Eurostat, EU-SILC, dati trasmessi dall’Italia tramite ISTAT`} · <a href="${escapeHtml(dataset.apiUrl)}" target="_blank" rel="noreferrer">${t`apri la serie`} ↗</a>` : t`Fonte: Eurostat, EU-SILC, dati trasmessi dall’Italia tramite ISTAT`} · ${t`divario fra i gruppi: calcolo del portale`}`
  };
}

const wealthPlaygroundCtl = mountPlayground({
  deckEl: elements.wealthDeck,
  deckAttr: "wealth-scene-id",
  urlParam: "scene",
  deckScenes: wealthScenes,
  sceneField: "wealthSceneId",
  selectionsField: "wealthSelections",
  renderers: {
    quanto: renderWealthTotalScene,
    composizione: renderWealthCompositionScene,
    distribuzione: renderWealthDistributionScene,
    distanza: renderWealthGapScene,
    scenario: renderWealthScenarioScene,
    gradino: renderWealthLadderScene,
    conti: renderWealthDepositsScene
  },
  els: {
    number: elements.wealthPlaygroundNumber, title: elements.wealthPlaygroundTitle, lead: elements.wealthPlaygroundLead,
    controls: elements.wealthPlaygroundControls, stage: elements.wealthPlaygroundStage, readout: elements.wealthPlaygroundReadout,
    boundary: elements.wealthPlaygroundBoundary, source: elements.wealthPlaygroundSource, playground: elements.wealthPlayground
  },
  guard: () => !!(state.wealth && state.households),
  onControlChange: (sceneId, key, selection) => {
    if (key === "year") delete selection.slice;
    if (key === "measure") delete selection.focus;
    if (key === "tenure") delete selection.focus;
  }
});
function renderWealthExplorer() { wealthPlaygroundCtl.render(); }

const homeAnomaliesPlaygroundCtl = mountPlayground({
  deckEl: null,
  deckScenes: [{ id: "anomalies" }],
  selectionsField: "explorerSelections",
  renderers: { anomalies: renderAnomaliesExplorer },
  els: {
    lead: elements.homeAnomaliesLead,
    controls: elements.homeAnomaliesControls, stage: elements.homeAnomaliesStage, readout: elements.homeAnomaliesReadout,
    boundary: elements.homeAnomaliesBoundary, source: elements.homeAnomaliesSource
  },
  guard: () => !!state.analyses
});
function renderHomeAnomalies() { homeAnomaliesPlaygroundCtl.render(); }

function renderInflationNote() {
  if (elements.valueModeSwitch) {
    elements.valueModeSwitch.querySelectorAll("[data-value-mode]").forEach(button => {
      button.classList.toggle("active", button.dataset.valueMode === state.valueMode);
      button.setAttribute("aria-pressed", String(button.dataset.valueMode === state.valueMode));
    });
  }
  if (!elements.inflationExample || !state.inflation || !state.inflationIndex) return;
  const exampleYear = state.accounts.coverage.startYear;
  const baseYear = state.inflationBaseYear;
  const todayValue = 100 * (state.inflationIndex[baseYear] / state.inflationIndex[exampleYear]);
  elements.inflationExample.innerHTML = flowMarkup([
    { label: `${exampleYear}`, value: t`100 €`, note: t`prezzo di riferimento` },
    { label: `${baseYear}`, value: t`≈ ${decimalFormatter.format(todayValue)} €`, note: t`stesso potere d’acquisto`, accent: true }
  ]);
  elements.inflationSource.innerHTML = `${t`Fonte:`} <a href="${escapeHtml(state.inflation.source.url)}" target="_blank" rel="noreferrer">${escapeHtml(state.inflation.source.label)} ↗</a>. ${t`Serie esterna dichiarata, non proviene da BDAP.`}`;
  if (elements.inflationPanel) {
    elements.inflationPanel.hidden = false;
    const open = state.valueMode === "real" && !state.inflationPanelDismissed;
    elements.inflationPanel.classList.toggle("open", open);
  }
}

function renderAccounts() {
  state.accountYear = state.accounts.coverage.latestActualYear;
  const parameters = new URLSearchParams(window.location.search);
  const requestedDetail = parameters.get("detail");
  const requestedChild = parameters.get("child");
  const requestedLeaf = parameters.get("leaf");
  if (accountDetailConfig[requestedDetail]) {
    state.accountDetail = requestedDetail;
    if (requestedChild) {
      state.accountChild = { parentId: requestedDetail, code: requestedChild };
      state.accountLeaf = requestedLeaf;
    }
  }
  elements.accountYear.innerHTML = [...state.accounts.series].reverse().map(item => `<option value="${item.year}">${item.year}</option>`).join("");
  elements.accountYear.value = String(state.accountYear);
  elements.historyMeasure.innerHTML = state.accounts.measures.map(measure => `<option value="${escapeHtml(measure.id)}">${escapeHtml(localized(measure.label))}</option>`).join("");
  elements.historyMeasure.value = state.historyMeasure;
  const sourceLabels = { actual: t`Rendiconto`, budget: t`Legge di bilancio`, "spending-detail": t`Dettaglio spese`, "revenue-detail": t`Dettaglio entrate`, "spending-deep": t`Spese per missione`, "revenue-deep": t`Entrate analitiche` };
  // Sei righe di codici BDAP in grassetto erano il blocco più insistente della sezione e
  // non dicevano niente al lettore. Ora il nome leggibile sta in prima riga, il codice
  // sotto in piccolo, e l'elenco si apre solo a chi lo chiede. L'indirizzo è la risposta
  // JSON dell'API CKAN, non una pagina: la riga piccola lo dice.
  elements.accountSourceLinks.innerHTML = `<details class="account-sources"><summary>${t`Le fonti di questa scheda`}</summary><ul>${state.accounts.source.datasets.map(source => `<li><a href="${escapeHtml(source.apiUrl)}" target="_blank" rel="noreferrer">${sourceLabels[source.role] ?? t`Fonte`} ↗</a><small>${t`scheda del dataset in formato JSON`} · ${escapeHtml(source.code)}</small></li>`).join("")}</ul></details>`;
  renderHeroIntro();
  renderInflationNote();
  renderSankey();
  renderHistory();
}

function renderDriverPanel() {
  state.analysisYear = state.accounts.coverage.latestActualYear;
  elements.analysisYear.innerHTML = [...state.accounts.series]
    .filter((item, index) => index > 0 && missionValue(item, "025") > 0)
    .reverse()
    .map(item => `<option value="${item.year}">${item.year}</option>`).join("");
  elements.analysisYear.value = String(state.analysisYear);
  elements.driverMeasure.value = state.driverMeasure;
  renderAnalyses();
}

function filteredItems() {
  const query = normalizeSearch(state.filters.search.trim());
  const tokens = query.split(/\s+/).filter(Boolean);
  const items = state.mode === "families" ? state.catalog.families : state.catalog.datasets;
  return items.filter(item => {
    if (state.filters.content && item.contentType !== state.filters.content) return false;
    if (state.filters.theme && item.theme !== state.filters.theme) return false;
    const cadences = state.mode === "families" ? item.cadences : [item.temporal.cadence];
    if (state.filters.cadence && !cadences.includes(state.filters.cadence)) return false;
    if (!tokens.length) return true;
    const haystack = normalizeSearch([
      item.title,
      item.description,
      item.code,
      item.theme,
      item.contentType,
      ...item.tags
    ].join(" "));
    return tokens.every(token => haystack.includes(token));
  });
}

// La descrizione della famiglia è quella di un solo membro del gruppo (sync-catalog.mjs
// prende members[0], che non è né il più recente né una sintesi), quindi può nominare una
// sola regione o un solo anno mentre accanto sta il conteggio di tutto il gruppo: "260
// pubblicazioni" sopra un testo che parla solo della Puglia. Sulla scheda togliamo la coda
// tecnica ("- Dati osservati al GG/MM/AAAA. - [CODICE]") e diciamo da dove viene il testo;
// la finestra di dettaglio continua a mostrare la descrizione MEF intera, non tagliata.
function familyDescription(family) {
  const raw = (family.description || "").trim();
  const cleaned = raw
    .replace(/\s*-\s*Dati osservati al\s*\d{1,2}\/\d{1,2}\/\d{4}\.?/i, "")
    .replace(/\s*-?\s*\[[A-Za-z0-9_]+\]\s*$/, "")
    .trim();
  return cleaned || raw;
}

function familyCard(family) {
  const period = family.yearStart && family.yearEnd
    ? (family.yearStart === family.yearEnd ? family.yearStart : `${family.yearStart}–${family.yearEnd}`)
    : family.cadences.map(dataLabel).join(", ");
  const description = familyDescription(family);
  return `
    <article class="dataset-card family-card">
      <div class="dataset-meta">
        <span class="content-badge">${escapeHtml(dataLabel(family.contentType))}</span>
        <span class="edition-count">${countLabel(family.datasetCount, t`pubblicazione`, t`pubblicazioni`)}</span>
      </div>
      <p class="dataset-theme">${escapeHtml(dataLabel(family.theme))}</p>
      <h3>${escapeLabel(family.title)}</h3>
      <p>${description ? escapeLabel(description) : t`Descrizione non disponibile nei metadati.`}</p>
      ${family.datasetCount > 1 ? `<p class="card-provenance">${t`Descrizione di una sola pubblicazione del gruppo, non di tutte.`}</p>` : ""}
      <div class="dataset-facts">
        <span><b>${t`Periodo catalogo`}</b>${escapeHtml(String(period || t`n.d.`))}</span>
        <span><b>${t`Formato`}</b>${escapeHtml(family.formats.join(", ") || t`n.d.`)}</span>
      </div>
      <button type="button" class="card-link" data-family-id="${escapeHtml(family.id)}">${t`Capire questa famiglia`} <span aria-hidden="true">↗</span></button>
    </article>
  `;
}

function datasetCard(dataset) {
  const years = dataset.temporal.years;
  const period = years.length > 1 ? `${years[0]}–${years.at(-1)}` : years[0] ?? dataset.temporal.cadence;
  const formats = dataset.formats.slice(0, 3);
  return `
    <article class="dataset-card">
      <div class="dataset-meta">
        <span class="content-badge">${escapeHtml(dataLabel(dataset.contentType))}</span>
        <time datetime="${escapeHtml(dataset.updated ?? "")}">${escapeHtml(formatDate(dataset.updated))}</time>
      </div>
      <p class="dataset-theme">${escapeHtml(dataLabel(dataset.theme))}</p>
      <h3>${escapeLabel(dataset.title)}</h3>
      <p>${escapeLabel(dataset.description || t`Descrizione non disponibile nei metadati.`)}</p>
      <div class="dataset-facts">
        <span><b>${t`Periodo`}</b>${escapeHtml(String(period))}</span>
        <span><b>${t`Formato`}</b>${escapeHtml(formats.join(", ") || t`n.d.`)}</span>
      </div>
      <button type="button" class="card-link" data-dataset-id="${escapeHtml(dataset.id)}">${t`Apri la scheda`} <span aria-hidden="true">↗</span></button>
    </article>
  `;
}

function renderCatalog({ resetVisible = false } = {}) {
  if (resetVisible) state.visible = pageSize();
  const items = filteredItems();
  const shown = Math.min(state.visible, items.length);
  const singular = state.mode === "families" ? t`famiglia` : t`pubblicazione`;
  const plural = state.mode === "families" ? t`famiglie` : t`pubblicazioni`;
  // La riga diceva "207 famiglie" sopra dodici schede: il lettore contava le schede e non
  // capiva se la pagina fosse rotta. Quando le schede disegnate sono meno del totale la
  // riga li dichiara entrambi; quando coincidono torna alla forma semplice.
  elements.resultCount.textContent = shown < items.length
    ? t`${numberFormatter.format(shown)} di ${numberFormatter.format(items.length)}`
    : numberFormatter.format(items.length);
  elements.resultLabel.textContent = items.length === 1 ? singular : plural;
  elements.grid.innerHTML = items.slice(0, state.visible).map(item => state.mode === "families" ? familyCard(item) : datasetCard(item)).join("");
  elements.grid.setAttribute("aria-busy", "false");
  elements.empty.hidden = items.length !== 0;
  elements.loadMore.hidden = items.length <= state.visible;
  // Solo quando il pulsante si vede: con i filtri stretti la sottrazione va sotto zero
  // e l'etichetta diventerebbe "Mostra altre -6 famiglie".
  if (!elements.loadMore.hidden) {
    const remaining = Math.min(pageSize(), items.length - state.visible);
    elements.loadMore.textContent = remaining === 1
      ? t`Mostra un’altra ${singular}`
      : t`Mostra altre ${numberFormatter.format(remaining)} ${plural}`;
  }
}

function resourceList(resources) {
  if (!resources.length) return `<p class="no-resources">${t`Nessuna risorsa ufficiale collegata nei metadati.`}</p>`;
  return `<ul class="resource-list">${resources.map(resource => `
    <li>
      <span class="format-icon">${escapeHtml(resource.format.slice(0, 4))}</span>
      <span><b>${escapeHtml(resource.name)}</b><small>${escapeHtml(resource.kind)}${formatBytes(resource.size) ? ` · ${formatBytes(resource.size)}` : ""}</small></span>
      <a href="${escapeHtml(resource.url)}" target="_blank" rel="noreferrer" aria-label="${t`Apri ${escapeHtml(resource.name)}`}">↗</a>
    </li>
  `).join("")}</ul>`;
}

function openDataset(id) {
  const dataset = state.catalog.datasets.find(item => item.id === id);
  if (!dataset) return;
  const yearLabel = dataset.temporal.years.length ? dataset.temporal.years.join(", ") : t`Non esplicitato`;
  elements.dialogContent.innerHTML = `
    <p class="dialog-theme">${escapeHtml(dataLabel(dataset.theme))}</p>
    <h2>${escapeLabel(dataset.title)}</h2>
    ${dataset.code ? `<p class="dataset-code">${escapeHtml(dataset.code)}</p>` : ""}
    <p class="dialog-description">${escapeLabel(dataset.description || t`Descrizione non disponibile nei metadati MEF.`)}</p>
    <div class="dialog-facts">
      <div><span>${t`Contenuto`} <i>${t`inferenza`}</i></span><b>${escapeHtml(dataLabel(dataset.contentType))}</b></div>
      <div><span>${t`Copertura`} <i>${t`inferenza`}</i></span><b>${escapeHtml(dataLabel(dataset.temporal.cadence))}</b></div>
      <div><span>${t`Anni nei metadati`}</span><b>${escapeHtml(yearLabel)}</b></div>
      <div><span>${t`Aggiornato`}</span><b>${escapeHtml(formatDate(dataset.updated))}</b></div>
    </div>
    <h3>${t`Risorse ufficiali`}</h3>
    ${resourceList(dataset.resources)}
    <div class="dialog-tags">${dataset.tags.map(tag => `<span>${escapeHtml(tag)}</span>`).join("")}</div>
    <a class="api-link" href="${escapeHtml(dataset.apiUrl)}" target="_blank" rel="noreferrer">${t`Vedi i metadati originali nell’API BDAP`} ↗</a>
  `;
  if (!elements.dialog.open) elements.dialog.showModal();
}

function openFamily(id) {
  const family = state.catalog.families.find(item => item.id === id);
  if (!family) return;
  const members = state.catalog.datasets.filter(dataset => dataset.familyId === id);
  const representative = members.find(dataset => dataset.id === family.representativeId) ?? members[0];
  const period = family.yearStart ? `${family.yearStart}${family.yearEnd !== family.yearStart ? `–${family.yearEnd}` : ""}` : t`Non espresso nei titoli`;
  elements.dialogContent.innerHTML = `
    <p class="dialog-theme">${escapeHtml(dataLabel(family.theme))} · ${t`Famiglia di dati`}</p>
    <h2>${escapeLabel(family.title)}</h2>
    <p class="dialog-description">${escapeLabel(family.description || t`Descrizione non disponibile nei metadati MEF.`)}</p>
    <div class="dialog-facts">
      <div><span>${t`Pubblicazioni collegate`}</span><b>${numberFormatter.format(family.datasetCount)}</b></div>
      <div><span>${t`Periodo nei titoli`}</span><b>${escapeHtml(period)}</b></div>
      <div><span>${t`Contenuto`} <i>${t`inferenza`}</i></span><b>${escapeHtml(dataLabel(family.contentType))}</b></div>
      <div><span>${t`Formati dati`}</span><b>${escapeHtml(family.formats.join(", ") || t`n.d.`)}</b></div>
    </div>
    <h3>${t`Pubblicazioni più recenti`}</h3>
    <ul class="edition-list">${members.slice(0, 8).map(member => `
      <li><button type="button" data-dialog-dataset="${escapeHtml(member.id)}"><span>${escapeLabel(member.title)}</span><small>${escapeHtml(formatDate(member.updated))} ↗</small></button></li>
    `).join("")}</ul>
    ${members.length > 8 ? `<p class="edition-note">${members.length - 8 === 1 ? t`Un’altra pubblicazione della stessa famiglia è ricercabile nel catalogo.` : t`Altre ${numberFormatter.format(members.length - 8)} pubblicazioni della stessa famiglia sono ricercabili nel catalogo.`}</p>` : ""}
    <a class="api-link" href="${escapeHtml(representative.apiUrl)}" target="_blank" rel="noreferrer">${t`Apri un record rappresentativo nell’API BDAP`} ↗</a>
  `;
  if (!elements.dialog.open) elements.dialog.showModal();
}

function renderAtlas() {
  elements.atlasMethod.textContent = state.atlas.method;
  elements.atlasGrid.innerHTML = state.atlas.profiles.map((profile, index) => `
    <article class="atlas-card">
      <div class="atlas-card-head"><span>${String(index + 1).padStart(2, "0")}</span><p>${escapeHtml(profile.theme)}</p></div>
      <h3>${escapeHtml(profile.title)}</h3>
      <dl>
        <div><dt>${t`Livello di dettaglio`}</dt><dd>${escapeHtml(profile.grain)}</dd></div>
        <div><dt>${t`Copertura`}</dt><dd>${escapeHtml(profile.coverage)}</dd></div>
        <div><dt>${t`Misure osservate`}</dt><dd>${escapeHtml(profile.measures.join(" · "))}</dd></div>
        <div><dt>${t`Chiavi`}</dt><dd>${escapeHtml(profile.keys.join(" · "))}</dd></div>
      </dl>
      <p class="atlas-use"><b>${t`Ci permette di`}</b> ${escapeHtml(profile.use)}</p>
      <p class="atlas-limit"><b>${t`Attenzione`}</b> ${escapeHtml(profile.limit)}</p>
      <div class="atlas-evidence">${t`Schemi verificati:`} ${profile.evidence.map(code => `<code>${escapeHtml(code)}</code>`).join(" ")}</div>
    </article>
  `).join("");
}

function readFilters() {
  state.filters.search = elements.search.value;
  state.filters.content = elements.contentFilter.value;
  state.filters.theme = elements.themeFilter.value;
  state.filters.cadence = elements.cadenceFilter.value;
  renderCatalog({ resetVisible: true });
}

function bindEvents() {
  const groupToggles = () => [...document.querySelectorAll(".nav-group-toggle")];
  const setGroup = (button, open) => {
    button.setAttribute("aria-expanded", String(open));
    const panel = document.getElementById(button.getAttribute("aria-controls"));
    if (panel) panel.hidden = !open;
  };
  const closeGroups = () => {
    const open = groupToggles().find(button => button.getAttribute("aria-expanded") === "true");
    groupToggles().forEach(button => setGroup(button, false));
    return open;
  };
  const closeNav = () => {
    elements.primaryNav.classList.remove("open");
    elements.navToggle.setAttribute("aria-expanded", "false");
    elements.navToggle.setAttribute("aria-label", t`Apri il menu`);
    closeGroups();
  };
  elements.navToggle?.addEventListener("click", () => {
    const open = elements.primaryNav.classList.toggle("open");
    elements.navToggle.setAttribute("aria-expanded", String(open));
    elements.navToggle.setAttribute("aria-label", open ? t`Chiudi il menu` : t`Apri il menu`);
    // Nel pannello mobile i gruppi partono tutti aperti: l'elenco completo è a un tocco.
    groupToggles().forEach(button => setGroup(button, open));
  });
  elements.primaryNav?.addEventListener("click", event => {
    const toggle = event.target.closest(".nav-group-toggle");
    if (toggle) {
      const open = toggle.getAttribute("aria-expanded") !== "true";
      // Su desktop si apre un gruppo alla volta; nel pannello mobile ogni gruppo si piega da solo.
      if (!elements.primaryNav.classList.contains("open")) closeGroups();
      setGroup(toggle, open);
      return;
    }
    if (event.target.closest("a")) closeNav();
  });
  document.addEventListener("keydown", event => {
    if (event.key !== "Escape") return;
    if (elements.primaryNav.classList.contains("open")) { closeNav(); elements.navToggle.focus(); return; }
    closeGroups()?.focus();
  });
  document.addEventListener("click", event => {
    if (event.target.closest("#primary-nav") || event.target.closest(".nav-toggle")) return;
    if (elements.primaryNav.classList.contains("open")) closeNav();
    else closeGroups();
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
      if (elements.primaryNav?.classList.contains("open")) return;
      if (y < 60 || delta < -4) header.classList.remove("header-hidden");
      else if (delta > 4 && y > 120) header.classList.add("header-hidden");
    }, { passive: true });
  }
  // Un solo ascoltatore per tutti gli interruttori euro/quota, anche per quelli disegnati
  // dopo (le schede si ridisegnano di continuo e riscrivono il proprio markup).
  document.addEventListener("click", event => {
    const button = event.target.closest("button[data-unit]");
    if (!button) return;
    const key = button.dataset.unitKey;
    if (!key || unitMode(key) === button.dataset.unit) return;
    unitModes[key] = button.dataset.unit;
    unitRenderers[key]?.();
  });
  elements.valueModeSwitch?.addEventListener("click", event => {
    const button = event.target.closest("[data-value-mode]");
    if (!button || button.dataset.valueMode === state.valueMode) return;
    state.valueMode = button.dataset.valueMode;
    if (state.valueMode === "real") state.inflationPanelDismissed = false;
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
    if (elements.pensionValue) renderPensionMissionCard();
    if (elements.pensionsDeck) renderPensionsExplorer();
    if (elements.interestValue) renderInterestMissionCard();
    if (elements.debtDeck) renderDebtExplorer();
    if (elements.wealthDeck) renderWealthExplorer();
    if (elements.homeAnomaliesStage) renderHomeAnomalies();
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
      if (!median) return;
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
      if (!line) return;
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
      if (!button) return;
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
      if (button) openDataset(button.dataset.datasetId);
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
      if (button) openDataset(button.dataset.dialogDataset);
    });
    elements.dialog.addEventListener("click", event => {
      if (event.target === elements.dialog) elements.dialog.close();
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
  if (!response.ok) throw new Error(`HTTP ${response.status} da ${path}`);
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
    if (anchor) requestAnimationFrame(() => anchor.scrollIntoView({ block: "start" }));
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
    if (anchor) requestAnimationFrame(() => anchor.scrollIntoView({ block: "start" }));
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
  if (explorerQuestions.some(item => item.id === requestedAnalysis) || deepDiveQuestions.some(item => item.id === requestedAnalysis)) state.explorerId = requestedAnalysis;
  renderInflationNote();
  renderDriverPanel();
  bindEvents();
  state.analyses = await analysesRequest;
  renderExplorer();
  if (requestedAnalysis) requestAnimationFrame(() => elements.analysisPlayground.scrollIntoView({ block: "center" }));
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
  if (pensionScenes.some(item => item.id === requestedScene)) state.pensionSceneId = requestedScene;
  renderInflationNote();
  bindEvents();
  renderPensionMissionCard();
  renderPensionsExplorer();
  if (requestedScene) requestAnimationFrame(() => elements.pensionsPlayground.scrollIntoView({ block: "center" }));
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
  if (debtScenes.some(item => item.id === requestedScene)) state.debtSceneId = requestedScene;
  renderInflationNote();
  bindEvents();
  renderInterestMissionCard();
  renderDebtExplorer();
  if (requestedScene) requestAnimationFrame(() => elements.debtPlayground.scrollIntoView({ block: "center" }));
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
  if (wealthScenes.some(item => item.id === requestedScene)) state.wealthSceneId = requestedScene;
  renderInflationNote();
  bindEvents();
  renderWealthPlacement();
  renderWealthExplorer();
  if (requestedScene) requestAnimationFrame(() => elements.wealthPlayground.scrollIntoView({ block: "center" }));
}

async function initialize() {
  try {
    if (document.getElementById("income-form")) {
      bindEvents();
      const { initializeIncome } = await import(`./redditi.js${new URL(import.meta.url).search}`);
      await initializeIncome({ t, locale: LOCALE_TAG });
    }
    else if (elements.pensionsDeck) await initializePensions();
    else if (elements.debtDeck) await initializeDebt();
    else if (elements.wealthDeck) await initializeWealth();
    else if (elements.executionSummary) await initializeExecution();
    else if (elements.analysisDeck) await initializeAnalysis();
    else if (elements.taxForm) await initializeTaxes();
    else if (elements.grid) await initializeCatalog();
    // La pagina Europa monta il suo modulo a parte (initializeEuropeComparison), ma menu,
    // hamburger e tasti condivisi vivono in bindEvents: senza questa riga il menu resta muto.
    else if (document.querySelector("[data-europe], [data-regions], [data-come-va]")) bindEvents();
    else await initializeHome();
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
  if (!root) return;
  try {
    const [snapshot, { mountEuropeComparison }] = await Promise.all([
      fetchJson("/data/europe.json"), import(`./europe.js${new URL(import.meta.url).search}`)
    ]);
    mountEuropeComparison(root, snapshot, { t, locale: LOCALE_TAG });
  } catch (error) {
    console.error(error);
    root.textContent = t`Il confronto europeo non è disponibile in questo momento. Riprova ricaricando la pagina.`;
    root.setAttribute("role", "alert");
  }
}
initializeEuropeComparison();

// Pagina Regioni: residuo fiscale (CPT, Presidenza del Consiglio) e spesa dello
// Stato per regione (BDAP). Il modulo è caricato solo qui, come per Europa.
async function initializeRegions() {
  const root = document.querySelector("[data-regions]");
  if (!root) return;
  try {
    // L'indice ISTAT serve solo per dire di quanto sono saliti i prezzi nel periodo del
    // grafico: i valori restano quelli pubblicati, non li rivalutiamo.
    const [accounts, stateSpending, inflation, { mountRegionsExplorer }] = await Promise.all([
      fetchJson("/data/territorial-accounts.json"),
      fetchJson("/data/state-spending-regions.json").catch(error => { console.error(error); return null; }),
      fetchJson("/data/inflation.json").catch(error => { console.error(error); return null; }),
      import(`./regioni.js${new URL(import.meta.url).search}`)
    ]);
    mountRegionsExplorer(root, { accounts, stateSpending, inflation }, { t, locale: LOCALE_TAG });
  } catch (error) {
    console.error(error);
    root.textContent = t`I dati sulle regioni non sono disponibili in questo momento. Riprova ricaricando la pagina.`;
    root.setAttribute("role", "alert");
  }
}
initializeRegions();

// Pagine "Come va l'Italia?" (lavoro, crescita, pressione fiscale): un solo modulo, montato
// sull'elemento [data-come-va] con lo snapshot Eurostat, come per Europa e Regioni.
async function initializeComeVa() {
  const root = document.querySelector("[data-come-va]");
  if (!root) return;
  try {
    const [snapshot, { mountComeVa }] = await Promise.all([fetchJson("/data/come-va.json"), import(`./come-va.js${new URL(import.meta.url).search}`)]);
    mountComeVa(root, snapshot, { t, locale: LOCALE_TAG });
  } catch (error) {
    console.error(error);
    root.textContent = t`I dati su lavoro, crescita e tasse non sono disponibili in questo momento. Riprova ricaricando la pagina.`;
    root.setAttribute("role", "alert");
  }
}
initializeComeVa();
