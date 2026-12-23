// I pagamenti dei comuni italiani da SIOPE (Sistema informativo sulle operazioni degli enti pubblici,
// MEF-RGS e Banca d'Italia), con i residenti ISTAT e, per la serie nazionale, Eurostat. Fonte esterna
// dichiarata della pagina /comuni.
//
// SIOPE pubblica in https://www.siope.it/documenti/siope2/open/last/ un archivio ZIP per anno con tutti i
// pagamenti di tutti gli enti (SIOPE_USCITE.<anno>.zip: un CSV senza intestazione, codice ente, anno,
// mese, codice gestionale, importo in centesimi, mese per mese) e le anagrafiche (SIOPE_ANAGRAFICHE.zip:
// enti, codici gestionali, regioni e province). Qui contano gli enti di tipo COMUNE.
//
// Che cosa resta nei file scritti, e che cosa no:
// - public/data/comuni.json: l'Italia. I pagamenti dei titoli 1 (spese correnti) e 2 (spese in conto
//   capitale) dell'ultimo anno completo, divisi per macroaggregato;
//   gli altri titoli a parte; la serie dei titoli 1 e 2 dal 2017 con i residenti al 1° gennaio
//   (Eurostat demo_pjan, che pubblica i dati ISTAT); la mediana dei comuni per residente; le voci del
//   comune d'esempio (Roma).
// - public/data/comuni-elenco.json: ogni comune con pagamenti nell'anno, con codice ISTAT, nome, sigla
//   della provincia, regione, residenti al 1° gennaio (ISTAT, POSAS) ed euro pagati.
// - public/data/comuni-voci-<regione>.json: per ogni comune della regione le dodici voci SIOPE più alte e
//   la somma delle altre, con i nomi ufficiali dei codici, gli incassi dell'anno per fonte,
//   i comuni confinanti e il punto sulla mappa (confini di Eurostat GISCO, con le fusioni dette da ISTAT).
//
// Gli incassi vengono da SIOPE_ENTRATE.<anno>.zip, stesso formato: solo i titoli 1 (tributi), 2
// (trasferimenti correnti), 3 (extratributarie), 4 (conto capitale) e 6 (prestiti), divisi per chi paga il
// comune (incomeSource). Anticipazioni di cassa, partite di giro e titoli finanziari (5) restano fuori.
//
// Gli importi restano come pubblicati, in euro con i centesimi. Le quote, gli euro per residente, la
// mediana e le rivalutazioni li calcola la pagina e li dichiara come calcoli del portale.
//
// Un anno conta solo se è chiuso: il suo file deve essere stato aggiornato dopo il 31 marzo dell'anno
// dopo (gli enti registrano ancora pagamenti dell'anno nei primi mesi del successivo). Il file più
// recente, se è ancora aperto, si nomina nello snapshot (partialYear) e non si legge.
//
// I codici dei comuni: SIOPE scrive provincia e comune con i codici in vigore oggi (in Sardegna quelli
// del 2026), ISTAT pubblica i residenti al 1° gennaio con i codici di quella data. Il collegamento passa
// dal codice quando il nome coincide, altrimenti dal nome dentro la stessa regione. Un comune con
// pagamenti che non si collega ferma la sincronizzazione.
//
// I confini di Eurostat hanno i comuni della fine del 2023: SITUAS, l'API di ISTAT, dice in quale comune del 1° gennaio
// dell'anno è finito ognuno, e i comuni che si sono fusi diventano una forma sola.

import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { createInterface } from "node:readline";
import { Readable } from "node:stream";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createInflateRaw, inflateRawSync } from "node:zlib";
import { INCOME_SOURCES, SIZE_LIMITS, sizeIndex, topSource, transferBand, type IncomeSource } from "../src/site/comuni-size.ts";
import { must } from "../src/site/errors.ts";
import {
  isComuniTransfersSnapshot,
  isPopulationGridSnapshot,
  type ComuneRow,
  type ComuniExcludedTitle,
  type ComuniGroup,
  type ComuniItemRow,
  type ComuniItems,
  type ComuniItemsSnapshot,
  type ComuniListSnapshot,
  type ComuniSize,
  type ComuniSnapshot,
  type ComuniTransfersSnapshot,
  type TransferBand,
  type ComuniSourceFile,
  type ComuniYear,
  type PopulationGridSnapshot
} from "../src/site/types.ts";
import { borderingShapes, shapeCentre, type Point, type Ring } from "./comune-borders.ts";
import { ScriptError, SnapshotShapeError, SourceHttpError } from "./errors.ts";
import { isRecord, isUnknownArray } from "./guards.ts";
import { fetchOfficialBody, type BodyReader } from "./official-fetch.ts";
import { decodeDataset, officialEurostatUrl, type EurostatSpec } from "./sync-europe.ts";
import type { ComuneBorder } from "./sync-income-map.ts";
import { parseDelimited } from "./sync-state-account.ts";

const DATA_DIRECTORY = fileURLToPath(new URL("../public/data/", import.meta.url));
const SNAPSHOT_PATH = "public/data/comuni.json";

export const SIOPE_HOST = /^www\.siope\.it$/i;
export const ISTAT_HOST = /^(demo|situas-servizi)\.istat\.it$/i;
export const SIOPE_BASE = "https://www.siope.it/documenti/siope2/open/last/";
export const GISCO_HOST = /^gisco-services\.ec\.europa\.eu$/i;
// SITUAS, l'API di ISTAT sul territorio: i comuni in vigore a una data (61) e il comune in cui ognuno è finito fra
// due date (99).
const SITUAS = "https://situas-servizi.istat.it/publish/reportspooljson";
export const registryUrl = (year: number): string => `${SITUAS}?pfun=61&pdata=01/01/${year}`;
export const changesUrl = (from: string, year: number): string => `${SITUAS}?pfun=99&pdatada=${from}&pdataa=01/01/${year}`;
// I confini dei comuni di tutta l'Unione (LAU) di Eurostat GISCO: l'edizione più recente, il 2024, ha i comuni
// italiani in vigore alla fine del 2023.
const LAU_YEAR = 2024;
const LAU_DATE = `31/12/${LAU_YEAR - 1}`;
export const LAU_URL = `https://gisco-services.ec.europa.eu/distribution/v2/lau/geojson/LAU_RG_01M_${LAU_YEAR}_3035.geojson`;
export const residentsUrl = (year: number): string => `https://demo.istat.it/data/posas/POSAS_${year}_it_Comuni.zip`;
export const paymentsUrl = (year: number): string => `${SIOPE_BASE}SIOPE_USCITE.${year}.zip`;
export const receiptsUrl = (year: number): string => `${SIOPE_BASE}SIOPE_ENTRATE.${year}.zip`;
export const REGISTRY_FILE_URL = `${SIOPE_BASE}SIOPE_ANAGRAFICHE.zip`;

// Il primo anno con i codici gestionali armonizzati per tutti gli enti (piano dei conti integrato).
export const FIRST_YEAR = 2017;

// Il comune dello scontrino quando chi legge non ne ha scelto uno: Roma, il comune con più residenti.
export const EXAMPLE_COMUNE = "058091";

// Quanto spazio lascia la lente attorno ai centri dei comuni, in per cento della larghezza della mappa.
const LENS_MARGIN = 2;

// Quante voci per comune nei file delle regioni; le altre si sommano in una riga.
export const ITEMS_PER_COMUNE = 12;

// Quanti macroaggregati hanno un nome nelle monete della prima domanda; gli altri si sommano.
export const NAMED_GROUPS = 4;

// La popolazione al 1° gennaio per regione NUTS 2 (e per l'Italia, IT): l'Italia per gli euro per
// residente, le regioni per togliere dalla serie quelle che un anno non ha nel file.
export const NATIONAL_POPULATION_SPEC = {
  id: "populationRegions",
  code: "demo_r_d2jan",
  filters: { freq: "A", unit: "NR", age: "TOTAL", sex: "T" }
} as const satisfies EurostatSpec;
// Le regioni ISTAT (codice a due cifre) e le loro regioni NUTS 2: il Trentino-Alto Adige sono due
// province autonome, ITH1 e ITH2.
export const REGION_NUTS: Readonly<Record<string, readonly string[]>> = {
  "01": ["ITC1"],
  "02": ["ITC2"],
  "03": ["ITC4"],
  "04": ["ITH1", "ITH2"],
  "05": ["ITH3"],
  "06": ["ITH4"],
  "07": ["ITC3"],
  "08": ["ITH5"],
  "09": ["ITI1"],
  "10": ["ITI2"],
  "11": ["ITI3"],
  "12": ["ITI4"],
  "13": ["ITF1"],
  "14": ["ITF2"],
  "15": ["ITF3"],
  "16": ["ITF4"],
  "17": ["ITF5"],
  "18": ["ITF6"],
  "19": ["ITG1"],
  "20": ["ITG2"]
};
const EUROSTAT_API = "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/";

