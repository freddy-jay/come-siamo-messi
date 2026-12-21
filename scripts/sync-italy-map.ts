// I confini dei 21 territori dei Conti Pubblici Territoriali (19 regioni e le province autonome di Trento
// e Bolzano), da ISTAT, per la mappa di /mappa-italia. Scarica l'archivio dei confini amministrativi
// generalizzati (shapefile in WGS84 UTM 32N, metri), legge regioni e province, separa il Trentino-Alto
// Adige nelle due province come fanno i CPT, semplifica i contorni (Douglas-Peucker), toglie le isole
// più piccole e scrive public/data/italy-map.json: un tracciato SVG per territorio, nel sistema di
// coordinate della mappa (nord in alto), e il punto dove sta la sua colonna.
//
// Nessun dato numerico esce da qui: è solo il disegno. La proiezione è quella di ISTAT (UTM 32N), che
// conserva le forme e deforma poco le superfici sull'Italia; il portale scala e arrotonda le coordinate.
//
//   node scripts/sync-italy-map.ts

import { mkdir, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isItalyMapSnapshot, type ItalyMapSnapshot, type ItalyMapTerritory } from "../src/site/types.ts";
import { ScriptError, SnapshotShapeError } from "./errors.ts";
import { fetchOfficialBody, readBuffer } from "./official-fetch.ts";
import { readZipEntries, type ZipArchive } from "./sync-wealth.ts";

export const OFFICIAL_HOST = /(^|\.)istat\.it$/i;

const DEFAULT_OUTPUT = resolve(dirname(fileURLToPath(import.meta.url)), "../public/data/italy-map.json");

// L'archivio dell'anno: ISTAT pubblica i confini al 1° gennaio di ogni anno.
export function archiveUrl(year: number): string {
  return `https://www.istat.it/storage/cartografia/confini_amministrativi/generalizzati/${String(year)}/Limiti0101${String(year)}_g.zip`;
}

// La larghezza della mappa in unità SVG: circa un chilometro per unità.
export const MAP_WIDTH = 1000;
// La semplificazione dei contorni, in unità della mappa: un punto che si scosta meno di così dalla
// linea fra i suoi vicini si toglie.
export const TOLERANCE = 1.2;
// Le isole sotto questa superficie (unità², circa km²) non si disegnano: a 390 px sarebbero un punto.
// Il contorno più grande di ogni territorio resta sempre.
export const MIN_ISLAND = 40;

// I 21 territori CPT: codice CPT, nome come nei CPT, codice ISTAT della regione e, per le due province
// autonome, della provincia. Attenzione: nei CPT Trento è 21 e Bolzano 22, in ISTAT Bolzano è 21 e
// Trento 22.
export const TERRITORIES = [
  { code: "01", name: "Piemonte", region: 1 },
  { code: "02", name: "Valle d'Aosta", region: 2 },
  { code: "03", name: "Lombardia", region: 3 },
  { code: "05", name: "Veneto", region: 5 },
  { code: "06", name: "Friuli Venezia Giulia", region: 6 },
  { code: "07", name: "Liguria", region: 7 },
  { code: "08", name: "Emilia Romagna", region: 8 },
  { code: "09", name: "Toscana", region: 9 },
  { code: "10", name: "Umbria", region: 10 },
  { code: "11", name: "Marche", region: 11 },
  { code: "12", name: "Lazio", region: 12 },
  { code: "13", name: "Abruzzo", region: 13 },
  { code: "14", name: "Molise", region: 14 },
  { code: "15", name: "Campania", region: 15 },
  { code: "16", name: "Puglia", region: 16 },
  { code: "17", name: "Basilicata", region: 17 },
  { code: "18", name: "Calabria", region: 18 },
  { code: "19", name: "Sicilia", region: 19 },
  { code: "20", name: "Sardegna", region: 20 },
  { code: "21", name: "Provincia Autonoma di Trento", region: 4, province: 22 },
  { code: "22", name: "Provincia Autonoma di Bolzano", region: 4, province: 21 }
] as const;

type Point = readonly [number, number];
type Ring = readonly Point[];

// --- Lettura dello shapefile -------------------------------------------------------------------------

