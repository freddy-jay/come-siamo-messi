// La distanza dell'Italia dall'UE anno per anno come colonne attorno alla riga dello zero
// (.rank-strip.is-columns.is-signed in public/styles.css): la domanda è «è sempre stata sopra l'UE?», e
// una colonna per anno lo dice senza chiedere di confrontare due linee. Sopra la riga gli anni in cui
// l'Italia è sopra, sotto quelli in cui è sotto, tutte sulla stessa scala. Il numero degli anni cambia a
// ogni aggiornamento dei dati, quindi le colonne le scrive il modulo della pagina con questa funzione, non
// scripts/build-leads.ts. Foglia senza DOM.

import { signedColumns } from "./rank-columns.ts";
import { escapeHtml } from "./text.ts";

export interface YearGap {
  readonly year: string;
  // Italia meno UE, arrotondata a un decimale come le due cifre pubblicate. null se manca uno dei due
  // valori: l'anno tiene il suo posto e non ha colonna, perché un dato mancante non è uno zero.
  readonly gap: number | null;
}

// Gli anni dal primo all'ultimo in cui ci sono tutti e due i valori.
export function yearGaps(years: readonly string[], answer: readonly (number | null)[], reference: readonly (number | null)[]): readonly YearGap[] {
  const gaps = years.map((year, index): YearGap => {
    const own = answer[index];
    const other = reference[index];
    return { year, gap: own == null || other == null ? null : Math.round((own - other) * 10) / 10 };
  });
  const first = gaps.findIndex(item => item.gap !== null);
  const last = gaps.reduce((found, item, index) => (item.gap === null ? found : index), -1);
  return first < 0 ? [] : gaps.slice(first, last + 1);
}

// Quante colonne deve distare un decennio dal primo e dall'ultimo anno per avere la sua scritta: più
// vicino le due scritte si toccano su un telefono.
const YEAR_TICK_CLEARANCE = 4;

// Gli anni scritti sotto le colonne: il primo, l'ultimo e i decenni tondi in mezzo, così un anno si
// trova senza contare le colonne. Gli altri posti restano vuoti (stringa vuota).
export function yearTicks(gaps: readonly YearGap[]): readonly string[] {
  const last = gaps.length - 1;
  return gaps.map((item, index) => {
    if (index === 0 || index === last) return item.year;
    const round = /^\d{4}$/.test(item.year) && Number(item.year) % 10 === 0;
    return round && index >= YEAR_TICK_CLEARANCE && index <= last - YEAR_TICK_CLEARANCE ? item.year : "";
  });
}

// Le due file di colonne, sopra e sotto lo zero, e sotto la fila degli anni: i valori di tutti gli anni
// stanno nella tabella dei dettagli. null se non c'è nessuna distanza da disegnare.
export function gapColumnsMarkup(gaps: readonly YearGap[]): string | null {
  const columns = signedColumns(gaps.map(item => item.gap));
  if (columns === null) return null;
  const cells = (heights: readonly string[], name: string): string => heights.map(height => `<li class="${name}" style="height:${height}"></li>`).join("");
  const last = gaps.length - 1;
  const years = yearTicks(gaps)
    .map((year, index) => {
      const place = index === 0 ? " is-first" : index === last ? " is-last" : "";
      return `<li class="rank-year${place}">${year === "" ? "" : `<span>${escapeHtml(year)}</span>`}</li>`;
    })
    .join("");
  return (
    `<ol class="rank-strip-cells is-up" style="height:${columns.up}" aria-hidden="true">${cells(columns.rises, "rank-cell is-answer")}</ol>` +
    `<ol class="rank-strip-cells is-down" aria-hidden="true">${cells(columns.falls, "rank-cell")}</ol>` +
    `<ol class="rank-strip-cells is-years" aria-hidden="true">${years}</ol>`
  );
}
