// Il registro delle pagine e i componenti che ne nascono: menu a gruppi, piè di pagina,
// griglia "Le altre domande" in home e le domande dello stesso gruppo in fondo alle altre
// pagine. Aggiungere una pagina vuol dire aggiungere una voce a NAV_LINKS.

import { mustBe } from "../errors.ts";
import { countLabel } from "./format.ts";
import { LANG, localHref, otherLanguageHref, pagePath, t } from "./i18n.ts";
// L'interruttore del tema si disegna DUE volte, ed e' voluto: su schermo largo sta fra gli
// strumenti a destra, accanto alla scelta della lingua, perche' sono le due scelte che riguardano
// come si legge la pagina e non che cosa dice; sotto i 992px quella copia sparisce e resta quella
// in fondo al pannello dell'hamburger, perche' a 390px la barra ha gia' marchio, lingua e
// hamburger, e un quarto oggetto manda il nome del sito a capo. A ogni larghezza il CSS ne lascia
// visibile esattamente una.
import { renderThemeSwitch } from "./theme-switch.ts";

// I gruppi del menu: l'id lega ogni pagina al suo gruppo, l'etichetta è la domanda
// scritta sul pulsante che apre la tendina.
export type NavGroupId = "stato" | "tu" | "confronti";

export interface NavGroup {
  readonly id: NavGroupId;
  readonly label: string;
}

// Una pagina del registro: dove porta, in quale gruppo sta, come si chiama, a quale
// domanda risponde e la riga di presentazione usata nelle griglie.
export interface NavLink {
  readonly href: string;
  readonly group: NavGroupId;
  readonly label: string;
  readonly question: string;
  readonly blurb: string;
  // Le parole con cui il lettore cerca questa pagina, che non sono il suo nome: "IRPEF" per
  // "Le mie tasse", "BTP" per il debito, "INPS" per le pensioni. Servono alla ricerca del
  // menu e stanno qui perché è qui che si aggiunge una pagina.
  readonly synonyms: readonly string[];
}

// La fonte dichiarata da una pagina in data-source: indirizzo ufficiale ed etichetta.
export interface NavSource {
  readonly href: string;
  readonly label: string;
}

// Il registro delle pagine: ogni pagina pubblicata è una voce qui, con il gruppo del
// menu, la domanda a cui risponde e una riga di presentazione. Da questo elenco nascono
// il menu a gruppi dell'header, la griglia "Le altre domande" in home e i controlli dei
// test (menu statico, sitemap, manifest di pubblicazione). Aggiungere una pagina =
// aggiungere una voce qui, poi allineare i file elencati in AGENTS.md.
// Le pagine contengono solo <header class="site-header" data-source="…"> con il menu
// statico per i crawler: app.js lo riscrive.
export const NAV_GROUPS = [
  { id: "stato", label: t`Lo Stato` },
  { id: "tu", label: t`Dove ti collochi?` },
  { id: "confronti", label: t`E rispetto agli altri?` }
] as const satisfies readonly NavGroup[];

