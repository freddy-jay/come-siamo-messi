import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { buildCatalogIndex, enrichCatalog, normalizeDataset, type CkanDataset } from "../scripts/sync-catalog.ts";
import { siteSource } from "../scripts/site-modules.ts";
import { isCatalogIndexSnapshot, isCatalogSnapshot, isAtlasSnapshot, type CatalogSnapshot, type AtlasSnapshot } from "../src/site/types.ts";
import { SnapshotShapeError } from "../scripts/errors.ts";
import { must } from "../src/site/errors.ts";

const fixture: CkanDataset = {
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
} as const;

async function readCatalogSnapshot(): Promise<CatalogSnapshot> {
  const path = "public/data/catalog.json";
  const parsed: unknown = JSON.parse(await readFile(new URL(`../${path}`, import.meta.url), "utf8"));
  if (!isCatalogSnapshot(parsed)) throw new SnapshotShapeError(path, "Snapshot catalog.json non nella forma attesa");
  return parsed;
}

async function readAtlasSnapshot(): Promise<AtlasSnapshot> {
  const path = "public/data/atlas.json";
  const parsed: unknown = JSON.parse(await readFile(new URL(`../${path}`, import.meta.url), "utf8"));
  if (!isAtlasSnapshot(parsed)) throw new SnapshotShapeError(path, "Snapshot atlas.json non nella forma attesa");
  return parsed;
}

void test("normalizza i metadati e distingue le inferenze", () => {
  const dataset = normalizeDataset(fixture);
  assert.equal(dataset.theme, "Rendiconto");
  assert.equal(dataset.contentType, "Spese");
  assert.equal(dataset.temporal.cadence, "Serie storica");
  assert.deepEqual(dataset.temporal.years, [2019, 2024]);
  assert.equal(dataset.code, "RND_TEST_001");
  assert.deepEqual(dataset.formats, ["CSV"]);
});

void test("mantiene solo collegamenti a domini ufficiali MEF e forza HTTPS", () => {
  const dataset = normalizeDataset(fixture);
  assert.equal(dataset.resources.length, 1);
  const resource = must(dataset.resources[0], "dataset.resources[0]");
  assert.match(resource.url, /^https:\/\/bdap-opendata\.rgs\.mef\.gov\.it/);
  assert.match(dataset.apiUrl, /^https:\/\/bdap-opendata\.rgs\.mef\.gov\.it/);
});

void test("lo snapshot locale non contiene duplicati o fonti dati esterne", async () => {
  const catalog = await readCatalogSnapshot();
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

void test("l'atlante copre tutti i temi e cita solo prodotti presenti", async () => {
  const [catalog, atlas] = await Promise.all([readCatalogSnapshot(), readAtlasSnapshot()]);
  assert.deepEqual(new Set(atlas.profiles.map(profile => profile.theme)), new Set(catalog.stats.themes.map(theme => theme.name)));
  const codes = new Set(catalog.datasets.map(dataset => dataset.code).filter(Boolean));
  for (const profile of atlas.profiles) {
    assert.ok(profile.grain && profile.measures.length && profile.keys.length && profile.limit);
    for (const code of profile.evidence) assert.ok(codes.has(code), `Codice atlante non trovato: ${code}`);
  }
});

// /catalogo resta fuori dal menu (lo linka il piè di pagina), ma il suo titolo è una domanda come
// quello di ogni altra pagina, e i conteggi dello snapshot la seguono subito. Sotto, la ricerca
// resta aperta mentre temi, contenuto e copertura stanno in un dettaglio, e le dieci schede
// dell'atlante in un altro: sul telefono la pagina passava da 25 schermate a 14.
void test("il catalogo apre con una domanda, e filtri e atlante stanno a un tocco", async () => {
  for (const [page, title, lang] of [
    ["../public/catalogo.html", "Quali dati pubblica il MEF?", "it"],
    ["../public/en/catalogo.html", "What data does the MEF publish?", "en"]
  ] as const) {
    const html = await readFile(new URL(page, import.meta.url), "utf8");
    assert.equal(/<h1[^>]*>([^<]*)<\/h1>/.exec(html)?.[1], title, `${page}: il titolo è una domanda`);
    assert.ok(html.indexOf('id="dataset-count"') < html.indexOf('id="search"'), `${page}: i conteggi vengono prima della ricerca`);
    const form = must(/<form class="catalog-tools"[\s\S]*?<\/form>/.exec(html)?.[0], `${page}: il modulo del catalogo`);
    const filters = must(/<details class="catalog-filters">[\s\S]*?<\/details>/.exec(form)?.[0], `${page}: i filtri stanno in un dettaglio`);
    for (const id of ["theme-strip", "content-filter", "theme-filter", "cadence-filter"])
      assert.match(filters, new RegExp(`id="${id}"`), `${page}: #${id} dentro i filtri`);
    assert.doesNotMatch(form.replace(filters, ""), /<select/, `${page}: fuori dal dettaglio resta solo la ricerca`);
    const atlas = must(/<section class="atlas-section" id="atlante">[\s\S]*?<\/section>/.exec(html)?.[0], `${page}: la sezione dell'atlante`);
    assert.match(
      atlas,
      /<details class="page-detail">\s*<summary>[^<]+<\/summary>\s*<div class="atlas-grid" id="atlas-grid"><\/div>\s*<\/details>/,
      `${page}: le schede dell'atlante in un dettaglio (${lang})`
    );
  }
  // Chi arriva da «Atlante dei sistemi» (/catalogo#atlante) trova le schede aperte, e le ritrova
  // aperte se le ha richiuse e tocca di nuovo quel link: l'ancora è la stessa, niente hashchange.
  const catalog = await readFile(new URL("../src/site/app/catalog.ts", import.meta.url), "utf8");
  assert.match(catalog, /window\.location\.hash === "#atlante"\) details\.open = true/);
  assert.match(catalog, /addEventListener\("hashchange", openOnAnchor\)/);
  assert.match(catalog, /closest\('a\[href\$="#atlante"\]'\)\) details\.open = true/);
});