// I nomi dei titoli e dei macroaggregati dal piano dei conti finanziario (allegato 6 del decreto
// legislativo 118/2011): le anagrafiche SIOPE pubblicano solo il quinto livello.
export const TITLE_NAMES: Readonly<Record<string, string>> = {
  "0": "Pagamenti da regolarizzare",
  "1": "Spese correnti",
  "2": "Spese in conto capitale",
  "3": "Spese per incremento attività finanziarie",
  "4": "Rimborso prestiti",
  "5": "Chiusura anticipazioni ricevute da istituto tesoriere/cassiere",
  "7": "Uscite per conto terzi e partite di giro"
};

export const GROUP_NAMES: Readonly<Record<string, string>> = {
  "1.01": "Redditi da lavoro dipendente",
  "1.02": "Imposte e tasse a carico dell'ente",
  "1.03": "Acquisto di beni e servizi",
  "1.04": "Trasferimenti correnti",
  "1.05": "Trasferimenti di tributi",
  "1.06": "Fondi perequativi",
  "1.07": "Interessi passivi",
  "1.08": "Altre spese per redditi da capitale",
  "1.09": "Rimborsi e poste correttive delle entrate",
  "1.10": "Altre spese correnti",
  "2.01": "Tributi in conto capitale a carico dell'ente",
  "2.02": "Investimenti fissi lordi e acquisto di terreni",
  "2.03": "Contributi agli investimenti",
  "2.04": "Altri trasferimenti in conto capitale",
  "2.05": "Altre spese in conto capitale"
};

export const OTHER_GROUP = "altro";
export const OTHER_GROUP_NAME = "Altre voci dei titoli 1 e 2";

const LICENSE = { name: "CC BY 4.0", url: "https://creativecommons.org/licenses/by/4.0/deed.it" } as const;

// Un codice gestionale armonizzato: titolo, macroaggregato e tre livelli (1.03.02.15.004).
const HARMONIZED_CODE = /^\d\.\d\d\.\d\d\.\d\d\.\d\d\d$/;

// --- ZIP ----------------------------------------------------------------------------------------------

export interface ZipEntry {
  readonly name: string;
  readonly method: number;
  readonly data: Buffer;
}

