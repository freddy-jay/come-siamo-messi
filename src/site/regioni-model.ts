// /regioni sul modello A2 (CLAUDE.md, «Il modello A2»): «Quali territori versano più di quanto
// ricevono?» risposto con il residuo per abitante dei 21 territori dei Conti Pubblici Territoriali,
// poi due domande che seguono il territorio scelto: entrate e spese per abitante, e la storia del
// residuo (consegna in docs/design/developer-handoff, «Regioni»). Frasi, cifre e larghezze delle barre
// escono da qui: le scrive nell'HTML scripts/build-leads.ts, le riscrive il browser all'arrivo dei dati
// e a ogni scelta del territorio (src/site/regioni-page.ts), e test/territorial-accounts.test.ts
// controlla che dicano quello che dice lo snapshot, territorio per territorio. Foglia senza DOM.
//
// Due fonti, una per grandezza: entrate, spese e interessi del settore PA consolidato dai CPT (milioni
// di euro correnti, come pubblicati), abitanti al 1° gennaio da Eurostat (demo_r_d2jan, NUTS 2: Trento e
// Bolzano sono due regioni come nei CPT). Il residuo per abitante è un calcolo del portale:
//
//   [entrate − (spese − interessi)] × 1.000.000 ÷ abitanti al 1° gennaio dello stesso anno
//
// in euro correnti, solo negli anni in cui gli abitanti ci sono (nessuna stima, nessuna interpolazione).
// Ogni cifra per abitante si arrotonda all'euro dopo la divisione, una per una: il residuo arrotondato
// può scostarsi di 1 euro dalla differenza delle due componenti arrotondate, e la pagina lo dice. Il
// residuo non misura quanto pagano e ricevono i residenti, i trasferimenti fra regioni o la qualità dei
// servizi: la pagina lo dice fuori dai dettagli.

import { barWidths, halfWidths, roundedLimit, symmetricLimit, widthStyle } from "./answer-bars.ts";
import { must } from "./errors.ts";
import { MINUS, numberFormat, type NumberFormat } from "./text.ts";
import type { TerritorialAccountsSnapshot, TerritorialRegion, Translate } from "./types.ts";

// Il territorio di partenza della seconda e della terza domanda (consegna: «Il territorio preimpostato
// è il Piemonte»), il primo codice CPT.
export const DEFAULT_TERRITORY = "01";

// I territori della pagina sono sempre i 21 dei CPT (lo snapshot li valida uno per uno): l'HTML ha una
// riga per ognuno nella classifica.
export const TERRITORY_COUNT = 21;

const MILLION = 1_000_000;

// La spesa di un territorio senza gli interessi sul debito, in milioni. I CPT contano gli interessi
// nella regione di chi detiene i titoli di Stato: sono pagamenti agli investitori, non servizi resi in
// quella regione. La guida CPT del 2007 (paragrafo 5.3) dice che senza toglierli la differenza non è un
// residuo fiscale in senso stretto.
export function spendingWithoutInterest(region: TerritorialRegion, index: number): number {
  return (
    must(region.spending.total[index], `spese di ${region.code} all'indice ${index}`) -
    must(region.interest[index], `interessi di ${region.code} all'indice ${index}`)
  );
}

// Il residuo in milioni di euro: entrate meno spese senza interessi, dello stesso anno. Calcolo del
// portale, non un dato della fonte.
export function residual(region: TerritorialRegion, index: number): number {
  return must(region.revenue.total[index], `entrate di ${region.code} all'indice ${index}`) - spendingWithoutInterest(region, index);
}

// --- Il residuo in milioni (la scheda di /in-un-grafico) -----------------------------------------------

// Una riga della classifica in milioni: entrate pubblicate, spese senza interessi e la differenza.
export interface ResidualRow {
  readonly code: string;
  readonly name: string;
  readonly revenue: number;
  readonly spending: number;
  readonly residual: number;
}

