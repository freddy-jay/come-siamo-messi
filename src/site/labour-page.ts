// /lavoro sul modello A2, su «Il dato parla da sé». Quasi tutto è già nell'HTML: frasi, cifre, quadrati,
// punti e tasselli li scrive scripts/build-leads.ts da src/site/labour-model.ts, e i dettagli si aprono da
// soli (<details>). Qui resta quello che ha bisogno del browser: il grafico a linee della seconda domanda
// (il tasso di occupazione dell'Italia e dell'UE-27 dal 2009, da zero), le tre tabelle dei dettagli, la
// riscrittura delle frasi dallo snapshot arrivato e i disegni che entrano allo scorrere. I tassi sono di
// Eurostat; distanze e composizione su 100 persone sono calcoli del portale, detti nei dettagli.
//
// La rottura di serie del T1 2018 italiano (flag «b» di Eurostat) non si disegna: un segno sul grafico
// fermava chi legge senza poter dire che cosa cambia. La dicono una frase nei dettagli, la tabella (il
// valore porta il suo flag) e il fumetto del trimestre.

import { LOCALE_TAG, t } from "./app/i18n.ts";
import { bindScrollEdge, fittedChart } from "./chart-frame.ts";
import {
  axisLine,
  timeChartGrid,
  timeAxisName,
  chartLine,
  chartName,
  chartTooltip,
  firstValueLabel,
  pointSize,
  seriesScale,
  valueAxis,
  type ValueAxisFormat,
  yearAxisLabel,
  yearLabels
} from "./chart-theme.ts";
import { comeVaWords, quarterPeriod } from "./come-va-model.ts";
import { echartsFailed, type EChartsAxisTooltipParams, type EChartsSeries } from "./echarts.ts";
import { labourClasses, labourHeights, labourPanels, labourTables, labourTexts, labourWidths, type LabourLine, type LabourTable } from "./labour-model.ts";
import { writeLeads } from "./lead-writer.ts";
import { bindReveals } from "./reveal.ts";
import { escapeHtml } from "./text.ts";
import { siteTheme, type Theme } from "./theme.ts";
import type { ComeVaSnapshot, PlaygroundController } from "./types.ts";

// Le scritte, le larghezze, le altezze e le classi riscritte dallo snapshot arrivato (src/site/lead-writer.ts).
function renderTexts(data: ComeVaSnapshot): void {
  writeLeads({ texts: labourTexts(t, LOCALE_TAG, data), widths: labourWidths(data), heights: labourHeights(data), classes: labourClasses(data) });
}

// Una tabella dei dettagli: la prima colonna nomina la riga, le altre sono le cifre. La didascalia sta
// fuori dal riquadro che scorre e va a capo con la scheda: dentro, larga quanto la tabella di cinque
// colonne, a 390px restava tagliata al bordo (lo stesso motivo di fillScrollTable in chart-frame.ts).
// Chi usa un lettore di schermo trova la stessa frase come nome della tabella (aria-label): una
// <caption> nascosta prenderebbe comunque il margine interno delle didascalie di .card-table.
function tableMarkup(table: LabourTable): string {
  const head = table.head.map(cell => `<th scope="col">${escapeHtml(cell)}</th>`).join("");
  const rows = table.rows
    .map(row => `<tr>${row.map((cell, index) => (index === 0 ? `<th scope="row">${escapeHtml(cell)}</th>` : `<td>${escapeHtml(cell)}</td>`)).join("")}</tr>`)
    .join("");
  const caption = escapeHtml(table.caption);
  return `<p class="scroll-table-caption" aria-hidden="true">${caption}</p><div class="card-table" tabindex="0" role="region" aria-label="${caption}"><table aria-label="${caption}"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>`;
}

function renderTables(data: ComeVaSnapshot): void {
  const tables = labourTables(t, LOCALE_TAG, data);
  if (tables === null) return;
  for (const node of document.querySelectorAll("[data-labour-table]")) {
    if (!(node instanceof HTMLElement)) continue;
    const kind = node.dataset["labourTable"];
    const table = kind === "history" ? tables.history : kind === "sex" ? tables.sex : kind === "groups" ? tables.groups : null;
    if (table === null) continue;
    node.innerHTML = tableMarkup(table);
    // Una tabella più larga del telefono scorre nel suo riquadro, e il bordo destro sfuma finché c'è
    // altro da vedere (data-more), come le tabelle di /crescita.
    const box = node.querySelector(".card-table");
    if (box instanceof HTMLElement) bindScrollEdge(box);
  }
}

