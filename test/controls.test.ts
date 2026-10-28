import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { must } from "../src/site/errors.ts";
import { cssRules, declarations, selectorList } from "../scripts/css-rules.ts";
import { readSiteModule, siteModules } from "../scripts/site-modules.ts";

// Premere, mettere a fuoco, scegliere: tre gesti, una forma ciascuno, su tutte le pagine.
// Rotondo vuol dire "si preme" (pillole per i bottoni con una parola, cerchi da 44px per quelli con
// un segno solo); il fuoco è un anello solo, quello del design system; un campo è una scatola con
// l'etichetta dentro. Prima c'erano diciassette anelli scritti a mano, bottoni quadrati accanto a
// bottoni tondi e due modi di disegnare un campo su due pagine vicine.
const root = new URL("../", import.meta.url);
const readText = (path: string): Promise<string> => readFile(new URL(path, root), "utf8");
const stylesheet = (): Promise<string> => readText("public/styles.css");

const RING = "var(--focus-width) solid var(--focus)";

// Le sole forme ammesse per le proprietà dell'anello. outline: 0 vale solo per il controllo nudo
// dentro una scatola, che disegna l'anello al posto suo (controllato più sotto).
const ALLOWED: Readonly<Record<string, readonly string[]>> = {
  outline: [RING, "0"],
  "outline-color": ["var(--focus)", "var(--focus-inverse)"],
  "outline-offset": ["var(--focus-offset)", "var(--focus-offset-inset)"]
};

void test("il fuoco ha un anello solo, fatto con i gettoni del design system", async () => {
  const found: string[] = [];
  for (const { selector, body } of cssRules(await stylesheet()))
    for (const [property, value] of declarations(body)) {
      if (!property.startsWith("outline")) continue;
      const allowed = ALLOWED[property];
      if (allowed === undefined) found.push(`${selector} { ${property}: ${value} }: l'anello si scrive con outline, outline-color e outline-offset`);
      else if (!allowed.includes(value)) found.push(`${selector} { ${property}: ${value} }: ammessi ${allowed.join(" | ")}`);
    }
  assert.deepEqual(found, [], `anelli di fuoco scritti a mano in public/styles.css:\n${found.join("\n")}`);
});

void test("l'anello vale per tutto ciò che si raggiunge con la tastiera", async () => {
  const ring = cssRules(await stylesheet()).find(({ selector }) => selector === ":focus-visible");
  assert.ok(ring, 'public/styles.css deve avere la regola ":focus-visible" per tutto il sito');
  assert.deepEqual(declarations(ring.body), [
    ["outline", RING],
    ["outline-offset", "var(--focus-offset)"]
  ]);
});

// I campi: l'anello sta sulla scatola (:focus-within) e il controllo nudo dentro non ne disegna un
// secondo. Le due regole devono nominare le stesse scatole, altrimenti un campo resta senza anello.
void test("nei campi l'anello sta sulla scatola, e il controllo dentro lo toglie solo lì", async () => {
  const rules = cssRules(await stylesheet());
  const resets = rules.filter(({ body }) => declarations(body).some(([property, value]) => property === "outline" && value === "0"));
  assert.equal(resets.length, 1, `outline: 0 compare in ${resets.length} regole: ne resta una, quella dei controlli dentro le scatole`);
  const reset = /^:where\((.+)\) :is\(select, input\):focus-visible$/.exec(must(resets[0], "regola di outline: 0").selector);
  assert.ok(reset, "outline: 0 vale solo per :where(<scatole>) :is(select, input):focus-visible");
  const boxes = must(reset[1], "elenco delle scatole");
  const box = rules.find(({ selector }) => selector === `:where(${boxes}):focus-within`);
  assert.ok(box, `nessuna regola :where(${boxes}):focus-within: i controlli perdono l'anello e le scatole non lo prendono`);
  assert.deepEqual(declarations(box.body), [
    ["outline", RING],
    ["outline-offset", "var(--focus-offset)"]
  ]);
  assert.ok(selectorList(boxes).includes(".field-box"), "la scatola del design system, .field-box, deve stare nell'elenco");
});