// Classifica per residuo totale, dal più alto al più basso (in milioni). La usa /in-un-grafico.
export function rankByResidual(accounts: TerritorialAccountsSnapshot, year: number): ResidualRow[] {
  const index = accounts.years.indexOf(year);
  if (index === -1) return [];
  return accounts.regions
    .map(region => ({
      code: region.code,
      name: region.name,
      revenue: must(region.revenue.total[index], `entrate di ${region.code} all'indice ${index}`),
      spending: spendingWithoutInterest(region, index),
      residual: residual(region, index)
    }))
    .sort((a, b) => b.residual - a.residual || a.code.localeCompare(b.code));
}

// Il residuo in miliardi, con un decimale e il segno.
export function residualLabel(millions: number, locale: string): string {
  return numberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: "exceptZero" }).format(millions / 1000);
}

// Entrate e spese in miliardi con un decimale, senza segno.
export function billionsLabel(millions: number, locale: string): string {
  return numberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(millions / 1000);
}

// --- Il residuo per abitante -------------------------------------------------------------------------

// Un territorio in un anno: le cifre della fonte in milioni, gli abitanti, e le cifre per abitante già
// arrotondate all'euro, ognuna dopo la sua divisione.
export interface PerHeadRow {
  readonly code: string;
  readonly name: string;
  readonly year: number;
  readonly population: number;
  // Milioni di euro, come pubblicati (la spesa senza interessi è una sottrazione del portale).
  readonly revenueMillions: number;
  readonly spendingMillions: number;
  readonly interestMillions: number;
  readonly spendingWithoutInterestMillions: number;
  readonly residualMillions: number;
  // Euro per abitante, arrotondati all'euro dopo la divisione.
  readonly revenue: number;
  readonly spending: number;
  readonly residual: number;
  // Il residuo per abitante non arrotondato: ordina la classifica.
  readonly exactResidual: number;
}

const perHead = (millions: number, population: number): number => (millions * MILLION) / population;

// Le cifre di un territorio in un anno, o null se Eurostat non pubblica i suoi abitanti di quell'anno:
// nessuna stima.
export function perHeadRow(region: TerritorialRegion, year: number, years: readonly number[]): PerHeadRow | null {
  const index = years.indexOf(year);
  if (index === -1) return null;
  const population = region.population[index];
  if (typeof population !== "number" || !(population > 0)) return null;
  const revenueMillions = must(region.revenue.total[index], `entrate di ${region.code} ${year}`);
  const spendingMillions = must(region.spending.total[index], `spese di ${region.code} ${year}`);
  const interestMillions = must(region.interest[index], `interessi di ${region.code} ${year}`);
  const withoutInterest = spendingWithoutInterest(region, index);
  const residualMillions = residual(region, index);
  const exactResidual = perHead(residualMillions, population);
  return {
    code: region.code,
    name: region.name,
    year,
    population,
    revenueMillions,
    spendingMillions,
    interestMillions,
    spendingWithoutInterestMillions: withoutInterest,
    residualMillions,
    revenue: Math.round(perHead(revenueMillions, population)),
    spending: Math.round(perHead(withoutInterest, population)),
    residual: Math.round(exactResidual),
    exactResidual
  };
}

// Gli anni in cui ci sono gli abitanti di tutti i 21 territori: solo lì si fa la classifica.
export function rankingYears(accounts: TerritorialAccountsSnapshot): readonly number[] {
  return accounts.years.filter((_, index) => accounts.regions.every(region => typeof region.population[index] === "number"));
}

// L'anno della classifica e delle componenti: l'ultimo con il join valido per tutti i territori.
export function latestYear(accounts: TerritorialAccountsSnapshot): number | null {
  return rankingYears(accounts).at(-1) ?? null;
}

// La classifica di un anno, dal residuo per abitante più alto; vuota se manca anche un solo territorio.
export function rankPerHead(accounts: TerritorialAccountsSnapshot, year: number): readonly PerHeadRow[] {
  const rows = accounts.regions.map(region => perHeadRow(region, year, accounts.years));
  if (rows.some(row => row === null)) return [];
  return rows.flatMap(row => (row === null ? [] : [row])).sort((a, b) => b.exactResidual - a.exactResidual || a.code.localeCompare(b.code));
}

