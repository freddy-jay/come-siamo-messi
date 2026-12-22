// /previsto-e-speso su «Il dato parla da sé» (CLAUDE.md): «Quanto è stato pagato dell’autorizzato?»
// risposto con gli euro pagati entro l'anno ogni 100 euro di spese finali autorizzate in via definitiva
// nell'ultimo rendiconto, poi cinque domande che si seguono, ognuna con la sua forma: quello che non è stato
// pagato, per categoria di spesa (uno scontrino), quanto si paga dopo (due barre), gli altri anni (una linea), le entrate
// riscosse ogni 100 previste (una barra intera con il tratto che manca) e le tipologie di imposta da cui viene lo scarto (righe con il
// segno). Frasi, cifre, larghezze, altezze e classi escono da qui: le scrive nell'HTML
// scripts/build-leads.ts, le riscrive il browser all'arrivo dei dati (src/site/execution-page.ts) e
// test/execution.test.ts controlla che dicano quello che dice lo snapshot. Foglia senza DOM.
//
// Una fonte sola, execution.json: il rendiconto generale dello Stato pubblicato dal MEF su BDAP, spese
// per capitolo ed entrate per articolo (scripts/sync-analyses.ts). Le spese finali escludono il rimborso
// delle passività finanziarie (categoria 61), le entrate finali l'accensione di prestiti (Titolo IV), come
// nel resto del sito (budget-totals.ts). Le previsioni definitive sono un tetto o una stima, non soldi
// pagati o incassati. Sono calcoli del portale, e la pagina lo dice dove li mostra: le somme, le quote e
// le differenze. Quote e differenze si fanno sui valori pieni (l'IRPEF è 10,4 miliardi sotto la
// previsione, non i 10,3 che darebbero 234,5 − 244,8): le tabelle dicono che, rifatte sulle cifre
// arrotondate, possono scostarsi di 0,1. Solo il totale del non pagato della seconda domanda è la differenza
// fra le due cifre stampate nella prima (941,6 − 843,9 = 97,7), come prima (budget-totals.ts,
// executionAnswerFigures). Nessuna differenza si chiama risparmio, spreco o evasione.

import type { CardTable } from "./card-table.ts";
import { barWidths, widthStyle } from "./answer-bars.ts";
import { budgetCategoryLabels, hasCode, taxTypeLabels } from "./budget-items.ts";
import { asShownCompact, executionAnswerFigures, revenueCollectionTotals, spendingExecutionTotals } from "./budget-totals.ts";
import { compactMoney, moneyFormatters, type MoneyFormatters } from "./leads.ts";
import { MINUS, numberFormat, tidyLabel, type NumberFormat } from "./text.ts";
import { treemapTiles, type TreemapTile, type TreemapTiles } from "./treemap.ts";
import { scaleBarWidth, shareBar, shareBarWidths } from "./scale-bars.ts";
import type { ChartNote } from "./chart-notes.ts";
import type { CsvFile } from "./csv.ts";
import type { BudgetExecutionYear, ExecutionSnapshot, RevenueCollectionYear, Translate } from "./types.ts";

// Le categorie e i titoli che il resto del sito tiene fuori dai totali «finali».
const EXCLUDED_SPENDING_CODE = "61";
const EXCLUDED_REVENUE_CODE = "4";
// I riquadri delle imposte: le due imposte con il riscosso più alto (oggi IRPEF e IVA), quelle che tutti
// conoscono, ognuna con la sua barra di 100 come la quinta domanda (dal 14 dicembre 2026: i due riquadri
// di 100 quadratini, a 92 e 96, sembravano uguali); la tabella le ha tutte. Le file di
// quadratini da un miliardo con la differenza dal previsto (le più grandi, i due estremi, poi queste due)
// restavano non capite da uno o due lettori su sette a ogni giro; la forma già letta nella pagina no.
export const SHOWN_TAXES = 2;
// Le righe dello scontrino del non pagato sotto la più grande: quattro categorie con il loro nome e,
// in fondo, le altre sommate in una riga che si apre.
export const UNPAID_SIDE_TILES = 5;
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
  // Euro pagati entro l'anno ogni 100 autorizzati in via definitiva, sui valori pieni: calcolo del portale.
  readonly share: number;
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
    share: (totals.paidCompetence / totals.definitive) * 100,
    unspent: executionAnswerFigures(totals).unspent,
    paidResiduals: totals.paidResiduals
  };
}

