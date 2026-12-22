import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { must } from "../src/site/errors.ts";
import { SITE_DOMAIN, SITE_ORIGIN } from "../scripts/site.ts";

// Che cosa serve a Google per indicizzare una pagina: un URL nella sitemap nella forma che il
// server risponde senza redirect (https, www, senza barra finale, senza .html: vercel.json ha
// cleanUrls e trailingSlash false), un canonical uguale a quell'URL, gli hreflang incrociati e
// nessun link interno che passi da un redirect. Search Console segnalava "Page with redirect" e
// pagine scoperte ma non indicizzate: questi controlli tolgono le cause che stanno nel repo.
const ORIGIN = SITE_ORIGIN;
const root = new URL("../", import.meta.url);
const readText = (path: string): Promise<string> => readFile(new URL(path, root), "utf8");

async function publicPages(): Promise<string[]> {
  return (await readdir(new URL("public/", root), { recursive: true })).map(file => file.replaceAll("\\", "/")).filter(file => file.endsWith(".html"));
}

// public/pensioni.html -> https://www.comesiamomessi.it/pensioni; public/en/index.html -> …/en
export function pageUrl(page: string): string {
  const path = page.replace(/\.html$/, "").replace(/(^|\/)index$/, "");
  return path === "" ? `${ORIGIN}/` : `${ORIGIN}/${path}`;
}

export function sitemapLocations(xml: string): string[] {
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(entry => must(entry[1], "loc"));
}

// Perché un URL così scritto risponderebbe con un redirect (o con un altro host) invece che con
// la pagina; null se è già nella forma canonica.
export function nonCanonicalReason(url: string): string | null {
  if (!url.startsWith(`${ORIGIN}/`)) return `deve iniziare con ${ORIGIN}/ (https e www)`;
  const path = url.slice(ORIGIN.length);
  if (path.endsWith(".html")) return "finisce in .html: cleanUrls risponde con un redirect";
  if (path !== "/" && path.endsWith("/")) return "barra finale: trailingSlash false risponde con un redirect";
  return null;
}

// I link interni scritti in una forma che il server risolve solo con un redirect.
export function redirectingHrefs(html: string): string[] {
  return [...html.matchAll(/href="(\/[^"]*)"/g)]
    .map(entry => must(entry[1], "href"))
    .filter(href => nonCanonicalReason(`${ORIGIN}${href.replace(/#.*$/, "")}`) !== null);
}

function isIsoDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
}

function hasNoindex(html: string): boolean {
  return /<meta name="robots" content="[^"]*noindex/.test(html);
}

function attribute(page: string, html: string, pattern: RegExp, label: string): string {
  const found = pattern.exec(html);
  assert.ok(found, `${page}: manca ${label}`);
  return must(found[1], `${page}: manca ${label}`);
}

void test("nonCanonicalReason riconosce le forme che il server risponde con un redirect", () => {
  assert.equal(nonCanonicalReason(`${ORIGIN}/`), null);
  assert.equal(nonCanonicalReason(`${ORIGIN}/en`), null);
  assert.equal(nonCanonicalReason(`${ORIGIN}/en/pensioni`), null);
  assert.notEqual(nonCanonicalReason(`https://${SITE_DOMAIN}/`), null, "senza www");
  assert.notEqual(nonCanonicalReason(`http://www.${SITE_DOMAIN}/`), null, "http");
  assert.notEqual(nonCanonicalReason(`${ORIGIN}/en/`), null, "barra finale");
  assert.notEqual(nonCanonicalReason(`${ORIGIN}/pensioni/`), null, "barra finale");
  assert.notEqual(nonCanonicalReason(`${ORIGIN}/pensioni.html`), null, ".html");
  assert.notEqual(nonCanonicalReason(`${ORIGIN}/index.html`), null, "index.html");
});

void test("redirectingHrefs trova i link interni con barra finale, .html o /en/", () => {
  const html = '<a href="/pensioni">a</a><a href="/">b</a><a href="/#conti">c</a><a href="/en">d</a><a href="https://example.org/x/">e</a>';
  assert.deepEqual(redirectingHrefs(html), []);
  assert.deepEqual(redirectingHrefs('<a href="/pensioni/">x</a>'), ["/pensioni/"]);
  assert.deepEqual(redirectingHrefs('<a href="/en/">x</a>'), ["/en/"]);
  assert.deepEqual(redirectingHrefs('<a href="/en/pensioni.html">x</a>'), ["/en/pensioni.html"]);
  assert.deepEqual(redirectingHrefs('<a href="/index.html#conti">x</a>'), ["/index.html#conti"]);
});

