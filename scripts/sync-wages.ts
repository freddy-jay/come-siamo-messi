import { mkdir, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { WagePoint, WagesSnapshot } from "../src/site/types.ts";
import { SnapshotShapeError } from "./errors.ts";
import { isoUpdated, readSdmxCsv, type SdmxObservation } from "./sync-come-va.ts";
import { fetchOfficialText, officialEurostatUrl } from "./sync-inequality.ts";

// Gli stipendi e i prezzi, Italia e UE-27 (/italia-in-numeri): lo stipendio medio annuo lordo dei
// dipendenti, come se tutti lavorassero a tempo pieno, e l'indice armonizzato dei prezzi al consumo.
// Il controllo sull'host e la lettura sono quelli di sync-inequality.ts (solo l'API SDMX di Eurostat).
const API = "https://ec.europa.eu/eurostat/api/dissemination/sdmx/2.1/data/";
const OUTPUT = fileURLToPath(new URL("../public/data/wages.json", import.meta.url));
const EU27 = "EU27_2020";

// Le chiavi SDMX, verificate sull'API il 22 dicembre 2026: nama_10_fte freq.unit.geo, in euro;
// prc_hicp_aind freq.unit.coicop.geo, media annua dell'indice generale (2015 = 100).
export const WAGE_DATASETS = [
  { id: "wages", code: "nama_10_fte", key: `A.EUR.${EU27}+IT`, label: "Stipendio medio annuo lordo per dipendente, equivalente a tempo pieno, euro" },
  { id: "prices", code: "prc_hicp_aind", key: `A.INX_A_AVG.CP00.${EU27}+IT`, label: "Indice armonizzato dei prezzi al consumo, media annua, 2015 = 100" }
] as const;
type WageDatasetId = (typeof WAGE_DATASETS)[number]["id"];

function queryUrl(spec: (typeof WAGE_DATASETS)[number]): string {
  const url = officialEurostatUrl(`${API}${spec.code}/${spec.key}`);
  url.searchParams.set("format", "SDMX-CSV");
  return url.href;
}

function pointsFor(rows: readonly SdmxObservation[], geo: string): WagePoint[] {
  return rows
    .filter(row => row.geo === geo && /^\d{4}$/.test(row.period))
    .map(row => ({ year: Number(row.period), value: row.value, flag: row.flag }))
    .sort((a, b) => a.year - b.year);
}

export function buildWages(csv: Readonly<Record<WageDatasetId, string>>, retrievedAt: string): WagesSnapshot {
  const rows = { wages: readSdmxCsv(csv.wages).rows, prices: readSdmxCsv(csv.prices).rows };
  const snapshot: WagesSnapshot = {
    source: {
      label: "Eurostat · stipendi medi e prezzi al consumo",
      note: "Serie esterna dichiarata: non proviene da BDAP. Lo stipendio è lordo e medio, contato come se tutti i dipendenti lavorassero a tempo pieno.",
      url: "https://ec.europa.eu/eurostat/databrowser/",
      retrievedAt,
      datasets: WAGE_DATASETS.map(spec => {
        const [first] = rows[spec.id];
        if (first === undefined) throw new SnapshotShapeError(OUTPUT, `Nessuna osservazione per ${spec.code}`);
        return { id: spec.id, code: spec.code, label: spec.label, apiUrl: queryUrl(spec), updated: isoUpdated(first.updated) };
      })
    },
    wages: { italy: pointsFor(rows.wages, "IT"), eu27: pointsFor(rows.wages, EU27) },
    prices: { italy: pointsFor(rows.prices, "IT"), eu27: pointsFor(rows.prices, EU27) }
  };
  validateWages(snapshot);
  return snapshot;
}

// Prima di scrivere: valori positivi, anni di fila senza buchi, e per ogni anno di stipendi dell'UE anche
// i prezzi e i valori italiani, perché la pagina li divide.
export function validateWages({ wages, prices }: WagesSnapshot): void {
  const series = [wages.italy, wages.eu27, prices.italy, prices.eu27];
  for (const points of series) {
    if (points.length < 2 || points.some(point => !(point.value > 0))) throw new SnapshotShapeError(OUTPUT, "Serie corta o con valori non positivi");
    if (points.some((point, index) => index > 0 && point.year !== (points[index - 1]?.year ?? 0) + 1))
      throw new SnapshotShapeError(OUTPUT, "Manca un anno in mezzo a una serie");
  }
  for (const { year } of wages.eu27)
    if (!series.every(points => points.some(point => point.year === year))) throw new SnapshotShapeError(OUTPUT, `Il ${String(year)} non ha tutte le serie`);
}

export async function syncWages(fetchImpl: typeof fetch = fetch, output = OUTPUT): Promise<WagesSnapshot> {
  const [wages, prices] = await Promise.all(WAGE_DATASETS.map(async spec => fetchOfficialText(queryUrl(spec), fetchImpl)));
  if (wages === undefined || prices === undefined) throw new SnapshotShapeError(output, "Una serie non è arrivata");
  const snapshot = buildWages({ wages, prices }, new Date().toISOString());
  await mkdir(dirname(output), { recursive: true });
  const temporary = `${output}.${String(process.pid)}.tmp`;
  await writeFile(temporary, `${JSON.stringify(snapshot)}\n`, "utf8");
  await rename(temporary, output);
  console.log(`Stipendi e prezzi: fino al ${String(snapshot.wages.italy.at(-1)?.year ?? "")} → ${output}`);
  return snapshot;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  syncWages().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
