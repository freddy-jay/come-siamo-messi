// Scrive in /mappa-italia, in italiano e in inglese, le due parti che non sono frasi: i nomi delle città
// sopra il rilievo e la classifica dei chilometri quadrati più abitati, da population-grid.json con le
// funzioni di src/site/map-model.ts che usa anche il browser. Gira con npm run build:leads. Le due immagini
// del rilievo le fa scripts/build-relief-images.ts.
//
//   node scripts/build-map.ts          riscrive i blocchi
//   node scripts/build-map.ts --check  esce con 1 se una pagina non è aggiornata

import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { incomeRegionRows } from "../src/site/income-map.ts";
import { keyHeight, mapLabels } from "../src/site/map-model.ts";
import { cityRows, densityRows, incomeRows } from "../src/site/map-steps.ts";
import { decodeGrid, fitView, FRAME, type ReliefGrid } from "../src/site/population-relief.ts";
import { type IncomeMapSnapshot, isIncomeMapSnapshot, isPopulationGridSnapshot, type PopulationGridSnapshot } from "../src/site/types.ts";
import { leadContext } from "./build-leads.ts";
import type { PageLanguage } from "./build-preloads.ts";
import { ScriptError, SnapshotShapeError } from "./errors.ts";

const PUBLIC = new URL("../public/", import.meta.url);
export const MAP_PAGES = ["mappa-italia.html", "en/mappa-italia.html"] as const;

export function readPopulationGrid(): PopulationGridSnapshot {
  const path = new URL("data/population-grid.json", PUBLIC);
  const payload: unknown = JSON.parse(readFileSync(path, "utf8"));
  if (!isPopulationGridSnapshot(payload)) throw new SnapshotShapeError(path.pathname, "snapshot population-grid.json fuori forma");
  return payload;
}

export function readIncomeMap(): IncomeMapSnapshot {
  const path = new URL("data/income-map.json", PUBLIC);
  const payload: unknown = JSON.parse(readFileSync(path, "utf8"));
  if (!isIncomeMapSnapshot(payload)) throw new SnapshotShapeError(path.pathname, "snapshot income-map.json fuori forma");
  return payload;
}

function block(html: string, name: string, content: string): string {
  const pattern = new RegExp(`(<!-- mappa:${name}:inizio[^>]*-->)[\\s\\S]*?(<!-- mappa:${name}:fine -->)`);
  if (!pattern.test(html)) throw new ScriptError(`manca il segnaposto mappa:${name} in /mappa-italia`);
  return html.replace(pattern, (_match, open: string, close: string) => `${open}${content}${close}`);
}

export function withMap(html: string, lang: PageLanguage, grid: ReliefGrid, income: IncomeMapSnapshot): string {
  const { t, locale } = leadContext(lang);
  const key = `<span class="relief-key-bar" data-relief-key style="height:${keyHeight(fitView(grid, 0, FRAME, FRAME))}"></span>`;
  const opening = block(block(html, "nomi", mapLabels(t, grid)), "misura", key);
  const cities = block(block(opening, "citta", cityRows(t, locale, grid)), "redditi", incomeRows(t, locale, income));
  const crowding = block(cities, "densita", densityRows(t, locale, grid, income));
  return block(crowding, "regioni", incomeRegionRows(locale, income));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const check = process.argv.includes("--check");
  const grid = decodeGrid(readPopulationGrid());
  const income = readIncomeMap();
  let stale = 0;
  for (const page of MAP_PAGES) {
    const url = new URL(page, PUBLIC);
    const html = readFileSync(url, "utf8");
    const next = withMap(html, page.startsWith("en/") ? "en" : "it", grid, income);
    if (next === html) continue;
    stale += 1;
    if (check) console.log(`${page}: mappa da aggiornare`);
    else writeFileSync(url, next);
  }
  if (check && stale > 0) process.exitCode = 1;
  else if (!check) console.log(`Mappa: ${String(stale)} pagine riscritte`);
}
