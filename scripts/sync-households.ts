import { mkdir, writeFile, rename } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { ScriptError, SnapshotShapeError } from "./errors.ts";
import type { EurostatDatasetRef, HouseholdMeasure, HouseholdMeasureId, HouseholdsSource } from "../src/site/types.ts";

const DEFAULT_OUTPUT = resolve(dirname(fileURLToPath(import.meta.url)), "../public/data/households.json");

// Serie esterna dichiarata: non proviene da BDAP. Eurostat raccoglie e pubblica, in
// formato armonizzato, i dati che l'Italia trasmette tramite ISTAT nell'ambito di
// EU-SILC (reddito e condizioni di vita) e della Rilevazione europea sulle forze di
// lavoro. La chiave di interrogazione (dopo il codice dataset) è la combinazione di
// dimensioni SDMX verificata per isolare la sola serie annuale italiana.
export const SOURCE_DATASETS = [
  {
    id: "gini",
    code: "ilc_di12",
    key: "A.TOTAL.GINI_HND.IT",
    label: "Coefficiente di Gini del reddito disponibile equivalente"
  },
  {
    id: "povertyOrExclusion",
    code: "ilc_peps01",
    key: "A.PC.TOTAL.T.IT",
    label: "Popolazione a rischio di povertà o esclusione sociale (AROPE), definizione fino al 2020"
  },
  {
    id: "povertyOrExclusionNew",
    code: "ilc_peps01n",
    key: "A.PC.TOTAL.T.IT",
    label: "Popolazione a rischio di povertà o esclusione sociale (AROPE), nuova definizione dal 2021"
  },
  {
    id: "employmentRate",
    code: "lfsa_ergan",
    key: "A.PC.T.Y15-64.TOTAL.IT",
    label: "Tasso di occupazione, 15-64 anni"
  },
  {
    id: "unemploymentRate",
    code: "une_rt_a",
    key: "A.Y15-74.PC_ACT.T.IT",
    label: "Tasso di disoccupazione, 15-74 anni"
  },
  // Il "sovraccarico dei costi abitativi" di Eurostat: quota di persone in famiglie
  // dove la casa costa più del 40% del reddito disponibile. Lo stesso indicatore,
  // ripartito per titolo di godimento dell'abitazione, alimenta la scena "il primo
  // gradino" della pagina sulla ricchezza: chi è in affitto a prezzo di mercato
  // fatica molto più spesso di chi una casa la possiede già.
  {
    id: "housingCostTotal",
    code: "ilc_lvho07c",
    key: "A.PC.TOTAL.IT",
    label: "Sovraccarico dei costi abitativi, totale popolazione"
  },
  {
    id: "housingCostRentMarket",
    code: "ilc_lvho07c",
    key: "A.PC.RENT_MKT.IT",
    label: "Sovraccarico dei costi abitativi, affittuari a prezzo di mercato"
  },
  {
    id: "housingCostRentReduced",
    code: "ilc_lvho07c",
    key: "A.PC.RENT_FR.IT",
    label: "Sovraccarico dei costi abitativi, affittuari a canone ridotto o gratuito"
  },
  {
    id: "housingCostOwnerMortgage",
    code: "ilc_lvho07c",
    key: "A.PC.OWN_L.IT",
    label: "Sovraccarico dei costi abitativi, proprietari con mutuo"
  },
  {
    id: "housingCostOwnerOutright",
    code: "ilc_lvho07c",
    key: "A.PC.OWN_NL.IT",
    label: "Sovraccarico dei costi abitativi, proprietari senza mutuo"
  }
] as const;

// L'id di una serie scaricata: le nove misure pubblicate piu' la serie AROPE con la
// definizione nuova, che serve solo per la giunzione al 2021 e poi sparisce.
export type SourceDatasetId = (typeof SOURCE_DATASETS)[number]["id"];

