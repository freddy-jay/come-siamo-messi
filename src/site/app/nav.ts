// Il registro delle pagine e i componenti che ne nascono: menu a gruppi, piè di pagina con
// l'elenco completo delle pagine e le domande dello stesso gruppo in fondo alle altre pagine.
// Aggiungere una pagina vuol dire aggiungere una voce a NAV_LINKS.

import { must } from "../errors.ts";
import { countLabel, escapeHtml } from "./format.ts";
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
// domanda risponde e la riga di presentazione usata nelle griglie.
export interface NavLink {
  readonly href: string;
  readonly group: NavGroupId;
  readonly label: string;
  readonly question: string;
  readonly blurb: string;
}

// La fonte dichiarata da una pagina in data-source: indirizzo ufficiale ed etichetta.
export interface NavSource {
  readonly href: string;
  readonly label: string;
}

// Il registro delle pagine: ogni pagina pubblicata è una voce qui, con il gruppo del
// menu, la domanda a cui risponde e una riga di presentazione. Da questo elenco nascono
// il menu a gruppi dell'header, l'elenco delle pagine nel piè di pagina, le schede del
// griglie di domande e i controlli dei test (menu statico, sitemap, manifest di
// pubblicazione). Aggiungere una pagina = aggiungere una voce qui, poi allineare i file
// elencati in CLAUDE.md («Adding a page»).
// Le pagine contengono solo <header class="site-header" data-source="…"> con il menu
// statico per i crawler: app.js lo riscrive.
export const NAV_GROUPS = [
  { id: "stato", label: t`Lo Stato` },
  { id: "tu", label: t`Dove ti collochi?` },
  { id: "confronti", label: t`L’Italia e gli altri` }
] as const satisfies readonly NavGroup[];

