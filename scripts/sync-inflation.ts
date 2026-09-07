import { mkdir, writeFile, rename } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { InflationRate, InflationSnapshot, InflationSource } from "../src/site/types.ts";
import { ScriptError } from "./errors.ts";

const DEFAULT_OUTPUT = resolve(dirname(fileURLToPath(import.meta.url)), "../public/data/inflation.json");

// Variazione percentuale media annua dell'indice NIC (prezzi al consumo per l'intera
// collettività), rispetto all'anno precedente. Fonte: ISTAT, comunicati stampa
// "Prezzi al consumo" e tavola storica su https://www.istat.it/tavole-di-dati/prezzi-al-consumo-dati/.
// A differenza del catalogo BDAP, questa non è una fonte del Ministero dell'Economia:
// è una serie esterna dichiarata, curata a mano e aggiornata quando ISTAT pubblica il
// dato definitivo dell'anno. Il primo valore (2003) non entra nel calcolo dell'indice:
// serve solo come anno di partenza della serie.
export const NIC_ANNUAL_CHANGE = [
  { year: 2003, rate: 2.7 },
  { year: 2004, rate: 2.2 },
  { year: 2005, rate: 2.0 },
  { year: 2006, rate: 2.1 },
  { year: 2007, rate: 1.8 },
  { year: 2008, rate: 3.3 },
  { year: 2009, rate: 0.8 },
  { year: 2010, rate: 1.5 },
  { year: 2011, rate: 2.8 },
  { year: 2012, rate: 3.0 },
  { year: 2013, rate: 1.2 },
  { year: 2014, rate: 0.2 },
  { year: 2015, rate: 0.0 },
  { year: 2016, rate: -0.1 },
  { year: 2017, rate: 1.2 },
  { year: 2018, rate: 1.1 },
  { year: 2019, rate: 0.6 },
  { year: 2020, rate: -0.1 },
  { year: 2021, rate: 1.9 },
  { year: 2022, rate: 8.1 },
  { year: 2023, rate: 5.7 },
  { year: 2024, rate: 1.0 },
  { year: 2025, rate: 1.5 }
] as const;

const SOURCE = {
  label: "ISTAT · indice NIC dei prezzi al consumo per l'intera collettività",
  note: "Variazione percentuale media annua rispetto all'anno precedente. Serie esterna dichiarata, non proviene da BDAP; curata a mano e aggiornata quando ISTAT pubblica il dato definitivo dell'anno.",
  url: "https://www.istat.it/tavole-di-dati/prezzi-al-consumo-dati/",
  maintained: "manual"
} as const satisfies InflationSource;

// L'indice incatenato: il primo anno della serie vale 100 e ogni anno successivo moltiplica
// il livello precedente per la sua variazione. Le chiavi sono gli anni, come nel JSON.
export function buildIndex(rates: readonly InflationRate[] = NIC_ANNUAL_CHANGE): Record<string, number> {
  const sorted = [...rates].sort((a, b) => a.year - b.year);
  const index: Record<string, number> = {};
  let level = 100;
  sorted.forEach((entry, position) => {
    if (position > 0) level *= 1 + entry.rate / 100;
    index[entry.year] = level;
  });
  return index;
}

export interface BuildSnapshotOptions {
  readonly rates?: readonly InflationRate[];
}

export function buildSnapshot({ rates = NIC_ANNUAL_CHANGE }: BuildSnapshotOptions = {}): InflationSnapshot {
  const index = buildIndex(rates);
  const first = rates[0];
  const last = rates.at(-1);
  // Senza un primo e un ultimo anno la serie non ha estremi da pubblicare: meglio fermarsi
  // qui che scrivere uno snapshot senza startYear e latestYear.
  if (first === undefined || last === undefined) throw new ScriptError("La serie NIC è vuota: servono almeno un anno di partenza e un anno finale.");
  return {
    source: SOURCE,
    unit: "index",
    startYear: first.year,
    latestYear: last.year,
    rates,
    index
  };
}

export interface SyncInflationOptions {
  readonly output?: string;
}

export async function syncInflation({ output = DEFAULT_OUTPUT }: SyncInflationOptions = {}): Promise<InflationSnapshot> {
  const snapshot = buildSnapshot();
  await mkdir(dirname(output), { recursive: true });
  const temporary = `${output}.tmp`;
  await writeFile(temporary, `${JSON.stringify(snapshot, null, 2)}\n`);
  await rename(temporary, output);
  console.log(`Indice dei prezzi scritto in ${output}: ${snapshot.startYear}–${snapshot.latestYear}.`);
  return snapshot;
}

const entryPath = process.argv[1];
const isDirectRun = entryPath !== undefined && entryPath !== "" && import.meta.url === pathToFileURL(resolve(entryPath)).href;
if (isDirectRun) {
  syncInflation().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}
