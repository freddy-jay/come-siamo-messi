// Il mondo in rilievo di /italiani-nel-mondo: ogni paese è un blocco alto quanto gli italiani che ci
// abitano, con lo stesso disegno del rilievo d'Italia (src/site/population-relief.ts). Le forme vengono da
// world-shapes.json, le persone da italians-abroad.json. Foglia senza DOM: la leggono
// scripts/build-abroad.ts, scripts/build-relief-images.ts e src/site/abroad-page.ts.

import { fitView, OUTSIDE, paintRelief, type ReliefGrid, type ReliefPalette, type ReliefView, projectColumn } from "./population-relief.ts";
import type { WorldRaster } from "./types.ts";

// L'altezza del paese più alto, in quadrati della carta.
const WORLD_PEAK = 190;
// Il riquadro, in unità delle misure scritte nell'HTML (.relief.is-world in public/styles.css).
export const WORLD_FRAME = { width: 1000, height: 750 } as const;
// Il giro da cui parte la carta, in gradi: da qui si vedono sia l'Argentina sia il Brasile, e la Svizzera
// fra Francia e Germania. Il cursore nell'HTML parte dallo stesso numero.
export const WORLD_TURN = -15;
// Quanti paesi si accendono: i primi dieci della vista.
export const TOP_COUNTRIES = 10;
// Un paese di pochi quadrati non decide quanto spazio serve al disegno: gli atolli del Pacifico
// stringerebbero tutto il resto.
const LEAST_LAND = 40;

export interface CountryShapes {
  readonly width: number;
  readonly height: number;
  // Il codice ISO del blocco di ogni quadrato, come posto in `ids`; OUTSIDE sul mare.
  readonly owners: Int32Array;
  readonly ids: readonly string[];
  readonly shore: Uint8Array;
  readonly rims: Uint8Array;
  readonly edges: readonly number[];
  // I quadrati di ogni paese.
  readonly cellsOf: ReadonlyMap<string, readonly number[]>;
}

export function countryShapes(raster: WorldRaster, ids: readonly string[]): CountryShapes {
  const { width, height, runs } = raster;
  const owners = new Int32Array(width * height).fill(OUTSIDE);
  let at = 0;
  for (let run = 0; run + 1 < runs.length; run += 2) {
    const length = runs[run + 1] ?? 0;
    owners.fill((runs[run] ?? 0) - 1, at, at + length);
    at += length;
  }
  const lands = new Map<number, number[]>();
  owners.forEach((owner, index) => {
    if (owner < 0) return;
    const land = lands.get(owner);
    if (land === undefined) lands.set(owner, [index]);
    else land.push(index);
  });
  const shore = new Uint8Array(width * height);
  const rims = new Uint8Array(width * height);
  const edges: number[] = [];
  owners.forEach((owner, index) => {
    if (owner < 0) return;
    const right = index % width === width - 1 ? OUTSIDE : (owners[index + 1] ?? OUTSIDE);
    const below = owners[index + width] ?? OUTSIDE;
    const left = index % width === 0 ? OUTSIDE : (owners[index - 1] ?? OUTSIDE);
    const above = owners[index - width] ?? OUTSIDE;
    if (Math.min(right, below, left, above) < 0) {
      shore[index] = 1;
      if ((lands.get(owner)?.length ?? 0) >= LEAST_LAND) edges.push(index);
    }
    if ((right >= 0 && right !== owner) || (below >= 0 && below !== owner)) rims[index] = 1;
  });
  const cellsOf = new Map([...lands].map(([owner, land]): [string, readonly number[]] => [ids[owner] ?? "", land]));
  return { width, height, owners, ids, shore, rims, edges, cellsOf };
}

// Quanto è alto ogni paese, da 0 a 1 del più alto: così un cambio di regione può passare da un'altezza
// all'altra.
export type Heights = ReadonlyMap<string, number>;

export function heightsOf(people: ReadonlyMap<string, number>): Heights {
  const highest = Math.max(1, ...people.values());
  return new Map([...people].map(([id, value]) => [id, value / highest]));
}

// Le altezze a `share` del cammino fra due scelte.
export function between(from: Heights, to: Heights, share: number): Heights {
  return new Map([...to].map(([id, height]) => [id, (from.get(id) ?? 0) + (height - (from.get(id) ?? 0)) * share]));
}

