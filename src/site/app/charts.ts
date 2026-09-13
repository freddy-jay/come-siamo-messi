// Tutti i grafici del sito, in Apache ECharts: la serie storica con selezione dell'anno e
// confronto fra due anni trascinando, la barra a tasselli e le barre orizzontali per le
// scomposizioni. I moduli delle pagine descrivono i dati, il disegno sta qui.

import type { AppContext } from "../context.ts";
import type { SceneAmounts } from "../types.ts";
import { mustBe } from "../errors.ts";
import { changePercent, decimalFormatter, escapeHtml, escapeLabel, formatCompactMoney, formatPercent } from "./format.ts";
import { siteTheme } from "../theme.ts";
import { t } from "./i18n.ts";
import { inflationCoverageNote, realFactor, samePriceBasis } from "./inflation.ts";
import { echartsLibrary } from "../echarts.ts";
import { createYearControls, mountYearControls } from "./chart-controls.ts";
import { readChartCompare, writeChartCompare } from "./chart-state.ts";
import type {
  EChartsAxisTooltipParams,
  EChartsInstance,
  EChartsItemStyle,
  EChartsItemTooltipParams,
  EChartsLabelParams,
  EChartsLike,
  EChartsMarkArea,
  EChartsMarkAreaBound,
  EChartsMarkLineItem
} from "../echarts.ts";

// La descrizione della libreria sta tutta in src/site/echarts.ts. Qui resta solo il passaggio
// per app/playground.ts, che chiede la libreria da questo modulo.
export { echartsLibrary };

// L'istanza vive sul contenitore: se c'è già si aggiorna con setOption, così i grafici
// sopravvivono ai render della pagina invece di essere ricreati da zero.
function chartFor(library: EChartsLike, container: HTMLElement): EChartsInstance {
  return library.getInstanceByDom(container) ?? library.init(container, null, { renderer: "svg" });
}

// ---------------------------------------------------------------------------
// Le forme che le pagine passano ai grafici
// ---------------------------------------------------------------------------