// La riga di apertura e quella di chiusura di questo elenco vanno lasciate come sono:
// test/static-nav.test.ts legge le mete con un'espressione regolare sul sorgente e le
// confronta con il menu statico delle pagine HTML.
export const NAV_LINKS = [
  {
    href: "/#conti",
    group: "stato",
    label: t`I conti`,
    question: t`Le entrate bastano per le spese?`,
    blurb: t`Entrate previste e spese autorizzate del bilancio dello Stato, voce per voce, con i dati del MEF.`
  },
  {
    href: "/previsto-e-speso",
    group: "stato",
    label: t`Previsto e speso`,
    question: t`Quanto è stato pagato dell’autorizzato?`,
    blurb: t`Bilancio iniziale, spese autorizzate e pagamenti, poi entrate previste e riscosse, imposta per imposta.`
  },
  {
    href: "/debito-pubblico",
    group: "stato",
    label: t`Debito pubblico`,
    question: t`Quanto debito abbiamo e chi lo possiede?`,
    blurb: t`Quanto è, in che forma, chi lo detiene e quanto costa in interessi, con i dati Eurostat.`
  },
  {
    // Accanto al debito: chi presta allo Stato, e se dove il debito è alto si risparmia di più.
    href: "/risparmio-e-debito",
    group: "stato",
    label: t`Risparmio e debito`,
    question: t`Nei paesi con più debito pubblico si risparmia di più?`,
    blurb: t`Debito e risparmio nei paesi UE, prestiti con l’estero e chi possiede il debito. Dati Eurostat.`
  },
  {
    href: "/pensioni",
    group: "stato",
    label: t`Pensioni`,
    question: t`Quanto pesano le pensioni?`,
    blurb: t`La spesa pensionistica in % del PIL contro l’UE-27, le pensioni che formano il totale e i beneficiari per 100 occupati in quattro paesi. Dati Eurostat.`
  },
  {
    href: "/italia-in-numeri",
    group: "confronti",
    label: t`L’Italia in numeri`,
    question: t`Come sta andando l’Italia?`,
    blurb: t`Crescita, lavoro, debito, tasse, spesa pubblica e pensioni accanto alla media dell’Unione europea, e come sono cambiati crescita, stipendi e debito. Dati Eurostat.`
  },
  {
    href: "/regioni",
    group: "confronti",
    label: t`Regioni`,
    question: t`In quali territori le entrate pubbliche superano le spese?`,
    blurb: t`Residuo fiscale per abitante nei 21 territori dal 2001, con i Conti Pubblici Territoriali della Presidenza del Consiglio e gli abitanti Eurostat.`
  },
  {
    href: "/mappa-italia",
    group: "confronti",
    label: t`La mappa`,
    question: t`Dove vivono gli italiani?`,
    blurb: t`La mappa 3D dell’Italia: gli abitanti chilometro per chilometro, il reddito e lo stipendio medio di ogni comune. Dati ISTAT, Eurostat e MEF.`
  },
  {
    href: "/italiani-nel-mondo",
    group: "confronti",
    label: t`Nel mondo`,
    question: t`Quanti italiani vivono all’estero?`,
    blurb: t`Gli italiani all’estero paese per paese, anche per la tua regione: quanti sono nati in Italia, quanti partono, a che età e quanti tornano. Dati ISTAT.`
  },
  {
    href: "/europa",
    group: "confronti",
    label: t`Europa`,
    question: t`La spesa pubblica italiana è più alta che negli altri paesi UE?`,
    blurb: t`La spesa pubblica in rapporto al PIL dal 2000, l’Italia accanto all’UE-27 e agli altri paesi, e le voci in cui si concentra la differenza. Dati Eurostat.`
  },
  {
    href: "/lavoro",
    group: "stato",
    label: t`Lavoro`,
    question: t`Quante persone lavorano in Italia?`,
    blurb: t`Il tasso di occupazione dal 2009, l’Italia accanto all’UE-27, donne e uomini, e chi non lavora su 100 persone. Dati Eurostat.`
  },
  {
    href: "/autovelox",
    group: "stato",
    label: t`Autovelox`,
    question: t`Quanti autovelox sono in regola?`,
    blurb: t`Gli autovelox omologati e quelli spenti, regione per regione, quanto costa una multa per velocità e quante se ne fanno in un anno. Dati del ministero dei Trasporti e ISTAT.`
  },
  {
    href: "/crescita",
    group: "confronti",
    label: t`Crescita`,
    question: t`Cresciamo quanto gli altri?`,
    blurb: t`Il PIL italiano a confronto con il totale UE-27 e gli altri paesi dal 2000, nei periodi dei governi. Dati Eurostat.`
  },
  {
    href: "/pressione-fiscale",
    group: "confronti",
    label: t`Pressione fiscale`,
    question: t`Quanto pesano tasse e contributi sul PIL?`,
    blurb: t`Tasse e contributi in rapporto al PIL dal 1995, l’Italia accanto all’UE-27 e agli altri paesi, nei periodi dei governi, e le imposte sulle società. Dati Eurostat.`
  },
  {
    href: "/le-mie-tasse",
    group: "tu",
    label: t`Le mie tasse`,
    question: t`Quanto pesa l’IRPEF sui redditi dichiarati?`,
    blurb: t`L’IRPEF netta dichiarata ogni 100\u00a0euro di reddito, nelle quattro fasce e nella classe di un reddito. Dati MEF, Dipartimento delle Finanze.`
  },
  {
    href: "/viaggio-di-un-euro",
    group: "tu",
    label: t`Il viaggio di un euro`,
    question: t`Quanto resta nel carrello da 100 euro di costo del lavoro?`,
    blurb: t`Da 100 euro di costo del lavoro ai beni nel carrello, nel caso Eurostat dello stipendio medio: contributi, imposta sul reddito, IVA e accise, e cinque panieri a confronto. Dati Eurostat e Commissione europea.`
  },
  {
    href: "/redditi",
    group: "tu",
    label: t`Redditi`,
    question: t`Come si distribuiscono i redditi dichiarati?`,
    blurb: t`Cinque fasce del reddito complessivo dichiarato, le classi per età con la media dove si può calcolare e la classe ufficiale di un reddito. Dati MEF, Dipartimento delle Finanze.`
  },
  {
    href: "/ricchezza",
    group: "tu",
    label: t`Ricchezza`,
    question: t`Quanto possiede una famiglia italiana?`,
    blurb: t`Il patrimonio netto mediano e medio, la mediana dal 2010, la quota del 10% più ricco e fra quali soglie cade la tua famiglia. Dati Banca d’Italia.`
  },
  {
    // Accanto a ricchezza, sullo stesso snapshot: la domanda che le ricerche fanno di più sui soldi in banca.
    href: "/risparmi",
    group: "tu",
    label: t`Risparmi`,
    question: t`Quanti soldi hanno in banca le famiglie italiane?`,
    blurb: t`I depositi medi per famiglia, dalla metà meno ricca al 10% più ricco e dal 2010, dove sta il resto del patrimonio e quanto resta senza la casa. Dati Banca d’Italia.`
  },
  {
    // Accanto ai risparmi: dopo i soldi della famiglia, quelli del comune dove vive.
    href: "/comuni",
    group: "tu",
    label: t`Comuni`,
    question: t`Quanto spende il mio comune?`,
    blurb: t`I pagamenti dei comuni per residente, per che cosa, il tuo comune voce per voce e il suo posto fra tutti gli altri. Dati SIOPE e ISTAT.`
  },
  {
    // Accanto a redditi e ricchezza: chi si chiede dove si colloca chiede anche quanto sono lontani
    // gli altri. Il confronto europeo c'è, ma la domanda della pagina è sulla distanza in Italia.
    href: "/disuguaglianza",
    group: "tu",
    label: t`Disuguaglianza`,
    question: t`Quanto distano i redditi alti da quelli bassi?`,
    blurb: t`Il rapporto S80/S20 contro l’UE-27 e i 27 Stati, come si dividono 100 euro di reddito e quante persone sono a rischio di povertà. Dati Eurostat (EU-SILC).`
  }
] as const satisfies readonly NavLink[];

