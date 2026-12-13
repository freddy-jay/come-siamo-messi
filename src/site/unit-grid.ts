// Cento unità come quadrati che si contano (.unit-blocks in public/styles.css): un riquadro di
// UNIT_COLUMNS colonne per UNIT_ROWS righe sono le 100 unità di base, e i quadrati pieni sono la
// parte che si racconta, arrotondata all'unità e riempita per colonne, così la lunghezza del blocco
// cresce con il valore e i quadrati si possono contare. Lo usano /pensioni (pensionati ogni 100
// persone che lavorano) e /lavoro (persone che lavorano su 100); /crescita ci aggiunge sotto le righe dei
// quadrati in più (unitGrowthRows). Foglia senza DOM.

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

// Quante righe in più, sotto le 100 unità di partenza, può avere una crescita (/crescita): quattro,
// cioè fino a +100%.
export const UNIT_EXTRA_ROWS = 4;

// Le 100 unità di partenza più (o meno) una variazione in %, riga per riga dall'alto e riempite da
// sinistra: le prime UNIT_ROWS righe sono le 100 di partenza (piene, o in parte vuote dopo un calo), le
// altre i quadrati aggiunti. Il totale è arrotondato all'unità. null se non entra nelle righe previste
// (sotto zero o oltre +100%): la pagina non taglia in silenzio.
export function unitGrowthRows(change: number): readonly number[] | null {
  const total = Math.round(100 + change);
  const rows = UNIT_ROWS + UNIT_EXTRA_ROWS;
  if (!(total >= 0) || total > UNIT_COLUMNS * rows) return null;
  return Array.from({ length: rows }, (_unused, row) => Math.min(UNIT_COLUMNS, Math.max(0, total - UNIT_COLUMNS * row)));
}
