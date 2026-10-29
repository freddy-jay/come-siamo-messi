import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MAIN_PAGES, SIDE_FEATURES, type MainPageId, type SideFeatureId, type StartEntry, startPath } from "../src/site/page-start.ts";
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

// Dove sta il codice che chiede gli snapshot di ogni voce di page-start.ts: una funzione di un
// file, o il file intero quando la richiesta vive in un modulo a parte. Se una funzione cambia
// nome il test si ferma qui e chiede di aggiornare questa riga, invece di passare senza guardare.
const SOURCES: Readonly<Record<MainPageId | SideFeatureId, { readonly file: string; readonly fn: string | null }>> = {
  income: { file: "src/site/redditi.ts", fn: null },
  pensions: { file: "src/site/app.ts", fn: "initializePensions" },
  debt: { file: "src/site/app.ts", fn: "initializeDebt" },
  growth: { file: "src/site/app.ts", fn: "initializeGrowth" },
  labour: { file: "src/site/app.ts", fn: "initializeLabour" },
  taxBurden: { file: "src/site/app.ts", fn: "initializeTaxBurden" },
  wealth: { file: "src/site/app.ts", fn: "initializeWealth" },
  inequality: { file: "src/site/app.ts", fn: "initializeInequality" },
  execution: { file: "src/site/app.ts", fn: "initializeExecution" },
  analysis: { file: "src/site/app.ts", fn: "initializeAnalysis" },
  taxes: { file: "src/site/app.ts", fn: "initializeTaxes" },
  catalog: { file: "src/site/app.ts", fn: "initializeCatalog" },
  vocabulary: { file: "src/site/app.ts", fn: "initializeVocabulary" },
  insights: { file: "src/site/app.ts", fn: "initializeInsights" },
  ownModule: { file: "src/site/app.ts", fn: null },
  static: { file: "src/site/app.ts", fn: null },
  home: { file: "src/site/app.ts", fn: "initializeHome" },
  europe: { file: "src/site/app.ts", fn: "initializeEuropeComparison" },
  europeSpending: { file: "src/site/app.ts", fn: "initializeEuropeComparison" },
  europeDebt: { file: "src/site/app.ts", fn: "initializeEuropeDebt" },
  regions: { file: "src/site/app.ts", fn: "initializeRegions" },
  euroJourney: { file: "src/site/app.ts", fn: "initializeEuroJourney" }
};

function requestedSnapshots(file: string, fn: string): Set<string> {
  const source = readText(file);
  const start = source.indexOf(`function ${fn}(`);
  assert.ok(start >= 0, `${file}: la funzione ${fn} non c'è più, aggiorna SOURCES in test/preloads.test.ts`);
  // La funzione finisce alla prima graffa chiusa in colonna zero.
  const end = start + (/\n\}\r?\n/.exec(source.slice(start))?.index ?? source.length);
  return new Set([...source.slice(start, end).matchAll(/"(\/data\/[\w.-]+\.json)"/g)].map(match => match[1] ?? ""));
}

function declared(entry: StartEntry): Set<string> {
  return new Set([...entry.data, ...entry.later].flatMap(path => [startPath(path, "it"), startPath(path, "en")]));
}

void test("page-start.ts dichiara proprio gli snapshot che il codice di ogni pagina chiede", () => {
  for (const [id, entry] of [...MAIN_PAGES, ...SIDE_FEATURES]) {
    const { file, fn } = SOURCES[id];
    if (fn === null && entry.data.length + entry.later.length === 0) continue;
    const requested =
      fn === null ? new Set([...readText(file).matchAll(/"(\/data\/[\w.-]+\.json)"/g)].map(match => match[1] ?? "")) : requestedSnapshots(file, fn);
    assert.deepEqual(declared(entry), requested, `${id}: page-start.ts e ${file}${fn ? ` (${fn})` : ""} non chiedono gli stessi snapshot`);
  }
});
