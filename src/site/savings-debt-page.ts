// /risparmio-e-debito: frasi, cifre, barre e pile sono già nell'HTML (le scrive scripts/build-leads.ts da
// src/site/savings-debt-model.ts), e a dati arrivati la pagina le riscrive con le stesse funzioni, così
// segue lo snapshot anche quando l'HTML è indietro. Qui resta quello che ha bisogno del browser: il paese
// messo accanto all'Italia nella prima domanda (il menu, il grafico a punti, ?paese=), le caselle degli
// anni della terza domanda e le colonne nei suoi dettagli, le tabelle dei dettagli.
//
// Revisione di PR 96 (14 dicembre 2026): i nomi dei paesi nel grafico stavano sulla stessa serie dei
// punti e prendevano il tocco al posto del punto vicino (Francia dava Italia, Irlanda dava Danimarca).
// Ora i nomi sono una serie a parte che non riceve eventi (silent), e il punto, il menu, la riga e la
// tabella leggono tutti lo stesso codice del paese. I disegni sono interi da subito: niente entrate allo
// scorrimento né impulsi.

import { LOCALE_TAG, t } from "./app/i18n.ts";
import { cardTableMarkup } from "./card-table.ts";
import { bindScrollEdge, fittedChart } from "./chart-frame.ts";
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
import { echartsFailed, echartsReady, type EChartsClickParams, type EChartsScatterPoint } from "./echarts.ts";
import { gapColumnsMarkup } from "./gap-columns.ts";
import { writeLeads } from "./lead-writer.ts";
import {
  countryName,
  countryPoints,
  defaultPeer,
  foreignGaps,
  foreignTiles,
  pairTexts,
  pairWidths,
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
import type { DebtSnapshot, PlaygroundController, SavingsDebtSnapshot } from "./types.ts";
import type { AppContext } from "./context.ts";

// Il paese accanto all'Italia, nel link: ?paese=FR.
const PEER_PARAM = "paese";

interface PeerState {
  peer: string;
}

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
    if (!(box instanceof HTMLElement)) continue;
    // La prima colonna (l'anno, il paese, la voce) resta ferma quando la tabella scorre di lato.
    box.classList.add("has-sticky-first");
    bindScrollEdge(box);
  }
}

// La terza domanda: una casella uguale per anno, sopra la riga gli anni in cui l'Italia ha preso in
// prestito dall'estero e sotto quelli in cui gli ha prestato; nei dettagli le colonne alte quanto il
// saldo (src/site/gap-columns.ts).
function renderColumns(data: SavingsDebtData): void {
  const empty = `<p class="playground-empty">${t`Il grafico non è disponibile: i valori sono nella tabella dei dettagli.`}</p>`;
  const tiles = document.getElementById("sd-history-chart");
  if (tiles instanceof HTMLElement) {
    tiles.innerHTML = gapColumnsMarkup(foreignTiles(data.sectors.balances.italy)) ?? empty;
    tiles.closest(".chart-panel")?.removeAttribute("aria-busy");
  }
  const amounts = document.getElementById("sd-history-amounts");
  if (amounts instanceof HTMLElement) amounts.innerHTML = gapColumnsMarkup(foreignGaps(data.sectors.balances.italy)) ?? empty;
}

// --- Il paese accanto all'Italia ------------------------------------------------------------------

function knownPeer(points: readonly CountryPoint[], geo: string | null): string | null {
  return geo !== null && geo !== "IT" && points.some(point => point.geo === geo) ? geo : null;
}

function peerFromUrl(points: readonly CountryPoint[]): string | null {
  return knownPeer(points, new URLSearchParams(window.location.search).get(PEER_PARAM));
}

function writePeerUrl(geo: string, fallback: string | null): void {
  const url = new URL(window.location.href);
  if (geo === fallback) url.searchParams.delete(PEER_PARAM);
  else url.searchParams.set(PEER_PARAM, geo);
  window.history.replaceState(window.history.state, "", url);
}

// Il menu dei paesi: tutti tranne l'Italia, in ordine di nome. Si scrive una volta sola; dopo si
// cambia solo la scelta, così il menu che il lettore sta usando tiene il fuoco.
function fillSelect(select: HTMLSelectElement, points: readonly CountryPoint[], peer: string): void {
  if (select.dataset["filled"] !== "true") {
    const collator = new Intl.Collator(LOCALE_TAG);
    const options = points
      .filter(point => point.geo !== "IT")
      .map(point => ({ geo: point.geo, name: countryName(LOCALE_TAG, point.geo) }))
      .sort((a, b) => collator.compare(a.name, b.name));
    select.innerHTML = options.map(option => `<option value="${escapeHtml(option.geo)}">${escapeHtml(option.name)}</option>`).join("");
    select.dataset["filled"] = "true";
    select.disabled = false;
  }
  if (select.value !== peer) select.value = peer;
}

function renderPair(data: SavingsDebtData, peer: string): void {
  writeLeads({ texts: pairTexts(t, LOCALE_TAG, data, peer), widths: pairWidths(data, peer) });
}

// --- Il grafico a punti ---------------------------------------------------------------------------

