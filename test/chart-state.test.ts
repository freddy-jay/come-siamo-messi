import test from "node:test";
import assert from "node:assert/strict";
import { readChartCompare, readSceneUrl, writeChartCompare, writeSceneUrl } from "../src/site/app/chart-state.ts";

// Lo stato di una scheda nell'URL: un link condiviso deve riaprire la stessa lettura (anno, voce,
// confronto fra due anni) e non deve portarsi dietro le scelte di una scena che non le ha.

void test("le scelte di una scena fanno andata e ritorno nell'URL con i nomi di campo della scena", () => {
  const params = new URLSearchParams("scene=funding&euro=oggi");
  const keys = { year: "anno", slice: "voce" };
  writeSceneUrl(params, { year: "2015", slice: "generalGovernment" }, keys, ["anno", "voce", "eta"]);
  assert.equal(params.toString(), "scene=funding&euro=oggi&anno=2015&voce=generalGovernment");
  assert.deepEqual(readSceneUrl(params, keys), { year: "2015", slice: "generalGovernment" });
});

void test("passando a una scena con meno scelte i parametri vecchi si tolgono e quelli ignoti restano fuori", () => {
  const params = new URLSearchParams("anno=2020&voce=contributions&eta=66&privato=intatto");
  writeSceneUrl(params, { focus: null, arbitrario: "ignorato" }, { focus: "anno" }, ["anno", "voce", "eta"]);
  assert.equal(params.toString(), "privato=intatto");
  assert.deepEqual(readSceneUrl(new URLSearchParams("anno=2015&voce=sbagliata&eta=66"), { focus: "anno" }), { focus: "2015" });
});

void test("una scena con due scelte le conserva entrambe", () => {
  const params = new URLSearchParams();
  const keys = { focus: "anno", age: "eta" };
  writeSceneUrl(params, { focus: "2030", age: "67" }, keys, Object.values(keys));
  assert.deepEqual(readSceneUrl(params, keys), { focus: "2030", age: "67" });
});

void test("il confronto nell'URL salva anni, non posizioni, e rifiuta estremi che la serie non ha", () => {
  const params = new URLSearchParams("anno=2020&da.altro=2005&a.altro=2010");
  writeChartCompare(params, "pensioni.spesa", [2000, 2005, 2020], { from: 2, to: 0 });
  assert.equal(params.get("da.pensioni.spesa"), "2000");
  assert.equal(params.get("a.pensioni.spesa"), "2020");
  // La stessa coppia di anni si ritrova anche se la serie ha cambiato lunghezza.
  assert.deepEqual(readChartCompare(params, "pensioni.spesa", [1995, 2000, 2020]), { from: 1, to: 2 });
  assert.equal(readChartCompare(params, "pensioni.spesa", [2005, 2020]), null, "un anno che la serie non ha non apre un confronto a metà");
  params.set("da.pensioni.spesa", "2000junk");
  assert.equal(readChartCompare(params, "pensioni.spesa", [2000, 2020]), null);
  writeChartCompare(params, "pensioni.spesa", [2000, 2020], null);
  assert.equal(params.has("da.pensioni.spesa"), false);
  assert.equal(params.get("da.altro"), "2005", "il confronto di un altro grafico resta");
  assert.equal(params.get("anno"), "2020");
});
