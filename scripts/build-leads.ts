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
// LEAD_WIDTHS con quel nome (le quattro tappe della scala di /viaggio-di-un-euro). Allo stesso modo una
// classe che dipende dai dati (la barra dell'Italia fra i 27 paesi di /crescita): data-lead-class="<nome>"
// seguito da class="…", scritta dalla voce di LEAD_CLASSES.
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { EN } from "../src/site/i18n/en.ts";
import { MILESTONE_IDS, OUTFLOW_IDS, defaultJourneyFigures, euroJourneyLeadInput, type JourneyFirstFigures } from "../src/site/euro-journey-model.ts";
import {
  type CardFigure,
  type MoneyFormatters,
  catalogCounts,
  catalogLead,
  type EuroJourneyLead,
  euroJourneyLead,
  executionCardFigure,
  executionLead,
  moneyFormatters,
  perResidentLine,
  perResidentMethod,
  revenueCardFigure,
  type SpendingPerResident,
  spendingPerResident,
  translator,
  wealthMedianCardFigure,
  wealthTopCardFigure,
  wealthLead
} from "../src/site/leads.ts";
import { escapeHtml } from "../src/site/text.ts";
import {
  type ComeVaSnapshot,
  type EuropeWireSnapshot,
  type IncomeSnapshot,
  type IrpefSnapshot,
  type InequalitySnapshot,
  type PensionsSnapshot,
  type SnapshotGuard,
  type Translate,
  isCatalogIndexSnapshot,
  isComeVaSnapshot,
  isDebtSnapshot,
  isEuroJourneySnapshot,
  isEuropeDebtSnapshot,
  isEuropeWireSnapshot,
  isExecutionSnapshot,
  isIncomeSnapshot,
  isIrpefSnapshot,
  isInequalitySnapshot,
  isPensionsSnapshot,
  isStateAccountSnapshot,
  type StateAccountSnapshot,
  isTerritorialAccountsSnapshot,
  isWealthSnapshot
} from "../src/site/types.ts";
import { decodeEuropeSnapshot } from "../src/site/europe-wire.ts";
import { pensionsClasses, pensionsTexts, pensionsWidths } from "../src/site/pensions-model.ts";
import { incomeClasses, incomeTexts, incomeWidths } from "../src/site/income-model.ts";
import { taxesClasses, taxesTexts, taxesWidths } from "../src/site/taxes-model.ts";
import { inequalityTexts, inequalityWidths } from "../src/site/inequality-model.ts";
import { defaultEuropeChoice, europeRankingCaption } from "../src/site/europe-lead.ts";
import { europePageClasses, europePageTexts, europePageWidths } from "../src/site/europe-page-model.ts";
import { regionsLead, residualAnswer, residualCaption } from "../src/site/regioni-model.ts";
import {
  type Insight,
  debtRankInsight,
  growthInsight,
  incomeInsight,
  insightsLead,
  interestInsight,
  regionsInsight,
  wealthInsight,
  workersInsight
} from "../src/site/insights-model.ts";
import { homeTexts, homeWidths } from "../src/site/home-model.ts";
import { debtTexts, debtWidths, type DebtPageData } from "../src/site/debt-model.ts";
import { growthClasses, growthTexts, growthWidths } from "../src/site/growth-model.ts";
import { labourTexts, labourWidths } from "../src/site/labour-model.ts";
import { taxBurdenClasses, taxBurdenTexts, taxBurdenWidths } from "../src/site/tax-burden-model.ts";
import { pageLanguage, sitePages, type PageLanguage } from "./build-preloads.ts";
import { ScriptError, SnapshotShapeError } from "./errors.ts";

const PUBLIC = new URL("../public/", import.meta.url);

function snapshot<T>(file: string, guard: SnapshotGuard<T>): T {
  const path = new URL(`data/${file}`, PUBLIC);
  const payload: unknown = JSON.parse(readFileSync(path, "utf8"));
  if (!guard(payload)) throw new SnapshotShapeError(path.pathname, `snapshot ${file} fuori forma`);
  return payload;
}

// La frase del viaggio di un euro: i numeri dal modello, il testo da leads.ts.
function journeyLead(t: Translate): EuroJourneyLead | null {
  const input = euroJourneyLeadInput(snapshot("euro-journey.json", isEuroJourneySnapshot));
  return input === null ? null : euroJourneyLead(t, input);
}

