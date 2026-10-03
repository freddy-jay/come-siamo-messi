// La pagina /in-un-grafico: i conti pubblici, un fatto alla volta. Sette schede leggere (D38),
// ognuna con il fatto come titolo, un grafico piccolo che mostra solo quel fatto, una riga di
// didascalia, «Dettagli, metodo e fonte» e il link alla pagina che lo racconta per intero.
//
// Titoli e didascalie sono già nell'HTML (scripts/build-leads.ts, dalle funzioni di
// insights-model.ts): qui si riscrivono uguali, si disegnano i grafici e si riempiono i dettagli.
// Le prime tre schede usano i tre snapshot che app.ts chiede all'avvio; le altre quattro stanno
// dietro «Altri quattro fatti» e i loro snapshot si chiedono solo quando il lettore lo apre, come
// gli esempi del vocabolario: chi non lo apre non li scarica.
//
// Arriva con import() da app.ts, solo su questa pagina. Non c'è stato a livello di modulo: le
// schede disegnate stanno nella mappa creata da mountInsights.
import { sharePage } from "./app/nav.ts";
import { initChart, keepChartFitted } from "./chart-frame.ts";
import {
  axisLine,
  barRadius,
  chartGrid,
  chartLine,
  chartName,
  chartTooltip,
  firstValueLabel,
  markedPoint,
  pointSize,
  seriesScale,
  valueAxis,
  type ValueAxisFormat,
  valueScale,
  yearAxisLabel,
  yearLabels,
  zeroLine
} from "./chart-theme.ts";
import { echartsFailed } from "./echarts.ts";
import type { EChartsAxisTooltipParams, EChartsItemTooltipParams, EChartsMarkPointItem, EChartsSeries } from "./echarts.ts";
import { assertNever, must, mustBe } from "./errors.ts";
import {
  type Insight,
  type InsightChart,
  type InsightColumn,
  type InsightId,
  type InsightLine,
  debtRankInsight,
  growthInsight,
  incomeInsight,
  insightsLead,
  interestInsight,
  regionsInsight,
  wealthInsight,
  workersInsight
} from "./insights-model.ts";
import { escapeHtml, numberFormat } from "./text.ts";
import { siteTheme } from "./theme.ts";
import {
  type ComeVaSnapshot,
  type EuropeWireSnapshot,
  type SnapshotGuard,
  type StateAccountSnapshot,
  type Translate,
  isIncomeSnapshot,
  isPensionsSnapshot,
  isTerritorialAccountsSnapshot,
  isWealthSnapshot
} from "./types.ts";

// I tre snapshot delle schede in vista, chiesti da app.ts all'avvio (src/site/page-start.ts).
export interface InsightsStart {
  readonly stateAccount: StateAccountSnapshot;
  readonly comeVa: ComeVaSnapshot;
  readonly europeDebt: EuropeWireSnapshot;
}

export interface InsightsOptions {
  readonly t: Translate;
  readonly locale: string;
  readonly fetchJson: <T>(path: string, guard: SnapshotGuard<T>) => Promise<T>;
}

// Quello che app.ts chiama dopo il montaggio: ridisegnare i grafici quando cambia il tema (ECharts
// cuoce i colori in setOption) o quando la libreria dei grafici arriva.
export interface InsightsPage {
  readonly redraw: () => void;
}

// La scheda nella pagina: l'articolo e le sue parti, cercate una volta.
interface CardParts {
  readonly card: HTMLElement;
  readonly title: HTMLElement;
  readonly caption: HTMLElement;
  readonly stage: HTMLElement;
  readonly body: HTMLElement;
}

function cardParts(root: HTMLElement, id: InsightId): CardParts {
  const card = mustBe(root.querySelector(`[data-insight="${id}"]`), HTMLElement, `scheda ${id}`);
  const part = (selector: string): HTMLElement => mustBe(card.querySelector(selector), HTMLElement, `${selector} della scheda ${id}`);
  return { card, title: part("h2"), caption: part("[data-insight-caption]"), stage: part("[data-insight-stage]"), body: part("[data-insight-body]") };
}

