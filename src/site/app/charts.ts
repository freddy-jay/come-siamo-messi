// Tutti i grafici del sito, in Apache ECharts: la serie storica con selezione dell'anno e
// confronto fra due anni trascinando, la barra a tasselli e le barre orizzontali per le
// scomposizioni. I moduli delle pagine descrivono i dati, il disegno sta qui.

import type { AppContext } from "../context.ts";
import { mustBe } from "../errors.ts";
import { changePercent, decimalFormatter, escapeHtml, escapeLabel, formatCompactMoney, formatPercent } from "./format.ts";
import { THEME } from "../theme.ts";
import { t } from "./i18n.ts";
import { realFactor } from "./inflation.ts";

// ---------------------------------------------------------------------------
// ECharts: la libreria e' vendorizzata come file statico e arriva su window, senza tipi.
// Qui si dichiara solo quello che il sito usa davvero, cosi' una chiamata sbagliata si
// vede a compilazione invece che a schermo.
// ---------------------------------------------------------------------------

declare global {
  interface Window {
    echarts?: unknown;
  }
}

export interface EChartsTextStyle {
  readonly color?: string | undefined;
  readonly fontSize?: number | undefined;
  readonly fontWeight?: number | undefined;
}

export interface EChartsLineStyle {
  readonly color?: string | undefined;
  readonly width?: number | undefined;
  readonly type?: string | undefined;
  readonly opacity?: number | undefined;
}

export interface EChartsItemStyle {
  readonly color?: string | undefined;
  readonly borderColor?: string | undefined;
  readonly borderWidth?: number | undefined;
  readonly borderRadius?: number | readonly number[] | undefined;
}

export interface EChartsLabel {
  readonly show?: boolean | undefined;
  readonly position?: string | undefined;
  readonly color?: string | undefined;
  readonly fontSize?: number | undefined;
  readonly fontWeight?: number | undefined;
  readonly overflow?: string | undefined;
  readonly width?: number | undefined;
  readonly distance?: number | undefined;
  readonly formatter?: ((params: EChartsLabelParams) => string) | undefined;
}

// Il parametro che ECharts passa al formatter di un'etichetta di serie.
export interface EChartsLabelParams {
  readonly dataIndex: number;
}

// Il parametro del tooltip a "item" (barra a tasselli): una serie sola per tassello.
export interface EChartsItemTooltipParams {
  readonly seriesIndex: number;
}

// Il parametro del tooltip ad "axis": un elemento per serie, tutti sullo stesso anno.
export interface EChartsAxisTooltipParams {
  readonly dataIndex: number;
  readonly axisValue: string;
}

export interface EChartsClickParams {
  readonly componentType: string;
  readonly seriesIndex: number;
  readonly dataIndex: number;
  readonly value: unknown;
}

export interface EChartsAxisPointerEvent {
  readonly axesInfo?: readonly { readonly value: number }[] | undefined;
}

export interface EChartsMarkLineItem {
  readonly xAxis: number;
  readonly label: EChartsLabel;
}

export interface EChartsMarkAreaBound {
  readonly name?: string | undefined;
  readonly xAxis: number;
  readonly itemStyle?: EChartsItemStyle | undefined;
}

export interface EChartsMarkLine {
  readonly silent: boolean;
  readonly symbol: string;
  readonly lineStyle: EChartsLineStyle;
  readonly data: readonly EChartsMarkLineItem[];
}

export interface EChartsMarkArea {
  readonly silent: boolean;
  readonly label: EChartsLabel;
  readonly data: readonly (readonly [EChartsMarkAreaBound, EChartsMarkAreaBound])[];
}

export interface EChartsDataPoint {
  readonly value: number | null;
  readonly symbolSize?: number | undefined;
  readonly itemStyle?: EChartsItemStyle | undefined;
  readonly label?: EChartsLabel | undefined;
}

export interface EChartsSeries {
  readonly name?: string | undefined;
  readonly type?: string | undefined;
  readonly stack?: string | undefined;
  readonly symbol?: string | undefined;
  readonly barWidth?: number | undefined;
  readonly barGap?: string | undefined;
  readonly z?: number | undefined;
  readonly cursor?: string | undefined;
  readonly showBackground?: boolean | undefined;
  readonly backgroundStyle?: EChartsItemStyle | undefined;
  readonly data?: readonly (EChartsDataPoint | number)[] | undefined;
  readonly itemStyle?: EChartsItemStyle | undefined;
  readonly lineStyle?: EChartsLineStyle | undefined;
  readonly areaStyle?: { readonly color: string } | undefined;
  readonly label?: EChartsLabel | undefined;
  readonly markLine?: EChartsMarkLine | undefined;
  readonly markArea?: EChartsMarkArea | undefined;
}

