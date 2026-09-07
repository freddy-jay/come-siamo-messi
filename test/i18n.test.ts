import test from "node:test";
import assert from "node:assert/strict";
import { allKeys, catalogKeys, extractKeys } from "../scripts/i18n-keys.ts";
import { readSiteModule, siteModules } from "../scripts/site-modules.ts";
import { EN } from "../src/site/i18n/en.ts";

const placeholders = text => (text.match(/\{\d+\}/g) ?? []).sort();

test("extractKeys legge i template con valori, annidamenti ed escape come fa t()", () => {
  const source = 'a(t`Ciao`); b(t`Altre ${n} voci di ${x ? `${y}` : "z"}`); obj.t`no`; fmt`no`; t`con \\`backtick\\``';
  assert.deepEqual(extractKeys(source), ["Ciao", "Altre {0} voci di {1}", "con `backtick`"]);
});

test("ogni t`…` dei moduli del sito e ogni etichetta inferita del catalogo ha la traduzione inglese in public/i18n/en.js", () => {
  const missing = allKeys().filter(key => !(key in EN));
  assert.deepEqual(missing, [], "chiavi senza traduzione: node scripts/i18n-keys.mjs --missing");
});

test("le traduzioni inglesi usano gli stessi segnaposto della chiave italiana", () => {
  for (const key of allKeys()) {
    if (!(key in EN)) continue;
    assert.deepEqual(placeholders(EN[key]), placeholders(key), key);
    assert.ok(EN[key].trim().length > 0, `traduzione vuota: ${key}`);
  }
});

test("public/i18n/en.js non contiene chiavi che i moduli del sito non usano più", () => {
  const used = new Set(allKeys());
  const stale = Object.keys(EN).filter(key => !used.has(key));
  assert.deepEqual(stale, []);
});

test('i moduli del sito usano solo la forma t`…`: t("…") sfuggirebbe all\'estrattore e resterebbe in italiano', () => {
  for (const file of siteModules()) {
    assert.doesNotMatch(readSiteModule(file), /(^|[^\w$.])t\(["']/, `${file}: usa t\`testo\` al posto di t("testo")`);
  }
});

const EN_PAGES = [
  "index",
  "previsto-e-speso",
  "le-mie-tasse",
  "pensioni",
  "debito-pubblico",
  "ricchezza",
  "europa",
  "redditi",
  "regioni",
  "lavoro",
  "crescita",
  "pressione-fiscale",
  "catalogo"
];

test("ogni pagina pubblicata ha il clone inglese: stessi id, lang, canonical e hreflang in entrambe le direzioni", async () => {
  const { readFile } = await import("node:fs/promises");
  const ids = html => [...html.matchAll(/ id="([^"]+)"/g)].map(match => match[1]).sort();
  for (const name of EN_PAGES) {
    const it = await readFile(new URL(`../public/${name}.html`, import.meta.url), "utf8");
    const en = await readFile(new URL(`../public/en/${name}.html`, import.meta.url), "utf8");
    const path = name === "index" ? "" : `/${name}`;
    assert.deepEqual(ids(en), ids(it), `${name}: app.js aggancia gli id, devono coincidere`);
    assert.match(en, /<html lang="en">/, `${name}: lang="en"`);
    assert.ok(en.includes(`<link rel="canonical" href="https://www.comesiamomessi.it/en${path}">`), `${name}: canonical inglese senza barra finale`);
    for (const html of [it, en]) {
      assert.ok(html.includes(`hreflang="it" href="https://www.comesiamomessi.it${path || "/"}"`), `${name}: hreflang it`);
      assert.ok(html.includes(`hreflang="en" href="https://www.comesiamomessi.it/en${path}"`), `${name}: hreflang en`);
    }
    // I link interni della pagina inglese restano in inglese: /en/pensioni, /en#conti, mai /pensioni.
    // Il solo link italiano ammesso è il selettore lingua statico (hreflang="it").
    const stray = [...en.matchAll(/<a [^>]*href="(\/[^"]*)"[^>]*>/g)]
      .filter(match => !match[0].includes('hreflang="it"'))
      .map(match => match[1])
      .filter(href => !/^\/en(\/|#|$)/.test(href) && !/\.(css|js|json|png|xml|txt|svg)(\?|$)/.test(href));
    assert.deepEqual(stray, [], `${name}: link interni senza /en`);
    assert.doesNotMatch(en, /[—–]/, `${name}: niente trattini lunghi nei testi`);
    assert.ok(en.includes(`?v=${(it.match(/\?v=(\d+)/) ?? [])[1]}`), `${name}: stessa versione degli asset della pagina italiana`);
  }
});

test("la sitemap elenca le pagine inglesi", async () => {
  const { readFile } = await import("node:fs/promises");
  const sitemap = await readFile(new URL("../public/sitemap.xml", import.meta.url), "utf8");
  for (const name of EN_PAGES) {
    const path = name === "index" ? "" : `/${name}`;
    assert.ok(sitemap.includes(`<loc>https://www.comesiamomessi.it/en${path}</loc>`), `manca /en${path}`);
  }
});

test("extractKeys trova anche un t`…` annidato dentro ${…} di un altro t`…`", () => {
  assert.deepEqual(extractKeys("t`Vedi ${t`dentro`} qui`"), ["dentro", "Vedi {0} qui"]);
});

test("le etichette inferite del catalogo sono un insieme piccolo e stabile", () => {
  const keys = catalogKeys();
  assert.ok(keys.length > 10 && keys.length < 80, `${keys.length} etichette: se esplodono, sync-catalog.mjs sta producendo testo libero`);
});

test("atlas.en.json rispecchia atlas.json: stessa struttura, stessi id e codici, testi tradotti", async () => {
  const { readFile } = await import("node:fs/promises");
  const it = JSON.parse(await readFile(new URL("../public/data/atlas.json", import.meta.url), "utf8"));
  const en = JSON.parse(await readFile(new URL("../public/data/atlas.en.json", import.meta.url), "utf8"));
  const walk = (left, right, path) => {
    if (Array.isArray(left)) {
      assert.ok(Array.isArray(right) && right.length === left.length, `${path}: array diverso`);
      left.forEach((item, index) => walk(item, right[index], `${path}[${index}]`));
    } else if (left && typeof left === "object") {
      assert.deepEqual(Object.keys(right ?? {}), Object.keys(left), `${path}: chiavi diverse`);
      for (const key of Object.keys(left)) walk(left[key], right[key], `${path}.${key}`);
    } else if (typeof left === "string") {
      assert.ok(typeof right === "string" && right.trim(), `${path}: testo mancante`);
      if (/^[A-Z0-9_./-]+$/.test(left)) assert.equal(right, left, `${path}: codice cambiato`);
      assert.doesNotMatch(right, /[—]/, `${path}: niente trattini lunghi`);
    } else {
      assert.equal(right, left, `${path}: valore diverso`);
    }
  };
  walk(it, en, "atlas");
  assert.deepEqual(
    en.profiles.map(profile => profile.id),
    it.profiles.map(profile => profile.id)
  );
});
