import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { cssRules, declarations, selectorList } from "../scripts/css-rules.ts";
import { readSiteModule, siteModules } from "../scripts/site-modules.ts";

// Il foglio di stile non tiene niente di morto, e le pagine non vestono i componenti. Prima c'erano
// diciannove componenti che nessuna pagina usava (il pannello a bolla dell'eroe, la griglia dei
// temi, la barra a tasselli in HTML), diciotto variabili dichiarate e mai lette, e una ventina di
// regole #id che cambiavano colore, corpo o forma a un componente su una pagina sola.
const root = new URL("../", import.meta.url);
const readText = (path: string): Promise<string> => readFile(new URL(path, root), "utf8");
const stylesheet = (): Promise<string> => readText("public/styles.css");
const withoutComments = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, "");

const pages = async (): Promise<string[]> => [
  ...(await readdir(new URL("public/", root))).filter(name => name.endsWith(".html")).map(name => `public/${name}`),
  ...(await readdir(new URL("public/en/", root))).filter(name => name.endsWith(".html")).map(name => `public/en/${name}`)
];

// Tutto il testo che può nominare una classe o leggere una variabile: pagine e moduli del sito.
const siteText = async (): Promise<string> => [...(await Promise.all((await pages()).map(readText))), ...siteModules().map(readSiteModule)].join("\n");

const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\-]/g, "\\$&");

void test("ogni variabile dichiarata la legge qualcuno", async () => {
  const css = withoutComments(await stylesheet());
  const text = await siteText();
  const declared = new Set([...css.matchAll(/(--[\w-]+)\s*:/g)].map(match => match[1] ?? ""));
  const used = new Set([...css.matchAll(/var\(\s*(--[\w-]+)/g)].map(match => match[1] ?? ""));
  assert.ok(declared.size >= 150, `variabili dichiarate: ${declared.size}`);
  const unread = [...declared].filter(name => !used.has(name) && !text.includes(`"${name}"`) && !text.includes(`var(${name}`));
  assert.deepEqual(unread, [], `variabili che nessuno legge: toglierle, o usarle dove una regola ne riscrive il valore\n${unread.join("\n")}`);
});

// Le classi costruite da un modulo con un pezzo variabile, che un grep non trova intere.
const BUILT: ReadonlyMap<string, string> = new Map([
  ["theme-switch-header", "src/site/app/theme-switch.ts: theme-switch-${place}"],
  ["theme-switch-panel", "src/site/app/theme-switch.ts: theme-switch-${place}"],
  // Il viaggio di un euro: le righe dello scontrino, le quattro parti del litro e la sua legenda,
  // le quattro linee del risparmio nella legenda in HTML.
  ["is-total", "src/site/euro-journey.ts: is-${kind}"],
  ["is-sum", "src/site/euro-journey.ts: is-${kind}"],
  ["journey-litre-product", "src/site/euro-journey.ts: journey-litre-${id}"],
  ["journey-litre-excise", "src/site/euro-journey.ts: journey-litre-${id}"],
  ["journey-litre-vat", "src/site/euro-journey.ts: journey-litre-${id}"],
  ["journey-litre-vat-excise", "src/site/euro-journey.ts: journey-litre-${id}"],
  ["journey-litre-key-product", "src/site/euro-journey.ts: journey-litre-key-${id}"],
  ["journey-litre-key-excise", "src/site/euro-journey.ts: journey-litre-key-${id}"],
  ["journey-litre-key-vat", "src/site/euro-journey.ts: journey-litre-key-${id}"],
  ["journey-litre-key-vat-excise", "src/site/euro-journey.ts: journey-litre-key-${id}"],
  ["is-needed", "src/site/euro-journey.ts: is-${key}"],
  ["is-bondGross", "src/site/euro-journey.ts: is-${key}"],
  ["is-bondNet", "src/site/euro-journey.ts: is-${key}"],
  // Il vocabolario: i tre scaglioni IRPEF dell'esempio.
  ["slice-1", "src/site/vocabolario.ts: slice-${index + 1}"],
  ["slice-2", "src/site/vocabolario.ts: slice-${index + 1}"],
  ["slice-3", "src/site/vocabolario.ts: slice-${index + 1}"]
]);

void test("ogni classe del foglio esiste in una pagina o in un modulo", async () => {
  const css = withoutComments(await stylesheet());
  const text = await siteText();
  const classes = new Set<string>();
  for (const { selector } of cssRules(css)) for (const match of selector.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)) classes.add(match[1] ?? "");
  assert.ok(classes.size >= 300, `classi lette: ${classes.size}`);
  const dead = [...classes].filter(name => !BUILT.has(name) && !new RegExp(`(^|[^\\w-])${escape(name)}($|[^\\w-])`).test(text)).sort();
  assert.deepEqual(dead, [], `classi che nessuna pagina e nessun modulo usa: regole morte da togliere\n${dead.join("\n")}`);
});

