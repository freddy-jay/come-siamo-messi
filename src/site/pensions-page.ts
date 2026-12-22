// /pensioni sul modello A2. Quasi tutto è già nell'HTML: frasi, cifre, disegni e classi li scrive
// scripts/build-leads.ts da src/site/pensions-model.ts, e i dettagli si aprono da soli (<details>).
// Qui resta quello che ha bisogno del browser: il grafico a linee della quota sul PIL (Italia e UE-27)
// con il suo massimo segnato, le cinque tabelle dei dettagli, la riscrittura delle frasi dallo
// snapshot arrivato e i disegni che si scoprono allo scorrimento (src/site/reveal.ts). I valori sono
// di Eurostat; somme, resti, quote e beneficiari per 100 occupati sono calcoli del portale, e la pagina
// lo dice dove li mostra.

import { LOCALE_TAG, t } from "./app/i18n.ts";
import { bindScrollEdge, fittedChart } from "./chart-frame.ts";
import { cardTableMarkup } from "./card-table.ts";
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
  valueAxis,
  type ValueAxisFormat,
  yearAxisLabel,
  yearLabels
} from "./chart-theme.ts";
import { echartsReady, echartsFailed, type EChartsAxisTooltipParams, type EChartsSeries } from "./echarts.ts";
import {
  historyFigures,
  historyPanel,
  pensionsClasses,
  pensionsTables,
  pensionsTexts,
  pensionsWidths,
  pensionsWords,
  type PensionsLine
} from "./pensions-model.ts";
import { writeLeads } from "./lead-writer.ts";
import { bindReveals } from "./reveal.ts";
import { escapeHtml } from "./text.ts";
import { siteTheme, type Theme } from "./theme.ts";
import type { PensionsSnapshot, PlaygroundController } from "./types.ts";
import type { AppContext } from "./context.ts";

// Le scritte, le larghezze, le altezze e le classi riscritte dallo snapshot arrivato (src/site/lead-writer.ts).
function renderTexts(data: PensionsSnapshot): void {
  writeLeads({
    texts: pensionsTexts(t, LOCALE_TAG, data),
    widths: pensionsWidths(data),
    classes: pensionsClasses(data)
  });
}

function renderTables(data: PensionsSnapshot): void {
  const tables = pensionsTables(t, LOCALE_TAG, data);
  if (tables === null) return;
  for (const node of document.querySelectorAll("[data-pensions-table]")) {
    if (!(node instanceof HTMLElement)) continue;
    const kind = node.dataset["pensionsTable"];
    const table =
      kind === "history"
        ? tables.history
        : kind === "mix"
          ? tables.mix
          : kind === "people"
            ? tables.people
            : kind === "average"
              ? tables.average
              : kind === "funding"
                ? tables.funding
                : null;
    if (table === null) continue;
    node.innerHTML = cardTableMarkup(table);
    // Una tabella più larga del telefono scorre nel suo riquadro, e il bordo destro sfuma finché c'è
    // altro da vedere (data-more), come le tabelle di /europa.
    const box = node.querySelector(".card-table");
    if (box instanceof HTMLElement) bindScrollEdge(box);
  }
}

// Il punto segnato sulla linea dell'Italia: l'anno con la quota più alta, con anno e valore scritti
// sopra, così la cifra della frase si trova sul disegno senza toccare nulla.
interface PeakMark {
  readonly index: number;
  readonly value: number;
  readonly text: string;
  // Dove sta lungo l'asse, da 0 a 1: l'etichetta si allinea verso il centro vicino ai bordi.
  readonly at: number;
}

interface PanelLine {
  readonly line: PensionsLine;
  readonly name: string;
  readonly focus: boolean;
  readonly peak: PeakMark | null;
  // Il primo punto di una linea che comincia più tardi (l'UE), con l'anno scritto sotto: senza, la linea
  // tratteggiata sembrava partire da un dato e non dal primo anno pubblicato (revisione del 14 dicembre).
  readonly start: PeakMark | null;
}

// La larghezza che serve a destra per i nomi in fondo alle linee: circa 7px per carattere a 12px, più
// lo stacco dalla linea (come in /disuguaglianza).
function endLabelRoom(labels: readonly string[]): number {
  return labels.length ? Math.max(...labels.map(label => label.length)) * 7 + 12 : 16;
}

