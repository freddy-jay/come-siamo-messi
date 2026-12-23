import test from "node:test";
import assert from "node:assert/strict";
import { changesContent, contentLine, pageFile, readLastmods, staleLastmods, withLastmods } from "../scripts/build-sitemap.ts";
import { SITE_ORIGIN } from "../scripts/site.ts";

// I lastmod della sitemap vengono dalla storia git (scripts/build-sitemap.ts); la CI ha un clone
// superficiale, quindi qui si prova la regola, non le date.

void test("pageFile porta ogni URL della sitemap al suo HTML", () => {
  assert.equal(pageFile(`${SITE_ORIGIN}/`), "public/index.html");
  assert.equal(pageFile(`${SITE_ORIGIN}/en`), "public/en/index.html");
  assert.equal(pageFile(`${SITE_ORIGIN}/pensioni`), "public/pensioni.html");
  assert.equal(pageFile(`${SITE_ORIGIN}/en/note-legali`), "public/en/note-legali.html");
  assert.throws(() => pageFile("https://example.org/pensioni"));
});

void test("contentLine toglie ?v= e ignora l'elenco dei moduli del caricatore", () => {
  assert.equal(contentLine('    <link rel="stylesheet" href="/styles.css?v=372">'), '<link rel="stylesheet" href="/styles.css">');
  assert.equal(contentLine('        "/fetch-snapshot.js",'), "");
  assert.equal(contentLine('        "/app.js?v=12"'), "");
  assert.equal(contentLine('<link rel="modulepreload" href="/pages.js">'), "");
  assert.equal(
    contentLine('      ]) document.head.append(Object.assign(document.createElement("link"), { rel: "modulepreload", href: href + "?v=12" }));'),
    ""
  );
  assert.equal(contentLine("<h1>Quanto pesano le pensioni?</h1>"), "<h1>Quanto pesano le pensioni?</h1>");
});

void test("changesContent: un ?v= alzato o un modulo in più non sono un cambiamento, una frase sì", () => {
  const bump = ["--- a/public/pensioni.html", "+++ b/public/pensioni.html", '-<link href="/styles.css?v=371">', '+<link href="/styles.css?v=372">'].join("\n");
  assert.equal(changesContent(bump), false);
  assert.equal(changesContent(['+        "/pages.js",'].join("\n")), false);
  const text = ["-<p>Nel 2023 spendiamo 340 miliardi.</p>", "+<p>Nel 2024 spendiamo 350 miliardi.</p>"].join("\n");
  assert.equal(changesContent(text), true);
  assert.equal(changesContent("+<p>Una riga nuova.</p>"), true);
  assert.equal(changesContent(""), false);
});

void test("withLastmods sostituisce solo la data degli URL dati, su una riga o su più righe", () => {
  const xml = [
    "<url>",
    `  <loc>${SITE_ORIGIN}/</loc>`,
    "  <lastmod>2026-09-09</lastmod>",
    "</url>",
    `<url><loc>${SITE_ORIGIN}/crescita</loc><lastmod>2026-09-09</lastmod></url>`,
    `<url><loc>${SITE_ORIGIN}/europa</loc><lastmod>2026-09-09</lastmod></url>`
  ].join("\n");
  const next = withLastmods(
    xml,
    new Map([
      [`${SITE_ORIGIN}/`, "2026-12-19"],
      [`${SITE_ORIGIN}/crescita`, "2026-12-18"]
    ])
  );
  assert.ok(next.includes(`<loc>${SITE_ORIGIN}/</loc>\n  <lastmod>2026-12-19</lastmod>`));
  assert.match(next, /crescita<\/loc><lastmod>2026-12-18</);
  assert.match(next, /europa<\/loc><lastmod>2026-09-09</);
});

void test("staleLastmods nomina solo le pagine cambiate dopo la data scritta nella sitemap", () => {
  const written = readLastmods(
    [
      `<url>\n  <loc>${SITE_ORIGIN}/</loc>\n  <lastmod>2026-12-22</lastmod>\n</url>`,
      `<url><loc>${SITE_ORIGIN}/crescita</loc><lastmod>2026-12-18</lastmod></url>`,
      `<url><loc>${SITE_ORIGIN}/europa</loc><lastmod>2026-12-23</lastmod></url>`
    ].join("\n")
  );
  assert.equal(written.size, 3);
  const changed = new Map([
    [`${SITE_ORIGIN}/`, "2026-12-22"],
    [`${SITE_ORIGIN}/crescita`, "2026-12-22"],
    [`${SITE_ORIGIN}/europa`, "2026-12-22"]
  ]);
  assert.deepEqual(staleLastmods(written, changed), [`${SITE_ORIGIN}/crescita`]);
  assert.deepEqual(staleLastmods(written, new Map([[`${SITE_ORIGIN}/nuova`, "2026-12-22"]])), [`${SITE_ORIGIN}/nuova`], "senza data scritta è vecchia");
});
