import test from "node:test";
import assert from "node:assert/strict";
import { readLessonLocation, lessonHref, barExtent } from "../src/site/learning/model.ts";

void test("lesson navigation preserves data parameters and normalizes invalid steps", () => {
  assert.deepEqual(readLessonLocation("?vista=dati&passo=saldo", ["entrate", "saldo"]), { view: "data", step: 1 });
  assert.deepEqual(readLessonLocation("?vista=unknown&passo=missing", ["entrate", "saldo"]), { view: "lesson", step: 0 });
  assert.equal(lessonHref("/en/conti?anno=2020&vista=dati#andamento", "lesson", "saldo"), "/en/conti?anno=2020&passo=saldo");
  assert.equal(lessonHref("/ricchezza?passo=media", "data"), "/ricchezza?vista=dati");
});

void test("bar extents retain missing values and signs without dividing by zero", () => {
  assert.equal(barExtent(null, [0, null]), null);
  assert.equal(barExtent(0, [0, null]), 0);
  assert.equal(barExtent(-25, [-25, 100]), -25);
  assert.equal(barExtent(100, [-25, 100]), 100);
});
