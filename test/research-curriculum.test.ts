import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { isCivicEvidenceSnapshot, isDebtSnapshot, isPublishedEvidenceSnapshot, type CivicSeries, type SnapshotGuard } from "../src/site/types.ts";
import { must, SnapshotError } from "../src/site/errors.ts";
import type { CourseCopy } from "../src/site/learning/types.ts";
import { civicCommonYears, civicDisplayValue, civicObservation, civicSeries } from "../src/site/learning/civic-model.ts";
import { createDebtConsequencesCourse, createPensionFutureCourse } from "../src/site/learning/research-courses.ts";
import { debtHomeStory, europeHomeStory, pensionHomeStory, wageHomeStory } from "../src/site/learning/research-home-insights.ts";
import { curriculumEntries } from "../src/site/learning/curriculum.ts";
import { COURSE_IDS } from "../src/site/learning/loader.ts";

const copy: Readonly<CourseCopy> = {
  locale: "it-IT",
  t: (strings, ...values) => strings.reduce((text, part, index) => text + (index ? String(values[index - 1]) : "") + part, "")
};

async function snapshot<T>(name: string, guard: SnapshotGuard<T>): Promise<T> {
  const data: unknown = JSON.parse(await readFile(new URL("../public/data/" + name + ".json", import.meta.url), "utf8"));
  if (!guard(data)) throw new SnapshotError(name, "invalid test fixture");
  return data;
}

void test("reader needs cover every routed lesson once", () => {
  assert.deepEqual(
    curriculumEntries(copy)
      .map(entry => entry.id)
      .sort(),
    [...COURSE_IDS].sort()
  );
});

void test("European comparisons share an observed year and never substitute a missing value with zero", async () => {
  const data = await snapshot("civic-evidence", isCivicEvidenceSnapshot);
  const base = civicSeries(data, "employment");
  const series: CivicSeries = {
    ...base,
    observations: [
      { geo: "IT", year: 2025, value: 70, flag: "" },
      { geo: "EU27_2020", year: 2024, value: 80, flag: "" },
      { geo: "IT", year: 2023, value: 60, flag: "p" },
      { geo: "EU27_2020", year: 2023, value: 75, flag: "" },
      { geo: "IT", year: 2022, value: 0, flag: "" },
      { geo: "EU27_2020", year: 2022, value: null, flag: "" }
    ]
  };
  assert.deepEqual(civicCommonYears(series, ["IT", "EU27_2020"]), [2023]);
  assert.equal(civicObservation(series, "IT", 2022).value, 0);
  assert.equal(civicObservation(series, "IT", 2021).value, null);
  const replaced = { ...data, series: data.series.map(item => (item.id === "employment" ? series : item)) };
  const story = europeHomeStory(replaced, copy);
  assert.equal(story.period, "2023");
  assert.equal(story.value, -15);
  assert.deepEqual(
    story.rows.map(row => row.value),
    [60, 75]
  );
  assert.match(must(story.rows[0], "Italian row").quality ?? "", /p:/);
  const unavailable = europeHomeStory(
    {
      ...replaced,
      series: replaced.series.map(item => (item.id === "employment" ? { ...item, observations: item.observations.filter(row => row.geo === "IT") } : item))
    },
    copy
  );
  assert.equal(unavailable.value, null);
  assert.deepEqual(
    unavailable.rows.map(row => row.value),
    [null, null]
  );
});

void test("the PDF scenario and the wage headline respond to the reviewed data rather than embedded headline values", async () => {
  const data = await snapshot("published-evidence", isPublishedEvidenceSnapshot);
  const changed = {
    ...data,
    pensions: { ...data.pensions, spending: [...data.pensions.spending, { year: 2099, gdpShare: 19 }] },
    wages: { ...data.wages, realPayLossPercent: 12 }
  };
  const headline = pensionHomeStory(changed, copy);
  assert.equal(headline.value, 19);
  assert.equal(headline.rows.at(-1)?.label, "2099");
  assert.equal(headline.rows.length, 2, "the last point and maximum must not be duplicated");
  const course = createPensionFutureCourse(changed, copy);
  assert.equal(course.steps[0]?.frames[0]?.rows.at(-1)?.value, 19);
  const careers = must(
    course.steps.find(step => step.id === "assegno"),
    "career comparison"
  );
  const first = must(data.pensions.replacement[0], "first career");
  assert.deepEqual(
    careers.frames[0]?.rows.map(row => row.value),
    [first.fixedCareerGross, first.continuousCareerGross]
  );
  assert.deepEqual(
    careers.frames[1]?.rows.map(row => row.value),
    [first.fixedCareerNet, first.continuousCareerNet]
  );
  assert.equal(careers.frames.length, data.pensions.replacement.length * 2);
  const wages = wageHomeStory(changed, copy);
  assert.equal(wages.value, -12);
  assert.deepEqual(
    wages.rows.map(row => row.value),
    [100, 88]
  );
});

void test("fiscal balances use the same government perimeter and year, with exactly one conversion to billions", async () => {
  const [data, debt] = await Promise.all([snapshot("civic-evidence", isCivicEvidenceSnapshot), snapshot("debt", isDebtSnapshot)]);
  const changed = {
    ...data,
    series: data.series.map(series =>
      series.id === "interest" || series.id === "deficit"
        ? {
            ...series,
            observations: [{ geo: "IT", year: 2099, value: series.id === "interest" ? 10_000 : -5_000, flag: "p" }]
          }
        : series
    )
  };
  assert.equal(civicDisplayValue(civicSeries(changed, "interest"), 10_000), 10);
  assert.equal(civicDisplayValue(civicSeries(changed, "interest"), null), null);
  assert.equal(debtHomeStory(changed, copy).value, 10);
  const course = createDebtConsequencesCourse(debt, changed, copy);
  const balance = must(course.steps.find(step => step.id === "saldi")?.frames[0], "primary balance");
  assert.equal(balance.period, "2099");
  assert.deepEqual(
    balance.rows.map(row => row.value),
    [5, 10, -5]
  );
  assert.ok(
    balance.rows.every(row => row.quality?.includes("p:")),
    "derived and observed values retain provisional status"
  );
});
