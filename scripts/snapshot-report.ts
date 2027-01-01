// Che cosa contiene ogni snapshot di public/data/: quando la fonte è stata letta e fino a che
// periodo arriva. Serve a due cose che `git diff` non sa dire. La prima: quali snapshot hanno
// davvero valori nuovi, perché la data di acquisizione cambia a ogni giro e con lei il file
// intero. La seconda: che cosa copre ognuno oggi, per il messaggio del commit dei dati e, quando
// ci sarà, per la pull request di un aggiornamento automatico.
//
//   node scripts/snapshot-report.ts                 tabella di tutti gli snapshot
//   node scripts/snapshot-report.ts --since <ref>   solo quelli con valori diversi da <ref>
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { ScriptError, SnapshotShapeError } from "./errors.ts";
import { assertNever } from "../src/site/errors.ts";
import {
  isAnalysesSnapshot,
  isCatalogIndexSnapshot,
  isCatalogSnapshot,
  isComeVaSnapshot,
  isDebtSnapshot,
  isEuroJourneySnapshot,
  isEuropeDebtSnapshot,
  isExecutionSnapshot,
  isEuropeWireSnapshot,
  isHouseholdsSnapshot,
  isInequalitySnapshot,
  isSavingsDebtSnapshot,
  isComuniSnapshot,
  isComuniTransfersSnapshot,
  isComuniListSnapshot,
  isComuniItemsSnapshot,
  isIncomeMapSnapshot,
  isInactivitySnapshot,
  isIncomeSnapshot,
  isIrpefSnapshot,
  isItaliansAbroadSnapshot,
  isWorldShapes,
  isInflationSnapshot,
  isPensionsSnapshot,
  isPublicSpendingSnapshot,
  isPopulationGridSnapshot,
  isStateAccountSnapshot,
  isStateSpendingRegionsSnapshot,
  isTerritorialAccountsSnapshot,
  isTaxItemsSnapshot,
  isTransactionTaxSnapshot,
  isGrowthRatesSnapshot,
  isWagesSnapshot,
  isWealthSnapshot,
  type EuropeMetric,
  type EuropeSnapshot
} from "../src/site/types.ts";
import { decodeEuropeSnapshot } from "../src/site/europe-wire.ts";
import { isRecord } from "./guards.ts";

const REPO_ROOT = fileURLToPath(new URL("../", import.meta.url));
const DATA_DIR = `${REPO_ROOT}public/data/`;

// Gli snapshot che `npm run sync` riscrive, nell'ordine della catena.
export const SNAPSHOT_FILES = [
  "catalog.json",
  "catalog-families.json",
  "state-account.json",
  "analyses.json",
  "execution.json",
  "inflation.json",
  "households.json",
  "pensions.json",
  "debt.json",
  "wealth.json",
  "europe.json",
  "europe-debt.json",
  "income.json",
  "irpef.json",
  "come-va.json",
  "euro-journey.json",
  "population-grid.json",
  "income-map.json",
  "italians-abroad.json",
  "world-shapes.json",
  "territorial-accounts.json",
  "state-spending-regions.json",
  "inequality.json",
  "savings-debt.json",
  "comuni.json",
  "comuni-elenco.json",
  "comuni-transfers.json",
  "comuni-voci-01.json",
  "comuni-voci-02.json",
  "comuni-voci-03.json",
  "comuni-voci-04.json",
  "comuni-voci-05.json",
  "comuni-voci-06.json",
  "comuni-voci-07.json",
  "comuni-voci-08.json",
  "comuni-voci-09.json",
  "comuni-voci-10.json",
  "comuni-voci-11.json",
  "comuni-voci-12.json",
  "comuni-voci-13.json",
  "comuni-voci-14.json",
  "comuni-voci-15.json",
  "comuni-voci-16.json",
  "comuni-voci-17.json",
  "comuni-voci-18.json",
  "comuni-voci-19.json",
  "comuni-voci-20.json",
  "wages.json",
  "public-spending.json",
  "tax-items.json",
  "growth-rates.json",
  "inactivity.json",
  "transaction-tax.json"
] as const;

export type SnapshotFile = (typeof SNAPSHOT_FILES)[number];

