// /redditi sul modello A2 (CLAUDE.md, «Il modello A2»), dal 14 dicembre 2026 su «Il dato parla da sé»:
// «Come si distribuiscono i redditi dichiarati?» risposto con cinque fasce disgiunte del reddito
// complessivo, disegnate come fasce in proporzione di 100 contribuenti; poi due domande che si seguono:
// come cambia il reddito dichiarato con l'età (per ogni età, su 100 contribuenti, quanti hanno
// dichiarato più della soglia della prima fascia: quadratini che si contano; le classi MEF che possono
// contenere P10, quartili, mediana e P90 e le medie stanno nella tabella dei dettagli) e in quale
// classe ufficiale rientra un reddito scritto dal lettore. Frasi, cifre, larghezze, altezze e classi
// escono da qui: le scrive nell'HTML scripts/build-leads.ts, le riscrive il browser all'arrivo dei
// dati (src/site/income-page.ts) e test/income.test.ts controlla che dicano quello che dice lo
// snapshot. Foglia senza DOM.
//
// Una fonte sola, income.json: le statistiche sulle dichiarazioni dei redditi del MEF, Dipartimento
// delle Finanze, anno d'imposta 2024 (dichiarazioni 2025). Sono contribuenti, non tutti i residenti; il
// reddito complessivo comprende la cedolare secca ed esclude il quadro LM (regimi forfetario e di
// vantaggio). La fonte pubblica 34 classi di reddito per cinque fasce d'età, e nasconde alcune celle
// con pochi contribuenti: una cella nascosta non è uno zero, e il suo conteggio resta un intervallo.
// Sono calcoli del portale, e la pagina lo dice dove li mostra: le cinque fasce e le loro quote, le
// classi dei quantili, le medie (ammontare ufficiale diviso per i contribuenti).

import { must } from "./errors.ts";
import { INCOME_RANGES, classLimits, locateIncome, rangeClasses, rangeOf, type IncomeBandBounds, type IncomeRange } from "./income-classes.ts";
import { countBounds, nationalBounds, type CountBounds, type IncomeCounts } from "./income-counts.ts";
import { numberFormat, type NumberFormat } from "./text.ts";
import { TILE_NAME_MIN_SHARE } from "./treemap.ts";
import { unitRowWidths } from "./unit-grid.ts";
import type { IncomeBand, IncomeGroup, IncomeSnapshot, Translate } from "./types.ts";

// --- Conteggi con le celle nascoste -----------------------------------------------------------------
// countBounds e nationalBounds stanno in income-counts.ts, la foglia dei conteggi MEF.

// La soglia della risposta: la prima fascia.
const ANSWER_RANGE = 0;

export interface DistributionRow {
  readonly range: IncomeRange;
  readonly classes: readonly number[];
  readonly count: CountBounds;
  // Somma delle sole celle pubblicate, distinta dai limiti deducibili delle celle nascoste.
  readonly known: number;
  // Le quote sul totale dei contribuenti, in percentuale, ai due estremi del conteggio.
  readonly share: readonly [number, number];
}

export interface DistributionFigures {
  readonly taxYear: number;
  readonly declarationYear: number;
  readonly total: number;
  readonly unallocated: number;
  readonly rows: readonly DistributionRow[];
}

export function distributionFigures(data: IncomeSnapshot): DistributionFigures | null {
  const classes = rangeClasses(data.bands);
  if (classes === null || data.total <= 0) return null;
  const rows = INCOME_RANGES.map((range, index) => {
    const members = must(classes[index], "classi della fascia");
    const count = nationalBounds(data, members);
    // null non diventa un contribuente noto: il residuo si conta una volta, fuori dalle fasce.
    const known = data.groups.reduce((sum, group) => sum + members.reduce((part, member) => part + (group.counts[member] ?? 0), 0), 0);
    const share: readonly [number, number] = [(count[0] / data.total) * 100, (count[1] / data.total) * 100];
    return { range, classes: members, count, known, share };
  });
  const unallocated = data.total - rows.reduce((sum, row) => sum + row.known, 0);
  if (unallocated < 0) return null;
  return { taxYear: data.taxYear, declarationYear: data.declarationYear, total: data.total, rows, unallocated };
}

