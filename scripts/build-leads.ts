// Scrive le frasi d'apertura nell'HTML delle pagine, in italiano e in inglese, dagli snapshot in
// public/data/. Una pagina che le aspettava dal JavaScript arrivava con il titolo e un buco al
// posto della risposta, e quando il JSON arrivava il paragrafo si allungava e la pagina saltava.
//
// La frase la calcola la stessa funzione che usa il browser (src/site/leads.ts), con il t`…` del
// sito sopra la tabella di src/site/i18n/en.ts: qui la si scrive dentro l'elemento che porta
// data-lead="<nome>", e il browser poi la riscrive uguale. Si esegue dopo ogni sincronizzazione
// (npm run sync e npm run sync:pensions lo fanno da sé) e l'HTML aggiornato si committa;
// test/leads.test.ts fallisce se una pagina non dice più quello che dice lo snapshot.
//
//   node scripts/build-leads.ts
//
// Per aggiungere una pagina: una funzione pura in src/site/leads.ts che riceve t, i formattatori
// e lo snapshot; una voce in LEADS qui sotto; data-lead="<nome>" sull'elemento, nella pagina
// italiana e in quella inglese.
//
// Una barra disegnata in HTML ha la sua larghezza nello stile, non nel testo: l'elemento porta
// data-lead-width="<nome>" seguito da style="width:…", e la larghezza la scrive la voce di
// LEAD_WIDTHS con quel nome (i quadratini di /viaggio-di-un-euro, le barre di ogni pagina A2). Allo stesso modo una
// classe che dipende dai dati (la barra dell'Italia fra i 27 paesi di /crescita): data-lead-class="<nome>"
// seguito da class="…", scritta dalla voce di LEAD_CLASSES. E un'altezza che è un dato (i tasselli in
// colonna di /pensioni): data-lead-height="<nome>" seguito da style="height:…", dalla voce di LEAD_HEIGHTS.
//
// Il risultato di ricerca di una pagina (SearchHead in src/site/leads.ts) viaggia allo stesso modo: il
// <title> porta data-lead="<pagina>-head-title", e la meta description e i due og:* portano
// content="…" seguito da data-lead-content="<nome>", scritto dalla voce di LEAD_CONTENTS.
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { withCoverStories } from "./cover-stories.ts";
import { readingLinks } from "../src/site/reading-links.ts";
import { EN } from "../src/site/i18n/en.ts";
import { journeyClasses, journeyHeights, journeyTexts, journeyWidths } from "../src/site/euro-journey-model.ts";
import { cityTexts, densityTexts, emptyTexts, incomeCityTexts, incomeRegionTexts } from "../src/site/map-steps.ts";
import {
  type MoneyFormatters,
  moneyFormatters,
  type SearchHead,
  perResidentLine,
  perResidentMethod,
  type SpendingPerResident,
  spendingPerResident,
  translator
} from "../src/site/leads.ts";
import { escapeHtml, numberFormat } from "../src/site/text.ts";
import {
  type ComeVaSnapshot,
  type EuroJourneySnapshot,
  type EuropeWireSnapshot,
  type ComuniTransfersSnapshot,
  isComuniTransfersSnapshot,
  type ExecutionSnapshot,
  type IncomeSnapshot,
  type IrpefSnapshot,
  type GrowthRatesSnapshot,
  type ItaliansAbroadSnapshot,
  type InequalitySnapshot,
  type PensionsSnapshot,
  type SnapshotGuard,
  type TerritorialAccountsSnapshot,
  type Translate,
  type WealthSnapshot,
  isComeVaSnapshot,
  isDebtSnapshot,
  isSavingsDebtSnapshot,
  isEuroJourneySnapshot,
  isEuropeDebtSnapshot,
  isEuropeWireSnapshot,
  isExecutionSnapshot,
  isIncomeMapSnapshot,
  isInactivitySnapshot,
  isIncomeSnapshot,
  isIrpefSnapshot,
  isItaliansAbroadSnapshot,
  isTaxItemsSnapshot,
  isTransactionTaxSnapshot,
  type TaxItemsSnapshot,
  type TransactionTaxSnapshot,
  isGrowthRatesSnapshot,
  isWagesSnapshot,
  isInequalitySnapshot,
  isInflationSnapshot,
  isPensionsSnapshot,
  isPublicSpendingSnapshot,
  isPopulationGridSnapshot,
  isStateAccountSnapshot,
  type StateAccountSnapshot,
  isTerritorialAccountsSnapshot,
  isComuniSnapshot,
  isComuniListSnapshot,
  isWealthSnapshot
} from "../src/site/types.ts";
import { decodeEuropeSnapshot } from "../src/site/europe-wire.ts";
import { pensionsClasses, pensionsHeadFigures, pensionsTexts, pensionsWidths } from "../src/site/pensions-model.ts";
import { thresholdTexts, thresholdWidths } from "../src/site/income-thresholds.ts";
import { incomeClasses, incomeTexts, incomeWidths } from "../src/site/income-model.ts";
import { taxesClasses, taxesTexts, taxesWidths } from "../src/site/taxes-model.ts";
import { inequalityClasses, inequalityHeights, inequalityTexts, inequalityWidths } from "../src/site/inequality-model.ts";
import { defaultEuropeChoice, europeRankingCaption } from "../src/site/europe-lead.ts";
import { europePageClasses, europePageTexts, europePageWidths } from "../src/site/europe-page-model.ts";
import { regionsClasses, regionsTexts, regionsWidths } from "../src/site/regioni-model.ts";
import { transfersTexts, transfersWidths } from "../src/site/regioni-transfers.ts";
import { comuniClasses, comuniHead, comuniHeights, comuniTexts, comuniWidths, type ComuniData } from "../src/site/comuni-model.ts";
import { TEXT_HEAD_PAGES, textHead } from "../src/site/search-heads.ts";
import { savingsClasses, savingsHead, savingsHeights, savingsTexts, savingsWidths } from "../src/site/savings-model.ts";
import { savingsDebtClasses, savingsDebtHeights, savingsDebtTexts, savingsDebtWidths, type SavingsDebtData } from "../src/site/savings-debt-model.ts";
import { wealthHead, wealthRealTexts, wealthHeights, wealthTexts, wealthWidths } from "../src/site/wealth-model.ts";
import { homeClasses, homeHeights, homeTexts, homeWidths } from "../src/site/home-model.ts";
import { debtClasses, debtHead, debtHeights, debtTexts, debtWidths, type DebtPageData } from "../src/site/debt-model.ts";
import { ratesTexts, ratesWidths } from "../src/site/growth-rates-model.ts";
import { growthClasses, growthHeadFigures, growthTexts, growthWidths } from "../src/site/growth-model.ts";
import { inactivityTexts, inactivityWidths } from "../src/site/inactivity-model.ts";
import { labourHead, labourTexts, labourWidths, type EmployedCount } from "../src/site/labour-model.ts";
import { transactionTaxClasses, transactionTaxHead, transactionTaxTexts, transactionTaxWidths } from "../src/site/transaction-tax-model.ts";
import { taxItemTexts, taxItemWidths } from "../src/site/tax-items-model.ts";
import { taxBurdenClasses, taxBurdenTexts, taxBurdenWidths } from "../src/site/tax-burden-model.ts";
import { assessedTexts, assessedWidths, executionClasses, executionTexts, executionWidths } from "../src/site/execution-model.ts";
import { italyTexts, italyWidths, type ItalyData } from "../src/site/italy-model.ts";
import { abroadTexts, abroadWidths } from "../src/site/abroad-steps.ts";
import { mapTexts } from "../src/site/map-model.ts";
import { decodeGrid } from "../src/site/population-relief.ts";
import { pageLanguage, sitePages, type PageLanguage } from "./build-preloads.ts";
import { ScriptError, SnapshotShapeError } from "./errors.ts";