// La storia di un territorio: un punto per ogni anno con gli abitanti, dal primo anno in cui li hanno
// tutti i territori (il 2001: per il 2000 Eurostat non pubblica Emilia-Romagna e Marche con i confini di
// oggi), così cambiando territorio la serie parte dallo stesso anno, come nei file di prova della consegna.
// Dopo, un anno senza abitanti resta fuori, come vuoto, mai come zero.
export function territoryHistory(accounts: TerritorialAccountsSnapshot, code: string): readonly PerHeadRow[] {
  const region = accounts.regions.find(item => item.code === code);
  const first = rankingYears(accounts)[0];
  if (region === undefined || first === undefined) return [];
  return accounts.years.flatMap(year => {
    if (year < first) return [];
    const row = perHeadRow(region, year, accounts.years);
    return row === null ? [] : [row];
  });
}

// Il territorio chiesto (dall'indirizzo o dal menu), se lo snapshot lo ha; altrimenti quello di
// partenza. Un codice ignoto (?regione=04, il Trentino-Alto Adige che i CPT dividono in due, o un
// codice scritto a mano) non rompe la pagina.
export function territoryCode(accounts: TerritorialAccountsSnapshot, asked: string | null | undefined): string {
  if (asked !== null && asked !== undefined && accounts.regions.some(region => region.code === asked)) return asked;
  return accounts.regions.some(region => region.code === DEFAULT_TERRITORY) ? DEFAULT_TERRITORY : must(accounts.regions[0], "primo territorio").code;
}

// La scala delle entrate e spese per abitante: una sola per tutti i territori dell'anno, così cambiare
// territorio non cambia la misura delle barre (consegna: «scala componenti stabile»).
export function componentLimit(accounts: TerritorialAccountsSnapshot, year: number): number {
  return roundedLimit(rankPerHead(accounts, year).flatMap(row => [row.revenue, row.spending]));
}

// La scala simmetrica della classifica.
export function rankingLimit(rows: readonly PerHeadRow[]): number {
  return symmetricLimit(rows.map(row => row.residual));
}

// --- Le parole ---------------------------------------------------------------------------------------

interface Words {
  readonly integer: NumberFormat;
  readonly million: NumberFormat;
  // «+6.966», «−4.213», «0»: un residuo con il segno sempre scritto.
  readonly signed: (value: number) => string;
  // «6.966 euro», «−4.213 euro»: un residuo dentro una frase.
  readonly euros: (value: number) => string;
  // «+6.966 €»: la cifra della risposta.
  readonly figure: (value: number) => string;
}

function words(t: Translate, locale: string): Words {
  const integer = numberFormat(locale, { maximumFractionDigits: 0 });
  const sign = (value: number): string => (value > 0 ? "+" : value < 0 ? MINUS : "");
  return {
    integer,
    million: numberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
    signed: value => `${sign(value)}${integer.format(Math.abs(value))}`,
    euros: value => t`${value < 0 ? MINUS : ""}${integer.format(Math.abs(value))}\u00a0euro`,
    figure: value => t`${sign(value)}${integer.format(Math.abs(value))}\u00a0€`
  };
}

// Un residuo per abitante con il segno e l'unità («+1.168 €»): la cifra delle risposte, del grafico e
// del confronto fra due anni.
export function euroFigure(t: Translate, locale: string, value: number): string {
  return words(t, locale).figure(value);
}

// Quanti territori hanno un residuo positivo, negativo o nullo, per la frase d'apertura e la nota
// della prima domanda.
interface Balance {
  readonly above: number;
  readonly below: number;
  readonly even: number;
}

function balance(rows: readonly PerHeadRow[]): Balance {
  const above = rows.filter(row => row.residual > 0).length;
  const below = rows.filter(row => row.residual < 0).length;
  return { above, below, even: rows.length - above - below };
}