export interface EChartsAxis {
  readonly type?: string | undefined;
  readonly show?: boolean | undefined;
  readonly data?: readonly (string | number)[] | undefined;
  readonly boundaryGap?: boolean | undefined;
  readonly inverse?: boolean | undefined;
  readonly triggerEvent?: boolean | undefined;
  readonly max?: number | undefined;
  readonly min?: number | undefined;
  readonly scale?: boolean | undefined;
  readonly axisLine?: { readonly show?: boolean | undefined; readonly lineStyle?: EChartsLineStyle | undefined } | undefined;
  readonly axisTick?: { readonly show: boolean } | undefined;
  readonly axisLabel?:
    | {
        readonly color?: string | undefined;
        readonly fontSize?: number | undefined;
        readonly fontWeight?: number | undefined;
        readonly formatter?: ((value: number) => string) | undefined;
      }
    | undefined;
  readonly splitLine?: { readonly lineStyle: EChartsLineStyle } | undefined;
}

export interface EChartsGrid {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
  readonly containLabel?: boolean | undefined;
}

export interface EChartsTooltip {
  readonly show?: boolean | undefined;
  readonly trigger?: string | undefined;
  readonly triggerOn?: string | undefined;
  readonly confine?: boolean | undefined;
  readonly axisPointer?: { readonly type: string; readonly lineStyle: EChartsLineStyle } | undefined;
  readonly formatter?: ((params: never) => string) | undefined;
  readonly backgroundColor?: string | undefined;
  readonly borderWidth?: number | undefined;
  readonly textStyle?: EChartsTextStyle | undefined;
}

export interface EChartsOption {
  readonly animation?: boolean | undefined;
  readonly grid?: EChartsGrid | undefined;
  readonly tooltip?: EChartsTooltip | undefined;
  readonly xAxis?: EChartsAxis | undefined;
  readonly yAxis?: EChartsAxis | undefined;
  readonly series?: readonly EChartsSeries[] | undefined;
}

export interface EChartsInstance {
  setOption(option: EChartsOption): void;
  getOption(): unknown;
  on(eventName: "click", handler: (params: EChartsClickParams) => void): void;
  on(eventName: "updateAxisPointer", handler: (event: EChartsAxisPointerEvent) => void): void;
  dispatchAction(payload: Readonly<Record<string, unknown>>): void;
  convertFromPixel(finder: { readonly seriesIndex: number }, value: readonly [number, number]): readonly number[] | null;
  resize(): void;
  dispose(): void;
}

export interface EChartsInitOptions {
  readonly renderer: string;
}

export interface EChartsLike {
  init(container: HTMLElement, theme: null, options: EChartsInitOptions): EChartsInstance;
  getInstanceByDom(container: HTMLElement): EChartsInstance | undefined;
}

// La libreria e' un file statico caricato con un <script> classico: se non e' arrivata
// (rete lenta, blocco del browser) i grafici non si disegnano e il resto della pagina
// resta leggibile. Percio' qui si restituisce null invece di fermare tutto.
function isEChartsLike(value: unknown): value is EChartsLike {
  if (typeof value !== "object" || value === null) return false;
  if (!("init" in value) || !("getInstanceByDom" in value)) return false;
  return typeof value.init === "function" && typeof value.getInstanceByDom === "function";
}

export function echartsLibrary(): EChartsLike | null {
  const library: unknown = window.echarts;
  return isEChartsLike(library) ? library : null;
}

// L'istanza vive sul contenitore: se c'e' gia' si aggiorna con setOption, cosi' i grafici
// sopravvivono ai render della pagina invece di essere ricreati da zero.
function chartFor(library: EChartsLike, container: HTMLElement): EChartsInstance {
  return library.getInstanceByDom(container) ?? library.init(container, null, { renderer: "svg" });
}

// ---------------------------------------------------------------------------
// Le forme che le pagine passano ai grafici
// ---------------------------------------------------------------------------

// Un punto della serie storica. value e' null quando l'anno non ha un dato: il grafico
// lascia il buco invece di unire due anni lontani con una retta.
export interface TimeLinePoint {
  readonly year: number;
  readonly value: number | null;
  readonly flag?: string | null | undefined;
  readonly projected?: boolean | undefined;
}

export interface TimeLineOptions {
  readonly formatValue: (value: number) => string;
  readonly ariaTitle: string;
  readonly onSelectYear?: ((year: number) => void) | null | undefined;
  readonly shortFormat?: ((value: number) => string) | undefined;
  readonly zeroBased?: boolean | undefined;
  readonly dark?: boolean | undefined;
  readonly money?: boolean | undefined;
  readonly share?: boolean | undefined;
  readonly breakLabel?: string | undefined;
}

// Quello che serve a compareSummary: le tre informazioni che cambiano il testo.
export interface CompareSummaryOptions {
  readonly formatValue: (value: number) => string;
  readonly money: boolean;
  readonly share: boolean;
}

// Il ritratto della serie disegnata, riletto dai gestori di evento legati una volta sola:
// senza, un tocco userebbe i dati del primo render invece di quelli a schermo.
interface TimeLineBinding {
  readonly years: readonly number[];
  readonly selectedYear: number | null;
  readonly onSelectYear: ((year: number) => void) | null;
  readonly points: readonly TimeLinePoint[];
  readonly formatValue: (value: number) => string;
  readonly money: boolean;
  readonly share: boolean;
  readonly dark: boolean;
}