// --- Domanda 4: gli altri anni ------------------------------------------------------------------------
export interface HistoryRow {
  readonly year: number;
  readonly definitive: number;
  readonly paid: number;
  // Pagato in % dell'autorizzato, sui valori pieni: calcolo del portale.
  readonly share: number | null;
}

export interface HistoryFigures {
  readonly rows: readonly HistoryRow[];
  // Il primo anno con una quota calcolabile: l'inizio della linea.
  readonly first: HistoryRow & { readonly share: number };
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
  const first = withShare(known[0]);
  const latest = withShare(rows.at(-1));
  if (first === null || latest === null || lowest === null || highest === null) return null;
  return { rows, first, latest, lowest, highest };
}

// La nota sulla linea della domanda 4: l'anno più basso scritto accanto al suo punto (nel 2025, il 2020),
// così il lettore trova sul grafico l'anno che i dettagli nominano. Descrive il valore, non la causa.
// Nessuna nota quando il più basso è il primo o l'ultimo anno, che la risposta dice già.
export function historyLowNote(t: Translate, locale: string, data: ExecutionSnapshot): ChartNote | null {
  const history = historyFigures(data);
  if (history === null || history.lowest.year === history.first.year || history.lowest.year === history.latest.year) return null;
  const value = words(t, locale).one.format(history.lowest.share);
  return {
    key: String(history.lowest.year),
    year: history.lowest.year,
    text: t`${history.lowest.year}: ${value}\u00a0€, il valore più basso`,
    aria: t`Nota sul grafico: il valore più basso della serie è del ${history.lowest.year}, ${value}\u00a0euro pagati entro l’anno ogni 100 autorizzati (calcolo del portale).`
  };
}

// --- Domanda 2: quello che non è stato pagato, per categoria di spesa -----------------------------------
export interface CategoryRow {
  readonly code: string;
  // Il nome ufficiale del rendiconto, in maiuscolo come lo pubblica BDAP.
  readonly official: string;
  readonly initial: number;
  readonly definitive: number;
  readonly paid: number;
  // Autorizzazione definitiva meno pagato in conto competenza, sui valori pieni: il non pagato.
  readonly unpaid: number;
  // Pagato meno iniziale, sui valori pieni: resta nella tabella dei dettagli.
  readonly gap: number;
}

export interface CategoryFigures {
  readonly year: number;
  // Tutte le categorie delle spese finali, dal non pagato più alto al più basso.
  readonly rows: readonly CategoryRow[];
  // Il disegno, uno scontrino: la riga più grande, quattro categorie e le altre sommate (la scelta è
  // quella di src/site/treemap.ts). Le chiavi sono i codici delle categorie. Una categoria che ha
  // pagato più dell'autorizzato non ha una riga.
  readonly tiles: TreemapTiles<string>;
  // La categoria della riga più grande: la cifra della risposta.
  readonly headline: CategoryRow;
  // Le categorie che hanno pagato più della loro autorizzazione definitiva (sui valori pieni).
  readonly overDefinitive: readonly CategoryRow[];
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
      unpaid: item.definitive - item.paidCompetence,
      gap: item.paidCompetence - item.initial
    }))
    .sort((a, b) => b.unpaid - a.unpaid || a.code.localeCompare(b.code, "en", { numeric: true }));
  const totals = spendingExecutionTotals(row);
  const tiles = treemapTiles(
    rows.map(item => ({ key: item.code, value: item.unpaid })),
    totals.definitive - totals.paidCompetence,
    UNPAID_SIDE_TILES
  );
  const headline = rows.find(item => item.code === tiles?.lead.keys[0]);
  if (tiles === null || headline === undefined) return null;
  return {
    year: row.year,
    rows,
    tiles,
    headline,
    overDefinitive: rows.filter(item => item.paid > item.definitive)
  };
}

// --- Domanda 5: le entrate finali per titolo, riscosso meno previsto --------------------------------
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
  return {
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

// --- Domanda 6: le tipologie di imposta del Titolo I --------------------------------------------------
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
  // Euro riscossi ogni 100 previsti in via definitiva, sui valori pieni; null senza una previsione positiva.
  readonly share: number | null;
}

// Un'imposta che ha la sua quota: solo queste entrano nel disegno.
export interface ShownTaxType extends TaxTypeRow {
  readonly share: number;
}