export const MEASURES = [
  {
    id: "gini",
    unit: "index",
    label: { it: "Disuguaglianza del reddito", en: "Income inequality" },
    description: {
      it: "Coefficiente di Gini del reddito disponibile equivalente delle famiglie, da 0 (redditi identici per tutti) a 100 (un solo percettore).",
      en: "Gini coefficient of equivalised disposable household income, from 0 (identical incomes) to 100 (maximum concentration)."
    }
  },
  {
    id: "povertyOrExclusion",
    unit: "percent",
    label: { it: "Rischio di povertà o esclusione sociale", en: "At risk of poverty or social exclusion" },
    description: {
      it: "Quota di popolazione a rischio di povertà, in grave deprivazione materiale o in famiglie a bassissima intensità di lavoro: l’indicatore europeo di riferimento, più ampio della sola soglia di povertà relativa. Eurostat ha cambiato definizione nel 2021: uniamo la serie precedente (ilc_peps01) e quella nuova (ilc_peps01n), segnalando l’anno di passaggio come interruzione di serie.",
      en: "Share of the population at risk of poverty, severely materially deprived, or living in very low work-intensity households: the EU's headline social-inclusion indicator. Eurostat redefined the indicator in 2021: we splice the legacy series (ilc_peps01) with the new one (ilc_peps01n), flagging the transition year as a series break."
    }
  },
  {
    id: "employmentRate",
    unit: "percent",
    label: { it: "Tasso di occupazione", en: "Employment rate" },
    description: {
      it: "Quota di popolazione tra 15 e 64 anni che lavora.",
      en: "Share of the population aged 15-64 who are employed."
    }
  },
  {
    id: "unemploymentRate",
    unit: "percent",
    label: { it: "Tasso di disoccupazione", en: "Unemployment rate" },
    description: {
      it: "Quota di forza lavoro tra 15 e 74 anni in cerca di occupazione.",
      en: "Share of the labour force aged 15-74 who are unemployed and looking for work."
    }
  },
  {
    id: "housingCostTotal",
    unit: "percent",
    label: { it: "Casa oltre il 40% del reddito: tutti", en: "Housing cost overburden: total population" },
    description: {
      it: "Quota di persone che vivono in famiglie dove i costi dell’abitazione (affitto o mutuo, utenze, manutenzione) superano il 40% del reddito disponibile: la soglia che Eurostat chiama “sovraccarico dei costi abitativi”.",
      en: 'Share of people living in households whose housing costs (rent or mortgage, utilities, maintenance) exceed 40% of disposable income: Eurostat\'s "housing cost overburden" threshold.'
    }
  },
  {
    id: "housingCostRentMarket",
    unit: "percent",
    label: { it: "Casa oltre il 40% del reddito: affitto a prezzo di mercato", en: "Housing cost overburden: market-price tenants" },
    description: {
      it: "Quota di persone in affitto a prezzo di mercato con costi dell’abitazione oltre il 40% del reddito disponibile.",
      en: "Share of people renting at market price whose housing costs exceed 40% of disposable income."
    }
  },
  {
    id: "housingCostRentReduced",
    unit: "percent",
    label: { it: "Casa oltre il 40% del reddito: affitto ridotto o gratuito", en: "Housing cost overburden: reduced or free rent" },
    description: {
      it: "Quota di persone in affitto a canone ridotto o in alloggio gratuito (case popolari, comodato) con costi dell’abitazione oltre il 40% del reddito disponibile.",
      en: "Share of people in reduced-rent or free housing whose housing costs exceed 40% of disposable income."
    }
  },
  {
    id: "housingCostOwnerMortgage",
    unit: "percent",
    label: { it: "Casa oltre il 40% del reddito: proprietari con mutuo", en: "Housing cost overburden: owners with mortgage" },
    description: {
      it: "Quota di persone proprietarie della casa in cui vivono, con un mutuo ancora in corso, e costi dell’abitazione oltre il 40% del reddito disponibile.",
      en: "Share of owner-occupiers with an outstanding mortgage whose housing costs exceed 40% of disposable income."
    }
  },
  {
    id: "housingCostOwnerOutright",
    unit: "percent",
    label: { it: "Casa oltre il 40% del reddito: proprietari senza mutuo", en: "Housing cost overburden: outright owners" },
    description: {
      it: "Quota di persone proprietarie della casa in cui vivono, senza mutuo, e costi dell’abitazione oltre il 40% del reddito disponibile.",
      en: "Share of outright owner-occupiers whose housing costs exceed 40% of disposable income."
    }
  }
] as const satisfies readonly HouseholdMeasure[];

// La coppia codice/chiave che compone l'indirizzo di interrogazione SDMX.
interface EurostatQuery {
  readonly code: string;
  readonly key: string;
}

// Un'osservazione annuale come esce dal CSV, prima che le righe senza valore vengano
// scartate.
interface EurostatRawRow {
  year: number;
  value: number | null;
  flag: string | null;
}

// Un'osservazione annuale con un valore: parseEurostatCsv restituisce solo queste. flag
// resta scrivibile perche' spliceAtBreak marca l'anno di giunzione come rottura di serie.
export interface EurostatRow {
  year: number;
  value: number;
  flag: string | null;
}

