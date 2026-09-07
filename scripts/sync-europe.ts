import { mkdir, writeFile, rename } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { COUNTRIES, AGGREGATES, FUNCTIONS, availableYears } from "../src/site/europe-model.ts";

const API = "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/";
const GEOS = [...COUNTRIES, ...AGGREGATES];
const OUTPUT = fileURLToPath(new URL("../public/data/europe.json", import.meta.url));
export const SOURCE_DATASETS = [
  ...["PC_GDP", "MIO_EUR"].map(unit => ({ id: `pensions_${unit}`, code: "spr_exp_pens", filters: { freq: "A", spdepb: "TOTAL", spdepm: "TOTAL", unit } })),
  ...["PC_GDP", "MIO_EUR"].map(unit => ({ id: `debt_${unit}`, code: "gov_10dd_edpt1", filters: { freq: "A", unit, sector: "S13", na_item: "GD" } })),
  ...["PC_GDP", "PC_TOT", "MIO_EUR"].map(unit => ({ id: `spending_${unit}`, code: "gov_10a_exp", filters: { freq: "A", unit, sector: "S13", na_item: "TE" } })),
  { id: "populationAverage", code: "demo_gind", filters: { freq: "A", indic_de: "AVG" } },
  { id: "populationJanuary", code: "demo_pjan", filters: { freq: "A", unit: "NR", age: "TOTAL", sex: "T" } }
];

export function officialEurostatUrl(value) {
  const url = new URL(value);
  if (
    url.protocol !== "https:" ||
    url.hostname !== "ec.europa.eu" ||
    url.port ||
    url.username ||
    url.password ||
    !url.pathname.startsWith(new URL(API).pathname)
  )
    throw new Error(`Non-official Eurostat API URL: ${url.origin}${url.pathname}`);
  return url;
}
function queryUrl(spec) {
  const url = officialEurostatUrl(API + spec.code);
  for (const [key, value] of Object.entries({ lang: "EN", ...spec.filters, sinceTimePeriod: "2000" })) url.searchParams.set(key, value);
  return url.href;
}
export async function fetchOfficialJson(value, fetchImpl = fetch) {
  let url = officialEurostatUrl(value);
  for (let redirects = 0; redirects <= 3; redirects++) {
    const response = await fetchImpl(url, { redirect: "manual", signal: AbortSignal.timeout(60_000) });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get("location");
      if (!location) throw new Error("Eurostat redirect without location");
      url = officialEurostatUrl(new URL(location, url));
      continue;
    }
    if (!response.ok) throw new Error(`Eurostat HTTP ${response.status}`);
    return response.json();
  }
  throw new Error("Too many Eurostat redirects");
}

export function decodeDataset(data, spec) {
  const expectedIds = [...Object.keys(spec.filters), ...(spec.code === "gov_10a_exp" ? ["cofog99"] : []), "geo", "time"];
  if (
    data.extension?.id?.toLowerCase() !== spec.code ||
    !Array.isArray(data.id) ||
    new Set(data.id).size !== data.id.length ||
    [...data.id].sort().join() !== expectedIds.sort().join() ||
    data.size?.length !== data.id.length
  )
    throw new Error(`Unexpected dimensions or dataset: ${spec.code}`);
  const codes = data.id.map((id, i) => {
    const index = data.dimension?.[id]?.category?.index;
    const size = data.size[i];
    if (
      !Number.isInteger(size) ||
      size < 1 ||
      !index ||
      Object.keys(index).length !== size ||
      [...Object.values(index)].sort((a, b) => a - b).some((v, j) => v !== j)
    )
      throw new Error(`Invalid dimension ${id}`);
    const ordered = Object.keys(index).sort((a, b) => index[a] - index[b]);
    if (spec.filters[id] && (ordered.length !== 1 || ordered[0] !== spec.filters[id])) throw new Error(`Unexpected filter ${id}`);
    return ordered;
  });
  if (!data.value || typeof data.value !== "object") throw new Error("Missing Eurostat values");
  const total = data.size.reduce((a, b) => a * b, 1);
  const entries = [...new Set([...Object.keys(data.value), ...Object.keys(data.status ?? {})])].sort((a, b) => Number(a) - Number(b));
  return entries.map(index => {
    let offset = Number(index);
    if (!Number.isInteger(offset) || offset < 0 || offset >= total) throw new Error("Invalid observation index");
    const dimensions = {};
    for (let i = data.id.length - 1; i >= 0; i--) {
      dimensions[data.id[i]] = codes[i][offset % data.size[i]];
      offset = Math.floor(offset / data.size[i]);
    }
    const value = data.value[index] ?? null,
      flag = data.status?.[index] ?? "";
    if ((value !== null && !Number.isFinite(value)) || typeof flag !== "string" || !/^[a-z ]*$/.test(flag) || !/^\d{4}$/.test(dimensions.time))
      throw new Error("Invalid observation value/flag/year");
    const metric =
      spec.code === "gov_10a_exp" ? dimensions.cofog99 : spec.code === "gov_10dd_edpt1" ? "debt" : spec.code === "spr_exp_pens" ? "pensions" : spec.id;
    return { metric, geo: dimensions.geo, year: Number(dimensions.time), value, flag };
  });
}