const PUBLIC = new URL("../public/", import.meta.url);

function snapshot<T>(file: string, guard: SnapshotGuard<T>): T {
  const path = new URL(`data/${file}`, PUBLIC);
  const payload: unknown = JSON.parse(readFileSync(path, "utf8"));
  if (!guard(payload)) throw new SnapshotShapeError(path.pathname, `snapshot ${file} fuori forma`);
  return payload;
}

interface LeadContext {
  readonly t: Translate;
  readonly locale: string;
  readonly lang: PageLanguage;
}

type Lead = (context: LeadContext) => string | null;

// Le frasi, una per nome. Ognuna legge il suo snapshot e restituisce il testo semplice (null se
// lo snapshot non basta: lo script si ferma invece di lasciare la pagina senza risposta).
// La home sul modello A2: una voce per frase, cifra e larghezza, tutte da homeTexts e homeWidths di
// src/site/home-model.ts, che usa anche il browser. Le chiavi si leggono dallo snapshot in italiano.
function homeLeads(read: typeof homeTexts): Readonly<Record<string, Lead>> {
  const data = (): StateAccountSnapshot => snapshot("state-account.json", isStateAccountSnapshot);
  const keys = Object.keys(read(translator({}), moneyFormatters("it-IT"), data()) ?? {});
  return Object.fromEntries(keys.map(key => [key, ({ t, locale }: LeadContext) => read(t, moneyFormatters(locale), data())?.[key] ?? null]));
}

// /debito-pubblico sul modello A2, come la home: una voce per frase, cifra e larghezza, da debtTexts e
// debtWidths di src/site/debt-model.ts, che usa anche il browser. Le chiavi si leggono in italiano.
function debtData(): DebtPageData {
  return {
    debt: snapshot("debt.json", isDebtSnapshot),
    europe: snapshot("europe-debt.json", isEuropeDebtSnapshot),
    account: snapshot("state-account.json", isStateAccountSnapshot)
  };
}

function debtLeads(
  read: (t: Translate, formatters: MoneyFormatters, lang: PageLanguage, data: DebtPageData) => Readonly<Record<string, string>> | null
): Readonly<Record<string, Lead>> {
  const keys = Object.keys(read(translator({}), moneyFormatters("it-IT"), "it", debtData()) ?? {});
  return Object.fromEntries(keys.map(key => [key, ({ t, locale, lang }: LeadContext) => read(t, moneyFormatters(locale), lang, debtData())?.[key] ?? null]));
}

// /crescita, /lavoro e /pressione-fiscale sul modello A2, come il debito: frasi, cifre, larghezze e classi delle barre da
// come-va.json, con le funzioni di src/site/growth-model.ts, src/site/labour-model.ts e
// src/site/tax-burden-model.ts, che usa anche il browser. Le chiavi si leggono in italiano.
function comeVaLeads(read: (t: Translate, locale: string, data: ComeVaSnapshot) => Readonly<Record<string, string>> | null): Readonly<Record<string, Lead>> {
  const data = (): ComeVaSnapshot => snapshot("come-va.json", isComeVaSnapshot);
  const keys = Object.keys(read(translator({}), "it-IT", data()) ?? {});
  return Object.fromEntries(keys.map(key => [key, ({ t, locale }: LeadContext) => read(t, locale, data())?.[key] ?? null]));
}

// La composizione di tasse e contributi (/pressione-fiscale), da tax-items.json.
function taxItemLeads(read: (t: Translate, locale: string, data: TaxItemsSnapshot) => Readonly<Record<string, string>> | null): Readonly<Record<string, Lead>> {
  const data = (): TaxItemsSnapshot => snapshot("tax-items.json", isTaxItemsSnapshot);
  const keys = Object.keys(read(translator({}), "it-IT", data()) ?? {});
  return Object.fromEntries(keys.map(key => [key, ({ t, locale }: LeadContext) => read(t, locale, data())?.[key] ?? null]));
}

