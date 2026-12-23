// /comuni: quasi tutto è già nell'HTML (frasi, cifre, pile, barre, scontrino e colonne le scrive
// scripts/build-leads.ts da src/site/comuni-model.ts), e a dati arrivati la pagina lo riscrive con le
// stesse funzioni, così segue lo snapshot anche quando l'HTML è indietro (SITO-03). Qui resta quello
// che ha bisogno del browser: la ricerca del comune, che riscrive insieme confronto, scontrino e posto;
// l'interruttore (la misura della classifica); la linea degli anni tolta l'inflazione; la
// classifica di tutti i comuni, che arriva con l'elenco dopo il primo disegno; tabelle e file dei
// dettagli. Il comune scelto resta nella pagina: niente invii, niente salvataggi, niente indirizzo.

import { LOCALE_TAG, t } from "./app/i18n.ts";
import { bindScrollEdge, fittedChart } from "./chart-frame.ts";
import { cardTableMarkup, type CardTable } from "./card-table.ts";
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
import {
  type Comune,
  type ComuneChoice,
  comuniClasses,
  comuniCsv,
  comuniHeights,
  comuniOf,
  comuniTables,
  comuniTexts,
  comuniWidths,
  type ComuniView,
  DEFAULT_VIEW,
  exampleChoice,
  histogram,
  histogramMarkup,
  histogramTexts,
  incomeCsv,
  mapMark,
  neighboursOf,
  peerBarTexts,
  peerItems,
  peers,
  peersTitle,
  bySize,
  findComune,
  place,
  type RankMeasure,
  ranking,
  rankListMarkup,
  type RealHistory,
  realHistory,
  receiptCsv,
  RECEIPT_LINES,
  suggestComuni,
  tableRows
} from "./comuni-model.ts";
import { neighbourCsv, neighbourWheel, wheelList } from "./comuni-neighbours.ts";
import type { AppContext } from "./context.ts";
import { serializeCsv, type CsvFile } from "./csv.ts";
import { echartsFailed, echartsReady, type EChartsAxisTooltipParams } from "./echarts.ts";
import { fetchSnapshot } from "./fetch-snapshot.ts";
import { writeLeads } from "./lead-writer.ts";
import { bindPlaceSearch, SUGGESTIONS } from "./place-search.ts";
import { bindReveals } from "./reveal.ts";
import { comuniItems, isComuniRegion, SNAPSHOTS } from "./snapshots.ts";
import { escapeHtml, numberFormat } from "./text.ts";
import { siteTheme } from "./theme.ts";
import type { ComuniListSnapshot, ComuniSnapshot, InflationSnapshot, PlaygroundController } from "./types.ts";

interface ComuniState {
  view: ComuniView;
  list: ComuniListSnapshot | null;
  comuni: readonly Comune[];
  // L'ultima ricerca partita: una risposta arrivata tardi per un comune non più scelto si ignora.
  asked: string | null;
  filter: string;
}

// --- La linea degli anni ------------------------------------------------------------------------------

function drawHistory(node: HTMLElement, real: RealHistory, redraw: () => void): void {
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
  const euros = (value: number): string => t`${integer.format(Math.round(value))}\u00a0€`;
  const axis: ValueAxisFormat = { unit: t`€ del ${real.baseYear}`, tick: value => integer.format(value), value: euros };
  const years = real.points.map(point => point.year);
  const values = real.points.map(point => point.value);
  const last = Math.max(1, years.length - 1);
  // Due punti segnati: il primo anno e l'ultimo, con anno e valore; l'etichetta sta sopra la linea quando
  // la linea arriva salendo, così non la copre.
  const marks = [0, last];
  const plot = {
    width: Math.max(0, instance.getWidth() - 2 * theme.chart.labelGap - theme.chart.fontSize * 2),
    height: Math.max(0, instance.getHeight() - theme.chart.inset.top - 2 * theme.chart.labelGap - theme.chart.fontSize)
  };
  // Da zero: qualche centinaio di euro su un asse che parte da mille sembrerebbe un raddoppio.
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
          id: "comuni",
          name: t`Pagamenti dei comuni per residente`,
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
              label: pickedLabel(
                theme,
                `${String(years[index] ?? "")} · ${euros(values[index] ?? 0)}`,
                labelAlign(index / last),
                !(index > 0 && (values[index] ?? 0) > (values[index - 1] ?? 0))
              )
            }))
          }
        }
      ]
    },
    { notMerge: true }
  );
}

