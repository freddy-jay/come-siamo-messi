// /redditi sul modello A2, su «Il dato parla da sé». Quasi tutto è già nell'HTML: frasi, cifre, fasce in
// proporzione e quadratini per età li scrive scripts/build-leads.ts da src/site/income-model.ts. Qui
// resta quello che ha bisogno del browser: la riscrittura delle frasi dallo snapshot arrivato, le
// quattro tabelle dei dettagli, l'entrata dei disegni allo scorrimento e la ricerca della classe.
// Conteggi e ammontari sono del MEF; fasce, quote, classi dei quantili e medie sono calcoli del
// portale, e la pagina lo dice dove li mostra.
//
// La ricerca non stima una posizione dentro la classe né un percentile: dice la classe ufficiale, la
// fascia della prima domanda, quanti contribuenti ha la classe e il suo reddito medio. L'importo scritto
// dal lettore resta nella pagina: non va nell'indirizzo, non si salva e non parte verso nessun server.

import { LOCALE_TAG, t } from "./app/i18n.ts";
import { bindScrollEdge } from "./chart-frame.ts";
import { classPositionMarkup } from "./class-position.ts";
import { parseIncomeInput } from "./income-classes.ts";
import { incomeClasses, incomeTables, incomeTexts, incomeWidths, placementText, type IncomeTable } from "./income-model.ts";
import { writeLeads } from "./lead-writer.ts";
import { bindReveals } from "./reveal.ts";
import { escapeHtml } from "./text.ts";
import type { IncomeSnapshot, PlaygroundController } from "./types.ts";

// Le scritte, le larghezze e le classi riscritte dallo snapshot arrivato, con le stesse funzioni di
// scripts/build-leads.ts: se l'HTML è indietro rispetto ai dati, a dati arrivati la pagina dice quello
// che dice lo snapshot (SITO-03). Di solito non cambia niente.
function renderTexts(data: IncomeSnapshot): void {
  writeLeads({ texts: incomeTexts(t, LOCALE_TAG, data), widths: incomeWidths(data), classes: incomeClasses(data) });
}

// Una tabella dei dettagli: la prima colonna nomina la riga, le altre sono le cifre. La didascalia sta
// fuori dal riquadro che scorre e va a capo con la scheda (come su /pensioni); chi usa un lettore di
// schermo trova la stessa frase come nome della tabella.
function tableMarkup(table: IncomeTable): string {
  const head = table.head.map(cell => `<th scope="col">${escapeHtml(cell)}</th>`).join("");
  const rows = table.rows
    .map(row => `<tr>${row.map((cell, index) => (index === 0 ? `<th scope="row">${escapeHtml(cell)}</th>` : `<td>${escapeHtml(cell)}</td>`)).join("")}</tr>`)
    .join("");
  const caption = escapeHtml(table.caption);
  return `<p class="scroll-table-caption" aria-hidden="true">${caption}</p><div class="card-table" tabindex="0" role="region" aria-label="${caption}"><table aria-label="${caption}"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>`;
}

function renderTables(data: IncomeSnapshot): void {
  const tables = incomeTables(t, LOCALE_TAG, data);
  if (tables === null) return;
  for (const node of document.querySelectorAll("[data-income-table]")) {
    if (!(node instanceof HTMLElement)) continue;
    const kind = node.dataset["incomeTable"];
    const table =
      kind === "bands" ? tables.bands : kind === "ages" ? tables.ages : kind === "cells" ? tables.cells : kind === "classes" ? tables.classes : null;
    if (table === null) continue;
    node.innerHTML = tableMarkup(table);
    // Una tabella più larga del telefono scorre nel suo riquadro, e il bordo destro sfuma finché c'è
    // altro da vedere (data-more), come le tabelle di /pensioni.
    const box = node.querySelector(".card-table");
    if (box instanceof HTMLElement) bindScrollEdge(box);
  }
}

// La ricerca della classe. Campo vuoto: un invito, nessun calcolo. Testo che non è un importo: una
// richiesta comprensibile, e il campo dice aria-invalid. Importo: la classe e le sue cifre. Il risultato
// vive in aria-live: ricostruirlo a ogni tasto farebbe annunciare 3 €, 30 €, 300 €… mentre si scrive
// 30.000, quindi durante la scrittura si aspetta una pausa; Invio o l'uscita dal campo rispondono subito.
function bindSearch(data: IncomeSnapshot): void {
  const form = document.getElementById("income-search");
  const input = document.getElementById("income-amount");
  const output = document.getElementById("income-search-result");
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
        const result = placementText(t, LOCALE_TAG, data, parsed.value);
        // La classe come intervallo di euro (il limite di sinistra escluso, quello di destra incluso) e poi
        // come tratto fra 100 contribuenti in ordine di reddito, dentro la fascia della prima domanda.
        const limits =
          result.limits === null
            ? ""
            : `<p class="class-range"><i aria-hidden="true"></i><span>${escapeHtml(result.limits[0])}</span><span>${escapeHtml(result.limits[1])}</span></p>`;
        const position =
          result.position === null
            ? ""
            : classPositionMarkup(t, LOCALE_TAG, result.position, {
                title: t`100 contribuenti, dal reddito dichiarato più basso al più alto`,
                band: result.band,
                official: result.official,
                description: result.description
              });
        output.innerHTML = `<p class="income-search-title">${escapeHtml(result.title)}</p>${limits}${position}<ul class="income-search-lines">${result.lines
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
  // Un importo già nel campo (il browser lo rimette tornando sulla pagina) ha subito la sua classe.
  render();
}

export function createIncomeController(data: IncomeSnapshot): PlaygroundController {
  let tablesWritten = false;
  let searchBound = false;
  return {
    render() {
      renderTexts(data);
      // Le tabelle non dipendono dal tema: si scrivono una volta, così chi le ha fatte scorrere resta dov'era.
      if (!tablesWritten) {
        renderTables(data);
        tablesWritten = true;
      }
    },
    bind() {
      if (searchBound) return;
      // I disegni entrano quando arrivano sullo schermo, una volta sola.
      bindReveals(document);
      bindSearch(data);
      searchBound = true;
    }
  };
}

// Senza lo snapshot la ricerca non può rispondere: lo dice nel suo riquadro, invece di restare spenta
// senza spiegazione. Frasi e barre restano quelle scritte nell'HTML.
export function showIncomeUnavailable(): void {
  const form = document.getElementById("income-search");
  const output = document.getElementById("income-search-result");
  form?.removeAttribute("aria-busy");
  if (output)
    output.innerHTML = `<p class="income-search-hint is-invalid">${escapeHtml(
      t`Non è stato possibile caricare le classi MEF: la ricerca non è disponibile. Ricarica la pagina per riprovare, oppure apri i file originali nei dettagli.`
    )}</p>`;
}

// I link della pagina di prima portano ancora alla domanda giusta: la tabella per età (#income-overview,
// #distribution-title) alla prima domanda, il suo «Fonte e metodo» (#fonti-redditi) ai dettagli della
// prima domanda, che si aprono; il confronto personale (#personal-title, #income-result) alla ricerca
// della classe. L'indirizzo si riscrive con l'ancora nuova.
const LEGACY_ANCHORS: Readonly<Record<string, string>> = {
  "income-overview": "apertura",
  "distribution-title": "apertura",
  "income-distribution": "apertura",
  "fonti-redditi": "apertura-dettagli",
  "personal-title": "posizione",
  "income-result": "posizione",
  "income-form": "posizione"
};

export function restoreIncomeLocation(): void {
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