// Un punto della serie storica. value è null quando l'anno non ha un dato: il grafico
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
  key: string;
  readonly controls: HTMLElement;
  binding: TimeLineBinding;
  signature: string | null;
  dragging: boolean;
  bound: boolean;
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
// proprietà _timeline/_stack/_bars appiccicate ai nodi, che nessun tipo copriva. Nel
// contesto sta anche il segnale "ascoltatori già legati": la presenza della voce nella
// mappa per le due barre, il campo bound per la serie storica, dove la voce nasce prima
// che gli ascoltatori esistano. Prima erano tre data-attribute sul nodo, cioè lo stesso
// stato in due posti che nulla teneva allineati.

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
  if (money && !samePriceBasis(ctx, start.year, end.year)) {
    return `<b>${start.year} → ${end.year}</b><small>${t`Un anno è nominale e l’altro rivalutato: non calcoliamo una differenza fra basi diverse. Scegli due anni coperti da ISTAT NIC oppure disattiva la rivalutazione.`}</small>`;
  }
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
    if (ctx.state.valueMode === "real" && realFactor(ctx, start.year) !== null) {
      lines.push(`<small>${t`Valori già rivalutati a euro ${ctx.state.inflationBaseYear}: la differenza è al netto dell’inflazione.`}</small>`);
    } else if (ctx.state.valueMode === "real") {
      lines.push(`<small>${t`L’indice ISTAT NIC non copre questi anni: la differenza è fra valori nominali.`}</small>`);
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
    const start = ctx.chartTimeLines.get(container)?.controls.querySelector("[data-compare-start]");
    if (start instanceof HTMLElement) start.focus();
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
  // Su fondi scuri (pannello storico, scheda interessi) la palette si inverte: la linea prende
  // il gradino chiaro del primario, i testi sono bianchi attenuati, il punto selezionato è
  // bianco con un anello del fondo, che lo stacca dalla linea.
  const palette: TimeLinePalette = dark
    ? {
        line: siteTheme().onDarkAccent,
        area: siteTheme().onDarkAccentArea,
        axis: siteTheme().onDarkAxis,
        axisLine: siteTheme().onDarkAxisLine,
        grid: siteTheme().onDarkGrid,
        selected: { color: siteTheme().selectedInverse, borderColor: siteTheme().surfaceDark, borderWidth: 2 }
      }
    : {
        line: siteTheme().primary,
        area: siteTheme().primaryArea,
        axis: siteTheme().axisText,
        axisLine: siteTheme().axisLine,
        grid: siteTheme().grid,
        selected: { color: siteTheme().selected, borderColor: siteTheme().selectedRing, borderWidth: 2 }
      };
  const chart = chartFor(library, container);
  const years = points.map(item => item.year);
  const uncovered = (year: number): boolean => money && ctx.state.valueMode === "real" && realFactor(ctx, year) === null;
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
  const rootKey = container.id.length ? container.id : (container.parentElement?.id ?? "");
  const sceneKey = container.parentElement?.dataset["scene"];
  const key = container.parentElement?.dataset["chartStateKey"] ?? rootKey + (sceneKey ? `.${sceneKey}` : "");
  const chartState: TimeLineState = existing ?? {
    binding,
    key,
    controls: createYearControls(container),
    signature: null,
    dragging: false,
    bound: false,
    renderCompare: () => undefined
  };
  if (!existing) ctx.chartTimeLines.set(container, chartState);
  if (chartState.signature !== signature || chartState.key !== key) {
    chartState.key = key;
    chartState.signature = signature;
    ctx.chartCompare.delete(container);
    const restored = key ? readChartCompare(new URLSearchParams(location.search), key, years) : null;
    if (restored) ctx.chartCompare.set(container, restored);
  }
  chartState.binding = binding;
  container.setAttribute("aria-label", ariaTitle);
  const markAreas = (): EChartsMarkArea | undefined => {
    const ranges: (readonly [EChartsMarkAreaBound, EChartsMarkAreaBound])[] = [];
    if (firstProjected >= 0)
      ranges.push([
        { name: t`Previsione`, xAxis: Math.max(firstProjected - 1, 0), itemStyle: { color: siteTheme().forecastBand } },
        { xAxis: points.length - 1 }
      ]);
    const compare = ctx.chartCompare.get(container);
    if (compare)
      ranges.push([
        { xAxis: Math.min(compare.from, compare.to), itemStyle: { color: dark ? siteTheme().compareBandDark : siteTheme().compareBand } },
        { xAxis: Math.max(compare.from, compare.to) }
      ]);
    return ranges.length
      ? {
          silent: true,
          label: { show: true, position: "insideTop", color: dark ? siteTheme().onDarkLabel : siteTheme().forecastLabel, fontSize: 12, fontWeight: 700 },
          data: ranges
        }
      : undefined;
  };
  chart.setOption({
    animation: false,
    grid: { left: 12, right: 16, top: 24, bottom: 8, containLabel: true },
    tooltip: {
      trigger: "axis",
      triggerOn: "mousemove|click",
      axisPointer: { type: "line", lineStyle: { color: dark ? siteTheme().pointerInverse : siteTheme().pointer, width: 1 } },
      formatter: (params: readonly EChartsAxisTooltipParams[]): string => {
        // Se la libreria chiama il formatter senza nessun punto sotto il puntatore non
        // c'è niente da dire: il tooltip resta chiuso invece di fermare la pagina.
        const head = params[0];
        if (!head) return "";
        const point = points[head.dataIndex];
        if (!point || !isFiniteValue(point.value)) return t`${head.axisValue}: dato non disponibile`;
        return `${head.axisValue}: ${formatValue(point.value)}${uncovered(point.year) ? ` · ${t`nominale, indice ISTAT NIC non disponibile`}` : ""}${point.projected ? `<br>${t`previsione, non dato osservato`}` : ""}${point.flag ? `<br>${breakLabel}` : ""}`;
      },
      backgroundColor: siteTheme().card,
      borderColor: siteTheme().axisLine,
      borderWidth: 1,
      borderRadius: 4,
      padding: [8, 12],
      extraCssText: `box-shadow: ${siteTheme().elevationMedium};`,
      textStyle: { color: siteTheme().ink, fontSize: 12, fontFamily: siteTheme().fontSans }
    },
    xAxis: {
      type: "category",
      data: years,
      boundaryGap: false,
      axisLine: { lineStyle: { color: palette.axisLine } },
      axisTick: { show: false },
      axisLabel: { color: palette.axis, fontFamily: siteTheme().fontMono, fontSize: 12 }
    },
    yAxis: {
      type: "value",
      // Con serie lontane dallo zero (tassi, quote sul PIL) l'asse si adatta ai dati;
      // per gli importi di bilancio invece lo zero resta il riferimento.
      min: zeroBased ? 0 : undefined,
      scale: !zeroBased,
      axisLabel: { color: palette.axis, fontFamily: siteTheme().fontMono, fontSize: 12, formatter: (value: number): string => shortFormat(value) },
      splitLine: { lineStyle: { color: palette.grid } }
    },
    series: [
      {
        id: "timeline-covered",
        type: "line",
        symbol: "circle",
        data: points.map(item => ({
          value: isFiniteValue(item.value) && !uncovered(item.year) ? item.value : null,
          symbolSize: item.year === selectedYear ? 11 : 6,
          itemStyle: item.year === selectedYear ? palette.selected : { color: item.projected ? siteTheme().forecast : palette.line }
        })),
        lineStyle: { color: palette.line, width: 2.5 },
        areaStyle: zeroBased ? { color: palette.area } : undefined,
        markLine: breakLines.length
          ? {
              silent: true,
              symbol: "none",
              lineStyle: { color: siteTheme().forecast, type: "dashed", width: 1.5, opacity: 0.6 },
              data: breakLines
            }
          : undefined,
        markArea: markAreas()
      },
      {
        id: "timeline-uncovered",
        type: "line",
        connectNulls: false,
        symbol: "circle",
        data: points.map(item => ({
          value: uncovered(item.year) && isFiniteValue(item.value) ? item.value : null,
          symbolSize: item.year === selectedYear ? 11 : 6,
          itemStyle: item.year === selectedYear ? palette.selected : { color: palette.line }
        })),
        lineStyle: { color: palette.line, width: 2.5, type: "dashed" }
      }
    ]
  });
  const sibling = container.nextElementSibling;
  const panel = sibling?.classList.contains("timeline-compare") ? mustBe(sibling, HTMLElement, "pannello di confronto") : createComparePanel(ctx, container);
  if (dark) panel.classList.add("dark");
  const renderCompare = (updateChart: boolean): void => {
    const meta = chartState.binding;
    const compare = ctx.chartCompare.get(container);
    const summary = compare ? compareSummary(ctx, meta.points, compare.from, compare.to, meta) : null;
    panel.hidden = !summary;
    if (summary) panel.innerHTML = `<div>${summary}</div><button type="button" data-compare-clear aria-label="${t`Azzera il confronto`}">×</button>`;
    mountYearControls(chartState.controls, {
      years: meta.years,
      selected: meta.selectedYear,
      compare: compare ?? null,
      onSelect: meta.onSelectYear,
      onCompare: range => {
        if (range) ctx.chartCompare.set(container, range);
        else ctx.chartCompare.delete(container);
        chartState.renderCompare();
      }
    });
    if (chartState.key) {
      const url = new URL(location.href);
      writeChartCompare(url.searchParams, chartState.key, meta.years, compare ?? null);
      if (url.href !== location.href) history.replaceState(null, "", url);
    }
    if (updateChart) chart.setOption({ series: [{ markArea: markAreas() }] });
  };
  chartState.renderCompare = () => {
    renderCompare(true);
  };
  // The full option above already includes the comparison band. Drawing it twice
  // on every selected year needlessly repeats ECharts layout and SVG updates.
  renderCompare(false);
  if (!chartState.bound) {
    chartState.bound = true;
    // Trascinando da un punto all'altro si confrontano due anni; mentre il dito o il mouse
    // sono giù la selezione dell'anno resta ferma, altrimenti il grafico farebbe due cose
    // insieme e l'anno finirebbe sempre sull'estremo del trascinamento.
    let dragOrigin: number | null = null;
    const indexAt = (event: PointerEvent): number | null => {
      const box = container.getBoundingClientRect();
      const point = chart.convertFromPixel({ seriesIndex: 0 }, [event.clientX - box.left, event.clientY - box.top]);
      const total = ctx.chartTimeLines.get(container)?.binding.years.length ?? 0;
      if (!point || !total) return null;
      // Fuori dall'area disegnata la conversione dà NaN invece di una coordinata: in quel
      // caso il trascinamento non parte, invece di fissare il confronto su un anno a caso.
      const x = point[0];
      if (!Number.isFinite(x)) return null;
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
  const currentValueText =
    currentPoint && isFiniteValue(currentPoint.value)
      ? formatValue(currentPoint.value) + (uncovered(currentPoint.year) ? ` · ${t`nominale, indice ISTAT NIC non disponibile`}` : "")
      : t`dato non disponibile`;
  let coverage = container.parentElement?.querySelector(".timeline-price-coverage");
  if (!coverage) {
    coverage = document.createElement("p");
    coverage.className = "timeline-price-coverage";
    container.insertAdjacentElement("beforebegin", coverage);
  }
  coverage.textContent = money ? inflationCoverageNote(ctx, years) : "";
  if (coverage instanceof HTMLElement) coverage.hidden = !coverage.textContent;
  container.setAttribute("aria-valuetext", selectedYear === null ? t`dato non disponibile` : `${selectedYear}: ${currentValueText}`);
  // La stessa coppia anno e valore, scritta sopra la tela per chi la vede: su un telefono il
  // tooltip chiede di tenere il dito premuto, cioè è una risposta che spesso non arriva, e
  // l'anno scelto non deve vivere solo dentro il tooltip o nel menu. La riga nasce qui, come
  // fratello che precede la tela, così nessuna pagina deve prevederla nel markup: ogni serie
  // storica del sito la prende da questa funzione.
  valueLineFor(container).textContent = selectedYear === null ? t`dato non disponibile` : `${selectedYear} · ${currentValueText}`;
  // Con role="slider" lo screen reader annuncia una posizione: senza aria-valuenow e senza gli
  // estremi resta un cursore che non dice su quale anno si trova né quanti anni ha davanti.
  const firstYear = years[0];
  const lastYear = years.at(-1);
  if (onSelectYear && firstYear !== undefined && lastYear !== undefined && isFiniteValue(selectedYear)) {
    container.setAttribute("aria-orientation", "horizontal");
    container.setAttribute("aria-valuemin", String(firstYear));
    container.setAttribute("aria-valuemax", String(lastYear));
    container.setAttribute("aria-valuenow", String(selectedYear));
  }
}

// La riga «anno · valore» sopra una tela: si crea la prima volta e poi si riusa. Sta prima
// della tela e non dopo perché il lettore la incontra prima di toccare il grafico.
function valueLineFor(container: HTMLElement): HTMLElement {
  const previous = container.previousElementSibling;
  if (previous instanceof HTMLElement && previous.dataset["chartValue"] !== undefined) return previous;
  const line = document.createElement("p");
  line.className = "chart-value-line";
  line.dataset["chartValue"] = "";
  // aria-hidden: lo stesso testo è già in aria-valuetext sulla tela, e lo screen reader lo
  // sentirebbe due volte di fila.
  line.setAttribute("aria-hidden", "true");
  container.before(line);
  return line;
}

// Il grafico piccolo che sta dentro una scheda: le barre di una serie, l'ultima piena. Due
// usi, una sola implementazione. Nella riga del libro mastro (48px) è muto: gli anni e la
// variazione li scrive la riga in HTML, perché dentro la tela un'etichetta non entra. Nella
// scheda del carosello (72px) invece porta le etichette dei due estremi e il tooltip, così è
// un grafico che si interroga e non un fregio.
export interface MiniBar {
  readonly label: string;
  readonly value: number | null;
  // Che cosa scrivere sotto la barra quando è uno dei due estremi dell'asse. Serve dove il
  // nome vero è lungo (le classi di reddito del MEF): sull'asse va la versione corta, il
  // nome ufficiale resta nel tooltip, che è il posto dove il lettore lo cerca.
  readonly axisLabel?: string | undefined;
}

export interface MiniBarOptions {
  readonly ariaTitle: string;
  readonly formatValue: (value: number) => string;
  readonly axis?: boolean | undefined;
  // "bars" per una distribuzione (le classi di reddito, le voci di un anno): la lunghezza
  // della barra è la cifra, quindi l'asse parte da zero o la barra mente. "line" per una
  // serie storica: lì conta la forma, e con l'asse a zero un debito che cresce del 20% in
  // sette anni diventa un blocco piatto che sembra un fregio invece di un grafico. Una
  // linea non promette lo zero come lo promette una barra, quindi l'asse può adattarsi.
  readonly shape: "bars" | "line";
  // Quale barra è piena. Su una serie storica è l'ultima (l'anno più recente); su una
  // distribuzione l'ultima è la coda, e mettere in evidenza la coda direbbe il contrario
  // di quello che il grafico mostra.
  readonly highlight?: number | undefined;
}

export function renderEchartsSparkline(container: HTMLElement | null, bars: readonly MiniBar[], options: MiniBarOptions): void {
  const library = echartsLibrary();
  if (!library || !container || !bars.length) return;
  const existing = library.getInstanceByDom(container);
  const { ariaTitle, formatValue, axis = false, highlight, shape } = options;
  const chart = chartFor(library, container);
  container.setAttribute("aria-label", ariaTitle);
  const last = bars.length - 1;
  const filled = highlight ?? last;
  chart.setOption({
    animation: false,
    grid: { left: 0, right: 0, top: 2, bottom: axis ? 18 : 2 },
    tooltip: axis
      ? {
          trigger: "axis",
          axisPointer: { type: "line", lineStyle: { color: siteTheme().pointer, width: 1 } },
          formatter: (params: readonly EChartsAxisTooltipParams[]): string => {
            const head = params[0];
            if (!head) return "";
            const bar = bars[head.dataIndex];
            if (!bar) return "";
            return isFiniteValue(bar.value) ? `${bar.label}: ${formatValue(bar.value)}` : t`${bar.label}: dato non pubblicato`;
          },
          backgroundColor: siteTheme().card,
          borderColor: siteTheme().axisLine,
          borderWidth: 1,
          borderRadius: 4,
          padding: [8, 12],
          textStyle: { color: siteTheme().ink, fontSize: 12, fontFamily: siteTheme().fontSans }
        }
      : undefined,
    xAxis: {
      type: "category",
      data: bars.map(bar => bar.axisLabel ?? bar.label),
      show: axis,
      axisLine: { show: false },
      axisTick: { show: false },
      // Solo il primo e l'ultimo: in mezzo, a 326px, le etichette si accavallerebbero.
      axisLabel: {
        color: siteTheme().axisText,
        fontFamily: siteTheme().fontMono,
        fontSize: 12,
        interval: (index: number): boolean => index === 0 || index === last
      }
    },
    yAxis: {
      type: "value",
      min: shape === "bars" ? 0 : undefined,
      scale: shape === "line",
      show: true,
      axisLabel: { show: false },
      splitLine: { show: false }
    },
    series: [
      shape === "line"
        ? {
            type: "line",
            symbol: "circle",
            lineStyle: { color: siteTheme().primary, width: 2.5 },
            areaStyle: { color: siteTheme().primaryFill },
            data: bars.map((bar, index) => ({
              value: isFiniteValue(bar.value) ? bar.value : null,
              symbolSize: index === filled ? 9 : 0,
              itemStyle: { color: siteTheme().primary }
            }))
          }
        : {
            type: "bar",
            barCategoryGap: "22%",
            data: bars.map((bar, index) => ({
              value: isFiniteValue(bar.value) ? bar.value : null,
              itemStyle: { color: index === filled ? siteTheme().primary : siteTheme().primaryFill }
            }))
          }
    ]
  });
  if (!existing)
    new ResizeObserver(() => {
      chart.resize();
    }).observe(container);
}

// Stage dei playground basato su ECharts: il markup resta stabile tra i render della stessa
// scena, così il factory riusa il contenitore e l'istanza si aggiorna con setOption.
export function echartsStage(ariaLabel: string): string {
  return `<div class="stage-echart analysis-echart" role="img" aria-label="${escapeHtml(ariaLabel)}"></div><p class="analysis-play-hint"><span aria-hidden="true">↔</span> ${t`Tocca un anno per sceglierlo · trascina da un anno all’altro per confrontarli`}</p>`;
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
// I tre gradini della barra, letti al momento del disegno e non all'import: una costante di
// modulo resterebbe ferma al tema di allora. Sono tre e restano tre, perche' il testo che ci va
// sopra e' dichiarato gradino per gradino in --stack-1/2/3-text.
const STACK_STEPS = 3;
const stackColors = (): readonly string[] => [siteTheme().stack1, siteTheme().stack2, siteTheme().stack3];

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

// La legenda sotto la barra è fatta di righe, non di pillole: ogni riga porta il quadrato
// del colore del suo tassello, il nome, il valore e la quota, così una voce si legge senza
// aprirla e si lega al suo colore a colpo d'occhio. Il colore lo assegna il foglio di stile
// per posizione (nth-child sui tre gradini), la stessa regola con cui la barra sceglie il
// gradino: index % STACK_STEPS. Il nome può andare su due righe («Contributi di lavoratori e
// imprese» a 390px lo fa): la riga cresce e il valore resta ancorato a destra.
export interface StackStageOptions {
  // Il nome della selezione che il factory legge dal click (data-stage-key).
  readonly key?: string;
  // Il testo che descrive la barra a chi non la vede: role="img" nasconde l'SVG, e senza
  // una frase con tutte le voci due su tre non erano raggiungibili in nessun modo.
  readonly ariaLabel?: string;
  // Il totale in grande sopra la barra. Falso quando la risposta della scheda lo dice già:
  // due volte lo stesso numero a dieci centimetri di distanza.
  readonly showTotal?: boolean;
  // La spiegazione della voce scelta sotto la legenda, con il suo nome e il suo importo.
  readonly detail?: boolean;
}

export function stackedBarStage(items: readonly StackItem[], total: number, selected: string | undefined, options: StackStageOptions = {}): string {
  const { key = "focus", ariaLabel = t`Composizione per voce`, showTotal = true, detail = false } = options;
  const safeTotal = total || 1;
  const rows = items
    .map(
      item =>
        `<button type="button" class="${item.key === selected ? "selected" : ""}" data-stage-key="${escapeHtml(key)}" data-stage-value="${escapeHtml(item.key)}" aria-pressed="${item.key === selected}"><span class="legend-dot" aria-hidden="true"></span><span class="legend-name">${escapeLabel(item.short ?? item.label)}</span><span class="legend-value">${escapeHtml(formatCompactMoney(item.value))}</span><span class="legend-share">${escapeHtml(decimalFormatter.format((item.value / safeTotal) * 100))}%</span></button>`
    )
    .join("");
  const chosen = items.find(item => item.key === selected);
  const totalMarkup = showTotal
    ? `<div class="stack-total"><b>${escapeHtml(formatCompactMoney(total))}</b><span>${t`tocca una voce per aprirla`}</span></div>`
    : "";
  const detailMarkup =
    detail && chosen
      ? `<div class="bar-list-detail"><b>${escapeLabel(chosen.short ?? chosen.label)} · ${escapeHtml(formatCompactMoney(chosen.value))}</b><p>${escapeLabel(chosen.label)}</p></div>`
      : "";
  return `<div class="stack-board">${totalMarkup}<div class="stage-echart stack-echart" role="img" aria-label="${escapeHtml(ariaLabel)}"></div><div class="stack-legend">${rows}</div>${detailMarkup}</div>`;
}

export function mountStackedBar(
  ctx: AppContext,
  stage: HTMLElement,
  items: readonly StackItem[],
  selectedKey: string | undefined,
  onSelectKey: (key: string) => void,
  nominal = false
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
      backgroundColor: siteTheme().card,
      borderColor: siteTheme().axisLine,
      borderWidth: 1,
      borderRadius: 4,
      padding: [8, 12],
      extraCssText: `box-shadow: ${siteTheme().elevationMedium};`,
      textStyle: { color: siteTheme().ink, fontSize: 12, fontFamily: siteTheme().fontSans }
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
          color: stackColors()[index % STACK_STEPS] ?? siteTheme().primary,
          borderColor: item.key === selectedKey ? siteTheme().white : siteTheme().onDarkBorder,
          decal: nominal ? { symbol: "rect", color: siteTheme().ink, dashArrayX: [1, 0], dashArrayY: [2, 5], rotation: Math.PI / 4 } : undefined,
          borderWidth: item.key === selectedKey ? 3 : 1,
          borderRadius: items.length === 1 ? 18 : index === 0 ? [18, 0, 0, 18] : index === items.length - 1 ? [0, 18, 18, 0] : 0
        },
        label: {
          show: !narrow && share >= 0.16,
          // Il colore del testo dentro un tassello sta nel foglio di stile, un valore per gradino:
          // nel tema chiaro i primi due sono bianchi e il terzo scuro, nel tema scuro sono tutti e tre
          // scuri, perche' li' i tasselli sono azzurri chiari. Scritto qui sarebbe una scelta di
          // colore presa in TypeScript, che il secondo tema rende sbagliata in silenzio.
          color: siteTheme().stackText[index % STACK_STEPS] ?? siteTheme().ink,
          fontSize: 12,
          fontWeight: 700,
          overflow: "truncate",
          width: 150,
          formatter: () => item.short ?? item.label
        }
      };
    })
  });
  const stackBound = ctx.chartStacks.has(container);
  ctx.chartStacks.set(container, {
    items,
    onSelectKey,
    narrow,
    remount: () => {
      mountStackedBar(ctx, stage, items, selectedKey, onSelectKey, nominal);
    }
  });
  if (!stackBound) {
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
// Un totale esplicito conserva la base ufficiale quando le quote arrotondate non
// sommano a 100. Deve essere positivo e nella stessa unità degli importi.
export function categoryBarStage(
  items: readonly CategoryBarItem[],
  selected: CategoryBarItem,
  ariaLabel: string,
  key = "slice",
  total = items.reduce((sum, item) => sum + item.value, 0) || 1
): string {
  // Il grafico ECharts è un'immagine sola: senza questi pulsanti la scelta di una voce
  // passerebbe solo dal click, e su schermo stretto la barra mostra la sola percentuale.
  const legend = items
    .map(
      item =>
        `<button type="button" data-stage-key="${escapeHtml(key)}" data-stage-value="${escapeHtml(item.key)}" aria-pressed="${item.key === selected.key}"><b>${escapeHtml(item.short)}</b><span>${escapeHtml(formatCompactMoney(item.value))} · ${escapeHtml(decimalFormatter.format((item.value / total) * 100))}%</span></button>`
    )
    .join("");
  return `<div class="stage-echart analysis-echart stage-echart-bars" role="img" aria-label="${escapeHtml(ariaLabel)}. ${escapeHtml(t`Ogni voce è anche un pulsante qui sotto, con importo e quota.`)}" style="height:calc(${items.length} * var(--category-row-height, 52px) + 30px)"></div><div class="bar-list-legend">${legend}</div><div class="bar-list-detail"><b>${escapeHtml(selected.short)} · ${escapeHtml(formatCompactMoney(selected.value))}</b><p>${escapeHtml(selected.label)}</p></div>`;
}

export function mountCategoryBars(
  ctx: AppContext,
  stage: HTMLElement,
  items: readonly CategoryBarItem[],
  selectedKey: string | undefined,
  onSelectKey: (key: string) => void,
  total = items.reduce((sum, item) => sum + item.value, 0) || 1
): void {
  const node = stage.querySelector(".stage-echart");
  const library = echartsLibrary();
  if (!library || node === null) return;
  const container = mustBe(node, HTMLElement, ".stage-echart");
  const chart = chartFor(library, container);
  // Su contenitori stretti "1063,2 mld € · 34,3%" non sta né dentro né fuori dalla barra:
  // resta solo la percentuale, l'importo completo è nel riquadro di spiegazione e nei numeri sotto.
  const narrow = container.clientWidth > 0 && container.clientWidth < 520;
  chart.setOption({
    animation: false,
    grid: { left: 8, right: 12, top: 8, bottom: 8, containLabel: true },
    xAxis: { type: "value", show: false, max: total },
    yAxis: {
      type: "category",
      inverse: true,
      triggerEvent: true,
      data: items.map(item => item.short ?? item.label),
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: siteTheme().ink, fontFamily: siteTheme().fontSans, fontWeight: 700, fontSize: 12 }
    },
    tooltip: { show: false },
    series: [
      {
        type: "bar",
        barWidth: 24,
        cursor: "pointer",
        showBackground: true,
        backgroundStyle: { color: siteTheme().trackFill, borderRadius: 999 },
        data: items.map(item => {
          // L'etichetta sta fuori a destra, tranne sulle barre che occupano quasi tutta la
          // traccia, dove fuori non ci starebbe. Il confronto è sul totale, cioè sul fondo
          // scala dell'asse: misurandolo sulla barra più lunga, una barra al 20% del totale
          // finiva "dentro" pur essendo lunga pochi pixel, e a 390px l'importo si sovrapponeva
          // al nome della voce (")0,0%" su "Banche italiane").
          const inside = item.value / total > 0.72;
          return {
            value: item.value,
            itemStyle: { color: item.key === selectedKey ? siteTheme().selected : siteTheme().primary, borderRadius: 999 },
            label: { position: inside ? "insideRight" : "right", color: inside ? siteTheme().onPrimary : siteTheme().ink, distance: inside ? 10 : 5 }
          };
        }),
        label: {
          show: true,
          fontWeight: 700,
          fontSize: 12,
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
  const barsBound = ctx.chartCategoryBars.has(container);
  ctx.chartCategoryBars.set(container, {
    items,
    onSelectKey,
    narrow,
    remount: () => {
      mountCategoryBars(ctx, stage, items, selectedKey, onSelectKey, total);
    }
  });
  if (!barsBound) {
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

// ---------------------------------------------------------------------------
// I comandi condivisi delle schede
// ---------------------------------------------------------------------------

// Una lettura possibile dello stesso dato: id che finisce nell'URL, etichetta che si legge.
export interface ModeOption {
  readonly id: string;
  readonly label: string;
}

// Il selettore della misura: una riga di voci sotto il grafico, perché cambia come si
// rilegge il dato e non quale dato è. Prima la stessa scelta era scritta in tre modi
// (.value-switch, .unit-switch, .view-switch) e un'aggiunta a uno non arrivava agli altri.
// Il componente non tiene stato: legge current e chiama onChange, chi lo usa scrive ?modo=.
// Con una sola opzione non disegna niente: una voce sola non è una scelta, e una riga
// disegnata per simmetria con le altre pagine prometterebbe un'alternativa che non c'è.
// Ha l'aspetto di una riga di tab, ma non è un tablist: un tablist promette un pannello per
// ogni tab e qui non ce n'è nessuno, il grafico è lo stesso riletto in un altro modo. Con
// role="tab" lo screen reader annunciava una scheda e poi non trovava dove andare. È un
// gruppo di pulsanti che si escludono, con aria-pressed, come il mazzo delle domande non è.
export function createModeTabs(host: HTMLElement | null, options: readonly ModeOption[], current: string, onChange: (id: string) => void): void {
  if (!host) return;
  if (options.length < 2) {
    host.replaceChildren();
    host.hidden = true;
    return;
  }
  host.hidden = false;
  // Il markup si riscrive solo quando cambiano le opzioni. Le schede si ridisegnano a ogni
  // movimento del puntatore sul grafico (updateAxisPointer → onSelectYear): riscrivere qui
  // porterebbe via il fuoco dal tab appena premuto.
  const signature = options.map(option => `${option.id}=${option.label}`).join("|");
  if (host.dataset["modeSignature"] !== signature) {
    host.dataset["modeSignature"] = signature;
    host.className = "mode-tabs";
    host.setAttribute("role", "group");
    host.setAttribute("aria-label", t`Misura`);
    host.innerHTML = options.map(option => `<button type="button" data-mode="${escapeHtml(option.id)}">${escapeLabel(option.label)}</button>`).join("");
  }
  // I due gestori si assegnano come proprietà e non con addEventListener: il markup si
  // riscrive solo quando cambiano le opzioni, ma onChange arriva nuovo a ogni render, e un
  // ascoltatore aggiunto una volta sola resterebbe legato al primo. Assegnare la proprietà
  // sostituisce il gestore vecchio invece di accumularne uno per render.
  host.onclick = (event): void => {
    const button = mustBe(event.target, Element, "bersaglio del click sulle tab della misura").closest("[data-mode]");
    if (!(button instanceof HTMLElement)) return;
    const mode = button.dataset["mode"];
    if (mode !== undefined) onChange(mode);
  };
  // Le frecce spostano la scelta alla voce accanto: una comodità in più, i pulsanti restano
  // tutti raggiungibili con Tab come in qualunque gruppo.
  host.onkeydown = (event): void => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (step === 0) return;
    event.preventDefault();
    const buttons = [...host.querySelectorAll("button[data-mode]")].filter((node): node is HTMLElement => node instanceof HTMLElement);
    const index = buttons.findIndex(node => node === document.activeElement);
    const next = buttons[(index + step + buttons.length) % buttons.length];
    if (!next) return;
    next.focus();
    const mode = next.dataset["mode"];
    if (mode !== undefined) onChange(mode);
  };
  host.querySelectorAll("button[data-mode]").forEach(node => {
    const button = mustBe(node, HTMLButtonElement, "button[data-mode]");
    button.setAttribute("aria-pressed", String(button.dataset["mode"] === current));
  });
}

export interface EuroSwitchOptions {
  // Che cosa mostra la scheda. null quando la scena non lo dichiara: niente interruttore e
  // niente frase, perché non si afferma una cosa che nessuno ha detto.
  readonly kind: SceneAmounts | null;
  // Acceso o spento adesso. Lo stato non vive qui: è uno per pagina e sta in AppState.
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
}

// «In euro di oggi»: un interruttore, non un tab. La misura (miliardi o % del PIL) è una
// domanda sola e sta nelle tab; la rivalutazione è un sì/no indipendente che si moltiplica
// con la misura, e messa fra le tab farebbe 6 e 8 tab sulle schede della ricchezza.
// Sta sotto il grafico, dove il lettore sta già guardando, e la frase sotto l'etichetta dice
// prima del tocco che vale per tutte le schede in euro della pagina: sembra locale, non lo è.
// Sulle schede in quota o in conteggio al suo posto c'è la riga che dice perché non c'è.
export function mountEuroSwitch(host: HTMLElement | null, options: EuroSwitchOptions): void {
  if (!host) return;
  const { kind, checked, onChange } = options;
  if (kind === null) {
    host.replaceChildren();
    host.hidden = true;
    return;
  }
  host.hidden = false;
  if (kind !== "euro") {
    host.dataset["euroHost"] = kind;
    host.classList.remove("euro-switch-row");
    host.classList.add("euro-note");
    host.textContent =
      kind === "share"
        ? t`Una quota non cambia con l’inflazione: questa scheda resta uguale.`
        : t`Questa scheda conta persone, non euro: l’inflazione non la tocca.`;
    return;
  }
  if (host.dataset["euroHost"] !== "euro") {
    host.dataset["euroHost"] = "euro";
    host.classList.remove("euro-note");
    host.classList.add("euro-switch-row");
    host.innerHTML = `<button type="button" class="euro-switch" role="switch"><span class="euro-switch-label"><b>${t`In euro di oggi`}</b><small>${t`Vale per tutte le schede in euro di questa pagina`}</small></span><span class="euro-switch-track" aria-hidden="true"><span class="euro-switch-knob"></span></span></button>`;
  }
  // La proprietà e non addEventListener: onChange arriva nuovo a ogni render mentre il
  // markup resta quello della prima volta, e un ascoltatore aggiunto una volta resterebbe
  // legato al primo.
  host.onclick = (event): void => {
    const button = mustBe(event.target, Element, "bersaglio del click sull’interruttore degli euro").closest(".euro-switch");
    if (!button) return;
    onChange(button.getAttribute("aria-checked") !== "true");
  };
  mustBe(host.querySelector(".euro-switch"), HTMLButtonElement, ".euro-switch").setAttribute("aria-checked", String(checked));
}
