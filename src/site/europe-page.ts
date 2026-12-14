// /europa sul modello A2, su «Il dato parla da sé». Quasi tutto è già nell'HTML: frasi, cifre, larghezze
// e classi le scrive scripts/build-leads.ts da src/site/europe-page-model.ts, e i dettagli si aprono da
// soli (<details>). Qui resta quello che ha bisogno del browser: il grafico della terza domanda (Italia
// e UE anno per anno dal 2000, da zero), le tre tabelle dei dettagli, la riscrittura delle frasi dallo
// snapshot arrivato e l'entrata dei disegni allo scorrimento. I valori sono di Eurostat; differenze,
// conteggi degli anni e posto in fila sono calcoli del portale, e la pagina lo dice nei dettagli. Il
// confronto europeo dentro /debito-pubblico resta di src/site/europe.ts.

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
import {
  EU,
  ITALY,
  europePageClasses,
  europePageTexts,
  europePageWidths,
  europeTables,
  historySeries,
  lineSegments,
  type EuropeTable,
  type HistorySeries
} from "./europe-page-model.ts";
import { bindReveals } from "./reveal.ts";
import { escapeHtml } from "./text.ts";
import { siteTheme } from "./theme.ts";
import type { EuropeWireSnapshot, PlaygroundController } from "./types.ts";

// Le scritte, le larghezze e le classi riscritte dallo snapshot arrivato, con le stesse funzioni di
// scripts/build-leads.ts: se l'HTML è indietro rispetto ai dati, a dati arrivati la pagina dice quello
// che dice lo snapshot (SITO-03). Di solito non cambia niente.
function renderTexts(data: EuropeWireSnapshot): void {
  const texts = europePageTexts(t, LOCALE_TAG, data);
  const widths = europePageWidths(data);
  const classes = europePageClasses(data);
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

// Una tabella dei dettagli: la prima colonna nomina la riga, le altre sono le cifre. La didascalia sta
// fuori dal riquadro che scorre e va a capo con la scheda (come su /pressione-fiscale); chi usa un
// lettore di schermo trova la stessa frase come nome della tabella.
function tableMarkup(table: EuropeTable): string {
  const head = table.head.map(cell => `<th scope="col">${escapeHtml(cell)}</th>`).join("");
  const rows = table.rows
    .map(row => `<tr>${row.map((cell, index) => (index === 0 ? `<th scope="row">${escapeHtml(cell)}</th>` : `<td>${escapeHtml(cell)}</td>`)).join("")}</tr>`)
    .join("");
  const caption = escapeHtml(table.caption);
  return `<p class="scroll-table-caption" aria-hidden="true">${caption}</p><div class="card-table" tabindex="0" role="region" aria-label="${caption}"><table aria-label="${caption}"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>`;
}

function renderTables(data: EuropeWireSnapshot): void {
  const tables = europeTables(t, LOCALE_TAG, data);
  if (tables === null) return;
  for (const node of document.querySelectorAll("[data-europe-table]")) {
    if (!(node instanceof HTMLElement)) continue;
    const kind = node.dataset["europeTable"];
    const table = kind === "countries" ? tables.countries : kind === "history" ? tables.history : kind === "functions" ? tables.functions : null;
    if (table === null) continue;
    node.innerHTML = tableMarkup(table);
    // Una tabella più larga del telefono scorre nel suo riquadro, e il bordo destro sfuma finché c'è
    // altro da vedere (data-more), come le tabelle di /crescita e /lavoro.
    const box = node.querySelector(".card-table");
    if (box instanceof HTMLElement) bindScrollEdge(box);
  }
}

// La larghezza che serve a destra per i nomi in fondo alle linee: circa 7px per carattere a 12px, più
// lo stacco dalla linea (come in /pressione-fiscale).
function endLabelRoom(labels: readonly string[]): number {
  return Math.max(...labels.map(label => label.length)) * 7 + 12;
}

// Il grafico della terza domanda: le due linee anno per anno su una scala che parte da zero, l'Italia
// piena in primario, l'UE tratteggiata in grigio, ognuna con il nome in fondo (nessuna legenda). Un anno
// senza dato è un buco: la linea dell'UE comincia dove comincia il suo dato, non sale da zero. Dove
// Eurostat segna una discontinuità la linea si spezza e il punto resta.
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
  // Ogni linea è uno o più tratti; il nome in fondo sta sull'ultimo, che ha l'id della serie.
  const lines = (id: string, name: string, values: readonly (number | null)[], breaks: readonly number[], focus: boolean): EChartsSeries[] => {
    const segments = lineSegments(series.years, values, breaks);
    const color = focus ? theme.primary : theme.aggregateGrey;
    return segments.map((data, index) => ({
      id: index === segments.length - 1 ? id : `${id}-${String(index)}`,
      name,
      type: "line",
      z: focus ? 3 : 2,
      showSymbol: false,
      symbol: "circle",
      connectNulls: false,
      data: [...data],
      lineStyle: focus ? chartLine(theme, color, "focus") : chartLine(theme, color, "peer", "dashed"),
      itemStyle: { color },
      ...(index === segments.length - 1
        ? {
            endLabel: { show: true, distance: 6, formatter: name, ...chartName(theme, focus, focus ? theme.ink : theme.muted) },
            labelLayout: { moveOverlap: "shiftY" }
          }
        : {})
    }));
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
      series: [...lines(EU, euName, series.eu, series.breaks.eu, false), ...lines(ITALY, italyName, series.italy, series.breaks.italy, true)]
    },
    { notMerge: true }
  );
}