// Una linea del grafico, con il suo nome, il suo colore e il suo ruolo: l'Italia piena in primario,
// l'UE-27 tratteggiata in grigio. Il nome sta in fondo alla linea.
interface PanelLine {
  readonly line: LabourLine;
  readonly name: string;
  readonly color: string;
  readonly role: "focus" | "peer";
  readonly dashed: boolean;
}

interface PanelSpec {
  readonly id: string;
  readonly lines: readonly PanelLine[];
  readonly axis: ValueAxisFormat;
  readonly extent: readonly number[];
}

// La larghezza che serve a destra per i nomi in fondo alle linee: circa 7px per carattere a 12px, più
// lo stacco dalla linea (come in /crescita).
function endLabelRoom(labels: readonly string[]): number {
  return labels.length ? Math.max(...labels.map(label => label.length)) * 7 + 12 : 16;
}

// La linea dell'Italia ha un punto dove parte e uno dove arriva, e l'ultimo valore scritto sotto il
// suo punto: è la cifra della risposta, ritrovata sul disegno. Il primo valore sta nella risposta: sul
// telefono, scritto accanto al punto, finiva sulle tacche dell'asse o sulla linea dell'UE.
function endValues(theme: Theme, spec: PanelLine, value: (rate: number) => string): Pick<EChartsSeries, "markPoint"> {
  const known = spec.line.values.flatMap((rate, index) => (rate === null ? [] : [{ index, rate }]));
  const first = known[0];
  const last = known.at(-1);
  if (spec.role !== "focus" || first === undefined || last === undefined || first.index === last.index) return {};
  const point = { symbol: "circle", symbolSize: pointSize(theme, "focus"), itemStyle: { color: spec.color } };
  return {
    markPoint: {
      data: [
        { coord: [first.index, first.rate] as const, ...point },
        { coord: [last.index, last.rate] as const, ...point, label: firstValueLabel(theme, value(last.rate), false, "right") }
      ]
    }
  };
}

function lineSeries(theme: Theme, spec: PanelLine, value: (rate: number) => string): EChartsSeries {
  return {
    id: spec.line.id,
    name: spec.name,
    type: "line",
    z: spec.role === "peer" ? 2 : 3,
    showSymbol: false,
    symbol: "circle",
    connectNulls: false,
    data: [...spec.line.values],
    lineStyle: chartLine(theme, spec.color, spec.role, spec.dashed ? "dashed" : "solid"),
    itemStyle: { color: spec.color },
    endLabel: {
      show: true,
      distance: 6,
      formatter: spec.name,
      ...chartName(theme, spec.role !== "peer", spec.role === "peer" ? theme.muted : theme.ink)
    },
    labelLayout: { moveOverlap: "shiftY" },
    ...endValues(theme, spec, value)
  };
}

// redraw ridisegna tutti i grafici della pagina quando un riquadro cambia misura: le tacche degli anni e
// lo spazio dei nomi dipendono dalla larghezza, e resize() da solo non li ricalcola.
function drawPanel(node: HTMLElement, quarters: readonly string[], spec: PanelSpec, redraw: () => void): void {
  const instance = fittedChart(node, redraw);
  if (instance === null) {
    if (echartsFailed()) {
      node.innerHTML = `<p class="playground-empty">${t`Il grafico non è disponibile: i valori sono nella tabella dei dettagli.`}</p>`;
      node.classList.add("is-empty");
    }
    return;
  }
  const theme = siteTheme();
  const words = comeVaWords(t, LOCALE_TAG);
  const last = quarters.length - 1;
  const label = (index: number): string => {
    const key = quarters[index];
    return key === undefined ? "" : words.periodLabel(quarterPeriod(key));
  };
  const right = endLabelRoom(spec.lines.map(item => item.name));
  const plot = {
    width: Math.max(0, instance.getWidth() - right - 2 * theme.chart.labelGap - theme.chart.fontSize * 2),
    height: Math.max(0, instance.getHeight() - theme.chart.inset.top - 2 * theme.chart.labelGap - theme.chart.fontSize)
  };
  const main = spec.lines[0]?.line.values ?? [];
  const scale = seriesScale(theme, main, spec.extent, true, spec.axis, plot, false);
  const shownYears = yearLabels(
    theme,
    quarters.map((key, index) => ({ year: quarterPeriod(key).year, at: index / Math.max(1, last) })),
    plot.width
  );
  const series = [...spec.lines].reverse().map(item => lineSeries(theme, item, spec.axis.value));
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
            const flagged = item.line.breaks.includes(index) ? ` · ${escapeHtml(t`interruzione di serie`)}` : "";
            return `${escapeHtml(item.name)}: <b>${value == null ? escapeHtml(t`dato non disponibile`) : escapeHtml(spec.axis.value(value))}</b>${flagged}`;
          });
          return `<b>${escapeHtml(label(index))}</b><br>${rows.join("<br>")}`;
        }
      },
      xAxis: {
        ...timeAxisName(theme, t`Anno`),
        type: "category",
        data: [...quarters],
        boundaryGap: false,
        axisLine: axisLine(theme),
        axisTick: { show: false },
        axisLabel: {
          ...yearAxisLabel(theme),
          interval: (index: number) => shownYears.has(index),
          formatter: (_value: string, index: number) => {
            const key = quarters[index];
            return key === undefined ? "" : String(quarterPeriod(key).year);
          }
        }
      },
      yAxis: valueAxis(theme, scale, { unit: spec.axis.unit, tick: spec.axis.tick }),
      series
    },
    { notMerge: true }
  );
}

