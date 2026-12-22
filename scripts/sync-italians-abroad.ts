// Gli italiani residenti all'estero, paese per paese, per /italiani-nel-mondo.
//
// Le fonti: i file di demo.istat.it sulla popolazione italiana residente all'estero (il bilancio di ogni
// anno, con chi parte e chi torna, e gli iscritti per regione italiana e paese), le tavole del comunicato
// ISTAT (quanti sono nati in Italia, l'età di chi parte), gli abitanti delle regioni (Eurostat) e il punto con cui Eurostat (GISCO) mette il nome di ogni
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
// Gli anni prima, definitivi: ISTAT pubblica il bilancio dal 2022.
const PAST_YEARS = [2022, 2023, 2024] as const;
const pastBalanceFile = (year: number): string => `AIRE_bilancio-it-${String(year)}`;
const demoUrl = (file: string): string => `https://demo.istat.it/data/aire/${file}.zip`;
export const BALANCE_URL = `https://demo.istat.it/data/aire/${BALANCE_FILE}.zip`;
export const REGIONS_URL = `https://demo.istat.it/data/aire/${REGIONS_FILE}.zip`;
export const BORN_URL = "https://www.istat.it/wp-content/uploads/2026/09/tavole-e-grafici_280826.xlsx";
export const PLACES_URL = "https://gisco-services.ec.europa.eu/distribution/v2/countries/geojson/CNTR_LB_2024_4326.geojson";
export const RESIDENTS_HOST = /^ec\.europa\.eu$/i;
export const RESIDENTS_URL = `https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/demo_r_d2jan?lang=EN&freq=A&unit=NR&sex=T&age=TOTAL&time=${String(YEAR)}&geoLevel=nuts2`;
const RELEASE_URL = "https://www.istat.it/comunicato-stampa/gli-italiani-residenti-allestero-anni-2025/";
// I laureati fra chi parte: ISTAT li pubblica solo dentro una figura del rapporto in PDF (figura 6, pagina 8,
// «% laureati su totale espatri», cittadini italiani da 25 a 34 anni), letta a mano il 22 dicembre 2026. Il
// 2025 è provvisorio. Quando esce il rapporto dell'anno dopo si riscrivono qui.
export const GRADUATES_URL =
  "https://www.istat.it/wp-content/uploads/2026/08/Statistica-report_Migrazioni-interne-e-internazionali-della-popolazione-residente_ANNI-2024-2025.pdf";
const GRADUATE_AGES = { from: 25, to: 34 } as const;
const LEAVER_GRADUATES = [
  { year: 2019, share: 38.7 },
  { year: 2020, share: 45.6 },
  { year: 2021, share: 45.7 },
  { year: 2022, share: 50.6 },
  { year: 2023, share: 50.9 },
  { year: 2024, share: 45.9 },
  { year: 2025, share: 45.6 }
] as const;
// I laureati fra i cittadini italiani della stessa età che vivono in Italia: Eurostat, indagine sulle forze di
// lavoro, titoli da ISCED 5 a 8.
export const RESIDENT_GRADUATES_URL = `https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/edat_lfs_9911?lang=EN&freq=A&unit=PC&sex=T&age=Y${String(GRADUATE_AGES.from)}-${String(GRADUATE_AGES.to)}&isced11=ED5-8&citizen=NAT&geo=IT&sinceTimePeriod=${String(LEAVER_GRADUATES[0].year)}`;
const BORN_SHEET = "Prospetto 5";
const AGES_SHEET = "Figura 1";
// Le regioni di ISTAT nei codici di Eurostat, che conta a parte le due province autonome.
const NUTS: Readonly<Record<string, readonly string[]>> = {
  Piemonte: ["ITC1"],
  "Valle d'Aosta/Vallée d'Aoste": ["ITC2"],
  Liguria: ["ITC3"],
  Lombardia: ["ITC4"],
  "Trentino-Alto Adige/Südtirol": ["ITH1", "ITH2"],
  Veneto: ["ITH3"],
  "Friuli-Venezia Giulia": ["ITH4"],
  "Emilia-Romagna": ["ITH5"],
  Toscana: ["ITI1"],
  Umbria: ["ITI2"],
  Marche: ["ITI3"],
  Lazio: ["ITI4"],
  Abruzzo: ["ITF1"],
  Molise: ["ITF2"],
  Campania: ["ITF3"],
  Puglia: ["ITF4"],
  Basilicata: ["ITF5"],
  Calabria: ["ITF6"],
  Sicilia: ["ITG1"],
  Sardegna: ["ITG2"]
};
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

