import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { must } from "../src/site/errors.ts";
import { emittedPath, siteModules } from "../scripts/site-modules.ts";

// Il blocco :root di public/styles.css è la sola fonte dei colori del sito; public/theme.js li
// legge da lì una volta sola e li passa ai grafici. Questi controlli tengono la regola: un
// esadecimale scritto a mano in un modulo, o una tinta ripetuta nel CSS, tornano a essere due
// posti da cambiare e prima o poi scivolano l'uno dall'altro (era già successo con due grigi
// a un punto per canale di distanza).
const root = new URL("../", import.meta.url);
const readText = (path: string): Promise<string> => readFile(new URL(path, root), "utf8");

// #abc, #aabbcc, #aabbccdd. Il guardiano finale evita i selettori di id (#debito-pubblico).
const HEX = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{4}|[0-9a-fA-F]{3})(?![0-9a-zA-Z_-])/g;
// #fff e #ffffff sono la stessa tinta: senza questa normalizzazione una ripetizione sfugge.
const normalize = (hex: string): string => {
  const value = hex.toLowerCase();
  return value.length === 4 ? `#${value[1]}${value[1]}${value[2]}${value[2]}${value[3]}${value[3]}` : value;
};

const rootBlock = (css: string): string => {
  const start = css.indexOf(":root {");
  assert.ok(start >= 0, "public/styles.css deve avere un blocco :root");
  return css.slice(start, css.indexOf("}", start) + 1);
};

// Il secondo blocco di colore: il tema scuro ridefinisce i ruoli, sempre come var(--it-color-…).
const darkBlock = (css: string): string => {
  const start = css.indexOf(':root[data-theme="dark"] {');
  assert.ok(start >= 0, 'public/styles.css deve avere un blocco :root[data-theme="dark"]');
  return css.slice(start, css.indexOf("}", start) + 1);
};

// La parola chiave white è un colore scritto a mano come un esadecimale, ma HEX non la vede. Nel
// tema scuro i riempimenti pieni diventano chiari e un testo white sopra di loro sparisce: il testo
// sopra un riempimento passa da --on-primary, --on-negative, --on-selected o --stack-1/2/3-text, il
// bianco pieno è il ruolo --white (siteTheme().white nei moduli). Il guardiano davanti lascia
// passare proprio quelle due forme (--white, .white), quello dietro la proprietà white-space.
const WHITE = /(?<![\w.-])white(?![\w-])/;

// L'elenco dei moduli esce da siteModules(), che cammina src/site/ per intero: una readdir
// sulla sola public/ vedeva i file in cima e saltava in silenzio i sedici sotto public/app/,
// cioè charts.js e home.js, proprio quelli dove un colore scritto a mano può finire.
void test("nessun modulo JavaScript pubblicato scrive un colore: solo theme.js li conosce", async () => {
  const modules = siteModules().filter(name => name !== "theme.ts");
  assert.ok(
    modules.length >= 25,
    `i moduli controllati sono ${modules.length}: se sono meno di venticinque l'elenco ha smesso di scendere nelle sottocartelle di src/site/`
  );
  for (const file of modules) {
    const name = emittedPath(file);
    // Il file emesso e il sorgente: tsc toglie i commenti (removeComments in tsconfig.site.json),
    // e la regola vale anche lì, quindi i commenti si controllano nel .ts.
    const source = `${await readText(`public/${name}`)}\n${await readText(`src/site/${file}`)}`;
    const hex = source.match(HEX) ?? [];
    assert.deepEqual(hex, [], `public/${name} scrive ${hex.join(", ")}: i colori vanno letti da theme.js (THEME.…), che li prende dal :root di styles.css`);
    assert.ok(!source.includes("rgba("), `public/${name} scrive un rgba(): anche i colori trasparenti sono variabili in :root, lette da theme.js`);
  }
});

