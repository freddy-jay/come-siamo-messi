// /pressione-fiscale sul modello A2, su «Il dato parla da sé». Quasi tutto è già nell'HTML: frasi, cifre,
// punti, quadratini e righe dei governi li scrive scripts/build-leads.ts da src/site/tax-burden-model.ts,
// e i dettagli si aprono da soli (<details>). Qui resta quello che ha bisogno del browser: le colonne
// della storia (Italia e UE a coppie, una ogni dieci anni), le tabelle dei dettagli,
// la riscrittura delle frasi dallo snapshot arrivato e i disegni che entrano allo scorrere. I rapporti
// sono di Eurostat; distanze, conteggi degli anni e periodi dei governi sono calcoli del portale, detti
// nei dettagli.

import { LOCALE_TAG, t } from "./app/i18n.ts";
import { bindScrollEdge } from "./chart-frame.ts";
import { cardTableMarkup } from "./card-table.ts";
import { columnChart } from "./column-chart.ts";
import { writeLeads } from "./lead-writer.ts";
import { bindReveals } from "./reveal.ts";
import { taxItemTable, taxItemTexts, taxItemWidths } from "./tax-items-model.ts";
import { historyColumns, taxBurdenClasses, taxBurdenTexts, taxBurdenWidths, taxTables } from "./tax-burden-model.ts";
import type { ComeVaSnapshot, PlaygroundController, TaxItemsSnapshot } from "./types.ts";
import type { AppContext } from "./context.ts";
import { showDrawingUnavailable } from "./page-module.ts";

// Le scritte, le larghezze e le classi riscritte dallo snapshot arrivato (src/site/lead-writer.ts).
function renderTexts(data: ComeVaSnapshot, items: TaxItemsSnapshot | null): void {
  writeLeads({ texts: taxBurdenTexts(t, LOCALE_TAG, data), widths: taxBurdenWidths(data), classes: taxBurdenClasses(data) });
  if (items !== null) writeLeads({ texts: taxItemTexts(t, LOCALE_TAG, items), widths: taxItemWidths(items) });
}

function renderTables(data: ComeVaSnapshot, items: TaxItemsSnapshot | null): void {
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
              : kind === "items" && items !== null
                ? taxItemTable(t, LOCALE_TAG, items)
                : null;
    if (table === null) {
      // Le voci non sono arrivate (tax-items.json): il disegno resta quello dell'HTML, la tabella vuota si toglie.
      if (kind === "items") node.closest("details")?.setAttribute("hidden", "");
      continue;
    }
    node.innerHTML = cardTableMarkup(table);
    // Una tabella più larga del telefono scorre nel suo riquadro, e il bordo destro sfuma finché c'è
    // altro da vedere (data-more), come le tabelle di /crescita e /lavoro.
    const box = node.querySelector(".card-table");
    if (box instanceof HTMLElement) bindScrollEdge(box);
  }
}

// Le colonne della storia: Italia e UE a coppie, da zero (src/site/column-chart.ts). Il riquadro tiene il
// posto (aria-busy) finché non ci sono.
function renderHistory(data: ComeVaSnapshot): void {
  const node = document.getElementById("tax-history-chart");
  if (!(node instanceof HTMLElement)) return;
  const groups = historyColumns(t, LOCALE_TAG, data);
  if (groups.length === 0) {
    showUnavailable();
    return;
  }
  node.innerHTML = columnChart(groups);
  node.closest(".chart-panel")?.removeAttribute("aria-busy");
}

export function createTaxBurdenController(data: ComeVaSnapshot, items: TaxItemsSnapshot | null): PlaygroundController {
  let tablesWritten = false;
  return {
    render() {
      renderTexts(data, items);
      // Le tabelle non dipendono dal tema: si scrivono una volta, così chi le ha fatte scorrere resta dov'era.
      if (!tablesWritten) {
        renderTables(data, items);
        tablesWritten = true;
      }
      renderHistory(data);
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

// A dati arrivati (src/site/pages.ts): le colonne della storia e le tabelle. Nessun grafico ECharts.
export function startPage(context: AppContext, [data, items]: readonly [ComeVaSnapshot, TaxItemsSnapshot | null]): void {
  const page = createTaxBurdenController(data, items);
  context.playgrounds.set("taxBurden", page);
  // I disegni con data-reveal entrano quando si possono leggere (src/site/reveal.ts).
  page.bind();
  page.render();
  restoreTaxBurdenLocation();
}

// Se i dati non arrivano, il riquadro delle colonne dice che il disegno non c'è.
export function showUnavailable(): void {
  showDrawingUnavailable("tax-history-chart");
}
