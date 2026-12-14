// Cento unità come quadrati che si contano (.unit-blocks in public/styles.css): un riquadro di
// UNIT_COLUMNS colonne per UNIT_ROWS righe sono le 100 unità di base, e i quadrati pieni sono la
// parte che si racconta, arrotondata all'unità e riempita per colonne, così la lunghezza del blocco
// cresce con il valore e i quadrati si possono contare. Dal 14 dicembre 2026 restano dove un solo
// rapporto su 100 sta da solo, senza un altro valore accanto da confrontare: l'apertura di
// /le-mie-tasse e di /viaggio-di-un-euro e i due riquadri di /disuguaglianza; dove c'è un confronto le
// pagine usano le barre di src/site/scale-bars.ts. Foglia senza DOM.

import { barWidths, widthStyle } from "./answer-bars.ts";

export const UNIT_COLUMNS = 25;
export const UNIT_ROWS = 4;

// Quanti quadrati in ogni riga del blocco, dall'alto: null oltre i 100 (il riquadro non li contiene, e
// la pagina non li taglia in silenzio).
export function unitRows(perHundred: number): readonly number[] | null {
  const count = Math.round(perHundred);
  if (!(count >= 0) || count > UNIT_COLUMNS * UNIT_ROWS) return null;
  const full = Math.floor(count / UNIT_ROWS);
  const extra = count % UNIT_ROWS;
  return Array.from({ length: UNIT_ROWS }, (_unused, row) => full + (row < extra ? 1 : 0));
}

// La larghezza di ogni riga piena, in colonne del riquadro, per nome di data-lead-width:
// «<prefisso>-row-1» … «<prefisso>-row-4».
export function unitRowWidths(prefix: string, perHundred: number): Readonly<Record<string, string>> | null {
  const cells = unitRows(perHundred);
  if (cells === null) return null;
  return Object.fromEntries(cells.map((count, line) => [`${prefix}-row-${String(line + 1)}`, widthStyle(barWidths([count], UNIT_COLUMNS)[0] ?? 0)]));
}
