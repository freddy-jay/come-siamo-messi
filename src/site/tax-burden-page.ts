// /pressione-fiscale sul modello A2, su «Il dato parla da sé». Quasi tutto è già nell'HTML: frasi, cifre,
// punti, quadratini e righe dei governi li scrive scripts/build-leads.ts da src/site/tax-burden-model.ts,
// e i dettagli si aprono da soli (<details>). Qui resta quello che ha bisogno del browser: le colonne
// della seconda domanda (Italia meno UE, una per anno, quante ne ha lo snapshot), le quattro tabelle dei dettagli,
// la riscrittura delle frasi dallo snapshot arrivato e i disegni che entrano allo scorrere. I rapporti
// sono di Eurostat; distanze, conteggi degli anni e periodi dei governi sono calcoli del portale, detti
// nei dettagli.

import { LOCALE_TAG, t } from "./app/i18n.ts";
import { bindScrollEdge } from "./chart-frame.ts";
import { gapColumnsMarkup } from "./gap-columns.ts";
import { writeLeads } from "./lead-writer.ts";
import { bindReveals } from "./reveal.ts";
import { historyGaps, taxBurdenClasses, taxBurdenHeights, taxBurdenTexts, taxBurdenWidths, taxTables, type TaxTable } from "./tax-burden-model.ts";
import { escapeHtml } from "./text.ts";
import type { ComeVaSnapshot, PlaygroundController } from "./types.ts";

// Le scritte, le larghezze e le classi riscritte dallo snapshot arrivato (src/site/lead-writer.ts).
function renderTexts(data: ComeVaSnapshot): void {
  writeLeads({ texts: taxBurdenTexts(t, LOCALE_TAG, data), widths: taxBurdenWidths(data), heights: taxBurdenHeights(data), classes: taxBurdenClasses(data) });
}

// Una tabella dei dettagli: la prima colonna nomina la riga, le altre sono le cifre. La didascalia sta
// fuori dal riquadro che scorre e va a capo con la scheda (come su /lavoro); chi usa un lettore di
// schermo trova la stessa frase come nome della tabella.
function tableMarkup(table: TaxTable): string {
  const head = table.head.map(cell => `<th scope="col">${escapeHtml(cell)}</th>`).join("");
  const rows = table.rows
    .map(row => `<tr>${row.map((cell, index) => (index === 0 ? `<th scope="row">${escapeHtml(cell)}</th>` : `<td>${escapeHtml(cell)}</td>`)).join("")}</tr>`)
    .join("");
  const caption = escapeHtml(table.caption);
  return `<p class="scroll-table-caption" aria-hidden="true">${caption}</p><div class="card-table" tabindex="0" role="region" aria-label="${caption}"><table aria-label="${caption}"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>`;
}

function renderTables(data: ComeVaSnapshot): void {
  const tables = taxTables(t, LOCALE_TAG, data);
  if (tables === null) return;
  for (const node of document.querySelectorAll("[data-tax-table]")) {
    if (!(node instanceof HTMLElement)) continue;
    const kind = node.dataset["taxTable"];
    const table =
      kind === "history"
        ? tables.history
        : kind === "countries"
          ? tables.countries
          : kind === "governments"
            ? tables.governments
            : kind === "corporate"
              ? tables.corporate
              : null;
    if (table === null) continue;
    node.innerHTML = tableMarkup(table);
    // Una tabella più larga del telefono scorre nel suo riquadro, e il bordo destro sfuma finché c'è
    // altro da vedere (data-more), come le tabelle di /crescita e /lavoro.
    const box = node.querySelector(".card-table");
    if (box instanceof HTMLElement) bindScrollEdge(box);
  }
}

// Le colonne della seconda domanda: una per anno, Italia meno UE, sopra o sotto la riga dello zero
// (src/site/gap-columns.ts). Il riquadro tiene il posto (aria-busy) finché non ci sono.
function renderGaps(data: ComeVaSnapshot): void {
  const node = document.getElementById("tax-history-chart");
  if (!(node instanceof HTMLElement)) return;
  node.innerHTML =
    gapColumnsMarkup(historyGaps(data)) ?? `<p class="playground-empty">${t`Il grafico non è disponibile: i valori sono nella tabella qui sotto.`}</p>`;
  node.closest(".chart-panel")?.removeAttribute("aria-busy");
}

export function createTaxBurdenController(data: ComeVaSnapshot): PlaygroundController {
  let tablesWritten = false;
  return {
    render() {
      renderTexts(data);
      // Le tabelle non dipendono dal tema: si scrivono una volta, così chi le ha fatte scorrere resta dov'era.
      if (!tablesWritten) {
        renderTables(data);
        tablesWritten = true;
      }
      renderGaps(data);
    },
    bind() {
      // I dettagli sono <details>: si aprono da soli. I disegni entrano la prima volta che arrivano in vista.
      bindReveals(document);
    }
  };
}

// I link della pagina di prima portano ancora alla domanda giusta: la scheda del governo (?governo=,
// #come-va-card) porta ai periodi dei governi, i paesi aggiunti (?paesi=) agli altri paesi, il riquadro
// (#come-va) alla prima domanda; l'indirizzo si riscrive con l'ancora nuova.
const LEGACY_ANCHORS: Readonly<Record<string, string>> = {
  "come-va": "livello",
  "come-va-card": "governi"
};

export function restoreTaxBurdenLocation(): void {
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