export interface TaxTypeFigures {
  readonly year: number;
  // Tutte le tipologie, dalla differenza più bassa (il minor riscosso più grande) alla più alta.
  readonly rows: readonly TaxTypeRow[];
  // I riquadri del disegno: le SHOWN_TAXES imposte con il riscosso più alto, dalla quota più bassa.
  readonly shown: readonly ShownTaxType[];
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
      gap: item.collected - item.definitive,
      share: item.definitive > 0 ? (item.collected / item.definitive) * 100 : null
    }))
    .sort(byShortfall);
  const shown = [...rows]
    .sort((a, b) => b.collected - a.collected || byShortfall(a, b))
    .flatMap((item): ShownTaxType[] => (item.share === null ? [] : [{ ...item, share: item.share }]))
    .slice(0, SHOWN_TAXES)
    .sort((a, b) => a.share - b.share || byShortfall(a, b));
  if (shown.length === 0) return null;
  return {
    year: row.year,
    rows,
    shown,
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
  // «0,33»: i centesimi di euro delle categorie più piccole dello scontrino.
  readonly cents: NumberFormat;
  readonly euros: NumberFormat;
  // «843,9», senza unità: le tabelle e le frasi, con l'unità scritta accanto.
  readonly bn: (value: number) => string;
  // «+8,0», «−31,2», «0,0»: una differenza in miliardi con il segno sempre scritto.
  readonly signedBn: (value: number) => string;
  // «843,9 mld €».
  readonly amount: (value: number) => string;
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
    cents: numberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    euros: numberFormat(locale, { minimumFractionDigits: 0, maximumFractionDigits: 2 }),
    bn: value => (value < 0 ? `${MINUS}${bn(value)}` : bn(value)),
    signedBn: value => {
      const shown = bn(value);
      if (Number(shown.replace(/\D/g, "")) === 0) return one.format(0);
      return `${value < 0 ? MINUS : "+"}${shown}`;
    },
    amount: value => compactMoney(t, money, value),
    percent: value => (value === null ? t`n.d.` : `${one.format(value)}%`)
  };
}

// Il nome leggibile di una categoria di spesa, di un titolo e di una tipologia di imposta; il nome
// ufficiale resta nelle tabelle dei dettagli.
export function categoryName(t: Translate, row: { readonly code: string; readonly official: string }): string {
  const names = budgetCategoryLabels(t);
  return hasCode(names, row.code) ? names[row.code] : tidyLabel(row.official);
}

export function taxTypeName(t: Translate, row: { readonly official: string }): string {
  return taxTypeLabels(t)[row.official.toLocaleLowerCase("it-IT")] ?? tidyLabel(row.official);
}

// «89,6 €»: gli euro ogni 100, con un decimale.
function perHundred(t: Translate, w: Words, value: number): string {
  return t`${w.one.format(value)}\u00a0€`;
}

// Quello che manca a 100 sotto la barra di una quota (shareBar: sulle cifre stampate): niente scritta
// quando la barra è tutta piena o la quota non c'è.
function missing(share: number | null): number {
  return share === null ? 0 : (shareBar(share)?.rest ?? 0);
}

function spendingTexts(t: Translate, w: Words, figures: SpendingFigures): Record<string, string> {
  return {
    "exec-phone-value": perHundred(t, w, figures.share),
    "exec-phone-context": t`Pagati entro fine ${figures.year} per ogni 100 euro che lo Stato era autorizzato a spendere quell’anno.`,
    "exec-lead": t`Nel ${figures.year}, su 100 euro che lo Stato era autorizzato a spendere, ne ha pagati ${w.one.format(figures.share)} entro l’anno.`,
    // Il disegno (dicembre 2026): due barre sulla stessa scala da 0 a 100, l'autorizzato tutto pieno e
    // sotto il pagato entro l'anno, con il non pagato tratteggiato e scritto sotto in euro ogni 100 e in
    // miliardi: la stessa coppia di cifre chiude lo scontrino della seconda domanda. La cifra della
    // risposta sta sulla barra del pagato.
    "exec-paid-value": perHundred(t, w, figures.share),
    "exec-paid-authorised": w.amount(figures.definitive),
    "exec-paid-paid": w.amount(figures.paid),
    "exec-paid-rest": missing(figures.share) > 0 ? t`${perHundred(t, w, missing(figures.share))} non pagati entro l’anno: ${w.amount(figures.unspent)}` : "",
    "exec-paid-initial": t`Il bilancio iniziale, approvato prima dell’inizio dell’anno, autorizzava ${w.amount(figures.initial)}: durante l’anno l’autorizzazione cambia, e quella definitiva è l’ultima.`
  };
}

