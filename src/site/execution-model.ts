// /previsto-e-speso sul modello A2 (CLAUDE.md, «Il modello A2»): «Quanto è stato pagato
// dell’autorizzato?» risposto con le spese finali dell'ultimo rendiconto (bilancio iniziale,
// autorizzazione definitiva, pagato in conto competenza), poi quattro domande che si seguono (consegna
// in docs/design/developer-handoff, «Previsto e speso»): gli altri anni, le categorie di spesa che pagano
// più o meno del bilancio iniziale, le entrate riscosse rispetto alle previste e le tipologie di imposta
// da cui viene lo scarto. Frasi, cifre e larghezze delle barre escono da qui: le scrive nell'HTML
// scripts/build-leads.ts, le riscrive il browser all'arrivo dei dati (src/site/execution-page.ts) e
// test/execution.test.ts controlla che dicano quello che dice lo snapshot. Foglia senza DOM.
//
// Una fonte sola, execution.json: il rendiconto generale dello Stato pubblicato dal MEF su BDAP, spese
// per capitolo ed entrate per articolo (scripts/sync-analyses.ts). Le spese finali escludono il rimborso
// delle passività finanziarie (categoria 61), le entrate finali l'accensione di prestiti (Titolo IV), come
// nel resto del sito (budget-totals.ts). Le previsioni definitive sono un tetto o una stima, non soldi
// pagati o incassati. Sono calcoli del portale, e la pagina lo dice dove li mostra: le somme, le quote e
// le differenze. Quote e differenze delle domande 2-5 si fanno sui valori pieni, come la consegna le
// verifica (l'IRPEF è 10,4 miliardi sotto la previsione, non i 10,3 che darebbero 234,5 − 244,8): le
// tabelle dicono che, rifatte sulle cifre arrotondate, possono scostarsi di 0,1. Solo la frase della
// prima domanda fa la differenza sulle cifre che stampa accanto (941,6 − 843,9 = 97,7), come prima di
// A2 (budget-totals.ts, executionAnswerFigures). Nessuna differenza si chiama risparmio, spreco o evasione.

import { halfWidths, barWidths, roundedLimit, signedCompositionRows, symmetricLimit, widthStyle, type SignedComposition } from "./answer-bars.ts";
import { budgetCategoryLabels, hasCode, revenueTitleLabels, taxTypeLabels } from "./budget-items.ts";
import { executionAnswerFigures, revenueCollectionTotals, spendingExecutionTotals } from "./budget-totals.ts";
import { compactMoney, moneyFormatters, type MoneyFormatters } from "./leads.ts";
import { MINUS, numberFormat, tidyLabel, type NumberFormat } from "./text.ts";
import type { CsvFile } from "./csv.ts";
import type { BudgetExecutionYear, ExecutionSnapshot, RevenueCollectionYear, Translate } from "./types.ts";

// Le categorie e i titoli che il resto del sito tiene fuori dai totali «finali».
const EXCLUDED_SPENDING_CODE = "61";
const EXCLUDED_REVENUE_CODE = "4";
// Le righe dei due grafici degli scarti: le otto differenze più grandi in valore assoluto; tabelle con tutte.
export const SHOWN_GAPS = 8;
const BILLION = 1_000_000_000;

// Una quota in percentuale, null su una base non positiva (nessuna quota su una base negativa o nulla).
function share(part: number, base: number): number | null {
  return base > 0 ? (part / base) * 100 : null;
}

// --- Domanda 1: iniziale, definitivo e pagato dell'ultimo anno --------------------------------------
export interface SpendingFigures {
  readonly year: number;
  readonly initial: number;
  readonly definitive: number;
  readonly paid: number;
  // Autorizzato meno pagato, sulle cifre stampate (97,7 e non 97,6 nel 2025).
  readonly unspent: number;
  // Impegni degli anni precedenti pagati nell'anno: fuori dal confronto.
  readonly paidResiduals: number;
}

export function spendingFigures(data: ExecutionSnapshot): SpendingFigures | null {
  const row = data.budgetExecution.at(-1);
  if (row === undefined) return null;
  const totals = spendingExecutionTotals(row);
  if (!(totals.definitive > 0)) return null;
  return {
    year: row.year,
    initial: totals.initial,
    definitive: totals.definitive,
    paid: totals.paidCompetence,
    unspent: executionAnswerFigures(totals).unspent,
    paidResiduals: totals.paidResiduals
  };
}

