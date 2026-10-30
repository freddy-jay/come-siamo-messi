// /disuguaglianza sul modello A2. Quasi tutto è già nell'HTML: frasi, cifre e barre le scrive
// scripts/build-leads.ts da src/site/inequality-model.ts, e i dettagli si aprono da soli (<details>).
// Qui resta quello che ha bisogno del browser: i quattro grafici a linee (il rapporto S80/S20 e le medie
// stimate dei due quinti estremi, il rischio di povertà e la soglia in euro), le sei tabelle dei
// dettagli e la riscrittura delle frasi dallo snapshot arrivato. I valori sono di Eurostat (EU-SILC);
// posizioni, variazioni e medie stimate sono calcoli del portale, e la pagina lo dice dove li mostra.

import { LOCALE_TAG, t } from "./app/i18n.ts";
import { bindScrollEdge, fittedChart, lineKey } from "./chart-frame.ts";
import {
  axisLine,
  timeChartGrid,
  timeAxisName,
  chartLine,
  chartName,
  chartTooltip,
  endNames,
  seriesScale,
  valueAxis,
  type ValueAxisFormat,
  yearAxisLabel,
  yearLabels
} from "./chart-theme.ts";
import { echartsFailed, type EChartsAxisTooltipParams, type EChartsSeries } from "./echarts.ts";
import {
  inequalityPanels,
  inequalityTables,
  inequalityTexts,
  inequalityWidths,
  inequalityWords,
  type InequalityLine,
  type InequalityPanel,
  type InequalityTable
} from "./inequality-model.ts";
import { escapeHtml } from "./text.ts";
import { siteTheme, type Theme } from "./theme.ts";
import type { InequalitySnapshot, PlaygroundController } from "./types.ts";

// Le scritte e le larghezze riscritte dallo snapshot arrivato, con le stesse funzioni di
// scripts/build-leads.ts: se l'HTML è indietro rispetto ai dati, a dati arrivati la pagina dice quello
// che dice lo snapshot (SITO-03). Di solito non cambia niente.
function renderTexts(data: InequalitySnapshot): void {
  const texts = inequalityTexts(t, LOCALE_TAG, data);
  const widths = inequalityWidths(data);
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
}

// Una tabella dei dettagli: la prima colonna nomina la riga, le altre sono le cifre. La didascalia sta
// fuori dal riquadro che scorre e va a capo con la scheda (come su /europa); chi usa un lettore di
// schermo trova la stessa frase come nome della tabella.
function tableMarkup(table: InequalityTable): string {
  const head = table.head.map(cell => `<th scope="col">${escapeHtml(cell)}</th>`).join("");
  const rows = table.rows
    .map(row => `<tr>${row.map((cell, index) => (index === 0 ? `<th scope="row">${escapeHtml(cell)}</th>` : `<td>${escapeHtml(cell)}</td>`)).join("")}</tr>`)
    .join("");
  const caption = escapeHtml(table.caption);
  return `<p class="scroll-table-caption" aria-hidden="true">${caption}</p><div class="card-table" tabindex="0" role="region" aria-label="${caption}"><table aria-label="${caption}"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>`;
}

function renderTables(data: InequalitySnapshot): void {
  const tables = inequalityTables(t, LOCALE_TAG, data);
  if (tables === null) return;
  for (const node of document.querySelectorAll("[data-inequality-table]")) {
    if (!(node instanceof HTMLElement)) continue;
    const kind = node.dataset["inequalityTable"];
    const table =
      kind === "countries"
        ? tables.countries
        : kind === "ratio"
          ? tables.ratio
          : kind === "estimates"
            ? tables.estimates
            : kind === "shares"
              ? tables.shares
              : kind === "poverty"
                ? tables.poverty
                : kind === "threshold"
                  ? tables.threshold
                  : null;
    if (table === null) continue;
    node.innerHTML = tableMarkup(table);
    // Una tabella più larga del telefono scorre nel suo riquadro, e il bordo destro sfuma finché c'è
    // altro da vedere (data-more), come le tabelle di /europa.
    const box = node.querySelector(".card-table");
    if (box instanceof HTMLElement) bindScrollEdge(box);
  }
}

// Una linea del grafico con il suo nome e il suo ruolo: la risposta piena in primario, il termine di
// confronto (l'UE-27, il quinto più ricco) in grigio tratteggiato, ognuna con il nome in fondo.
interface PanelLine {
  readonly line: InequalityLine;
  readonly name: string;
  readonly focus: boolean;
}

interface PanelSpec {
  readonly id: string;
  readonly panel: InequalityPanel;
  readonly lines: readonly PanelLine[];
  readonly axis: ValueAxisFormat;
  // L'anno sull'asse e nel riquadro: «2025» o «redditi 2024».
  readonly yearLabel: (year: number) => string;
  readonly zeroBased: boolean;
}

