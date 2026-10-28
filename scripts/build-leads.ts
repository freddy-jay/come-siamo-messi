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
// LEAD_WIDTHS con quel nome (le barre e i punti delle schede di /viaggio-di-un-euro).
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { EN } from "../src/site/i18n/en.ts";
import {
  growthCaption,
  growthFigures,
  growthLead,
  labourCaption,
  labourFigures,
  labourLead,
  taxCaption,
  taxFigures,
  taxLead
} from "../src/site/come-va-model.ts";
import { PAGE_CASE_IDS, PART_IDS, euroJourneyLeadInput, journeyFigures as pageJourneyFigures, type JourneyFigures } from "../src/site/euro-journey-model.ts";
import {
  accountLatestCardFigure,
  type CardFigure,
  catalogCounts,
  catalogLead,
  debtCardAnswer,
  debtCardFigure,
  debtHoldersCardFigure,
  debtInterestCardFigure,
  debtLead,
  type EuroJourneyLead,
  euroJourneyLead,
  executionCardFigure,
  executionLead,
  incomeCardAnswer,
  incomeCardFigure,
  incomeLead,
  incomeLeadDetail,
  labourCardAnswer,
  moneyFormatters,
  pensionsCardAnswer,
  pensionsCardFigure,
  pensionsFundingCardFigure,
  pensionsLead,
  perResidentLine,
  perResidentMethod,
  revenueCardFigure,
  type SpendingPerResident,
  spendingPerResident,
  taxesLead,
  taxReceiptFigure,
  translator,
  wealthCardAnswer,
  wealthMedianCardFigure,
  wealthTopCardFigure,
  wealthLead
} from "../src/site/leads.ts";
import { escapeHtml } from "../src/site/text.ts";
import {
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
  isInequalitySnapshot,
  isPensionsSnapshot,
  isStateAccountSnapshot,
  isTerritorialAccountsSnapshot,
  isWealthSnapshot
} from "../src/site/types.ts";
import { decodeEuropeSnapshot } from "../src/site/europe-wire.ts";
import { pensionsWorkersCardFigure } from "../src/site/pensions-model.ts";
import { giniCardFigure, inequalityLead, povertyCardFigure, rankCardFigure, rankingCardCaption } from "../src/site/inequality-model.ts";
import { defaultEuropeChoice, europeRankingCaption } from "../src/site/europe-lead.ts";
import { spendingCaption, spendingCardFigure, spendingComparison, spendingLead } from "../src/site/europe-spending-model.ts";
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
function journeyLead(t: Translate): EuroJourneyLead {
  return euroJourneyLead(t, euroJourneyLeadInput(snapshot("euro-journey.json", isEuroJourneySnapshot)));
}

// Le tre schede di /viaggio-di-un-euro, intere alla prima resa: risposte, righe, didascalie.
function journeyFigures({ t, locale }: { readonly t: Translate; readonly locale: string }): JourneyFigures {
  return pageJourneyFigures(t, locale, snapshot("euro-journey.json", isEuroJourneySnapshot));
}

interface LeadContext {
  readonly t: Translate;
  readonly locale: string;
  readonly lang: PageLanguage;
}

type Lead = (context: LeadContext) => string | null;

