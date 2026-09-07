import { mkdir, writeFile, rename } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { GOVERNMENTS, GOVERNMENT_SOURCES } from "./sync-analyses.ts";
import { COUNTRIES } from "../src/site/europe-model.ts";

// "Come va l'Italia?": lavoro, crescita e pressione fiscale con i governi sullo sfondo.
// Fonte esterna a BDAP: Eurostat (API SDMX 2.1, CSV). Le fasce dei governi vengono dalla
// stessa lista di sync-analyses.mjs, così la cronologia è una sola in tutto il portale.
const API = "https://ec.europa.eu/eurostat/api/dissemination/sdmx/2.1/data/";
const OUTPUT = fileURLToPath(new URL("../public/data/come-va.json", import.meta.url));
export const AGGREGATES = ["EU27_2020", "EA21"];
export const GEOS = [...COUNTRIES, ...AGGREGATES];
export const SOURCE_DATASETS = [
  // Lavoro, solo Italia, trimestrale: occupati e disoccupati destagionalizzati, inattivi no
  // (Eurostat non pubblica la serie destagionalizzata degli inattivi).
  { id: "employed", code: "lfsi_emp_q", key: "Q.EMP_LFS.SA.T.Y15-64.THS_PER.IT", since: "2009", geo: "IT" },
  { id: "unemployed", code: "une_rt_q", key: "Q.SA.Y15-74.THS_PER.T.IT", since: "2009", geo: "IT" },
  { id: "inactive", code: "lfsq_igan", key: "Q.THS_PER.T.Y15-64.TOTAL.IT", since: "2009", geo: "IT" },
  // PIL a prezzi costanti, destagionalizzato, indice 2015 = 100: tutti i paesi.
  { id: "gdp", code: "namq_10_gdp", key: "Q.CLV_I15.SCA.B1GQ.", since: "2000" },
  // Pressione fiscale: imposte e contributi sociali in % del PIL, tutti i paesi, annuale.
  { id: "taxes", code: "gov_10a_taxag", key: "A.PC_GDP.S13.D2_D5_D91_D61_M_D995.", since: "1995" }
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
  ) {
    throw new Error(`URL Eurostat non ufficiale: ${url.origin}${url.pathname}`);
  }
  return url;
}

export function queryUrl(spec) {
  const url = officialEurostatUrl(`${API}${spec.code}/${spec.key}`);
  url.searchParams.set("format", "SDMX-CSV");
  url.searchParams.set("compressed", "false");
  url.searchParams.set("startPeriod", spec.since);
  return url.href;
}

// SDMX-CSV: una riga per osservazione, colonne fisse in testa (DATAFLOW, LAST UPDATE, …),
// poi le dimensioni, poi TIME_PERIOD, OBS_VALUE, OBS_FLAG. I valori mancanti restano fuori.
export function parseSdmxCsv(text) {
  const lines = text.replace(/^﻿/, "").trim().split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) throw new Error("CSV Eurostat vuoto");
  const header = lines[0].split(",").map(cell => cell.trim());
  const column = name => {
    const index = header.indexOf(name);
    if (index < 0) throw new Error(`Colonna ${name} mancante nel CSV Eurostat`);
    return index;
  };
  const geo = column("geo"),
    time = column("TIME_PERIOD"),
    value = column("OBS_VALUE"),
    updated = column("LAST UPDATE");
  const flag = header.indexOf("OBS_FLAG");
  return lines
    .slice(1)
    .map(line => {
      const cells = line.split(",");
      const number = cells[value] === undefined || cells[value] === "" ? null : Number(cells[value]);
      return {
        geo: cells[geo],
        period: cells[time],
        value: Number.isFinite(number) ? number : null,
        flag: flag < 0 ? "" : (cells[flag] ?? ""),
        updated: cells[updated]
      };
    })
    .filter(row => row.value !== null);
}

// "21/07/26 11:00:00" → "2026-07-21": la data di aggiornamento dichiarata da Eurostat.
export function isoUpdated(text) {
  const match = /^(\d{2})\/(\d{2})\/(\d{2}) /.exec(text ?? "");
  if (!match) throw new Error(`Data di aggiornamento Eurostat non riconosciuta: ${text}`);
  return `20${match[3]}-${match[2]}-${match[1]}`;
}

const isQuarter = period => /^\d{4}-Q[1-4]$/.test(period);
const isYear = period => /^\d{4}$/.test(period);

function table(rows, geos, periods) {
  const byGeo = new Map(geos.map(geo => [geo, new Map()]));
  for (const row of rows) byGeo.get(row.geo)?.set(row.period, row.value);
  return Object.fromEntries(geos.map(geo => [geo, periods.map(period => byGeo.get(geo).get(period) ?? null)]));
}

