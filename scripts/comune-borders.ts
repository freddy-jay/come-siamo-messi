// I confini dei comuni di ISTAT portati sulla griglia di 1 km del censimento: a quale comune appartiene il
// centro di ogni quadrato. Legge lo shapefile generalizzato (WGS84 UTM 32N, metri) senza dipendenze e
// cambia proiezione verso EPSG:3035, quella della griglia europea.

import { ScriptError } from "./errors.ts";

export type Point = readonly [number, number];
export type Ring = readonly Point[];

// --- Lo shapefile --------------------------------------------------------------------------------------

// Una riga della tabella .dbf: i campi come testo UTF-8, senza spazi ai lati.
export function readDbf(buffer: Buffer): readonly Readonly<Record<string, string>>[] {
  const count = buffer.readUInt32LE(4);
  const headerLength = buffer.readUInt16LE(8);
  const recordLength = buffer.readUInt16LE(10);
  const fields: { readonly name: string; readonly length: number }[] = [];
  for (let offset = 32; buffer[offset] !== 0x0d; offset += 32) {
    if (offset + 32 > headerLength) throw new ScriptError("Tabella .dbf senza fine dei campi");
    fields.push({ name: buffer.toString("latin1", offset, offset + 11).replace(/\0.*$/s, ""), length: buffer.readUInt8(offset + 16) });
  }
  return Array.from({ length: count }, (_unused, index) => {
    let offset = headerLength + index * recordLength + 1;
    const row: Record<string, string> = {};
    for (const field of fields) {
      row[field.name] = buffer.toString("utf8", offset, offset + field.length).trim();
      offset += field.length;
    }
    return row;
  });
}

// I poligoni dello shapefile .shp (tipo 5), uno per riga della tabella, ognuno come elenco di anelli.
export function readPolygons(buffer: Buffer): readonly (readonly Ring[])[] {
  if (buffer.readInt32BE(0) !== 9994) throw new ScriptError("File .shp non riconosciuto");
  const shapes: Ring[][] = [];
  for (let offset = 100; offset + 8 <= buffer.length;) {
    const start = offset + 8;
    offset = start + buffer.readInt32BE(offset + 4) * 2;
    const type = buffer.readInt32LE(start);
    if (type === 0) {
      shapes.push([]);
      continue;
    }
    if (type !== 5) throw new ScriptError(`Forma ${String(type)} non gestita: servono poligoni (5)`);
    const parts = buffer.readInt32LE(start + 36);
    const points = buffer.readInt32LE(start + 40);
    const starts = Array.from({ length: parts }, (_unused, index) => buffer.readInt32LE(start + 44 + index * 4));
    const pointsAt = start + 44 + parts * 4;
    shapes.push(
      starts.map((from, part) =>
        Array.from({ length: (starts[part + 1] ?? points) - from }, (_unused, index): Point => {
          const at = pointsAt + (from + index) * 16;
          return [buffer.readDoubleLE(at), buffer.readDoubleLE(at + 8)];
        })
      )
    );
  }
  return shapes;
}

// --- Le proiezioni -------------------------------------------------------------------------------------

// L'ellissoide GRS80. Quello di WGS84 differisce di un decimo di millimetro: qui è lo stesso.
const A = 6_378_137;
const E2 = 0.006_694_380_022_9;
const E = Math.sqrt(E2);