function renderChart(real: RealHistory): void {
  const node = document.getElementById("comuni-history-chart");
  if (!(node instanceof HTMLElement)) return;
  drawHistory(node, real, () => {
    renderChart(real);
  });
  const panel = node.closest(".chart-panel");
  if (panel instanceof HTMLElement && (node.querySelector("svg, canvas") !== null || node.classList.contains("is-empty"))) panel.removeAttribute("aria-busy");
}

// --- Tabelle e file -----------------------------------------------------------------------------------

function writeTable(kind: string, table: CardTable | null): void {
  for (const node of document.querySelectorAll(`[data-comuni-table="${kind}"]`)) {
    if (!(node instanceof HTMLElement)) continue;
    node.hidden = table === null;
    node.innerHTML = table === null ? "" : cardTableMarkup(table);
    const box = node.querySelector(".card-table");
    if (box instanceof HTMLElement) bindScrollEdge(box);
  }
}

function writeFile(kind: string, file: CsvFile | null): void {
  for (const link of document.querySelectorAll(`a[data-comuni-csv="${kind}"]`)) {
    if (!(link instanceof HTMLAnchorElement)) continue;
    link.hidden = file === null;
    if (file === null) continue;
    link.href = `data:text/csv;charset=utf-8,${encodeURIComponent(`\ufeff${serializeCsv(file)}`)}`;
    link.download = file.filename;
  }
}

// --- La terza domanda ----------------------------------------------------------------------------------

function renderPlace(data: ComuniSnapshot, state: ComuniState): void {
  const host = document.getElementById("comuni-place");
  const list = document.getElementById("comuni-rank-list");
  const unit = document.getElementById("comuni-rank-unit");
  const drawing = document.getElementById("comuni-rank-drawing");
  if (state.list === null || !host || !list) return;
  const rank = ranking(state.comuni, state.view.measure);
  const istat = state.view.chosen?.istat ?? data.example.istat;
  const where = place(rank, istat);
  if (where === null) {
    host.innerHTML = "";
    list.innerHTML = "";
  } else {
    const shape = histogram(rank, istat);
    host.innerHTML = shape === null ? "" : histogramMarkup(histogramTexts(t, LOCALE_TAG, data, shape, where), t);
    const group = peers(data.sizes, rank, istat);
    list.innerHTML = group === null ? "" : rankListMarkup(peerBarTexts(t, LOCALE_TAG, state.view.measure, group, istat));
    if (group !== null) {
      const title = peersTitle(t, LOCALE_TAG, data, group, state.view.measure);
      list.setAttribute("aria-label", title.label);
      if (unit) unit.textContent = title.unit;
    }
  }
  drawing?.removeAttribute("aria-busy");
  renderAllTable(state);
}

function renderAllTable(state: ComuniState): void {
  const table = document.querySelector('[data-comuni-table="all"]');
  if (!(table instanceof HTMLElement) || state.list === null) return;
  const found = tableRows(t, LOCALE_TAG, ranking(state.comuni, state.view.measure), state.filter);
  table.innerHTML = cardTableMarkup({
    caption: found.caption,
    head: [t`Posto`, t`Comune`, t`Residenti`, t`Euro per residente`, t`Euro pagati`],
    rows: found.rows
  });
  const box = table.querySelector(".card-table");
  if (box instanceof HTMLElement) bindScrollEdge(box);
}

