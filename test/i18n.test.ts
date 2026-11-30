import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { allKeys, catalogKeys, extractKeys } from "../scripts/i18n-keys.ts";
import { readSiteModule, siteModules } from "../scripts/site-modules.ts";
import { EN } from "../src/site/i18n/en.ts";
import { isAtlasSnapshot } from "../src/site/types.ts";
import { must } from "../src/site/errors.ts";

const placeholders = (text: string): string[] => (text.match(/\{\d+\}/g) ?? []).sort();

void test("extractKeys legge i template con valori, annidamenti ed escape come fa t()", () => {
  const source = 'a(t`Ciao`); b(t`Altre ${n} voci di ${x ? `${y}` : "z"}`); obj.t`no`; fmt`no`; t`con \\`backtick\\``';
  assert.deepEqual(extractKeys(source), ["Ciao", "Altre {0} voci di {1}", "con `backtick`"]);
});

// Lo spazio indivisibile fra cifra e unità si scrive come escape nel modello: la chiave che t()
// calcola a runtime contiene il carattere, e l'estrattore deve produrre lo stesso carattere, non
// le cinque lettere dopo la barra, o la chiave di src/site/i18n/en.ts non verrebbe mai trovata.
void test("extractKeys legge lo spazio indivisibile scritto come escape, come fa JavaScript", () => {
  const escape = "\\" + "u00a0";
  assert.deepEqual(extractKeys("t`${n}" + escape + "mila`"), [`{0}${String.fromCharCode(0xa0)}mila`]);
});

void test("ogni t`…` dei moduli del sito e ogni etichetta inferita del catalogo ha la traduzione inglese in public/i18n/en.js", () => {
  const missing = allKeys().filter(key => !(key in EN));
  assert.deepEqual(missing, [], "chiavi senza traduzione: node scripts/i18n-keys.ts --missing");
});

void test("le traduzioni inglesi usano gli stessi segnaposto della chiave italiana", () => {
  for (const key of allKeys()) {
    if (!(key in EN)) continue;
    const translation = must(EN[key], key);
    assert.deepEqual(placeholders(translation), placeholders(key), key);
    assert.ok(translation.trim().length > 0, `traduzione vuota: ${key}`);
  }
});

void test("public/i18n/en.js non contiene chiavi che i moduli del sito non usano più", () => {
  const used = new Set(allKeys());
  const stale = Object.keys(EN).filter(key => !used.has(key));
  assert.deepEqual(stale, []);
});

void test('i moduli del sito usano solo la forma t`…`: t("…") sfuggirebbe all\'estrattore e resterebbe in italiano', () => {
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
  "viaggio-di-un-euro",
  "catalogo",
  "vocabolario",
  "agevolazioni"
] as const;

const ids = (html: string): string[] => [...html.matchAll(/ id="([^"]+)"/g)].map(match => must(match[1], "attributo id")).sort();

void test("ogni pagina pubblicata ha il clone inglese: stessi id, lang, canonical e hreflang in entrambe le direzioni", async () => {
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
    // Il solo link italiano ammesso è il selettore lingua statico (hreflang="it"). La home inglese con
    // una domanda nell'indirizzo è /en?detail=…, come /en#conti (il percorso «Il bilancio in 4 domande»).
    const stray = [...en.matchAll(/<a [^>]*href="(\/[^"]*)"[^>]*>/g)]
      .filter(match => !match[0].includes('hreflang="it"'))
      .map(match => must(match[1], "attributo href"))
      .filter(href => !/^\/en(\/|#|\?|$)/.test(href) && !/\.(css|js|json|png|xml|txt|svg)(\?|$)/.test(href));
    assert.deepEqual(stray, [], `${name}: link interni senza /en`);
    assert.doesNotMatch(en, /[—–]/, `${name}: niente trattini lunghi nei testi`);
    const version = (/\?v=(\d+)/.exec(it) ?? [])[1];
    assert.ok(version !== undefined && en.includes(`?v=${version}`), `${name}: stessa versione degli asset della pagina italiana`);
  }
});

void test("la sitemap elenca le pagine inglesi", async () => {
  const sitemap = await readFile(new URL("../public/sitemap.xml", import.meta.url), "utf8");
  for (const name of EN_PAGES) {
    const path = name === "index" ? "" : `/${name}`;
    assert.ok(sitemap.includes(`<loc>https://www.comesiamomessi.it/en${path}</loc>`), `manca /en${path}`);
  }
});

void test("extractKeys trova anche un t`…` annidato dentro ${…} di un altro t`…`", () => {
  assert.deepEqual(extractKeys("t`Vedi ${t`dentro`} qui`"), ["dentro", "Vedi {0} qui"]);
});

void test("le etichette inferite del catalogo sono un insieme piccolo e stabile", () => {
  const keys = catalogKeys();
  assert.ok(keys.length > 10 && keys.length < 80, `${keys.length} etichette: se esplodono, sync-catalog.ts sta producendo testo libero`);
});

// Un albero JSON qualsiasi è un array, un oggetto "piatto" (mai un array) o un valore
// scalare: la guardia distingue il secondo caso, dato che typeof non lo fa da solo.
function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// Confronta ricorsivamente due alberi JSON già validati in superficie (atlas.json e il suo
// gemello inglese): stessa forma, stessi codici, testo tradotto e presente.
const walk = (left: unknown, right: unknown, path: string): void => {
  if (Array.isArray(left)) {
    if (!Array.isArray(right) || right.length !== left.length) {
      assert.fail(`${path}: array diverso`);
    }
    left.forEach((item, index) => {
      walk(item, right[index], `${path}[${index}]`);
    });
  } else if (isRecord(left)) {
    const rightObject = isRecord(right) ? right : {};
    assert.deepEqual(Object.keys(rightObject), Object.keys(left), `${path}: chiavi diverse`);
    for (const key of Object.keys(left)) walk(left[key], rightObject[key], `${path}.${key}`);
  } else if (typeof left === "string") {
    if (typeof right !== "string" || !right.trim()) {
      assert.fail(`${path}: testo mancante`);
    }
    if (/^[A-Z0-9_./-]+$/.test(left)) assert.equal(right, left, `${path}: codice cambiato`);
    assert.doesNotMatch(right, /[—]/, `${path}: niente trattini lunghi`);
  } else {
    assert.equal(right, left, `${path}: valore diverso`);
  }
};

void test("atlas.en.json rispecchia atlas.json: stessa struttura, stessi id e codici, testi tradotti", async () => {
  const it: unknown = JSON.parse(await readFile(new URL("../public/data/atlas.json", import.meta.url), "utf8"));
  const en: unknown = JSON.parse(await readFile(new URL("../public/data/atlas.en.json", import.meta.url), "utf8"));
  if (!isAtlasSnapshot(it)) {
    assert.fail("atlas.json non ha la forma attesa");
  }
  if (!isAtlasSnapshot(en)) {
    assert.fail("atlas.en.json non ha la forma attesa");
  }
  walk(it, en, "atlas");
  assert.deepEqual(
    en.profiles.map(profile => profile.id),
    it.profiles.map(profile => profile.id)
  );
});
