import assert from "node:assert/strict";
import test from "node:test";
import { commonComparisonEnd } from "../src/site/come-va.ts";

void test("country comparisons use a shared observed end and preserve missing data", () => {
  const span = { base: 0, end: 3, truncated: false };
  assert.equal(
    commonComparisonEnd(span, [
      [100, 101, 102, 103],
      [100, 102, 104, null]
    ]),
    2
  );
  assert.equal(
    commonComparisonEnd(span, [
      [100, null, 102, 103],
      [100, 102, null, null]
    ]),
    null
  );
  assert.equal(
    commonComparisonEnd(span, [
      [100, 101, 102, 103],
      [null, 102, 104, 105]
    ]),
    null
  );
  assert.equal(
    commonComparisonEnd(span, [
      [100, null, null, null],
      [100, null, null, null]
    ]),
    null
  );
});
