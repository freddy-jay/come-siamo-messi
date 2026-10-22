// Chiaro o scuro: un bottone solo, con il segno che cambia a ogni tocco.
//
// Gli stati che il lettore vede sono DUE, non tre. Non c'è nessun bottone "Automatico": il valore
// di partenza è già automatico, e lo è finché il lettore non tocca niente. Chi apre il sito con il
// telefono impostato al buio trova la pagina scura senza aver scelto nulla, e la vede diventare
// chiara da sola la mattina dopo, se il telefono fa così. Il primo tocco è quello che trasforma
// "come dice il dispositivo" in una scelta: da lì in poi il sito fa quello che gli è stato detto,
// su questo browser, finché non gli si dice il contrario.
//
// Per questo la memoria ha tre valori possibili e l'interfaccia due: "light", "dark" e la chiave
// assente. L'assenza non è un terzo bottone, è lo stato prima della prima scelta.
//
// Il tema vive su un attributo dell'elemento html, data-theme, che il blocco
// :root[data-theme="dark"] di public/styles.css guarda. Non c'è nessun @media
// prefers-color-scheme nel foglio di stile: la preferenza del sistema viene risolta qui e scritta
// lì, così l'elenco delle variabili scure esiste una volta sola.
//
// Chi disegna la pagina la prima volta non è questo file: è lo script in linea nel <head> di ogni
// pagina, che fa la stessa cosa prima che arrivi il foglio di stile. Senza, chi legge al buio
// vedrebbe un lampo bianco a ogni caricamento. Le due copie devono restare d'accordo sulla chiave
// STORAGE_KEY, e test/contrast.test.ts controlla che lo siano.

import { refreshTheme, siteTheme } from "../theme.ts";
import { t } from "./i18n.ts";

// La chiave in localStorage. È scritta anche nello script in linea nel <head> delle 27 pagine:
// se cambia qui, cambia lì, e il test lo verifica.
const STORAGE_KEY = "come-siamo-messi:tema";

const THEMES = ["light", "dark"] as const;

// Il tema che finisce su data-theme, e anche l'unica cosa che si salva in memoria.
export type ResolvedTheme = (typeof THEMES)[number];

const DARK_QUERY = "(prefers-color-scheme: dark)";
const CONTRAST_QUERY = "(prefers-contrast: more)";

function isTheme(value: string | null): value is ResolvedTheme {
  return THEMES.some(name => name === value);
}

// La scelta salvata, o null se il lettore non ha ancora scelto: null vuol dire "come il
// dispositivo", che è il comportamento di partenza.
//
// localStorage lancia, non restituisce null, quando il browser è in navigazione privata con i dati
// dei siti bloccati: leggerlo senza rete di protezione farebbe morire l'intera pagina per una
// preferenza di aspetto. In quel caso si torna al comportamento di partenza, cioè esattamente
// quello che farebbe un sito senza interruttore.
export function storedTheme(): ResolvedTheme | null {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    return isTheme(saved) ? saved : null;
  } catch {
    return null;
  }
}

function saveTheme(theme: ResolvedTheme): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // Una preferenza che non si può salvare vale comunque per questa pagina: si va avanti.
  }
}

export function systemTheme(): ResolvedTheme {
  return window.matchMedia(DARK_QUERY).matches ? "dark" : "light";
}

// Il tema di adesso: la scelta del lettore se c'è, altrimenti quella del dispositivo.
export function currentTheme(): ResolvedTheme {
  return storedTheme() ?? systemTheme();
}

// Scrive il tema sull'elemento html. È l'unico punto in cui il tema del sito cambia davvero.
function applyTheme(theme: ResolvedTheme): void {
  document.documentElement.dataset["theme"] = theme;
}

// L'evento a cui si iscrive chi deve ridisegnarsi. Il nome è tutto minuscolo come gli eventi del
// browser, così non si confonde con un evento del portale scritto in cammello.
const THEME_CHANGE = "themechange";

// Rilegge i colori e avvisa le pagine. Le due cose in quest'ordine e in un posto solo: se una
// pagina si ridisegnasse prima che theme.ts abbia riletto il blocco :root, userebbe i colori del
// tema di prima e nessuno saprebbe perché.
function announceThemeChange(): void {
  refreshTheme();
  syncStatusBar();
  document.dispatchEvent(new CustomEvent(THEME_CHANGE));
}