const NAV_SOURCES = {
  mit: { href: "https://www.mit.gov.it/", label: "MIT · Trasporti" },
  finanze: { href: "https://www1.finanze.gov.it/finanze/analisi_stat/public/index.php?opendata=yes", label: "MEF · Finanze" },
  mef: { href: "https://bdap-opendata.rgs.mef.gov.it/content/api", label: "MEF" },
  eurostat: { href: "https://ec.europa.eu/eurostat/databrowser/", label: "Eurostat" },
  bancaditalia: { href: "https://statistiche.bancaditalia.it/aggiornamenti/conti-distributivi-sulla-ricchezza-delle-famiglie", label: "Banca d’Italia" },
  istat: { href: "https://www.istat.it/dati/", label: "ISTAT" },
  // Conti Pubblici Territoriali: Presidenza del Consiglio, Dipartimento per le politiche di coesione.
  cpt: {
    href: "https://politichecoesione.governo.it/it/politica-di-coesione/misurazione-valutazione-e-trasparenza/la-misurazione-delle-politiche-di-coesione/conti-pubblici-territoriali-cpt/i-dati/catalogo-open-cpt/",
    label: "Palazzo Chigi"
  },
  // SIOPE, i pagamenti degli enti pubblici: MEF-RGS e Banca d'Italia.
  siope: { href: "https://www.siope.it/", label: "SIOPE" }
} as const satisfies Record<string, NavSource>;

