// Lo snapshot di /disuguaglianza (public/data/inequality.json) e lo script che lo scrive: forma,
// controllo dell'host, i 27 Stati, le quote dei quinti che sommano 100, il rapporto S80/S20 vicino a
// QU5/QU1, la soglia della famiglia sopra quella della persona sola, nessun anno ECHP.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { COUNTRIES } from "../src/site/europe-model.ts";
import { isInequalitySnapshot, type InequalitySnapshot } from "../src/site/types.ts";
import {
  buildSnapshot,
  FIRST_YEAR,
  HOUSEHOLDS,
  officialEurostatUrl,
  QUINTILES,
  queryUrl,
  SHARE_SUM_TOLERANCE,
  SOURCE_DATASETS,
  splitByColumn,
  syncInequality,
  type CsvByDataset
} from "../scripts/sync-inequality.ts";
import { OfficialHostError } from "../scripts/errors.ts";

async function snapshot(): Promise<InequalitySnapshot> {
  const value: unknown = JSON.parse(await readFile(new URL("../public/data/inequality.json", import.meta.url), "utf8"));
  assert.ok(isInequalitySnapshot(value), "inequality.json fuori forma");
  return value;
}

const UPDATED = "17/09/26 23:00:00";

// I cinque CSV di una lettura finta, con le colonne di Eurostat: un anno ECHP (2001) che deve restare
// fuori, la prima indagine EU-SILC (2004, «b») e l'ultima (2025).
function sampleCsv(overrides: Partial<Record<keyof CsvByDataset, string>> = {}): CsvByDataset {
  const ratio = [
    "DATAFLOW,LAST UPDATE,freq,age,sex,unit,geo,TIME_PERIOD,OBS_VALUE,OBS_FLAG,CONF_STATUS",
    ...COUNTRIES.flatMap(geo => [
      `ESTAT:ILC_DI11(1.0),${UPDATED},A,TOTAL,T,RAT,${geo},2001,6.00,,`,
      `ESTAT:ILC_DI11(1.0),${UPDATED},A,TOTAL,T,RAT,${geo},2004,5.62,${geo === "IT" ? "b" : ""},`,
      `ESTAT:ILC_DI11(1.0),${UPDATED},A,TOTAL,T,RAT,${geo},2025,${geo === "IT" ? "5.13" : "4.50"},${geo === "LT" ? "p" : ""},`
    ]),
    `ESTAT:ILC_DI11(1.0),${UPDATED},A,TOTAL,T,RAT,EU27_2020,2025,4.62,,`,
    // Paesi fuori dall'UE e aggregati diversi dall'UE-27 restano fuori dallo snapshot.
    `ESTAT:ILC_DI11(1.0),${UPDATED},A,TOTAL,T,RAT,TR,2025,7.90,,`,
    `ESTAT:ILC_DI11(1.0),${UPDATED},A,TOTAL,T,RAT,EA20,2025,4.70,,`
  ].join("\n");
  const shareValues: Readonly<Record<string, readonly [number, number]>> = {
    QU1: [7.2, 7.5],
    QU2: [12.7, 13.2],
    QU3: [17.2, 17.7],
    QU4: [22.7, 22.9],
    QU5: [40.2, 38.7]
  };
  const shares = [
    "DATAFLOW,LAST UPDATE,freq,quant_inc,statinfo,unit,geo,TIME_PERIOD,OBS_VALUE,OBS_FLAG,CONF_STATUS",
    ...QUINTILES.flatMap(code => [
      `ESTAT:ILC_DI01(1.0),${UPDATED},A,${code},SHARE,EUR,IT,2001,20,,`,
      `ESTAT:ILC_DI01(1.0),${UPDATED},A,${code},SHARE,EUR,IT,2004,${String(shareValues[code]?.[0])},b,`,
      `ESTAT:ILC_DI01(1.0),${UPDATED},A,${code},SHARE,EUR,IT,2025,${String(shareValues[code]?.[1])},,`
    ])
  ].join("\n");
  const meanIncome = [
    "DATAFLOW,LAST UPDATE,freq,age,sex,statinfo,unit,geo,TIME_PERIOD,OBS_VALUE,OBS_FLAG,CONF_STATUS",
    `ESTAT:ILC_DI03(1.0),${UPDATED},A,TOTAL,T,MEAN_EI,EUR,IT,2001,11320,,`,
    `ESTAT:ILC_DI03(1.0),${UPDATED},A,TOTAL,T,MEAN_EI,EUR,IT,2004,15897,b,`,
    `ESTAT:ILC_DI03(1.0),${UPDATED},A,TOTAL,T,MEAN_EI,EUR,IT,2025,25011,,`
  ].join("\n");
  const poverty = [
    "DATAFLOW,LAST UPDATE,freq,statinfo,unit,rskpovth,sex,age,geo,TIME_PERIOD,OBS_VALUE,OBS_FLAG,CONF_STATUS",
    `ESTAT:ILC_LI02(1.0),${UPDATED},A,MED_EI,PC,B_60,T,TOTAL,IT,2001,19.0,,`,
    `ESTAT:ILC_LI02(1.0),${UPDATED},A,MED_EI,PC,B_60,T,TOTAL,IT,2004,18.9,b,`,
    `ESTAT:ILC_LI02(1.0),${UPDATED},A,MED_EI,PC,B_60,T,TOTAL,IT,2025,18.6,,`,
    `ESTAT:ILC_LI02(1.0),${UPDATED},A,MED_EI,PC,B_60,T,TOTAL,EU27_2020,2025,16.3,,`
  ].join("\n");
  const threshold = [
    "DATAFLOW,LAST UPDATE,freq,statinfo,hhcomp,rskpovth,unit,geo,TIME_PERIOD,OBS_VALUE,OBS_FLAG,CONF_STATUS",
    `ESTAT:ILC_LI01(1.0),${UPDATED},A,MED_EI,A1,B_60,EUR,IT,2004,8179,b,`,
    `ESTAT:ILC_LI01(1.0),${UPDATED},A,MED_EI,A1,B_60,EUR,IT,2025,13237,,`,
    `ESTAT:ILC_LI01(1.0),${UPDATED},A,MED_EI,A2_CH2_LT14,B_60,EUR,IT,2004,17175,b,`,
    `ESTAT:ILC_LI01(1.0),${UPDATED},A,MED_EI,A2_CH2_LT14,B_60,EUR,IT,2025,27798,,`
  ].join("\n");
  return { ratio, shares, meanIncome, poverty, threshold, ...overrides };
}

