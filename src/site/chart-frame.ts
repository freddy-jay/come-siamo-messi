// La cornice dei grafici che più pagine condividono, scritta una volta sola: il riquadro che si
// rimisura quando cambia larghezza e la tabella che scorre sotto il grafico con la sua
// didascalia. Prima vivevano in due copie, in come-va.ts (/lavoro, /crescita, /pressione-fiscale)
// e nel modulo di prima di /viaggio-di-un-euro. L'aspetto dei grafici (tooltip compreso) sta in
// chart-theme.ts; qui c'è solo la loro cornice.
//
// Il modulo non tocca il DOM quando viene importato: ResizeObserver, setTimeout ed echartsLibrary()
// compaiono solo dentro le funzioni.
import { echartsLibrary } from "./echarts.ts";
import type { EChartsInstance } from "./echarts.ts";
import { escapeHtml } from "./text.ts";

// Un grafico nuovo nel suo nodo, disegnato in SVG. Se nel nodo c'era già un grafico (la pagina si
// ridisegna nello stesso nodo) quello vecchio si chiude prima, invece di restare vivo nel
// registro di ECharts. null se la libreria non è arrivata: chi chiama decide che cosa scrivere al
// posto del grafico.
export function initChart<Datum = never>(node: HTMLElement): EChartsInstance<Datum> | null {
  const library = echartsLibrary();
  if (library === null) return null;
  library.getInstanceByDom<Datum>(node)?.dispose();
  return library.init<Datum>(node, null, { renderer: "svg" });
}

// ECharts misura il contenitore una volta sola, quando lo inizializza: se in quel momento il
// riquadro non ha ancora la larghezza definitiva (il margine negativo del grafico sul telefono, i
// caratteri che arrivano dopo, la barra di scorrimento) il disegno resta stretto per sempre. Qui il
// grafico si rimisura quando il riquadro cambia (ResizeObserver) e una volta a coda vuota
// (setTimeout): le notifiche dell'osservatore viaggiano col disegno della pagina, e in una scheda
// che non sta disegnando non arrivano. redraw serve a chi piazza elementi in pixel che resize() non
// ricalcola, come le tacche degli anni dei grafici di /lavoro. Quando il nodo esce dalla pagina (al cambio di
// tema il markup viene riscritto) l'osservatore smette di guardarlo.
export function keepChartFitted<Datum>(chart: EChartsInstance<Datum>, node: HTMLElement, redraw: () => void = () => undefined): void {
  const fit = (): void => {
    if (node.clientWidth === chart.getWidth() && node.clientHeight === chart.getHeight()) return;
    chart.resize();
    redraw();
  };
  if (typeof ResizeObserver !== "undefined") {
    const observer = new ResizeObserver(() => {
      if (node.isConnected) fit();
      else observer.disconnect();
    });
    observer.observe(node);
  }
  setTimeout(() => {
    if (node.isConnected) fit();
  }, 0);
}

// Il grafico che una pagina ridisegna nello stesso nodo (a ogni arrivo di ECharts, a ogni cambio di
// tema) senza riscriverne il markup: se nel nodo c'è già un grafico si riusa, e setOption con notMerge
// lo ridisegna; altrimenti se ne crea uno che si rimisura da solo (keepChartFitted, una volta sola).
// initChart qui sopra chiuderebbe il grafico vecchio, ma l'osservatore del riquadro, legato al nodo che
// resta nella pagina, continuerebbe a rimisurare il grafico chiuso: «Cannot read properties of null
// (reading 'getWidth')» a ogni ridimensionamento dopo un cambio di tema. null se la libreria non è
// arrivata.
export function fittedChart<Datum = never>(node: HTMLElement, redraw: () => void = () => undefined): EChartsInstance<Datum> | null {
  const library = echartsLibrary();
  if (library === null) return null;
  const existing = library.getInstanceByDom<Datum>(node);
  if (existing) return existing;
  const chart = library.init<Datum>(node, null, { renderer: "svg" });
  keepChartFitted(chart, node, redraw);
  return chart;
}

