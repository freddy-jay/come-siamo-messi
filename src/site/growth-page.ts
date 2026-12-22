// /crescita sul modello A2, nella direzione di «Il dato parla da sé». Quasi tutto è già nell'HTML: frasi,
// cifre, barre e righe dei governi le scrive scripts/build-leads.ts da src/site/growth-model.ts e
// src/site/growth-rates-model.ts, le due linee nel tempo scripts/build-italy.ts. Qui resta quello che ha
// bisogno del browser: le tabelle dei dettagli, la riscrittura delle frasi dagli snapshot arrivati e
// l'accento dei disegni allo scorrimento. Tutte le variazioni sono calcoli del portale sui dati Eurostat, e
// la pagina lo dice nei dettagli.

import { LOCALE_TAG, t } from "./app/i18n.ts";
import { bindScrollEdge } from "./chart-frame.ts";
import { growthClasses, growthCsvFiles, growthTables, growthTexts, growthWidths, type GrowthTable } from "./growth-model.ts";
import { ratesCsv, ratesTable, ratesTexts, ratesWidths } from "./growth-rates-model.ts";
import { writeLeads } from "./lead-writer.ts";
import { bindReveals } from "./reveal.ts";
import { escapeHtml } from "./text.ts";
import { csvDownloadMarkup, type CsvFile } from "./csv.ts";
import type { ComeVaSnapshot, GrowthRatesSnapshot, PlaygroundController } from "./types.ts";
import type { AppContext } from "./context.ts";

// Le scritte, le larghezze e le classi riscritte dallo snapshot arrivato, con le stesse funzioni di
// scripts/build-leads.ts: se l'HTML è indietro rispetto ai dati, a dati arrivati la pagina dice quello
// che dice lo snapshot (SITO-03). Di solito non cambia niente.
function renderTexts(data: ComeVaSnapshot, rates: GrowthRatesSnapshot): void {
  writeLeads({ texts: growthTexts(t, LOCALE_TAG, data), widths: growthWidths(data), classes: growthClasses(data) });
  writeLeads({ texts: ratesTexts(t, LOCALE_TAG, rates, data), widths: ratesWidths(rates), classes: null });
}

// Una tabella dei dettagli: la prima colonna nomina la riga, le altre sono le cifre.
function tableMarkup(table: GrowthTable): string {
  const head = table.head.map(cell => `<th scope="col">${escapeHtml(cell)}</th>`).join("");
  const rows = table.rows
    .map(row => `<tr>${row.map((cell, index) => (index === 0 ? `<th scope="row">${escapeHtml(cell)}</th>` : `<td>${escapeHtml(cell)}</td>`)).join("")}</tr>`)
    .join("");
  return `<div class="card-table" tabindex="0" role="region" aria-label="${escapeHtml(table.caption)}"><table><caption>${escapeHtml(table.caption)}</caption><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>`;
}

function renderTables(data: ComeVaSnapshot, rates: GrowthRatesSnapshot): void {
  const tables = growthTables(t, LOCALE_TAG, data);
  const files = growthCsvFiles(t, LOCALE_TAG, data);
  if (tables === null || files === null) return;
  const cards = new Map<string | undefined, readonly [GrowthTable, CsvFile]>([
    ["person", [ratesTable(t, LOCALE_TAG, rates, "person"), ratesCsv(t, rates, "person")]],
    ["hour", [ratesTable(t, LOCALE_TAG, rates, "hour"), ratesCsv(t, rates, "hour")]],
    ["recovery", [tables.recovery, files.recovery]],
    ["countries", [tables.countries, files.countries]],
    ["governments", [tables.governments, files.governments]]
  ]);
  for (const node of document.querySelectorAll("[data-growth-table]")) {
    if (!(node instanceof HTMLElement)) continue;
    const card = cards.get(node.dataset["growthTable"]);
    if (card === undefined) continue;
    node.innerHTML = tableMarkup(card[0]) + csvDownloadMarkup(card[1], t`Scarica tutti i valori della tabella (CSV)`);
    // Una tabella più larga del telefono scorre nel suo riquadro, e il bordo destro sfuma finché c'è
    // altro da vedere (data-more), come le tabelle di /lavoro e /europa.
    const box = node.querySelector(".card-table");
    if (box instanceof HTMLElement) bindScrollEdge(box);
  }
}

export function createGrowthController(data: ComeVaSnapshot, rates: GrowthRatesSnapshot): PlaygroundController {
  let tablesWritten = false;
  return {
    render() {
      renderTexts(data, rates);
      // Le tabelle non dipendono dal tema: si scrivono una volta, così chi le ha fatte scorrere resta dov'era.
      if (!tablesWritten) {
        renderTables(data, rates);
        tablesWritten = true;
      }
    },
    bind() {
      // I dettagli sono <details>: si aprono da soli. I disegni entrano quando arrivano in vista.
      bindReveals(document);
    }
  };
}

// I link della pagina di prima portano ancora alla domanda giusta: la scheda del governo (?governo=,
// #come-va-card) porta ai periodi dei governi, i paesi aggiunti (?paesi=) alla classifica, il
// riquadro (#come-va) alla prima domanda; l'indirizzo si riscrive con l'ancora nuova.
const LEGACY_ANCHORS: Readonly<Record<string, string>> = {
  "come-va": "italia-ue",
  "come-va-card": "governi",
  "paesi-tutti": "paesi"
};

export function restoreGrowthLocation(): void {
  const url = new URL(window.location.href);
  const asked = url.searchParams.has("governo") ? "governi" : url.searchParams.has("paesi") ? "paesi" : url.hash.slice(1);
  const id = LEGACY_ANCHORS[asked] ?? asked;
  const target = id ? document.getElementById(id) : null;
  if (!target) return;
  const details = target.closest("details");
  if (details instanceof HTMLDetailsElement) details.open = true;
  if (url.search || url.hash.slice(1) !== id) window.history.replaceState(window.history.state, "", `${url.pathname}#${id}`);
  target.scrollIntoView({ block: "start" });
}

// A dati arrivati (src/site/pages.ts): tabelle dei dettagli e file CSV. Nessun grafico ECharts.
export function startPage(context: AppContext, [data, rates]: readonly [ComeVaSnapshot, GrowthRatesSnapshot]): void {
  const page = createGrowthController(data, rates);
  context.playgrounds.set("growth", page);
  // I disegni con data-reveal entrano quando si possono leggere (src/site/reveal.ts).
  page.bind();
  page.render();
  restoreGrowthLocation();
}