// I tratti di una linea: la serie si spezza in ogni interruzione di serie («b»), che apre il tratto
// nuovo; ogni tratto ha null fuori dai suoi anni, così i tratti non si collegano e nessun punto si perde.
function segments(line: PensionsLine): readonly (readonly (number | null)[])[] {
  const starts = [0, ...line.breaks];
  return starts.map((start, position) => {
    const end = starts[position + 1] ?? line.values.length;
    return line.values.map((value, index) => (index >= start && index < end ? value : null));
  });
}

// La linea dell'Italia piena, in primario; quella dell'UE-27 grigia e tratteggiata, con il nome in fondo.
function lineSeries(theme: Theme, spec: PanelLine): readonly EChartsSeries[] {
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
    ...(index === 0 && spec.start !== null
      ? {
          markPoint: {
            data: [
              {
                coord: [spec.start.index, spec.start.value] as const,
                symbol: "circle",
                symbolSize: pointSize(theme, "peer"),
                itemStyle: markedPoint(theme, color),
                label: pickedLabel(theme, spec.start.text, labelAlign(spec.start.at), true)
              }
            ]
          }
        }
      : {}),
    ...(index === parts.length - 1
      ? {
          endLabel: { show: true, distance: 6, formatter: spec.name, ...chartName(theme, spec.focus, spec.focus ? theme.ink : theme.muted) },
          labelLayout: { moveOverlap: "shiftY" },
          ...(spec.peak === null
            ? {}
            : {
                markPoint: {
                  data: [
                    {
                      coord: [spec.peak.index, spec.peak.value] as const,
                      symbol: "circle",
                      symbolSize: pointSize(theme, "focus"),
                      itemStyle: markedPoint(theme, color),
                      label: pickedLabel(theme, spec.peak.text, labelAlign(spec.peak.at))
                    }
                  ]
                }
              })
        }
      : {})
  }));
}

// Il grafico della seconda domanda: la quota sul PIL anno per anno, nessuna legenda (i nomi stanno in
// fondo alle linee). Un anno senza dato è un buco: la linea dell'UE-27 comincia dove comincia il suo
// dato, non sale da zero.
function drawHistory(node: HTMLElement, data: PensionsSnapshot, redraw: () => void): void {
  const instance = fittedChart(node, redraw);
  if (instance === null) {
    if (echartsFailed()) {
      node.innerHTML = `<p class="playground-empty">${t`Il grafico non è disponibile: i valori sono nella tabella qui sotto.`}</p>`;
      node.classList.add("is-empty");
    }
    return;
  }
  const theme = siteTheme();
  const words = pensionsWords(t, LOCALE_TAG);
  const panel = historyPanel(data);
  const axis: ValueAxisFormat = { unit: t`euro`, tick: value => words.tick.format(value), value: value => words.euros(value) };
  const years = panel.years;
  const last = years.length - 1;
  // Il massimo si segna se non è l'ultimo anno: lì c'è già il nome della linea.
  const figures = historyFigures(data);
  const peakIndex = figures === null || figures.peak.year === figures.last.year ? -1 : years.indexOf(figures.peak.year);
  const peak: PeakMark | null =
    figures === null || peakIndex < 0
      ? null
      : {
          index: peakIndex,
          value: figures.peak.value,
          text: `${String(figures.peak.year)} · ${words.euros(figures.peak.value)}`,
          at: peakIndex / Math.max(1, last)
        };
  const lines: readonly PanelLine[] = panel.lines.map(line => {
    const first = line.values.findIndex(value => value !== null);
    const value = first < 0 ? null : (line.values[first] ?? null);
    return {
      line,
      name: line.id === "IT" ? t`Italia` : t`UE`,
      focus: line.id === "IT",
      peak: line.id === "IT" ? peak : null,
      // Solo una linea che comincia dopo il primo anno del grafico: lì il lettore si chiede dov'è il resto.
      start:
        first > 0 && value !== null
          ? { index: first, value, text: t`${line.id === "IT" ? t`Italia` : t`UE`}: dati dal ${String(years[first] ?? "")}`, at: first / Math.max(1, last) }
          : null
    };
  });
  const right = endLabelRoom(lines.map(item => item.name));
  const plot = {
    width: Math.max(0, instance.getWidth() - right - 2 * theme.chart.labelGap - theme.chart.fontSize * 2),
    height: Math.max(0, instance.getHeight() - theme.chart.inset.top - 2 * theme.chart.labelGap - theme.chart.fontSize)
  };
  const known = lines.flatMap(item => item.line.values.filter((value): value is number => value !== null));
  const main = lines[0]?.line.values ?? [];
  // Da zero: una quota del PIL che si muove fra 12 e 18 su un asse che parte da 11 sembrerebbe
  // raddoppiare; l'asse non deve decidere la conclusione del lettore.
  const scale = seriesScale(theme, main, known, true, axis, plot, false);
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
          const rows = lines.map(item => {
            const value = item.line.values[index];
            return `${escapeHtml(item.name)}: <b>${escapeHtml(value == null ? t`dato non disponibile` : axis.value(value))}</b>`;
          });
          return `<b>${escapeHtml(String(years[index] ?? ""))}</b><br>${rows.join("<br>")}`;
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
      series: [...lines].reverse().flatMap(item => lineSeries(theme, item))
    },
    { notMerge: true }
  );
}

