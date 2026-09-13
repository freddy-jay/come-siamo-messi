import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  createWealthHeadline,
  createDebtStory,
  createGrowthStory,
  createTaxesStory,
  lineGeometry,
  wealthCellFills,
  createDebtComparisons,
  createGrowthComparisons,
  createTaxesComparisons
} from "../src/site/learning/home-insights.ts";
import { isWealthSnapshot, isDebtSnapshot, isComeVaSnapshot, type SnapshotGuard } from "../src/site/types.ts";
import type { CourseCopy } from "../src/site/learning/types.ts";
import { must, SnapshotError } from "../src/site/errors.ts";
import { createDebtCourse } from "../src/site/learning/state-courses.ts";
import { createGrowthCourse, createTaxBurdenCourse } from "../src/site/learning/indicator-courses.ts";

const copy: Readonly<CourseCopy> = {
  locale: "it-IT",
  t: (strings, ...values) => strings.reduce((text, part, index) => text + (index ? String(values[index - 1]) : "") + part, "")
};

void test("100 wealth cells represent the wealth share, including a fractional final cell", () => {
  const bottom = wealthCellFills(7.3);
  assert.equal(bottom.length, 100);
  assert.deepEqual(bottom.slice(0, 9), [100, 100, 100, 100, 100, 100, 100, 30, 0]);
  const top = wealthCellFills(60.4);
  assert.equal(top.filter(fill => fill === 100).length, 60);
  assert.equal(top[60], 40);
  assert.ok(Math.abs(top.reduce((total, fill) => total + fill, 0) / 100 - 60.4) < 1e-8);
  assert.deepEqual(wealthCellFills(null), []);
  assert.deepEqual(wealthCellFills(-1), []);
  assert.deepEqual(wealthCellFills(101), []);
  assert.ok(wealthCellFills(0).every(fill => fill === 0));
  assert.ok(wealthCellFills(100).every(fill => fill === 100));
});

void test("debt comparisons select exactly ten years earlier and share a fixed zero-based scale", async () => {
  const data = await snapshot("debt", isDebtSnapshot);
  const latest = { year: 2099, euro: 2_500_000_000_000, gdpShare: 125 };
  const earlier = { year: 2089, euro: 3_000_000_000_000, gdpShare: 185 };
  const options = createDebtComparisons({ ...data, stock: [earlier, latest] }, copy);
  assert.deepEqual(
    options.map(option => option.story.period),
    ["2099", "2089"]
  );
  assert.deepEqual(
    options.map(option => option.story.value),
    [2500, 3000]
  );
  for (const option of options) {
    assert.equal(option.story.chart.kind, "bars");
    assert.equal(option.story.chart.maximum, 200);
  }
  assert.equal(createDebtComparisons({ ...data, stock: [{ ...earlier, year: 2088 }, latest] }, copy).length, 1);
});

void test("historical growth and taxes retain shared periods and matching chart scales", async () => {
  const data = await snapshot("come-va", isComeVaSnapshot);
  const updated = {
    ...data,
    gdp: { quarters: ["2016-Q2", "2026-Q2"], series: { IT: [102, 115], EU27_2020: [105, 125] } },
    taxes: { years: ["2014", "2024", "2025"], series: { IT: [40, 42, 43], EU27_2020: [39, 40, null], FR: [52, 45, 46], DE: [42, 41, 42], ES: [36, 37, 38] } }
  };
  const growth = createGrowthComparisons(updated, copy);
  assert.deepEqual(
    growth.map(option => option.story.period),
    ["2026-Q2", "2016-Q2"]
  );
  for (const option of growth) {
    assert.equal(option.story.chart.kind, "lines");
    assert.deepEqual(option.story.chart.scale, { minimum: 100, maximum: 130 });
    assert.deepEqual(option.story.chart.periods, ["2016-Q2", "2026-Q2"]);
  }
  const historicalChart = must(growth[1], "historical growth").story.chart;
  assert.equal(historicalChart.kind, "lines");
  assert.deepEqual(historicalChart.series[0]?.values, [102, null]);
  const taxes = createTaxesComparisons(updated, copy);
  assert.deepEqual(
    taxes.map(option => option.story.period),
    ["2024", "2014"]
  );
  for (const option of taxes) {
    assert.equal(option.story.chart.kind, "bars");
    assert.equal(option.story.chart.maximum, 60);
  }
  assert.equal(createTaxesComparisons({ ...updated, taxes: { ...updated.taxes, series: { ...updated.taxes.series, FR: [null, 45, 46] } } }, copy).length, 1);
  assert.equal(createGrowthComparisons({ ...updated, gdp: { ...updated.gdp, series: { IT: [null, 115], EU27_2020: [105, 125] } } }, copy).length, 1);
});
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