// --- La ruota dei vicini e il comune sulla mappa --------------------------------------------------------

function renderWheel(choice: ComuneChoice): void {
  const node = document.getElementById("comuni-wheel");
  if (!(node instanceof HTMLElement)) return;
  const wheel = neighbourWheel(t, LOCALE_TAG, choice);
  node.innerHTML = wheel;
  node.closest(".step-visual")?.toggleAttribute("hidden", wheel === "");
  node.removeAttribute("aria-busy");
  const list = document.getElementById("comuni-wheel-list");
  if (!(list instanceof HTMLElement)) return;
  list.innerHTML = wheelList(LOCALE_TAG, choice);
  list.hidden = list.childElementCount === 0;
}

function renderMark(choice: ComuneChoice): void {
  const node = document.getElementById("comuni-map-mark");
  if (!(node instanceof HTMLElement)) return;
  const mark = mapMark(choice);
  node.textContent = mark.name;
  node.style.left = mark.left;
  node.style.top = mark.top;
  node.classList.toggle("is-left", mark.side === "left");
  node.hidden = false;
}

// --- Tutto insieme -------------------------------------------------------------------------------------

function setPressed(attribute: string, value: string): void {
  for (const button of document.querySelectorAll(`[${attribute}]`)) {
    if (!(button instanceof HTMLButtonElement)) continue;
    const on = button.getAttribute(attribute) === value;
    button.classList.toggle("active", on);
    button.setAttribute("aria-pressed", String(on));
  }
}

function render(data: ComuniSnapshot, inflation: InflationSnapshot, state: ComuniState): void {
  const input = { data, inflation, list: state.list };
  writeLeads({
    texts: comuniTexts(t, LOCALE_TAG, input, state.view),
    widths: comuniWidths(input, state.view),
    heights: comuniHeights(input, state.view),
    classes: comuniClasses(input, state.view)
  });
  // Lo scontrino ha dodici righe nell'HTML: un comune con meno voci nasconde quelle vuote, e la riga
  // delle altre voci se non ce ne sono.
  const choice: ComuneChoice = state.view.items ?? exampleChoice(data);
  for (const line of document.querySelectorAll("[data-comuni-line]")) {
    if (!(line instanceof HTMLElement)) continue;
    const index = line.dataset["comuniLine"];
    line.hidden = index === "rest" ? choice.items.items.length < RECEIPT_LINES : Number(index) > choice.items.items.length;
  }
  setPressed("data-comuni-measure", state.view.measure);
  const tables = comuniTables(t, LOCALE_TAG, input, state.view);
  writeTable("mix", tables.mix);
  writeTable("pair", tables.pair);
  writeTable("receipt", tables.receipt);
  writeTable("near", tables.near);
  writeTable("income", tables.income);
  writeTable("top", tables.top);
  writeTable("history", tables.history);
  writeFile("receipt", receiptCsv(t, data, choice));
  writeFile("near", neighbourCsv(t, data.year, choice.istat, choice));
  writeFile("income", incomeCsv(t, data, choice));
  writeFile("all", state.list === null ? null : comuniCsv(t, data, state.list));
  renderWheel(choice);
  renderMark(choice);
  const real = realHistory(data, inflation);
  if (real !== null) renderChart(real);
  renderPlace(data, state);
}