// --- Le età: classi dei quantili e media ------------------------------------------------------------
export type QuantileKey = "p10" | "q1" | "median" | "q3" | "p90";
export const QUANTILES: readonly (readonly [QuantileKey, number])[] = [
  ["p10", 0.1],
  ["q1", 0.25],
  ["median", 0.5],
  ["q3", 0.75],
  ["p90", 0.9]
];

// Le classi che possono contenere un quantile: dalla prima possibile all'ultima possibile, con il limite
// inferiore della prima e quello superiore dell'ultima (null dove la classe è aperta). Non è un importo:
// dentro una classe il MEF non dice come stanno i redditi, e il portale non interpola.
export interface ClassSpan {
  readonly first: number;
  readonly last: number;
  readonly lower: number | null;
  readonly upper: number | null;
}

// Il quantile q cade nella prima classe in cui i contribuenti cumulati arrivano a q × totale. Con le celle
// nascoste il cumulato è un intervallo: la prima classe possibile è la prima in cui il massimo ci arriva,
// l'ultima possibile la prima in cui ci arriva il minimo.
export function quantileSpan(bands: readonly IncomeBandBounds[], group: IncomeCounts, q: number): ClassSpan | null {
  const target = q * group.total;
  let first: number | null = null;
  for (let index = 0; index < bands.length; index++) {
    const [low, high] = countBounds(
      group,
      bands.slice(0, index + 1).map((_, i) => i)
    );
    if (first === null && high >= target) first = index;
    if (low >= target) {
      const start = first ?? index;
      return { first: start, last: index, lower: must(bands[start], "classe del quantile").lower, upper: must(bands[index], "classe del quantile").upper };
    }
  }
  return null;
}

// La media del gruppo: la somma degli ammontari ufficiali in euro divisa per i contribuenti, solo se il
// MEF pubblica tutte le celle del gruppo (conteggi e ammontari) e i conteggi tornano con il totale. Una
// cella nascosta non si stima: la media manca.
export function groupMean(group: IncomeGroup): number | null {
  if (group.total <= 0 || group.counts.some(count => count === null) || group.amounts.some(amount => amount === null)) return null;
  const counted = group.counts.reduce<number>((sum, count) => sum + (count ?? 0), 0);
  if (counted !== group.total) return null;
  return group.amounts.reduce<number>((sum, amount) => sum + (amount ?? 0), 0) / group.total;
}

export interface AgeRow {
  readonly key: string;
  readonly total: number;
  readonly spans: Readonly<Record<QuantileKey, ClassSpan>>;
  readonly mean: number | null;
}

export function ageRows(data: IncomeSnapshot): readonly AgeRow[] | null {
  const rows: AgeRow[] = [];
  for (const group of data.groups) {
    const spans: Partial<Record<QuantileKey, ClassSpan>> = {};
    for (const [key, q] of QUANTILES) {
      const span = quantileSpan(data.bands, group, q);
      if (span === null) return null;
      spans[key] = span;
    }
    const { p10, q1, median, q3, p90 } = spans;
    if (p10 === undefined || q1 === undefined || median === undefined || q3 === undefined || p90 === undefined) return null;
    rows.push({ key: group.key, total: group.total, spans: { p10, q1, median, q3, p90 }, mean: groupMean(group) });
  }
  return rows.length ? rows : null;
}

// Per ogni età, su 100 contribuenti, quanti stanno sopra la prima fascia (oltre la soglia della
// risposta): la seconda domanda. Più quadratini pieni, più reddito dichiarato. Con le celle nascoste il
// conteggio è un intervallo, e la quota ha due estremi; il disegno conta solo le celle pubblicate
// (known), come le fasce della prima domanda: una cella nascosta non si assegna e non si stima.
export interface AgeShare {
  readonly key: string;
  readonly total: number;
  readonly share: readonly [number, number];
  readonly known: number;
}