// Una riga della tabella .dbf: i campi come testo, senza spazi ai lati.
export function readDbf(buffer: Buffer): readonly Readonly<Record<string, string>>[] {
  const count = buffer.readUInt32LE(4);
  const headerLength = buffer.readUInt16LE(8);
  const recordLength = buffer.readUInt16LE(10);
  const fields: { readonly name: string; readonly length: number }[] = [];
  for (let offset = 32; buffer[offset] !== 0x0d; offset += 32) {
    if (offset + 32 > headerLength) throw new ScriptError("Tabella .dbf senza fine dei campi");
    fields.push({ name: buffer.toString("latin1", offset, offset + 11).replace(/\0.*$/s, ""), length: buffer.readUInt8(offset + 16) });
  }
  const rows: Record<string, string>[] = [];
  for (let index = 0; index < count; index += 1) {
    let offset = headerLength + index * recordLength + 1;
    const row: Record<string, string> = {};
    for (const field of fields) {
      row[field.name] = buffer.toString("latin1", offset, offset + field.length).trim();
      offset += field.length;
    }
    rows.push(row);
  }
  return rows;
}

// I poligoni dello shapefile .shp (tipo 5), uno per riga della tabella, ognuno come elenco di anelli.
export function readPolygons(buffer: Buffer): readonly (readonly Ring[])[] {
  if (buffer.readInt32BE(0) !== 9994) throw new ScriptError("File .shp non riconosciuto");
  const shapes: Ring[][] = [];
  let offset = 100;
  while (offset + 8 <= buffer.length) {
    const length = buffer.readInt32BE(offset + 4) * 2;
    const start = offset + 8;
    const type = buffer.readInt32LE(start);
    if (type === 0) {
      shapes.push([]);
    } else {
      if (type !== 5) throw new ScriptError(`Forma ${String(type)} non gestita: servono poligoni (5)`);
      const parts = buffer.readInt32LE(start + 36);
      const points = buffer.readInt32LE(start + 40);
      const partStarts: number[] = [];
      for (let index = 0; index < parts; index += 1) partStarts.push(buffer.readInt32LE(start + 44 + index * 4));
      const pointsAt = start + 44 + parts * 4;
      const rings: Ring[] = [];
      for (let part = 0; part < parts; part += 1) {
        const from = partStarts[part] ?? 0;
        const to = partStarts[part + 1] ?? points;
        const ring: Point[] = [];
        for (let index = from; index < to; index += 1) {
          const at = pointsAt + index * 16;
          ring.push([buffer.readDoubleLE(at), buffer.readDoubleLE(at + 8)]);
        }
        rings.push(ring);
      }
      shapes.push(rings);
    }
    offset = start + length;
  }
  return shapes;
}

// --- Geometria ---------------------------------------------------------------------------------------

// L'area con segno di un anello (formula del laccio): positiva o negativa secondo il verso.
export function ringArea(ring: Ring): number {
  let sum = 0;
  for (let index = 0; index < ring.length; index += 1) {
    const [x1, y1] = ring[index] ?? [0, 0];
    const [x2, y2] = ring[(index + 1) % ring.length] ?? [0, 0];
    sum += x1 * y2 - x2 * y1;
  }
  return sum / 2;
}

function distanceToSegment(point: Point, a: Point, b: Point): number {
  const [px, py] = point;
  const [ax, ay] = a;
  const [bx, by] = b;
  const dx = bx - ax;
  const dy = by - ay;
  const length = dx * dx + dy * dy;
  const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / length));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

// Douglas-Peucker su un anello chiuso: tiene il primo punto e il più lontano da lui, poi semplifica le
// due metà. Senza ricorsione, così un contorno lungo non esaurisce lo stack.
export function simplifyRing(ring: Ring, tolerance: number): Ring {
  if (ring.length < 4) return ring;
  const first = ring[0] ?? [0, 0];
  let far = 0;
  let farDistance = -1;
  ring.forEach((point, index) => {
    const distance = Math.hypot(point[0] - first[0], point[1] - first[1]);
    if (distance > farDistance) {
      farDistance = distance;
      far = index;
    }
  });
  const keep = new Set<number>([0, far, ring.length - 1]);
  const stack: [number, number][] = [
    [0, far],
    [far, ring.length - 1]
  ];
  while (stack.length > 0) {
    const [from, to] = stack.pop() ?? [0, 0];
    const a = ring[from] ?? first;
    const b = ring[to] ?? first;
    let worst = -1;
    let worstDistance = tolerance;
    for (let index = from + 1; index < to; index += 1) {
      const distance = distanceToSegment(ring[index] ?? first, a, b);
      if (distance > worstDistance) {
        worstDistance = distance;
        worst = index;
      }
    }
    if (worst !== -1) {
      keep.add(worst);
      stack.push([from, worst], [worst, to]);
    }
  }
  return [...keep].sort((left, right) => left - right).map(index => ring[index] ?? first);
}