// --- Domanda 3: i pagamenti dell'anno per le spese degli anni precedenti --------------------------------
// Il disegno: i pagamenti dell'anno per le spese di quell'anno e per quelle degli anni prima (i residui),
// in miliardi su una scala da zero. Nessuna quota del non pagato dell'anno prima: i residui pagati possono
// venire da più anni, e il rendiconto letto qui non li divide.
const LATER_SCALE_STEP = 100 * BILLION;

function laterScale(figures: SpendingFigures): number {
  return Math.ceil(Math.max(figures.paid, figures.paidResiduals) / LATER_SCALE_STEP) * LATER_SCALE_STEP;
}

function laterTexts(t: Translate, w: Words, figures: SpendingFigures): Record<string, string> {
  const limit = laterScale(figures);
  return {
    "exec-later-label": t`Pagati nel ${figures.year} anche per spese degli anni precedenti`,
    "exec-later-value": w.amount(figures.paidResiduals),
    "exec-later-own-name": t`Per spese del ${figures.year}`,
    "exec-later-own": w.amount(figures.paid),
    "exec-later-name": t`In più, per spese degli anni precedenti`,
    "exec-later": w.amount(figures.paidResiduals),
    "exec-later-scale-mid": w.euros.format(limit / 2 / BILLION),
    "exec-later-scale-high": t`${w.euros.format(limit / BILLION)}\u00a0mld\u00a0€`,
    "exec-later-aside": t`Sono spese vecchie, non i ${w.amount(figures.unspent)} del ${figures.year}: quanti se ne pagheranno si vedrà nei prossimi rendiconti.`
  };
}

function historyTexts(t: Translate, w: Words, history: HistoryFigures): Record<string, string> {
  const range =
    history.lowest.year === history.highest.year
      ? ""
      : t`Il valore più basso è del ${history.lowest.year}, ${w.one.format(history.lowest.share)}\u00a0euro pagati ogni 100 autorizzati; il più alto del ${history.highest.year}, ${w.one.format(history.highest.share)}.`;
  return {
    // Il minimo e il massimo, non il primo e l'ultimo anno: sette lettori su sette leggevano «Da 87,3 a
    // 89,6» come un intervallo, e sulla linea trovavano 81,6 (lettura alla cieca del 22 dicembre 2026).
    "exec-history-label": t`Il minimo e il massimo dal ${history.first.year} al ${history.latest.year}, ogni 100 euro autorizzati`,
    "exec-history-value": t`Fra ${w.one.format(history.lowest.share)} e ${w.one.format(history.highest.share)}\u00a0€`,
    "exec-history-range": `${range} ${t`È un calcolo del portale sulle somme del rendiconto.`}`.trim()
  };
}

// Il nome di una riga del non pagato: la categoria, o quante sono le più piccole sommate.
function unpaidTileName(t: Translate, categories: CategoryFigures, tile: TreemapTile<string>): string {
  const [code] = tile.keys;
  const row = tile.keys.length === 1 ? categories.rows.find(item => item.code === code) : undefined;
  return row === undefined ? t`Altre ${tile.keys.length} categorie insieme` : categoryName(t, row);
}

// Le cifre scritte nelle righe dello scontrino, la prima compresa, in euro ogni 100 autorizzati: sono la
// stessa misura della prima domanda, che di 100 euro autorizzati ne scrive 10,4 non pagati. Ognuna è il
// non pagato della riga sul totale autorizzato, arrotondato al decimo; l'ultima, quando somma le
// categorie più piccole, è quello che resta del totale scritto tolte le altre cifre scritte, così la
// somma che il lettore fa a mente torna (4,0 + 2,1 + 1,3 + 1,0 + 0,5 + 1,5 = 10,4). Vale solo se lo
// scontrino contiene tutto il non pagato (nessuna categoria sopra la sua autorizzazione) e se quello che
// resta dista dal valore pieno al più un quarto di euro: altrimenti si scrive il valore arrotondato. Le
// barrette restano sui valori pieni.
const REST_TOLERANCE = 0.25;

export function unpaidFigures(categories: CategoryFigures, spending: SpendingFigures): readonly number[] {
  const { lead, side } = categories.tiles;
  const lines = [lead, ...side];
  const shares = lines.map(tile => (tile.value / spending.definitive) * 100);
  const tenths = shares.map(value => Math.round(value * 10));
  const last = side.at(-1);
  const rest = shares.at(-1);
  if (last === undefined || rest === undefined || last.keys.length < 2 || categories.overDefinitive.length > 0) return tenths.map(value => value / 10);
  const named = tenths.slice(0, -1).reduce((sum, value) => sum + value, 0);
  const left = (Math.round(missing(spending.share) * 10) - named) / 10;
  return Math.abs(left - rest) <= REST_TOLERANCE ? [...tenths.slice(0, -1).map(value => value / 10), left] : tenths.map(value => value / 10);
}

