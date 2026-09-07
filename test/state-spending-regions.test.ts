import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  officialDataUrl,
  selectDatasets,
  parseRegionalSpending,
  buildSnapshot,
  validateSnapshot,
  MEASURES,
  AREAS,
  COUNTRY,
  REGION_COUNT
} from "../scripts/sync-state-spending-regions.ts";

const URL_2023 = "https://bdap-opendata.rgs.mef.gov.it/SpodCkanApi/api/3/datastore/dump/75132685-9595-45d1-882d-80a912ca017b.csv";

test("accetta solo HTTPS su rgs.mef.gov.it, senza credenziali, porte o domini simili", () => {
  assert.equal(officialDataUrl(URL_2023).href, URL_2023);
  for (const url of [
    URL_2023.replace("https:", "http:"),
    URL_2023.replace("rgs.mef.gov.it", "rgs.mef.gov.it.evil.test"),
    URL_2023.replace("https://", "https://user:pw@"),
    "https://bdap-opendata.rgs.mef.gov.it:8443/x.csv"
  ])
    assert.throws(() => officialDataUrl(url), url);
});

test("selectDatasets prende un dataset per anno dal catalogo, con CSV ufficiale e data di osservazione", () => {
  const catalog = {
    datasets: [
      {
        id: "a",
        title: "2023 - Territorio destinatario finale della spesa consolidata - Spesa Statale Regionalizzata",
        description: "Quote regionalizzate. - Dati osservati al 03/09/2025. - [X]",
        resources: [
          { format: "PDF", url: "https://bdap-opendata.rgs.mef.gov.it/x.pdf" },
          { format: "CSV", url: URL_2023 }
        ]
      },
      {
        id: "b",
        title: "2022 - Territorio destinatario finale della spesa consolidata - Spesa Statale Regionalizzata",
        description: "",
        resources: [{ format: "CSV", url: URL_2023.replace("75132685", "00000000") }]
      },
      {
        id: "c",
        title: "2023 - Distribuzione territoriale della spesa del bilancio dello Stato - Spesa Statale Regionalizzata",
        resources: [{ format: "CSV", url: URL_2023 }]
      }
    ]
  };
  const selected = selectDatasets(catalog);
  assert.deepEqual(
    selected.map(item => [item.year, item.observedAt]),
    [
      [2022, null],
      [2023, "2025-09-03"]
    ]
  );
  assert.throws(() => selectDatasets({ datasets: [{ ...catalog.datasets[0], resources: [] }] }), /CSV/);
  assert.throws(() => selectDatasets({ datasets: [catalog.datasets[0], catalog.datasets[0]] }), /duplicati/);
  assert.throws(
    () => selectDatasets({ datasets: [{ ...catalog.datasets[0], resources: [{ format: "CSV", url: "https://evil.test/x.csv" }] }] }),
    /non ufficiale/
  );
});

const csv = (year, rows) =>
  [
    '"Anno di Interesse";"Territorio";"Tipo Misura";"Importo"',
    ...rows.map(([territory, measure, value]) => `"${year}";"${territory}";"${measure}";"${value}"`)
  ].join("\n");

test("parseRegionalSpending legge le tre misure pubblicate e scarta la spesa per chilometro quadrato", () => {
  const rows = parseRegionalSpending(
    csv(2023, [
      ["ABRUZZO", MEASURES.perCapita, "13232.01"],
      ["ABRUZZO", "Spesa Complessiva - per Kmq (Euro)", "1552589.36"],
      ["ITALIA", MEASURES.total, "777232.95"]
    ]),
    2023
  );
  assert.deepEqual(rows, [
    { territory: "ABRUZZO", measure: "perCapita", value: 13232.01 },
    { territory: "ITALIA", measure: "total", value: 777232.95 }
  ]);
  assert.throws(() => parseRegionalSpending(csv(2022, [["ABRUZZO", MEASURES.perCapita, "1"]]), 2023), /anno/);
  assert.throws(() => parseRegionalSpending(csv(2023, [["ABRUZZO", MEASURES.perCapita, "1,5"]]), 2023), /non riconosciuto/);
  assert.throws(() => parseRegionalSpending('"Anno";"Territorio";"Tipo Misura";"Importo"\n"2023";"ABRUZZO";"x";"1"', 2023), /Intestazione/);
});