// --- Domanda 2: gli altri anni ------------------------------------------------------------------------
export interface HistoryRow {
  readonly year: number;
  readonly definitive: number;
  readonly paid: number;
  // Pagato in % dell'autorizzato, sui valori pieni: calcolo del portale.
  readonly share: number | null;
}

export interface HistoryFigures {
  readonly rows: readonly HistoryRow[];
  readonly latest: HistoryRow & { readonly share: number };
  readonly lowest: HistoryRow & { readonly share: number };
  readonly highest: HistoryRow & { readonly share: number };
}

export function historyRows(data: ExecutionSnapshot): readonly HistoryRow[] {
  return data.budgetExecution.map((row: BudgetExecutionYear) => {
    const totals = spendingExecutionTotals(row);
    return { year: row.year, definitive: totals.definitive, paid: totals.paidCompetence, share: share(totals.paidCompetence, totals.definitive) };
  });
}

function withShare(row: HistoryRow | undefined): (HistoryRow & { readonly share: number }) | null {
  return row !== undefined && row.share !== null ? { ...row, share: row.share } : null;
}

export function historyFigures(data: ExecutionSnapshot): HistoryFigures | null {
  const rows = historyRows(data);
  const known = rows.filter(row => row.share !== null);
  // A parità, l'anno più recente: è quello che il lettore ha appena visto.
  const lowest = withShare(
    known.reduce<HistoryRow | undefined>((best, row) => (best === undefined || (row.share ?? 0) <= (best.share ?? 0) ? row : best), undefined)
  );
  const highest = withShare(
    known.reduce<HistoryRow | undefined>((best, row) => (best === undefined || (row.share ?? 0) >= (best.share ?? 0) ? row : best), undefined)
  );
  const latest = withShare(rows.at(-1));
  if (latest === null || lowest === null || highest === null) return null;
  return { rows, latest, lowest, highest };
}

// --- Domanda 3: le categorie di spesa, pagato meno bilancio iniziale ----------------------------------
export interface CategoryRow {
  readonly code: string;
  // Il nome ufficiale del rendiconto, in maiuscolo come lo pubblica BDAP.
  readonly official: string;
  readonly initial: number;
  readonly definitive: number;
  readonly paid: number;
  // Pagato meno iniziale, sui valori pieni.
  readonly gap: number;
}

export interface CategoryFigures {
  readonly year: number;
  // Tutte le categorie delle spese finali, dalla differenza più alta alla più bassa.
  readonly rows: readonly CategoryRow[];
  // Le otto del grafico (le differenze più grandi in valore assoluto), nello stesso ordine.
  readonly shown: readonly CategoryRow[];
  // La cifra della risposta: la categoria che paga di più oltre il bilancio iniziale; se nessuna lo
  // supera, quella più sotto.
  readonly headline: CategoryRow;
  // Le categorie che hanno pagato più della loro autorizzazione definitiva (sui valori pieni).
  readonly overDefinitive: readonly CategoryRow[];
}

const byGap = (a: { readonly gap: number; readonly code: string }, b: { readonly gap: number; readonly code: string }): number =>
  b.gap - a.gap || a.code.localeCompare(b.code, "en", { numeric: true });
const bySize = (a: { readonly gap: number; readonly code: string }, b: { readonly gap: number; readonly code: string }): number =>
  Math.abs(b.gap) - Math.abs(a.gap) || byGap(a, b);

function largest<Row extends { readonly gap: number; readonly code: string }>(rows: readonly Row[]): readonly Row[] {
  const codes = new Set(
    [...rows]
      .sort(bySize)
      .slice(0, SHOWN_GAPS)
      .map(row => row.code)
  );
  return rows.filter(row => codes.has(row.code));
}

export function categoryFigures(data: ExecutionSnapshot): CategoryFigures | null {
  const row = data.budgetExecution.at(-1);
  if (row === undefined) return null;
  const rows: CategoryRow[] = row.categories
    .filter(item => item.code !== EXCLUDED_SPENDING_CODE)
    .map(item => ({
      code: item.code,
      official: item.label,
      initial: item.initial,
      definitive: item.definitive,
      paid: item.paidCompetence,
      gap: item.paidCompetence - item.initial
    }))
    .sort(byGap);
  const first = rows[0];
  const last = rows.at(-1);
  if (first === undefined || last === undefined) return null;
  return {
    year: row.year,
    rows,
    shown: largest(rows),
    headline: first.gap > 0 ? first : last,
    overDefinitive: rows.filter(item => item.paid > item.definitive)
  };
}