// Una regola di pagina può spostare, allineare, ridimensionare un componente; non può cambiarne
// colore, carattere o forma. Un aspetto diverso è una variante del componente, con il suo nome.
const LAYOUT: ReadonlySet<string> = new Set([
  "display",
  "flex",
  "flex-direction",
  "flex-wrap",
  "align-items",
  "justify-content",
  "gap",
  "grid-template-columns",
  "grid-auto-flow",
  "grid-auto-columns",
  "margin",
  "margin-top",
  "padding",
  "padding-right",
  "min-width",
  "max-width",
  "min-height",
  "overflow-x",
  "white-space",
  "scroll-margin-top"
]);

void test("le regole di pagina (#id) dispongono i componenti, non li vestono", async () => {
  const found: string[] = [];
  for (const { selector, body } of cssRules(withoutComments(await stylesheet()))) {
    if (selector.startsWith("@") || !selectorList(selector).some(item => item.includes("#"))) continue;
    for (const [property] of declarations(body)) if (!LAYOUT.has(property)) found.push(`${selector} { ${property} }`);
  }
  assert.deepEqual(found, [], `regole di pagina che cambiano l'aspetto di un componente: diventano una variante del componente\n${found.join("\n")}`);
});

// L'inclinazione è della cornice: il marchio, le schede che si premono, le icone che girano. Niente
// che abbia una misura, una lunghezza o una posizione che dice un numero si inclina o si ingrandisce.
const CHROME = [
  ".brand-mark",
  ".question-card:hover",
  ".next-grid a:hover",
  ".next-grid a:focus-visible",
  '.nav-group-toggle[aria-expanded="true"] .nav-group-caret',
  '.nav-toggle[aria-expanded="true"] span:nth-child(1)',
  '.nav-toggle[aria-expanded="true"] span:nth-child(3)',
  ".income-axis-y",
  "from",
  // Lo stato premuto dei comandi compatti (HIG Buttons, «Always include a press state»): sono
  // bottoni, non dati, e si stringono appena per il tempo del tocco.
  ":where(.button, .view-switch button, .year-chip, .timeline-action, .question-step, .question-dot, .tax-average, .playground-share, .theme-switch, .nav-toggle, .dialog-close, .year-picker-close, .inflation-panel-close, .income-row-close, .question-slide-open, .theme-pill, .vocabulary-example-toggle):not(:disabled):active"
] as const;

void test("si inclinano e si ingrandiscono solo le cose della cornice, mai i dati", async () => {
  const found: string[] = [];
  for (const { selector, body } of cssRules(withoutComments(await stylesheet()))) {
    const transform = declarations(body).find(([property]) => property === "transform")?.[1] ?? "";
    if (!/rotate\(|scale\(/.test(transform)) continue;
    const outside = selectorList(selector).filter(item => !CHROME.some(chrome => item === chrome));
    if (outside.length) found.push(`${outside.join(", ")} { transform: ${transform} }`);
  }
  assert.deepEqual(found, [], `inclinazioni o ingrandimenti fuori dalla cornice (decisione D8)\n${found.join("\n")}`);
});

void test("i richiami hanno un filo solo, e caratteri e spaziature vengono dai gettoni", async () => {
  const found: string[] = [];
  for (const { selector, body } of cssRules(withoutComments(await stylesheet()))) {
    if (selector.startsWith("@")) continue;
    for (const [property, value] of declarations(body)) {
      if (property === "border-left" && value.includes("solid var(--primary)") && value !== "var(--callout-rule) solid var(--primary)")
        found.push(`${selector} { border-left: ${value} }: il filo dei richiami è var(--callout-rule)`);
      if (property === "font-family" && !/^(var\(--font-(sans|display|mono)\)|inherit)$/.test(value))
        found.push(`${selector} { font-family: ${value} }: i caratteri sono var(--font-sans|display|mono)`);
      if (property === "letter-spacing" && !/^(0|inherit|var\(--tracking-(short|narrow|tight)\))$/.test(value))
        found.push(`${selector} { letter-spacing: ${value} }: la spaziatura è 0 o un gettone --tracking-*, mai in em`);
    }
  }
  assert.deepEqual(found, [], found.join("\n"));
});