// Le serie lette, una per misura. La mappa e' parziale: le serie partono da anni diversi,
// i test ne passano solo alcune e la serie AROPE con la definizione nuova sparisce dopo la
// giunzione.
export type SeriesByMeasure = Readonly<Partial<Record<HouseholdMeasureId, readonly EurostatRow[]>>>;

// La riga per anno mentre viene costruita: ogni misura e' facoltativa perche' le serie
// partono da anni diversi. HouseholdsRow, in src/site/types.ts, dichiara invece
// employmentRate obbligatorio, percio' la riga in uscita ha un tipo suo.
export interface HouseholdsSeriesDraftRow {
  year: number;
  gini?: number;
  povertyOrExclusion?: number;
  employmentRate?: number;
  unemploymentRate?: number;
  housingCostTotal?: number;
  housingCostRentMarket?: number;
  housingCostRentReduced?: number;
  housingCostOwnerMortgage?: number;
  housingCostOwnerOutright?: number;
  flags?: Partial<Record<HouseholdMeasureId, string>>;
}

// Con una serie vuota non esistono anni da dichiarare, mentre HouseholdsCoverage in
// src/site/types.ts li vuole sempre numeri: la copertura in costruzione li ammette nulli.
export interface HouseholdsCoverageDraft {
  readonly startYear: number | null;
  readonly latestYear: number | null;
}

export interface HouseholdsSnapshotDraft {
  readonly source: HouseholdsSource;
  readonly measures: readonly HouseholdMeasure[];
  readonly coverage: HouseholdsCoverageDraft;
  readonly series: readonly HouseholdsSeriesDraftRow[];
}

function eurostatUrl({ code, key }: EurostatQuery): string {
  return `https://ec.europa.eu/eurostat/api/dissemination/sdmx/2.1/data/${code}/${key}?format=SDMX-CSV`;
}

export function parseEurostatCsv(text: string): EurostatRow[] {
  const lines = text.trim().split(/\r?\n/).filter(Boolean);
  // La prima riga e' l'intestazione: senza di lei, o senza righe di dati, non c'e' nulla
  // da leggere.
  const [headerLine, ...dataLines] = lines;
  if (headerLine === undefined || dataLines.length === 0) return [];
  const header = headerLine.split(",").map(cell => cell.trim());
  const timeIndex = header.indexOf("TIME_PERIOD");
  const valueIndex = header.indexOf("OBS_VALUE");
  const flagIndex = header.indexOf("OBS_FLAG");
  if (timeIndex === -1 || valueIndex === -1) throw new ScriptError("Formato SDMX-CSV inatteso: colonne TIME_PERIOD/OBS_VALUE mancanti");
  return dataLines
    .map((line): EurostatRawRow => {
      const cells = line.split(",");
      // Una riga troppo corta non ha l'anno: resta NaN e viene scartata dal filtro, come
      // faceva Number.parseInt su una cella assente.
      const rawYear = cells[timeIndex];
      const year = rawYear === undefined ? Number.NaN : Number.parseInt(rawYear, 10);
      const rawValue = cells[valueIndex];
      const value = rawValue === undefined || rawValue === "" ? null : Number.parseFloat(rawValue);
      const rawFlag = flagIndex === -1 ? undefined : cells[flagIndex];
      const flag = rawFlag === undefined || rawFlag === "" ? null : rawFlag;
      return { year, value: Number.isFinite(value) ? value : null, flag };
    })
    .filter((item): item is EurostatRow => Number.isFinite(item.year) && item.value !== null);
}

export function spliceAtBreak(legacyRows: readonly EurostatRow[], newRows: readonly EurostatRow[], breakYear: number): EurostatRow[] {
  const legacy = legacyRows.filter(row => row.year < breakYear);
  const modern = newRows.filter(row => row.year >= breakYear);
  const transition = modern.find(row => row.year === breakYear);
  if (transition && !transition.flag) transition.flag = "b";
  return [...legacy, ...modern].sort((left, right) => left.year - right.year);
}

