// Tutti i grafici del sito, in Apache ECharts: la serie storica con selezione dell'anno e
// confronto fra due anni trascinando, la barra a tasselli e le barre orizzontali per le
// scomposizioni. I moduli delle pagine descrivono i dati, il disegno sta qui.

import type { AppContext } from "../context.ts";
import { halfWidths, symmetricLimit, waterfallRows, widthStyle } from "../answer-bars.ts";
import type { SceneAmounts } from "../types.ts";
import { mustBe } from "../errors.ts";
import { breakdownShare, breakdownTotal } from "../breakdown.ts";
import { changePercent, decimalFormatter, escapeHtml, escapeLabel, formatCompactMoney, formatPercent } from "./format.ts";
import { siteTheme } from "../theme.ts";
import {
  axisLine,
  bandLabel,
  barRadius,
  barThickness,
  timeChartGrid,
  timeAxisName,
  chartLine,
  chartName,
  chartTooltip,
  endNames,
  firstValueLabel,
  labelAlign,
  noteAlign,
  type NoteMarks,
  noteMarks,
  noteSide,
  pickedLabel,
  pointSize,
  type PointRole,
  selectedPoint,
  seriesBreak,
  tickTextWidth,
  textHalo,
  unitBox,
  valueAxis,
  type ValueAxisFormat,
  seriesScale,
  type AxisScale,
  type LabelAlign,
  yearAxisLabel,
  yearLabels
} from "../chart-theme.ts";
import { t } from "./i18n.ts";
import { inflationCoverageNote, realFactor, samePriceBasis } from "./inflation.ts";
import { drawWhenEchartsArrives, echartsLibrary } from "../echarts.ts";
import { bindScrollEdge, lineKey } from "../chart-frame.ts";
import { appendYearControls, createYearControls, detailsTools, mountYearControls } from "./chart-controls.ts";
import { readChartCompare, readChartYear, writeChartCompare, writeChartYear } from "./chart-state.ts";
import type { ChartNote } from "../chart-notes.ts";
import type {
  EChartsAxisTooltipParams,
  EChartsInstance,
  EChartsLabelParams,
  EChartsLike,
  EChartsMarkArea,
  EChartsMarkAreaBound,
  EChartsMarkLineItem,
  EChartsMarkLineSegment,
  EChartsMarkPointItem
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
  // L'asse dei valori: l'unità scritta una volta in cima («mld €»), le tacche come numeri nudi e la
  // cifra scritta sulla linea (il primo valore, il punto scelto: «2024 · 350,4»), senza unità perché
  // l'unità sta sull'asse. Si costruisce con le funzioni di app/format.ts (moneyAxis, plainAxis).
  readonly axis: ValueAxisFormat;
  readonly zeroBased?: boolean | undefined;
  readonly dark?: boolean | undefined;
  readonly money?: boolean | undefined;
  readonly share?: boolean | undefined;
  // Una quota detta in euro ogni 100 euro (il debito ogni 100 euro di PIL): il confronto fra due anni
  // scrive la differenza con formatValue, nella stessa unità della linea, e non in «punti».
  readonly perHundred?: boolean | undefined;
  readonly breakLabel?: string | undefined;
  // L'anatomia condivisa delle schede: la fila degli anni con «Confronta due anni» sopra la tela,
  // e il confronto scritto nell'URL (?da.<chiave>=, ?a.<chiave>=) così un link lo riapre. Oggi
  // la chiede /pensioni; le altre pagine la prendono quando passano all'anatomia nuova, e fino ad
  // allora il loro grafico resta com'era. La riga «anno · valore» sopra la tela della PR #24 non
  // c'è: nelle schede di /pensioni la risposta sopra il grafico dice già anno e valore scelti.
  readonly anatomy?: boolean | undefined;
  // Perché un anno è un buco della serie, per il riquadro del confronto (facoltativo).
  readonly missingNote?: ((year: number) => string) | undefined;
  // Nella scheda leggera (D38, quando il palco ha i suoi dettagli in ctx.cardDetails): la colonna dei
  // valori nella tabella dei dettagli, con il suo titolo. Senza, valgono formatValue e «Valore».
  readonly tableFormat?: ((value: number) => string) | undefined;
  readonly valueLabel?: string | undefined;
  // La nota su un salto della serie (src/site/chart-notes.ts): al più una, accanto al punto del suo
  // anno, con la sua frase nel nome del grafico per lo screen reader. La pagina la passa solo quando la
  // linea disegna i valori da cui la nota è calcolata.
  readonly annotation?: ChartNote | null | undefined;
  // Una serie di contesto accanto a quella della scheda (D38: «il contesto in grigio»), per esempio
  // l'UE-27 accanto all'Italia su /disuguaglianza: tratteggiata in grigio e sottile, con il nome in
  // fondo alla linea, nel tooltip e in una colonna della tabella dei dettagli. Non si sceglie e non
  // entra nel confronto fra due anni. seriesName è il nome della serie principale in fondo alla sua
  // linea: con due linee sulla tela ognuna dice chi è, senza una legenda. Su una tela più stretta di
  // --chart-narrow i nomi passano in una legenda HTML sopra il grafico (lineKey).
  readonly reference?: TimeLineReference | undefined;
  readonly seriesName?: string | undefined;
  // Un indice (il Gini, da 0 a 100): fra due anni la differenza si dice in punti, come per le
  // quote, ma senza chiamarlo «quota».
  readonly index?: boolean | undefined;
}

// La serie di contesto di una TimeLine: il nome scritto sulla tela e i suoi anni. Gli anni che la
// serie principale non ha restano fuori dalla tela.
export interface TimeLineReference {
  readonly name: string;
  readonly points: readonly TimeLinePoint[];
  // Perché un anno della serie di contesto manca (AGENTS: un dato che manca si dice con il suo
  // motivo): scritto accanto a «n.d.» nella tabella e nel tooltip.
  readonly missingNote?: ((year: number) => string) | undefined;
}

// Quello che serve a compareSummary: le informazioni che cambiano il testo.
export interface CompareSummaryOptions {
  readonly formatValue: (value: number) => string;
  readonly money: boolean;
  readonly share: boolean;
  readonly perHundred: boolean;
  readonly index: boolean;
  readonly missingNote: ((year: number) => string) | null;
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
  readonly perHundred: boolean;
  readonly index: boolean;
  readonly missingNote: ((year: number) => string) | null;
  readonly dark: boolean;
}

