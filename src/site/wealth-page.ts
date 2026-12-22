// /ricchezza su «Il dato parla da sé». Quasi tutto è già nell'HTML: frasi, cifre, altezze e classi le
// scrive scripts/build-leads.ts da src/site/wealth-model.ts, e i dettagli si aprono da soli (<details>).
// Qui resta quello che ha bisogno del browser: la linea della quarta domanda (il patrimonio a metà delle
// famiglie dal 2010, tolti gli aumenti dei prezzi, con l'anno che si sceglie), le tabelle dei dettagli, i disegni che
// entrano quando arrivano sullo schermo e la ricerca dell'intervallo fra le soglie pubblicate, che colora
// i quadratini della fila delle 100 famiglie.
//
// La ricerca dice fra quali soglie cade il patrimonio scritto, mai una posizione dentro l'intervallo.
// L'importo resta nella pagina: non va nell'indirizzo, non si salva e non parte verso nessun server.

import { renderEchartsTimeLine } from "./app/charts.ts";
import { plainAxis } from "./app/format.ts";
import { LOCALE_TAG, t } from "./app/i18n.ts";
import { bindScrollEdge } from "./chart-frame.ts";
import { cardTableMarkup } from "./card-table.ts";
import type { AppContext } from "./context.ts";
import { bindAmountInput } from "./amount-input.ts";
import { parseIncomeInput } from "./income-classes.ts";
import { writeLeads } from "./lead-writer.ts";
import { bindReveals } from "./reveal.ts";
import { escapeHtml, numberFormat } from "./text.ts";
import type { InflationSnapshot, PlaygroundController, WealthSnapshot } from "./types.ts";
import {
  historyLine,
  latestMedianRow,
  medianSegments,
  placementText,
  wealthHeights,
  wealthRealTexts,
  wealthTables,
  wealthTexts,
  wealthWidths,
  type PlacementSegment
} from "./wealth-model.ts";
import { echartsReady } from "./echarts.ts";

// L'anno scelto sul grafico va nell'indirizzo (?anno=), così il link dell'altra lingua e un link
// condiviso riaprono la stessa lettura; l'anno di partenza (l'ultimo) non ci va.
const YEAR_PARAM = "anno";

interface WealthState {
  // L'anno scelto sul grafico della quarta domanda; null finché il lettore non ne sceglie uno.
  year: number | null;
}

// Le scritte e i disegni riscritti dallo snapshot arrivato e dall'anno scelto, con le stesse funzioni di
// scripts/build-leads.ts: se l'HTML è indietro rispetto ai dati, a dati arrivati la pagina dice quello
// che dice lo snapshot (SITO-03).
function renderTexts(data: WealthSnapshot, year: number | null, inflation: InflationSnapshot | null): void {
  const texts = wealthTexts(t, LOCALE_TAG, data, inflation, year);
  if (texts === null) return;
  writeLeads({
    texts: { ...texts, ...wealthRealTexts(t, LOCALE_TAG, data, inflation) },
    heights: wealthHeights(data) ?? {},
    widths: wealthWidths(data) ?? {}
  });
}

function renderTables(data: WealthSnapshot, inflation: InflationSnapshot | null): void {
  const tables = wealthTables(t, LOCALE_TAG, data, inflation);
  if (tables === null) return;
  for (const node of document.querySelectorAll("[data-wealth-table]")) {
    if (!(node instanceof HTMLElement)) continue;
    const kind = node.dataset["wealthTable"];
    const table =
      kind === "median"
        ? tables.median
        : kind === "history"
          ? tables.history
          : kind === "shares"
            ? tables.shares
            : kind === "thresholds"
              ? tables.thresholds
              : null;
    if (table === null) continue;
    node.innerHTML = cardTableMarkup(table);
    // Una tabella più larga del telefono scorre nel suo riquadro, e il bordo destro sfuma finché c'è
    // altro da vedere (data-more).
    const box = node.querySelector(".card-table");
    if (box instanceof HTMLElement) bindScrollEdge(box);
  }
}

function writeYear(year: number, last: number | undefined): void {
  const url = new URL(window.location.href);
  if (year === last) url.searchParams.delete(YEAR_PARAM);
  else url.searchParams.set(YEAR_PARAM, String(year));
  window.history.replaceState(window.history.state, "", url);
}

