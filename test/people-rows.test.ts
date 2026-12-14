import test from "node:test";
import assert from "node:assert/strict";
import { apportion, GRID_COLUMNS, GRID_ROWS, gridOffset, gridRuns, gridWidths } from "../src/site/people-rows.ts";
import { must } from "../src/site/errors.ts";

void test("cento figure divise con i resti più grandi: sempre 100, nessun gruppo lontano più di una figura dal suo valore", () => {
  assert.deepEqual(apportion([63.2, 3.9, 32.9]), [63, 4, 33]);
  // 47,13 + 34,09 + 11,12 + 5,90 + 1,75: le parti intere fanno 98, le due figure in più vanno ai resti più grandi.
  assert.deepEqual(apportion([47.13, 34.09, 11.12, 5.9, 1.75, 0]), [47, 34, 11, 6, 2, 0]);
  // A pari resto la figura va al gruppo che viene prima.
  assert.deepEqual(apportion([50.5, 49.5]), [51, 49]);
  for (const values of [
    [33.4, 33.3, 33.3],
    [99.6, 0.4],
    [10, 20, 30, 40]
  ]) {
    const counts = must(apportion(values), values.join());
    assert.equal(
      counts.reduce((sum, count) => sum + count, 0),
      100
    );
    counts.forEach((count, index) => {
      assert.ok(Math.abs(count - (values[index] ?? 0)) < 1, `${values.join()}: ${String(index)}`);
    });
  }
});

void test("valori che non fanno 100, o negativi, non si disegnano: il disegno non allarga né stringe in silenzio", () => {
  assert.equal(apportion([60, 30]), null);
  assert.equal(apportion([101, -1]), null);
  assert.equal(apportion([Number.NaN, 100]), null);
  assert.equal(apportion([]), null);
});

void test("la griglia si riempie per colonne: ogni gruppo occupa colonne vicine, e la metà è a metà larghezza", () => {
  assert.equal(GRID_COLUMNS * GRID_ROWS, 100);
  const runs = must(gridRuns([47, 34, 11, 6, 2]), "griglia");
  assert.equal(runs.length, GRID_ROWS);
  // Ogni riga ha 20 figure, e ogni gruppo ha in tutto le sue figure.
  for (const row of runs)
    assert.equal(
      row.reduce((sum, cells) => sum + cells, 0),
      GRID_COLUMNS
    );
  [47, 34, 11, 6, 2].forEach((count, group) => {
    assert.equal(
      runs.reduce((sum, row) => sum + (row[group] ?? 0), 0),
      count
    );
  });
  // 47 figure: 9 colonne piene e 2 figure della decima, nelle prime due righe; nessuna oltre la metà.
  assert.deepEqual(
    runs.map(row => row[0]),
    [10, 10, 9, 9, 9]
  );
  assert.equal(gridOffset(47), "47%");
  assert.equal(gridOffset(50), "50%");
  const widths = must(gridWidths("g", [47, 34, 11, 6, 2]), "larghezze");
  assert.equal(widths["g-1-1"], "50%");
  assert.equal(widths["g-3-1"], "45%");
  assert.equal(Object.keys(widths).length, GRID_ROWS * 5);
});

void test("una griglia che non ha 100 figure intere non si disegna", () => {
  assert.equal(gridRuns([50, 49]), null);
  assert.equal(gridRuns([50.5, 49.5]), null);
  assert.equal(gridWidths("g", [101, -1]), null);
});