export interface TimeLineState {
  // La chiave del confronto nell'URL e la fila degli anni: ci sono solo con l'anatomia.
  key: string;
  controls: HTMLElement | null;
  binding: TimeLineBinding;
  signature: string | null;
  dragging: boolean;
  bound: boolean;
  renderCompare: () => void;
  // La tabella dei valori nei dettagli della scheda leggera, l'ultima scritta: si riscrive solo
  // quando cambia (il grafico si ridisegna a ogni movimento del puntatore).
  table: string;
  // Se i nomi delle linee stanno nella legenda sopra la tela (tela stretta) o in fondo alle linee, e
  // il disegno da rifare quando un ridimensionamento passa la soglia (un telefono girato).
  namesInKey: boolean;
  redraw: () => void;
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
  { formatValue, money, share, perHundred, index, missingNote }: CompareSummaryOptions
): string | null {
  const [start, end] = fromIndex <= toIndex ? [points[fromIndex], points[toIndex]] : [points[toIndex], points[fromIndex]];
  if (!start || !end) return null;
  // Un anno senza valore: niente differenza, una riga col dato che manca se la scheda la sa dire.
  if (!isFiniteValue(start.value) || !isFiniteValue(end.value)) {
    if (!missingNote) return null;
    const notes = [start, end].filter(point => !isFiniteValue(point.value)).map(point => missingNote(point.year));
    return `<b>${start.year} → ${end.year}</b><small>${escapeHtml(notes.join(" "))}</small>`;
  }
  // Con la rivalutazione accesa un anno che l'indice ISTAT non copre resta in euro come
  // pubblicati: fra quello e un anno rivalutato la differenza mescolerebbe due monete.
  if (money && !samePriceBasis(ctx, start.year, end.year))
    return `<b>${start.year} → ${end.year}</b><small>${t`Uno dei due anni è in euro come pubblicati e l’altro è rivalutato: fra due basi diverse la differenza non si calcola. Scegli due anni coperti dall’indice ISTAT dei prezzi, oppure torna a «Come pubblicato».`}</small>`;
  const delta = end.value - start.value;
  const sign = delta > 0 ? "+" : "";
  // Su una serie di quote la differenza si misura in punti percentuali, non in percentuale:
  // dal 12,3% al 13,0% sono 0,7 punti, non "+5,7%", che sarebbe la variazione della quota.
  const projectedNote = points.slice(Math.min(fromIndex, toIndex), Math.max(fromIndex, toIndex) + 1).some(item => item.projected)
    ? `<small>${t`Nell’intervallo scelto ci sono anni di previsione, non solo dati osservati.`}</small>`
    : "";
  if (index) {
    return (
      `<b>${start.year} → ${end.year}</b><span>${escapeHtml(t`${sign}${decimalFormatter.format(delta)}\u00a0punti`)}</span>` +
      `<small>${t`L’indice passa da ${escapeHtml(formatValue(start.value))} a ${escapeHtml(formatValue(end.value))}: la differenza è in punti dell’indice, calcolo del portale.`}</small>`
    );
  }
  if (share && perHundred) {
    return (
      `<b>${start.year} → ${end.year}</b><span>${escapeHtml(`${sign}${formatValue(delta)}`)}</span>` +
      `<small>${t`Da ${escapeHtml(formatValue(start.value))} a ${escapeHtml(formatValue(end.value))}, ogni 100\u00a0euro prodotti dal paese: la differenza è un calcolo del portale.`}</small>` +
      projectedNote
    );
  }
  if (share) {
    return (
      `<b>${start.year} → ${end.year}</b><span>${escapeHtml(t`${sign}${decimalFormatter.format(delta)}\u00a0punti`)}</span>` +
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
  // Da zero o verso zero il segno non cambia: la percentuale manca per un'altra ragione, e il
  // pannello la dice.
  if (percent === null)
    lines.push(
      start.value * end.value < 0
        ? `<small>${t`Il valore cambia segno tra i due anni: una variazione percentuale qui non direbbe nulla.`}</small>`
        : `<small>${t`Uno dei due anni vale zero: una variazione percentuale da zero o verso zero non direbbe nulla.`}</small>`
    );
  if (projectedNote) lines.push(projectedNote);
  if (money) {
    if (ctx.state.valueMode === "real" && realFactor(ctx, start.year) !== null) {
      lines.push(`<small>${t`Valori già rivalutati a euro ${ctx.state.inflationBaseYear}: la differenza è al netto dell’inflazione.`}</small>`);
    } else if (ctx.state.valueMode === "real") {
      lines.push(`<small>${t`L’indice ISTAT dei prezzi non copre questi anni: la differenza è fra euro come pubblicati.`}</small>`);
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
          `<small>${t`Rivalutato a oggi, il ${start.year} vale ${escapeHtml(formatValue(realStart))}: al netto dell’inflazione la differenza è ${escapeHtml(`${realSign}${formatValue(realDelta)}`)}${realPercent === null ? "" : ` (${escapeHtml(formatPercent(realPercent))})`}.`}</small>`
        );
      } else {
        lines.push(`<small>${t`L’indice ISTAT non copre uno dei due anni: qui il confronto resta in euro come pubblicati.`}</small>`);
      }
    }
  }
  return lines.join("");
}

// I due colori della serie: su fondi scuri (pannello storico, scheda interessi) si inverte. Assi,
// griglia, punto scelto e cursore li decide chart-theme.ts con lo stesso interruttore dark.
interface TimeLinePalette {
  readonly line: string;
  readonly area: string;
}

// Il pannello del confronto vive accanto al grafico: così ogni serie del sito lo eredita
// senza che ciascuna pagina debba aggiungerlo al proprio markup.
function createComparePanel(ctx: AppContext, container: HTMLElement, tools: HTMLElement | null): HTMLElement {
  const panel = document.createElement("div");
  panel.className = "timeline-compare";
  panel.hidden = true;
  if (tools) tools.append(panel);
  else container.insertAdjacentElement("afterend", panel);
  panel.addEventListener("click", event => {
    if (!mustBe(event.target, Element, "bersaglio del click sul pannello di confronto").closest("[data-compare-clear]")) return;
    ctx.chartCompare.delete(container);
    ctx.chartTimeLines.get(container)?.renderCompare();
    // Il × sparisce con il pannello: il fuoco torna su «Confronta due anni», dove era partito,
    // invece di cadere sul body.
    const start = ctx.chartTimeLines.get(container)?.controls?.querySelector("[data-compare-start]");
    if (start instanceof HTMLElement) start.focus();
  });
  // Chi confronta con Maiuscolo e frecce non vede il pannello comparire: lo sente da qui. Una
  // regione a parte, accanto al pannello, perché il pannello si riscrive a ogni disegno con dentro
  // il ×, e ripeterebbe anche quello (HIG Charts: «Help people notice important changes»).
  const status = document.createElement("span");
  status.className = "visually-hidden";
  status.setAttribute("role", "status");
  status.dataset["compareStatus"] = "";
  panel.insertAdjacentElement("afterend", status);
  return panel;
}