function rankingTexts(t: Translate, w: Words, year: number, rows: readonly PerHeadRow[]): Record<string, string> {
  const top = must(rows[0], "primo territorio della classifica");
  const bottom = must(rows.at(-1), "ultimo territorio della classifica");
  const limit = rankingLimit(rows);
  const count = balance(rows);
  const answer =
    count.above === 1
      ? t`Nel ${year}, in un territorio su ${rows.length} le entrate pubbliche attribuite superano le spese senza interessi.`
      : t`Nel ${year}, in ${count.above} territori su ${rows.length} le entrate pubbliche attribuite superano le spese senza interessi.`;
  const below = count.below === 1 ? t`In un territorio il residuo è negativo` : t`In ${count.below} territori il residuo è negativo`;
  const even = count.even === 0 ? "" : count.even === 1 ? t`, in uno è zero` : t`, in ${count.even} è zero`;
  const texts: Record<string, string> = {
    "regions-lead": t`${answer} Il residuo per abitante, calcolo del portale, va da ${w.euros(top.residual)} (${top.name}) a ${w.euros(bottom.residual)} (${bottom.name}).`,
    "regions-rank-label": t`Residuo per abitante più alto, ${top.name}, ${year}`,
    "regions-rank-value": w.figure(top.residual),
    "regions-rank-note": t`Il più basso: ${bottom.name}, ${w.euros(bottom.residual)}. ${below}${even}: lì le spese senza interessi superano le entrate attribuite.`,
    "regions-rank-title": t`Residuo per abitante, tutti i ${rows.length} territori, ${year}, euro`,
    "regions-rank-scale-low": `${MINUS}${w.integer.format(limit)}`,
    "regions-rank-scale-high": `+${w.integer.format(limit)}`
  };
  rows.forEach((row, index) => {
    texts[`regions-rank-${String(index + 1)}-name`] = row.name;
    texts[`regions-rank-${String(index + 1)}-value`] = w.signed(row.residual);
  });
  return texts;
}

function territoryTexts(t: Translate, w: Words, accounts: TerritorialAccountsSnapshot, row: PerHeadRow): Record<string, string> {
  const limit = componentLimit(accounts, row.year);
  const difference = row.revenue - row.spending;
  return {
    "regions-territory-label": t`Residuo per abitante, ${row.name}, ${row.year}`,
    "regions-territory-value": w.figure(row.residual),
    "regions-territory-note":
      difference === row.residual
        ? t`${row.name}, ${row.year}: i CPT attribuiscono ${w.euros(row.revenue)} di entrate e ${w.euros(row.spending)} di spese senza interessi per abitante. Il residuo è la differenza, calcolata dal portale.`
        : t`${row.name}, ${row.year}: i CPT attribuiscono ${w.euros(row.revenue)} di entrate e ${w.euros(row.spending)} di spese senza interessi per abitante. Il residuo è la differenza, calcolata dal portale e arrotondata a parte: per questo si scosta di 1 euro dalla sottrazione delle due cifre.`,
    "regions-territory-title": t`Entrate e spese per abitante, ${row.name}, ${row.year}, euro`,
    "regions-territory-revenue": w.integer.format(row.revenue),
    "regions-territory-spending": w.integer.format(row.spending),
    "regions-territory-scale-high": t`${w.integer.format(limit)}\u00a0€`
  };
}

function historyTexts(t: Translate, w: Words, history: readonly PerHeadRow[]): Record<string, string> {
  const first = must(history[0], "primo anno della storia");
  const last = must(history.at(-1), "ultimo anno della storia");
  const highest = history.reduce((best, row) => (row.residual > best.residual ? row : best), first);
  const lowest = history.reduce((best, row) => (row.residual < best.residual ? row : best), first);
  return {
    "regions-history-label": t`Residuo per abitante, ${last.name}, ${last.year}`,
    "regions-history-value": w.figure(last.residual),
    "regions-history-note": t`Nel ${first.year} era ${w.euros(first.residual)}. Dal ${first.year} al ${last.year} il valore più alto è del ${highest.year} (${w.euros(highest.residual)}), il più basso del ${lowest.year} (${w.euros(lowest.residual)}). Euro correnti, non rivalutati per l’inflazione.`,
    "regions-history-title": t`Residuo per abitante, ${last.name}, dal ${first.year} al ${last.year}, euro correnti`
  };
}