// Il rilievo di una vista: `highest` sono le persone del paese più alto, `top` i paesi da accendere.
export function countryGrid(shapes: CountryShapes, heights: Heights, highest: number, top: ReadonlySet<string>): ReliefGrid {
  const { width, height, owners, ids, shore, rims, edges } = shapes;
  const tall = ids.map(id => Math.round((heights.get(id) ?? 0) * highest));
  const lit = ids.map(id => (top.has(id) ? 1 : 0));
  const cells = new Int32Array(owners.length);
  const picks = new Uint8Array(owners.length);
  owners.forEach((owner, index) => {
    cells[index] = owner < 0 ? OUTSIDE : (tall[owner] ?? 0);
    picks[index] = lit[owner] ?? 0;
  });
  return { width, height, east: 0, north: 0, cells, shore, highest, edges, peak: WORLD_PEAK, blocks: owners, rims, picks };
}

// --- I nomi --------------------------------------------------------------------------------------------

export interface CountryName {
  readonly id: string;
  readonly name: string;
  readonly figure: string;
}

export interface NamePlace {
  readonly id: string;
  readonly left: string;
  readonly top: string;
  // Il punto della cima da cui parte il filo verso il nome; null se il nome è sulla cima.
  readonly from: { readonly left: string; readonly top: string } | null;
}

interface Spot {
  readonly x: number;
  readonly y: number;
}

