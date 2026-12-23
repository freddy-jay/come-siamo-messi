// Il <lastmod> di ogni URL della sitemap, dalla storia git della sua pagina. Google usa lastmod
// per decidere che cosa riscansionare solo se è «costantemente e verificabilmente accurato»
// (https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap): una data
// ferma a settembre su una pagina riscritta a dicembre gli dice che non c'è niente di nuovo.
//
// La data è quella dell'ultimo commit che ha cambiato il contenuto dell'HTML. Non contano i
// commit che toccano solo il ?v= dei moduli o l'elenco dei moduli del caricatore (righe
// `"/x.js",` e modulepreload): li scrivono ogni modifica a src/site/ e build:preloads, e una
// pagina identica per chi legge non è una pagina cambiata. Se il file in lavorazione differisce
// nel contenuto dall'ultimo commit, la data è oggi.
//
//   node scripts/build-sitemap.ts          riscrive i lastmod di public/sitemap.xml
//   node scripts/build-sitemap.ts --check  esce con 1 se un lastmod non è quello della storia
//   node scripts/build-sitemap.ts --since <ref>  esce con 1 se una pagina cambiata dopo <ref> ha un
//                                          lastmod più vecchio del suo cambiamento
//
// --since gira nella CI delle pull request (check.yml), con <ref> il commit di base: guarda solo le
// pagine che la PR cambia, perché dopo un merge fatto il giorno dopo la data in main resta indietro
// di un giorno, e quella non è colpa della PR seguente.
//
// In un clone superficiale (le sessioni cloud, il checkout della CI) la storia non c'è: lo script
// lo dice e lascia la sitemap com'è, invece di scrivere la data del primo commit visibile. I due
// controlli invece lì falliscono: un controllo che non può controllare non è verde.
// Gira in coda a npm run build:leads, cioè dopo ogni sync.
import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { ScriptError } from "./errors.ts";
import { SITE_ORIGIN } from "./site.ts";

const REPO_ROOT = resolve(fileURLToPath(new URL("../", import.meta.url)));

// https://www.comesiamomessi.it/en/pensioni -> public/en/pensioni.html; …/ -> public/index.html
export function pageFile(url: string): string {
  if (!url.startsWith(`${SITE_ORIGIN}/`)) throw new ScriptError(`sitemap: ${url} non è un URL del sito`);
  const path = url.slice(SITE_ORIGIN.length + 1);
  if (path === "") return "public/index.html";
  if (path === "en") return "public/en/index.html";
  return `public/${path}.html`;
}