// Tutte le frasi e le cifre della pagina per il territorio scelto, per nome di data-lead. null se lo
// snapshot non basta (nessun anno con gli abitanti di tutti i territori).
export function regionsTexts(
  t: Translate,
  locale: string,
  accounts: TerritorialAccountsSnapshot,
  asked: string = DEFAULT_TERRITORY
): Readonly<Record<string, string>> | null {
  const year = latestYear(accounts);
  if (year === null) return null;
  const rows = rankPerHead(accounts, year);
  const code = territoryCode(accounts, asked);
  const row = rows.find(item => item.code === code);
  const history = territoryHistory(accounts, code);
  if (row === undefined || !history.length) return null;
  const w = words(t, locale);
  return { ...rankingTexts(t, w, year, rows), ...territoryTexts(t, w, accounts, row), ...historyTexts(t, w, history) };
}

// Le larghezze delle barre, per nome di data-lead-width: la classifica sulla sua scala simmetrica, le
// due componenti sulla scala comune a tutti i territori dell'anno.
export function regionsWidths(accounts: TerritorialAccountsSnapshot, asked: string = DEFAULT_TERRITORY): Readonly<Record<string, string>> | null {
  const year = latestYear(accounts);
  if (year === null) return null;
  const rows = rankPerHead(accounts, year);
  const row = rows.find(item => item.code === territoryCode(accounts, asked));
  if (row === undefined) return null;
  const limit = rankingLimit(rows);
  const widths: Record<string, string> = {};
  rows.forEach((item, index) => {
    const half = halfWidths(item.residual, limit);
    widths[`regions-rank-${String(index + 1)}-negative`] = widthStyle(half.negative);
    widths[`regions-rank-${String(index + 1)}-positive`] = widthStyle(half.positive);
  });
  const [revenue = 0, spending = 0] = barWidths([row.revenue, row.spending], componentLimit(accounts, year));
  widths["regions-territory-revenue"] = widthStyle(revenue);
  widths["regions-territory-spending"] = widthStyle(spending);
  return widths;
}

// --- Le tabelle e i file dei dettagli --------------------------------------------------------------

export interface RegionsTable {
  readonly caption: string;
  readonly head: readonly string[];
  readonly rows: readonly (readonly string[])[];
}

export interface RegionsTables {
  readonly ranking: RegionsTable;
  readonly territory: RegionsTable;
  readonly history: RegionsTable;
}

// Le tre tabelle, con gli stessi numeri delle barre e del grafico: tutti i territori dell'anno, le
// componenti del territorio scelto in milioni e per abitante, la sua storia anno per anno.
export function regionsTables(t: Translate, locale: string, accounts: TerritorialAccountsSnapshot, asked: string = DEFAULT_TERRITORY): RegionsTables | null {
  const year = latestYear(accounts);
  if (year === null) return null;
  const rows = rankPerHead(accounts, year);
  const code = territoryCode(accounts, asked);
  const row = rows.find(item => item.code === code);
  const history = territoryHistory(accounts, code);
  const first = history[0];
  if (row === undefined || first === undefined) return null;
  const w = words(t, locale);
  return {
    ranking: {
      caption: t`I ${rows.length} territori nel ${year}, dal residuo per abitante più alto: abitanti al 1° gennaio (Eurostat), entrate e spese senza interessi per abitante e residuo per abitante, in euro. Calcoli del portale sui CPT, arrotondati all’euro uno per uno.`,
      head: [t`Territorio`, t`Abitanti al 1° gennaio`, t`Entrate per abitante`, t`Spese senza interessi per abitante`, t`Residuo per abitante`],
      rows: rows.map(item => [
        item.name,
        w.integer.format(item.population),
        w.integer.format(item.revenue),
        w.integer.format(item.spending),
        w.signed(item.residual)
      ])
    },
    territory: {
      caption: t`${row.name}, ${year}: le cifre dei CPT in milioni di euro correnti e, divise per gli abitanti al 1° gennaio, in euro per abitante. Sottrazioni e divisioni sono calcoli del portale.`,
      head: [t`Voce`, t`Milioni di euro`, t`Euro per abitante`],
      rows: [
        [t`Entrate (totale CPT)`, w.million.format(row.revenueMillions), w.integer.format(row.revenue)],
        [t`Spese (totale CPT)`, w.million.format(row.spendingMillions), w.integer.format(Math.round(perHead(row.spendingMillions, row.population)))],
        [t`di cui interessi sul debito`, w.million.format(row.interestMillions), w.integer.format(Math.round(perHead(row.interestMillions, row.population)))],
        [t`Spese senza interessi`, w.million.format(row.spendingWithoutInterestMillions), w.integer.format(row.spending)],
        [t`Residuo (entrate meno spese senza interessi)`, w.million.format(row.residualMillions), w.signed(row.residual)],
        [t`Abitanti al 1° gennaio (Eurostat)`, "", w.integer.format(row.population)]
      ]
    },
    history: {
      caption: t`${row.name}, dal ${first.year} al ${year}, dal più recente: abitanti al 1° gennaio (Eurostat), entrate, spese senza interessi e residuo per abitante, in euro correnti. Calcoli del portale sui CPT.`,
      head: [t`Anno`, t`Abitanti al 1° gennaio`, t`Entrate per abitante`, t`Spese senza interessi per abitante`, t`Residuo per abitante`],
      rows: [...history]
        .reverse()
        .map(item => [
          String(item.year),
          w.integer.format(item.population),
          w.integer.format(item.revenue),
          w.integer.format(item.spending),
          w.signed(item.residual)
        ])
    }
  };
}