// --- le barre (HTML) -----------------------------------------------------------------------------
// L'elenco per voci della scheda leggera (categoryListStage) in forma ferma: le righe non sono
// pulsanti, perché qui non c'è niente da scegliere. Nome e cifra sulla stessa riga, la barra sotto,
// in primario la risposta e in grigio il contesto.
function barsMarkup(chart: Extract<InsightChart, { kind: "bars" }>, ariaLabel: string): string {
  const rows = chart.bars
    .map(bar => {
      const width = chart.scale > 0 ? Math.max(0, Math.min(100, (bar.value / chart.scale) * 100)) : 0;
      return `<li class="bar-row bar-row-static"><span class="bar-row-name">${escapeHtml(bar.label)}</span><span class="bar-row-figure">${escapeHtml(bar.figure)}</span><span class="bar-row-track" aria-hidden="true"><span class="bar-row-bar${bar.role === "context" ? " is-context" : ""}" style="width:${width.toFixed(2)}%"></span></span></li>`;
    })
    .join("");
  return `<ul class="bar-rows bar-rows-static" aria-label="${escapeHtml(ariaLabel)}">${rows}</ul>`;
}

// --- i grafici ECharts ---------------------------------------------------------------------------
function chartMarkup(ariaLabel: string): string {
  return `<div class="stage-echart analysis-echart" role="img" aria-label="${escapeHtml(ariaLabel)}"></div>`;
}

function unavailable(node: HTMLElement, t: Translate): void {
  node.innerHTML = `<p class="playground-empty">${t`Il grafico non è disponibile: le cifre sono nel titolo e nei dettagli.`}</p>`;
  node.classList.add("is-empty");
}

// La larghezza che serve a destra per scrivere le etichette in fondo alle linee: circa 7px per
// carattere a 12px, più lo stacco dalla linea.
function endLabelRoom(lines: readonly InsightLine[]): number {
  return Math.max(...lines.map(line => line.endLabel.length)) * 7 + 12;
}

