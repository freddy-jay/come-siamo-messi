// Spesa Statale Regionalizzata (BDAP, Ragioneria Generale dello Stato): la spesa
// del bilancio dello Stato attribuita a ogni regione, come la pubblica BDAP nella
// tavola "Territorio destinatario finale della spesa consolidata", un dataset per
// anno. Conserviamo le tre misure pubblicate (per abitante, valori assoluti in
// milioni, quota sul PIL regionale) per regioni, ripartizioni e Italia. È spesa
// dello Stato, non spesa pubblica: il perimetro è diverso dai Conti Pubblici
// Territoriali e i due snapshot restano separati apposta.
import { readFile, mkdir, writeFile, rename } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseDelimited } from "./sync-state-account.ts";

const OFFICIAL_HOST = /(^|\.)rgs\.mef\.gov\.it$/i;
const DEFAULT_CATALOG = fileURLToPath(new URL("../public/data/catalog.json", import.meta.url));
const DEFAULT_OUTPUT = fileURLToPath(new URL("../public/data/state-spending-regions.json", import.meta.url));

export const TITLE_PATTERN = /^(\d{4}) - Territorio destinatario finale della spesa consolidata - Spesa Statale Regionalizzata$/;
export const HEADER = ["Anno di Interesse", "Territorio", "Tipo Misura", "Importo"];
// Le misure pubblicate che teniamo; "per Kmq" resta fuori perché non risponde a
// nessuna domanda della pagina.
export const MEASURES = {
  perCapita: "Spesa Complessiva - per abitante (Euro)",
  total: "Spesa Complessiva - Valori Assoluti (mln)",
  gdpShare: "Spesa Complessiva - in rapporto al PIL (%)"
};
export const AREAS = ["NORD-OVEST", "NORD-EST", "CENTRO", "SUD", "ISOLE"];
export const COUNTRY = "ITALIA";
export const REGION_COUNT = 20;

export function officialDataUrl(value) {
  const url = new URL(value);
  if (url.protocol !== "https:" || !OFFICIAL_HOST.test(url.hostname) || url.port || url.username || url.password) {
    throw new Error(`Fonte non ufficiale rifiutata: ${url.origin}${url.pathname}`);
  }
  return url;
}

// Dal catalogo BDAP: un dataset per anno, con la risorsa CSV e la data in cui la
// fonte dichiara di aver osservato i dati ("Dati osservati al gg/mm/aaaa").
export function selectDatasets(catalog) {
  const selected = [];
  for (const dataset of catalog.datasets ?? []) {
    const match = TITLE_PATTERN.exec(dataset.title ?? "");
    if (!match) continue;
    const csv = (dataset.resources ?? []).find(resource => /^csv$/i.test(resource.format ?? ""));
    if (!csv) throw new Error(`Manca la risorsa CSV per ${dataset.title}`);
    const observed = /Dati osservati al (\d{2})\/(\d{2})\/(\d{4})/.exec(dataset.description ?? "");
    selected.push({
      year: Number(match[1]),
      id: dataset.id ?? null,
      title: dataset.title,
      url: officialDataUrl(csv.url).href,
      observedAt: observed ? `${observed[3]}-${observed[2]}-${observed[1]}` : null
    });
  }
  selected.sort((a, b) => a.year - b.year);
  const years = selected.map(item => item.year);
  if (new Set(years).size !== years.length) throw new Error("Anni duplicati nella Spesa Statale Regionalizzata");
  if (!selected.length) throw new Error("Nessun dataset di Spesa Statale Regionalizzata nel catalogo");
  return selected;
}

// Alcune annate (2008 compresa) chiudono ogni riga con un ";" in più: il campo
// vuoto finale non è un dato e viene tolto prima di ogni controllo.
const trimTrailing = cells => {
  const copy = [...cells];
  while (copy.length && copy.at(-1) === "") copy.pop();
  return copy;
};

export function parseRegionalSpending(text, year) {
  const rows = parseDelimited(text).map(trimTrailing);
  const header = rows[0] ?? [];
  if (header.join("|") !== HEADER.join("|")) throw new Error(`Intestazione inattesa per il ${year}: ${header.join(";")}`);
  const wanted = new Map(Object.entries(MEASURES).map(([id, label]) => [label, id]));
  const parsed = [];
  for (const [index, cells] of rows.slice(1).entries()) {
    if (cells.length !== HEADER.length) throw new Error(`${year}, riga ${index + 2}: ${cells.length} campi invece di ${HEADER.length}`);
    const [rowYear, territory, measureLabel, valueRaw] = cells;
    if (Number(rowYear) !== year) throw new Error(`${year}, riga ${index + 2}: anno ${rowYear}`);
    const measure = wanted.get(measureLabel);
    if (!measure) continue;
    const value = Number(valueRaw);
    if (!territory || !/^-?\d+(\.\d+)?$/.test(valueRaw) || !Number.isFinite(value) || value < 0)
      throw new Error(`${year}, riga ${index + 2}: valore non riconosciuto (${cells.join(";")})`);
    parsed.push({ territory, measure, value });
  }
  if (!parsed.length) throw new Error(`${year}: nessuna riga utile`);
  return parsed;
}

export function territoryKind(name) {
  if (name === COUNTRY) return "country";
  if (AREAS.includes(name)) return "area";
  return "region";
}

