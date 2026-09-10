// Il registro delle pagine e i componenti che ne nascono: menu a gruppi, piè di pagina,
// griglia "Le altre domande" in home e le domande dello stesso gruppo in fondo alle altre
// pagine. Aggiungere una pagina vuol dire aggiungere una voce a NAV_LINKS.

import { must } from "../errors.ts";
import { escapeHtml, matchesSearch, searchKey } from "../text.ts";
import { countLabel } from "./format.ts";
import { LANG, localHref, otherLanguageHref, pagePath, t } from "./i18n.ts";
// L'interruttore del tema si disegna DUE volte, ed e' voluto: su schermo largo sta fra gli
// strumenti a destra, accanto alla scelta della lingua, perche' sono le due scelte che riguardano
// come si legge la pagina e non che cosa dice; sotto i 992px quella copia sparisce e resta quella
// nella riga in fondo al pannello dell'hamburger, perche' a 390px la barra ha gia' marchio, lingua
// e hamburger, e un quarto oggetto manda il nome del sito a capo. A ogni larghezza il CSS ne
// lascia visibile esattamente una. La lingua invece resta in barra a ogni larghezza: chi arriva
// sulla versione che non legge deve trovare l'altra senza aprire il menu.
import { renderThemeSwitch } from "./theme-switch.ts";

// I gruppi del menu: l'id lega ogni pagina al suo gruppo, l'etichetta è la domanda
// scritta sul pulsante che apre la tendina.
export type NavGroupId = "stato" | "tu" | "confronti";

export interface NavGroup {
  readonly id: NavGroupId;
  readonly label: string;
}

