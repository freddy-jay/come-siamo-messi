// /crescita sul modello A2. Quasi tutto è già nell'HTML: frasi, cifre, barre e le classi delle barre
// dei paesi le scrive scripts/build-leads.ts da src/site/growth-model.ts, e l'elenco dei 27 paesi e le
// righe si aprono da sole (<details>). Qui resta quello che ha bisogno del browser: il grafico della
// seconda domanda (Italia e UE-27, indice T1 2008 = 100, trimestre per trimestre), le tre tabelle dei
// dettagli e la riscrittura delle frasi dallo snapshot arrivato. Tutte le variazioni sono calcoli del
// portale sull'indice Eurostat, e la pagina lo dice dove le mostra.

import { LOCALE_TAG, t } from "./app/i18n.ts";
import { bindScrollEdge, fittedChart } from "./chart-frame.ts";
import {
  axisLine,
  timeChartGrid,
  timeAxisName,
  chartLine,
  chartName,
  chartTooltip,
  labelAlign,
  markedPoint,
  pickedLabel,
  pointSize,
  seriesScale,
  structureLine,
  valueAxis,
  type ValueAxisFormat,
  yearAxisLabel,
  yearLabels
} from "./chart-theme.ts";
import { comeVaWords, quarterPeriod } from "./come-va-model.ts";
import { echartsFailed, type EChartsAxisTooltipParams, type EChartsSeries } from "./echarts.ts";
import {
  growthClasses,
  growthCsvFiles,
  growthTables,
  growthTexts,
  growthWidths,
  recoverySeries,
  type GrowthTable,
  type RecoverySeries
} from "./growth-model.ts";
import { escapeHtml } from "./text.ts";
import { csvDownloadMarkup } from "./csv.ts";
import { siteTheme } from "./theme.ts";
import type { ComeVaSnapshot, PlaygroundController } from "./types.ts";

// Le scritte, le larghezze e le classi riscritte dallo snapshot arrivato, con le stesse funzioni di
// scripts/build-leads.ts: se l'HTML è indietro rispetto ai dati, a dati arrivati la pagina dice quello
// che dice lo snapshot (SITO-03). Di solito non cambia niente.
function renderTexts(data: ComeVaSnapshot): void {
  const texts = growthTexts(t, LOCALE_TAG, data);
  const widths = growthWidths(data);
  const classes = growthClasses(data);
  for (const node of document.querySelectorAll("main [data-lead]")) {
    if (!(node instanceof HTMLElement)) continue;
    const text = texts?.[node.dataset["lead"] ?? ""];
    if (text !== undefined && node.textContent !== text) node.textContent = text;
  }
  for (const node of document.querySelectorAll("main [data-lead-width]")) {
    if (!(node instanceof HTMLElement)) continue;
    const width = widths?.[node.dataset["leadWidth"] ?? ""];
    if (width !== undefined) node.style.width = width;
  }
  for (const node of document.querySelectorAll("main [data-lead-class]")) {
    if (!(node instanceof HTMLElement)) continue;
    const name = classes?.[node.dataset["leadClass"] ?? ""];
    if (name !== undefined && node.className !== name) node.className = name;
  }
}

// Una tabella dei dettagli: la prima colonna nomina la riga, le altre sono le cifre.
function tableMarkup(table: GrowthTable): string {
  const head = table.head.map(cell => `<th scope="col">${escapeHtml(cell)}</th>`).join("");
  const rows = table.rows
    .map(row => `<tr>${row.map((cell, index) => (index === 0 ? `<th scope="row">${escapeHtml(cell)}</th>` : `<td>${escapeHtml(cell)}</td>`)).join("")}</tr>`)
    .join("");
  return `<div class="card-table" tabindex="0" role="region" aria-label="${escapeHtml(table.caption)}"><table><caption>${escapeHtml(table.caption)}</caption><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>`;
}

