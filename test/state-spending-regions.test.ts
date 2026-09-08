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
  measureIds,
  AREAS,
  COUNTRY,
  REGION_COUNT,
  type SpendingCatalog,
  type SpendingCatalogDataset,
  type SpendingDatasetRef,
  type SpendingRow,
  type BuildSnapshotOptions
} from "../scripts/sync-state-spending-regions.ts";
import { isStateSpendingRegionsSnapshot } from "../src/site/types.ts";

const URL_2023 = "https://bdap-opendata.rgs.mef.gov.it/SpodCkanApi/api/3/datastore/dump/75132685-9595-45d1-882d-80a912ca017b.csv";

void test("accetta solo HTTPS su rgs.mef.gov.it, senza credenziali, porte o domini simili", () => {
  assert.equal(officialDataUrl(URL_2023).href, URL_2023);
  for (const url of [
    URL_2023.replace("https:", "http:"),
    URL_2023.replace("rgs.mef.gov.it", "rgs.mef.gov.it.evil.test"),
    URL_2023.replace("https://", "https://user:pw@"),
    "https://bdap-opendata.rgs.mef.gov.it:8443/x.csv"
  ])
    assert.throws(() => officialDataUrl(url), url);
});

void test("selectDatasets prende un dataset per anno dal catalogo, con CSV ufficiale e data di osservazione", () => {
  const datasetA: SpendingCatalogDataset = {
    id: "a",
    title: "2023 - Territorio destinatario finale della spesa consolidata - Spesa Statale Regionalizzata",
    description: "Quote regionalizzate. - Dati osservati al 03/09/2025. - [X]",
    resources: [
      { format: "PDF", url: "https://bdap-opendata.rgs.mef.gov.it/x.pdf" },
      { format: "CSV", url: URL_2023 }
    ]
  };
  const datasetB: SpendingCatalogDataset = {
    id: "b",
    title: "2022 - Territorio destinatario finale della spesa consolidata - Spesa Statale Regionalizzata",
    description: "",
    resources: [{ format: "CSV", url: URL_2023.replace("75132685", "00000000") }]
  };
  const datasetC: SpendingCatalogDataset = {
    id: "c",
    title: "2023 - Distribuzione territoriale della spesa del bilancio dello Stato - Spesa Statale Regionalizzata",
    resources: [{ format: "CSV", url: URL_2023 }]
  };
  const catalog: SpendingCatalog = { datasets: [datasetA, datasetB, datasetC] };
  const selected = selectDatasets(catalog);
  assert.deepEqual(
    selected.map(item => [item.year, item.observedAt]),
    [
      [2022, null],
      [2023, "2025-09-03"]
    ]
  );
  assert.throws(() => selectDatasets({ datasets: [{ ...datasetA, resources: [] }] }), /CSV/);
  assert.throws(() => selectDatasets({ datasets: [datasetA, datasetA] }), /duplicati/);
  assert.throws(() => selectDatasets({ datasets: [{ ...datasetA, resources: [{ format: "CSV", url: "https://evil.test/x.csv" }] }] }), /non ufficiale/);
});

const csv = (year: number, rows: readonly (readonly [string, string, string])[]): string =>
  [
    '"Anno di Interesse";"Territorio";"Tipo Misura";"Importo"',
    ...rows.map(([territory, measure, value]) => `"${year}";"${territory}";"${measure}";"${value}"`)
  ].join("\n");