void test("la parola chiave white non compare fuori dai due blocchi di colore e da theme.js: il bianco è un ruolo", async () => {
  const modules = siteModules()
    .map(emittedPath)
    .filter(name => name !== "theme.js");
  for (const name of modules) {
    const lines = (await readText(`public/${name}`)).split("\n").filter(line => WHITE.test(line));
    assert.deepEqual(
      lines,
      [],
      `public/${name} scrive la parola chiave white: il bianco pieno si legge come siteTheme().white, il testo sopra un riempimento con il suo ruolo --on-…`
    );
  }
  const css = await readText("public/styles.css");
  const outside = css.replace(rootBlock(css), "").replace(darkBlock(css), "");
  const lines = outside
    .split("\n")
    .filter(line => WHITE.test(line))
    .map(line => line.trim());
  assert.deepEqual(
    lines,
    [],
    `public/styles.css usa la parola chiave white fuori da :root e :root[data-theme="dark"]: ${lines.join(" | ")}. Il bianco pieno è var(--white), il testo sopra un riempimento usa il ruolo --on-… del riempimento`
  );
});

void test("ogni variabile letta da theme.js è definita nel blocco :root di styles.css", async () => {
  const [theme, css] = await Promise.all([readText("public/theme.js"), readText("public/styles.css")]);
  const block = rootBlock(css);
  // read() legge un colore, readNumber() una misura della geometria dei grafici: tutte e due
  // devono trovare la variabile nel blocco :root.
  const names = [...theme.matchAll(/getPropertyValue\("(--[\w-]+)"\)|\bread(?:Number)?\("(--[\w-]+)"\)/g)].map(match =>
    must(match[1] ?? match[2], "gruppo di cattura del nome della variabile in theme.js")
  );
  assert.ok(names.length > 20, "theme.js deve leggere le variabili con un nome scritto per esteso, o questo controllo non le vede");
  for (const name of new Set(names)) {
    assert.ok(new RegExp(`(^|\\n)\\s*${name}\\s*:`).test(block), `theme.js legge ${name}, che il blocco :root di public/styles.css non definisce`);
  }
});

void test("fuori da :root styles.css non ripete un esadecimale: le tinte ripetute sono variabili", async () => {
  const css = await readText("public/styles.css");
  const block = rootBlock(css);
  const counts = new Map<string, number>();
  for (const hex of css.match(HEX) ?? []) {
    const key = normalize(hex);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const outside = new Set((css.slice(css.indexOf(block) + block.length).match(HEX) ?? []).map(normalize).filter(hex => (counts.get(hex) ?? 0) > 1));
  assert.deepEqual([...outside], [], `queste tinte compaiono più di una volta in public/styles.css e vanno messe in :root: ${[...outside].join(", ")}`);
});

// readNumber() in theme.ts accetta solo un numero in pixel ("2.5px") o un numero puro ("0.58"), e
// altrimenti lancia. theme.js si legge all'import di app.js: una misura scritta ".58", "1.5rem" o
// con un calc() fermerebbe app.js su tutte le pagine, non solo sui grafici, e lo scoprirebbe il
// browser, non i test. Qui si segue il valore come fa il browser (var() nel blocco :root e nei
// gettoni .italia) e lo si controlla con la stessa forma di readNumber().
const PIXELS = /^(-?\d+(?:\.\d+)?)(?:px)?$/;

void test("ogni misura letta da readNumber() è un numero che theme.js sa leggere", async () => {
  const [theme, css, tokens] = await Promise.all([readText("public/theme.js"), readText("public/styles.css"), readText("public/vendor/tokens-italia.css")]);
  const blocks = [rootBlock(css), tokens];
  const valueOf = (name: string): string => {
    for (const block of blocks) {
      const found = new RegExp(`(?:^|[\\s;{])${name}\\s*:\\s*([^;]+);`).exec(block)?.[1];
      if (found !== undefined) return found.trim();
    }
    return "";
  };
  const resolve = (name: string, depth = 0): string => {
    const value = valueOf(name);
    const reference = /^var\((--[\w-]+)\)$/.exec(value)?.[1];
    return reference !== undefined && depth < 5 ? resolve(reference, depth + 1) : value;
  };
  const names = [...theme.matchAll(/\breadNumber\("(--[\w-]+)"\)/g)].map(match => must(match[1], "nome della misura letta da readNumber()"));
  assert.ok(names.length >= 20, `theme.js legge ${names.length} misure con readNumber(): il controllo ha smesso di vederle`);
  for (const name of names) {
    const value = resolve(name);
    assert.match(
      value,
      PIXELS,
      `${name} vale "${value}": readNumber() legge solo pixel o numeri puri, e con un valore diverso app.js si ferma su tutte le pagine`
    );
  }
});