function renderTables(data: ComeVaSnapshot): void {
  const tables = growthTables(t, LOCALE_TAG, data);
  const files = growthCsvFiles(t, LOCALE_TAG, data);
  if (tables === null || files === null) return;
  for (const node of document.querySelectorAll("[data-growth-table]")) {
    if (!(node instanceof HTMLElement)) continue;
    const kind = node.dataset["growthTable"];
    const table = kind === "recovery" ? tables.recovery : kind === "countries" ? tables.countries : kind === "governments" ? tables.governments : null;
    if (table === null) continue;
    const file = kind === "recovery" ? files.recovery : kind === "countries" ? files.countries : files.governments;
    node.innerHTML = tableMarkup(table) + csvDownloadMarkup(file, t`Scarica tutti i valori della tabella (CSV)`);
    // Una tabella più larga del telefono scorre nel suo riquadro, e il bordo destro sfuma finché c'è
    // altro da vedere (data-more), come le tabelle di /lavoro e /europa.
    const box = node.querySelector(".card-table");
    if (box instanceof HTMLElement) bindScrollEdge(box);
  }
}

// La larghezza che serve a destra per i nomi in fondo alle linee: circa 7px per carattere a 12px, più
// lo stacco dalla linea (come in /in-un-grafico).
function endLabelRoom(labels: readonly string[]): number {
  return Math.max(...labels.map(label => label.length)) * 7 + 12;
}

// Il grafico della seconda domanda: le due linee riportate a 100 sul T1 2008 (calcolo del portale), il
// filo a 100 (il livello di confronto) e il trimestre in cui l'Italia ci torna sopra, segnato sulla sua
// linea con il suo nome. L'Italia è la linea piena in primario, l'UE-27 tratteggiata in grigio, ognuna
// con il nome in fondo: nessuna legenda.
function drawRecovery(node: HTMLElement, series: RecoverySeries): void {
  const instance = fittedChart(node);
  if (instance === null) {
    if (echartsFailed()) {
      node.innerHTML = `<p class="playground-empty">${t`Il grafico non è disponibile: i valori sono nella tabella qui sotto.`}</p>`;
      node.classList.add("is-empty");
    }
    return;
  }
  const theme = siteTheme();
  const words = comeVaWords(t, LOCALE_TAG);
  const last = series.quarters.length - 1;
  const label = (index: number): string => {
    const key = series.quarters[index];
    return key === undefined ? "" : words.periodLabel(quarterPeriod(key));
  };
  // In fondo alle linee solo i nomi: con l'ultimo valore accanto, a 390px il disegno restava largo un
  // terzo della scheda. L'ultimo valore dell'Italia lo dice la risposta, tutti gli altri la tabella.
  const italyName = t`Italia`;
  const euName = t`UE-27`;
  const right = endLabelRoom([italyName, euName]);
  const axis: ValueAxisFormat = { unit: t`indice`, tick: value => words.tick.format(value), value: value => words.one.format(value) };
  const plot = {
    width: Math.max(0, instance.getWidth() - right - 2 * theme.chart.labelGap - theme.chart.fontSize * 2),
    height: Math.max(0, instance.getHeight() - theme.chart.inset.top - 2 * theme.chart.labelGap - theme.chart.fontSize)
  };
  const known = [...series.italy, ...series.eu, 100].filter((value): value is number => value !== null);
  const scale = seriesScale(theme, series.italy, known, false, axis, plot, false);
  const shownYears = yearLabels(
    theme,
    series.quarters.map((key, index) => ({ year: quarterPeriod(key).year, at: index / Math.max(1, last) })),
    plot.width
  );
  const back = series.back >= 0 ? series.italy[series.back] : null;
  const italySeries: EChartsSeries = {
    id: "IT",
    name: t`Italia`,
    type: "line",
    z: 3,
    showSymbol: false,
    symbol: "circle",
    connectNulls: false,
    data: [...series.italy],
    lineStyle: chartLine(theme, theme.primary, "focus"),
    itemStyle: { color: theme.primary },
    endLabel: { show: true, distance: 6, formatter: italyName, ...chartName(theme, true, theme.ink) },
    labelLayout: { moveOverlap: "shiftY" },
    // Il filo a 100: il livello del T1 2008, da cui si misura il ritorno.
    markLine: { silent: true, symbol: "none", label: { show: false }, lineStyle: structureLine(theme.baseline), data: [{ yAxis: 100 }] },
    markPoint:
      back == null
        ? undefined
        : {
            data: [
              {
                coord: [series.back, back] as const,
                symbol: "circle",
                symbolSize: pointSize(theme, "focus"),
                itemStyle: markedPoint(theme, theme.primary),
                label: pickedLabel(theme, label(series.back), labelAlign(series.back / Math.max(1, last)))
              }
            ]
          }
  };
  const euSeries: EChartsSeries = {
    id: "EU27_2020",
    name: t`UE-27`,
    type: "line",
    z: 2,
    showSymbol: false,
    symbol: "circle",
    connectNulls: false,
    data: [...series.eu],
    lineStyle: chartLine(theme, theme.aggregateGrey, "peer", "dashed"),
    itemStyle: { color: theme.aggregateGrey },
    endLabel: { show: true, distance: 6, formatter: euName, ...chartName(theme, false, theme.muted) },
    labelLayout: { moveOverlap: "shiftY" }
  };
  instance.setOption(
    {
      animation: false,
      grid: timeChartGrid(theme, { right }),
      tooltip: {
        ...chartTooltip(theme, "axis"),
        formatter: (params: readonly EChartsAxisTooltipParams[]): string => {
          const index = params[0]?.dataIndex ?? 0;
          const value = (values: readonly (number | null)[]): string => {
            const point = values[index];
            return point == null ? t`dato non disponibile` : words.one.format(point);
          };
          return `<b>${escapeHtml(label(index))}</b><br>${escapeHtml(t`Italia`)}: <b>${value(series.italy)}</b><br>${escapeHtml(t`UE-27`)}: <b>${value(series.eu)}</b>`;
        }
      },
      xAxis: {
        ...timeAxisName(theme, t`Trimestre`),
        type: "category",
        data: [...series.quarters],
        boundaryGap: false,
        axisLine: axisLine(theme),
        axisTick: { show: false },
        axisLabel: {
          ...yearAxisLabel(theme),
          interval: (index: number) => shownYears.has(index),
          formatter: (_value: string, index: number) => {
            const key = series.quarters[index];
            return key === undefined ? "" : String(quarterPeriod(key).year);
          }
        }
      },
      yAxis: valueAxis(theme, scale, { unit: axis.unit, tick: axis.tick }),
      series: [euSeries, italySeries]
    },
    { notMerge: true }
  );
}

