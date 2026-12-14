import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { distributionFigures, incomeHeights, incomeWidths } from "../src/site/income-model.ts";
import { PEOPLE_PER_ROW } from "../src/site/people-rows.ts";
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
  // The drawing gives each band as many figures as its published counts out of 100 of the official
  // total, rounded to the unit: nothing is rescaled to hide the suppressed residual, and there is no
  // sixth group for it.
  const heights = must(incomeHeights(raw), "income heights");
  const widths = must(incomeWidths(raw), "income widths");
  assert.equal(Object.keys(heights).length, figures.rows.length, "the unallocated count belongs in the details, not a fake sixth group");
  const people = (index: number): number => {
    const rows = Number(must(/^calc\((\d+) \* var\(--person-row\)\)$/.exec(must(heights[`inc-crowd-${String(index + 1)}`], "full rows"))?.[1], "rows"));
    return rows * PEOPLE_PER_ROW + Math.round((parseFloat(must(widths[`inc-crowd-${String(index + 1)}`], "last row")) / 100) * PEOPLE_PER_ROW);
  };
  for (const [index, row] of figures.rows.entries()) {
    assert.equal(people(index), Math.round((row.known / raw.total) * 100), "published counts on the full taxpayer total, rounded to the unit");
  }
  assert.ok(figures.rows.reduce((sum, _row, index) => sum + people(index), 0) <= 100 + figures.rows.length / 2);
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