// Le voci di un archivio ZIP dalla central directory in coda: nome, metodo e byte compressi. Niente
// ZIP64: i file di SIOPE e ISTAT stanno sotto i 4 GB.
export function zipEntries(buffer: Buffer): readonly ZipEntry[] {
  let eocd = -1;
  for (let index = buffer.length - 22; index >= Math.max(0, buffer.length - 65_557); index -= 1) {
    if (buffer.readUInt32LE(index) === 0x06054b50) {
      eocd = index;
      break;
    }
  }
  if (eocd === -1) throw new ScriptError("Archivio ZIP non riconosciuto: manca la end of central directory");
  const count = buffer.readUInt16LE(eocd + 10);
  let offset = buffer.readUInt32LE(eocd + 16);
  const entries: ZipEntry[] = [];
  for (let index = 0; index < count; index += 1) {
    if (buffer.readUInt32LE(offset) !== 0x02014b50) throw new ScriptError("Voce della central directory non riconosciuta");
    const method = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const localOffset = buffer.readUInt32LE(offset + 42);
    const name = buffer.toString("utf8", offset + 46, offset + 46 + nameLength);
    if (buffer.readUInt32LE(localOffset) !== 0x04034b50) throw new ScriptError(`Intestazione locale non valida per ${name}`);
    const start = localOffset + 30 + buffer.readUInt16LE(localOffset + 26) + buffer.readUInt16LE(localOffset + 28);
    if (method !== 0 && method !== 8) throw new ScriptError(`Metodo di compressione non gestito (${method}) per ${name}`);
    entries.push({ name, method, data: buffer.subarray(start, start + compressedSize) });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

// La voce il cui nome comincia con prefix (i nomi portano la data: ANAG_ENTI_SIOPE.D261219.H1033.csv).
export function zipEntry(entries: readonly ZipEntry[], prefix: string): ZipEntry {
  const found = entries.filter(entry => entry.name.startsWith(prefix));
  if (found.length !== 1) throw new ScriptError(`Nell'archivio serve una sola voce ${prefix}, trovate ${found.length}`);
  return must(found[0], prefix);
}

// Una voce intera come testo. encoding "latin1" per i file SIOPE.
export function zipText(entry: ZipEntry, encoding: "utf8" | "latin1"): string {
  return (entry.method === 0 ? entry.data : inflateRawSync(entry.data)).toString(encoding);
}

// Una voce riga per riga, senza tenerla tutta in memoria: i CSV dei pagamenti superano i 400 MB.
export async function forEachZipLine(entry: ZipEntry, onLine: (line: string) => void): Promise<void> {
  const raw = Readable.from([entry.data]);
  const stream = entry.method === 0 ? raw : raw.pipe(createInflateRaw());
  stream.setEncoding("latin1");
  for await (const line of createInterface({ input: stream, crlfDelay: Infinity })) if (line !== "") onLine(line);
}

// --- Anagrafiche ---------------------------------------------------------------------------------------

// Un CSV SIOPE: campi tra virgolette, separati da virgole, senza intestazione.
export function parseSiopeCsv(text: string): string[][] {
  return parseDelimited(text, ",");
}

export interface SiopeEnte {
  readonly code: string;
  readonly name: string;
  // Codici di provincia e comune, tre cifre ciascuno.
  readonly province: string;
  readonly comune: string;
  readonly active: boolean;
}

// Gli enti di tipo COMUNE, attivi e cessati: codice, nome, provincia, comune.
export function parseEnti(text: string): readonly SiopeEnte[] {
  return parseSiopeCsv(text).flatMap(row => {
    if (row.length < 9 || must(row[8], "tipo dell'ente").toUpperCase() !== "COMUNE") return [];
    return [
      {
        code: must(row[0], "codice ente"),
        name: must(row[4], "nome dell'ente"),
        province: must(row[6], "provincia dell'ente"),
        comune: must(row[5], "comune dell'ente"),
        active: must(row[2], "fine validità") >= "9999"
      }
    ];
  });
}

// Il codice di regione ISTAT di ogni codice di provincia SIOPE.
export function parseRegionsByProvince(text: string): ReadonlyMap<string, string> {
  return new Map(parseSiopeCsv(text).map(row => [must(row[3], "codice provincia"), must(row[1], "codice regione")]));
}

// I nomi ufficiali dei codici gestionali dei comuni (comparto PRO), con il periodo di validità.
export function parseCodeNames(text: string, year: number): ReadonlyMap<string, string> {
  const names = new Map<string, string>();
  for (const row of parseSiopeCsv(text)) {
    if (row[1] !== "PRO") continue;
    const [code, , name, from, to] = row;
    if (code === undefined || name === undefined || from === undefined || to === undefined) continue;
    if (from.slice(0, 4) <= String(year) && to.slice(0, 4) >= String(year)) names.set(code, name.replace(/\s+/g, " ").trim());
  }
  return names;
}

export interface RegistryComune {
  readonly istat: string;
  readonly name: string;
  readonly italianName: string;
  readonly province: string;
  readonly region: string;
  readonly regionName: string;
}

function situasRows(body: unknown): readonly Readonly<Record<string, unknown>>[] {
  const rows = isRecord(body) ? body["resultset"] : null;
  if (!isUnknownArray(rows) || rows.length < 7000 || !rows.every(isRecord)) throw new SnapshotShapeError(SNAPSHOT_PATH, "SITUAS non dà le righe dei comuni");
  return rows;
}

function situasText(row: Readonly<Record<string, unknown>>, field: string): string {
  const value = row[field];
  if (typeof value !== "string" || value === "") throw new SnapshotShapeError(SNAPSHOT_PATH, `SITUAS: manca ${field}`);
  return value;
}

// I comuni ISTAT in vigore a una data: codice, nome (italiano e straniero), nome italiano, sigla, regione.
export function parseRegistry(body: unknown): readonly RegistryComune[] {
  return situasRows(body).map(row => ({
    istat: situasText(row, "PRO_COM_T"),
    name: situasText(row, "COMUNE"),
    italianName: situasText(row, "COMUNE_IT"),
    province: situasText(row, "SIGLA_AUTOMOBILISTICA"),
    region: situasText(row, "COD_REG"),
    regionName: situasText(row, "DEN_REG")
  }));
}

// Il comune di arrivo per ogni comune di una data passata: le fusioni ne portano più di uno nello stesso codice. Un
// comune diviso in due non ha una risposta sola, e ferma tutto.
export function parseChanges(body: unknown): ReadonlyMap<string, string> {
  const changes = new Map<string, string>();
  for (const row of situasRows(body)) {
    const [from, to] = [situasText(row, "PRO_COM_T_DT_IN"), situasText(row, "PRO_COM_T_DT_FI")];
    if ((changes.get(from) ?? to) !== to)
      throw new SnapshotShapeError(SNAPSHOT_PATH, `Il comune ${from} è finito in più di un comune: servono confini più recenti`);
    changes.set(from, to);
  }
  return changes;
}

const isPoint = (value: unknown): value is Point => isUnknownArray(value) && value.length >= 2 && value.every(part => typeof part === "number");
const isRing = (value: unknown): value is Ring => isUnknownArray(value) && value.length > 3 && value.every(isPoint);

// I confini dei comuni italiani dal GeoJSON dei comuni europei (metri EPSG:3035), con i codici di arrivo: i comuni che
// si sono fusi diventano una forma sola.
export function parseLauBorders(body: unknown, changes: ReadonlyMap<string, string>): readonly ComuneBorder[] {
  const features = isRecord(body) ? body["features"] : null;
  if (!isUnknownArray(features)) throw new SnapshotShapeError(LAU_URL, "mancano i comuni");
  const shapes = new Map<string, { readonly name: string; readonly rings: Ring[] }>();
  for (const feature of features) {
    const [properties, geometry] = isRecord(feature) ? [feature["properties"], feature["geometry"]] : [null, null];
    if (!isRecord(properties) || properties["CNTR_CODE"] !== "IT") continue;
    const [id, name] = [properties["GISCO_ID"], properties["LAU_NAME"]];
    if (typeof id !== "string" || typeof name !== "string" || !isRecord(geometry)) throw new SnapshotShapeError(LAU_URL, "comune non leggibile");
    const code = changes.get(id.replace(/^IT_/, ""));
    if (code === undefined) throw new SnapshotShapeError(LAU_URL, `${id} non è fra i comuni di ISTAT al ${LAU_DATE}`);
    const coordinates = geometry["coordinates"];
    const rings = isUnknownArray(coordinates) ? (geometry["type"] === "MultiPolygon" ? coordinates.flat() : coordinates) : [];
    if (rings.length === 0 || !rings.every(isRing)) throw new SnapshotShapeError(LAU_URL, `confini di ${id} non leggibili`);
    const shape = shapes.get(code) ?? { name, rings: [] };
    shape.rings.push(...rings);
    shapes.set(code, shape);
  }
  return [...shapes].map(([code, shape]) => ({ code, ...shape }));
}

// I residenti al 1° gennaio per codice ISTAT (POSAS: una riga per età, 999 è il totale, l'ultima
// colonna il totale dei due sessi).
export function parseResidents(text: string): ReadonlyMap<string, number> {
  const residents = new Map<string, number>();
  for (const line of text.split(/\r?\n/).slice(2)) {
    const cells = line.split(";").map(cell => cell.replace(/^"|"$/g, ""));
    if (cells[2] !== "999") continue;
    const total = Number(cells.at(-1));
    if (!Number.isInteger(total) || total < 0) throw new SnapshotShapeError(SNAPSHOT_PATH, `Residenti non validi per ${cells[0] ?? "?"}`);
    residents.set(must(cells[0], "codice comune"), total);
  }
  if (residents.size < 7000) throw new SnapshotShapeError(SNAPSHOT_PATH, `Residenti ISTAT per ${residents.size} comuni soltanto`);
  return residents;
}

// Il nome per il confronto: senza accenti, maiuscolo, senza «Comune di» e senza tutto quello che non è
// una lettera («Reggio nell'Emilia» e «REGGIO NELL EMILIA» coincidono).
export function comparableName(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/^COMUNE (DI |DELLA |DEL |DE )?/, "")
    .replace(/ CAPITALE$/, "")
    .replace(/[^A-Z]/g, "");
}

// Un confronto più largo, solo per il controllo degli enti collegati per codice: le consonanti del nome,
// con la J letta come I («Pojana» e «Poiana», «Cassano all'Ionio» e «Cassano allo Ionio»).
export function looseName(value: string): string {
  return comparableName(value)
    .replace(/J/g, "I")
    .replace(/[AEIOU]/g, "");
}

// Il codice ISTAT di ogni ente SIOPE di tipo COMUNE che si collega all'elenco; gli altri restano fuori,
// e chi chiama controlla che nessuno di loro abbia pagamenti.
export function matchEnti(
  enti: readonly SiopeEnte[],
  registry: readonly RegistryComune[],
  regionByProvince: ReadonlyMap<string, string>
): ReadonlyMap<string, string> {
  const byCode = new Map(registry.map(comune => [comune.istat, comune]));
  const byName = new Map<string, string[]>();
  for (const comune of registry) {
    for (const name of new Set([comune.name, comune.italianName, ...comune.name.split("/")])) {
      const key = `${comune.region}|${comparableName(name)}`;
      byName.set(key, [...(byName.get(key) ?? []), comune.istat]);
    }
  }
  const matched = new Map<string, string>();
  for (const ente of enti) {
    const code = `${ente.province}${ente.comune}`;
    const sameCode = byCode.get(code);
    if (sameCode !== undefined && comparableName(sameCode.italianName) === comparableName(ente.name)) {
      matched.set(ente.code, code);
      continue;
    }
    const candidates = byName.get(`${regionByProvince.get(ente.province) ?? ""}|${comparableName(ente.name)}`) ?? [];
    const only = candidates.length === 1 ? candidates[0] : undefined;
    if (only !== undefined) matched.set(ente.code, only);
    else if (sameCode !== undefined) matched.set(ente.code, code);
  }
  return matched;
}

// --- Pagamenti -----------------------------------------------------------------------------------------

// Quello che serve di un anno: i centesimi pagati dai comuni per titolo e macroaggregato, e per
// l'ultimo anno anche comune per comune, voce per voce.
export interface YearPayments {
  readonly year: number;
  // Titoli 1 e 2 di tutti i comuni, in centesimi.
  core: number;
  readonly byTitle: Map<string, number>;
  readonly byGroup: Map<string, number>;
  // Per ente SIOPE e codice gestionale, titoli 1 e 2 (solo se richiesto).
  readonly byEnte: Map<string, Map<string, number>> | null;
  // I centesimi dei titoli 1 e 2 per ente: dicono se in un anno manca una regione intera, e quanto
  // pagano i comuni di una regione che la serie lascia fuori.
  readonly coreByEnte: Map<string, number>;
}

export function emptyYear(year: number, detail: boolean): YearPayments {
  return {
    year,
    core: 0,
    byTitle: new Map(),
    byGroup: new Map(),
    byEnte: detail ? new Map() : null,
    coreByEnte: new Map()
  };
}

const add = (map: Map<string, number>, key: string, value: number): void => {
  map.set(key, (map.get(key) ?? 0) + value);
};

// Una riga del CSV dei pagamenti ("ente","anno","mese","codice","centesimi"): si conta solo se l'ente è
// un comune. Un codice non armonizzato di un comune è un cambio della fonte e ferma tutto.
export function addPaymentLine(payments: YearPayments, comuni: ReadonlySet<string>, line: string): void {
  const cells = line.replace(/^"|"$/g, "").split('","');
  const ente = cells[0];
  if (ente === undefined || !comuni.has(ente)) return;
  const [, year, month, code, amount] = cells;
  if (year === undefined || month === undefined || code === undefined || amount === undefined || cells.length !== 5)
    throw new SnapshotShapeError(SNAPSHOT_PATH, `Riga dei pagamenti inattesa: ${line.slice(0, 80)}`);
  if (Number(year) !== payments.year) throw new SnapshotShapeError(SNAPSHOT_PATH, `Anno ${year} nel file del ${payments.year}`);
  if (!HARMONIZED_CODE.test(code)) throw new SnapshotShapeError(SNAPSHOT_PATH, `Codice gestionale non armonizzato per un comune: ${code}`);
  const cents = Number(amount);
  const monthNumber = Number(month);
  if (!Number.isInteger(cents) || !Number.isInteger(monthNumber) || monthNumber < 1 || monthNumber > 12)
    throw new SnapshotShapeError(SNAPSHOT_PATH, `Importo o mese non validi: ${line.slice(0, 80)}`);
  const title = code.charAt(0);
  add(payments.byTitle, title, cents);
  if (title !== "1" && title !== "2") return;
  payments.core += cents;
  add(payments.byGroup, code.slice(0, 4), cents);
  add(payments.coreByEnte, ente, cents);
  if (payments.byEnte === null) return;
  const items = payments.byEnte.get(ente) ?? new Map<string, number>();
  add(items, code, cents);
  payments.byEnte.set(ente, items);
}

// --- Incassi -------------------------------------------------------------------------------------------

// Trasferimenti e contributi agli investimenti da amministrazioni pubbliche: il terzo livello dice «da
// amministrazioni pubbliche», il quarto quali (01 centrali, 02 locali, 03 previdenza, 04 interne).
const PUBLIC_TRANSFERS: ReadonlySet<string> = new Set(["2.01.01", "4.02.01", "4.02.06", "4.03.01", "4.03.04", "4.03.07", "4.03.10"]);

// Da chi arriva un incasso, dal suo codice gestionale; null per i titoli che la pagina lascia fuori.
export function incomeSource(code: string): IncomeSource | null {
  if (code.startsWith("0.")) return "unclassified";
  if (code.startsWith("6.")) return "loans";
  if (!/^[1-4]\./.test(code)) return null;
  const second = code.slice(0, 4);
  const third = code.slice(0, 7);
  if (second === "1.01") return "taxes";
  if (third === "1.03.01") return "state";
  if (third === "1.03.02") return "regions";
  if (PUBLIC_TRANSFERS.has(third)) return code.slice(8, 10) === "01" ? "state" : "regions";
  if (second === "3.01" || second === "3.02") return "services";
  return "rest";
}

// Per ente SIOPE, i centesimi incassati da ogni fonte.
export type Receipts = Map<string, Map<string, number>>;

// Una riga del CSV degli incassi, nello stesso formato dei pagamenti. Il titolo 0 (incassi da
// regolarizzare: arrivati, ma senza una voce) è una fonte a parte, perché altrimenti le altre sembrerebbero zero;
// «9999» è il suo vecchio codice. Ogni altro codice non armonizzato ferma tutto.
export function addReceiptLine(receipts: Receipts, comuni: ReadonlySet<string>, year: number, line: string): void {
  const cells = line.replace(/^"|"$/g, "").split('","');
  const ente = cells[0];
  if (ente === undefined || !comuni.has(ente)) return;
  const [, lineYear, , code, amount] = cells;
  if (lineYear === undefined || code === undefined || amount === undefined || cells.length !== 5)
    throw new SnapshotShapeError(SNAPSHOT_PATH, `Riga degli incassi inattesa: ${line.slice(0, 80)}`);
  if (Number(lineYear) !== year) throw new SnapshotShapeError(SNAPSHOT_PATH, `Anno ${lineYear} nel file degli incassi del ${year}`);
  if (code !== "9999" && !HARMONIZED_CODE.test(code)) throw new SnapshotShapeError(SNAPSHOT_PATH, `Codice d'incasso non armonizzato per un comune: ${code}`);
  const cents = Number(amount);
  if (amount === "" || !Number.isInteger(cents)) throw new SnapshotShapeError(SNAPSHOT_PATH, `Importo non valido: ${line.slice(0, 80)}`);
  const source = code === "9999" ? "unclassified" : incomeSource(code);
  if (source === null) return;
  const own = receipts.get(ente) ?? new Map<string, number>();
  add(own, source, cents);
  receipts.set(ente, own);
}

// Gli incassi per funzionare, titoli 1, 2 e 3, di un ente: tutti, quelli da altri enti pubblici e, fra questi, il
// fondo di solidarietà comunale (1.03.01). Le righe le ha già controllate addReceiptLine.
export interface RunningReceipts {
  readonly current: number;
  readonly others: number;
  readonly fund: number;
}

const NO_RECEIPTS = { current: 0, others: 0, fund: 0 } as const;
const addRunning = (a: RunningReceipts, b: RunningReceipts): RunningReceipts => ({
  current: a.current + b.current,
  others: a.others + b.others,
  fund: a.fund + b.fund
});

export function addRunningLine(running: Map<string, RunningReceipts>, comuni: ReadonlySet<string>, line: string): void {
  const [ente, , , code, amount] = line.replace(/^"|"$/g, "").split('","');
  if (ente === undefined || code === undefined || !comuni.has(ente) || !/^[123]\./.test(code)) return;
  const cents = Number(amount);
  const source = incomeSource(code);
  const row = { current: cents, others: source === "state" || source === "regions" ? cents : 0, fund: code.startsWith("1.03.01") ? cents : 0 };
  running.set(ente, addRunning(running.get(ente) ?? NO_RECEIPTS, row));
}

// --- Gli snapshot --------------------------------------------------------------------------------------

const euros = (cents: number): number => cents / 100;
const sum = (values: Iterable<number>): number => {
  let total = 0;
  for (const value of values) total += value;
  return total;
};

// La mediana di un elenco di numeri: con un numero pari di valori, la media dei due di mezzo.
export function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  if (!sorted.length) throw new SnapshotShapeError(SNAPSHOT_PATH, "Mediana di un elenco vuoto");
  return sorted.length % 2
    ? must(sorted[middle], "valore di mezzo")
    : (must(sorted[middle - 1], "valore di mezzo") + must(sorted[middle], "valore di mezzo")) / 2;
}