// La riga di apertura e quella di chiusura di questo elenco vanno lasciate come sono:
// test/static-nav.test.ts legge le mete con un'espressione regolare sul sorgente e le
// confronta con il menu statico delle pagine HTML.
export const NAV_LINKS = [
  {
    href: "/#conti",
    group: "stato",
    label: t`I conti`,
    question: t`Da dove arrivano i soldi e dove finiscono?`,
    blurb: t`Entrate previste e spese autorizzate del bilancio dello Stato, voce per voce, con i dati del MEF.`,
    synonyms: [t`bilancio`, t`entrate`, t`spese`, t`rendiconto`, t`sankey`]
  },
  {
    href: "/previsto-e-speso",
    group: "stato",
    label: t`Previsto e speso`,
    question: t`Quanto era previsto e quanto è uscito davvero?`,
    blurb: t`Legge di bilancio, spese autorizzate e pagamenti a confronto, anno per anno.`,
    synonyms: [t`impegni`, t`pagamenti`, t`residui`, t`legge di bilancio`, t`esecuzione`]
  },
  {
    href: "/debito-pubblico",
    group: "stato",
    label: t`Debito pubblico`,
    question: t`Quanto debito abbiamo e chi lo possiede?`,
    blurb: t`Quanto è, in che forma, chi lo detiene e quanto costa in interessi, con i dati Eurostat.`,
    synonyms: [t`BTP`, t`titoli di Stato`, t`interessi`, t`spread`, t`PIL`]
  },
  {
    href: "/pensioni",
    group: "stato",
    label: t`Pensioni`,
    question: t`Quanto costano le pensioni e chi le paga?`,
    blurb: t`Spesa pensionistica, finanziamento e beneficiari, con i dati Eurostat trasmessi da ISTAT.`,
    synonyms: [t`INPS`, t`pensionati`, t`previdenza`, t`contributi`, t`vecchiaia`]
  },
  {
    href: "/regioni",
    group: "confronti",
    label: t`Regioni`,
    question: t`Quali regioni versano più di quanto ricevono?`,
    blurb: t`Residuo fiscale regione per regione dal 2000, con i Conti Pubblici Territoriali della Presidenza del Consiglio.`,
    synonyms: [t`residuo fiscale`, t`Lombardia`, t`Sicilia`, t`Nord`, t`Sud`, t`federalismo`]
  },
  {
    href: "/europa",
    group: "confronti",
    label: t`Europa`,
    question: t`E rispetto ai francesi? Ai tedeschi?`,
    blurb: t`Debito, sanità, scuola: confronta tutti i 27 Stati UE, con classifica e valori per abitante.`,
    synonyms: [t`UE`, t`Francia`, t`Germania`, t`Spagna`, t`Grecia`, t`classifica`]
  },
  {
    href: "/lavoro",
    group: "confronti",
    label: t`Lavoro`,
    question: t`Chi ha creato più posti di lavoro?`,
    blurb: t`Occupati, disoccupati e inattivi trimestre per trimestre dal 2009, con i governi in carica sullo sfondo. Dati Eurostat.`,
    synonyms: [t`occupati`, t`disoccupazione`, t`inattivi`, t`posti di lavoro`, t`governi`]
  },
  {
    href: "/crescita",
    group: "confronti",
    label: t`Crescita`,
    question: t`L’Italia cresce meno degli altri?`,
    blurb: t`Il PIL italiano contro la media europea e gli altri paesi dal 2000, governo per governo. Dati Eurostat.`,
    synonyms: [t`PIL`, t`recessione`, t`economia`, t`governi`]
  },
  {
    href: "/pressione-fiscale",
    group: "confronti",
    label: t`Pressione fiscale`,
    question: t`Le tasse sono salite o scese, e con chi al governo?`,
    blurb: t`Tasse e contributi in rapporto al PIL dal 1995, Italia ed Europa, con i governi in carica sullo sfondo. Dati Eurostat.`,
    synonyms: [t`tasse`, t`prelievo`, t`fisco`, t`governi`]
  },
  {
    href: "/le-mie-tasse",
    group: "tu",
    label: t`Le mie tasse`,
    question: t`Dove vanno le mie tasse?`,
    blurb: t`Stima la tua IRPEF e vedi come si divide tra le voci di spesa del bilancio dello Stato.`,
    synonyms: [t`IRPEF`, t`scontrino`, t`fisco`, t`aliquote`, t`stipendio`]
  },
  {
    href: "/redditi",
    group: "tu",
    label: t`Redditi`,
    question: t`Quanto dichiarano gli italiani, e tu dove ti collochi?`,
    blurb: t`Le classi di reddito per fascia d’età nelle dichiarazioni raccolte dal MEF, con il tuo confronto.`,
    synonyms: [t`dichiarazione`, t`730`, t`percentile`, t`stipendio`, t`MEF`]
  },
  {
    href: "/ricchezza",
    group: "tu",
    label: t`Ricchezza`,
    question: t`Quanto sono ricche le famiglie italiane?`,
    blurb: t`Patrimonio per decili e dove ti collochi, con i conti distributivi della Banca d’Italia.`,
    synonyms: [t`patrimonio`, t`casa`, t`risparmio`, t`decili`, t`mediana`]
  }
] as const satisfies readonly NavLink[];