function drawLines(node: HTMLElement, chart: Extract<InsightChart, { kind: "lines" }>, options: InsightsOptions): void {
  const { t, locale } = options;
  const instance = initChart<number>(node);
  if (instance === null) {
    if (echartsFailed()) unavailable(node, t);
    return;
  }
  keepChartFitted(instance, node);
  const theme = siteTheme();
  const last = chart.categories.length - 1;
  const value = numberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const tick = numberFormat(locale, { maximumFractionDigits: 1 });
  // L'asse dei valori e gli anni da chart-theme.ts: 3 o 4 righe, l'unità una volta in cima, il primo
  // anno, i decenni e l'ultimo.
  const axis: ValueAxisFormat = { unit: chart.unit, tick: tickValue => tick.format(tickValue), value: point => value.format(point) };
  const right = endLabelRoom(chart.lines);
  const plot = {
    width: Math.max(0, instance.getWidth() - right - 2 * theme.chart.labelGap - theme.chart.fontSize * 2),
    height: Math.max(0, instance.getHeight() - theme.chart.inset.top - 2 * theme.chart.labelGap - theme.chart.fontSize)
  };
  const answer = chart.lines.find(line => line.role === "answer");
  const scale = seriesScale(
    theme,
    answer ? answer.values : [],
    chart.lines.flatMap(line => line.values.filter((point): point is number => point !== null)),
    chart.zeroBased,
    axis,
    plot,
    answer?.startLabel != null
  );
  const shownYears = yearLabels(
    theme,
    chart.axisLabels.map((label, index) => ({ year: Number(label), at: index / Math.max(1, last) })),
    plot.width
  );
  const several = chart.lines.length > 1;
  const colorOf = (line: InsightLine): string => (line.role === "answer" ? theme.primary : theme.aggregateGrey);
  // Il primo e l'ultimo punto della risposta: il fatto confronta questi due.
  const ends = (line: InsightLine): readonly EChartsMarkPointItem[] => {
    const first = line.values[0],
      final = line.values[last];
    // Il primo valore scritto sotto il suo punto, come su ogni serie nel tempo (chart-theme.ts).
    const point = (index: number, at: number, label: string | null): EChartsMarkPointItem => ({
      coord: [index, at] as const,
      symbol: "circle",
      symbolSize: pointSize(theme, "series"),
      itemStyle: markedPoint(theme, colorOf(line)),
      label: label === null ? { show: false } : firstValueLabel(theme, label)
    });
    return [...(first == null ? [] : [point(0, first, line.startLabel)]), ...(final == null ? [] : [point(last, final, null)])];
  };
  const series = chart.lines.map((line): EChartsSeries => ({
    id: line.key,
    name: line.label,
    type: "line",
    z: line.role === "answer" ? 3 : 2,
    showSymbol: false,
    symbol: "circle",
    data: [...line.values],
    lineStyle: chartLine(theme, colorOf(line), line.role === "answer" ? (several ? "focus" : "series") : "peer", line.role === "answer" ? "solid" : "dashed"),
    itemStyle: { color: colorOf(line) },
    endLabel: {
      show: true,
      distance: 6,
      formatter: line.endLabel,
      ...chartName(theme, line.role === "answer", line.role === "answer" ? theme.ink : theme.muted)
    },
    labelLayout: { moveOverlap: "shiftY" },
    ...(line.role === "answer" ? { markPoint: { data: ends(line) } } : {})
  }));
  instance.setOption(
    {
      animation: false,
      grid: chartGrid(theme, { right }),
      tooltip: {
        ...chartTooltip(theme, "axis"),
        formatter: (params: readonly EChartsAxisTooltipParams[]): string => {
          const index = params[0]?.dataIndex ?? 0;
          const rows = [...chart.lines]
            .reverse()
            .map(line => {
              const point = line.values[index];
              return `${escapeHtml(line.label)}: <b>${point == null ? t`dato non disponibile` : `${value.format(point)}${chart.suffix}`}</b>`;
            })
            .join("<br>");
          return `<b>${escapeHtml(chart.pointLabels[index] ?? "")}</b><br>${rows}`;
        }
      },
      xAxis: {
        type: "category",
        data: [...chart.categories],
        boundaryGap: false,
        axisLine: axisLine(theme),
        axisTick: { show: false },
        axisLabel: {
          ...yearAxisLabel(theme),
          interval: (index: number) => shownYears.has(index),
          formatter: (_value: string, index: number) => chart.axisLabels[index] ?? ""
        }
      },
      yAxis: valueAxis(theme, scale, { unit: axis.unit, tick: axis.tick }),
      series
    },
    { notMerge: true }
  );
}

