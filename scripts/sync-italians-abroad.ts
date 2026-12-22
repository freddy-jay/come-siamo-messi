// Gli italiani residenti all'estero, paese per paese, per /italiani-nel-mondo.
//
// Le fonti: i due file di demo.istat.it sulla popolazione italiana residente all'estero (il bilancio
// dell'anno, con chi parte e chi torna, e gli iscritti per regione italiana e paese), le tavole del
// comunicato ISTAT (quanti sono nati in Italia) e il punto con cui Eurostat (GISCO) mette il nome di ogni
// paese sulla carta, con cui scripts/build-world-shapes.ts disegna
// anche le isole troppo piccole per i confini.
//
//   node scripts/sync-italians-abroad.ts

import { mkdir, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { type AbroadCountry, isItaliansAbroadSnapshot, type ItaliansAbroadSnapshot } from "../src/site/types.ts";
import { SnapshotShapeError } from "./errors.ts";
import { isRecord } from "./guards.ts";
import { fetchOfficialBody, readBuffer, readText } from "./official-fetch.ts";
import { readEntry } from "./sync-income-map.ts";
import { parseWorkbook, type SheetRows } from "./sync-wealth.ts";

export const ISTAT_HOST = /^(www|demo)\.istat\.it$/i;
export const PLACES_HOST = /^gisco-services\.ec\.europa\.eu$/i;
// L'anno del bilancio, provvisorio, e quello delle tavole sul luogo di nascita, definitivo.
const YEAR = 2025;
const BORN_YEAR = 2024;
const BALANCE_FILE = `AIRE_bilancio-it-${String(YEAR)}-provvisorio`;
const REGIONS_FILE = `AIRE_regione-it-${String(YEAR)}`;
export const BALANCE_URL = `https://demo.istat.it/data/aire/${BALANCE_FILE}.zip`;
export const REGIONS_URL = `https://demo.istat.it/data/aire/${REGIONS_FILE}.zip`;
export const BORN_URL = "https://www.istat.it/wp-content/uploads/2026/09/tavole-e-grafici_280826.xlsx";
export const PLACES_URL = "https://gisco-services.ec.europa.eu/distribution/v2/countries/geojson/CNTR_LB_2024_4326.geojson";
const RELEASE_URL = "https://www.istat.it/comunicato-stampa/gli-italiani-residenti-allestero-anni-2025/";
const BORN_SHEET = "Prospetto 5";
const DEFAULT_OUTPUT = resolve(dirname(fileURLToPath(import.meta.url)), "../public/data/italians-abroad.json");

// I paesi che ISTAT chiama in un modo diverso dall'elenco internazionale dei nomi (Intl.DisplayNames).
const ISO_BY_ISTAT: Readonly<Record<string, string>> = {
  "257": "CZ",
  "245": "RU",
  "252": "BA",
  "254": "MD",
  "272": "XK",
  "246": "VA",
  "438": "MU",
  "418": "CG",
  "463": "CD",
  "324": "PS",
  "356": "KZ",
  "309": "BN",
  "338": "TL",
  "363": "TW",
  "536": "US",
  "532": "LC",
  "713": "FM"
};
// Dove GISCO non mette un punto: il Kosovo e Taiwan, con le coordinate delle capitali.
const PLACES_BY_HAND: Readonly<Record<string, readonly [number, number]>> = { XK: [21.2, 42.7], TW: [121.5, 25] };

const plain = (name: string): string =>
  name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[^a-z]/g, "");

// Dal nome italiano al codice, per i soli paesi che hanno un punto sulla carta: Intl conosce anche codici
// ritirati (DD, SU) con il nome di un paese di oggi.
function isoCodes(places: ReadonlyMap<string, unknown>): ReadonlyMap<string, string> {
  const names = new Intl.DisplayNames(["it"], { type: "region" });
  return new Map([...places.keys()].filter(code => /^[A-Z]{2}$/.test(code)).map(code => [plain(names.of(code) ?? code), code]));
}

type Row = Readonly<Record<string, string>>;