// Sulle superfici che restano scure in tutti e due i temi l'anello diventa chiaro. Sono le stesse
// superfici in cui i link prendono il gradino chiaro: una superficie scura nuova le prende tutte e due.
void test("sui pannelli scuri l'anello è chiaro, sugli stessi pannelli dei link chiari", async () => {
  const rules = cssRules(await stylesheet());
  const inverse = rules.find(({ body }) => body.includes("outline-color: var(--focus-inverse)"));
  const surfaces = /^:is\((.+)\) :is\(:focus-visible, :focus-within\)$/.exec(must(inverse, "regola di --focus-inverse").selector);
  assert.ok(surfaces, "--focus-inverse vale per :is(<superfici scure>) :is(:focus-visible, :focus-within)");
  const list = must(surfaces[1], "superfici scure");
  const links = rules.find(({ selector, body }) => selector.endsWith(") a") && body.includes("color: var(--primary-light)"));
  assert.equal(must(links, "regola dei link sulle superfici scure").selector, `:is(${list}) a`);
  // Un nome di tag prende tutti gli elementi di quel tipo: con "footer" nell'elenco anche il
  // <footer class="playground-foot"> chiaro delle schede aveva l'anello bianco su fondo bianco.
  for (const surface of selectorList(list))
    assert.match(surface, /^[.[]/, `"${surface}" nell'elenco delle superfici scure: si nomina una classe o un attributo, non un tag`);
});

void test("nessun modulo del sito disegna o toglie l'anello da sé", () => {
  const modules = siteModules();
  assert.ok(modules.length >= 25, `moduli letti: ${modules.length}`);
  const found = modules.filter(file => /\.style\.outline|\boutline(?:-[a-z]+)?\s*:/.test(readSiteModule(file)));
  assert.deepEqual(found, [], `questi moduli scrivono un outline: l'anello sta in public/styles.css\n${found.join("\n")}`);
});

// ---------------------------------------------------------------------------
// Rotondo vuol dire "si preme"
// ---------------------------------------------------------------------------

// Bottoni con un segno solo (×, ←, frecce, menu, tema): un cerchio di almeno 44px.
const ROUND_BUTTONS = [
  ".nav-toggle",
  ".theme-switch",
  ".detail-close",
  ".inflation-panel-close",
  ".timeline-compare button",
  ".dialog-close",
  ".income-row-close",
  ".year-picker-close"
] as const;

// Bottoni, scelte e chip con una parola: pillole. Le schede e i bottoni che contengono più righe
// (le voci sotto le barre, i link a scheda) restano a 4px, come tutto ciò che contiene qualcosa.
// I gruppi del menu non stanno qui: sul telefono diventano righe del pannello, senza bordo né fondo.
const PILLS = [
  ".button",
  ".source-link",
  ".come-va-added button",
  ".stack-legend button",
  ".sankey-back",
  ".tax-average",
  ".year-chip",
  ".timeline-action",
  ".playground-share"
] as const;

// Le regole che nominano esattamente quel selettore (non una sua variante) e dichiarano la proprietà.
const rulesFor = (rules: readonly { selector: string; body: string }[], selector: string, property: string): Map<string, string>[] =>
  rules
    .filter(rule => selectorList(rule.selector).includes(selector))
    .map(rule => new Map(declarations(rule.body)))
    .filter(found => found.has(property));

void test("i bottoni con un segno solo sono cerchi da almeno 44px", async () => {
  const rules = cssRules(await stylesheet());
  for (const selector of ROUND_BUTTONS) {
    const shaped = rulesFor(rules, selector, "border-radius");
    assert.ok(shaped.length, `${selector}: nessuna regola gli dà una forma`);
    for (const found of shaped) assert.equal(found.get("border-radius"), "var(--radius-round)", `${selector} è un bottone con un segno solo: è un cerchio`);
    const sized = rulesFor(rules, selector, "width");
    assert.ok(sized.length, `${selector}: nessuna regola gli dà una misura`);
    for (const found of sized) {
      const width = /^(\d+)px$/.exec(found.get("width") ?? "")?.[1];
      assert.ok(width !== undefined && Number(width) >= 44, `${selector} è largo ${found.get("width") ?? "?"}: il bersaglio minimo è 44px`);
      assert.equal(found.get("height"), found.get("width"), `${selector}: largo e alto uguali, o il cerchio diventa un ovale`);
    }
  }
});

// Il link dell'altra lingua è disegnato in una pastiglia alta 26px, ma si tocca su 44x44px: il
// bersaglio è un riquadro trasparente del link stesso (::before), centrato su di lui, così né la
// pastiglia né l'intestazione crescono.
void test("il link dell'altra lingua si tocca su 44x44px", async () => {
  const rules = cssRules(await stylesheet());
  assert.ok(
    rulesFor(rules, ".lang-toggle a", "position").some(found => found.get("position") === "relative"),
    ".lang-toggle a { position: relative }: il riquadro si misura sul link"
  );
  const target = rulesFor(rules, ".lang-toggle a::before", "height");
  assert.equal(target.length, 1, ".lang-toggle a::before: il bersaglio trasparente del link");
  const found = must(target[0], "regola del bersaglio");
  assert.equal(found.get("height"), "44px", ".lang-toggle a::before: alto 44px");
  assert.equal(found.get("width"), "max(100%, 44px)", ".lang-toggle a::before: largo almeno 44px");
  assert.equal(found.get("transform"), "translate(-50%, -50%)", ".lang-toggle a::before: centrato sul link");
});

void test("i bottoni con una parola sono pillole", async () => {
  const rules = cssRules(await stylesheet());
  for (const selector of PILLS) {
    const shaped = rulesFor(rules, selector, "border-radius");
    assert.ok(shaped.length, `${selector}: nessuna regola gli dà una forma`);
    for (const found of shaped) assert.equal(found.get("border-radius"), "var(--radius-pill)", `${selector} si preme: è una pillola`);
  }
});

// ---------------------------------------------------------------------------
// Un campo solo
// ---------------------------------------------------------------------------

const pages = async (): Promise<string[]> => [
  ...(await readdir(new URL("public/", root))).filter(name => name.endsWith(".html")),
  ...(await readdir(new URL("public/en/", root))).filter(name => name.endsWith(".html")).map(name => `en/${name}`)
];

// L'etichetta sopra il campo, scritta come testo nudo dentro <label> prima del controllo: era il
// campo di /europa e /redditi. Il campo del sito ha l'etichetta in uno <span> dentro la scatola.
const LABEL_ABOVE = /<label\b[^>]*>(?!\s*<span)((?:\$\{[^}]*\}|[^<])+?)<(?:select|input|div)\b/g;