void test("il client non carica dati o asset da servizi esterni", async () => {
  for (const page of ["index.html", "catalogo.html"]) {
    const html = await readFile(new URL(`../public/${page}`, import.meta.url), "utf8");
    const externalUrls = html.match(/https:\/\/[^\s"']+/g) ?? [];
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

void test("collassa mese, territorio e anno in famiglie di prodotto", () => {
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
  const enriched = enrichCatalog({ datasets: [first, second] });
  assert.equal(enriched.families.length, 1);
  const family = must(enriched.families[0], "enriched.families[0]");
  assert.equal(family.datasetCount, 2);
  assert.equal(first.familyId, "PBS_SPE_MXX_MISS_001");
});

// Il segnaposto della ricerca suggerisce delle parole: ognuna deve trovare almeno una famiglia,
// con la stessa regola della pagina. «stipendi» ne trovava zero, e chi la provava vedeva il
// catalogo vuoto alla prima ricerca.
void test("ogni parola suggerita dal segnaposto della ricerca trova almeno una famiglia", async () => {
  const catalog = await readCatalogSnapshot();
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "document", { value: { documentElement: { lang: "it" } }, configurable: true, writable: true });
  try {
    const { catalogSearchTokens, matchesCatalogSearch } = await import("../src/site/app/catalog.ts");
    for (const page of ["public/catalogo.html", "public/en/catalogo.html"]) {
      const html = await readFile(new URL(`../${page}`, import.meta.url), "utf8");
      const placeholder = must(/<input id="search"[^>]*placeholder="([^"]+)"/.exec(html)?.[1], `segnaposto della ricerca in ${page}`);
      const terms = must(placeholder.split(":")[1], `parole dopo i due punti in ${page}`)
        .replace(/…/g, "")
        .split(",")
        .map(term => term.trim())
        .filter(Boolean);
      assert.ok(terms.length >= 2, `${page}: il segnaposto deve suggerire almeno due parole`);
      for (const term of terms) {
        const tokens = catalogSearchTokens(term);
        const found = catalog.families.filter(family => matchesCatalogSearch(tokens, family, family.cadences)).length;
        assert.ok(found >= 1, `${page}: «${term}» non trova nessuna famiglia`);
      }
    }
  } finally {
    if (descriptor) Object.defineProperty(globalThis, "document", descriptor);
    else Reflect.deleteProperty(globalThis, "document");
  }
});

// /catalogo disegna il primo schermo da catalog-families.json: il ritaglio deve essere proprio quello
// che sync-catalog.ts ricava da catalog.json (stesse famiglie, stessi conteggi), senza le pubblicazioni.
void test("catalog-families.json è il catalogo senza le pubblicazioni", async () => {
  const path = "public/data/catalog-families.json";
  const parsed: unknown = JSON.parse(await readFile(new URL(`../${path}`, import.meta.url), "utf8"));
  if (!isCatalogIndexSnapshot(parsed)) throw new SnapshotShapeError(path, "Snapshot catalog-families.json non nella forma attesa");
  assert.ok(!("datasets" in parsed), "il ritaglio non porta le pubblicazioni");
  assert.deepEqual(parsed, buildCatalogIndex(await readCatalogSnapshot()));
  // Nel budget di una pagina (60 KB compressi): con catalog.json intero erano più di 500 KB.
  assert.ok(gzipSync(JSON.stringify(parsed)).length < 60_000);
});