// Quanti sono partiti a ogni età: la colonna «espatri» della figura, dove l'ultima riga è il totale. Un'età
// che ISTAT non elenca (99 anni) non ha avuto partenze: lo garantisce il controllo sul totale.
export function parseAges(sheet: SheetRows | undefined): readonly number[] {
  const header = sheet?.find(row => row.some(cell => cell?.trim() === "espatri"));
  const column = header?.findIndex(cell => cell?.trim() === "espatri") ?? -1;
  if (sheet === undefined || column < 1 || header?.[0] !== String(YEAR))
    throw new SnapshotShapeError(BORN_URL, `«${AGES_SHEET}» non è quella del ${String(YEAR)}`);
  const ages: number[] = [];
  for (const row of sheet) {
    const age = Number(row[0]);
    const people = Number(row[column]);
    if (row === header || row[0] == null || row[0] === "" || !Number.isInteger(age) || age > 110 || !Number.isInteger(people)) continue;
    while (ages.length < age) ages.push(0);
    ages[age] = people;
  }
  const total = Number(sheet.find(row => row[0] === "All")?.[column]);
  if (ages.length < 90 || ages.reduce((sum, value) => sum + value, 0) !== total)
    throw new SnapshotShapeError(BORN_URL, "le età non fanno il totale delle partenze");
  return ages;
}

// Gli abitanti di ogni regione, dalla risposta JSON-stat di Eurostat.
export function parseResidents(payload: unknown, regions: readonly string[]): readonly number[] {
  const dimension: unknown = isRecord(payload) ? payload["dimension"] : undefined;
  const geo: unknown = isRecord(dimension) ? dimension["geo"] : undefined;
  const category: unknown = isRecord(geo) ? geo["category"] : undefined;
  const index: unknown = isRecord(category) ? category["index"] : undefined;
  const values: unknown = isRecord(payload) ? payload["value"] : undefined;
  if (!isRecord(index) || !isRecord(values)) throw new SnapshotShapeError(RESIDENTS_URL, "mancano gli abitanti delle regioni");
  return regions.map(region =>
    (NUTS[region] ?? [""]).reduce((sum, code) => {
      const people: unknown = values[String(index[code])];
      if (typeof people !== "number" || people <= 0) throw new SnapshotShapeError(RESIDENTS_URL, `mancano gli abitanti: ${region}`);
      return sum + people;
    }, 0)
  );
}

// I laureati ogni 100 residenti, anno per anno, dalla risposta JSON-stat di Eurostat: una sola serie, quindi il
// posto del valore è quello dell'anno.
export function parseResidentGraduates(payload: unknown): readonly { readonly year: number; readonly share: number }[] {
  const dimension: unknown = isRecord(payload) ? payload["dimension"] : undefined;
  const time: unknown = isRecord(dimension) ? dimension["time"] : undefined;
  const category: unknown = isRecord(time) ? time["category"] : undefined;
  const index: unknown = isRecord(category) ? category["index"] : undefined;
  const values: unknown = isRecord(payload) ? payload["value"] : undefined;
  const size: unknown = isRecord(payload) ? payload["size"] : undefined;
  if (!isRecord(index) || !isRecord(values) || !Array.isArray(size) || size.slice(0, -1).some(length => length !== 1))
    throw new SnapshotShapeError(RESIDENT_GRADUATES_URL, "mancano i laureati che vivono in Italia");
  const shares = Object.entries(index)
    .flatMap(([year, place]) => {
      const share: unknown = values[String(place)];
      return typeof share === "number" ? [{ year: Number(year), share }] : [];
    })
    .sort((a, b) => a.year - b.year);
  if (shares.at(-1)?.year !== YEAR || shares.some(({ share }) => !(share > 0 && share < 100)))
    throw new SnapshotShapeError(RESIDENT_GRADUATES_URL, `i laureati che vivono in Italia non arrivano al ${String(YEAR)}`);
  return shares;
}

export interface AbroadTables {
  readonly born: { readonly italy: number; readonly abroad: number };
  readonly leaversByAge: readonly number[];
}

