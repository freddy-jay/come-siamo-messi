import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { MAIN_PAGES, SIDE_FEATURES, type MainPageId, type SideFeatureId, type StartEntry, snapshotPaths, startPath } from "../src/site/page-start.ts";
import { SNAPSHOTS } from "../src/site/snapshots.ts";
import { emittedPath, readSiteModule, siteModules } from "../scripts/site-modules.ts";
import { must } from "../src/site/errors.ts";
import {
  LOADER_END,
  LOADER_START,
  PRELOADS_END,
  PRELOADS_START,
  loaderModules,
  pageLanguage,
  pagePreloads,
  sitePages,
  withPreloads
} from "../scripts/build-preloads.ts";
import { siteVersion, withVersion } from "../scripts/version-modules.ts";

// I precarichi nella testata di ogni pagina sono scritti da scripts/build-preloads.ts a partire
// da src/site/page-start.ts e dagli import dei moduli emessi: questi controlli dicono quando una
// pagina non è più allineata (si rimedia con `npm run build:site && node scripts/build-preloads.ts`)
// e quando la tabella di page-start.ts non dice più la verità sul codice che chiede i dati.
const root = new URL("../", import.meta.url);
const readText = (path: string): string => readFileSync(new URL(path, root), "utf8");

void test("ogni pagina ha i precarichi rigenerati da scripts/build-preloads.ts", () => {
  for (const page of sitePages()) {
    const html = readText(`public/${page}`);
    assert.ok(html.includes(PRELOADS_START) && html.includes(PRELOADS_END), `${page}: mancano i segnaposto dei precarichi`);
    assert.ok(html.includes(LOADER_START) && html.includes(LOADER_END), `${page}: manca il caricatore dei moduli`);
    // Il caricatore va dopo i fogli di stile (uno <script> classico aspetta i fogli scritti prima di
    // lui): è quello che tiene i moduli fuori dalla banda della prima pittura.
    assert.ok(html.indexOf(LOADER_START) > html.indexOf('rel="stylesheet"'), `${page}: il caricatore sta prima dei fogli di stile`);
    assert.equal(
      html,
      withPreloads(html, pageLanguage(page)),
      `${page}: precarichi non allineati, esegui npm run build:site && node scripts/build-preloads.ts`
    );
  }
});

// Safari riusa dalla memoria un modulo con lo stesso indirizzo senza chiederlo al server: senza ?v= chi
// torna dopo una pubblicazione avrebbe HTML nuovo e codice vecchio (scripts/version-modules.ts).
void test("ogni import dei moduli emessi e ogni modulo precaricato porta il ?v= delle pagine", () => {
  const version = siteVersion();
  for (const module of siteModules()) {
    const source = readText(`public/${emittedPath(module)}`);
    for (const match of source.matchAll(/(?:\bfrom|\bimport)\s*\(?\s*["'`](\.\.?\/[^"'`]+)["'`]/g))
      assert.match(match[1] ?? "", new RegExp(`\\.js\\?v=${version}$`), `public/${emittedPath(module)}: import senza ?v=${version}, esegui npm run build:site`);
  }
  for (const page of sitePages()) assert.ok(readText(`public/${page}`).includes(`href: href + "?v=${version}"`), `${page}: moduli precaricati senza ?v=`);
  const source = 'import { a } from "./a.js?v=1";\nexport * from "../b.js";\nawait import("./c.js");\nimport "./d.js";';
  assert.equal(withVersion(source, "2"), 'import { a } from "./a.js?v=2";\nexport * from "../b.js?v=2";\nawait import("./c.js?v=2");\nimport "./d.js?v=2";');
});

void test("ogni pagina precarica tutti gli snapshot che chiede all'avvio e i moduli che importa", () => {
  for (const page of sitePages()) {
    const html = readText(`public/${page}`);
    const expected = pagePreloads(html, pageLanguage(page));
    const fetched = [...html.matchAll(/<link rel="preload" href="([^"]+)" as="fetch" crossorigin>/g)].map(match => match[1]);
    assert.deepEqual(new Set(fetched), new Set(expected.data), `${page}: snapshot precaricati`);
    assert.deepEqual(new Set(loaderModules(html)), new Set(expected.modules), `${page}: moduli precaricati dal caricatore`);
    // I moduli non stanno più nella testata: a priorità bassa Chrome li faceva partire uno per volta,
    // ad alta toglievano banda al foglio di stile (scripts/build-preloads.ts, loaderBlock).
    assert.doesNotMatch(html, /<link rel="modulepreload"|<script type="module"/, `${page}: i moduli li chiede il caricatore in fondo alla pagina`);
    // Senza crossorigin il precarico parte con credenziali diverse da fetch() e il browser lo butta.
    assert.ok(!/as="fetch"(?! crossorigin)/.test(html), `${page}: un precarico as="fetch" senza crossorigin non viene riusato da fetch()`);
  }
});

// Gli snapshot di ogni pagina non sono più scritti due volte (in page-start.ts per i precarichi e nella
// funzione di avvio in app.ts, che questo test leggeva come testo): page-start.ts li dichiara come
// funzione, il browser la chiama con fetchSnapshot e build-preloads con il registratore snapshotPaths.
// Restano da controllare due cose: che il registratore veda ogni snapshot chiesto, e che nessun modulo
// del sito chieda un /data/*.json scritto a mano, fuori da src/site/snapshots.ts.
void test("snapshotPaths registra ogni snapshot che una pagina chiede all'avvio", () => {
  const paths = (entry: StartEntry): string[] => entry.data.map(path => startPath(path, "it"));
  const pages = new Map<MainPageId | SideFeatureId, StartEntry>([...MAIN_PAGES, ...SIDE_FEATURES]);
  assert.deepEqual(paths(must(pages.get("debt"), "debt")), ["/data/state-account.json", "/data/debt.json", "/data/europe-debt.json"]);
  // Anche uno snapshot facoltativo, con il suo .catch: l'indice dei prezzi di /ricchezza.
  assert.deepEqual(paths(must(pages.get("wealth"), "wealth")), ["/data/wealth.json", "/data/inflation.json"]);
  assert.deepEqual(paths(must(pages.get("static"), "static")), []);
  for (const [id, entry] of pages) {
    // /mappa-italia chiede la sua griglia dopo il primo disegno (later), non all'avvio.
    if (id === "static" || id === "catalog" || id === "vocabulary" || id === "map") continue;
    assert.ok(entry.data.length > 0, `${id}: nessuno snapshot registrato`);
  }
  assert.deepEqual(
    snapshotPaths(get => Promise.all([get(SNAPSHOTS.atlas), get(SNAPSHOTS.irpef)])),
    [SNAPSHOTS.atlas.path, "/data/irpef.json"]
  );
});

void test("solo src/site/snapshots.ts scrive l'indirizzo di uno snapshot", () => {
  for (const module of siteModules()) {
    if (module === "snapshots.ts") continue;
    const source = readSiteModule(module);
    assert.doesNotMatch(source, /["'`]\/data\/[\w.-]+\.json["'`]/, `${module}: chiedi lo snapshot con SNAPSHOTS (src/site/snapshots.ts)`);
  }
});

void test("ogni snapshot di SNAPSHOTS esiste in public/data", () => {
  for (const spec of Object.values(SNAPSHOTS))
    for (const lang of ["it", "en"] as const) assert.ok(existsSync(new URL(`public${startPath(spec.path, lang)}`, root)), startPath(spec.path, lang));
});
