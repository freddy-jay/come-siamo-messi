import { mkdir, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { type PublicSpendingSnapshot, SPENDING_SERIES, type SpendingSeries, type YearPair, type YearPoint } from "../src/site/types.ts";
import { SnapshotShapeError } from "./errors.ts";
import { isoUpdated, readSdmxCsv, type SdmxObservation } from "./sync-come-va.ts";
import { fetchOfficialText, officialEurostatUrl } from "./sync-inequality.ts";

// Dove vanno i soldi pubblici, Italia e UE-27 (/italia-in-numeri): la spesa di tutte le amministrazioni
// pubbliche, in milioni di euro, in totale e per alcune funzioni, più gli interessi pagati sul debito.
// Il controllo sull'host e la lettura sono quelli di sync-inequality.ts (solo l'API SDMX di Eurostat).
const API = "https://ec.europa.eu/eurostat/api/dissemination/sdmx/2.1/data/";
const OUTPUT = fileURLToPath(new URL("../public/data/public-spending.json", import.meta.url));
const EU27 = "EU27_2020";
const FIRST_YEAR = "2020";

interface SpendingSpec {
  readonly code: string;
  readonly key: string;
  readonly label: string;
}

const byFunction = (cofog: string, label: string): SpendingSpec => ({ code: "gov_10a_exp", key: `A.MIO_EUR.S13.${cofog}.TE.${EU27}+IT`, label });

// Le chiavi SDMX, verificate sull'API il 22 dicembre 2026: gov_10a_exp freq.unit.sector.cofog99.na_item.geo;
// gov_10a_main freq.unit.sector.na_item.geo.
export const SPENDING_DATASETS: Readonly<Record<SpendingSeries, SpendingSpec>> = {
  total: byFunction("TOTAL", "Spesa pubblica totale, milioni di euro"),
  oldAge: byFunction("GF1002", "Spesa pubblica per la vecchiaia, milioni di euro"),
  survivors: byFunction("GF1003", "Spesa pubblica per i superstiti, milioni di euro"),
  health: byFunction("GF07", "Spesa pubblica per la sanità, milioni di euro"),
  school: byFunction("GF09", "Spesa pubblica per l’istruzione, milioni di euro"),
  interest: { code: "gov_10a_main", key: `A.MIO_EUR.S13.D41PAY.${EU27}+IT`, label: "Interessi passivi delle amministrazioni pubbliche, milioni di euro" }
};

function queryUrl(spec: SpendingSpec): string {
  const url = officialEurostatUrl(`${API}${spec.code}/${spec.key}`);
  url.searchParams.set("format", "SDMX-CSV");
  url.searchParams.set("startPeriod", FIRST_YEAR);
  return url.href;
}

function pointsFor(rows: readonly SdmxObservation[], geo: string): YearPoint[] {
  return rows
    .filter(row => row.geo === geo && /^\d{4}$/.test(row.period))
    .map(row => ({ year: Number(row.period), value: row.value, flag: row.flag }))
    .sort((a, b) => a.year - b.year);
}

export function buildPublicSpending(csv: Readonly<Record<SpendingSeries, string>>, retrievedAt: string): PublicSpendingSnapshot {
  const read = (id: SpendingSeries): { readonly pair: YearPair; readonly updated: string } => {
    const rows = readSdmxCsv(csv[id]).rows;
    const [first] = rows;
    if (first === undefined) throw new SnapshotShapeError(OUTPUT, `Nessuna osservazione per ${id}`);
    return { pair: { italy: pointsFor(rows, "IT"), eu27: pointsFor(rows, EU27) }, updated: isoUpdated(first.updated) };
  };
  const series = {
    total: read("total"),
    oldAge: read("oldAge"),
    survivors: read("survivors"),
    health: read("health"),
    school: read("school"),
    interest: read("interest")
  };
  const snapshot: PublicSpendingSnapshot = {
    source: {
      label: "Eurostat · spesa pubblica per funzione e interessi sul debito",
      note: "Serie esterna dichiarata: non proviene da BDAP. Tutte le amministrazioni pubbliche (settore S13), milioni di euro.",
      url: "https://ec.europa.eu/eurostat/databrowser/",
      retrievedAt,
      datasets: SPENDING_SERIES.map(id => {
        const spec = SPENDING_DATASETS[id];
        return { id, code: spec.code, label: spec.label, apiUrl: queryUrl(spec), updated: series[id].updated };
      })
    },
    series: {
      total: series.total.pair,
      oldAge: series.oldAge.pair,
      survivors: series.survivors.pair,
      health: series.health.pair,
      school: series.school.pair,
      interest: series.interest.pair
    }
  };
  validatePublicSpending(snapshot);
  return snapshot;
}

// Prima di scrivere: ogni serie ha valori positivi, almeno un anno è comune a tutte, e in ogni anno le voci
// insieme non superano il totale (la pagina le disegna come parti di 100).
export function validatePublicSpending({ series }: PublicSpendingSnapshot): void {
  let common = 0;
  for (const { year } of series.total.italy) {
    const complete = (["italy", "eu27"] as const).map(geo => {
      const at = (id: SpendingSeries): number | undefined => series[id][geo].find(point => point.year === year)?.value;
      const total = at("total");
      const parts = SPENDING_SERIES.filter(id => id !== "total").map(at);
      if ([total, ...parts].some(value => value !== undefined && !(value > 0))) throw new SnapshotShapeError(OUTPUT, `Valore non positivo nel ${String(year)}`);
      if (total === undefined || parts.includes(undefined)) return false;
      if (parts.reduce<number>((sum, value) => sum + (value ?? 0), 0) >= total)
        throw new SnapshotShapeError(OUTPUT, `Nel ${String(year)} le voci superano il totale`);
      return true;
    });
    if (complete.every(Boolean)) common += 1;
  }
  if (common === 0) throw new SnapshotShapeError(OUTPUT, "Nessun anno ha tutte le serie");
}

export async function syncPublicSpending(fetchImpl: typeof fetch = fetch, output = OUTPUT): Promise<PublicSpendingSnapshot> {
  const read = async (id: SpendingSeries): Promise<string> => fetchOfficialText(queryUrl(SPENDING_DATASETS[id]), fetchImpl);
  const [total, oldAge, survivors, health, school, interest] = await Promise.all([
    read("total"),
    read("oldAge"),
    read("survivors"),
    read("health"),
    read("school"),
    read("interest")
  ]);
  const snapshot = buildPublicSpending({ total, oldAge, survivors, health, school, interest }, new Date().toISOString());
  await mkdir(dirname(output), { recursive: true });
  const temporary = `${output}.${String(process.pid)}.tmp`;
  await writeFile(temporary, `${JSON.stringify(snapshot)}\n`, "utf8");
  await rename(temporary, output);
  console.log(`Spesa pubblica per funzione: fino al ${String(snapshot.series.total.italy.at(-1)?.year ?? "")} → ${output}`);
  return snapshot;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  syncPublicSpending().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