// Da UTM 32N a latitudine e longitudine in radianti (Snyder, «Map Projections», formule 8-17…8-25).
export function fromUtm32(east: number, north: number): Point {
  const e1 = (1 - Math.sqrt(1 - E2)) / (1 + Math.sqrt(1 - E2));
  const ep2 = E2 / (1 - E2);
  const mu = north / 0.9996 / (A * (1 - E2 / 4 - (3 * E2 ** 2) / 64 - (5 * E2 ** 3) / 256));
  const foot =
    mu +
    ((3 * e1) / 2 - (27 * e1 ** 3) / 32) * Math.sin(2 * mu) +
    ((21 * e1 ** 2) / 16 - (55 * e1 ** 4) / 32) * Math.sin(4 * mu) +
    ((151 * e1 ** 3) / 96) * Math.sin(6 * mu) +
    ((1097 * e1 ** 4) / 512) * Math.sin(8 * mu);
  const c1 = ep2 * Math.cos(foot) ** 2;
  const t1 = Math.tan(foot) ** 2;
  const w = 1 - E2 * Math.sin(foot) ** 2;
  const n1 = A / Math.sqrt(w);
  const r1 = (A * (1 - E2)) / w ** 1.5;
  const d = (east - 500_000) / (n1 * 0.9996);
  const latitude =
    foot -
    ((n1 * Math.tan(foot)) / r1) *
      (d ** 2 / 2 -
        ((5 + 3 * t1 + 10 * c1 - 4 * c1 ** 2 - 9 * ep2) * d ** 4) / 24 +
        ((61 + 90 * t1 + 298 * c1 + 45 * t1 ** 2 - 252 * ep2 - 3 * c1 ** 2) * d ** 6) / 720);
  const longitude =
    (9 * Math.PI) / 180 +
    (d - ((1 + 2 * t1 + c1) * d ** 3) / 6 + ((5 - 2 * c1 + 28 * t1 - 3 * c1 ** 2 + 8 * ep2 + 24 * t1 ** 2) * d ** 5) / 120) / Math.cos(foot);
  return [latitude, longitude];
}

const authalic = (latitude: number): number => {
  const s = Math.sin(latitude);
  return (1 - E2) * (s / (1 - E2 * s * s) - (1 / (2 * E)) * Math.log((1 - E * s) / (1 + E * s)));
};

const LAT0 = (52 * Math.PI) / 180;
const LON0 = (10 * Math.PI) / 180;
const QP = authalic(Math.PI / 2);
const BETA0 = Math.asin(authalic(LAT0) / QP);
const RQ = A * Math.sqrt(QP / 2);
const D = (A * Math.cos(LAT0)) / Math.sqrt(1 - E2 * Math.sin(LAT0) ** 2) / (RQ * Math.cos(BETA0));

// Da latitudine e longitudine in radianti a EPSG:3035, in metri (Lambert azimutale equivalente).
export function toEurope([latitude, longitude]: Point): Point {
  const beta = Math.asin(authalic(latitude) / QP);
  const turn = longitude - LON0;
  const b = RQ * Math.sqrt(2 / (1 + Math.sin(BETA0) * Math.sin(beta) + Math.cos(BETA0) * Math.cos(beta) * Math.cos(turn)));
  return [
    4_321_000 + b * D * Math.cos(beta) * Math.sin(turn),
    3_210_000 + (b / D) * (Math.cos(BETA0) * Math.sin(beta) - Math.sin(BETA0) * Math.cos(beta) * Math.cos(turn))
  ];
}

// --- Chi confina con chi --------------------------------------------------------------------------------

// Per ogni poligono gli indici dei poligoni con almeno un lato in comune: nel file di Eurostat (e in quello di
// ISTAT) due comuni confinanti hanno gli stessi vertici lungo il confine. Toccarsi in un punto solo non basta.
export function borderingShapes(shapes: readonly (readonly Ring[])[]): readonly (readonly number[])[] {
  const near = shapes.map(() => new Set<number>());
  const sides = new Map<string, number>();
  const key = ([x, y]: Point): string => `${x.toFixed(1)},${y.toFixed(1)}`;
  shapes.forEach((rings, owner) => {
    for (const ring of rings)
      ring.forEach((point, index) => {
        const next = ring[index + 1];
        if (next === undefined) return;
        const [a, b] = [key(point), key(next)];
        if (a === b) return;
        const side = a < b ? `${a}|${b}` : `${b}|${a}`;
        const other = sides.get(side);
        if (other === undefined) sides.set(side, owner);
        else if (other !== owner) {
          near[owner]?.add(other);
          near[other]?.add(owner);
        }
      });
  });
  return near.map(found => [...found].sort((a, b) => a - b));
}

