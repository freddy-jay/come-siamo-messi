import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { buildCatalogIndex, enrichCatalog, normalizeDataset, syncCatalog, type CkanDataset } from "../scripts/sync-catalog.ts";
import { siteSource } from "../scripts/site-modules.ts";
import { isCatalogIndexSnapshot, isCatalogSnapshot, isAtlasSnapshot, type CatalogSnapshot, type AtlasSnapshot } from "../src/site/types.ts";
import { SnapshotShapeError, SourceUnavailableError } from "../scripts/errors.ts";
import { must } from "../src/site/errors.ts";
import { SITE_ORIGIN } from "../scripts/site.ts";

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

// L'host giusto non basta: con uno schema javascript: o data: l'indirizzo resta eseguibile in un href,
// perché assegnare "https:" a uno schema non speciale non ha effetto.
void test("scarta i collegamenti con l'host ufficiale ma uno schema diverso da http e https", () => {
  const hostile = ["javascript://bdap-opendata.rgs.mef.gov.it/%0aalert(1)", "data://bdap-opendata.rgs.mef.gov.it/x", "ftp://bdap-opendata.rgs.mef.gov.it/x"];
  const dataset = normalizeDataset({ ...fixture, resources: hostile.map(url => ({ name: "Ostile", format: "csv", url })) });
  assert.deepEqual(dataset.resources, []);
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
    for (const resource of dataset.resources) {
      assert.equal(new URL(resource.url).protocol, "https:");
      assert.match(new URL(resource.url).hostname, /(^|\.)rgs\.mef\.gov\.it$/);
    }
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
    ["../public/catalogo.html", "Da dove vengono i numeri?", "it"],
    ["../public/en/catalogo.html", "Where do the numbers come from?", "en"]
  ] as const) {
    const html = await readFile(new URL(page, import.meta.url), "utf8");
    assert.equal(/<h1[^>]*>([^<]*)<\/h1>/.exec(html)?.[1], title, `${page}: il titolo è una domanda`);
    assert.ok(html.indexOf('class="home-lead"') < html.indexOf('id="search"'), `${page}: la risposta viene prima della ricerca`);
    assert.match(html, /<details class="page-detail" id="catalogo">/, `${page}: il catalogo BDAP resta facoltativo`);
    const form = must(/<form class="catalog-tools"[\s\S]*?<\/form>/.exec(html)?.[0], `${page}: il modulo del catalogo`);
    const filters = must(/<details class="catalog-filters">[\s\S]*?<\/details>/.exec(form)?.[0], `${page}: i filtri stanno in un dettaglio`);
    for (const id of ["theme-strip", "content-filter", "theme-filter", "cadence-filter"])
      assert.match(filters, new RegExp(`id="${id}"`), `${page}: #${id} dentro i filtri`);
    assert.doesNotMatch(form.replace(filters, ""), /<select/, `${page}: fuori dal dettaglio resta solo la ricerca`);
    const atlas = must(/<details class="page-detail" id="atlante">[\s\S]*?<\/details>/.exec(html)?.[0], `${page}: il dettaglio dell'atlante (${lang})`);
    assert.match(atlas, /<div class="atlas-grid" id="atlas-grid"><\/div>/, `${page}: le schede dell’atlante nel dettaglio`);
  }
});

