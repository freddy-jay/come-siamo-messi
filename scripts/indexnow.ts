// Dopo ogni deploy di produzione dice a Bing (e agli altri motori di IndexNow: Yandex, Seznam,
// Naver) quali pagine sono cambiate, così il titolo e la risposta nuovi arrivano nei risultati in
// ore invece che alla prossima visita del crawler. Google non usa IndexNow: per Google restano la
// sitemap e Search Console.
//
//   node scripts/indexnow.ts --from <sha del deploy prima> --to <sha di questo deploy>
//   node scripts/indexnow.ts --to <sha> --dry-run       # stampa gli URL senza inviarli
//
// Lo lancia .github/workflows/indexnow.yml quando Vercel segna riuscito un deploy di produzione.
// Le pagine cambiate sono gli HTML di public/ diversi fra i due commit: build:leads scrive nelle
// pagine le frasi e le fonti di ogni snapshot, e ogni modifica a src/site/ o a styles.css alza
// ?v= in tutte le pagine, quindi un dato nuovo o un sito ridisegnato cambiano l'HTML. Si inviano
// solo gli URL che la sitemap elenca, nella forma canonica. Se il commit di prima manca, si
// invia tutta la sitemap (sono poche decine di URL, il limite è 10.000).
//
// La chiave non è un segreto: IndexNow la vuole pubblica, nel file /<chiave>.txt, e la usa per
// controllare che chi segnala gli URL controlli il sito. Il file in public/ è l'unico posto in cui
// sta: lo script la legge dal nome del file. Per cambiarla basta rinominare il file e riscriverne
// il contenuto (più site-assets.json e .vercelignore).
import { execFileSync } from "node:child_process";
import { readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { ScriptError } from "./errors.ts";
import { SITE_ORIGIN as ORIGIN } from "./site.ts";

export { ORIGIN };

const ENDPOINT = "https://api.indexnow.org/indexnow";
const GITHUB_API = "https://api.github.com";
const REPO_ROOT = resolve(fileURLToPath(new URL("../", import.meta.url)));

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// public/pensioni.html -> https://www.comesiamomessi.it/pensioni; public/en/index.html -> …/en.
// null per ciò che non è una pagina.
export function pageUrl(file: string): string | null {
  const match = /^public\/(.+)\.html$/.exec(file);
  if (match?.[1] === undefined) return null;
  const path = match[1].replace(/(^|\/)index$/, "");
  return path === "" ? `${ORIGIN}/` : `${ORIGIN}/${path}`;
}

export function sitemapLocations(xml: string): string[] {
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].flatMap(entry => (entry[1] === undefined ? [] : [entry[1].trim()]));
}

// Gli URL da segnalare: le pagine cambiate che la sitemap elenca, nell'ordine della sitemap.
// Una pagina fuori dalla sitemap (404.html) non si segnala.
export function changedUrls(files: readonly string[], sitemap: readonly string[]): string[] {
  const changed = new Set(files.flatMap(file => pageUrl(file) ?? []));
  return sitemap.filter(url => changed.has(url));
}

// La chiave è il nome dell'unico file public/<32 cifre esadecimali>.txt, e il file la contiene.
export function keyFrom(names: readonly string[], read: (name: string) => string): string {
  const keys = names.flatMap(name => /^([0-9a-f]{32})\.txt$/.exec(name)?.[1] ?? []);
  const [key] = keys;
  if (key === undefined || keys.length > 1) throw new ScriptError(`IndexNow: serve un solo file public/<chiave>.txt, trovati ${keys.length}`);
  if (read(`${key}.txt`).trim() !== key) throw new ScriptError(`IndexNow: public/${key}.txt non contiene la sua chiave`);
  return key;
}

export async function indexNowKey(): Promise<string> {
  const names = await readdir(resolve(REPO_ROOT, "public"));
  const contents = new Map(
    await Promise.all(
      names.filter(name => name.endsWith(".txt")).map(async name => [name, await readFile(resolve(REPO_ROOT, "public", name), "utf8")] as const)
    )
  );
  return keyFrom(names, name => contents.get(name) ?? "");
}