// La tabella dei valori di una serie, dal più recente: «n.d.» dove l'anno non ha un dato, e la nota
// dove l'anno resta in euro come pubblicati con la rivalutazione accesa. Una tabella vera (intestazioni
// di colonna), così lo screen reader legge anno e valore insieme.
function valuesTable(
  points: readonly TimeLinePoint[],
  valueLabel: string,
  format: (value: number) => string,
  uncovered: (year: number) => boolean,
  reference: TimeLineReference | null = null
): string {
  const referenceCell = (year: number): string => {
    if (!reference) return "";
    const value = reference.points.find(point => point.year === year)?.value;
    if (isFiniteValue(value)) return `<td>${escapeHtml(format(value))}</td>`;
    const reason = reference.missingNote?.(year) ?? "";
    return `<td>${t`n.d.`}${reason ? ` <small>(${escapeHtml(reason)})</small>` : ""}</td>`;
  };
  const rows = [...points]
    .reverse()
    .map(point => {
      const value = isFiniteValue(point.value) ? escapeHtml(format(point.value)) : t`n.d.`;
      const notes = [uncovered(point.year) ? t`come pubblicato` : "", point.projected ? t`previsione` : ""].filter(Boolean).join(", ");
      return `<tr><th scope="row">${point.year}</th><td>${value}${notes ? ` <small>${escapeHtml(notes)}</small>` : ""}</td>${referenceCell(point.year)}</tr>`;
    })
    .join("");
  const referenceHead = reference ? `<th scope="col">${escapeHtml(reference.name)}</th>` : "";
  return `<table><caption>${t`Tutti i valori, dal più recente`}</caption><thead><tr><th scope="col">${t`Anno`}</th><th scope="col">${escapeHtml(valueLabel)}</th>${referenceHead}</tr></thead><tbody>${rows}</tbody></table>`;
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
    axis,
    zeroBased = true,
    dark = false,
    money = false,
    share = false,
    perHundred = false,
    breakLabel = t`interruzione di serie`,
    anatomy = false,
    missingNote = null,
    tableFormat = formatValue,
    valueLabel = t`Valore`,
    annotation = null,
    reference = null,
    seriesName = null,
    index = false
  } = options;
  if (!container) return;
  const library = echartsLibrary();
  if (!library) {
    drawWhenEchartsArrives(container, () => {
      renderEchartsTimeLine(ctx, container, points, selectedYear, options);
    });
    return;
  }
  const theme = siteTheme();
  // Con la rivalutazione accesa, gli anni che l'indice ISTAT non copre restano in euro come
  // pubblicati: non si nascondono, si disegnano tratteggiati su una serie loro, e la linea si
  // interrompe dove cambia la base. Sulle serie che l'indice copre tutte (o che la pagina taglia
  // da sé, come /debito-pubblico e /ricchezza) la seconda serie resta vuota.
  const uncovered = (year: number): boolean => money && ctx.state.valueMode === "real" && realFactor(ctx, year) === null;
  const uncoveredNote = t`euro come pubblicati: l’indice ISTAT dei prezzi non copre quest’anno`;
  // Su fondi scuri (pannello storico, scheda interessi) la linea e l'area prendono il gradino
  // chiaro del primario; tacche, griglia, cursore e punto scelto li inverte chart-theme.ts con lo
  // stesso interruttore dark.
  const palette: TimeLinePalette = dark ? { line: theme.onDarkAccent, area: theme.onDarkAccentArea } : { line: theme.primary, area: theme.primaryArea };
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
  const binding: TimeLineBinding = { years, selectedYear, onSelectYear, points, formatValue, money, share, perHundred, index, missingNote, dark };
  // La serie di contesto sugli anni della serie principale: un anno che non ha resta un buco.
  const referenceValue = (year: number): number | null => {
    const value = reference?.points.find(point => point.year === year)?.value;
    return isFiniteValue(value) ? value : null;
  };
  // Lo spazio a destra della tela per i nomi in fondo alle linee: c'è solo quando ci sono i nomi, e
  // solo su una tela larga almeno --chart-narrow (endNames). Sotto, i nomi vanno nella legenda sopra il
  // grafico (lineKey) e il disegno prende tutta la larghezza.
  const keyNames = [...(seriesName ? [{ name: seriesName, reference: false }] : []), ...(reference?.name ? [{ name: reference.name, reference: true }] : [])];
  const { inKey: namesInKey, room: endRoom } = endNames(
    theme,
    keyNames.map(item => item.name),
    container.clientWidth
  );
  lineKey(container, namesInKey ? keyNames : [], dark);
  // La chiave del confronto nell'URL: quella che la scheda dichiara sul palco
  // (data-chart-state-key), altrimenti l'id del grafico o del suo palco, più la scena.
  const stageNode = container.parentElement;
  const sceneKey = stageNode?.dataset["scene"];
  const key = anatomy ? (stageNode?.dataset["chartStateKey"] ?? (container.id || (stageNode?.id ?? "")) + (sceneKey ? `.${sceneKey}` : "")) : "";
  // La scheda leggera (D38): «Tutti gli anni», il confronto, la riga sul tratteggio e la tabella dei
  // valori stanno nei dettagli della scheda, non intorno al grafico. Il grafico resta da solo.
  const detailsBody = stageNode ? (ctx.cardDetails.get(stageNode) ?? null) : null;
  const tools = detailsBody ? detailsTools(detailsBody) : null;
  const openDetails = (): void => {
    const details = detailsBody?.parentElement;
    if (details instanceof HTMLDetailsElement) details.open = true;
  };
  const existing = ctx.chartTimeLines.get(container);
  const chartState: TimeLineState = existing ?? {
    key,
    controls: anatomy ? (tools ? appendYearControls(tools) : createYearControls(container)) : null,
    binding,
    signature: null,
    dragging: false,
    bound: false,
    renderCompare: () => undefined,
    table: "",
    namesInKey,
    redraw: () => undefined
  };
  if (!existing) {
    ctx.chartTimeLines.set(container, chartState);
    // Un link (o il cambio di lingua) con ?anno.<chiave>= riapre l'anno scelto: la pagina si è appena
    // disegnata sull'ultimo anno, e la scelta le arriva come un tocco del lettore, dopo questo disegno.
    // Il parametro si consuma alla lettura e si riscrive a ogni cattura dello stato (qui sotto): un
    // grafico ricreato più tardi non torna così all'anno del link, scavalcando una scelta più recente.
    const asked = key && onSelectYear ? readChartYear(new URLSearchParams(window.location.search), key, years) : null;
    if (asked !== null) {
      const url = new URL(window.location.href);
      writeChartYear(url.searchParams, key, years, null);
      window.history.replaceState(window.history.state, "", url);
      if (asked !== selectedYear)
        queueMicrotask(() => {
          chartState.binding.onSelectYear?.(asked);
        });
    }
  }
  chartState.namesInKey = namesInKey;
  chartState.redraw = () => {
    renderEchartsTimeLine(ctx, container, points, selectedYear, options);
  };
  if (chartState.signature !== signature || chartState.key !== key) {
    chartState.signature = signature;
    chartState.key = key;
    ctx.chartCompare.delete(container);
    // Un link con il confronto lo riapre: gli anni dell'URL valgono solo se la serie li ha.
    const restored = key ? readChartCompare(new URLSearchParams(window.location.search), key, years) : null;
    // Nella scheda leggera il riquadro del confronto sta nei dettagli: un link che lo riapre apre
    // anche i dettagli, o il lettore vedrebbe la fascia sul grafico e non le cifre.
    if (restored) {
      ctx.chartCompare.set(container, restored);
      openDetails();
    }
  }
  chartState.binding = binding;
  // Il suggerimento sul tocco non sta più stampato sopra ogni grafico: lo dice il nome del grafico.
  // La nota sul salto si disegna solo se il suo anno è nella serie, con un valore, e non resta in euro
  // come pubblicati mentre il resto è rivalutato.
  const noteIndex = annotation === null ? -1 : points.findIndex(item => item.year === annotation.year);
  const noteValue = points[noteIndex]?.value;
  const noteShown = annotation !== null && isFiniteValue(noteValue) && !uncovered(annotation.year);
  const noteAria = noteShown ? ` ${annotation.aria}` : "";
  // Prima di esplorarlo, chi non vede il grafico sa che tipo è, che anni copre e fra quali valori si
  // muove (HIG Charts, «identify the chart's type… describe details like the upper and lower axis
  // bounds»); poi come si usa con la tastiera, anche dove non c'è la tabella dei dettagli.
  const plotted = points.flatMap(item => (isFiniteValue(item.value) ? [{ year: item.year, value: item.value }] : []));
  const firstPlotted = plotted[0];
  const lastPlotted = plotted.at(-1);
  const plottedValues = plotted.map(item => item.value);
  const overview =
    firstPlotted && lastPlotted
      ? ` ${t`Grafico a linee dal ${firstPlotted.year} al ${lastPlotted.year}, valori fra ${formatValue(Math.min(...plottedValues))} e ${formatValue(Math.max(...plottedValues))}.`}`
      : "";
  // I tasti si nominano solo dove ci sono: senza onSelectYear il grafico non prende il fuoco.
  const keys = onSelectYear
    ? ` ${tools ? t`Frecce per cambiare anno, Maiuscolo e frecce per confrontare due anni; i valori sono nella tabella in «Dettagli, metodo e fonte».` : t`Frecce per cambiare anno, Maiuscolo e frecce per confrontare due anni.`}`
    : "";
  container.setAttribute("aria-label", `${ariaTitle}.${overview}${keys}${noteAria}`);
  // Nella scheda leggera la linea non ha i suoi punti: restano il punto scelto e quelli che dicono
  // qualcosa (un anno di previsione, un'interruzione di serie).
  const pointRole = (item: TimeLinePoint): PointRole => (item.year === selectedYear ? "selected" : tools && !item.projected && !item.flag ? "quiet" : "series");
  // La nota sul salto: sui grafici con l'asse da zero il testo scende lungo un filo fino a metà del
  // valore, dentro l'area, perché sopra il punto c'è l'etichetta dell'anno scelto; altrimenti accanto.
  const notePosition = noteIndex / Math.max(1, points.length - 1);
  const notes: NoteMarks | null =
    noteShown && isFiniteValue(noteValue)
      ? noteMarks(
          theme,
          [noteIndex, noteValue],
          palette.line,
          annotation.text,
          zeroBased ? { kind: "below", at: noteValue / 2, align: noteAlign(notePosition) } : { kind: "side", side: noteSide(notePosition) },
          dark
        )
      : null;
  const markLines: readonly (EChartsMarkLineItem | EChartsMarkLineSegment)[] = [...breakLines, ...(notes?.leader ? [notes.leader] : [])];
  // Il disegno stimato prima che ECharts lo disponga (la tela meno le tacche, i margini e gli anni):
  // serve a scegliere la scala senza l'unità sopra la linea, a decidere quali anni scrivere (la regola
  // degli 8px) e da che parte dei punti vanno le etichette.
  const plotHeight = Math.max(0, container.clientHeight - theme.chart.inset.top - theme.chart.labelGap - theme.chart.fontSize - theme.chart.labelAbove / 2);
  const widthFor = (axisScale: AxisScale): number =>
    Math.max(
      0,
      container.clientWidth -
        Math.max(tickTextWidth(theme, axis.tick(axisScale.min)), tickTextWidth(theme, axis.tick(axisScale.top))) -
        theme.chart.labelGap -
        theme.chart.inset.right -
        endRoom
    );
  // La scala dell'asse dei valori, decisa da chart-theme.ts su tutti i valori disegnati (la serie,
  // gli anni in euro come pubblicati, la serie di contesto): 3 o 4 righe, l'unità sopra la più alta.
  const referenceValues = (reference?.points.map(item => item.value) ?? []).filter(isFiniteValue);
  const series = points.map(item => (isFiniteValue(item.value) ? item.value : null));
  const draft = seriesScale(theme, series, referenceValues, zeroBased, axis, { width: container.clientWidth, height: plotHeight });
  const scale = seriesScale(theme, series, referenceValues, zeroBased, axis, { width: widthFor(draft), height: plotHeight });
  const plotWidth = widthFor(scale);
  // Gli anni da scrivere si decidono sulla larghezza vera della tela, letta quando ECharts dispone
  // l'asse: un grafico disegnato mentre era nascosto (il dettaglio della home) o poi ridimensionato
  // rifà il conto, invece di restare con i soli primo e ultimo anno.
  const yearCandidates = years.map((year, index) => ({ year, at: index / Math.max(1, years.length - 1) }));
  let yearsWidth = -1;
  let yearsShown: ReadonlySet<number> = new Set<number>();
  const shownYear = (index: number): boolean => {
    const width = Math.max(
      0,
      chart.getWidth() -
        (Math.max(tickTextWidth(theme, axis.tick(scale.min)), tickTextWidth(theme, axis.tick(scale.top))) +
          theme.chart.labelGap +
          theme.chart.inset.right +
          endRoom)
    );
    if (width !== yearsWidth) {
      yearsWidth = width;
      yearsShown = yearLabels(theme, yearCandidates, width);
    }
    return yearsShown.has(index);
  };
  // Dove cade un punto in pixel, dentro il disegno stimato.
  const at = (index: number, value: number): readonly [number, number] => [
    (index / Math.max(1, points.length - 1)) * plotWidth,
    ((scale.max - value) / (scale.max - scale.min || 1)) * plotHeight
  ];
  // L'etichetta del punto scelto sta sopra il punto; va sotto negli anni di previsione (sopra c'è il
  // nome della fascia), quando sopra coprirebbe il punto della nota sul salto (il 2020 del debito, più
  // alto del 2025 scelto) e quando sopra passa la linea e sotto no (la povertà del 2025, scesa dopo un
  // 2024 più alto), sempre che sotto resti posto prima degli anni.
  const pickedBelow = (index: number, value: number, text: string, align: LabelAlign): boolean => {
    if (points[index]?.projected === true) return true;
    const [x, y] = at(index, value);
    const width = tickTextWidth(theme, text);
    const left = align === "right" ? x - width : align === "left" ? x : x - width / 2;
    const reach = pointSize(theme, "selected");
    const band = theme.chart.labelAbove + theme.chart.fontSize;
    const inBox = (pointX: number): boolean => pointX > left - reach && pointX < left + width + reach;
    if (notes && isFiniteValue(noteValue)) {
      const [noteX, noteY] = at(noteIndex, noteValue);
      if (inBox(noteX) && noteY > y - band && noteY < y) return true;
    }
    // Quanti punti delle linee (la serie e quella di contesto) cadono nel riquadro dell'etichetta, sopra
    // e sotto il punto.
    const near = (pointValue: number | null | undefined, other: number, above: boolean): boolean => {
      if (!isFiniteValue(pointValue)) return false;
      const [otherX, otherY] = at(other, pointValue);
      return inBox(otherX) && (above ? otherY < y && otherY > y - band : otherY > y && otherY < y + band);
    };
    const crossing = (above: boolean): number =>
      points.filter((item, other) => other !== index && near(item.value, other, above)).length +
      years.filter((year, other) => near(referenceValue(year), other, above)).length;
    const roomBelow = plotHeight - y > theme.chart.labelBelow + theme.chart.labelGap;
    // Sopra il punto l'etichetta coprirebbe l'unità in cima all'asse (il primo anno scelto, in alto a
    // sinistra: «mila €» e «2010 · 200,1» sulla stessa riga).
    const unit = unitBox(theme, scale, axis, { width: plotWidth, height: plotHeight });
    const onUnit = unit !== null && left < unit.right && y - band < unit.bottom && y > unit.top;
    return roomBelow && (onUnit || (crossing(true) > 0 && crossing(false) === 0));
  };
  const selectedMarker = (): readonly EChartsMarkPointItem[] => {
    const index = points.findIndex(item => item.year === selectedYear);
    const value = points[index]?.value;
    if (index < 0 || !isFiniteValue(value)) return [];
    // Il punto scelto porta scritti anno e valore (D38: le etichette sul grafico, la cifra toccata detta
    // accanto al punto), senza unità perché l'unità sta in cima all'asse: sopra il punto, allineata verso
    // l'interno vicino ai bordi, così non esce dalla tela.
    const text = `${points[index]?.year ?? ""} · ${axis.value(value)}`;
    const align = labelAlign(index / Math.max(1, points.length - 1));
    const label = pickedLabel(theme, text, align, pickedBelow(index, value, text, align), dark);
    return [{ coord: [index, value], symbol: "circle", symbolSize: pointSize(theme, "selected"), itemStyle: selectedPoint(theme, dark), label }];
  };
  // Il primo valore della serie scritto sulla linea, sotto il suo punto (che non si disegna); sopra,
  // quando sotto non c'è posto prima degli anni, e quando la linea scende subito dopo il primo punto e
  // sotto passerebbe sulla cifra (il «76,6» della home), sempre che sopra non ci sia l'unità dell'asse.
  // Non c'è quando il punto scelto è proprio quello.
  const firstMarker = (): readonly EChartsMarkPointItem[] => {
    const index = points.findIndex(item => isFiniteValue(item.value));
    const value = points[index]?.value;
    if (index < 0 || !isFiniteValue(value) || points[index]?.year === selectedYear) return [];
    const [, y] = at(index, value);
    const next = points[index + 1]?.value;
    const falls = isFiniteValue(next) && next < value;
    const unit = unitBox(theme, scale, axis, { width: plotWidth, height: plotHeight });
    const onUnit = unit !== null && y - theme.chart.labelAbove - theme.chart.fontSize < unit.bottom && y > unit.top;
    const above = plotHeight > 0 && (plotHeight - y < theme.chart.labelBelow + theme.chart.labelGap || (falls && !onUnit));
    return [{ coord: [index, value], symbol: "circle", symbolSize: 0, label: firstValueLabel(theme, axis.value(value), dark, "left", above) }];
  };
  const markAreas = (): EChartsMarkArea | undefined => {
    const ranges: (readonly [EChartsMarkAreaBound, EChartsMarkAreaBound])[] = [];
    if (firstProjected >= 0)
      ranges.push([{ name: t`Previsione`, xAxis: Math.max(firstProjected - 1, 0), itemStyle: { color: theme.forecastBand } }, { xAxis: points.length - 1 }]);
    const compare = ctx.chartCompare.get(container);
    if (compare)
      ranges.push([
        { xAxis: Math.min(compare.from, compare.to), itemStyle: { color: dark ? theme.compareBandDark : theme.compareBand } },
        { xAxis: Math.max(compare.from, compare.to) }
      ]);
    return ranges.length
      ? {
          silent: true,
          label: { show: true, position: "insideTop", ...bandLabel(theme, true, dark ? theme.onDarkLabel : theme.forecastLabel) },
          data: ranges
        }
      : undefined;
  };
  chart.setOption({
    animation: false,
    grid: endRoom ? timeChartGrid(theme, { right: endRoom }) : timeChartGrid(theme),
    tooltip: {
      ...chartTooltip(theme, "axis", dark),
      formatter: (params: readonly EChartsAxisTooltipParams[]): string => {
        // Se la libreria chiama il formatter senza nessun punto sotto il puntatore non
        // c'è niente da dire: il tooltip resta chiuso invece di fermare la pagina.
        const head = params[0];
        if (!head) return "";
        const point = points[head.dataIndex];
        if (!point || !isFiniteValue(point.value)) return t`${head.axisValue}: dato non disponibile`;
        const shownReference = referenceValue(point.year);
        const referenceRow = reference
          ? `<br>${escapeHtml(reference.name)}: ${shownReference === null ? escapeHtml(reference.missingNote?.(point.year) ?? t`dato non disponibile`) : formatValue(shownReference)}`
          : "";
        const named = seriesName ? `${escapeHtml(seriesName)}: ` : "";
        return `${head.axisValue}: ${named}${formatValue(point.value)}${referenceRow}${uncovered(point.year) ? `<br>${uncoveredNote}` : ""}${point.projected ? `<br>${t`previsione, non dato osservato`}` : ""}${point.flag ? `<br>${breakLabel}` : ""}`;
      }
    },
    xAxis: {
      ...timeAxisName(theme, t`Anno`, dark),
      type: "category",
      data: years,
      boundaryGap: false,
      axisLine: axisLine(theme, dark),
      axisTick: { show: false },
      // Il primo anno, i decenni, l'ultimo (chart-theme.ts, yearLabels).
      axisLabel: { ...yearAxisLabel(theme, dark), interval: (index: number): boolean => shownYear(index) }
    },
    // Con serie lontane dallo zero (tassi, quote sul PIL) l'asse si adatta ai dati; per gli importi
    // di bilancio invece lo zero resta il riferimento (zeroBased, nella scala).
    yAxis: valueAxis(theme, scale, { unit: axis.unit, tick: axis.tick, dark }),
    series: [
      {
        id: "timeline-covered",
        type: "line",
        symbol: "circle",
        data: points.map(item => ({
          value: isFiniteValue(item.value) && !uncovered(item.year) ? item.value : null,
          symbolSize: pointSize(theme, pointRole(item)),
          itemStyle: item.year === selectedYear ? selectedPoint(theme, dark) : { color: item.projected ? theme.forecast : palette.line }
        })),
        lineStyle: chartLine(theme, palette.line),
        areaStyle: zeroBased ? { color: palette.area } : undefined,
        // Le interruzioni di serie e il filo della nota (che porta il suo stile sul primo estremo).
        z: 3,
        // Spento esplicitamente quando il nome passa nella legenda: setOption fonde, e un endLabel
        // lasciato undefined resterebbe quello del disegno largo di prima.
        endLabel:
          seriesName && !namesInKey
            ? { show: true, distance: 6, formatter: seriesName, ...chartName(theme, true), ...textHalo(theme) }
            : seriesName
              ? { show: false }
              : undefined,
        labelLayout: seriesName && !namesInKey ? { moveOverlap: "shiftY" } : undefined,
        markLine: markLines.length
          ? {
              silent: true,
              symbol: "none",
              label: { show: false },
              lineStyle: seriesBreak(theme),
              data: markLines
            }
          : undefined,
        markArea: markAreas(),
        // Il punto dell'anno scelto si disegna sempre. Con molti anni e poco spazio (a 390px, 34
        // anni) ECharts dirada i simboli della linea (showAllSymbol "auto": ne restavano 7) e
        // quello dell'anno scelto spariva finché il lettore non toccava il grafico.
        // La nota prima del punto scelto: se cadono sullo stesso anno, il punto scelto sta sopra.
        markPoint: { data: [...firstMarker(), ...(notes?.points ?? []), ...selectedMarker()] }
      },
      {
        // Gli anni in euro come pubblicati quando la rivalutazione è accesa: tratteggiati, "non
        // un'osservazione ordinaria" nella grammatica dei grafici. C'è sempre, anche vuota, così
        // spegnendo la rivalutazione la serie si svuota invece di restare disegnata.
        id: "timeline-uncovered",
        type: "line",
        symbol: "circle",
        connectNulls: false,
        data: points.map(item => ({
          value: uncovered(item.year) && isFiniteValue(item.value) ? item.value : null,
          symbolSize: pointSize(theme, pointRole(item)),
          itemStyle: item.year === selectedYear ? selectedPoint(theme, dark) : { color: palette.line }
        })),
        lineStyle: chartLine(theme, palette.line, "series", "dashed")
      },
      {
        // La serie di contesto (UE-27): grigia, tratteggiata, sottile, sotto la principale. Sempre
        // presente, anche vuota, come la serie qui sopra: togliendola la tela si svuota da sé.
        id: "timeline-reference",
        type: "line",
        silent: true,
        showSymbol: false,
        connectNulls: false,
        z: 2,
        data: reference ? years.map(year => referenceValue(year)) : [],
        lineStyle: chartLine(theme, theme.aggregateGrey, "peer", "dashed"),
        endLabel:
          reference && !namesInKey
            ? { show: true, distance: 6, formatter: reference.name, ...chartName(theme, false, theme.aggregateGrey), ...textHalo(theme) }
            : reference
              ? { show: false }
              : undefined,
        labelLayout: reference && !namesInKey ? { moveOverlap: "shiftY" } : undefined
      }
    ]
  });
  // La riga che spiega il tratteggio, sopra la tela: nasce solo quando serve (rivalutazione
  // accesa su una serie che l'indice non copre tutta) e si svuota quando non serve più.
  const coverageText = money ? inflationCoverageNote(ctx, years) : "";
  const coverageNode = (tools ?? stageNode)?.querySelector(":scope > .timeline-price-coverage");
  if (coverageText && !(coverageNode instanceof HTMLElement)) {
    const note = document.createElement("p");
    note.className = "timeline-price-coverage";
    note.textContent = coverageText;
    if (tools) tools.prepend(note);
    else container.before(note);
  } else if (coverageNode instanceof HTMLElement) {
    coverageNode.textContent = coverageText;
    coverageNode.hidden = !coverageText;
  }
  const sibling = tools ? tools.querySelector(":scope > .timeline-compare") : container.nextElementSibling;
  const panel = sibling?.classList.contains("timeline-compare")
    ? mustBe(sibling, HTMLElement, "pannello di confronto")
    : createComparePanel(ctx, container, tools);
  // La tabella dei valori, anno per anno dal più recente: nei dettagli della scheda leggera, dove la
  // annuncia anche il nome del grafico per lo screen reader.
  if (tools) {
    const table = valuesTable(points, valueLabel, tableFormat, uncovered, reference);
    if (table !== chartState.table) {
      chartState.table = table;
      const host = tools.querySelector(":scope > .card-table") ?? tools.appendChild(document.createElement("div"));
      host.className = "card-table";
      host.innerHTML = table;
      // Sul telefono un titolo di colonna lungo («Autorizzati dallo Stato») fa scorrere la tabella di
      // lato: il bordo destro sfuma finché c'è altro da vedere, come nelle tabelle delle pagine.
      if (host instanceof HTMLElement) bindScrollEdge(host);
    }
  }
  if (dark) panel.classList.add("dark");
  const renderCompare = (updateChart: boolean): void => {
    const meta = chartState.binding;
    const compare = ctx.chartCompare.get(container);
    const summary = compare ? compareSummary(ctx, meta.points, compare.from, compare.to, meta) : null;
    panel.hidden = !summary;
    if (summary) panel.innerHTML = `<div>${summary}</div><button type="button" data-compare-clear aria-label="${t`Azzera il confronto`}">×</button>`;
    // Si scrive solo quando la frase cambia: renderCompare gira anche al passaggio del puntatore.
    const status = panel.nextElementSibling;
    const spoken = summary ? (panel.firstElementChild?.textContent ?? "") : "";
    if (status instanceof HTMLElement && status.matches("[data-compare-status]") && status.textContent !== spoken) status.textContent = spoken;
    if (chartState.controls)
      mountYearControls(chartState.controls, {
        years: meta.years,
        selected: meta.selectedYear,
        compare: compare ?? null,
        onSelect: meta.onSelectYear,
        chips: tools === null,
        onCompare: range => {
          if (range) ctx.chartCompare.set(container, range);
          else ctx.chartCompare.delete(container);
          chartState.renderCompare();
        }
      });
    if (chartState.key) {
      const url = new URL(window.location.href);
      writeChartCompare(url.searchParams, chartState.key, meta.years, compare ?? null);
      if (url.href !== window.location.href) window.history.replaceState(null, "", url);
    }
    if (updateChart) chart.setOption({ series: [{ markArea: markAreas() }] });
  };
  chartState.renderCompare = () => {
    renderCompare(true);
  };
  // La configurazione completa qui sopra ha già la fascia del confronto: ridisegnarla a ogni
  // anno scelto ripeterebbe il lavoro della libreria per niente.
  renderCompare(false);
  if (!chartState.bound) {
    chartState.bound = true;
    // Prima di un cambio di lingua, di Condividi o dopo un tocco la pagina chiede alle schede di
    // scrivere il loro stato: il grafico scrive l'anno che mostra (readChartYear, qui sopra, lo rilegge).
    if (chartState.key && onSelectYear)
      document.addEventListener("capturepagestate", () => {
        if (!container.isConnected) return;
        const meta = chartState.binding;
        const url = new URL(window.location.href);
        // Una pagina che scrive già l'anno col suo ?anno= (/ricchezza) non lo ritrova ripetuto.
        const own = url.searchParams.get("anno") === String(meta.selectedYear);
        writeChartYear(url.searchParams, chartState.key, meta.years, own ? null : meta.selectedYear);
        if (url.href !== window.location.href) window.history.replaceState(window.history.state, "", url);
      });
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
      // Nella scheda leggera il riquadro del confronto sta nei dettagli: il trascinamento li apre.
      openDetails();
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
    // Un tocco o un clic sul grafico è una scelta come un anno della fila: va nell'URL subito. Il
    // puntatore che passa sopra no (updateAxisPointer qui sotto non scrive niente).
    container.addEventListener("pointerup", event => {
      const tapped = dragOrigin !== null && !chartState.dragging;
      const index = tapped && anatomy ? indexAt(event) : null;
      endDrag(event);
      const meta = chartState.binding;
      const year = index === null ? undefined : meta.years[index];
      if (year === undefined || !meta.onSelectYear) return;
      if (year !== meta.selectedYear) meta.onSelectYear(year);
      document.dispatchEvent(new Event("capturepagestate"));
    });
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
          // Senza un anno scelto il confronto partirebbe dall'anno -1, che non esiste.
          if (!compare && index < 0) return;
          const from = compare?.from ?? index;
          const current = compare?.to ?? index;
          const to = event.key === "ArrowLeft" ? Math.max(0, current - 1) : Math.min(meta.years.length - 1, current + 1);
          if (to === from && !compare) return;
          ctx.chartCompare.set(container, { from, to });
          chartState.renderCompare();
          openDetails();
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
        if (anatomy) document.dispatchEvent(new Event("capturepagestate"));
      });
    }
    new ResizeObserver(() => {
      chart.resize();
      // Passata la soglia di --chart-narrow (un telefono girato, una finestra allargata) i nomi
      // delle linee cambiano posto: si rifà il disegno, con lo spazio a destra giusto.
      const state = ctx.chartTimeLines.get(container);
      const names = [options.seriesName ?? "", options.reference?.name ?? ""].filter(name => name !== "");
      if (state && state.namesInKey !== endNames(siteTheme(), names, container.clientWidth).inKey) state.redraw();
    }).observe(container);
  }
  const currentPoint = points.find(item => item.year === selectedYear);
  // Senza un anno selezionato lo screen reader non deve annunciare "null": si dice che il
  // dato manca, come ovunque nel portale.
  const currentValue =
    currentPoint && isFiniteValue(currentPoint.value)
      ? `${formatValue(currentPoint.value)}${uncovered(currentPoint.year) ? ` · ${uncoveredNote}` : ""}`
      : t`dato non disponibile`;
  container.setAttribute("aria-valuetext", selectedYear === null ? t`dato non disponibile` : `${selectedYear}: ${currentValue}`);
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

