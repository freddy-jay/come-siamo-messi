// Il lastmod di public/sitemap.xml, scritto dal contenuto delle pagine e non a mano.
//
// Google usa lastmod solo se resta esatto nel tempo: deve cambiare quando cambia quello che il
// lettore legge, e solo allora (https://www.sitemaps.org/protocol.html#lastmoddef). Per ogni URL lo
// script calcola un'impronta del contenuto: titolo, meta description e <main>, con i ?v= tolti, così
// un aumento della versione degli asset, i preload o il menu non contano. Le impronte stanno in
// scripts/sitemap-fingerprints.json; quando un'impronta cambia, lastmod diventa la data di oggi
// (UTC). Un URL nuovo, senza impronta, tiene il lastmod che ha nella sitemap. Gira alla fine di
// npm run build:leads; test/sitemap-lastmod.test.ts fallisce se una pagina è cambiata senza.
//
//   node scripts/build-sitemap.ts          aggiorna lastmod e impronte
//   node scripts/build-sitemap.ts --check  esce con 1 se una pagina non è aggiornata
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { ScriptError } from "./errors.ts";
import { isRecord } from "./guards.ts";

const ORIGIN = "https://www.comesiamomessi.it";
const ROOT = new URL("../", import.meta.url);
const SITEMAP = new URL("public/sitemap.xml", ROOT);
const FINGERPRINTS = new URL("scripts/sitemap-fingerprints.json", ROOT);

export type Fingerprints = Readonly<Record<string, string>>;

export interface SitemapUpdate {
  readonly xml: string;
  readonly fingerprints: Fingerprints;
  readonly changed: readonly string[];
}

// https://www.comesiamomessi.it/ -> index.html; …/en -> en/index.html; …/en/pensioni -> en/pensioni.html
export function pageFile(location: string): string {
  if (!location.startsWith(`${ORIGIN}/`)) throw new ScriptError(`URL fuori dal sito nella sitemap: ${location}`);
  const path = location.slice(ORIGIN.length + 1);
  if (path === "") return "index.html";
  if (path === "en") return "en/index.html";
  return `${path}.html`;
}

function part(html: string, pattern: RegExp, what: string, page: string): string {
  const match = pattern.exec(html);
  if (match === null) throw new ScriptError(`${page}: manca ${what}`);
  return match[0];
}

// Quello che il lettore legge, senza le versioni degli asset.
export function contentFingerprint(html: string, page: string): string {
  const content = [
    part(html, /<title[^>]*>[\s\S]*?<\/title>/, "<title>", page),
    part(html, /<meta name="description"[^>]*>/, "la meta description", page),
    part(html, /<main[\s>][\s\S]*<\/main>/, "<main>", page)
  ]
    .join("\n")
    .replace(/\?v=\d+/g, "");
  return createHash("sha256").update(content).digest("hex");
}

export function readFingerprints(text: string): Fingerprints {
  const value: unknown = JSON.parse(text);
  if (!isRecord(value)) throw new ScriptError("scripts/sitemap-fingerprints.json non è un oggetto");
  const result: Record<string, string> = {};
  for (const [location, fingerprint] of Object.entries(value)) {
    if (typeof fingerprint !== "string") throw new ScriptError(`impronta non valida per ${location}`);
    result[location] = fingerprint;
  }
  return result;
}

// Riscrive solo il lastmod degli URL il cui contenuto è cambiato; le impronte escono nell'ordine
// della sitemap e senza gli URL che non ci sono più.
export function refreshSitemap(xml: string, current: Fingerprints, stored: Fingerprints, today: string): SitemapUpdate {
  const changed: string[] = [];
  const fingerprints: Record<string, string> = {};
  const next = xml.replace(/<url>[\s\S]*?<\/url>/g, block => {
    const location = /<loc>([^<]+)<\/loc>/.exec(block)?.[1];
    if (location === undefined) throw new ScriptError(`un <url> della sitemap non ha <loc>: ${block}`);
    const fingerprint = current[location];
    if (fingerprint === undefined) throw new ScriptError(`nessuna impronta calcolata per ${location}`);
    fingerprints[location] = fingerprint;
    const previous = stored[location];
    if (previous === undefined || previous === fingerprint) return block;
    changed.push(location);
    if (!/<lastmod>[^<]*<\/lastmod>/.test(block)) throw new ScriptError(`${location} non ha <lastmod>`);
    return block.replace(/<lastmod>[^<]*<\/lastmod>/, `<lastmod>${today}</lastmod>`);
  });
  return { xml: next, fingerprints, changed };
}

export function sitemapLocations(xml: string): string[] {
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1] ?? "");
}

export async function currentFingerprints(xml: string): Promise<Fingerprints> {
  const result: Record<string, string> = {};
  for (const location of sitemapLocations(xml)) {
    const page = pageFile(location);
    result[location] = contentFingerprint(await readFile(new URL(`public/${page}`, ROOT), "utf8"), page);
  }
  return result;
}

async function storedFingerprints(): Promise<Fingerprints> {
  try {
    return readFingerprints(await readFile(FINGERPRINTS, "utf8"));
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return {};
    throw error;
  }
}

function serialise(fingerprints: Fingerprints): string {
  return `${JSON.stringify(fingerprints, null, 2)}\n`;
}

async function buildSitemap(check: boolean): Promise<void> {
  const xml = await readFile(SITEMAP, "utf8");
  const stored = await storedFingerprints();
  const update = refreshSitemap(xml, await currentFingerprints(xml), stored, new Date().toISOString().slice(0, 10));
  const fingerprintsText = serialise(update.fingerprints);
  const stale = update.xml !== xml || fingerprintsText !== serialise(stored);
  if (check) {
    for (const location of update.changed) console.log(`${location}: contenuto cambiato, lastmod da aggiornare`);
    if (stale) {
      console.log("Sitemap non aggiornata: npm run build:leads");
      process.exitCode = 1;
    }
    return;
  }
  if (update.xml !== xml) await writeFile(SITEMAP, update.xml);
  if (stale) await writeFile(FINGERPRINTS, fingerprintsText);
  console.log(`Sitemap: ${String(update.changed.length)} lastmod aggiornati`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await buildSitemap(process.argv.includes("--check"));