const NAV_SOURCES = {
  finanze: { href: "https://www1.finanze.gov.it/finanze/analisi_stat/public/index.php?opendata=yes", label: "MEF · Finanze" },
  mef: { href: "https://bdap-opendata.rgs.mef.gov.it/content/api", label: "MEF" },
  eurostat: { href: "https://ec.europa.eu/eurostat/databrowser/", label: "Eurostat" },
  bancaditalia: { href: "https://www.bancaditalia.it/statistiche/tematiche/conti-patrimoniali/conti-distributivi/index.html", label: "Banca d’Italia" },
  // Conti Pubblici Territoriali: Presidenza del Consiglio, Dipartimento per le politiche di coesione.
  cpt: {
    href: "https://politichecoesione.governo.it/it/politica-di-coesione/misurazione-valutazione-e-trasparenza/la-misurazione-delle-politiche-di-coesione/conti-pubblici-territoriali-cpt/i-dati/catalogo-open-cpt/",
    label: "Palazzo Chigi"
  }
} as const satisfies Record<string, NavSource>;

// Le fonti dichiarabili in data-source sono solo le chiavi della tabella qui sopra.
export type NavSourceKey = keyof typeof NAV_SOURCES;

// data-source arriva dall'HTML: è una stringa qualsiasi finché non si controlla che sia
// una delle fonti in tabella. Chi non la dichiara (o la sbaglia) resta sul MEF.
function isNavSourceKey(key: string | null): key is NavSourceKey {
  return key !== null && Object.hasOwn(NAV_SOURCES, key);
}

export function renderSiteHeader(): void {
  const header = document.querySelector(".site-header[data-source]");
  if (!header) return;
  const sourceKey = header.getAttribute("data-source");
  const source: NavSource = isNavSourceKey(sourceKey) ? NAV_SOURCES[sourceKey] : NAV_SOURCES.mef;
  const path = pagePath();
  const isHome = path === "/";
  const switchHref = otherLanguageHref(path);
  const isCurrent = (link: NavLink): boolean => link.href === path || (isHome && link.href === "/#conti");
  const navHref = (link: NavLink): string => (isHome && link.href.startsWith("/#") ? link.href.slice(1) : localHref(link.href));
  // Il menu è a gruppi: ogni gruppo è un pulsante che apre l'elenco delle sue pagine,
  // con la domanda accanto al nome. Così la barra resta corta anche quando le pagine crescono.
  const groups = NAV_GROUPS.map(group => {
    const links = NAV_LINKS.filter(link => link.group === group.id);
    // Il conteggio sul pulsante dice quanto c'è dietro prima di aprirlo: nel pannello del
    // telefono i tre gruppi sono righe uguali, e senza il numero non si sa quale è più fitto.
    const count = countLabel(links.length, t`pagina`, t`pagine`);
    return `<div class="nav-group" data-nav-group="${group.id}">
        <button type="button" class="nav-group-toggle${links.some(isCurrent) ? " is-current" : ""}" aria-expanded="false" aria-controls="nav-group-${group.id}">${group.label} <small>${count}</small> <span aria-hidden="true">▾</span></button>
        <div class="nav-group-links" id="nav-group-${group.id}" hidden>
          ${links.map(link => `<a href="${navHref(link)}"${isCurrent(link) ? ' aria-current="page"' : ""}><strong>${link.label}</strong><span>${link.question}</span></a>`).join("\n          ")}
        </div>
      </div>`;
  }).join("\n      ");
  // La ricerca vive solo nel pannello del telefono: su desktop i gruppi sono già a vista
  // nella barra, e un campo in più sarebbe un comando che non serve a niente.
  const search = `<div class="nav-search">
        <label class="visually-hidden" for="nav-search-input">${t`Cerca una domanda`}</label>
        <input type="search" id="nav-search-input" data-nav-search placeholder="${t`Cerca una domanda: “pensioni”, “debito”…`}" autocomplete="off">
        <div class="nav-search-results" data-nav-results hidden></div>
      </div>`;
  header.innerHTML = `
    <a class="brand" href="${isHome ? "#top" : localHref("/")}" aria-label="${isHome ? t`Come siamo messi, torna all’inizio` : t`Come siamo messi, torna alla home`}">
      <span class="brand-mark" aria-hidden="true"><i></i><i></i><i></i></span>
      <span>Come siamo messi?</span>
    </a>
    <nav aria-label="${t`Navigazione principale`}" id="primary-nav">
      ${search}
      ${groups}
      ${renderThemeSwitch("panel")}
    </nav>
    <div class="header-tools">
      ${renderThemeSwitch("header")}
      <div class="lang-toggle" role="group" aria-label="Lingua / Language">
        ${
          LANG === "en"
            ? `<a href="${switchHref}" hreflang="it" lang="it" title="Versione italiana">IT</a><span aria-current="true" lang="en">EN</span>`
            : `<span aria-current="true" lang="it">IT</span><a href="${switchHref}" hreflang="en" lang="en" title="English version">EN</a>`
        }
      </div>
      <a class="source-link" href="${source.href}" target="_blank" rel="noreferrer">${t`Fonte:`} ${source.label} <span aria-hidden="true">↗</span></a>
      <button type="button" class="nav-toggle" aria-label="${t`Apri il menu`}" aria-expanded="false" aria-controls="primary-nav"><span></span><span></span><span></span></button>
    </div>
  `;
}

