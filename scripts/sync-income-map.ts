// La mappa dei redditi dichiarati di /redditi: regioni, comuni e, per le città che il MEF pubblica anche
// così, i CAP. NON viene da BDAP. Due fonti, dichiarate separatamente:
//
// - i redditi: MEF Dipartimento delle Finanze, «Redditi e principali variabili IRPEF su base comunale» e
//   «su base subcomunale» (per CAP), due CSV in due archivi ZIP. Si leggono solo «Reddito complessivo -
//   Frequenza» e «Reddito complessivo - Ammontare in euro». Una cella vuota è un dato non pubblicato e
//   resta null: non è zero.
// - i confini: ISTAT, confini delle unità amministrative, versione generalizzata, shapefile di regioni e
//   comuni in coordinate UTM 32N (metri). Servono solo a disegnare: nessun numero viene da lì.
//
// I contorni si alleggeriscono portando ogni vertice su una griglia (1 km per le regioni, 250 m per i
// comuni) e togliendo i vertici ripetuti: due comuni confinanti hanno gli stessi vertici nel file ISTAT,
// quindi finiscono sugli stessi punti della griglia e il confine resta uno solo. Le coordinate restano
// piane, in unità di 250 m dall'angolo in alto a sinistra dell'Italia: la pagina le usa così come sono in
// un <svg>, senza proiezioni.
//
// I CAP non hanno un contorno: non esiste una fonte ufficiale aperta dei loro confini, e la pagina li
// mostra come elenco.

