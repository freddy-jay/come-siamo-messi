import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { buildSnapshot, validateSnapshot, parseSdmxCsv, isoUpdated, officialEurostatUrl, queryUrl, SOURCE_DATASETS, GEOS } from "../scripts/sync-come-va.ts";
import { GOVERNMENTS, GOVERNMENT_SOURCES } from "../scripts/sync-analyses.ts";
import { governmentFor, governmentSpan, quarterPeriod, yearPeriod } from "../src/site/come-va.ts";

const snapshotFile = new URL("../public/data/come-va.json", import.meta.url);
const analysesFile = new URL("../public/data/analyses.json", import.meta.url);

test("parseSdmxCsv legge geo, periodo, valore e data di aggiornamento e scarta i valori mancanti", () => {
  const csv = [
    "DATAFLOW,LAST UPDATE,freq,unit,s_adj,na_item,geo,TIME_PERIOD,OBS_VALUE,OBS_FLAG,CONF_STATUS",
    "ESTAT:NAMQ_10_GDP(1.0),07/09/26 11:00:00,Q,CLV_I15,SCA,B1GQ,IT,2000-Q1,99.536,,",
    "ESTAT:NAMQ_10_GDP(1.0),07/09/26 11:00:00,Q,CLV_I15,SCA,B1GQ,IT,2000-Q2,,,",
    "ESTAT:NAMQ_10_GDP(1.0),07/09/26 11:00:00,Q,CLV_I15,SCA,B1GQ,DE,2000-Q1,83.654,p,"
  ].join("\n");
  const rows = parseSdmxCsv(csv);
  assert.deepEqual(
    rows.map(row => [row.geo, row.period, row.value, row.flag]),
    [
      ["IT", "2000-Q1", 99.536, ""],
      ["DE", "2000-Q1", 83.654, "p"]
    ]
  );
  assert.equal(isoUpdated(rows[0].updated), "2026-09-07");
  assert.throws(() => parseSdmxCsv("DATAFLOW,geo\nx,IT"), /TIME_PERIOD/);
});

test("solo l'API SDMX ufficiale di Eurostat è accettata come fonte", () => {
  for (const spec of SOURCE_DATASETS) assert.ok(officialEurostatUrl(queryUrl(spec)).hostname === "ec.europa.eu");
  assert.throws(() => officialEurostatUrl("https://example.org/eurostat/api/dissemination/sdmx/2.1/data/x"), /non ufficiale/);
  assert.throws(() => officialEurostatUrl("http://ec.europa.eu/eurostat/api/dissemination/sdmx/2.1/data/x"), /non ufficiale/);
  assert.throws(() => officialEurostatUrl("https://ec.europa.eu/other/path"), /non ufficiale/);
});

test("buildSnapshot rifiuta serie tronche e valida quella pubblicata", async () => {
  const snapshot = JSON.parse(await readFile(snapshotFile, "utf8"));
  assert.doesNotThrow(() => validateSnapshot(snapshot));
  const broken = structuredClone(snapshot);
  broken.labour.employed[3] = null;
  assert.throws(() => validateSnapshot(broken), /employed/);
  const shifted = structuredClone(snapshot);
  shifted.governments[2].end = "2008-05-09";
  assert.throws(() => validateSnapshot(shifted), /diversa da sync-analyses/);
  const csv = Object.fromEntries(SOURCE_DATASETS.map(spec => [spec.id, "DATAFLOW,LAST UPDATE,geo,TIME_PERIOD,OBS_VALUE\nx,07/09/26 11:00:00,IT,2009-Q1,1"]));
  assert.throws(() => buildSnapshot(csv), /Copertura|Trimestri|Serie/);
});

test("lo snapshot dichiara Eurostat come fonte, con la stessa cronologia dei governi di analyses.json", async () => {
  const snapshot = JSON.parse(await readFile(snapshotFile, "utf8"));
  const analyses = JSON.parse(await readFile(analysesFile, "utf8"));
  assert.match(snapshot.source.label, /Eurostat/);
  assert.deepEqual(snapshot.governments, GOVERNMENTS);
  assert.deepEqual(snapshot.governments, analyses.governments);
  assert.deepEqual(snapshot.source.governments, GOVERNMENT_SOURCES);
  assert.deepEqual(snapshot.source.governments, analyses.source.governments);
  assert.equal(snapshot.governments.at(-1).end, null, "l'ultimo governo è quello in carica");
  for (const dataset of snapshot.source.datasets) assert.equal(officialEurostatUrl(dataset.apiUrl).hostname, "ec.europa.eu");
  assert.deepEqual(snapshot.geographies, GEOS);
  // Le tre serie del lavoro condividono gli stessi trimestri: il grafico li allinea per indice.
  assert.equal(snapshot.labour.employed.length, snapshot.labour.quarters.length);
  assert.equal(snapshot.labour.unemployed.length, snapshot.labour.quarters.length);
  assert.equal(snapshot.labour.inactive.length, snapshot.labour.quarters.length);
  assert.ok(snapshot.gdp.series.IT.every(Number.isFinite) && snapshot.taxes.series.IT.every(Number.isFinite), "l'Italia non ha buchi");
});

// Le regole del portale per attribuire i periodi ai governi: un periodo va al governo in carica
// per più giorni, il punto zero è il periodo precedente al primo attribuito. Meloni si insedia il
// 22 ottobre 2022: il 2022 resta a Draghi (base annuale = 2022), il T4 2022 è suo (base = T3 2022).
test("governmentSpan: punto zero = ultimo periodo concluso prima dell'insediamento, per anni e trimestri", async () => {
  const snapshot = JSON.parse(await readFile(snapshotFile, "utf8"));
  const meloni = GOVERNMENTS.find(item => item.id === "meloni"),
    draghi = GOVERNMENTS.find(item => item.id === "draghi");
  const years = snapshot.taxes.years.map(yearPeriod),
    quarters = snapshot.labour.quarters.map(quarterPeriod);
  assert.equal(governmentFor(GOVERNMENTS, yearPeriod(2022)), draghi);
  assert.equal(governmentFor(GOVERNMENTS, quarterPeriod("2022-Q4")), meloni);
  const annual = governmentSpan(GOVERNMENTS, years, meloni);
  assert.equal(years[annual.base].key, "2022");
  assert.equal(years[annual.end].key, snapshot.taxes.years.at(-1));
  const quarterly = governmentSpan(GOVERNMENTS, quarters, meloni);
  assert.equal(quarters[quarterly.base].key, "2022-Q3");
  assert.equal(quarterly.truncated, false);
  // Governi interamente prima della serie non hanno un tratto; il primo coperto parte dal primo dato.
  assert.equal(
    governmentSpan(
      GOVERNMENTS,
      quarters,
      GOVERNMENTS.find(item => item.id === "berlusconi-ii")
    ),
    null
  );
  const first = governmentSpan(
    GOVERNMENTS,
    quarters,
    GOVERNMENTS.find(item => item.id === "berlusconi-iv")
  );
  assert.deepEqual([first.base, first.truncated], [0, true]);
});