// La risposta della prima scheda è tre elementi di solo testo, come la scrive la scheda
// (<span> etichetta, <b> cifra, <small> nota): <nome>-label, <nome>-value, <nome>-note.
function cardLeads(name: string, figure: (context: LeadContext) => CardFigure | null): Readonly<Record<string, Lead>> {
  return {
    [`${name}-label`]: context => figure(context)?.label ?? null,
    [`${name}-value`]: context => figure(context)?.value ?? null,
    [`${name}-note`]: context => figure(context)?.note ?? null
  };
}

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
export const LEADS: Readonly<Record<string, Lead>> = {
  pensions: ({ t, locale }) => pensionsLead(t, moneyFormatters(locale), snapshot("pensions.json", isPensionsSnapshot)),
  debt: ({ t, locale, lang }) => debtLead(t, moneyFormatters(locale), lang, snapshot("debt.json", isDebtSnapshot)),
  wealth: ({ t, locale }) => wealthLead(t, moneyFormatters(locale), snapshot("wealth.json", isWealthSnapshot)),
  // /regioni: la risposta in grassetto e le due estremità della classifica, per l'ultimo anno (la
  // scelta di partenza della pagina). Due elementi perché la frase ha una parte in grassetto.
  regions: ({ t, locale }) => regionsLeadFor(t, locale)?.answer ?? null,
  "regions-ends": ({ t, locale }) => regionsLeadFor(t, locale)?.ends ?? null,
  // /europa: la risposta della prima scheda (D9), dove l'Italia spende più e meno della UE-27.
  europe: ({ t, locale }) => europeLeadFor(t, locale)?.answer ?? null,
  "europe-context": ({ t, locale }) => europeLeadFor(t, locale)?.context ?? null,
  execution: ({ t, locale }) => executionLead(t, moneyFormatters(locale), snapshot("execution.json", isExecutionSnapshot)),
  // Non legge uno snapshot: la stima dipende solo dagli scaglioni e dal reddito di partenza.
  taxes: ({ t, locale }) => taxesLead(t, locale),
  catalog: ({ t, locale }) => catalogLead(t, locale.slice(0, 2), snapshot("catalog-families.json", isCatalogIndexSnapshot)),
  "catalog-datasets": ({ locale }) => catalogCounts(moneyFormatters(locale), snapshot("catalog-families.json", isCatalogIndexSnapshot)).datasets,
  "catalog-families": ({ locale }) => catalogCounts(moneyFormatters(locale), snapshot("catalog-families.json", isCatalogIndexSnapshot)).families,
  "catalog-themes": ({ locale }) => catalogCounts(moneyFormatters(locale), snapshot("catalog-families.json", isCatalogIndexSnapshot)).themes,
  income: ({ t, locale }) => incomeLead(t, locale, snapshot("income.json", isIncomeSnapshot)),
  "income-detail": ({ t }) => incomeLeadDetail(t, snapshot("income.json", isIncomeSnapshot)),
  // /lavoro, /crescita, /pressione-fiscale: il governo e il periodo in tondo, la risposta in
  // grassetto e il confronto UE-27 dopo, per il governo in carica (l'ultimo della cronologia).
  "labour-intro": ({ t, locale }) => labourLead(t, locale, snapshot("come-va.json", isComeVaSnapshot))?.intro ?? null,
  labour: ({ t, locale }) => labourLead(t, locale, snapshot("come-va.json", isComeVaSnapshot))?.answer ?? null,
  "growth-intro": ({ t, locale }) => growthLead(t, locale, snapshot("come-va.json", isComeVaSnapshot))?.intro ?? null,
  growth: ({ t, locale }) => growthLead(t, locale, snapshot("come-va.json", isComeVaSnapshot))?.answer ?? null,
  "growth-more": ({ t, locale }) => growthLead(t, locale, snapshot("come-va.json", isComeVaSnapshot))?.more ?? null,
  "tax-intro": ({ t, locale }) => taxLead(t, locale, snapshot("come-va.json", isComeVaSnapshot))?.intro ?? null,
  tax: ({ t, locale }) => taxLead(t, locale, snapshot("come-va.json", isComeVaSnapshot))?.answer ?? null,
  "tax-more": ({ t, locale }) => taxLead(t, locale, snapshot("come-va.json", isComeVaSnapshot))?.more ?? null,
  // Il carosello della home: cifra e frase di ogni scheda.
  "card-debt-value": ({ t, locale }) => debtCardAnswer(t, moneyFormatters(locale), snapshot("debt.json", isDebtSnapshot))?.value ?? null,
  "card-debt-sentence": ({ t, locale }) => debtCardAnswer(t, moneyFormatters(locale), snapshot("debt.json", isDebtSnapshot))?.sentence ?? null,
  "card-pensions-value": ({ t, locale }) => pensionsCardAnswer(t, moneyFormatters(locale), snapshot("pensions.json", isPensionsSnapshot))?.value ?? null,
  "card-pensions-sentence": ({ t, locale }) => pensionsCardAnswer(t, moneyFormatters(locale), snapshot("pensions.json", isPensionsSnapshot))?.sentence ?? null,
  "card-labour-value": ({ t, locale }) => labourCardAnswer(t, moneyFormatters(locale), snapshot("come-va.json", isComeVaSnapshot))?.value ?? null,
  "card-labour-sentence": ({ t, locale }) => labourCardAnswer(t, moneyFormatters(locale), snapshot("come-va.json", isComeVaSnapshot))?.sentence ?? null,
  "card-wealth-value": ({ t, locale }) => wealthCardAnswer(t, moneyFormatters(locale), snapshot("wealth.json", isWealthSnapshot))?.value ?? null,
  "card-wealth-sentence": ({ t, locale }) => wealthCardAnswer(t, moneyFormatters(locale), snapshot("wealth.json", isWealthSnapshot))?.sentence ?? null,
  "card-income-value": ({ t, locale }) => incomeCardAnswer(t, moneyFormatters(locale), snapshot("income.json", isIncomeSnapshot))?.value ?? null,
  "card-income-sentence": ({ t, locale }) => incomeCardAnswer(t, moneyFormatters(locale), snapshot("income.json", isIncomeSnapshot))?.sentence ?? null,
  "euro-journey": ({ t }) => journeyLead(t).answer,
  "euro-journey-detail": ({ t }) => journeyLead(t).detail,
  // La risposta della prima scheda di ogni pagina, alla scelta di partenza.
  ...lightCardLeads("pensions-card", ({ t, locale }) => pensionsCardFigure(t, moneyFormatters(locale), snapshot("pensions.json", isPensionsSnapshot))),
  // /pensioni: le risposte delle altre due schede leggere, così nessuna scheda aspetta il JSON.
  ...lightCardLeads("pensions-workers-card", ({ t, locale }) => pensionsWorkersCardFigure(t, locale, snapshot("pensions.json", isPensionsSnapshot))),
  ...lightCardLeads("pensions-funding-card", ({ t, locale }) =>
    pensionsFundingCardFigure(t, moneyFormatters(locale), snapshot("pensions.json", isPensionsSnapshot))
  ),
  // La home: la risposta della scheda del conto (D38), etichetta, cifra e nota.
  ...lightCardLeads("account-card", ({ t, locale }) =>
    accountLatestCardFigure(t, moneyFormatters(locale), snapshot("state-account.json", isStateAccountSnapshot))
  ),
  // /debito-pubblico: le risposte delle tre schede leggere (D38).
  ...lightCardLeads("debt-card", ({ t, locale }) => debtCardFigure(t, moneyFormatters(locale), snapshot("debt.json", isDebtSnapshot))),
  ...lightCardLeads("debt-interest-card", ({ t, locale }) =>
    debtInterestCardFigure(t, moneyFormatters(locale), snapshot("state-account.json", isStateAccountSnapshot))
  ),
  ...lightCardLeads("debt-holders-card", ({ t, locale }) => debtHoldersCardFigure(t, moneyFormatters(locale), snapshot("debt.json", isDebtSnapshot))),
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
  // /redditi: la risposta della scheda della tabella.
  ...lightCardLeads("income-card", ({ t, locale }) => incomeCardFigure(t, moneyFormatters(locale), snapshot("income.json", isIncomeSnapshot))),
  // /le-mie-tasse: la testa dello scontrino per il reddito di partenza, sull'ultimo rendiconto.
  ...cardLeads("tax-receipt", ({ t, locale }) => {
    const year = snapshot("state-account.json", isStateAccountSnapshot).series.at(-1)?.year;
    return year === undefined ? null : taxReceiptFigure(t, locale, year);
  }),
  // /viaggio-di-un-euro: le tre schede leggere intere. Nella prima le quattro righe dei 100 euro,
  // nella seconda i tre stipendi col loro lordo, nella terza il primo e l'ultimo anno; le larghezze
  // delle barre e la posizione dei punti stanno in LEAD_WIDTHS.
  ...lightCardLeads("split-card", context => journeyFigures(context).split.answer),
  ...Object.fromEntries(PART_IDS.map(id => [`split-${id}`, (context: LeadContext) => journeyFigures(context).split.parts[id].value])),
  "split-caption": context => journeyFigures(context).split.caption,
  ...lightCardLeads("wages-card", context => journeyFigures(context).wages.answer),
  ...Object.fromEntries(PAGE_CASE_IDS.map(id => [`wages-${id}`, (context: LeadContext) => journeyFigures(context).wages.rows[id].value])),
  ...Object.fromEntries(PAGE_CASE_IDS.map(id => [`wages-gross-${id}`, (context: LeadContext) => journeyFigures(context).wages.rows[id].gross])),
  "wages-caption": context => journeyFigures(context).wages.caption,
  ...lightCardLeads("then-card", context => journeyFigures(context).then.answer),
  ...Object.fromEntries(PAGE_CASE_IDS.map(id => [`then-${id}`, (context: LeadContext) => journeyFigures(context).then.rows[id].value])),
  "then-first": context => journeyFigures(context).then.first,
  "then-last": context => journeyFigures(context).then.last,
  "then-caption": context => journeyFigures(context).then.caption,
  // /lavoro, /crescita, /pressione-fiscale: la scheda del governo in carica, dentro la sua sagoma.
  ...cardLeads("labour-card", ({ t, locale }) => labourFigures(t, locale, snapshot("come-va.json", isComeVaSnapshot)).answer),
  "labour-caption": ({ t }) => labourCaption(t, "employed"),
  // /crescita e /pressione-fiscale: la scheda leggera (D38), risposta e didascalia sotto il grafico.
  ...lightCardLeads("growth-card", ({ t, locale }) => growthFigures(t, locale, snapshot("come-va.json", isComeVaSnapshot)).answer),
  "growth-caption": ({ t }) => growthCaption(t, snapshot("come-va.json", isComeVaSnapshot)),
  ...lightCardLeads("tax-card", ({ t, locale }) => taxFigures(t, locale, snapshot("come-va.json", isComeVaSnapshot)).answer),
  "tax-caption": ({ t }) => taxCaption(t, snapshot("come-va.json", isComeVaSnapshot)),
  // /europa e /debito-pubblico: la didascalia della classifica, sotto le barre della sagoma.
  "europe-caption": ({ t }) => europeCaptionFor(t),
  // /europa, prima scheda: la voce di spesa più lontana dalla UE-27 e la didascalia del grafico a punti.
  ...lightCardLeads("europe-spending-card", ({ t, locale }) => {
    const comparison = europeSpendingFor();
    return comparison === null ? null : spendingCardFigure(t, locale, comparison);
  }),
  "europe-spending-caption": ({ t }) => {
    const comparison = europeSpendingFor();
    return comparison === null ? null : spendingCaption(t, comparison);
  },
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
  inequality: ({ t, locale }) => inequalityLead(t, locale, snapshot("inequality.json", isInequalitySnapshot)),
  ...lightCardLeads("inequality-gini-card", ({ t, locale }) => giniCardFigure(t, locale, snapshot("inequality.json", isInequalitySnapshot))),
  ...lightCardLeads("inequality-poverty-card", ({ t, locale }) => povertyCardFigure(t, locale, snapshot("inequality.json", isInequalitySnapshot))),
  ...lightCardLeads("inequality-europe-card", ({ t, locale }) => rankCardFigure(t, locale, snapshot("inequality.json", isInequalitySnapshot))),
  "inequality-europe-caption": ({ t }) => rankingCardCaption(t, snapshot("inequality.json", isInequalitySnapshot)),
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

// Le larghezze scritte nello stile, una per nome, in percento dei 100 euro che l'azienda spende
// (/viaggio-di-un-euro): la barra di ogni riga della prima e della seconda scheda, e nella terza il
// tratto che va dallo zero a ciascuno dei due punti, che stanno sulla sua estremità.
export const LEAD_WIDTHS: Readonly<Record<string, Lead>> = Object.fromEntries([
  ...PART_IDS.map(id => [`split-bar-${id}`, (context: LeadContext) => journeyFigures(context).split.parts[id].width] as const),
  ...PAGE_CASE_IDS.map(id => [`wages-bar-${id}`, (context: LeadContext) => journeyFigures(context).wages.rows[id].width] as const),
  ...PAGE_CASE_IDS.map(id => [`then-from-${id}`, (context: LeadContext) => journeyFigures(context).then.rows[id].from] as const),
  ...PAGE_CASE_IDS.map(id => [`then-to-${id}`, (context: LeadContext) => journeyFigures(context).then.rows[id].to] as const)
]);

function europeSpendingFor(): ReturnType<typeof spendingComparison> {
  return spendingComparison(decodeEuropeSnapshot(snapshot("europe.json", isEuropeWireSnapshot)));
}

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

function europeLeadFor(t: Translate, locale: string): ReturnType<typeof spendingLead> {
  const comparison = europeSpendingFor();
  return comparison === null ? null : spendingLead(t, locale, comparison);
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
  return sized;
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
