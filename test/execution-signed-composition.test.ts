import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { signedCompositionRows } from "../src/site/answer-bars.ts";
import { executionWidths, revenueFigures } from "../src/site/execution-model.ts";
import { isExecutionSnapshot } from "../src/site/types.ts";
import { must } from "../src/site/errors.ts";

void test("signed composition preserves every cumulative boundary and the signed net total", () => {
  for (const values of [
    [4, -10, 3],
    [-20, -7, 1],
    [5, -5],
    [0, 0],
    [-3, 8, -1]
  ]) {
    const composition = must(signedCompositionRows(values), "finite composition");
    const total = values.reduce((sum, value) => sum + value, 0);
    assert.equal(composition.total, total);
    const totalRow = must(composition.rows[0], "total row");
    assert.equal(totalRow.before, 0);
    assert.equal(totalRow.after, total);
    let cumulative = 0;
    values.forEach((value, index) => {
      const row = must(composition.rows[index + 1], "component");
      assert.equal(row.before, cumulative);
      assert.equal(row.change, value, "positive contributions retain their sign");
      cumulative += value;
      assert.equal(row.after, cumulative);
    });
    for (const row of composition.rows) {
      assert.ok(composition.min <= row.before && row.before <= composition.max);
      assert.ok(composition.min <= row.after && row.after <= composition.max);
      assert.ok(row.offset >= 0 && row.width >= 0 && row.offset + row.width <= 100.01);
      const expected = (Math.abs(row.after - row.before) / (composition.max - composition.min)) * 100;
      assert.ok(Math.abs(expected - row.width) <= 0.11, "no fake minimum or clipping");
    }
    assert.ok(Math.abs(composition.zero - ((0 - composition.min) / (composition.max - composition.min)) * 100) <= 0.051);
  }
  assert.equal(signedCompositionRows([1, Number.NaN]), null);
  assert.equal(signedCompositionRows([Infinity]), null);
});

void test("execution revenue waterfall reconciles all final titles and shares one signed scale", async () => {
  const raw: unknown = JSON.parse(await readFile(new URL("../public/data/execution.json", import.meta.url), "utf8"));
  assert.ok(isExecutionSnapshot(raw));
  const figures = must(revenueFigures(raw), "revenue");
  assert.ok(Math.abs(figures.composition.total * 1e9 - (figures.collected - figures.definitive)) < 0.01);
  assert.equal(figures.composition.rows.length, figures.titles.length + 1);
  const widths = must(executionWidths(raw), "widths");
  assert.equal(widths["exec-rev-zero"], `${String(figures.composition.zero)}%`);
  for (const [index, row] of figures.composition.rows.entries()) {
    const key = index === 0 ? "exec-rev-total" : `exec-rev-${String(index)}`;
    assert.equal(widths[key], `${String(row.width)}%`);
    assert.equal(widths[`${key}-gap`], `${String(row.offset)}%`);
  }
});
