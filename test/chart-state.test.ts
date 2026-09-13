import assert from "node:assert/strict";
import { test } from "node:test";
import { readChartCompare, writeChartCompare, readSceneUrl, writeSceneUrl } from "../src/site/app/chart-state.ts";

await test("debt euro/2020 survives a URL round trip using the scene's actual field names", () => {
  const params = new URLSearchParams("scene=stock&euro=oggi");
  const keys = { focus: "anno", unit: "modo" };
  writeSceneUrl(params, { focus: "2020", unit: "euro" }, keys, ["anno", "modo", "voce"]);
  assert.equal(params.toString(), "scene=stock&euro=oggi&anno=2020&modo=euro");
  assert.deepEqual(readSceneUrl(params, keys), { focus: "2020", unit: "euro" });
});

await test("switching to a scene without measures clears old values and ignores unknown fields", () => {
  const params = new URLSearchParams("anno=2020&modo=euro&voce=securities&private=untouched");
  writeSceneUrl(params, { focus: null, arbitrary: "ignored" }, { focus: "anno" }, ["anno", "modo", "voce"]);
  assert.equal(params.toString(), "private=untouched");
  assert.deepEqual(readSceneUrl(new URLSearchParams("anno=2015&modo=euro&voce=wrong"), { focus: "anno" }), { focus: "2015" });
});

await test("wealth composition preserves both the category and household group", () => {
  const params = new URLSearchParams();
  const keys = { year: "anno", slice: "voce", band: "fascia" };
  writeSceneUrl(params, { year: "2020", slice: "housing", band: "d10" }, keys, Object.values(keys));
  assert.deepEqual(readSceneUrl(params, keys), { year: "2020", slice: "housing", band: "d10" });
});

await test("comparison links store years, preserve other charts and reject unavailable endpoints", () => {
  const params = new URLSearchParams("anno=2020&da.other=2005&a.other=2010");
  writeChartCompare(params, "debt.stock", [2000, 2005, 2020], { from: 2, to: 0 });
  assert.equal(params.get("da.debt.stock"), "2000");
  assert.equal(params.get("a.debt.stock"), "2020");
  assert.deepEqual(readChartCompare(params, "debt.stock", [1995, 2000, 2020]), { from: 1, to: 2 });
  assert.equal(readChartCompare(params, "debt.stock", [2005, 2020]), null);
  params.set("da.debt.stock", "2000junk");
  assert.equal(readChartCompare(params, "debt.stock", [2000, 2020]), null);
  writeChartCompare(params, "debt.stock", [2000, 2020], null);
  assert.equal(params.has("da.debt.stock"), false);
  assert.equal(params.get("da.other"), "2005");
  assert.equal(params.get("anno"), "2020");
});