// Un punto dentro l'anello (pari-dispari).
export function inside(point: Point, ring: Ring): boolean {
  let result = false;
  for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index, index += 1) {
    const [xi, yi] = ring[index] ?? [0, 0];
    const [xj, yj] = ring[previous] ?? [0, 0];
    if (yi > point[1] !== yj > point[1] && point[0] < ((xj - xi) * (point[1] - yi)) / (yj - yi) + xi) result = !result;
  }
  return result;
}

// Il punto della colonna: il baricentro dell'anello più grande se ci cade dentro, altrimenti il centro
// del tratto interno più lungo sulla stessa orizzontale (una regione a mezzaluna come la Liguria).
export function anchorOf(ring: Ring): Point {
  const area = ringArea(ring);
  let cx = 0;
  let cy = 0;
  for (let index = 0; index < ring.length; index += 1) {
    const [x1, y1] = ring[index] ?? [0, 0];
    const [x2, y2] = ring[(index + 1) % ring.length] ?? [0, 0];
    const cross = x1 * y2 - x2 * y1;
    cx += (x1 + x2) * cross;
    cy += (y1 + y2) * cross;
  }
  const centroid: Point = [cx / (6 * area), cy / (6 * area)];
  if (inside(centroid, ring)) return centroid;
  const y = centroid[1];
  const crossings: number[] = [];
  for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index, index += 1) {
    const [xi, yi] = ring[index] ?? [0, 0];
    const [xj, yj] = ring[previous] ?? [0, 0];
    if (yi > y !== yj > y) crossings.push(((xj - xi) * (y - yi)) / (yj - yi) + xi);
  }
  crossings.sort((left, right) => left - right);
  let best: Point = centroid;
  let bestWidth = -1;
  for (let index = 0; index + 1 < crossings.length; index += 2) {
    const from = crossings[index] ?? 0;
    const to = crossings[index + 1] ?? 0;
    if (to - from > bestWidth) {
      bestWidth = to - from;
      best = [(from + to) / 2, y];
    }
  }
  return best;
}

// Un anello come tracciato SVG con coordinate intere: «M x y x y … Z» (dopo M le coppie sono linee).
function ringPath(ring: Ring): string {
  const points = ring.map(([x, y]) => `${String(Math.round(x))} ${String(Math.round(y))}`);
  return `M${points.join(" ")}Z`;
}

// --- Lo snapshot -------------------------------------------------------------------------------------

export interface MapShapes {
  readonly regions: readonly (readonly Ring[])[];
  readonly regionRows: readonly Readonly<Record<string, string>>[];
  readonly provinces: readonly (readonly Ring[])[];
  readonly provinceRows: readonly Readonly<Record<string, string>>[];
}

export function readShapes(archive: ZipArchive, year: number): MapShapes {
  const stamp = `0101${String(year)}_g`;
  const file = (layer: string, extension: string): Buffer => archive.bytes(`${layer}${stamp}/${layer}${stamp}_WGS84.${extension}`);
  return {
    regions: readPolygons(file("Reg", "shp")),
    regionRows: readDbf(file("Reg", "dbf")),
    provinces: readPolygons(file("ProvCM", "shp")),
    provinceRows: readDbf(file("ProvCM", "dbf"))
  };
}

export interface BuildMapOptions {
  readonly url: string;
  readonly year: number;
  readonly retrievedAt?: string;
}

