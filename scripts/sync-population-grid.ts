// Gli abitanti d'Italia in quadrati di 1 km di lato, dal censimento 2021, per il rilievo di /mappa-italia.
// La fonte è Eurostat (GISCO), «Census 2021 grid», versione 3: ogni quadrato della griglia europea
// EPSG:3035, che conserva le superfici, con i residenti che ISTAT ha comunicato.
//
// L'archivio pesa 566 MB perché tiene la stessa griglia in cinque formati. Qui serve solo il CSV: si legge
// l'indice in coda allo ZIP e poi il solo tratto del CSV (49 MB), con due richieste Range.
//
// Restano i quadrati che ha comunicato soltanto l'Italia. Quelli di confine sommano anche chi abita
// dall'altra parte: si tolgono e si contano a parte, come gli abitanti che la fonte non colloca.
//
//   node scripts/sync-population-grid.ts

import { mkdir, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { inflateRawSync } from "node:zlib";
import { isPopulationGridSnapshot, type PopulationGridSnapshot } from "../src/site/types.ts";
import { ScriptError, SnapshotShapeError } from "./errors.ts";
import { type BodyReader, fetchOfficialBody } from "./official-fetch.ts";

export const OFFICIAL_HOST = /^gisco-services\.ec\.europa\.eu$/i;
export const ARCHIVE_URL = "https://gisco-services.ec.europa.eu/census/2021/Eurostat_Census-GRID_2021_V3.zip";
export const CSV_FILE = "Eurostat_Census-GRID_2021_V3/ESTAT_Census_2021_V3.csv";
export const SHARES = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1] as const;

const DEFAULT_OUTPUT = resolve(dirname(fileURLToPath(import.meta.url)), "../public/data/population-grid.json");
// L'indice dello ZIP sta negli ultimi byte: 64 KB bastano anche con un commento lungo.
const TAIL_BYTES = 65_536;

// --- Il CSV dentro l'archivio --------------------------------------------------------------------------

// Un tratto del file: il server deve rispondere 206, altrimenti manderebbe tutto l'archivio.
const readPart: BodyReader<Buffer> = async response => {
  if (response.status !== 206) {
    await response.body?.cancel();
    throw new ScriptError(`Il server non manda un tratto del file (HTTP ${String(response.status)}): ${ARCHIVE_URL}`);
  }
  return Buffer.from(await response.arrayBuffer());
};

export interface ZipLocation {
  readonly offset: number;
  readonly size: number;
}

// Dove sta una voce, letta dall'indice in coda all'archivio.
export function locateEntry(tail: Buffer, name: string): ZipLocation {
  const wanted = Buffer.from(name, "utf8");
  for (let at = tail.indexOf("PK\u0001\u0002", 0, "latin1"); at !== -1; at = tail.indexOf("PK\u0001\u0002", at + 4, "latin1")) {
    const length = tail.readUInt16LE(at + 28);
    if (length !== wanted.length || !tail.subarray(at + 46, at + 46 + length).equals(wanted)) continue;
    if (tail.readUInt16LE(at + 10) !== 8) throw new ScriptError(`Metodo di compressione non gestito per ${name}`);
    return { offset: tail.readUInt32LE(at + 42), size: tail.readUInt32LE(at + 20) };
  }
  throw new ScriptError(`Voce mancante nell'archivio: ${name}`);
}

// Il contenuto della voce, dal tratto che comincia con la sua intestazione locale.
export function inflateEntry(part: Buffer, size: number): Buffer {
  if (part.readUInt32LE(0) !== 0x04034b50) throw new ScriptError("Intestazione locale non valida nell'archivio della griglia");
  const start = 30 + part.readUInt16LE(26) + part.readUInt16LE(28);
  return inflateRawSync(part.subarray(start, start + size));
}

