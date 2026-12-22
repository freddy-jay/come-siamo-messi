// Il rilievo di /mappa-italia: ogni quadrato di 1 km d'Italia è una colonna alta quanto i suoi abitanti,
// vista di sbieco dall'alto. Il disegno è fatto pixel per pixel qui, senza WebGL e senza DOM: la pagina
// passa un vettore di pixel e lo copia nel canvas, i test lo guardano come numeri.
//
// La vista è ortografica, senza prospettiva: una colonna in Sicilia e una in Lombardia con gli stessi
// abitanti sono alte uguali. L'altezza è lineare e parte da zero. Le colonne si disegnano dalla più
// lontana alla più vicina, così quelle davanti coprono quelle dietro.

import { must } from "./errors.ts";
import type { PopulationGridSnapshot } from "./types.ts";

// Un quadrato fuori dall'Italia.
export const OUTSIDE = -1;

export interface ReliefGrid {
  readonly width: number;
  readonly height: number;
  readonly east: number;
  readonly north: number;
  // Il valore di ogni quadrato, riga per riga da nord, OUTSIDE dove non è Italia: gli abitanti o, nelle
  // viste dei redditi, gli euro del suo comune.
  readonly cells: Int32Array;
  // 1 per i quadrati sul bordo dell'Italia: solo loro mostrano lo spessore della lastra.
  readonly shore: Uint8Array;
  readonly highest: number;
  // I punti che decidono quanto spazio serve al disegno: i bordi di ogni riga e le colonne più alte.
  readonly edges: readonly number[];
  // L'altezza della colonna più alta, in chilometri della carta.
  readonly peak: number;
  // Il comune di ogni quadrato, quando un comune è un blocco solo: toccandone un quadrato si accende tutto.
  readonly blocks: Int32Array | null;
  // Una carta di paesi: 1 sul confine fra due, disegnato più scuro in cima; la terra senza altezza ha il
  // colore delle altre cime. null dove i quadrati contano da soli.
  readonly rims: Uint8Array | null;
  // 1 per i quadrati da accendere, al posto della soglia; null dove basta la soglia.
  readonly picks: Uint8Array | null;
}

export function decodeGrid(snapshot: Pick<PopulationGridSnapshot, "width" | "height" | "origin" | "rows">): ReliefGrid {
  const { width, height, origin, rows } = snapshot;
  const cells = new Int32Array(width * height).fill(OUTSIDE);
  const edges: number[] = [];
  let highest = 0;
  rows.forEach((row, line) => {
    let column = 0;
    let first = -1;
    let last = -1;
    for (const value of row) {
      if (value < 0) {
        column -= value;
        continue;
      }
      const index = line * width + column;
      cells[index] = value;
      highest = Math.max(highest, value);
      if (first === -1) first = index;
      last = index;
      column += 1;
    }
    if (first !== -1) edges.push(first, last);
  });
  const shore = new Uint8Array(width * height);
  cells.forEach((value, index) => {
    if (value < 0) return;
    if (value > highest / 4) edges.push(index);
    const around = [
      index % width === 0 ? OUTSIDE : cells[index - 1],
      index % width === width - 1 ? OUTSIDE : cells[index + 1],
      cells[index - width],
      cells[index + width]
    ];
    if (around.some(near => near === undefined || near < 0)) shore[index] = 1;
  });
  return { width, height, east: origin.east, north: origin.north, cells, shore, highest, edges, peak: PEAK, blocks: null, rims: null, picks: null };
}

// --- La vista ------------------------------------------------------------------------------------------

// Quanto la vista è inclinata: 90° sarebbe una carta vista da sopra, 0° di profilo.
const TILT = (50 * Math.PI) / 180;
// L'altezza della colonna degli abitanti più alta, in chilometri della carta. Era 330: sul telefono le punte si
// coprivano a vicenda e il blu sembrava molto più della sua quota di territorio (lettura alla cieca, 22 dicembre 2026).
const PEAK = 160;
// Lo spessore della lastra sotto la costa, in chilometri: fa leggere l'Italia come un oggetto.
const SLAB = 14;
// Il riquadro è quadrato: così la carta ci sta girata in ogni verso. Il lato delle misure scritte nell'HTML.
export const FRAME = 1000;

