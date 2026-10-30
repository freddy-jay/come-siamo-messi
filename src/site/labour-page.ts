// /lavoro sul modello A2. Quasi tutto è già nell'HTML: frasi, cifre e barre le scrive
// scripts/build-leads.ts da src/site/labour-model.ts, e i dettagli si aprono da soli (<details>). Qui
// resta quello che ha bisogno del browser: i quattro grafici a linee (il tasso di occupazione
// dell'Italia e dell'UE-27 e la loro distanza, poi donne e uomini), le tre tabelle dei dettagli e la
// riscrittura delle frasi dallo snapshot arrivato. I tassi sono di Eurostat; distanze, variazioni in
// punti e composizione su 100 persone sono calcoli del portale, e la pagina lo dice dove li mostra.
//
// La rottura di serie del T1 2018 italiano (flag «b» di Eurostat) interrompe la linea: il tratto fra il
// trimestre prima e quello segnalato non si disegna, il punto segnalato resta, vuoto, con un filo
// verticale tratteggiato. La regola è guidata dai flag dello snapshot, non da una data scritta qui.

import { LOCALE_TAG, t } from "./app/i18n.ts";
import { bindScrollEdge, fittedChart } from "./chart-frame.ts";
import {
  axisLine,
  timeChartGrid,
  timeAxisName,
  chartLine,
  chartName,
  chartTooltip,
  flaggedPoint,
  pointSize,
  seriesBreak,
  seriesScale,
  valueAxis,
  type ValueAxisFormat,
  yearAxisLabel,
  yearLabels
} from "./chart-theme.ts";
import { comeVaWords, quarterPeriod } from "./come-va-model.ts";
import { echartsFailed, type EChartsAxisTooltipParams, type EChartsSeries } from "./echarts.ts";
import { labourPanels, labourTables, labourTexts, labourWidths, type LabourLine, type LabourTable } from "./labour-model.ts";
import { escapeHtml } from "./text.ts";
import { siteTheme, type Theme } from "./theme.ts";
import type { ComeVaSnapshot, PlaygroundController } from "./types.ts";