export function createComuniController(context: AppContext, data: ComuniSnapshot, inflation: InflationSnapshot): PlaygroundController {
  const state: ComuniState = { view: DEFAULT_VIEW, list: null, comuni: [], asked: null, filter: "" };
  let bound = false;
  const draw = (): void => {
    render(data, inflation, state);
  };

  // Un comune scelto: le sue voci arrivano dal file della sua regione. Fino ad allora la pagina resta
  // sul comune di prima; se il file non arriva, la ricerca lo dice.
  const choose = async (comune: Comune | null, status: HTMLElement | null): Promise<void> => {
    if (comune === null) {
      state.asked = null;
      state.view = { ...state.view, chosen: null, items: null };
      draw();
      return;
    }
    // Prima di tutto: una risposta lenta di un comune chiesto prima non deve più valere.
    state.asked = comune.istat;
    if (state.view.chosen?.istat === comune.istat) return;
    if (!isComuniRegion(comune.region)) return;
    try {
      const file = await fetchSnapshot(comuniItems(comune.region));
      const items = file.comuni[comune.istat];
      if (state.asked !== comune.istat || items === undefined) return;
      state.view = {
        ...state.view,
        chosen: comune,
        items: {
          istat: comune.istat,
          name: comune.name,
          province: comune.province,
          residents: comune.residents,
          euros: comune.euros,
          items,
          names: file.names,
          peers: peerItems(file, comune.residents),
          neighbours: neighboursOf(file, state.comuni, comune.istat)
        }
      };
      if (status) status.textContent = "";
      draw();
    } catch {
      if (status) status.textContent = t`Le voci di questo comune non sono arrivate. Riprova fra poco.`;
    }
  };

  const bindSearch = (): void => {
    const input = document.getElementById("comuni-search");
    const status = document.getElementById("comuni-search-status");
    if (!(input instanceof HTMLInputElement)) return;
    const sorted = bySize(state.comuni);
    input.disabled = false;
    const search = (): void => {
      const query = input.value;
      const found = findComune(state.comuni, query);
      if (status)
        status.textContent = found === null && query.trim() !== "" && suggestComuni(sorted, query, 1).length === 0 ? t`Nessun comune con questo nome.` : "";
      if (query.trim() === "") void choose(null, status);
      else if (found !== null) void choose(found, status);
      // Il testo non nomina più un comune solo: un file chiesto prima non va più applicato.
      else state.asked = null;
    };
    bindPlaceSearch({ id: "comuni-search", suggest: query => suggestComuni(sorted, query, SUGGESTIONS), pick: search });
    input.addEventListener("input", search);
    input.addEventListener("keydown", event => {
      if (event.key !== "Escape") return;
      input.value = "";
      input.dispatchEvent(new Event("input"));
    });
  };

  return {
    render: draw,
    bind() {
      if (bound) return;
      bound = true;
      bindReveals(document);
      for (const button of document.querySelectorAll("[data-comuni-measure]")) {
        button.addEventListener("click", () => {
          const measure: RankMeasure = button.getAttribute("data-comuni-measure") === "abs" ? "abs" : "per";
          state.view = { ...state.view, measure };
          draw();
        });
      }
      const filter = document.getElementById("comuni-filter");
      if (filter instanceof HTMLInputElement)
        filter.addEventListener("input", () => {
          state.filter = filter.value;
          renderAllTable(state);
        });
      // L'elenco dei comuni arriva dopo il primo disegno: poi si accendono la ricerca e la classifica.
      fetchSnapshot(SNAPSHOTS.comuniList).then(
        list => {
          state.list = list;
          state.comuni = comuniOf(list);
          if (filter instanceof HTMLInputElement) filter.disabled = false;
          bindSearch();
          draw();
        },
        () => {
          const status = document.getElementById("comuni-search-status");
          if (status) status.textContent = t`L’elenco dei comuni non è arrivato. Ricarica la pagina per riprovare.`;
          document.getElementById("comuni-rank-drawing")?.removeAttribute("aria-busy");
        }
      );
      context.playgrounds.set("comuni", this);
    }
  };
}

// A dati arrivati (src/site/pages.ts): frasi e disegni, poi la linea quando arriva ECharts.
export function startPage(context: AppContext, [data, inflation]: readonly [ComuniSnapshot, InflationSnapshot]): void {
  const page = createComuniController(context, data, inflation);
  page.render();
  page.bind();
  void echartsReady().then(() => {
    page.render();
  });
}
