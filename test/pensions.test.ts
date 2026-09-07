import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parseEurostatCsv } from "../scripts/sync-households.ts";
import { SOURCE_DATASETS, mergeYearRows, buildCohorts, buildSnapshot } from "../scripts/sync-pensions.ts";

function closeEnough(left, right) {
  // Eurostat pubblica i valori arrotondati al milione di euro (MIO_EUR): dopo la
  // conversione in euro, la somma delle componenti può discostarsi dal totale per
  // arrotondamento di origine, non per un errore di ricostruzione.
  return Math.abs(left - right) <= Math.max(2_000_000, Math.abs(left) * 1e-6);
}

const SAMPLE_CSV = [
  "DATAFLOW,LAST UPDATE,freq,spdepb,spdepm,unit,geo,TIME_PERIOD,OBS_VALUE,OBS_FLAG,CONF_STATUS",
  "ESTAT:SPR_EXP_PENS(1.0),30/07/26 23:00:00,A,TOTAL,TOTAL,MIO_EUR,IT,2021,298337,p,",
  "ESTAT:SPR_EXP_PENS(1.0),30/07/26 23:00:00,A,TOTAL,TOTAL,MIO_EUR,IT,2022,309254,p,",
  "ESTAT:SPR_EXP_PENS(1.0),30/07/26 23:00:00,A,TOTAL,TOTAL,MIO_EUR,IT,2023,,,"
].join("\n");

test("parseEurostatCsv (condivisa con households) legge le serie ESSPROS", () => {
  const rows = parseEurostatCsv(SAMPLE_CSV);
  assert.deepEqual(rows, [
    { year: 2021, value: 298337, flag: "p" },
    { year: 2022, value: 309254, flag: "p" }
  ]);
});

test("mergeYearRows unisce colonne per anno senza inventare zeri per gli anni mancanti", () => {
  const merged = mergeYearRows({
    total: { 2021: 592421, 2022: 605113 },
    contributions: { 2022: 298241 }
  });
  assert.deepEqual(merged, [
    { year: 2021, total: 592421 },
    { year: 2022, total: 605113, contributions: 298241 }
  ]);
});

test("buildCohorts usa la popolazione osservata fino all'ultimo anno rilevato e la previsione da lì in poi", () => {
  const cohorts = buildCohorts({
    population65: [
      { year: 2024, value: 765585, flag: null },
      { year: 2025, value: 800944, flag: null }
    ],
    projection65: [
      { year: 2025, value: 801371, flag: null },
      { year: 2026, value: 821171, flag: null }
    ],
    population66: [
      { year: 2024, value: 754012, flag: null },
      { year: 2025, value: 760740, flag: null }
    ],
    projection66: [
      { year: 2025, value: 761200, flag: null },
      { year: 2026, value: 796059, flag: null }
    ],
    population67: [
      { year: 2024, value: 734510, flag: null },
      { year: 2025, value: 748090, flag: null }
    ],
    projection67: [
      { year: 2025, value: 748600, flag: null },
      { year: 2026, value: 755557, flag: null }
    ]
  });
  assert.deepEqual(cohorts, [
    { year: 2024, projected: false, age65: 765585, age66: 754012, age67: 734510 },
    { year: 2025, projected: false, age65: 800944, age66: 760740, age67: 748090 },
    { year: 2026, projected: true, age65: 821171, age66: 796059, age67: 755557 }
  ]);
});

test("buildSnapshot copre il periodo dichiarato e cita Eurostat, non BDAP", () => {
  const seriesByMeasure = Object.fromEntries(
    SOURCE_DATASETS.map(item => [
      item.id,
      [
        { year: 2022, value: 100, flag: null },
        { year: 2023, value: 110, flag: null }
      ]
    ])
  );
  const snapshot = buildSnapshot(seriesByMeasure);
  assert.equal(snapshot.coverage.startYear, 2022);
  assert.equal(snapshot.coverage.latestYear, 2023);
  assert.equal(snapshot.source.datasets.length, SOURCE_DATASETS.length);
  for (const dataset of snapshot.source.datasets) {
    assert.match(new URL(dataset.apiUrl).hostname, /(^|\.)ec\.europa\.eu$/);
    assert.doesNotMatch(dataset.apiUrl, /rgs\.mef\.gov\.it/);
  }
});

