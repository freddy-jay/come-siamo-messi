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

// Dal 14 dicembre 2026 la pagina non disegna più le barre di previsto e riscosso né le righe con il segno
// dei tre titoli: la quarta domanda è un riquadro di 100 quadratini e i titoli stanno nella tabella. Restano
// i due vincoli sui dati: gli scarti dei titoli tornano allo scarto del totale, e i quadratini pieni sono la
// quota riscossa arrotondata all'unità.
void test("revenue titles reconcile to the total difference and the filled squares are the collected share", async () => {
  const raw: unknown = JSON.parse(await readFile(new URL("../public/data/execution.json", import.meta.url), "utf8"));
  assert.ok(isExecutionSnapshot(raw));
  const figures = must(revenueFigures(raw), "revenue");
  assert.ok(Math.abs(figures.titles.reduce((sum, row) => sum + row.gap, 0) - (figures.collected - figures.definitive)) < 0.01);
  const share = must(figures.share, "share");
  assert.ok(Math.abs(share - (figures.collected / figures.definitive) * 100) < 1e-9);
  const widths = must(executionWidths(raw), "widths");
  // Quattro righe da 25 quadratini: la larghezza piena di una riga è in centesimi della riga.
  const filled = [1, 2, 3, 4].reduce((sum, row) => sum + (parseFloat(must(widths[`exec-rev-row-${String(row)}`], "row")) / 100) * 25, 0);
  assert.equal(Math.round(filled), Math.round(Math.min(100, share)));
});