void test("ogni campo è una scatola con l'etichetta dentro, nelle pagine e nei moduli", async () => {
  const sources = [
    ...(await Promise.all((await pages()).map(async page => [`public/${page}`, await readText(`public/${page}`)] as const))),
    ...siteModules().map(file => [`src/site/${file}`, readSiteModule(file)] as const)
  ];
  assert.ok(sources.length >= 50, `sorgenti lette: ${sources.length}`);
  const found = sources.flatMap(([file, text]) =>
    [...text.matchAll(LABEL_ABOVE)].filter(match => /\S/.test(match[1] ?? "")).map(match => `${file}: ${match[0].slice(0, 120)}`)
  );
  assert.deepEqual(found, [], `campi con l'etichetta fuori dalla scatola (usa <label class="field-box"><span>…</span>…):\n${found.join("\n")}`);
});

void test("/europa e /redditi usano il campo del sito", async () => {
  const europe = readSiteModule("europe.ts");
  for (const control of ["metric", "year"])
    assert.match(europe, new RegExp(`<label class="field-box[^"]*"><span>[^<]*</span><select data-control="${control}"`), `il menu ${control} di /europa`);
  // La misura ha tre scelte: un menu da cinque voci o meno diventa la fila di pillole del design
  // system (.view-switch), con il nome del gruppo per chi usa un lettore di schermo.
  assert.match(europe, /<div class="view-switch[^"]*" role="group" aria-label="[^"]+"[^>]*data-unit-switch>/, "la misura di /europa è una fila di pillole");
  assert.doesNotMatch(europe, /data-control="unit"/, "la misura di /europa non è più un menu a tendina");
  for (const page of ["public/redditi.html", "public/en/redditi.html"]) {
    const html = await readText(page);
    assert.match(
      html,
      /<label for="income-amount" class="field-box"><span>[^<]+<\/span><div class="field-number"><input id="income-amount"/,
      `${page}: l'importo`
    );
    assert.match(html, /<label for="income-age" class="field-box"><span>[^<]+<\/span><select id="income-age"/, `${page}: la fascia d'età`);
  }
});