// Le categorie sommate nell'ultima riga dello scontrino, una per una con il loro non pagato: la pagina
// le scrive dentro la riga, che si apre.
export interface UnpaidOther {
  readonly name: string;
  // Gli euro ogni 100 autorizzati, la misura delle righe, e l'importo in miliardi.
  readonly figure: string;
  readonly value: string;
}

export function unpaidOthers(t: Translate, locale: string, data: ExecutionSnapshot): readonly UnpaidOther[] | null {
  const categories = categoryFigures(data);
  if (categories === null) return null;
  const w = words(t, locale);
  const last = categories.tiles.side.at(-1);
  if (last === undefined || last.keys.length < 2) return [];
  const spending = spendingFigures(data);
  if (spending === null) return null;
  // Le categorie più piccole valgono centesimi di euro ogni 100: due decimali, nella stessa misura delle righe.
  return categories.rows
    .filter(row => last.keys.includes(row.code))
    .map(row => ({ name: categoryName(t, row), figure: w.cents.format((row.unpaid / spending.definitive) * 100), value: w.amount(row.unpaid) }));
}

function categoryTexts(t: Translate, w: Words, categories: CategoryFigures, spending: SpendingFigures): Record<string, string> {
  const total = categories.rows.length;
  const over = categories.overDefinitive;
  const { lead, side } = categories.tiles;
  const last = side.at(-1);
  const figures = unpaidFigures(categories, spending);
  const texts: Record<string, string> = {
    "exec-unpaid-label": t`${categoryName(t, categories.headline)}: la parte più grande, ${categories.year}`,
    "exec-unpaid-value": perHundred(t, w, figures[0] ?? 0),
    "exec-unpaid-note": t`non pagati entro l’anno, ogni 100\u00a0euro autorizzati.`,
    "exec-unpaid-head": t`${categories.year} · non pagato entro l’anno, ogni 100\u00a0euro autorizzati`,
    "exec-unpaid-total": perHundred(t, w, missing(spending.share)),
    // Sotto il totale, i miliardi che vale: la stessa coppia di cifre scritta sotto il tratteggio della
    // prima domanda.
    "exec-unpaid-total-amount": w.amount(spending.unspent),
    "exec-unpaid-line-1-amount": w.amount(lead.value),
    "exec-unpaid-foot": t`Pagati dopo, o spese mai fatte`,
    "exec-unpaid-line-1-name": unpaidTileName(t, categories, lead),
    "exec-unpaid-line-1-value": w.one.format(figures[0] ?? 0),
    "exec-unpaid-more": last === undefined || last.keys.length < 2 ? "" : t`Apri le altre ${last.keys.length} categorie`,
    "exec-unpaid-over":
      over.length === 0
        ? t`Nel ${categories.year} nessuna delle ${total} categorie ha pagato più della sua autorizzazione definitiva.`
        : over.length === 1
          ? t`Nel ${categories.year} una sola categoria su ${total} ha pagato più della sua autorizzazione definitiva: non ha una riga nello scontrino.`
          : t`Nel ${categories.year} ${over.length} categorie su ${total} hanno pagato più della loro autorizzazione definitiva: non hanno una riga nello scontrino.`
  };
  // Le righe sotto la prima: l'ultima del disegno sta sempre nell'ultimo posto dell'HTML, quello che si apre.
  for (let index = 0; index < UNPAID_SIDE_TILES; index += 1) {
    const tile = side[index];
    const figure = figures[index + 1];
    texts[`exec-unpaid-line-${String(index + 2)}-name`] = tile === undefined ? "" : unpaidTileName(t, categories, tile);
    texts[`exec-unpaid-line-${String(index + 2)}-value`] = tile === undefined || figure === undefined ? "" : w.one.format(figure);
    texts[`exec-unpaid-line-${String(index + 2)}-amount`] = tile === undefined ? "" : w.amount(tile.value);
  }
  return texts;
}