void test("la sitemap elenca ogni pagina pubblicata e indicizzabile, una volta, nella forma canonica, con lastmod valido", async () => {
  const sitemap = await readText("public/sitemap.xml");
  const locations = sitemapLocations(sitemap);
  assert.ok(locations.length >= 20, "la sitemap deve elencare le pagine italiane e inglesi");
  assert.equal(new Set(locations).size, locations.length, "URL duplicati nella sitemap");
  for (const location of locations) {
    assert.equal(nonCanonicalReason(location), null, `${location}: ${nonCanonicalReason(location) ?? ""}`);
  }
  const lastmods = [...sitemap.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)].map(entry => must(entry[1], "lastmod"));
  assert.equal(lastmods.length, locations.length, "ogni URL della sitemap ha un lastmod");
  const today = new Date().toISOString().slice(0, 10);
  for (const lastmod of lastmods) {
    assert.ok(isIsoDate(lastmod), `lastmod non è una data AAAA-MM-GG: ${lastmod}`);
    assert.ok(lastmod <= today, `lastmod nel futuro: ${lastmod}`);
  }

  const expected = new Set<string>();
  for (const page of await publicPages()) {
    const url = pageUrl(page);
    if (hasNoindex(await readText(`public/${page}`))) {
      assert.ok(!locations.includes(url), `${page} ha noindex e non deve stare nella sitemap`);
      continue;
    }
    expected.add(url);
    assert.ok(locations.includes(url), `${page} manca nella sitemap come ${url}`);
  }
  for (const location of locations) {
    assert.ok(expected.has(location), `${location} sta nella sitemap ma non corrisponde a nessuna pagina in public/`);
  }
});

void test("ogni pagina indicizzabile ha canonical uguale al suo URL nella sitemap e hreflang it, en e x-default incrociati", async () => {
  const locations = new Set(sitemapLocations(await readText("public/sitemap.xml")));
  for (const page of await publicPages()) {
    const html = await readText(`public/${page}`);
    if (hasNoindex(html)) continue;
    const url = pageUrl(page);
    const canonical = attribute(page, html, /<link rel="canonical" href="([^"]+)">/, "il canonical");
    assert.equal(canonical, url, `${page}: canonical diverso dall'URL della pagina`);
    const alternates = new Map<string, string>();
    for (const entry of html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/g)) {
      alternates.set(must(entry[1], "hreflang"), must(entry[2], "href"));
    }
    const it = must(alternates.get("it"), `${page}: manca hreflang="it"`);
    const en = must(alternates.get("en"), `${page}: manca hreflang="en"`);
    const fallback = must(alternates.get("x-default"), `${page}: manca hreflang="x-default"`);
    assert.equal(fallback, it, `${page}: x-default deve essere la pagina italiana`);
    assert.ok(en.startsWith(`${ORIGIN}/en`), `${page}: hreflang="en" deve puntare sotto /en`);
    assert.ok(url === it || url === en, `${page}: né hreflang it né en coincide con il canonical`);
    for (const alternate of [it, en]) {
      assert.ok(locations.has(alternate), `${page}: hreflang ${alternate} non sta nella sitemap`);
    }
  }
});

void test("nessun link interno nelle pagine statiche passa da un redirect", async () => {
  for (const page of await publicPages()) {
    assert.deepEqual(redirectingHrefs(await readText(`public/${page}`)), [], `${page}: link interni che il server risponde con un redirect`);
  }
});

void test("robots.txt dichiara la sitemap e non blocca nessun URL che la sitemap elenca", async () => {
  const robots = await readText("public/robots.txt");
  assert.ok(robots.includes(`Sitemap: ${ORIGIN}/sitemap.xml`), "robots.txt deve dichiarare la sitemap");
  const disallowed = [...robots.matchAll(/^Disallow:\s*(\S+)/gm)].map(entry => must(entry[1], "Disallow"));
  for (const location of sitemapLocations(await readText("public/sitemap.xml"))) {
    const path = location.slice(ORIGIN.length);
    for (const rule of disallowed) {
      assert.ok(!path.startsWith(rule), `${location} è nella sitemap ma robots.txt lo blocca con Disallow: ${rule}`);
    }
  }
});