export interface TimeLineState {
  binding: TimeLineBinding;
  signature: string | null;
  dragging: boolean;
  renderCompare: () => void;
}

export interface StackState {
  readonly items: readonly StackItem[];
  readonly onSelectKey: (key: string) => void;
  readonly narrow: boolean;
  readonly remount: () => void;
}

export interface CategoryBarsState {
  readonly items: readonly CategoryBarItem[];
  readonly onSelectKey: (key: string) => void;
  readonly narrow: boolean;
  readonly remount: () => void;
}

// Lo stato per nodo del DOM (chiave: il contenitore, valore che muore con lui) vive nel
// contesto (ctx.chartTimeLines, ctx.chartStacks, ctx.chartCategoryBars): sostituisce le
// proprieta' _timeline/_stack/_bars appiccicate ai nodi, che nessun tipo copriva.

// Number.isFinite non restringe il tipo: qui lo fa, con la stessa risposta (null e NaN
// sono entrambi "non disegnabile").
function isFiniteValue(value: number | null | undefined): value is number {
  return value !== null && value !== undefined && Number.isFinite(value);
}

// Chiamata a ogni render, non solo al primo: se il punto selezionato è già visibile
// (per esempio dopo un tocco su un punto già a schermo) non tocchiamo lo scroll, altrimenti
// la vista scatterebbe sotto il dito dell'utente a ogni interazione.
export function scrollChartToLatest(container: HTMLElement | null): void {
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

// Primo passo della migrazione dei grafici a ECharts (vendorizzato in /vendor/echarts.min.js,
// niente npm né build: un solo file statico). Le schede-missione usano la libreria; gli altri
// grafici seguiranno. L'istanza vive sul contenitore e si aggiorna con setOption; la selezione
// dell'anno passa da onSelectYear, così lo stato resta l'unica fonte di verità come per l'SVG.
// Confronto fra due anni: si trascina da un punto all'altro del grafico e sotto compare
// la differenza. Per gli importi in euro aggiungiamo anche il confronto a parità di potere
// d'acquisto, perché fra il 2003 e oggi metà della crescita nominale è inflazione.
function compareSummary(
  ctx: AppContext,
  points: readonly TimeLinePoint[],
  fromIndex: number,
  toIndex: number,
  { formatValue, money, share }: CompareSummaryOptions
): string | null {
  const [start, end] = fromIndex <= toIndex ? [points[fromIndex], points[toIndex]] : [points[toIndex], points[fromIndex]];
  if (!start || !end || !isFiniteValue(start.value) || !isFiniteValue(end.value)) return null;
  const delta = end.value - start.value;
  const sign = delta > 0 ? "+" : "";
  // Su una serie di quote la differenza si misura in punti percentuali, non in percentuale:
  // dal 12,3% al 13,0% sono 0,7 punti, non "+5,7%", che sarebbe la variazione della quota.
  const projectedNote = points.slice(Math.min(fromIndex, toIndex), Math.max(fromIndex, toIndex) + 1).some(item => item.projected)
    ? `<small>${t`Nell’intervallo scelto ci sono anni di previsione, non solo dati osservati.`}</small>`
    : "";
  if (share) {
    return (
      `<b>${start.year} → ${end.year}</b><span>${escapeHtml(t`${sign}${decimalFormatter.format(delta)} punti`)}</span>` +
      `<small>${t`La quota passa da ${escapeHtml(formatValue(start.value))} a ${escapeHtml(formatValue(end.value))}. Essendo un rapporto, non cambia con la rivalutazione per l’inflazione.`}</small>` +
      projectedNote
    );
  }
  // Su una serie di saldi negativi (il fabbisogno) una percentuale col segno mentirebbe:
  // un disavanzo che raddoppia è "+100%" di disavanzo, non un calo. Quando i due valori
  // hanno segno diverso la percentuale non significa niente e non la mostriamo.
  const bothPositive = start.value > 0 && end.value > 0;
  const bothNegative = start.value < 0 && end.value < 0;
  const percent = bothPositive ? changePercent(end.value, start.value) : bothNegative ? changePercent(Math.abs(end.value), Math.abs(start.value)) : null;
  const lines: string[] = [
    `<b>${start.year} → ${end.year}</b><span>${escapeHtml(`${sign}${formatValue(delta)}`)}</span>${percent === null ? "" : `<span>${escapeHtml(formatPercent(percent))}</span>`}`
  ];
  if (bothNegative) lines.push(`<small>${t`La percentuale misura quanto è cresciuto o calato il saldo negativo, non un guadagno.`}</small>`);
  if (percent === null) lines.push(`<small>${t`Il valore cambia segno tra i due anni: una variazione percentuale qui non direbbe nulla.`}</small>`);
  if (projectedNote) lines.push(projectedNote);
  if (money) {
    if (ctx.state.valueMode === "real") {
      lines.push(`<small>${t`Valori già rivalutati a euro ${ctx.state.inflationBaseYear}: la differenza è al netto dell’inflazione.`}</small>`);
    } else {
      const startFactor = realFactor(ctx, start.year);
      const endFactor = realFactor(ctx, end.year);
      if (startFactor && endFactor) {
        const realStart = start.value * startFactor;
        const realEnd = end.value * endFactor;
        const realDelta = realEnd - realStart;
        const realSign = realDelta > 0 ? "+" : "";
        // Stessa regola di sopra: su valori negativi la percentuale si legge sulla grandezza.
        const realPercent = bothPositive ? changePercent(realEnd, realStart) : bothNegative ? changePercent(Math.abs(realEnd), Math.abs(realStart)) : null;
        lines.push(
          `<small>${t`In euro di oggi il ${start.year} vale ${escapeHtml(formatValue(realStart))}: al netto dell’inflazione la differenza è ${escapeHtml(`${realSign}${formatValue(realDelta)}`)}${realPercent === null ? "" : ` (${escapeHtml(formatPercent(realPercent))})`}.`}</small>`
        );
      } else {
        lines.push(`<small>${t`L’indice ISTAT non copre uno dei due anni: qui il confronto resta in euro come pubblicati.`}</small>`);
      }
    }
  }
  return lines.join("");
}

// La palette del grafico: su fondi scuri (pannello storico, scheda interessi) si inverte.
interface TimeLinePalette {
  readonly line: string;
  readonly area: string;
  readonly axis: string;
  readonly axisLine: string;
  readonly grid: string;
  readonly selected: EChartsItemStyle;
}

// Il pannello del confronto vive accanto al grafico: così ogni serie del sito lo eredita
// senza che ciascuna pagina debba aggiungerlo al proprio markup.
function createComparePanel(ctx: AppContext, container: HTMLElement): HTMLElement {
  const panel = document.createElement("div");
  panel.className = "timeline-compare";
  panel.hidden = true;
  container.insertAdjacentElement("afterend", panel);
  panel.addEventListener("click", event => {
    if (!mustBe(event.target, Element, "bersaglio del click sul pannello di confronto").closest("[data-compare-clear]")) return;
    ctx.chartCompare.delete(container);
    ctx.chartTimeLines.get(container)?.renderCompare();
  });
  return panel;
}

export function renderEchartsTimeLine(
  ctx: AppContext,
  container: HTMLElement | null,
  points: readonly TimeLinePoint[],
  selectedYear: number | null,
  options: TimeLineOptions
): void {
  const {
    formatValue,
    ariaTitle,
    onSelectYear = null,
    shortFormat = formatValue,
    zeroBased = true,
    dark = false,
    money = false,
    share = false,
    breakLabel = t`interruzione di serie`
  } = options;
  const library = echartsLibrary();
  if (!library || !container) return;
  // Su fondi scuri (pannello storico, scheda interessi) la palette si inverte:
  // linea lime, testi bianchi attenuati, punto selezionato bianco.
  const palette: TimeLinePalette = dark
    ? {
        line: THEME.lime,
        area: THEME.limeArea,
        axis: THEME.onDarkAxis,
        axisLine: THEME.onDarkAxisLine,
        grid: THEME.onDarkGrid,
        selected: { color: THEME.white, borderColor: THEME.italyRed, borderWidth: 2 }
      }
    : {
        line: THEME.green,
        area: THEME.greenArea,
        axis: THEME.axisText,
        axisLine: THEME.hairline,
        grid: THEME.grid,
        selected: { color: THEME.italyRed, borderColor: THEME.white, borderWidth: 2 }
      };
  const chart = chartFor(library, container);
  const years = points.map(item => item.year);
  // Interruzioni di serie (cambi di definizione, inizio delle previsioni): una linea
  // verticale tratteggiata, come nella versione SVG fatta a mano.
  const breakLines: readonly EChartsMarkLineItem[] = points.flatMap((item, index) => (item.flag ? [{ xAxis: index, label: { show: false } }] : []));
  // Gli anni previsti (non osservati) hanno una fascia di sfondo dedicata e ogni
  // punto lo dichiara nel tooltip: un dato stimato non deve sembrare un dato rilevato.
  const firstProjected = points.findIndex(item => item.projected);
  // Cambiando misura o scena la serie non è più la stessa: un confronto ereditato
  // punterebbe ad anni che non ci sono più.
  const signature = years.join(",");
  const binding: TimeLineBinding = { years, selectedYear, onSelectYear, points, formatValue, money, share, dark };
  const existing = ctx.chartTimeLines.get(container);
  const chartState: TimeLineState = existing ?? { binding, signature: null, dragging: false, renderCompare: () => undefined };
  if (!existing) ctx.chartTimeLines.set(container, chartState);
  if (chartState.signature !== signature) {
    chartState.signature = signature;
    ctx.chartCompare.delete(container);
  }
  chartState.binding = binding;
  container.setAttribute("aria-label", ariaTitle);
  const markAreas = (): EChartsMarkArea | undefined => {
    const ranges: (readonly [EChartsMarkAreaBound, EChartsMarkAreaBound])[] = [];
    if (firstProjected >= 0)
      ranges.push([{ name: t`Previsione`, xAxis: Math.max(firstProjected - 1, 0), itemStyle: { color: THEME.forecastBand } }, { xAxis: points.length - 1 }]);
    const compare = ctx.chartCompare.get(container);
    if (compare)
      ranges.push([
        { xAxis: Math.min(compare.from, compare.to), itemStyle: { color: dark ? THEME.compareBandDark : THEME.compareBand } },
        { xAxis: Math.max(compare.from, compare.to) }
      ]);
    return ranges.length
      ? {
          silent: true,
          label: { show: true, position: "insideTop", color: dark ? THEME.onDarkLabel : THEME.forecastLabel, fontSize: 11, fontWeight: 700 },
          data: ranges
        }
      : undefined;
  };
  chart.setOption({
    animation: false,
    grid: { left: 10, right: 16, top: 26, bottom: 6, containLabel: true },
    tooltip: {
      trigger: "axis",
      triggerOn: "mousemove|click",
      axisPointer: { type: "line", lineStyle: { color: THEME.italyRed, width: 1 } },
      formatter: (params: readonly EChartsAxisTooltipParams[]): string => {
        // Se la libreria chiama il formatter senza nessun punto sotto il puntatore non
        // c'è niente da dire: il tooltip resta chiuso invece di fermare la pagina.
        const head = params[0];
        if (!head) return "";
        const point = points[head.dataIndex];
        if (!point || !isFiniteValue(point.value)) return t`${head.axisValue}: dato non disponibile`;
        return `${head.axisValue}: ${formatValue(point.value)}${point.projected ? `<br>${t`previsione, non dato osservato`}` : ""}${point.flag ? `<br>${breakLabel}` : ""}`;
      },
      backgroundColor: THEME.greenDark,
      borderWidth: 0,
      textStyle: { color: THEME.white, fontSize: 12 }
    },
    xAxis: {
      type: "category",
      data: years,
      boundaryGap: false,
      axisLine: { lineStyle: { color: palette.axisLine } },
      axisTick: { show: false },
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
    series: [
      {
        type: "line",
        symbol: "circle",
        data: points.map(item => ({
          value: isFiniteValue(item.value) ? item.value : null,
          symbolSize: item.year === selectedYear ? 11 : 6,
          itemStyle: item.year === selectedYear ? palette.selected : { color: item.projected ? THEME.orange : palette.line }
        })),
        lineStyle: { color: palette.line, width: 2.5 },
        areaStyle: zeroBased ? { color: palette.area } : undefined,
        markLine: breakLines.length
          ? {
              silent: true,
              symbol: "none",
              lineStyle: { color: THEME.orange, type: "dashed", width: 1.5, opacity: 0.6 },
              data: breakLines
            }
          : undefined,
        markArea: markAreas()
      }
    ]
  });
  const sibling = container.nextElementSibling;
  const panel = sibling?.classList.contains("timeline-compare") ? mustBe(sibling, HTMLElement, "pannello di confronto") : createComparePanel(ctx, container);
  if (dark) panel.classList.add("dark");
  chartState.renderCompare = () => {
    const meta = chartState.binding;
    const compare = ctx.chartCompare.get(container);
    const summary = compare ? compareSummary(ctx, meta.points, compare.from, compare.to, meta) : null;
    panel.hidden = !summary;
    if (summary) panel.innerHTML = `<div>${summary}</div><button type="button" data-compare-clear aria-label="${t`Azzera il confronto`}">×</button>`;
    chart.setOption({ series: [{ markArea: markAreas() }] });
  };
  chartState.renderCompare();
  if (!container.dataset["timelineBound"]) {
    container.dataset["timelineBound"] = "1";
    // Trascinando da un punto all'altro si confrontano due anni; mentre il dito o il mouse
    // sono giù la selezione dell'anno resta ferma, altrimenti il grafico farebbe due cose
    // insieme e l'anno finirebbe sempre sull'estremo del trascinamento.
    let dragOrigin: number | null = null;
    const indexAt = (event: PointerEvent): number | null => {
      const box = container.getBoundingClientRect();
      const point = chart.convertFromPixel({ seriesIndex: 0 }, [event.clientX - box.left, event.clientY - box.top]);
      const total = ctx.chartTimeLines.get(container)?.binding.years.length ?? 0;
      if (!point || !total) return null;
      // Fuori dall'area disegnata la conversione può non dare una coordinata: in quel caso
      // il trascinamento non parte, invece di fissare il confronto su un anno a caso.
      const x = point[0];
      if (x === undefined || !Number.isFinite(x)) return null;
      return Math.max(0, Math.min(total - 1, Math.round(x)));
    };
    container.addEventListener("pointerdown", event => {
      // Solo il tasto principale trascina: gli altri (destro, centrale) restano al browser.
      if (event.button > 0) return;
      dragOrigin = indexAt(event);
      chartState.dragging = false;
      // Con la cattura del puntatore il trascinamento sopravvive anche se il dito esce dal
      // grafico o se la libreria ridisegna l'SVG sotto di lui: senza, un pointerleave a
      // metà corsa interromperebbe il confronto a un anno a caso.
      try {
        container.setPointerCapture(event.pointerId);
      } catch {
        /* niente cattura: si continua con gli eventi normali */
      }
    });
    container.addEventListener("pointermove", event => {
      if (dragOrigin === null) return;
      const index = indexAt(event);
      if (index === null || index === dragOrigin) return;
      chartState.dragging = true;
      ctx.chartCompare.set(container, { from: dragOrigin, to: index });
      chartState.renderCompare();
    });
    const endDrag = (event: PointerEvent): void => {
      // Una pressione senza trascinamento è un tocco: azzera il confronto e lascia che
      // sia la selezione dell'anno a rispondere.
      if (dragOrigin !== null && !chartState.dragging && ctx.chartCompare.has(container)) {
        ctx.chartCompare.delete(container);
        chartState.renderCompare();
      }
      dragOrigin = null;
      chartState.dragging = false;
      // Simmetrico alla cattura qui sopra: dove il browser non offre l'API la chiamata
      // fallisce e non c'è nessuna cattura da rilasciare.
      try {
        if (container.hasPointerCapture(event.pointerId)) container.releasePointerCapture(event.pointerId);
      } catch {
        /* niente cattura da rilasciare */
      }
    };
    container.addEventListener("pointerup", endDrag);
    container.addEventListener("pointercancel", endDrag);
    // updateAxisPointer copre sia il tocco singolo sia il passaggio sul grafico:
    // sostituisce il vecchio scrub manuale. Il confronto con selectedYear evita re-render a vuoto.
    chart.on("updateAxisPointer", event => {
      const meta = chartState.binding;
      const axisInfo = event.axesInfo?.[0];
      if (!meta.onSelectYear || !axisInfo || chartState.dragging) return;
      const year = meta.years[axisInfo.value];
      if (year != null && year !== meta.selectedYear) meta.onSelectYear(year);
    });
    // Da tastiera: frecce per muoversi di anno in anno, Home/End per gli estremi.
    // Con l'SVG fatto a mano ogni punto era tabbabile; qui il grafico è un unico stop.
    if (onSelectYear) {
      container.tabIndex = 0;
      container.setAttribute("role", "slider");
      container.addEventListener("keydown", event => {
        const meta = chartState.binding;
        const select = meta.onSelectYear;
        if (!select) return;
        const index = meta.selectedYear === null ? -1 : meta.years.indexOf(meta.selectedYear);
        // Con Maiusc le frecce allargano il confronto invece di spostare l'anno: è
        // l'equivalente da tastiera del trascinamento fra due punti. Esc lo azzera.
        const compare = ctx.chartCompare.get(container);
        if (event.key === "Escape" && compare) {
          event.preventDefault();
          ctx.chartCompare.delete(container);
          chartState.renderCompare();
          return;
        }
        if (event.shiftKey && ["ArrowLeft", "ArrowRight"].includes(event.key)) {
          event.preventDefault();
          const from = compare?.from ?? index;
          const current = compare?.to ?? index;
          const to = event.key === "ArrowLeft" ? Math.max(0, current - 1) : Math.min(meta.years.length - 1, current + 1);
          if (to === from && !compare) return;
          ctx.chartCompare.set(container, { from, to });
          chartState.renderCompare();
          return;
        }
        let next: number | null = null;
        if (event.key === "ArrowLeft" || event.key === "ArrowDown") next = Math.max(0, index - 1);
        else if (event.key === "ArrowRight" || event.key === "ArrowUp") next = Math.min(meta.years.length - 1, index + 1);
        else if (event.key === "Home") next = 0;
        else if (event.key === "End") next = meta.years.length - 1;
        // Con una serie vuota il contenitore resta focalizzabile (role="slider" qui sopra)
        // ma non c'è nessun anno da scegliere: la freccia non fa nulla e resta al browser.
        const nextYear = next === null ? undefined : meta.years[next];
        if (nextYear === undefined || nextYear === meta.selectedYear) return;
        event.preventDefault();
        select(nextYear);
      });
    }
    new ResizeObserver(() => {
      chart.resize();
    }).observe(container);
  }
  const currentPoint = points.find(item => item.year === selectedYear);
  // Senza un anno selezionato lo screen reader non deve annunciare "null": si dice che il
  // dato manca, come ovunque nel portale.
  container.setAttribute(
    "aria-valuetext",
    selectedYear === null
      ? t`dato non disponibile`
      : `${selectedYear}: ${currentPoint && isFiniteValue(currentPoint.value) ? formatValue(currentPoint.value) : t`dato non disponibile`}`
  );
  // Con role="slider" lo screen reader annuncia una posizione: senza aria-valuenow e senza gli
  // estremi resta un cursore che non dice su quale anno si trova ne' quanti anni ha davanti.
  const firstYear = years[0];
  const lastYear = years.at(-1);
  if (onSelectYear && firstYear !== undefined && lastYear !== undefined && isFiniteValue(selectedYear)) {
    container.setAttribute("aria-orientation", "horizontal");
    container.setAttribute("aria-valuemin", String(firstYear));
    container.setAttribute("aria-valuemax", String(lastYear));
    container.setAttribute("aria-valuenow", String(selectedYear));
  }
}

// Stage dei playground basato su ECharts: il markup resta stabile tra i render della stessa
// scena, così il factory riusa il contenitore e l'istanza si aggiorna con setOption.
export function echartsStage(ariaLabel: string): string {
  return `<p class="analysis-play-hint"><span aria-hidden="true">↔</span> ${t`Tocca un anno per sceglierlo · trascina da un anno all’altro per confrontarli`}</p><div class="stage-echart analysis-echart" role="img" aria-label="${escapeHtml(ariaLabel)}"></div>`;
}

export function mountStageTimeLine(
  ctx: AppContext,
  stage: HTMLElement,
  points: readonly TimeLinePoint[],
  selectedYear: number | null,
  options: TimeLineOptions
): void {
  const container = stage.querySelector(".stage-echart");
  renderEchartsTimeLine(ctx, container === null ? null : mustBe(container, HTMLElement, ".stage-echart"), points, selectedYear, options);
}

// Barra unica a tasselli in ECharts (imposte, blocchi di spesa, costi sanità): ogni
// tassello è cliccabile con tooltip; la legenda sotto resta in HTML e continua a passare
// dal click del factory (data-stage-key), così tutte le voci hanno un bersaglio comodo.
const STACK_COLORS = [THEME.green, THEME.greenMid, THEME.blue] as const;

// Una voce della barra a tasselli e delle barre orizzontali: short è il nome corto per il
// grafico, label la spiegazione per esteso nel riquadro sotto.
export interface StackItem {
  readonly key: string;
  readonly label: string;
  readonly short?: string | undefined;
  readonly value: number;
}

export interface CategoryBarItem {
  readonly key: string;
  readonly label: string;
  readonly short?: string | undefined;
  readonly value: number;
}

export function stackedBarStage(items: readonly StackItem[], total: number, selected: string | undefined, key = "focus"): string {
  return `<div class="stack-board"><div class="stack-total"><b>${escapeHtml(formatCompactMoney(total))}</b><span>${t`tocca un colore per aprirlo`}</span></div><div class="stage-echart stack-echart" role="img" aria-label="${t`Composizione per voce`}"></div><div class="stack-legend">${items.map(item => `<button type="button" class="${item.key === selected ? "selected" : ""}" data-stage-key="${key}" data-stage-value="${escapeHtml(item.key)}">${escapeLabel(item.short ?? item.label)}</button>`).join("")}</div></div>`;
}

export function mountStackedBar(
  ctx: AppContext,
  stage: HTMLElement,
  items: readonly StackItem[],
  selectedKey: string | undefined,
  onSelectKey: (key: string) => void
): void {
  const node = stage.querySelector(".stack-echart");
  const library = echartsLibrary();
  if (!library || node === null) return;
  const container = mustBe(node, HTMLElement, ".stack-echart");
  const chart = chartFor(library, container);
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
      trigger: "item",
      confine: true,
      formatter: (params: EChartsItemTooltipParams): string => {
        // Tassello chiesto ma non presente: nessun tooltip, non un tooltip inventato.
        const item = items[params.seriesIndex];
        if (!item) return "";
        return `${escapeLabel(item.short ?? item.label)}: ${formatCompactMoney(item.value)} · ${decimalFormatter.format((item.value / total) * 100)}%`;
      },
      backgroundColor: THEME.greenDark,
      borderWidth: 0,
      textStyle: { color: THEME.white, fontSize: 12 }
    },
    series: items.map((item, index) => {
      const share = item.value / total;
      return {
        name: item.short ?? item.label,
        type: "bar",
        stack: "totale",
        barWidth: 72,
        cursor: "pointer",
        data: [item.value],
        itemStyle: {
          // L'indice è già ridotto con il modulo su una tupla non vuota, quindi il colore c'è
          // sempre: il ?? serve solo perché il tipo dell'accesso a indice non lo sa.
          color: STACK_COLORS[index % STACK_COLORS.length] ?? THEME.green,
          borderColor: item.key === selectedKey ? THEME.white : THEME.onDarkBorder,
          borderWidth: item.key === selectedKey ? 3 : 1,
          borderRadius: items.length === 1 ? 18 : index === 0 ? [18, 0, 0, 18] : index === items.length - 1 ? [0, 18, 18, 0] : 0
        },
        label: {
          show: !narrow && share >= 0.16,
          color: index % STACK_COLORS.length === 2 ? THEME.ink : THEME.white,
          fontSize: 11,
          fontWeight: 700,
          overflow: "truncate",
          width: 150,
          formatter: () => item.short ?? item.label
        }
      };
    })
  });
  ctx.chartStacks.set(container, {
    items,
    onSelectKey,
    narrow,
    remount: () => {
      mountStackedBar(ctx, stage, items, selectedKey, onSelectKey);
    }
  });
  if (!container.dataset["stackBound"]) {
    container.dataset["stackBound"] = "1";
    chart.on("click", params => {
      // Il grafico può sopravvivere allo stato (contenitore rimosso e rimesso): senza stato
      // il click non fa nulla, invece di far cadere la pagina.
      const meta = ctx.chartStacks.get(container);
      if (!meta) return;
      const item = meta.items[params.seriesIndex];
      if (item) meta.onSelectKey(item.key);
    });
    new ResizeObserver(() => {
      // Stessa guardia dei grafici a barre: l'ultima osservazione di un contenitore
      // rimosso dal DOM non deve rimontare la scena vecchia su quella nuova.
      if (!container.isConnected) return;
      chart.resize();
      const isNarrow = container.clientWidth > 0 && container.clientWidth < 560;
      const meta = ctx.chartStacks.get(container);
      if (isNarrow !== meta?.narrow) meta?.remount();
    }).observe(container);
  }
}

