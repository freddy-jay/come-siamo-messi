// /previsto-e-speso, «Lo Stato spende davvero quello che mette in bilancio?»: il modello delle tre
// schede, senza DOM. Le serie dal 2011 (spese autorizzate e pagate nell'anno, entrate previste e
// riscosse), le voci di spesa con almeno 10 mld € autorizzati e le risposte delle schede. Lo usano la
// pagina (app/execution.ts), scripts/build-leads.ts, che scrive frase e risposte nell'HTML in tutte e due
// le lingue, e i test. Le somme dei capitoli sono quelle di budget-totals.ts, le stesse del resto del sito.
//
// Che cosa sono le cifre: la previsione definitiva (autorizzato, previsto) è il tetto di fine anno, non
// una spesa; il pagato nell'anno è il pagato di competenza (le spese di quell'anno pagate nello stesso
// anno); il riscosso è la somma di versato e rimasto da versare. Le frasi dicono «pagato», mai «speso»
// dell'autorizzato. Una quota (pagato su autorizzato) è un calcolo del portale e la pagina lo dice.

import { spendingItemName } from "./budget-names.ts";
import { executionAnswerFigures, revenueCollectionTotals, spendingExecutionTotals } from "./budget-totals.ts";
import { compactMoney, type CardFigure, type MoneyFormatters } from "./leads.ts";
import { tidyLabel } from "./text.ts";
import type { BudgetExecutionYear, ExecutionSnapshot, Translate } from "./types.ts";

// Le voci della seconda scheda: le sei più grandi per spese autorizzate nell'ultimo anno (nel 2025 quasi 9
// euro su 10 dell'autorizzato). Sei righe stanno in una scheda del telefono (D38, SITO-77); le voci piccole,
// dove la quota la decidono pochi capitoli e i «fondi non ancora assegnati» passerebbero per le meno
// pagate, stanno nella tabella dei dettagli.
export const ITEM_COUNT = 6;

// Il rimborso dei prestiti in scadenza resta fuori, come nelle spese finali del resto del sito.
const LOAN_REPAYMENT = "61";

// Un anno di una serie: quanto era autorizzato (o previsto) e quanto è stato pagato (o riscosso).
export interface ExecutionPoint {
  readonly year: number;
  readonly planned: number;
  readonly actual: number;
}

export function spendingSeries(data: ExecutionSnapshot): readonly ExecutionPoint[] {
  return data.budgetExecution.map(row => {
    const totals = spendingExecutionTotals(row);
    return { year: row.year, planned: totals.definitive, actual: totals.paidCompetence };
  });
}

export function revenueSeries(data: ExecutionSnapshot): readonly ExecutionPoint[] {
  return data.revenueCollection.map(row => {
    const totals = revenueCollectionTotals(row);
    return { year: row.year, planned: totals.definitive, actual: totals.collected };
  });
}

// Pagato su 100 euro autorizzati: calcolo del portale. null se l'autorizzato non è positivo (una quota
// su una base nulla o negativa non vuol dire niente).
export function paidShare(point: Pick<ExecutionPoint, "planned" | "actual">): number | null {
  return point.planned > 0 ? (point.actual / point.planned) * 100 : null;
}

// Una voce di spesa in un anno.
export interface ItemRow {
  readonly code: string;
  // Il nome ufficiale del rendiconto, in maiuscolo come lo pubblica BDAP.
  readonly official: string;
  readonly planned: number;
  readonly actual: number;
  // Impegni degli anni prima pagati in quest'anno: fuori dal confronto, detti nei dettagli.
  readonly residualsPaid: number;
}

// Le voci della scheda: decise sull'ultimo anno e tenute uguali in tutti gli anni, così una voce non
// sparisce quando il lettore sceglie un anno in cui era più piccola.
export function itemCodes(data: ExecutionSnapshot): readonly string[] {
  const latest = data.budgetExecution.at(-1);
  if (latest === undefined) return [];
  return latest.categories
    .filter(item => item.code !== LOAN_REPAYMENT && item.definitive > 0)
    .sort((a, b) => b.definitive - a.definitive)
    .slice(0, ITEM_COUNT)
    .map(item => item.code);
}