// Il grafico della quarta domanda: il patrimonio della famiglia di mezzo, anno per anno, da zero, tolti gli
// aumenti dei prezzi (senza l'indice, come pubblicato), sulla linea del sito con «Tutti gli anni», «Confronta due anni» e la tabella dei valori nei
// dettagli del suo riquadro (ctx.cardDetails). Scegliere un anno cambia anche la risposta sopra il
// grafico. La stessa serie in euro di ogni anno è una colonna della tabella dei dettagli della scheda, non
// una seconda linea.
function renderHistory(ctx: AppContext, data: WealthSnapshot, state: WealthState, inflation: InflationSnapshot | null): void {
  const chart = document.getElementById("wealth-history-chart");
  if (!chart) return;
  const panel = chart.parentElement;
  const details = panel?.querySelector(":scope > .card-details > .card-details-body");
  if (panel && details instanceof HTMLElement) ctx.cardDetails.set(panel, details);
  const points = historyLine(data, inflation);
  const years = points.flatMap(point => (point.value === null ? [] : [point.year]));
  const last = years.at(-1);
  const selected = state.year !== null && years.includes(state.year) ? state.year : (last ?? null);
  const integer = numberFormat(LOCALE_TAG, { maximumFractionDigits: 0 });
  // Sotto i mille euro in cifra intera: la differenza fra due anni vicini sarebbe «−0 mila €».
  const figure = (value: number): string => (Math.abs(value) < 1000 ? t`${integer.format(value)}\u00a0€` : t`${integer.format(value / 1000)}\u00a0mila\u00a0€`);
  renderEchartsTimeLine(ctx, chart, points, selected, {
    onSelectYear: year => {
      state.year = year;
      writeYear(year, last);
      renderTexts(data, year, inflation);
      renderHistory(ctx, data, state, inflation);
    },
    formatValue: figure,
    tableFormat: figure,
    // In migliaia, come nella risposta sopra il grafico: la stessa cifra non si legge in due modi.
    axis: plainAxis(t`mila €`, 1000, integer),
    ariaTitle: t`Il patrimonio della famiglia di mezzo, anno per anno`,
    valueLabel: t`La famiglia di mezzo aveva`,
    missingNote: () => t`mediana non pubblicata dalla Banca d’Italia per quell’anno`,
    anatomy: true,
    zeroBased: true
  });
  const box = panel?.querySelector(":scope > .card-details .card-table");
  if (box instanceof HTMLElement) bindScrollEdge(box);
}

// I quadratini della fila delle 100 famiglie che contengono l'intervallo scritto: da `first` a `last`
// compresi, contati da 1. Senza intervallo restano tutti grigi.
function lightCells(cells: readonly [number, number] | null): void {
  document.querySelectorAll("#wealth-line .rank-cell").forEach((cell, index) => {
    cell.classList.toggle("is-answer", cells !== null && index + 1 >= cells[0] && index + 1 <= cells[1]);
  });
}

// Le classi dei tratti scritte per intero, così il test del foglio di stile le trova nel modulo.
function splitClass(kind: PlacementSegment["kind"]): string {
  switch (kind) {
    case "less":
      return "rank-split is-less";
    case "band":
      return "rank-split is-band";
    case "more":
      return "rank-split is-more";
  }
}

// Sotto la fila, i tratti con le loro famiglie: quante hanno meno, quante stanno nell'intervallo
// scritto, quante hanno di più, ognuno largo quanto le sue famiglie su 100. Senza importo la riga dice le due metà.
function writeSegments(segments: readonly PlacementSegment[]): void {
  const node = document.getElementById("wealth-line-split");
  if (!(node instanceof HTMLElement)) return;
  node.hidden = segments.length === 0;
  node.style.gridTemplateColumns = segments.map(segment => `${String(segment.count)}fr`).join(" ");
  node.innerHTML = segments
    .map(segment => `<span class="${splitClass(segment.kind)}"><b>${String(segment.count)}</b> ${escapeHtml(segment.label)}</span>`)
    .join("");
}