export function buildSnapshot(datasets) {
  const snapshot = { source: { label: "Eurostat · European Commission", retrievedAt: new Date().toISOString(), datasets: [] }, geographies: {}, series: {} };
  for (const spec of SOURCE_DATASETS) {
    const data = datasets[spec.id];
    const rows = decodeDataset(data, spec);
    for (const geo of GEOS) {
      const label = data.dimension.geo.category.label?.[geo];
      if (!(geo in data.dimension.geo.category.index) || !label) throw new Error(`Missing official geography: ${geo}`);
      if (snapshot.geographies[geo] && snapshot.geographies[geo] !== label) throw new Error(`Geography label mismatch: ${geo}`);
      snapshot.geographies[geo] = label;
    }
    snapshot.source.datasets.push({ id: spec.id, code: spec.code, apiUrl: queryUrl(spec), updated: data.updated, flags: data.extension?.status?.label ?? {} });
    for (const { metric, geo, year, value, flag } of rows) {
      if (!GEOS.includes(geo) || year < 2000 || (spec.code === "gov_10a_exp" && !FUNCTIONS.includes(metric))) continue;
      const unit = spec.filters.unit ?? "NR";
      snapshot.series[metric] ??= {};
      snapshot.series[metric][unit] ??= {};
      snapshot.series[metric][unit][geo] ??= {};
      snapshot.series[metric][unit][geo][year] = { value, flag };
    }
  }
  validateSnapshot(snapshot);
  return snapshot;
}

export function validateSnapshot(snapshot) {
  if (!snapshot.source?.retrievedAt || !Number.isFinite(Date.parse(snapshot.source.retrievedAt)) || snapshot.source.datasets?.length !== SOURCE_DATASETS.length)
    throw new Error("Invalid source metadata");
  for (const spec of SOURCE_DATASETS) {
    const source = snapshot.source.datasets.find(source => source.id === spec.id);
    if (!source || officialEurostatUrl(source.apiUrl).href !== queryUrl(spec) || source.code !== spec.code || !Number.isFinite(Date.parse(source.updated)))
      throw new Error("Invalid official source");
  }
  for (const geo of GEOS) if (!snapshot.geographies?.[geo]) throw new Error(`Missing geography ${geo}`);
  for (const [metric, units] of Object.entries(snapshot.series))
    for (const [unit, geos] of Object.entries(units))
      for (const [geo, years] of Object.entries(geos))
        for (const [year, cell] of Object.entries(years)) {
          if (
            !["debt", "pensions", "populationAverage", "populationJanuary", ...FUNCTIONS].includes(metric) ||
            !["PC_GDP", "PC_TOT", "MIO_EUR", "NR"].includes(unit) ||
            !GEOS.includes(geo) ||
            !/^\d{4}$/.test(year) ||
            (cell.value !== null && !Number.isFinite(cell.value)) ||
            typeof cell.flag !== "string"
          )
            throw new Error("Invalid snapshot observation");
        }
  for (const metric of ["debt", "pensions", ...FUNCTIONS]) {
    for (const unit of ["gdp", "perCapita", ...(["debt", "TOTAL", "pensions"].includes(metric) ? [] : ["spending"])]) {
      if (!availableYears(snapshot, metric, unit, GEOS).length) throw new Error(`No common EU coverage: ${metric}/${unit}`);
    }
  }
}

export async function syncEurope(output = OUTPUT) {
  const datasets = {};
  // A few bounded requests, not a browser-side API dependency.
  for (const spec of SOURCE_DATASETS) {
    datasets[spec.id] = await fetchOfficialJson(queryUrl(spec));
    console.log(`Eurostat: ${spec.id}`);
  }
  const snapshot = buildSnapshot(datasets);
  await mkdir(dirname(output), { recursive: true });
  const temporary = `${output}.${process.pid}.tmp`;
  await writeFile(temporary, JSON.stringify(snapshot) + "\n", "utf8");
  await rename(temporary, output);
  console.log(`Validated Eurostat snapshot: ${output}`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href)
  syncEurope().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
