// Conti Pubblici Territoriali (CPT): entrate e spese del settore pubblico in ogni
// regione, pubblicati dalla Presidenza del Consiglio dei Ministri (Dipartimento per
// le politiche di coesione). NON è una fonte BDAP: è la fonte esterna dichiarata
// della pagina "Regioni". Qui scarichiamo solo le due tavole dei totali per
// tipologia di amministrazione (universo PA consolidato) e conserviamo i valori
// come pubblicati, in milioni di euro. Il residuo fiscale (entrate meno spese) NON
// è in questo file: lo calcola la pagina e lo dichiara come calcolo del portale.
import { mkdir, writeFile, rename } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const DEFAULT_OUTPUT = fileURLToPath(new URL("../public/data/territorial-accounts.json", import.meta.url));

export const OFFICIAL_HOST = /(^|\.)politichecoesione\.governo\.it$/i;
export const CATALOG_URL =
  "https://politichecoesione.governo.it/it/politica-di-coesione/misurazione-valutazione-e-trasparenza/la-misurazione-delle-politiche-di-coesione/conti-pubblici-territoriali-cpt/i-dati/catalogo-open-cpt/";
export const METHOD_URL =
  "https://politichecoesione.governo.it/it/politica-di-coesione/misurazione-valutazione-e-trasparenza/la-misurazione-delle-politiche-di-coesione/conti-pubblici-territoriali-cpt/";
// Note legali del sito (verificate il 2026-09-07): contenuti con licenza CC BY 3.0 IT,
// riutilizzabili citando la fonte e, ove possibile, l'indirizzo della pagina originale.
export const LICENSE = {
  name: "CC BY 3.0 IT",
  url: "http://creativecommons.org/licenses/by/3.0/it/legalcode",
  termsUrl: "https://politichecoesione.governo.it/it/note-legali/"
};

// Le due tavole del catalogo open CPT con i totali per tipologia di soggetto.
// Gli indirizzi dei file cambiano quando il Dipartimento ripubblica il catalogo:
// aggiornare qui, mai accettare indirizzi letti dai dati.
export const SOURCE_FILES = [
  {
    id: "revenue",
    code: "EN_PA_TS_CETOT",
    url: "https://politichecoesione.governo.it/media/qmdjfuxf/en_pa_ts_cetot.csv",
    categoryColumn: "Categoria Entrate",
    category: "E - 163 - TOTALE ENTRATE",
    valueColumn: "E - Consolidato PA"
  },
  {
    id: "spending",
    code: "SP_PA_TS_CETOT",
    url: "https://politichecoesione.governo.it/media/iw1jis2a/sp_pa_ts_cetot.csv",
    categoryColumn: "Categoria Spese",
    category: "S - 445 - TOTALE SPESA",
    valueColumn: "S - Consolidato PA"
  }
];

export const LEVELS = {
  "Amministrazioni Centrali": "central",
  "Amministrazioni Regionali": "regional",
  "Amministrazioni Locali": "local"
};
export const LEVEL_IDS = ["central", "regional", "local"];

// I 21 territori dei CPT: 19 regioni più le due province autonome (il codice 04,
// Trentino-Alto Adige, non esiste perché è sostituito da 21 e 22).
export const REGION_CODES = ["01", "02", "03", "05", "06", "07", "08", "09", "10", "11", "12", "13", "14", "15", "16", "17", "18", "19", "20", "21", "22"];
export const FIRST_YEAR = 2000;

export function officialCptUrl(value) {
  const url = new URL(value);
  if (url.protocol !== "https:" || !OFFICIAL_HOST.test(url.hostname) || url.port || url.username || url.password) {
    throw new Error(`Fonte non ufficiale rifiutata: ${url.origin}${url.pathname}`);
  }
  return url;
}

export async function fetchOfficialText(value, fetchImpl = fetch) {
  let url = officialCptUrl(value);
  for (let redirects = 0; redirects <= 3; redirects += 1) {
    const response = await fetchImpl(url, { redirect: "manual", signal: AbortSignal.timeout(120_000) });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get("location");
      if (!location) throw new Error("Redirect CPT senza destinazione");
      url = officialCptUrl(new URL(location, url));
      continue;
    }
    if (!response.ok) throw new Error(`CPT HTTP ${response.status} per ${url.pathname}`);
    const text = new TextDecoder("utf-8", { fatal: true }).decode(await response.arrayBuffer());
    return text;
  }
  throw new Error("Troppi redirect CPT");
}

