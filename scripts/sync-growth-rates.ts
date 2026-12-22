import { mkdir, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { COUNTRIES } from "../src/site/europe-model.ts";
import type { AnnualSeries, GrowthRatesSnapshot } from "../src/site/types.ts";
import { SnapshotShapeError } from "./errors.ts";
import { isoUpdated, readSdmxCsv, type SdmxObservation } from "./sync-come-va.ts";
import { fetchOfficialText, officialEurostatUrl } from "./sync-inequality.ts";

// Il PIL reale per abitante (Italia, UE-27 e i 27 paesi) e per ora lavorata (Italia e UE-27), per anno,
// per /crescita. Il controllo sull'host e la lettura sono quelli di sync-inequality.ts (solo l'API SDMX
// di Eurostat).
const API = "https://ec.europa.eu/eurostat/api/dissemination/sdmx/2.1/data/";
const OUTPUT = fileURLToPath(new URL("../public/data/growth-rates.json", import.meta.url));
const FIRST_YEAR = 2000;
const PAIR = ["IT", "EU27_2020"] as const;
const GEOS: readonly string[] = [...COUNTRIES, "EU27_2020"];

// Le chiavi SDMX, verificate sull'API il 22 dicembre 2026: nama_10_pc freq.unit.na_item.geo, euro a prezzi
// del 2020 per abitante; nama_10_lp_ulc freq.unit.na_item.geo, prodotto reale per ora lavorata, 2020 = 100.
export const RATE_DATASETS = [
  { id: "perPerson", code: "nama_10_pc", key: "A.CLV20_EUR_HAB.B1GQ.", geos: GEOS, label: "PIL per abitante a prezzi del 2020, euro" },
  { id: "perHour", code: "nama_10_lp_ulc", key: "A.I20.RLPR_HW.", geos: PAIR, label: "Prodotto reale per ora lavorata, indice 2020 = 100" }
] as const;
type RateId = (typeof RATE_DATASETS)[number]["id"];

function queryUrl(spec: (typeof RATE_DATASETS)[number]): string {
  const url = officialEurostatUrl(`${API}${spec.code}/${spec.key}${spec.geos.join("+")}`);
  url.searchParams.set("format", "SDMX-CSV");
  url.searchParams.set("startPeriod", String(FIRST_YEAR));
  return url.href;
}

function seriesFor(rows: readonly SdmxObservation[], geos: readonly string[], years: readonly number[]): Readonly<Record<string, AnnualSeries>> {
  return Object.fromEntries(
    geos.map((geo): [string, AnnualSeries] => {
      const mine = new Map(rows.filter(row => row.geo === geo).map((row): [string, SdmxObservation] => [row.period, row]));
      const flags = Object.fromEntries(
        years.flatMap((year): [string, string][] => {
          const flag = mine.get(String(year))?.flag.trim() ?? "";
          return flag === "" ? [] : [[String(year), flag]];
        })
      );
      return [geo, { values: years.map(year => mine.get(String(year))?.value ?? null), flags }];
    })
  );
}

export function buildGrowthRates(csv: Readonly<Record<RateId, string>>, retrievedAt: string): GrowthRatesSnapshot {
  const parsed = { perPerson: readSdmxCsv(csv.perPerson), perHour: readSdmxCsv(csv.perHour) };
  for (const [name, { skipped }] of Object.entries(parsed))
    if (skipped > 0) console.warn(`${name}: ${String(skipped)} righe incomplete saltate nel CSV Eurostat.`);
  const rows = { perPerson: parsed.perPerson.rows, perHour: parsed.perHour.rows };
  const last = Math.max(FIRST_YEAR, ...rows.perPerson.map(row => Number(row.period)).filter(Number.isInteger));
  const years = Array.from({ length: last - FIRST_YEAR + 1 }, (_, index) => FIRST_YEAR + index);
  const snapshot: GrowthRatesSnapshot = {
    source: {
      label: "Eurostat · PIL reale per abitante e per ora lavorata",
      note: "Serie esterna dichiarata: non proviene da BDAP. Le variazioni fra due anni sono calcoli del portale.",
      url: "https://ec.europa.eu/eurostat/databrowser/",
      retrievedAt,
      datasets: RATE_DATASETS.map(spec => {
        const [first] = rows[spec.id];
        if (first === undefined) throw new SnapshotShapeError(OUTPUT, `Nessuna osservazione per ${spec.code}`);
        return { id: spec.id, code: spec.code, label: spec.label, apiUrl: queryUrl(spec), updated: isoUpdated(first.updated) };
      })
    },
    years,
    perPerson: seriesFor(rows.perPerson, GEOS, years),
    perHour: seriesFor(rows.perHour, PAIR, years)
  };
  validateGrowthRates(snapshot);
  return snapshot;
}

// Prima di scrivere: anni di fila, una serie per ogni paese, valori positivi, e il primo anno di tutti,
// perché ogni variazione parte da lì. Italia e UE-27 non hanno buchi, salvo un ultimo anno non ancora uscito.
export function validateGrowthRates({ years, perPerson, perHour }: GrowthRatesSnapshot): void {
  if (years.length < 20 || years.some((year, index) => year !== FIRST_YEAR + index)) throw new SnapshotShapeError(OUTPUT, "Anni non validi");
  for (const [name, block, geos] of [
    ["per abitante", perPerson, GEOS],
    ["per ora", perHour, PAIR]
  ] as const) {
    for (const geo of geos) {
      const values = block[geo]?.values ?? [];
      if (values.length !== years.length || values[0] == null || values.some(value => value !== null && !(value > 0)))
        throw new SnapshotShapeError(OUTPUT, `Serie ${name} non valida per ${geo}`);
      if (PAIR.some(item => item === geo) && values.slice(0, -1).some(value => value === null))
        throw new SnapshotShapeError(OUTPUT, `Manca un anno nella serie ${name} per ${geo}`);
    }
  }
}

export async function syncGrowthRates(fetchImpl: typeof fetch = fetch, output = OUTPUT): Promise<GrowthRatesSnapshot> {
  const [perPerson, perHour] = await Promise.all(RATE_DATASETS.map(async spec => fetchOfficialText(queryUrl(spec), fetchImpl)));
  if (perPerson === undefined || perHour === undefined) throw new SnapshotShapeError(output, "Una serie non è arrivata");
  const snapshot = buildGrowthRates({ perPerson, perHour }, new Date().toISOString());
  await mkdir(dirname(output), { recursive: true });
  const temporary = `${output}.${String(process.pid)}.tmp`;
  await writeFile(temporary, `${JSON.stringify(snapshot)}\n`, "utf8");
  await rename(temporary, output);
  console.log(`PIL per abitante e per ora lavorata: fino al ${String(snapshot.years.at(-1) ?? "")} → ${output}`);
  return snapshot;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  syncGrowthRates().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
