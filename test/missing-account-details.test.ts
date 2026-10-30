import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stateMissions, stateTaxes } from "../src/site/budget-items.ts";
import { debtEducationComparison } from "../src/site/debt-model.ts";
import { moneyFormatters, translator } from "../src/site/leads.ts";
import { isStateAccountSnapshot } from "../src/site/types.ts";

void test("un dettaglio incompleto non produce missioni, imposte o un confronto scuola/interessi parziali", () => {
  const payload: unknown = JSON.parse(readFileSync(new URL("../public/data/state-account.json", import.meta.url), "utf8"));
  assert.ok(isStateAccountSnapshot(payload));
  const row = payload.series.at(-1);
  assert.ok(row);
  assert.ok(stateMissions(row).length > 0);
  assert.ok(stateTaxes(row).length > 0);
  const incomplete = {
    ...row,
    deepDetailsUnavailable: {
      currentSpending: { "1": "missing-source-values" as const },
      taxRevenue: { "1": "missing-source-values" as const }
    }
  };
  assert.deepEqual(stateMissions(incomplete), []);
  const completeTaxGroups = {
    ...row,
    deepDetails: { ...row.deepDetails, taxRevenue: Object.fromEntries(Object.entries(row.deepDetails.taxRevenue).filter(([code]) => code !== "1")) }
  };
  assert.deepEqual(stateTaxes(incomplete), stateTaxes(completeTaxGroups));
  assert.ok(stateTaxes(incomplete).length > 0, "le imposte di padri completi restano disponibili");
  const t = translator({});
  const formatters = moneyFormatters("it-IT");
  assert.equal(debtEducationComparison(t, formatters, { ...payload, series: [incomplete] }), null);
  const complete = { ...row, year: row.year - 1 };
  assert.equal(debtEducationComparison(t, formatters, { ...payload, series: [complete, incomplete] })?.year, complete.year);
});