// Stessa logica per il footer: la pagina fornisce solo il paragrafo descrittivo,
// marchio e collegamenti comuni (catalogo, atlante, copertura, fonte) arrivano da qui.
export function renderSiteFooter(): void {
  const footer = document.querySelector("footer[data-footer]");
  if (!footer) return;
  // I link statici nell'HTML servono a chi non esegue JavaScript: qui li sostituiamo.
  footer.querySelector("[data-static-links]")?.remove();
  const sourceKey = document.querySelector(".site-header[data-source]")?.getAttribute("data-source") ?? "mef";
  const sourceLink =
    sourceKey === "finanze"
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
  const pages = NAV_GROUPS.map(
    group =>
      `<div class="footer-group"><p>${group.label}</p>${NAV_LINKS.filter(link => link.group === group.id)
        .map(link => `<a href="${localHref(link.href)}"${link.href === path ? ' aria-current="page"' : ""}>${link.label}<span>${link.question}</span></a>`)
        .join("")}</div>`
  ).join("");
  footer.insertAdjacentHTML(
    "afterbegin",
    `<nav class="footer-pages" aria-label="${t`Tutte le pagine`}">${pages}</nav><a class="brand footer-brand" href="${localHref("/")}"><span class="brand-mark" aria-hidden="true"><i></i><i></i><i></i></span><span>Come siamo messi?</span></a>`
  );
  footer.insertAdjacentHTML(
    "beforeend",
    `
      <a href="${localHref("/catalogo")}">${t`Catalogo dei dati`}</a>
      <a href="${localHref("/catalogo#atlante")}">${t`Atlante dei sistemi`}</a>
      <a href="${localHref("/catalogo#copertura")}">${t`Quali domande reggono i dati`}</a>
      ${sourceLink}`
  );
}

// La barra in basso, sotto i 992px: le quattro mete che coprono tutto il sito senza aprire il
// menu. "Domande" è la home, gli altri tre sono i gruppi del registro e portano alla loro
// prima pagina. Il lettore che arriva da un link esterno ha comunque il resto a un tocco.
interface BottomBarItem {
  readonly href: string;
  readonly label: string;
  readonly group: NavGroupId | null;
}