function drawColumns(node: HTMLElement, columns: readonly InsightColumn[], options: InsightsOptions): void {
  const { t } = options;
  const instance = initChart<number>(node);
  if (instance === null) {
    if (echartsFailed()) unavailable(node, t);
    return;
  }
  keepChartFitted(instance, node);
  const theme = siteTheme();
  const last = columns.length - 1;
  // L'asse dei miliardi: 3 o 4 righe con lo zero, «mld €» una volta in cima.
  const tick = numberFormat(options.locale, { maximumFractionDigits: 1 });
  const scale = valueScale(Math.min(...columns.map(column => column.value)), Math.max(...columns.map(column => column.value)));
  instance.setOption(
    {
      animation: false,
      grid: chartGrid(theme, { top: 28, bottom: 28 }),
      tooltip: {
        ...chartTooltip(theme, "item"),
        formatter: (params: EChartsItemTooltipParams & { readonly dataIndex: number }): string => {
          const column = columns[params.dataIndex];
          return column ? `${escapeHtml(column.label)}: <b>${escapeHtml(column.figure)}\u00a0${t`mld €`}</b>` : "";
        }
      },
      xAxis: { type: "category", data: columns.map(column => column.label), axisLine: { show: false }, axisTick: { show: false }, axisLabel: { show: false } },
      yAxis: valueAxis(theme, scale, { unit: t`mld €`, tick: tickValue => tick.format(tickValue) }),
      series: [
        {
          type: "bar",
          barCategoryGap: "25%",
          data: columns.map((column, index) => ({
            value: column.value,
            itemStyle: { color: column.role === "answer" ? theme.primary : theme.aggregateGrey, borderRadius: barRadius(theme, column.value, "vertical") },
            label: column.named
              ? {
                  show: true,
                  position: column.value < 0 ? "bottom" : "top",
                  align: index === 0 ? "left" : index === last ? "right" : "center",
                  distance: 4,
                  formatter: `${column.label} ${column.figure}`,
                  ...chartName(theme, true)
                }
              : { show: false }
          })),
          markLine: zeroLine(theme, "y")
        }
      ]
    },
    { notMerge: true }
  );
}

function drawChart(parts: CardParts, insight: Insight, options: InsightsOptions): void {
  const node = parts.stage.querySelector(".stage-echart");
  if (!(node instanceof HTMLElement)) return;
  const { chart } = insight;
  switch (chart.kind) {
    case "bars":
      return;
    case "lines":
      drawLines(node, chart, options);
      return;
    case "columns":
      drawColumns(node, chart.columns, options);
      return;
    default:
      assertNever(chart, "forma del grafico di una scheda");
  }
}

function stageMarkup(insight: Insight): string {
  const { chart } = insight;
  switch (chart.kind) {
    case "bars":
      return barsMarkup(chart, insight.ariaLabel);
    case "lines":
    case "columns":
      return chartMarkup(insight.ariaLabel);
    default:
      return assertNever(chart, "forma del grafico di una scheda");
  }
}

// --- i dettagli ----------------------------------------------------------------------------------
function detailsMarkup(insight: Insight, t: Translate): string {
  const method = `<div class="card-method-text">${insight.method.map(paragraph => `<p>${escapeHtml(paragraph)}</p>`).join("")}</div>`;
  const table = insight.table
    ? `<div class="card-table" tabindex="0" role="region" aria-label="${escapeHtml(insight.table.caption)}"><table><caption>${escapeHtml(insight.table.caption)}</caption><thead><tr>${insight.table.head
        .map(cell => `<th scope="col">${escapeHtml(cell)}</th>`)
        .join("")}</tr></thead><tbody>${insight.table.rows
        .map(
          row => `<tr>${row.map((cell, index) => (index === 0 ? `<th scope="row">${escapeHtml(cell)}</th>` : `<td>${escapeHtml(cell)}</td>`)).join("")}</tr>`
        )
        .join("")}</tbody></table></div>`
    : "";
  const links = insight.source.links
    .map(link => `<a href="${escapeHtml(link.url)}" target="_blank" rel="noreferrer">${escapeHtml(link.code)}&nbsp;↗</a>`)
    .join(t` e `);
  const source = `<p>${t`Fonte:`} ${escapeHtml(insight.source.label)} · ${links} · ${escapeHtml(insight.source.date)}</p>`;
  return `${method}${table}<footer class="playground-foot">${source}<button type="button" class="playground-share" data-share-card="insight-${insight.id}">${t`Condividi`}</button></footer>`;
}

// --- la scheda -----------------------------------------------------------------------------------
function renderCard(parts: CardParts, insight: Insight, options: InsightsOptions): void {
  // Il titolo e la didascalia sono già nell'HTML, scritti dalle stesse funzioni: si toccano solo se
  // lo snapshot arrivato dice altro, così la pagina non si muove.
  if (parts.title.textContent !== insight.title) parts.title.textContent = insight.title;
  if (parts.caption.textContent !== insight.caption) parts.caption.textContent = insight.caption;
  parts.stage.innerHTML = stageMarkup(insight);
  parts.body.innerHTML = detailsMarkup(insight, options.t);
  parts.card.removeAttribute("aria-busy");
  drawChart(parts, insight, options);
}

