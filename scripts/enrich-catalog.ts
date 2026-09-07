// Ricalcola le parti derivate del catalogo gia' pubblicato (tipo di contenuto, formati,
// famiglie, statistiche) senza ripassare dall'API BDAP: legge public/data/catalog.json, lo
// arricchisce e lo riscrive con la stessa scrittura atomica degli script di sync, cioe' su
// un file temporaneo poi rinominato, cosi' lo snapshot non e' mai a meta'.
import { readFile, rename, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { isCatalogSnapshot } from "../src/site/types.ts";
import { SnapshotShapeError } from "./errors.ts";
import { enrichCatalog } from "./sync-catalog.ts";

const destination = resolve("public/data/catalog.json");
const temporary = `${destination}.tmp`;
// Il JSON letto dal disco entra come unknown: la guardia condivisa controlla le chiavi di
// primo livello prima che l'arricchimento le dia per buone.
const catalog: unknown = JSON.parse(await readFile(destination, "utf8"));
if (!isCatalogSnapshot(catalog)) {
  throw new SnapshotShapeError(destination, "Il catalogo pubblicato non ha la forma attesa: servono source, quality, stats, datasets e families.");
}
enrichCatalog(catalog);
await writeFile(temporary, JSON.stringify(catalog));
await rename(temporary, destination);
console.log(`Catalogo arricchito: ${catalog.datasets.length} pubblicazioni, ${catalog.families.length} famiglie.`);