// Le chiavi che dicono quando la fonte è stata letta: cambiano a ogni giro anche se i valori
// no, quindi il confronto fra due versioni le salta.
const ACQUISITION_KEYS: ReadonlySet<string> = new Set(["retrievedAt", "fetchedAt"]);

// Dentro `source` c'è anche il giorno in cui l'ente ha ripubblicato la tabella: Eurostat lo sposta
// senza cambiare le cifre. Fuori da `source` (il catalogo) `updated` è un dato e si confronta.
const SOURCE_KEYS: ReadonlySet<string> = new Set([...ACQUISITION_KEYS, "updated"]);

export interface SnapshotSummary {
  readonly file: SnapshotFile;
  // Quando lo script ha letto la fonte; null per l'inflazione, che è una serie curata a mano.
  readonly acquiredAt: string | null;
  // Fino a che periodo arrivano i dati, in italiano, pronto per una riga di commit.
  readonly period: string;
}

function shapeError(file: SnapshotFile): SnapshotShapeError {
  return new SnapshotShapeError(file, `${file} non ha la forma attesa: non si può riassumere.`);
}

function two(value: number): string {
  return String(value).padStart(2, "0");
}

// L'ultimo anno in cui l'Italia ha un valore, per la prima unità di misura della grandezza.
function latestItalianYear(snapshot: EuropeSnapshot, metric: EuropeMetric): string {
  const units = snapshot.series[metric];
  const firstUnit = units === undefined ? undefined : Object.values(units)[0];
  const years = Object.keys(firstUnit?.["IT"] ?? {}).sort();
  return years.at(-1) ?? "n.d.";
}

