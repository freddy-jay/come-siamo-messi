import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { buildGrowthRates, syncGrowthRates, validateGrowthRates } from "../scripts/sync-growth-rates.ts";
import { COUNTRIES } from "../src/site/europe-model.ts";
import { must } from "../src/site/errors.ts";
import { personRank, ratePair, ratesCsv, ratesTable, ratesTexts, ratesWidths } from "../src/site/growth-rates-model.ts";
import { translator } from "../src/site/leads.ts";
import { type GrowthRatesSnapshot, isComeVaSnapshot, isGrowthRatesSnapshot } from "../src/site/types.ts";

// Le due domande per anno di /crescita (per abitante e per ora lavorata), su serie finte e sullo snapshot.
const HEADER = "DATAFLOW,LAST UPDATE,freq,unit,na_item,geo,TIME_PERIOD,OBS_VALUE,OBS_FLAG,CONF_STATUS";
const EU = "EU27_2020";
const YEARS = Array.from({ length: 21 }, (_, index) => 2000 + index);
// Ogni serie parte da 100 e sale (o scende) di step all'anno; skip toglie un anno.
const csv = (steps: Readonly<Record<string, number>>, skip = 0): string =>
  [
    HEADER,
    ...Object.entries(steps).flatMap(([geo, step]) =>
      YEARS.filter(year => year !== skip).map(
        year => `ESTAT:X(1.0),18/12/26 11:00:00,A,U,X,${geo},${String(year)},${String(100 + step * (year - 2000))},${year === 2010 && geo === "IT" ? "b" : ""},`
      )
    )
  ].join("\n");
const person: Readonly<Record<string, number>> = { ...Object.fromEntries(COUNTRIES.map(geo => [geo, 2])), IT: 0.5, [EU]: 1.5 };
const build = (perPerson: string, perHour: string): GrowthRatesSnapshot => buildGrowthRates({ perPerson, perHour }, "2026-12-22T00:00:00.000Z");
const t = translator({});
const comeVa: unknown = JSON.parse(readFileSync(new URL("../public/data/come-va.json", import.meta.url), "utf8"));
assert.ok(isComeVaSnapshot(comeVa));

void test("per abitante e per ora: la variazione dal primo anno, sulla stessa scala, e il posto dell'Italia", () => {
  const data = build(csv(person), csv({ IT: -0.25, [EU]: 1 }));
  assert.deepEqual(ratePair(data, "person"), { first: 2000, last: 2020, italy: 10.000000000000009, eu: 30.000000000000004 });
  assert.deepEqual(personRank(data), { rank: 27, count: 27, first: 2000, last: 2020 });
  const texts = must(ratesTexts(t, "it-IT", data, comeVa), "scritte");
  assert.equal(texts["growth-person-value"], "+10,0%");
  assert.equal(texts["growth-hour-value"], "−5,0%");
  assert.equal(texts["growth-rank-note"], "Anche per abitante l’Italia è l’ultima, dal 2000 al 2020.");
  assert.equal(texts["growth-person-scale-high"], texts["growth-hour-scale-high"], "una scala sola per le due schede");
  assert.match(must(texts["growth-person-breaks"], "interruzioni"), /2010 per l’Italia/);
  assert.equal(ratesWidths(data)["growth-hour-1-fill"], "0%", "un calo non ha una barra da zero: resta la cifra");
  assert.equal(ratesTable(t, "it-IT", data, "person").rows.length, YEARS.length);
  assert.deepEqual(ratesCsv(t, data, "hour").rows.at(-1), [2000, 0, 0]);
  const middle = build(csv({ ...person, IT: 3 }), csv({ IT: 1, [EU]: 1 }));
  assert.equal(ratesTexts(t, "it-IT", middle, comeVa)?.["growth-rank-note"], "Per abitante l’Italia è al 1º posto, dal 2000 al 2020.");
  // Un paese che pubblica più tardi non sparisce: la classifica si ferma all'ultimo anno di tutti.
  const late = { ...data, perPerson: { ...data.perPerson, FR: { values: YEARS.map(year => (year === 2020 ? null : 100 + 2 * (year - 2000))), flags: {} } } };
  assert.deepEqual(personRank(late), { rank: 27, count: 27, first: 2000, last: 2019 });
  // «Anche» solo se l'Italia è l'ultima pure per tutto il paese.
  const gdp = { ...comeVa.gdp, series: { ...comeVa.gdp.series, IT: must(comeVa.gdp.series["FR"], "Francia") } };
  assert.equal(ratesTexts(t, "it-IT", data, { ...comeVa, gdp })?.["growth-rank-note"], "Per abitante l’Italia è al 27º posto, dal 2000 al 2020.");
});

void test("per abitante e per ora: un anno mancante o un paese senza serie fermano lo snapshot", () => {
  assert.throws(() => build(csv(person, 2008), csv({ IT: 1, [EU]: 1 })), /Manca un anno/);
  assert.throws(() => build(csv({ IT: 1, [EU]: 1 }), csv({ IT: 1, [EU]: 1 })), /non valida/);
});

void test("per abitante e per ora: la sincronizzazione chiede solo l'API di Eurostat e una risposta non valida non scrive", async () => {
  const hosts: string[] = [];
  const fetchImpl: typeof fetch = input => {
    hosts.push(new URL(input instanceof Request ? input.url : input).hostname);
    return Promise.resolve(new Response(HEADER));
  };
  await assert.rejects(syncGrowthRates(fetchImpl, "/nonexistent/growth-rates.json"));
  assert.deepEqual(new Set(hosts), new Set(["ec.europa.eu"]));
});

void test("per abitante e per ora: lo snapshot pubblicato è valido e dice le cifre della pagina", () => {
  const data: unknown = JSON.parse(readFileSync(new URL("../public/data/growth-rates.json", import.meta.url), "utf8"));
  assert.ok(isGrowthRatesSnapshot(data));
  validateGrowthRates(data);
  for (const { apiUrl } of data.source.datasets) assert.equal(new URL(apiUrl).hostname, "ec.europa.eu");
  const html = readFileSync(new URL("../public/crescita.html", import.meta.url), "utf8");
  const texts = must(ratesTexts(t, "it-IT", data, comeVa), "scritte");
  for (const name of ["growth-person-value", "growth-hour-value", "growth-rank-note"])
    assert.ok(html.includes(`data-lead="${name}">${must(texts[name], name)}<`), name);
});