// La «Tobin tax» (/tobin-tax), da transaction-tax.json.
export const transactionTaxData = (): TransactionTaxSnapshot => snapshot("transaction-tax.json", isTransactionTaxSnapshot);
function transactionTaxLeads(
  read: (t: Translate, locale: string, data: TransactionTaxSnapshot) => Readonly<Record<string, string>> | null
): Readonly<Record<string, Lead>> {
  const keys = Object.keys(read(translator({}), "it-IT", transactionTaxData()) ?? {});
  return Object.fromEntries(keys.map(key => [key, ({ t, locale }: LeadContext) => read(t, locale, transactionTaxData())?.[key] ?? null]));
}

// Le domande per abitante e per ora lavorata di /crescita, da growth-rates.json.
function ratesLeads(
  read: (t: Translate, locale: string, data: GrowthRatesSnapshot) => Readonly<Record<string, string>> | null
): Readonly<Record<string, Lead>> {
  const data = (): GrowthRatesSnapshot => snapshot("growth-rates.json", isGrowthRatesSnapshot);
  const keys = Object.keys(read(translator({}), "it-IT", data()) ?? {});
  return Object.fromEntries(keys.map(key => [key, ({ t, locale }: LeadContext) => read(t, locale, data())?.[key] ?? null]));
}

// /europa sul modello A2, come /pressione-fiscale: frasi, cifre, larghezze e classi delle barre da
// europe.json (forma compatta), con le funzioni di src/site/europe-page-model.ts, che usa anche il
// browser. Le chiavi si leggono in italiano.
function europeLeads(
  read: (t: Translate, locale: string, data: EuropeWireSnapshot) => Readonly<Record<string, string>> | null
): Readonly<Record<string, Lead>> {
  const data = (): EuropeWireSnapshot => snapshot("europe.json", isEuropeWireSnapshot);
  const keys = Object.keys(read(translator({}), "it-IT", data()) ?? {});
  return Object.fromEntries(keys.map(key => [key, ({ t, locale }: LeadContext) => read(t, locale, data())?.[key] ?? null]));
}

// /disuguaglianza sul modello A2, come /europa: frasi, cifre, larghezze, altezze e classi da inequality.json,
// con le funzioni di src/site/inequality-model.ts, che usa anche il browser. Le chiavi si leggono in
// italiano.
function inequalityLeads(
  read: (t: Translate, locale: string, data: InequalitySnapshot) => Readonly<Record<string, string>> | null
): Readonly<Record<string, Lead>> {
  const data = (): InequalitySnapshot => snapshot("inequality.json", isInequalitySnapshot);
  const keys = Object.keys(read(translator({}), "it-IT", data()) ?? {});
  return Object.fromEntries(keys.map(key => [key, ({ t, locale }: LeadContext) => read(t, locale, data())?.[key] ?? null]));
}

// /pensioni sul modello A2, come /disuguaglianza: frasi, cifre, larghezze e classi delle barre da
// pensions.json, con le funzioni di src/site/pensions-model.ts, che usa anche il browser. Le chiavi si
// leggono in italiano.
function pensionsLeads(
  read: (t: Translate, locale: string, data: PensionsSnapshot) => Readonly<Record<string, string>> | null
): Readonly<Record<string, Lead>> {
  const data = (): PensionsSnapshot => snapshot("pensions.json", isPensionsSnapshot);
  const keys = Object.keys(read(translator({}), "it-IT", data()) ?? {});
  return Object.fromEntries(keys.map(key => [key, ({ t, locale }: LeadContext) => read(t, locale, data())?.[key] ?? null]));
}

// /redditi sul modello A2, come /pensioni: frasi, cifre, altezze delle fasce, larghezze dei quadratini
// per età e classi da income.json, con le funzioni di src/site/income-model.ts, che usa anche il
// browser. Le chiavi si leggono in italiano.
function incomeLeads(read: (t: Translate, locale: string, data: IncomeSnapshot) => Readonly<Record<string, string>> | null): Readonly<Record<string, Lead>> {
  const data = (): IncomeSnapshot => snapshot("income.json", isIncomeSnapshot);
  const keys = Object.keys(read(translator({}), "it-IT", data()) ?? {});
  return Object.fromEntries(keys.map(key => [key, ({ t, locale }: LeadContext) => read(t, locale, data())?.[key] ?? null]));
}

// /le-mie-tasse sul modello A2, come /redditi: frasi, cifre, larghezze e classi delle barre da irpef.json,
// con le funzioni di src/site/taxes-model.ts, che usa anche il browser. Le chiavi si leggono in italiano.
function taxesLeads(read: (t: Translate, locale: string, data: IrpefSnapshot) => Readonly<Record<string, string>> | null): Readonly<Record<string, Lead>> {
  const data = (): IrpefSnapshot => snapshot("irpef.json", isIrpefSnapshot);
  const keys = Object.keys(read(translator({}), "it-IT", data()) ?? {});
  return Object.fromEntries(keys.map(key => [key, ({ t, locale }: LeadContext) => read(t, locale, data())?.[key] ?? null]));
}

// /previsto-e-speso sul modello A2, come /europa: frasi, cifre e larghezze delle barre da execution.json,
// con le funzioni di src/site/execution-model.ts, che usa anche il browser. Le chiavi si leggono in italiano.
function executionLeads(
  read: (t: Translate, locale: string, data: ExecutionSnapshot) => Readonly<Record<string, string>> | null
): Readonly<Record<string, Lead>> {
  const data = (): ExecutionSnapshot => snapshot("execution.json", isExecutionSnapshot);
  const keys = Object.keys(read(translator({}), "it-IT", data()) ?? {});
  return Object.fromEntries(keys.map(key => [key, ({ t, locale }: LeadContext) => read(t, locale, data())?.[key] ?? null]));
}

