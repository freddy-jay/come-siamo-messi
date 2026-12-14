// Cento persone, o cento euro, in una griglia sola (.crowd-grid in public/styles.css): lo usano /lavoro
// (chi lavora, chi cerca lavoro, chi non lavora e non cerca), /redditi (le cinque fasce di reddito
// dichiarato) e /le-mie-tasse (le stesse fasce come persone e come euro di IRPEF). Fino al 14 dicembre
// 2026 erano gruppi di figure separati, uno sotto l'altro: per vedere «poco meno della metà» bisognava
// sommarli a mente. Foglia senza DOM.

// --- Una griglia sola di 100 ------------------------------------------------------------------------
// Dal 14 dicembre 2026 (brief «Make Come siamo messi? teach through graphics», gruppo C): cento persone
// in una griglia sola di GRID_COLUMNS colonne per GRID_ROWS righe (.crowd-grid), riempita per colonne da
// sinistra. Ogni gruppo occupa colonne contigue, quindi la griglia si legge come una barra che si conta:
// un gruppo di 47 persone arriva poco prima della metà, e la metà è una linea dritta a metà larghezza.
// Il disegno è fatto di righe: in ogni riga ogni gruppo è un tratto di colonne contigue, largo quanto le
// sue figure di quella riga (data-lead-width), e la figura della persona è la maschera della riga.

export const GRID_COLUMNS = 20;
export const GRID_ROWS = 5;
const GRID_SIZE = GRID_COLUMNS * GRID_ROWS;

// Cento figure divise fra i gruppi in proporzione ai loro valori su 100, con il metodo dei resti più
// grandi: ogni gruppo prende la parte intera, e le figure che mancano a 100 vanno ai resti più grandi (a
// pari resto, al gruppo che viene prima). Così le figure sono sempre 100 e nessun gruppo si allontana di
// una figura intera dal suo valore. null se un valore è negativo o se i valori non fanno 100 a meno di
// mezza figura: il disegno non allarga e non stringe in silenzio quello che la fonte dice.
export function apportion(values: readonly number[]): readonly number[] | null {
  if (values.length === 0 || values.some(value => !(value >= 0))) return null;
  const total = values.reduce((sum, value) => sum + value, 0);
  if (Math.abs(total - GRID_SIZE) > 0.5) return null;
  const scaled = values.map(value => (value * GRID_SIZE) / total);
  const counts = scaled.map(value => Math.floor(value));
  let missing = GRID_SIZE - counts.reduce((sum, value) => sum + value, 0);
  const order = scaled.map((value, index) => ({ index, rest: value - Math.floor(value) })).sort((a, b) => b.rest - a.rest || a.index - b.index);
  for (const { index } of order) {
    if (missing <= 0) break;
    counts[index] = (counts[index] ?? 0) + 1;
    missing -= 1;
  }
  return counts;
}

// Quante figure di ogni gruppo in ogni riga, dall'alto: [riga][gruppo]. La griglia si riempie per
// colonne: la figura n sta nella colonna floor(n / GRID_ROWS) e nella riga n % GRID_ROWS. Un gruppo che
// va dalla figura s (inclusa) alla e (esclusa) occupa nella riga r le colonne da ceil((s − r) / righe) a
// ceil((e − r) / righe), esclusa. null se le figure non sono 100.
export function gridRuns(counts: readonly number[]): readonly (readonly number[])[] | null {
  if (counts.some(count => !Number.isInteger(count) || count < 0) || counts.reduce((sum, count) => sum + count, 0) !== GRID_SIZE) return null;
  const column = (index: number, row: number): number => Math.max(0, Math.ceil((index - row) / GRID_ROWS));
  return Array.from({ length: GRID_ROWS }, (_unused, row) => {
    let start = 0;
    return counts.map(count => {
      const end = start + count;
      const cells = column(end, row) - column(start, row);
      start = end;
      return cells;
    });
  });
}

// Le larghezze dei tratti, per nome di data-lead-width: «<prefisso>-<riga>-<gruppo>», da 1. Una figura è
// larga un ventesimo della riga.
export function gridWidths(prefix: string, counts: readonly number[]): Readonly<Record<string, string>> | null {
  const runs = gridRuns(counts);
  if (runs === null) return null;
  const widths: Record<string, string> = {};
  runs.forEach((row, line) => {
    row.forEach((cells, group) => {
      widths[`${prefix}-${String(line + 1)}-${String(group + 1)}`] = `${String((cells * 100) / GRID_COLUMNS)}%`;
    });
  });
  return widths;
}

// Dove finisce un gruppo nella griglia, in percentuale della sua larghezza: le prime «figure» persone
// occupano figure / righe colonne. Serve alle parentesi e ai segni sotto la griglia (.crowd-mark),
// che indicano un gruppo senza contarlo di nuovo.
export function gridOffset(figures: number): string {
  return `${String((Math.max(0, Math.min(GRID_SIZE, figures)) * 100) / GRID_SIZE)}%`;
}
