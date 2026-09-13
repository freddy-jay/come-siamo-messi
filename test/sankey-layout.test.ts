import assert from "node:assert/strict";
import test from "node:test";
import { sizeSankeyColumns, wrapSankeyLabel } from "../src/site/app/sankey-layout.ts";

void test("wrapped Sankey labels preserve words and long identifiers without truncation", () => {
  const source = "Pensioni: i trasferimenti dello Stato all’INPS";
  const lines = wrapSankeyLabel(source, 12, text => text.length);
  assert.equal(lines.join("").replaceAll(" ", ""), source.replaceAll(" ", ""));
  assert.ok(lines.every(line => line.length <= 12));
  assert.deepEqual(
    wrapSankeyLabel("abcdefghijklmnop", 6, text => text.length),
    ["abcdef", "ghijkl", "mnop"]
  );
});

void test("tiny flows retain enough rendered height for their complete labels", () => {
  for (const value of [0, 1000]) {
    const columns = [[{ value, labelHeight: 30 }], [{ value, labelHeight: 32 }, ...Array.from({ length: 30 }, () => ({ value: 0.001, labelHeight: 80 }))]];
    const gap = 10;
    const sizing = sizeSankeyColumns(columns, 400, gap);
    const weights = columns.map(column => column.map(item => Math.max(item.value, item.labelHeight * sizing.minimumWeightPerPixel)));
    const scales = weights.map(column => (sizing.height - 30 - gap * (column.length - 1)) / column.reduce((sum, weight) => sum + weight, 0));
    const scale = Math.min(...scales);
    for (const column of columns)
      for (const item of column) assert.ok(Math.max(item.value, item.labelHeight * sizing.minimumWeightPerPixel) * scale >= item.labelHeight - 0.001);
  }
});