// /regioni, come /previsto-e-speso: frasi, cifre, larghezze e classi da
// territorial-accounts.json, con le funzioni di src/site/regioni-model.ts, che usa anche il browser, per il
// territorio di partenza (il Piemonte). Le chiavi si leggono in italiano.
function regionsLeads(
  read: (t: Translate, locale: string, data: TerritorialAccountsSnapshot) => Readonly<Record<string, string>> | null
): Readonly<Record<string, Lead>> {
  const data = (): TerritorialAccountsSnapshot => snapshot("territorial-accounts.json", isTerritorialAccountsSnapshot);
  const keys = Object.keys(read(translator({}), "it-IT", data()) ?? {});
  return Object.fromEntries(keys.map(key => [key, ({ t, locale }: LeadContext) => read(t, locale, data())?.[key] ?? null]));
}

// La domanda sui comuni di /regioni, da comuni-transfers.json (src/site/regioni-transfers.ts).
const transfersData = (): ComuniTransfersSnapshot => snapshot("comuni-transfers.json", isComuniTransfersSnapshot);
function transfersLeads(): Readonly<Record<string, Lead>> {
  const data = transfersData;
  return Object.fromEntries(
    Object.keys(transfersTexts(translator({}), "it-IT", data())).map(key => [
      key,
      ({ t, locale }: LeadContext) => transfersTexts(t, locale, data())[key] ?? null
    ])
  );
}

// /comuni, come /regioni: frasi, cifre, larghezze, altezze e classi da comuni.json (con l'indice dei prezzi
// e l'elenco dei comuni per il posto dell'esempio), con le funzioni di src/site/comuni-model.ts, che usa
// anche il browser, senza un comune scelto. Le chiavi si leggono in italiano.
function comuniLeads(read: (t: Translate, locale: string, data: ComuniData) => Readonly<Record<string, string>> | null): Readonly<Record<string, Lead>> {
  const data = (): ComuniData => ({
    data: snapshot("comuni.json", isComuniSnapshot),
    inflation: snapshot("inflation.json", isInflationSnapshot),
    list: snapshot("comuni-elenco.json", isComuniListSnapshot)
  });
  const keys = Object.keys(read(translator({}), "it-IT", data()) ?? {});
  return Object.fromEntries(keys.map(key => [key, ({ t, locale }: LeadContext) => read(t, locale, data())?.[key] ?? null]));
}

// /ricchezza sul modello A2, come /regioni: frasi, cifre e larghezze delle barre da wealth.json, con le
// funzioni di src/site/wealth-model.ts, che usa anche il browser. Le chiavi si leggono in italiano.
function wealthLeads(read: (t: Translate, locale: string, data: WealthSnapshot) => Readonly<Record<string, string>> | null): Readonly<Record<string, Lead>> {
  const data = (): WealthSnapshot => snapshot("wealth.json", isWealthSnapshot);
  const keys = Object.keys(read(translator({}), "it-IT", data()) ?? {});
  return Object.fromEntries(keys.map(key => [key, ({ t, locale }: LeadContext) => read(t, locale, data())?.[key] ?? null]));
}

// /viaggio-di-un-euro, come /ricchezza: frasi, cifre, larghezze, altezze e classi da
// euro-journey.json, con le funzioni di src/site/euro-journey-model.ts, che usa anche il browser. Le chiavi
// si leggono in italiano.
function journeyLeads(
  read: (t: Translate, locale: string, data: EuroJourneySnapshot) => Readonly<Record<string, string>> | null
): Readonly<Record<string, Lead>> {
  const data = (): EuroJourneySnapshot => snapshot("euro-journey.json", isEuroJourneySnapshot);
  const keys = Object.keys(read(translator({}), "it-IT", data()) ?? {});
  return Object.fromEntries(keys.map(key => [key, ({ t, locale }: LeadContext) => read(t, locale, data())?.[key] ?? null]));
}

// /risparmio-e-debito, come /ricchezza: frasi, cifre, larghezze, altezze e classi da savings-debt.json e,
// per chi possiede il debito, da debt.json, con le funzioni di src/site/savings-debt-model.ts.
function savingsDebtLeads(
  read: (t: Translate, locale: string, data: SavingsDebtData) => Readonly<Record<string, string>> | null
): Readonly<Record<string, Lead>> {
  const data = (): SavingsDebtData => ({ sectors: snapshot("savings-debt.json", isSavingsDebtSnapshot), debt: snapshot("debt.json", isDebtSnapshot) });
  const keys = Object.keys(read(translator({}), "it-IT", data()) ?? {});
  return Object.fromEntries(keys.map(key => [key, ({ t, locale }: LeadContext) => read(t, locale, data())?.[key] ?? null]));
}

// /mappa-italia: la griglia si legge e si decodifica una volta, poi le frasi escono per ogni lingua.
function mapLeads(): Readonly<Record<string, Lead>> {
  const data = snapshot("population-grid.json", isPopulationGridSnapshot);
  const grid = decodeGrid(data);
  const income = snapshot("income-map.json", isIncomeMapSnapshot);
  const read = (t: Translate, locale: string): Readonly<Record<string, string>> => ({
    ...mapTexts(t, locale, data),
    ...cityTexts(t, locale, data, grid),
    ...emptyTexts(t, locale, data),
    ...densityTexts(t, locale, grid, income),
    ...incomeCityTexts(t, locale, income),
    ...incomeRegionTexts(t, locale, income)
  });
  return Object.fromEntries(Object.keys(read(translator({}), "it-IT")).map(key => [key, ({ t, locale }: LeadContext) => read(t, locale)[key] ?? null]));
}

