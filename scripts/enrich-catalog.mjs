import { readFile, rename, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { enrichCatalog } from "./sync-catalog.mjs";

const destination = resolve("public/data/catalog.json");
const temporary = `${destination}.tmp`;
const catalog = JSON.parse(await readFile(destination, "utf8"));
enrichCatalog(catalog);
await writeFile(temporary, JSON.stringify(catalog));
await rename(temporary, destination);
console.log(`Catalogo arricchito: ${catalog.datasets.length} pubblicazioni, ${catalog.families.length} famiglie.`);