// --- Domanda 4: le entrate finali per titolo, riscosso meno previsto --------------------------------
export interface TitleRow {
  readonly code: string;
  readonly official: string;
  readonly definitive: number;
  readonly collected: number;
  // Riscosso meno previsione definitiva, sui valori pieni: negativo per il minor riscosso.
  readonly gap: number;
  // Riscosso in % della previsione definitiva, sui valori pieni.
  readonly share: number | null;
}

export interface RevenueFigures {
  readonly composition: SignedComposition;
  readonly year: number;
  // I titoli delle entrate finali, nell'ordine del rendiconto (I, II, III).
  readonly titles: readonly TitleRow[];
  readonly definitive: number;
  readonly collected: number;
  readonly share: number | null;
  readonly assessed: number;
  readonly paidToTreasury: number;
  readonly awaitingTransfer: number;
}

// Le entrate dello stesso anno delle spese della prima domanda.
function revenueRow(data: ExecutionSnapshot): RevenueCollectionYear | null {
  const year = data.budgetExecution.at(-1)?.year;
  return data.revenueCollection.find(row => row.year === year) ?? null;
}

export function revenueFigures(data: ExecutionSnapshot): RevenueFigures | null {
  const row = revenueRow(data);
  if (row === null) return null;
  const totals = revenueCollectionTotals(row);
  const titles = row.categories
    .filter(item => item.code !== EXCLUDED_REVENUE_CODE)
    .map(item => ({
      code: item.code,
      official: item.label,
      definitive: item.definitive,
      collected: item.collected,
      gap: item.collected - item.definitive,
      share: share(item.collected, item.definitive)
    }))
    .sort((a, b) => a.code.localeCompare(b.code, "en", { numeric: true }));
  if (!titles.length) return null;
  const composition = signedCompositionRows(titles.map(item => item.gap / BILLION));
  if (composition === null) return null;
  return {
    composition,
    year: row.year,
    titles,
    definitive: totals.definitive,
    collected: totals.collected,
    share: share(totals.collected, totals.definitive),
    assessed: totals.assessed,
    paidToTreasury: totals.paidToTreasury,
    awaitingTransfer: totals.awaitingTransfer
  };
}

// --- Domanda 5: le tipologie di imposta del Titolo I --------------------------------------------------
export interface TaxTypeRow {
  readonly code: string;
  readonly official: string;
  readonly articles: number;
  readonly definitive: number;
  readonly collected: number;
  // Riscosso meno previsione definitiva, sui valori pieni. Il file di prova della consegna
  // (revenue-detail-2025.json) scrive gap = previsto − riscosso, con il segno opposto: qui il segno è
  // quello della pagina, negativo quando si è riscosso meno del previsto.
  readonly gap: number;
}

export interface TaxTypeFigures {
  readonly year: number;
  // Tutte le tipologie, dalla differenza più bassa (il minor riscosso più grande) alla più alta.
  readonly rows: readonly TaxTypeRow[];
  readonly shown: readonly TaxTypeRow[];
  // La differenza più grande in valore assoluto.
  readonly headline: TaxTypeRow;
  readonly articles: number;
  // I totali del Titolo I dello stesso anno, a cui le tipologie tornano (sync-analyses.ts lo controlla).
  readonly definitive: number;
  readonly collected: number;
  readonly gap: number;
}

const byShortfall = (a: TaxTypeRow, b: TaxTypeRow): number => a.gap - b.gap || a.code.localeCompare(b.code, "en", { numeric: true });

export function taxTypeFigures(data: ExecutionSnapshot): TaxTypeFigures | null {
  const row = revenueRow(data);
  const title = row?.categories.find(item => item.code === "1");
  if (row === null || title === undefined) return null;
  const rows: TaxTypeRow[] = row.taxTypes
    .map(item => ({
      code: item.code,
      official: item.label,
      articles: item.articles,
      definitive: item.definitive,
      collected: item.collected,
      gap: item.collected - item.definitive
    }))
    .sort(byShortfall);
  const headline = [...rows].sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap) || byShortfall(a, b))[0];
  if (headline === undefined) return null;
  return {
    year: row.year,
    rows,
    shown: largest(rows).slice().sort(byShortfall),
    headline,
    articles: rows.reduce((total, item) => total + item.articles, 0),
    definitive: title.definitive,
    collected: title.collected,
    gap: title.collected - title.definitive
  };
}