test("lo snapshot locale è coerente e dichiarato come fonte esterna a BDAP", async () => {
  const data = JSON.parse(await readFile(new URL("../public/data/pensions.json", import.meta.url), "utf8"));
  assert.match(new URL(data.source.url).hostname, /(^|\.)ec\.europa\.eu$/);
  assert.ok(data.source.note.toLowerCase().includes("non proviene da bdap"));
  for (const dataset of data.source.datasets) {
    assert.match(new URL(dataset.apiUrl).hostname, /(^|\.)ec\.europa\.eu$/);
    assert.doesNotMatch(dataset.apiUrl, /rgs\.mef\.gov\.it/);
  }

  for (const series of [data.expenditure, data.receipts, data.beneficiaries]) {
    const years = series.map(row => row.year);
    assert.deepEqual(
      years,
      [...years].sort((left, right) => left - right)
    );
    assert.equal(new Set(years).size, years.length);
  }
  assert.equal(data.expenditure[0].year >= data.coverage.startYear, true);
  assert.ok(data.expenditure.length >= 10);
  assert.ok(data.cohorts.length >= 10);

  for (const row of data.receipts) {
    if (row.total == null || row.contributions == null || row.generalGovernment == null || row.other == null) continue;
    assert.ok(
      closeEnough(row.total, row.contributions + row.generalGovernment + row.other),
      `Le entrate del ${row.year} non tornano: ${row.total} vs ${row.contributions + row.generalGovernment + row.other}`
    );
  }

  for (const row of data.expenditure) {
    if (row.total == null) continue;
    assert.ok(row.total > 100_000_000_000 && row.total < 1_000_000_000_000, `Spesa pensionistica fuori scala nel ${row.year}: ${row.total}`);
  }

  const observedCohorts = data.cohorts.filter(row => !row.projected);
  const projectedCohorts = data.cohorts.filter(row => row.projected);
  assert.ok(observedCohorts.length > 0, "Manca almeno un anno di coorti osservate");
  assert.ok(projectedCohorts.length > 0, "Manca almeno un anno di coorti previste");
  assert.ok(
    Math.max(...observedCohorts.map(row => row.year)) < Math.min(...projectedCohorts.map(row => row.year)),
    "Le coorti previste devono seguire, non sovrapporsi, a quelle osservate"
  );
});

test("la pagina delle pensioni espone il mazzo di domande e il pannello interattivo", async () => {
  const html = await readFile(new URL("../public/pensioni.html", import.meta.url), "utf8");
  assert.match(html, /id="pensioni"/);
  assert.match(html, /id="value-mode-switch"/);
  assert.match(html, /id="pensions-deck"/);
  assert.match(html, /id="pensions-playground"/);
  assert.match(html, /id="pensions-playground-stage"/);
  assert.match(html, /id="pensions-playground-readout"/);
  assert.match(html, /id="pensions-playground-source"/);
  assert.match(html, /id="pension-chart"/, "la scheda fissa «Quanto pesano le pensioni?» deve vivere qui, non più su Analisi");
});

// Come per il debito: gli asset restano locali, ma la citazione deve poter puntare alla fonte
// reale. Questa pagina è costruita quasi tutta su Eurostat, non su BDAP.
test("il client non carica asset da servizi esterni sulla pagina delle pensioni", async () => {
  const html = await readFile(new URL("../public/pensioni.html", import.meta.url), "utf8");
  const loaded = [...html.matchAll(/<(?:link|script|img|iframe)[^>]*?(?:src|href)="([^"]+)"/g)].map(match => match[1]);
  for (const value of loaded) {
    assert.ok(value.startsWith("/") || value.startsWith("data:"), `asset non locale: ${value}`);
  }
});

test("la pagina delle pensioni cita Eurostat, non solo BDAP", async () => {
  const html = await readFile(new URL("../public/pensioni.html", import.meta.url), "utf8");
  const externalUrls = (html.match(/https:\/\/[^\s"']+/g) ?? []).map(value => new URL(value).hostname);
  for (const hostname of externalUrls) {
    assert.match(hostname, /(^|\.)(rgs\.mef\.gov\.it|ec\.europa\.eu|comesiamomessi\.it)$/, `fonte non dichiarata: ${hostname}`);
  }
  // Il collegamento alla fonte arriva dal componente header/footer condiviso,
  // pilotato dal placeholder: la pagina deve dichiararsi "eurostat".
  assert.match(html, /class="site-header" data-source="eurostat"/);
  assert.match(html, /Eurostat/, "Eurostat va nominata nel testo, non solo nei link");
});
