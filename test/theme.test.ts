import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { must } from "../src/site/errors.ts";

// Il blocco :root di public/styles.css e' la sola fonte dei colori del sito; public/theme.js li
// legge da li' una volta sola e li passa ai grafici. Questi controlli tengono la regola: un
// esadecimale scritto a mano in un modulo, o una tinta ripetuta nel CSS, tornano a essere due
// posti da cambiare e prima o poi scivolano l'uno dall'altro (era gia' successo con due grigi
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

void test("nessun modulo JavaScript pubblicato scrive un colore: solo theme.js li conosce", async () => {
  const modules = (await readdir(new URL("public/", root))).filter(name => name.endsWith(".js") && name !== "theme.js");
  assert.ok(modules.length > 3, "l'elenco dei moduli non dovrebbe essere vuoto");
  for (const name of modules) {
    const source = await readText(`public/${name}`);
    const hex = source.match(HEX) ?? [];
    assert.deepEqual(hex, [], `public/${name} scrive ${hex.join(", ")}: i colori vanno letti da theme.js (THEME.…), che li prende dal :root di styles.css`);
    assert.ok(!source.includes("rgba("), `public/${name} scrive un rgba(): anche i colori trasparenti sono variabili in :root, lette da theme.js`);
  }
});

void test("ogni variabile letta da theme.js è definita nel blocco :root di styles.css", async () => {
  const [theme, css] = await Promise.all([readText("public/theme.js"), readText("public/styles.css")]);
  const block = rootBlock(css);
  const names = [...theme.matchAll(/getPropertyValue\("(--[\w-]+)"\)|\bread\("(--[\w-]+)"\)/g)].map(match =>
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
