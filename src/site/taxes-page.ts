// /le-mie-tasse sul modello A2. Quasi tutto è già nell'HTML: frasi, cifre e barre le scrive
// scripts/build-leads.ts da src/site/taxes-model.ts, e le righe che si aprono sono <details>. Qui resta
// quello che ha bisogno del browser: la riscrittura delle frasi dallo snapshot arrivato, le quattro
// tabelle dei dettagli e la ricerca della classe. Contribuenti e ammontari sono del MEF; rapporti,
// fasce, quote e medie di classe sono calcoli del portale, e la pagina lo dice dove li mostra.
//
// La ricerca non calcola l'imposta di nessuno: dice la classe ufficiale che contiene il reddito scritto,
// quanti contribuenti ha e la sua IRPEF netta media. Il reddito scritto dal lettore resta nella pagina:
// non va nell'indirizzo, non si salva e non parte verso nessun server.

import { LOCALE_TAG, t } from "./app/i18n.ts";
import { bindScrollEdge } from "./chart-frame.ts";
import { parseIncomeInput } from "./income-classes.ts";
import { taxesClasses, taxesTables, taxesTexts, taxesWidths, taxClassTexts, taxPlacementText, type TaxTable } from "./taxes-model.ts";
import { escapeHtml } from "./text.ts";
import type { IrpefSnapshot, PlaygroundController } from "./types.ts";

// Le scritte, le larghezze e le classi riscritte dallo snapshot arrivato, con le stesse funzioni di
// scripts/build-leads.ts (SITO-03). Di solito non cambia niente.
function renderTexts(data: IrpefSnapshot): void {
  const texts = taxesTexts(t, LOCALE_TAG, data);
  const widths = taxesWidths(data);
  const classes = taxesClasses(data);
  for (const node of document.querySelectorAll("main [data-lead]")) {
    if (!(node instanceof HTMLElement)) continue;
    const text = texts?.[node.dataset["lead"] ?? ""];
    if (text !== undefined && node.textContent !== text) node.textContent = text;
  }
  for (const node of document.querySelectorAll("main [data-lead-width]")) {
    if (!(node instanceof HTMLElement)) continue;
    const width = widths?.[node.dataset["leadWidth"] ?? ""];
    if (width !== undefined) node.style.width = width;
  }
  for (const node of document.querySelectorAll("main [data-lead-class]")) {
    if (!(node instanceof HTMLElement)) continue;
    const name = classes?.[node.dataset["leadClass"] ?? ""];
    if (name !== undefined && node.className !== name) node.className = name;
  }
}

// Una tabella dei dettagli, come su /redditi: la prima colonna nomina la riga, le altre sono le cifre; la
// didascalia sta fuori dal riquadro che scorre, e chi usa un lettore di schermo la trova come nome.
function tableMarkup(table: TaxTable): string {
  const head = table.head.map(cell => `<th scope="col">${escapeHtml(cell)}</th>`).join("");
  const rows = table.rows
    .map(row => `<tr>${row.map((cell, index) => (index === 0 ? `<th scope="row">${escapeHtml(cell)}</th>` : `<td>${escapeHtml(cell)}</td>`)).join("")}</tr>`)
    .join("");
  const caption = escapeHtml(table.caption);
  return `<p class="scroll-table-caption" aria-hidden="true">${caption}</p><div class="card-table" tabindex="0" role="region" aria-label="${caption}"><table aria-label="${caption}"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>`;
}

function renderTables(data: IrpefSnapshot): void {
  const tables = taxesTables(t, LOCALE_TAG, data);
  if (tables === null) return;
  for (const node of document.querySelectorAll("[data-irpef-table]")) {
    if (!(node instanceof HTMLElement)) continue;
    const kind = node.dataset["irpefTable"];
    const table =
      kind === "totals" ? tables.totals : kind === "bands" ? tables.bands : kind === "shares" ? tables.shares : kind === "classes" ? tables.classes : null;
    if (table === null) continue;
    node.innerHTML = tableMarkup(table);
    const box = node.querySelector(".card-table");
    if (box instanceof HTMLElement) bindScrollEdge(box);
  }
}

// La ricerca della classe, come su /redditi. Campo vuoto: un invito, nessun calcolo. Testo che non è un
// importo: una richiesta comprensibile, e il campo dice aria-invalid. Importo: la classe e le sue cifre.
// Il risultato vive in aria-live: durante la scrittura si aspetta una pausa, Invio o l'uscita dal campo
// rispondono subito.
function renderClassAnswer(data: IrpefSnapshot, value: number | undefined): void {
  const answer = document.getElementById("tax-class-answer");
  if (!(answer instanceof HTMLElement)) return;
  const texts = value === undefined ? undefined : taxClassTexts(t, LOCALE_TAG, data, value, "search");
  for (const node of answer.querySelectorAll("[data-lead]")) {
    if (!(node instanceof HTMLElement)) continue;
    node.textContent = texts?.[node.dataset["lead"] ?? ""] ?? "";
  }
  answer.hidden = value === undefined;
}