// Barre orizzontali ECharts per la scomposizione in categorie (finanziamento pensioni,
// strumenti/detentori/durate del debito). Il tocco su una barra o sulla sua etichetta
// apre la spiegazione nel riquadro sotto il grafico.
export function categoryBarStage(items: readonly CategoryBarItem[], selected: CategoryBarItem, ariaLabel: string, key = "slice"): string {
  const total = items.reduce((sum, item) => sum + item.value, 0) || 1;
  // Il grafico ECharts e' un'immagine sola: senza questi pulsanti la scelta di una voce
  // passerebbe solo dal click, e su schermo stretto la barra mostra la sola percentuale.
  const legend = items
    .map(
      item =>
        `<button type="button" data-stage-key="${escapeHtml(key)}" data-stage-value="${escapeHtml(item.key)}" aria-pressed="${item.key === selected.key}"><b>${escapeHtml(item.short)}</b><span>${escapeHtml(formatCompactMoney(item.value))} · ${escapeHtml(decimalFormatter.format((item.value / total) * 100))}%</span></button>`
    )
    .join("");
  return `<div class="stage-echart analysis-echart stage-echart-bars" role="img" aria-label="${escapeHtml(ariaLabel)}. ${escapeHtml(t`Ogni voce è anche un pulsante qui sotto, con importo e quota.`)}" style="height:${items.length * 52 + 30}px"></div><div class="bar-list-legend">${legend}</div><div class="bar-list-detail"><b>${escapeHtml(selected.short)} · ${escapeHtml(formatCompactMoney(selected.value))}</b><p>${escapeHtml(selected.label)}</p></div>`;
}

