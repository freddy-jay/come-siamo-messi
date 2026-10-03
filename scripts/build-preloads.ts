// Scrive nella testata di ogni pagina i precarichi: i caratteri usati in cima alla pagina, gli
// snapshot che la pagina chiede appena parte e i moduli JavaScript che app.js importa.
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
import { MAIN_PAGES, SIDE_FEATURES, mainPage, sideFeatures, startPath } from "../src/site/page-start.ts";
import { ScriptError } from "./errors.ts";

export const PRELOADS_START = "<!-- precarichi:inizio (scritti da scripts/build-preloads.ts) -->";
export const PRELOADS_END = "<!-- precarichi:fine -->";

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
  // app.js lo trova già il browser nel <script type="module">, con il suo ?v=: si precarica il resto.
  const modules = [...new Set([...roots.slice(1), ...roots.flatMap(staticClosure)])].filter(path => path !== "/app.js").sort();
  return { data, modules };
}

// L'ordine e le priorità sono misurati, non scelti a occhio (telefono simulato: 400 ms di latenza,
// 1,6 Mbps). Con trenta precarichi tutti ad alta priorità messi prima del foglio di stile, il foglio
// arrivava a 2,6 s invece che a 1,3 s e la prima pittura slittava di più di un secondo: la banda era
// divisa in parti uguali. Così invece:
// - il blocco sta dopo il foglio di stile e app.js, che il browser chiede per primi;
// - i JSON e i due caratteri del testo (400 e 700) restano ad alta priorità: senza i dati la
//   risposta non si scrive;
// - i moduli e gli altri due caratteri vanno a fetchpriority="low": partono subito, senza aspettare
//   che app.js venga letto livello per livello, ma lasciano passare prima il foglio di stile.
// Risultato su /pensioni: prima pittura 1,5-1,6 s (1,4 s senza precarichi), dati e moduli pronti
// prima che app.js li chieda.
export function preloadBlock(preloads: PagePreloads): string {
  const low = (isLow: boolean): string => (isLow ? ' fetchpriority="low"' : "");
  const lines = [
    PRELOADS_START,
    ...preloads.data.map(path => `<link rel="preload" href="${path}" as="fetch" crossorigin>`),
    ...FONT_PRELOADS.map(font => `<link rel="preload" href="${font.href}" as="font" type="font/woff2" crossorigin${low(font.low)}>`),
    ...preloads.modules.map(path => `<link rel="modulepreload" href="${path}" fetchpriority="low">`),
    PRELOADS_END
  ];
  return lines.join("\n    ");
}

const HAND_WRITTEN_FONTS = /[ \t]*<link rel="preload" href="\/fonts\/[^"]+" as="font" type="font\/woff2" crossorigin>\r?\n/g;
const MODULE_SCRIPT = /<script type="module" src="\/app\.js\?v=\d+"><\/script>\r?\n/;

// L'HTML con il blocco al suo posto, subito dopo <script type="module" src="/app.js">: si toglie il
// blocco di prima (e, la prima volta, i precarichi dei caratteri scritti a mano) e lo si riscrive lì.
export function withPreloads(html: string, lang: PageLanguage): string {
  const block = preloadBlock(pagePreloads(html, lang));
  let rest = html.replace(HAND_WRITTEN_FONTS, "");
  const start = rest.indexOf(PRELOADS_START);
  const end = rest.indexOf(PRELOADS_END);
  if (start >= 0 && end > start) {
    const lineStart = rest.lastIndexOf("\n", start) + 1;
    const lineEnd = rest.indexOf("\n", end) + 1;
    rest = rest.slice(0, lineStart) + rest.slice(lineEnd);
  }
  const script = MODULE_SCRIPT.exec(rest);
  if (script === null) throw new ScriptError('<script type="module" src="/app.js?v=…"> non trovato nella pagina');
  const at = script.index + script[0].length;
  return `${rest.slice(0, at)}    ${block}\n${rest.slice(at)}`;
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
