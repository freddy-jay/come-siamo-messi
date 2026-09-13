import test from "node:test";
import assert from "node:assert/strict";
import { evaluatePractice } from "../src/site/learning/practice.ts";
import type { PracticeExercise } from "../src/site/learning/practice.ts";
import { createLearningGuide } from "../src/site/learning/guides.ts";
import { COURSE_IDS } from "../src/site/learning/loader.ts";
import type { CourseCopy } from "../src/site/learning/types.ts";

const exercise: Readonly<PracticeExercise> = {
  id: "budget",
  scenario: "100 authorized; 60 paid.",
  assumption: "Teaching example.",
  prompt: "Which amount proves a payment?",
  choices: [
    { id: "authorization", label: "100", feedback: "An authorization is a limit, not a payment." },
    { id: "payment", label: "60", feedback: "The cash observation measures the payment." }
  ],
  supportedChoice: "payment",
  reasoning: "Keep authorization and cash separate."
};

void test("practice explains the chosen misconception and accepts the supported reasoning", () => {
  assert.deepEqual(evaluatePractice(exercise, "authorization"), {
    outcome: "reconsider",
    message: "An authorization is a limit, not a payment."
  });
  assert.deepEqual(evaluatePractice(exercise, "payment"), {
    outcome: "supported",
    message: "The cash observation measures the payment."
  });
});

void test("empty, unknown and other exercise answers cannot produce feedback or a success", () => {
  assert.equal(evaluatePractice(exercise, ""), null);
  assert.equal(evaluatePractice(exercise, "missing"), null);
  assert.equal(evaluatePractice({ ...exercise, choices: [], supportedChoice: "payment" }, "payment"), null);
  assert.equal(evaluatePractice({ ...exercise, choices: [{ id: "other", label: "Other", feedback: "Other case" }] }, "payment"), null);
});

void test("every published course can explain each distinct choice in two independently addressable cases", () => {
  const copy: CourseCopy = {
    locale: "it-IT",
    t: (strings, ...values) => strings.reduce((text, part, index) => text + (index ? String(values[index - 1]) : "") + part, "")
  };
  const identifiers = new Set<string>();
  for (const id of COURSE_IDS) {
    const guide = createLearningGuide(id, copy);
    for (const exercise of [guide.prediction, guide.application]) {
      assert.equal(identifiers.has(exercise.id), false, id + ": exercise target collision");
      identifiers.add(exercise.id);
      assert.ok(exercise.scenario && exercise.assumption && exercise.reasoning);
      assert.equal(new Set(exercise.choices.map(choice => choice.id)).size, exercise.choices.length);
      assert.equal(new Set(exercise.choices.map(choice => choice.feedback)).size, exercise.choices.length);
      const feedback = exercise.choices.map(choice => evaluatePractice(exercise, choice.id));
      assert.equal(feedback.filter(item => item?.outcome === "supported").length, 1, id + ": ambiguous supported reasoning");
      assert.ok(feedback.some(item => item?.outcome === "reconsider"));
      assert.ok(feedback.every(item => item?.message));
    }
  }
});