// Il colore della barra di stato del telefono. Le due <meta name="theme-color"> di ogni pagina
// seguono prefers-color-scheme, cioè il dispositivo: dopo una scelta del lettore la barra
// resterebbe del tema di prima sopra una pagina dell'altro. Con una scelta salvata, quindi, tutte
// e due prendono il fondo della pagina del tema scelto; senza, restano come le scrive l'HTML.
function syncStatusBar(): void {
  if (storedTheme() === null && !document.documentElement.hasAttribute("data-theme-chosen")) return;
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    meta.content = siteTheme().paper;
  }
}

// Chi si iscrive qui viene richiamato dopo ogni cambio di tema, con i colori già riletti.
export function onThemeChange(listener: () => void): void {
  document.addEventListener(THEME_CHANGE, listener);
}

// I due segni, disegnati a mano in SVG invece che presi dalle emoji: un'emoji arriva con i colori
// suoi, cambia forma da un sistema all'altro e non segue il colore del testo. Questi seguono
// currentColor, quindi valgono in tutti e due i temi senza una riga di CSS in più.
//
// Il segno mostra DOVE SI VA, non dove si è: sulla pagina chiara c'è la luna, e vuol dire "porta
// tutto al buio". È la convenzione che un lettore si aspetta da un bottone, che è un verbo; il
// segno dello stato attuale sarebbe un sostantivo, e su un bottone si legge come l'azione
// sbagliata. L'etichetta lo dice comunque per esteso, per chi il segno non lo vede.
const ICONS: Readonly<Record<ResolvedTheme, string>> = {
  // Si va al chiaro: il sole.
  light: `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="4.4"/><g stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M12 2.7v2.4M12 18.9v2.4M21.3 12h-2.4M5.1 12H2.7M18.6 5.4l-1.7 1.7M7.1 16.9l-1.7 1.7M18.6 18.6l-1.7-1.7M7.1 7.1 5.4 5.4"/></g></svg>`,
  // Si va al buio: la luna.
  dark: `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M20.3 14.7A8.6 8.6 0 0 1 9.3 3.7a8.6 8.6 0 1 0 11 11Z"/></svg>`
};

const NEXT_LABEL: Readonly<Record<ResolvedTheme, () => string>> = {
  light: () => t`Passa alla pagina chiara`,
  dark: () => t`Passa alla pagina scura`
};

const STATE_LABEL: Readonly<Record<ResolvedTheme, () => string>> = {
  light: () => t`Pagina chiara`,
  dark: () => t`Pagina scura`
};

function otherTheme(theme: ResolvedTheme): ResolvedTheme {
  return theme === "dark" ? "light" : "dark";
}

// Dove sta il bottone. Sono due copie dello stesso comando, non due comandi: su schermo largo vive
// fra gli strumenti a destra, accanto alla scelta della lingua; sotto i 992px quella copia sparisce
// e compare quella dentro il pannello dell'hamburger, perché a 390px la barra ha già marchio,
// lingua e hamburger, e un quarto oggetto la fa andare a capo.
//
// Due nodi e non uno spostato con JavaScript: a ogni larghezza il CSS ne nasconde uno con
// display:none, quindi nell'albero di accessibilità ce n'è sempre esattamente uno. Tenerli
// allineati non costa niente, perché markTheme() cammina su tutti i bottoni e tutte le regioni di
// stato, e il click è un ascoltatore solo sul documento.
export type ThemeSwitchPlace = "header" | "panel";