// I CSV del catalogo CPT: separatore ";", decimali con la virgola, nessuna
// virgoletta. Restituisce righe {macro, code, name, level, year, value}; le righe
// vuote (il file delle entrate ne contiene una) vengono ignorate, ogni altra
// anomalia è un errore: meglio nessuno snapshot che uno snapshot sbagliato.
export function parseCptCsv(text, spec) {
  const lines = text.split(/\r?\n/);
  const header = lines[0].split(";").map(cell => cell.trim());
  const expected = ["Territorio", "Regione per Dettaglio", "Tipologia di Soggetti", spec.categoryColumn, "Anno", spec.valueColumn];
  if (header.join("|") !== expected.join("|")) throw new Error(`Intestazione inattesa in ${spec.code}: ${header.join(";")}`);
  const rows = [];
  for (const [index, line] of lines.slice(1).entries()) {
    const cells = line.split(";").map(cell => cell.trim());
    if (cells.every(cell => cell === "")) continue;
    if (cells.length !== expected.length) throw new Error(`${spec.code}, riga ${index + 2}: ${cells.length} campi invece di ${expected.length}`);
    const [macroRaw, regionRaw, levelRaw, category, yearRaw, valueRaw] = cells;
    if (category !== spec.category) throw new Error(`${spec.code}, riga ${index + 2}: categoria "${category}" invece di "${spec.category}"`);
    const region = regionRaw.match(/^(\d{2}) - (.+)$/);
    const macro = macroRaw.match(/^\d{2} - (.+)$/);
    const level = LEVELS[levelRaw];
    const year = Number(yearRaw);
    const value = Number(valueRaw.replace(",", "."));
    if (!region || !macro || !level || !/^\d{4}$/.test(yearRaw) || !/^-?\d+(,\d+)?$/.test(valueRaw) || !Number.isFinite(value)) {
      throw new Error(`${spec.code}, riga ${index + 2}: valori non riconosciuti (${line})`);
    }
    rows.push({ macro: macro[1], code: region[1], name: region[2], level, year, value });
  }
  if (!rows.length) throw new Error(`${spec.code}: nessuna riga di dati`);
  return rows;
}

export function buildSnapshot({ revenueRows, spendingRows, retrievedAt = new Date().toISOString() }) {
  const years = [...new Set([...revenueRows, ...spendingRows].map(row => row.year))].sort((a, b) => a - b);
  const regions = new Map();
  const ensure = row => {
    if (!regions.has(row.code))
      regions.set(row.code, { code: row.code, name: row.name, macro: row.macro, revenue: emptySeries(years), spending: emptySeries(years) });
    const region = regions.get(row.code);
    if (region.name !== row.name || region.macro !== row.macro) throw new Error(`Nome o area incoerente per il territorio ${row.code}`);
    return region;
  };
  for (const [field, rows] of [
    ["revenue", revenueRows],
    ["spending", spendingRows]
  ]) {
    for (const row of rows) {
      const series = ensure(row)[field];
      const index = years.indexOf(row.year);
      if (series[row.level][index] !== null) throw new Error(`Valore duplicato: ${field} ${row.code} ${row.level} ${row.year}`);
      series[row.level][index] = row.value;
    }
  }
  for (const region of regions.values()) {
    for (const field of ["revenue", "spending"]) {
      const series = region[field];
      series.total = years.map((year, index) => {
        const parts = LEVEL_IDS.map(level => series[level][index]);
        if (parts.some(part => part === null)) throw new Error(`Manca un livello: ${field} ${region.code} ${year}`);
        return Number(parts.reduce((sum, part) => sum + part, 0).toFixed(6));
      });
    }
  }
  const snapshot = {
    source: {
      label: "Conti Pubblici Territoriali (CPT) · Presidenza del Consiglio dei Ministri, Dipartimento per le politiche di coesione",
      note: "Non proviene da BDAP: è una fonte esterna dichiarata. Entrate e spese consolidate del settore Pubblica Amministrazione (Stato, Regioni, enti locali, enti di previdenza) attribuite a ogni regione dal Sistema CPT, in milioni di euro correnti, come pubblicate. Il residuo fiscale (entrate meno spese) non è pubblicato dalla fonte: lo calcola il portale.",
      catalogUrl: CATALOG_URL,
      methodUrl: METHOD_URL,
      license: LICENSE,
      universe: "PA",
      unit: "MIO_EUR",
      retrievedAt,
      datasets: SOURCE_FILES.map(spec => ({
        id: spec.id,
        code: spec.code,
        url: spec.url,
        category: spec.category,
        rows: (spec.id === "revenue" ? revenueRows : spendingRows).length
      }))
    },
    years,
    levels: LEVEL_IDS,
    regions: [...regions.values()].sort((a, b) => a.code.localeCompare(b.code))
  };
  validateSnapshot(snapshot);
  return snapshot;
}