// La ricerca dell'intervallo. Campo vuoto: un invito, nessun calcolo. Testo che non è un importo: una
// richiesta comprensibile, e il campo dice aria-invalid. Importo (anche zero o negativo): fra quali soglie
// cade. Il risultato vive in aria-live: durante la scrittura si aspetta una pausa, così non si annuncia
// ogni cifra; Invio o l'uscita dal campo rispondono subito.
function bindSearch(data: WealthSnapshot): void {
  const form = document.getElementById("wealth-search");
  const input = document.getElementById("wealth-amount");
  const output = document.getElementById("wealth-search-result");
  if (!(form instanceof HTMLFormElement) || !(input instanceof HTMLInputElement) || !(output instanceof HTMLElement)) return;
  const median = latestMedianRow(data);
  const halves = median === null ? [] : medianSegments(t, LOCALE_TAG, median.medianWealth);
  const render = (): void => {
    const parsed = parseIncomeInput(input.value, LOCALE_TAG);
    input.setAttribute("aria-invalid", String(parsed.kind === "invalid"));
    switch (parsed.kind) {
      case "empty":
        lightCells(null);
        writeSegments(halves);
        output.innerHTML = `<p class="income-search-hint">${escapeHtml(t`Scrivi il patrimonio netto della tua famiglia, anche zero o negativo. Resta in questa pagina: non viene inviato né salvato.`)}</p>`;
        return;
      case "invalid":
        lightCells(null);
        writeSegments(halves);
        output.innerHTML = `<p class="income-search-hint is-invalid">${escapeHtml(
          parsed.reason === "cents"
            ? t`Si arriva al massimo ai centesimi, due cifre dopo la virgola: scrivi per esempio 150000.`
            : t`Questo non è un importo: scrivi solo cifre, per esempio 150000 oppure −5000.`
        )}</p>`;
        return;
      case "value": {
        const result = placementText(t, LOCALE_TAG, data, parsed.value);
        if (result === null) return;
        lightCells(result.cells);
        writeSegments(result.segments);
        // La riga sotto il titolo comincia con il quadratino colorato: dice che cosa sono quelli accesi nella fila.
        output.innerHTML = `<p class="income-search-title">${escapeHtml(result.title)}</p><ul class="income-search-lines is-keyed">${result.lines
          .map(line => `<li><span class="rank-swatch is-answer" aria-hidden="true"></span> ${escapeHtml(line)}</li>`)
          .join("")}</ul>`;
        return;
      }
    }
  };
  bindAmountInput(form, input, render);
  // Un importo già nel campo (il browser lo rimette tornando sulla pagina) ha subito la sua risposta.
  render();
}

// L'anno dall'indirizzo: un anno che la serie non ha si ignora e sparisce dall'indirizzo, così il link
// che si condivide dopo non lo porta con sé.
function askedYear(data: WealthSnapshot, inflation: InflationSnapshot | null): number | null {
  const url = new URL(window.location.href);
  const asked = url.searchParams.get(YEAR_PARAM);
  if (asked === null) return null;
  const years = historyLine(data, inflation).flatMap(point => (point.value === null ? [] : [point.year]));
  const year = /^\d{4}$/.test(asked) ? Number(asked) : NaN;
  if (years.includes(year) && year !== years.at(-1)) return year;
  url.searchParams.delete(YEAR_PARAM);
  window.history.replaceState(window.history.state, "", url);
  return null;
}

export function createWealthController(ctx: AppContext, data: WealthSnapshot, inflation: InflationSnapshot | null = null): PlaygroundController {
  const state: WealthState = { year: askedYear(data, inflation) };
  let tablesWritten = false;
  let bound = false;
  return {
    render() {
      renderTexts(data, state.year, inflation);
      // Le tabelle non dipendono dal tema: si scrivono una volta, così chi le ha fatte scorrere resta dov'era.
      if (!tablesWritten) {
        renderTables(data, inflation);
        tablesWritten = true;
      }
      renderHistory(ctx, data, state, inflation);
    },
    bind() {
      if (bound) return;
      bindReveals(document);
      bindSearch(data);
      bound = true;
    }
  };
}

