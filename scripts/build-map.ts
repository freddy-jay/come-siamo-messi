// Scrive la mappa di /mappa-italia nell'HTML, in italiano e in inglese: i confini da italy-map.json, le
// colonne della prima vista (gli abitanti) da territorial-accounts.json e la tabella dei dettagli, con le
// funzioni di src/site/map-model.ts che usa anche il browser. Così la pagina si legge intera senza
// JavaScript e non salta quando i dati arrivano. Gira con npm run build:leads, dopo build-leads.ts.
//
//   node scripts/build-map.ts          riscrive i blocchi
//   node scripts/build-map.ts --check  esce con 1 se una pagina non è aggiornata

import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { mapSvg, mapTableRows, mapView } from "../src/site/map-model.ts";
import { isItalyMapSnapshot, isTerritorialAccountsSnapshot, type ItalyMapSnapshot, type TerritorialAccountsSnapshot } from "../src/site/types.ts";
import { leadContext } from "./build-leads.ts";
import type { PageLanguage } from "./build-preloads.ts";
import { ScriptError, SnapshotShapeError } from "./errors.ts";

const PUBLIC = new URL("../public/", import.meta.url);
export const MAP_PAGES = ["mappa-italia.html", "en/mappa-italia.html"] as const;

function read<T>(file: string, guard: (value: unknown) => value is T): T {
  const path = new URL(`data/${file}`, PUBLIC);
  const payload: unknown = JSON.parse(readFileSync(path, "utf8"));
  if (!guard(payload)) throw new SnapshotShapeError(path.pathname, `snapshot ${file} fuori forma`);
  return payload;
}

export interface MapInputs {
  readonly map: ItalyMapSnapshot;
  readonly accounts: TerritorialAccountsSnapshot;
}

export function mapInputs(): MapInputs {
  return { map: read("italy-map.json", isItalyMapSnapshot), accounts: read("territorial-accounts.json", isTerritorialAccountsSnapshot) };
}

function block(html: string, name: string, content: string): string {
  const pattern = new RegExp(`(<!-- mappa:${name}:inizio[^>]*-->)[\\s\\S]*?(<!-- mappa:${name}:fine -->)`);
  if (!pattern.test(html)) throw new ScriptError(`manca il segnaposto mappa:${name} in /mappa-italia`);
  return html.replace(pattern, (_match, open: string, close: string) => `${open}${content}${close}`);
}

export function withMap(html: string, lang: PageLanguage, inputs: MapInputs = mapInputs()): string {
  const { t, locale } = leadContext(lang);
  const model = mapView(t, locale, inputs.accounts, "people");
  if (model === null) throw new ScriptError("la mappa non si può scrivere: lo snapshot dei territori non basta");
  return block(block(html, "svg", mapSvg(t, inputs.map, model)), "tabella", mapTableRows(t, model));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const check = process.argv.includes("--check");
  const inputs = mapInputs();
  let stale = 0;
  for (const page of MAP_PAGES) {
    const url = new URL(page, PUBLIC);
    const html = readFileSync(url, "utf8");
    const next = withMap(html, page.startsWith("en/") ? "en" : "it", inputs);
    if (next === html) continue;
    stale += 1;
    if (check) console.log(`${page}: mappa da aggiornare`);
    else writeFileSync(url, next);
  }
  if (check && stale > 0) process.exitCode = 1;
  else if (!check) console.log(`Mappa: ${String(stale)} pagine riscritte`);
}