export function ageShares(data: IncomeSnapshot): readonly AgeShare[] | null {
  const classes = rangeClasses(data.bands);
  if (classes === null || data.groups.length === 0 || data.groups.some(group => group.total <= 0)) return null;
  const above = classes.flatMap((members, index) => (index === ANSWER_RANGE ? [] : members));
  return data.groups.map(group => {
    const [low, high] = countBounds(group, above);
    const published = above.reduce((sum, member) => sum + (group.counts[member] ?? 0), 0);
    return { key: group.key, total: group.total, share: [(low / group.total) * 100, (high / group.total) * 100], known: (published / group.total) * 100 };
  });
}

// L'età in cui più contribuenti stanno sopra la prima fascia (a pari quota, la prima): la cifra della
// seconda domanda.
function highestShare(rows: readonly AgeShare[]): AgeShare {
  return rows.reduce((best, row) => (row.known > best.known ? row : best));
}

// La media di una classe su tutte le età: ammontari diviso contribuenti, solo se nessuna delle cinque
// celle della classe è nascosta e la classe ha qualcuno.
export function classMean(data: IncomeSnapshot, index: number): number | null {
  let amount = 0;
  let count = 0;
  for (const group of data.groups) {
    const cellCount = group.counts[index];
    const cellAmount = group.amounts[index];
    if (cellCount === null || cellCount === undefined || cellAmount === null || cellAmount === undefined) return null;
    amount += cellAmount;
    count += cellCount;
  }
  return count > 0 ? amount / count : null;
}

export interface Placement {
  readonly value: number;
  readonly classIndex: number;
  readonly band: IncomeBand;
  readonly range: number;
  readonly count: CountBounds;
  readonly mean: number | null;
}

// Dove cade un importo: la classe ufficiale, la fascia della prima domanda, quanti contribuenti ha la
// classe e il suo reddito medio. Nessuna posizione dentro la classe, nessun percentile.
export function placeIncome(data: IncomeSnapshot, value: number): Placement {
  const classIndex = locateIncome(data.bands, value);
  return {
    value,
    classIndex,
    band: must(data.bands[classIndex], "classe dell'importo"),
    range: rangeOf(value),
    count: nationalBounds(data, [classIndex]),
    mean: classMean(data, classIndex)
  };
}

// --- Le parole ------------------------------------------------------------------------------------
export interface IncomeWords {
  readonly integer: NumberFormat;
  readonly one: NumberFormat;
  readonly money: (value: number) => string;
  readonly amount: (value: number) => string;
}

export function incomeWords(t: Translate, locale: string): IncomeWords {
  const integer = numberFormat(locale, { maximumFractionDigits: 0 });
  const one = numberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const cents = numberFormat(locale, { maximumFractionDigits: 2 });
  return {
    integer,
    one,
    money: value => t`${integer.format(Math.round(value))}\u00a0€`,
    // L'importo scritto dal lettore, con i centesimi se li ha scritti.
    amount: value => t`${cents.format(value)}\u00a0€`
  };
}

// Il nome di una fascia d'età della fonte, in riga («25–44 anni») e dentro una frase («fra 25 e 44 anni»).
export function ageName(t: Translate, key: string): string {
  if (key === "oltre 64") return t`65 anni e oltre`;
  const [from = key, to = key] = key.split(" - ");
  return t`${from}–${to} anni`;
}

function agePhrase(t: Translate, key: string): string {
  if (key === "oltre 64") return t`oltre i 64 anni`;
  const [from = key, to = key] = key.split(" - ");
  return t`fra ${from} e ${to} anni`;
}

// Il nome di una fascia della prima domanda.
export function rangeName(t: Translate, words: IncomeWords, range: IncomeRange): string {
  if (range.lower === null) return t`Fino a ${words.money(must(range.upper, "limite della prima fascia"))}`;
  if (range.upper === null) return t`Oltre ${words.money(range.lower)}`;
  return t`Oltre ${words.integer.format(range.lower)}, fino a ${words.money(range.upper)}`;
}