void test("lo snapshot pubblicato ha la forma che la pagina legge, con i 27 Stati UE e nessun altro paese", async () => {
  const data = await snapshot();
  assert.deepEqual(
    data.ratio.countries.map(item => item.geo),
    [...COUNTRIES]
  );
  assert.ok(data.ratio.countries.every(item => item.points.length > 0));
  assert.ok(data.ratio.eu27.length > 0 && data.poverty.eu27.length > 0);
  const percents = [data.poverty.italy, data.poverty.eu27, ...QUINTILES.map(code => data.shares[code])];
  for (const points of percents)
    for (const point of points) {
      assert.ok(Number.isInteger(point.year) && point.year >= FIRST_YEAR, `${point.year}`);
      assert.ok(point.value >= 0 && point.value <= 100, `${point.year}: ${point.value}`);
      assert.equal(typeof point.flag, "string");
    }
  for (const points of [data.ratio.italy, data.ratio.eu27, ...data.ratio.countries.map(item => item.points)])
    assert.ok(
      points.every(point => point.value > 1),
      "un rapporto S80/S20 è sempre sopra 1"
    );
  assert.ok(data.meanIncome.every(point => point.value > 0));
  assert.equal(data.coverage.startYear, FIRST_YEAR);
  assert.equal(data.coverage.latestYear, data.ratio.italy.at(-1)?.year);
  assert.deepEqual(
    data.source.datasets.map(item => item.code),
    ["ilc_di11", "ilc_di01", "ilc_di03", "ilc_li02", "ilc_li01"]
  );
});

void test("in ogni anno le cinque quote sommano 100, e QU5/QU1 si avvicina al rapporto S80/S20 pubblicato", async () => {
  const data = await snapshot();
  for (const point of data.shares.QU1) {
    const values = QUINTILES.map(code => data.shares[code].find(item => item.year === point.year)?.value ?? Number.NaN);
    const sum = values.reduce((total, value) => total + value, 0);
    assert.ok(Math.abs(sum - 100) <= SHARE_SUM_TOLERANCE, `${point.year}: ${sum}`);
    const ratio = data.ratio.italy.find(item => item.year === point.year)?.value;
    const top = values[4] ?? Number.NaN;
    // Il rapporto è calcolato sui valori non arrotondati: QU5/QU1 non lo ritrova esattamente (5,16 contro 5,13).
    if (ratio !== undefined) assert.ok(Math.abs(top / point.value / ratio - 1) < 0.04, `${point.year}: ${top}/${point.value} contro ${ratio}`);
  }
});

void test("la soglia di povertà cambia con la famiglia: due adulti con due figli sopra la persona sola, ogni anno", async () => {
  const data = await snapshot();
  assert.ok(data.threshold.A1.length > 0);
  for (const single of data.threshold.A1) {
    const family = data.threshold.A2_CH2_LT14.find(point => point.year === single.year);
    if (family !== undefined) assert.ok(family.value > single.value, `${single.year}`);
  }
});

