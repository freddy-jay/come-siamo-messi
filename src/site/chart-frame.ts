// La cornice dei grafici che più pagine condividono, scritta una volta sola: il tooltip del sito,
// il riquadro che si rimisura quando cambia larghezza e la tabella che scorre sotto il grafico con
// la sua didascalia. Prima vivevano in due copie, in come-va.ts (/lavoro, /crescita,
// /pressione-fiscale) e in euro-journey.ts (/viaggio-di-un-euro), e una correzione fatta in una
// non arrivava all'altra: la didascalia delle tabelle tagliata a 390px era stata sistemata solo
// sul viaggio.
//
// Il modulo non tocca il DOM quando viene importato: come-va.ts lo importa staticamente e arriva
// anche in Node, dove i test prendono le sue funzioni pure sui governi. ResizeObserver, setTimeout
// ed echartsLibrary() compaiono solo dentro le funzioni, e la tavolozza arriva come argomento.
import { echartsLibrary } from "./echarts.ts";
import type { EChartsInstance, EChartsTooltip } from "./echarts.ts";
import { escapeHtml } from "./text.ts";
import type { Theme } from "./theme.ts";

// "axis" per le serie nel tempo, con il cursore verticale; "item" per barre e tasselli.
export type TooltipTrigger = "axis" | "item";

// Il tooltip del sito, uno solo: fondo della scheda, filo grigio, raggio di 4px, ombra media,
// Titillium 12px. Il cursore verticale è grigio e mai del colore di una serie, che si
// scambierebbe per la serie stessa. Chi lo usa aggiunge solo il formatter.
export function chartTooltip(theme: Theme, trigger: TooltipTrigger): EChartsTooltip {
  return {
    trigger,
    triggerOn: "mousemove|click",
    axisPointer: trigger === "axis" ? { type: "line", lineStyle: { color: theme.pointer, width: 1 } } : undefined,
    backgroundColor: theme.card,
    borderColor: theme.axisLine,
    borderWidth: 1,
    borderRadius: 4,
    padding: [8, 12],
    extraCssText: `box-shadow: ${theme.elevationMedium};`,
    textStyle: { color: theme.ink, fontSize: 12, fontFamily: theme.fontSans },
    confine: true
  };
}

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
// ricalcola, come i nomi dei governi di come-va.ts. Quando il nodo esce dalla pagina (al cambio di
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
}
