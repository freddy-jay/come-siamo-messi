import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parseEurostatCsv, mergeSeries, buildSnapshot, spliceAtBreak, SOURCE_DATASETS, MEASURES, type EurostatRow } from "../scripts/sync-households.ts";
import { SnapshotShapeError } from "../scripts/errors.ts";
import { must } from "../src/site/errors.ts";
import { isHouseholdsSnapshot, type HouseholdMeasureId } from "../src/site/types.ts";

const SAMPLE_CSV = [
  "DATAFLOW,LAST UPDATE,freq,unit,sex,age,citizen,geo,TIME_PERIOD,OBS_VALUE,OBS_FLAG,CONF_STATUS",
  "ESTAT:LFSA_ERGAN(1.0),30/06/26 11:00:00,A,PC,T,Y15-64,TOTAL,IT,2020,58.1,b,",
  "ESTAT:LFSA_ERGAN(1.0),30/06/26 11:00:00,A,PC,T,Y15-64,TOTAL,IT,2021,58.2,,",
  "ESTAT:LFSA_ERGAN(1.0),30/06/26 11:00:00,A,PC,T,Y15-64,TOTAL,IT,2022,,,"
].join("\n");

void test("parseEurostatCsv legge valore, anno e segnalazione di rottura di serie", () => {
  const rows = parseEurostatCsv(SAMPLE_CSV);
  assert.deepEqual(rows, [
    { year: 2020, value: 58.1, flag: "b" },
    { year: 2021, value: 58.2, flag: null }
  ]);
});

void test("parseEurostatCsv segnala un formato inatteso invece di restituire dati sbagliati", () => {
  assert.throws(() => parseEurostatCsv("A,B,C\n1,2,3"));
});

void test("mergeSeries unisce le misure per anno senza inventare zeri per gli anni mancanti", () => {
  const merged = mergeSeries({
    gini: [{ year: 2020, value: 33, flag: null }],
    employmentRate: [
      { year: 2019, value: 59, flag: null },
      { year: 2020, value: 58, flag: "b" }
    ]
  });
  assert.deepEqual(merged, [
    { year: 2019, employmentRate: 59 },
    { year: 2020, gini: 33, employmentRate: 58, flags: { employmentRate: "b" } }
  ]);
});

void test("spliceAtBreak preferisce la serie legacy prima della rottura e quella nuova da lì in poi", () => {
  const legacy = [
    { year: 2019, value: 20, flag: null },
    { year: 2020, value: 19, flag: null },
    { year: 2021, value: 99, flag: null }
  ];
  const modern = [
    { year: 2021, value: 25.6, flag: null },
    { year: 2022, value: 24.4, flag: null }
  ];
  assert.deepEqual(spliceAtBreak(legacy, modern, 2021), [
    { year: 2019, value: 20, flag: null },
    { year: 2020, value: 19, flag: null },
    { year: 2021, value: 25.6, flag: "b" },
    { year: 2022, value: 24.4, flag: null }
  ]);
});

// Una serie di un anno per ogni misura dichiarata: il minimo che buildSnapshot accetta.
function oneYearPerMeasure(): Partial<Record<HouseholdMeasureId, EurostatRow[]>> {
  return Object.fromEntries(MEASURES.map(measure => [measure.id, [{ year: 2020, value: 33, flag: null }]]));
}

void test("buildSnapshot copre il periodo dichiarato e cita Eurostat, non BDAP", () => {
  const snapshot = buildSnapshot(oneYearPerMeasure());
  assert.equal(snapshot.coverage.startYear, 2020);
  assert.equal(snapshot.coverage.latestYear, 2020);
  assert.equal(snapshot.source.datasets.length, SOURCE_DATASETS.length);
  for (const dataset of snapshot.source.datasets) assert.match(new URL(dataset.apiUrl).hostname, /(^|\.)ec\.europa\.eu$/);
});

void test("buildSnapshot si ferma se una misura dichiarata non ha righe, invece di toglierla in silenzio", () => {
  const series = oneYearPerMeasure();
  // Il CSV della disoccupazione con la sola intestazione: parseEurostatCsv restituisce [].
  series.unemploymentRate = parseEurostatCsv("DATAFLOW,LAST UPDATE,freq,geo,TIME_PERIOD,OBS_VALUE,OBS_FLAG\n");
  assert.throws(
    () => buildSnapshot(series),
    (error: unknown) => error instanceof SnapshotShapeError && error.message.includes("unemploymentRate")
  );
  delete series.gini;
  assert.throws(
    () => buildSnapshot(series),
    (error: unknown) => error instanceof SnapshotShapeError && error.message.includes("gini, unemploymentRate")
  );
});

void test("lo snapshot locale è coerente e dichiarato come fonte esterna a BDAP", async () => {
  const path = new URL("../public/data/households.json", import.meta.url);
  const raw: unknown = JSON.parse(await readFile(path, "utf8"));
  if (!isHouseholdsSnapshot(raw)) throw new SnapshotShapeError(path.pathname, "forma inattesa per households.json");
  const data = raw;
  assert.match(new URL(data.source.url).hostname, /(^|\.)ec\.europa\.eu$/);
  for (const dataset of data.source.datasets) {
    assert.match(new URL(dataset.apiUrl).hostname, /(^|\.)ec\.europa\.eu$/);
    assert.doesNotMatch(dataset.apiUrl, /rgs\.mef\.gov\.it/);
  }
  assert.equal(data.measures.length, MEASURES.length);
  assert.ok(data.series.length >= 20);

  const years = data.series.map(row => row.year);
  assert.deepEqual(
    years,
    [...years].sort((left, right) => left - right)
  );
  assert.equal(new Set(years).size, years.length);
  assert.equal(must(data.series[0], "data.series[0]").year, data.coverage.startYear);
  assert.equal(must(data.series.at(-1), "data.series.at(-1)").year, data.coverage.latestYear);

  const measureIds = MEASURES.map(measure => measure.id);
  for (const row of data.series) {
    for (const id of measureIds) {
      const value = row[id];
      if (value === undefined) continue;
      assert.ok(Number.isFinite(value), `${id} nel ${row.year} non è un numero`);
      if (id === "gini") assert.ok(value > 0 && value < 100, `Gini fuori scala nel ${row.year}: ${value}`);
      else assert.ok(value >= 0 && value <= 100, `${id} fuori scala percentuale nel ${row.year}: ${value}`);
    }
  }
});