export interface ReliefView {
  // Pixel per chilometro e pixel di altezza per abitante.
  readonly scale: number;
  readonly lift: number;
  readonly cos: number;
  readonly sin: number;
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

const FLATTEN = Math.sin(TILT);
const RISE = Math.cos(TILT);

// La carta girata di `turn` gradi e portata alla grandezza che riempie il riquadro. Girando la carta cambia
// la scala, e con lei la colonna di riferimento scritta accanto.
export function fitView(grid: ReliefGrid, turn: number, width: number, height: number): ReliefView {
  const angle = (turn * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  const perHead = (grid.peak * RISE) / Math.max(1, grid.highest);
  for (const index of grid.edges) {
    const column = index % grid.width;
    const line = (index - column) / grid.width;
    const x = column * cos + line * sin;
    const y = (line * cos - column * sin) * FLATTEN;
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y - Math.max(0, grid.cells[index] ?? 0) * perHead);
    maxY = Math.max(maxY, y);
  }
  const spanX = maxX - minX + 4;
  const spanY = maxY - minY + SLAB + 4;
  const scale = Math.min(width / spanX, height / spanY);
  return {
    scale,
    lift: perHead * scale,
    cos,
    sin,
    left: (width - spanX * scale) / 2 - (minX - 2) * scale,
    top: (height - spanY * scale) / 2 - (minY - 2) * scale,
    width,
    height
  };
}

// Dove cade nel riquadro la cima di una colonna.
export function projectColumn(view: ReliefView, column: number, line: number, residents: number): { readonly x: number; readonly y: number } {
  return {
    x: view.left + (column * view.cos + line * view.sin) * view.scale,
    y: view.top + (line * view.cos - column * view.sin) * FLATTEN * view.scale - residents * view.lift
  };
}

// --- I colori ------------------------------------------------------------------------------------------

// Le parti del disegno. Ogni colonna ha una faccia in luce, una in ombra e la cima.
export const PARTS = ["slab", "empty", "ground", "restLit", "restShade", "restTop", "pickLit", "pickShade", "pickTop", "touched", "border"] as const;
export type ReliefPart = (typeof PARTS)[number];
export type ReliefPalette = Readonly<Record<ReliefPart, number>>;

export interface ReliefColors {
  readonly card: string;
  readonly line: string;
  readonly rest: string;
  readonly pick: string;
  readonly touched: string;
}

type Channels = readonly [number, number, number];

function channels(color: string): Channels {
  const digits = must(/^#([0-9a-f]{6})$/i.exec(color)?.[1], `un colore pieno per il rilievo, non «${color}»`);
  const value = Number.parseInt(digits, 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function mix(from: Channels, to: Channels, share: number): Channels {
  return [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share, from[2] + (to[2] - from[2]) * share];
}

// Un pixel opaco come lo vuole ImageData su una macchina little-endian: alfa, blu, verde, rosso.
function pixel([red, green, blue]: Channels): number {
  return ((255 << 24) | (Math.round(blue) << 16) | (Math.round(green) << 8) | Math.round(red)) >>> 0;
}

export function reliefPalette(colors: ReliefColors): ReliefPalette {
  const card = channels(colors.card);
  const line = channels(colors.line);
  // Il grigio del resto si schiarisce verso la scheda: tante colonne vicine, a piena tinta, fanno rumore.
  const rest = mix(channels(colors.rest), card, 0.45);
  const pick = channels(colors.pick);
  const dark: Channels = [0, 0, 0];
  const light: Channels = [255, 255, 255];
  return {
    slab: pixel(mix(line, dark, 0.22)),
    empty: pixel(mix(card, line, 0.5)),
    ground: pixel(mix(card, line, 0.8)),
    restLit: pixel(rest),
    restShade: pixel(mix(rest, dark, 0.2)),
    restTop: pixel(mix(rest, light, 0.4)),
    pickLit: pixel(pick),
    pickShade: pixel(mix(pick, dark, 0.32)),
    pickTop: pixel(mix(pick, light, 0.45)),
    touched: pixel(channels(colors.touched)),
    border: pixel(card)
  };
}

// --- Il disegno ----------------------------------------------------------------------------------------

export interface ReliefPaint {
  readonly palette: ReliefPalette;
  // Si accendono i quadrati con almeno questi abitanti; null accende quelli senza abitanti.
  readonly threshold: number | null;
  // Il quadrato toccato dal lettore, come indice nella griglia.
  readonly touched: number | null;
}

// Riempie `pixels` (larghezza × altezza della vista) e, se c'è, `owners` con l'indice del quadrato che si
// vede in ogni pixel (-1 dove non c'è Italia).
export function paintRelief(grid: ReliefGrid, view: ReliefView, paint: ReliefPaint, pixels: Uint32Array, owners: Int32Array | null = null): void {
  const { cells, width: columns, height: lines } = grid;
  const { width, height, scale, lift, cos, sin, left, top } = view;
  const { palette, threshold, touched } = paint;
  const { blocks } = grid;
  // Due paesi accesi uno davanti all'altro hanno lo stesso colore: per separarli serve sapere di chi è ogni pixel.
  const drawnBy = owners ?? (grid.rims === null ? null : new Int32Array(pixels.length));
  const block = touched === null || blocks === null ? undefined : blocks[touched];
  pixels.fill(0);
  drawnBy?.fill(-1);
  // Quanto occupa un quadrato sullo schermo: un pixel in più copre le fessure quando la carta è girata.
  const wide = Math.max(1, Math.ceil(scale * (Math.abs(cos) + Math.abs(sin))));
  const deep = Math.max(1, Math.ceil(scale * FLATTEN * (Math.abs(cos) + Math.abs(sin))));
  const lit = Math.max(1, Math.round(wide * 0.55));
  const slab = Math.round(SLAB * scale);
  const box = (x: number, y: number, w: number, h: number, color: number, owner: number): void => {
    const x0 = Math.max(0, x);
    const x1 = Math.min(width, x + w);
    const y1 = Math.min(height, y + h);
    // Cicli scritti a mano: per due o tre pixel per volta TypedArray.fill costa quattro volte tanto.
    for (let row = Math.max(0, y); row < y1; row += 1) {
      const end = row * width + x1;
      for (let at = row * width + x0; at < end; at += 1) {
        pixels[at] = color;
        if (drawnBy !== null) drawnBy[at] = owner;
      }
    }
  };
  // Dalla più lontana alla più vicina: lontano vuol dire più in alto nel riquadro. L'asse che pesa di più
  // fa il ciclo esterno, e il verso di ognuno segue il segno del giro.
  const byLine = Math.abs(cos) >= Math.abs(sin);
  const outer = byLine ? lines : columns;
  const inner = byLine ? columns : lines;
  const outerForward = byLine ? cos > 0 : sin < 0;
  const innerForward = byLine ? sin < 0 : cos > 0;
  const each = (draw: (index: number, x: number, y: number) => void): void => {
    for (let a = 0; a < outer; a += 1) {
      const major = outerForward ? a : outer - 1 - a;
      for (let b = 0; b < inner; b += 1) {
        const minor = innerForward ? b : inner - 1 - b;
        const line = byLine ? major : minor;
        const column = byLine ? minor : major;
        const index = line * columns + column;
        if ((cells[index] ?? OUTSIDE) < 0) continue;
        draw(index, Math.round(left + (column * cos + line * sin) * scale), Math.round(top + (line * cos - column * sin) * FLATTEN * scale));
      }
    }
  };
  each((index, x, y) => {
    if (grid.shore[index] === 1) box(x, y + deep, wide, slab, palette.slab, index);
  });
  each((index, x, y) => {
    const residents = cells[index] ?? 0;
    const picked = grid.picks !== null ? grid.picks[index] === 1 : threshold === null ? residents === 0 : residents >= threshold;
    const tall = Math.round(residents * lift);
    const rim = grid.rims?.[index] === 1;
    if (index === touched || (block !== undefined && blocks?.[index] === block)) {
      box(x, y - tall, wide, tall + deep, palette.touched, index);
      return;
    }
    if (tall === 0) {
      if (grid.rims !== null) box(x, y, wide, deep, rim ? palette.restShade : palette.restTop, index);
      else box(x, y, wide, deep, picked ? palette.pickLit : residents === 0 ? palette.empty : palette.ground, index);
      return;
    }
    if (grid.rims !== null) {
      // Un paese è un blocco solo: un fianco di un colore e la cima di un altro.
      box(x, y - tall, wide, tall + deep, picked ? palette.pickShade : palette.restShade, index);
      if (!rim) box(x, y - tall, wide, deep, picked ? palette.pickLit : palette.restTop, index);
      return;
    }
    box(x, y - tall, lit, tall + deep, picked ? palette.pickLit : palette.restLit, index);
    if (wide > lit) box(x + lit, y - tall, wide - lit, tall + deep, picked ? palette.pickShade : palette.restShade, index);
    box(x, y - tall, wide, Math.min(deep, Math.max(1, Math.round(scale))), picked ? palette.pickTop : palette.restTop, index);
  });
  if (grid.rims === null || blocks === null || drawnBy === null) return;
  // Il contorno di ogni paese acceso, dove dietro o accanto ce n'è un altro.
  const line = Math.max(1, Math.round(width / 700));
  for (let at = 0; at < pixels.length; at += 1) {
    const mine = drawnBy[at] ?? -1;
    if (mine < 0) continue;
    const near = [at % width >= line ? drawnBy[at - line] : -1, drawnBy[at - line * width]];
    if (near.some(other => other !== undefined && other >= 0 && blocks[other] !== blocks[mine] && (grid.picks?.[other] === 1 || grid.picks?.[mine] === 1)))
      pixels[at] = palette.border;
  }
}
