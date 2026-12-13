// /pressione-fiscale sul modello A2, su «Il dato parla da sé». Quasi tutto è già nell'HTML: frasi, cifre,
// punti, quadratini e righe dei governi li scrive scripts/build-leads.ts da src/site/tax-burden-model.ts,
// e i dettagli si aprono da soli (<details>). Qui resta quello che ha bisogno del browser: il grafico
// della seconda domanda (Italia e UE anno per anno dal 1995, da zero), le quattro tabelle dei dettagli,
// la riscrittura delle frasi dallo snapshot arrivato e i disegni che entrano allo scorrere. I rapporti
// sono di Eurostat; distanze, conteggi degli anni e periodi dei governi sono calcoli del portale, detti
// nei dettagli.

import { LOCALE_TAG, t } from "./app/i18n.ts";
import { bindScrollEdge, fittedChart } from "./chart-frame.ts";
import {
  axisLine,
  timeChartGrid,
  timeAxisName,
  chartLine,
  chartName,
  chartTooltip,
  seriesScale,
  valueAxis,
  type ValueAxisFormat,
  yearAxisLabel,
  yearLabels
} from "./chart-theme.ts";
import { comeVaWords } from "./come-va-model.ts";
import { echartsFailed, type EChartsAxisTooltipParams, type EChartsSeries } from "./echarts.ts";
import { writeLeads } from "./lead-writer.ts";
import { bindReveals } from "./reveal.ts";
import { historySeries, taxBurdenClasses, taxBurdenTexts, taxBurdenWidths, taxTables, type HistorySeries, type TaxTable } from "./tax-burden-model.ts";
import { escapeHtml } from "./text.ts";
import { siteTheme } from "./theme.ts";
import type { ComeVaSnapshot, PlaygroundController } from "./types.ts";

// Le scritte, le larghezze e le classi riscritte dallo snapshot arrivato (src/site/lead-writer.ts).
function renderTexts(data: ComeVaSnapshot): void {
  writeLeads({ texts: taxBurdenTexts(t, LOCALE_TAG, data), widths: taxBurdenWidths(data), classes: taxBurdenClasses(data) });
}

// Una tabella dei dettagli: la prima colonna nomina la riga, le altre sono le cifre. La didascalia sta
// fuori dal riquadro che scorre e va a capo con la scheda (come su /lavoro); chi usa un lettore di
// schermo trova la stessa frase come nome della tabella.
function tableMarkup(table: TaxTable): string {
  const head = table.head.map(cell => `<th scope="col">${escapeHtml(cell)}</th>`).join("");
  const rows = table.rows
    .map(row => `<tr>${row.map((cell, index) => (index === 0 ? `<th scope="row">${escapeHtml(cell)}</th>` : `<td>${escapeHtml(cell)}</td>`)).join("")}</tr>`)
    .join("");
  const caption = escapeHtml(table.caption);
  return `<p class="scroll-table-caption" aria-hidden="true">${caption}</p><div class="card-table" tabindex="0" role="region" aria-label="${caption}"><table aria-label="${caption}"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>`;
}

function renderTables(data: ComeVaSnapshot): void {
  const tables = taxTables(t, LOCALE_TAG, data);
  if (tables === null) return;
  for (const node of document.querySelectorAll("[data-tax-table]")) {
    if (!(node instanceof HTMLElement)) continue;
    const kind = node.dataset["taxTable"];
    const table =
      kind === "history"
        ? tables.history
        : kind === "countries"
          ? tables.countries
          : kind === "governments"
            ? tables.governments
            : kind === "corporate"
              ? tables.corporate
              : null;
    if (table === null) continue;
    node.innerHTML = tableMarkup(table);
    // Una tabella più larga del telefono scorre nel suo riquadro, e il bordo destro sfuma finché c'è
    // altro da vedere (data-more), come le tabelle di /crescita e /lavoro.
    const box = node.querySelector(".card-table");
    if (box instanceof HTMLElement) bindScrollEdge(box);
  }
}