// Le righe «Totale» (maschi e femmine insieme) di un file di demo.istat.it, per nome di colonna.
export function parseTotals(csv: string, url: string): readonly Row[] {
  const [header = "", ...lines] = csv.trim().split(/\r?\n/);
  const names = header.split(";");
  if (!names.includes("Codice Paese") || !names.includes("Codice sesso")) throw new SnapshotShapeError(url, "colonne inattese");
  return lines
    .map((line): Row => {
      const cells = line.split(";");
      if (cells.length !== names.length) throw new SnapshotShapeError(url, `riga di ${String(cells.length)} colonne: ${line.slice(0, 80)}`);
      return Object.fromEntries(names.map((name, index) => [name, cells[index] ?? ""]));
    })
    .filter(row => row["Codice sesso"] === "9");
}

function count(row: Row, column: string, url: string): number {
  const text = row[column];
  const value = Number(text);
  if (text === undefined || text === "" || !Number.isInteger(value) || value < 0)
    throw new SnapshotShapeError(url, `«${column}» non leggibile per ${row["Paese"] ?? "?"}`);
  return value;
}

export function parsePlaces(payload: unknown): ReadonlyMap<string, readonly [number, number]> {
  const places = new Map(Object.entries(PLACES_BY_HAND));
  const features: unknown = isRecord(payload) ? payload["features"] : undefined;
  if (!Array.isArray(features)) throw new SnapshotShapeError(PLACES_URL, "manca l'elenco dei paesi");
  for (const feature of features) {
    const properties: unknown = isRecord(feature) ? feature["properties"] : undefined;
    const geometry: unknown = isRecord(feature) ? feature["geometry"] : undefined;
    const id: unknown = isRecord(properties) ? properties["CNTR_ID"] : undefined;
    const at: unknown = isRecord(geometry) ? geometry["coordinates"] : undefined;
    if (typeof id !== "string" || !Array.isArray(at)) continue;
    const longitude: unknown = at[0];
    const latitude: unknown = at[1];
    if (typeof longitude !== "number" || typeof latitude !== "number") continue;
    // Eurostat scrive EL e UK.
    places.set(id === "EL" ? "GR" : id === "UK" ? "GB" : id, [Math.round(longitude * 10) / 10, Math.round(latitude * 10) / 10]);
  }
  return places;
}

// Quanti sono nati in Italia e quanti all'estero: la riga «Totale» del prospetto, colonne «Totale».
export function parseBorn(sheet: SheetRows | undefined): { readonly italy: number; readonly abroad: number } {
  const title = sheet?.flatMap(row => row).find(cell => cell?.includes("LUOGO DI NASCITA"));
  if (title?.includes(`31.12.${String(BORN_YEAR)}`) !== true) throw new SnapshotShapeError(BORN_URL, `«${BORN_SHEET}» non è quello del ${String(BORN_YEAR)}`);
  const cells = sheet?.find(row => row.some(cell => cell?.trim().toLowerCase() === "totale") && row.filter(cell => Number(cell) > 0).length === 9);
  const values = cells?.map(Number).filter(value => value > 0) ?? [];
  const [, , italy, , , abroad, , , total] = values;
  if (italy === undefined || abroad === undefined || italy + abroad !== total)
    throw new SnapshotShapeError(BORN_URL, "i nati in Italia e all'estero non fanno il totale");
  return { italy, abroad };
}