function revenueTexts(t: Translate, w: Words, revenue: RevenueFigures): Record<string, string> {
  return {
    // Come la prima domanda: le entrate previste tutte piene, sotto il riscosso con il tratteggio di quello
    // che manca. Sopra la barra del previsto la base nuova, «100 € di entrate previste».
    "exec-rev-value": revenue.share === null ? t`non calcolabile` : perHundred(t, w, revenue.share),
    "exec-rev-forecast": w.amount(revenue.definitive),
    // Oltre i 100 la barra non basta: è tutta piena, e la riga lo dice.
    "exec-rev-collected": revenue.share !== null && revenue.share > 100 ? t`${w.amount(revenue.collected)}: più del previsto` : w.amount(revenue.collected),
    "exec-rev-rest":
      missing(revenue.share) > 0
        ? t`${perHundred(t, w, missing(revenue.share))} in meno del previsto: ${w.amount(asShownCompact(revenue.definitive) - asShownCompact(revenue.collected))}`
        : "",
    "exec-rev-assessed": t`Accertato nel ${revenue.year}: ${w.amount(revenue.assessed)}. È il diritto a incassare maturato nell’anno, né il previsto né il riscosso. Del riscosso, ${w.amount(revenue.paidToTreasury)} sono già versati in Tesoreria (il conto dello Stato presso la Banca d’Italia) e ${w.amount(revenue.awaitingTransfer)} sono riscossi e non ancora versati.`
  };
}

function taxTypeTexts(t: Translate, w: Words, taxes: TaxTypeFigures): Record<string, string> {
  const texts: Record<string, string> = {
    "exec-tax-key": t`${taxes.year}, le ${taxes.shown.length} imposte che rendono di più.`,
    "exec-tax-total":
      taxes.gap < 0
        ? t`Sommando tutte le ${taxes.rows.length} tipologie, le entrate tributarie restano ${w.bn(-taxes.gap)}\u00a0miliardi sotto la previsione definitiva.`
        : taxes.gap > 0
          ? t`Sommando tutte le ${taxes.rows.length} tipologie, le entrate tributarie superano la previsione definitiva di ${w.bn(taxes.gap)}\u00a0miliardi.`
          : t`Sommando tutte le ${taxes.rows.length} tipologie, le entrate tributarie arrivano alla previsione definitiva.`,
    "exec-tax-reconcile": t`Le ${taxes.rows.length} tipologie sommano ${w.euros.format(taxes.articles)} articoli del Titolo I e tornano ai suoi totali: ${w.euros.format(taxes.definitive)}\u00a0euro previsti in via definitiva e ${w.euros.format(taxes.collected)}\u00a0euro riscossi.`
  };
  // I riquadri: uno che non c'è resta senza scritte ed è nascosto dalla classe.
  for (let index = 0; index < SHOWN_TAXES; index += 1) {
    const row = taxes.shown[index];
    texts[`exec-tax-${String(index + 1)}-name`] = row === undefined ? "" : taxTypeName(t, row);
    texts[`exec-tax-${String(index + 1)}-value`] = row === undefined ? "" : t`${w.one.format(row.share)} su 100 previsti`;
    texts[`exec-tax-${String(index + 1)}-rest`] =
      row === undefined || !(missing(row.share) > 0) ? "" : t`${perHundred(t, w, missing(row.share))} in meno del previsto`;
  }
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
    ...categoryTexts(t, w, categories, spending),
    ...laterTexts(t, w, spending),
    ...historyTexts(t, w, history),
    ...revenueTexts(t, w, revenue),
    ...taxTypeTexts(t, w, taxes)
  };
}

