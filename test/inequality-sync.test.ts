// Lo snapshot di /disuguaglianza (public/data/inequality.json) e lo script che lo scrive: forma,
// controllo dell'host, i 27 Stati, e l'indice di Gini italiano uguale a quello di households.json,
// che legge lo stesso dataset Eurostat (ilc_di12) con la stessa chiave.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { COUNTRIES } from "../src/site/europe-model.ts";
import { isHouseholdsSnapshot, isInequalitySnapshot, type InequalitySnapshot } from "../src/site/types.ts";
import { buildSnapshot, officialEurostatUrl, POVERTY_FIRST_YEAR, queryUrl, SOURCE_DATASETS, syncInequality } from "../scripts/sync-inequality.ts";
import { OfficialHostError } from "../scripts/errors.ts";

async function readJson(file: string): Promise<unknown> {
  return JSON.parse(await readFile(new URL(`../public/data/${file}`, import.meta.url), "utf8"));
}

async function snapshot(): Promise<InequalitySnapshot> {
  const value = await readJson("inequality.json");
  assert.ok(isInequalitySnapshot(value), "inequality.json fuori forma");
  return value;
}

const HEADER = "DATAFLOW,LAST UPDATE,freq,age,statinfo,geo,TIME_PERIOD,OBS_VALUE,OBS_FLAG,CONF_STATUS";
const giniCsv = (rows: readonly string[]): string => [HEADER, ...rows].join("\n");
const POVERTY_HEADER = "DATAFLOW,LAST UPDATE,freq,statinfo,unit,rskpovth,sex,age,geo,TIME_PERIOD,OBS_VALUE,OBS_FLAG,CONF_STATUS";

function sampleCsv(): { readonly gini: string; readonly poverty: string } {
  const gini = giniCsv([
    ...COUNTRIES.flatMap(geo => [
      `ESTAT:ILC_DI12(1.0),17/09/26 23:00:00,A,TOTAL,GINI_HND,${geo},2024,30.0,,`,
      `ESTAT:ILC_DI12(1.0),17/09/26 23:00:00,A,TOTAL,GINI_HND,${geo},2025,${geo === "IT" ? "31.0" : "29.0"},${geo === "LT" ? "p" : ""},`
    ]),
    "ESTAT:ILC_DI12(1.0),17/09/26 23:00:00,A,TOTAL,GINI_HND,EU27_2020,2025,29.2,,",
    // Paesi fuori dall'UE e aggregati diversi dall'UE-27 restano fuori dallo snapshot.
    "ESTAT:ILC_DI12(1.0),17/09/26 23:00:00,A,TOTAL,GINI_HND,TR,2025,43.9,,",
    "ESTAT:ILC_DI12(1.0),17/09/26 23:00:00,A,TOTAL,GINI_HND,EA20,2025,29.8,,"
  ]);
  const poverty = [
    POVERTY_HEADER,
    "ESTAT:ILC_LI02(1.0),17/09/26 23:00:00,A,MED_EI,PC,B_60,T,TOTAL,IT,2001,19.0,,",
    "ESTAT:ILC_LI02(1.0),17/09/26 23:00:00,A,MED_EI,PC,B_60,T,TOTAL,IT,2004,18.9,b,",
    "ESTAT:ILC_LI02(1.0),17/09/26 23:00:00,A,MED_EI,PC,B_60,T,TOTAL,IT,2025,18.6,,",
    "ESTAT:ILC_LI02(1.0),17/09/26 23:00:00,A,MED_EI,PC,B_60,T,TOTAL,EU27_2020,2025,16.3,,"
  ].join("\n");
  return { gini, poverty };
}

void test("lo snapshot pubblicato ha la forma che la pagina legge, con i 27 Stati UE e nessun altro paese", async () => {
  const data = await snapshot();
  assert.deepEqual(
    data.gini.countries.map(item => item.geo),
    [...COUNTRIES]
  );
  assert.equal(data.gini.countries.length, 27);
  assert.ok(data.gini.countries.every(item => item.points.length > 0));
  assert.ok(data.gini.eu27.length > 0 && data.poverty.eu27.length > 0);
  for (const points of [data.gini.italy, data.gini.eu27, data.poverty.italy, data.poverty.eu27])
    for (const point of points) {
      assert.ok(Number.isInteger(point.year));
      assert.ok(point.value >= 0 && point.value <= 100, `${point.year}: ${point.value}`);
      assert.equal(typeof point.flag, "string");
    }
  assert.equal(data.coverage.giniLatestYear, data.gini.italy.at(-1)?.year);
  assert.equal(data.coverage.povertyStartYear, data.poverty.italy[0]?.year);
});