// Una pagina del registro: dove porta, in quale gruppo sta, come si chiama, a quale
// domanda risponde, la riga di presentazione usata nelle griglie e le parole con cui la
// cerca chi non conosce il suo nome (chi scrive "IRPEF" cerca Le mie tasse). Le parole sono
// una frase sola da tradurre, non un elenco: in inglese si cercano altre parole, non le
// stesse tradotte una per una.
export interface NavLink {
  readonly href: string;
  readonly group: NavGroupId;
  readonly label: string;
  readonly question: string;
  readonly blurb: string;
  readonly keywords: string;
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
    keywords: t`bilancio entrate spese rendiconto Stato MEF`
  },
  {
    href: "/previsto-e-speso",
    group: "stato",
    label: t`Previsto e speso`,
    question: t`Quanto era previsto e quanto è uscito davvero?`,
    blurb: t`Legge di bilancio, spese autorizzate e pagamenti a confronto, anno per anno.`,
    keywords: t`bilancio legge di bilancio pagamenti residui spese`
  },
  {
    href: "/debito-pubblico",
    group: "stato",
    label: t`Debito pubblico`,
    question: t`Quanto debito abbiamo e chi lo possiede?`,
    blurb: t`Quanto è, in che forma, chi lo detiene e quanto costa in interessi, con i dati Eurostat.`,
    keywords: t`BTP interessi titoli di Stato`
  },
  {
    href: "/pensioni",
    group: "stato",
    label: t`Pensioni`,
    question: t`Quanto costano le pensioni e chi le paga?`,
    blurb: t`Spesa pensionistica, finanziamento e beneficiari, con i dati Eurostat trasmessi da ISTAT.`,
    keywords: t`INPS previdenza contributi pensionati`
  },
  {
    href: "/regioni",
    group: "confronti",
    label: t`Regioni`,
    question: t`Quali regioni versano più di quanto ricevono?`,
    blurb: t`Residuo fiscale regione per regione dal 2000, con i Conti Pubblici Territoriali della Presidenza del Consiglio.`,
    keywords: t`residuo fiscale territori Nord Sud Mezzogiorno`
  },
  {
    href: "/europa",
    group: "confronti",
    label: t`Europa`,
    question: t`E rispetto ai francesi? Ai tedeschi?`,
    blurb: t`Debito, sanità, scuola: confronta tutti i 27 Stati UE, con classifica e valori per abitante.`,
    keywords: t`UE Unione europea Francia Germania paesi sanità scuola`
  },
  {
    href: "/lavoro",
    group: "stato",
    label: t`Lavoro`,
    question: t`Chi ha creato più posti di lavoro?`,
    blurb: t`Occupati, disoccupati e inattivi trimestre per trimestre dal 2009, con i governi in carica sullo sfondo. Dati Eurostat.`,
    keywords: t`occupati disoccupati occupazione disoccupazione governi`
  },
  {
    href: "/crescita",
    group: "confronti",
    label: t`Crescita`,
    question: t`L’Italia cresce meno degli altri?`,
    blurb: t`Il PIL italiano contro la media europea e gli altri paesi dal 2000, governo per governo. Dati Eurostat.`,
    keywords: t`PIL economia governi`
  },
  {
    href: "/pressione-fiscale",
    group: "confronti",
    label: t`Pressione fiscale`,
    question: t`Le tasse sono salite o scese, e con chi al governo?`,
    blurb: t`Tasse e contributi in rapporto al PIL dal 1995, Italia ed Europa, con i governi in carica sullo sfondo. Dati Eurostat.`,
    keywords: t`tasse imposte contributi fisco governi`
  },
  {
    href: "/le-mie-tasse",
    group: "tu",
    label: t`Le mie tasse`,
    question: t`Dove vanno le mie tasse?`,
    blurb: t`Stima la tua IRPEF e vedi come si divide tra le voci di spesa del bilancio dello Stato.`,
    keywords: t`IRPEF fisco scontrino imposte stipendio`
  },
  {
    href: "/redditi",
    group: "tu",
    label: t`Redditi`,
    question: t`Quanto dichiarano gli italiani, e tu dove ti collochi?`,
    blurb: t`Le classi di reddito per fascia d’età nelle dichiarazioni raccolte dal MEF, con il tuo confronto.`,
    keywords: t`dichiarazioni stipendi salari IRPEF età`
  },
  {
    href: "/ricchezza",
    group: "tu",
    label: t`Ricchezza`,
    question: t`Quanto sono ricche le famiglie italiane?`,
    blurb: t`Patrimonio per decili e dove ti collochi, con i conti distributivi della Banca d’Italia.`,
    keywords: t`patrimonio casa case risparmi decili`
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
  // Nel pannello del telefono lo stesso pulsante è una riga alta 56px con il numero delle
  // pagine a destra, e ogni pagina mostra solo la sua domanda: il nome la ripeterebbe. Ogni
  // voce porta in data-search il testo in cui cerca la ricerca del pannello, già ridotto a
  // chiave: nome, domanda e parole chiave.
  const groups = NAV_GROUPS.map(group => {
    const links = NAV_LINKS.filter(link => link.group === group.id);
    return `<div class="nav-group">
        <button type="button" class="nav-group-toggle${links.some(isCurrent) ? " is-current" : ""}" aria-expanded="false" aria-controls="nav-group-${group.id}"><span class="nav-group-label">${group.label}</span> <span class="nav-group-count">${countLabel(links.length, t`pagina`, t`pagine`)}</span><span class="nav-group-caret" aria-hidden="true">▾</span></button>
        <div class="nav-group-links" id="nav-group-${group.id}" hidden>
          ${links
            .map(
              link =>
                `<a href="${navHref(link)}" data-search="${escapeHtml(searchKey(`${link.label} ${link.question} ${link.keywords}`))}"${isCurrent(link) ? ' aria-current="page"' : ""}><strong>${link.label}</strong><span>${link.question}</span></a>`
            )
            .join("\n          ")}
        </div>
      </div>`;
  }).join("\n      ");
  // In fondo al pannello c'è una riga con il tema e il catalogo, che nel pannello non ha un gruppo
  // suo. La lingua non sta lì: resta in barra, a sinistra dell'hamburger, a ogni larghezza.
  // Il pulsante dell'hamburger viene prima del menu nell'HTML, anche se sul telefono sta in fondo
  // alla barra: a pannello aperto il fuoco passa dal pulsante alla ricerca e poi ai gruppi,
  // nell'ordine in cui si vedono. Il prezzo è che a pannello chiuso il fuoco tocca l'hamburger
  // prima di IT/EN, che gli sta a sinistra. Su schermo largo il pulsante non c'è e l'ordine resta
  // marchio, menu, strumenti.
  header.innerHTML = `
    <a class="brand" href="${isHome ? "#top" : localHref("/")}" aria-label="${isHome ? t`Come siamo messi, torna all’inizio` : t`Come siamo messi, torna alla home`}">
      <span class="brand-mark" aria-hidden="true"><i></i><i></i><i></i></span>
      <span>Come siamo messi?</span>
    </a>
    <button type="button" class="nav-toggle" aria-label="${t`Apri il menu`}" aria-expanded="false" aria-controls="primary-nav"><span></span><span></span><span></span></button>
    <nav aria-label="${t`Navigazione principale`}" id="primary-nav">
      <label class="nav-search">
        <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><circle cx="8.5" cy="8.5" r="5.75"/><path d="m12.8 12.8 4.7 4.7"/></svg>
        <input type="search" id="nav-search-input" aria-label="${t`Cerca una domanda`}" placeholder="${t`Cerca una domanda: “pensioni”, “debito”…`}" autocomplete="off" spellcheck="false" enterkeyhint="go">
      </label>
      <p class="nav-search-status" role="status"></p>
      ${groups}
      <div class="nav-panel-tools">
        ${renderThemeSwitch("panel")}
        <a class="nav-panel-link nav-panel-catalog" href="${localHref("/catalogo")}"${path === "/catalogo" ? ' aria-current="page"' : ""}>${t`Catalogo dei dati`}</a>
      </div>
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
    </div>
  `;
}

