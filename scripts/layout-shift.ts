// Lo spostamento della pagina mentre si carica (CLS, Cumulative Layout Shift), come funzioni pure:
// la somma degli spostamenti e la soglia di reviewing-design (A3, G22). Il browser raccoglie le voci
// con un PerformanceObserver (scripts/misura-cls.ts), qui si somma e si decide; i test stanno in
// test/control-checks.test.ts.
//
// Si contano TUTTE le voci, anche quelle con hadRecentInput: in una misura automatica nessuno tocca
// la pagina, e con isMobile Chromium (Playwright) segna gli spostamenti del caricamento come «dopo un
// input». Saltarle dava 0,000 a 390 come telefono su /regioni, dove lo spostamento vero è circa 0,97
// (lo stesso che a 390 con un browser da computer). Le voci dopo un input si escludono solo se lo
// script stesso ha toccato, cliccato o scritto nella pagina: allora inputByScript è true.

export const CLS_LIMIT = 0.05;

export interface ShiftEntry {
  readonly value: number;
  // true se Chromium lo segna come successivo a un input. Conta comunque, salvo inputByScript.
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

export function summarizeShifts(entries: readonly ShiftEntry[], { inputByScript = false }: { readonly inputByScript?: boolean } = {}): ShiftSummary {
  const counted = inputByScript ? entries.filter(entry => !entry.hadRecentInput) : entries;
  const cls = counted.reduce((sum, entry) => sum + entry.value, 0);
  const worst = [...counted].sort((first, second) => second.value - first.value).slice(0, 3);
  return { cls, ok: cls <= CLS_LIMIT, worst };
}