function bottomBarItems(): readonly BottomBarItem[] {
  const first = (group: NavGroupId): string => NAV_LINKS.find(link => link.group === group)?.href ?? "/";
  return [
    { href: "/", label: t`Domande`, group: null },
    { href: first("stato"), label: t`Lo Stato`, group: "stato" },
    { href: first("tu"), label: t`Tu`, group: "tu" },
    { href: first("confronti"), label: t`Confronti`, group: "confronti" }
  ];
}

export function renderBottomBar(): void {
  if (document.querySelector(".bottom-bar")) return;
  const path = pagePath();
  const current = NAV_LINKS.find(link => link.href === path);
  const activeGroup = path === "/" ? null : (current?.group ?? null);
  const bar = document.createElement("nav");
  bar.className = "bottom-bar";
  bar.setAttribute("aria-label", t`Navigazione rapida`);
  bar.innerHTML = bottomBarItems()
    .map(item => {
      const active = item.group === activeGroup;
      return `<a href="${localHref(item.href)}"${active ? ' aria-current="page"' : ""}>${item.label}</a>`;
    })
    .join("");
  document.body.append(bar);
  // La tastiera virtuale del telefono restringe visualViewport senza cambiare innerHeight:
  // senza questo la barra resterebbe attaccata sopra ai tasti, coprendo il campo che si sta
  // compilando (il reddito su "Le mie tasse", la ricchezza su "Ricchezza").
  const viewport = window.visualViewport;
  if (!viewport) return;
  const follow = (): void => {
    bar.classList.toggle("keyboard-open", viewport.height < window.innerHeight * 0.6);
  };
  viewport.addEventListener("resize", follow);
  follow();
}

// La ricerca del menu, sul telefono. Client-side e immediata da due caratteri: dodici pagine
// non hanno bisogno di un indice, e chiedere Invio per dodici voci sarebbe un passo in più.
// Il confronto è senza accenti né maiuscole, su nome, domanda, riga di presentazione e
// sinonimi dichiarati nel registro: chi scrive "irpef" o "btp" trova la pagina giusta anche
// se quella parola nel titolo non c'è.
const NAV_SEARCH_MIN_LENGTH = 2;
const NAV_SEARCH_MAX_RESULTS = 6;

function searchKey(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase(LANG);
}

function navMatches(query: string): readonly NavLink[] {
  const needle = searchKey(query.trim());
  if (needle.length < NAV_SEARCH_MIN_LENGTH) return [];
  return NAV_LINKS.filter(link => searchKey([link.label, link.question, link.blurb, ...link.synonyms].join(" ")).includes(needle)).slice(
    0,
    NAV_SEARCH_MAX_RESULTS
  );
}

export function bindNavSearch(): void {
  const field = document.querySelector("[data-nav-search]");
  const panel = document.querySelector("[data-nav-results]");
  if (!field || !panel) return;
  const input = mustBe(field, HTMLInputElement, "[data-nav-search]");
  const results = mustBe(panel, HTMLElement, "[data-nav-results]");
  const groups = [...document.querySelectorAll(".nav-group")].map(node => mustBe(node, HTMLElement, ".nav-group"));
  input.addEventListener("input", () => {
    const query = input.value.trim();
    const searching = searchKey(query).length >= NAV_SEARCH_MIN_LENGTH;
    // Mentre si cerca i gruppi spariscono: due elenchi a schermo, uno filtrato e uno no,
    // si leggerebbero come un unico elenco con dei buchi.
    groups.forEach(group => {
      group.hidden = searching;
    });
    results.hidden = !searching;
    if (!searching) {
      results.replaceChildren();
      return;
    }
    const found = navMatches(query);
    results.innerHTML = found.length
      ? found.map(link => `<a href="${localHref(link.href)}"><strong>${link.label}</strong><span>${link.question}</span></a>`).join("")
      : `<p class="nav-search-empty">${t`Nessuna pagina con questa parola: prova con tasse, debito, pensioni.`}</p>`;
  });
}

