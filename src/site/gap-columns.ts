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
// trova senza contare le colonne. Con `mark` (l'anno della svolta, «sopra l'UE dal 2006») anche
// quell'anno, e i decenni troppo vicini a lui restano senza scritta. Gli altri posti restano vuoti
// (stringa vuota).
export function yearTicks(gaps: readonly YearGap[], mark: string | null = null): readonly string[] {
  const last = gaps.length - 1;
  const marked = mark === null ? -1 : gaps.findIndex(item => item.year === mark);
  return gaps.map((item, index) => {
    if (index === marked) return item.year;
    // Il primo e l'ultimo anno restano scritti, tranne quando l'anno della svolta è così vicino che le
    // due scritte si toccherebbero: allora resta solo la svolta.
    if (index === 0 || index === last) return marked < 0 || Math.abs(index - marked) >= YEAR_TICK_CLEARANCE ? item.year : "";
    const round = /^\d{4}$/.test(item.year) && Number(item.year) % 10 === 0;
    const clear = marked < 0 || Math.abs(index - marked) >= YEAR_TICK_CLEARANCE;
    return round && clear && index >= YEAR_TICK_CLEARANCE && index <= last - YEAR_TICK_CLEARANCE ? item.year : "";
  });
}

// Le colonne che portano la loro cifra: la prima, l'ultima e la più lontana dallo zero. Senza la cifra
// sulla più alta nessuno dei sette lettori sapeva quanto valesse. Due cifre su colonne vicine si
// toccherebbero: resta quella della colonna più lontana dallo zero.
export function labelledColumns(gaps: readonly YearGap[]): readonly number[] {
  const size = (index: number): number => Math.abs(gaps[index]?.gap ?? 0);
  const peak = gaps.reduce((best, _, index) => (size(index) > size(best) ? index : best), 0);
  if (size(peak) === 0) return [];
  return [...new Set([0, peak, gaps.length - 1])].filter(index => gaps[index]?.gap != null && (index === peak || Math.abs(index - peak) > 1));
}

// Le due file di colonne, sopra e sotto lo zero, e sotto la fila degli anni: i valori di tutti gli anni
// stanno nella tabella dei dettagli. Il colore dice il segno: blu sopra la riga, grigio sotto, per ogni
// anno. Con `since` (il primo anno della corsa sopra lo zero fino all'ultimo anno) l'anno della svolta è
// scritto e segnato sotto la sua colonna (.is-mark). Una colonna sopra la riga ma grigia, prima della
// svolta, fermava due lettori su sette: la leggevano come un anno sotto l'UE.
// null se non c'è nessuna distanza da disegnare.
export function gapColumnsMarkup(gaps: readonly YearGap[], since: string | null = null, label: ((gap: number) => string) | null = null): string | null {
  const columns = signedColumns(gaps.map(item => item.gap));
  if (columns === null) return null;
  const labelled = label === null ? [] : labelledColumns(gaps);
  // Le cifre stanno tutte sopra la riga dello zero: su una colonna che scende, lo spazio lì è vuoto.
  const figure = (index: number): string => {
    const gap = gaps[index]?.gap ?? null;
    return label === null || gap === null || !labelled.includes(index) ? "" : `<b>${escapeHtml(label(gap))}</b>`;
  };
  const cells = (heights: readonly string[], name: string, write: (index: number) => string): string =>
    heights.map((height, index) => `<li class="${name}" style="height:${height}">${write(index)}</li>`).join("");
  const last = gaps.length - 1;
  // Sotto una colonna con la cifra c'è anche il suo anno, se la scritta di un'altra colonna non è accanto.
  const ticks = yearTicks(gaps, since);
  const years = ticks
    .map((tick, index) => {
      const free = !ticks[index - 1] && !ticks[index + 1];
      const year = tick === "" && free && index > 0 && index < last && labelled.includes(index) ? (gaps[index]?.year ?? "") : tick;
      const place = index === 0 ? " is-first" : index === last ? " is-last" : "";
      const mark = since !== null && year === since ? " is-mark" : "";
      return `<li class="rank-year${place}${mark}">${year === "" ? "" : `<span>${escapeHtml(year)}</span>`}</li>`;
    })
    .join("");
  return (
    `<ol class="rank-strip-cells is-up" style="height:${columns.up}" aria-hidden="true">${cells(columns.rises, "rank-cell is-answer", figure)}</ol>` +
    `<ol class="rank-strip-cells is-down" aria-hidden="true">${cells(columns.falls, "rank-cell", () => "")}</ol>` +
    `<ol class="rank-strip-cells is-years" aria-hidden="true">${years}</ol>`
  );
}