// Il nome corto di una fascia, dentro il disegno: «20.000–35.000 €». I limiti esatti (inferiore escluso,
// superiore incluso) li dicono il nome lungo della tabella e i dettagli.
export function rangeShort(t: Translate, words: IncomeWords, range: IncomeRange): string {
  if (range.lower === null || range.upper === null) return rangeName(t, words, range);
  return t`${words.integer.format(range.lower)}–${words.integer.format(range.upper)}\u00a0€`;
}

// Lo stesso nome dentro una frase, senza maiuscola: «oltre 100.000 €».
function rangeInline(t: Translate, words: IncomeWords, range: IncomeRange): string {
  if (range.lower === null) return t`fino a ${words.money(must(range.upper, "limite della prima fascia"))}`;
  if (range.upper === null) return t`oltre ${words.money(range.lower)}`;
  return rangeShort(t, words, range);
}

// Quanti su 100, con i due estremi: una cifra sola se arrotondate coincidono, altrimenti l'intervallo.
function perHundred(t: Translate, words: IncomeWords, [low, high]: readonly [number, number]): string {
  const a = words.one.format(low);
  const b = words.one.format(high);
  return a === b ? a : t`${a}–${b}`;
}

// Quanti su 100 arrotondati all'unità, come i quadratini che si contano: una cifra sola se i due
// estremi arrotondati coincidono, altrimenti l'intervallo.
function unitsPerHundred(t: Translate, words: IncomeWords, [low, high]: readonly [number, number]): string {
  const a = words.integer.format(Math.round(low));
  const b = words.integer.format(Math.round(high));
  return a === b ? a : t`${a}–${b}`;
}

// Una quota con i due estremi: una cifra sola se arrotondate coincidono, altrimenti l'intervallo.
function shareText(t: Translate, words: IncomeWords, [low, high]: readonly [number, number]): string {
  const a = words.one.format(low);
  const b = words.one.format(high);
  return a === b ? `${a}%` : t`${a}–${b}%`;
}

// Un conteggio con i due estremi, in tabella: una cifra sola se coincidono.
function countCell(t: Translate, words: IncomeWords, [low, high]: CountBounds): string {
  return low === high ? words.integer.format(low) : t`${words.integer.format(low)}–${words.integer.format(high)}`;
}

// Le classi che possono contenere un quantile, come cifra: «15.000–20.000 €», «zero», «oltre 300.000 €».
export function spanText(t: Translate, words: IncomeWords, span: ClassSpan): string {
  const { lower, upper } = span;
  if (lower === null && upper === null) return t`qualsiasi importo`;
  if (lower === null) return t`meno di ${words.money(must(upper, "limite superiore"))}`;
  if (upper === null) return t`oltre ${words.money(lower)}`;
  if (lower === upper) return words.money(lower);
  if (lower < 0) return t`da ${words.integer.format(lower)} a ${words.money(upper)}`;
  return t`${words.integer.format(lower)}–${words.integer.format(upper)}\u00a0€`;
}

function joinList(items: readonly string[]): string {
  return items.join("; ");
}

// --- Le scritte della pagina ----------------------------------------------------------------------
// I conteggi pubblicati di una fascia su 100 contribuenti del totale ufficiale: l'altezza della fascia nel
// disegno. Il residuo delle celle nascoste non si assegna a nessuna fascia: resta in fondo al riquadro.
function knownShare(figures: DistributionFigures, row: DistributionRow): number {
  return (row.known / figures.total) * 100;
}

// Le fasce troppo basse per il proprio nome (sotto TILE_NAME_MIN_SHARE su 100): le nomina la riga sotto
// il disegno, dall'alto.
function thinBands(figures: DistributionFigures): readonly DistributionRow[] {
  return figures.rows.filter(row => knownShare(figures, row) < TILE_NAME_MIN_SHARE);
}