void test("parseRegionalSpending legge le tre misure pubblicate e scarta la spesa per chilometro quadrato", () => {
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

function fixture(): BuildSnapshotOptions {
  const regions: readonly string[] = [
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
  const years: readonly number[] = [2019, 2020, 2021, 2022, 2023];
  const datasets: SpendingDatasetRef[] = years.map((year): SpendingDatasetRef => ({
    year,
    id: `d${year}`,
    title: `${year} - Territorio destinatario finale della spesa consolidata - Spesa Statale Regionalizzata`,
    url: URL_2023,
    observedAt: "2025-09-03"
  }));
  const rowsByYear: Record<string, readonly SpendingRow[]> = Object.fromEntries(
    years.map((year): readonly [string, readonly SpendingRow[]] => [
      `${year}`,
      [...regions, ...AREAS, COUNTRY].flatMap((territory, index): SpendingRow[] =>
        measureIds().map((measure): SpendingRow => ({ territory, measure, value: 1000 + index + year - 2019 }))
      )
    ])
  );
  return { datasets, rowsByYear };
}

// Le tre funzioni sotto leggono un JSON generico senza cast: servono solo ai test che
// rompono di proposito uno snapshot valido per controllare che validateSnapshot se ne accorga.
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isUnknownArray(value: unknown): value is readonly unknown[] {
  return Array.isArray(value);
}

function recordField(source: Record<string, unknown>, key: string): Record<string, unknown> {
  const field = source[key];
  assert.ok(isRecord(field), `${key} non è un oggetto`);
  return field;
}

void test("ogni misura dichiarata in MEASURES viene validata, senza elenchi paralleli", () => {
  const snapshot = buildSnapshot(fixture());
  // Una misura per volta: se la validazione ripercorresse un elenco scritto a mano invece
  // dell'oggetto MEASURES, una misura aggiunta e dimenticata resterebbe senza controlli.
  for (const measure of measureIds()) {
    const broken: unknown = JSON.parse(JSON.stringify(snapshot));
    assert.ok(isRecord(broken));
    const territories = broken["territories"];
    assert.ok(isUnknownArray(territories));
    const lazio = territories.find((territory): territory is Record<string, unknown> => isRecord(territory) && territory["name"] === "LAZIO");
    assert.ok(lazio);
    // Si riscrive values senza quella misura invece di cancellarla: una delete su chiave
    // calcolata è vietata dalle regole di casa.
    lazio["values"] = Object.fromEntries(Object.entries(recordField(lazio, "values")).filter(([key]) => key !== measure));
    assert.throws(() => {
      validateSnapshot(broken);
    }, /Misura mancante/);
  }
});

void test("buildSnapshot classifica regioni, ripartizioni e Italia e validateSnapshot rifiuta buchi e fonti non ufficiali", () => {
  const snapshot = buildSnapshot(fixture());
  assert.equal(snapshot.territories.filter(territory => territory.kind === "region").length, REGION_COUNT);
  assert.equal(snapshot.territories.filter(territory => territory.kind === "area").length, AREAS.length);
  const country = snapshot.territories.find(territory => territory.kind === "country");
  assert.ok(country);
  assert.equal(country.name, COUNTRY);
  assert.deepEqual(snapshot.years, [2019, 2020, 2021, 2022, 2023]);

  const missing: unknown = JSON.parse(JSON.stringify(snapshot));
  assert.ok(isRecord(missing));
  const missingTerritories = missing["territories"];
  assert.ok(isUnknownArray(missingTerritories));
  const lazio = missingTerritories.find((territory): territory is Record<string, unknown> => isRecord(territory) && territory["name"] === "LAZIO");
  assert.ok(lazio);
  const lazioTotal = recordField(recordField(lazio, "values"), "total");
  delete lazioTotal["2021"];
  assert.throws(() => {
    validateSnapshot(missing);
  }, /Manca/);

  const foreign: unknown = JSON.parse(JSON.stringify(snapshot));
  assert.ok(isRecord(foreign));
  const foreignDatasets = recordField(foreign, "source")["datasets"];
  assert.ok(isUnknownArray(foreignDatasets));
  const foreignDataset = foreignDatasets[0];
  assert.ok(isRecord(foreignDataset));
  foreignDataset["url"] = "https://evil.test/x.csv";
  assert.throws(() => {
    validateSnapshot(foreign);
  }, /non ufficiale/);

  const gap: unknown = JSON.parse(JSON.stringify(snapshot));
  assert.ok(isRecord(gap));
  gap["years"] = [2019, 2020, 2022, 2023, 2024];
  assert.throws(() => {
    validateSnapshot(gap);
  }, /contigui/);
});

void test("lo snapshot locale è coerente, dichiara il perimetro (spesa dello Stato) e copre ogni regione per ogni anno", async () => {
  const snapshot: unknown = JSON.parse(await readFile(new URL("../public/data/state-spending-regions.json", import.meta.url), "utf8"));
  validateSnapshot(snapshot);
  assert.ok(isStateSpendingRegionsSnapshot(snapshot));
  for (const dataset of snapshot.source.datasets) assert.match(new URL(dataset.url).hostname, /(^|\.)rgs\.mef\.gov\.it$/);
  const latest = snapshot.years.at(-1);
  assert.ok(latest !== undefined);
  assert.ok(latest >= 2023);
  const italy = snapshot.territories.find(territory => territory.kind === "country");
  assert.ok(italy);
  const italyTotal = italy.values.total[latest];
  const italyPerCapita = italy.values.perCapita[latest];
  const italyGdpShare = italy.values.gdpShare[latest];
  assert.ok(italyTotal !== undefined && italyPerCapita !== undefined && italyGdpShare !== undefined);
  // La spesa dello Stato attribuita ai territori supera i 500 miliardi: un totale
  // più basso vuol dire unità o tavola cambiate.
  assert.ok(italyTotal > 500_000, `Italia ${latest}: ${italyTotal} milioni`);
  assert.ok(italyPerCapita > 5_000 && italyGdpShare > 10);
});
