import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { distributionFigures, incomeFigures, incomeWidths } from "../src/site/income-model.ts";
import { GRID_COLUMNS, gridRuns } from "../src/site/people-rows.ts";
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
  // The drawing is one grid of 100 figures: each band gets its published counts out of 100 of the
  // official total, apportioned by largest remainder so the grid holds exactly 100, and the suppressed
  // residual is a sixth, empty run: never spread over the bands, never rescaled away.
  const counts = must(incomeFigures(figures), "income figures");
  assert.equal(counts.length, figures.rows.length + 1, "five bands plus the empty run of the suppressed cells");
  assert.equal(
    counts.reduce((sum, value) => sum + value, 0),
    100
  );
  for (const [index, row] of figures.rows.entries())
    assert.ok(Math.abs((counts[index] ?? 0) - (row.known / raw.total) * 100) < 1, "published counts on the full taxpayer total, within one figure");
  assert.ok(Math.abs((counts.at(-1) ?? 0) - (figures.unallocated / raw.total) * 100) < 1, "the residual keeps its own share");
  const widths = must(incomeWidths(raw), "income widths");
  must(gridRuns(counts), "grid rows").forEach((row, line) => {
    row.forEach((cells, group) => {
      assert.equal(widths[`inc-grid-${String(line + 1)}-${String(group + 1)}`], `${String((cells * 100) / GRID_COLUMNS)}%`);
    });
  });
  for (const page of ["../public/redditi.html", "../public/en/redditi.html"]) {
    const html = await readFile(new URL(page, import.meta.url), "utf8");
    for (let line = 1; line <= 5; line += 1)
      assert.match(html, new RegExp(`class="crowd-run is-empty" data-lead-width="inc-grid-${String(line)}-6"`), `${page}: the residual run is drawn empty`);
  }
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
