// Quali file compongono il codice del sito: tutti i .js sotto public/, meno la libreria
// vendorizzata (echarts) e il file delle traduzioni. Sta scritto qui una volta sola perché
// più controlli lo chiedono (chiavi di traduzione, registro delle pagine, link delle fonti)
// e un elenco copiato in ogni file lascerebbe fuori i moduli nuovi senza dirlo.
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const EXCLUDED_MODULE_DIRECTORIES = ["vendor/", "i18n/"];

export function siteModules() {
  return readdirSync(fileURLToPath(new URL("../public/", import.meta.url)), { recursive: true })
    .map(file => file.replaceAll("\\", "/"))
    .filter(file => file.endsWith(".js") && !EXCLUDED_MODULE_DIRECTORIES.some(directory => file.startsWith(directory)))
    .sort();
}

export function readSiteModule(file) {
  return readFileSync(new URL(`../public/${file}`, import.meta.url), "utf8");
}

// Il codice del sito come testo unico: serve ai controlli che cercano una dichiarazione
// (NAV_LINKS, l'elenco delle scene, il link alla fonte) senza dover sapere in quale
// modulo vive oggi. Le righe restano quelle dei file, unite da un a capo.
export function siteSource() {
  return siteModules().map(readSiteModule).join("\n");
}