// Le voci di un comune: le dodici più alte (a parità d'importo, per codice) e la somma delle altre.
export function topItems(items: ReadonlyMap<string, number>): Pick<ComuniItems, "items" | "rest"> {
  const sorted = [...items].filter(([, cents]) => cents !== 0).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const shown: ComuniItemRow[] = sorted.slice(0, ITEMS_PER_COMUNE).map(([code, cents]) => [code, euros(cents)]);
  return { items: shown, rest: euros(sum(sorted.slice(ITEMS_PER_COMUNE).map(([, cents]) => cents))) };
}

export interface BuildInput {
  readonly years: readonly YearPayments[];
  readonly receipts: Receipts;
  readonly running: ReadonlyMap<string, RunningReceipts>;
  readonly partialYear: number | null;
  readonly enti: readonly SiopeEnte[];
  readonly matched: ReadonlyMap<string, string>;
  readonly regionByProvince: ReadonlyMap<string, string>;
  readonly registry: readonly RegistryComune[];
  readonly residents: ReadonlyMap<string, number>;
  readonly nationalResidents: ReadonlyMap<number, number>;
  // Residenti al 1° gennaio per regione ISTAT e anno (Eurostat, NUTS 2).
  readonly regionResidents: ReadonlyMap<string, ReadonlyMap<number, number>>;
  readonly codeNames: ReadonlyMap<string, string>;
  readonly files: readonly ComuniSourceFile[];
  readonly receiptsFile: ComuniSourceFile;
  readonly residentsFile: ComuniSourceFile;
  readonly registryFile: ComuniSourceFile;
  readonly nationalResidentsUrl: string;
  readonly borders: readonly ComuneBorder[];
  readonly bordersFile: ComuniSourceFile;
  readonly grid: Pick<PopulationGridSnapshot, "origin" | "width" | "height">;
  readonly retrievedAt?: string;
}

