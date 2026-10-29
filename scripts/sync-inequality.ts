import { mkdir, writeFile, rename } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { COUNTRIES } from "../src/site/europe-model.ts";
import type {
  InequalityCountrySeries,
  InequalityDataset,
  InequalityHousehold,
  InequalityPoint,
  InequalityQuintile,
  InequalitySnapshot
} from "../src/site/types.ts";
import { ScriptError, SnapshotShapeError } from "./errors.ts";
import { isoUpdated, readSdmxCsv, type SdmxObservation } from "./sync-come-va.ts";
import { officialEurostatUrl as officialEurostatApiUrl } from "./sync-europe.ts";

// /disuguaglianza: quanto distano i redditi alti da quelli bassi (rapporto S80/S20), come si divide il
// reddito fra i cinque quinti, il reddito medio da cui il portale stima la media dei quinti, e il
// rischio di povertà con la sua soglia in euro. Serie esterna dichiarata, non BDAP: Eurostat pubblica
// in forma armonizzata l'indagine EU-SILC (reddito e condizioni di vita), che per l'Italia conduce
// ISTAT. Il controllo sull'host è quello unico di sync-europe.ts (protocollo, host, porta, credenziali,
// percorso SDMX 2.1): un indirizzo che non è l'API di Eurostat ferma lo script.
const API = "https://ec.europa.eu/eurostat/api/dissemination/sdmx/2.1/data/";
const API_PATH = new URL(API).pathname;
const OUTPUT = fileURLToPath(new URL("../public/data/inequality.json", import.meta.url));
export const EU27 = "EU27_2020";

// Le serie italiane portano sia gli anni dell'indagine ECHP (1995-2001) sia quelli di EU-SILC (dal
// 2004, anno che Eurostat segnala come interruzione di serie). FIRST_YEAR taglia gli anni ECHP: il
// portale tiene solo EU-SILC, perché i due pezzi non si confrontano e fra il 2001 e il 2004 c'è un
// buco. Vale anche per gli altri Stati, che hanno cominciato EU-SILC fra il 2004 e il 2010.
export const FIRST_YEAR = 2004;

export const QUINTILES: readonly InequalityQuintile[] = ["QU1", "QU2", "QU3", "QU4", "QU5"];
export const HOUSEHOLDS: readonly InequalityHousehold[] = ["A1", "A2_CH2_LT14"];

