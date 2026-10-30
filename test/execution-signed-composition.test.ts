import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { halfWidths, symmetricLimit } from "../src/site/answer-bars.ts";
import { executionWidths, revenueFigures } from "../src/site/execution-model.ts";
import { isExecutionSnapshot } from "../src/site/types.ts";
import { must } from "../src/site/errors.ts";

void test("independent revenue differences share zero and retain their direction even when their sum is zero", () => {
  for (const values of [
    [4, -10, 3],
    [-20, -7, 1],
    [5, -5],
    [0, 0],
    [-3, 8, -1]
  ]) {
    const limit = symmetricLimit(values);
    for (const value of values) {
      const widths = halfWidths(value, limit);
      assert.equal(value < 0 ? widths.positive : widths.negative, 0);
      assert.ok(Math.abs(widths.negative + widths.positive - (Math.abs(value) / limit) * 100) <= 0.051);
      assert.ok(widths.negative <= 100 && widths.positive <= 100);
    }
  }
});

void test("revenue comparison uses the same amount scale and independent signed category differences", async () => {
  const raw: unknown = JSON.parse(await readFile(new URL("../public/data/execution.json", import.meta.url), "utf8"));
  assert.ok(isExecutionSnapshot(raw));
  const figures = must(revenueFigures(raw), "revenue");
  assert.ok(Math.abs(figures.titles.reduce((sum, row) => sum + row.gap, 0) - (figures.collected - figures.definitive)) < 0.01);
  const widths = must(executionWidths(raw), "widths");
  const forecast = parseFloat(must(widths["exec-rev-forecast"], "forecast"));
  const collected = parseFloat(must(widths["exec-rev-collected"], "collected"));
  assert.ok(Math.abs(collected / forecast - figures.collected / figures.definitive) < 0.002);
  const limit = symmetricLimit(figures.titles.map(row => row.gap / 1e9));
  for (const [index, row] of figures.titles.entries()) {
    const negative = parseFloat(must(widths[`exec-rev-${String(index + 1)}-negative`], "negative"));
    const positive = parseFloat(must(widths[`exec-rev-${String(index + 1)}-positive`], "positive"));
    assert.equal(row.gap < 0 ? positive : negative, 0);
    assert.ok(Math.abs(positive + negative - (Math.abs(row.gap / 1e9) / limit) * 100) <= 0.051);
  }
});