export function summarizeSnapshot(file: SnapshotFile, value: unknown): SnapshotSummary {
  switch (file) {
    case "catalog.json": {
      if (!isCatalogSnapshot(value)) throw shapeError(file);
      const newest = value.datasets.reduce((max, dataset) => (dataset.updated > max ? dataset.updated : max), "");
      return {
        file,
        acquiredAt: value.source.retrievedAt,
        period: `${value.stats.totalDatasets} pubblicazioni in ${value.stats.totalFamilies} famiglie, l'ultima modificata il ${newest.slice(0, 10)}`
      };
    }
    // Il ritaglio di catalog.json che legge /catalogo (#38): le famiglie, senza le pubblicazioni.
    case "catalog-families.json": {
      if (!isCatalogIndexSnapshot(value)) throw shapeError(file);
      return { file, acquiredAt: value.source.retrievedAt, period: `${value.stats.totalFamilies} famiglie di ${value.stats.totalDatasets} pubblicazioni` };
    }
    case "state-account.json": {
      if (!isStateAccountSnapshot(value)) throw shapeError(file);
      return {
        file,
        acquiredAt: value.source.retrievedAt,
        period: `rendiconto ${value.coverage.latestActualYear}, previsione ${value.coverage.latestBudgetYear}`
      };
    }
    case "analyses.json": {
      if (!isAnalysesSnapshot(value)) throw shapeError(file);
      const month = value.monthly.years.at(-1)?.months.at(-1);
      const quarter = value.europeanFunds.years.at(-1)?.quarters.at(-1);
      const parts = [
        `esecuzione del bilancio ${value.budgetExecution.at(-1)?.year ?? "n.d."}`,
        `pagamenti mensili fino a ${month === undefined ? "n.d." : `${month.year}-${two(month.month)}`}`,
        `SIOPE ${value.territories.year}`,
        `sanità ${value.health.series.at(-1)?.year ?? "n.d."}`,
        `personale ${value.employment.series.at(-1)?.year ?? "n.d."}`,
        `fondi UE fino al ${quarter === undefined ? "n.d." : `${quarter.year} T${quarter.quarter}`}`,
        `${value.works.reduce((total, region) => total + region.projectCount, 0)} progetti di opere`
      ];
      return { file, acquiredAt: value.source.retrievedAt, period: parts.join("; ") };
    }
    // Il ritaglio di analyses.json che legge /previsto-e-speso (#38).
    case "execution.json": {
      if (!isExecutionSnapshot(value)) throw shapeError(file);
      return {
        file,
        acquiredAt: value.source.retrievedAt,
        period: `esecuzione del bilancio ${value.budgetExecution.at(-1)?.year ?? "n.d."}, riscossione ${value.revenueCollection.at(-1)?.year ?? "n.d."}`
      };
    }
    case "inflation.json": {
      if (!isInflationSnapshot(value)) throw shapeError(file);
      return { file, acquiredAt: null, period: `indice NIC ${value.startYear}-${value.latestYear} (serie curata a mano)` };
    }
    case "households.json": {
      if (!isHouseholdsSnapshot(value)) throw shapeError(file);
      return { file, acquiredAt: value.source.retrievedAt, period: `${value.coverage.startYear}-${value.coverage.latestYear}` };
    }
    case "pensions.json": {
      if (!isPensionsSnapshot(value)) throw shapeError(file);
      return { file, acquiredAt: value.source.retrievedAt, period: `${value.coverage.startYear}-${value.coverage.latestYear}` };
    }
    case "debt.json": {
      if (!isDebtSnapshot(value)) throw shapeError(file);
      return { file, acquiredAt: value.source.retrievedAt, period: `${value.coverage.startYear}-${value.coverage.latestYear}` };
    }
    case "wealth.json": {
      if (!isWealthSnapshot(value)) throw shapeError(file);
      const { latestYear, latestQuarter } = value.coverage;
      return {
        file,
        acquiredAt: value.source.retrievedAt,
        period: `${value.coverage.startYear}-${latestYear}${latestQuarter === null ? "" : ` (${latestQuarter}° trimestre ${latestYear})`}, ${value.thresholds.length} annate di soglie`
      };
    }
    case "europe.json": {
      // Forma compatta (#40, europe-wire.ts): la si decodifica come fa la pagina.
      if (!isEuropeWireSnapshot(value)) throw shapeError(file);
      const europe = decodeEuropeSnapshot(value);
      const parts = [
        `debito ${latestItalianYear(europe, "debt")}`,
        `pensioni ${latestItalianYear(europe, "pensions")}`,
        `spesa per funzione ${latestItalianYear(europe, "TOTAL")}`,
        `popolazione ${latestItalianYear(europe, "populationAverage")}`
      ];
      return { file, acquiredAt: value.source.retrievedAt, period: `Italia: ${parts.join(", ")}` };
    }
    case "europe-debt.json": {
      if (!isEuropeDebtSnapshot(value)) throw shapeError(file);
      const debt = decodeEuropeSnapshot(value);
      return {
        file,
        acquiredAt: value.source.retrievedAt,
        period: `Italia: debito ${latestItalianYear(debt, "debt")}, popolazione al 1° gennaio ${latestItalianYear(debt, "populationJanuary")}`
      };
    }
    case "income.json": {
      if (!isIncomeSnapshot(value)) throw shapeError(file);
      return {
        file,
        acquiredAt: value.fetchedAt,
        period: `anno d'imposta ${value.taxYear}, dichiarazioni ${value.declarationYear}, aggiornato dalla fonte il ${value.sourceUpdatedAt}`
      };
    }
    case "irpef.json": {
      if (!isIrpefSnapshot(value)) throw shapeError(file);
      return {
        file,
        acquiredAt: value.fetchedAt,
        period: `anno d'imposta ${value.taxYear}, dichiarazioni ${value.declarationYear}, aggiornato dalla fonte il ${value.sourceUpdatedAt}`
      };
    }
    case "come-va.json": {
      if (!isComeVaSnapshot(value)) throw shapeError(file);
      const parts = [
        `lavoro ${value.labour.quarters.at(-1) ?? "n.d."}`,
        `PIL ${value.gdp.quarters.at(-1) ?? "n.d."}`,
        `pressione fiscale ${value.taxes.years.at(-1) ?? "n.d."}`
      ];
      return { file, acquiredAt: value.source.retrievedAt, period: parts.join(", ") };
    }
    case "euro-journey.json": {
      if (!isEuroJourneySnapshot(value)) throw shapeError(file);
      return {
        file,
        acquiredAt: value.source.retrievedAt,
        period: `redditi ${value.coverage.startYear}-${value.coverage.latestYear}, benzina fino alla settimana del ${value.fuel.latest.date}`
      };
    }
    case "population-grid.json": {
      if (!isPopulationGridSnapshot(value)) throw shapeError(file);
      return { file, acquiredAt: value.source.retrievedAt, period: `censimento ${String(value.year)}` };
    }
    case "income-map.json": {
      if (!isIncomeMapSnapshot(value)) throw shapeError(file);
      return { file, acquiredAt: value.source.retrievedAt, period: `anno d'imposta ${String(value.taxYear)}, ${String(value.comuni.length)} comuni` };
    }
    case "italians-abroad.json": {
      if (!isItaliansAbroadSnapshot(value)) throw shapeError(file);
      return { file, acquiredAt: value.source.retrievedAt, period: `residenti all'estero a fine ${String(value.year)}, dato provvisorio` };
    }
    case "world-shapes.json": {
      if (!isWorldShapes(value)) throw shapeError(file);
      return { file, acquiredAt: value.source.retrievedAt, period: `confini 2024, ${String(value.ids.length)} paesi e territori` };
    }
    case "territorial-accounts.json": {
      if (!isTerritorialAccountsSnapshot(value)) throw shapeError(file);
      return { file, acquiredAt: value.source.retrievedAt, period: `${value.years[0] ?? "n.d."}-${value.years.at(-1) ?? "n.d."}` };
    }
    case "state-spending-regions.json": {
      if (!isStateSpendingRegionsSnapshot(value)) throw shapeError(file);
      return { file, acquiredAt: value.source.retrievedAt, period: `${value.years[0] ?? "n.d."}-${value.years.at(-1) ?? "n.d."}` };
    }
    case "inequality.json": {
      if (!isInequalitySnapshot(value)) throw shapeError(file);
      return {
        file,
        acquiredAt: value.source.retrievedAt,
        period: `indagini EU-SILC ${value.coverage.startYear}-${value.coverage.latestYear}`
      };
    }
    case "comuni.json": {
      if (!isComuniSnapshot(value)) throw shapeError(file);
      return {
        file,
        acquiredAt: value.source.retrievedAt,
        period: `pagamenti dei comuni ${value.year}, serie dal ${value.series[0]?.year ?? "n.d."}`
      };
    }
    case "comuni-elenco.json": {
      if (!isComuniListSnapshot(value)) throw shapeError(file);
      return { file, acquiredAt: value.retrievedAt, period: `${value.rows.length} comuni, pagamenti ${value.year}` };
    }
    case "comuni-transfers.json": {
      if (!isComuniTransfersSnapshot(value)) throw shapeError(file);
      return { file, acquiredAt: value.retrievedAt, period: `${value.count} comuni, incassi ${value.year}` };
    }
    case "comuni-voci-01.json":
    case "comuni-voci-02.json":
    case "comuni-voci-03.json":
    case "comuni-voci-04.json":
    case "comuni-voci-05.json":
    case "comuni-voci-06.json":
    case "comuni-voci-07.json":
    case "comuni-voci-08.json":
    case "comuni-voci-09.json":
    case "comuni-voci-10.json":
    case "comuni-voci-11.json":
    case "comuni-voci-12.json":
    case "comuni-voci-13.json":
    case "comuni-voci-14.json":
    case "comuni-voci-15.json":
    case "comuni-voci-16.json":
    case "comuni-voci-17.json":
    case "comuni-voci-18.json":
    case "comuni-voci-19.json":
    case "comuni-voci-20.json": {
      if (!isComuniItemsSnapshot(value)) throw shapeError(file);
      return { file, acquiredAt: value.retrievedAt, period: `voci dei comuni ${value.year}, regione ${value.region}` };
    }
    case "savings-debt.json": {
      if (!isSavingsDebtSnapshot(value)) throw shapeError(file);
      return {
        file,
        acquiredAt: value.source.retrievedAt,
        period: `saldi dei settori fino al ${value.balances.italy.at(-1)?.year ?? "n.d."}, paesi UE ${value.countries.year}, attività delle famiglie ${value.households.year}`
      };
    }
    case "wages.json": {
      if (!isWagesSnapshot(value)) throw shapeError(file);
      return { file, acquiredAt: value.source.retrievedAt, period: `stipendi e prezzi fino al ${String(value.wages.italy.at(-1)?.year ?? "n.d.")}` };
    }
    case "public-spending.json": {
      if (!isPublicSpendingSnapshot(value)) throw shapeError(file);
      return { file, acquiredAt: value.source.retrievedAt, period: `spesa per funzione fino al ${String(value.series.health.italy.at(-1)?.year ?? "n.d.")}` };
    }
    case "tax-items.json": {
      if (!isTaxItemsSnapshot(value)) throw shapeError(file);
      return {
        file,
        acquiredAt: value.source.retrievedAt,
        period: `tasse e contributi per voce fino al ${String(value.items.total.italy.at(-1)?.year ?? "n.d.")}`
      };
    }
    case "growth-rates.json": {
      if (!isGrowthRatesSnapshot(value)) throw shapeError(file);
      return { file, acquiredAt: value.source.retrievedAt, period: `PIL per abitante e per ora lavorata fino al ${String(value.years.at(-1) ?? "n.d.")}` };
    }
    case "inactivity.json": {
      if (!isInactivitySnapshot(value)) throw shapeError(file);
      return { file, acquiredAt: value.source.retrievedAt, period: `motivi degli inattivi fino al ${value.quarters.at(-1)?.quarter ?? "n.d."}` };
    }
    case "transaction-tax.json": {
      if (!isTransactionTaxSnapshot(value)) throw shapeError(file);
      const { monthly } = value;
      return {
        file,
        acquiredAt: value.source.retrievedAt,
        period: `incassi della Tobin tax, ${String(monthly.millions.length)} mesi del ${String(monthly.year)}`
      };
    }
    default:
      return assertNever(file, "snapshot");
  }
}

