// Gli snapshot che le pagine leggono, ciascuno con il suo indirizzo e la sua guardia, scritti una volta
// sola. Prima l'indirizzo stava due volte: in src/site/page-start.ts, per i precarichi, e nella funzione
// di avvio di ogni pagina in app.ts, accanto alla guardia; test/preloads.test.ts leggeva app.ts come testo
// per controllare che i due elenchi dicessero lo stesso (revisione di modularità del 14 dicembre 2026,
// docs/modularity-review/2026-12-14/). Ora chi chiede uno snapshot lo chiede per nome: SNAPSHOTS.pensions.
//
// Foglia senza DOM: la caricano anche Node, scripts/build-preloads.ts e i test.

import {
  type AtlasSnapshot,
  type CatalogIndexSnapshot,
  type CatalogSnapshot,
  type ComeVaSnapshot,
  type ComuniItemsSnapshot,
  type ComuniListSnapshot,
  type ComuniSnapshot,
  type ComuniTransfersSnapshot,
  type DebtSnapshot,
  type EuroJourneySnapshot,
  type EuropeDebtSnapshot,
  type EuropeWireSnapshot,
  type ExecutionSnapshot,
  type GrowthRatesSnapshot,
  type IncomeMapSnapshot,
  type IncomeSnapshot,
  type InequalitySnapshot,
  type InflationSnapshot,
  type IrpefSnapshot,
  type ItaliansAbroadSnapshot,
  type PensionsSnapshot,
  type PopulationGridSnapshot,
  type SavingsDebtSnapshot,
  type SnapshotGuard,
  type StateAccountSnapshot,
  type TaxItemsSnapshot,
  type TerritorialAccountsSnapshot,
  type WealthSnapshot,
  type WorldShapes,
  isAtlasSnapshot,
  isCatalogIndexSnapshot,
  isCatalogSnapshot,
  isComeVaSnapshot,
  isComuniItemsSnapshot,
  isComuniListSnapshot,
  isComuniSnapshot,
  isComuniTransfersSnapshot,
  isDebtSnapshot,
  isEuroJourneySnapshot,
  isEuropeDebtSnapshot,
  isEuropeWireSnapshot,
  isExecutionSnapshot,
  isGrowthRatesSnapshot,
  isIncomeMapSnapshot,
  isIncomeSnapshot,
  isInequalitySnapshot,
  isInflationSnapshot,
  isIrpefSnapshot,
  isItaliansAbroadSnapshot,
  isPensionsSnapshot,
  isPopulationGridSnapshot,
  isSavingsDebtSnapshot,
  isStateAccountSnapshot,
  isTaxItemsSnapshot,
  isTerritorialAccountsSnapshot,
  isWealthSnapshot,
  isWorldShapes
} from "./types.ts";

// Un indirizzo che cambia con la lingua: l'atlante del catalogo ha la copia tradotta.
export interface LocalizedPath {
  readonly it: string;
  readonly en: string;
}

export type StartPath = string | LocalizedPath;

export function startPath(path: StartPath, lang: "it" | "en"): string {
  return typeof path === "string" ? path : path[lang];
}

// Uno snapshot: dove sta e la guardia che lo fa entrare nel sito con il suo tipo.
export interface SnapshotSpec<T> {
  readonly path: StartPath;
  readonly guard: SnapshotGuard<T>;
}

function snapshot<T>(path: StartPath, guard: SnapshotGuard<T>): SnapshotSpec<T> {
  return { path, guard };
}