function panelSpecs(data: ComeVaSnapshot): readonly PanelSpec[] {
  const theme = siteTheme();
  const words = comeVaWords(t, LOCALE_TAG);
  const panels = labourPanels(data);
  const percentAxis: ValueAxisFormat = { unit: "%", tick: value => words.tick.format(value), value: value => `${words.one.format(value)}%` };
  const known = (lines: readonly LabourLine[]): readonly number[] => lines.flatMap(item => item.values.filter((value): value is number => value !== null));
  return [
    {
      id: "labour-total-chart",
      lines: [
        { line: panels.total.italy, name: t`Italia`, color: theme.primary, role: "focus", dashed: false },
        { line: panels.total.eu, name: t`UE`, color: theme.aggregateGrey, role: "peer", dashed: true }
      ],
      axis: percentAxis,
      extent: known([panels.total.italy, panels.total.eu])
    }
  ];
}

// Ogni riquadro tiene il posto (aria-busy) finché il suo grafico non c'è o non si sa che non arriverà:
// lo dice la pagina, non uno spinner senza fine.
function renderCharts(data: ComeVaSnapshot): void {
  const quarters = data.labour.quarters;
  const redraw = (): void => {
    renderCharts(data);
  };
  for (const spec of panelSpecs(data)) {
    const node = document.getElementById(spec.id);
    if (!(node instanceof HTMLElement)) continue;
    drawPanel(node, quarters, spec, redraw);
    const panel = node.closest(".chart-panel");
    if (panel instanceof HTMLElement && (node.querySelector("svg, canvas") !== null || node.classList.contains("is-empty"))) panel.removeAttribute("aria-busy");
  }
}

export function createLabourController(data: ComeVaSnapshot): PlaygroundController {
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
      // I dettagli sono <details>: si aprono da soli. I disegni sotto il primo schermo si scoprono
      // quando arrivano in vista, una volta sola.
      bindReveals(document);
    }
  };
}

// I link della pagina di prima portano ancora alla domanda giusta: la scheda per governo (?governo=,
// ?serie=, #come-va-card, #come-va) porta alla prima domanda, la serie degli inattivi o dei disoccupati
// a «E chi non lavora?»; l'indirizzo si riscrive con l'ancora nuova.
const LEGACY_ANCHORS: Readonly<Record<string, string>> = {
  "come-va": "tasso-occupazione",
  "come-va-card": "tasso-occupazione"
};

export function restoreLabourLocation(): void {
  const url = new URL(window.location.href);
  const series = url.searchParams.get("serie");
  const asked =
    series === "disoccupati" || series === "inattivi"
      ? "chi-non-lavora"
      : url.searchParams.has("governo") || series !== null
        ? "tasso-occupazione"
        : url.hash.slice(1);
  const id = LEGACY_ANCHORS[asked] ?? asked;
  const target = id ? document.getElementById(id) : null;
  if (!target) return;
  const details = target.closest("details");
  if (details instanceof HTMLDetailsElement) details.open = true;
  if (url.search || url.hash.slice(1) !== id) window.history.replaceState(window.history.state, "", `${url.pathname}#${id}`);
  target.scrollIntoView({ block: "start" });
}
