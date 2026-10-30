import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { distributionFigures, incomeWidths } from "../src/site/income-model.ts";
import { isIncomeSnapshot } from "../src/site/types.ts";
import { must } from "../src/site/errors.ts";

void test("income composition uses published cells and counts the suppressed residual once", async () => {
  const raw: unknown = JSON.parse(await readFile(new URL("../public/data/income.json", import.meta.url), "utf8"));
  assert.ok(isIncomeSnapshot(raw));
  const figures = must(distributionFigures(raw), "income composition");
  for (const row of figures.rows) {
    const published: number = raw.groups.reduce((sum, group) => sum + row.classes.reduce((part, index) => part + (group.counts[index] ?? 0), 0), 0);
    assert.equal(row.known, published, "only published cells are assigned to a band");
    assert.ok(row.known <= row.count[0], "deducible bounds are retained separately from published counts");
  }
  const published: number = raw.groups.reduce((sum, group) => sum + group.counts.reduce<number>((part, value) => part + (value ?? 0), 0), 0);
  assert.equal(figures.unallocated, raw.total - published);
  assert.equal(figures.rows.reduce((sum, row) => sum + row.known, 0) + figures.unallocated, raw.total);
  assert.equal(figures.unallocated, 957, "all suppressed cells are included, even where bounds locate some of them");
  const widths = must(incomeWidths(raw), "income widths");
  assert.equal(widths["inc-total"], "100%");
  let right = 100;
  for (const key of [...figures.rows.map((_, index) => `inc-band-${String(index + 1)}`), "inc-unallocated"]) {
    const width = parseFloat(must(widths[key], "part width"));
    const offset = parseFloat(must(widths[`${key}-gap`], "part offset"));
    assert.ok(Math.abs(width + offset - right) < 0.11);
    right = offset;
  }
  assert.equal(right, 0);
  assert.equal(widths["inc-unallocated"], "0%", "a tiny residual is named, never given an inflated minimum bar");
});

void test("income composition with no suppressed cells has a zero residual", async () => {
  const raw: unknown = JSON.parse(await readFile(new URL("../public/data/income.json", import.meta.url), "utf8"));
  assert.ok(isIncomeSnapshot(raw));
  const groups = raw.groups.map(group => ({
    ...group,
    counts: group.counts.map(value => value ?? 0),
    total: group.counts.reduce<number>((sum, value) => sum + (value ?? 0), 0)
  }));
  const complete = { ...raw, groups, total: groups.reduce((sum, group) => sum + group.total, 0) };
  assert.equal(must(distributionFigures(complete), "complete composition").unallocated, 0);
  assert.equal(distributionFigures({ ...complete, total: 1 }), null, "inconsistent totals do not produce a negative residual");
});
