// /ricchezza sul modello A2. Quasi tutto è già nell'HTML: frasi, cifre e barre le scrive
// scripts/build-leads.ts da src/site/wealth-model.ts, e i dettagli si aprono da soli (<details>). Qui resta
// quello che ha bisogno del browser: il grafico della seconda domanda (la mediana dal 2010), la cui
// risposta segue l'anno scelto sulla linea; le tabelle dei dettagli; la ricerca dell'intervallo fra le
// soglie pubblicate. Tutte le cifre sono come pubblicate dalla Banca d'Italia, in euro correnti: la
// pagina affianca la rivalutazione con l’indice annuo ISTAT, entro gli anni disponibili.
//
// La ricerca dice fra quali soglie cade il patrimonio scritto, mai una posizione dentro l'intervallo.
// L'importo resta nella pagina: non va nell'indirizzo, non si salva e non parte verso nessun server.

import { renderEchartsTimeLine } from "./app/charts.ts";
import { moneyAxis } from "./app/format.ts";
import { LOCALE_TAG, t } from "./app/i18n.ts";
import { bindScrollEdge } from "./chart-frame.ts";
import type { AppContext } from "./context.ts";
import { parseIncomeInput } from "./income-classes.ts";
import { escapeHtml, numberFormat } from "./text.ts";
import type { InflationSnapshot, PlaygroundController, WealthSnapshot } from "./types.ts";
import {
  realHistory,
  wealthRealTexts,
  historySeries,
  placementText,
  wealthTables,
  wealthTexts,
  wealthClasses,
  wealthWidths,
  type WealthTable,
  type WealthTables
} from "./wealth-model.ts";

// L'anno scelto sul grafico va nell'indirizzo (?anno=), così il link dell'altra lingua e un link
// condiviso riaprono la stessa lettura; l'anno di partenza (l'ultimo) non ci va.
const YEAR_PARAM = "anno";

interface WealthState {
  // L'anno scelto sul grafico della seconda domanda; null finché il lettore non ne sceglie uno.
  year: number | null;
}

// Le scritte e le barre riscritte dallo snapshot arrivato e dall'anno scelto, con le stesse funzioni di
// scripts/build-leads.ts: se l'HTML è indietro rispetto ai dati, a dati arrivati la pagina dice quello
// che dice lo snapshot (SITO-03).
function renderTexts(data: WealthSnapshot, year: number | null, inflation: InflationSnapshot | null): void {
  const texts = { ...wealthTexts(t, LOCALE_TAG, data, year), ...wealthRealTexts(t, LOCALE_TAG, data, inflation) };
  const widths = wealthWidths(data);
  const classes = wealthClasses(data);
  for (const node of document.querySelectorAll("main [data-lead-class]")) {
    if (!(node instanceof HTMLElement)) continue;
    const value = classes?.[node.dataset["leadClass"] ?? ""];
    if (value !== undefined) node.className = value;
  }
  for (const node of document.querySelectorAll("main [data-lead]")) {
    if (!(node instanceof HTMLElement)) continue;
    const text = texts[node.dataset["lead"] ?? ""];
    if (text !== undefined && node.textContent !== text) node.textContent = text;
  }
  for (const node of document.querySelectorAll("main [data-lead-width]")) {
    if (!(node instanceof HTMLElement)) continue;
    const width = widths?.[node.dataset["leadWidth"] ?? ""];
    if (width !== undefined) node.style.width = width;
  }
}

// Una tabella dei dettagli, come su /regioni: la prima colonna nomina la riga, le altre sono le cifre; la
// didascalia sta fuori dal riquadro che scorre, e chi usa un lettore di schermo la trova come nome.
function tableMarkup(table: WealthTable): string {
  const head = table.head.map(cell => `<th scope="col">${escapeHtml(cell)}</th>`).join("");
  const rows = table.rows
    .map(row => `<tr>${row.map((cell, index) => (index === 0 ? `<th scope="row">${escapeHtml(cell)}</th>` : `<td>${escapeHtml(cell)}</td>`)).join("")}</tr>`)
    .join("");
  const caption = escapeHtml(table.caption);
  return `<p class="scroll-table-caption" aria-hidden="true">${caption}</p><div class="card-table" tabindex="0" role="region" aria-label="${caption}"><table aria-label="${caption}"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>`;
}

function tableOf(tables: WealthTables, kind: string | undefined): WealthTable | null {
  switch (kind) {
    case "median":
      return tables.median;
    case "shares":
      return tables.shares;
    case "thresholds":
      return tables.thresholds;
    case "mix":
      return tables.mix;
    case "groups":
      return tables.groups;
    case undefined:
    default:
      return null;
  }
}