// iOS Safari ingrandisce la pagina quando il fuoco va su un controllo scritto sotto i 16px, e il
// sito non blocca lo zoom (niente maximum-scale, che non va aggiunto). I campi scrivono il valore a
// 12-14px; sotto i 768px li porta a 16px una regola sola, l'ultima del foglio, che pesa più delle
// regole dei componenti. Il test legge le regole che valgono a 390px (fuori dalle media query, o
// dentro una di sola larghezza che comprende 390px) e fallisce se una regola scrive un controllo
// sotto i 16px e vincerebbe sulla regola finale: dopo di lei, con più specificità o con !important.
const PHONE_WIDTH = 390;
const MIN_CONTROL_TEXT = 16;

// Una media query di sola larghezza in pixel; ogni altra condizione (movimento ridotto, puntatore)
// non vale, perché non è quella che cambia le misure dei campi.
// Un elenco con la virgola vale se vale una delle sue parti: «(max-width: 767px), (pointer: coarse)»
// vale sul telefono per la prima. Una condizione che non è una larghezza non vale.
const mediaApplies = (query: string, width: number): boolean =>
  query.split(",").some(branch =>
    [...branch.matchAll(/\(([^)]*)\)/g)].every(match => {
      const size = /^(min|max)-width:\s*(\d+)px$/.exec(must(match[1], "condizione").trim());
      if (!size) return false;
      const limit = Number(size[2]);
      return size[1] === "min" ? width >= limit : width <= limit;
    })
  );

// Le regole che valgono a una larghezza, nell'ordine del foglio. Le altre regole @ restano fuori.
const rulesAtWidth = (css: string, width: number): { selector: string; body: string }[] => {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const rules: { selector: string; body: string }[] = [];
  let index = 0;
  while (index < text.length) {
    const open = text.indexOf("{", index);
    if (open === -1) break;
    // Un'istruzione @ chiusa da un punto e virgola (@import, @charset) non fa parte del selettore.
    const prelude = text.slice(Math.max(index, text.lastIndexOf(";", open) + 1), open).trim();
    let depth = 1;
    let close = open + 1;
    for (; close < text.length && depth > 0; close += 1) {
      if (text.charAt(close) === "{") depth += 1;
      if (text.charAt(close) === "}") depth -= 1;
    }
    const inner = text.slice(open + 1, close - 1);
    if (prelude.startsWith("@media")) {
      if (mediaApplies(prelude.slice("@media".length), width)) rules.push(...cssRules(inner));
    } else if (!prelude.startsWith("@")) rules.push({ selector: prelude.replace(/\s+/g, " "), body: inner });
    index = close;
  }
  return rules;
};