// Una cella CSV: tra virgolette solo se serve.
function csvCell(value: string | number): string {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function csv(rows: readonly (readonly (string | number)[])[]): string {
  return rows.map(row => row.map(csvCell).join(",")).join("\n") + "\n";
}

// Il file della classifica: i 21 territori dell'anno, con i milioni della fonte, gli abitanti e le cifre
// per abitante. Numeri senza separatore delle migliaia e con il punto decimale, come li legge un foglio
// di calcolo in qualunque lingua; le intestazioni nella lingua della pagina.
export function rankingCsv(t: Translate, accounts: TerritorialAccountsSnapshot): string | null {
  const year = latestYear(accounts);
  if (year === null) return null;
  return csv([csvHead(t), ...rankPerHead(accounts, year).map(csvRow)]);
}

// Il file del territorio scelto: tutti i suoi anni con il join valido.
export function territoryCsv(t: Translate, accounts: TerritorialAccountsSnapshot, asked: string): string | null {
  const history = territoryHistory(accounts, territoryCode(accounts, asked));
  return history.length ? csv([csvHead(t), ...history.map(csvRow)]) : null;
}

function csvHead(t: Translate): readonly string[] {
  return [
    t`codice CPT`,
    t`territorio`,
    t`anno`,
    t`abitanti al 1° gennaio`,
    t`entrate (milioni di euro)`,
    t`spese (milioni di euro)`,
    t`interessi (milioni di euro)`,
    t`entrate per abitante (euro)`,
    t`spese senza interessi per abitante (euro)`,
    t`residuo per abitante (euro)`
  ];
}

function csvRow(row: PerHeadRow): readonly (string | number)[] {
  const million = (value: number): number => Math.round(value * 1e5) / 1e5;
  return [
    row.code,
    row.name,
    row.year,
    row.population,
    million(row.revenueMillions),
    million(row.spendingMillions),
    million(row.interestMillions),
    row.revenue,
    row.spending,
    row.residual
  ];
}

// Il nome del file del territorio: il codice CPT, mai il nome (che ha spazi e apostrofi).
export function territoryCsvName(accounts: TerritorialAccountsSnapshot, asked: string): string {
  return `regioni-${territoryCode(accounts, asked)}.csv`;
}

// --- Il grafico della terza domanda -------------------------------------------------------------------

export interface HistoryPoint {
  readonly year: number;
  readonly value: number | null;
}

// La serie del grafico: tutti gli anni dello snapshot, con null dove gli abitanti mancano (un vuoto
// nella linea, non uno zero).
export function historySeries(accounts: TerritorialAccountsSnapshot, asked: string): readonly HistoryPoint[] {
  const history = new Map(territoryHistory(accounts, territoryCode(accounts, asked)).map(row => [row.year, row.residual]));
  const first = Math.min(...history.keys());
  return accounts.years.filter(year => year >= first).map(year => ({ year, value: history.get(year) ?? null }));
}