export function buildMap(shapes: MapShapes, { url, year, retrievedAt = new Date().toISOString() }: BuildMapOptions): ItalyMapSnapshot {
  const ringsOf = (rows: MapShapes["regionRows"], polygons: MapShapes["regions"], field: string, code: number): readonly Ring[] => {
    const index = rows.findIndex(row => Number(row[field]) === code);
    const rings = polygons[index];
    if (index === -1 || rings === undefined || rings.length === 0) throw new SnapshotShapeError(url, `manca ${field} ${String(code)} nei confini ISTAT`);
    return rings;
  };
  const source = TERRITORIES.map(territory => ({
    territory,
    rings:
      "province" in territory
        ? ringsOf(shapes.provinceRows, shapes.provinces, "COD_PROV", territory.province)
        : ringsOf(shapes.regionRows, shapes.regions, "COD_REG", territory.region)
  }));
  const all = source.flatMap(item => item.rings.flat());
  const minX = Math.min(...all.map(point => point[0]));
  const maxX = Math.max(...all.map(point => point[0]));
  const minY = Math.min(...all.map(point => point[1]));
  const maxY = Math.max(...all.map(point => point[1]));
  const scale = MAP_WIDTH / (maxX - minX);
  const height = Math.ceil((maxY - minY) * scale);
  const project = (point: Point): Point => [(point[0] - minX) * scale, (maxY - point[1]) * scale];
  const territories: ItalyMapTerritory[] = source.map(({ territory, rings }) => {
    const projected = rings.map(ring => ring.map(project));
    const largest = projected.reduce((best, ring) => (Math.abs(ringArea(ring)) > Math.abs(ringArea(best)) ? ring : best));
    const kept = projected.filter(ring => ring === largest || Math.abs(ringArea(ring)) >= MIN_ISLAND).map(ring => simplifyRing(ring, TOLERANCE));
    const anchor = anchorOf(largest);
    return {
      code: territory.code,
      name: territory.name,
      path: kept
        .filter(ring => ring.length >= 3)
        .map(ringPath)
        .join(""),
      anchor: [Math.round(anchor[0]), Math.round(anchor[1])]
    };
  });
  const snapshot: ItalyMapSnapshot = {
    source: {
      label: "ISTAT · Confini delle unità amministrative a fini statistici, versione generalizzata",
      note: `Confini al 1° gennaio ${String(year)}, proiezione WGS84 UTM 32N. Il portale separa il Trentino-Alto Adige nelle province autonome di Trento e Bolzano con il livello delle province, semplifica i contorni e non disegna le isole sotto circa ${String(MIN_ISLAND)} km².`,
      url,
      retrievedAt,
      license: "CC BY 4.0",
      licenseUrl: "https://www.istat.it/note-legali/"
    },
    width: MAP_WIDTH,
    height,
    territories
  };
  validateMap(snapshot);
  return snapshot;
}

export function validateMap(snapshot: ItalyMapSnapshot): void {
  if (!isItalyMapSnapshot(snapshot)) throw new SnapshotShapeError(DEFAULT_OUTPUT, "mappa fuori forma");
  const codes = snapshot.territories.map(item => item.code);
  if (new Set(codes).size !== TERRITORIES.length || codes.length !== TERRITORIES.length)
    throw new SnapshotShapeError(DEFAULT_OUTPUT, "servono i 21 territori CPT");
  for (const item of snapshot.territories) {
    if (!/^M[\d .MZ]+Z$/.test(item.path)) throw new SnapshotShapeError(DEFAULT_OUTPUT, `contorno non valido per ${item.code}`);
    const [x, y] = item.anchor;
    if (!(x >= 0 && x <= snapshot.width && y >= 0 && y <= snapshot.height)) throw new SnapshotShapeError(DEFAULT_OUTPUT, `punto fuori mappa per ${item.code}`);
  }
}

// L'archivio dell'anno in corso o, se ISTAT non l'ha ancora pubblicato, quello dell'anno prima.
async function latestArchive(now: Date, fetchImpl: typeof fetch): Promise<{ readonly url: string; readonly year: number; readonly buffer: Buffer }> {
  let lastError: unknown = null;
  for (const year of [now.getUTCFullYear(), now.getUTCFullYear() - 1]) {
    const url = archiveUrl(year);
    try {
      const buffer = await fetchOfficialBody(url, readBuffer, { host: OFFICIAL_HOST, timeoutMs: 120_000, attempts: 2, fetchImpl });
      return { url, year, buffer };
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new ScriptError("Confini ISTAT non disponibili");
}

export interface SyncItalyMapOptions {
  readonly output?: string;
  readonly fetchImpl?: typeof fetch;
  readonly now?: Date;
}

export async function syncItalyMap({ output = DEFAULT_OUTPUT, fetchImpl = fetch, now = new Date() }: SyncItalyMapOptions = {}): Promise<ItalyMapSnapshot> {
  const { url, year, buffer } = await latestArchive(now, fetchImpl);
  console.log(`Confini ISTAT da ${url}`);
  const snapshot = buildMap(readShapes(readZipEntries(buffer), year), { url, year });
  await mkdir(dirname(output), { recursive: true });
  const temporary = `${output}.tmp`;
  await writeFile(temporary, `${JSON.stringify(snapshot)}\n`);
  await rename(temporary, output);
  console.log(`Mappa scritta in ${output}: ${String(snapshot.territories.length)} territori.`);
  return snapshot;
}

const entryPath = process.argv[1];
if (entryPath !== undefined && entryPath !== "" && import.meta.url === pathToFileURL(resolve(entryPath)).href) {
  syncItalyMap().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}