export function mergeSeries(seriesByMeasure: SeriesByMeasure): HouseholdsSeriesDraftRow[] {
  const years = new Set<number>();
  for (const measure of MEASURES) {
    const rows = seriesByMeasure[measure.id];
    if (rows === undefined) continue;
    for (const row of rows) years.add(row.year);
  }
  return [...years]
    .sort((left, right) => left - right)
    .map(year => {
      const row: HouseholdsSeriesDraftRow = { year };
      const flags: Partial<Record<HouseholdMeasureId, string>> = {};
      for (const measure of MEASURES) {
        const rows = seriesByMeasure[measure.id];
        if (rows === undefined) continue;
        const match = rows.find(item => item.year === year);
        if (!match) continue;
        row[measure.id] = match.value;
        if (match.flag) flags[measure.id] = match.flag;
      }
      if (Object.keys(flags).length) row.flags = flags;
      return row;
    });
}

export function buildSnapshot(seriesByMeasure: SeriesByMeasure): HouseholdsSnapshotDraft {
  const series = mergeSeries(seriesByMeasure);
  return {
    source: {
      label: "Eurostat · indicatori su reddito, povertà, casa e lavoro per l’Italia",
      note: "Serie esterna dichiarata: non proviene da BDAP. Eurostat raccoglie e pubblica, in formato armonizzato, i dati che l’Italia trasmette tramite ISTAT nell’ambito di EU-SILC e della Rilevazione europea sulle forze di lavoro.",
      url: "https://ec.europa.eu/eurostat/databrowser/",
      retrievedAt: new Date().toISOString(),
      datasets: SOURCE_DATASETS.map((item): EurostatDatasetRef => ({ id: item.id, code: item.code, label: item.label, apiUrl: eurostatUrl(item) }))
    },
    measures: MEASURES,
    coverage: { startYear: series[0]?.year ?? null, latestYear: series.at(-1)?.year ?? null },
    series
  };
}

async function fetchEurostatCsv(url: string, attempt = 1): Promise<string> {
  try {
    const response = await fetch(url, {
      headers: { Accept: "*/*", "User-Agent": "come-siamo-messi/0.2" },
      signal: AbortSignal.timeout(20_000)
    });
    if (!response.ok) throw new Error(`HTTP ${response.status} da ${url}`);
    return await response.text();
  } catch (error) {
    if (attempt >= 3) throw error;
    await new Promise(resolvePromise => setTimeout(resolvePromise, attempt * 800));
    return fetchEurostatCsv(url, attempt + 1);
  }
}

// Le serie appena scaricate: qui la mappa e' scrivibile perche' la serie AROPE viene
// sostituita con quella giuntata e la definizione nuova poi tolta.
type MutableSeriesByMeasure = Partial<Record<SourceDatasetId, EurostatRow[]>>;

// La serie chiesta deve esserci: senza una delle due serie AROPE la giunzione al 2021 non
// ha senso e lo snapshot resterebbe muto su una rottura di serie reale.
function seriesFor(seriesByMeasure: MutableSeriesByMeasure, id: SourceDatasetId): EurostatRow[] {
  const rows = seriesByMeasure[id];
  if (rows === undefined) throw new SnapshotShapeError(DEFAULT_OUTPUT, `Serie Eurostat mancante: ${id}`);
  return rows;
}

export interface SyncHouseholdsOptions {
  readonly output?: string;
}

export async function syncHouseholds({ output = DEFAULT_OUTPUT }: SyncHouseholdsOptions = {}): Promise<HouseholdsSnapshotDraft> {
  console.log("Lettura degli indicatori Eurostat su reddito, povertà e lavoro…");
  const results = await Promise.all(
    SOURCE_DATASETS.map(async (item): Promise<readonly [SourceDatasetId, EurostatRow[]]> => {
      const text = await fetchEurostatCsv(eurostatUrl(item));
      return [item.id, parseEurostatCsv(text)];
    })
  );
  const seriesByMeasure: MutableSeriesByMeasure = {};
  for (const [id, rows] of results) seriesByMeasure[id] = rows;
  seriesByMeasure.povertyOrExclusion = spliceAtBreak(
    seriesFor(seriesByMeasure, "povertyOrExclusion"),
    seriesFor(seriesByMeasure, "povertyOrExclusionNew"),
    2021
  );
  delete seriesByMeasure.povertyOrExclusionNew;
  const snapshot = buildSnapshot(seriesByMeasure);

  await mkdir(dirname(output), { recursive: true });
  const temporary = `${output}.tmp`;
  await writeFile(temporary, `${JSON.stringify(snapshot, null, 2)}\n`);
  await rename(temporary, output);
  console.log(`Indicatori scritti in ${output}: ${String(snapshot.coverage.startYear)}–${String(snapshot.coverage.latestYear)}.`);
  return snapshot;
}

const isDirectRun = process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isDirectRun) {
  syncHouseholds().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}
