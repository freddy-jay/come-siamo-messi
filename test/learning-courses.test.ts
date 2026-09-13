import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { COURSE_IDS, courseIdFromPath, loadCourse } from "../src/site/learning/loader.ts";
import { createIncomeCourse, createWealthCourse } from "../src/site/learning/household-courses.ts";
import { createAccountsCourse, createDebtCourse } from "../src/site/learning/state-courses.ts";
import type { CourseCopy } from "../src/site/learning/types.ts";
import { isDebtSnapshot, isIncomeSnapshot, isStateAccountSnapshot, isWealthSnapshot, type SnapshotGuard } from "../src/site/types.ts";
import { must, SnapshotError } from "../src/site/errors.ts";

const copy: Readonly<CourseCopy> = {
  locale: "it-IT",
  t: (strings, ...values) => strings.reduce((text, part, index) => text + (index ? String(values[index - 1]) : "") + part, "")
};

async function readSnapshot<T>(path: string, guard: SnapshotGuard<T>): Promise<T> {
  const payload: unknown = JSON.parse(await readFile(new URL("../public" + path, import.meta.url), "utf8"));
  if (!guard(payload)) throw new SnapshotError(path, "Unexpected test snapshot");
  return payload;
}

void test("the lesson router covers the whole navigation register and the source catalogue", async () => {
  const nav = await readFile(new URL("../src/site/app/nav.ts", import.meta.url), "utf8");
  const block = must(/export const NAV_LINKS = \[([\s\S]*?)\] as const/.exec(nav)?.[1], "navigation register");
  const paths = [...block.matchAll(/href: "([^"]+)"/g)].map(match => must(match[1], "navigation URL"));
  assert.deepEqual([...COURSE_IDS].sort(), [...paths.map(path => path.slice(1)), "catalogo"].sort());
  for (const path of paths) {
    assert.equal(courseIdFromPath(path), path.slice(1));
    assert.equal(courseIdFromPath("/en" + path + ".html"), path.slice(1));
  }
  assert.equal(courseIdFromPath("/"), null);
  assert.equal(courseIdFromPath("/mockups/percorsi"), null);
});

void test("every published subject has a complete sourced course built from its real snapshot", async () => {
  for (const subject of COURSE_IDS) {
    const course = await loadCourse(subject, copy, readSnapshot);
    assert.equal(course.id, subject);
    assert.ok(course.steps.length >= 3, subject + ": incomplete course");
    assert.equal(new Set(course.steps.map(step => step.id)).size, course.steps.length);
    assert.match(course.source.url, /^https:\/\//);
    assert.ok(course.source.retrievedAt);
    assert.ok(
      course.steps.some(step => step.frames.length > 1),
      subject + ": no interactive comparison"
    );
    for (const step of course.steps) {
      const source = step.source ?? course.source;
      assert.match(source.url, /^https:\/\//);
      assert.ok(source.note && source.retrievedAt);
      if (source.snapshot) assert.match(source.snapshot, /^\/data\/.+\.json$/);
      assert.ok(step.question && step.explanation.length && step.takeaway);
      for (const frame of step.frames) {
        assert.ok(frame.period && frame.answer && frame.note, subject + "/" + step.id);
        if (step.visual === "mechanism") {
          assert.equal(frame.rows.length, 0, "a conceptual diagram cannot masquerade as measured data");
          assert.ok(frame.concepts?.length);
          assert.ok(frame.concepts.every(concept => concept.label && concept.detail));
        } else assert.ok(frame.rows.length > 0);
        assert.ok(frame.rows.every(row => row.value === null || Number.isFinite(row.value)));
      }
    }
  }
});

void test("wealth lessons update with the snapshot and retain missing measures", async () => {
  const snapshot = await readSnapshot("/data/wealth.json", isWealthSnapshot);
  const last = must(snapshot.series.at(-1), "wealth observation");
  const updated = { ...snapshot, series: [...snapshot.series, { ...last, year: 2099, quarter: 2, top10Share: 50, bottom50Share: null, medianWealth: null }] };
  const course = createWealthCourse(updated, copy);
  const distribution = must(must(course.steps[0], "distribution step").frames[0], "latest distribution");
  assert.equal(distribution.period, "II trimestre 2099");
  assert.deepEqual(
    distribution.rows.map(row => row.value),
    [50, null, null]
  );
  const median = must(must(course.steps[2], "median step").frames[0], "latest median");
  assert.equal(must(median.rows[0], "median row").value, null);
  assert.ok(median.answer.includes("Non pubblicato"));
});

void test("income lesson groups cover every official band once and retain suppressed cells", async () => {
  const snapshot = await readSnapshot("/data/income.json", isIncomeSnapshot);
  const original = must(snapshot.groups[0], "age group");
  const counts = snapshot.bands.map((_, index) => index + 1);
  const total = counts.reduce((sum, count) => sum + count, 0);
  const complete = { ...snapshot, groups: [{ ...original, total, counts }] };
  const course = createIncomeCourse(complete, copy);
  const distribution = must(must(course.steps[1], "distribution").frames[0], "age frame");
  assert.equal(
    distribution.rows.reduce((sum, row) => sum + (row.value ?? 0), 0),
    total
  );
  const suppressed = createIncomeCourse(
    { ...complete, groups: [{ ...original, total, counts: counts.map((count, index) => (index === 0 ? null : count)) }] },
    copy
  );
  const hidden = must(must(suppressed.steps[1], "distribution").frames[0], "age frame");
  assert.equal(must(hidden.rows[0], "first income bucket").value, null);
  assert.deepEqual(hidden.rows.slice(1), distribution.rows.slice(1));
});

void test("account lesson amounts reconcile without counting interest twice", async () => {
  const snapshot = await readSnapshot("/data/state-account.json", isStateAccountSnapshot);
  const course = createAccountsCourse(snapshot, copy);
  const spending = must(course.steps[1], "spending categories");
  for (const frame of spending.frames) {
    const official = must(
      snapshot.series.find(row => String(row.year) === frame.period),
      "account year"
    );
    const total = frame.rows.reduce((sum, row) => sum + (row.value ?? 0), 0);
    assert.ok(Math.abs(total - official.actual.finalSpending / 1e9) < 0.000001);
  }
});

void test("debt lessons retain observation dates, euro units and provisional flags", async () => {
  const snapshot = await readSnapshot("/data/debt.json", isDebtSnapshot);
  const last = must(snapshot.instruments.at(-1), "latest composition");
  const updated = { ...snapshot, instruments: [...snapshot.instruments, { ...last, year: 2099, securities: 4.2e12, flags: { securities: "p" } }] };
  const course = createDebtCourse(updated, copy);
  const frame = must(must(course.steps[1], "instruments").frames[0], "composition frame");
  assert.equal(frame.period, "2099");
  assert.equal(must(frame.rows[0], "securities").value, 4200);
  assert.equal(must(frame.rows[0], "securities").quality, "p: dato provvisorio");
  assert.equal(must(frame.rows[1], "loans").quality, "");
  assert.notEqual(must(must(course.steps[0], "stock").frames[0], "stock frame").period, "Fine 2099");
});