// Il markup dell'interruttore. Si disegna dentro renderSiteHeader: da lì in poi cambiano solo il
// segno e le etichette. Ridisegnare il markup a ogni tocco ruberebbe il fuoco al bottone appena
// premuto, che è il difetto che l'interruttore euro/quota aveva già avuto.
export function renderThemeSwitch(place: ThemeSwitchPlace): string {
  const next = otherTheme(currentTheme());
  // Nel pannello il bottone sta in una riga di parole, accanto a "Catalogo dei dati": un segno da
  // solo, lì, si legge come una decorazione. Prende quindi anche l'etichetta, che su schermo largo
  // il CSS toglie. L'etichetta è il verbo intero, uguale ad aria-label ("Passa alla pagina scura"):
  // "Pagina scura" da sola, su una pagina chiara, si leggeva come lo stato di adesso (HIG Menus,
  // «Include a verb if a changeable label isn't clear enough»), e chi comanda il sito con la voce
  // dice le parole che vede (WCAG 2.5.3).
  const label = `<span class="theme-switch-label">${NEXT_LABEL[next]()}</span>`;
  // La regione che annuncia il tema nuovo esiste una volta sola, accanto alla copia
  // nell'intestazione: è un fratello del bottone, non il bottone, quindi il display:none che a
  // 991px nasconde quella copia non la tocca. Averne due vorrebbe dire farsi leggere due volte.
  const status = place === "header" ? `<span class="visually-hidden" data-theme-status role="status"></span>` : "";
  return `<button type="button" class="theme-switch theme-switch-${place}" data-theme-toggle aria-label="${NEXT_LABEL[next]()}" title="${NEXT_LABEL[next]()}">${ICONS[next]}${label}</button>${status}`;
}

// Aggiorna il bottone senza riscriverlo: cambia il segno e le due etichette, e annuncia lo stato
// nuovo nella regione role="status", perché chi usa un lettore di schermo non vede il segno
// cambiare e la sola aria-label riletta non è annunciata da tutti i lettori.
function markTheme(theme: ResolvedTheme): void {
  const next = otherTheme(theme);
  for (const button of document.querySelectorAll<HTMLElement>("button[data-theme-toggle]")) {
    button.innerHTML = `${ICONS[next]}<span class="theme-switch-label">${NEXT_LABEL[next]()}</span>`;
    button.setAttribute("aria-label", NEXT_LABEL[next]());
    button.setAttribute("title", NEXT_LABEL[next]());
  }
  for (const status of document.querySelectorAll<HTMLElement>("[data-theme-status]")) {
    status.textContent = STATE_LABEL[theme]();
  }
}

// Applica il tema di partenza. Lo script in linea nel <head> l'ha già fatto: questa chiamata serve
// a rimettere le cose a posto se una pagina quello script non ce l'ha, e a partire dallo stesso
// valore che l'interruttore mostra.
export function applyStoredTheme(): void {
  applyTheme(currentTheme());
  syncStatusBar();
}

// Un ascoltatore solo, sul documento: l'intestazione viene riscritta da renderSiteHeader e un
// ascoltatore attaccato al bottone sparirebbe con lui.
export function bindThemeSwitch(): void {
  document.addEventListener("click", event => {
    if (!(event.target instanceof Element)) return;
    if (!event.target.closest("button[data-theme-toggle]")) return;
    // Si parte dal tema che la pagina mostra, non da quello in memoria: con la memoria bloccata
    // (navigazione privata) currentTheme() tornava sempre al tema del dispositivo e dal secondo
    // tocco in poi il bottone non cambiava più niente. data-theme-chosen ricorda la scelta per
    // questa pagina, dove localStorage non può.
    const shown = document.documentElement.dataset["theme"] ?? null;
    const theme = otherTheme(isTheme(shown) ? shown : currentTheme());
    document.documentElement.setAttribute("data-theme-chosen", "");
    saveTheme(theme);
    applyTheme(theme);
    markTheme(theme);
    announceThemeChange();
  });

  // Finché il lettore non ha scelto, il tema segue il dispositivo mentre la pagina è aperta: chi ha
  // il telefono impostato per passare al buio al tramonto se lo vede succedere sotto gli occhi.
  // L'ascoltatore resta sempre attivo e controlla al momento buono se una scelta c'è, invece di
  // essere agganciato e sganciato: un ascoltatore che si toglie e si rimette è un posto in più
  // dove perdere un evento.
  window.matchMedia(DARK_QUERY).addEventListener("change", () => {
    if (storedTheme() !== null || document.documentElement.hasAttribute("data-theme-chosen")) return;
    const theme = systemTheme();
    applyTheme(theme);
    markTheme(theme);
    announceThemeChange();
  });

  // «Aumenta contrasto» cambia due ruoli del foglio di stile (@media (prefers-contrast: more)):
  // le pagine si ridisegnano come a un cambio di tema, perché i grafici hanno i colori già cotti.
  window.matchMedia(CONTRAST_QUERY).addEventListener("change", announceThemeChange);
}