// Il repository del sito: codice MIT, testi e grafici CC BY 4.0 (LICENSE, LICENSE-CONTENT.md).
const REPOSITORY_URL = "https://github.com/freddy-jay/come-siamo-messi";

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
  // Il link dell’altra lingua porta con sé la domanda e il segno della pagina (?anno=, #scheda):
  // chi cambia lingua a metà lettura ritrova la stessa scheda nello stesso stato. Arrivano
  // dall’URL, cioè da chiunque abbia scritto il link: si escapano prima di finire nell’HTML.
  const switchHref = escapeHtml(otherLanguageHref(languagePath()) + window.location.search + window.location.hash);
  const isCurrent = (link: NavLink): boolean => link.href === path || (isHome && link.href === "/#conti");
  const navHref = (link: NavLink): string => (isHome && link.href.startsWith("/#") ? link.href.slice(1) : localHref(link.href));
  // Il gruppo della pagina aperta è segnato da is-current, che si vede soltanto: un testo nascosto
  // nel pulsante lo dice anche a chi usa un lettore di schermo (Apple HIG, Tab bars e Sidebars: il
  // menu indica dove ci si trova, https://developer.apple.com/design/human-interface-guidelines/sidebars).
  // Il menu è a gruppi: ogni gruppo è un pulsante che apre l'elenco delle sue pagine,
  // con la domanda accanto al nome. Così la barra resta corta anche quando le pagine crescono.
  // Nel pannello del telefono lo stesso pulsante è una riga alta 56px con il numero delle
  // pagine a destra, e ogni pagina mostra solo la sua domanda: il nome la ripeterebbe.
  const groups = NAV_GROUPS.map(group => {
    const links = NAV_LINKS.filter(link => link.group === group.id);
    const current = links.some(isCurrent);
    return `<div class="nav-group">
        <button type="button" class="nav-group-toggle${current ? " is-current" : ""}" aria-expanded="false" aria-controls="nav-group-${group.id}"><span class="nav-group-label">${group.label}</span>${current ? `<span class="visually-hidden">${t` (sezione attuale)`}</span>` : ""} <span class="nav-group-count">${countLabel(links.length, t`pagina`, t`pagine`)}</span><span class="nav-group-caret" aria-hidden="true">▾</span></button>
        <div class="nav-group-links" id="nav-group-${group.id}" hidden>
          ${links.map(link => `<a href="${navHref(link)}"${isCurrent(link) ? ' aria-current="page"' : ""}><strong>${link.label}</strong><span>${link.question}</span></a>`).join("\n          ")}
        </div>
      </div>`;
  }).join("\n      ");
  // In fondo al pannello c'è una riga con il tema e il catalogo, che nel pannello non ha un gruppo
  // suo. La lingua non sta lì: resta in barra, a sinistra dell'hamburger, a ogni larghezza.
  // Il pulsante dell'hamburger viene prima del menu nell'HTML, anche se sul telefono sta in fondo
  // alla barra: a pannello aperto il fuoco passa dal pulsante ai gruppi, nell'ordine in cui si
  // vedono. Il prezzo è che a pannello chiuso il fuoco tocca l'hamburger prima di IT/EN, che gli
  // sta a sinistra. Su schermo largo il pulsante non c'è e l'ordine resta marchio, menu, strumenti.
  header.innerHTML = `
    <a class="brand" href="${isHome ? "#top" : localHref("/")}" aria-label="${isHome ? t`Come siamo messi, torna all’inizio` : t`Come siamo messi, torna alla home`}">
      <span class="brand-mark" aria-hidden="true"><i></i><i></i><i></i></span>
      <span>Come siamo messi?</span>
    </a>
    <button type="button" class="nav-toggle" aria-label="${t`Apri il menu`}" aria-expanded="false" aria-controls="primary-nav"><span></span><span></span><span></span></button>
    <nav aria-label="${t`Navigazione principale`}" id="primary-nav">
      ${groups}
      <div class="nav-panel-tools">
        ${renderThemeSwitch("panel")}
        <a class="nav-panel-link nav-panel-catalog" href="${localHref("/catalogo")}"${path === "/catalogo" ? ' aria-current="page"' : ""}>${t`Fonti dei dati`}</a>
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
  // Le schede aggiornano l'URL dopo che l'intestazione è stata scritta, e l'anno scelto col
  // puntatore non ci finisce a ogni movimento: un attimo prima di seguire il link dell'altra
  // lingua (anche col tasto centrale o dal menu del tasto destro) si chiede alle schede di
  // scrivere il loro stato, e il link si rilegge dall'URL di adesso.
  const updateLanguageLink = (event: Event): void => {
    if (!(event.target instanceof Element) || !event.target.closest(".lang-toggle a")) return;
    document.dispatchEvent(new CustomEvent("capturepagestate"));
    const link = header.querySelector(".lang-toggle a");
    if (link instanceof HTMLAnchorElement) link.href = otherLanguageHref(languagePath()) + window.location.search + readingAnchor();
  };
  header.addEventListener("click", updateLanguageLink, { capture: true });
  header.addEventListener("auxclick", updateLanguageLink, { capture: true });
  header.addEventListener("contextmenu", updateLanguageLink, { capture: true });
}

// La domanda che il lettore sta leggendo, come ancora per la pagina dell'altra lingua: la scheda con un
// id che attraversa la metà dello schermo. Le pagine gemelle hanno gli stessi id (test/i18n.test.ts),
// quindi la stessa ancora porta alla stessa domanda. Sulla prima scheda, o più su, resta l'ancora
// dell'URL, se c'è: la pagina gemella si apre dall'inizio, con il titolo.
function readingAnchor(): string {
  const middle = window.innerHeight / 2;
  const cards = [...document.querySelectorAll("main :is(.thread-card, .thread-step, .step-card)[id]")];
  const reading = cards.filter(card => card.getBoundingClientRect().top <= middle).at(-1);
  return reading && reading !== cards[0] ? `#${encodeURIComponent(reading.id)}` : window.location.hash;
}

