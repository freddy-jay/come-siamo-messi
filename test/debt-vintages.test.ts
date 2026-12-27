import assert from "node:assert/strict";
import test from "node:test";
import { buildSnapshot, parseMonthlyDebt, type DebtSeriesByMeasure } from "../scripts/sync-debt.ts";
import { debtHolders, debtInstruments, debtMaturity } from "../src/site/debt-model.ts";
import { moneyFormatters, translator } from "../src/site/leads.ts";
import { EN } from "../src/site/i18n/en.ts";
import { must } from "../src/site/errors.ts";
import { monthlyDebtBody } from "./fixtures/monthly-debt.ts";

const MONTHLY = parseMonthlyDebt(monthlyDebtBody());

function differentReleases(): DebtSeriesByMeasure {
  const values: Readonly<Record<string, number>> = {
    stockEuro: 1200,
    stockGdpShare: 130,
    compositionTotal: 1000,
    instrumentSecurities: 700,
    instrumentLoans: 200,
    instrumentCurrencyDeposits: 100,
    holderCentralBank: 100,
    holderOtherBanks: 100,
    holderOtherFinancial: 100,
    holderHouseholdsOther: 100,
    holderNonFinancialCorp: 100,
    holderRestOfWorld: 500,
    maturityUpTo1: 100,
    maturity1to5: 200,
    maturity5to10: 200,
    maturity10to30: 300,
    maturityOver30: 200,
    interestPaid: 10
  };
  return Object.fromEntries(Object.entries(values).map(([id, value]) => [id, [{ year: 2025, value, flag: null }]]));
}

void test("EDP aggiornato e composizione precedente conservano ciascuno il proprio totale ufficiale", () => {
  const snapshot = buildSnapshot(differentReleases(), MONTHLY);
  assert.equal(snapshot.stock[0]?.euro, 1_200_000_000);
  assert.ok(Object.hasOwn(snapshot, "compositionTotals"), "totale ufficiale della composizione presente");
  assert.equal(snapshot.compositionTotals[0]?.euro, 1_000_000_000);
  assert.equal(snapshot.instruments[0]?.securities, 700_000_000);
  assert.ok(snapshot.source.datasets.some(dataset => dataset.id === "compositionTotal" && dataset.code === "gov_10dd_ggd"));
});

void test("una componente incoerente con il totale della propria pubblicazione ferma il sync", () => {
  for (const id of ["instrumentSecurities", "holderRestOfWorld", "maturityOver30"]) {
    assert.throws(() => buildSnapshot({ ...differentReleases(), [id]: [{ year: 2025, value: 0, flag: null }] }, MONTHLY), /non riconcilia.*2025/);
  }
  assert.throws(() => buildSnapshot({ ...differentReleases(), compositionTotal: [] }, MONTHLY), /totale.*composizione/);
});

void test("la pagina spiega la differenza fra pubblicazioni senza cambiare le quote delle componenti", () => {
  const snapshot = buildSnapshot(differentReleases(), MONTHLY);
  for (const [t, locale, caveat] of [
    [translator({}), "it-IT", /pubblicazione Eurostat distinta/],
    [translator(EN), "en-GB", /separate Eurostat publication/]
  ] as const) {
    const formatters = moneyFormatters(locale);
    for (const model of [debtHolders, debtInstruments, debtMaturity]) {
      assert.match(must(model(t, formatters, snapshot), "composizione").caption, caveat);
    }
    const instruments = must(debtInstruments(t, formatters, snapshot), "strumenti");
    assert.match(must(instruments.bars[0], "titoli").value, /70[,.]0%/);
    const holders = must(debtHolders(t, formatters, snapshot), "detentori");
    assert.match(holders.value, /50[,.]0/);
    assert.equal(holders.topShare, locale === "it-IT" ? "50,0%" : "50.0%");
    const sameRelease = { ...snapshot, stock: [{ year: 2025, euro: 1_000_000_000, gdpShare: 130 }] };
    assert.doesNotMatch(must(debtHolders(t, formatters, sameRelease), "stesso totale").caption, caveat);
  }
});