// La larghezza che serve a destra per i nomi in fondo alle linee: circa 7px per carattere a 12px, più
// lo stacco dalla linea (come in /europa).
function endLabelRoom(labels: readonly string[]): number {
  return labels.length ? Math.max(...labels.map(label => label.length)) * 7 + 12 : 16;
}

// I tratti di una linea: la serie si spezza in ogni interruzione di serie («b»), che apre il tratto
// nuovo; ogni tratto ha null fuori dai suoi anni, così i tratti non si collegano e nessun punto si perde.
function segments(line: InequalityLine): readonly (readonly (number | null)[])[] {
  const starts = [0, ...line.breaks];
  return starts.map((start, position) => {
    const end = starts[position + 1] ?? line.values.length;
    return line.values.map((value, index) => (index >= start && index < end ? value : null));
  });
}

function lineSeries(theme: Theme, spec: PanelLine, named: boolean): readonly EChartsSeries[] {
  const parts = segments(spec.line);
  const color = spec.focus ? theme.primary : theme.aggregateGrey;
  return parts.map((data, index): EChartsSeries => ({
    id: index === parts.length - 1 ? spec.line.id : `${spec.line.id}-${String(index)}`,
    name: spec.name,
    type: "line",
    z: spec.focus ? 3 : 2,
    showSymbol: false,
    symbol: "circle",
    connectNulls: false,
    data: [...data],
    lineStyle: spec.focus ? chartLine(theme, color, "focus") : chartLine(theme, color, "peer", "dashed"),
    itemStyle: { color },
    ...(named && index === parts.length - 1
      ? {
          endLabel: { show: true, distance: 6, formatter: spec.name, ...chartName(theme, spec.focus, spec.focus ? theme.ink : theme.muted) },
          labelLayout: { moveOverlap: "shiftY" }
        }
      : {})
  }));
}