// Il riquadro del grafico tiene il posto (aria-busy) finché il grafico non c'è o non si sa che non
// arriverà: lo dice la pagina, non uno spinner senza fine.
function renderChart(data: ComeVaSnapshot): void {
  const node = document.getElementById("growth-recovery-chart");
  const series = recoverySeries(data);
  if (!(node instanceof HTMLElement) || series === null) return;
  drawRecovery(node, series);
  const panel = node.closest(".chart-panel");
  if (panel instanceof HTMLElement && (node.querySelector("svg") !== null || node.classList.contains("is-empty"))) panel.removeAttribute("aria-busy");
}

export function createGrowthController(data: ComeVaSnapshot): PlaygroundController {
  let tablesWritten = false;
  return {
    render() {
      renderTexts(data);
      // Le tabelle non dipendono dal tema: si scrivono una volta, così chi le ha fatte scorrere resta dov'era.
      if (!tablesWritten) {
        renderTables(data);
        tablesWritten = true;
      }
      renderChart(data);
    },
    bind() {
      // L'elenco dei 27 paesi, le righe e i dettagli sono <details>: si aprono da soli.
    }
  };
}

// I link della pagina di prima portano ancora alla domanda giusta: la scheda del governo (?governo=,
// #come-va-card) porta ai periodi dei governi, i paesi aggiunti (?paesi=) alla classifica, il
// riquadro (#come-va) alla prima domanda; l'indirizzo si riscrive con l'ancora nuova.
const LEGACY_ANCHORS: Readonly<Record<string, string>> = {
  "come-va": "italia-ue",
  "come-va-card": "governi"
};

export function restoreGrowthLocation(): void {
  const url = new URL(window.location.href);
  const asked = url.searchParams.has("governo") ? "governi" : url.searchParams.has("paesi") ? "paesi" : url.hash.slice(1);
  const id = LEGACY_ANCHORS[asked] ?? asked;
  const target = id ? document.getElementById(id) : null;
  if (!target) return;
  const details = target.closest("details");
  if (details instanceof HTMLDetailsElement) details.open = true;
  if (url.search || url.hash.slice(1) !== id) window.history.replaceState(window.history.state, "", `${url.pathname}#${id}`);
  target.scrollIntoView({ block: "start" });
}