const mean = (values: readonly number[]): number => values.reduce((sum, value) => sum + value, 0) / values.length;
interface Box {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

const LETTER = 6.6;
const LINE = 15;
// Quanto un nome sta lontano dal paese di cui parla, in pixel, e fin dove può arrivare il filo che li unisce.
const BESIDE = 8;
const REACH = 120;
const percentOf = (value: number, whole: number): string => `${String(Math.round((value / whole) * 1000) / 10)}%`;
// Se un filo passa sotto un nome: basta guardarne venti punti.
const crosses = (start: Spot, end: Spot, box: Box): boolean =>
  Array.from({ length: 21 }, (_, index) => index / 20).some(share => {
    const x = start.x + (end.x - start.x) * share;
    const y = start.y + (end.y - start.y) * share;
    return x > box.left && x < box.right && y > box.top && y < box.bottom;
  });
// Un nome accanto non copre il punto da cui parte il suo filo.
const covers = (box: Box, { x, y }: Spot): boolean => x > box.left && x < box.right && y > box.top && y < box.bottom;
// Per sapere chi si vede basta un disegno piccolo.
const PROBE = 400;
const BLIND: Readonly<ReliefPalette> = {
  slab: 0,
  empty: 0,
  ground: 0,
  restLit: 0,
  restShade: 0,
  restTop: 0,
  pickLit: 0,
  pickShade: 0,
  pickTop: 0,
  touched: 0,
  border: 0
};

// Dove vanno i nomi, in % del riquadro, dal primo paese: sulla cima se ci stanno, se no nel posto libero più
// vicino, con un filo fino alla cima. Un paese che non si vede resta senza nome. `width` è la larghezza del
// riquadro in pixel.
export function namePlaces(shapes: CountryShapes, grid: ReliefGrid, view: ReliefView, names: readonly CountryName[], width: number): readonly NamePlace[] {
  const share = PROBE / view.width;
  const tall = Math.round(view.height * share);
  const small: ReliefView = {
    ...view,
    scale: view.scale * share,
    lift: view.lift * share,
    left: view.left * share,
    top: view.top * share,
    width: PROBE,
    height: tall
  };
  const seen = new Int32Array(PROBE * tall);
  paintRelief(grid, small, { palette: BLIND, threshold: null, touched: null }, new Uint32Array(PROBE * tall), seen);
  const unit = width / PROBE;
  const taken: Box[] = [];
  const threads: (readonly [Spot, Spot])[] = [];
  // Quanta parte di un nome cadrebbe su altri paesi accesi.
  const foreign = (area: Box, own: number | undefined): number => {
    let all = 0;
    let other = 0;
    for (let row = Math.round(area.top / unit); row <= area.bottom / unit; row += 1)
      for (let column = Math.round(area.left / unit); column <= area.right / unit; column += 1) {
        const under = seen[row * PROBE + column] ?? -1;
        all += 1;
        if (under >= 0 && grid.picks?.[under] === 1 && shapes.owners[under] !== own) other += 1;
      }
    return other / Math.max(1, all);
  };
  const places: NamePlace[] = [];
  for (const { id, name, figure } of names) {
    // I quadrati della cima che nessuno copre; il nome va su quello più vicino al loro centro.
    const visible = (shapes.cellsOf.get(id) ?? [])
      .map(index => {
        const column = index % shapes.width;
        const point = projectColumn(small, column, (index - column) / shapes.width, Math.max(0, grid.cells[index] ?? 0));
        return { ...point, owner: shapes.owners[index], under: seen[Math.round(point.y) * PROBE + Math.round(point.x)] ?? -1 };
      })
      .filter(cell => cell.under >= 0 && shapes.owners[cell.under] === cell.owner);
    if (visible.length === 0) continue;
    const middle = { x: mean(visible.map(cell => cell.x)), y: mean(visible.map(cell => cell.y)) };
    const away = (cell: Spot): number => Math.hypot(cell.x - middle.x, cell.y - middle.y);
    const { x, y } = visible.reduce((best, cell) => (away(cell) < away(best) ? cell : best));
    const wide = Math.max(name.length, figure.length) * LETTER + 10;
    const point = { x: x * unit, y: y * unit };
    const xs = visible.map(cell => cell.x * unit);
    const [from, to] = [Math.min(...xs), Math.max(...xs)];
    const own = visible[0]?.owner;
    const beside = [0, 1, 2, 3, 4, 5].flatMap(ring =>
      [0, -1, 1, -2, 2, -3, 3, -4, 4].flatMap(step => [
        { x: to + BESIDE + wide / 2 + ring * LINE, y: point.y + step * LINE },
        // A sinistra il nome può salire sul fianco del suo paese, ma non esce dal riquadro.
        { x: Math.max(wide / 2, from - BESIDE - wide / 2 - ring * LINE), y: point.y + step * LINE }
      ])
    );
    const reach = (spot: Spot): number => Math.hypot(Math.max(0, Math.abs(spot.x - point.x) - wide / 2), spot.y - point.y);
    const boxed = (spot: Spot): Box => ({
      left: spot.x - wide / 2,
      right: spot.x + wide / 2,
      top: spot.y - LINE,
      bottom: spot.y + LINE
    });
    const free = (area: Box, most: number): boolean =>
      area.left >= 0 &&
      area.right <= width &&
      area.top >= 0 &&
      area.bottom <= tall * unit &&
      !taken.some(other => area.left < other.right && area.right > other.left && area.top < other.bottom && area.bottom > other.top) &&
      !threads.some(([start, end]) => crosses(start, end, area)) &&
      foreign(area, own) <= most;
    const onTop = to - from > wide * 0.9 && free(boxed(point), 0.35);
    const spot = onTop
      ? point
      : beside
          .filter(
            candidate =>
              reach(candidate) <= REACH &&
              free(boxed(candidate), 0.2) &&
              !covers(boxed(candidate), point) &&
              !taken.some(other => crosses(point, candidate, other))
          )
          .reduce<Spot | null>((best, candidate) => (best === null || reach(candidate) < reach(best) ? candidate : best), null);
    if (spot === null) continue;
    taken.push(boxed(spot));
    if (!onTop) threads.push([point, spot]);
    const placed = (at: Spot): { readonly left: string; readonly top: string } => ({
      left: percentOf(at.x, width),
      top: percentOf(at.y, tall * unit)
    });
    places.push({ id, ...placed(spot), from: onTop ? null : placed(point) });
  }
  return places;
}

// La misura accanto al disegno: un numero tondo, non più di metà del paese più alto.
export function keyPeople(highest: number): number {
  const half = Math.max(1, highest / 2);
  const power = 10 ** Math.floor(Math.log10(half));
  return ([5, 2, 1] as const).map(step => step * power).find(value => value <= half) ?? power;
}

export function stillView(grid: ReliefGrid): ReliefView {
  return fitView(grid, WORLD_TURN, WORLD_FRAME.width, WORLD_FRAME.height);
}
