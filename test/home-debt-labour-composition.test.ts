import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { homeWidths, homeTexts, homeMissions, homeTaxes } from "../src/site/home-model.ts";
import { debtHolders, debtInstruments, debtMaturity, type DebtHolders, type DebtSplit } from "../src/site/debt-model.ts";
import { labourHeights } from "../src/site/labour-model.ts";
import { isStateAccountSnapshot, isDebtSnapshot, isComeVaSnapshot, type DebtSnapshot } from "../src/site/types.ts";
import { moneyFormatters, translator } from "../src/site/leads.ts";
import { must } from "../src/site/errors.ts";

const t = translator({});
const formatters = moneyFormatters("it-IT");

function closes(rows: readonly { readonly width: number; readonly offset: number }[]): void {
  let right = 100;
  for (const row of rows) {
    assert.ok(Math.abs(row.offset + row.width - right) < 0.11, "each part ends where the previous one starts");
    assert.ok(row.offset >= 0 && row.width >= 0);
    right = row.offset;
  }
  assert.equal(right, 0, "parts exhaust the total");
}

void test("home compositions include all residuals and preserve surplus coverage", async () => {
  const raw: unknown = JSON.parse(await readFile(new URL("../public/data/state-account.json", import.meta.url), "utf8"));
  assert.ok(isStateAccountSnapshot(raw));
  const row = must(raw.series.at(-1), "latest account");
  for (const [breakdown, expected] of [
    [homeMissions(t, formatters, row), row.actual.finalSpending],
    [homeTaxes(t, formatters, row), row.actual.finalRevenue]
  ] as const) {
    const item = must(breakdown, "complete breakdown");
    closes([...item.rows, ...item.remainders]);
    assert.equal(item.total, expected);
  }
  const widths = must(homeWidths(t, formatters, raw), "home widths");
  assert.equal(widths["home-mission-total"], "100%");
  assert.equal(widths["home-tax-total"], "100%");
  const surplus = {
    ...raw,
    series: [...raw.series.slice(0, -1), { ...row, actual: { ...row.actual, finalRevenue: row.actual.finalSpending + 100_000_000_000 } }]
  };
  const surplusWidths = must(homeWidths(t, formatters, surplus), "surplus widths");
  assert.equal(surplusWidths["home-coverage-total"], "100%");
  assert.ok(parseFloat(must(surplusWidths["home-coverage-balance"], "balance")) > 0);
  assert.equal(must(homeTexts(t, formatters, surplus), "surplus texts")["home-coverage-balance-name"], "Entrate oltre le spese autorizzate");
  const missing = { ...row, deepDetailsUnavailable: { currentSpending: { missing: "missing-source-values" as const } } };
  assert.equal(homeMissions(t, formatters, missing), null, "missing mission detail is not filled with a fabricated remainder");
});

void test("debt parts use their own composition, independent of the historical stock release", async () => {
  const raw: unknown = JSON.parse(await readFile(new URL("../public/data/debt.json", import.meta.url), "utf8"));
  assert.ok(isDebtSnapshot(raw));
  for (const model of [debtHolders, debtInstruments, debtMaturity]) {
    const result: DebtHolders | DebtSplit = must<DebtHolders | DebtSplit>(model(t, formatters, raw), "debt composition");
    closes(result.bars);
    assert.ok(result.total > 0);
    const changed: DebtSnapshot = { ...raw, stock: raw.stock.map(row => ({ ...row, euro: row.euro * 2 })) };
    assert.equal(must<DebtHolders | DebtSplit>(model(t, formatters, changed), "different stock vintage").total, result.total);
  }
});

void test("labour composition: three stacked disjoint tiles that exhaust the 100 people", async () => {
  const raw: unknown = JSON.parse(await readFile(new URL("../public/data/come-va.json", import.meta.url), "utf8"));
  assert.ok(isComeVaSnapshot(raw));
  // I tre tasselli stanno uno sotto l'altro nella stessa colonna: le altezze, quote su 100, la riempiono
  // entro l'arrotondamento al decimale, senza sovrapporsi.
  const heights = must(labourHeights(raw), "labour heights");
  const parts = ["employed", "inactive", "looking"].map(key => parseFloat(must(heights[`labour-tile-${key}`], "height")));
  assert.ok(parts.every(part => part >= 0));
  assert.ok(Math.abs(parts.reduce((sum, part) => sum + part, 0) - 100) < 0.11, "parts exhaust the total");
});