void test("il client non carica dati o asset da servizi esterni", async () => {
  for (const page of ["index.html", "catalogo.html"]) {
    const html = await readFile(new URL(`../public/${page}`, import.meta.url), "utf8");
    // I link alle fonti sono navigazione, non richieste automatiche. Gli asset restano locali.
    const resources = [...html.matchAll(/<(?:script|img|link)\b[^>]*\b(?:src|href)="([^"]+)"/g)];
    for (const resource of resources) {
      const value = must(resource[1], "URL della risorsa");
      if (!value.startsWith("http")) continue;
      assert.equal(new URL(value).hostname, new URL(SITE_ORIGIN).hostname, `${page}: ${value}`);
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

// I dataset che la ricerca anonima non restituisce: package_list li elenca e package_show li
// conosce, package_search li salta. `show` decide come risponde package_show a ognuno (un errore di
// rete, una Response, oppure null per il record così com'è).
interface StubExtras {
  readonly outOfSearch?: ReadonlySet<string>;
  readonly show?: (record: CkanDataset, attempt: number) => Response | Error | null;
}

function stubCkan(
  records: readonly CkanDataset[],
  pageSize: number,
  fault: (start: number, attempt: number) => Response | Error | null,
  extras: StubExtras = {}
): CkanStub {
  const { outOfSearch = new Set<string>(), show = () => null } = extras;
  const searchable = records.filter(record => !outOfSearch.has(record.id));
  const requested: string[] = [];
  const attempts = new Map<string, number>();
  const fetchImpl: typeof fetch = input => {
    const address = input instanceof URL ? input.href : typeof input === "string" ? input : input.url;
    requested.push(address);
    const url = new URL(address);
    if (url.pathname.endsWith("/package_list")) return Promise.resolve(Response.json({ help: "", success: true, result: records.map(record => record.id) }));
    const attempt = (attempts.get(address) ?? 0) + 1;
    attempts.set(address, attempt);
    if (url.pathname.endsWith("/package_show")) {
      const record = records.find(item => item.id === url.searchParams.get("id"));
      if (record === undefined) return Promise.resolve(Response.json({ help: "", success: false, error: { message: "Not found", __type: "Not Found Error" } }));
      const outcome = show(record, attempt);
      if (outcome instanceof Error) return Promise.reject(outcome);
      return Promise.resolve(outcome ?? Response.json({ help: "", success: true, result: record }));
    }
    const start = Number(url.searchParams.get("start"));
    const failure = fault(start, attempt);
    if (failure instanceof Error) return Promise.reject(failure);
    if (failure !== null) return Promise.resolve(failure);
    return Promise.resolve(
      Response.json({ help: "", success: true, result: { count: searchable.length, results: searchable.slice(start, start + pageSize) } })
    );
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

// Il catalogo scritto da syncCatalog, riletto dal file con la guardia: quello che finisce sul sito.
async function syncedCatalog(
  records: readonly CkanDataset[],
  extras: StubExtras
): Promise<{ readonly catalog: CatalogSnapshot; readonly written: CatalogSnapshot; readonly network: CkanStub }> {
  const network = stubCkan(records, 3, () => null, extras);
  const output = join(await mkdtemp(join(tmpdir(), "catalog-")), "catalog.json");
  const catalog = await syncCatalog({
    pageSize: 3,
    concurrency: 2,
    output,
    fetchOptions: { fetchImpl: network.fetchImpl, baseDelayMs: 0, log: () => undefined }
  });
  const written: unknown = JSON.parse(await readFile(output, "utf8"));
  assert.ok(isCatalogSnapshot(written));
  return { catalog, written, network };
}

const shownRequests = (network: CkanStub): string[] => network.requested.filter(address => address.includes("package_show")).sort();

void test("syncCatalog recupera con package_show i dataset pubblici che package_search salta", async () => {
  const records = ckanRecords(7);
  const { catalog, written, network } = await syncedCatalog(records, { outOfSearch: new Set(["dataset-3", "dataset-6"]) });
  assert.equal(catalog.datasets.length, 7, "tutti e sette: due li ha recuperati package_show");
  assert.deepEqual(new Set(written.datasets.map(dataset => dataset.id)), new Set(records.map(record => record.id)));
  assert.equal(catalog.quality.apiIdentifierCount, 7);
  assert.equal(catalog.quality.searchableDatasetCount, 7);
  assert.equal(catalog.quality.unindexedIdentifiers, 0, "nessun identificatore è rimasto fuori");
  assert.equal(shownRequests(network).length, 2, "package_show solo per i due identificatori che la ricerca non ha restituito");
  assert.ok(shownRequests(network)[0]?.includes("id=dataset-3"));
  assert.ok(shownRequests(network)[1]?.includes("id=dataset-6"));
});

void test("syncCatalog lascia fuori i dataset privati o non attivi e dice quanti sono", async () => {
  const records = ckanRecords(7);
  const { catalog, written, network } = await syncedCatalog(records, {
    outOfSearch: new Set(["dataset-2", "dataset-5", "dataset-6"]),
    show: record => {
      if (record.id === "dataset-2") return Response.json({ help: "", success: true, result: { ...record, private: true } });
      if (record.id === "dataset-5") return Response.json({ help: "", success: true, result: { ...record, state: "deleted" } });
      return null;
    }
  });
  assert.deepEqual(
    new Set(written.datasets.map(dataset => dataset.id)),
    new Set(["dataset-1", "dataset-3", "dataset-4", "dataset-6", "dataset-7"]),
    "il privato e il non attivo restano fuori, il pubblico entra"
  );
  assert.equal(catalog.quality.apiIdentifierCount, 7);
  assert.equal(catalog.quality.searchableDatasetCount, 5);
  assert.equal(catalog.quality.unindexedIdentifiers, 2, "due identificatori di package_list non sono nel catalogo");
  assert.equal(catalog.quality.apiIdentifierCount - catalog.quality.searchableDatasetCount, catalog.quality.unindexedIdentifiers);
  assert.match(catalog.quality.note, /privat/, "la nota dice perché");
  assert.equal(shownRequests(network).length, 3);
});

void test("syncCatalog si ferma se un identificatore fuori dalla ricerca non si riesce a leggere, e non scrive niente", async () => {
  const records = ckanRecords(5);
  const network = stubCkan(records, 2, () => null, { outOfSearch: new Set(["dataset-3"]), show: record => (record.id === "dataset-3" ? TIMEOUT() : null) });
  const output = join(await mkdtemp(join(tmpdir(), "catalog-")), "catalog.json");
  await assert.rejects(
    syncCatalog({ pageSize: 2, concurrency: 1, output, fetchOptions: { fetchImpl: network.fetchImpl, baseDelayMs: 0, maxAttempts: 2, log: () => undefined } }),
    (error: unknown) => {
      assert.ok(error instanceof SourceUnavailableError);
      assert.ok(error.url.includes("package_show?id=dataset-3"), "l'errore dice quale dataset");
      assert.equal(error.attempts, 2);
      return true;
    }
  );
  await assert.rejects(readFile(output, "utf8"), /ENOENT/, "nessun catalogo che dichiara completo un elenco con un buco");
});

void test("syncCatalog si ferma se package_show risponde con un altro dataset", async () => {
  const records = ckanRecords(4);
  const network = stubCkan(records, 2, () => null, {
    outOfSearch: new Set(["dataset-2"]),
    show: () => Response.json({ help: "", success: true, result: { ...fixture, id: "dataset-99", name: "altro" } })
  });
  const output = join(await mkdtemp(join(tmpdir(), "catalog-")), "catalog.json");
  await assert.rejects(
    syncCatalog({ pageSize: 2, concurrency: 1, output, fetchOptions: { fetchImpl: network.fetchImpl, baseDelayMs: 0, log: () => undefined } }),
    (error: unknown) => error instanceof SnapshotShapeError && error.message.includes("dataset-99") && error.message.includes("dataset-2")
  );
  await assert.rejects(readFile(output, "utf8"), /ENOENT/);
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
