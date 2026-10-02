import { mkdir, writeFile, rename } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { COUNTRIES } from "../src/site/europe-model.ts";
import type { InequalityCountrySeries, InequalityDataset, InequalityPoint, InequalitySnapshot } from "../src/site/types.ts";
import { ScriptError, SnapshotShapeError } from "./errors.ts";
import { isoUpdated, readSdmxCsv, type SdmxObservation } from "./sync-come-va.ts";
import { officialEurostatUrl as officialEurostatApiUrl } from "./sync-europe.ts";

// «Quanto è diseguale l'Italia?»: l'indice di Gini del reddito e il tasso di rischio di povertà,
// Italia, UE-27 e i 27 Stati. Serie esterna dichiarata, non BDAP: Eurostat pubblica in forma
// armonizzata l'indagine EU-SILC (reddito e condizioni di vita), che per l'Italia conduce ISTAT.
// Il controllo sull'host è quello unico di sync-europe.ts (protocollo, host, porta, credenziali,
// percorso SDMX 2.1): un indirizzo che non è l'API di Eurostat ferma lo script.
const API = "https://ec.europa.eu/eurostat/api/dissemination/sdmx/2.1/data/";
const API_PATH = new URL(API).pathname;
const OUTPUT = fileURLToPath(new URL("../public/data/inequality.json", import.meta.url));
export const EU27 = "EU27_2020";

// Il tasso di rischio di povertà: la serie B_60 di ilc_li02 per l'Italia porta sia gli anni
// dell'indagine ECHP (1995-2001) sia quelli di EU-SILC (dal 2004, anno che Eurostat segnala come
// interruzione di serie). POVERTY_FIRST_YEAR taglia gli anni ECHP: il portale tiene solo EU-SILC,
// la stessa indagine dell'indice di Gini, perché i due pezzi non si confrontano e fra il 2001 e il
// 2004 c'è un buco.
export const POVERTY_FIRST_YEAR = 2004;

// Le due serie, con la chiave SDMX verificata sul catalogo Eurostat il 2 ottobre 2026:
// ilc_di12 freq.age.statinfo.geo (vuoto = tutti i paesi, filtrati qui sotto sui 27 e l'UE-27);
// ilc_li02 freq.statinfo.unit.rskpovth.sex.age.geo, con B_60 = sotto il 60% della mediana del
// reddito disponibile equivalente. Anche B_60 porta gli anni ECHP dell'Italia, tagliati da
// POVERTY_FIRST_YEAR qui sopra; A_60, «sopra», nel catalogo porta solo la vecchia serie ECHP.
export const SOURCE_DATASETS = [
  {
    id: "gini",
    code: "ilc_di12",
    key: "A.TOTAL.GINI_HND.",
    label: "Coefficiente di Gini del reddito disponibile equivalente (EU-SILC)"
  },
  {
    id: "poverty",
    code: "ilc_li02",
    key: `A.MED_EI.PC.B_60.T.TOTAL.${EU27}+IT`,
    label: "Tasso di rischio di povertà: reddito sotto il 60% della mediana nazionale (EU-SILC)"
  }
] as const;

export type InequalityDatasetId = (typeof SOURCE_DATASETS)[number]["id"];
export type CsvByDataset = Readonly<Partial<Record<InequalityDatasetId, string>>>;

export function officialEurostatUrl(value: string): URL {
  return officialEurostatApiUrl(value, { pathPrefix: API_PATH, reason: "URL Eurostat non ufficiale" });
}

export function queryUrl(spec: (typeof SOURCE_DATASETS)[number]): string {
  const url = officialEurostatUrl(`${API}${spec.code}/${spec.key}`);
  url.searchParams.set("format", "SDMX-CSV");
  return url.href;
}

function observations(csvByDataset: CsvByDataset, id: InequalityDatasetId): readonly SdmxObservation[] {
  const csv = csvByDataset[id];
  if (csv === undefined) throw new SnapshotShapeError(OUTPUT, `CSV mancante per ${id}`);
  const parsed = readSdmxCsv(csv);
  if (parsed.skipped > 0) console.warn(`${id}: ${parsed.skipped} righe incomplete saltate nel CSV Eurostat.`);
  return parsed.rows;
}

// Gli anni di un paese in ordine, solo quelli annuali e pubblicati.
export function pointsFor(rows: readonly SdmxObservation[], geo: string, firstYear = 0): InequalityPoint[] {
  return rows
    .filter(row => row.geo === geo && /^\d{4}$/.test(row.period) && Number(row.period) >= firstYear)
    .map(row => ({ year: Number(row.period), value: row.value, flag: row.flag }))
    .sort((left, right) => left.year - right.year);
}

// Il giorno dell'ultimo aggiornamento di un dataset, come Eurostat lo scrive nel CSV.
function updatedOf(rows: readonly SdmxObservation[], id: string): string {
  const first = rows[0];
  if (first === undefined) throw new SnapshotShapeError(OUTPUT, `Nessuna osservazione per ${id}`);
  return isoUpdated(first.updated);
}

function firstAndLast(points: readonly InequalityPoint[], what: string): readonly [number, number] {
  const first = points[0];
  const last = points.at(-1);
  if (first === undefined || last === undefined) throw new SnapshotShapeError(OUTPUT, `Serie vuota: ${what}`);
  return [first.year, last.year];
}

