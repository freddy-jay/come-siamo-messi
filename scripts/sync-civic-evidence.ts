import { mkdir, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { COUNTRIES } from "../src/site/europe-model.ts";
import { isCivicEvidenceSnapshot, type CivicEvidenceSnapshot, type CivicSpec, CIVIC_METRIC_SPECS as CIVIC_SPECS, type CivicSeries } from "../src/site/types.ts";
import { SnapshotShapeError } from "./errors.ts";
import { decodeDataset, fetchOfficialJson, officialEurostatUrl, type FetchLike } from "./sync-europe.ts";

const OUTPUT = fileURLToPath(new URL("../public/data/civic-evidence.json", import.meta.url));
const API = "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/";
const GEOS: readonly string[] = [...COUNTRIES, "EU27_2020"];

function queryUrl(spec: CivicSpec): string {
  const url = officialEurostatUrl(API + spec.code);
  for (const [key, value] of Object.entries({ lang: "EN", ...spec.filters, sinceTimePeriod: "2015" })) url.searchParams.set(key, value);
  return url.href;
}

export function buildCivicSeries(spec: CivicSpec, data: unknown): CivicSeries {
  if (typeof data !== "object" || data === null || !("updated" in data) || typeof data.updated !== "string" || !Number.isFinite(Date.parse(data.updated)))
    throw new SnapshotShapeError(OUTPUT, `Missing update date: ${spec.id}`);
  const rows = decodeDataset(data, spec);
  if (rows.length === 0 || !rows.some(row => row.geo === "IT" && row.value !== null))
    throw new SnapshotShapeError(OUTPUT, `Empty source or missing numeric Italy observation: ${spec.id}`);
  const observations = rows.filter(row => GEOS.includes(row.geo)).map(row => ({ geo: row.geo, year: row.year, value: row.value, flag: row.flag }));
  return { id: spec.id, code: spec.code, unit: spec.unit, filters: spec.filters, apiUrl: queryUrl(spec), updated: data.updated, observations };
}

export async function syncCivicEvidence(output: string = OUTPUT, fetchImpl: FetchLike = fetch): Promise<void> {
  const series: CivicSeries[] = [];
  for (const spec of CIVIC_SPECS) {
    const data = await fetchOfficialJson(queryUrl(spec), fetchImpl);
    series.push(buildCivicSeries(spec, data));
    console.log(`Eurostat: ${spec.id}`);
  }
  const snapshot: CivicEvidenceSnapshot = { source: { label: "Eurostat", retrievedAt: new Date().toISOString() }, series };
  if (!isCivicEvidenceSnapshot(snapshot)) throw new SnapshotShapeError(OUTPUT, "Invalid civic evidence snapshot");
  await mkdir(dirname(output), { recursive: true });
  const temporary = `${output}.${process.pid}.tmp`;
  await writeFile(temporary, JSON.stringify(snapshot) + "\n", "utf8");
  await rename(temporary, output);
  console.log(`Validated Eurostat snapshot: ${output}`);
}

const entryPoint = process.argv[1];
if (entryPoint && import.meta.url === pathToFileURL(resolve(entryPoint)).href)
  syncCivicEvidence().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