// Il riquadro del grafico tiene il posto (aria-busy) finché il grafico non c'è o non si sa che non
// arriverà: lo dice la pagina, non uno spinner senza fine.
function renderChart(data: EuropeWireSnapshot): void {
  const node = document.getElementById("europe-history-chart");
  const series = historySeries(data);
  if (!(node instanceof HTMLElement) || series === null) return;
  drawHistory(node, series);
  const panel = node.closest(".chart-panel");
  if (panel instanceof HTMLElement && (node.querySelector("svg") !== null || node.classList.contains("is-empty"))) panel.removeAttribute("aria-busy");
}

export function createEuropeController(data: EuropeWireSnapshot): PlaygroundController {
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

// I link della pagina di prima portano ancora alla domanda giusta: la scheda della spesa per funzione
// (#europa-spesa, o una voce COFOG in ?voce=GF..) porta alle voci, il confronto (#europe-comparison,
// ?voce=, ?misura=, ?anno=) alla prima domanda, la classifica (#europe-comparison-classifica) ai 27
// paesi, la serie storica (#europe-comparison-storia) alla storia; l'indirizzo si riscrive con l'ancora
// nuova.
const LEGACY_ANCHORS: Readonly<Record<string, string>> = {
  "europa-spesa": "funzioni",
  "europe-comparison": "spesa-ue",
  "europe-comparison-classifica": "paesi",
  "europe-comparison-storia": "storia"
};

const LEGACY_PARAMS: readonly string[] = ["voce", "misura", "anno"];

export function restoreEuropeLocation(): void {
  const url = new URL(window.location.href);
  const legacyParams = LEGACY_PARAMS.some(name => url.searchParams.has(name));
  const metric = url.searchParams.get("voce") ?? "";
  const legacy = /^GF\d\d$/.test(metric) ? "funzioni" : legacyParams ? "spesa-ue" : "";
  const asked = url.hash.slice(1) || legacy;
  const id = LEGACY_ANCHORS[asked] ?? asked;
  const target = id ? document.getElementById(id) : null;
  for (const name of LEGACY_PARAMS) url.searchParams.delete(name);
  const address = `${url.pathname}${url.search}`;
  if (!target) {
    if (legacyParams) window.history.replaceState(window.history.state, "", `${address}${url.hash}`);
    return;
  }
  const details = target.closest("details");
  if (details instanceof HTMLDetailsElement) details.open = true;
  if (legacyParams || url.hash.slice(1) !== id) window.history.replaceState(window.history.state, "", `${address}#${id}`);
  target.scrollIntoView({ block: "start" });
}
