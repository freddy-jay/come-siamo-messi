import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { brotliCompressSync } from "node:zlib";
import { MAIN_PAGES, mainPage, sideFeatureEntries, startPath } from "../src/site/page-start.ts";
import { ECHARTS_SRC, ECHARTS_VERSION } from "../src/site/echarts.ts";
import { htmlHas, loaderModules, pageLanguage, pagePreloads, sitePages } from "../scripts/build-preloads.ts";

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
  // /comuni (21 dicembre 2026): comuni-elenco.json, i 7.896 comuni con nome, sigla, residenti e pagato al
  // centesimo, 116,4 KB brotli. Arriva dopo il primo disegno (later) e serve alla ricerca e al posto di
  // ogni comune fra tutti; le cifre al centesimo comprimono poco. All'avvio la pagina chiede 2,5 KB.
  "comuni.html": { ceilingKb: 120, reason: "l'elenco dei 7.896 comuni per la ricerca e la classifica, chiesto dopo il primo disegno" },
  "en/comuni.html": { ceilingKb: 120, reason: "l'elenco dei 7.896 comuni per la ricerca e la classifica, chiesto dopo il primo disegno" },
  // 231,0 KB il 21 dicembre 2026. La prima vista è un'immagine già nell'HTML e la griglia non è nei
  // precarichi: arriva dopo, per girare la mappa e leggere un chilometro quadrato.
  "mappa-italia.html": {
    ceilingKb: 435,
    reason: "i 304.801 quadrati del censimento, chiesti dopo l'immagine, e i redditi dei comuni, chiesti solo da chi li sceglie"
  },
  "en/mappa-italia.html": {
    ceilingKb: 435,
    reason: "i 304.801 quadrati del censimento, chiesti dopo l'immagine, e i redditi dei comuni, chiesti solo da chi li sceglie"
  }
};