// Una tabella più larga del telefono scorre nel suo riquadro. Il markup della scheda scrive una
// volta sola i due nodi, fratelli:
//   <p class="scroll-table-caption" aria-hidden="true" data-…-caption></p>
//   <div class="europe-table-scroll" data-…-table></div>
// e fillScrollTable riscrive soltanto il testo della didascalia e la tabella dentro il riquadro.
// Il riquadro resta lo stesso nodo, e con lui la posizione a cui il lettore l'ha fatto scorrere: se
// lo si ricostruisse a ogni ridisegno, un tocco su una fascia del grafico, un cambio di governo o
// una rimisura riporterebbero la tabella in cima (e a 390px tutta a sinistra). La didascalia sta
// fuori dal riquadro e va a capo con la scheda: dentro la tabella era larga quanto la tabella, e a
// 390px il telefono la tagliava al bordo («Il governo di o» su /crescita). Chi usa un lettore di
// schermo trova la stessa frase nella <caption>, nascosta alla vista. text è testo semplice;
// head e body arrivano già in HTML: la riga di intestazione e le righe del corpo.
export function fillScrollTable(caption: HTMLElement, box: HTMLElement, text: string, head: string, body: string): void {
  caption.textContent = text;
  box.innerHTML = `<table class="europe-table"><caption class="visually-hidden">${escapeHtml(text)}</caption><thead>${head}</thead><tbody>${body}</tbody></table>`;
  bindScrollEdge(box);
}

// Una tabella dei dettagli scritta una volta: la prima colonna nomina la riga, le altre sono le cifre.
// La didascalia sta fuori dal riquadro che scorre e va a capo con la scheda; chi usa un lettore di
// schermo trova la stessa frase come nome della tabella. Testo semplice in ingresso.
export interface CardTable {
  readonly caption: string;
  readonly head: readonly string[];
  readonly rows: readonly (readonly string[])[];
}

export function cardTableMarkup(table: CardTable): string {
  const head = table.head.map(cell => `<th scope="col">${escapeHtml(cell)}</th>`).join("");
  const rows = table.rows
    .map(row => `<tr>${row.map((cell, index) => (index === 0 ? `<th scope="row">${escapeHtml(cell)}</th>` : `<td>${escapeHtml(cell)}</td>`)).join("")}</tr>`)
    .join("");
  const caption = escapeHtml(table.caption);
  return `<p class="scroll-table-caption" aria-hidden="true">${caption}</p><div class="card-table" tabindex="0" role="region" aria-label="${caption}"><table aria-label="${caption}"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>`;
}

// data-more accende la sfumatura sul bordo destro finché la tabella ha altro da mostrare di lato,
// come su /europa e /lavoro (D32): a 390px le tabelle di /viaggio-di-un-euro scorrevano di 92-136px
// senza un segno che lo dicesse. Un riquadro si lega una volta sola (data-edge-bound): il suo
// contenuto si riscrive, il nodo resta. Lo usano anche le tabelle dei dettagli di /crescita (.card-table).
export function bindScrollEdge(box: HTMLElement): void {
  const edge = (): void => {
    box.toggleAttribute("data-more", box.scrollLeft + box.clientWidth < box.scrollWidth - 1);
  };
  if (!box.hasAttribute("data-edge-bound")) {
    box.setAttribute("data-edge-bound", "");
    box.addEventListener("scroll", edge, { passive: true });
    new ResizeObserver(edge).observe(box);
  }
  edge();
}

// I nomi delle linee quando non c'è posto in fondo alle linee: a 390px «Autorizzato» prendeva 91px a
// destra e il disegno restava largo metà della tela. La legenda sta sopra il grafico, in HTML (le
// legende del sito non si disegnano mai nella tela), con il tratto di ogni linea: pieno per la serie,
// tratteggiato grigio per il contesto. Nasce alla prima tela stretta e si nasconde sulle tele larghe.
export interface LineKeyItem {
  readonly name: string;
  readonly reference: boolean;
}

export function lineKey(container: HTMLElement, names: readonly LineKeyItem[], dark = false): void {
  // Cercata nel palco e non come fratello precedente: la riga sul tratteggio può nascere dopo, fra la
  // legenda e la tela.
  const found = container.parentElement?.querySelector(":scope > .line-key");
  const existing = found instanceof HTMLUListElement ? found : null;
  if (!names.length) {
    if (existing) existing.hidden = true;
    return;
  }
  const key = existing ?? document.createElement("ul");
  if (!existing) {
    key.className = "line-key";
    key.setAttribute("aria-hidden", "true");
    container.before(key);
  }
  key.classList.toggle("is-dark", dark);
  key.hidden = false;
  const markup = names.map(item => `<li><span class="line-key-mark${item.reference ? " is-reference" : ""}"></span>${escapeHtml(item.name)}</li>`).join("");
  if (key.innerHTML !== markup) key.innerHTML = markup;
}
