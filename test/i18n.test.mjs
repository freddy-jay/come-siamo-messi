import test from "node:test";
import assert from "node:assert/strict";
import { appKeys, extractKeys } from "../scripts/i18n-keys.mjs";
import { EN } from "../public/i18n/en.js";

const placeholders = text => (text.match(/\{\d+\}/g) ?? []).sort();

test("extractKeys legge i template con valori, annidamenti ed escape come fa t()", () => {
  const source = "a(t`Ciao`); b(t`Altre ${n} voci di ${x ? `${y}` : \"z\"}`); obj.t`no`; fmt`no`; t`con \\`backtick\\``";
  assert.deepEqual(extractKeys(source), ["Ciao", "Altre {0} voci di {1}", "con `backtick`"]);
});

test("ogni t`…` di app.js ha la traduzione inglese in public/i18n/en.js", () => {
  const missing = appKeys().filter(key => !(key in EN));
  assert.deepEqual(missing, [], "chiavi senza traduzione: node scripts/i18n-keys.mjs --missing");
});

test("le traduzioni inglesi usano gli stessi segnaposto della chiave italiana", () => {
  for (const key of appKeys()) {
    if (!(key in EN)) continue;
    assert.deepEqual(placeholders(EN[key]), placeholders(key), key);
    assert.ok(EN[key].trim().length > 0, `traduzione vuota: ${key}`);
  }
});

test("public/i18n/en.js non contiene chiavi che app.js non usa più", () => {
  const used = new Set(appKeys());
  const stale = Object.keys(EN).filter(key => !used.has(key));
  assert.deepEqual(stale, []);
});

test("app.js usa solo la forma t`…`: t(\"…\") sfuggirebbe all'estrattore e resterebbe in italiano", async () => {
  const { readFile } = await import("node:fs/promises");
  const app = await readFile(new URL("../public/app.js", import.meta.url), "utf8");
  assert.doesNotMatch(app, /(^|[^\w$.])t\(["']/, "usa t`testo` al posto di t(\"testo\")");
});

const EN_PAGES = ["index", "le-mie-tasse", "pensioni", "debito-pubblico", "ricchezza", "catalogo"];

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
    const stray = [...en.matchAll(/href="(\/[^"]*)"/g)].map(match => match[1])
      .filter(href => !/^\/en(\/|#|$)/.test(href) && !/\.(css|js|png|xml|txt|svg)(\?|$)/.test(href));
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
