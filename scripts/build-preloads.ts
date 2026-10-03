// Scrive nella testata di ogni pagina i precarichi (i caratteri usati in cima alla pagina, gli
// snapshot che la pagina chiede appena parte e, se la pagina disegna subito un grafico, la libreria
// ECharts) e in fondo alla pagina il caricatore, che precarica i moduli JavaScript del grafo di
// app.js e poi inserisce app.js (il perché sta sopra loaderBlock).
//
// Senza, il browser scopre i dati solo dopo aver scaricato ed eseguito app.js e tutto il suo
// grafo di moduli: sul telefono, con 400 ms di latenza, la richiesta del JSON partiva oltre tre
// secondi dopo l'HTML. Con i <link rel="preload"> la richiesta parte mentre l'HTML arriva, e
// fetchJson (src/site/app.ts) riusa la risposta già in viaggio, perché chiede lo stesso indirizzo
// con le stesse credenziali (as="fetch" crossorigin = mode cors, credentials same-origin).
//
// Che cosa precaricare non si scrive a mano: gli snapshot vengono da src/site/page-start.ts (gli
// stessi selettori con cui app.ts riconosce la pagina), i moduli dagli import dei file emessi da
// tsc in public/. test/preloads.test.ts rigenera tutto e fallisce se una pagina non è allineata;
// dopo un merge che tocca le testate basta rieseguire lo script invece di risolvere a mano.
//
//   npm run build:site && node scripts/build-preloads.ts
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { posix } from "node:path";
import { pathToFileURL } from "node:url";
import { ECHARTS_SRC } from "../src/site/echarts.ts";
import { MAIN_PAGES, SIDE_FEATURES, mainPage, sideFeatures, startPath } from "../src/site/page-start.ts";
import { ScriptError } from "./errors.ts";

export const PRELOADS_START = "<!-- precarichi:inizio (scritti da scripts/build-preloads.ts) -->";
export const PRELOADS_END = "<!-- precarichi:fine -->";
export const LOADER_START = "<!-- caricatore:inizio (scritto da scripts/build-preloads.ts) -->";
export const LOADER_END = "<!-- caricatore:fine -->";

const PUBLIC = new URL("../public/", import.meta.url);

// I caratteri che il primo schermo usa davvero, misurati sulle pagine a 390 e 1280 px: Titillium
// 400 (testo e tacche degli assi), 600 (gruppi del menu, etichette), 700 (titoli e cifre). Roboto
// Mono non c'è più: da ottobre 2026 anche gli anni e i numeri degli assi sono in Titillium, e il
// monospaziato resta ai codici dei dataset, fuori dal primo schermo. Solo il sottoinsieme latin: latin-ext serve a poche lettere e arriva da sé se serve.
// low: il precarico parte subito ma lascia la banda al foglio di stile (vedi preloadBlock).
export const FONT_PRELOADS: readonly { readonly href: string; readonly low: boolean }[] = [
  { href: "/fonts/titillium-web-latin-400.woff2", low: false },
  { href: "/fonts/titillium-web-latin-700.woff2", low: false },
  { href: "/fonts/titillium-web-latin-600.woff2", low: true }
];

export type PageLanguage = "it" | "en";

// Le pagine del sito, come percorsi relativi a public/ con la barra anche su Windows.
export function sitePages(): string[] {
  return readdirSync(PUBLIC, { encoding: "utf8", recursive: true })
    .map(file => file.replaceAll("\\", "/"))
    .filter(file => file.endsWith(".html"))
    .sort();
}

export function pageLanguage(page: string): PageLanguage {
  return page.startsWith("en/") ? "en" : "it";
}

// Un selettore di page-start.ts cercato nel testo dell'HTML. Bastano le due forme usate lì,
// #id e [data-attributo], separate da virgole; una forma nuova ferma lo script invece di
// rispondere "no" in silenzio.
export function htmlHas(html: string, selector: string): boolean {
  return selector.split(",").some(part => {
    const one = part.trim();
    const id = /^#([\w-]+)$/.exec(one)?.[1];
    if (id !== undefined) return new RegExp(`\\sid="${id}"`).test(html);
    const attribute = /^\[([\w-]+)\]$/.exec(one)?.[1];
    if (attribute !== undefined) return new RegExp(`\\s${attribute}(?:[\\s=>])`).test(html);
    throw new ScriptError(`selettore non gestito da htmlHas: ${one}`);
  });
}