async function downloadCsv(fetchImpl: typeof fetch): Promise<Buffer> {
  const options = { host: OFFICIAL_HOST, timeoutMs: 300_000, fetchImpl };
  const tail = await fetchOfficialBody(ARCHIVE_URL, readPart, { ...options, headers: { Range: `bytes=-${String(TAIL_BYTES)}` } });
  const { offset, size } = locateEntry(tail, CSV_FILE);
  // L'intestazione locale ha un nome e un campo in più, di lunghezza nota solo leggendola: 1 KB di margine.
  const part = await fetchOfficialBody(ARCHIVE_URL, readPart, { ...options, headers: { Range: `bytes=${String(offset)}-${String(offset + size + 1024)}` } });
  return inflateEntry(part, size);
}

// --- Dai quadrati allo snapshot ------------------------------------------------------------------------

export interface Square {
  readonly east: number;
  readonly north: number;
  readonly residents: number;
  readonly land: number;
}

export interface ItalianSquares {
  readonly squares: readonly Square[];
  readonly unallocated: number;
  readonly border: { readonly squares: number; readonly residents: number };
}

const GRID_ID = /^CRS3035RES1000mN(\d+)000E(\d+)000$/;

// Le righe italiane del CSV europeo. Un valore negativo è un codice (-8888 riservato, -9999 mancante): per
// l'Italia la versione 3 non ne ha, e se comparisse la griglia avrebbe un buco da spiegare.
export function parseItalianSquares(csv: Buffer): ItalianSquares {
  const end = csv.indexOf(10);
  const header = csv
    .toString("utf8", 0, end)
    .replace(/^\uFEFF/, "")
    .trim()
    .split(",");
  const column = (name: string): number => {
    const index = header.indexOf(name);
    if (index === -1) throw new SnapshotShapeError(ARCHIVE_URL, `manca la colonna ${name} nella griglia`);
    return index;
  };
  const id = column("GRD_ID");
  const total = column("T");
  const land = column("LAND_SURFACE");
  const country = column("CNTR_ID");
  const squares: Square[] = [];
  let unallocated = 0;
  let borderSquares = 0;
  let borderResidents = 0;
  for (let from = end + 1; from < csv.length;) {
    const newline = csv.indexOf(10, from);
    const to = newline === -1 ? csv.length : newline;
    const line = csv.toString("latin1", from, to);
    from = to + 1;
    if (!line.includes("IT")) continue;
    const cells = line.trim().split(",");
    const countries = (cells[country] ?? "").split("-");
    if (!countries.includes("IT")) continue;
    const residents = Number(cells[total]);
    if (!Number.isInteger(residents) || residents < 0) throw new SnapshotShapeError(ARCHIVE_URL, `abitanti non pubblicati in ${cells[id] ?? "?"}`);
    if (cells[id] === "IT_unallocated") {
      unallocated += residents;
      continue;
    }
    if (countries.length > 1) {
      borderSquares += 1;
      borderResidents += residents;
      continue;
    }
    const place = GRID_ID.exec(cells[id] ?? "");
    const surface = Number(cells[land]);
    if (place === null || !(surface >= 0 && surface <= 1)) throw new SnapshotShapeError(ARCHIVE_URL, `quadrato non leggibile: ${line.slice(0, 80)}`);
    squares.push({ north: Number(place[1]), east: Number(place[2]), residents, land: surface });
  }
  return { squares, unallocated, border: { squares: borderSquares, residents: borderResidents } };
}

const round = (value: number): number => Math.round(value * 10) / 10;