export interface ComuniSnapshots {
  readonly transfers: ComuniTransfersSnapshot;
  readonly national: ComuniSnapshot;
  readonly list: ComuniListSnapshot;
  readonly items: readonly ComuniItemsSnapshot[];
}

export function buildSnapshots(input: BuildInput): ComuniSnapshots {
  const latest = must(input.years.at(-1), "ultimo anno completo");
  const byEnte = latest.byEnte;
  if (byEnte === null) throw new ScriptError("Mancano i pagamenti per comune dell'ultimo anno");
  const enteNames = new Map(input.enti.map(ente => [ente.code, ente.name]));
  const unmatched = [...new Set([...byEnte.keys(), ...input.receipts.keys()])].filter(code => !input.matched.has(code));
  if (unmatched.length)
    throw new SnapshotShapeError(
      SNAPSHOT_PATH,
      `Enti SIOPE con pagamenti senza un comune ISTAT: ${unmatched.map(code => `${code} ${enteNames.get(code) ?? "?"}`).join(", ")}`
    );

  // Un ente attivo collegato solo per codice deve almeno condividere il nome con il comune ISTAT
  // («Vallecrosia al Mare» e «Vallecrosia»): altrimenti i suoi pagamenti finirebbero a un altro comune.
  // Gli enti chiusi collegati per codice sono i comuni fusi nel loro successore, che ne tiene il codice.
  const registryNames = new Map(input.registry.map(comune => [comune.istat, comune]));
  const strangers = input.enti.filter(ente => {
    const istat = input.matched.get(ente.code);
    const comune = istat === undefined ? undefined : registryNames.get(istat);
    if (!ente.active || comune === undefined || !byEnte.has(ente.code)) return false;
    const own = looseName(ente.name);
    return ![comune.italianName, ...comune.name.split("/")].some(name => {
      const other = looseName(name);
      return own.includes(other) || other.includes(own);
    });
  });
  if (strangers.length)
    throw new SnapshotShapeError(
      SNAPSHOT_PATH,
      `Enti SIOPE attivi collegati a un comune con un altro nome: ${strangers.map(ente => `${ente.code} ${ente.name} → ${input.matched.get(ente.code) ?? "?"}`).join(", ")}`
    );

  // I pagamenti per comune ISTAT: più enti SIOPE (un codice nuovo dopo una fusione) si sommano.
  const byComune = new Map<string, Map<string, number>>();
  for (const [ente, items] of byEnte) {
    const istat = must(input.matched.get(ente), `comune di ${ente}`);
    const target = byComune.get(istat) ?? new Map<string, number>();
    for (const [code, cents] of items) add(target, code, cents);
    byComune.set(istat, target);
  }
  // Gli incassi per comune ISTAT, sommati come i pagamenti.
  const receiptsByComune = new Map<string, Map<string, number>>();
  for (const [ente, sources] of input.receipts) {
    const istat = must(input.matched.get(ente), `comune di ${ente}`);
    const target = receiptsByComune.get(istat) ?? new Map<string, number>();
    for (const [source, cents] of sources) add(target, source, cents);
    receiptsByComune.set(istat, target);
  }
  const runningByComune = new Map<string, RunningReceipts>();
  for (const [ente, own] of input.running) {
    const istat = must(input.matched.get(ente), `comune di ${ente}`);
    runningByComune.set(istat, addRunning(runningByComune.get(istat) ?? NO_RECEIPTS, own));
  }
  const bandOf = (istat: string, fundIsOwn = false): TransferBand | null => {
    const { current, others, fund } = must(runningByComune.get(istat), `incassi correnti di ${istat}`);
    return transferBand(others - (fundIsOwn ? fund : 0), current, receiptsByComune.get(istat)?.get("unclassified") ?? 0);
  };
  const incomeOf = (istat: string): readonly number[] => {
    const own = must(receiptsByComune.get(istat), `incassi di ${istat}`);
    return INCOME_SOURCES.map(source => euros(own.get(source) ?? 0));
  };
  // I confinanti e il punto sulla mappa, dai confini di Eurostat GISCO. Ogni comune con pagamenti deve averne uno.
  const bordering = borderingShapes(input.borders.map(border => border.rings));
  const shapeAt = new Map(input.borders.map((border, index) => [border.code, index]));
  const placeOf = (istat: string): Pick<ComuniItems, "near" | "at"> => {
    const index = must(shapeAt.get(istat), `confini di ${istat}`);
    const [x, y] = shapeCentre(must(input.borders[index], "confini").rings);
    const { origin, width, height } = input.grid;
    const percent = (value: number): number => Math.round(value * 1000) / 10;
    return {
      near: must(bordering[index], "confinanti").flatMap(other => {
        const code = must(input.borders[other], "confinante").code;
        return byComune.has(code) ? [code] : [];
      }),
      // north è il bordo inferiore della prima riga: la mappa comincia un chilometro più a nord.
      at: [percent((x / 1000 - origin.east) / width), percent((origin.north + 1 - y / 1000) / height)]
    };
  };
  const withoutPayments = [...receiptsByComune.keys()].filter(istat => !byComune.has(istat));
  if (withoutPayments.length) throw new SnapshotShapeError(SNAPSHOT_PATH, `Comuni con incassi e senza pagamenti: ${withoutPayments.join(", ")}`);
  const registry = new Map(input.registry.map(comune => [comune.istat, comune]));
  const rows: ComuneRow[] = [...byComune]
    .map(([istat, items]): ComuneRow => {
      const comune = must(registry.get(istat), `comune ${istat} nell'elenco`);
      return [istat, comune.name, comune.province, comune.region, input.residents.get(istat) ?? null, euros(sum(items.values()))];
    })
    .sort((a, b) => a[0].localeCompare(b[0]));

  const residents = must(input.nationalResidents.get(latest.year), `residenti in Italia nel ${latest.year}`);
  const perResident = rows.flatMap(row => (row[4] !== null && row[4] > 0 ? [row[5] / row[4]] : []));

  // Il confronto fra pari dello scontrino: per ogni classe di grandezza la mediana degli euro per residente,
  // in tutto e voce per voce. Chi non ha pagamenti con un codice conta 0: la mediana è su tutta la classe.
  const classes = [0, ...SIZE_LIMITS].map((from, index) => ({
    from,
    to: SIZE_LIMITS[index] ?? null,
    rows: rows.filter(row => row[4] !== null && row[4] > 0 && sizeIndex(row[4]) === index)
  }));
  const sizes: ComuniSize[] = classes.map(({ from, to, rows: own }) => ({
    from,
    to,
    count: own.length,
    median: median(own.map(row => row[5] / must(row[4], "residenti")))
  }));
  const peerCache = new Map<string, readonly number[]>();
  const peersOf = (code: string): readonly number[] => {
    const known = peerCache.get(code);
    if (known !== undefined) return known;
    const found = classes.map(({ rows: own }) => {
      const value = median(own.map(row => (byComune.get(row[0])?.get(code) ?? 0) / must(row[4], "residenti")));
      return Math.round(value) / 100;
    });
    peerCache.set(code, found);
    return found;
  };

  // Le monete della prima domanda: i quattro macroaggregati più alti con il loro nome, poi gli altri.
  const groups = [...latest.byGroup].sort((a, b) => b[1] - a[1]);
  const named: ComuniGroup[] = groups.slice(0, NAMED_GROUPS).map(([code, cents]) => {
    const name = GROUP_NAMES[code];
    if (name === undefined) throw new SnapshotShapeError(SNAPSHOT_PATH, `Macroaggregato senza nome: ${code}`);
    return { code, name, euros: euros(cents) };
  });
  const other: ComuniGroup = { code: OTHER_GROUP, name: OTHER_GROUP_NAME, euros: euros(sum(groups.slice(NAMED_GROUPS).map(([, cents]) => cents))) };

  const excluded: ComuniExcludedTitle[] = [...latest.byTitle]
    .filter(([title]) => title !== "1" && title !== "2")
    .sort((a, b) => b[1] - a[1])
    .map(([title, cents]) => {
      const name = TITLE_NAMES[title];
      if (name === undefined) throw new SnapshotShapeError(SNAPSHOT_PATH, `Titolo senza nome: ${title}`);
      return { title, name, euros: euros(cents) };
    });

  // Una regione che nell'ultimo anno ha comuni con pagamenti e in un altro anno non ne ha nessuno: il
  // file di quell'anno è incompleto (nel 2023 mancano i comuni della Sardegna). La serie la toglie da
  // tutti gli anni, pagamenti e residenti, così ogni anno conta gli stessi comuni: mai un totale più
  // basso spacciato per un calo.
  const regionNames = new Map(input.registry.map(comune => [comune.region, comune.regionName]));
  const enteRegion = new Map(input.enti.map(ente => [ente.code, input.regionByProvince.get(ente.province) ?? ""]));
  const regionsOf = (paying: ReadonlyMap<string, number>): ReadonlySet<string> => new Set([...paying.keys()].map(ente => enteRegion.get(ente) ?? ""));
  const latestRegions = regionsOf(latest.coreByEnte);
  const missingIn = new Map<string, number[]>();
  for (const payments of input.years) {
    const present = regionsOf(payments.coreByEnte);
    for (const region of latestRegions) if (region !== "" && !present.has(region)) missingIn.set(region, [...(missingIn.get(region) ?? []), payments.year]);
  }
  const leftOut = [...missingIn.keys()].sort();
  const left = new Set(leftOut);
  const series: ComuniYear[] = input.years.map(payments => {
    const leftCents = sum([...payments.coreByEnte].flatMap(([ente, paid]) => (left.has(enteRegion.get(ente) ?? "") ? [paid] : [])));
    const leftResidents = sum(
      leftOut.map(region => must(input.regionResidents.get(region)?.get(payments.year), `residenti della regione ${region} nel ${payments.year}`))
    );
    return {
      year: payments.year,
      core: euros(payments.core - leftCents),
      residents: must(input.nationalResidents.get(payments.year), `residenti in Italia nel ${payments.year}`) - leftResidents
    };
  });
  // L'ultimo anno della serie è il totale della pagina meno i comuni delle regioni tolte, al centesimo.
  const lastSeries = must(series.at(-1), "ultimo anno della serie");
  const leftLatest = sum(rows.flatMap(row => (left.has(row[3]) ? [cents(row[5])] : [])));
  if (cents(lastSeries.core) !== cents(euros(latest.core)) - leftLatest)
    throw new SnapshotShapeError(SNAPSHOT_PATH, "La serie senza le regioni tolte non torna con i comuni dell'elenco");

  const exampleItems = must(byComune.get(EXAMPLE_COMUNE), "pagamenti del comune d'esempio");
  const exampleRow = must(
    rows.find(row => row[0] === EXAMPLE_COMUNE),
    "comune d'esempio"
  );
  const exampleTop = topItems(exampleItems);
  const namesOf = (items: readonly ComuniItemRow[]): Record<string, string> =>
    Object.fromEntries(items.map(([code]) => [code, must(input.codeNames.get(code), `nome del codice ${code}`)]));

  const retrievedAt = input.retrievedAt ?? new Date().toISOString();
  const tops = rows.map(row => topSource(incomeOf(row[0])));
  const topSources = {
    taxes: tops.filter(source => source === "taxes").length,
    state: tops.filter(source => source === "state").length,
    regions: tops.filter(source => source === "regions").length,
    other: tops.filter(source => source === "other").length,
    undecided: tops.filter(source => source === null).length
  };
  const rowOf = new Map(rows.map(row => [row[0], row]));
  const examplePlace = placeOf(EXAMPLE_COMUNE);
  const national: ComuniSnapshot = {
    source: {
      label: "SIOPE, pagamenti degli enti pubblici (MEF-RGS e Banca d'Italia)",
      note: "Pagamenti e incassi dei comuni per codice gestionale, mese per mese, come registrati dai tesorieri. Euro con i centesimi.",
      url: "https://www.siope.it/",
      license: LICENSE,
      retrievedAt,
      files: input.files,
      receipts: input.receiptsFile,
      residents: input.residentsFile,
      registry: input.registryFile,
      borders: input.bordersFile,
      nationalResidents: {
        label: "Eurostat, popolazione al 1° gennaio (dati ISTAT)",
        code: NATIONAL_POPULATION_SPEC.code,
        url: input.nationalResidentsUrl
      }
    },
    year: latest.year,
    partialYear: input.partialYear,
    core: euros(latest.core),
    all: euros(sum(latest.byTitle.values())),
    residents,
    count: rows.length,
    median: median(perResident),
    sizes,
    groups: [...named, other],
    excluded,
    income: INCOME_SOURCES.map(source => euros(sum([...receiptsByComune.values()].map(own => own.get(source) ?? 0)))),
    topSources,
    series,
    seriesWithout: leftOut.map(region => ({
      region: must(regionNames.get(region), `nome della regione ${region}`),
      missingIn: missingIn.get(region) ?? []
    })),
    example: {
      istat: EXAMPLE_COMUNE,
      name: exampleRow[1],
      province: exampleRow[2],
      residents: must(exampleRow[4], "residenti del comune d'esempio"),
      euros: exampleRow[5],
      ...exampleTop,
      income: incomeOf(EXAMPLE_COMUNE),
      band: bandOf(EXAMPLE_COMUNE),
      ...examplePlace,
      neighbours: examplePlace.near.map(istat => {
        const row = must(rowOf.get(istat), `confinante ${istat}`);
        return { name: row[1], residents: must(row[4], `residenti di ${istat}`), euros: row[5] };
      }),
      names: namesOf(exampleTop.items),
      peers: Object.fromEntries(
        exampleTop.items.map(([code]) => [code, must(peersOf(code)[sizeIndex(must(exampleRow[4], "residenti del comune d'esempio"))], `pari di ${code}`)])
      )
    }
  };

  const regions = [...new Set(rows.map(row => row[3]))].sort();
  const items: ComuniItemsSnapshot[] = regions.map(region => {
    const comuni: Record<string, ComuniItems> = {};
    const names: Record<string, string> = {};
    for (const row of rows) {
      if (row[3] !== region) continue;
      const top = topItems(must(byComune.get(row[0]), `voci di ${row[0]}`));
      comuni[row[0]] = { ...top, income: incomeOf(row[0]), band: bandOf(row[0]), ...placeOf(row[0]) };
      Object.assign(names, namesOf(top.items));
    }
    const peers = Object.fromEntries(
      Object.keys(names)
        .sort()
        .map(code => [code, peersOf(code)])
    );
    return { year: latest.year, retrievedAt, region, names, peers, comuni };
  });

  // I territori dei Conti Pubblici Territoriali: le regioni, con Trento e Bolzano separati (codici 21 e 22).
  const territoryOf = (row: ComuneRow): string => (row[2] === "TN" ? "21" : row[2] === "BZ" ? "22" : row[3]);
  const isOver = (band: TransferBand | null): boolean => band === 3 || band === 4;
  const territories = [...new Set(rows.map(territoryOf))].sort().map(code => {
    const own = rows.filter(row => territoryOf(row) === code);
    return {
      code,
      comuni: own.length,
      over: own.filter(row => isOver(bandOf(row[0]))).length,
      view: lensView(
        own.map(row => placeOf(row[0]).at),
        input.grid
      )
    };
  });
  const inBand = (band: TransferBand): number => rows.filter(row => bandOf(row[0]) === band).length;
  const transfers: ComuniTransfersSnapshot = {
    year: latest.year,
    retrievedAt,
    count: rows.length,
    over: rows.filter(row => isOver(bandOf(row[0]))).length,
    bands: [inBand(1), inBand(2), inBand(3), inBand(4)],
    unknown: rows.filter(row => bandOf(row[0]) === null).length,
    overWithoutFund: rows.filter(row => isOver(bandOf(row[0], true))).length,
    territories
  };

  const snapshots: ComuniSnapshots = { national, list: { year: latest.year, retrievedAt, rows }, items, transfers };
  validateSnapshots(snapshots);
  return snapshots;
}