function emitted(path: string): string {
  return readFileSync(new URL(path.replace(/^\//, ""), PUBLIC), "utf8");
}

// La chiusura statica di un modulo emesso: tutti i file che il browser scarica prima di
// eseguirlo. Gli import() dinamici restano fuori, come nel browser.
export function staticClosure(entry: string): string[] {
  const seen = new Set<string>();
  const visit = (file: string): void => {
    for (const match of emitted(file).matchAll(
      /(?:^|[\s;])(?:import|export)\s[^;]*?from\s*"(\.\.?\/[\w./-]+\.js)"|(?:^|[\s;])import\s*"(\.\.?\/[\w./-]+\.js)"/gm
    )) {
      const relative = match[1] ?? match[2];
      if (relative === undefined) continue;
      const target = posix.normalize(posix.join(posix.dirname(file), relative));
      if (seen.has(target)) continue;
      seen.add(target);
      visit(target);
    }
  };
  visit(entry);
  return [...seen].sort();
}

export interface PagePreloads {
  readonly data: readonly string[];
  readonly modules: readonly string[];
  // Una parte della pagina disegna un grafico appena arriva (StartEntry.charts in page-start.ts).
  readonly charts: boolean;
}

export function pagePreloads(html: string, lang: PageLanguage): PagePreloads {
  const has = (selector: string): boolean => htmlHas(html, selector);
  const main = MAIN_PAGES.find(([id]) => id === mainPage(has))?.[1];
  if (main === undefined) throw new ScriptError("pagina principale senza voce in MAIN_PAGES");
  const sides = sideFeatures(has).map(id => {
    const entry = SIDE_FEATURES.find(([side]) => side === id)?.[1];
    if (entry === undefined) throw new ScriptError(`parte ${id} senza voce in SIDE_FEATURES`);
    return entry;
  });
  const entries = [main, ...sides];
  const data = [...new Set(entries.flatMap(entry => entry.data.map(path => startPath(path, lang))))];
  const roots = ["/app.js", ...(lang === "en" ? ["/i18n/en.js"] : []), ...entries.flatMap(entry => (entry.module === null ? [] : [entry.module]))];
  // app.js lo inserisce il caricatore, con il suo ?v=: si precarica il resto.
  const modules = [...new Set([...roots.slice(1), ...roots.flatMap(staticClosure)])].filter(path => path !== "/app.js").sort();
  return { data, modules, charts: entries.some(entry => entry.charts) };
}

// La testata: gli snapshot, i caratteri e, sulle pagine con un grafico al caricamento, la libreria
// dei grafici. L'ordine e le priorità sono misurati (telefono simulato: 400 ms di latenza, 1,6 Mbps,
// processore 4 volte più lento):
// - il blocco sta dopo i fogli di stile, che il browser chiede per primi;
// - i JSON e i due caratteri del testo (400 e 700) ad alta priorità: senza i dati la risposta non si
//   riscrive;
// - ECharts (370 KB, più di tutto il resto della pagina) a fetchpriority="low": parte con l'HTML ma
//   prende la banda solo quando le richieste più importanti la lasciano libera. Prima la chiedeva il
//   primo grafico, cioè solo dopo che tutto il grafo di app.js era arrivato ed eseguito: sul telefono
//   oltre 3,6 s dopo l'apertura. Misurato anche sul server vero di Vercel (pagina riscritta nel
//   browser): la prima pittura non si sposta (/pensioni 1,70 s prima e dopo, /debito-pubblico 1,96 e
//   1,94 s). La richiesta coincide con lo <script> che aggiunge echartsReady() (stesso indirizzo,
//   nessun crossorigin), quindi il file si scarica una volta sola.
export function preloadBlock(preloads: PagePreloads): string {
  const low = (isLow: boolean): string => (isLow ? ' fetchpriority="low"' : "");
  const lines = [
    PRELOADS_START,
    ...preloads.data.map(path => `<link rel="preload" href="${path}" as="fetch" crossorigin>`),
    ...FONT_PRELOADS.map(font => `<link rel="preload" href="${font.href}" as="font" type="font/woff2" crossorigin${low(font.low)}>`),
    ...(preloads.charts ? [`<link rel="preload" href="${ECHARTS_SRC}" as="script" fetchpriority="low">`] : []),
    PRELOADS_END
  ];
  return lines.join("\n    ");
}

// Il caricatore in fondo alla pagina: precarica i moduli del grafo e poi inserisce app.js.
//
// Perché non un <script type="module"> e dei <link rel="modulepreload"> nella testata, come fino
// a ottobre 2026. I moduli sono una trentina. Ad alta priorità nella testata si dividono la banda
// con il foglio di stile e la prima pittura slitta (+0,45-0,7 s sul telefono simulato). A
// fetchpriority="low", com'erano, Chrome su una rete lenta (stima 3G) ne tiene in volo sei o sette
// alla volta e li fa partire uno per uno a mano a mano che i precedenti finiscono: trenta moduli
// per 400 ms di latenza, app.js eseguito a 3,5-4,1 s e il primo grafico a 6,1-7,3 s. Un
// <script type="module"> nella testata non si può neanche tenere indietro: appena app.js arriva, i
// suoi import partono ad alta priorità, prima che il foglio di stile sia arrivato.
//
// Uno <script> classico scritto dopo i fogli di stile si esegue solo quando i fogli sono arrivati: a
// quel punto la prima pittura non ha più bisogno della banda, e il caricatore chiede tutti i moduli
// insieme ad alta priorità e app.js con loro. Misurato sul server vero di Vercel (pagina riscritta
// nel browser, telefono simulato, mediana di 3): app.js eseguito a 2,8 s invece di 3,8 su /pensioni,
// primo grafico a 5,1 s invece di 6,8, prima pittura ferma. app.js così è asincrono: non aspetta
// DOMContentLoaded e nessun modulo del sito lo ascolta.
export function loaderBlock(modules: readonly string[], version: string): string {
  const lines = [
    LOADER_START,
    "<script>",
    "  for (const href of [",
    ...modules.map((path, index) => `    ${JSON.stringify(path)}${index < modules.length - 1 ? "," : ""}`),
    '  ]) document.head.append(Object.assign(document.createElement("link"), { rel: "modulepreload", href }));',
    `  document.body.append(Object.assign(document.createElement("script"), { type: "module", src: "/app.js?v=${version}" }));`,
    "</script>",
    LOADER_END
  ];
  return lines.join("\n    ");
}

// I moduli che il caricatore di una pagina precarica, riletti dall'HTML (per i test).
export function loaderModules(html: string): string[] {
  const start = html.indexOf(LOADER_START);
  const end = html.indexOf(LOADER_END);
  if (start < 0 || end < start) return [];
  return [...html.slice(start, end).matchAll(/^\s*"(\/[\w./-]+\.js)",?$/gm)].map(match => match[1] ?? "");
}

const HAND_WRITTEN_FONTS = /[ \t]*<link rel="preload" href="\/fonts\/[^"]+" as="font" type="font\/woff2" crossorigin>\r?\n/g;
// Il modulo d'ingresso scritto nella testata, com'era fino a ottobre 2026: la prima volta si toglie.
const MODULE_SCRIPT = /[ \t]*<script type="module" src="\/app\.js\?v=\d+"><\/script>\r?\n/;
const STYLESHEET = /<link rel="stylesheet" href="\/styles\.css\?v=(\d+)">\r?\n/;
const BODY_END = /[ \t]*<\/body>/;

// Toglie un blocco fra due segnaposto, righe comprese.
function withoutBlock(html: string, startMark: string, endMark: string): string {
  const start = html.indexOf(startMark);
  const end = html.indexOf(endMark);
  if (start < 0 || end < start) return html;
  const lineStart = html.lastIndexOf("\n", start) + 1;
  const lineEnd = html.indexOf("\n", end) + 1;
  return html.slice(0, lineStart) + html.slice(lineEnd);
}

// L'HTML con i due blocchi al loro posto: i precarichi subito dopo il foglio di stile, il caricatore
// subito prima di </body>, con il ?v= del foglio di stile (la pagina ne ha uno solo). Si tolgono i
// blocchi di prima (e, la prima volta, i caratteri scritti a mano e lo <script type="module"> della
// testata) e si riscrivono.
export function withPreloads(html: string, lang: PageLanguage): string {
  const preloads = pagePreloads(html, lang);
  let rest = withoutBlock(
    withoutBlock(html.replace(HAND_WRITTEN_FONTS, "").replace(MODULE_SCRIPT, ""), PRELOADS_START, PRELOADS_END),
    LOADER_START,
    LOADER_END
  );
  const stylesheet = STYLESHEET.exec(rest);
  if (stylesheet === null) throw new ScriptError('<link rel="stylesheet" href="/styles.css?v=…"> non trovato nella pagina');
  const version = stylesheet[1] ?? "";
  const at = stylesheet.index + stylesheet[0].length;
  rest = `${rest.slice(0, at)}    ${preloadBlock(preloads)}\n${rest.slice(at)}`;
  const body = BODY_END.exec(rest);
  if (body === null) throw new ScriptError("</body> non trovato nella pagina");
  return `${rest.slice(0, body.index)}    ${loaderBlock(preloads.modules, version)}\n${rest.slice(body.index)}`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const page of sitePages()) {
    const url = new URL(page, PUBLIC);
    const html = readFileSync(url, "utf8");
    const next = withPreloads(html, pageLanguage(page));
    if (next !== html) writeFileSync(url, next);
    process.stdout.write(`${page}: ${next === html ? "già allineata" : "precarichi scritti"}\n`);
  }
}