function abroadLeads(read: (t: Translate, locale: string, data: ItaliansAbroadSnapshot) => Readonly<Record<string, string>>): Readonly<Record<string, Lead>> {
  const data = snapshot("italians-abroad.json", isItaliansAbroadSnapshot);
  return Object.fromEntries(
    Object.keys(read(translator({}), "it-IT", data)).map(key => [key, ({ t, locale }: LeadContext) => read(t, locale, data)[key] ?? null])
  );
}

// /italia-in-numeri: le cifre delle pagine dei temi, dagli stessi snapshot e con le funzioni dei loro
// modelli (src/site/italy-model.ts). La pagina non ha un modulo: quello che scrive è tutto qui.
export function italyData(): ItalyData {
  return {
    comeVa: snapshot("come-va.json", isComeVaSnapshot),
    pensions: snapshot("pensions.json", isPensionsSnapshot),
    debt: debtData(),
    europe: snapshot("europe.json", isEuropeWireSnapshot),
    wages: snapshot("wages.json", isWagesSnapshot),
    savings: snapshot("savings-debt.json", isSavingsDebtSnapshot),
    spending: snapshot("public-spending.json", isPublicSpendingSnapshot)
  };
}

function italyLeads(read: (t: Translate, locale: string, data: ItalyData) => Readonly<Record<string, string>> | null): Readonly<Record<string, Lead>> {
  const keys = Object.keys(read(translator({}), "it-IT", italyData()) ?? {});
  return Object.fromEntries(keys.map(key => [key, ({ t, locale }: LeadContext) => read(t, locale, italyData())?.[key] ?? null]));
}

// Gli occupati dell'ultimo anno pubblicato, gli stessi che /lavoro scrive nei dettagli
// (labour-annual-count): aprono la descrizione di ricerca della pagina.
function employedCount(): EmployedCount | null {
  const row = [...snapshot("pensions.json", isPensionsSnapshot).workersAndPensioners].reverse().find(item => item.employed !== null);
  return row === undefined || row.employed === null ? null : { year: row.year, count: row.employed };
}

// Il risultato di ricerca delle pagine che lo scrivono dai dati: per ogni pagina il titolo e la
// descrizione, con i nomi <pagina>-head-title e <pagina>-head-description.
function headTexts(page: string, head: SearchHead | null): Readonly<Record<string, string>> | null {
  return head === null ? null : { [`${page}-head-title`]: head.title, [`${page}-head-description`]: head.description };
}

// Le poche cifre che stanno in un titolo di ricerca e in nessun punto della pagina da sole.
const HEAD_FIGURES: Readonly<Record<string, Lead>> = {
  ...comeVaLeads((_t, _locale, data) => growthHeadFigures(data)),
  ...pensionsLeads((_t, _locale, data) => pensionsHeadFigures(data))
};

const HEADS: Readonly<Record<string, Lead>> = {
  ...debtLeads((t, formatters, lang, data) => headTexts("debt", debtHead(t, formatters, lang, data))),
  ...wealthLeads((t, locale, data) => headTexts("wealth", wealthHead(t, locale, data))),
  ...wealthLeads((t, locale, data) => headTexts("savings", savingsHead(t, locale, data))),
  ...comuniLeads((t, locale, data) => comuniHead(t, locale, data.data)),
  ...transactionTaxLeads((t, locale, data) => headTexts("tobin", transactionTaxHead(t, locale, data))),
  ...comeVaLeads((t, locale, data) => headTexts("labour", labourHead(t, locale, data, employedCount()))),
  // Le altre pagine di dati compongono il loro risultato di ricerca dalle frasi che già scrivono
  // (src/site/search-heads.ts): la stessa lingua, gli stessi numeri, nessun secondo calcolo.
  ...Object.fromEntries(
    TEXT_HEAD_PAGES.flatMap(page => {
      const head = (context: LeadContext): SearchHead | null => textHead(context.t, page, name => (LEADS[name] ?? HEAD_FIGURES[name])?.(context) ?? null);
      const title = [`${page}-head-title`, (context: LeadContext) => head(context)?.title ?? null] as const;
      const description = [`${page}-head-description`, (context: LeadContext) => head(context)?.description ?? null] as const;
      // La home tiene la sua descrizione fissa: è anche WebSite.description nel suo JSON-LD
      // (test/structured-data.test.ts) e parla del sito, non di una cifra.
      return page === "home" ? [title] : [title, description];
    })
  )
};

// Gli attributi content="…" della testata (meta description, og:title, og:description): titoli e descrizioni.
export const LEAD_CONTENTS: Readonly<Record<string, Lead>> = HEADS;

