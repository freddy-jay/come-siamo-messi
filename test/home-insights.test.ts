import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createWealthHeadline, createDebtStory, createGrowthStory, createTaxesStory, lineGeometry } from "../src/site/learning/home-insights.ts";
import { isWealthSnapshot, isDebtSnapshot, isComeVaSnapshot, type SnapshotGuard } from "../src/site/types.ts";
import type { CourseCopy } from "../src/site/learning/types.ts";
import { must, SnapshotError } from "../src/site/errors.ts";
import { createDebtCourse } from "../src/site/learning/state-courses.ts";
import { createGrowthCourse, createTaxBurdenCourse } from "../src/site/learning/indicator-courses.ts";

const copy: Readonly<CourseCopy> = {
  locale: "it-IT",
  t: (strings, ...values) => strings.reduce((text, part, index) => text + (index ? String(values[index - 1]) : "") + part, "")
};
async function snapshot<T>(name: string, guard: SnapshotGuard<T>): Promise<T> {
  const data: unknown = JSON.parse(await readFile(new URL(`../public/data/${name}.json`, import.meta.url), "utf8"));
  if (!guard(data)) throw new SnapshotError(name, "Invalid test snapshot");
  return data;
}

void test("the wealth headline follows the latest observation, separates population from wealth and preserves missing shares", async () => {
  const data = await snapshot("wealth", isWealthSnapshot);
  const row = must(data.series[0], "wealth row");
  const updated = { ...data, series: [{ ...row, year: 2099, quarter: 2, top10Share: 55, bottom50Share: 9 }, ...data.series] };
  const headline = createWealthHeadline(updated, copy);
  assert.match(headline.period, /2099/);
  assert.match(headline.period, /II /);
  assert.deepEqual(
    headline.groups.map(group => [group.population, group.share]),
    [
      [10, 55],
      [40, 36],
      [50, 9]
    ]
  );
  const missing = createWealthHeadline({ ...updated, series: [{ ...row, year: 2099, top10Share: null, bottom50Share: 9 }] }, copy);
  assert.deepEqual(
    missing.groups.map(group => group.share),
    [null, null, 9]
  );
});

void test("the debt headline converts euros once and retains source quality flags", async () => {
  const data = await snapshot("debt", isDebtSnapshot);
  const story = createDebtStory({ ...data, stock: [{ year: 2099, euro: 2_500_000_000_000, gdpShare: 125, flags: { gdpShare: "p" } }] }, copy);
  assert.equal(story.value, 2500);
  assert.equal(story.period, "2099");
  assert.equal(story.chart.kind, "bars");
  assert.deepEqual(
    story.chart.rows.map(row => row.value),
    [125, 100]
  );
  assert.match(story.note, /provvisorio/);
});

void test("growth uses the latest shared quarter and retains missing interior observations", async () => {
  const data = await snapshot("come-va", isComeVaSnapshot);
  const story = createGrowthStory(
    {
      ...data,
      gdp: {
        quarters: ["2015-Q1", "2015-Q2", "2098-Q4", "2099-Q1"],
        series: { IT: [98, null, 115, 120], EU27_2020: [99, 100, 125, null] }
      }
    },
    copy
  );
  assert.equal(story.value, 15);
  assert.equal(story.period, "2098-Q4");
  assert.equal(story.chart.kind, "lines");
  assert.deepEqual(story.chart.periods, ["2015-Q1", "2015-Q2", "2098-Q4"]);
  assert.deepEqual(story.chart.series[0]?.values, [98, null, 115]);
});

void test("tax comparisons never mix the latest Italian observation with older observations abroad", async () => {
  const data = await snapshot("come-va", isComeVaSnapshot);
  const story = createTaxesStory(
    {
      ...data,
      taxes: {
        years: ["2098", "2099"],
        series: { IT: [40, 44], EU27_2020: [39, null], FR: [45, 46], DE: [41, 42], ES: [37, 38] }
      }
    },
    copy
  );
  assert.equal(story.period, "2098");
  assert.equal(story.value, 40);
  if (story.chart.kind === "bars")
    assert.deepEqual(
      story.chart.rows.map(row => row.value),
      [40, 39, 45, 41, 37]
    );
  assert.throws(() => createTaxesStory({ ...data, taxes: { years: ["2099"], series: { IT: [44] } } }, copy), /common period/);
});

void test("line charts share a labelled scale, preserve the 100 reference and break at missing data", () => {
  const geometry = lineGeometry([
    { label: "A", values: [100, null, 110] },
    { label: "B", values: [95, 100, 120] }
  ]);
  assert.equal(geometry.minimum, 90);
  assert.equal(geometry.maximum, 120);
  assert.equal(geometry.paths[0]?.split("M").length, 3);
  assert.equal(geometry.paths[1]?.split("M").length, 2);
  assert.ok(geometry.paths.every(path => !/NaN|Infinity/.test(path)));
  const flat = lineGeometry([{ label: "zero", values: [0, 0] }]);
  assert.ok(flat.maximum > flat.minimum);
});

void test("each home story opens a lesson that exists in its course", async () => {
  const debt = await snapshot("debt", isDebtSnapshot);
  const indicators = await snapshot("come-va", isComeVaSnapshot);
  const pairs = [
    [createDebtStory(debt, copy), createDebtCourse(debt, copy)],
    [createGrowthStory(indicators, copy), createGrowthCourse(indicators, copy)],
    [createTaxesStory(indicators, copy), createTaxBurdenCourse(indicators, copy)]
  ] as const;
  for (const [story, course] of pairs)
    assert.ok(
      course.steps.some(step => step.id === story.step),
      story.id + ": missing target lesson"
    );
});