// Le tre schede del viaggio, intere alla prima resa: risposte, scala, carrelli e litro.
function journeyFigures({ t, locale }: { readonly t: Translate; readonly locale: string }): JourneyFirstFigures | null {
  return defaultJourneyFigures(t, locale, snapshot("euro-journey.json", isEuroJourneySnapshot));
}

interface LeadContext {
  readonly t: Translate;
  readonly locale: string;
  readonly lang: PageLanguage;
}

type Lead = (context: LeadContext) => string | null;

// La risposta di una scheda leggera (D38): etichetta e cifra. La nota alla prima resa è vuota (c'è
// solo con «Rivalutato a oggi», che arriva da un gesto del lettore), quindi nell'HTML non c'è: un
// <small> vuoto terrebbe 4px di spazio che la scheda poi toglie.
function lightCardLeads(name: string, figure: (context: LeadContext) => CardFigure | null): Readonly<Record<string, Lead>> {
  return {
    [`${name}-label`]: context => figure(context)?.label ?? null,
    [`${name}-value`]: context => figure(context)?.value ?? null
  };
}

// Una scheda di /in-un-grafico: il fatto che fa da titolo e la riga di didascalia, dalle funzioni di
// src/site/insights-model.ts che la pagina usa per disegnare la stessa scheda.
function insightLeads(id: Insight["id"], insight: (context: LeadContext) => Insight | null): Readonly<Record<string, Lead>> {
  return {
    [`insight-${id}-title`]: context => insight(context)?.title ?? null,
    [`insight-${id}-caption`]: context => insight(context)?.caption ?? null
  };
}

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

// /disuguaglianza sul modello A2, come /europa: frasi, cifre e larghezze delle barre da inequality.json,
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

// /redditi sul modello A2, come /pensioni: frasi, cifre, larghezze delle barre e degli intervalli per età
// e classi del segno della media da income.json, con le funzioni di src/site/income-model.ts, che usa
// anche il browser. Le chiavi si leggono in italiano.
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