export const LEADS: Readonly<Record<string, Lead>> = {
  ...Object.fromEntries(
    Object.keys(readingLinks(translator({}))).map(page => [`${page}-chart-source`, ({ t }: LeadContext) => readingLinks(t)[page]?.source ?? null])
  ),
  // Il <title> delle pagine che scrivono il loro risultato di ricerca (la descrizione sta in LEAD_CONTENTS).
  ...Object.fromEntries(Object.entries(HEADS).filter(([name]) => name.endsWith("-head-title"))),
  ...homeLeads(homeTexts),
  ...comeVaLeads(growthTexts),
  ...ratesLeads((t, locale, data) => ratesTexts(t, locale, data, snapshot("come-va.json", isComeVaSnapshot))),
  // /lavoro sul modello A2, come /crescita: stesso snapshot, frasi e larghezze da src/site/labour-model.ts.
  ...comeVaLeads(labourTexts),
  // La quinta domanda di /lavoro e il tasso di disoccupazione sotto la quarta (src/site/inactivity-model.ts).
  ...comeVaLeads((t, locale, data) => inactivityTexts(t, locale, data.labour, snapshot("inactivity.json", isInactivitySnapshot))),
  // Il numero di occupati è una serie annuale distinta dal tasso trimestrale. Lo scriviamo
  // solo qui, senza scaricare le pensioni nel browser né aspettare l'anno dei pensionati.
  ...pensionsLeads((_t, locale, data) => {
    const row = [...data.workersAndPensioners].reverse().find(item => item.employed !== null);
    if (!row || row.employed === null) return null;
    return { "labour-annual-year": String(row.year), "labour-annual-count": numberFormat(locale).format(row.employed) };
  }),
  // /pressione-fiscale sul modello A2, come /crescita: frasi, cifre e schede dei governi da
  // src/site/tax-burden-model.ts.
  ...comeVaLeads(taxBurdenTexts),
  ...taxItemLeads(taxItemTexts),
  // /pensioni sul modello A2, come /disuguaglianza: frasi, cifre e righe da src/site/pensions-model.ts.
  ...pensionsLeads(pensionsTexts),
  ...debtLeads(debtTexts),
  // /regioni sul modello A2, come /previsto-e-speso: frasi, cifre e righe da src/site/regioni-model.ts,
  // per il territorio di partenza.
  ...regionsLeads(regionsTexts),
  ...transfersLeads(),
  // /comuni, come /regioni: frasi, cifre e righe da src/site/comuni-model.ts, senza un comune scelto.
  ...comuniLeads(comuniTexts),
  // /ricchezza sul modello A2, come /regioni: frasi, cifre e righe da src/site/wealth-model.ts, all'ultimo
  // anno della mediana.
  ...wealthLeads((t, locale, data) => wealthTexts(t, locale, data, snapshot("inflation.json", isInflationSnapshot))),
  ...wealthLeads((t, locale, data) => wealthRealTexts(t, locale, data, snapshot("inflation.json", isInflationSnapshot))),
  // /risparmi, sullo stesso snapshot di /ricchezza: frasi, cifre e righe da src/site/savings-model.ts.
  ...wealthLeads((t, locale, data) => savingsTexts(t, locale, data, snapshot("inflation.json", isInflationSnapshot))),
  // /europa sul modello A2, come /pressione-fiscale: frasi, cifre e righe da src/site/europe-page-model.ts.
  ...europeLeads(europePageTexts),
  // /risparmio-e-debito: frasi, cifre e righe da src/site/savings-debt-model.ts.
  ...savingsDebtLeads(savingsDebtTexts),
  // /previsto-e-speso sul modello A2, come /europa: frasi, cifre e righe da src/site/execution-model.ts.
  ...executionLeads(executionTexts),
  ...executionLeads(assessedTexts),
  // /le-mie-tasse sul modello A2, come /redditi: frasi, cifre e righe da src/site/taxes-model.ts.
  ...taxesLeads(taxesTexts),
  // /redditi sul modello A2, come /pensioni: frasi, cifre e righe da src/site/income-model.ts.
  ...incomeLeads(incomeTexts),
  // La sua terza domanda conta i contribuenti sopra le soglie con irpef.json, lo snapshot di /le-mie-tasse.
  ...taxesLeads(thresholdTexts),
  // /viaggio-di-un-euro sul modello A2, come /ricchezza: frasi, cifre e righe da src/site/euro-journey-model.ts.
  ...journeyLeads(journeyTexts),
  // /debito-pubblico: la didascalia della classifica europea, sotto le barre della sagoma.
  "europe-caption": ({ t }) => europeCaptionFor(t),
  // La home: la spesa per abitante sotto la risposta del conto, e il suo metodo nei dettagli.
  "account-per-head": ({ t, locale }) => {
    const figure = perResidentFor();
    return figure === null ? null : perResidentLine(t, moneyFormatters(locale), figure);
  },
  "account-per-head-method": ({ t, locale }) => {
    const figure = perResidentFor();
    const dates = populationDates(locale);
    return figure === null || dates === null ? null : perResidentMethod(t, moneyFormatters(locale), figure, dates.updated, dates.read);
  },
  // /disuguaglianza: la frase d'apertura, le risposte delle tre schede leggere e la didascalia della classifica.
  // /disuguaglianza sul modello A2, come /europa: frasi, cifre e righe da src/site/inequality-model.ts.
  ...inequalityLeads(inequalityTexts),
  // /italia-in-numeri: le cifre delle pagine dei temi accanto a quelle dell'UE (src/site/italy-model.ts).
  ...italyLeads(italyTexts),
  // /tobin-tax: frasi e cifre da src/site/transaction-tax-model.ts.
  ...transactionTaxLeads(transactionTaxTexts),
  // /mappa-italia: la frase e la cifra della prima vista e la città più fitta (src/site/map-model.ts).
  ...mapLeads(),
  // /italiani-nel-mondo: le frasi delle quattro domande (src/site/abroad-model.ts).
  ...abroadLeads(abroadTexts)
};