export function buildGrid({ squares, unallocated, border }: ItalianSquares, retrievedAt = new Date().toISOString()): PopulationGridSnapshot {
  if (squares.length === 0) throw new SnapshotShapeError(ARCHIVE_URL, "nessun quadrato italiano nella griglia");
  let west = Infinity;
  let east = -Infinity;
  let south = Infinity;
  let north = -Infinity;
  for (const square of squares) {
    west = Math.min(west, square.east);
    east = Math.max(east, square.east);
    south = Math.min(south, square.north);
    north = Math.max(north, square.north);
  }
  const byRow = new Map<number, Square[]>();
  for (const square of squares) {
    const row = byRow.get(north - square.north);
    if (row === undefined) byRow.set(north - square.north, [square]);
    else row.push(square);
  }
  const rows = Array.from({ length: north - south + 1 }, (_unused, index) => {
    const cells: number[] = [];
    let next = west;
    for (const square of (byRow.get(index) ?? []).sort((a, b) => a.east - b.east)) {
      if (square.east > next) cells.push(next - square.east);
      cells.push(square.residents);
      next = square.east + 1;
    }
    return cells;
  });
  const sum = (items: readonly Square[], read: (square: Square) => number): number => items.reduce((total, square) => total + read(square), 0);
  const residents = sum(squares, square => square.residents);
  // A pari abitanti decide la posizione, così due sincronizzazioni danno lo stesso conto.
  const ranked = [...squares].sort((a, b) => b.residents - a.residents || a.north - b.north || a.east - b.east);
  const shares = SHARES.map(share => {
    let reached = 0;
    let count = 0;
    let land = 0;
    let threshold = 0;
    for (const square of ranked) {
      if (reached >= residents * share) break;
      reached += square.residents;
      land += square.land;
      count += 1;
      threshold = square.residents;
    }
    return { share, squares: count, land: round(land), threshold };
  });
  const empty = squares.filter(square => square.residents === 0);
  const snapshot: PopulationGridSnapshot = {
    source: {
      label: "Eurostat (GISCO) · Census 2021 grid, versione 3, dati ISTAT",
      note: "Residenti al censimento 2021 in quadrati di 1 km della griglia europea EPSG:3035. Il portale tiene i quadrati comunicati soltanto dall'Italia.",
      url: ARCHIVE_URL,
      file: CSV_FILE,
      retrievedAt,
      license: "Riuso consentito con indicazione della fonte (Eurostat)",
      licenseUrl: "https://ec.europa.eu/eurostat/web/main/about-us/policies/copyright"
    },
    year: 2021,
    origin: { east: west, north },
    width: east - west + 1,
    height: north - south + 1,
    rows,
    totals: { squares: squares.length, land: round(sum(squares, square => square.land)), residents, unallocated, border },
    shares,
    empty: { squares: empty.length, land: round(sum(empty, square => square.land)) }
  };
  validateGrid(snapshot);
  return snapshot;
}

// Le righe devono restituire i totali dichiarati e stare dentro la griglia.
export function validateGrid(snapshot: PopulationGridSnapshot): void {
  if (!isPopulationGridSnapshot(snapshot)) throw new SnapshotShapeError(DEFAULT_OUTPUT, "griglia fuori forma");
  let squares = 0;
  let residents = 0;
  for (const row of snapshot.rows) {
    let column = 0;
    for (const cell of row) {
      column += cell < 0 ? -cell : 1;
      if (cell < 0) continue;
      squares += 1;
      residents += cell;
    }
    if (column > snapshot.width) throw new SnapshotShapeError(DEFAULT_OUTPUT, "una riga esce dalla griglia");
  }
  if (snapshot.rows.length !== snapshot.height || squares !== snapshot.totals.squares || residents !== snapshot.totals.residents)
    throw new SnapshotShapeError(DEFAULT_OUTPUT, "le righe non tornano con i totali");
}

export interface SyncPopulationGridOptions {
  readonly output?: string;
  readonly fetchImpl?: typeof fetch;
}

export async function syncPopulationGrid({ output = DEFAULT_OUTPUT, fetchImpl = fetch }: SyncPopulationGridOptions = {}): Promise<PopulationGridSnapshot> {
  const snapshot = buildGrid(parseItalianSquares(await downloadCsv(fetchImpl)));
  // Fuori dalle prove, un censimento con meno di 50 milioni di residenti è un file tagliato.
  if (output === DEFAULT_OUTPUT && snapshot.totals.residents < 50_000_000) throw new SnapshotShapeError(output, "troppo pochi residenti: file incompleto?");
  await mkdir(dirname(output), { recursive: true });
  const temporary = `${output}.tmp`;
  await writeFile(temporary, `${JSON.stringify(snapshot)}\n`);
  await rename(temporary, output);
  console.log(`Griglia scritta in ${output}: ${String(snapshot.totals.squares)} quadrati, ${String(snapshot.totals.residents)} residenti.`);
  return snapshot;
}

const entryPath = process.argv[1];
if (entryPath !== undefined && entryPath !== "" && import.meta.url === pathToFileURL(resolve(entryPath)).href) {
  syncPopulationGrid().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}