function fixture() {
  const regions = [
    "ABRUZZO",
    "BASILICATA",
    "CALABRIA",
    "CAMPANIA",
    "EMILIA-ROMAGNA",
    "FRIULI-VENEZIA GIULIA",
    "LAZIO",
    "LIGURIA",
    "LOMBARDIA",
    "MARCHE",
    "MOLISE",
    "PIEMONTE",
    "PUGLIA",
    "SARDEGNA",
    "SICILIA",
    "TOSCANA",
    "TRENTINO-ALTO ADIGE/SÜDTIROL",
    "UMBRIA",
    "VALLE D'AOSTA/VALLÉE D'AOSTE",
    "VENETO"
  ];
  const years = [2019, 2020, 2021, 2022, 2023];
  const datasets = years.map(year => ({
    year,
    id: `d${year}`,
    title: `${year} - Territorio destinatario finale della spesa consolidata - Spesa Statale Regionalizzata`,
    url: URL_2023,
    observedAt: "2025-09-03"
  }));
  const rowsByYear = Object.fromEntries(
    years.map(year => [
      year,
      [...regions, ...AREAS, COUNTRY].flatMap((territory, index) =>
        Object.keys(MEASURES).map(measure => ({ territory, measure, value: 1000 + index + year - 2019 }))
      )
    ])
  );
  return { datasets, rowsByYear };
}

test("buildSnapshot classifica regioni, ripartizioni e Italia e validateSnapshot rifiuta buchi e fonti non ufficiali", () => {
  const snapshot = buildSnapshot(fixture());
  assert.equal(snapshot.territories.filter(territory => territory.kind === "region").length, REGION_COUNT);
  assert.equal(snapshot.territories.filter(territory => territory.kind === "area").length, AREAS.length);
  assert.equal(snapshot.territories.find(territory => territory.kind === "country").name, COUNTRY);
  assert.deepEqual(snapshot.years, [2019, 2020, 2021, 2022, 2023]);
  const missing = structuredClone(snapshot);
  delete missing.territories.find(territory => territory.name === "LAZIO").values.total[2021];
  assert.throws(() => validateSnapshot(missing), /Manca/);
  const foreign = structuredClone(snapshot);
  foreign.source.datasets[0].url = "https://evil.test/x.csv";
  assert.throws(() => validateSnapshot(foreign), /non ufficiale/);
  const gap = structuredClone(snapshot);
  gap.years = [2019, 2020, 2022, 2023, 2024];
  assert.throws(() => validateSnapshot(gap), /contigui/);
});

test("lo snapshot locale è coerente, dichiara il perimetro (spesa dello Stato) e copre ogni regione per ogni anno", async () => {
  const snapshot = JSON.parse(await readFile(new URL("../public/data/state-spending-regions.json", import.meta.url), "utf8"));
  validateSnapshot(snapshot);
  for (const dataset of snapshot.source.datasets) assert.match(new URL(dataset.url).hostname, /(^|\.)rgs\.mef\.gov\.it$/);
  assert.ok(snapshot.years.at(-1) >= 2023);
  const italy = snapshot.territories.find(territory => territory.kind === "country");
  const latest = snapshot.years.at(-1);
  // La spesa dello Stato attribuita ai territori supera i 500 miliardi: un totale
  // più basso vuol dire unità o tavola cambiate.
  assert.ok(italy.values.total[latest] > 500_000, `Italia ${latest}: ${italy.values.total[latest]} milioni`);
  assert.ok(italy.values.perCapita[latest] > 5_000 && italy.values.gdpShare[latest] > 10);
});