function distributionTexts(t: Translate, words: IncomeWords, figures: DistributionFigures): Record<string, string> {
  const answer = must(figures.rows[ANSWER_RANGE], "prima fascia");
  const threshold = words.money(must(answer.range.upper, "soglia della prima fascia"));
  const value = (row: DistributionRow): string => t`${perHundred(t, words, row.share)} su 100`;
  const thinRows = thinBands(figures);
  const thin = thinRows.map(row => t`${rangeInline(t, words, row.range)}, ${value(row)}`);
  // «In fondo» solo quando è vero: le fasce senza nome sono le ultime del riquadro.
  const atBottom = thinRows.every((row, index) => row === figures.rows[figures.rows.length - thinRows.length + index]);
  const texts: Record<string, string> = {
    "inc-share-label": t`Su 100 contribuenti nel ${figures.taxYear}, hanno dichiarato fino a ${threshold}`,
    "inc-share-value": perHundred(t, words, answer.share),
    "inc-bands-key": !thin.length ? "" : atBottom ? t`In fondo, in ordine: ${joinList(thin)}.` : t`Le fasce più sottili, dall’alto: ${joinList(thin)}.`,
    "inc-total-note": t`I contribuenti sono ${words.integer.format(figures.total)}. Le dichiarazioni sono quelle presentate nel ${figures.declarationYear}.`,
    "inc-unallocated-note": t`${words.integer.format(figures.unallocated)} contribuenti sono compresi nel totale, ma non possiamo distribuirli con precisione fra le fasce. È la differenza calcolata dal portale fra il totale ufficiale e i conteggi pubblicati, non una sesta fascia di reddito.`
  };
  figures.rows.forEach((row, index) => {
    const n = String(index + 1);
    texts[`inc-band-${n}-name`] = rangeShort(t, words, row.range);
    texts[`inc-band-${n}-value`] = value(row);
  });
  return texts;
}

function leadSentence(t: Translate, words: IncomeWords, figures: DistributionFigures): string {
  const answer = must(figures.rows[ANSWER_RANGE], "prima fascia");
  const threshold = t`${words.integer.format(must(answer.range.upper, "soglia della prima fascia"))}\u00a0euro`;
  const low = words.one.format(answer.share[0]);
  const high = words.one.format(answer.share[1]);
  return low === high
    ? t`Nel ${figures.taxYear}, su 100 contribuenti, ${low} hanno dichiarato fino a ${threshold} di reddito.`
    : t`Nel ${figures.taxYear}, su 100 contribuenti, fra ${low} e ${high} hanno dichiarato fino a ${threshold} di reddito.`;
}

function ageTexts(t: Translate, words: IncomeWords, data: IncomeSnapshot, rows: readonly AgeRow[], shares: readonly AgeShare[]): Record<string, string> {
  const best = highestShare(shares);
  const threshold = words.money(must(INCOME_RANGES[ANSWER_RANGE]?.upper, "soglia della prima fascia"));
  const means = rows.flatMap(row => (row.mean === null ? [] : [t`${ageName(t, row.key)}, ${words.money(row.mean)}`]));
  // La frase dei dettagli dice dove la media c'è e dove no.
  const meanSentence =
    means.length === rows.length
      ? t`Media: ${joinList(means)}.`
      : means.length
        ? t`La media si può calcolare solo dove il MEF pubblica tutti gli importi: ${joinList(means)}.`
        : t`La media non si può calcolare per nessuna età: il MEF non pubblica tutti gli importi.`;
  const texts: Record<string, string> = {
    "inc-age-label": t`Su 100 contribuenti ${agePhrase(t, best.key)} nel ${data.taxYear}, hanno dichiarato più di ${threshold}`,
    "inc-age-value": unitsPerHundred(t, words, best.share),
    "inc-age-means": meanSentence
  };
  shares.forEach((row, index) => {
    const n = String(index + 1);
    texts[`inc-age-${n}-name`] = ageName(t, row.key);
    texts[`inc-age-${n}-value`] = t`${unitsPerHundred(t, words, row.share)} su 100`;
  });
  return texts;
}