export function buildItaliansAbroad(
  balance: readonly Row[],
  byRegion: readonly Row[],
  places: ReadonlyMap<string, readonly [number, number]>,
  born: { readonly italy: number; readonly abroad: number },
  retrievedAt = new Date().toISOString()
): ItaliansAbroadSnapshot {
  const names = Object.keys(byRegion[0] ?? {});
  const regions = names.slice(names.indexOf("Sesso") + 1, names.indexOf("Nord"));
  if (regions.length !== 20) throw new SnapshotShapeError(REGIONS_URL, `${String(regions.length)} regioni invece di 20`);
  const origins = new Map(byRegion.map(row => [row["Codice Paese"], row]));
  const codes = isoCodes(places);
  const countries = balance
    .map((row): AbroadCountry => {
      const name = row["Paese"] ?? "";
      const code = row["Codice Paese"] ?? "";
      const iso = ISO_BY_ISTAT[code] ?? codes.get(plain(name));
      const place = iso === undefined ? undefined : places.get(iso);
      const origin = origins.get(code);
      if (iso === undefined || place === undefined || origin === undefined)
        throw new SnapshotShapeError(BALANCE_URL, `paese senza codice, posto o regioni: ${name}`);
      const parts = regions.map(region => count(origin, region, REGIONS_URL));
      if (parts.reduce((sum, value) => sum + value, 0) !== count(origin, "Italia", REGIONS_URL))
        throw new SnapshotShapeError(REGIONS_URL, `le regioni non fanno il totale in ${name}`);
      return [iso, row["Continente"] === "Europa" ? 1 : 0, place[0], place[1], count(row, "Popolazione al 31 dicembre (p)", BALANCE_URL), parts];
    })
    .sort((a, b) => b[4] - a[4]);
  if (new Set(countries.map(country => country[0])).size !== byRegion.length)
    throw new SnapshotShapeError(REGIONS_URL, "i due file non hanno gli stessi paesi");
  const sum = (column: string): number => balance.reduce((total, row) => total + count(row, column, BALANCE_URL), 0);
  const start = sum("Popolazione al 1° gennaio");
  if (countries.reduce((total, country) => total + country[5].reduce((all, value) => all + value, 0), 0) !== start)
    throw new SnapshotShapeError(REGIONS_URL, "le regioni non fanno la popolazione al 1° gennaio");
  const snapshot: ItaliansAbroadSnapshot = {
    source: {
      label: `ISTAT · Popolazione italiana residente all'estero, anno ${String(YEAR)}, dati provvisori`,
      url: RELEASE_URL,
      balanceUrl: BALANCE_URL,
      regionsUrl: REGIONS_URL,
      bornUrl: BORN_URL,
      placesUrl: PLACES_URL,
      retrievedAt
    },
    year: YEAR,
    total: sum("Popolazione al 31 dicembre (p)"),
    start,
    left: sum("Trasferiti dall'Italia (espatri) (p)"),
    returned: sum("Trasferiti in Italia (rimpatri) (p)"),
    born: { year: BORN_YEAR, ...born },
    regions,
    countries
  };
  if (!isItaliansAbroadSnapshot(snapshot)) throw new SnapshotShapeError(DEFAULT_OUTPUT, "italiani all'estero fuori forma");
  return snapshot;
}

export interface SyncItaliansAbroadOptions {
  readonly output?: string;
  readonly fetchImpl?: typeof fetch;
}

export async function syncItaliansAbroad({ output = DEFAULT_OUTPUT, fetchImpl = fetch }: SyncItaliansAbroadOptions = {}): Promise<ItaliansAbroadSnapshot> {
  const istat = { host: ISTAT_HOST, timeoutMs: 60_000, fetchImpl };
  const [balance, regions, tables, places] = await Promise.all([
    fetchOfficialBody(BALANCE_URL, readBuffer, istat),
    fetchOfficialBody(REGIONS_URL, readBuffer, istat),
    fetchOfficialBody(BORN_URL, readBuffer, istat),
    fetchOfficialBody(PLACES_URL, readText, { host: PLACES_HOST, timeoutMs: 60_000, fetchImpl })
  ]);
  const placeList: unknown = JSON.parse(places);
  const text = (archive: Buffer, name: string): string => new TextDecoder("windows-1252").decode(readEntry(archive, `${name}.csv`));
  const snapshot = buildItaliansAbroad(
    parseTotals(text(balance, BALANCE_FILE), BALANCE_URL),
    parseTotals(text(regions, REGIONS_FILE), REGIONS_URL),
    parsePlaces(placeList),
    parseBorn(parseWorkbook(tables).get(BORN_SHEET))
  );
  await mkdir(dirname(output), { recursive: true });
  const temporary = `${output}.tmp`;
  await writeFile(temporary, `${JSON.stringify(snapshot)}\n`);
  await rename(temporary, output);
  console.log(`Italiani all'estero scritti in ${output}: ${String(snapshot.total)} in ${String(snapshot.countries.length)} paesi.`);
  return snapshot;
}

const entryPath = process.argv[1];
if (entryPath !== undefined && entryPath !== "" && import.meta.url === pathToFileURL(resolve(entryPath)).href) {
  syncItaliansAbroad().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}
