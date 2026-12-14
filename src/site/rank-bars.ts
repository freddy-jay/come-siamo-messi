// La classifica con i nomi (.rank-bars in public/styles.css): una riga per voce, il nome a sinistra, una
// barra orizzontale sulla scala comune e la cifra a destra. Prende il posto delle colonne senza nome
// (.rank-strip.is-columns) dove la domanda chiede «quali»: ogni paese o territorio si legge per nome, e
// le lunghezze restano vere (la più lunga non viene tagliata, anche quando schiaccia le altre). Con
// valori di segno diverso la scala ha lo zero dentro il binario e le barre partono da lì, a destra i
// positivi e a sinistra i negativi. Le larghezze escono da qui, le scrive nell'HTML
// scripts/build-leads.ts (data-lead-width) e le riscrive il browser con la stessa funzione. Foglia
// senza DOM.

import { widthStyle } from "./answer-bars.ts";

// Una barra: offset è lo spazio vuoto prima della barra, width la sua lunghezza, tutte e due in % del
// binario.
export interface RankBar {
  readonly offset: number;
  readonly width: number;
}

export interface RankBars {
  readonly rows: readonly RankBar[];
  // Dove sta lo zero, in % del binario: 0 quando tutti i valori sono positivi.
  readonly zero: number;
  // Dove sta il riferimento (la linea tratteggiata dell'UE), in % del binario. null senza riferimento.
  readonly reference: number | null;
}

function percent(value: number): number {
  return Math.round(value * 10) / 10;
}

// null se un valore non è finito o se non c'è niente da disegnare (tutti zero): la pagina non disegna
// una scala vuota.
export function rankBars(values: readonly number[], reference: number | null = null): RankBars | null {
  const all = reference === null ? values : [...values, reference];
  if (!values.length || all.some(value => !Number.isFinite(value))) return null;
  const low = Math.min(0, ...all);
  const high = Math.max(0, ...all);
  const range = high - low;
  if (!(range > 0)) return null;
  // Ogni posizione è arrotondata una volta sola, e la larghezza è la differenza fra due posizioni già
  // arrotondate: così tutte le barre partono dallo stesso zero, al pixel.
  const at = (value: number): number => percent(((value - low) / range) * 100);
  const zero = at(0);
  const rows = values.map((value): RankBar => {
    const end = at(value);
    return value >= 0 ? { offset: zero, width: percent(end - zero) } : { offset: end, width: percent(zero - end) };
  });
  return { rows, zero, reference: reference === null ? null : at(reference) };
}

// Le larghezze per nome di data-lead-width: «<prefisso>-offset-N» e «<prefisso>-bar-N» per ogni riga
// (da 1), «<prefisso>-zero» e, se c'è, «<prefisso>-ref».
export function rankBarWidths(prefix: string, bars: RankBars): Readonly<Record<string, string>> {
  const widths: Record<string, string> = { [`${prefix}-zero`]: widthStyle(bars.zero) };
  if (bars.reference !== null) widths[`${prefix}-ref`] = widthStyle(bars.reference);
  bars.rows.forEach((row, index) => {
    widths[`${prefix}-offset-${String(index + 1)}`] = widthStyle(row.offset);
    widths[`${prefix}-bar-${String(index + 1)}`] = widthStyle(row.width);
  });
  return widths;
}

// La classe di una riga: in primario la voce di cui parla la pagina (l'Italia, il territorio scelto),
// .is-negative per una barra a sinistra dello zero.
export function rankBarClass(value: number, answer: boolean): string {
  return `rank-bar${answer ? " is-answer" : ""}${value < 0 ? " is-negative" : ""}`;
}