const cents = (value: number): number => Math.round(value * 100);

// Il cerchio che contiene i centri di tutti i comuni di un territorio, con un margine: centro in per cento della
// larghezza e dell'altezza della mappa, diametro in per cento della larghezza.
export function lensView(
  places: readonly (readonly [left: number, top: number])[],
  { width, height }: { readonly width: number; readonly height: number }
): readonly [left: number, top: number, size: number] {
  const [xs, ys] = [places.map(([left]) => left), places.map(([, top]) => top)];
  const [x, y] = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
  const reach = Math.max(...places.map(([left, top]) => Math.hypot(left - x, ((top - y) * height) / width)));
  const tenth = (value: number): number => Math.round(value * 10) / 10;
  return [tenth(x), tenth(y), tenth(2 * reach + LENS_MARGIN)];
}

// Le identità che la pagina dà per vere: le parti fanno il tutto al centesimo, i comuni fanno l'Italia,
// le voci fanno il comune, nessun importo negativo dove la pagina disegna una lunghezza.
export function validateSnapshots({ national, list, items, transfers }: ComuniSnapshots): void {
  const fail = (message: string): never => {
    throw new SnapshotShapeError(SNAPSHOT_PATH, message);
  };
  const core = cents(national.core);
  if (sum(national.groups.map(group => cents(group.euros))) !== core) fail("I macroaggregati non fanno il totale dei titoli 1 e 2");
  if (core + sum(national.excluded.map(title => cents(title.euros))) !== cents(national.all)) fail("Titoli 1 e 2 più gli altri non fanno il totale");
  if (sum(list.rows.map(row => cents(row[5]))) !== core) fail("I comuni dell'elenco non fanno il totale dei titoli 1 e 2");
  if (national.groups.some(group => group.euros <= 0)) fail("Macroaggregati non validi");
  if (list.rows.some(row => row[5] <= 0)) fail("Un comune con pagamenti non positivi: la pagina non può disegnarlo");
  // POSAS conta i residenti con i codici del 1° gennaio: un comune nato o ricodificato dopo resterebbe
  // senza residenti e la pagina direbbe che ISTAT non li pubblica. Meglio fermarsi e collegarlo a mano.
  const withoutResidents = list.rows.filter(row => row[4] === null);
  if (withoutResidents.length) fail(`Comuni con pagamenti senza residenti POSAS: ${withoutResidents.map(row => `${row[0]} ${row[1]}`).join(", ")}`);
  const last = must(national.series.at(-1), "ultimo anno della serie");
  if (last.year !== national.year || cents(last.core) > core) fail("La serie non finisce con l'anno della pagina");
  if (national.seriesWithout.length === 0 && cents(last.core) !== core) fail("La serie senza regioni tolte non finisce con il totale della pagina");
  if (national.series.some(row => !(row.core > 0) || !(row.residents > 0))) fail("Un anno della serie senza pagamenti o senza residenti");
  if (sum(national.sizes.map(size => size.count)) !== list.rows.length) fail("Le classi di grandezza non contano tutti i comuni");
  const peerRows = [...items.flatMap(region => Object.values(region.peers)), Object.values(national.example.peers)];
  if (peerRows.some(row => row.some(value => !(value >= 0)))) fail("Una mediana fra pari negativa: la pagina non può disegnarla");
  for (const region of items)
    for (const code of Object.keys(region.names)) if (region.peers[code]?.length !== national.sizes.length) fail(`Mediane fra pari mancanti per ${code}`);
  const listed = new Map(list.rows.map(row => [row[0], row]));
  if (!isComuniTransfersSnapshot(transfers)) fail("I soldi da altri enti non hanno la forma attesa");
  if (sum(transfers.territories.map(row => row.comuni)) !== list.rows.length) fail("I territori non contano tutti i comuni");
  if (sum(transfers.territories.map(row => row.over)) !== transfers.over) fail("I territori non fanno i comuni oltre la metà");
  if (sum(transfers.bands) + transfers.unknown !== transfers.count) fail("I quarti della mappa non contano tutti i comuni");
  if (sum(Object.values(national.topSources)) !== list.rows.length) fail("Le fonti più alte non contano tutti i comuni");
  const near = new Map(items.flatMap(region => Object.entries(region.comuni).map(([istat, entry]) => [istat, new Set(entry.near)])));
  let comuni = 0;
  const income = INCOME_SOURCES.map(() => 0);
  for (const region of items) {
    for (const [istat, entry] of Object.entries(region.comuni)) {
      comuni += 1;
      const row = listed.get(istat) ?? fail(`Voci di un comune fuori elenco: ${istat}`);
      if (row[3] !== region.region) fail(`Comune ${istat} nella regione sbagliata`);
      if (cents(entry.rest) + sum(entry.items.map(([, euros]) => cents(euros))) !== cents(row[5])) fail(`Le voci di ${istat} non fanno il suo totale`);
      if (entry.items.some(([code, euros]) => euros <= 0 || region.names[code] === undefined)) fail(`Voce senza nome o non positiva in ${istat}`);
      if (entry.income.some(euros => euros < 0) || !(sum(entry.income) > 0)) fail(`Incassi non validi in ${istat}: la pagina non può disegnarli`);
      if (entry.at.some(part => !(part >= 0 && part <= 100))) fail(`Il comune ${istat} cade fuori dalla mappa`);
      for (const other of entry.near) if (near.get(other)?.has(istat) !== true) fail(`${istat} confina con ${other}, ma non il contrario`);
      entry.income.forEach((euros, index) => (income[index] = (income[index] ?? 0) + cents(euros)));
    }
  }
  if (national.income.some((euros, index) => cents(euros) !== income[index])) fail("Gli incassi dei comuni non fanno quelli dell'Italia");
  if (comuni !== list.rows.length) fail("Non tutti i comuni hanno le loro voci");
  const residentsSum = sum(list.rows.map(row => row[4] ?? 0));
  if (Math.abs(residentsSum - national.residents) / national.residents > 0.001)
    fail(`I residenti dei comuni (${residentsSum}) si scostano da quelli dell'Italia (${national.residents})`);
}

