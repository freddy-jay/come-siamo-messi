// La tabella dei dettagli di una scheda, scritta una volta per tutte le pagine A2: la prima colonna
// nomina la riga, le altre sono le cifre. La didascalia sta fuori dal riquadro che scorre e va a
// capo con la scheda; chi usa un lettore di schermo trova la stessa frase come nome della tabella e
// della regione. Prima ogni pagina ne teneva una copia sua (dieci, identiche), e una correzione di
// accessibilità andava ripetuta dieci volte.
//
// Foglia senza DOM: i modelli puri ne importano il tipo, le pagine la funzione. Testo semplice in
// ingresso, HTML in uscita.
import { escapeHtml } from "./text.ts";

export interface CardTable {
  readonly caption: string;
  readonly head: readonly string[];
  readonly rows: readonly (readonly string[])[];
}

// whole: la tabella non scorre di lato e prende tutta la larghezza (le tappe del viaggio di un euro).
export function cardTableMarkup(table: CardTable, whole = false): string {
  const head = table.head.map(cell => `<th scope="col">${escapeHtml(cell)}</th>`).join("");
  const rows = table.rows
    .map(row => `<tr>${row.map((cell, index) => (index === 0 ? `<th scope="row">${escapeHtml(cell)}</th>` : `<td>${escapeHtml(cell)}</td>`)).join("")}</tr>`)
    .join("");
  const caption = escapeHtml(table.caption);
  return `<p class="scroll-table-caption" aria-hidden="true">${caption}</p><div class="card-table${whole ? " is-whole" : ""}" tabindex="0" role="region" aria-label="${caption}"><table aria-label="${caption}"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>`;
}
