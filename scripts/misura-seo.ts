// Il punteggio SEO di Lighthouse per ogni pagina, con il telefono che Lighthouse emula di
// default: titolo, descrizione, canonical, hreflang, robots.txt, link scansionabili, testo
// alternativo, caratteri leggibili. Non fa parte di npm run check: serve un server acceso e un
// browser. Gira in locale prima di aprire una PR e nel flusso e2e prima del merge.
//
//   npm run misura:seo -- --port 4173 --pages home,pensioni,en/pensioni
//   npm run misura:seo -- --port 4173 --pages tutte     (ogni pagina indicizzabile di site-assets.json)
//
// Esce con 1 se una pagina non fa 100 e stampa gli audit che hanno tolto punti.
import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import lighthouse from "lighthouse";
import { chromium } from "playwright";
import { siteOrigin, sitePages } from "./browser-pages.ts";
import { ScriptError } from "./errors.ts";

// Una porta libera e fissa per il protocollo di debug: Lighthouse si attacca al Chromium che
// Playwright ha già (nessun secondo browser da scaricare).
const DEBUG_PORT = 9333;

interface AuditFinding {
  readonly id: string;
  readonly title: string;
}

async function auditPage(url: string): Promise<{ readonly score: number; readonly failed: readonly AuditFinding[] }> {
  const result = await lighthouse(url, { port: DEBUG_PORT, onlyCategories: ["seo"], output: "json", logLevel: "error" });
  if (result === undefined) throw new ScriptError(`${url}: Lighthouse non ha restituito un risultato`);
  const runtimeError = result.lhr.runtimeError;
  if (runtimeError !== undefined) throw new ScriptError(`${url}: la pagina non si è aperta (${runtimeError.code}: ${runtimeError.message})`);
  const category = result.lhr.categories["seo"];
  if (category === undefined) throw new ScriptError(`${url}: manca la categoria SEO nel risultato`);
  const failed = category.auditRefs
    .filter(ref => ref.weight > 0)
    .map(ref => result.lhr.audits[ref.id])
    .filter(audit => audit !== undefined && audit.score !== null && audit.score < 1)
    .map(audit => ({ id: audit?.id ?? "", title: audit?.title ?? "" }));
  return { score: category.score ?? 0, failed };
}

// Ogni pagina pubblicata (site-assets.json) senza noindex, nella forma di sitePages.
async function indexablePages(): Promise<string[]> {
  const root = new URL("../", import.meta.url);
  const parsed: unknown = JSON.parse(await readFile(new URL("site-assets.json", root), "utf8"));
  if (!Array.isArray(parsed)) throw new ScriptError("site-assets.json deve essere un elenco");
  const pages: string[] = [];
  for (const entry of parsed) {
    if (typeof entry !== "string" || !entry.endsWith(".html")) continue;
    const html = await readFile(new URL(`public/${entry}`, root), "utf8");
    if (/<meta name="robots" content="[^"]*noindex/.test(html)) continue;
    pages.push(`/${entry.replace(/\.html$/, "").replace(/(^|\/)index$/, "")}`.replace(/\/$/, "") || "/");
  }
  return pages;
}

async function measureSeo(): Promise<void> {
  const { values } = parseArgs({ options: { pages: { type: "string" }, port: { type: "string" }, origin: { type: "string" } }, strict: true });
  const pages = values.pages === "tutte" ? await indexablePages() : sitePages(values.pages);
  const origin = siteOrigin(values.origin, values.port);
  const browser = await chromium.launch({ args: [`--remote-debugging-port=${String(DEBUG_PORT)}`] });
  try {
    for (const page of pages) {
      const url = `${origin}${page}`;
      const { score, failed } = await auditPage(url);
      const points = Math.round(score * 100);
      console.log(`${points === 100 ? "ok " : "NO "} ${page}  SEO ${String(points)}`);
      for (const audit of failed) console.log(`      ${audit.id}: ${audit.title}`);
      if (points < 100) process.exitCode = 1;
    }
  } finally {
    await browser.close();
  }
}

await measureSeo();