export function buildSnapshot({ datasets, rowsByYear, retrievedAt = new Date().toISOString() }) {
  const territories = new Map();
  for (const dataset of datasets) {
    const rows = rowsByYear[dataset.year];
    if (!rows) throw new Error(`Mancano le righe del ${dataset.year}`);
    for (const row of rows) {
      if (!territories.has(row.territory))
        territories.set(row.territory, {
          name: row.territory,
          kind: territoryKind(row.territory),
          values: Object.fromEntries(Object.keys(MEASURES).map(id => [id, {}]))
        });
      const slot = territories.get(row.territory).values[row.measure];
      if (dataset.year in slot) throw new Error(`Valore duplicato: ${row.territory} ${row.measure} ${dataset.year}`);
      slot[dataset.year] = row.value;
    }
  }
  const snapshot = {
    source: {
      label: "BDAP · Ragioneria Generale dello Stato, Spesa Statale Regionalizzata",
      note: 'Spesa del bilancio dello Stato attribuita ai territori (quota regionalizzata, al netto degli interessi sul debito pubblico), come pubblicata da BDAP nella tavola "Territorio destinatario finale della spesa consolidata". È spesa dello Stato, non spesa pubblica: non comprende Regioni, enti locali e previdenza e non è confrontabile con i Conti Pubblici Territoriali.',
      catalogUrl: "https://bdap-opendata.rgs.mef.gov.it/",
      retrievedAt,
      datasets
    },
    years: datasets.map(dataset => dataset.year),
    measures: MEASURES,
    territories: [...territories.values()].sort((a, b) => a.name.localeCompare(b.name, "it"))
  };
  validateSnapshot(snapshot);
  return snapshot;
}

export function validateSnapshot(snapshot) {
  if (!snapshot.source?.retrievedAt || !Number.isFinite(Date.parse(snapshot.source.retrievedAt))) throw new Error("Data di acquisizione mancante");
  if (!snapshot.source.note?.includes("spesa dello Stato, non spesa pubblica")) throw new Error("Il perimetro va dichiarato");
  if (!Array.isArray(snapshot.source.datasets) || !snapshot.source.datasets.length) throw new Error("Dataset di origine mancanti");
  for (const dataset of snapshot.source.datasets) {
    officialDataUrl(dataset.url);
    if (!TITLE_PATTERN.test(dataset.title) || Number(TITLE_PATTERN.exec(dataset.title)[1]) !== dataset.year)
      throw new Error(`Dataset incoerente: ${dataset.title}`);
    if (dataset.observedAt !== null && !/^\d{4}-\d{2}-\d{2}$/.test(dataset.observedAt))
      throw new Error(`Data di osservazione non valida: ${dataset.observedAt}`);
  }
  const years = snapshot.years;
  if (!Array.isArray(years) || years.length < 5 || years.some((year, index) => index && year !== years[index - 1] + 1)) throw new Error("Anni non contigui");
  if (JSON.stringify(snapshot.measures) !== JSON.stringify(MEASURES)) throw new Error("Misure inattese");
  const regions = snapshot.territories.filter(territory => territory.kind === "region");
  const country = snapshot.territories.find(territory => territory.kind === "country");
  if (regions.length !== REGION_COUNT || !country) throw new Error(`Territori inattesi: ${regions.length} regioni, Italia ${country ? "presente" : "assente"}`);
  for (const territory of snapshot.territories) {
    if (territoryKind(territory.name) !== territory.kind) throw new Error(`Tipo di territorio incoerente: ${territory.name}`);
    for (const measure of Object.keys(MEASURES)) {
      const values = territory.values[measure];
      if (!values || typeof values !== "object") throw new Error(`Misura mancante: ${territory.name} ${measure}`);
      for (const [year, value] of Object.entries(values)) {
        if (!years.includes(Number(year)) || !Number.isFinite(value) || value < 0) throw new Error(`Valore non valido: ${territory.name} ${measure} ${year}`);
      }
      if (territory.kind !== "area") for (const year of years) if (!(year in values)) throw new Error(`Manca ${measure} per ${territory.name} nel ${year}`);
    }
  }
}

async function fetchCsv(value, fetchImpl = fetch, attempt = 1) {
  const url = officialDataUrl(value);
  try {
    const response = await fetchImpl(url, { redirect: "manual", signal: AbortSignal.timeout(120_000) });
    if (!response.ok) throw new Error(`BDAP HTTP ${response.status} per ${url.pathname}`);
    return new TextDecoder("windows-1252").decode(await response.arrayBuffer());
  } catch (error) {
    if (attempt >= 3) throw error;
    await new Promise(resolve => setTimeout(resolve, attempt * 2000));
    return fetchCsv(value, fetchImpl, attempt + 1);
  }
}

export async function syncStateSpendingRegions({ catalogPath = DEFAULT_CATALOG, output = DEFAULT_OUTPUT, fetchImpl = fetch } = {}) {
  const catalog = JSON.parse(await readFile(catalogPath, "utf8"));
  const datasets = selectDatasets(catalog);
  const rowsByYear = {};
  for (const dataset of datasets) {
    rowsByYear[dataset.year] = parseRegionalSpending(await fetchCsv(dataset.url, fetchImpl), dataset.year);
    console.log(`BDAP Spesa Statale Regionalizzata: ${dataset.year} (${rowsByYear[dataset.year].length} valori)`);
  }
  const snapshot = buildSnapshot({ datasets, rowsByYear });
  await mkdir(dirname(output), { recursive: true });
  const temporary = `${output}.${process.pid}.tmp`;
  await writeFile(temporary, JSON.stringify(snapshot) + "\n", "utf8");
  await rename(temporary, output);
  console.log(`Snapshot Spesa Statale Regionalizzata validato: ${output} (${snapshot.years[0]}-${snapshot.years.at(-1)})`);
  return snapshot;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await syncStateSpendingRegions();
}