// Una riga di diff ridotta a ciò che vede chi legge: senza ?v=, e vuota se è solo un modulo del
// caricatore o un modulepreload.
export function contentLine(line: string): string {
  const trimmed = line.trim();
  if (/^"\/[^"]+\.js(\?[^"]*)?",?$/.test(trimmed)) return "";
  if (/rel(?:=|: )"modulepreload"/.test(trimmed)) return "";
  return trimmed.replace(/\?v=\d+/g, "");
}

// Vero se il diff unificato cambia qualcosa oltre a ?v= e all'elenco dei moduli: le righe tolte e
// quelle aggiunte, ripulite, non sono lo stesso multinsieme.
export function changesContent(diff: string): boolean {
  const removed = new Map<string, number>();
  for (const line of diff.split("\n")) {
    if (line.startsWith("---") || line.startsWith("+++")) continue;
    const sign = line[0];
    if (sign !== "+" && sign !== "-") continue;
    const text = contentLine(line.slice(1));
    if (text === "") continue;
    removed.set(text, (removed.get(text) ?? 0) + (sign === "-" ? 1 : -1));
  }
  return [...removed.values()].some(count => count !== 0);
}

// La sitemap con i lastmod dati; gli URL senza data restano come sono.
export function withLastmods(xml: string, lastmods: ReadonlyMap<string, string>): string {
  return xml.replace(/(<loc>([^<]+)<\/loc>\s*<lastmod>)([^<]+)(<\/lastmod>)/g, (whole, head: string, loc: string, _old: string, tail: string) => {
    const date = lastmods.get(loc.trim());
    return date === undefined ? whole : `${head}${date}${tail}`;
  });
}

// Gli URL della sitemap con la data che portano, nell'ordine del file.
export function readLastmods(xml: string): ReadonlyMap<string, string> {
  return new Map([...xml.matchAll(/<loc>([^<]+)<\/loc>\s*<lastmod>([^<]+)<\/lastmod>/g)].map(([, loc = "", date = ""]) => [loc.trim(), date.trim()]));
}

// Gli URL la cui data è più vecchia dell'ultimo cambiamento della pagina (date AAAA-MM-GG).
export function staleLastmods(written: ReadonlyMap<string, string>, changed: ReadonlyMap<string, string>): string[] {
  return [...changed].filter(([location, date]) => (written.get(location) ?? "") < date).map(([location]) => location);
}

function git(args: readonly string[]): string {
  return execFileSync("git", args, { cwd: REPO_ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

// La data dell'ultimo cambiamento di contenuto del file, o null se la storia non ne ha.
export function lastContentChange(file: string): string | null {
  if (changesContent(git(["diff", "HEAD", "--", file]))) return today();
  const commits = git(["log", "--format=%H %cs", "--", file])
    .split("\n")
    .filter(line => line !== "");
  for (const entry of commits) {
    const [sha, date] = entry.split(" ");
    if (sha === undefined || date === undefined) continue;
    const parents = git(["rev-list", "--parents", "-n", "1", sha]).trim().split(" ");
    if (parents.length < 2) return date;
    if (changesContent(git(["diff", `${sha}^`, sha, "--", file]))) return date;
  }
  return null;
}

function isShallow(): boolean {
  return git(["rev-parse", "--is-shallow-repository"]).trim() === "true";
}

async function checkSince(ref: string): Promise<void> {
  if (isShallow()) throw new ScriptError("sitemap: serve la storia intera (git fetch --unshallow)");
  const written = readLastmods(await readFile(resolve(REPO_ROOT, "public/sitemap.xml"), "utf8"));
  const changed = new Map<string, string>();
  for (const location of written.keys()) {
    const file = pageFile(location);
    if (!changesContent(git(["diff", ref, "--", file]))) continue;
    const date = lastContentChange(file);
    if (date !== null) changed.set(location, date);
  }
  const stale = staleLastmods(written, changed);
  for (const location of stale) console.log(`${location}: pagina cambiata il ${changed.get(location) ?? ""}, lastmod ${written.get(location) ?? ""}`);
  if (stale.length > 0) {
    console.log("Sitemap: date da aggiornare con npm run build:sitemap (in un clone superficiale prima git fetch --unshallow)");
    process.exitCode = 1;
    return;
  }
  console.log(`Sitemap: ${String(changed.size)} pagine cambiate, tutte con la data aggiornata`);
}

async function buildSitemap(check: boolean): Promise<void> {
  if (isShallow()) {
    if (check) throw new ScriptError("sitemap: serve la storia intera (git fetch --unshallow)");
    console.log("Sitemap: clone superficiale, lastmod lasciati com'erano (git fetch --unshallow per ricalcolarli)");
    return;
  }
  const target = resolve(REPO_ROOT, "public/sitemap.xml");
  const xml = await readFile(target, "utf8");
  const locations = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].flatMap(entry => (entry[1] === undefined ? [] : [entry[1].trim()]));
  const lastmods = new Map<string, string>();
  for (const location of locations) {
    const date = lastContentChange(pageFile(location));
    if (date === null) throw new ScriptError(`sitemap: nessun commit per ${pageFile(location)}`);
    lastmods.set(location, date);
  }
  const next = withLastmods(xml, lastmods);
  if (next === xml) {
    console.log("Sitemap: lastmod già aggiornati");
    return;
  }
  if (check) {
    console.log("Sitemap: lastmod da aggiornare (npm run build:sitemap)");
    process.exitCode = 1;
    return;
  }
  await writeFile(target, next);
  console.log("Sitemap: lastmod riscritti dalla storia delle pagine");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({ options: { check: { type: "boolean", default: false }, since: { type: "string" } } });
  await (values.since === undefined ? buildSitemap(values.check) : checkSince(values.since));
}