// --- Le parole ------------------------------------------------------------------------------------------
interface Words {
  readonly money: MoneyFormatters;
  readonly one: NumberFormat;
  readonly tick: NumberFormat;
  readonly euros: NumberFormat;
  // «843,9», senza unità: le righe delle barre, con l'unità nel titolo del grafico.
  readonly bn: (value: number) => string;
  // «+8,0», «−31,2», «0,0»: una differenza in miliardi con il segno sempre scritto.
  readonly signedBn: (value: number) => string;
  // «843,9 mld €».
  readonly amount: (value: number) => string;
  readonly signedAmount: (value: number) => string;
  readonly percent: (value: number | null) => string;
}

function words(t: Translate, locale: string): Words {
  const money = moneyFormatters(locale);
  const one = money.decimal;
  const bn = (value: number): string => one.format(Math.abs(value) / BILLION);
  return {
    money,
    one,
    tick: numberFormat(locale, { maximumFractionDigits: 1 }),
    euros: numberFormat(locale, { minimumFractionDigits: 0, maximumFractionDigits: 2 }),
    bn: value => (value < 0 ? `${MINUS}${bn(value)}` : bn(value)),
    signedBn: value => {
      const shown = bn(value);
      if (Number(shown.replace(/\D/g, "")) === 0) return one.format(0);
      return `${value < 0 ? MINUS : "+"}${shown}`;
    },
    amount: value => compactMoney(t, money, value),
    signedAmount: value => compactMoney(t, money, value, true),
    percent: value => (value === null ? t`n.d.` : `${one.format(value)}%`)
  };
}

// Il nome leggibile di una categoria di spesa, di un titolo e di una tipologia di imposta; il nome
// ufficiale resta nelle tabelle dei dettagli.
export function categoryName(t: Translate, row: { readonly code: string; readonly official: string }): string {
  const names = budgetCategoryLabels(t);
  return hasCode(names, row.code) ? names[row.code] : tidyLabel(row.official);
}

export function titleName(t: Translate, row: { readonly code: string; readonly official: string }): string {
  const names = revenueTitleLabels(t);
  return hasCode(names, row.code) ? names[row.code] : tidyLabel(row.official);
}

export function taxTypeName(t: Translate, row: { readonly official: string }): string {
  return taxTypeLabels(t)[row.official.toLocaleLowerCase("it-IT")] ?? tidyLabel(row.official);
}

function spendingTexts(t: Translate, w: Words, figures: SpendingFigures): Record<string, string> {
  const limit = spendingLimit(figures);
  return {
    "exec-lead": t`Nel ${figures.year}, su ${w.bn(figures.definitive)}\u00a0miliardi di euro autorizzati in via definitiva per le spese di quell’anno, lo Stato ne ha pagati ${w.bn(figures.paid)} nello stesso anno. Il confronto esclude ${w.bn(figures.paidResiduals)}\u00a0miliardi pagati per impegni degli anni precedenti.`,
    "exec-paid-label": t`Pagato per le spese del ${figures.year} (in conto competenza)`,
    "exec-paid-value": w.amount(figures.paid),
    "exec-paid-note":
      figures.unspent > 0
        ? t`Su ${w.bn(figures.definitive)}\u00a0miliardi autorizzati in via definitiva, ${w.bn(figures.unspent)}\u00a0miliardi non risultano pagati in conto competenza. Il bilancio iniziale ne prevedeva ${w.bn(figures.initial)}.`
        : t`I pagamenti in conto competenza raggiungono l’autorizzazione definitiva di ${w.bn(figures.definitive)}\u00a0miliardi. Il bilancio iniziale ne prevedeva ${w.bn(figures.initial)}.`,
    "exec-paid-title": t`Spese finali, ${figures.year}, miliardi di euro`,
    "exec-paid-initial-value": w.bn(figures.initial),
    "exec-paid-definitive-value": w.bn(figures.definitive),
    "exec-paid-paid-value": w.bn(figures.paid),
    "exec-paid-scale-high": t`${w.tick.format(limit)}\u00a0mld\u00a0€`,
    "exec-paid-residuals": t`Oltre al pagato in conto competenza, nel ${figures.year} lo Stato ha pagato ${w.amount(figures.paidResiduals)} di impegni presi negli anni precedenti (i residui): stanno fuori da questo confronto, che riguarda le spese di quell’anno.`
  };
}

export function spendingLimit(figures: SpendingFigures): number {
  return roundedLimit([figures.initial, figures.definitive, figures.paid].map(value => value / BILLION));
}