// Le scritte e le larghezze riscritte dallo snapshot arrivato, con le stesse funzioni di
// scripts/build-leads.ts: se l'HTML è indietro rispetto ai dati, a dati arrivati la pagina dice quello
// che dice lo snapshot (SITO-03). Di solito non cambia niente.
function renderTexts(data: ComeVaSnapshot): void {
  const texts = labourTexts(t, LOCALE_TAG, data);
  const widths = labourWidths(data);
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

// Una linea del pannello, con il suo nome, il suo colore e il suo ruolo: l'Italia piena in primario,
// l'UE-27 tratteggiata in grigio, la distanza in primario.
interface PanelLine {
  readonly line: LabourLine;
  readonly name: string;
  readonly color: string;
  readonly role: "focus" | "peer" | "series";
  readonly dashed: boolean;
  readonly endName: boolean;
}

interface PanelSpec {
  readonly id: string;
  readonly lines: readonly PanelLine[];
  readonly axis: ValueAxisFormat;
  // I valori che la scala deve contenere: due pannelli affiancati (donne e uomini) li condividono, così
  // la stessa altezza vuol dire lo stesso tasso.
  readonly extent: readonly number[];
  readonly zeroBased: boolean;
}

// La larghezza che serve a destra per i nomi in fondo alle linee: circa 7px per carattere a 12px, più
// lo stacco dalla linea (come in /crescita).
function endLabelRoom(labels: readonly string[]): number {
  return labels.length ? Math.max(...labels.map(label => label.length)) * 7 + 12 : 16;
}

// I tratti di una linea fra una rottura di serie e la successiva: ognuno ha i valori della linea nel suo
// tratto e null fuori, così la linea si interrompe prima del trimestre segnalato e riparte da lì.
function segments(line: LabourLine): readonly (readonly (number | null)[])[] {
  const cuts = [0, ...line.breaks.filter(index => index > 0), line.values.length];
  return cuts.slice(0, -1).map((start, part) => {
    const end = cuts[part + 1] ?? line.values.length;
    return line.values.map((value, index) => (index >= start && index < end ? value : null));
  });
}

function lineSeries(theme: Theme, spec: PanelLine): readonly EChartsSeries[] {
  const parts = segments(spec.line);
  const last = parts.length - 1;
  return parts.map((data, part): EChartsSeries => {
    const breakAt = part > 0 ? spec.line.breaks.filter(index => index > 0)[part - 1] : undefined;
    const point = breakAt === undefined ? null : spec.line.values[breakAt];
    const flagged = flaggedPoint(theme, spec.color, pointSize(theme, spec.role === "peer" ? "peer" : "focus"));
    return {
      id: `${spec.line.id}-${String(part)}`,
      name: spec.name,
      type: "line",
      z: spec.role === "peer" ? 2 : 3,
      showSymbol: false,
      symbol: "circle",
      connectNulls: false,
      data: [...data],
      lineStyle: chartLine(theme, spec.color, spec.role, spec.dashed ? "dashed" : "solid"),
      itemStyle: { color: spec.color },
      ...(part === last && spec.endName
        ? {
            endLabel: {
              show: true,
              distance: 6,
              formatter: spec.name,
              ...chartName(theme, spec.role !== "peer", spec.role === "peer" ? theme.muted : theme.ink)
            }
          }
        : {}),
      labelLayout: { moveOverlap: "shiftY" },
      // Il trimestre segnalato: il punto resta, vuoto (segnalato dalla fonte), con un filo verticale
      // tratteggiato dove la linea si interrompe.
      ...(breakAt === undefined || point == null
        ? {}
        : {
            markPoint: { data: [{ coord: [breakAt, point] as const, symbol: "circle", ...flagged }] },
            markLine: { silent: true, symbol: "none", label: { show: false }, lineStyle: seriesBreak(theme), data: [{ xAxis: breakAt }] }
          })
    };
  });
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
  const right = endLabelRoom(spec.lines.filter(item => item.endName).map(item => item.name));
  const plot = {
    width: Math.max(0, instance.getWidth() - right - 2 * theme.chart.labelGap - theme.chart.fontSize * 2),
    height: Math.max(0, instance.getHeight() - theme.chart.inset.top - 2 * theme.chart.labelGap - theme.chart.fontSize)
  };
  const main = spec.lines[0]?.line.values ?? [];
  const scale = seriesScale(theme, main, spec.extent, spec.zeroBased, spec.axis, plot, false);
  const shownYears = yearLabels(
    theme,
    quarters.map((key, index) => ({ year: quarterPeriod(key).year, at: index / Math.max(1, last) })),
    plot.width
  );
  const series = [...spec.lines].reverse().flatMap(item => lineSeries(theme, item));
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
            const flagged = item.line.breaks.includes(index) ? ` · ${escapeHtml(t`rottura di serie`)}` : "";
            return `${escapeHtml(item.name)}: <b>${value == null ? escapeHtml(t`dato non disponibile`) : escapeHtml(spec.axis.value(value))}</b>${flagged}`;
          });
          return `<b>${escapeHtml(label(index))}</b><br>${rows.join("<br>")}`;
        }
      },
      xAxis: {
        ...timeAxisName(theme, t`Trimestre`),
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
  const pointsAxis: ValueAxisFormat = { unit: t`punti`, tick: value => words.tick.format(value), value: value => t`${words.one.format(value)}\u00a0punti` };
  const pair = (italy: LabourLine, eu: LabourLine): readonly PanelLine[] => [
    { line: italy, name: t`Italia`, color: theme.primary, role: "focus", dashed: false, endName: true },
    { line: eu, name: t`UE-27`, color: theme.aggregateGrey, role: "peer", dashed: true, endName: true }
  ];
  const known = (lines: readonly LabourLine[]): readonly number[] => lines.flatMap(item => item.values.filter((value): value is number => value !== null));
  const sexExtent = known([panels.women.italy, panels.women.eu, panels.men.italy, panels.men.eu]);
  return [
    {
      id: "labour-total-chart",
      lines: pair(panels.total.italy, panels.total.eu),
      axis: percentAxis,
      extent: known([panels.total.italy, panels.total.eu]),
      zeroBased: false
    },
    {
      id: "labour-gap-chart",
      lines: [{ line: panels.gap, name: t`UE-27 meno Italia`, color: theme.primary, role: "series", dashed: false, endName: false }],
      axis: pointsAxis,
      extent: known([panels.gap]),
      zeroBased: true
    },
    { id: "labour-women-chart", lines: pair(panels.women.italy, panels.women.eu), axis: percentAxis, extent: sexExtent, zeroBased: false },
    { id: "labour-men-chart", lines: pair(panels.men.italy, panels.men.eu), axis: percentAxis, extent: sexExtent, zeroBased: false }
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
      // I dettagli sono <details>: si aprono da soli.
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
