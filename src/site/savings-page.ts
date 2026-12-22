// /risparmi: quasi tutto è già nell'HTML (frasi, cifre, barre e pile le scrive scripts/build-leads.ts
// da src/site/savings-model.ts), e a dati arrivati la pagina lo riscrive con le stesse funzioni, così
// segue lo snapshot anche quando l'HTML è indietro (SITO-03). Qui resta quello che ha bisogno del
// browser: la linea dei depositi per famiglia tolta l'inflazione, con il primo anno, il più alto e
// l'ultimo segnati, e i disegni che si scoprono allo scorrimento (src/site/reveal.ts). I depositi sono della Banca d'Italia; la
// rivalutazione con l'indice ISTAT è un calcolo del portale, e la pagina lo dice.

import { LOCALE_TAG, t } from "./app/i18n.ts";
import { fittedChart } from "./chart-frame.ts";
import {
  axisLine,
  chartLine,
  chartTooltip,
  labelAlign,
  markedPoint,
  pickedLabel,
  pointSize,
  seriesScale,
  timeAxisName,
  timeChartGrid,
  valueAxis,
  type ValueAxisFormat,
  yearAxisLabel,
  yearLabels
} from "./chart-theme.ts";
import { echartsReady, echartsFailed, type EChartsAxisTooltipParams } from "./echarts.ts";
import { writeLeads } from "./lead-writer.ts";
import { bindReveals } from "./reveal.ts";
import { realDeposits, type RealDeposits, savingsClasses, savingsHeights, savingsTexts, savingsWidths } from "./savings-model.ts";
import { escapeHtml, numberFormat } from "./text.ts";
import { siteTheme } from "./theme.ts";
import type { InflationSnapshot, PlaygroundController, WealthSnapshot } from "./types.ts";
import type { AppContext } from "./context.ts";

function drawHistory(node: HTMLElement, real: RealDeposits, redraw: () => void): void {
  const instance = fittedChart(node, redraw);
  if (instance === null) {
    if (echartsFailed()) {
      node.innerHTML = `<p class="playground-empty">${t`Il grafico non è disponibile in questo momento.`}</p>`;
      node.classList.add("is-empty");
    }
    return;
  }
  const theme = siteTheme();
  const integer = numberFormat(LOCALE_TAG, { maximumFractionDigits: 0 });
  const thousands = numberFormat(LOCALE_TAG, { maximumFractionDigits: 0 });
  const euros = (value: number): string => t`${integer.format(Math.round(value))}\u00a0€`;
  const axis: ValueAxisFormat = { unit: t`€ del ${real.baseYear}`, tick: value => thousands.format(value), value: euros };
  const years = real.points.map(point => point.year);
  const values = real.points.map(point => point.value);
  const last = Math.max(1, years.length - 1);
  // Tre punti segnati, scelti dai dati: il primo anno, il più alto e l'ultimo, con anno e valore.
  const marks = [...new Set([0, years.indexOf(real.peak.year), years.length - 1])].filter(index => index >= 0);
  const plot = {
    width: Math.max(0, instance.getWidth() - 2 * theme.chart.labelGap - theme.chart.fontSize * 2),
    height: Math.max(0, instance.getHeight() - theme.chart.inset.top - 2 * theme.chart.labelGap - theme.chart.fontSize)
  };
  // Da zero: una differenza di pochi punti su un asse che parte da 50.000 sembrerebbe un crollo.
  const scale = seriesScale(theme, values, [], true, axis, plot, false);
  const shownYears = yearLabels(
    theme,
    years.map((year, index) => ({ year, at: index / last })),
    plot.width
  );
  instance.setOption(
    {
      animation: false,
      grid: timeChartGrid(theme, { right: theme.chart.labelGap * 2 }),
      tooltip: {
        ...chartTooltip(theme, "axis"),
        formatter: (params: readonly EChartsAxisTooltipParams[]): string => {
          const index = params[0]?.dataIndex ?? 0;
          const value = values[index];
          return `<b>${escapeHtml(String(years[index] ?? ""))}</b><br>${escapeHtml(value === undefined ? "" : euros(value))}`;
        }
      },
      xAxis: {
        ...timeAxisName(theme, t`Anno`),
        type: "category",
        data: years.map(String),
        boundaryGap: false,
        axisLine: axisLine(theme),
        axisTick: { show: false },
        axisLabel: {
          ...yearAxisLabel(theme),
          interval: (index: number) => shownYears.has(index),
          formatter: (value: string) => value
        }
      },
      yAxis: valueAxis(theme, scale, { unit: axis.unit, tick: axis.tick }),
      series: [
        {
          id: "deposits",
          name: t`Depositi per famiglia`,
          type: "line",
          showSymbol: false,
          symbol: "circle",
          data: [...values],
          lineStyle: chartLine(theme, theme.primary, "focus"),
          itemStyle: { color: theme.primary },
          markPoint: {
            data: marks.map(index => ({
              coord: [index, values[index] ?? 0] as const,
              symbol: "circle",
              symbolSize: pointSize(theme, "focus"),
              itemStyle: markedPoint(theme, theme.primary),
              label: pickedLabel(theme, `${String(years[index] ?? "")} · ${euros(values[index] ?? 0)}`, labelAlign(index / last), index !== marks[1])
            }))
          }
        }
      ]
    },
    { notMerge: true }
  );
}

function renderChart(real: RealDeposits): void {
  const node = document.getElementById("savings-history-chart");
  if (!(node instanceof HTMLElement)) return;
  drawHistory(node, real, () => {
    renderChart(real);
  });
  const panel = node.closest(".chart-panel");
  if (panel instanceof HTMLElement && (node.querySelector("svg, canvas") !== null || node.classList.contains("is-empty"))) panel.removeAttribute("aria-busy");
}

export function createSavingsController(data: WealthSnapshot, inflation: InflationSnapshot): PlaygroundController {
  const real = realDeposits(data, inflation);
  return {
    render() {
      writeLeads({
        texts: savingsTexts(t, LOCALE_TAG, data, inflation),
        widths: savingsWidths(data, inflation),
        heights: savingsHeights(data),
        classes: savingsClasses(data)
      });
      if (real !== null) renderChart(real);
    },
    bind() {
      bindReveals(document);
    }
  };
}

// A dati arrivati (src/site/pages.ts): la linea dei depositi tolta l'inflazione, quando arriva ECharts.
export function startPage(context: AppContext, [wealth, inflation]: readonly [WealthSnapshot, InflationSnapshot]): void {
  const page = createSavingsController(wealth, inflation);
  context.playgrounds.set("savings", page);
  page.bind();
  void echartsReady().then(() => {
    page.render();
  });
}
