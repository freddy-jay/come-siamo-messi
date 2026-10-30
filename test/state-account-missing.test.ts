import assert from "node:assert/strict";
import test from "node:test";
import { buildSnapshot, normalizeDeepBreakdownRows } from "../scripts/sync-state-account.ts";
import type { NormalizedAccountRow } from "../scripts/sync-state-account.ts";
import { must } from "../src/site/errors.ts";

function accountRow(year: number): NormalizedAccountRow {
  return {
    year,
    publicSaving: 50,
    netBalance: 0,
    netBorrowing: 0,
    marketBorrowing: 0,
    primaryBalance: 10,
    currentSpending: 100,
    interestSpending: 10,
    capitalSpending: 50,
    financialAssetPurchases: 0,
    loanRepayments: 0,
    totalSpending: 150,
    finalSpending: 150,
    finalSpendingNetFinancialAssets: 150,
    taxRevenue: 100,
    nonTaxRevenue: 50,
    assetSaleRevenue: 0,
    creditCollections: 0,
    borrowingRevenue: 0,
    finalRevenue: 150,
    finalRevenueNetCreditCollections: 150,
    currentRevenue: 150
  };
}

void test("una CP assente rende indisponibile l'intero dettaglio padre senza usare la CS né rettificare", () => {
  // Come la riga BDAP 2015 missione018/programma014/macro4: CP vuota con CS presente.
  // Una seconda riga della stessa missione prova che un importo noto non nasconde il vuoto.
  const spendingDeepRows = normalizeDeepBreakdownRows(
    `Esercizio Finanziario;Codice Macroaggregato;Codice Missione;Missione;Previsioni Definitive CP;Previsioni Definitive CS
2015;1;018;Ambiente;;150000000.00
2015;1;018;Ambiente;80;90
2015;1;025;Previdenza;20;20
2015;3;018;Ambiente;0;20
2015;3;025;Previdenza;50;50
2016;1;025;Previdenza;100;100
2016;3;025;Previdenza;50;50
`,
    "spending"
  );
  const source = {
    code: "fixture",
    title: "Fixture ufficiale",
    updated: "2026-10-29",
    apiUrl: "https://rgs.mef.gov.it/api",
    resourceUrl: "https://rgs.mef.gov.it/data.csv"
  };
  const years = [2015, 2016];
  const snapshot = buildSnapshot({
    actualRows: years.map(accountRow),
    budgetRows: years.map(accountRow),
    spendingRows: years.flatMap(year => [
      { year, titleCode: "1", code: "1", label: "Corrente", value: 100 },
      { year, titleCode: "2", code: "3", label: "Capitale", value: 50 }
    ]),
    revenueRows: years.flatMap(year => [
      { year, titleCode: "1", code: "1", label: "Tributi", value: 100 },
      { year, titleCode: "2", code: "2", label: "Altre entrate", value: 50 }
    ]),
    spendingDeepRows,
    revenueDeepRows: [],
    actualSource: source,
    budgetSource: source,
    spendingSource: source,
    revenueSource: source,
    spendingDeepSource: source,
    revenueDeepSource: source
  });
  const incomplete = must(snapshot.series[0], "2015");
  assert.equal(incomplete.actual.currentSpending, 100);
  assert.equal(incomplete.details.currentSpending[0]?.value, 100);
  assert.equal(incomplete.deepDetails.currentSpending["1"], undefined);
  assert.equal(incomplete.deepDetailsUnavailable?.currentSpending?.["1"], "missing-source-values");
  assert.deepEqual(incomplete.deepDetails.capitalSpending["3"], [{ code: "025", label: "Previdenza", value: 50 }]);
  assert.equal(
    must(
      spendingDeepRows.find(row => row.year === 2015 && row.parentCode === "3" && row.code === "018"),
      "zero pubblicato"
    ).value,
    0
  );
  const complete = must(snapshot.series[1], "2016");
  assert.deepEqual(complete.deepDetails.currentSpending["1"], [{ code: "025", label: "Previdenza", value: 100 }]);
  assert.equal(complete.deepDetailsUnavailable, undefined);
});

void test("un importo di secondo livello malformato o una riga troncata resta un errore", () => {
  const header = "Esercizio Finanziario;Codice Macroaggregato;Codice Missione;Missione;Previsioni Definitive CP";
  for (const row of ["2015;1;018;Ambiente;non-numerico", "2015;1;018;Ambiente"]) {
    assert.throws(() => normalizeDeepBreakdownRows(`${header}\n${row}\n`, "spending"), /Valore non numerico/);
  }
});

void test("la normalizzazione IRPEF conserva identità e importi al cambio dei codici ufficiali", () => {
  // Estratto numerico di RND_ENT_CRU_TNTPR_001: codice Tipologia 1 nel 2022, 11 nel 2023.
  const rows = normalizeDeepBreakdownRows(
    `Esercizio Finanziario;Codice Tipologia;Tipologia;Previsioni Definitive CP A1
2022;1;Imposta sul reddito delle persone fisiche;204016740000.00
2022;1;Imposta sul reddito delle persone fisiche;13958788106.00
2023;11;Imposta sul reddito delle persone fisiche;182063890000.00
2023;11;Imposta sul reddito delle persone fisiche;33075880000.00
2023;11;Imposta sul reddito delle persone fisiche;1654595770.00
2023;11;Imposta sul reddito delle persone fisiche;5235835665.00
`,
    "revenue"
  );
  assert.deepEqual(rows, [
    { year: 2022, parentCode: "1", code: "irpef", label: "Imposta sul reddito delle persone fisiche", value: 217975528106 },
    { year: 2023, parentCode: "1", code: "irpef", label: "Imposta sul reddito delle persone fisiche", value: 222030201435 }
  ]);
});
