// Le somme dei capitoli del rendiconto, scritte una volta sola: le usano la scena «Voce per voce»
// (app/analyses.ts), le schede della stessa pagina (app/execution.ts), la frase-risposta di
// /previsto-e-speso scritta nell'HTML (leads.ts, scripts/build-leads.ts) e l'esempio di accertato,
// riscosso e versato del vocabolario. Stanno in una foglia senza DOM perché quella frase la calcola
// anche Node e vocabolario.ts deve restare importabile dai test: devono essere le stesse somme del
// browser, non una seconda somma che prima o poi diverge.

import type { BudgetExecutionYear, RevenueCollectionYear } from "./types.ts";

// Spese finali ed entrate finali dai capitoli: il rendiconto per capitolo include anche
// il rimborso dei prestiti (categoria 61) e i nuovi prestiti (titolo IV), che nel resto
// del sito restano fuori dai totali "finali". Qui si sommano le voci senza quelle due.
const EXCLUDED_SPENDING_CODE = "61";
const EXCLUDED_REVENUE_CODE = "4";

export interface SpendingExecutionTotals {
  initial: number;
  variations: number;
  definitive: number;
  paidCompetence: number;
  paidResiduals: number;
}

export interface RevenueCollectionTotals {
  initial: number;
  variations: number;
  definitive: number;
  assessed: number;
  paidToTreasury: number;
  awaitingTransfer: number;
  awaitingCollection: number;
  collected: number;
}

// Le tre cifre della frase-risposta di /previsto-e-speso, al decimo di miliardo come le stampa
// formatBillions. La differenza si fa sulle cifre già arrotondate, così la sottrazione che il
// lettore fa a mente torna: 941,6 − 843,9 = 97,7, mentre sui valori pieni veniva 97,6.
export interface ExecutionAnswerFigures {
  readonly authorised: number;
  readonly paid: number;
  readonly unspent: number;
}

export function executionAnswerFigures(totals: SpendingExecutionTotals): ExecutionAnswerFigures {
  const tenth = 100_000_000;
  const authorised = Math.round(totals.definitive / tenth);
  const paid = Math.round(totals.paidCompetence / tenth);
  return { authorised: authorised * tenth, paid: paid * tenth, unspent: (authorised - paid) * tenth };
}

// Un importo come lo stampa formatCompactMoney: al decimo di miliardo, al decimo di milione o
// all'euro. Le differenze fra cifre stampate nella stessa scheda si fanno su questi valori, così
// «rimasto sulla carta» nel pannello «Voce per voce» dice 97,7 come la frase in cima alla pagina.
export function asShownCompact(value: number): number {
  const size = Math.abs(value);
  const step = size >= 1_000_000_000 ? 100_000_000 : size >= 1_000_000 ? 100_000 : 1;
  return Math.round(value / step) * step;
}

export function spendingExecutionTotals(row: BudgetExecutionYear): SpendingExecutionTotals {
  const totals: SpendingExecutionTotals = { initial: 0, variations: 0, definitive: 0, paidCompetence: 0, paidResiduals: 0 };
  for (const item of row.categories) {
    if (item.code === EXCLUDED_SPENDING_CODE) continue;
    totals.initial += item.initial;
    totals.variations += item.variations;
    totals.definitive += item.definitive;
    totals.paidCompetence += item.paidCompetence;
    totals.paidResiduals += item.paidResiduals;
  }
  return totals;
}

export function revenueCollectionTotals(row: RevenueCollectionYear): RevenueCollectionTotals {
  const totals: RevenueCollectionTotals = {
    initial: 0,
    variations: 0,
    definitive: 0,
    assessed: 0,
    paidToTreasury: 0,
    awaitingTransfer: 0,
    awaitingCollection: 0,
    collected: 0
  };
  for (const item of row.categories) {
    if (item.code === EXCLUDED_REVENUE_CODE) continue;
    totals.initial += item.initial;
    totals.variations += item.variations;
    totals.definitive += item.definitive;
    totals.assessed += item.assessed;
    totals.paidToTreasury += item.paidToTreasury;
    totals.awaitingTransfer += item.awaitingTransfer;
    totals.awaitingCollection += item.awaitingCollection;
    totals.collected += item.collected;
  }
  return totals;
}
