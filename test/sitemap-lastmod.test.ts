import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { contentFingerprint, currentFingerprints, pageFile, readFingerprints, refreshSitemap, sitemapLocations } from "../scripts/build-sitemap.ts";

// lastmod cambia quando cambia quello che il lettore legge, e solo allora (scripts/build-sitemap.ts).
const root = new URL("../", import.meta.url);

const page = (main: string, version = 1): string =>
  `<html><head><title>Domanda?</title><meta name="description" content="Risposta."><link href="/styles.css?v=${String(version)}"></head><body><main>${main}</main><script src="/app.js?v=${String(version)}"></script></body></html>`;

const sitemap = (lastmod: string): string =>
  `<urlset>\n  <url>\n    <loc>https://www.comesiamomessi.it/pensioni</loc>\n    <lastmod>${lastmod}</lastmod>\n  </url>\n</urlset>\n`;

void test("pageFile porta ogni URL della sitemap al suo file in public/", () => {
  assert.equal(pageFile("https://www.comesiamomessi.it/"), "index.html");
  assert.equal(pageFile("https://www.comesiamomessi.it/en"), "en/index.html");
  assert.equal(pageFile("https://www.comesiamomessi.it/en/pensioni"), "en/pensioni.html");
  assert.throws(() => pageFile("https://example.org/pensioni"));
});

void test("l'impronta ignora ?v=, head e script, e cambia con il contenuto di <main>", () => {
  const base = contentFingerprint(page("<p>15,85 €</p>"), "x");
  assert.equal(contentFingerprint(page("<p>15,85 €</p>", 2), "x"), base, "un aumento di ?v= non è un cambio di contenuto");
  assert.notEqual(contentFingerprint(page("<p>15,90 €</p>"), "x"), base);
  assert.throws(() => contentFingerprint("<html><title>t</title></html>", "x"), /manca/);
});

void test("refreshSitemap aggiorna lastmod solo dove l'impronta cambia", () => {
  const location = "https://www.comesiamomessi.it/pensioni";
  const same = refreshSitemap(sitemap("2026-12-18"), { [location]: "a" }, { [location]: "a" }, "2026-12-20");
  assert.equal(same.xml, sitemap("2026-12-18"));
  assert.deepEqual(same.changed, []);

  const changed = refreshSitemap(sitemap("2026-12-18"), { [location]: "b" }, { [location]: "a" }, "2026-12-20");
  assert.equal(changed.xml, sitemap("2026-12-20"));
  assert.deepEqual(changed.changed, [location]);
  assert.deepEqual(changed.fingerprints, { [location]: "b" });

  const seeded = refreshSitemap(sitemap("2026-12-18"), { [location]: "b" }, {}, "2026-12-20");
  assert.equal(seeded.xml, sitemap("2026-12-18"), "un URL senza impronta tiene il suo lastmod");
  assert.deepEqual(seeded.fingerprints, { [location]: "b" });
});

void test("le impronte salvate corrispondono alle pagine: dopo un cambio si lancia npm run build:leads", async () => {
  const xml = await readFile(new URL("public/sitemap.xml", root), "utf8");
  const stored = readFingerprints(await readFile(new URL("scripts/sitemap-fingerprints.json", root), "utf8"));
  assert.deepEqual(Object.keys(stored), sitemapLocations(xml), "le impronte seguono gli URL della sitemap, nello stesso ordine");
  const current = await currentFingerprints(xml);
  for (const location of sitemapLocations(xml)) {
    assert.equal(stored[location], current[location], `${location}: il contenuto è cambiato, lastmod no (npm run build:leads)`);
  }
});