export function payload(key: string, urls: readonly string[]): { host: string; key: string; keyLocation: string; urlList: readonly string[] } {
  return { host: new URL(ORIGIN).host, key, keyLocation: `${ORIGIN}/${key}.txt`, urlList: urls };
}

async function githubJson(path: string, token: string, fetchImpl: Fetch): Promise<unknown> {
  const response = await fetchImpl(`${GITHUB_API}${path}`, {
    headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28" }
  });
  if (!response.ok) throw new ScriptError(`GitHub ${path}: HTTP ${response.status}`);
  return response.json();
}

// Il commit dell'ultimo deploy di produzione riuscito prima di questo: i deploy di Vercel stanno
// fra i deployment del repository, dal più recente; si salta questo e quelli non riusciti.
export async function previousProductionSha(repository: string, currentId: number, token: string, fetchImpl: Fetch): Promise<string | null> {
  const list = await githubJson(`/repos/${repository}/deployments?environment=Production&per_page=30`, token, fetchImpl);
  if (!Array.isArray(list)) return null;
  const older = list.filter(isRecord).filter(item => typeof item["id"] === "number" && item["id"] < currentId);
  for (const item of older) {
    const sha = item["sha"];
    const id = item["id"];
    if (typeof sha !== "string" || typeof id !== "number") continue;
    const statuses = await githubJson(`/repos/${repository}/deployments/${id}/statuses?per_page=1`, token, fetchImpl);
    const latest: unknown = Array.isArray(statuses) ? statuses[0] : undefined;
    if (isRecord(latest) && latest["state"] === "success") return sha;
  }
  return null;
}

function changedFiles(from: string, to: string): string[] | null {
  try {
    const out = execFileSync("git", ["diff", "--name-only", from, to, "--", "public/"], {
      cwd: REPO_ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"]
    });
    return out.split("\n").filter(line => line !== "");
  } catch {
    return null;
  }
}

export async function submit(key: string, urls: readonly string[], fetchImpl: Fetch): Promise<number> {
  const response = await fetchImpl(ENDPOINT, {
    method: "POST",
    headers: { "content-type": "application/json; charset=utf-8" },
    body: JSON.stringify(payload(key, urls))
  });
  // 200 e 202 sono entrambi un sì: 202 vuol dire che la chiave è ancora da verificare.
  if (response.status !== 200 && response.status !== 202) {
    throw new ScriptError(`IndexNow: HTTP ${response.status} ${(await response.text()).slice(0, 300)}`);
  }
  return response.status;
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: { from: { type: "string" }, to: { type: "string", default: "HEAD" }, "dry-run": { type: "boolean", default: false } }
  });
  const sitemap = sitemapLocations(await readFile(resolve(REPO_ROOT, "public/sitemap.xml"), "utf8"));
  let from = values.from;
  const token = process.env["GITHUB_TOKEN"];
  const repository = process.env["GITHUB_REPOSITORY"];
  const deployment = Number(process.env["DEPLOYMENT_ID"]);
  if (from === undefined && token !== undefined && repository !== undefined && Number.isInteger(deployment)) {
    try {
      from = (await previousProductionSha(repository, deployment, token, fetch)) ?? undefined;
    } catch (error) {
      console.warn(`Deploy di prima non trovato (${error instanceof Error ? error.message : String(error)}): invio tutta la sitemap.`);
    }
  }
  const files = from === undefined ? null : changedFiles(from, values.to);
  const urls = files === null ? sitemap : changedUrls(files, sitemap);
  console.log(
    files === null
      ? `Nessun deploy di prima da confrontare: invio tutta la sitemap (${urls.length} URL).`
      : `Da ${from ?? ""} a ${values.to}: ${urls.length} pagine cambiate.`
  );
  for (const url of urls) console.log(`  ${url}`);
  if (urls.length === 0 || values["dry-run"]) return;
  console.log(`IndexNow: HTTP ${await submit(await indexNowKey(), urls, fetch)}`);
}

const entry = process.argv[1];
if (entry !== undefined && import.meta.url === pathToFileURL(resolve(entry)).href) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
