import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { buildWages, syncWages, validateWages } from "../scripts/sync-wages.ts";
import { translator } from "../src/site/leads.ts";
import { isWagesSnapshot, type WagesSnapshot } from "../src/site/types.ts";
import { wageTexts, wageYears } from "../src/site/wages-model.ts";

const HEADER = "DATAFLOW,LAST UPDATE,freq,unit,geo,TIME_PERIOD,OBS_VALUE,OBS_FLAG,CONF_STATUS";
const csv = (rows: readonly (readonly [string, number, number])[]): string =>
  [HEADER, ...rows.map(([geo, year, value]) => `ESTAT:X(1.0),06/11/26 11:00:00,A,EUR,${geo},${String(year)},${String(value)},,`)].join("\n");
const EU = "EU27_2020";
// In Italia gli stipendi salgono del 10% e i prezzi del 25%; nell'UE il contrario. Il 2001 italiano non ha l'UE.
const wages = csv([
  ["IT", 2001, 90],
  ["IT", 2002, 100],
  ["IT", 2003, 110],
  [EU, 2002, 100],
  [EU, 2003, 125]
]);
const prices = csv([
  ["IT", 2001, 99],
  ["IT", 2002, 100],
  ["IT", 2003, 125],
  [EU, 2002, 100],
  [EU, 2003, 110]
]);

function published(): WagesSnapshot {
  const payload: unknown = JSON.parse(readFileSync(new URL("../public/data/wages.json", import.meta.url), "utf8"));
  assert.ok(isWagesSnapshot(payload));
  return payload;
}

void test("stipendi: divisi per i prezzi, dal primo anno che ha anche l'UE", () => {
  const data = buildWages({ wages, prices }, "2026-12-22T00:00:00.000Z");
  assert.deepEqual(wageYears(data), [
    { year: 2002, italy: 0, eu: 0 },
    { year: 2003, italy: -12, eu: 13.6 }
  ]);
  const texts = wageTexts(translator({}), "it-IT", data);
  assert.equal(texts["italy-wages-value"], "il 12,0% in meno");
  assert.equal(texts["italy-wages-context"], "Nell’Unione europea il 13,6% in più.");
});

void test("stipendi: un anno mancante o una serie vuota fermano lo snapshot", () => {
  assert.throws(() =>
    buildWages(
      {
        wages,
        prices: csv([
          ["IT", 2002, 100],
          ["IT", 2003, 125],
          [EU, 2002, 100]
        ])
      },
      "2026-12-22T00:00:00.000Z"
    )
  );
  assert.throws(() =>
    buildWages(
      {
        wages: csv([
          ["IT", 2002, 100],
          ["IT", 2004, 110],
          [EU, 2002, 100],
          [EU, 2003, 125]
        ]),
        prices
      },
      "2026-12-22T00:00:00.000Z"
    )
  );
});

void test("stipendi: la sincronizzazione chiede solo l'API di Eurostat e una risposta non valida non scrive", async () => {
  const hosts: string[] = [];
  const fetchImpl: typeof fetch = input => {
    hosts.push(new URL(input instanceof Request ? input.url : input).hostname);
    return Promise.resolve(new Response(HEADER));
  };
  await assert.rejects(syncWages(fetchImpl, "/nonexistent/wages.json"));
  assert.deepEqual(new Set(hosts), new Set(["ec.europa.eu"]));
});

void test("stipendi: lo snapshot pubblicato è valido e arriva allo stesso anno per Italia e UE", () => {
  const data = published();
  validateWages(data);
  assert.equal(data.wages.italy.at(-1)?.year, data.wages.eu27.at(-1)?.year);
  for (const { apiUrl } of data.source.datasets) assert.equal(new URL(apiUrl).hostname, "ec.europa.eu");
});
