// Quali file compongono il codice del sito: i sorgenti TypeScript sotto src/site/, che
// tsc emette in public/ (npm run build:site). Sta scritto qui una volta sola perché più
// controlli lo chiedono (chiavi di traduzione, registro delle pagine, link delle fonti)
// e un elenco copiato in ogni file lascerebbe fuori i moduli nuovi senza dirlo.
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const SOURCE_ROOT = new URL("../src/site/", import.meta.url);

// Percorsi relativi a src/site/, con la barra come separatore anche su Windows.
// encoding: "utf8" e' gia' il default di readdirSync: e' scritto per scegliere la firma che
// restituisce stringhe invece dell'unione stringhe/Buffer.
export function siteModules(): string[] {
  return readdirSync(fileURLToPath(SOURCE_ROOT), { encoding: "utf8", recursive: true })
    .map(file => file.replaceAll("\\", "/"))
    .filter(file => file.endsWith(".ts"))
    .sort();
}

export function readSiteModule(file: string): string {
  return readFileSync(new URL(file, SOURCE_ROOT), "utf8");
}

// Dove finisce un sorgente una volta emesso: src/site/app/nav.ts -> public/app/nav.js.
// I test sul manifest di pubblicazione ragionano sui file emessi, non sui sorgenti.
export function emittedPath(file: string): string {
  return file.replace(/\.ts$/, ".js");
}

// Il codice del sito come testo unico: serve ai controlli che cercano una dichiarazione
// (NAV_LINKS, l'elenco delle scene, il link alla fonte) senza dover sapere in quale
// modulo vive oggi. Le righe restano quelle dei file, unite da un a capo.
export function siteSource(): string {
  return siteModules().map(readSiteModule).join("\n");
}
