import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { posix } from "node:path";
import { must } from "../src/site/errors.ts";

// Vercel pubblica solo i file elencati in site-assets.json (e .vercelignore limita gli upload
// agli stessi file). Una pagina nuova che non sta nel manifest risponde 404 in produzione
// pur funzionando in locale: questi controlli lo dicono prima del deploy.
const root = new URL("../", import.meta.url);
const readText = (path: string): Promise<string> => readFile(new URL(path, root), "utf8");

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(item => typeof item === "string");
}

async function manifest(): Promise<string[]> {
  const parsed: unknown = JSON.parse(await readText("site-assets.json"));
  assert.ok(isStringArray(parsed), "site-assets.json deve essere un array di stringhe");
  return parsed;
}

async function publicFiles(extension: string): Promise<string[]> {
  return (await readdir(new URL("public/", root), { recursive: true })).map(file => file.replaceAll("\\", "/")).filter(file => file.endsWith(extension));
}

void test("ogni pagina HTML e ogni asset che carica stanno nel manifest di pubblicazione", async () => {
  const files = await manifest();
  for (const page of await publicFiles(".html")) {
    assert.ok(files.includes(page), `${page} manca in site-assets.json`);
    const html = await readText(`public/${page}`);
    for (const match of html.matchAll(/(?:href|src)="\/([^"#?]+\.(?:css|js|png|webp|json|xml|txt|svg|ico))(?:\?[^"]*)?"/g)) {
      const asset = must(match[1], "gruppo href/src dell'asset");
      if (asset.startsWith("_vercel/")) continue;
      assert.ok(files.includes(asset), `${page} carica /${asset}, che manca in site-assets.json`);
    }
  }
});

void test("i moduli JS pubblicati importano solo file pubblicati e leggono solo snapshot pubblicati", async () => {
  const files = await manifest();
  for (const file of files.filter(name => name.endsWith(".js") && !name.startsWith("vendor/"))) {
    const source = await readText(`public/${file}`);
    const directory = file.includes("/") ? file.slice(0, file.lastIndexOf("/") + 1) : "";
    // Le virgolette sono tutte e tre: tsc emette import("./europe.js") con le doppie, mentre a
    // mano si scrive con l'apice o con il backtick. Cercando il solo backtick il controllo
    // leggeva i quindici import statici e nessuno dei quattro dinamici, cioè proprio le pagine
    // caricate a richiesta, quelle che in produzione rispondono 404 se mancano dal manifest.
    //
    // Il ramo relativo prende sia ./ sia ../ perché i moduli emessi in public/app/ risalgono di
    // una cartella per il contesto, i tipi, gli errori, il tema, la libreria dei grafici e il
    // testo (../context.js, ../errors.js, ../theme.js, ../echarts.js, ../text.js), e app/i18n.js
    // carica ../i18n/en.js a richiesta. Con la sola ./ nessuno di questi veniva confrontato con
    // il manifest: erano venti import fuori controllo, cioè venti 404 possibili in produzione
    // che in locale non si vedono. posix.normalize risolve i .. rispetto alla cartella del file
    // che importa, così app/charts.js + ../theme.js diventa theme.js, la forma del manifest.
    for (const match of source.matchAll(/(?:from "|import\(\s*["'`])(?:(\.\.?\/[\w./-]+\.js)|\/([\w./-]+\.js))/g)) {
      const relative = match[1];
      const absolute = match[2];
      const dependency = absolute ?? posix.normalize(`${directory}${must(relative, "gruppo relativo dell'import")}`);
      assert.ok(!dependency.startsWith("../"), `${file} importa ${dependency}, che esce da public/`);
      assert.ok(files.includes(dependency), `${file} importa ${dependency}, che manca in site-assets.json`);
    }
    for (const match of source.matchAll(/["`]\/data\/([\w.-]+\.json)/g)) {
      const snapshot = must(match[1], "gruppo nome dello snapshot");
      assert.ok(files.includes(`data/${snapshot}`), `${file} legge /data/${snapshot}, che manca in site-assets.json`);
    }
  }
});

void test("ogni file del manifest esiste ed è escluso dall'ignore di Vercel", async () => {
  const files = await manifest();
  const ignore = (await readText(".vercelignore")).split(/\r?\n/).map(line => line.trim());
  assert.deepEqual(files, [...files].sort(), "site-assets.json va tenuto in ordine alfabetico");
  for (const file of files) {
    await assert.doesNotReject(readFile(new URL(`public/${file}`, root)), `${file} è nel manifest ma non esiste`);
    assert.ok(ignore.includes(`!/public/${file}`), `.vercelignore deve contenere !/public/${file}`);
  }
});

// Il deploy esegue scripts/build-site.ts e scripts/version-modules.ts: ogni file che quello script importa deve essere
// caricato insieme a lui, altrimenti la build muore con ERR_MODULE_NOT_FOUND. È successo:
// scripts/errors.ts non era nell'allowlist e ogni deploy si fermava lì.
void test("gli script eseguiti dal deploy importano solo file caricati su Vercel", async () => {
  const ignore = (await readText(".vercelignore")).split(/\r?\n/).map(line => line.trim());
  const uploaded = ["scripts/build-site.ts", "scripts/version-modules.ts"];
  for (const entry of uploaded) {
    const seen = new Set<string>();
    const queue = [entry];
    while (queue.length > 0) {
      const file = queue.shift();
      if (file === undefined || seen.has(file)) continue;
      seen.add(file);
      assert.ok(ignore.includes(`!/${file}`), `.vercelignore deve contenere !/${file}: lo importa ${entry}`);
      const directory = file.slice(0, file.lastIndexOf("/") + 1);
      for (const [, relative] of (await readText(file)).matchAll(/from "\.\/([\w./-]+\.ts)"/g)) {
        queue.push(`${directory}${relative}`);
      }
    }
  }
});