export const LEADS: Readonly<Record<string, Lead>> = {
  ...homeLeads(homeTexts),
  ...comeVaLeads(growthTexts),
  // /lavoro sul modello A2, come /crescita: stesso snapshot, frasi e larghezze da src/site/labour-model.ts.
  ...comeVaLeads(labourTexts),
  // /pressione-fiscale sul modello A2, come /crescita: frasi, cifre e schede dei governi da
  // src/site/tax-burden-model.ts.
  ...comeVaLeads(taxBurdenTexts),
  // /pensioni sul modello A2, come /disuguaglianza: frasi, cifre e righe da src/site/pensions-model.ts.
  ...pensionsLeads(pensionsTexts),
  ...debtLeads(debtTexts),
  wealth: ({ t, locale }) => wealthLead(t, moneyFormatters(locale), snapshot("wealth.json", isWealthSnapshot)),
  // /regioni: la risposta in grassetto e le due estremità della classifica, per l'ultimo anno (la
  // scelta di partenza della pagina). Due elementi perché la frase ha una parte in grassetto.
  regions: ({ t, locale }) => regionsLeadFor(t, locale)?.answer ?? null,
  "regions-ends": ({ t, locale }) => regionsLeadFor(t, locale)?.ends ?? null,
  // /europa sul modello A2, come /pressione-fiscale: frasi, cifre e righe da src/site/europe-page-model.ts.
  ...europeLeads(europePageTexts),
  execution: ({ t, locale }) => executionLead(t, moneyFormatters(locale), snapshot("execution.json", isExecutionSnapshot)),
  // /le-mie-tasse sul modello A2, come /redditi: frasi, cifre e righe da src/site/taxes-model.ts.
  ...taxesLeads(taxesTexts),
  catalog: ({ t, locale }) => catalogLead(t, locale.slice(0, 2), snapshot("catalog-families.json", isCatalogIndexSnapshot)),
  "catalog-datasets": ({ locale }) => catalogCounts(moneyFormatters(locale), snapshot("catalog-families.json", isCatalogIndexSnapshot)).datasets,
  "catalog-families": ({ locale }) => catalogCounts(moneyFormatters(locale), snapshot("catalog-families.json", isCatalogIndexSnapshot)).families,
  "catalog-themes": ({ locale }) => catalogCounts(moneyFormatters(locale), snapshot("catalog-families.json", isCatalogIndexSnapshot)).themes,
  // /redditi sul modello A2, come /pensioni: frasi, cifre e righe da src/site/income-model.ts.
  ...incomeLeads(incomeTexts),
  // Il carosello della home: cifra e frase di ogni scheda.
  "euro-journey": ({ t }) => journeyLead(t)?.answer ?? null,
  "euro-journey-detail": ({ t }) => journeyLead(t)?.detail ?? null,
  // La risposta della prima scheda di ogni pagina, alla scelta di partenza.
  // /ricchezza: le risposte delle due schede leggere (D38), la famiglia di mezzo e il 10% più ricco.
  ...lightCardLeads("wealth-median-card", ({ t, locale }) => wealthMedianCardFigure(t, moneyFormatters(locale), snapshot("wealth.json", isWealthSnapshot))),
  ...lightCardLeads("wealth-top-card", ({ t, locale }) => wealthTopCardFigure(t, moneyFormatters(locale), snapshot("wealth.json", isWealthSnapshot))),
  // /previsto-e-speso: le due schede leggere, risposta e percorso di due tappe.
  ...lightCardLeads(
    "execution-card",
    ({ t, locale }) => executionCardFigure(t, moneyFormatters(locale), snapshot("execution.json", isExecutionSnapshot))?.answer ?? null
  ),
  "execution-from": ({ t, locale }) => executionCardFigure(t, moneyFormatters(locale), snapshot("execution.json", isExecutionSnapshot))?.from ?? null,
  "execution-to": ({ t, locale }) => executionCardFigure(t, moneyFormatters(locale), snapshot("execution.json", isExecutionSnapshot))?.to ?? null,
  ...lightCardLeads(
    "revenue-card",
    ({ t, locale }) => revenueCardFigure(t, moneyFormatters(locale), snapshot("execution.json", isExecutionSnapshot))?.answer ?? null
  ),
  "revenue-from": ({ t, locale }) => revenueCardFigure(t, moneyFormatters(locale), snapshot("execution.json", isExecutionSnapshot))?.from ?? null,
  "revenue-to": ({ t, locale }) => revenueCardFigure(t, moneyFormatters(locale), snapshot("execution.json", isExecutionSnapshot))?.to ?? null,
  // /regioni: la risposta e le due cifre di contorno, dentro la sagoma della prima scheda.
  ...lightCardLeads("regions-card", regionsAnswerFor),
  "regions-caption": regionsCaptionFor,
  // /viaggio-di-un-euro: le tre schede leggere intere. Nella prima, le quattro tappe della scala
  // (azienda, lordo, netto, carrello) e le quattro uscite fra una tappa e l'altra; la larghezza
  // delle barre sta in LEAD_WIDTHS.
  ...lightCardLeads("coins-card", context => journeyFigures(context)?.coins.answer ?? null),
  ...Object.fromEntries(MILESTONE_IDS.map(id => [`coins-mile-${id}`, (context: LeadContext) => journeyFigures(context)?.coins.milestones[id].value ?? null])),
  ...Object.fromEntries(OUTFLOW_IDS.map(id => [`coins-step-${id}`, (context: LeadContext) => journeyFigures(context)?.coins.outflows[id] ?? null])),
  "coins-range": context => journeyFigures(context)?.range ?? null,
  ...lightCardLeads("carts-card", context => journeyFigures(context)?.carts.answer ?? null),
  ...Object.fromEntries(
    (["food", "bar", "average", "goods", "fuel"] as const).map(basket => [
      `carts-${basket}`,
      (context: LeadContext) => journeyFigures(context)?.carts.values[basket] ?? null
    ])
  ),
  "carts-withheld": context => journeyFigures(context)?.carts.withheld ?? null,
  ...lightCardLeads("litre-card", context => journeyFigures(context)?.litre.answer ?? null),
  "litre-product": context => journeyFigures(context)?.litre.product ?? null,
  "litre-taxes": context => journeyFigures(context)?.litre.taxes ?? null,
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
  // /in-un-grafico: la frase d'apertura e, per ognuna delle sette schede, il fatto e la didascalia.
  insights: ({ t, locale }) => insightsLead(t, locale, snapshot("state-account.json", isStateAccountSnapshot)),
  ...insightLeads("interest", ({ t, locale }) => interestInsight(t, locale, snapshot("state-account.json", isStateAccountSnapshot))),
  ...insightLeads("growth", ({ t, locale }) => growthInsight(t, locale, snapshot("come-va.json", isComeVaSnapshot))),
  ...insightLeads("debtRank", ({ t, locale }) => debtRankInsight(t, locale, snapshot("europe-debt.json", isEuropeDebtSnapshot))),
  ...insightLeads("workers", ({ t, locale }) => workersInsight(t, locale, snapshot("pensions.json", isPensionsSnapshot))),
  ...insightLeads("income", ({ t, locale }) => incomeInsight(t, locale, snapshot("income.json", isIncomeSnapshot))),
  ...insightLeads("wealth", ({ t, locale }) => wealthInsight(t, locale, snapshot("wealth.json", isWealthSnapshot))),
  ...insightLeads("regions", ({ t, locale }) => regionsInsight(t, locale, snapshot("territorial-accounts.json", isTerritorialAccountsSnapshot)))
};