// Apre o chiude un gruppo del menu: il pulsante dice se è aperto, l'elenco si mostra o si nasconde.
export function setNavGroup(button: Element, open: boolean): void {
  button.setAttribute("aria-expanded", String(open));
  const panel = document.getElementById(must(button.getAttribute("aria-controls"), "aria-controls di .nav-group-toggle"));
  if (panel) panel.hidden = !open;
}

// La ricerca del pannello parte da due caratteri: con uno solo quasi ogni pagina corrisponde,
// e il pannello sfarfallerebbe a ogni tasto.
const NAV_SEARCH_MIN_LENGTH = 2;

// Filtra il pannello mentre il lettore scrive. Sotto i due caratteri il pannello è quello
// dell'apertura: tutte le pagine, aperto solo il gruppo della pagina corrente. Da due in su
// restano solo le pagine che corrispondono, i loro gruppi si aprono e gli altri spariscono. La
// regione di stato dice quante pagine sono uscite a chi usa un lettore di schermo, e con zero
// pagine lo dice a tutti, con tre parole da provare.
export function filterPrimaryNav(nav: HTMLElement, query: string): void {
  const searching = searchKey(query).length >= NAV_SEARCH_MIN_LENGTH;
  nav.classList.toggle("is-searching", searching);
  let found = 0;
  for (const group of nav.querySelectorAll<HTMLElement>(".nav-group")) {
    const toggle = must(group.querySelector(".nav-group-toggle"), ".nav-group-toggle");
    let matches = 0;
    for (const link of group.querySelectorAll<HTMLAnchorElement>(".nav-group-links a")) {
      const match = !searching || matchesSearch(link.dataset["search"] ?? "", query);
      link.hidden = !match;
      if (match) matches += 1;
    }
    group.hidden = searching && matches === 0;
    setNavGroup(toggle, searching ? matches > 0 : toggle.classList.contains("is-current"));
    found += matches;
  }
  const status = nav.querySelector(".nav-search-status");
  if (!status) return;
  status.textContent = !searching
    ? ""
    : found === 0
      ? t`Nessuna pagina: prova con tasse, debito, pensioni`
      : countLabel(found, t`pagina trovata`, t`pagine trovate`);
  status.classList.toggle("visually-hidden", searching && found > 0);
}

// Svuota la ricerca e rimette il pannello com'è all'apertura. Si chiama quando il pannello si
// apre e quando si chiude: chi lo riapre non ritrova la ricerca di prima lasciata a metà.
export function resetNavSearch(nav: HTMLElement): void {
  const input = nav.querySelector("#nav-search-input");
  if (input instanceof HTMLInputElement) input.value = "";
  filterPrimaryNav(nav, "");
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

// La griglia "Le altre domande" in home elenca tutte le pagine del registro: l'HTML ne
// contiene una copia statica per i crawler, riscritta qui così resta allineata al menu.
export function renderHomeQuestions(): void {
  const grid = document.querySelector(".next-grid");
  if (!grid) return;
  grid.innerHTML = NAV_LINKS.filter(link => !link.href.startsWith("/#"))
    .map(link => `<a href="${localHref(link.href)}"><span>${link.label}</span><h3>${link.question}</h3><p>${link.blurb}</p></a>`)
    .join("\n");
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