// La larghezza che serve a destra per i nomi in fondo alle linee: circa 7px per carattere a 12px, più
// lo stacco dalla linea (come in /crescita).
function endLabelRoom(labels: readonly string[]): number {
  return Math.max(...labels.map(label => label.length)) * 7 + 12;
}

// Il grafico della seconda domanda: le due linee anno per anno su una scala che parte da zero, l'Italia
// piena in primario, l'UE tratteggiata in grigio, ognuna con il nome in fondo (nessuna legenda). Un anno
// senza dato è un buco: la linea dell'UE si ferma dove si ferma il suo dato, non scende a zero.
function drawHistory(node: HTMLElement, series: HistorySeries): void {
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
  const last = series.years.length - 1;
  const italyName = t`Italia`;
  const euName = t`UE`;
  const right = endLabelRoom([italyName, euName]);
  const euros = (value: number): string => t`${words.one.format(value)}\u00a0€`;
  const axis: ValueAxisFormat = { unit: "€", tick: value => words.tick.format(value), value: euros };
  const plot = {
    width: Math.max(0, instance.getWidth() - right - 2 * theme.chart.labelGap - theme.chart.fontSize * 2),
    height: Math.max(0, instance.getHeight() - theme.chart.inset.top - 2 * theme.chart.labelGap - theme.chart.fontSize)
  };
  const known = [...series.italy, ...series.eu].filter((value): value is number => value !== null);
  const scale = seriesScale(theme, series.italy, known, true, axis, plot, false);
  const shownYears = yearLabels(
    theme,
    series.years.map((year, index) => ({ year: Number(year), at: index / Math.max(1, last) })),
    plot.width
  );
  const italySeries: EChartsSeries = {
    id: "IT",
    name: italyName,
    type: "line",
    z: 3,
    showSymbol: false,
    symbol: "circle",
    connectNulls: false,
    data: [...series.italy],
    lineStyle: chartLine(theme, theme.primary, "focus"),
    itemStyle: { color: theme.primary },
    endLabel: { show: true, distance: 6, formatter: italyName, ...chartName(theme, true, theme.ink) },
    labelLayout: { moveOverlap: "shiftY" }
  };
  const euSeries: EChartsSeries = {
    id: "EU27_2020",
    name: euName,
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
            return point == null ? t`dato non disponibile` : euros(point);
          };
          return `<b>${escapeHtml(series.years[index] ?? "")}</b><br>${escapeHtml(italyName)}: <b>${value(series.italy)}</b><br>${escapeHtml(euName)}: <b>${value(series.eu)}</b>`;
        }
      },
      xAxis: {
        ...timeAxisName(theme, t`Anno`),
        type: "category",
        data: [...series.years],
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
      series: [euSeries, italySeries]
    },
    { notMerge: true }
  );
}

// Il riquadro del grafico tiene il posto (aria-busy) finché il grafico non c'è o non si sa che non
// arriverà: lo dice la pagina, non uno spinner senza fine.
function renderChart(data: ComeVaSnapshot): void {
  const node = document.getElementById("tax-history-chart");
  if (!(node instanceof HTMLElement)) return;
  drawHistory(node, historySeries(data));
  const panel = node.closest(".chart-panel");
  if (panel instanceof HTMLElement && (node.querySelector("svg, canvas") !== null || node.classList.contains("is-empty"))) panel.removeAttribute("aria-busy");
}

export function createTaxBurdenController(data: ComeVaSnapshot): PlaygroundController {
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
      // I dettagli sono <details>: si aprono da soli. I disegni entrano la prima volta che arrivano in vista.
      bindReveals(document);
    }
  };
}

// I link della pagina di prima portano ancora alla domanda giusta: la scheda del governo (?governo=,
// #come-va-card) porta ai periodi dei governi, i paesi aggiunti (?paesi=) agli altri paesi, il riquadro
// (#come-va) alla prima domanda; l'indirizzo si riscrive con l'ancora nuova.
const LEGACY_ANCHORS: Readonly<Record<string, string>> = {
  "come-va": "livello",
  "come-va-card": "governi"
};

export function restoreTaxBurdenLocation(): void {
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
