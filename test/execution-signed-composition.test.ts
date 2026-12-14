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
// dei tre titoli: la quarta domanda è una barra di 100 (prima i 100 quadratini) e i titoli stanno nella tabella. Restano
// i due vincoli sui dati: gli scarti dei titoli tornano allo scarto del totale, e la parte piena della
// barra è la quota riscossa con un decimale, con il tratteggio che la porta a 100.
void test("revenue titles reconcile to the total difference and the filled part of the bar is the collected share", async () => {
  const raw: unknown = JSON.parse(await readFile(new URL("../public/data/execution.json", import.meta.url), "utf8"));
  assert.ok(isExecutionSnapshot(raw));
  const figures = must(revenueFigures(raw), "revenue");
  assert.ok(Math.abs(figures.titles.reduce((sum, row) => sum + row.gap, 0) - (figures.collected - figures.definitive)) < 0.01);
  const share = must(figures.share, "share");
  assert.ok(Math.abs(share - (figures.collected / figures.definitive) * 100) < 1e-9);
  const widths = must(executionWidths(raw), "widths");
  const fill = parseFloat(must(widths["exec-rev-fill"], "fill"));
  const rest = parseFloat(must(widths["exec-rev-rest"], "rest"));
  assert.equal(fill, Math.min(100, Math.round(share * 10) / 10));
  assert.ok(Math.abs(fill + rest - 100) < 1e-9, "the filled and the hatched part make the whole bar");
});