// Le serie, con la chiave SDMX verificata sull'API Eurostat il 29 ottobre 2026:
// ilc_di11 freq.age.sex.unit.geo (geo vuoto = tutti i paesi, filtrati qui sotto sui 27 e l'UE-27);
// ilc_di01 freq.quant_inc.statinfo.unit.geo, SHARE in percentuale del reddito totale;
// ilc_di03 freq.age.sex.statinfo.unit.geo, MEAN_EI in euro;
// ilc_li02 freq.statinfo.unit.rskpovth.sex.age.geo, B_60 = sotto il 60% della mediana;
// ilc_li01 freq.statinfo.hhcomp.rskpovth.unit.geo, A1 una persona sola, A2_CH2_LT14 due adulti con
// due figli sotto i 14 anni.
export const SOURCE_DATASETS = [
  {
    id: "ratio",
    code: "ilc_di11",
    key: "A.TOTAL.T.RAT.",
    label: "Rapporto S80/S20 del reddito disponibile equivalente (EU-SILC)"
  },
  {
    id: "shares",
    code: "ilc_di01",
    key: "A.QU1+QU2+QU3+QU4+QU5.SHARE.EUR.IT",
    label: "Quota del reddito disponibile equivalente per quinto (EU-SILC)"
  },
  {
    id: "meanIncome",
    code: "ilc_di03",
    key: "A.TOTAL.T.MEAN_EI.EUR.IT",
    label: "Reddito disponibile equivalente medio, euro (EU-SILC)"
  },
  {
    id: "poverty",
    code: "ilc_li02",
    key: `A.MED_EI.PC.B_60.T.TOTAL.${EU27}+IT`,
    label: "Tasso di rischio di povertà: reddito sotto il 60% della mediana nazionale (EU-SILC)"
  },
  {
    id: "threshold",
    code: "ilc_li01",
    key: "A.MED_EI.A1+A2_CH2_LT14.B_60.EUR.IT",
    label: "Soglia di rischio di povertà, euro l’anno, per tipo di famiglia (EU-SILC)"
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

function csvOf(csvByDataset: CsvByDataset, id: InequalityDatasetId): string {
  const csv = csvByDataset[id];
  if (csv === undefined) throw new SnapshotShapeError(OUTPUT, `CSV mancante per ${id}`);
  return csv;
}

function observationsOf(csv: string, what: string): readonly SdmxObservation[] {
  const parsed = readSdmxCsv(csv);
  if (parsed.skipped > 0) console.warn(`${what}: ${parsed.skipped} righe incomplete saltate nel CSV Eurostat.`);
  return parsed.rows;
}

// Un CSV SDMX con più serie per paese (i cinque quinti, le due famiglie): un CSV per ogni valore della
// colonna data, con la stessa intestazione, così ognuno passa dal lettore comune di sync-come-va.ts.
export function splitByColumn(csv: string, column: string): ReadonlyMap<string, string> {
  const lines = csv
    .replace(/^\uFEFF/, "")
    .trim()
    .split(/\r?\n/)
    .filter(Boolean);
  const [header, ...rows] = lines;
  if (header === undefined) throw new ScriptError("CSV Eurostat vuoto");
  const index = header
    .split(",")
    .map(cell => cell.trim())
    .indexOf(column);
  if (index < 0) throw new ScriptError(`Colonna ${column} mancante nel CSV Eurostat`);
  const groups = new Map<string, string[]>();
  for (const row of rows) {
    const value = row.split(",")[index] ?? "";
    groups.set(value, [...(groups.get(value) ?? []), row]);
  }
  return new Map([...groups].map(([value, group]) => [value, [header, ...group].join("\n")]));
}

// Gli anni di un paese in ordine, solo quelli annuali, pubblicati e dell'indagine EU-SILC.
export function pointsFor(rows: readonly SdmxObservation[], geo: string, firstYear = FIRST_YEAR): InequalityPoint[] {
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

// Le serie di una colonna divisa (quinti o famiglie), una per codice: un codice che manca ferma lo
// script, perché la pagina le mostra tutte.
function seriesByCode(csv: string, column: string, what: string): (code: string) => InequalityPoint[] {
  const split = splitByColumn(csv, column);
  return code => {
    const part = split.get(code);
    if (part === undefined) throw new SnapshotShapeError(OUTPUT, `${what}: manca ${code}`);
    return pointsFor(observationsOf(part, `${what} ${code}`), "IT");
  };
}

export function buildSnapshot(csvByDataset: CsvByDataset, retrievedAt: string = new Date().toISOString()): InequalitySnapshot {
  const ratioRows = observationsOf(csvOf(csvByDataset, "ratio"), "ratio");
  const meanRows = observationsOf(csvOf(csvByDataset, "meanIncome"), "meanIncome");
  const povertyRows = observationsOf(csvOf(csvByDataset, "poverty"), "poverty");
  const sharesCsv = csvOf(csvByDataset, "shares");
  const thresholdCsv = csvOf(csvByDataset, "threshold");
  const countries: InequalityCountrySeries[] = COUNTRIES.map(geo => ({ geo, points: pointsFor(ratioRows, geo) }));
  const share = seriesByCode(sharesCsv, "quant_inc", "quote dei quinti");
  const shares: Readonly<Record<InequalityQuintile, InequalityPoint[]>> = {
    QU1: share("QU1"),
    QU2: share("QU2"),
    QU3: share("QU3"),
    QU4: share("QU4"),
    QU5: share("QU5")
  };
  const household = seriesByCode(thresholdCsv, "hhcomp", "soglia di povertà");
  const threshold: Readonly<Record<InequalityHousehold, InequalityPoint[]>> = { A1: household("A1"), A2_CH2_LT14: household("A2_CH2_LT14") };
  const italy = pointsFor(ratioRows, "IT");
  const meanIncome = pointsFor(meanRows, "IT");
  const povertyItaly = pointsFor(povertyRows, "IT");
  const italianSeries = [italy, meanIncome, povertyItaly, ...QUINTILES.map(code => shares[code]), ...HOUSEHOLDS.map(code => threshold[code])];
  const firsts = italianSeries.map(points => points[0]?.year ?? Number.POSITIVE_INFINITY);
  const lasts = italianSeries.map(points => points.at(-1)?.year ?? Number.NEGATIVE_INFINITY);
  const rowsById: Readonly<Record<InequalityDatasetId, readonly SdmxObservation[]>> = {
    ratio: ratioRows,
    shares: observationsOf(sharesCsv, "shares"),
    meanIncome: meanRows,
    poverty: povertyRows,
    threshold: observationsOf(thresholdCsv, "threshold")
  };
  const datasets: InequalityDataset[] = SOURCE_DATASETS.map(spec => ({
    id: spec.id,
    code: spec.code,
    label: spec.label,
    apiUrl: queryUrl(spec),
    updated: updatedOf(rowsById[spec.id], spec.id)
  }));
  const snapshot: InequalitySnapshot = {
    source: {
      label: "Eurostat · EU-SILC, distribuzione dei redditi e rischio di povertà",
      note: "Serie esterna dichiarata: non proviene da BDAP. Eurostat pubblica in forma armonizzata l’indagine europea sul reddito e le condizioni di vita (EU-SILC), che per l’Italia conduce ISTAT. L’anno è quello dell’indagine: i redditi sono quelli dell’anno prima.",
      url: "https://ec.europa.eu/eurostat/databrowser/",
      retrievedAt,
      datasets
    },
    coverage: { startYear: Math.min(...firsts), latestYear: Math.max(...lasts) },
    ratio: { italy, eu27: pointsFor(ratioRows, EU27), countries },
    shares,
    meanIncome,
    poverty: { italy: povertyItaly, eu27: pointsFor(povertyRows, EU27) },
    threshold
  };
  validateSnapshot(snapshot);
  return snapshot;
}

// La tolleranza fra le quote pubblicate (a un decimale) e i totali: cinque arrotondamenti di 0,05.
export const SHARE_SUM_TOLERANCE = 0.3;
// Il rapporto S80/S20 è calcolato da Eurostat sui valori non arrotondati: QU5/QU1 sulle quote a un
// decimale gli si avvicina entro qualche punto percentuale, non di più.
export const RATIO_TOLERANCE = 0.04;

// Prima di scrivere: quote fra 0 e 100 che sommano 100 in ogni anno, un rapporto S80/S20 maggiore di
// 1 e vicino a QU5/QU1, medie e soglie positive (la famiglia di quattro persone sopra la persona
// sola), l'UE-27 presente, i 27 Stati con almeno un anno, l'Italia nella serie dei paesi uguale alla
// sua serie e nessun anno ECHP. Uno snapshot che non passa non sostituisce quello buono.
export function validateSnapshot(snapshot: InequalitySnapshot): void {
  const fail = (reason: string): never => {
    throw new SnapshotShapeError(OUTPUT, reason);
  };
  const percent = (points: readonly InequalityPoint[]): boolean => points.every(point => point.value >= 0 && point.value <= 100);
  if (![snapshot.poverty.italy, snapshot.poverty.eu27, ...QUINTILES.map(code => snapshot.shares[code])].every(percent))
    fail("Quota fuori dall’intervallo 0-100");
  const ratios = [snapshot.ratio.italy, snapshot.ratio.eu27, ...snapshot.ratio.countries.map(item => item.points)];
  if (!ratios.every(points => points.every(point => point.value > 1 && point.value < 20))) fail("Rapporto S80/S20 fuori misura");
  if (![snapshot.meanIncome, ...HOUSEHOLDS.map(code => snapshot.threshold[code])].every(points => points.length > 0 && points.every(point => point.value > 0)))
    fail("Reddito medio o soglia mancanti o non positivi");
  for (const single of snapshot.threshold.A1) {
    const family = snapshot.threshold.A2_CH2_LT14.find(point => point.year === single.year);
    if (family !== undefined && family.value <= single.value) fail(`Soglia della famiglia non sopra quella della persona sola nel ${single.year}`);
  }
  const shareYears = snapshot.shares.QU1.map(point => point.year);
  for (const year of shareYears) {
    const values = QUINTILES.map(code => snapshot.shares[code].find(point => point.year === year)?.value);
    if (values.some(value => value === undefined)) continue;
    const sum = values.reduce<number>((total, value) => total + (value ?? 0), 0);
    if (Math.abs(sum - 100) > SHARE_SUM_TOLERANCE) fail(`Le quote dei quinti del ${year} sommano ${sum}`);
    const ratio = snapshot.ratio.italy.find(point => point.year === year)?.value;
    const bottom = values[0];
    const top = values[4];
    if (ratio !== undefined && bottom !== undefined && top !== undefined && Math.abs(top / bottom / ratio - 1) > RATIO_TOLERANCE)
      fail(`S80/S20 del ${year} (${ratio}) lontano da QU5/QU1 (${top}/${bottom})`);
  }
  if (!snapshot.ratio.eu27.length || !snapshot.poverty.eu27.length) fail("Serie UE-27 mancante");
  if (snapshot.ratio.countries.length !== 27) fail("Gli Stati UE non sono 27");
  const empty = snapshot.ratio.countries.filter(item => !item.points.length).map(item => item.geo);
  if (empty.length) fail(`Stati senza rapporto S80/S20: ${empty.join(", ")}`);
  const italy = snapshot.ratio.countries.find(item => item.geo === "IT");
  if (JSON.stringify(italy?.points) !== JSON.stringify(snapshot.ratio.italy)) fail("Italia diversa fra serie e paesi");
  if (snapshot.coverage.startYear < FIRST_YEAR) fail("Anni ECHP nelle serie italiane");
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
  console.log(`Disuguaglianza: indagini ${snapshot.coverage.startYear}-${snapshot.coverage.latestYear} → ${output}`);
  return snapshot;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  syncInequality().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
