import assert from "node:assert/strict";
import { test } from "node:test";
import { readSceneUrl, writeSceneUrl } from "../src/site/app/chart-state.ts";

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
