// /risparmio-e-debito: frasi, cifre, barre e pile sono già nell'HTML (le scrive scripts/build-leads.ts da
// src/site/savings-debt-model.ts), e a dati arrivati la pagina le riscrive con le stesse funzioni, così
// segue lo snapshot anche quando l'HTML è indietro. Qui resta quello che ha bisogno del browser: le
// colonne degli anni della seconda domanda, il grafico a punti dei paesi della terza, le tabelle dei
// dettagli e i disegni che si scoprono allo scorrimento (src/site/reveal.ts).

import { LOCALE_TAG, t } from "./app/i18n.ts";
import { bindScrollEdge, cardTableMarkup, fittedChart } from "./chart-frame.ts";
import {
  axisLine,
  axisTicks,
  chartGrid,
  chartName,
  chartTooltip,
  gridLines,
  markedPoint,
  pointSize,
  timeAxisName,
  valueAxis,
  valueScale
} from "./chart-theme.ts";
import { echartsFailed, type EChartsScatterPoint } from "./echarts.ts";
import { gapColumnsMarkup } from "./gap-columns.ts";
import { writeLeads } from "./lead-writer.ts";
import { bindReveals } from "./reveal.ts";
import {
  countryName,
  countryPoints,
  foreignGaps,
  savingsDebtClasses,
  savingsDebtHeights,
  savingsDebtTables,
  savingsDebtTexts,
  savingsDebtWidths,
  type CountryPoint,
  type SavingsDebtData
} from "./savings-debt-model.ts";
import { escapeHtml, numberFormat } from "./text.ts";
import { siteTheme } from "./theme.ts";
import type { PlaygroundController } from "./types.ts";

function renderTexts(data: SavingsDebtData): void {
  writeLeads({
    texts: savingsDebtTexts(t, LOCALE_TAG, data),
    widths: savingsDebtWidths(data),
    heights: savingsDebtHeights(data),
    classes: savingsDebtClasses(data)
  });
}

function renderTables(data: SavingsDebtData): void {
  const tables = savingsDebtTables(t, LOCALE_TAG, data);
  for (const node of document.querySelectorAll("[data-sd-table]")) {
    if (!(node instanceof HTMLElement)) continue;
    const kind = node.dataset["sdTable"];
    const table =
      kind === "italy" ? tables.italy : kind === "area" ? tables.area : kind === "countries" ? tables.countries : kind === "assets" ? tables.assets : null;
    if (table === null) continue;
    node.innerHTML = cardTableMarkup(table);
    const box = node.querySelector(".card-table");
    if (box instanceof HTMLElement) bindScrollEdge(box);
  }
}

// La seconda domanda: una colonna per anno, sopra la riga quando l'estero ha prestato all'Italia, sotto
// quando l'Italia ha prestato all'estero (src/site/gap-columns.ts).
function renderColumns(data: SavingsDebtData): void {
  const node = document.getElementById("sd-history-chart");
  if (!(node instanceof HTMLElement)) return;
  node.innerHTML =
    gapColumnsMarkup(foreignGaps(data.sectors.balances.italy)) ??
    `<p class="playground-empty">${t`Il grafico non è disponibile: i valori sono nella tabella qui sotto.`}</p>`;
  node.closest(".chart-panel")?.removeAttribute("aria-busy");
}

// I paesi con il nome scritto accanto al punto: l'Italia, il debito più alto e più basso, il risparmio
// più alto e più basso, e la Germania, che nella discussione è l'esempio opposto. Gli altri si leggono
// passando sul punto o nella tabella.
function namedPoints(points: readonly CountryPoint[]): ReadonlySet<string> {
  const pick = (compare: (a: CountryPoint, b: CountryPoint) => number): string | undefined => [...points].sort(compare)[0]?.geo;
  return new Set(
    [
      "IT",
      "DE",
      pick((a, b) => b.debt - a.debt),
      pick((a, b) => a.debt - b.debt),
      pick((a, b) => b.saving - a.saving),
      pick((a, b) => a.saving - b.saving)
    ].filter((geo): geo is string => geo !== undefined)
  );
}