// Stage dei playground basato su ECharts: il markup resta stabile tra i render della stessa
// scena, così il factory riusa il contenitore e l'istanza si aggiorna con setOption.
// Con l'anatomia delle schede il grafico viene prima e il suggerimento dopo, sotto la fila degli
// anni: sul telefono il grafico entra nella prima schermata, e il suggerimento spiega i comandi
// che il lettore ha appena visto invece di anticiparli.
export function echartsStage(ariaLabel: string, anatomy = false): string {
  const hint = `<p class="analysis-play-hint"><span aria-hidden="true">↔</span> ${t`Scegli un anno · trascina da un anno all’altro per confrontarli`}</p>`;
  const chart = `<div class="stage-echart analysis-echart" role="img" aria-label="${escapeHtml(ariaLabel)}"></div>`;
  return anatomy ? chart + hint : hint + chart;
}

// Il palco della scheda leggera (D38): il grafico da solo, senza il suggerimento sopra o sotto.
// Come si sceglie un anno lo dice la didascalia della prima scheda della pagina e il nome del grafico.
export function lightChartStage(ariaLabel: string): string {
  return `<div class="stage-echart analysis-echart" role="img" aria-label="${escapeHtml(ariaLabel)}"></div>`;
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

// Composizioni interattive: il totale ufficiale precede le componenti, ognuna su una riga.
// I pulsanti usano la delega data-stage-key del playground: niente istanza ECharts o legenda doppia.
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

interface CompositionEntry extends StackItem {
  readonly selectable: boolean;
}

// Floating point sui valori in euro può lasciare pochi centesimi dopo la somma; questo margine
// copre solo l'aritmetica binaria, non differenze sostanziali da nascondere al lettore.
function compositionTolerance(total: number): number {
  return Math.max(0.005, Math.abs(total) * Number.EPSILON * 16);
}

export function stackedBarStage(items: readonly StackItem[], total: number, selected: string | undefined, key = "focus", totalLabel = t`Totale`): string {
  const sum = items.reduce((value, item) => value + item.value, 0);
  const difference = total - sum;
  const tolerance = compositionTolerance(total);
  const composition = total > 0 && Number.isFinite(total) && items.every(item => Number.isFinite(item.value) && item.value >= 0) && difference >= -tolerance;
  const entries: readonly CompositionEntry[] = [
    { key: "total", label: totalLabel, value: total, selectable: false },
    ...items.map(item => ({ ...item, selectable: true })),
    ...(composition && difference > tolerance
      ? [{ key: "difference", label: t`Differenza dal totale (calcolo del portale)`, value: difference, selectable: false }]
      : [])
  ];
  const geometry = composition
    ? waterfallRows(
        total,
        entries.slice(1).map(item => item.value),
        total
      )
    : [];
  const limit = symmetricLimit(entries.map(item => item.value));
  const rows = entries
    .map((item, index) => {
      const figure = composition
        ? `${escapeHtml(formatCompactMoney(item.value))} <small>· ${decimalFormatter.format((item.value / total) * 100)}%</small>`
        : escapeHtml(formatCompactMoney(item.value));
      const row = geometry[index];
      const signed = halfWidths(item.value, limit);
      const track = composition
        ? `<span class="bar-row-track waterfall-track" aria-hidden="true"><span class="waterfall-gap" style="width:${widthStyle(row?.offset ?? 0)}"></span><span class="bar-row-bar ${index === 0 ? "is-answer" : "is-context"}" style="width:${widthStyle(row?.width ?? 0)}"></span></span>`
        : `<span class="bar-row-track gap-row-track" aria-hidden="true"><span class="gap-row-half"><span class="gap-row-bar" style="width:${widthStyle(signed.negative)}"></span></span><span class="gap-row-half"><span class="gap-row-bar" style="width:${widthStyle(signed.positive)}"></span></span></span>`;
      const content = `<span class="bar-row-name">${escapeLabel(item.short ?? item.label)}</span><span class="bar-row-figure">${figure}</span>${track}`;
      return item.selectable
        ? `<li><button type="button" class="bar-row" data-stage-key="${escapeHtml(key)}" data-stage-value="${escapeHtml(item.key)}" aria-pressed="${item.key === selected}">${content}</button></li>`
        : `<li class="bar-row bar-row-static">${content}</li>`;
    })
    .join("");
  const axis = composition
    ? `<div class="chart-scale"><p class="chart-axis-title">${t`Quota del totale (%)`}</p><p class="bar-scale" aria-hidden="true"><span>0</span><span>25</span><span>50</span><span>75</span><span>100%</span></p></div>`
    : `<div class="chart-scale"><p class="chart-axis-title">${t`Importo (euro)`}</p><p class="bar-scale" aria-hidden="true"><span>${escapeHtml(formatCompactMoney(-limit))}</span><span>0</span><span>${escapeHtml(formatCompactMoney(limit))}</span></p></div>`;
  const note = composition
    ? t`Quote e differenza dal totale sono calcoli del portale. Gli importi mostrati sono arrotondati. Tocca una voce per leggerne il dettaglio.`
    : t`Le voci sono mostrate come confronto: non formano una composizione positiva del totale. Gli importi mostrati sono arrotondati.`;
  return `<div class="stack-board"><ul class="bar-rows answer-bars" aria-label="${composition ? t`Totale e componenti` : t`Totale e confronto per voce`}">${rows}</ul>${axis}<p class="bar-list-note">${note}</p></div>`;
}

// Chi ha fatto le quote sulle barre: il portale (il caso comune) o la fonte stessa.
export type CategorySharesFrom = "portal" | "source";

// Le cifre di un grafico a voci che non è una scomposizione (i guadagni simulati della ricchezza):
// la scritta sulla barra, il valore nel pulsante della voce, la riga sotto le barre e la frase per
// lo screen reader, che riceve l'elenco «voce valore» delle barre.
export interface CategoryBarFigures {
  readonly bar: (item: CategoryBarItem) => string;
  readonly button: (item: CategoryBarItem) => string;
  readonly note: string;
  readonly aria: (values: string) => string;
}

// Le scelte di un grafico a voci, tutte facoltative. key è il nome della scelta che i pulsanti
// scrivono ("slice"); base il cento per cento delle barre quando la fonte pubblica il totale a parte
// (o il fondo scala fisso di un grafico che non è una scomposizione); sharesFrom chi ha fatto le
// quote; figures le cifre di un grafico che non mostra quote.
export interface CategoryBarOptions {
  readonly key?: string;
  readonly base?: number;
  readonly sharesFrom?: CategorySharesFrom;
  readonly figures?: CategoryBarFigures;
}

// La quota di una voce sul totale delle barre, come la si legge sulla barra.
function categoryShare(item: CategoryBarItem, total: number): string {
  return `${decimalFormatter.format(breakdownShare(item.value, total))}%`;
}

// Barre orizzontali ECharts per la scomposizione in categorie (finanziamento pensioni,
// strumenti/detentori/durate del debito). Ogni cifra ha un posto solo: la quota sulla barra, con
// la riga sotto che dice che è un calcolo del portale; l'importo nel pulsante della voce; il
// riquadro spiega la voce scelta senza ripetere né l'una né l'altro. Prima la stessa cifra
// compariva fino a quattro volte in una scheda. Il tocco su una barra o sul suo pulsante sceglie
// la voce.
// base è il cento per cento delle barre: di solito la somma delle voci, ma quando la fonte pubblica
// il totale a parte (il patrimonio di tutte le famiglie, con le quote delle fasce arrotondate che
// sommano a 99,9) le barre si misurano su quello, così la barra dice la stessa quota della risposta.
// Il conto sta in breakdown.ts, lo stesso delle risposte delle schede, provato sotto Node.
// sharesFrom dice chi ha fatto le quote: di solito il portale, che divide gli importi pubblicati;
// "source" quando le barre ridanno le quote che la fonte stessa pubblica (le fasce della ricchezza),
// e chiamarle un calcolo del portale sarebbe dire il falso sulla loro origine. Con figures le barre
// non mostrano quote ma le cifre che la scheda sceglie, e la riga sotto le barre dice quali.
export function categoryBarStage(items: readonly CategoryBarItem[], selected: CategoryBarItem, ariaLabel: string, options: CategoryBarOptions = {}): string {
  const { key = "slice", base, sharesFrom = "portal", figures } = options;
  const total = breakdownTotal(
    items.map(item => item.value),
    base
  );
  const barText = (item: CategoryBarItem): string => (figures ? figures.bar(item) : categoryShare(item, total));
  const buttonText = (item: CategoryBarItem): string => (figures ? figures.button(item) : formatCompactMoney(item.value));
  // Il grafico ECharts è un'immagine sola: senza questi pulsanti la scelta di una voce passerebbe
  // solo dal click, e l'importo non si leggerebbe da nessuna parte.
  const legend = items
    .map(
      item =>
        `<button type="button" data-stage-key="${escapeHtml(key)}" data-stage-value="${escapeHtml(item.key)}" aria-pressed="${item.key === selected.key}"><b>${escapeLabel(item.short ?? item.label)}</b><span>${escapeHtml(buttonText(item))}</span></button>`
    )
    .join("");
  // Chi usa uno screen reader sente le quote dall'immagine, come chi guarda le legge sulle barre.
  const shares = items.map(item => `${item.short ?? item.label} ${barText(item)}`).join(", ");
  const sharesText = sharesFrom === "source" ? t`Quote come le pubblica la fonte: ${shares}.` : t`Quote sul totale, calcolo del portale: ${shares}.`;
  const note = figures ? figures.note : sharesFrom === "source" ? t`Quote come le pubblica la fonte.` : t`Quote sul totale: calcolo del portale.`;
  const label = figures
    ? `${ariaLabel}. ${figures.aria(shares)}`
    : `${ariaLabel}. ${sharesText} ${t`Ogni voce è anche un pulsante qui sotto, con il suo importo.`}`;
  // Sullo schermo largo i pulsanti stanno su una riga fino a cinque voci, oltre su due righe pari
  // (sei: 3+3, sette: 4+3), invece di lasciarne uno da solo sotto gli altri (4+1).
  const columns = items.length <= 5 ? items.length : Math.ceil(items.length / 2);
  return `<div class="stage-echart analysis-echart stage-echart-bars" role="img" aria-label="${escapeHtml(label)}" style="height:${items.length * 52 + 30}px"></div><p class="bar-list-note">${note}</p><div class="bar-list-legend" style="--bar-columns:${columns}">${legend}</div><div class="bar-list-detail"><p>${escapeHtml(selected.label)}</p></div>`;
}

// Le scelte dell'elenco per voci della scheda leggera. selected è la voce che il lettore ha toccato
// (null finché non ne tocca una: nessuna riga premuta). Ogni riga porta quota e importo
// («34,3% · 1.063,2 mld €»).
// Prima del tocco un colore solo per tutte le barre, poi --selected per la voce scelta (D17).
export interface CategoryListOptions {
  readonly ariaLabel: string;
  readonly selected: string | null;
  readonly key?: string;
  readonly base?: number;
  // La cifra della riga quando non è una quota del totale (facoltativa): la simulazione delle case
  // su /ricchezza scrive il guadagno in euro, e la barra resta in proporzione a base. Senza, la riga
  // dice «% · €» come sempre.
  readonly figure?: (item: CategoryBarItem) => string;
}

// L'elenco per voci della scheda leggera (D38): una riga per voce con il nome, la cifra e la barra
// sulla stessa riga, e la riga stessa è il pulsante. Prima c'erano le barre disegnate da ECharts e
// sotto un secondo elenco di pulsanti con gli stessi nomi. HTML e non tela: si legge, si tocca e si
// sente con lo screen reader senza un doppione. Toccare una riga (data-stage-detail) la sceglie e
// apre i dettagli, dove sta la spiegazione della voce. Il cento per cento delle barre è lo stesso di
// categoryBarStage (breakdown.ts).
export function categoryListStage(items: readonly CategoryBarItem[], options: CategoryListOptions): string {
  const { ariaLabel, selected, key = "slice", base, figure: rowFigure } = options;
  const total = breakdownTotal(
    items.map(item => item.value),
    base
  );
  const rows = items
    .map(item => {
      const share = breakdownShare(item.value, total);
      // La quota in inchiostro, l'importo dopo il punto in grigio (.bar-row-figure small): si legge
      // prima la quota, che è la risposta.
      const figure = rowFigure
        ? escapeHtml(rowFigure(item))
        : `${escapeHtml(categoryShare(item, total))} <small>· ${escapeHtml(formatCompactMoney(item.value))}</small>`;
      const width = Math.max(0, Math.min(100, share));
      return `<li><button type="button" class="bar-row" data-stage-key="${escapeHtml(key)}" data-stage-value="${escapeHtml(item.key)}" data-stage-detail aria-pressed="${item.key === selected}"><span class="bar-row-name">${escapeLabel(item.short ?? item.label)}</span><span class="bar-row-figure">${figure}</span><span class="bar-row-track" aria-hidden="true"><span class="bar-row-bar" style="width:${width.toFixed(2)}%"></span></span></button></li>`;
    })
    .join("");
  return `<ul class="bar-rows" aria-label="${escapeHtml(ariaLabel)}">${rows}</ul>`;
}

export function mountCategoryBars(
  ctx: AppContext,
  stage: HTMLElement,
  items: readonly CategoryBarItem[],
  selectedKey: string | undefined,
  onSelectKey: (key: string) => void,
  options: CategoryBarOptions = {}
): void {
  const { base, figures } = options;
  const node = stage.querySelector(".stage-echart");
  if (node === null) return;
  const library = echartsLibrary();
  if (!library) {
    // Con le stesse opzioni: senza la base pubblicata le quote si rifacevano sul loro totale
    // (100,1 su /ricchezza) e la barra diceva 60,3% mentre la risposta diceva 60,4% (D29).
    drawWhenEchartsArrives(node, () => {
      mountCategoryBars(ctx, stage, items, selectedKey, onSelectKey, options);
    });
    return;
  }
  const container = mustBe(node, HTMLElement, ".stage-echart");
  const chart = chartFor(library, container);
  const theme = siteTheme();
  // Lo stesso cento per cento di categoryBarStage: le barre e l'elenco letto dallo screen reader
  // devono dire la stessa quota.
  const total = breakdownTotal(
    items.map(item => item.value),
    base
  );
  // Sotto la soglia stretta le barre si assottigliano (--chart-bar-compact): attraversandola, il
  // ResizeObserver qui sotto ridisegna con lo spessore nuovo. La zona di tocco prende lo stesso
  // spessore, così resta sovrapposta alla barra che copre (barGap "-100%").
  const narrow = container.clientWidth > 0 && container.clientWidth < theme.chart.narrow;
  const thickness = barThickness(theme, container.clientWidth);
  chart.setOption({
    animation: false,
    grid: { left: 8, right: 12, top: 8, bottom: 8, containLabel: true },
    xAxis: { type: "value", show: false, max: total },
    yAxis: {
      type: "category",
      inverse: true,
      data: items.map(item => item.short ?? item.label),
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: chartName(theme, true)
    },
    tooltip: { show: false },
    series: [
      {
        type: "bar",
        barWidth: thickness,
        cursor: "pointer",
        showBackground: true,
        // La traccia è il totale, cioè il cento per cento: stessa punta della barra, fondo dritto.
        backgroundStyle: { color: theme.trackFill, borderRadius: barRadius(theme, total) },
        data: items.map(item => {
          // L'etichetta sta fuori a destra, tranne sulle barre che occupano quasi tutta la
          // traccia, dove fuori non ci starebbe. Il confronto è sul totale, cioè sul fondo
          // scala dell'asse: misurandolo sulla barra più lunga, una barra al 20% del totale
          // finiva "dentro" pur essendo lunga pochi pixel, e a 390px l'importo si sovrapponeva
          // al nome della voce (")0,0%" su "Banche italiane").
          const inside = item.value / total > 0.72;
          // La barra scelta è --selected, e la cifra scritta dentro prende --on-selected: sono due
          // riempimenti diversi, e nel tema scuro restano due.
          const selected = item.key === selectedKey;
          return {
            value: item.value,
            itemStyle: { color: selected ? theme.selected : theme.primary, borderRadius: barRadius(theme, item.value) },
            label: {
              position: inside ? "insideRight" : "right",
              color: inside ? (selected ? theme.onSelected : theme.onPrimary) : theme.ink,
              distance: inside ? 10 : 5
            }
          };
        }),
        label: {
          show: true,
          ...chartName(theme, true),
          formatter: (params: EChartsLabelParams): string => {
            // Barra senza voce corrispondente: resta senza etichetta, meglio muta che finta.
            const item = items[params.dataIndex];
            if (!item) return "";
            // Sulla barra la quota, a ogni larghezza: l'importo sta nel pulsante della voce, sotto.
            // Con figures, la cifra che la scheda ha scelto per la barra.
            return figures ? figures.bar(item) : categoryShare(item, total);
          }
        }
      },
      {
        // Zona invisibile sopra la barra, lunga quanto la traccia: con il mouse la manina compare
        // anche accanto a una barra corta. Il tocco non passa di qui (vedi lo strato di disegno).
        type: "bar",
        barWidth: thickness,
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
      mountCategoryBars(ctx, stage, items, selectedKey, onSelectKey, options);
    }
  });
  if (!barsBound) {
    // Il bersaglio è tutta la riga, dal nome alla fine della traccia, qualunque sia lo spessore
    // della barra (18px sotto --chart-narrow): una voce dell'1,8% si sceglie toccando un punto
    // qualsiasi della sua riga, alta circa 52px. Lo strato di disegno raccoglie il tocco ovunque;
    // il punto si porta sullo zero dell'asse dei valori, dentro la griglia, e se ne tiene solo
    // l'altezza, che dice la riga. Come in regioni.ts, sopra e sotto le righe non succede niente.
    chart.getZr().on("click", event => {
      // Stessa guardia della barra a tasselli: senza stato il tocco non fa nulla.
      const meta = ctx.chartCategoryBars.get(container);
      if (!meta) return;
      const point: readonly [number, number] = [chart.convertToPixel({ xAxisIndex: 0 }, 0) + 1, event.offsetY];
      if (!chart.containPixel({ gridIndex: 0 }, point)) return;
      const coords = chart.convertFromPixel({ seriesIndex: 0 }, point);
      const item = coords ? meta.items[Math.round(coords[1])] : undefined;
      if (!item) return;
      // Sul telefono un tocco arriva due volte: dal touchend, che lo strato di disegno trasforma in
      // click, e dal click che il browser simula subito dopo. La scelta ridisegna la scena con un
      // grafico nuovo, spostato di qualche pixel, e il click simulato ci cadeva sopra scegliendo la
      // riga accanto. Annullato il touchend, il browser non lo simula.
      if (event.event?.type === "touchend") event.event.preventDefault();
      // La scena si ridisegna dopo il giro dell'evento: rifatta durante il click, lo strato di
      // disegno continuava a consegnarlo al grafico appena buttato, che lanciava un errore.
      window.setTimeout(() => {
        meta.onSelectKey(item.key);
      }, 0);
    });
    new ResizeObserver(() => {
      // Quando la scena cambia il contenitore esce dal DOM ma l'osservatore scatta
      // un'ultima volta (larghezza 0): senza questa guardia rimonterebbe i dati della
      // scena vecchia sopra il grafico nuovo, che vive in un contenitore diverso.
      if (!container.isConnected) return;
      chart.resize();
      // Ruotando il telefono o ridimensionando la finestra il formato delle etichette
      // (solo percentuale vs importo completo) va ricalcolato.
      const isNarrow = container.clientWidth > 0 && container.clientWidth < siteTheme().chart.narrow;
      const meta = ctx.chartCategoryBars.get(container);
      if (isNarrow !== meta?.narrow) meta?.remount();
    }).observe(container);
  }
}

// ---------------------------------------------------------------------------
// Il commutatore «Come pubblicato / Rivalutato a oggi» dentro le schede
// ---------------------------------------------------------------------------

export interface EuroSwitchOptions {
  // Che cosa mostra la scheda. null quando la scena non lo dichiara: niente interruttore e niente
  // frase, perché non si afferma una cosa che nessuno ha detto.
  readonly kind: SceneAmounts | null;
  // Acceso o spento adesso. Lo stato non vive qui: è uno per pagina e sta in AppState.valueMode.
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
}

// «Come pubblicato / Rivalutato a oggi»: lo stesso commutatore a due voci del resto del sito, con le
// stesse parole (una parola per idea: «In euro di oggi» era un secondo nome per la stessa cosa). Vale
// per tutte le schede in euro della pagina, e la frase accanto lo dice prima del tocco: sembra un
// comando della scheda, e non lo è. Sta sotto la riga di lettura, dove il lettore sta già guardando
// le cifre che cambia. Sulle schede in quota o in conteggio al suo posto c'è la riga che dice perché
// non c'è, invece di un comando spento che non si capisce.
export function mountEuroSwitch(host: HTMLElement | null, options: EuroSwitchOptions): void {
  if (!host) return;
  const { kind, checked, onChange } = options;
  if (kind === null) {
    host.replaceChildren();
    host.hidden = true;
    // Il segno dice che cosa c'è dentro: svuotato l'ospite, lasciarlo a "euro" farebbe credere al
    // giro dopo che l'interruttore ci sia ancora, e la ricerca di .euro-switch si fermerebbe.
    delete host.dataset["euroHost"];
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
        : t`Questa scheda conta persone, non euro: l’inflazione non la cambia.`;
    return;
  }
  // Il markup si scrive una volta sola: le schede si ridisegnano a ogni movimento del puntatore
  // sul grafico, e riscriverlo porterebbe via il fuoco dall'interruttore appena premuto.
  if (host.dataset["euroHost"] !== "euro") {
    host.dataset["euroHost"] = "euro";
    host.classList.remove("euro-note");
    host.classList.add("euro-switch-row");
    host.innerHTML = `<div class="view-switch euro-switch" role="group" aria-label="${t`Valori della scheda: come pubblicati o rivalutati a oggi`}"><button type="button" data-euro-mode="nominal">${t`Come pubblicato`}</button><button type="button" data-euro-mode="real">${t`Rivalutato a oggi`}</button></div><small class="euro-switch-note">${t`Vale per tutte le schede in euro di questa pagina`}</small>`;
  }
  // La proprietà e non addEventListener: onChange arriva nuovo a ogni render mentre il markup
  // resta quello della prima volta, e un ascoltatore aggiunto una volta resterebbe legato al primo.
  host.onclick = (event): void => {
    const button = mustBe(event.target, Element, "bersaglio del click sul commutatore degli euro").closest("[data-euro-mode]");
    if (!(button instanceof HTMLElement)) return;
    const real = button.dataset["euroMode"] === "real";
    if (real !== checked) onChange(real);
  };
  const group = mustBe(host.querySelector(".euro-switch"), HTMLElement, ".euro-switch");
  group.setAttribute("data-euro-state", checked ? "real" : "nominal");
  group.querySelectorAll("[data-euro-mode]").forEach(node => {
    const button = mustBe(node, HTMLButtonElement, "voce del commutatore degli euro");
    const active = (button.dataset["euroMode"] === "real") === checked;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
}
