import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { enrichCatalog, normalizeDataset } from "../scripts/sync-catalog.ts";
import { siteSource } from "../scripts/site-modules.ts";

const fixture = {
  id: "dataset-1",
  name: "rendiconto_test",
  title: "Rendiconto Pubblicato - Serie storica - Spese per Missione",
  notes: "Dati di Spesa dal 2019 al 2024 - [RND_TEST_001]",
  metadata_created: "2024-01-01T00:00:00",
  metadata_modified: "2025-01-01T00:00:00",
  tags: [{ display_name: "Spesa" }],
  groups: [{ name: "181_rendiconto" }],
  resources: [
    { name: "Dati.csv", format: "csv", mimetype: "text/csv", size: "1024", url: "http://bdap-opendata.rgs.mef.gov.it/data.csv" },
    { name: "Sito esterno", format: "HTML", url: "https://example.com/not-allowed" }
  ]
};

test("normalizza i metadati e distingue le inferenze", () => {
  const dataset = normalizeDataset(fixture);
  assert.equal(dataset.theme, "Rendiconto");
  assert.equal(dataset.contentType, "Spese");
  assert.equal(dataset.temporal.cadence, "Serie storica");
  assert.deepEqual(dataset.temporal.years, [2019, 2024]);
  assert.equal(dataset.code, "RND_TEST_001");
  assert.deepEqual(dataset.formats, ["CSV"]);
});

test("mantiene solo collegamenti a domini ufficiali MEF e forza HTTPS", () => {
  const dataset = normalizeDataset(fixture);
  assert.equal(dataset.resources.length, 1);
  assert.match(dataset.resources[0].url, /^https:\/\/bdap-opendata\.rgs\.mef\.gov\.it/);
  assert.match(dataset.apiUrl, /^https:\/\/bdap-opendata\.rgs\.mef\.gov\.it/);
});

test("lo snapshot locale non contiene duplicati o fonti dati esterne", async () => {
  const catalog = JSON.parse(await readFile(new URL("../public/data/catalog.json", import.meta.url), "utf8"));
  const ids = catalog.datasets.map(dataset => dataset.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.match(catalog.source.apiUrl, /^https:\/\/bdap-opendata\.rgs\.mef\.gov\.it/);
  assert.equal(catalog.quality.searchableDatasetCount, catalog.datasets.length);
  assert.equal(catalog.stats.totalFamilies, catalog.families.length);
  assert.ok(catalog.families.length < catalog.datasets.length);
  assert.equal(
    catalog.stats.themes.reduce((sum, theme) => sum + theme.count, 0),
    catalog.datasets.length
  );
  for (const dataset of catalog.datasets) {
    assert.match(dataset.apiUrl, /^https:\/\/bdap-opendata\.rgs\.mef\.gov\.it/);
    for (const resource of dataset.resources) assert.match(new URL(resource.url).hostname, /(^|\.)rgs\.mef\.gov\.it$/);
  }
});

test("l'atlante copre tutti i temi e cita solo prodotti presenti", async () => {
  const [catalog, atlas] = await Promise.all([
    readFile(new URL("../public/data/catalog.json", import.meta.url), "utf8").then(JSON.parse),
    readFile(new URL("../public/data/atlas.json", import.meta.url), "utf8").then(JSON.parse)
  ]);
  assert.deepEqual(new Set(atlas.profiles.map(profile => profile.theme)), new Set(catalog.stats.themes.map(theme => theme.name)));
  const codes = new Set(catalog.datasets.map(dataset => dataset.code).filter(Boolean));
  for (const profile of atlas.profiles) {
    assert.ok(profile.grain && profile.measures.length && profile.keys.length && profile.limit);
    for (const code of profile.evidence) assert.ok(codes.has(code), `Codice atlante non trovato: ${code}`);
  }
});

test("il client non carica dati o asset da servizi esterni", async () => {
  for (const page of ["index.html", "catalogo.html"]) {
    const html = await readFile(new URL(`../public/${page}`, import.meta.url), "utf8");
    const externalUrls = html.match(/https:\/\/[^\s\"']+/g) ?? [];
    for (const value of externalUrls) {
      // schema.org è l'identificatore del vocabolario JSON-LD, non un asset caricato.
      assert.match(new URL(value).hostname, /(^|\.)(rgs\.mef\.gov\.it|comesiamomessi\.it|schema\.org)$/, `${page}: ${value}`);
    }
    // Il collegamento alla fonte ufficiale arriva dal componente condiviso (data-source).
    assert.match(html, /class="site-header" data-source="mef"/, `${page} deve dichiarare la fonte MEF`);
  }
  const app = siteSource();
  assert.ok(app.includes("bdap-opendata.rgs.mef.gov.it"), "il componente deve linkare BDAP");
  assert.ok(app.includes("ec.europa.eu/eurostat"), "il componente deve linkare Eurostat");
});

test("collassa mese, territorio e anno in famiglie di prodotto", () => {
  const first = normalizeDataset({
    ...fixture,
    id: "a",
    code: undefined,
    notes: "[PBS_SPE_M01_MISS_001]",
    title: "2025/01 - Pagamenti Bilancio dello Stato per Missione"
  });
  const second = normalizeDataset({
    ...fixture,
    id: "b",
    code: undefined,
    notes: "[PBS_SPE_M02_MISS_001]",
    title: "2025/02 - Pagamenti Bilancio dello Stato per Missione"
  });
  const catalog = enrichCatalog({ datasets: [first, second] });
  assert.equal(catalog.families.length, 1);
  assert.equal(catalog.families[0].datasetCount, 2);
  assert.equal(first.familyId, "PBS_SPE_MXX_MISS_001");
});