function rowOf(row: BudgetExecutionYear, code: string): ItemRow | null {
  const item = row.categories.find(category => category.code === code);
  if (item === undefined || !(item.definitive > 0)) return null;
  return { code, official: item.label, planned: item.definitive, actual: item.paidCompetence, residualsPaid: item.paidResiduals };
}

// Le voci di un anno, dalla più pagata alla meno pagata (pagato su autorizzato). Una voce che
// quell'anno non c'è, o non ha nulla di autorizzato, resta fuori.
export function itemRows(data: ExecutionSnapshot, year: number): readonly ItemRow[] {
  const row = data.budgetExecution.find(item => item.year === year);
  if (row === undefined) return [];
  return itemCodes(data)
    .map(code => rowOf(row, code))
    .filter((item): item is ItemRow => item !== null)
    .sort((a, b) => b.actual / b.planned - a.actual / a.planned);
}

// Tutte le voci dell'anno, per la tabella dei dettagli: anche quelle sotto la soglia, senza il rimborso dei
// prestiti, dalla più grande alla più piccola per autorizzato.
export function allItemRows(data: ExecutionSnapshot, year: number): readonly ItemRow[] {
  const row = data.budgetExecution.find(item => item.year === year);
  if (row === undefined) return [];
  return row.categories
    .filter(item => item.code !== LOAN_REPAYMENT)
    .map(item => rowOf(row, item.code))
    .filter((item): item is ItemRow => item !== null)
    .sort((a, b) => b.planned - a.planned);
}

// La voce che risponde alla scheda: la meno pagata dell'anno fra quelle della scheda.
export function laggingItem(rows: readonly ItemRow[]): ItemRow | null {
  return rows.at(-1) ?? null;
}

// Un anno della serie di una voce: null dove quell'anno la voce non ha niente di autorizzato.
export interface ItemSeriesPoint {
  readonly year: number;
  readonly planned: number | null;
  readonly actual: number | null;
}

// La serie di una voce, per la linea sotto le barre: tutti gli anni del rendiconto. Un anno senza la voce
// resta un buco nella linea e una riga «n.d.» nella tabella, non un tratto che unisce gli anni vicini.
export function itemSeries(data: ExecutionSnapshot, code: string): readonly ItemSeriesPoint[] {
  return data.budgetExecution.map(row => {
    const item = rowOf(row, code);
    return { year: row.year, planned: item?.planned ?? null, actual: item?.actual ?? null };
  });
}

// Il nome che il lettore legge: quello riscritto, o il nome ufficiale ripulito per un codice nuovo.
export function itemName(t: Translate, item: Pick<ItemRow, "code" | "official">): string {
  return spendingItemName(t, item.code) ?? tidyLabel(item.official);
}

// «843,9 mld € pagati su 941,6»: l'unità una volta sola quando le due cifre sono tutte e due in miliardi,
// altrimenti con la sua unità ciascuna.
function inBillions(value: number): boolean {
  return Math.abs(value) >= 1_000_000_000;
}

function outOf(t: Translate, formatters: MoneyFormatters, value: number): string {
  return inBillions(value) ? formatters.decimal.format(value / 1_000_000_000) : compactMoney(t, formatters, value);
}

export function paidFigureValue(t: Translate, formatters: MoneyFormatters, point: Pick<ExecutionPoint, "planned" | "actual">): string {
  const of = inBillions(point.actual) ? outOf(t, formatters, point.planned) : compactMoney(t, formatters, point.planned);
  return t`${compactMoney(t, formatters, point.actual)} pagati su ${of}`;
}