// La specificità di un selettore semplice come [id, classi/attributi/pseudo-classi, tag]:
// :is() e :not() valgono quanto il loro argomento più pesante, :where() zero.
type Specificity = readonly [number, number, number];
const heavier = (a: Specificity, b: Specificity): boolean => (a[0] !== b[0] ? a[0] > b[0] : a[1] !== b[1] ? a[1] > b[1] : a[2] > b[2]);
const specificity = (selector: string): Specificity => {
  let rest = selector;
  let total: [number, number, number] = [0, 0, 0];
  for (let found = /:(is|not|where)\(/.exec(rest); found; found = /:(is|not|where)\(/.exec(rest)) {
    let depth = 1;
    let end = found.index + found[0].length;
    for (; end < rest.length && depth > 0; end += 1) {
      if (rest.charAt(end) === "(") depth += 1;
      if (rest.charAt(end) === ")") depth -= 1;
    }
    const inner = rest.slice(found.index + found[0].length, end - 1);
    if (found[1] !== "where") {
      const best = selectorList(inner)
        .map(specificity)
        .reduce<Specificity>((max, item) => (heavier(item, max) ? item : max), [0, 0, 0]);
      total = [total[0] + best[0], total[1] + best[1], total[2] + best[2]];
    }
    rest = `${rest.slice(0, found.index)} ${rest.slice(end)}`;
  }
  const count = (pattern: RegExp): number => (rest.match(pattern) ?? []).length;
  return [
    total[0] + count(/#[\w-]+/g),
    total[1] + count(/\.[\w-]+/g) + count(/\[[^\]]*\]/g) + count(/(?<!:):(?!:)[\w-]+/g),
    total[2] + count(/(?:^|[\s>+~])[a-z][\w-]*/g) + count(/::[\w-]+/g)
  ];
};

// Un selettore colpisce un controllo quando l'ultimo pezzo è un select, una textarea o un input.
const targetsControl = (item: string): boolean => /(?:^|[\s>+~])(?:select|textarea|input)\b[^\s>+~]*$/.test(item);
const pixels = (body: string): number | undefined => {
  for (const [property, value] of declarations(body).reverse()) {
    if (property !== "font-size" && property !== "font") continue;
    const size = /(\d+(?:\.\d+)?)px/.exec(value)?.[1];
    if (size !== undefined) return Number(size);
  }
  return undefined;
};

void test("sul telefono ogni campo è scritto ad almeno 16px, e la regola che lo fa resta l'ultima del foglio", async () => {
  const css = await stylesheet();
  const rules = rulesAtWidth(css, PHONE_WIDTH);
  const guard = must(rules.at(-1), "ultima regola del foglio");
  const last = must(cssRules(css).at(-1), "ultima regola del foglio");
  assert.equal(guard.selector, last.selector, "l'ultima regola del foglio deve valere sul telefono (dentro @media (max-width: 767px))");
  assert.match(guard.selector, /^:root :is\(select, textarea, input/, "l'ultima regola del foglio è quella dei campi a 16px");
  assert.equal(pixels(guard.body), MIN_CONTROL_TEXT, "la regola finale scrive i campi a 16px");
  const weight = specificity(guard.selector);
  const winners = rules.slice(0, -1).flatMap(({ selector, body }) => {
    const size = pixels(body);
    if (size === undefined || size >= MIN_CONTROL_TEXT) return [];
    return selectorList(selector)
      .filter(item => targetsControl(item) && (heavier(specificity(item), weight) || /font(?:-size)?\s*:[^;]*!important/.test(body)))
      .map(item => `${item}: ${size}px`);
  });
  assert.deepEqual(
    winners,
    [],
    `a ${PHONE_WIDTH}px queste regole scrivono un campo sotto i ${MIN_CONTROL_TEXT}px e pesano più della regola finale:\n${winners.join("\n")}`
  );
  // Il test vede davvero le regole che la regola finale corregge (quattro dal 28 ottobre 2026: il menu
  // «Anno» del conto della home è andato via con la home A2).
  const corrected = rules.filter(({ selector, body }) => selectorList(selector).some(targetsControl) && (pixels(body) ?? MIN_CONTROL_TEXT) < MIN_CONTROL_TEXT);
  assert.ok(corrected.length >= 4, `regole di campi sotto i 16px trovate: ${corrected.length}`);
});

void test("il controllo dentro una scatola non ha un bordo suo", async () => {
  const found = cssRules(await stylesheet())
    .filter(({ selector }) => selectorList(selector).some(item => /(?:^|[\s>])(?:select|input)(?::disabled)?$/.test(item)))
    .filter(({ body }) => declarations(body).some(([property, value]) => property === "border" && value !== "0"))
    .map(({ selector }) => selector);
  assert.deepEqual(found, [], `select e input con un bordo proprio: il bordo è della scatola (.field-box)\n${found.join("\n")}`);
});
