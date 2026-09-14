import test from "node:test";
import assert from "node:assert/strict";
import { readLessonLocation, lessonHref, barExtent, learningNumber } from "../src/site/learning/model.ts";
import type { CourseCopy } from "../src/site/learning/types.ts";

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

void test("population ratios keep the published decimal and use the reader's locale", () => {
  const copy: CourseCopy = {
    locale: "it-IT",
    t: (strings, ...values) => strings.reduce((text, part, index) => text + (index ? String(values[index - 1]) : "") + part, "")
  };
  assert.equal(learningNumber(57.3, "ratio", copy), "57,3");
  assert.equal(learningNumber(57.3, "ratio", { ...copy, locale: "en-GB" }), "57.3");
  assert.equal(learningNumber(null, "ratio", copy), "Non pubblicato");
});