function collectedFigureValue(t: Translate, formatters: MoneyFormatters, point: ExecutionPoint): string {
  const of = inBillions(point.actual) ? outOf(t, formatters, point.planned) : compactMoney(t, formatters, point.planned);
  return t`${compactMoney(t, formatters, point.actual)} riscossi su ${of}`;
}

// La risposta della prima scheda, per un anno.
export function spendingFigure(t: Translate, formatters: MoneyFormatters, point: ExecutionPoint): CardFigure {
  return { label: t`Spese finali, ${point.year}`, value: paidFigureValue(t, formatters, point), note: "" };
}

// La risposta della seconda scheda: la voce scelta (o la meno pagata) in un anno.
export function itemFigure(t: Translate, formatters: MoneyFormatters, year: number, item: ItemRow): CardFigure {
  return { label: t`${itemName(t, item)}, ${year}`, value: paidFigureValue(t, formatters, item), note: "" };
}

// La risposta della terza scheda, per un anno.
export function revenueFigure(t: Translate, formatters: MoneyFormatters, point: ExecutionPoint): CardFigure {
  return { label: t`Entrate finali, ${point.year}`, value: collectedFigureValue(t, formatters, point), note: "" };
}

// Le risposte alla prima resa (l'ultimo anno), quelle che scripts/build-leads.ts scrive nell'HTML.
export function latestSpendingFigure(t: Translate, formatters: MoneyFormatters, data: ExecutionSnapshot): CardFigure | null {
  const point = spendingSeries(data).at(-1);
  return point === undefined ? null : spendingFigure(t, formatters, point);
}

export function latestItemFigure(t: Translate, formatters: MoneyFormatters, data: ExecutionSnapshot): CardFigure | null {
  const year = data.budgetExecution.at(-1)?.year;
  if (year === undefined) return null;
  const item = laggingItem(itemRows(data, year));
  return item === null ? null : itemFigure(t, formatters, year, item);
}

export function latestRevenueFigure(t: Translate, formatters: MoneyFormatters, data: ExecutionSnapshot): CardFigure | null {
  const year = data.budgetExecution.at(-1)?.year;
  const series = revenueSeries(data);
  const point = series.find(item => item.year === year) ?? series.at(-1);
  return point === undefined ? null : revenueFigure(t, formatters, point);
}

// La frase d'apertura: quanto lo Stato ha pagato nell'anno delle spese che aveva autorizzato, sulle spese
// finali dell'ultimo anno, al decimo di miliardo. Solo le due cifre della fonte, nessuna differenza.
export function executionLead(t: Translate, formatters: MoneyFormatters, data: ExecutionSnapshot): string | null {
  const row = data.budgetExecution.at(-1);
  if (row === undefined) return null;
  const figures = executionAnswerFigures(spendingExecutionTotals(row));
  return t`Nel ${row.year} lo Stato ha pagato ${compactMoney(t, formatters, figures.paid)} dei ${compactMoney(t, formatters, figures.authorised)} di spese che aveva autorizzato.`;
}

// L'anno con le variazioni più grandi alla legge di bilancio (il 2020, con i decreti dell'emergenza):
// lo dice il metodo della prima scheda, perché lì la linea dell'autorizzato sale di colpo. Solo se le
// variazioni sono almeno un decimo della legge di bilancio: sotto, la linea non sale «di colpo» e la frase
// direbbe più dei dati.
const SHARP_VARIATION = 0.1;

export function largestVariation(data: ExecutionSnapshot): { readonly year: number; readonly amount: number } | null {
  let best: { year: number; amount: number; initial: number } | null = null;
  for (const row of data.budgetExecution) {
    const totals = spendingExecutionTotals(row);
    if (best === null || totals.variations > best.amount) best = { year: row.year, amount: totals.variations, initial: totals.initial };
  }
  return best !== null && best.initial > 0 && best.amount >= best.initial * SHARP_VARIATION ? { year: best.year, amount: best.amount } : null;
}