// Tutte le scritte della pagina, per nome di data-lead: le scrive nell'HTML scripts/build-leads.ts e le
// riscrive il browser all'arrivo dei dati (src/site/income-page.ts), con la stessa funzione.
export function incomeTexts(t: Translate, locale: string, data: IncomeSnapshot): Readonly<Record<string, string>> | null {
  const words = incomeWords(t, locale);
  const figures = distributionFigures(data);
  const rows = ageRows(data);
  const shares = ageShares(data);
  if (figures === null || rows === null || shares === null) return null;
  return {
    "inc-lead": leadSentence(t, words, figures),
    ...distributionTexts(t, words, figures),
    ...ageTexts(t, words, data, rows, shares)
  };
}

// --- Le larghezze, le altezze e le classi -----------------------------------------------------------
// I quadratini pieni di un'età: i conteggi pubblicati di chi ha dichiarato più della soglia, su 100
// contribuenti di quell'età, arrotondati all'unità.
export function incomeWidths(data: IncomeSnapshot): Readonly<Record<string, string>> | null {
  const shares = ageShares(data);
  if (shares === null) return null;
  const widths: Record<string, string> = {};
  for (const [index, row] of shares.entries()) {
    const filled = unitRowWidths(`inc-age-${String(index + 1)}`, Math.round(row.known));
    if (filled === null) return null;
    Object.assign(widths, filled);
  }
  return widths;
}

// L'altezza di ogni fascia del disegno, per nome di data-lead-height: i suoi conteggi pubblicati sul
// totale ufficiale dei contribuenti. Niente viene riscalato e nessuna cella nascosta viene assegnata:
// la differenza con il totale resta vuota in fondo al riquadro.
export function incomeHeights(data: IncomeSnapshot): Readonly<Record<string, string>> | null {
  const figures = distributionFigures(data);
  if (figures === null) return null;
  return Object.fromEntries(figures.rows.map((row, index) => [`inc-tile-${String(index + 1)}`, `${String(Math.round(knownShare(figures, row) * 10) / 10)}%`]));
}

// Le classi dei tasselli e dei riquadri, per nome di data-lead-class: la prima fascia e l'età della
// risposta prendono il colore della risposta; una fascia troppo bassa per il suo nome lo perde.
export function incomeClasses(data: IncomeSnapshot): Readonly<Record<string, string>> | null {
  const figures = distributionFigures(data);
  const shares = ageShares(data);
  if (figures === null || shares === null) return null;
  const thin = thinBands(figures);
  const best = highestShare(shares);
  const classes: Record<string, string> = {};
  figures.rows.forEach((row, index) => {
    classes[`inc-tile-${String(index + 1)}`] = `treemap-tile${index === ANSWER_RANGE ? " is-answer" : ""}${thin.includes(row) ? " is-unnamed" : ""}`;
  });
  shares.forEach((row, index) => {
    classes[`inc-age-${String(index + 1)}-block`] = row === best ? "unit-block is-answer" : "unit-block is-context";
  });
  return classes;
}

// --- Le tabelle dei dettagli ----------------------------------------------------------------------
export interface IncomeTable {
  readonly caption: string;
  readonly head: readonly string[];
  readonly rows: readonly (readonly string[])[];
}

export interface IncomeTables {
  readonly bands: IncomeTable;
  readonly ages: IncomeTable;
  readonly cells: IncomeTable;
  readonly classes: IncomeTable;
}