export function buildSnapshot(csvByDataset: CsvByDataset, retrievedAt: string = new Date().toISOString()): InequalitySnapshot {
  const giniRows = observations(csvByDataset, "gini");
  const povertyRows = observations(csvByDataset, "poverty");
  const countries: InequalityCountrySeries[] = COUNTRIES.map(geo => ({ geo, points: pointsFor(giniRows, geo) }));
  const giniItaly = pointsFor(giniRows, "IT");
  const giniEu27 = pointsFor(giniRows, EU27);
  const povertyItaly = pointsFor(povertyRows, "IT", POVERTY_FIRST_YEAR);
  const povertyEu27 = pointsFor(povertyRows, EU27, POVERTY_FIRST_YEAR);
  const [giniStartYear, giniLatestYear] = firstAndLast(giniItaly, "Gini Italia");
  const [povertyStartYear, povertyLatestYear] = firstAndLast(povertyItaly, "rischio di povertà Italia");
  const datasets: InequalityDataset[] = SOURCE_DATASETS.map(spec => ({
    id: spec.id,
    code: spec.code,
    label: spec.label,
    apiUrl: queryUrl(spec),
    updated: updatedOf(spec.id === "gini" ? giniRows : povertyRows, spec.id)
  }));
  const snapshot: InequalitySnapshot = {
    source: {
      label: "Eurostat · EU-SILC, disuguaglianza dei redditi e rischio di povertà",
      note: "Serie esterna dichiarata: non proviene da BDAP. Eurostat pubblica in forma armonizzata l’indagine europea sul reddito e le condizioni di vita (EU-SILC), che per l’Italia conduce ISTAT.",
      url: "https://ec.europa.eu/eurostat/databrowser/",
      retrievedAt,
      datasets
    },
    coverage: { giniStartYear, giniLatestYear, povertyStartYear, povertyLatestYear },
    gini: { italy: giniItaly, eu27: giniEu27, countries },
    poverty: { italy: povertyItaly, eu27: povertyEu27 }
  };
  validateSnapshot(snapshot);
  return snapshot;
}

// Prima di scrivere: un indice fra 0 e 100, quote fra 0 e 100, l'UE-27 presente, ogni Stato con
// almeno un anno, e l'Italia nella serie dei paesi uguale alla sua serie. Uno snapshot che non
// passa non sostituisce quello buono.
export function validateSnapshot(snapshot: InequalitySnapshot): void {
  const inRange = (points: readonly InequalityPoint[]): boolean => points.every(point => point.value >= 0 && point.value <= 100);
  const all = [snapshot.gini.italy, snapshot.gini.eu27, snapshot.poverty.italy, snapshot.poverty.eu27, ...snapshot.gini.countries.map(item => item.points)];
  if (!all.every(inRange)) throw new SnapshotShapeError(OUTPUT, "Valore fuori dall’intervallo 0-100");
  if (!snapshot.gini.eu27.length || !snapshot.poverty.eu27.length) throw new SnapshotShapeError(OUTPUT, "Serie UE-27 mancante");
  if (snapshot.gini.countries.length !== 27) throw new SnapshotShapeError(OUTPUT, "Gli Stati UE non sono 27");
  const empty = snapshot.gini.countries.filter(item => !item.points.length).map(item => item.geo);
  if (empty.length) throw new SnapshotShapeError(OUTPUT, `Stati senza indice di Gini: ${empty.join(", ")}`);
  const italy = snapshot.gini.countries.find(item => item.geo === "IT");
  if (JSON.stringify(italy?.points) !== JSON.stringify(snapshot.gini.italy)) throw new SnapshotShapeError(OUTPUT, "Italia diversa fra serie e paesi");
  if (snapshot.coverage.povertyStartYear < POVERTY_FIRST_YEAR) throw new SnapshotShapeError(OUTPUT, "Serie ECHP nel rischio di povertà");
}

export async function fetchOfficialText(value: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  const url = officialEurostatUrl(value);
  const response = await fetchImpl(url, { redirect: "error", signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new ScriptError(`Eurostat HTTP ${response.status} per ${url.pathname}`);
  return response.text();
}

export interface SyncInequalityOptions {
  readonly output?: string;
  readonly fetchImpl?: typeof fetch;
}

export async function syncInequality({ output = OUTPUT, fetchImpl = fetch }: SyncInequalityOptions = {}): Promise<InequalitySnapshot> {
  const csvByDataset: Partial<Record<InequalityDatasetId, string>> = {};
  for (const spec of SOURCE_DATASETS) {
    csvByDataset[spec.id] = await fetchOfficialText(queryUrl(spec), fetchImpl);
    console.log(`Eurostat: ${spec.code}`);
  }
  const snapshot = buildSnapshot(csvByDataset);
  await mkdir(dirname(output), { recursive: true });
  const temporary = `${output}.${process.pid}.tmp`;
  await writeFile(temporary, `${JSON.stringify(snapshot)}\n`, "utf8");
  await rename(temporary, output);
  console.log(
    `Disuguaglianza: Gini ${snapshot.coverage.giniStartYear}-${snapshot.coverage.giniLatestYear}, rischio di povertà ${snapshot.coverage.povertyStartYear}-${snapshot.coverage.povertyLatestYear} → ${output}`
  );
  return snapshot;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  syncInequality().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