// Il JavaScript ha un tetto più stretto dei 170 KB di D35: il peso di oggi più il 3% circa, così
// una crescita si vede subito invece che a ridosso del limite. Il conto parte dal grafo di app.js,
// comune a tutte le pagine, e somma il modulo proprio della pagina (import() dinamico, ma chiesto
// subito) e, sulle pagine /en/, la tabella i18n/en.js con tutte le traduzioni del sito (dividerla
// per pagina vuol dire import dinamici per pagina, rimandati a dopo l'uscita).
//
// I moduli emessi non hanno commenti: tsconfig.site.json ha removeComments: true. Chi legge il
// codice legge src/site/*.ts, il browser no, e i commenti erano dal 35 al 50% dei byte brotli di
// ogni modulo (il grafo di app.js è passato da 162,8 a 102,4 KB). test/theme.test.ts controlla i
// colori anche nei sorgenti, dove i commenti restano.
// Le misure dell'integrazione di tutte le pull request aperte (30 settembre 2026): grafo di app.js
// 78,5 KB, en.js 57,2 KB; ogni modulo proprio porta con sé quelli che importa solo lui (europe.js il
// modello, il formato compatto e la frase; regioni-page.js il suo modello; come-va.js come-va-model.js).
// Il 2 ottobre 2026 (scheda leggera, D38) app/pensions.ts è uscito dal grafo di app.js: arriva con
// import() solo su /pensioni, insieme a pensions-workers.js che lo importa. Grafo di app.js 73,5 KB,
// pensions-workers.js con pensions.js 10,4 KB. Sempre il 2 ottobre, chart-notes.js (le note sui salti, 1,2 KB)
// arriva con pensions.js, debt.js e come-va.js: i margini di /pensioni e di come-va.js salgono di 1 KB.
// Dopo le unioni del 2 ottobre 2026 (percorso del bilancio #51, note sui grafici #53, disuguaglianza
// #54, in un grafico #55): grafo di app.js 78,1 KB, en.js 60,8 KB; tetti al misurato più il 3%.
// «Grafici più puliti» (3 ottobre 2026): chart-theme.js prende scala, unità in cima, anni ed etichette
// sulla linea per tutti i grafici (3,8 KB), charts.js le usa (10,1 KB): grafo di app.js 81,0 KB.
// «I grafici partono prima» (3 ottobre 2026): app/home.ts e app/analyses.ts escono dal grafo di
// app.js e arrivano con import() solo sulla home e su /previsto-e-speso (/analisi è stata tolta il 14 dicembre 2026). Grafo di app.js
// da 81,0 a 54,6 KB. I moduli che prima venivano con loro (budget.js, budget-path.js, glossary.js,
// chart-notes.js, pensions-model.js) ora li porta il modulo della pagina che li usa, quindi i margini
// dei moduli di pagina salgono: ognuno è la sua parte fuori dal grafo condiviso, misurata, più il 3%.
// /risparmio-e-debito (14 dicembre 2026) aggiunge al grafo condiviso la sua voce di NAV_LINKS, il suo
// ramo in app.js, la sua riga in page-start.js e la guardia del suo snapshot in types.js: 337 byte
// brotli misurati su /risparmi, che stava a 57,0 KB meno 291 byte. Il tetto sale di mezzo KB.
// 58 dal 22 dicembre 2026: /comuni nel registro delle pagine e la fonte SIOPE nel piè di pagina.
// 58,5 lo stesso giorno: il ?v= in ogni import (scripts/version-modules.ts), che costa qualche decina di byte.
// 59 dal 23 dicembre 2026: la guardia di savings-debt.json legge anche il risparmio e i titoli delle famiglie.
const SHARED_JS_CEILING = 59 * KB;
const PAGE_MODULE_ALLOWANCE: Readonly<Record<string, number>> = {
  "/app/catalog.js": 5 * KB,
  // /debito-pubblico sul modello A2 (29 ottobre 2026): debt-page.js con debt-model.js, chart-notes.js e
  // answer-bars.js, 5,6 KB (le cinque schede di prima, app/debt.js, erano 11,4 KB).
  "/debt-page.js": 6 * KB,
  // /crescita sul modello A2 (29 ottobre 2026): growth-page.js con growth-model.js, come-va-model.js,
  // chart-frame.js e answer-bars.js, 10,9 KB (prima la pagina caricava come-va.js, tetto 18 KB).
  "/growth-page.js": 11 * KB,
  // /lavoro sul modello A2 (29 ottobre 2026): labour-page.js con labour-model.js, come-va-model.js,
  // chart-frame.js e answer-bars.js, 8,7 KB (prima la pagina caricava come-va.js, tetto 18 KB).
  "/labour-page.js": 9 * KB,
  // /pressione-fiscale sul modello A2 (29 ottobre 2026): tax-burden-page.js con tax-burden-model.js,
  // come-va-model.js, chart-frame.js e answer-bars.js, 8,8 KB (prima la pagina caricava come-va.js,
  // tetto 18 KB).
  "/tax-burden-page.js": 9 * KB,
  // /previsto-e-speso sul modello A2 (29 ottobre 2026): execution-page.js con execution-model.js,
  // budget-items.js, budget-totals.js, chart-frame.js e answer-bars.js, 10,9 KB (prima app/execution.js e
  // app/analyses.js, tetti 3 e 14 KB).
  "/execution-page.js": 11 * KB,
  // La home A2 (28 ottobre 2026) e poi su «Il dato parla da sé» (14 dicembre 2026): home-page.js con
  // home-model.js, budget-items.js, answer-bars.js, unit-grid.js, treemap.js, reveal.js e series-break.js;
  // il conto dello Stato di prima (app/home.js) è stato tolto con /analisi il 14 dicembre 2026.
  "/home-page.js": 7 * KB,
  // /disuguaglianza sul modello A2 (29 ottobre 2026): inequality-page.js con inequality-model.js,
  // europe-model.js (l'elenco dei 27 paesi), come-va-model.js, chart-frame.js e answer-bars.js, 10,5 KB
  // (prima app/inequality.js con inequality-model.js, tetto 7 KB).
  "/inequality-page.js": 11 * KB,
  // /pensioni sul modello A2 (29 ottobre 2026): pensions-page.js con pensions-model.js, chart-frame.js
  // e answer-bars.js, 8,7 KB (prima app/pensions-workers.js con pensions.js, tetto 16 KB).
  "/pensions-page.js": 9 * KB,
  // /viaggio-di-un-euro sul modello A2 (29 ottobre 2026) e poi su «Il dato parla da sé» (14 dicembre 2026):
  // euro-journey-page.js con euro-journey-model.js, answer-bars.js, treemap.js e reveal.js
  // (prima euro-journey.js con il modello e i grafici dei dettagli, tetto 14 KB).
  "/euro-journey-page.js": 8 * KB,
  "/europe.js": 14 * KB,
  // /europa sul modello A2 (29 ottobre 2026): europe-page.js con europe-page-model.js, europe-lead.js e
  // europe-model.js (i nomi delle voci COFOG e l'elenco dei 27 paesi), come-va-model.js, chart-frame.js
  // e answer-bars.js, 11,1 KB (prima la pagina caricava europe.js ed europe-spending.js, tetti 14 e 10 KB).
  "/europe-page.js": 12 * KB,
  // /redditi sul modello A2 (29 ottobre 2026): income-page.js con income-model.js, income-counts.js,
  // income-classes.js, chart-frame.js e answer-bars.js, 8,1 KB (prima la pagina caricava redditi.js, tetto 5 KB).
  "/income-page.js": 9 * KB,
  // /le-mie-tasse sul modello A2 (29 ottobre 2026): taxes-page.js con taxes-model.js, income-classes.js
  // (le classi MEF, condivise con /redditi), chart-frame.js e answer-bars.js, 7,7 KB (prima la pagina
  // caricava app/tax-receipt.js, tetto 10 KB).
  "/taxes-page.js": 8 * KB,
  // /regioni sul modello A2 (29 ottobre 2026): regioni-page.js con regioni-model.js, chart-frame.js e
  // answer-bars.js, 6,2 KB (prima la pagina caricava regioni.js, tetto 11 KB).
  "/regioni-page.js": 7 * KB,
  // /ricchezza sul modello A2 (29 ottobre 2026): wealth-page.js con wealth-model.js, income-classes.js
  // (la lettura dell'importo scritto), chart-frame.js e answer-bars.js, 7,8 KB (prima la pagina caricava
  // app/wealth.js, tetto 16 KB).
  "/wealth-page.js": 8 * KB,
  "/vocabolario.js": 10 * KB,
  // /risparmio-e-debito (14 dicembre 2026): savings-debt-page.js con savings-debt-model.js, gap-columns.js
  // e rank-columns.js, 7,1 KB.
  "/savings-debt-page.js": 8 * KB,
  // /comuni (21 dicembre 2026): comuni-page.js con comuni-model.js, coin-piles.js, scale-bars.js,
  // rank-bars.js, card-table.js e csv.js, 4,8 KB oltre il tetto condiviso; 6,3 KB con l'istogramma e il
  // confronto fra comuni della stessa grandezza della sesta domanda, 7,3 KB con i mesi del comune scelto
  // accanto all'Italia nella quarta (revisione del proprietario, 21 dicembre 2026).
  // Il 22 dicembre, dopo le pagine nuove di main, la pagina intera pesa 66,0 KB.
  // Il 22 dicembre 2026 la mediana dei comuni simili accanto a ogni voce dello scontrino: 66,4 KB in tutto.
  // Con le guardie dei quattro snapshot delle 21 riletture (PR 152) in types.js arriva a 67,0 KB: mezzo KB in più.
  // Con la domanda «Da dove vengono i soldi del tuo comune?» (22 dicembre 2026) la pagina pesa 68,1 KB: un KB in più.
  // Con la ruota dei comuni vicini e la mappa della fonte più alta (23 dicembre 2026) pesa 72,8 KB: quasi cinque KB in più
  // per comuni-neighbours.js, le frasi delle due domande e le guardie dei campi nuovi.
  "/comuni-page.js": 14.5 * KB,
  // /mappa-italia (21 dicembre 2026): map-page.js con map-model.js, population-relief.js e income-map.js; la
  // pagina intera pesa 59,9 KB, due e mezzo più del grafo condiviso. Il 22 dicembre la ricerca del proprio
  // comune fra le regioni, con province-regions.js, la porta a 61,5 KB; le frasi e le classifiche che non
  // cambiano (map-steps.ts) sono uscite dal browser. Il tetto sale di un KB e mezzo. Lo stesso giorno, unite
  // le 21 riletture delle pagine, le guardie dei quattro snapshot nuovi in types.js la portano a 62,1 KB:
  // un decimo sopra il tetto, che sale di mezzo KB.
  // Lo stesso giorno la lista dei suggerimenti della pagina (place-search.js) al posto del <datalist>, che su
  // iPhone mostrava pochi nomi tagliati: 64,1 KB in tutto.
  "/map-page.js": 6 * KB,
  // /italiani-nel-mondo (22 dicembre 2026): abroad-page.js con abroad-model.js, world-relief.js, relief-canvas.js
  // e population-relief.js, lo stesso disegno di /mappa-italia.
  "/abroad-page.js": 8 * KB
};
const EN_TABLE_ALLOWANCE = 63 * KB;