export function incomeTables(t: Translate, locale: string, data: IncomeSnapshot): IncomeTables | null {
  const words = incomeWords(t, locale);
  const figures = distributionFigures(data);
  const rows = ageRows(data);
  if (figures === null || rows === null) return null;
  const count = (value: number | null | undefined): string => (value === null || value === undefined ? t`n.d.` : words.integer.format(value));
  return {
    bands: {
      caption: t`Contribuenti per fascia di reddito complessivo, anno d’imposta ${data.taxYear} (MEF). Fasce, quote e limiti possibili: calcoli del portale. I conteggi pubblicati escludono ${words.integer.format(figures.unallocated)} contribuenti nelle celle nascoste; il totale ufficiale li comprende.`,
      head: [t`Fascia`, t`Classi MEF`, t`Conteggi pubblicati`, t`Totale possibile`, t`Quota`],
      rows: [
        ...figures.rows.map(row => [
          rangeName(t, words, row.range),
          t`da «${must(data.bands[must(row.classes[0], "prima classe della fascia")], "classe MEF").label}» a «${must(data.bands[must(row.classes.at(-1), "ultima classe della fascia")], "classe MEF").label}» (${row.classes.length} classi)`,
          words.integer.format(row.known),
          countCell(t, words, row.count),
          shareText(t, words, row.share)
        ]),
        [t`Totale`, String(data.bands.length), words.integer.format(figures.total - figures.unallocated), words.integer.format(data.total), "100%"]
      ]
    },
    ages: {
      caption: t`Classi che possono contenere P10, quartili, mediana e P90 del reddito complessivo, per età, anno d’imposta ${data.taxYear}: calcolo del portale sui conteggi MEF, non importi esatti. Media: ammontare MEF diviso per i contribuenti, solo dove il MEF pubblica tutti gli importi.`,
      head: [t`Età`, t`Contribuenti`, "P10", t`Primo quartile`, t`Mediana`, t`Terzo quartile`, "P90", t`Media`],
      rows: rows.map(row => [
        ageName(t, row.key),
        words.integer.format(row.total),
        ...QUANTILES.map(([key]) => spanText(t, words, row.spans[key])),
        row.mean === null ? t`n.d.` : words.money(row.mean)
      ])
    },
    cells: {
      caption: t`Contribuenti per classe di reddito complessivo e per età, anno d’imposta ${data.taxYear}, come li pubblica il MEF. «n.d.»: cella non pubblicata, non uno zero.`,
      head: [t`Classe MEF`, ...data.groups.map(group => ageName(t, group.key))],
      rows: [
        ...data.bands.map((band, index) => [band.label, ...data.groups.map(group => count(group.counts[index]))]),
        [t`Totale`, ...data.groups.map(group => words.integer.format(group.total))]
      ]
    },
    classes: {
      caption: t`Le ${data.bands.length} classi ufficiali MEF, anno d’imposta ${data.taxYear}: contribuenti di tutte le età e reddito medio della classe (ammontare MEF diviso per i contribuenti, calcolo del portale; «n.d.» dove il MEF non pubblica tutte le celle).`,
      head: [t`Classe MEF`, t`Contribuenti`, t`Reddito medio`],
      rows: data.bands.map((band, index) => {
        const bounds = nationalBounds(data, [index]);
        const mean = classMean(data, index);
        return [band.label, countCell(t, words, bounds), mean === null ? t`n.d.` : words.money(mean)];
      })
    }
  };
}

// --- Il risultato della ricerca -------------------------------------------------------------------
export interface PlacementText {
  readonly title: string;
  readonly lines: readonly string[];
}

export function placementText(t: Translate, locale: string, data: IncomeSnapshot, value: number): PlacementText {
  const words = incomeWords(t, locale);
  const place = placeIncome(data, value);
  const count =
    place.count[0] === place.count[1]
      ? t`Nel ${data.taxYear} in questa classe: ${words.integer.format(place.count[0])} contribuenti, di tutte le età.`
      : t`Nel ${data.taxYear} in questa classe: fra ${words.integer.format(place.count[0])} e ${words.integer.format(place.count[1])} contribuenti, di tutte le età.`;
  return {
    title: t`${words.amount(place.value)}: classe «${place.band.label}»`,
    lines: [
      `${classLimits(t, words.money, place.band)} ${t`È una delle ${data.bands.length} classi, cioè gruppi di importo, in cui il fisco conta i redditi.`}`,
      count,
      place.mean === null
        ? t`Quanto hanno dichiarato in media non si può calcolare: il MEF non pubblica tutti gli importi della classe.`
        : t`In media hanno dichiarato ${words.money(place.mean)}.`
    ]
  };
}