// Senza lo snapshot la ricerca e il grafico non possono rispondere: lo dicono nel loro riquadro, invece
// di restare spenti senza spiegazione. Frasi e barre restano quelle scritte nell'HTML.
export function showUnavailable(): void {
  const form = document.getElementById("wealth-search");
  const output = document.getElementById("wealth-search-result");
  form?.removeAttribute("aria-busy");
  if (output)
    output.innerHTML = `<p class="income-search-hint is-invalid">${escapeHtml(
      t`Non è stato possibile caricare le soglie della Banca d’Italia: la ricerca non è disponibile. Ricarica la pagina per riprovare, oppure apri i file originali nei dettagli.`
    )}</p>`;
  const chart = document.getElementById("wealth-history-chart");
  if (chart?.childElementCount === 0) chart.textContent = t`Il grafico non è disponibile in questo momento. Riprova ricaricando la pagina.`;
}

// I link della pagina di prima portano ancora alla domanda giusta: la scheda della mediana nel tempo
// (?scene=quanto, #wealth-playground) alla quarta domanda, la distribuzione e la distanza
// (#wealth-distribuzione, #wealth-distanza) alla seconda, «Dove si colloca la tua famiglia?»
// (#wealth-locator) alla sesta, la composizione (#wealth-composizione) alla quinta. Scenario delle case, costi della casa e depositi non ci
// sono più: i loro link portano in cima. ?anno= resta solo per la mediana; gli altri parametri delle schede
// (?scene=, ?voce=, ?fascia=, ?rincaro=, ?abitazione=, ?misura=, ?euro=) e i loro confronti escono
// dall'indirizzo, che si riscrive con l'ancora nuova.
const LEGACY_ANCHORS: Readonly<Record<string, string>> = {
  "wealth-playground": "storia",
  "wealth-playground-stage": "storia",
  "ricchezza-esplora": "storia",
  quanto: "storia",
  "wealth-distribuzione": "concentrazione",
  distribuzione: "concentrazione",
  "wealth-distanza": "concentrazione",
  distanza: "concentrazione",
  "wealth-locator": "soglie",
  "wealth-form": "soglie",
  "wealth-placement": "soglie",
  "wealth-more": "ricchezza",
  "wealth-composizione": "casa",
  composizione: "casa",
  "wealth-scenario": "ricchezza",
  scenario: "ricchezza",
  "wealth-gradino": "ricchezza",
  gradino: "ricchezza",
  "wealth-conti": "ricchezza",
  conti: "ricchezza"
};

const LEGACY_PARAMS: readonly string[] = ["scene", "voce", "fascia", "rincaro", "abitazione", "misura", "euro"];

function isLegacyParam(name: string): boolean {
  return LEGACY_PARAMS.includes(name) || name.startsWith("da.ricchezza") || name.startsWith("a.ricchezza");
}

export function restoreWealthLocation(): void {
  const url = new URL(window.location.href);
  const scene = url.searchParams.get("scene") ?? "";
  const legacy = [...url.searchParams.keys()].filter(isLegacyParam);
  // L'anno di un'altra scheda di prima non è l'anno della mediana.
  if (scene !== "" && scene !== "quanto") legacy.push(YEAR_PARAM);
  for (const name of legacy) url.searchParams.delete(name);
  const asked = url.hash.slice(1) || scene;
  const id = LEGACY_ANCHORS[asked] ?? asked;
  const target = id ? document.getElementById(id) : null;
  const address = `${url.pathname}${url.search}`;
  if (!target) {
    if (legacy.length) window.history.replaceState(window.history.state, "", `${address}${url.hash}`);
    return;
  }
  if (legacy.length || url.hash.slice(1) !== id) window.history.replaceState(window.history.state, "", id === "ricchezza" ? address : `${address}#${id}`);
  if (id === "ricchezza") return;
  const details = target.closest("details");
  if (details instanceof HTMLDetailsElement) details.open = true;
  target.scrollIntoView({ block: "start" });
}

// A modulo arrivato: i link della pagina di prima si riscrivono prima che il grafico legga l'anno
// dall'indirizzo.
export function preparePage(): void {
  restoreWealthLocation();
}

// A dati arrivati (src/site/pages.ts). L'indice ISTAT può mancare: serve solo alla colonna in euro
// costanti dei dettagli.
export function startPage(context: AppContext, [data, prices]: readonly [WealthSnapshot, InflationSnapshot | null]): void {
  const page = createWealthController(context, data, prices);
  context.playgrounds.set("wealth", page);
  page.render();
  page.bind();
  // Il grafico arriva con ECharts: allora la pagina si ridisegna.
  void echartsReady().then(() => {
    page.render();
  });
}