// Il riquadro tiene il posto (aria-busy) finché il grafico non c'è o non si sa che non arriverà: lo
// dice la pagina, non uno spinner senza fine.
function renderChart(data: PensionsSnapshot): void {
  const node = document.getElementById("pensions-history-chart");
  if (!(node instanceof HTMLElement)) return;
  drawHistory(node, data, () => {
    renderChart(data);
  });
  const panel = node.closest(".chart-panel");
  if (panel instanceof HTMLElement && (node.querySelector("svg, canvas") !== null || node.classList.contains("is-empty"))) panel.removeAttribute("aria-busy");
}

export function createPensionsController(data: PensionsSnapshot): PlaygroundController {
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
      // Le righe e i dettagli sono <details>: si aprono da soli. I disegni sotto il primo schermo si
      // scoprono quando arrivano in vista, una volta sola.
      bindReveals(document);
    }
  };
}

// I link della pagina di prima portano ancora alla domanda giusta: la scheda della spesa (?scene=spend,
// #pensions-playground) alla prima domanda, quella degli occupati per pensionato (?scene=workers,
// #pensions-workers) alla quarta, quella del finanziamento (?scene=funding, #pensions-funding) alla
// scheda in «Altre domande», che si apre. La missione del bilancio e le previsioni di popolazione non
// ci sono più: i loro link (?scene=retirement, #pension-budget, #pensions-retirement, #pension-more)
// portano in cima. ?anno=, ?eta=, ?voce= e i confronti non servono più. L'indirizzo si riscrive con
// l'ancora nuova.
const LEGACY_ANCHORS: Readonly<Record<string, string>> = {
  "pensions-playground": "peso",
  "pensions-workers": "persone",
  "pensions-funding": "finanziamento",
  "pension-budget": "pensioni",
  "pensions-retirement": "pensioni",
  "pension-more": "pensioni",
  spend: "peso",
  workers: "persone",
  funding: "finanziamento",
  retirement: "pensioni"
};

const LEGACY_PARAMS: readonly string[] = ["scene", "anno", "eta", "voce"];

function isLegacyParam(name: string): boolean {
  return LEGACY_PARAMS.includes(name) || name.startsWith("da.pensioni.") || name.startsWith("a.pensioni.");
}

export function restorePensionsLocation(): void {
  const url = new URL(window.location.href);
  const legacy = [...url.searchParams.keys()].filter(isLegacyParam);
  const scene = url.searchParams.get("scene") ?? "";
  const asked = url.hash.slice(1) || scene || (legacy.length ? "peso" : "");
  const id = LEGACY_ANCHORS[asked] ?? asked;
  const target = id ? document.getElementById(id) : null;
  for (const name of legacy) url.searchParams.delete(name);
  const address = `${url.pathname}${url.search}`;
  if (!target) {
    if (legacy.length) window.history.replaceState(window.history.state, "", `${address}${url.hash}`);
    return;
  }
  const details = target.closest("details");
  if (details instanceof HTMLDetailsElement) details.open = true;
  if (legacy.length || url.hash.slice(1) !== id) window.history.replaceState(window.history.state, "", `${address}#${id}`);
  target.scrollIntoView({ block: "start" });
}

// A dati arrivati (src/site/pages.ts): il grafico della quota sul PIL e le tabelle, e il grafico di nuovo
// quando arriva ECharts. I disegni si scoprono dopo l'eventuale salto a un'ancora.
export function startPage(context: AppContext, data: PensionsSnapshot): void {
  const page = createPensionsController(data);
  context.playgrounds.set("pensions", page);
  page.render();
  restorePensionsLocation();
  page.bind();
  void echartsReady().then(() => {
    page.render();
  });
}