function bindSearch(data: IrpefSnapshot): (() => void) | undefined {
  const form = document.getElementById("tax-search");
  const input = document.getElementById("tax-search-amount");
  const output = document.getElementById("tax-search-result");
  if (!(form instanceof HTMLFormElement) || !(input instanceof HTMLInputElement) || !(output instanceof HTMLElement)) return;
  let edited = false;
  const render = (): void => {
    const parsed = parseIncomeInput(input.value, LOCALE_TAG);
    input.setAttribute("aria-invalid", String(parsed.kind === "invalid"));
    switch (parsed.kind) {
      case "empty":
        if (edited) renderClassAnswer(data, undefined);
        output.innerHTML = `<p class="income-search-hint">${escapeHtml(t`Scrivi un reddito complessivo annuo, anche zero o negativo, per vedere la classe MEF che lo contiene e la sua IRPEF netta media.`)}</p>`;
        return;
      case "invalid":
        renderClassAnswer(data, undefined);
        output.innerHTML = `<p class="income-search-hint is-invalid">${escapeHtml(t`Questo non è un importo: scrivi solo cifre, per esempio 25.000 oppure −1.500.`)}</p>`;
        return;
      case "value": {
        renderClassAnswer(data, parsed.value);
        const result = taxPlacementText(t, LOCALE_TAG, data, parsed.value);
        output.innerHTML = `<p class="income-search-title">${escapeHtml(result.title)}</p><ul class="income-search-lines">${result.lines
          .map(line => `<li>${escapeHtml(line)}</li>`)
          .join("")}</ul>`;
        return;
      }
    }
  };
  let pending: ReturnType<typeof setTimeout> | undefined;
  const now = (): void => {
    edited = true;
    clearTimeout(pending);
    render();
  };
  form.addEventListener("submit", event => {
    event.preventDefault();
    now();
  });
  input.addEventListener("change", now);
  input.addEventListener("input", () => {
    edited = true;
    clearTimeout(pending);
    pending = setTimeout(render, 400);
  });
  input.disabled = false;
  form.removeAttribute("aria-busy");
  // Il controller richiama la ricerca anche dopo un cambio di tema. Un campo mai toccato e vuoto
  // mantiene l'esempio dichiarato; dopo una modifica, svuotarlo non rimette una vecchia risposta.
  return render;
}

export function createTaxesController(data: IrpefSnapshot): PlaygroundController {
  let tablesWritten = false;
  let renderSearch: (() => void) | undefined;
  return {
    render() {
      renderTexts(data);
      renderSearch?.();
      // Le tabelle non dipendono dal tema: si scrivono una volta, così chi le ha fatte scorrere resta dov'era.
      if (!tablesWritten) {
        renderTables(data);
        tablesWritten = true;
      }
    },
    bind() {
      if (renderSearch !== undefined) return;
      renderSearch = bindSearch(data);
      // Anche un importo ripristinato dal browser riceve subito la sua risposta.
      renderSearch?.();
    }
  };
}

// Senza lo snapshot la ricerca non può rispondere: lo dice nel suo riquadro invece di restare spenta.
// Frasi e barre restano quelle scritte nell'HTML.
export function showTaxesUnavailable(): void {
  const form = document.getElementById("tax-search");
  const output = document.getElementById("tax-search-result");
  form?.removeAttribute("aria-busy");
  if (output)
    output.innerHTML = `<p class="income-search-hint is-invalid">${escapeHtml(
      t`Non è stato possibile caricare le classi MEF: la ricerca non è disponibile. Ricarica la pagina per riprovare, oppure apri i file originali nei dettagli.`
    )}</p>`;
}

// I link della pagina di prima (lo scontrino) portano alla domanda più vicina: il modulo del reddito
// (#tax-change, #tax-form, #tax-income) alla ricerca della classe, lo scontrino e il suo metodo
// (#tax-receipt, #tax-details, #tax-boundary) ai dettagli della prima domanda, che si aprono. L'indirizzo
// si riscrive con l'ancora nuova.
const LEGACY_ANCHORS: Readonly<Record<string, string>> = {
  "tax-change": "fascia",
  "tax-form": "fascia",
  "tax-income": "fascia",
  "tax-receipt": "classe",
  "tax-card-title": "classe",
  "tax-details": "classe-dettagli",
  "tax-boundary": "classe-dettagli",
  "tax-contrib": "classe",
  "tax-facts": "classe"
};

export function restoreTaxesLocation(): void {
  const url = new URL(window.location.href);
  const asked = url.hash.slice(1);
  const id = LEGACY_ANCHORS[asked] ?? asked;
  const target = id ? document.getElementById(id) : null;
  if (!target) return;
  if (target instanceof HTMLDetailsElement) target.open = true;
  const details = target.closest("details");
  if (details instanceof HTMLDetailsElement) details.open = true;
  if (asked !== id) window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}#${id}`);
  target.scrollIntoView({ block: "start" });
}