// Le larghezze della pagina, per nome di data-lead-width: la parte piena delle barre di 100 della prima
// e della quinta domanda (la quota con un decimale; oltre i 100 tutta piena), delle due imposte più
// grandi e le barrette dello scontrino della seconda e le due barre della terza.
export function executionWidths(data: ExecutionSnapshot): Readonly<Record<string, string>> | null {
  const spending = spendingFigures(data);
  const revenue = revenueFigures(data);
  const taxes = taxTypeFigures(data);
  if (spending === null || revenue === null || taxes === null) return null;
  const limit = laterScale(spending);
  const widths: Record<string, string> = {
    ...shareBarWidths("exec-paid", spending.share),
    "exec-later-own": scaleBarWidth(spending.paid, limit) ?? widthStyle(0),
    "exec-later": scaleBarWidth(spending.paidResiduals, limit) ?? widthStyle(0),
    ...shareBarWidths("exec-rev", revenue.share)
  };
  // La barra di ogni imposta, come quella delle entrate: la quota con un decimale, oltre i 100 tutta piena.
  for (let index = 0; index < SHOWN_TAXES; index += 1) {
    Object.assign(widths, shareBarWidths(`exec-tax-${String(index + 1)}`, taxes.shown[index]?.share ?? null));
  }
  // Le barrette dello scontrino del non pagato, sui valori pieni: ognuna è la sua parte del non pagato
  // intero, che sotto il totale è la barra tratteggiata tutta lunga. Così 4,0 è poco più di un terzo di
  // 10,4 anche a occhio. La riga che somma le categorie più piccole non ha barretta: è un totale parziale.
  const categories = categoryFigures(data);
  if (categories === null) return null;
  const lines = [categories.tiles.lead, ...categories.tiles.side];
  const whole = Math.max(
    spending.definitive - spending.paid,
    lines.reduce((sum, tile) => sum + tile.value, 0)
  );
  for (let index = 0; index <= UNPAID_SIDE_TILES; index += 1) {
    const tile = lines[index];
    widths[`exec-unpaid-line-${String(index + 1)}`] = widthStyle(tile === undefined || tile.keys.length > 1 ? 0 : (barWidths([tile.value], whole)[0] ?? 0));
  }
  return widths;
}

// --- /vocabolario, apertura e scheda: quanto dell'accertato è stato riscosso ----------------------------
// La parola «accertato» detta con i numeri del rendiconto: le stesse entrate finali (titoli I, II e III)
// e lo stesso anno della quinta domanda di /previsto-e-speso, così le cifre delle due pagine coincidono.
// Qui la base è l'accertato, non il previsto. Null senza un accertato positivo: una quota su zero non
// si scrive.
export interface AssessedFigures {
  readonly year: number;
  readonly assessed: number;
  readonly collected: number;
  readonly paidToTreasury: number;
  // Gli euro riscossi ogni 100 accertati.
  readonly share: number;
}

export function assessedFigures(data: ExecutionSnapshot): AssessedFigures | null {
  const revenue = revenueFigures(data);
  if (revenue === null || !(revenue.assessed > 0) || !(revenue.collected >= 0)) return null;
  return {
    year: revenue.year,
    assessed: revenue.assessed,
    collected: revenue.collected,
    paidToTreasury: revenue.paidToTreasury,
    share: (revenue.collected / revenue.assessed) * 100
  };
}

// Le scritte dell'apertura e della scheda di /vocabolario, per nome di data-lead: le scrive nell'HTML
// scripts/build-leads.ts. La pagina non chiede execution.json all'avvio, quindi il browser non le
// riscrive: test/leads.test.ts fallisce se l'HTML resta indietro rispetto allo snapshot.
export function assessedTexts(t: Translate, locale: string, data: ExecutionSnapshot): Readonly<Record<string, string>> | null {
  const figures = assessedFigures(data);
  if (figures === null) return null;
  const w = words(t, locale);
  return {
    "voc-collected-label": t`${figures.year}: riscossi, ogni 100 euro accertati`,
    "voc-collected-value": perHundred(t, w, figures.share),
    "voc-collected-rest": missing(figures.share) > 0 ? t`${perHundred(t, w, missing(figures.share))} non riscossi` : "",
    "voc-missing-question":
      missing(figures.share) > 0 ? t`E i ${perHundred(t, w, missing(figures.share))} non riscossi?` : t`E quello che non è ancora riscosso?`,
    "voc-missing-mark": missing(figures.share) > 0 ? t`I ${perHundred(t, w, missing(figures.share))} si fermano qui` : "",
    "voc-collected-detail": t`Entrate finali del rendiconto dello Stato ${figures.year} (titoli I, II e III, senza i nuovi prestiti): ${w.amount(figures.assessed)} accertati, ${w.amount(figures.collected)} riscossi entro l’anno, di cui ${w.amount(figures.paidToTreasury)} già versati in Tesoreria. La parte piena della barra è il riscosso diviso per l’accertato, per 100: calcolo del portale.`
  };
}

// La parte piena della barra dell'apertura, per nome di data-lead-width: mai più di 100.
export function assessedWidths(data: ExecutionSnapshot): Readonly<Record<string, string>> | null {
  const figures = assessedFigures(data);
  return figures === null ? null : shareBarWidths("voc-collected", figures.share);
}