function startJson(page: string): readonly string[] {
  const html = readPage(page);
  const lang = pageLanguage(page);
  const has = (selector: string): boolean => htmlHas(html, selector);
  const entries = [MAIN_PAGES.find(([id]) => id === mainPage(has))?.[1], ...sideFeatureEntries(has)];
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

void test("JavaScript sul percorso critico: il peso di oggi più il 3%, sempre sotto i 170 KB brotli, grafici esclusi", () => {
  for (const page of sitePages()) {
    const size = criticalJs(page);
    const { modules } = pagePreloads(readPage(page), pageLanguage(page));
    const own = Object.entries(PAGE_MODULE_ALLOWANCE).reduce((sum, [module, allowance]) => sum + (modules.includes(module) ? allowance : 0), 0);
    const limit = SHARED_JS_CEILING + own + (pageLanguage(page) === "en" ? EN_TABLE_ALLOWANCE : 0);
    assert.ok(limit <= JS_BUDGET, `${page}: il tetto di ${kb(limit)} supera i 170 KB della decisione D35`);
    assert.ok(size <= limit, `${page}: ${kb(size)} di JavaScript prima di poter scrivere i dati, oltre il tetto di ${kb(limit)}`);
  }
});

// ECharts non si esegue mai dalla pagina: lo <script> lo aggiunge echartsReady() al primo grafico.
// Le pagine che disegnano un grafico appena aperte (StartEntry.charts in page-start.ts) lo
// precaricano a priorità bassa, dopo i dati; le altre non lo nominano nemmeno (D35: niente libreria
// dei grafici sulle pagine senza grafici).
void test("ECharts: mai uno <script> nella pagina, precaricato a priorità bassa solo dove c'è un grafico all'apertura", () => {
  const preload = `<link rel="preload" href="${ECHARTS_SRC}" as="script" fetchpriority="low">`;
  for (const page of sitePages()) {
    const html = readPage(page);
    assert.doesNotMatch(html, /<script[^>]*echarts/, `${page}: la libreria dei grafici la esegue echartsReady(), non la pagina`);
    const { charts } = pagePreloads(html, pageLanguage(page));
    if (charts) {
      assert.ok(html.includes(preload), `${page}: disegna un grafico all'apertura e non precarica ECharts`);
      assert.ok(html.indexOf(preload) > html.lastIndexOf('as="fetch"'), `${page}: ECharts va precaricato dopo i dati`);
    } else {
      assert.doesNotMatch(html, /echarts\.min\.js/, `${page}: nessun grafico all'apertura, la libreria non va precaricata`);
    }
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
    const loaded = loaderModules(html);
    for (const path of modules) assert.ok(loaded.includes(path), `${page}: ${path} non è precaricato dal caricatore`);
  }
});