// Un grafico: le linee anno per anno, con i nomi in fondo alle linee. Su una tela più stretta di
// --chart-narrow i nomi («Quinto più ricco») si prendevano metà del disegno: lì vanno nella legenda HTML
// sopra il grafico (endNames, lineKey). Un anno senza dato è un buco: la linea dell'UE-27 comincia dove
// comincia il suo dato, non sale da zero.
function drawPanel(node: HTMLElement, spec: PanelSpec, redraw: () => void): void {
  const instance = fittedChart(node, redraw);
  if (instance === null) {
    if (echartsFailed()) {
      node.innerHTML = `<p class="playground-empty">${t`Il grafico non è disponibile: i valori sono nella tabella qui sotto.`}</p>`;
      node.classList.add("is-empty");
    }
    return;
  }
  const theme = siteTheme();
  const years = spec.panel.years;
  const last = years.length - 1;
  const names = spec.lines.map(item => item.name);
  const inKey = endNames(theme, names, instance.getWidth()).inKey;
  const right = endLabelRoom(inKey ? [] : names);
  lineKey(node, inKey ? spec.lines.map(item => ({ name: item.name, reference: !item.focus })) : []);
  const plot = {
    width: Math.max(0, instance.getWidth() - right - 2 * theme.chart.labelGap - theme.chart.fontSize * 2),
    height: Math.max(0, instance.getHeight() - theme.chart.inset.top - 2 * theme.chart.labelGap - theme.chart.fontSize)
  };
  const known = spec.lines.flatMap(item => item.line.values.filter((value): value is number => value !== null));
  const main = spec.lines[0]?.line.values ?? [];
  const scale = seriesScale(theme, main, known, spec.zeroBased, spec.axis, plot, false);
  const shownYears = yearLabels(
    theme,
    years.map((year, index) => ({ year, at: index / Math.max(1, last) })),
    plot.width
  );
  instance.setOption(
    {
      animation: false,
      grid: timeChartGrid(theme, { right }),
      tooltip: {
        ...chartTooltip(theme, "axis"),
        formatter: (params: readonly EChartsAxisTooltipParams[]): string => {
          const index = params[0]?.dataIndex ?? 0;
          const rows = spec.lines.map(item => {
            const value = item.line.values[index];
            return `${escapeHtml(item.name)}: <b>${escapeHtml(value == null ? t`dato non disponibile` : spec.axis.value(value))}</b>`;
          });
          const year = years[index];
          return `<b>${escapeHtml(year === undefined ? "" : spec.yearLabel(year))}</b><br>${rows.join("<br>")}`;
        }
      },
      xAxis: {
        ...timeAxisName(theme, spec.id === "inequality-estimates-chart" ? t`Anno del reddito` : t`Anno d’indagine`),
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
      yAxis: valueAxis(theme, scale, { unit: spec.axis.unit, tick: spec.axis.tick }),
      series: [...spec.lines].reverse().flatMap(item => lineSeries(theme, item, !inKey))
    },
    { notMerge: true }
  );
}

function panelSpecs(data: InequalitySnapshot): readonly PanelSpec[] {
  const words = inequalityWords(t, LOCALE_TAG);
  const panels = inequalityPanels(data);
  const named = (panel: InequalityPanel, names: readonly string[], focus: readonly boolean[]): readonly PanelLine[] =>
    panel.lines.map((line, index) => ({ line, name: names[index] ?? line.id, focus: focus[index] ?? false }));
  const survey = (year: number): string => t`indagine ${year}`;
  const ratioAxis: ValueAxisFormat = { unit: t`rapporto`, tick: value => words.tick.format(value), value: value => words.two.format(value) };
  const percentAxis: ValueAxisFormat = { unit: "%", tick: value => words.tick.format(value), value: value => words.percent(value) };
  const euroAxis: ValueAxisFormat = { unit: "€", tick: value => words.euros.format(value), value: value => words.money(value) };
  return [
    {
      id: "inequality-ratio-chart",
      panel: panels.ratio,
      lines: named(panels.ratio, [t`Italia`, t`UE-27`], [true, false]),
      axis: ratioAxis,
      yearLabel: survey,
      zeroBased: false
    },
    {
      id: "inequality-estimates-chart",
      panel: panels.estimates,
      lines: named(panels.estimates, [t`Quinto più povero`, t`Quinto più ricco`], [true, false]),
      axis: euroAxis,
      yearLabel: year => t`redditi ${year}`,
      zeroBased: true
    },
    {
      id: "inequality-poverty-chart",
      panel: panels.poverty,
      lines: named(panels.poverty, [t`Italia`, t`UE-27`], [true, false]),
      axis: percentAxis,
      yearLabel: survey,
      zeroBased: true
    },
    {
      id: "inequality-threshold-chart",
      panel: panels.threshold,
      lines: named(panels.threshold, [t`Persona sola`], [true]),
      axis: euroAxis,
      yearLabel: survey,
      zeroBased: true
    }
  ];
}

// Ogni riquadro tiene il posto (aria-busy) finché il suo grafico non c'è o non si sa che non arriverà:
// lo dice la pagina, non uno spinner senza fine.
function renderCharts(data: InequalitySnapshot): void {
  const redraw = (): void => {
    renderCharts(data);
  };
  for (const spec of panelSpecs(data)) {
    const node = document.getElementById(spec.id);
    if (!(node instanceof HTMLElement)) continue;
    if (node.closest("details:not([open])")) continue;
    drawPanel(node, spec, redraw);
    const panel = node.closest(".chart-panel");
    if (panel instanceof HTMLElement && (node.querySelector("svg, canvas") !== null || node.classList.contains("is-empty"))) panel.removeAttribute("aria-busy");
  }
}

export function createInequalityController(data: InequalitySnapshot): PlaygroundController {
  let tablesWritten = false;
  return {
    render() {
      renderTexts(data);
      // Le tabelle non dipendono dal tema: si scrivono una volta, così chi le ha fatte scorrere resta dov'era.
      if (!tablesWritten) {
        renderTables(data);
        tablesWritten = true;
      }
      renderCharts(data);
    },
    bind() {
      document.getElementById("poverty-history")?.addEventListener("toggle", () => {
        renderCharts(data);
      });
    }
  };
}

// I link della pagina di prima portano ancora alla domanda giusta: la scheda dell'indice di Gini e la
// classifica (?scene=gini, ?scene=europe, #inequality-gini, #inequality-europe) alla prima domanda, quella
// della povertà (?scene=poverty, #inequality-poverty) alla quarta; ?anno= non serve più. L'indirizzo si
// riscrive con l'ancora nuova.
const LEGACY_ANCHORS: Readonly<Record<string, string>> = {
  "inequality-gini": "distanza",
  "inequality-europe": "distanza",
  "inequality-poverty": "poverta",
  gini: "distanza",
  europe: "distanza",
  poverty: "poverta"
};

const LEGACY_PARAMS: readonly string[] = ["scene", "anno"];

export function restoreInequalityLocation(): void {
  const url = new URL(window.location.href);
  const legacyParams = LEGACY_PARAMS.some(name => url.searchParams.has(name));
  const scene = url.searchParams.get("scene") ?? "";
  const asked = url.hash.slice(1) || scene || (legacyParams ? "distanza" : "");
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