export function mountCategoryBars(
  ctx: AppContext,
  stage: HTMLElement,
  items: readonly CategoryBarItem[],
  selectedKey: string | undefined,
  onSelectKey: (key: string) => void
): void {
  const node = stage.querySelector(".stage-echart");
  const library = echartsLibrary();
  if (!library || node === null) return;
  const container = mustBe(node, HTMLElement, ".stage-echart");
  const chart = chartFor(library, container);
  const total = items.reduce((sum, item) => sum + item.value, 0) || 1;
  // Su contenitori stretti "1063,2 mld € · 34,3%" non sta né dentro né fuori dalla barra:
  // resta solo la percentuale, l'importo completo è nel riquadro di spiegazione e nei numeri sotto.
  const narrow = container.clientWidth > 0 && container.clientWidth < 520;
  chart.setOption({
    animation: false,
    grid: { left: 8, right: 12, top: 6, bottom: 6, containLabel: true },
    xAxis: { type: "value", show: false, max: total },
    yAxis: {
      type: "category",
      inverse: true,
      triggerEvent: true,
      data: items.map(item => item.short ?? item.label),
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: THEME.ink, fontWeight: 700, fontSize: 12 }
    },
    tooltip: { show: false },
    series: [
      {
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
          show: true,
          fontWeight: 700,
          fontSize: 11,
          formatter: (params: EChartsLabelParams): string => {
            // Barra senza voce corrispondente: resta senza etichetta, meglio muta che finta.
            const item = items[params.dataIndex];
            if (!item) return "";
            const share = `${decimalFormatter.format((item.value / total) * 100)}%`;
            return narrow ? share : `${formatCompactMoney(item.value)} · ${share}`;
          }
        }
      },
      {
        // Zona di tocco invisibile larga quanto tutta la riga: una barra dell'1,8%
        // sarebbe altrimenti quasi impossibile da centrare col dito.
        type: "bar",
        barWidth: 24,
        barGap: "-100%",
        z: 10,
        cursor: "pointer",
        itemStyle: { color: "transparent" },
        label: { show: false },
        data: items.map(() => total)
      }
    ]
  });
  ctx.chartCategoryBars.set(container, {
    items,
    onSelectKey,
    narrow,
    remount: () => {
      mountCategoryBars(ctx, stage, items, selectedKey, onSelectKey);
    }
  });
  if (!container.dataset["barsBound"]) {
    container.dataset["barsBound"] = "1";
    chart.on("click", params => {
      // Stessa guardia della barra a tasselli: senza stato il click non fa nulla.
      const meta = ctx.chartCategoryBars.get(container);
      if (!meta) return;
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
      const meta = ctx.chartCategoryBars.get(container);
      if (isNarrow !== meta?.narrow) meta?.remount();
    }).observe(container);
  }
}
