// Due mappe di comuni. Quella della settima domanda di /comuni: ogni comune sui suoi quadrati di 1 km, del colore della fonte da cui
// ha incassato di più (topSource). Un pixel per chilometro quadrato, con le regioni separate da una linea del
// colore della scheda; quella di /regioni, con i soldi da altri enti in quattro passi. I quadrati e i nomi dei comuni vengono da income-map.json, gli incassi dai file delle voci;
// le immagini le scrive scripts/build-relief-images.ts (npm run build:relief), da rifare dopo sync:comuni.

import { readFileSync } from "node:fs";
import { COMUNI_REGIONS } from "../src/site/snapshots.ts";
import { topSource, type TopSource } from "../src/site/comuni-size.ts";
import type { ReliefGrid } from "../src/site/population-relief.ts";
import { type ComuniItems, type TransferBand, isComuniItemsSnapshot, isComuniListSnapshot, isIncomeMapSnapshot } from "../src/site/types.ts";
import { SnapshotShapeError } from "./errors.ts";
import { comparableName, looseName } from "./sync-comuni.ts";

function read<T>(file: string, guard: (value: unknown) => value is T): T {
  const path = new URL(`../public/data/${file}`, import.meta.url);
  const value: unknown = JSON.parse(readFileSync(path, "utf8"));
  if (!guard(value)) throw new SnapshotShapeError(path.pathname, "snapshot fuori forma");
  return value;
}

export interface ComuniSquares<T> {
  // Per ogni quadrato della griglia: il valore del suo comune, null se non si può dire, undefined fuori dall'Italia.
  readonly values: readonly (T | null | undefined)[];
  // I quadrati lungo il confine fra due regioni.
  readonly edges: ReadonlySet<number>;
}

// I comuni di income-map.json non hanno il codice ISTAT: il collegamento passa da provincia e nome, poi dal nome
// scritto in modo più largo («Ionadi» e «Jonadi»). Chi non si collega ferma tutto.
function comuniSquares<T>(grid: ReliefGrid, valueOf: (items: ComuniItems) => T | null): ComuniSquares<T> {
  const map = read("income-map.json", isIncomeMapSnapshot);
  const list = read("comuni-elenco.json", isComuniListSnapshot);
  const items = new Map(COMUNI_REGIONS.flatMap(region => Object.entries(read(`comuni-voci-${region}.json`, isComuniItemsSnapshot).comuni)));
  const strict = new Map<string, string>();
  const loose = new Map<string, string[]>();
  const regions = new Map(list.rows.map(row => [row[0], Number(row[3])]));
  for (const [istat, name, province] of list.rows) {
    strict.set(`${province}|${comparableName(name)}`, istat);
    for (const part of name.split(/[/-]/)) {
      const key = `${province}|${looseName(part)}`;
      loose.set(key, [...(loose.get(key) ?? []), istat]);
    }
  }
  const codes = map.comuni.map(([name, province]) => {
    const found = strict.get(`${province}|${comparableName(name)}`);
    if (found !== undefined) return found;
    const candidates = [...new Set(name.split(/[/-]/).flatMap(part => loose.get(`${province}|${looseName(part)}`) ?? []))];
    const only = candidates.length === 1 ? candidates[0] : undefined;
    if (only === undefined) throw new SnapshotShapeError("income-map.json", `comune non collegato all'elenco: ${name} (${province})`);
    return only;
  });
  if (new Set(codes).size !== codes.length) throw new SnapshotShapeError("income-map.json", "due comuni della mappa con lo stesso codice");
  const byComune = codes.map(code => {
    const own = items.get(code);
    return own === undefined ? null : valueOf(own);
  });
  const values: (T | null | undefined)[] = [];
  const regionAt: number[] = [];
  for (let line = 0; line < grid.height; line += 1) {
    const runs = map.rows[line] ?? [];
    let run = 0;
    let left = runs[1] ?? 0;
    for (let column = 0; column < grid.width; column += 1) {
      const index = line * grid.width + column;
      if ((grid.cells[index] ?? -1) < 0) {
        values[index] = undefined;
        regionAt[index] = 0;
        continue;
      }
      while (left === 0 && run + 2 < runs.length) {
        run += 2;
        left = runs[run + 1] ?? 0;
      }
      left -= 1;
      const owner = runs[run] ?? -1;
      values[index] = byComune[owner] ?? null;
      regionAt[index] = regions.get(codes[owner] ?? "") ?? 0;
    }
  }
  const edges = new Set<number>();
  regionAt.forEach((region, index) => {
    for (const other of [index + 1, index + grid.width]) {
      const next = regionAt[other] ?? 0;
      if (region > 0 && next > 0 && next !== region) edges.add(index).add(other);
    }
  });
  return { values, edges };
}

export const sourceSquares = (grid: ReliefGrid): ComuniSquares<TopSource> => comuniSquares(grid, items => topSource(items.income));
export const bandSquares = (grid: ReliefGrid): ComuniSquares<TransferBand> => comuniSquares(grid, items => items.band);