function drawCountries(node: HTMLElement, data: SavingsDebtData, state: PeerState, choose: (geo: string) => void, redraw: () => void): void {
  const instance = fittedChart<EChartsScatterPoint>(node, redraw);
  if (instance === null) {
    if (echartsFailed()) {
      node.innerHTML = `<p class="playground-empty">${t`Il grafico non è disponibile in questo momento.`}</p>`;
      node.classList.add("is-empty");
    }
    return;
  }
  const theme = siteTheme();
  const points = countryPoints(data.sectors);
  const one = numberFormat(LOCALE_TAG, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const integer = numberFormat(LOCALE_TAG, { maximumFractionDigits: 0 });
  const xScale = valueScale(0, Math.max(...points.map(point => point.debt)), true, "tick");
  const yScale = valueScale(0, Math.max(...points.map(point => point.saving)) * 1.2, true, "tick");
  const narrow = instance.getWidth() < theme.chart.narrow;
  const role = (geo: string): "italy" | "peer" | "other" => (geo === "IT" ? "italy" : geo === state.peer ? "peer" : "other");
  // I punti: quelli che si toccano. L'Italia piena in primario con l'anello del fondo; il paese scelto
  // in inchiostro, più grande, con lo stesso anello; gli altri grigi.
  const dots: EChartsScatterPoint[] = points.map(point => {
    const kind = role(point.geo);
    return {
      value: [point.debt, point.saving],
      name: point.geo,
      symbolSize: pointSize(theme, kind === "other" ? "peer" : "selected"),
      itemStyle: kind === "italy" ? markedPoint(theme, theme.primary) : kind === "peer" ? markedPoint(theme, theme.ink) : { color: theme.barGrey }
    };
  });
  // I nomi: una serie a parte che non riceve eventi (silent), solo per l'Italia e il paese scelto. Un
  // nome che si sovrappone a un altro non si scrive.
  const labels: EChartsScatterPoint[] = points
    .filter(point => role(point.geo) !== "other")
    .map(point => {
      const italy = point.geo === "IT";
      const name = countryName(LOCALE_TAG, point.geo);
      return {
        value: [point.debt, point.saving],
        name: point.geo,
        // Lo stesso punto della serie sotto, disegnato sopra uguale: la serie non riceve eventi, quindi il
        // tocco arriva al punto sotto.
        symbolSize: pointSize(theme, "selected"),
        itemStyle: markedPoint(theme, italy ? theme.primary : theme.ink),
        label: {
          show: true,
          // Sul telefono il nome a sinistra dell'Italia coprirebbe il punto di un altro paese.
          position: narrow && italy ? "top" : point.debt > xScale.max * 0.75 ? "left" : "right",
          distance: theme.chart.labelGap,
          ...chartName(theme, true, italy ? theme.primary : theme.ink),
          formatter: name
        }
      };
    });
  instance.setOption(
    {
      animation: false,
      grid: chartGrid(theme, { bottom: theme.chart.inset.bottom + theme.chart.fontSize + 2 * theme.chart.labelGap, right: theme.chart.labelGap * 2 }),
      tooltip: {
        ...chartTooltip(theme, "item"),
        formatter: (params: { readonly seriesIndex: number; readonly dataIndex: number }): string => {
          if (params.seriesIndex !== 0) return "";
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
      series: [
        { id: "countries", type: "scatter", data: dots, cursor: "pointer", emphasis: { disabled: true } },
        { id: "names", type: "scatter", data: labels, silent: true, z: 3, labelLayout: { hideOverlap: true } }
      ]
    },
    { notMerge: true }
  );
  // Un tocco o un clic su un punto lo mette accanto all'Italia, e la scelta resta; passarci sopra mostra
  // solo il riquadro. Il gestore si lega una volta per grafico.
  if (node.dataset["clickBound"] !== "true") {
    node.dataset["clickBound"] = "true";
    instance.on("click", (params: EChartsClickParams<EChartsScatterPoint>) => {
      if (params.seriesIndex !== 0) return;
      const geo = params.data?.name ?? points[params.dataIndex]?.geo;
      if (geo !== undefined && geo !== "IT") choose(geo);
    });
  }
}

function renderCountries(data: SavingsDebtData, state: PeerState, choose: (geo: string) => void): void {
  const node = document.getElementById("sd-countries-chart");
  if (!(node instanceof HTMLElement)) return;
  drawCountries(node, data, state, choose, () => {
    renderCountries(data, state, choose);
  });
  const panel = node.closest(".chart-panel");
  if (panel instanceof HTMLElement) panel.removeAttribute("aria-busy");
}

export function createSavingsDebtController(data: SavingsDebtData): PlaygroundController {
  const points = countryPoints(data.sectors);
  const fallback = defaultPeer(points);
  const state: PeerState = { peer: peerFromUrl(points) ?? fallback ?? "" };
  let tablesWritten = false;
  const select = (): HTMLSelectElement | null => {
    const node = document.getElementById("sd-compare");
    return node instanceof HTMLSelectElement ? node : null;
  };
  const choose = (geo: string): void => {
    if (knownPeer(points, geo) === null || geo === state.peer) return;
    state.peer = geo;
    writePeerUrl(geo, fallback);
    const field = select();
    if (field !== null) fillSelect(field, points, geo);
    renderPair(data, geo);
    renderCountries(data, state, choose);
  };
  return {
    render() {
      renderTexts(data);
      if (state.peer !== "") {
        renderPair(data, state.peer);
        const field = select();
        if (field !== null) fillSelect(field, points, state.peer);
      }
      if (!tablesWritten) {
        renderTables(data);
        tablesWritten = true;
      }
      renderColumns(data);
      renderCountries(data, state, choose);
    },
    bind() {
      const field = select();
      if (field === null || field.dataset["bound"] === "true") return;
      field.dataset["bound"] = "true";
      field.addEventListener("change", () => {
        choose(field.value);
      });
    }
  };
}

// A dati arrivati (src/site/pages.ts): colonne, paesi e tabelle, quando arriva ECharts.
export function startPage(context: AppContext, [sectors, debt]: readonly [SavingsDebtSnapshot, DebtSnapshot]): void {
  const page = createSavingsDebtController({ sectors, debt });
  context.playgrounds.set("savingsDebt", page);
  page.bind();
  void echartsReady().then(() => {
    page.render();
  });
}