function historyTexts(t: Translate, w: Words, history: HistoryFigures): Record<string, string> {
  const first = history.rows[0]?.year ?? history.latest.year;
  const range =
    history.lowest.year === history.highest.year
      ? ""
      : t`Dal ${first} al ${history.latest.year} la quota più bassa è del ${history.lowest.year}, ${w.percent(history.lowest.share)}, la più alta del ${history.highest.year}, ${w.percent(history.highest.share)}.`;
  return {
    "exec-history-label": t`Pagato in conto competenza, in % dell’autorizzato definitivo, ${history.latest.year}`,
    "exec-history-value": w.percent(history.latest.share),
    "exec-history-note":
      `${range} ${t`È un calcolo del portale sulle somme del rendiconto: da solo non dice se una spesa è stata rinviata, risparmiata o non fatta.`}`.trim(),
    "exec-history-title": t`Autorizzazioni definitive e pagamenti in conto competenza, dal ${first} al ${history.latest.year}, miliardi di euro`
  };
}

function categoryTexts(t: Translate, w: Words, categories: CategoryFigures): Record<string, string> {
  const headline = categories.headline;
  const name = categoryName(t, headline);
  const below = categories.rows.filter(row => row.gap < 0);
  const above = categories.rows.filter(row => row.gap > 0);
  const deepest = below.at(-1);
  const total = categories.rows.length;
  const counts = t`${above.length} categorie su ${total} hanno pagato più del bilancio iniziale, ${below.length} meno.`;
  const other =
    headline.gap > 0 && deepest !== undefined
      ? t`Lo scarto più grande in meno è nella categoria «${categoryName(t, deepest)}»: ${w.bn(-deepest.gap)}\u00a0miliardi sotto il bilancio iniziale.`
      : "";
  const over = categories.overDefinitive;
  const texts: Record<string, string> = {
    "exec-cat-label": t`${name}: pagato in conto competenza meno bilancio iniziale, ${categories.year}`,
    "exec-cat-value": w.signedAmount(headline.gap),
    "exec-cat-note": [other, counts].filter(Boolean).join(" "),
    "exec-cat-callout": `${t`Qui usiamo il bilancio iniziale; nelle altre domande quello definitivo, aggiornato durante l’anno. Pagare più dell’iniziale non significa superare il tetto finale:`} ${
      over.length === 0
        ? t`nel ${categories.year} nessuna delle ${total} categorie ha pagato più della sua autorizzazione definitiva.`
        : over.length === 1
          ? t`nel ${categories.year} una sola categoria su ${total} ha pagato più della sua autorizzazione definitiva.`
          : t`nel ${categories.year} ${over.length} categorie su ${total} hanno pagato più della loro autorizzazione definitiva.`
    } ${t`Uno scarto, da solo, non dice se c’è stato spreco o risparmio.`}`,
    "exec-cat-title": t`Pagato meno bilancio iniziale, per categoria, ${categories.year}, miliardi di euro: le ${categories.shown.length} differenze più grandi su ${total}`
  };
  const limit = symmetricLimit(categories.shown.map(row => row.gap / BILLION));
  texts["exec-cat-scale-low"] = `${MINUS}${w.tick.format(limit)}`;
  texts["exec-cat-scale-high"] = `+${w.tick.format(limit)}`;
  categories.shown.forEach((row, index) => {
    texts[`exec-cat-${String(index + 1)}-name`] = categoryName(t, row);
    texts[`exec-cat-${String(index + 1)}-value`] = w.signedBn(row.gap);
  });
  return texts;
}

