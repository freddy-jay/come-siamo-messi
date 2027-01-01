// Scrive la mappa delle fonti di /catalogo («Da dove vengono i numeri?») dentro public/catalogo.html e
// public/en/catalogo.html: la frase d'apertura, la cifra della prima domanda, la tabella fonte → pagine,
// la mappa completa (pagina, dataset, perimetro, file) e la tabella dei file da controllare.
//
// Tutto viene da src/site/sources-model.ts, sopra gli snapshot di public/data/: i codici, gli indirizzi
// e le date li leggono i blocchi source, le parole sono del portale (t`…`, inglese in src/site/i18n/en.ts).
// La pagina non chiede nessuno snapshot al browser: quattordici file per scrivere una tabella che
// cambia solo a ogni sincronizzazione. Lo script gira dopo ogni sync (npm run build:leads lo chiama) e
// test/sources.test.ts fallisce se l'HTML non dice più quello che dicono gli snapshot.
//
//   node scripts/build-sources.ts
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { EN } from "../src/site/i18n/en.ts";
import { translator } from "../src/site/leads.ts";
import { type SnapshotFile, type SourceSnapshots, type SourcesBlock, sourcesMarkup } from "../src/site/sources-model.ts";
import {
  type SnapshotGuard,
  isComeVaSnapshot,
  isDebtSnapshot,
  isEuroJourneySnapshot,
  isEuropeDebtSnapshot,
  isEuropeWireSnapshot,
  isExecutionSnapshot,
  isIncomeMapSnapshot,
  isInactivitySnapshot,
  isIncomeSnapshot,
  isInequalitySnapshot,
  isSavingsDebtSnapshot,
  isComuniListSnapshot,
  isComuniSnapshot,
  isComuniTransfersSnapshot,
  isInflationSnapshot,
  isIrpefSnapshot,
  isItaliansAbroadSnapshot,
  isWorldShapes,
  isPensionsSnapshot,
  isPublicSpendingSnapshot,
  isPopulationGridSnapshot,
  isStateAccountSnapshot,
  isTaxItemsSnapshot,
  isTransactionTaxSnapshot,
  isTerritorialAccountsSnapshot,
  isGrowthRatesSnapshot,
  isWagesSnapshot,
  isWealthSnapshot
} from "../src/site/types.ts";
import { canonicalHref, navPages, type VocabularyLanguage } from "./build-vocabulary.ts";
import { ScriptError, SnapshotShapeError } from "./errors.ts";

const DATA = new URL("../public/data/", import.meta.url);

function read<T>(file: SnapshotFile, guard: SnapshotGuard<T>): T {
  const url = new URL(file, DATA);
  const payload: unknown = JSON.parse(readFileSync(url, "utf8"));
  if (!guard(payload)) throw new SnapshotShapeError(url.pathname, `snapshot ${file} fuori forma`);
  return payload;
}

export function sourceSnapshots(): SourceSnapshots {
  return {
    "state-account.json": read("state-account.json", isStateAccountSnapshot),
    "inflation.json": read("inflation.json", isInflationSnapshot),
    "execution.json": read("execution.json", isExecutionSnapshot),
    "debt.json": read("debt.json", isDebtSnapshot),
    "europe-debt.json": read("europe-debt.json", isEuropeDebtSnapshot),
    "europe.json": read("europe.json", isEuropeWireSnapshot),
    "come-va.json": read("come-va.json", isComeVaSnapshot),
    "pensions.json": read("pensions.json", isPensionsSnapshot),
    "public-spending.json": read("public-spending.json", isPublicSpendingSnapshot),
    "population-grid.json": read("population-grid.json", isPopulationGridSnapshot),
    "income-map.json": read("income-map.json", isIncomeMapSnapshot),
    "italians-abroad.json": read("italians-abroad.json", isItaliansAbroadSnapshot),
    "world-shapes.json": read("world-shapes.json", isWorldShapes),
    "territorial-accounts.json": read("territorial-accounts.json", isTerritorialAccountsSnapshot),
    "irpef.json": read("irpef.json", isIrpefSnapshot),
    "euro-journey.json": read("euro-journey.json", isEuroJourneySnapshot),
    "income.json": read("income.json", isIncomeSnapshot),
    "wealth.json": read("wealth.json", isWealthSnapshot),
    "inequality.json": read("inequality.json", isInequalitySnapshot),
    "savings-debt.json": read("savings-debt.json", isSavingsDebtSnapshot),
    "comuni.json": read("comuni.json", isComuniSnapshot),
    "comuni-elenco.json": read("comuni-elenco.json", isComuniListSnapshot),
    "comuni-transfers.json": read("comuni-transfers.json", isComuniTransfersSnapshot),
    "wages.json": read("wages.json", isWagesSnapshot),
    "tax-items.json": read("tax-items.json", isTaxItemsSnapshot),
    "growth-rates.json": read("growth-rates.json", isGrowthRatesSnapshot),
    "inactivity.json": read("inactivity.json", isInactivitySnapshot),
    "transaction-tax.json": read("transaction-tax.json", isTransactionTaxSnapshot)
  };
}

export const SOURCES_BLOCKS = ["lead", "figure", "matrix", "families", "map", "files"] as const satisfies readonly SourcesBlock[];

export function sourcesStart(block: SourcesBlock): string {
  return `<!-- fonti:${block}:inizio (scritto da scripts/build-sources.ts) -->`;
}

export function sourcesEnd(block: SourcesBlock): string {
  return `<!-- fonti:${block}:fine -->`;
}

export function staticSources(lang: VocabularyLanguage, data: SourceSnapshots = sourceSnapshots()): Readonly<Record<SourcesBlock, string>> {
  return sourcesMarkup({
    t: translator(lang === "en" ? EN : {}),
    locale: lang === "en" ? "en-GB" : "it-IT",
    pages: navPages(lang),
    localHref: canonicalHref(lang),
    data
  });
}

// L'HTML con ogni blocco riscritto fra i suoi due segnaposto: ognuno deve esserci una volta sola.
export function withSources(html: string, content: Readonly<Record<SourcesBlock, string>>): string {
  return SOURCES_BLOCKS.reduce((page, block) => {
    const start = sourcesStart(block);
    const end = sourcesEnd(block);
    const from = page.indexOf(start);
    const to = page.indexOf(end);
    if (from < 0 || to < from || page.includes(start, from + 1)) throw new ScriptError(`segnaposto ${start} mancante o ripetuto nella pagina`);
    return `${page.slice(0, from + start.length)}${content[block]}${page.slice(to)}`;
  }, html);
}

export function sourcesPagePath(lang: VocabularyLanguage): URL {
  return new URL(lang === "en" ? "../public/en/catalogo.html" : "../public/catalogo.html", import.meta.url);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const data = sourceSnapshots();
  for (const lang of ["it", "en"] as const) {
    const path = sourcesPagePath(lang);
    const html = readFileSync(path, "utf8");
    const next = withSources(html, staticSources(lang, data));
    if (next !== html) writeFileSync(path, next);
    process.stdout.write(`${path.pathname}: ${next === html ? "mappa delle fonti già aggiornata" : "mappa delle fonti scritta"}\n`);
  }
}
