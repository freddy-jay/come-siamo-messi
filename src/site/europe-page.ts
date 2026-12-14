// /europa sul modello A2, su «Il dato parla da sé». Quasi tutto è già nell'HTML: frasi, cifre, larghezze
// e classi le scrive scripts/build-leads.ts da src/site/europe-page-model.ts, e i dettagli si aprono da
// soli (<details>). Qui resta quello che ha bisogno del browser: le colonne della terza domanda (Italia
// meno UE, una per anno, quante ne ha lo snapshot), le tre tabelle dei dettagli, la riscrittura delle frasi dallo
// snapshot arrivato e l'entrata dei disegni allo scorrimento. I valori sono di Eurostat; differenze,
// conteggi degli anni e posto in fila sono calcoli del portale, e la pagina lo dice nei dettagli. Il
// confronto europeo dentro /debito-pubblico resta di src/site/europe.ts.

import { LOCALE_TAG, t } from "./app/i18n.ts";
import { bindScrollEdge } from "./chart-frame.ts";
import { europePageClasses, europePageHeights, europePageTexts, europePageWidths, europeTables, historyGaps, type EuropeTable } from "./europe-page-model.ts";
import { gapColumnsMarkup } from "./gap-columns.ts";
import { writeLeads } from "./lead-writer.ts";
import { bindReveals } from "./reveal.ts";
import { escapeHtml } from "./text.ts";
import type { EuropeWireSnapshot, PlaygroundController } from "./types.ts";

// Le scritte, le larghezze e le classi riscritte dallo snapshot arrivato, con le stesse funzioni di
// scripts/build-leads.ts: se l'HTML è indietro rispetto ai dati, a dati arrivati la pagina dice quello
// che dice lo snapshot (SITO-03). Di solito non cambia niente.
function renderTexts(data: EuropeWireSnapshot): void {
  writeLeads({
    texts: europePageTexts(t, LOCALE_TAG, data),
    widths: europePageWidths(data),
    heights: europePageHeights(data),
    classes: europePageClasses(data)
  });
}

// Una tabella dei dettagli: la prima colonna nomina la riga, le altre sono le cifre. La didascalia sta
// fuori dal riquadro che scorre e va a capo con la scheda (come su /pressione-fiscale); chi usa un
// lettore di schermo trova la stessa frase come nome della tabella.
function tableMarkup(table: EuropeTable): string {
  const head = table.head.map(cell => `<th scope="col">${escapeHtml(cell)}</th>`).join("");
  const rows = table.rows
    .map(row => `<tr>${row.map((cell, index) => (index === 0 ? `<th scope="row">${escapeHtml(cell)}</th>` : `<td>${escapeHtml(cell)}</td>`)).join("")}</tr>`)
    .join("");
  const caption = escapeHtml(table.caption);
  return `<p class="scroll-table-caption" aria-hidden="true">${caption}</p><div class="card-table" tabindex="0" role="region" aria-label="${caption}"><table aria-label="${caption}"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>`;
}

function renderTables(data: EuropeWireSnapshot): void {
  const tables = europeTables(t, LOCALE_TAG, data);
  if (tables === null) return;
  for (const node of document.querySelectorAll("[data-europe-table]")) {
    if (!(node instanceof HTMLElement)) continue;
    const kind = node.dataset["europeTable"];
    const table = kind === "countries" ? tables.countries : kind === "history" ? tables.history : kind === "functions" ? tables.functions : null;
    if (table === null) continue;
    node.innerHTML = tableMarkup(table);
    // Una tabella più larga del telefono scorre nel suo riquadro, e il bordo destro sfuma finché c'è
    // altro da vedere (data-more), come le tabelle di /crescita e /lavoro.
    const box = node.querySelector(".card-table");
    if (box instanceof HTMLElement) bindScrollEdge(box);
  }
}

// Le colonne della terza domanda: una per anno, Italia meno UE, sopra o sotto la riga dello zero
// (src/site/gap-columns.ts). Il riquadro tiene il posto (aria-busy) finché non ci sono.
function renderGaps(data: EuropeWireSnapshot): void {
  const node = document.getElementById("europe-history-chart");
  if (!(node instanceof HTMLElement)) return;
  node.innerHTML =
    gapColumnsMarkup(historyGaps(data)) ?? `<p class="playground-empty">${t`Il grafico non è disponibile: i valori sono nella tabella qui sotto.`}</p>`;
  node.closest(".chart-panel")?.removeAttribute("aria-busy");
}

export function createEuropeController(data: EuropeWireSnapshot): PlaygroundController {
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

// I link della pagina di prima portano ancora alla domanda giusta: la scheda della spesa per funzione
// (#europa-spesa, o una voce COFOG in ?voce=GF..) porta alle voci, il confronto (#europe-comparison,
// ?voce=, ?misura=, ?anno=) alla prima domanda, la classifica (#europe-comparison-classifica) ai 27
// paesi, la serie storica (#europe-comparison-storia) alla storia; l'indirizzo si riscrive con l'ancora
// nuova.
const LEGACY_ANCHORS: Readonly<Record<string, string>> = {
  "europa-spesa": "funzioni",
  "europe-comparison": "spesa-ue",
  "europe-comparison-classifica": "paesi",
  "europe-comparison-storia": "storia"
};

const LEGACY_PARAMS: readonly string[] = ["voce", "misura", "anno"];

export function restoreEuropeLocation(): void {
  const url = new URL(window.location.href);
  const legacyParams = LEGACY_PARAMS.some(name => url.searchParams.has(name));
  const metric = url.searchParams.get("voce") ?? "";
  const legacy = /^GF\d\d$/.test(metric) ? "funzioni" : legacyParams ? "spesa-ue" : "";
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