// Due versioni di uno snapshot hanno gli stessi valori se sono uguali una volta tolte le date
// di acquisizione, a qualunque profondità, e quelle di pubblicazione sotto `source`. È il confronto che dice se una nuova sincronizzazione
// ha portato qualcosa o ha solo riletto la stessa fonte.
export function sameValues(before: unknown, after: unknown, skipped = ACQUISITION_KEYS): boolean {
  if (Array.isArray(before) || Array.isArray(after)) {
    if (!Array.isArray(before) || !Array.isArray(after) || before.length !== after.length) return false;
    return before.every((item: unknown, index) => sameValues(item, after[index], skipped));
  }
  if (isRecord(before) && isRecord(after)) {
    const keys = new Set([...Object.keys(before), ...Object.keys(after)].filter(key => !skipped.has(key)));
    return [...keys].every(key => key in before && key in after && sameValues(before[key], after[key], key === "source" ? SOURCE_KEYS : skipped));
  }
  return before === after;
}

export interface SnapshotChange {
  readonly file: SnapshotFile;
  readonly before: SnapshotSummary | null;
  readonly after: SnapshotSummary;
}

// Gli snapshot i cui valori sono cambiati (o che prima non c'erano), con il periodo di prima e
// di dopo. Un file uguale a meno della data di acquisizione non compare.
export function changedSnapshots(before: ReadonlyMap<SnapshotFile, unknown>, after: ReadonlyMap<SnapshotFile, unknown>): SnapshotChange[] {
  const changes: SnapshotChange[] = [];
  for (const file of SNAPSHOT_FILES) {
    if (!after.has(file)) continue;
    const newer = after.get(file);
    const older = before.get(file);
    if (before.has(file) && sameValues(older, newer)) continue;
    changes.push({ file, before: before.has(file) ? olderSummary(file, older) : null, after: summarizeSnapshot(file, newer) });
  }
  return changes;
}