// --- Download ------------------------------------------------------------------------------------------

interface Download {
  readonly buffer: Buffer;
  readonly lastModified: string;
}

// La data del file come la dichiara il server, in forma AAAA-MM-GG; vuota se manca.
function lastModifiedOf(response: Response): string {
  const header = response.headers.get("last-modified");
  const date = header === null ? Number.NaN : Date.parse(header);
  return Number.isNaN(date) ? "" : new Date(date).toISOString().slice(0, 10);
}

const readDownload: BodyReader<Download> = async response => ({ buffer: Buffer.from(await response.arrayBuffer()), lastModified: lastModifiedOf(response) });
const readJson: BodyReader<{ readonly body: unknown; readonly lastModified: string }> = async response => {
  const text = await response.text();
  try {
    const body: unknown = JSON.parse(text);
    return { body, lastModified: lastModifiedOf(response) };
  } catch (error) {
    throw new SnapshotShapeError(response.url, `non è JSON (${String(error)}): ${text.slice(0, 80)}`);
  }
};
const readDate: BodyReader<string> = async response => {
  await response.body?.cancel();
  return lastModifiedOf(response);
};

// Un anno è chiuso se il suo file è stato aggiornato dopo il 31 marzo dell'anno dopo.
export function isClosedYear(year: number, lastModified: string): boolean {
  return lastModified >= `${year + 1}-04-01`;
}

export interface SyncComuniOptions {
  readonly directory?: string;
  readonly fetchImpl?: typeof fetch;
  readonly now?: Date;
}

function fetchFrom<T>(url: string, host: RegExp, reader: BodyReader<T>, fetchImpl: typeof fetch): Promise<T> {
  return fetchOfficialBody(url, reader, { host, timeoutMs: 600_000, fetchImpl });
}

// La data di un file SIOPE, o null se il file non c'è (404).
async function fileDate(url: string, fetchImpl: typeof fetch): Promise<string | null> {
  try {
    return await fetchFrom(url, SIOPE_HOST, readDate, fetchImpl);
  } catch (error) {
    if (error instanceof SourceHttpError && error.status === 404) return null;
    throw error;
  }
}

async function writeJson(path: string, value: unknown): Promise<void> {
  const temporary = `${path}.${process.pid}.tmp`;
  await writeFile(temporary, `${JSON.stringify(value)}\n`, "utf8");
  await rename(temporary, path);
}