// Il pulsante che dice «Link copiato»: basta il testo e il posto dove ricordare quello di prima.
export type ShareButton = Pick<HTMLButtonElement, "textContent" | "dataset">;

// La regione che annuncia l'esito della copia ai lettori di schermo. Il pulsante che cambia testo
// non basta: un cambio di etichetta non viene letto, e chi non vede il pulsante non sa se il tocco è
// servito (Apple HIG, Feedback: «Make sure all feedback is accessible»,
// https://developer.apple.com/design/human-interface-guidelines/feedback). Nasce una volta sola, al
// primo tocco, in fondo al body; il testo arriva un attimo dopo, perché una regione appena creata
// non annuncia quello che ha già dentro.
function shareStatus(): HTMLElement {
  const existing = document.getElementById("share-status");
  if (existing) return existing;
  const region = document.createElement("span");
  region.id = "share-status";
  region.className = "visually-hidden";
  region.setAttribute("role", "status");
  document.body.append(region);
  return region;
}

function announceShare(message: string): void {
  const region = shareStatus();
  region.textContent = "";
  window.setTimeout(() => {
    region.textContent = message;
  }, 100);
}

// Il pulsante dice l'esito per due secondi, poi torna com'era. L'etichetta di prima si ricorda una
// volta sola, e un secondo tocco rinvia il ritorno invece di aggiungerne un altro: letta di nuovo al
// secondo tocco sarebbe stata «Link copiato», e il pulsante sarebbe rimasto così.
function flashShareButton(button: ShareButton, message: string): void {
  const label = (button.dataset["shareLabel"] ??= button.textContent);
  window.clearTimeout(Number(button.dataset["shareTimer"]));
  button.textContent = message;
  button.dataset["shareTimer"] = String(
    window.setTimeout(() => {
      button.textContent = label;
      delete button.dataset["shareLabel"];
      delete button.dataset["shareTimer"];
    }, 2000)
  );
}

// Condividi un indirizzo: navigator.share dove c'è (telefono), altrimenti la copia negli appunti.
// In nessuno dei due casi si apre una finestra che il lettore non ha chiesto. Quando si copia, il
// pulsante lo dice per due secondi e la regione di stato lo annuncia: senza, il tocco non risponde e
// il lettore lo ripete. Se la copia non riesce (appunti negati, pagina non sicura) lo si dice, con
// che cosa fare, invece di tacere. La usa il piede delle schede.
export function sharePage(url: string, button: ShareButton | null = null): void {
  if (typeof navigator.share === "function") {
    // Chi chiude il foglio di condivisione (AbortError) ha deciso lui: niente da dire. Ogni altro
    // rifiuto (permesso negato, foglio già aperto) prima restava senza risposta: si passa alla copia.
    void navigator.share({ url }).catch((error: unknown) => {
      if (error instanceof DOMException && error.name === "AbortError") return;
      copyLink(url, button);
    });
    return;
  }
  copyLink(url, button);
}

function copyLink(url: string, button: ShareButton | null): void {
  // Dentro then: dove gli appunti non esistono l'errore diventa un rifiuto, e finisce nel ramo che lo
  // dice al lettore invece di fermare la pagina.
  void Promise.resolve()
    .then(() => navigator.clipboard.writeText(url))
    .then(
      () => {
        if (button) flashShareButton(button, t`Link copiato`);
        announceShare(t`Link copiato`);
      },
      () => {
        if (button) flashShareButton(button, t`Copia non riuscita`);
        announceShare(t`Non è stato possibile copiare il link. Copialo dalla barra degli indirizzi.`);
      }
    );
}

