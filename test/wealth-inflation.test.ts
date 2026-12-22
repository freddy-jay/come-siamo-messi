import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { isWealthSnapshot, isInflationSnapshot } from "../src/site/types.ts";
import { historySeries, realHistory, wealthRealTexts } from "../src/site/wealth-model.ts";
import { translator } from "../src/site/leads.ts";
import { must } from "../src/site/errors.ts";

void test("wealth purchasing power uses the official index ratio and never extends it to the partial latest year", async () => {
  const wealth: unknown = JSON.parse(await readFile(new URL("../public/data/wealth.json", import.meta.url), "utf8"));
  const prices: unknown = JSON.parse(await readFile(new URL("../public/data/inflation.json", import.meta.url), "utf8"));
  assert.ok(isWealthSnapshot(wealth));
  assert.ok(isInflationSnapshot(prices));
  const result = must(realHistory(wealth, prices), "real series");
  assert.equal(result.baseYear, 2025);
  const base = must(prices.index["2025"], "base index");
  for (const point of historySeries(wealth)) {
    const real = must(
      result.points.find(item => item.year === point.year),
      "year"
    );
    if (point.year > result.baseYear || point.value === null) assert.equal(real.value, null);
    else assert.equal(real.value, (point.value * base) / must(prices.index[String(point.year)], "index"));
  }
  assert.equal(realHistory(wealth, null), null);
  const missing = { ...prices, index: { ...prices.index, "2016": 0 } };
  assert.equal(realHistory(wealth, missing)?.points.find(point => point.year === 2016)?.value, null, "no interpolation across missing price index");
  const future = { ...prices, latestYear: 2026, index: { ...prices.index, "2026": base * 1.02 } };
  assert.equal(realHistory(wealth, future)?.baseYear, 2025, "a partial wealth year cannot be deflated with an annual average");
  const texts = wealthRealTexts(translator({}), "it-IT", wealth, prices);
  assert.match(texts["wealth-real-note"] ?? "", /euro del 2025/);
  assert.match(texts["wealth-history-unit"] ?? "", /^Euro del 2025: gli aumenti dei prezzi sono già tolti/);
  assert.equal(wealthRealTexts(translator({}), "it-IT", wealth, null)["wealth-history-unit"], "In euro di ogni anno, senza togliere l’inflazione.");
  assert.match(texts["wealth-history-method"] ?? "", /portati ai prezzi/);
  assert.match(wealthRealTexts(translator({}), "it-IT", wealth, null)["wealth-history-method"] ?? "", /come pubblicati/);
  assert.match(texts["wealth-real-method"] ?? "", /Calcolo del portale/);
});
