import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { enrichCatalog, normalizeDataset, syncCatalog, type CkanDataset } from "../scripts/sync-catalog.ts";
import { siteSource } from "../scripts/site-modules.ts";
import { isCatalogSnapshot, isAtlasSnapshot, type CatalogSnapshot, type AtlasSnapshot } from "../src/site/types.ts";
import { SnapshotShapeError, SourceUnavailableError } from "../scripts/errors.ts";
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

// Un BDAP finto per syncCatalog: package_list e package_search sui record dati. Il terzo
// argomento decide come sbaglia una richiesta (pagina che comincia a `start`, numero del
// tentativo): una Response o un errore di rete al posto della pagina, oppure null per rispondere
// bene. Nessuna rete e, con baseDelayMs a zero, nessuna attesa.
interface CkanStub {
  readonly fetchImpl: typeof fetch;
  readonly requested: string[];
}

function stubCkan(records: readonly CkanDataset[], pageSize: number, fault: (start: number, attempt: number) => Response | Error | null): CkanStub {
  const requested: string[] = [];
  const attempts = new Map<string, number>();
  const fetchImpl: typeof fetch = input => {
    const address = input instanceof URL ? input.href : typeof input === "string" ? input : input.url;
    requested.push(address);
    const url = new URL(address);
    if (url.pathname.endsWith("/package_list")) return Promise.resolve(Response.json({ help: "", success: true, result: records.map(record => record.id) }));
    const start = Number(url.searchParams.get("start"));
    const attempt = (attempts.get(address) ?? 0) + 1;
    attempts.set(address, attempt);
    const failure = fault(start, attempt);
    if (failure instanceof Error) return Promise.reject(failure);
    if (failure !== null) return Promise.resolve(failure);
    return Promise.resolve(Response.json({ help: "", success: true, result: { count: records.length, results: records.slice(start, start + pageSize) } }));
  };
  return { fetchImpl, requested };
}

const ckanRecords = (count: number): CkanDataset[] =>
  Array.from({ length: count }, (_, index) => ({ ...fixture, id: `dataset-${index + 1}`, name: `rendiconto_test_${index + 1}` }));

// Quello che BDAP restituisce con stato 200 quando un'operazione dell'API fallisce.
const CKAN_FAILURE = { help: "", success: false, error: { message: "Search Query Error", __type: "Search Query Error" } } as const;
const TIMEOUT = (): DOMException => new DOMException("The operation was aborted due to timeout", "TimeoutError");

void test("syncCatalog ritenta le pagine appese o con la busta d'errore e scrive un catalogo valido", async () => {
  const network = stubCkan(ckanRecords(7), 3, (start, attempt) => {
    if (start === 3 && attempt === 1) return TIMEOUT();
    if (start === 6 && attempt <= 2) return Response.json(CKAN_FAILURE);
    return null;
  });
  const output = join(await mkdtemp(join(tmpdir(), "catalog-")), "catalog.json");
  const logs: string[] = [];
  const catalog = await syncCatalog({
    pageSize: 3,
    concurrency: 2,
    output,
    fetchOptions: {
      fetchImpl: network.fetchImpl,
      baseDelayMs: 0,
      log: message => {
        logs.push(message);
      }
    }
  });
  assert.equal(catalog.datasets.length, 7);
  assert.equal(catalog.quality.apiIdentifierCount, 7);
  const written: unknown = JSON.parse(await readFile(output, "utf8"));
  assert.ok(isCatalogSnapshot(written));
  assert.equal(written.datasets.length, 7);
  assert.equal(logs.length, 3, "un tentativo ripetuto per la pagina 3 e due per la pagina 6");
  assert.equal(network.requested.filter(address => address.includes("start=3")).length, 2);
  assert.equal(network.requested.filter(address => address.includes("start=6")).length, 3);
  assert.match(logs.join("\n"), /Search Query Error/, "il log dice che cosa ha risposto BDAP");
});

void test("syncCatalog si ferma alla prima pagina che esaurisce i tentativi: niente altre richieste e niente file", async () => {
  const network = stubCkan(ckanRecords(10), 2, start => (start === 2 ? TIMEOUT() : null));
  const output = join(await mkdtemp(join(tmpdir(), "catalog-")), "catalog.json");
  await assert.rejects(
    syncCatalog({ pageSize: 2, concurrency: 1, output, fetchOptions: { fetchImpl: network.fetchImpl, baseDelayMs: 0, maxAttempts: 3, log: () => undefined } }),
    (error: unknown) => {
      assert.ok(error instanceof SourceUnavailableError);
      assert.ok(error.url.includes("start=2"), "l'errore dice quale pagina");
      assert.equal(error.attempts, 3);
      assert.match(error.message, /timeout/);
      return true;
    }
  );
  const pages = network.requested.filter(address => address.includes("package_search"));
  assert.equal(pages.length, 1 + 3, "la pagina 0 e i tre tentativi della pagina 2, poi basta");
  assert.ok(!pages.some(address => /start=[468]$/.test(address)), "le pagine dopo quella caduta non partono");
  await assert.rejects(readFile(output, "utf8"), /ENOENT/, "nessun catalogo a metà");
});

void test("syncCatalog non ritenta una risposta CKAN valida ma senza success: è un cambio dell'API", async () => {
  const network = stubCkan(ckanRecords(4), 2, () => Response.json({ help: "", result: { results: [] } }));
  const output = join(await mkdtemp(join(tmpdir(), "catalog-")), "catalog.json");
  await assert.rejects(
    syncCatalog({ pageSize: 2, concurrency: 1, output, fetchOptions: { fetchImpl: network.fetchImpl, baseDelayMs: 0, log: () => undefined } }),
    (error: unknown) => error instanceof SnapshotShapeError && error.message.includes("success: true")
  );
  assert.equal(network.requested.filter(address => address.includes("package_search")).length, 1);
});