// Il riassunto della versione di prima. Uno snapshot che fra i due commit ha cambiato forma (come-va.json
// il 29 ottobre 2026: i tassi del lavoro al posto dei conteggi in migliaia) non si riassume con il tipo
// di oggi: conta come cambiato e la riga dice solo il periodo nuovo, invece di fermare il comando.
function olderSummary(file: SnapshotFile, value: unknown): SnapshotSummary | null {
  try {
    return summarizeSnapshot(file, value);
  } catch (error) {
    if (error instanceof SnapshotShapeError) return null;
    throw error;
  }
}

const day = (timestamp: string | null): string => (timestamp === null ? "a mano" : timestamp.slice(0, 10));

export function renderSnapshotTable(summaries: readonly SnapshotSummary[]): string {
  const rows = summaries.map(summary => `| \`${summary.file}\` | ${day(summary.acquiredAt)} | ${summary.period} |`);
  return ["| Snapshot | Acquisito il | Periodo coperto |", "| --- | --- | --- |", ...rows].join("\n");
}

export function renderChanges(changes: readonly SnapshotChange[]): string {
  if (changes.length === 0) return "Nessuno snapshot ha valori diversi da quelli già pubblicati: la fonte è stata riletta senza novità.";
  const rows = changes.map(change => {
    const period =
      change.before === null || change.before.period === change.after.period ? change.after.period : `${change.before.period} → ${change.after.period}`;
    return `| \`${change.file}\` | ${day(change.after.acquiredAt)} | ${period} |`;
  });
  return ["| Snapshot con valori nuovi | Acquisito il | Periodo coperto |", "| --- | --- | --- |", ...rows].join("\n");
}

