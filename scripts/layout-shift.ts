// Lo spostamento della pagina mentre si carica (CLS, Cumulative Layout Shift), come funzioni pure:
// la somma degli spostamenti che il lettore non ha provocato, e la soglia di reviewing-design (A3,
// G22). Il browser raccoglie le voci con un PerformanceObserver (scripts/misura-cls.ts), qui si
// somma e si decide; i test stanno in test/layout-shift.test.ts.

export const CLS_LIMIT = 0.05;

export interface ShiftEntry {
  readonly value: number;
  // true se lo spostamento segue un tocco, un clic o un tasto del lettore: non conta.
  readonly hadRecentInput: boolean;
  // Gli elementi che si sono spostati, per dire dove guardare.
  readonly sources: readonly string[];
}

export interface ShiftSummary {
  readonly cls: number;
  readonly ok: boolean;
  // Le tre voci più grandi, con gli elementi che hanno spostato.
  readonly worst: readonly ShiftEntry[];
}

export function summarizeShifts(entries: readonly ShiftEntry[]): ShiftSummary {
  const counted = entries.filter(entry => !entry.hadRecentInput);
  const cls = counted.reduce((sum, entry) => sum + entry.value, 0);
  const worst = [...counted].sort((first, second) => second.value - first.value).slice(0, 3);
  return { cls, ok: cls <= CLS_LIMIT, worst };
}
