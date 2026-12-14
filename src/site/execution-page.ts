// /previsto-e-speso su «Il dato parla da sé». Quasi tutto è già nell'HTML: frasi, cifre, barre,
// fasce e righe le scrive scripts/build-leads.ts da src/site/execution-model.ts, e i dettagli si aprono
// da soli (<details>). Qui resta quello che ha bisogno del browser: la linea della seconda domanda (gli
// euro pagati entro l'anno ogni 100 autorizzati), le quattro tabelle dei dettagli, gli indirizzi delle
// pubblicazioni BDAP dell'anno letto, i disegni che entrano allo scorrere e la riscrittura delle frasi
// dallo snapshot arrivato. Tutte le cifre sono come pubblicate: la pagina non rivaluta.

import { renderEchartsTimeLine } from "./app/charts.ts";
import { decimalFormatter, plainAxis } from "./app/format.ts";
import { LOCALE_TAG, t } from "./app/i18n.ts";
import { bindScrollEdge } from "./chart-frame.ts";
import type { AppContext } from "./context.ts";
import {
  executionClasses,
  executionTables,
  executionTaxTypesCsv,
  executionTexts,
  executionWidths,
  historyLowNote,
  historySeries,
  unpaidOthers,
  type ExecutionTable
} from "./execution-model.ts";
import { writeLeads } from "./lead-writer.ts";
import { bindReveals } from "./reveal.ts";
import { escapeHtml } from "./text.ts";
import { csvDownloadMarkup } from "./csv.ts";
import type { ExecutionSnapshot, PlaygroundController } from "./types.ts";

// Le scritte, le larghezze, le altezze e le classi riscritte dallo snapshot arrivato, con le stesse
// funzioni di scripts/build-leads.ts (SITO-03). Di solito non cambia niente.
function renderTexts(data: ExecutionSnapshot): void {
  writeLeads({
    texts: executionTexts(t, LOCALE_TAG, data),
    widths: executionWidths(data),
    classes: executionClasses(data)
  });
  // L'ultima riga dello scontrino del non pagato somma le categorie più piccole: aprendola si leggono
  // una per una. La riga per aprirla compare solo quando l'elenco c'è.
  const target = document.querySelector("[data-exec-others]");
  const list = target?.querySelector("ul");
  const others = unpaidOthers(t, LOCALE_TAG, data);
  if (!(target instanceof HTMLElement) || !(list instanceof HTMLElement) || others === null) return;
  // Ogni categoria nella misura delle righe sopra, euro ogni 100 autorizzati, e sotto l'importo.
  list.innerHTML = others
    .map(item => `<li><span>${escapeHtml(item.name)}</span><b>${escapeHtml(item.figure)}</b><small>${escapeHtml(item.value)}</small></li>`)
    .join("");
  target.hidden = others.length < 2;
}

// Una tabella dei dettagli, come su /europa: la prima colonna nomina la riga, le altre sono le cifre; la
// didascalia sta fuori dal riquadro che scorre, e chi usa un lettore di schermo la trova come nome.
function tableMarkup(table: ExecutionTable): string {
  const head = table.head.map(cell => `<th scope="col">${escapeHtml(cell)}</th>`).join("");
  const rows = table.rows
    .map(row => `<tr>${row.map((cell, index) => (index === 0 ? `<th scope="row">${escapeHtml(cell)}</th>` : `<td>${escapeHtml(cell)}</td>`)).join("")}</tr>`)
    .join("");
  const caption = escapeHtml(table.caption);
  return `<p class="scroll-table-caption" aria-hidden="true">${caption}</p><div class="card-table" tabindex="0" role="region" aria-label="${caption}"><table aria-label="${caption}"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>`;
}

function renderTables(data: ExecutionSnapshot): void {
  const tables = executionTables(t, LOCALE_TAG, data);
  if (tables === null) return;
  for (const node of document.querySelectorAll("[data-execution-table]")) {
    if (!(node instanceof HTMLElement)) continue;
    const kind = node.dataset["executionTable"];
    const table =
      kind === "history"
        ? tables.history
        : kind === "categories"
          ? tables.categories
          : kind === "titles"
            ? tables.titles
            : kind === "taxTypes"
              ? tables.taxTypes
              : null;
    if (table === null) continue;
    const file = kind === "taxTypes" ? executionTaxTypesCsv(t, data) : null;
    node.innerHTML = tableMarkup(table) + (file === null ? "" : csvDownloadMarkup(file, t`Scarica tutti i valori della tabella (CSV)`));
    // Una tabella più larga del telefono scorre nel suo riquadro, e il bordo destro sfuma finché c'è
    // altro da vedere (data-more), come le tabelle di /europa.
    const box = node.querySelector(".card-table");
    if (box instanceof HTMLElement) bindScrollEdge(box);
  }
}