function emptySeries(years) {
  return Object.fromEntries(LEVEL_IDS.map(level => [level, years.map(() => null)]));
}

export function validateSnapshot(snapshot) {
  if (!snapshot.source?.retrievedAt || !Number.isFinite(Date.parse(snapshot.source.retrievedAt))) throw new Error("Data di acquisizione mancante");
  if (!snapshot.source.note?.toLowerCase().includes("non proviene da bdap")) throw new Error("La fonte esterna va dichiarata");
  officialCptUrl(snapshot.source.catalogUrl);
  officialCptUrl(snapshot.source.methodUrl);
  if (!Array.isArray(snapshot.source.datasets) || snapshot.source.datasets.length !== SOURCE_FILES.length) throw new Error("Tavole di origine incomplete");
  for (const spec of SOURCE_FILES) {
    const dataset = snapshot.source.datasets.find(item => item.id === spec.id);
    if (!dataset || dataset.code !== spec.code || officialCptUrl(dataset.url).href !== spec.url || dataset.category !== spec.category)
      throw new Error(`Tavola di origine non ufficiale: ${spec.id}`);
  }
  const years = snapshot.years;
  if (!Array.isArray(years) || years.length < 10 || years[0] !== FIRST_YEAR || years.some((year, index) => year !== FIRST_YEAR + index))
    throw new Error("Anni non contigui dal 2000");
  if (!Array.isArray(snapshot.levels) || snapshot.levels.join() !== LEVEL_IDS.join()) throw new Error("Livelli di amministrazione inattesi");
  const codes = snapshot.regions.map(region => region.code);
  if (codes.join() !== REGION_CODES.join()) throw new Error(`Territori inattesi: ${codes.join(",")}`);
  for (const region of snapshot.regions) {
    if (typeof region.name !== "string" || !region.name.trim() || !["Centro-Nord", "Mezzogiorno"].includes(region.macro))
      throw new Error(`Territorio non valido: ${region.code}`);
    for (const field of ["revenue", "spending"]) {
      const series = region[field];
      for (const key of ["total", ...LEVEL_IDS]) {
        if (!Array.isArray(series?.[key]) || series[key].length !== years.length || series[key].some(value => !Number.isFinite(value)))
          throw new Error(`Serie incompleta: ${field}.${key} per ${region.name}`);
      }
      series.total.forEach((total, index) => {
        const sum = LEVEL_IDS.reduce((acc, level) => acc + series[level][index], 0);
        if (Math.abs(total - sum) > 0.001) throw new Error(`Identità violata: ${field} ${region.name} ${years[index]} (${total} ≠ ${sum})`);
        if (total <= 0) throw new Error(`Totale non positivo: ${field} ${region.name} ${years[index]}`);
      });
    }
  }
}

export async function syncTerritorialAccounts({ output = DEFAULT_OUTPUT, fetchImpl = fetch } = {}) {
  const texts = {};
  for (const spec of SOURCE_FILES) {
    texts[spec.id] = await fetchOfficialText(spec.url, fetchImpl);
    console.log(`CPT: ${spec.code} (${texts[spec.id].length} caratteri)`);
  }
  const snapshot = buildSnapshot({
    revenueRows: parseCptCsv(texts.revenue, SOURCE_FILES[0]),
    spendingRows: parseCptCsv(texts.spending, SOURCE_FILES[1])
  });
  await mkdir(dirname(output), { recursive: true });
  const temporary = `${output}.${process.pid}.tmp`;
  await writeFile(temporary, JSON.stringify(snapshot) + "\n", "utf8");
  await rename(temporary, output);
  console.log(`Snapshot CPT validato: ${output} (${snapshot.regions.length} territori, ${snapshot.years[0]}-${snapshot.years.at(-1)})`);
  return snapshot;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await syncTerritorialAccounts();
}