void test("l'indice di Gini italiano è lo stesso di households.json, anno per anno (stesso dataset, stessa chiave)", async () => {
  const data = await snapshot();
  const households = await readJson("households.json");
  assert.ok(isHouseholdsSnapshot(households));
  const fromHouseholds = households.series.filter(row => row.gini !== undefined).map(row => ({ year: row.year, value: row.gini }));
  const shared = data.gini.italy.filter(point => fromHouseholds.some(row => row.year === point.year));
  assert.ok(shared.length >= 5, "troppi pochi anni in comune per il confronto");
  for (const point of shared) assert.equal(fromHouseholds.find(row => row.year === point.year)?.value, point.value, `Gini ${point.year}`);
});

void test("il rischio di povertà tiene solo l'indagine EU-SILC, dal 2004, e non la vecchia ECHP", async () => {
  const data = await snapshot();
  assert.ok(data.poverty.italy.every(point => point.year >= POVERTY_FIRST_YEAR));
  const built = buildSnapshot(sampleCsv(), "2026-10-02T00:00:00.000Z");
  assert.deepEqual(
    built.poverty.italy.map(point => point.year),
    [2004, 2025]
  );
  assert.equal(built.poverty.italy[0]?.flag, "b");
});

void test("buildSnapshot filtra i 27 Stati, tiene le note di Eurostat e la data di aggiornamento", () => {
  const built = buildSnapshot(sampleCsv(), "2026-10-02T00:00:00.000Z");
  assert.equal(built.gini.countries.length, 27);
  assert.ok(!built.gini.countries.some(item => item.geo === "TR" || item.geo === "EA20"));
  assert.equal(built.gini.countries.find(item => item.geo === "LT")?.points.at(-1)?.flag, "p");
  assert.deepEqual(built.gini.eu27, [{ year: 2025, value: 29.2, flag: "" }]);
  assert.deepEqual(
    built.source.datasets.map(item => [item.code, item.updated]),
    [
      ["ilc_di12", "2026-09-17"],
      ["ilc_li02", "2026-09-17"]
    ]
  );
});

void test("buildSnapshot rifiuta uno snapshot senza uno dei 27 Stati", () => {
  const { gini, poverty } = sampleCsv();
  const withoutMalta = gini
    .split("\n")
    .filter(line => !line.includes(",MT,"))
    .join("\n");
  assert.throws(() => buildSnapshot({ gini: withoutMalta, poverty }), /Stati senza indice di Gini: MT/);
});

void test("gli indirizzi sono solo quelli dell'API SDMX di Eurostat", () => {
  for (const spec of SOURCE_DATASETS) assert.match(queryUrl(spec), /^https:\/\/ec\.europa\.eu\/eurostat\/api\/dissemination\/sdmx\/2\.1\/data\//);
  assert.throws(() => officialEurostatUrl("https://example.org/eurostat/api/dissemination/sdmx/2.1/data/ilc_di12"), OfficialHostError);
  assert.throws(() => officialEurostatUrl("http://ec.europa.eu/eurostat/api/dissemination/sdmx/2.1/data/ilc_di12"), OfficialHostError);
  assert.throws(() => officialEurostatUrl("https://ec.europa.eu/other/path"), OfficialHostError);
});

void test("syncInequality scrive lo snapshot in modo atomico leggendo solo dall'API di Eurostat", async () => {
  const { gini, poverty } = sampleCsv();
  const requested: string[] = [];
  const fetchImpl: typeof fetch = input => {
    const url = input instanceof URL ? input.href : typeof input === "string" ? input : input.url;
    requested.push(url);
    return Promise.resolve(new Response(url.includes("ilc_di12") ? gini : poverty));
  };
  const output = new URL(`../.inequality-test-${process.pid}.json`, import.meta.url);
  const written = await syncInequality({ output: fileURLToPath(output), fetchImpl });
  assert.equal(requested.length, 2);
  assert.ok(requested.every(url => url.startsWith("https://ec.europa.eu/eurostat/api/dissemination/sdmx/2.1/data/")));
  const reread: unknown = JSON.parse(await readFile(output, "utf8"));
  assert.ok(isInequalitySnapshot(reread));
  assert.deepEqual(reread, written);
  await rm(output);
});
