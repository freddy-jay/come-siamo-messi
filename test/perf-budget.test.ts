import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { brotliCompressSync } from "node:zlib";
import { MAIN_PAGES, SIDE_FEATURES, mainPage, sideFeatures, startPath } from "../src/site/page-start.ts";
import { ECHARTS_SRC, ECHARTS_VERSION } from "../src/site/echarts.ts";
import { htmlHas, pageLanguage, pagePreloads, sitePages } from "../scripts/build-preloads.ts";

// Il bilancio dei byte di ogni pagina, misurato sui file che il browser riceve (public/ dopo
// npm run build:site), compressi con brotli come li manda Vercel. Il sito mostra dati statici:
// sul telefono (72% dei lettori) ogni KB in più è attesa prima della risposta. I limiti sono quelli
// della decisione D35 del design system: al massimo 60 KB di JSON per pagina e 170 KB di
// JavaScript sul percorso critico, grafici esclusi.
const PUBLIC = new URL("../public/", import.meta.url);
const KB = 1024;
const JSON_BUDGET = 60 * KB;
const JS_BUDGET = 170 * KB;

const brotliSize = (path: string): number => brotliCompressSync(readFileSync(new URL(path.replace(/^\//, ""), PUBLIC))).length;
const readPage = (page: string): string => readFileSync(new URL(page, PUBLIC), "utf8");

// Le pagine che oggi stanno sopra il limite, ognuna con il suo tetto (il valore misurato, arrotondato
// per eccesso) e il perché. Il tetto impedisce che crescano ancora; chi le alleggerisce abbassa il
// tetto o toglie la riga. Una pagina nuova non entra qui: o sta nel limite, o la riga la scrive chi
// la aggiunge, con la ragione.
const JSON_OVER_BUDGET: Readonly<Record<string, { readonly ceilingKb: number; readonly reason: string }>> = {
  "previsto-e-speso.html": {
    ceilingKb: 470,
    reason: "analyses.json intero (oltre 400 KB) per esecuzione e riscossione: lo snapshot ridotto è nella pull request #38"
  },
  "en/previsto-e-speso.html": { ceilingKb: 470, reason: "come la pagina italiana" },
  "catalogo.html": { ceilingKb: 335, reason: "catalog.json, 3.659 schede BDAP: lo snapshot ridotto è nella pull request #38" },
  "en/catalogo.html": { ceilingKb: 335, reason: "come la pagina italiana" },
  "analisi.html": { ceilingKb: 470, reason: "pagina non pubblicata (fuori dal menu), legge analyses.json intero" },
  "index.html": { ceilingKb: 490, reason: "le anomalie in fondo alla home leggono analyses.json intero, chiesto dopo i conti (page-start.ts, later)" },
  "en/index.html": { ceilingKb: 490, reason: "come la pagina italiana" },
  "debito-pubblico.html": { ceilingKb: 96, reason: "europe.json (65 KB) per il confronto europeo incluso nella pagina" },
  "en/debito-pubblico.html": { ceilingKb: 96, reason: "come la pagina italiana" },
  "europa.html": { ceilingKb: 65, reason: "europe.json porta tutte le serie dei 27 Stati in una volta" },
  "en/europa.html": { ceilingKb: 65, reason: "come la pagina italiana" }
};

// Il modulo proprio della pagina (import() dinamico, ma chiesto subito) si somma al grafo di app.js.
// La tabella inglese i18n/en.js (tutte le traduzioni del sito, circa 52 KB) si somma sulle pagine
// /en/: dividerla per pagina vuol dire import dinamici per pagina, rimandati a dopo l'uscita.
const JS_OVER_BUDGET: Readonly<Record<string, { readonly ceilingKb: number; readonly reason: string }>> = {
  // I tetti sotto sono saliti di 1-2 KB con la pagina del viaggio di un euro (#30): il grafo di
  // app.js porta su ogni pagina la sua guardia dello snapshot (types.js), la sua voce del menu, la
  // sua tavolozza (theme.js) e il suo avvio (app.js), +1,4 KB. Si rientra con gli import dinamici
  // per pagina, rimandati dopo l'uscita (#44).
  "lavoro.html": { ceilingKb: 184, reason: "come-va.js, il modulo delle tre pagine Come va l'Italia" },
  "crescita.html": { ceilingKb: 184, reason: "come-va.js" },
  "pressione-fiscale.html": { ceilingKb: 184, reason: "come-va.js" },
  "viaggio-di-un-euro.html": { ceilingKb: 188, reason: "euro-journey.js (18 KB, quasi tutto testo) ed euro-journey-model.js" },
  "debito-pubblico.html": { ceilingKb: 181, reason: "europe.js per il confronto europeo incluso nella pagina" },
  "europa.html": { ceilingKb: 181, reason: "europe.js" },
  "regioni.html": { ceilingKb: 177, reason: "regioni.js" },
  "redditi.html": { ceilingKb: 172, reason: "redditi.js e income-model.js" }
};
// 48 → 54 KB con le traduzioni della pagina del viaggio di un euro (#30, +5,5 KB).
const EN_TABLE_ALLOWANCE = 54 * KB;

function startJson(page: string): readonly string[] {
  const html = readPage(page);
  const lang = pageLanguage(page);
  const has = (selector: string): boolean => htmlHas(html, selector);
  const entries = [MAIN_PAGES.find(([id]) => id === mainPage(has))?.[1], ...sideFeatures(has).map(id => SIDE_FEATURES.find(([side]) => side === id)?.[1])];
  // Contano anche gli snapshot chiesti dopo il primo disegno: sono byte che la pagina scarica.
  return [...new Set(entries.flatMap(entry => (entry ? [...entry.data, ...entry.later].map(path => startPath(path, lang)) : [])))];
}

function criticalJs(page: string): number {
  const { modules } = pagePreloads(readPage(page), pageLanguage(page));
  return ["/app.js", ...modules].reduce((sum, path) => sum + brotliSize(path), 0);
}

const kb = (bytes: number): string => `${(bytes / KB).toFixed(1)} KB`;

void test("JSON per pagina: al massimo 60 KB brotli, o il tetto dichiarato con la sua ragione", () => {
  for (const page of sitePages()) {
    const size = startJson(page).reduce((sum, path) => sum + brotliSize(path), 0);
    const over = JSON_OVER_BUDGET[page];
    if (over) {
      assert.ok(size > JSON_BUDGET, `${page}: ${kb(size)} sta nel limite, togli la riga da JSON_OVER_BUDGET`);
      assert.ok(size <= over.ceilingKb * KB, `${page}: ${kb(size)} di JSON, oltre il tetto di ${over.ceilingKb} KB (${over.reason})`);
    } else {
      assert.ok(size <= JSON_BUDGET, `${page}: ${kb(size)} di JSON all'avvio, oltre i 60 KB (${startJson(page).join(", ")})`);
    }
  }
});

void test("JavaScript sul percorso critico: al massimo 170 KB brotli, grafici esclusi", () => {
  for (const page of sitePages()) {
    const size = criticalJs(page);
    const allowance = pageLanguage(page) === "en" ? EN_TABLE_ALLOWANCE : 0;
    const over = JS_OVER_BUDGET[page.replace(/^en\//, "")];
    const limit = (over ? over.ceilingKb * KB : JS_BUDGET) + allowance;
    assert.ok(size <= limit, `${page}: ${kb(size)} di JavaScript prima di poter scrivere i dati, oltre ${kb(limit)}${over ? ` (${over.reason})` : ""}`);
  }
});

void test("nessuna pagina carica ECharts dalla testata: arriva al primo grafico", () => {
  for (const page of sitePages()) {
    assert.doesNotMatch(readPage(page), /echarts\.min\.js/, `${page}: la libreria dei grafici non va nella pagina, la carica echartsReady()`);
  }
});

void test("l'indirizzo di ECharts porta la versione scritta dentro il file vendorizzato", () => {
  const library = readFileSync(new URL("vendor/echarts.min.js", PUBLIC), "utf8");
  assert.ok(
    library.includes(`version:"${ECHARTS_VERSION}"`),
    `public/vendor/echarts.min.js non è la ${ECHARTS_VERSION}: aggiorna ECHARTS_VERSION in src/site/echarts.ts`
  );
  assert.ok(ECHARTS_SRC.includes(ECHARTS_VERSION));
});

void test("ogni pagina precarica tutti i suoi JSON di avvio e tutti i moduli del suo grafo", () => {
  for (const page of sitePages()) {
    const html = readPage(page);
    const { data, modules } = pagePreloads(html, pageLanguage(page));
    for (const path of data) assert.ok(html.includes(`<link rel="preload" href="${path}" as="fetch" crossorigin>`), `${page}: ${path} non è precaricato`);
    for (const path of modules) assert.ok(html.includes(`<link rel="modulepreload" href="${path}"`), `${page}: ${path} non è precaricato`);
  }
});