import { mkdir, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { IncomeMapMunicipality, IncomeMapPostcode, IncomeMapRegion, IncomeMapRegionSnapshot, IncomeMapSnapshot } from "../src/site/types.ts";
import { ScriptError, SnapshotShapeError } from "./errors.ts";
import { fetchOfficialBody, officialSourceUrl, readBuffer } from "./official-fetch.ts";
import { officialFinanceUrl } from "./sync-income.ts";
import { readZipEntries } from "./sync-wealth.ts";

export const TAX_YEAR = 2024;
export const BOUNDARY_YEAR = 2025;

const FINANCE_BASE = "https://www1.finanze.gov.it/finanze/analisi_stat/public/v_4_0_0/contenuti";
export const SOURCES = {
  municipalities: `${FINANCE_BASE}/Redditi_e_principali_variabili_IRPEF_su_base_comunale_CSV_${TAX_YEAR}.zip?d=1615465800`,
  postcodes: `${FINANCE_BASE}/Redditi_e_principali_variabili_IRPEF_su_base_subcomunale_CSV_${TAX_YEAR}.zip?d=1615465800`,
  boundaries: `https://www.istat.it/storage/cartografia/confini_amministrativi/generalizzati/${BOUNDARY_YEAR}/Limiti0101${BOUNDARY_YEAR}_g.zip`
} as const;

const FINANCE_HOST = /(^|\.)finanze\.gov\.it$/i;
export const ISTAT_HOST = /(^|\.)istat\.it$/i;

// Metri per unità delle coordinate scritte, e il passo più largo usato per le regioni (in unità).
const UNIT = 250;
const REGION_STEP = 4;

const OUTPUT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../public/data");
const SNAPSHOT_NAME = "income-map.json";

export function regionFileName(code: string): string {
  return `income-map/${code}.json`;
}

// --- I CSV del MEF ---------------------------------------------------------------------------------------

const TAXPAYERS_COLUMN = "Reddito complessivo - Frequenza";
const AMOUNT_COLUMN = "Reddito complessivo - Ammontare in euro";

// Il codice che lo script dà alla riga senza comune.
export const UNASSIGNED = "";

export interface PlaceRow {
  readonly municipality: string;
  readonly region: string;
  readonly province: string;
  readonly postcode: string | null;
  readonly taxpayers: number | null;
  readonly amount: number | null;
}

function cellNumber(value: string | undefined, what: string): number | null {
  const text = (value ?? "").trim();
  if (text === "") return null;
  if (!/^-?\d+$/.test(text)) throw new SnapshotShapeError(SNAPSHOT_NAME, `Valore non numerico in «${what}»: ${text}`);
  return Number(text);
}

// Un CSV del MEF per comune o per CAP: punto e virgola, una riga d'intestazione, niente virgolette.
export function parsePlacesCsv(text: string, taxYear: number): readonly PlaceRow[] {
  const lines = text.split(/\r?\n/).filter(line => line.trim() !== "");
  const header = (lines[0] ?? "").split(";").map(cell => cell.trim());
  const column = (name: string): number => {
    const index = header.indexOf(name);
    if (index < 0) throw new SnapshotShapeError(SNAPSHOT_NAME, `Colonna mancante nel CSV del MEF: ${name}`);
    return index;
  };
  const year = column("Anno di imposta");
  const municipality = column("Codice Istat Comune");
  const region = column("Codice Istat Regione");
  const province = column("Sigla Provincia");
  const taxpayers = column(TAXPAYERS_COLUMN);
  const amount = column(AMOUNT_COLUMN);
  const postcode = header.indexOf("CAP");
  return lines.slice(1).map(line => {
    const cells = line.split(";");
    if (cells.length < header.length - 1) throw new SnapshotShapeError(SNAPSHOT_NAME, `Riga più corta dell'intestazione: ${line.slice(0, 80)}`);
    if ((cells[year] ?? "").trim() !== String(taxYear)) throw new SnapshotShapeError(SNAPSHOT_NAME, `Anno d'imposta inatteso: ${cells[year] ?? ""}`);
    // Una riga del CSV per comune raccoglie le dichiarazioni con il comune «Mancante/errata» (codice 0):
    // resta nello snapshot, a parte, e non entra in nessuna regione.
    const raw = (cells[municipality] ?? "").trim();
    const code = raw === "0" ? UNASSIGNED : raw;
    if (code !== UNASSIGNED && !/^\d{6}$/.test(code)) throw new SnapshotShapeError(SNAPSHOT_NAME, `Codice ISTAT del comune inatteso: ${code}`);
    const count = cellNumber(cells[taxpayers], TAXPAYERS_COLUMN);
    const euros = cellNumber(cells[amount], AMOUNT_COLUMN);
    // Contribuenti e ammontare vanno insieme: uno senza l'altro non dà una media.
    const published = count !== null && euros !== null && count > 0;
    return {
      municipality: code,
      region: (cells[region] ?? "").trim().padStart(2, "0"),
      province: (cells[province] ?? "").trim(),
      postcode: postcode < 0 ? null : (cells[postcode] ?? "").trim(),
      taxpayers: published ? count : null,
      amount: published ? euros : null
    };
  });
}

// --- Gli shapefile dell'ISTAT ----------------------------------------------------------------------------

export type Ring = readonly (readonly [number, number])[];

export interface ShapeRecord {
  readonly fields: Readonly<Record<string, string>>;
  readonly rings: readonly Ring[];
}

// I record di un .dbf (dBASE III): i campi come testo, senza gli spazi di riempimento.
export function parseDbf(buffer: Buffer): readonly Readonly<Record<string, string>>[] {
  const count = buffer.readUInt32LE(4);
  const headerLength = buffer.readUInt16LE(8);
  const recordLength = buffer.readUInt16LE(10);
  const fields: { readonly name: string; readonly length: number }[] = [];
  for (let offset = 32; offset < headerLength - 1 && buffer[offset] !== 0x0d; offset += 32) {
    const raw = buffer.subarray(offset, offset + 11);
    const end = raw.indexOf(0);
    fields.push({ name: raw.toString("latin1", 0, end < 0 ? 11 : end), length: buffer.readUInt8(offset + 16) });
  }
  const records: Record<string, string>[] = [];
  for (let index = 0; index < count; index += 1) {
    let offset = headerLength + index * recordLength + 1;
    const record: Record<string, string> = {};
    for (const field of fields) {
      record[field.name] = buffer.toString("utf8", offset, offset + field.length).trim();
      offset += field.length;
    }
    records.push(record);
  }
  return records;
}

// Gli anelli di ogni poligono di un .shp (tipo 5), in metri UTM, nell'ordine dei record del .dbf.
export function parseShp(buffer: Buffer): readonly (readonly Ring[])[] {
  if (buffer.readInt32BE(0) !== 9994) throw new ScriptError("Shapefile non riconosciuto");
  const shapes: Ring[][] = [];
  let offset = 100;
  while (offset < buffer.length) {
    const length = buffer.readInt32BE(offset + 4) * 2;
    const start = offset + 8;
    const type = buffer.readInt32LE(start);
    if (type !== 5 && type !== 0) throw new ScriptError(`Tipo di geometria non gestito nello shapefile: ${type}`);
    const rings: Ring[] = [];
    if (type === 5) {
      const parts = buffer.readInt32LE(start + 36);
      const points = buffer.readInt32LE(start + 40);
      const pointsStart = start + 44 + parts * 4;
      for (let part = 0; part < parts; part += 1) {
        const from = buffer.readInt32LE(start + 44 + part * 4);
        const to = part + 1 < parts ? buffer.readInt32LE(start + 44 + (part + 1) * 4) : points;
        const ring: [number, number][] = [];
        for (let point = from; point < to; point += 1)
          ring.push([buffer.readDoubleLE(pointsStart + point * 16), buffer.readDoubleLE(pointsStart + point * 16 + 8)]);
        rings.push(ring);
      }
    }
    shapes.push(rings);
    offset = start + length;
  }
  return shapes;
}

export function readShapes(shp: Buffer, dbf: Buffer): readonly ShapeRecord[] {
  const fields = parseDbf(dbf);
  const rings = parseShp(shp);
  if (fields.length !== rings.length) throw new ScriptError(`Shapefile incoerente: ${rings.length} geometrie e ${fields.length} record`);
  return fields.map((record, index) => ({ fields: record, rings: rings[index] ?? [] }));
}

// --- I contorni ------------------------------------------------------------------------------------------

export interface Frame {
  readonly west: number;
  readonly north: number;
}

// Un anello sulla griglia: ogni vertice al multiplo di `step` più vicino, senza ripetizioni di seguito e
// senza andate e ritorno sullo stesso punto. Un anello che si riduce a meno di tre punti sparisce (uno
// scoglio più piccolo della griglia).
export function snapRing(ring: Ring, frame: Frame, step: number): readonly (readonly [number, number])[] {
  const snapped: [number, number][] = [];
  for (const [east, north] of ring) {
    const x = Math.round((east - frame.west) / UNIT / step) * step;
    const y = Math.round((frame.north - north) / UNIT / step) * step;
    const last = snapped.at(-1);
    if (last?.[0] === x && last[1] === y) continue;
    const before = snapped.at(-2);
    if (before?.[0] === x && before[1] === y) {
      snapped.pop();
      continue;
    }
    snapped.push([x, y]);
  }
  const first = snapped[0];
  const last = snapped.at(-1);
  if (first !== undefined && last !== undefined && snapped.length > 1 && first[0] === last[0] && first[1] === last[1]) snapped.pop();
  return snapped.length < 3 ? [] : snapped;
}

// L'attributo d di un <path>: ogni anello con un punto di partenza assoluto e passi relativi.
export function shapePath(rings: readonly Ring[], frame: Frame, step: number): string {
  let path = "";
  for (const ring of rings) {
    const points = snapRing(ring, frame, step);
    const first = points[0];
    if (first === undefined) continue;
    path += `M${first[0]} ${first[1]}l`;
    let previous = first;
    const steps: string[] = [];
    for (const point of points.slice(1)) {
      steps.push(`${point[0] - previous[0]} ${point[1] - previous[1]}`);
      previous = point;
    }
    path += `${steps.join(" ")}z`;
  }
  return path;
}

function bounds(rings: readonly Ring[]): { west: number; east: number; south: number; north: number } {
  let west = Infinity;
  let east = -Infinity;
  let south = Infinity;
  let north = -Infinity;
  for (const ring of rings)
    for (const [x, y] of ring) {
      west = Math.min(west, x);
      east = Math.max(east, x);
      south = Math.min(south, y);
      north = Math.max(north, y);
    }
  return { west, east, south, north };
}

// --- Lo snapshot -----------------------------------------------------------------------------------------

export interface IncomeMapFiles {
  readonly italy: IncomeMapSnapshot;
  readonly regions: readonly IncomeMapRegionSnapshot[];
}

// Le quattro soglie fra i cinque gruppi: i quintili delle medie, arrotondati ai 100 euro.
export function quintileBreaks(means: readonly number[]): readonly [number, number, number, number] {
  const sorted = [...means].sort((a, b) => a - b);
  const at = (share: number): number => Math.round((sorted[Math.floor(sorted.length * share)] ?? 0) / 100) * 100;
  return [at(0.2), at(0.4), at(0.6), at(0.8)];
}

export interface BuildInput {
  readonly municipalities: readonly PlaceRow[];
  readonly postcodes: readonly PlaceRow[];
  readonly regionShapes: readonly ShapeRecord[];
  readonly municipalityShapes: readonly ShapeRecord[];
  readonly fetchedAt?: string;
}

export function buildIncomeMap({
  municipalities: everyRow,
  postcodes,
  regionShapes,
  municipalityShapes,
  fetchedAt = new Date().toISOString()
}: BuildInput): IncomeMapFiles {
  const municipalities = everyRow.filter(row => row.municipality !== UNASSIGNED);
  const lost = everyRow.filter(row => row.municipality === UNASSIGNED);
  const all = bounds(regionShapes.flatMap(shape => shape.rings));
  const frame: Frame = { west: all.west, north: all.north };
  const shapeByCode = new Map(municipalityShapes.map(shape => [shape.fields["PRO_COM_T"] ?? "", shape]));
  const dataCodes = new Set(municipalities.map(row => row.municipality));
  const postcodesByMunicipality = new Map<string, IncomeMapPostcode[]>();
  for (const row of postcodes) {
    if (row.postcode === null || !/^\d{5}$/.test(row.postcode)) throw new SnapshotShapeError(SNAPSHOT_NAME, `CAP inatteso: ${row.postcode ?? ""}`);
    const list = postcodesByMunicipality.get(row.municipality) ?? [];
    list.push({ code: row.postcode, taxpayers: row.taxpayers, amount: row.amount });
    postcodesByMunicipality.set(row.municipality, list);
  }

  const regionFiles: IncomeMapRegionSnapshot[] = [];
  const regions: IncomeMapRegion[] = [];
  for (const shape of regionShapes) {
    const code = (shape.fields["COD_REG"] ?? "").padStart(2, "0");
    const name = shape.fields["DEN_REG"] ?? "";
    const rows = municipalities.filter(row => row.region === code);
    if (rows.length === 0 || name === "") throw new SnapshotShapeError(SNAPSHOT_NAME, `Regione ISTAT ${code} senza comuni nel CSV del MEF`);
    const places: IncomeMapMunicipality[] = rows.map(row => {
      const outline = shapeByCode.get(row.municipality);
      const list = postcodesByMunicipality.get(row.municipality);
      return {
        code: row.municipality,
        name: outline?.fields["COMUNE"] ?? row.municipality,
        province: row.province,
        taxpayers: row.taxpayers,
        amount: row.amount,
        shape: outline === undefined ? null : shapePath(outline.rings, frame, 1),
        ...(list === undefined ? {} : { postcodes: [...list].sort((a, b) => a.code.localeCompare(b.code)) })
      };
    });
    // Un comune senza contorno non ha nemmeno il nome ISTAT: lo snapshot non lo pubblica con il solo codice.
    const named = places.filter(place => place.shape !== null);
    const box = bounds(shape.rings);
    const x = Math.floor((box.west - frame.west) / UNIT);
    const y = Math.floor((frame.north - box.north) / UNIT);
    regionFiles.push({
      code,
      name,
      view: [x, y, Math.ceil((box.east - frame.west) / UNIT) - x, Math.ceil((frame.north - box.south) / UNIT) - y],
      municipalities: named.sort((a, b) => a.name.localeCompare(b.name, "it"))
    });
    const published = rows.filter(row => row.taxpayers !== null && row.amount !== null);
    regions.push({
      code,
      name,
      taxpayers: published.reduce((sum, row) => sum + (row.taxpayers ?? 0), 0),
      amount: published.reduce((sum, row) => sum + (row.amount ?? 0), 0),
      municipalities: rows.length,
      unpublished: rows.length - published.length,
      shape: shapePath(shape.rings, frame, REGION_STEP)
    });
  }

  const means = municipalities.flatMap(row => (row.taxpayers === null || row.amount === null ? [] : [row.amount / row.taxpayers]));
  const italy: IncomeMapSnapshot = {
    taxYear: TAX_YEAR,
    fetchedAt,
    source: { label: "MEF · Dipartimento delle Finanze, Redditi e principali variabili IRPEF su base comunale", url: SOURCES.municipalities },
    postcodeSource: { label: "MEF · Dipartimento delle Finanze, Redditi e principali variabili IRPEF su base subcomunale (CAP)", url: SOURCES.postcodes },
    boundaries: {
      label: "ISTAT · Confini delle unità amministrative a fini statistici, versione generalizzata",
      url: SOURCES.boundaries,
      date: `${BOUNDARY_YEAR}-01-01`
    },
    measure: "Reddito complessivo dichiarato: ammontare in euro diviso per i contribuenti che lo dichiarano (frequenza)",
    view: [Math.ceil((all.east - all.west) / UNIT), Math.ceil((all.north - all.south) / UNIT)],
    breaks: quintileBreaks(means),
    unassigned: {
      taxpayers: lost.reduce((sum, row) => sum + (row.taxpayers ?? 0), 0),
      amount: lost.reduce((sum, row) => sum + (row.amount ?? 0), 0)
    },
    unmatched: {
      withoutShape: municipalities.filter(row => !shapeByCode.has(row.municipality)).length,
      withoutData: municipalityShapes.filter(shape => !dataCodes.has(shape.fields["PRO_COM_T"] ?? "")).length
    },
    regions: regions.sort((a, b) => a.code.localeCompare(b.code))
  };
  return { italy, regions: regionFiles };
}

// Quello che deve restare vero a ogni aggiornamento: venti regioni, quasi tutti i comuni con il loro
// contorno, soglie crescenti, medie plausibili, e i CAP di un comune che non superano il comune.
export function validateIncomeMap({ italy, regions }: IncomeMapFiles): void {
  const fail = (message: string): never => {
    throw new SnapshotShapeError(SNAPSHOT_NAME, message);
  };
  officialFinanceUrl(italy.source.url);
  officialFinanceUrl(italy.postcodeSource.url);
  officialSourceUrl(italy.boundaries.url, ISTAT_HOST);
  if (italy.regions.length !== 20 || regions.length !== 20) fail(`Attese 20 regioni, trovate ${italy.regions.length}`);
  if (italy.unmatched.withoutShape > 40 || italy.unmatched.withoutData > 40)
    fail(`Troppi comuni senza corrispondenza fra MEF e ISTAT: ${italy.unmatched.withoutShape} e ${italy.unmatched.withoutData}`);
  const [a, b, c, d] = italy.breaks;
  if (!(a > 5000 && a < b && b < c && c < d && d < 60000)) fail(`Soglie non crescenti o fuori scala: ${italy.breaks.join(", ")}`);
  for (const region of italy.regions) {
    const mean = region.amount / region.taxpayers;
    if (!(mean > 8000 && mean < 60000)) fail(`Reddito medio fuori scala per ${region.name}: ${mean}`);
    if (region.shape === "") fail(`Regione senza contorno: ${region.name}`);
  }
  const total = italy.regions.reduce((sum, region) => sum + region.taxpayers, 0);
  if (!(total > 35e6 && total < 50e6)) fail(`Contribuenti totali fuori scala: ${total}`);
  for (const file of regions) {
    if (file.municipalities.length === 0) fail(`Regione senza comuni: ${file.name}`);
    for (const place of file.municipalities) {
      const known = (place.postcodes ?? []).reduce((sum, item) => sum + (item.taxpayers ?? 0), 0);
      if (place.taxpayers !== null && known > place.taxpayers) fail(`I CAP di ${place.name} superano il comune: ${known} contro ${place.taxpayers}`);
    }
  }
}

// --- Il download -----------------------------------------------------------------------------------------

function fetchArchive(url: URL | string, host: RegExp, fetchImpl: typeof fetch): Promise<Buffer> {
  return fetchOfficialBody(url, readBuffer, { host, timeoutMs: 180_000, fetchImpl });
}

function entryEnding(archive: ReturnType<typeof readZipEntries>, pattern: RegExp): Buffer {
  const name = archive.names().find(item => pattern.test(item));
  if (name === undefined) throw new ScriptError(`Voce mancante nell'archivio: ${pattern.source}`);
  return archive.bytes(name);
}

export interface SyncIncomeMapOptions {
  readonly outputDir?: string;
  readonly fetchImpl?: typeof fetch;
}

export async function syncIncomeMap({ outputDir = OUTPUT_DIR, fetchImpl = fetch }: SyncIncomeMapOptions = {}): Promise<IncomeMapFiles> {
  const [municipalZip, postcodeZip, boundaryZip] = await Promise.all([
    fetchArchive(officialFinanceUrl(SOURCES.municipalities), FINANCE_HOST, fetchImpl),
    fetchArchive(officialFinanceUrl(SOURCES.postcodes), FINANCE_HOST, fetchImpl),
    fetchArchive(officialSourceUrl(SOURCES.boundaries, ISTAT_HOST), ISTAT_HOST, fetchImpl)
  ]);
  const csv = (zip: Buffer): string => entryEnding(readZipEntries(zip), /\.csv$/i).toString("latin1");
  const boundaries = readZipEntries(boundaryZip);
  const shapes = (layer: string): readonly ShapeRecord[] =>
    readShapes(entryEnding(boundaries, new RegExp(`/${layer}[^/]*\\.shp$`)), entryEnding(boundaries, new RegExp(`/${layer}[^/]*\\.dbf$`)));
  const files = buildIncomeMap({
    municipalities: parsePlacesCsv(csv(municipalZip), TAX_YEAR),
    postcodes: parsePlacesCsv(csv(postcodeZip), TAX_YEAR),
    regionShapes: shapes("Reg"),
    municipalityShapes: shapes("Com")
  });
  validateIncomeMap(files);
  await mkdir(resolve(outputDir, dirname(regionFileName("00"))), { recursive: true });
  const outputs: readonly (readonly [string, unknown])[] = [
    [SNAPSHOT_NAME, files.italy],
    ...files.regions.map((region): readonly [string, unknown] => [regionFileName(region.code), region])
  ];
  // Prima tutti i file temporanei, poi tutti i rename: la mappa non resta mai con regioni di due letture.
  for (const [name, data] of outputs) await writeFile(resolve(outputDir, `${name}.tmp`), `${JSON.stringify(data)}\n`);
  for (const [name] of outputs) await rename(resolve(outputDir, `${name}.tmp`), resolve(outputDir, name));
  const places = files.regions.reduce((sum, region) => sum + region.municipalities.length, 0);
  console.log(`Mappa dei redditi ${TAX_YEAR}: 20 regioni, ${places.toLocaleString("it-IT")} comuni con contorno, ${files.italy.unmatched.withoutShape} senza.`);
  return files;
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(resolve(entry)).href) {
  syncIncomeMap().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}