function drawCountries(node: HTMLElement, data: SavingsDebtData, redraw: () => void): void {
  const instance = fittedChart(node, redraw);
  if (instance === null) {
    if (echartsFailed()) {
      node.innerHTML = `<p class="playground-empty">${t`Il grafico non è disponibile in questo momento.`}</p>`;
      node.classList.add("is-empty");
    }
    return;
  }
  const theme = siteTheme();
  const points = countryPoints(data.sectors);
  const named = namedPoints(points);
  const one = numberFormat(LOCALE_TAG, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const integer = numberFormat(LOCALE_TAG, { maximumFractionDigits: 0 });
  const xScale = valueScale(0, Math.max(...points.map(point => point.debt)), true, "tick");
  const yScale = valueScale(0, Math.max(...points.map(point => point.saving)) * 1.2, true, "tick");
  const narrow = instance.getWidth() < theme.chart.narrow;
  const data_: EChartsScatterPoint[] = points.map(point => {
    const italy = point.geo === "IT";
    const color = italy ? theme.primary : theme.barGrey;
    const name = countryName(LOCALE_TAG, point.geo);
    return {
      value: [point.debt, point.saving],
      name,
      symbolSize: pointSize(theme, italy ? "focus" : "peer"),
      itemStyle: italy ? markedPoint(theme, color) : { color },
      label: named.has(point.geo)
        ? {
            show: true,
            position: point.debt > xScale.max * 0.75 ? "left" : "right",
            distance: theme.chart.labelGap / 2,
            ...chartName(theme, italy, italy ? theme.primary : theme.ink),
            formatter: name
          }
        : { show: false }
    };
  });
  instance.setOption(
    {
      animation: false,
      grid: chartGrid(theme, { bottom: theme.chart.inset.bottom + theme.chart.fontSize + 2 * theme.chart.labelGap, right: theme.chart.labelGap * 2 }),
      tooltip: {
        ...chartTooltip(theme, "item"),
        formatter: (params: { readonly dataIndex: number }): string => {
          const point = points[params.dataIndex];
          if (point === undefined) return "";
          return `<b>${escapeHtml(countryName(LOCALE_TAG, point.geo))}</b><br>${escapeHtml(t`Debito pubblico: ${one.format(point.debt)}\u00a0€`)}<br>${escapeHtml(t`Risparmio di famiglie e imprese: ${one.format(point.saving)}\u00a0€`)}`;
        }
      },
      xAxis: {
        ...timeAxisName(theme, narrow ? t`Debito pubblico, € ogni 100 di PIL` : t`Debito pubblico, euro ogni 100 euro di PIL`),
        type: "value",
        min: xScale.min,
        max: xScale.max,
        interval: xScale.interval,
        axisLine: axisLine(theme),
        axisTick: { show: false },
        axisLabel: { ...axisTicks(theme), margin: theme.chart.labelGap, formatter: (value: number) => integer.format(value) },
        splitLine: gridLines(theme)
      },
      yAxis: valueAxis(theme, yScale, { unit: t`Risparmio, €`, tick: value => integer.format(value) }),
      series: [{ id: "countries", type: "scatter", data: data_, emphasis: { disabled: true } }]
    },
    { notMerge: true }
  );
}

function renderCountries(data: SavingsDebtData): void {
  const node = document.getElementById("sd-countries-chart");
  if (!(node instanceof HTMLElement)) return;
  drawCountries(node, data, () => {
    renderCountries(data);
  });
  const panel = node.closest(".chart-panel");
  if (panel instanceof HTMLElement && (node.querySelector("svg, canvas") !== null || node.classList.contains("is-empty"))) panel.removeAttribute("aria-busy");
}

export function createSavingsDebtController(data: SavingsDebtData): PlaygroundController {
  let tablesWritten = false;
  return {
    render() {
      renderTexts(data);
      if (!tablesWritten) {
        renderTables(data);
        tablesWritten = true;
      }
      renderColumns(data);
      renderCountries(data);
    },
    bind() {
      bindReveals(document);
    }
  };
}