function failCard(parts: CardParts, t: Translate): void {
  parts.stage.innerHTML = `<p class="playground-empty" role="alert">${t`I dati di questa scheda non sono disponibili in questo momento. Riprova ricaricando la pagina.`}</p>`;
  parts.card.removeAttribute("aria-busy");
}

const MORE_IDS = ["workers", "income", "wealth", "regions"] as const satisfies readonly InsightId[];

export function mountInsights(root: HTMLElement, start: InsightsStart, options: InsightsOptions): InsightsPage {
  const { t, locale } = options;
  const drawn = new Map<InsightId, { readonly parts: CardParts; readonly insight: Insight }>();
  const show = (id: InsightId, insight: Insight | null): void => {
    const parts = cardParts(root, id);
    if (insight === null) {
      failCard(parts, t);
      return;
    }
    renderCard(parts, insight, options);
    drawn.set(id, { parts, insight });
  };
  const lead = document.querySelector('[data-lead="insights"]');
  const leadText = insightsLead(t, locale, start.stateAccount);
  if (lead && leadText !== null && lead.textContent !== leadText) lead.textContent = leadText;
  show("interest", interestInsight(t, locale, start.stateAccount));
  show("growth", growthInsight(t, locale, start.comeVa));
  show("debtRank", debtRankInsight(t, locale, start.europeDebt));

  // Le altre quattro schede: i dati si chiedono la prima volta che il dettaglio si apre (anche da un
  // link che punta a una di loro), i grafici si disegnano a dettaglio aperto, quando hanno una larghezza.
  const more = mustBe(root.querySelector("[data-insights-more]"), HTMLDetailsElement, "[data-insights-more]");
  let loading: Promise<void> | null = null;
  const loadMore = (): Promise<void> => {
    loading ??= Promise.all([
      options.fetchJson("/data/pensions.json", isPensionsSnapshot),
      options.fetchJson("/data/income.json", isIncomeSnapshot),
      options.fetchJson("/data/wealth.json", isWealthSnapshot),
      options.fetchJson("/data/territorial-accounts.json", isTerritorialAccountsSnapshot)
    ]).then(
      ([pensions, income, wealth, territorial]) => {
        show("workers", workersInsight(t, locale, pensions));
        show("income", incomeInsight(t, locale, income));
        show("wealth", wealthInsight(t, locale, wealth));
        show("regions", regionsInsight(t, locale, territorial));
      },
      (error: unknown) => {
        console.error(error);
        for (const id of MORE_IDS) failCard(cardParts(root, id), t);
      }
    );
    return loading;
  };
  more.addEventListener("toggle", () => {
    if (more.open) void loadMore();
  });
  // Un link condiviso a una scheda chiusa nel dettaglio la apre e ci porta il lettore.
  const target = window.location.hash.slice(1);
  if (MORE_IDS.some(id => `insight-${id}` === target)) {
    more.open = true;
    void loadMore().then(() => {
      document.getElementById(target)?.scrollIntoView({ block: "start" });
    });
  }

  // «Condividi»: l'indirizzo della pagina con l'ancora della scheda.
  root.addEventListener("click", event => {
    const button = event.target instanceof Element ? event.target.closest("[data-share-card]") : null;
    if (!(button instanceof HTMLButtonElement)) return;
    const url = new URL(window.location.href);
    url.hash = must(button.dataset["shareCard"], "data-share-card");
    sharePage(url.href, button);
  });

  return {
    redraw: () => {
      for (const { parts, insight } of drawn.values()) drawChart(parts, insight, options);
    }
  };
}
