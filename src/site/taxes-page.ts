// /le-mie-tasse sul modello A2, nella direzione di «Il dato parla da sé». Quasi tutto è già nell'HTML:
// frasi, cifre, quadratini e riquadri li scrive scripts/build-leads.ts da src/site/taxes-model.ts. Qui
// resta quello che ha bisogno del browser: la riscrittura dallo snapshot arrivato, le quattro tabelle dei
// dettagli, l'entrata dei disegni allo scorrimento e la ricerca della classe. Contribuenti e ammontari
// sono del MEF; rapporti, fasce, gruppi, quote e medie di classe sono calcoli del portale, e la pagina lo
// dice nei dettagli di ogni scheda.
//
// La ricerca non calcola l'imposta di nessuno: dice la classe ufficiale che contiene il reddito scritto,
// quanti contribuenti ha e la sua IRPEF netta media. Il reddito scritto dal lettore resta nella pagina:
// non va nell'indirizzo, non si salva e non parte verso nessun server.

import { LOCALE_TAG, t } from "./app/i18n.ts";
import { bindScrollEdge } from "./chart-frame.ts";
import { parseIncomeInput } from "./income-classes.ts";
import { writeLeads } from "./lead-writer.ts";
import { bindReveals } from "./reveal.ts";
import { classPositionMarkup } from "./class-position.ts";
import { taxesClasses, taxesTables, taxesTexts, taxesWidths, taxPlacementText, type TaxTable } from "./taxes-model.ts";
import { escapeHtml } from "./text.ts";
import type { IrpefSnapshot, PlaygroundController } from "./types.ts";

// Le scritte, le larghezze, le altezze e le classi riscritte dallo snapshot arrivato, con le stesse
// funzioni di scripts/build-leads.ts (SITO-03). Di solito non cambia niente.
function renderTexts(data: IrpefSnapshot): void {
  writeLeads({ texts: taxesTexts(t, LOCALE_TAG, data), widths: taxesWidths(data), classes: taxesClasses(data) });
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
function bindSearch(data: IrpefSnapshot): (() => void) | undefined {
  const form = document.getElementById("tax-search");
  const input = document.getElementById("tax-search-amount");
  const output = document.getElementById("tax-search-result");
  if (!(form instanceof HTMLFormElement) || !(input instanceof HTMLInputElement) || !(output instanceof HTMLElement)) return;
  const render = (): void => {
    const parsed = parseIncomeInput(input.value, LOCALE_TAG);
    input.setAttribute("aria-invalid", String(parsed.kind === "invalid"));
    switch (parsed.kind) {
      case "empty":
        output.innerHTML = `<p class="income-search-hint">${escapeHtml(t`Scrivi un reddito annuo, anche zero o negativo. Resta in questa pagina: non viene inviato né salvato.`)}</p>`;
        return;
      case "invalid":
        output.innerHTML = `<p class="income-search-hint is-invalid">${escapeHtml(
          parsed.reason === "cents"
            ? t`Si arriva al massimo ai centesimi, due cifre dopo la virgola: scrivi per esempio 40000.`
            : t`Questo non è un importo: scrivi solo cifre, per esempio 40000 oppure −1500.`
        )}</p>`;
        return;
      case "value": {
        const result = taxPlacementText(t, LOCALE_TAG, data, parsed.value);
        // Prima di chi è la media, poi la cifra, poi dove sta quella classe fra 100 contribuenti.
        const position =
          result.position === null
            ? ""
            : classPositionMarkup(t, LOCALE_TAG, result.position, {
                title: t`100 contribuenti, dal reddito dichiarato più basso al più alto`,
                band: result.band,
                official: result.official,
                description: result.description
              });
        output.innerHTML = `<p class="income-search-label">${escapeHtml(result.label)}</p><p class="income-search-title">${escapeHtml(result.title)}</p>${position}<ul class="income-search-lines">${result.lines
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
  // Il controller richiama la ricerca anche dopo un cambio di tema.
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
      bindReveals(document);
      renderSearch = bindSearch(data);
      // Anche un importo ripristinato dal browser riceve subito la sua risposta.
      renderSearch?.();
    }
  };
}

// Senza lo snapshot la ricerca non può rispondere: lo dice nel suo riquadro invece di restare spenta.
// Frasi e disegni restano quelli scritti nell'HTML.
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
