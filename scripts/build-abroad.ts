// Scrive in /italiani-nel-mondo, in italiano e in inglese, le parti che non sono frasi: i nomi e la
// misura del rilievo, il menu delle regioni, le colonne di chi parte e la classifica delle regioni, da italians-abroad.json con le funzioni di
// src/site/abroad-model.ts. Gira con npm run build:leads.
//
//   node scripts/build-abroad.ts [--check]

import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { ageColumns, goalRows, moveColumns, regionRows } from "../src/site/abroad-steps.ts";
import { regionOptions, worldKey, worldNames } from "../src/site/abroad-model.ts";
import { isItaliansAbroadSnapshot, isWorldShapes, type ItaliansAbroadSnapshot, type WorldShapes } from "../src/site/types.ts";
import { countryShapes, type CountryShapes } from "../src/site/world-relief.ts";
import { leadContext } from "./build-leads.ts";
import type { PageLanguage } from "./build-preloads.ts";
import { ScriptError, SnapshotShapeError } from "./errors.ts";

const PUBLIC = new URL("../public/", import.meta.url);
export const ABROAD_PAGES = ["italiani-nel-mondo.html", "en/italiani-nel-mondo.html"] as const;

export function readItaliansAbroad(): ItaliansAbroadSnapshot {
  const path = new URL("data/italians-abroad.json", PUBLIC);
  const payload: unknown = JSON.parse(readFileSync(path, "utf8"));
  if (!isItaliansAbroadSnapshot(payload)) throw new SnapshotShapeError(path.pathname, "snapshot italians-abroad.json fuori forma");
  return payload;
}

export function readWorldShapes(): WorldShapes {
  const path = new URL("data/world-shapes.json", PUBLIC);
  const payload: unknown = JSON.parse(readFileSync(path, "utf8"));
  if (!isWorldShapes(payload)) throw new SnapshotShapeError(path.pathname, "world-shapes.json fuori forma");
  return payload;
}

export function readWorld(): CountryShapes {
  const { world, ids } = readWorldShapes();
  return countryShapes(world, ids);
}

export function withAbroad(html: string, lang: PageLanguage, data: ItaliansAbroadSnapshot, world: CountryShapes): string {
  const { t, locale } = leadContext(lang);
  const blocks = {
    nomi: worldNames(locale, data, world),
    misura: worldKey(data, world),
    menu: regionOptions(t, data),
    partenze: moveColumns(locale, data),
    eta: ageColumns(t, locale, data),
    mete: goalRows(locale, data),
    regioni: regionRows(locale, data)
  };
  return Object.entries(blocks).reduce((page, [name, content]) => {
    const pattern = new RegExp(`(<!-- mondo:${name}:inizio[^>]*-->)[\\s\\S]*?(<!-- mondo:${name}:fine -->)`);
    if (!pattern.test(page)) throw new ScriptError(`manca il segnaposto mondo:${name} in /italiani-nel-mondo`);
    return page.replace(pattern, (_match, open: string, close: string) => `${open}${content}${close}`);
  }, html);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const check = process.argv.includes("--check");
  const data = readItaliansAbroad();
  const world = readWorld();
  let stale = 0;
  for (const page of ABROAD_PAGES) {
    const url = new URL(page, PUBLIC);
    const html = readFileSync(url, "utf8");
    const next = withAbroad(html, page.startsWith("en/") ? "en" : "it", data, world);
    if (next === html) continue;
    stale += 1;
    if (check) console.log(`${page}: rilievo da aggiornare`);
    else writeFileSync(url, next);
  }
  if (check && stale > 0) process.exitCode = 1;
  else if (!check) console.log(`Italiani nel mondo: ${String(stale)} pagine riscritte`);
}