function revenueTexts(t: Translate, w: Words, revenue: RevenueFigures): Record<string, string> {
  const composition = revenue.composition;
  const missingRatio = t`Rapporto non calcolabile su una previsione non positiva.`;
  const totalNote =
    revenue.share === null
      ? `${t`Previsione definitiva: ${w.bn(revenue.definitive)}\u00a0miliardi.`} ${missingRatio}`
      : t`Su ${w.bn(revenue.definitive)}\u00a0miliardi previsti in via definitiva: ${w.percent(revenue.share)} riscosso, calcolo del portale.`;
  const tick = (value: number): string => (value < 0 ? `${MINUS}${w.tick.format(-value)}` : value > 0 ? `+${w.tick.format(value)}` : "0");
  const texts: Record<string, string> = {
    "exec-rev-label": t`Entrate finali riscosse, ${revenue.year}`,
    "exec-rev-value": w.amount(revenue.collected),
    "exec-rev-note": `${totalNote} ${revenue.titles
      .map(row =>
        row.share === null
          ? `${t`${titleName(t, row)}: ${w.bn(row.collected)} su ${w.bn(row.definitive)}\u00a0miliardi.`} ${missingRatio}`
          : t`${titleName(t, row)}: ${w.bn(row.collected)} su ${w.bn(row.definitive)}\u00a0miliardi (${w.percent(row.share)}).`
      )
      .join(" ")} ${t`I prestiti (Titolo IV) non sono entrate finali e restano fuori.`}`,
    "exec-rev-title": t`Riscosso meno previsto in via definitiva, per titolo, ${revenue.year}, miliardi di euro`,
    "exec-rev-scale-low": tick(composition.min),
    "exec-rev-scale-high": tick(composition.max),
    "exec-rev-zero-label": composition.min < 0 && composition.max > 0 ? "0" : "",
    "exec-rev-total-name": t`Scarto totale delle entrate finali`,
    "exec-rev-total-value": w.signedBn(composition.total * BILLION),
    "exec-rev-composition-note": t`Il totale è in cima. Le tre parti si sommano partendo da zero: gli scarti negativi vanno verso sinistra, quelli positivi verso destra. Il punto d’arrivo è lo scarto totale.`,
    "exec-rev-assessed": t`Accertato nel ${revenue.year}: ${w.amount(revenue.assessed)}. È il diritto a incassare maturato nell’anno, né il previsto né il riscosso. Del riscosso, ${w.amount(revenue.paidToTreasury)} sono già versati in Tesoreria (il conto dello Stato presso la Banca d’Italia) e ${w.amount(revenue.awaitingTransfer)} sono riscossi e non ancora versati.`
  };
  revenue.titles.forEach((row, index) => {
    texts[`exec-rev-${String(index + 1)}-name`] = titleName(t, row);
    texts[`exec-rev-${String(index + 1)}-value`] = w.signedBn(row.gap);
  });
  return texts;
}

function taxTypeTexts(t: Translate, w: Words, taxes: TaxTypeFigures): Record<string, string> {
  const headline = taxes.headline;
  const sign = Math.sign(headline.gap);
  const bySizeOnly = (a: TaxTypeRow, b: TaxTypeRow): number => Math.abs(b.gap) - Math.abs(a.gap) || byShortfall(a, b);
  const next = taxes.rows.filter(row => row !== headline && Math.sign(row.gap) === sign && row.gap !== 0).sort(bySizeOnly)[0];
  const other = taxes.rows
    .filter(row => row.gap !== 0 && Math.sign(row.gap) !== sign)
    .sort(bySizeOnly)
    .slice(0, 2);
  const named = (row: TaxTypeRow): string => t`«${taxTypeName(t, row)}» ${w.bn(Math.abs(row.gap))}\u00a0miliardi`;
  const parts = [
    next === undefined ? "" : next.gap < 0 ? t`Poi ${named(next)} sotto la previsione.` : t`Poi ${named(next)} sopra la previsione.`,
    other.length === 0
      ? ""
      : sign < 0
        ? t`In altre voci si è riscosso più del previsto: ${other.map(named).join(t` e `)}.`
        : t`In altre voci si è riscosso meno del previsto: ${other.map(named).join(t` e `)}.`,
    taxes.gap < 0
      ? t`Sommando tutte le ${taxes.rows.length} tipologie, le entrate tributarie restano ${w.bn(-taxes.gap)}\u00a0miliardi sotto la previsione definitiva.`
      : taxes.gap > 0
        ? t`Sommando tutte le ${taxes.rows.length} tipologie, le entrate tributarie superano la previsione definitiva di ${w.bn(taxes.gap)}\u00a0miliardi.`
        : t`Sommando tutte le ${taxes.rows.length} tipologie, le entrate tributarie arrivano alla previsione definitiva.`
  ];
  const limit = symmetricLimit(taxes.shown.map(row => row.gap / BILLION));
  const texts: Record<string, string> = {
    "exec-tax-label": t`${taxTypeName(t, headline)}: riscosso meno previsione definitiva, ${taxes.year}`,
    "exec-tax-value": w.signedAmount(headline.gap),
    "exec-tax-note": parts.filter(Boolean).join(" "),
    "exec-tax-title": t`Riscosso meno previsto in via definitiva, per tipologia di imposta, ${taxes.year}, miliardi di euro: le ${taxes.shown.length} differenze più grandi su ${taxes.rows.length}`,
    "exec-tax-scale-low": `${MINUS}${w.tick.format(limit)}`,
    "exec-tax-scale-high": `+${w.tick.format(limit)}`,
    "exec-tax-reconcile": t`Le ${taxes.rows.length} tipologie sommano ${w.euros.format(taxes.articles)} articoli del Titolo I e tornano ai suoi totali: ${w.euros.format(taxes.definitive)}\u00a0euro previsti in via definitiva e ${w.euros.format(taxes.collected)}\u00a0euro riscossi.`
  };
  taxes.shown.forEach((row, index) => {
    texts[`exec-tax-${String(index + 1)}-name`] = taxTypeName(t, row);
    texts[`exec-tax-${String(index + 1)}-value`] = w.signedBn(row.gap);
  });
  return texts;
}

