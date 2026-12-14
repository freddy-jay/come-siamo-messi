// La distanza dell'Italia dall'UE anno per anno come colonne attorno alla riga dello zero
// (.rank-strip.is-columns.is-signed in public/styles.css): la domanda è «è sempre stata sopra l'UE?», e
// una colonna per anno lo dice senza chiedere di confrontare due linee. Sopra la riga gli anni in cui
// l'Italia è sopra, sotto quelli in cui è sotto, tutte sulla stessa scala. Il numero degli anni cambia a
// ogni aggiornamento dei dati, quindi le colonne le scrive il modulo della pagina con questa funzione, non
// scripts/build-leads.ts. Foglia senza DOM.

import { signedColumns } from "./rank-columns.ts";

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

// Le due file di colonne, sopra e sotto lo zero: i valori di tutti gli anni stanno nella tabella dei
// dettagli. null se non c'è nessuna distanza da disegnare.
export function gapColumnsMarkup(gaps: readonly YearGap[]): string | null {
  const columns = signedColumns(gaps.map(item => item.gap));
  if (columns === null) return null;
  const cells = (heights: readonly string[], name: string): string => heights.map(height => `<li class="${name}" style="height:${height}"></li>`).join("");
  return (
    `<ol class="rank-strip-cells is-up" style="height:${columns.up}" aria-hidden="true">${cells(columns.rises, "rank-cell is-answer")}</ol>` +
    `<ol class="rank-strip-cells is-down" aria-hidden="true">${cells(columns.falls, "rank-cell")}</ol>`
  );
}