// Le classi per nome di data-lead-class: le barre delle imposte e le righe dello scontrino del non
// pagato, nascoste se non ci sono; l'ultima riga, se somma più categorie, è quella che si apre.
export function executionClasses(data: ExecutionSnapshot): Readonly<Record<string, string>> | null {
  const categories = categoryFigures(data);
  const taxes = taxTypeFigures(data);
  if (categories === null || taxes === null) return null;
  // Una barra che non c'è è nascosta. Le due barre hanno lo stesso colore di quelle delle altre
  // domande: con quella della risposta in primario e l'altra in grigio, i lettori chiedevano che cosa
  // volesse dire il grigio, perché in tutta la pagina «pieno» è un colore solo.
  const classes: Record<string, string> = {};
  for (let index = 0; index < SHOWN_TAXES; index += 1) {
    classes[`exec-tax-${String(index + 1)}`] = taxes.shown[index] === undefined ? "scale-bar is-missing-row" : "scale-bar is-answer";
  }
  for (let index = 0; index < UNPAID_SIDE_TILES; index += 1) {
    const tile = categories.tiles.side[index];
    classes[`exec-unpaid-line-${String(index + 2)}`] =
      tile === undefined ? "receipt-line is-missing-row" : `receipt-line${tile.keys.length > 1 ? " is-rest" : ""}`;
  }
  return classes;
}

// --- Le tabelle dei dettagli ----------------------------------------------------------------------------
export type ExecutionTable = CardTable;

export interface ExecutionTables {
  readonly later: ExecutionTable;
  readonly history: ExecutionTable;
  readonly categories: ExecutionTable;
  readonly titles: ExecutionTable;
  readonly taxTypes: ExecutionTable;
}

// Le cinque tabelle, con gli stessi numeri delle barre e del grafico: tutti gli anni, tutte le
// categorie, tutti i titoli delle entrate finali, tutte le tipologie di imposta.
export function executionTables(t: Translate, locale: string, data: ExecutionSnapshot): ExecutionTables | null {
  const history = historyFigures(data);
  const categories = categoryFigures(data);
  const revenue = revenueFigures(data);
  const taxes = taxTypeFigures(data);
  if (history === null || categories === null || revenue === null || taxes === null) return null;
  const w = words(t, locale);
  return {
    later: {
      caption: t`Pagamenti dello Stato per anno, in miliardi di euro, dal più recente, senza il rimborso dei prestiti (categoria 61): per le spese dell’anno e per quelle degli anni precedenti (residui). Dal rendiconto.`,
      head: [t`Anno`, t`Per spese dell’anno`, t`Per spese degli anni precedenti`],
      rows: [...data.budgetExecution].reverse().map(row => {
        const totals = spendingExecutionTotals(row);
        return [String(row.year), w.bn(totals.paidCompetence), w.bn(totals.paidResiduals)];
      })
    },
    history: {
      caption: t`Spese finali per anno, in miliardi di euro, dal più recente: autorizzazione definitiva e pagato in conto competenza dal rendiconto; la quota pagata è un calcolo del portale.`,
      head: [t`Anno`, t`Autorizzato`, t`Pagato`, t`Pagato in % dell’autorizzato`],
      rows: [...history.rows].reverse().map(row => [String(row.year), w.bn(row.definitive), w.bn(row.paid), w.percent(row.share)])
    },
    categories: {
      caption: t`Le ${categories.rows.length} categorie delle spese finali nel ${categories.year}, in miliardi di euro, dal non pagato più alto; senza il rimborso dei prestiti (categoria 61). Bilancio iniziale, autorizzazione definitiva e pagato dal rendiconto; il non pagato, definitivo meno pagato, e la differenza fra pagato e iniziale sono calcoli del portale sui valori pieni: rifatti sulle cifre arrotondate possono scostarsi di 0,1.`,
      head: [t`Categoria (codice e nome nel rendiconto)`, t`Iniziale`, t`Definitivo`, t`Pagato`, t`Non pagato`, t`Pagato meno iniziale`],
      rows: categories.rows.map(row => [
        `${categoryName(t, row)} (${row.code} · ${tidyLabel(row.official)})`,
        w.bn(row.initial),
        w.bn(row.definitive),
        w.bn(row.paid),
        w.bn(row.unpaid),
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

// --- Il grafico della quarta domanda --------------------------------------------------------------------
export interface HistoryPoint {
  readonly year: number;
  readonly value: number;
}

// La linea: gli euro pagati entro l'anno ogni 100 autorizzati in via definitiva, per gli anni in cui la
// quota è calcolabile.
export function historySeries(data: ExecutionSnapshot): readonly HistoryPoint[] {
  return historyRows(data).flatMap(row => (row.share === null ? [] : [{ year: row.year, value: row.share }]));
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