// Le larghezze scritte nello stile, una per nome: le barre del modello A2 di ogni pagina.
export const LEAD_WIDTHS: Readonly<Record<string, Lead>> = {
  ...Object.fromEntries(Object.keys(transfersWidths(transfersData())).map(key => [key, () => transfersWidths(transfersData())[key] ?? null])),
  ...journeyLeads((_t, _locale, data) => journeyWidths(data)),
  ...homeLeads(homeWidths),
  ...debtLeads((t, formatters, _lang, data) => debtWidths(t, formatters, data)),
  ...comeVaLeads((_t, _locale, data) => growthWidths(data)),
  ...ratesLeads((_t, _locale, data) => ratesWidths(data)),
  ...comeVaLeads((_t, _locale, data) => labourWidths(data)),
  ...comeVaLeads((_t, _locale, data) => inactivityWidths(data.labour, snapshot("inactivity.json", isInactivitySnapshot))),
  ...comeVaLeads((_t, _locale, data) => taxBurdenWidths(data)),
  ...taxItemLeads((_t, _locale, data) => taxItemWidths(data)),
  ...europeLeads((_t, _locale, data) => europePageWidths(data)),
  ...inequalityLeads((_t, _locale, data) => inequalityWidths(data)),
  ...abroadLeads((_t, _locale, data) => abroadWidths(data)),
  ...pensionsLeads((_t, _locale, data) => pensionsWidths(data)),
  ...incomeLeads((_t, _locale, data) => incomeWidths(data)),
  ...taxesLeads((_t, _locale, data) => thresholdWidths(data)),
  ...taxesLeads((_t, _locale, data) => taxesWidths(data)),
  ...executionLeads((_t, _locale, data) => executionWidths(data)),
  ...executionLeads((_t, _locale, data) => assessedWidths(data)),
  ...regionsLeads((_t, _locale, data) => regionsWidths(data)),
  ...comuniLeads((_t, _locale, data) => comuniWidths(data)),
  ...wealthLeads((_t, _locale, data) => wealthWidths(data)),
  ...wealthLeads((_t, _locale, data) => savingsWidths(data, snapshot("inflation.json", isInflationSnapshot))),
  ...savingsDebtLeads((_t, _locale, data) => savingsDebtWidths(data)),
  ...italyLeads(italyWidths),
  ...transactionTaxLeads((_t, _locale, data) => transactionTaxWidths(data))
};

// Le altezze che sono un dato: i tasselli in colonna della terza domanda di /pensioni e di
// /debito-pubblico, alti quanto la loro parte di quello che resta dopo il tassello più grande, e le cinque fasce dei 100 euro di reddito di /disuguaglianza. L'elemento porta
// data-lead-height="<nome>" seguito da style="height:…".
export const LEAD_HEIGHTS: Readonly<Record<string, Lead>> = {
  ...homeLeads(homeHeights),
  ...comuniLeads((_t, _locale, data) => comuniHeights(data)),
  ...debtLeads((t, formatters, _lang, data) => debtHeights(t, formatters, data)),
  ...inequalityLeads((_t, _locale, data) => inequalityHeights(data)),
  ...wealthLeads((_t, _locale, data) => wealthHeights(data)),
  ...journeyLeads((_t, _locale, data) => journeyHeights(data)),
  ...wealthLeads((_t, _locale, data) => savingsHeights(data)),
  ...savingsDebtLeads((_t, _locale, data) => savingsDebtHeights(data))
};

// Le classi scritte nell'attributo class, una per nome: le barre dei paesi di /crescita e di /pressione-fiscale, dove la riga
// dell'Italia (in primario) dipende dai dati. L'elemento porta data-lead-class="<nome>" seguito da
// class="…", e solo quel valore si riscrive.
export const LEAD_CLASSES: Readonly<Record<string, Lead>> = {
  ...homeLeads(homeClasses),
  ...regionsLeads((_t, _locale, data) => regionsClasses(data)),
  ...comuniLeads((_t, _locale, data) => comuniClasses(data)),
  ...wealthLeads((_t, _locale, data) => savingsClasses(data)),
  ...savingsDebtLeads((_t, _locale, data) => savingsDebtClasses(data)),
  ...journeyLeads((_t, _locale, data) => journeyClasses(data)),
  ...comeVaLeads((_t, _locale, data) => growthClasses(data)),
  ...comeVaLeads((_t, _locale, data) => taxBurdenClasses(data)),
  ...europeLeads((_t, _locale, data) => europePageClasses(data)),
  ...inequalityLeads((_t, _locale, data) => inequalityClasses(data)),
  ...pensionsLeads((_t, _locale, data) => pensionsClasses(data)),
  ...debtLeads((t, formatters, _lang, data) => debtClasses(t, formatters, data)),
  ...incomeLeads((_t, _locale, data) => incomeClasses(data)),
  ...taxesLeads((_t, _locale, data) => taxesClasses(data)),
  ...executionLeads((_t, _locale, data) => executionClasses(data)),
  ...transactionTaxLeads((_t, _locale, data) => transactionTaxClasses(data))
};

// Le spese autorizzate dell'ultimo anno (state-account.json) e i residenti al 1° gennaio dello stesso
// anno (europe.json, Eurostat demo_pjan).
function perResidentFor(): SpendingPerResident | null {
  const europe = decodeEuropeSnapshot(snapshot("europe.json", isEuropeWireSnapshot));
  return spendingPerResident(snapshot("state-account.json", isStateAccountSnapshot), year => europe.series.populationJanuary?.NR?.["IT"]?.[String(year)]);
}

// La versione Eurostat della serie della popolazione e il giorno in cui il portale l'ha letta
// (retrievedAt di europe.json), all'ora di Roma.
function populationDates(locale: string): { readonly updated: string; readonly read: string } | null {
  const source = decodeEuropeSnapshot(snapshot("europe.json", isEuropeWireSnapshot)).source;
  const dataset = source.datasets.find(item => item.id === "populationJanuary");
  const format = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "Europe/Rome" });
  return dataset === undefined ? null : { updated: format.format(new Date(dataset.updated)), read: format.format(new Date(source.retrievedAt)) };
}

function europeCaptionFor(t: Translate): string | null {
  const choice = defaultEuropeChoice(decodeEuropeSnapshot(snapshot("europe.json", isEuropeWireSnapshot)));
  return choice === null ? null : europeRankingCaption(t, choice);
}

export function leadContext(lang: PageLanguage): LeadContext {
  return lang === "en" ? { t: translator(EN), locale: "en-GB", lang } : { t: translator({}), locale: "it-IT", lang };
}

