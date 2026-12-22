import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { must } from "../src/site/errors.ts";
import { SITE_ORIGIN } from "../scripts/site.ts";

// I dati strutturati (JSON-LD, schema.org) nell'head delle pagine li legge solo Google: un
// blocco che non è JSON valido non rompe nulla in locale e nessun occhio lo vede, ma Search
// Console lo segnala come "Unparsable structured data" e la pagina perde i risultati arricchiti.
// È successo con una sostituzione a regex che ha lasciato "$1" e "$2" nel testo.
const root = new URL("../", import.meta.url);
const readText = (path: string): Promise<string> => readFile(new URL(path, root), "utf8");

// Le pagine che devono dichiarare il sito (WebSite) e chi lo pubblica (Organization).
const HOME_PAGES = ["index.html", "en/index.html"] as const;

async function publicPages(): Promise<string[]> {
  return (await readdir(new URL("public/", root), { recursive: true })).map(file => file.replaceAll("\\", "/")).filter(file => file.endsWith(".html"));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function structuredDataBlocks(html: string): string[] {
  return [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(entry => must(entry[1], "blocco JSON-LD"));
}

function parseBlock(page: string, block: string): Record<string, unknown> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(block);
  } catch (error: unknown) {
    const reason = error instanceof Error ? error.message : String(error);
    assert.fail(`${page}: il blocco JSON-LD non è JSON valido (${reason}): ${block}`);
  }
  assert.ok(isRecord(parsed), `${page}: il blocco JSON-LD deve essere un oggetto`);
  assert.equal(parsed["@context"], "https://schema.org", `${page}: il blocco JSON-LD deve dichiarare @context schema.org`);
  assert.ok(typeof parsed["@type"] === "string" && parsed["@type"].length > 0, `${page}: il blocco JSON-LD deve dichiarare un @type`);
  return parsed;
}

function attribute(page: string, html: string, pattern: RegExp, label: string): string {
  const found = pattern.exec(html);
  assert.ok(found, `${page}: manca ${label}`);
  return must(found[1], `${page}: manca ${label}`);
}

void test("ogni blocco JSON-LD di ogni pagina pubblicata è JSON valido con @context e @type", async () => {
  const pages = await publicPages();
  assert.ok(pages.length >= 20, "l'elenco delle pagine deve includere sia le italiane sia le inglesi");
  for (const page of pages) {
    const html = await readText(`public/${page}`);
    for (const block of structuredDataBlocks(html)) {
      parseBlock(page, block);
    }
  }
});

void test("la home, in entrambe le lingue, dichiara WebSite e Organization coerenti con canonical, lang e meta description", async () => {
  for (const page of HOME_PAGES) {
    const html = await readText(`public/${page}`);
    const blocks = structuredDataBlocks(html).map(block => parseBlock(page, block));
    const website = blocks.find(block => block["@type"] === "WebSite");
    const organization = blocks.find(block => block["@type"] === "Organization");
    assert.ok(website, `${page}: manca il blocco JSON-LD WebSite`);
    assert.ok(organization, `${page}: manca il blocco JSON-LD Organization`);

    const canonical = attribute(page, html, /<link rel="canonical" href="([^"]+)">/, "il link canonical");
    const lang = attribute(page, html, /<html lang="([^"]+)"/, "l'attributo lang");
    const description = attribute(page, html, /<meta name="description" content="([^"]+)">/, "la meta description");

    assert.equal(website["name"], "Come siamo messi?", `${page}: WebSite.name`);
    assert.equal(website["url"], canonical, `${page}: WebSite.url deve coincidere con il canonical`);
    assert.equal(website["inLanguage"], lang, `${page}: WebSite.inLanguage deve coincidere con lang`);
    assert.equal(website["description"], description, `${page}: WebSite.description deve coincidere con la meta description`);
    assert.equal(organization["name"], "Come siamo messi?", `${page}: Organization.name`);
    assert.equal(organization["url"], canonical, `${page}: Organization.url deve coincidere con il canonical`);
    assert.equal(organization["logo"], `${SITE_ORIGIN}/logo.png`, `${page}: Organization.logo`);
  }
});