export function buildItaliansAbroad(
  balance: readonly Row[],
  past: readonly (readonly Row[])[],
  byRegion: readonly Row[],
  places: ReadonlyMap<string, readonly [number, number]>,
  { born, leaversByAge }: AbroadTables,
  residents: unknown,
  residentGraduates: unknown,
  retrievedAt = new Date().toISOString()
): ItaliansAbroadSnapshot {
  const names = Object.keys(byRegion[0] ?? {});
  const regions = names.slice(names.indexOf("Sesso") + 1, names.indexOf("Nord"));
  if (regions.length !== 20) throw new SnapshotShapeError(REGIONS_URL, `${String(regions.length)} regioni invece di 20`);
  const origins = new Map(byRegion.map(row => [row["Codice Paese"], row]));
  const codes = isoCodes(places);
  const leaversTo: [string, number][] = [];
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
      const arrived = count(row, "Trasferiti dall'Italia (espatri) (p)", BALANCE_URL);
      if (arrived > 0) leaversTo.push([iso, arrived]);
      return [iso, row["Continente"] === "Europa" ? 1 : 0, place[0], place[1], count(row, "Popolazione al 31 dicembre (p)", BALANCE_URL), parts];
    })
    .sort((a, b) => b[4] - a[4]);
  if (new Set(countries.map(country => country[0])).size !== byRegion.length)
    throw new SnapshotShapeError(REGIONS_URL, "i due file non hanno gli stessi paesi");
  const sum = (column: string): number => balance.reduce((total, row) => total + count(row, column, BALANCE_URL), 0);
  const start = sum("Popolazione al 1° gennaio");
  if (countries.reduce((total, country) => total + country[5].reduce((all, value) => all + value, 0), 0) !== start)
    throw new SnapshotShapeError(REGIONS_URL, "le regioni non fanno la popolazione al 1° gennaio");
  const moves = [
    ...PAST_YEARS.map((year, index) => {
      const rows = past[index] ?? [];
      const url = demoUrl(pastBalanceFile(year));
      if (rows.length === 0 || rows.some(row => row["Anno"] !== String(year))) throw new SnapshotShapeError(url, `bilancio che non è del ${String(year)}`);
      const total = (column: string): number => rows.reduce((all, row) => all + count(row, column, url), 0);
      return { year, left: total("Trasferiti dall'Italia (espatri)"), returned: total("Trasferiti in Italia (rimpatri)") };
    }),
    { year: YEAR, left: sum("Trasferiti dall'Italia (espatri) (p)"), returned: sum("Trasferiti in Italia (rimpatri) (p)") }
  ];
  if (leaversByAge.reduce((all, people) => all + people, 0) !== moves.at(-1)?.left)
    throw new SnapshotShapeError(BORN_URL, "le partenze per età non sono quelle del bilancio");
  const snapshot: ItaliansAbroadSnapshot = {
    source: {
      label: `ISTAT · Popolazione italiana residente all'estero, anno ${String(YEAR)}, dati provvisori`,
      url: RELEASE_URL,
      balanceUrl: BALANCE_URL,
      regionsUrl: REGIONS_URL,
      bornUrl: BORN_URL,
      placesUrl: PLACES_URL,
      residentsUrl: RESIDENTS_URL,
      graduatesUrl: GRADUATES_URL,
      residentGraduatesUrl: RESIDENT_GRADUATES_URL,
      retrievedAt
    },
    year: YEAR,
    total: sum("Popolazione al 31 dicembre (p)"),
    start,
    moves,
    leaversByAge,
    leaversTo: leaversTo.sort((a, b) => b[1] - a[1]),
    graduates: { ...GRADUATE_AGES, leavers: LEAVER_GRADUATES, residents: parseResidentGraduates(residentGraduates) },
    born: { year: BORN_YEAR, ...born },
    regions,
    regionResidents: parseResidents(residents, regions),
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
  const [balance, regions, tables, places, residents, graduates, ...past] = await Promise.all([
    fetchOfficialBody(BALANCE_URL, readBuffer, istat),
    fetchOfficialBody(REGIONS_URL, readBuffer, istat),
    fetchOfficialBody(BORN_URL, readBuffer, istat),
    fetchOfficialBody(PLACES_URL, readText, { host: PLACES_HOST, timeoutMs: 60_000, fetchImpl }),
    fetchOfficialBody(RESIDENTS_URL, readText, { host: RESIDENTS_HOST, timeoutMs: 60_000, fetchImpl }),
    fetchOfficialBody(RESIDENT_GRADUATES_URL, readText, { host: RESIDENTS_HOST, timeoutMs: 60_000, fetchImpl }),
    ...PAST_YEARS.map(year => fetchOfficialBody(demoUrl(pastBalanceFile(year)), readBuffer, istat))
  ]);
  const placeList: unknown = JSON.parse(places);
  const residentList: unknown = JSON.parse(residents);
  const graduateList: unknown = JSON.parse(graduates);
  const sheets = parseWorkbook(tables);
  const text = (archive: Buffer, name: string): string => new TextDecoder("windows-1252").decode(readEntry(archive, `${name}.csv`));
  const snapshot = buildItaliansAbroad(
    parseTotals(text(balance, BALANCE_FILE), BALANCE_URL),
    PAST_YEARS.map((year, index) => {
      const archive = past[index];
      if (archive === undefined) throw new SnapshotShapeError(demoUrl(pastBalanceFile(year)), "bilancio mancante");
      return parseTotals(text(archive, pastBalanceFile(year)), demoUrl(pastBalanceFile(year)));
    }),
    parseTotals(text(regions, REGIONS_FILE), REGIONS_URL),
    parsePlaces(placeList),
    { born: parseBorn(sheets.get(BORN_SHEET)), leaversByAge: parseAges(sheets.get(AGES_SHEET)) },
    residentList,
    graduateList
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
