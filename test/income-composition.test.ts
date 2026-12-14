import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { distributionFigures, incomeHeights } from "../src/site/income-model.ts";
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
  // The drawing keeps each band at its share of the official total: nothing is rescaled to hide the
  // suppressed residual, and there is no sixth band for it.
  const heights = must(incomeHeights(raw), "income heights");
  assert.equal(Object.keys(heights).length, figures.rows.length, "the unallocated count belongs in the details, not a fake sixth band");
  for (const [index, row] of figures.rows.entries()) {
    const share = (row.known / raw.total) * 100;
    assert.ok(
      Math.abs(parseFloat(must(heights[`inc-tile-${String(index + 1)}`], "band height")) - share) < 0.06,
      "published counts on the full taxpayer total"
    );
  }
  assert.ok(Object.values(heights).reduce((sum, value) => sum + parseFloat(value), 0) <= 100.05);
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