export const SNAPSHOTS = {
  atlas: snapshot<AtlasSnapshot>({ it: "/data/atlas.json", en: "/data/atlas.en.json" }, isAtlasSnapshot),
  catalog: snapshot<CatalogSnapshot>("/data/catalog.json", isCatalogSnapshot),
  catalogFamilies: snapshot<CatalogIndexSnapshot>("/data/catalog-families.json", isCatalogIndexSnapshot),
  comeVa: snapshot<ComeVaSnapshot>("/data/come-va.json", isComeVaSnapshot),
  comuni: snapshot<ComuniSnapshot>("/data/comuni.json", isComuniSnapshot),
  comuniTransfers: snapshot<ComuniTransfersSnapshot>("/data/comuni-transfers.json", isComuniTransfersSnapshot),
  comuniList: snapshot<ComuniListSnapshot>("/data/comuni-elenco.json", isComuniListSnapshot),
  debt: snapshot<DebtSnapshot>("/data/debt.json", isDebtSnapshot),
  euroJourney: snapshot<EuroJourneySnapshot>("/data/euro-journey.json", isEuroJourneySnapshot),
  europe: snapshot<EuropeWireSnapshot>("/data/europe.json", isEuropeWireSnapshot),
  europeDebt: snapshot<EuropeDebtSnapshot>("/data/europe-debt.json", isEuropeDebtSnapshot),
  execution: snapshot<ExecutionSnapshot>("/data/execution.json", isExecutionSnapshot),
  growthRates: snapshot<GrowthRatesSnapshot>("/data/growth-rates.json", isGrowthRatesSnapshot),
  income: snapshot<IncomeSnapshot>("/data/income.json", isIncomeSnapshot),
  inequality: snapshot<InequalitySnapshot>("/data/inequality.json", isInequalitySnapshot),
  inflation: snapshot<InflationSnapshot>("/data/inflation.json", isInflationSnapshot),
  irpef: snapshot<IrpefSnapshot>("/data/irpef.json", isIrpefSnapshot),
  pensions: snapshot<PensionsSnapshot>("/data/pensions.json", isPensionsSnapshot),
  incomeMap: snapshot<IncomeMapSnapshot>("/data/income-map.json", isIncomeMapSnapshot),
  italiansAbroad: snapshot<ItaliansAbroadSnapshot>("/data/italians-abroad.json", isItaliansAbroadSnapshot),
  populationGrid: snapshot<PopulationGridSnapshot>("/data/population-grid.json", isPopulationGridSnapshot),
  savingsDebt: snapshot<SavingsDebtSnapshot>("/data/savings-debt.json", isSavingsDebtSnapshot),
  stateAccount: snapshot<StateAccountSnapshot>("/data/state-account.json", isStateAccountSnapshot),
  taxItems: snapshot<TaxItemsSnapshot>("/data/tax-items.json", isTaxItemsSnapshot),
  worldShapes: snapshot<WorldShapes>("/data/world-shapes.json", isWorldShapes),
  territorialAccounts: snapshot<TerritorialAccountsSnapshot>("/data/territorial-accounts.json", isTerritorialAccountsSnapshot),
  wealth: snapshot<WealthSnapshot>("/data/wealth.json", isWealthSnapshot)
} as const;

// Le regioni ISTAT con un file delle voci dei comuni (comuni-voci-<codice>.json): una per codice, dal
// Piemonte (01) alla Sardegna (20).
export const COMUNI_REGIONS = ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12", "13", "14", "15", "16", "17", "18", "19", "20"] as const;

export type ComuniRegion = (typeof COMUNI_REGIONS)[number];

export function isComuniRegion(value: string): value is ComuniRegion {
  return COMUNI_REGIONS.some(region => region === value);
}

// Le voci dei comuni di una regione: la pagina le chiede quando chi legge sceglie un comune.
export function comuniItems(region: ComuniRegion): SnapshotSpec<ComuniItemsSnapshot> {
  return snapshot<ComuniItemsSnapshot>(`/data/comuni-voci-${region}.json`, isComuniItemsSnapshot);
}

// Chi va a prendere uno snapshot: nel browser fetchSnapshot (src/site/fetch-snapshot.ts), in Node la
// registrazione degli indirizzi di page-start.ts (snapshotPaths).
export type GetSnapshot = <T>(spec: SnapshotSpec<T>) => Promise<T>;