// Tutte le scritte della pagina, per nome di data-lead: le scrive nell'HTML scripts/build-leads.ts e le
// riscrive il browser all'arrivo dei dati (src/site/execution-page.ts), con la stessa funzione.
export function executionTexts(t: Translate, locale: string, data: ExecutionSnapshot): Readonly<Record<string, string>> | null {
  const spending = spendingFigures(data);
  const history = historyFigures(data);
  const categories = categoryFigures(data);
  const revenue = revenueFigures(data);
  const taxes = taxTypeFigures(data);
  if (spending === null || history === null || categories === null || revenue === null || taxes === null) return null;
  const w = words(t, locale);
  return {
    ...spendingTexts(t, w, spending),
    ...historyTexts(t, w, history),
    ...categoryTexts(t, w, categories),
    ...revenueTexts(t, w, revenue),
    ...taxTypeTexts(t, w, taxes)
  };
}

// Le mezze barre di un elenco di differenze sulla stessa scala simmetrica attorno allo zero.
function gapWidths(widths: Record<string, string>, prefix: string, gaps: readonly number[]): void {
  const limit = symmetricLimit(gaps.map(value => value / BILLION));
  gaps.forEach((gap, index) => {
    const half = halfWidths(gap / BILLION, limit);
    widths[`${prefix}-${String(index + 1)}-negative`] = widthStyle(half.negative);
    widths[`${prefix}-${String(index + 1)}-positive`] = widthStyle(half.positive);
  });
}

// Le larghezze di tutte le barre della pagina, per nome di data-lead-width: le tre della prima domanda
// sulla scala da zero, le differenze delle domande 3 e 5 sulla scala simmetrica, e la cascata
// completa delle entrate della domanda 4 su una scala che comprende tutti i passaggi.
export function executionWidths(data: ExecutionSnapshot): Readonly<Record<string, string>> | null {
  const spending = spendingFigures(data);
  const categories = categoryFigures(data);
  const revenue = revenueFigures(data);
  const taxes = taxTypeFigures(data);
  if (spending === null || categories === null || revenue === null || taxes === null) return null;
  const [initial = 0, definitive = 0, paid = 0] = barWidths(
    [spending.initial, spending.definitive, spending.paid].map(value => value / BILLION),
    spendingLimit(spending)
  );
  const widths: Record<string, string> = {
    "exec-paid-initial": widthStyle(initial),
    "exec-paid-definitive": widthStyle(definitive),
    "exec-paid-paid": widthStyle(paid)
  };
  gapWidths(
    widths,
    "exec-cat",
    categories.shown.map(row => row.gap)
  );
  widths["exec-rev-zero"] = widthStyle(revenue.composition.zero);
  revenue.composition.rows.forEach((row, index) => {
    const key = index === 0 ? "exec-rev-total" : `exec-rev-${String(index)}`;
    widths[key] = widthStyle(row.width);
    widths[`${key}-gap`] = widthStyle(row.offset);
  });
  gapWidths(
    widths,
    "exec-tax",
    taxes.shown.map(row => row.gap)
  );
  return widths;
}

// --- Le tabelle dei dettagli ----------------------------------------------------------------------------
export interface ExecutionTable {
  readonly caption: string;
  readonly head: readonly string[];
  readonly rows: readonly (readonly string[])[];
}

export interface ExecutionTables {
  readonly history: ExecutionTable;
  readonly categories: ExecutionTable;
  readonly titles: ExecutionTable;
  readonly taxTypes: ExecutionTable;
}

