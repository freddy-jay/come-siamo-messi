import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { isCivicEvidenceSnapshot } from "../src/site/types.ts";
import { officialEurostatUrl } from "../scripts/sync-europe.ts";
import { must } from "../src/site/errors.ts";

async function snapshot(): Promise<unknown> {
  const parsed: unknown = JSON.parse(await readFile(new URL("../public/data/civic-evidence.json", import.meta.url), "utf8"));
  return parsed;
}

void test("civic evidence guard accepts the committed snapshot and preserves null versus zero", async () => {
  const value = await snapshot();
  assert.equal(isCivicEvidenceSnapshot(value), true);
  if (!isCivicEvidenceSnapshot(value)) return;
  const employment = value.series.find(series => series.id === "employment");
  if (employment?.observations[0] === undefined) return;
  const withMissing = {
    ...value,
    series: [
      { ...employment, observations: [{ ...employment.observations[0], value: null }, ...employment.observations.slice(1)] },
      ...value.series.filter(series => series.id !== "employment")
    ]
  };
  const withZero = {
    ...value,
    series: [
      { ...employment, observations: [{ ...employment.observations[0], value: 0 }, ...employment.observations.slice(1)] },
      ...value.series.filter(series => series.id !== "employment")
    ]
  };
  assert.equal(isCivicEvidenceSnapshot(withMissing), true);
  assert.equal(isCivicEvidenceSnapshot(withZero), true);
});

void test("civic evidence guard rejects duplicate IDs, duplicate observations, and malformed nested rows", async () => {
  const value = await snapshot();
  assert.equal(isCivicEvidenceSnapshot(value), true);
  if (!isCivicEvidenceSnapshot(value)) return;
  const duplicateId = { ...value, series: [...value.series, value.series[0]] };
  assert.equal(isCivicEvidenceSnapshot(duplicateId), false);
  const first = value.series[0];
  if (first?.observations[0] === undefined) return;
  const duplicateObservation = { ...value, series: [{ ...first, observations: [...first.observations, first.observations[0]] }, ...value.series.slice(1)] };
  assert.equal(isCivicEvidenceSnapshot(duplicateObservation), false);
  const malformed = { ...value, series: [{ ...first, observations: [{ ...first.observations[0], value: "0" }] }, ...value.series.slice(1)] };
  assert.equal(isCivicEvidenceSnapshot(malformed), false);
});

void test("official Eurostat host guard rejects misleading civic API URLs", () => {
  const url = "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/lfsi_emp_a";
  assert.equal(officialEurostatUrl(url).href, url);
  for (const bad of [
    "http://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/lfsi_emp_a",
    "https://ec.europa.eu.evil.test/eurostat/api/dissemination/statistics/1.0/data/lfsi_emp_a",
    "https://user@ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/lfsi_emp_a"
  ])
    assert.throws(() => officialEurostatUrl(bad));
});

void test("civic snapshot cannot silently change the definition or unit attached to a metric", async () => {
  const value = await snapshot();
  assert.ok(isCivicEvidenceSnapshot(value));
  const first = must(value.series[0], "first civic series");
  for (const changed of [
    { ...first, unit: "MIO_EUR" },
    { ...first, code: "different_dataset" },
    { ...first, filters: { ...first.filters, age: "Y_GE16" } },
    { ...first, apiUrl: first.apiUrl.replace("Y20-64", "Y_GE16") }
  ])
    assert.equal(isCivicEvidenceSnapshot({ ...value, series: [changed, ...value.series.slice(1)] }), false);
});