// Il centro dell'anello più grande di un comune, nella stessa proiezione dei confini.
export function shapeCentre(rings: readonly Ring[]): Point {
  let best: { readonly area: number; readonly centre: Point } | null = null;
  for (const ring of rings) {
    const [ox, oy] = ring[0] ?? [0, 0];
    let [area, x, y] = [0, 0, 0];
    ring.forEach((point, index) => {
      const next = ring[index + 1] ?? point;
      const cross = (point[0] - ox) * (next[1] - oy) - (next[0] - ox) * (point[1] - oy);
      area += cross;
      x += (point[0] + next[0] - 2 * ox) * cross;
      y += (point[1] + next[1] - 2 * oy) * cross;
    });
    if (area !== 0 && (best === null || Math.abs(area) > Math.abs(best.area))) best = { area, centre: [ox + x / (3 * area), oy + y / (3 * area)] };
  }
  if (best === null) throw new ScriptError("Un comune senza confini");
  return best.centre;
}

// --- Dai confini ai quadrati ---------------------------------------------------------------------------

export interface GridFrame {
  readonly width: number;
  readonly height: number;
  // In chilometri EPSG:3035, come PopulationGridSnapshot.origin.
  readonly east: number;
  readonly north: number;
  // Meno di zero dove il quadrato non è italiano.
  readonly cells: Int32Array;
}

// Per ogni quadrato italiano l'indice del poligono in cui cade il suo centro, -1 fuori dall'Italia e sugli
// isolotti senza confine. Sulla
// costa e lungo il confine il centro può cadere fuori da ogni comune: vale il comune del quadrato più vicino.
export function assignSquares(frame: GridFrame, shapes: readonly (readonly Ring[])[]): Int32Array {
  const { width, height, east, north, cells } = frame;
  const owners = new Int32Array(width * height).fill(-1);
  shapes.forEach((rings, owner) => {
    const crossings = new Map<number, number[]>();
    for (const ring of rings) {
      // In unità della griglia: colonna verso est, riga verso sud, con i centri dei quadrati ai numeri interi.
      const points = ring.map((point): Point => {
        const [x, y] = toEurope(fromUtm32(point[0], point[1]));
        return [x / 1000 - east - 0.5, north + 0.5 - y / 1000];
      });
      points.forEach(([x2, y2], index) => {
        const [x1, y1] = points[index === 0 ? points.length - 1 : index - 1] ?? [x2, y2];
        const low = Math.max(0, Math.ceil(Math.min(y1, y2)));
        for (let line = low; line < Math.max(y1, y2) && line < height; line += 1) {
          const at = x1 + ((line - y1) / (y2 - y1)) * (x2 - x1);
          const row = crossings.get(line);
          if (row === undefined) crossings.set(line, [at]);
          else row.push(at);
        }
      });
    }
    for (const [line, row] of crossings) {
      row.sort((a, b) => a - b);
      for (let pair = 0; pair + 1 < row.length; pair += 2)
        for (let column = Math.max(0, Math.ceil(row[pair] ?? 0)); column < (row[pair + 1] ?? 0) && column < width; column += 1) {
          const index = line * width + column;
          if ((cells[index] ?? -1) >= 0) owners[index] = owner;
        }
    }
  });
  let missing: number[] = [];
  cells.forEach((value, index) => {
    if (value >= 0 && owners[index] === -1) missing.push(index);
  });
  while (missing.length > 0) {
    const found: (readonly [number, number])[] = [];
    const left: number[] = [];
    for (const index of missing) {
      const column = index % width;
      const near = [
        column > 0 ? owners[index - 1] : -1,
        column < width - 1 ? owners[index + 1] : -1,
        owners[index - width],
        owners[index + width],
        column > 0 ? owners[index - width - 1] : -1,
        column < width - 1 ? owners[index - width + 1] : -1,
        column > 0 ? owners[index + width - 1] : -1,
        column < width - 1 ? owners[index + width + 1] : -1
      ].find(owner => owner !== undefined && owner >= 0);
      if (near === undefined) left.push(index);
      else found.push([index, near]);
    }
    // Restano gli isolotti che ISTAT non disegna nei confini generalizzati: non hanno un comune.
    if (found.length === 0) break;
    for (const [index, owner] of found) owners[index] = owner;
    missing = left;
  }
  return owners;
}