// La pagina a cui porta il link dell'altra lingua. La 404 (la sezione .not-found) risponde a
// qualunque indirizzo sbagliato: lo stesso indirizzo nell'altra lingua è sbagliato uguale, quindi
// il link porta alla pagina iniziale dell'altra lingua.
function languagePath(): string {
  return document.querySelector("main > .not-found") ? "/" : pagePath();
}

// Apre o chiude un gruppo del menu: il pulsante dice se è aperto, l'elenco si mostra o si nasconde.
export function setNavGroup(button: Element, open: boolean): void {
  button.setAttribute("aria-expanded", String(open));
  const panel = document.getElementById(must(button.getAttribute("aria-controls"), "aria-controls di .nav-group-toggle"));
  if (panel) panel.hidden = !open;
}

// Stessa logica per il footer: la pagina fornisce solo il paragrafo descrittivo,
// marchio e collegamenti comuni (vocabolario, catalogo, atlante, copertura, fonte) arrivano da qui.
// Il vocabolario sta qui e non nel menu, come il catalogo: ci si arriva dal piede di ogni
// pagina e dalle glosse in linea, che portano alla parola (glossary.ts).
export function renderSiteFooter(): void {
  const footer = document.querySelector("footer[data-footer]");
  if (!footer) return;
  // I link statici nell'HTML servono a chi non esegue JavaScript: qui li sostituiamo.
  footer.querySelector("[data-static-links]")?.remove();
  const sourceKey = document.querySelector(".site-header[data-source]")?.getAttribute("data-source") ?? "mef";
  const sourceLink =
    sourceKey === "mit"
      ? `<a href="${NAV_SOURCES.mit.href}" target="_blank" rel="noreferrer">${t`Ministero dei Trasporti`} ↗</a>`
      : sourceKey === "finanze"
        ? `<a href="${NAV_SOURCES.finanze.href}" target="_blank" rel="noreferrer">${t`Statistiche fiscali del Dipartimento delle Finanze`} ↗</a>`
        : sourceKey === "eurostat"
          ? `<a href="${NAV_SOURCES.eurostat.href}" target="_blank" rel="noreferrer">${t`Banca dati Eurostat`} ↗</a>`
          : sourceKey === "istat"
            ? `<a href="${NAV_SOURCES.istat.href}" target="_blank" rel="noreferrer">${t`Banche dati ISTAT`} ↗</a>`
            : sourceKey === "bancaditalia"
              ? `<a href="${NAV_SOURCES.bancaditalia.href}" target="_blank" rel="noreferrer">${t`Conti distributivi Banca d’Italia`} ↗</a>`
              : sourceKey === "cpt"
                ? `<a href="${NAV_SOURCES.cpt.href}" target="_blank" rel="noreferrer">${t`Catalogo open dei Conti Pubblici Territoriali`} ↗</a>`
                : sourceKey === "siope"
                  ? `<a href="${NAV_SOURCES.siope.href}" target="_blank" rel="noreferrer">${t`Dati aperti SIOPE`} ↗</a>`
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
    // Sul telefono l'elenco di tutte le pagine sta piegato sotto «Tutte le pagine»: il menu in cima le
    // elenca già, e aperto occupava una schermata e mezza in fondo a ogni pagina (WWDC17, «Essential
    // Design Principles»: «Too much visibility is distracting»). Da 768px parte aperto. Le pagine
    // restano nel documento, piegate o no.
    `<details class="footer-fold"${window.matchMedia("(min-width: 768px)").matches ? " open" : ""}><summary>${t`Tutte le pagine`}</summary><nav class="footer-pages" aria-label="${t`Tutte le pagine`}">${pages}</nav></details><a class="brand footer-brand" href="${localHref("/")}"><span class="brand-mark" aria-hidden="true"><i></i><i></i><i></i></span><span>Come siamo messi?</span></a>`
  );
  footer.insertAdjacentHTML(
    "beforeend",
    `
      <a href="${localHref("/vocabolario")}">${t`Vocabolario`}</a>
      <a href="${localHref("/catalogo")}">${t`Fonti dei dati`}</a>
      <a href="${localHref("/catalogo#atlante")}">${t`Atlante dei sistemi`}</a>
      <a href="${localHref("/catalogo#copertura")}">${t`Che cosa misurano i dati`}</a>
      <a href="${localHref("/privacy")}">${t`Privacy`}</a>
      <a href="${localHref("/note-legali")}">${t`Note legali`}</a>
      <a class="footer-repo" href="${REPOSITORY_URL}" target="_blank" rel="noreferrer">${t`Codice su GitHub`} ↗</a>
      ${sourceLink}`
  );
}

