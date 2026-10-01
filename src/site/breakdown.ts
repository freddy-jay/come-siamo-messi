// Le voci di una scomposizione (le barre di un grafico a voci): il loro cento per cento e la voce
// scelta con la sua quota. Modulo puro, senza DOM, così la matematica delle barre e della cifra
// grande si prova sotto Node (test/breakdown.test.ts); la usano insieme il grafico a voci
// (app/charts.ts) e le risposte delle schede (app/debt.ts, app/wealth.ts), così la barra e la
// cifra grande dicono la stessa quota.

// Una voce: la chiave con cui il lettore la sceglie e il valore che la barra disegna.
export interface BreakdownItem {
  readonly key: string;
  readonly value: number;
}

// Il cento per cento delle barre. Di solito è la somma delle voci; quando la fonte pubblica il
// totale a parte (base), le barre si misurano su quello: le quote delle sei fasce della ricchezza
// sono arrotondate e sommano a 99,9, e riportarle a cento trasformerebbe il 60,6% pubblicato in un
// 60,7% sulla barra. Una somma nulla vale 1, così una scomposizione vuota non divide per zero.
export function breakdownTotal(values: readonly number[], base?: number): number {
  return base ?? (values.reduce((sum, value) => sum + value, 0) || 1);
}

// La quota di una voce sul cento per cento, in punti percentuali.
export function breakdownShare(value: number, total: number): number {
  return (value / total) * 100;
}

// La voce scelta, il cento per cento delle barre e la quota della voce su di esso.
export interface BreakdownPick<Item extends BreakdownItem> {
  readonly selected: Item;
  readonly total: number;
  readonly share: number;
}

// La voce che la cifra grande della scheda racconta: quella scelta dal lettore se è fra le voci,
// altrimenti quella di partenza della scheda (fallback), che non si scrive nella scelta e quindi
// nemmeno nell'URL. Il totale è lo stesso delle barre.
export function pickBreakdown<Item extends BreakdownItem>(
  items: readonly Item[],
  key: string | number | null | undefined,
  fallback: Item,
  base?: number
): BreakdownPick<Item> {
  const selected = items.find(item => item.key === key) ?? fallback;
  const total = breakdownTotal(
    items.map(item => item.value),
    base
  );
  return { selected, total, share: breakdownShare(selected.value, total) };
}
