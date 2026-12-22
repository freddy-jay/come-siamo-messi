// Dopo tsc, scrive il ?v= delle pagine dentro ogni import dei moduli emessi in public/.
//
// Senza, un modulo ha lo stesso indirizzo in ogni versione del sito, e contare sul server perché venga
// richiesto di nuovo non basta: WebKit (Safari, e ogni browser su iPhone) riusa il modulo che ha in memoria
// senza chiedere niente, anche con max-age=0, must-revalidate o no-cache. Chi tornava su una pagina dopo
// una pubblicazione aveva l'HTML nuovo e il codice vecchio: il 22 dicembre 2026 la ricerca di /comuni su un
// iPhone non mostrava nessun nome. Con la versione nell'indirizzo HTML e moduli sono sempre della stessa.
//
//   npm run build:site
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { ScriptError } from "./errors.ts";
import { emittedPath, siteModules } from "./site-modules.ts";

const PUBLIC = new URL("../public/", import.meta.url);

// Import statici, export … from e import() di un modulo del sito, come li emette tsc.
const MODULE_IMPORT = /(\bfrom\s*|\bimport\s*\(?\s*)"(\.\.?\/[\w./-]+\.js)(?:\?v=\d+)?"/g;

export function withVersion(source: string, version: string): string {
  return source.replace(MODULE_IMPORT, (_, before: string, path: string) => `${before}"${path}?v=${version}"`);
}

// Il ?v= del sito, uno solo per tutte le pagine (test/i18n.test.ts).
export function siteVersion(): string {
  const version = /href="\/styles\.css\?v=(\d+)"/.exec(readFileSync(new URL("index.html", PUBLIC), "utf8"))?.[1];
  if (version === undefined) throw new ScriptError("public/index.html: ?v= del foglio di stile non trovato");
  return version;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const version = siteVersion();
  const emitted = new Set(readdirSync(PUBLIC, { encoding: "utf8", recursive: true }).map(file => file.replaceAll("\\", "/")));
  for (const file of siteModules().map(emittedPath)) {
    if (!emitted.has(file)) continue;
    const url = new URL(file, PUBLIC);
    writeFileSync(url, withVersion(readFileSync(url, "utf8"), version));
  }
}