// Il CSV originale di ogni domanda è la pubblicazione BDAP dell'anno letto: il rendiconto delle spese
// per le prime tre, quello delle entrate per le ultime due. L'HTML ne porta l'indirizzo di oggi; qui si
// riscrive dallo snapshot, così dopo una sincronizzazione il link segue l'anno nuovo.
function renderSources(data: ExecutionSnapshot): void {
  const year = data.budgetExecution.at(-1)?.year;
  if (year === undefined) return;
  for (const link of document.querySelectorAll("a[data-execution-source]")) {
    if (!(link instanceof HTMLAnchorElement)) continue;
    const role = link.dataset["executionSource"];
    const dataset = data.source.datasets.find(item => item.role === role && item.title.startsWith(String(year)));
    if (dataset !== undefined && link.href !== dataset.resourceUrl) link.href = dataset.resourceUrl;
  }
}

// La linea della seconda domanda: gli euro pagati entro l'anno ogni 100 autorizzati in via definitiva,
// da zero. L'anno scelto si sposta con il tocco o le frecce; la tabella dei valori sta nei dettagli del
// riquadro (ctx.cardDetails).
function renderHistory(ctx: AppContext, data: ExecutionSnapshot, selected: { year: number | null }): void {
  const chart = document.getElementById("execution-history-chart");
  if (!chart) return;
  const panel = chart.parentElement;
  const details = panel?.querySelector(":scope > .card-details > .card-details-body");
  if (panel && details instanceof HTMLElement) ctx.cardDetails.set(panel, details);
  const series = historySeries(data);
  selected.year ??= series.at(-1)?.year ?? null;
  renderEchartsTimeLine(ctx, chart, series, selected.year, {
    onSelectYear: year => {
      selected.year = year;
      renderHistory(ctx, data, selected);
    },
    formatValue: value => t`${decimalFormatter.format(value)}\u00a0€`,
    axis: plainAxis(t`€`),
    ariaTitle: t`Spese finali: euro pagati entro l’anno ogni 100 euro autorizzati in via definitiva, anno per anno`,
    valueLabel: t`Pagati ogni 100 euro autorizzati`,
    share: true,
    perHundred: true,
    anatomy: true,
    zeroBased: true,
    // L'anno più basso scritto sulla linea, accanto al suo punto.
    annotation: historyLowNote(t, LOCALE_TAG, data)
  });
}

export function createExecutionController(ctx: AppContext, data: ExecutionSnapshot): PlaygroundController {
  // L'anno scelto sul grafico vive qui, nel controllo della pagina.
  const selected: { year: number | null } = { year: null };
  let tablesWritten = false;
  return {
    render() {
      renderTexts(data);
      // Le tabelle non dipendono dal tema: si scrivono una volta, così chi le ha fatte scorrere resta dov'era.
      if (!tablesWritten) {
        renderTables(data);
        renderSources(data);
        tablesWritten = true;
      }
      renderHistory(ctx, data, selected);
    },
    bind() {
      // I dettagli sono <details>: si aprono da soli. I disegni entrano quando arrivano sullo schermo.
      bindReveals(document);
    }
  };
}

// I link della pagina di prima portano ancora alla domanda giusta: le due schede del rendiconto (#spese-finali,
// #entrate-finali, #tre-numeri) e «Voce per voce» (#voce-per-voce, ?ambito=, ?anno=, ?voce=), più le chiavi
// della consegna (#execution, #history, #categories, #revenue, #tax-collection). L'indirizzo si riscrive con
// l'ancora nuova e senza i parametri di prima.
const LEGACY_ANCHORS: Readonly<Record<string, string>> = {
  "tre-numeri": "pagato",
  "execution-summary": "pagato",
  "spese-finali": "pagato",
  "spese-finali-details": "pagato",
  "entrate-finali": "entrate",
  "entrate-finali-details": "entrate",
  "voce-per-voce": "categorie",
  "analysis-playground": "categorie",
  "voce-per-voce-details": "categorie",
  execution: "pagato",
  history: "storia",
  categories: "categorie",
  revenue: "entrate",
  "tax-collection": "imposte"
};

const LEGACY_PARAMS: readonly string[] = ["ambito", "anno", "voce", "analysis"];

export function restoreExecutionLocation(): void {
  const url = new URL(window.location.href);
  const legacyParams = LEGACY_PARAMS.some(name => url.searchParams.has(name));
  const legacy = !legacyParams ? "" : url.searchParams.get("ambito") === "entrate" ? "entrate" : "categorie";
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