// La griglia "Le altre domande" in home elenca tutte le pagine del registro: l'HTML ne
// contiene una copia statica per i crawler, riscritta qui così resta allineata al menu.
//
// Undici schede tutte uguali, alte come una scheda-domanda, facevano millecinquecento pixel
// di coda sul telefono e davano lo stesso peso a uno strumento e a una pagina di metodo. Qui
// diventano sei righe, due per gruppo del menu, e il resto sta dietro un pulsante. La copia
// statica nell'HTML resta completa: la legge chi non esegue JavaScript.
const HOME_QUESTIONS_PER_GROUP = 2;

export function renderHomeQuestions(): void {
  const node = document.querySelector(".next-grid");
  if (!node) return;
  const grid = mustBe(node, HTMLElement, ".next-grid");
  const pages = NAV_LINKS.filter(link => !link.href.startsWith("/#"));
  const row = (link: NavLink): string => `<a class="next-row" href="${localHref(link.href)}"><h3>${link.question}</h3><i aria-hidden="true">→</i></a>`;
  const groupMarkup = (item: NavGroup): string => {
    const links = pages.filter(link => link.group === item.id);
    const shown = links.slice(0, HOME_QUESTIONS_PER_GROUP);
    const rest = links.slice(HOME_QUESTIONS_PER_GROUP);
    return (
      `<section class="next-group"><p class="eyebrow"><span></span> ${item.label}</p>` +
      shown.map(row).join("") +
      (rest.length ? `<div class="next-rest" hidden>${rest.map(row).join("")}</div>` : "") +
      `</section>`
    );
  };
  const closedLabel = t`Tutte le ${countLabel(pages.length, t`domanda`, t`domande`)}`;
  const openLabel = t`Mostra solo le principali`;
  grid.classList.add("next-questions");
  grid.innerHTML =
    NAV_GROUPS.map(groupMarkup).join("") +
    `<button type="button" class="next-all" data-questions-all aria-expanded="false"><span data-questions-all-label>${closedLabel}</span> <i aria-hidden="true">→</i></button>`;
  const toggle = mustBe(grid.querySelector("[data-questions-all]"), HTMLButtonElement, "[data-questions-all]");
  const label = mustBe(toggle.querySelector("[data-questions-all-label]"), HTMLElement, "[data-questions-all-label]");
  toggle.addEventListener("click", () => {
    const open = toggle.getAttribute("aria-expanded") === "true";
    toggle.setAttribute("aria-expanded", String(!open));
    label.textContent = open ? closedLabel : openLabel;
    grid.querySelectorAll(".next-rest").forEach(rest => {
      mustBe(rest, HTMLElement, ".next-rest").hidden = open;
    });
  });
}

// In fondo a ogni pagina (home esclusa: ha già la griglia), sopra il footer, le altre
// domande dello stesso gruppo del menu. Chi arriva da un link esterno non vede mai la
// home: a fine lettura trova il passo successivo senza aprire il menu.
export function renderRelatedQuestions(): void {
  const footer = document.querySelector("footer[data-footer]");
  const path = pagePath();
  if (!footer || path === "/") return;
  const current = NAV_LINKS.find(link => link.href === path);
  if (!current) return;
  const group = NAV_GROUPS.find(item => item.id === current.group);
  const others = NAV_LINKS.filter(link => link.group === current.group && link.href !== path);
  if (!group || !others.length) return;
  footer.insertAdjacentHTML(
    "beforebegin",
    `<section class="related-questions" aria-label="${t`Altre domande`}">
      <p class="eyebrow"><span></span> ${t`Altre domande`} · ${group.label}</p>
      <div class="next-grid">${others.map(link => `<a href="${localHref(link.href)}"><span>${link.label}</span><h3>${link.question}</h3></a>`).join("")}</div>
    </section>`
  );
}