// L'HTML con ogni data-lead riempito. L'elemento contiene solo testo, quindi il contenuto va
// fino al primo tag di chiusura dello stesso nome. Poi le larghezze: ogni data-lead-width ha subito
// dopo, nello stesso tag, style="width:…", e solo quel valore si riscrive. Un data-lead-width
// scritto in un altro modo non resterebbe con la larghezza vecchia in silenzio: lo script si ferma.
// Le altezze e le classi allo stesso modo: data-lead-height seguito da style="height:…",
// data-lead-class seguito da class="…".
export function withLeads(html: string, lang: PageLanguage): string {
  const context = leadContext(lang);
  const written = html.replace(
    /(<(\w+)\b[^>]*\sdata-lead="([\w-]+)"[^>]*>)([\s\S]*?)(<\/\2>)/g,
    (_match, open: string, _tag: string, name: string, _old: string, close: string) => {
      const lead = LEADS[name];
      if (lead === undefined) throw new ScriptError(`data-lead="${name}" senza voce in LEADS (scripts/build-leads.ts)`);
      const text = lead(context);
      if (text === null) throw new ScriptError(`la frase "${name}" non si può scrivere: lo snapshot non basta`);
      return `${open}${escapeHtml(text)}${close}`;
    }
  );
  let widths = 0;
  const sized = written.replace(/(\sdata-lead-width="([\w-]+)" style="width:)[^";]*(")/g, (_match, open: string, name: string, close: string) => {
    const lead = LEAD_WIDTHS[name];
    if (lead === undefined) throw new ScriptError(`data-lead-width="${name}" senza voce in LEAD_WIDTHS (scripts/build-leads.ts)`);
    const width = lead(context);
    if (width === null) throw new ScriptError(`la larghezza "${name}" non si può scrivere: lo snapshot non basta`);
    widths += 1;
    return `${open}${escapeHtml(width)}${close}`;
  });
  const declared = written.split("data-lead-width=").length - 1;
  if (declared !== widths) throw new ScriptError(`${declared - widths} data-lead-width senza style="width:…" subito dopo: la larghezza non si può scrivere`);
  let heights = 0;
  const tall = sized.replace(/(\sdata-lead-height="([\w-]+)" style="height:)[^";]*(")/g, (_match, open: string, name: string, close: string) => {
    const lead = LEAD_HEIGHTS[name];
    if (lead === undefined) throw new ScriptError(`data-lead-height="${name}" senza voce in LEAD_HEIGHTS (scripts/build-leads.ts)`);
    const height = lead(context);
    if (height === null) throw new ScriptError(`l'altezza "${name}" non si può scrivere: lo snapshot non basta`);
    heights += 1;
    return `${open}${escapeHtml(height)}${close}`;
  });
  const heightDeclared = sized.split("data-lead-height=").length - 1;
  if (heightDeclared !== heights)
    throw new ScriptError(`${heightDeclared - heights} data-lead-height senza style="height:…" subito dopo: l'altezza non si può scrivere`);
  let classes = 0;
  const classed = tall.replace(/(\sdata-lead-class="([\w-]+)" class=")[^"]*(")/g, (_match, open: string, name: string, close: string) => {
    const lead = LEAD_CLASSES[name];
    if (lead === undefined) throw new ScriptError(`data-lead-class="${name}" senza voce in LEAD_CLASSES (scripts/build-leads.ts)`);
    const value = lead(context);
    if (value === null) throw new ScriptError(`la classe "${name}" non si può scrivere: lo snapshot non basta`);
    classes += 1;
    return `${open}${escapeHtml(value)}${close}`;
  });
  const classDeclared = tall.split("data-lead-class=").length - 1;
  if (classDeclared !== classes) throw new ScriptError(`${classDeclared - classes} data-lead-class senza class="…" subito dopo: la classe non si può scrivere`);
  let contents = 0;
  const headed = classed.replace(/(\scontent=")[^"]*("\sdata-lead-content="([\w-]+)")/g, (_match, open: string, close: string, name: string) => {
    const lead = LEAD_CONTENTS[name];
    if (lead === undefined) throw new ScriptError(`data-lead-content="${name}" senza voce in LEAD_CONTENTS (scripts/build-leads.ts)`);
    const value = lead(context);
    if (value === null) throw new ScriptError(`il contenuto "${name}" non si può scrivere: lo snapshot non basta`);
    contents += 1;
    return `${open}${escapeHtml(value)}${close}`;
  });
  const contentDeclared = classed.split("data-lead-content=").length - 1;
  if (contentDeclared !== contents)
    throw new ScriptError(`${contentDeclared - contents} data-lead-content senza content="…" subito prima: il contenuto non si può scrivere`);
  const paths = readingLinks(context.t);
  return withCoverStories(headed).replace(
    /(<div class="reading-links( is-related)?" data-reading="([\w-]+)">)[\s\S]*?<\/div>/g,
    (_match, open: string, related: string | undefined, page: string) => {
      const path = paths[page];
      if (path === undefined) throw new ScriptError(`Percorso di lettura sconosciuto: ${page}`);
      const { href, label } = related ? path.related : path.step;
      const tool = !related && path.step.tool ? " data-tool" : "";
      const local = lang === "en" && href.startsWith("/") ? `/en${href}` : href;
      return `${open}<a href="${escapeHtml(local)}"${tool}>${escapeHtml(label)}<span aria-hidden="true">${related ? "→" : "↓"}</span></a></div>`;
    }
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const page of sitePages()) {
    const url = new URL(page, PUBLIC);
    const html = readFileSync(url, "utf8");
    if (!html.includes("data-lead=")) continue;
    const next = withLeads(html, pageLanguage(page));
    if (next !== html) writeFileSync(url, next);
    process.stdout.write(`${page}: ${next === html ? "frase già aggiornata" : "frase scritta"}\n`);
  }
}