// Le larghezze scritte nello stile, una per nome: la barra di ogni tappa della scala del viaggio, in
// percento di quello che l'azienda spende.
export const LEAD_WIDTHS: Readonly<Record<string, Lead>> = {
  ...Object.fromEntries(MILESTONE_IDS.map(id => [`coins-bar-${id}`, (context: LeadContext) => journeyFigures(context)?.coins.milestones[id].width ?? null])),
  ...homeLeads(homeWidths),
  ...debtLeads((t, formatters, _lang, data) => debtWidths(t, formatters, data)),
  ...comeVaLeads((_t, _locale, data) => growthWidths(data)),
  ...comeVaLeads((_t, _locale, data) => labourWidths(data)),
  ...comeVaLeads((_t, _locale, data) => taxBurdenWidths(data)),
  ...europeLeads((_t, _locale, data) => europePageWidths(data)),
  ...inequalityLeads((_t, _locale, data) => inequalityWidths(data)),
  ...pensionsLeads((_t, _locale, data) => pensionsWidths(data)),
  ...incomeLeads((_t, _locale, data) => incomeWidths(data)),
  ...taxesLeads((_t, _locale, data) => taxesWidths(data))
};

// Le classi scritte nell'attributo class, una per nome: le barre dei paesi di /crescita e di /pressione-fiscale, dove la riga
// dell'Italia (in primario) dipende dai dati. L'elemento porta data-lead-class="<nome>" seguito da
// class="…", e solo quel valore si riscrive.
export const LEAD_CLASSES: Readonly<Record<string, Lead>> = {
  ...comeVaLeads((_t, _locale, data) => growthClasses(data)),
  ...comeVaLeads((_t, _locale, data) => taxBurdenClasses(data)),
  ...europeLeads((_t, _locale, data) => europePageClasses(data)),
  ...pensionsLeads((_t, _locale, data) => pensionsClasses(data)),
  ...incomeLeads((_t, _locale, data) => incomeClasses(data)),
  ...taxesLeads((_t, _locale, data) => taxesClasses(data))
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

function regionsLeadFor(t: Translate, locale: string): ReturnType<typeof regionsLead> {
  const accounts = snapshot("territorial-accounts.json", isTerritorialAccountsSnapshot);
  const year = accounts.years.at(-1);
  return year === undefined ? null : regionsLead(t, locale, accounts, year);
}

function regionsAnswerFor({ t }: LeadContext): CardFigure | null {
  const accounts = snapshot("territorial-accounts.json", isTerritorialAccountsSnapshot);
  const year = accounts.years.at(-1);
  return year === undefined ? null : residualAnswer(t, accounts, year);
}

function regionsCaptionFor({ t }: LeadContext): string | null {
  const year = snapshot("territorial-accounts.json", isTerritorialAccountsSnapshot).years.at(-1);
  return year === undefined ? null : residualCaption(t, year);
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
// Le classi allo stesso modo: data-lead-class seguito da class="…".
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
  let classes = 0;
  const classed = sized.replace(/(\sdata-lead-class="([\w-]+)" class=")[^"]*(")/g, (_match, open: string, name: string, close: string) => {
    const lead = LEAD_CLASSES[name];
    if (lead === undefined) throw new ScriptError(`data-lead-class="${name}" senza voce in LEAD_CLASSES (scripts/build-leads.ts)`);
    const value = lead(context);
    if (value === null) throw new ScriptError(`la classe "${name}" non si può scrivere: lo snapshot non basta`);
    classes += 1;
    return `${open}${escapeHtml(value)}${close}`;
  });
  const classDeclared = sized.split("data-lead-class=").length - 1;
  if (classDeclared !== classes) throw new ScriptError(`${classDeclared - classes} data-lead-class senza class="…" subito dopo: la classe non si può scrivere`);
  return classed;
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