// Le quattro tabelle, con gli stessi numeri delle barre e del grafico: tutti gli anni, tutte le
// categorie, tutti i titoli delle entrate finali, tutte le tipologie di imposta.
export function executionTables(t: Translate, locale: string, data: ExecutionSnapshot): ExecutionTables | null {
  const history = historyFigures(data);
  const categories = categoryFigures(data);
  const revenue = revenueFigures(data);
  const taxes = taxTypeFigures(data);
  if (history === null || categories === null || revenue === null || taxes === null) return null;
  const w = words(t, locale);
  return {
    history: {
      caption: t`Spese finali per anno, in miliardi di euro, dal più recente: autorizzazione definitiva e pagato in conto competenza dal rendiconto; la quota pagata è un calcolo del portale.`,
      head: [t`Anno`, t`Autorizzato`, t`Pagato`, t`Pagato in % dell’autorizzato`],
      rows: [...history.rows].reverse().map(row => [String(row.year), w.bn(row.definitive), w.bn(row.paid), w.percent(row.share)])
    },
    categories: {
      caption: t`Le ${categories.rows.length} categorie delle spese finali nel ${categories.year}, in miliardi di euro, dalla differenza più alta; senza il rimborso dei prestiti (categoria 61). Bilancio iniziale, autorizzazione definitiva e pagato dal rendiconto; la differenza, pagato meno iniziale, è un calcolo del portale sui valori pieni: rifatta sulle cifre arrotondate può scostarsi di 0,1.`,
      head: [t`Categoria (codice e nome nel rendiconto)`, t`Iniziale`, t`Definitivo`, t`Pagato`, t`Pagato meno iniziale`],
      rows: categories.rows.map(row => [
        `${categoryName(t, row)} (${row.code} · ${tidyLabel(row.official)})`,
        w.bn(row.initial),
        w.bn(row.definitive),
        w.bn(row.paid),
        w.signedBn(row.gap)
      ])
    },
    titles: {
      caption: t`Entrate finali per titolo nel ${revenue.year}, in miliardi di euro; senza l’accensione di prestiti (Titolo IV). Previsione definitiva e riscosso dal rendiconto; quota e differenza sono calcoli del portale sui valori pieni.`,
      head: [t`Titolo nel rendiconto`, t`Previsto`, t`Riscosso`, t`Riscosso in % del previsto`, t`Riscosso meno previsto`],
      rows: revenue.titles.map(row => [tidyLabel(row.official), w.bn(row.definitive), w.bn(row.collected), w.percent(row.share), w.signedBn(row.gap)])
    },
    taxTypes: {
      caption: t`Le ${taxes.rows.length} tipologie di imposta del Titolo I nel ${taxes.year}, in miliardi di euro, dal minor riscosso più grande; codice e nome come nel rendiconto. La differenza, riscosso meno previsto, è un calcolo del portale sui valori pieni: rifatta sulle cifre arrotondate può scostarsi di 0,1.`,
      head: [t`Tipologia nel rendiconto`, t`Articoli`, t`Previsto`, t`Riscosso`, t`Riscosso meno previsto`],
      rows: taxes.rows.map(row => [
        `${row.code} · ${tidyLabel(row.official)}`,
        String(row.articles),
        w.bn(row.definitive),
        w.bn(row.collected),
        w.signedBn(row.gap)
      ])
    }
  };
}

// --- Il grafico della seconda domanda --------------------------------------------------------------------
export interface HistoryPoint {
  readonly year: number;
  readonly value: number;
}

// Le due linee: il pagato in conto competenza (la serie della scheda) e l'autorizzazione definitiva (il
// contesto), in euro come pubblicati.
export function historySeries(data: ExecutionSnapshot): { readonly paid: readonly HistoryPoint[]; readonly definitive: readonly HistoryPoint[] } {
  const rows = historyRows(data);
  return {
    paid: rows.map(row => ({ year: row.year, value: row.paid })),
    definitive: rows.map(row => ({ year: row.year, value: row.definitive }))
  };
}

// Tutte le tipologie della tabella, con i nomi ufficiali e gli importi in euro, senza arrotondarli a
// miliardi. Il CSV originale BDAP per articolo rimane accanto, come fonte distinta da questa elaborazione.
export function executionTaxTypesCsv(t: Translate, data: ExecutionSnapshot): CsvFile | null {
  const taxes = taxTypeFigures(data);
  if (taxes === null) return null;
  return {
    filename: `previsto-e-speso-imposte-${taxes.year}.csv`,
    head: [
      t`Anno`,
      t`Codice tipologia`,
      t`Tipologia (nome ufficiale)`,
      t`Articoli`,
      t`Previsto definitivo (EUR)`,
      t`Riscosso (EUR)`,
      t`Riscosso meno previsto (EUR)`
    ],
    rows: taxes.rows.map(row => [taxes.year, row.code, row.official, row.articles, row.definitive, row.collected, row.gap])
  };
}