export function buildSnapshot(csvByDataset, retrievedAt = new Date().toISOString()) {
  const parsed = Object.fromEntries(
    SOURCE_DATASETS.map(spec => {
      const rows = parseSdmxCsv(csvByDataset[spec.id]).filter(row => row.period >= spec.since && (!spec.geo || row.geo === spec.geo));
      if (!rows.length) throw new Error(`Nessuna osservazione per ${spec.code}`);
      return [spec.id, rows];
    })
  );
  const quarters = ["employed", "unemployed", "inactive"].map(id => new Set(parsed[id].map(row => row.period)));
  const labourQuarters = [...quarters[0]].filter(q => quarters[1].has(q) && quarters[2].has(q) && isQuarter(q)).sort();
  const series = id => {
    const byPeriod = new Map(parsed[id].map(row => [row.period, row.value]));
    return labourQuarters.map(q => byPeriod.get(q));
  };
  const gdpQuarters = [...new Set(parsed.gdp.filter(row => row.geo === "IT").map(row => row.period))].filter(isQuarter).sort();
  const taxYears = [...new Set(parsed.taxes.filter(row => row.geo === "IT").map(row => row.period))].filter(isYear).sort();
  const snapshot = {
    source: {
      label: "Eurostat · European Commission",
      retrievedAt,
      datasets: SOURCE_DATASETS.map(spec => ({ id: spec.id, code: spec.code, apiUrl: queryUrl(spec), updated: isoUpdated(parsed[spec.id][0].updated) })),
      governments: GOVERNMENT_SOURCES
    },
    governments: GOVERNMENTS,
    geographies: GEOS,
    labour: { quarters: labourQuarters, employed: series("employed"), unemployed: series("unemployed"), inactive: series("inactive") },
    gdp: { quarters: gdpQuarters, series: table(parsed.gdp, GEOS, gdpQuarters) },
    taxes: { years: taxYears, series: table(parsed.taxes, GEOS, taxYears) }
  };
  validateSnapshot(snapshot);
  return snapshot;
}

export function validateSnapshot(snapshot) {
  if (!Number.isFinite(Date.parse(snapshot.source?.retrievedAt))) throw new Error("retrievedAt non valido");
  if (snapshot.source.datasets?.length !== SOURCE_DATASETS.length) throw new Error("Elenco dataset incompleto");
  for (const spec of SOURCE_DATASETS) {
    const dataset = snapshot.source.datasets.find(item => item.id === spec.id);
    if (!dataset || dataset.code !== spec.code || officialEurostatUrl(dataset.apiUrl).href !== queryUrl(spec) || !/^\d{4}-\d{2}-\d{2}$/.test(dataset.updated))
      throw new Error(`Fonte non valida: ${spec.id}`);
  }
  if (JSON.stringify(snapshot.source.governments) !== JSON.stringify(GOVERNMENT_SOURCES)) throw new Error("Fonti dei governi diverse da sync-analyses");
  if (JSON.stringify(snapshot.governments) !== JSON.stringify(GOVERNMENTS)) throw new Error("Cronologia dei governi diversa da sync-analyses");
  snapshot.governments.forEach((government, index) => {
    const next = snapshot.governments[index + 1];
    if (!Number.isFinite(Date.parse(government.start))) throw new Error(`Inizio non valido: ${government.id}`);
    if (next ? government.end !== next.start : government.end !== null) throw new Error(`I governi devono essere contigui: ${government.id}`);
  });
  const ordered = list => list.every((item, index) => index === 0 || list[index - 1] < item);
  const { labour, gdp, taxes } = snapshot;
  if (!labour.quarters.length || !labour.quarters.every(isQuarter) || !ordered(labour.quarters)) throw new Error("Trimestri del lavoro non validi");
  for (const key of ["employed", "unemployed", "inactive"]) {
    if (labour[key].length !== labour.quarters.length || !labour[key].every(value => Number.isFinite(value) && value > 0))
      throw new Error(`Serie ${key} incompleta`);
  }
  if (labour.quarters.length < 60 || labour.quarters[0] !== "2009-Q1") throw new Error("Copertura del lavoro cambiata");
  if (!gdp.quarters.every(isQuarter) || !ordered(gdp.quarters) || gdp.quarters.length < 100 || gdp.quarters[0] !== "2000-Q1")
    throw new Error("Trimestri del PIL non validi");
  if (!taxes.years.every(isYear) || !ordered(taxes.years) || taxes.years.length < 25 || taxes.years[0] !== "1995")
    throw new Error("Anni della pressione fiscale non validi");
  if (JSON.stringify(snapshot.geographies) !== JSON.stringify(GEOS)) throw new Error("Elenco dei paesi cambiato");
  for (const [name, block, periods] of [
    ["gdp", gdp.series, gdp.quarters],
    ["taxes", taxes.series, taxes.years]
  ]) {
    for (const geo of GEOS) {
      const values = block[geo];
      if (!Array.isArray(values) || values.length !== periods.length || !values.every(value => value === null || Number.isFinite(value)))
        throw new Error(`Serie ${name} non valida per ${geo}`);
    }
    if (block.IT.some(value => value === null) || block.EU27_2020.filter(value => value !== null).length < periods.length - 2)
      throw new Error(`Italia o UE-27 incompleta in ${name}`);
  }
}

export async function fetchOfficialText(value, fetchImpl = fetch) {
  const url = officialEurostatUrl(value);
  const response = await fetchImpl(url, { redirect: "error", signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`Eurostat HTTP ${response.status} per ${url.pathname}`);
  return response.text();
}

export async function syncComeVa({ output = OUTPUT, fetchImpl = fetch } = {}) {
  const csvByDataset = {};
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
    `Come va l'Italia: lavoro ${snapshot.labour.quarters.at(-1)}, PIL ${snapshot.gdp.quarters.at(-1)}, pressione fiscale ${snapshot.taxes.years.at(-1)} → ${output}`
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  syncComeVa().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