// In fondo a ogni pagina, sopra il footer, le altre domande dello stesso gruppo del menu.
// Chi arriva da un link esterno non vede mai la home: a fine lettura trova il passo
// successivo senza aprire il menu. La home non le ha: apre col carosello delle domande, e il
// piè di pagina, subito sotto, elenca tutte le pagine; una terza lista le ripeteva.
// Le pagine fuori dal menu che chiudono anche loro con le altre domande di un gruppo: il catalogo
// raccoglie i dati che il MEF pubblica sui conti pubblici, quindi le domande su «Lo Stato».
const HUB_GROUPS: Readonly<Partial<Record<string, NavGroupId>>> = { "/catalogo": "stato" };

// Il numero massimo di altre domande in fondo alla pagina: dopo la prossima tappa del percorso,
// tre bastano per dire «dove andare adesso» senza ripetere l'elenco del menu.
const RELATED_MAX = 3;

// Un blocco solo, «Dove andare adesso», fra l'ultima scheda e il piè di pagina: prima la prossima
// tappa (la striscia «Il bilancio in 4 domande» e il link al capitolo dopo, se la pagina li ha),
// poi al più tre altre domande dello stesso gruppo che quei link non nominano già. Prima erano
// tre blocchi uno dopo l'altro e un elenco di cinque pagine (WWDC17, «Essential Design Principles»:
// ogni schermata risponde una volta a «where can I go?»; WWDC26, «Principles of great design»:
// «the most important item on the screen is always the most obvious one»).
export function renderRelatedQuestions(): void {
  const footer = document.querySelector("footer[data-footer]");
  const path = pagePath();
  if (!footer || path === "/") return;
  const groupId = NAV_LINKS.find(link => link.href === path)?.group ?? HUB_GROUPS[path];
  if (!groupId) return;
  const group = NAV_GROUPS.find(item => item.id === groupId);
  if (!group) return;
  // Solo i blocchi di primo livello: il «Continua» dentro la striscia del percorso viaggia con lei, e
  // spostarlo da solo lo strappava dalla striscia (SITO-82).
  const next = [...document.querySelectorAll("main .budget-path, main .next-chapter")].filter(node => node.parentElement?.closest(".budget-path") === null);
  const linked = new Set(
    next.flatMap(node => [...node.querySelectorAll("a[href]")].map(anchor => new URL(anchor.getAttribute("href") ?? "", window.location.href).pathname))
  );
  const others = NAV_LINKS.filter(link => link.group === groupId && link.href !== path && !linked.has(localHref(link.href))).slice(0, RELATED_MAX);
  if (!others.length && !next.length) return;
  footer.insertAdjacentHTML(
    "beforebegin",
    `<section class="related-questions" aria-labelledby="related-title">
      <h2 class="eyebrow" id="related-title"><span></span> ${t`Dove andare adesso`}</h2>
      ${
        others.length
          ? `<p class="related-group">${t`Altre domande`} · ${group.label}</p><div class="next-grid">${others
              .map(link => `<a href="${localHref(link.href)}"><span>${link.label}</span><h3>${link.question}</h3></a>`)
              .join("")}</div>`
          : ""
      }
    </section>`
  );
  // La prossima tappa entra in testa al blocco: stessi nodi, spostati, così chi li ha scritti
  // nell'HTML (scripts/build-budget-path.ts) resta l'unica fonte.
  const section = must(footer.previousElementSibling, "blocco «Dove andare adesso»");
  must(section.querySelector("#related-title"), "titolo del blocco").after(...next);
}