void test("buildSnapshot tiene solo l'indagine EU-SILC, filtra i 27 Stati, divide quinti e famiglie e tiene le note di Eurostat", () => {
  const built = buildSnapshot(sampleCsv(), "2026-10-29T00:00:00.000Z");
  assert.deepEqual(
    built.ratio.italy.map(point => [point.year, point.flag]),
    [
      [2004, "b"],
      [2025, ""]
    ]
  );
  assert.equal(built.ratio.countries.length, 27);
  assert.ok(!built.ratio.countries.some(item => item.geo === "TR" || item.geo === "EA20"));
  assert.equal(built.ratio.countries.find(item => item.geo === "LT")?.points.at(-1)?.flag, "p");
  assert.deepEqual(built.ratio.eu27, [{ year: 2025, value: 4.62, flag: "" }]);
  assert.deepEqual(
    built.shares.QU5.map(point => point.value),
    [40.2, 38.7]
  );
  assert.deepEqual(
    built.meanIncome.map(point => point.year),
    [2004, 2025]
  );
  assert.deepEqual(
    HOUSEHOLDS.map(code => built.threshold[code].at(-1)?.value),
    [13237, 27798]
  );
  assert.deepEqual(built.coverage, { startYear: 2004, latestYear: 2025 });
  assert.deepEqual(
    built.source.datasets.map(item => [item.code, item.updated]),
    [
      ["ilc_di11", "2026-09-17"],
      ["ilc_di01", "2026-09-17"],
      ["ilc_di03", "2026-09-17"],
      ["ilc_li02", "2026-09-17"],
      ["ilc_li01", "2026-09-17"]
    ]
  );
});

void test("splitByColumn divide un CSV per il valore di una colonna, con la stessa intestazione", () => {
  const parts = splitByColumn("a,quant_inc,b\n1,QU1,x\n2,QU5,y\n3,QU1,z", "quant_inc");
  assert.deepEqual([...parts.keys()], ["QU1", "QU5"]);
  assert.equal(parts.get("QU1"), "a,quant_inc,b\n1,QU1,x\n3,QU1,z");
  assert.throws(() => splitByColumn("a,b\n1,2", "hhcomp"), /hhcomp/);
});

void test("buildSnapshot rifiuta quote che non sommano 100, una famiglia sotto la persona sola, uno Stato mancante", () => {
  const csv = sampleCsv();
  const replace = (text: string | undefined, from: string, to: string): string => (text ?? "").replace(from, to);
  assert.throws(() => buildSnapshot({ ...csv, shares: replace(csv.shares, "QU5,SHARE,EUR,IT,2025,38.7", "QU5,SHARE,EUR,IT,2025,40.7") }), /sommano/);
  assert.throws(() => buildSnapshot({ ...csv, threshold: replace(csv.threshold, "IT,2025,27798", "IT,2025,13000") }), /famiglia/);
  const withoutMalta = (csv.ratio ?? "")
    .split("\n")
    .filter(line => !line.includes(",MT,"))
    .join("\n");
  assert.throws(() => buildSnapshot({ ...csv, ratio: withoutMalta }), /Stati senza rapporto S80\/S20: MT/);
  const withoutQuintile = (csv.shares ?? "")
    .split("\n")
    .filter(line => !line.includes(",QU3,"))
    .join("\n");
  assert.throws(() => buildSnapshot({ ...csv, shares: withoutQuintile }), /manca QU3/);
});

void test("gli indirizzi sono solo quelli dell'API SDMX di Eurostat", () => {
  for (const spec of SOURCE_DATASETS) assert.match(queryUrl(spec), /^https:\/\/ec\.europa\.eu\/eurostat\/api\/dissemination\/sdmx\/2\.1\/data\//);
  assert.throws(() => officialEurostatUrl("https://example.org/eurostat/api/dissemination/sdmx/2.1/data/ilc_di11"), OfficialHostError);
  assert.throws(() => officialEurostatUrl("http://ec.europa.eu/eurostat/api/dissemination/sdmx/2.1/data/ilc_di11"), OfficialHostError);
  assert.throws(() => officialEurostatUrl("https://ec.europa.eu/other/path"), OfficialHostError);
});

void test("syncInequality scrive lo snapshot in modo atomico leggendo solo dall'API di Eurostat", async () => {
  const csv = sampleCsv();
  const requested: string[] = [];
  const fetchImpl: typeof fetch = input => {
    const url = input instanceof URL ? input.href : typeof input === "string" ? input : input.url;
    requested.push(url);
    const spec = SOURCE_DATASETS.find(item => url.includes(`/${item.code}/`));
    return Promise.resolve(new Response(spec === undefined ? "" : (csv[spec.id] ?? "")));
  };
  const output = new URL(`../.inequality-test-${process.pid}.json`, import.meta.url);
  const written = await syncInequality({ output: fileURLToPath(output), fetchImpl });
  assert.equal(requested.length, SOURCE_DATASETS.length);
  assert.ok(requested.every(url => url.startsWith("https://ec.europa.eu/eurostat/api/dissemination/sdmx/2.1/data/")));
  const reread: unknown = JSON.parse(await readFile(output, "utf8"));
  assert.ok(isInequalitySnapshot(reread));
  assert.deepEqual(reread, written);
  await rm(output);
});
