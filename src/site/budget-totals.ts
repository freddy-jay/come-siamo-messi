// Le somme dei capitoli del rendiconto, scritte una volta sola: le usano la scena
// "Previsto e speso" (app/analyses.ts), le tessere della stessa pagina (app/execution.ts) e
// l'esempio di accertato, riscosso e versato del vocabolario. Stanno in una foglia senza DOM
// perché vocabolario.ts deve restare importabile dai test in Node, e i numeri dell'esempio
// devono essere gli stessi di /previsto-e-speso, non una seconda somma che prima o poi diverge.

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