function renderTables(data: WealthSnapshot): void {
  const tables = wealthTables(t, LOCALE_TAG, data);
  if (tables === null) return;
  for (const node of document.querySelectorAll("[data-wealth-table]")) {
    if (!(node instanceof HTMLElement)) continue;
    const kind = node.dataset["wealthTable"];
    const table = tableOf(tables, kind);
    if (table === null) continue;
    node.innerHTML = tableMarkup(table);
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

// Il grafico della seconda domanda: la mediana anno per anno, sulla linea del sito con «Tutti gli anni»,
// «Confronta due anni» e la tabella dei valori nei dettagli del suo riquadro (ctx.cardDetails). Scegliere
// un anno cambia anche la risposta sopra il grafico.
function renderHistory(ctx: AppContext, data: WealthSnapshot, state: WealthState, inflation: InflationSnapshot | null): void {
  const chart = document.getElementById("wealth-history-chart");
  if (!chart) return;
  const panel = chart.parentElement;
  const details = panel?.querySelector(":scope > .card-details > .card-details-body");
  if (panel && details instanceof HTMLElement) ctx.cardDetails.set(panel, details);
  const points = historySeries(data);
  const real = realHistory(data, inflation);
  const years = points.flatMap(point => (point.value === null ? [] : [point.year]));
  const last = years.at(-1);
  const selected = state.year !== null && years.includes(state.year) ? state.year : (last ?? null);
  const integer = numberFormat(LOCALE_TAG, { maximumFractionDigits: 0 });
  const figure = (value: number): string => t`${integer.format(value)}\u00a0€`;
  renderEchartsTimeLine(ctx, chart, points, selected, {
    onSelectYear: year => {
      state.year = year;
      writeYear(year, last);
      renderTexts(data, year, inflation);
      renderHistory(ctx, data, state, inflation);
    },
    formatValue: figure,
    tableFormat: figure,
    axis: moneyAxis([...points, ...(real?.points ?? [])].map(point => point.value)),
    seriesName: t`Euro dell’anno`,
    ...(real === null
      ? {}
      : {
          reference: { name: t`Euro del ${real.baseYear}`, points: real.points, missingNote: () => t`Indice annuo dei prezzi non disponibile per questo anno.` }
        }),
    ariaTitle: t`Patrimonio netto mediano per famiglia, anno per anno`,
    valueLabel: t`Mediana`,
    missingNote: () => t`mediana non pubblicata dalla Banca d’Italia per quell’anno`,
    anatomy: true,
    zeroBased: true
  });
  const box = panel?.querySelector(":scope > .card-details .card-table");
  if (box instanceof HTMLElement) bindScrollEdge(box);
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
  const render = (): void => {
    const parsed = parseIncomeInput(input.value, LOCALE_TAG);
    input.setAttribute("aria-invalid", String(parsed.kind === "invalid"));
    switch (parsed.kind) {
      case "empty":
        output.innerHTML = `<p class="income-search-hint">${escapeHtml(t`Scrivi il patrimonio netto della tua famiglia, anche zero o negativo, per vedere fra quali soglie pubblicate cade.`)}</p>`;
        return;
      case "invalid":
        output.innerHTML = `<p class="income-search-hint is-invalid">${escapeHtml(t`Questo non è un importo: scrivi solo cifre, per esempio 150.000 oppure −5.000.`)}</p>`;
        return;
      case "value": {
        const result = placementText(t, LOCALE_TAG, data, parsed.value);
        if (result === null) return;
        output.innerHTML = `<p class="income-search-title">${escapeHtml(result.title)}</p><ul class="income-search-lines">${result.lines
          .map(line => `<li>${escapeHtml(line)}</li>`)
          .join("")}</ul>`;
        return;
      }
    }
  };
  let pending: ReturnType<typeof setTimeout> | undefined;
  const now = (): void => {
    clearTimeout(pending);
    render();
  };
  form.addEventListener("submit", event => {
    event.preventDefault();
    now();
  });
  input.addEventListener("change", now);
  input.addEventListener("input", () => {
    clearTimeout(pending);
    pending = setTimeout(render, 400);
  });
  input.disabled = false;
  form.removeAttribute("aria-busy");
  // Un importo già nel campo (il browser lo rimette tornando sulla pagina) ha subito la sua risposta.
  render();
}

// L'anno dall'indirizzo: un anno che la serie non ha si ignora e sparisce dall'indirizzo, così il link
// che si condivide dopo non lo porta con sé.
function askedYear(data: WealthSnapshot): number | null {
  const url = new URL(window.location.href);
  const asked = url.searchParams.get(YEAR_PARAM);
  if (asked === null) return null;
  const years = historySeries(data).flatMap(point => (point.value === null ? [] : [point.year]));
  const year = /^\d{4}$/.test(asked) ? Number(asked) : NaN;
  if (years.includes(year) && year !== years.at(-1)) return year;
  url.searchParams.delete(YEAR_PARAM);
  window.history.replaceState(window.history.state, "", url);
  return null;
}

export function createWealthController(ctx: AppContext, data: WealthSnapshot, inflation: InflationSnapshot | null = null): PlaygroundController {
  const state: WealthState = { year: askedYear(data) };
  let tablesWritten = false;
  let searchBound = false;
  return {
    render() {
      renderTexts(data, state.year, inflation);
      // Le tabelle non dipendono dal tema: si scrivono una volta, così chi le ha fatte scorrere resta dov'era.
      if (!tablesWritten) {
        renderTables(data);
        tablesWritten = true;
      }
      renderHistory(ctx, data, state, inflation);
    },
    bind() {
      if (searchBound) return;
      bindSearch(data);
      searchBound = true;
    }
  };
}

// Senza lo snapshot la ricerca e il grafico non possono rispondere: lo dicono nel loro riquadro, invece
// di restare spenti senza spiegazione. Frasi e barre restano quelle scritte nell'HTML.
export function showWealthUnavailable(): void {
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
// (?scene=quanto, #wealth-playground) alla seconda domanda, la distribuzione e la distanza
// (#wealth-distribuzione, #wealth-distanza) alla terza, «Dove si colloca la tua famiglia?»
// (#wealth-locator) all'ultima, la composizione (#wealth-composizione) alla domanda «Di che cosa è fatto
// questo patrimonio?». Scenario delle case, costi della casa e depositi non ci sono più: i loro link
// portano in cima. ?anno= resta solo per la mediana; gli altri parametri delle schede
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
  "wealth-composizione": "composizione",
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