export async function syncComuni({ directory = DATA_DIRECTORY, fetchImpl = fetch, now = new Date() }: SyncComuniOptions = {}): Promise<ComuniSnapshots> {
  // L'ultimo anno chiuso: dal più recente all'indietro, il primo file aggiornato dopo il 31 marzo
  // dell'anno dopo. Un anno più recente pubblicato ma aperto resta fuori e si nomina.
  let latestYear: number | null = null;
  let partialYear: number | null = null;
  for (let year = now.getUTCFullYear(); year >= FIRST_YEAR && latestYear === null; year -= 1) {
    const date = await fileDate(paymentsUrl(year), fetchImpl);
    if (date === null) continue;
    if (isClosedYear(year, date)) latestYear = year;
    else partialYear ??= year;
  }
  if (latestYear === null) throw new ScriptError("Nessun anno chiuso nei file SIOPE");
  console.log(`SIOPE: ultimo anno chiuso ${latestYear}${partialYear === null ? "" : `, ${partialYear} ancora aperto`}`);

  const registryZip = await fetchFrom(REGISTRY_FILE_URL, SIOPE_HOST, readDownload, fetchImpl);
  const registryEntries = zipEntries(registryZip.buffer);
  const enti = parseEnti(zipText(zipEntry(registryEntries, "ANAG_ENTI_SIOPE"), "latin1"));
  const regionByProvince = parseRegionsByProvince(zipText(zipEntry(registryEntries, "ANAG_REG_PROV"), "latin1"));
  const codeNames = parseCodeNames(zipText(zipEntry(registryEntries, "ANAG_CODGEST_USCITE"), "latin1"), latestYear);
  const comuni = new Set(enti.map(ente => ente.code));
  console.log(`SIOPE: ${comuni.size} enti di tipo comune nelle anagrafiche`);

  const registryJson = await fetchFrom(registryUrl(latestYear), ISTAT_HOST, readJson, fetchImpl);
  const registry = parseRegistry(registryJson.body);
  const residentsZip = await fetchFrom(residentsUrl(latestYear), ISTAT_HOST, readDownload, fetchImpl);
  const residentsEntries = zipEntries(residentsZip.buffer);
  const residents = parseResidents(
    zipText(
      must(
        residentsEntries.find(entry => entry.name.endsWith(".csv")),
        "CSV dei residenti"
      ),
      "utf8"
    ).replace(/^\ufeff/, "")
  );
  console.log(`ISTAT: ${registry.length} comuni nell'elenco, residenti al 1° gennaio ${latestYear} per ${residents.size}`);

  const populationUrl = officialEurostatUrl(EUROSTAT_API + NATIONAL_POPULATION_SPEC.code, { reason: "Fonte Eurostat non ufficiale rifiutata" });
  for (const [key, value] of Object.entries({
    lang: "EN",
    ...NATIONAL_POPULATION_SPEC.filters,
    sinceTimePeriod: String(FIRST_YEAR),
    untilTimePeriod: String(latestYear)
  }))
    populationUrl.searchParams.set(key, value);
  for (const geo of ["IT", ...Object.values(REGION_NUTS).flat()]) populationUrl.searchParams.append("geo", geo);
  const populationJson: unknown = JSON.parse(await fetchFrom(populationUrl.href, /^ec\.europa\.eu$/i, response => response.text(), fetchImpl));
  const nationalResidents = new Map<number, number>();
  const nutsResidents = new Map<string, number>();
  for (const observation of decodeDataset(populationJson, NATIONAL_POPULATION_SPEC)) {
    if (observation.value === null) continue;
    if (observation.geo === "IT") nationalResidents.set(observation.year, observation.value);
    else nutsResidents.set(`${observation.geo}|${observation.year}`, observation.value);
  }
  // Una regione ha i residenti di un anno solo se tutte le sue regioni NUTS 2 li hanno.
  const regionResidents = new Map(
    Object.entries(REGION_NUTS).map(([region, nuts]): [string, Map<number, number>] => {
      const byYear = new Map<number, number>();
      for (let year = FIRST_YEAR; year <= latestYear; year += 1) {
        const values = nuts.flatMap(code => {
          const value = nutsResidents.get(`${code}|${year}`);
          return value === undefined ? [] : [value];
        });
        if (values.length === nuts.length) byYear.set(year, sum(values));
      }
      return [region, byYear];
    })
  );

  const years: YearPayments[] = [];
  const files: ComuniSourceFile[] = [{ label: "SIOPE, anagrafiche", url: REGISTRY_FILE_URL, lastModified: registryZip.lastModified }];
  for (let year = FIRST_YEAR; year <= latestYear; year += 1) {
    const url = paymentsUrl(year);
    console.log(`SIOPE: scarico ${url}…`);
    const download = await fetchFrom(url, SIOPE_HOST, readDownload, fetchImpl);
    const payments = emptyYear(year, year === latestYear);
    await forEachZipLine(zipEntry(zipEntries(download.buffer), "USCITE_"), line => {
      addPaymentLine(payments, comuni, line);
    });
    console.log(`SIOPE ${year}: titoli 1 e 2 dei comuni ${(payments.core / 1e11).toFixed(2)} miliardi`);
    years.push(payments);
    files.push({ label: `SIOPE, uscite ${year}`, url, lastModified: download.lastModified });
  }

  const incomeUrl = receiptsUrl(latestYear);
  console.log(`SIOPE: scarico ${incomeUrl}…`);
  const incomeZip = await fetchFrom(incomeUrl, SIOPE_HOST, readDownload, fetchImpl);
  // Lo stesso anno chiuso dei pagamenti: un file degli incassi rimasto indietro non si mescola.
  if (!isClosedYear(latestYear, incomeZip.lastModified)) throw new SnapshotShapeError(SNAPSHOT_PATH, `Incassi ${latestYear} non ancora chiusi`);
  const receipts: Receipts = new Map();
  const running = new Map<string, RunningReceipts>();
  await forEachZipLine(zipEntry(zipEntries(incomeZip.buffer), "ENTRATE_"), line => {
    addReceiptLine(receipts, comuni, latestYear, line);
    addRunningLine(running, comuni, line);
  });

  // I confini con i codici dello stesso 1° gennaio dei residenti: le fusioni nel mezzo le dice ISTAT.
  const changes = parseChanges((await fetchFrom(changesUrl(LAU_DATE, latestYear), ISTAT_HOST, readJson, fetchImpl)).body);
  const lau = await fetchFrom(LAU_URL, GISCO_HOST, readJson, fetchImpl);
  const gridPath = resolve(DATA_DIRECTORY, "population-grid.json");
  const grid: unknown = JSON.parse(await readFile(gridPath, "utf8"));
  if (!isPopulationGridSnapshot(grid)) throw new SnapshotShapeError(gridPath, "manca la griglia: prima npm run sync:population-grid");

  const snapshots = buildSnapshots({
    borders: parseLauBorders(lau.body, changes),
    bordersFile: {
      label: `Eurostat GISCO, confini dei comuni (LAU) ${LAU_YEAR}, © EuroGeographics`,
      url: LAU_URL,
      lastModified: lau.lastModified
    },
    grid,
    years,
    receipts,
    running,
    partialYear,
    enti,
    matched: matchEnti(enti, registry, regionByProvince),
    regionByProvince,
    registry,
    residents,
    nationalResidents,
    regionResidents,
    codeNames,
    files,
    receiptsFile: { label: `SIOPE, entrate ${latestYear}`, url: incomeUrl, lastModified: incomeZip.lastModified },
    residentsFile: {
      label: `ISTAT, popolazione residente al 1° gennaio ${latestYear}`,
      url: residentsUrl(latestYear),
      lastModified: residentsZip.lastModified
    },
    registryFile: { label: `ISTAT, comuni al 1° gennaio ${latestYear} (SITUAS)`, url: registryUrl(latestYear), lastModified: registryJson.lastModified },
    nationalResidentsUrl: populationUrl.href
  });

  await mkdir(directory, { recursive: true });
  for (const region of snapshots.items) await writeJson(resolve(directory, `comuni-voci-${region.region}.json`), region);
  await writeJson(resolve(directory, "comuni-elenco.json"), snapshots.list);
  await writeJson(resolve(directory, "comuni-transfers.json"), snapshots.transfers);
  await writeJson(resolve(directory, "comuni.json"), snapshots.national);
  console.log(`Comuni: ${snapshots.list.rows.length} comuni, ${snapshots.items.length} regioni, scritti in ${dirname(resolve(directory, "comuni.json"))}`);
  return snapshots;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await syncComuni();
}
