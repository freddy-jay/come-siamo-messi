import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { isCatalogSnapshot, type CatalogFilters, type CatalogSnapshot } from "../src/site/types.ts";
import { SnapshotShapeError } from "../scripts/errors.ts";

// Il catalogo in inglese: i menu e la ricerca devono lavorare sui valori dei dati (in italiano) e
// sulle etichette tradotte che le schede mostrano. «Monthly» dava zero famiglie, «Mensile» dodici.
// File a sé perché la lingua la decide i18n.ts al primo import (<html lang>): qui il primo import
// avviene con la pagina in inglese, e la cache dei moduli di Node la tiene per tutto il file.

async function readCatalogSnapshot(): Promise<CatalogSnapshot> {
  const path = "public/data/catalog.json";
  const parsed: unknown = JSON.parse(await readFile(new URL(`../${path}`, import.meta.url), "utf8"));
  if (!isCatalogSnapshot(parsed)) throw new SnapshotShapeError(path, "Snapshot catalog.json non nella forma attesa");
  return parsed;
}

interface CadenceOption {
  readonly value: string;
  readonly label: string;
}

async function cadenceOptions(page: string): Promise<CadenceOption[]> {
  const html = await readFile(new URL(`../${page}`, import.meta.url), "utf8");
  const select = /<select id="cadence-filter">([\s\S]*?)<\/select>/.exec(html)?.[1];
  assert.ok(select, `${page}: manca il menu della copertura`);
  return [...select.matchAll(/<option value="([^"]+)">([^<]+)<\/option>/g)].map(match => ({ value: match[1] ?? "", label: match[2] ?? "" }));
}

const NO_FILTERS: Readonly<CatalogFilters> = { search: "", content: "", theme: "", cadence: "" };

void test("in inglese il filtro e la ricerca della copertura trovano le stesse famiglie che in italiano", async () => {
  const catalog = await readCatalogSnapshot();
  Object.defineProperty(globalThis, "document", { value: { documentElement: { lang: "en" } }, configurable: true, writable: true });
  const { catalogSearchTokens, matchesCatalogFilters, matchesCatalogSearch } = await import("../src/site/app/catalog.ts");
  const { dataLabel, LANG } = await import("../src/site/app/i18n.ts");
  assert.equal(LANG, "en", "il modulo delle lingue deve essere caricato in inglese");

  const italian = await cadenceOptions("public/catalogo.html");
  const english = await cadenceOptions("public/en/catalogo.html");
  assert.ok(italian.length >= 4, "il menu italiano deve elencare le coperture");
  // Stessi valori nelle due lingue: sono i valori dei dati, non le etichette.
  assert.deepEqual(
    english.map(option => option.value),
    italian.map(option => option.value)
  );
  const familiesWith = (cadence: string): number =>
    catalog.families.filter(family => matchesCatalogFilters({ ...NO_FILTERS, cadence }, [], family, family.cadences)).length;
  for (const option of english) {
    // L'etichetta inglese del menu è quella che la scheda stampa per la stessa copertura.
    if (catalog.families.some(family => family.cadences.includes(option.value))) {
      assert.equal(option.label, dataLabel(option.value), `etichetta inglese di «${option.value}»`);
      assert.ok(familiesWith(option.value) >= 1, `«${option.label}» non trova nessuna famiglia`);
    }
  }
  assert.equal(familiesWith("Mensile"), catalog.families.filter(family => family.cadences.includes("Mensile")).length);
  assert.ok(familiesWith("Mensile") >= 1);

  // Cercare «monthly» trova almeno le famiglie che il filtro «Monthly» trova.
  const monthly = catalogSearchTokens("monthly");
  const found = catalog.families.filter(family => matchesCatalogSearch(monthly, family, family.cadences));
  for (const family of catalog.families.filter(item => item.cadences.includes("Mensile"))) {
    assert.ok(found.includes(family), `«monthly» non trova la famiglia mensile «${family.title}»`);
  }
});