function readSnapshot(directory: string, file: SnapshotFile): unknown {
  const parsed: unknown = JSON.parse(readFileSync(`${directory}${file}`, "utf8"));
  return parsed;
}

// La versione di uno snapshot a un commit; undefined se allora il file non esisteva. Ogni altro
// errore di git (riferimento inesistente, cartella che non è un repository) ferma il comando:
// leggerlo come «il file non c'era» farebbe risultare nuovi tutti gli snapshot. Entrambi i comandi
// girano dalla radice del repository: `git ls-tree` legge il percorso a partire dalla cartella
// corrente e `git show ref:percorso` a partire dalla radice, quindi lanciato da scripts/ il
// primo non trovava niente e tutti e tredici gli snapshot risultavano cambiati.
function readSnapshotAt(ref: string, file: SnapshotFile): unknown {
  const path = `public/data/${file}`;
  const listed = execFileSync("git", ["ls-tree", "--name-only", ref, "--", path], { encoding: "utf8", cwd: REPO_ROOT });
  if (listed.trim() === "") return undefined;
  const parsed: unknown = JSON.parse(execFileSync("git", ["show", `${ref}:${path}`], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, cwd: REPO_ROOT }));
  return parsed;
}

// Il riferimento git dopo --since; undefined se l'opzione non c'è, errore se manca il valore.
function sinceRef(args: readonly string[]): string | undefined {
  const index = args.indexOf("--since");
  if (index < 0) return undefined;
  const ref = args[index + 1];
  if (ref === undefined || ref.startsWith("--")) throw new ScriptError("--since vuole un riferimento git, per esempio --since HEAD");
  return ref;
}

function readSnapshots(): ReadonlyMap<SnapshotFile, unknown> {
  return new Map(SNAPSHOT_FILES.map((file): [SnapshotFile, unknown] => [file, readSnapshot(DATA_DIR, file)]));
}

// Gli snapshot su disco con valori diversi da quelli del commit `ref`: lo stesso confronto di --since,
// per scripts/refresh-snapshots.ts.
export function changesSince(ref: string, after: ReadonlyMap<SnapshotFile, unknown> = readSnapshots()): SnapshotChange[] {
  const before = new Map<SnapshotFile, unknown>();
  for (const file of SNAPSHOT_FILES) {
    const older = readSnapshotAt(ref, file);
    if (older !== undefined) before.set(file, older);
  }
  return changedSnapshots(before, after);
}

function main(args: readonly string[]): void {
  const ref = sinceRef(args);
  const after = readSnapshots();
  if (ref === undefined) {
    console.log(renderSnapshotTable(SNAPSHOT_FILES.map(file => summarizeSnapshot(file, after.get(file)))));
    return;
  }
  console.log(renderChanges(changesSince(ref, after)));
}

const entryPoint = process.argv[1];
if (entryPoint !== undefined && entryPoint !== "" && import.meta.url === pathToFileURL(entryPoint).href) {
  main(process.argv.slice(2));
}
