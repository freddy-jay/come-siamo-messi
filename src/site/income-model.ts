// /redditi sul modello A2 (CLAUDE.md, «Il modello A2»), dal 14 dicembre 2026 su «Il dato parla da sé»:
// «Come si distribuiscono i redditi dichiarati?» risposto con cinque fasce disgiunte del reddito
// complessivo, disegnate come 100 contribuenti in fila; poi due domande che si seguono: dove si colloca
// un reddito scritto dal lettore (la sua classe ufficiale) e come cambia il reddito dichiarato con l'età
// (per ogni età dai 15 anni, su 100 contribuenti, quanti hanno dichiarato fino alla soglia della prima
// fascia: una barra per età; le classi MEF che possono contenere P10, quartili, mediana e P90 e le medie
// stanno nella tabella dei dettagli). Frasi, cifre, larghezze, altezze e classi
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

import type { CardTable } from "./card-table.ts";
import { must } from "./errors.ts";
import { INCOME_RANGES, classLimits, locateIncome, rangeClasses, rangeOf, type IncomeBandBounds, type IncomeRange } from "./income-classes.ts";
import { countBounds, nationalBounds, type CountBounds, type IncomeCounts } from "./income-counts.ts";
import { classPosition, placeLabels, type ClassPosition } from "./class-position.ts";
import { numberFormat, type NumberFormat } from "./text.ts";
import { apportion, gridWidths } from "./people-rows.ts";
import { scaleBarWidth } from "./scale-bars.ts";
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
// risposta): la terza domanda. Più quadratini pieni, più reddito dichiarato. Con le celle nascoste il
// conteggio è un intervallo, e la quota ha due estremi; il disegno conta solo le celle pubblicate
// (known), come le fasce della prima domanda: una cella nascosta non si assegna e non si stima.
export interface AgeShare {
  readonly key: string;
  readonly total: number;
  readonly share: readonly [number, number];
  readonly known: number;
  // Fino alla soglia: i due estremi e i soli conteggi pubblicati, su 100 contribuenti della stessa età.
  readonly below: readonly [number, number];
  readonly belowKnown: number;
}

export function ageShares(data: IncomeSnapshot): readonly AgeShare[] | null {
  const classes = rangeClasses(data.bands);
  if (classes === null || data.groups.length === 0 || data.groups.some(group => group.total <= 0)) return null;
  const above = classes.flatMap((members, index) => (index === ANSWER_RANGE ? [] : members));
  const below = must(classes[ANSWER_RANGE], "classi della prima fascia");
  const published = (group: IncomeGroup, members: readonly number[]): number => members.reduce((sum, member) => sum + (group.counts[member] ?? 0), 0);
  return data.groups.map(group => {
    const [low, high] = countBounds(group, above);
    const [lowBelow, highBelow] = countBounds(group, below);
    return {
      key: group.key,
      total: group.total,
      share: [(low / group.total) * 100, (high / group.total) * 100],
      known: (published(group, above) / group.total) * 100,
      below: [(lowBelow / group.total) * 100, (highBelow / group.total) * 100],
      belowKnown: (published(group, below) / group.total) * 100
    };
  });
}

// Le età disegnate partono dai 15 anni: letti accanto agli altri, i contribuenti bambini fermavano tutti
// i lettori (lettura alla cieca del 22 dicembre 2026). I dettagli dicono quanti sono e le tabelle li tengono.
const CHILDREN = "0 - 14";

export function drawnAgeShares(data: IncomeSnapshot): readonly AgeShare[] | null {
  const rows = ageShares(data)?.filter(row => row.key !== CHILDREN) ?? [];
  return rows.length ? rows : null;
}

// L'età in cui più contribuenti stanno nella prima fascia (a pari quota, la prima): la cifra della terza
// domanda. La quota più bassa andava letta al contrario (meno redditi bassi, quindi redditi più alti).
function highestShare(rows: readonly AgeShare[]): AgeShare {
  return rows.reduce((best, row) => (row.belowKnown > best.belowKnown ? row : best));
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

// Il nome di una fascia d'età della fonte: «25–44 anni».
export function ageName(t: Translate, key: string): string {
  if (key === "oltre 64") return t`65 anni e oltre`;
  const [from = key, to = key] = key.split(" - ");
  return t`${from}–${to} anni`;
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

// Lo stesso nome dopo la cifra del gruppo, senza maiuscola e a parole: «47,1 fino a 20.000 €», «34,1 fra
// 20.000 e 35.000 €». Con il trattino due cifre di seguito («34,1 20.000–35.000 €») non si leggevano.
function rangeInline(t: Translate, words: IncomeWords, range: IncomeRange): string {
  if (range.lower === null) return t`fino a ${words.money(must(range.upper, "limite della prima fascia"))}`;
  if (range.upper === null) return t`oltre ${words.money(range.lower)}`;
  return t`fra ${words.integer.format(range.lower)} e ${words.money(range.upper)}`;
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
// I conteggi pubblicati di una fascia su 100 contribuenti del totale ufficiale: le figure del gruppo nel
// disegno, arrotondate all'unità. Il residuo delle celle nascoste non si assegna a nessun gruppo.
function knownShare(figures: DistributionFigures, row: DistributionRow): number {
  return (row.known / figures.total) * 100;
}

function distributionTexts(t: Translate, words: IncomeWords, figures: DistributionFigures): Record<string, string> {
  const first = must(figures.rows[ANSWER_RANGE], "prima fascia");
  const texts: Record<string, string> = {
    "inc-phone-value": t`${perHundred(t, words, first.share)} su 100`,
    "inc-phone-context": t`È la quota di contribuenti che nel ${figures.taxYear} hanno dichiarato un reddito annuo ${rangeInline(t, words, first.range)}.`,
    "inc-total-note": t`I contribuenti sono ${words.integer.format(figures.total)}. Le dichiarazioni sono quelle presentate nel ${figures.declarationYear}.`,
    "inc-unallocated-note": t`${words.integer.format(figures.unallocated)} contribuenti sono compresi nel totale, ma non possiamo distribuirli con precisione fra le fasce. È la differenza calcolata dal portale fra il totale ufficiale e i conteggi pubblicati, non una sesta fascia di reddito.`
  };
  // Ogni gruppo: quanti su 100, con un decimale come la risposta, e la fascia a parole.
  figures.rows.forEach((row, index) => {
    const n = String(index + 1);
    texts[`inc-band-${n}-name`] = rangeInline(t, words, row.range);
    texts[`inc-band-${n}-value`] = perHundred(t, words, row.share);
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
    "inc-age-label": t`${ageName(t, best.key)}, nel ${data.taxYear}`,
    "inc-age-value": t`${unitsPerHundred(t, words, best.below)} su 100`,
    // «Più che nelle età successive» vale solo se l'età della risposta è la prima disegnata.
    "inc-age-note":
      best === shares[0]
        ? t`contribuenti hanno dichiarato fino a ${threshold}, più che nelle età successive.`
        : t`contribuenti hanno dichiarato fino a ${threshold}: è la quota più alta.`,
    "inc-age-means": meanSentence
  };
  const children = data.groups.find(group => group.key === CHILDREN);
  if (children !== undefined)
    texts["inc-age-children"] =
      t`Il disegno parte dai 15 anni. I contribuenti fra 0 e 14 anni sono ${words.integer.format(children.total)}, lo ${words.one.format((children.total / data.total) * 100)}% del totale: i loro conteggi sono nelle tabelle.`;
  shares.forEach((row, index) => {
    const n = String(index + 1);
    texts[`inc-age-${n}-name`] = ageName(t, row.key);
    texts[`inc-age-${n}-value`] = t`${unitsPerHundred(t, words, row.below)} su 100`;
  });
  return texts;
}

// Tutte le scritte della pagina, per nome di data-lead: le scrive nell'HTML scripts/build-leads.ts e le
// riscrive il browser all'arrivo dei dati (src/site/income-page.ts), con la stessa funzione.
export function incomeTexts(t: Translate, locale: string, data: IncomeSnapshot): Readonly<Record<string, string>> | null {
  const words = incomeWords(t, locale);
  const figures = distributionFigures(data);
  const rows = ageRows(data);
  const shares = drawnAgeShares(data);
  if (figures === null || rows === null || shares === null) return null;
  return {
    "inc-lead": leadSentence(t, words, figures),
    ...distributionTexts(t, words, figures),
    ...ageTexts(t, words, data, rows, shares)
  };
}

// --- Le larghezze e le classi ----------------------------------------------------------------------
// Domanda 1: 100 contribuenti in una griglia sola (people-rows.ts), le cinque fasce da sinistra in ordine
// di reddito e, se le celle nascoste sommano almeno mezza figura, un sesto gruppo di figure vuote che non
// si assegna a nessuna fascia. Le figure di ogni fascia sono i suoi conteggi pubblicati su 100 del totale
// ufficiale, con i resti più grandi: sempre 100 in tutto.
export function incomeFigures(figures: DistributionFigures): readonly number[] | null {
  return apportion([...figures.rows.map(row => knownShare(figures, row)), (figures.unallocated / figures.total) * 100]);
}

// Domanda 3: per ogni età la parte fino alla soglia (da sinistra, in primario come la prima fascia della
// domanda 1) e la parte oltre (da destra, in grigio), sui soli conteggi pubblicati arrotondati all'unità:
// dove il MEF nasconde delle celle fra le due resta un tratto vuoto.
export function incomeWidths(data: IncomeSnapshot): Readonly<Record<string, string>> | null {
  const shares = drawnAgeShares(data);
  const figures = distributionFigures(data);
  const counts = figures === null ? null : incomeFigures(figures);
  const grid = counts === null ? null : gridWidths("inc-grid", counts);
  if (shares === null || grid === null) return null;
  const widths: Record<string, string> = { ...grid };
  for (const [index, row] of shares.entries()) {
    const fill = scaleBarWidth(Math.round(row.belowKnown), 100);
    const rest = scaleBarWidth(Math.round(row.known), 100);
    if (fill === null || rest === null) return null;
    widths[`inc-age-${String(index + 1)}-fill`] = fill;
    widths[`inc-age-${String(index + 1)}-rest`] = rest;
  }
  return widths;
}

// L'età della risposta prende il segno della risposta.
export function incomeClasses(data: IncomeSnapshot): Readonly<Record<string, string>> | null {
  const shares = drawnAgeShares(data);
  if (shares === null) return null;
  const best = highestShare(shares);
  const classes: Record<string, string> = {};
  shares.forEach((row, index) => {
    classes[`inc-age-${String(index + 1)}-block`] = row === best ? "split-bar is-answer" : "split-bar";
  });
  return classes;
}

// --- Le tabelle dei dettagli ----------------------------------------------------------------------
export type IncomeTable = CardTable;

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
  // I due limiti della classe da disegnare come intervallo (il primo escluso, il secondo incluso), solo
  // per le classi positive con tutti e due i limiti.
  readonly limits: readonly [string, string] | null;
  // Dove sta la classe fra 100 contribuenti (class-position.ts), con la fascia della prima domanda.
  readonly position: ClassPosition | null;
  readonly band: string;
  readonly official: string;
  readonly description: string;
}

// I soli conteggi pubblicati di un insieme di classi, tutte le età insieme.
function publishedCount(data: IncomeSnapshot, indices: readonly number[]): number {
  return data.groups.reduce((sum, group) => sum + indices.reduce((part, index) => part + (group.counts[index] ?? 0), 0), 0);
}

export function placementText(t: Translate, locale: string, data: IncomeSnapshot, value: number): PlacementText {
  const words = incomeWords(t, locale);
  const place = placeIncome(data, value);
  const count =
    place.count[0] === place.count[1]
      ? t`Nel ${data.taxYear} in questa classe: ${words.integer.format(place.count[0])} contribuenti, di tutte le età.`
      : t`Nel ${data.taxYear} in questa classe: fra ${words.integer.format(place.count[0])} e ${words.integer.format(place.count[1])} contribuenti, di tutte le età.`;
  const { lower, upper } = place.band;
  const bands = rangeClasses(data.bands);
  const members = bands?.find(group => group.includes(place.classIndex)) ?? null;
  const range = members === null ? null : (INCOME_RANGES[must(bands, "fasce").indexOf(members)] ?? null);
  const position =
    members === null
      ? null
      : classPosition(data.bands.length, place.classIndex, members, data.total, {
          bounds: indices => nationalBounds(data, indices),
          known: indices => publishedCount(data, indices)
        });
  const names =
    range === null ? { band: "", official: "", description: "" } : placeLabels(t, value => words.integer.format(value), words.money, range, place.band.label);
  const limits: readonly [string, string] | null =
    lower !== null && upper !== null && lower >= 0 && upper > lower ? [t`${words.money(lower)} escluso`, t`${words.money(upper)} incluso`] : null;
  const classes = t`È una delle ${data.bands.length} classi, cioè gruppi di importo, in cui il fisco conta i redditi.`;
  return {
    title: t`${words.amount(place.value)}: classe «${place.band.label}»`,
    lines: [
      // I limiti disegnati come intervallo non si ripetono in una frase.
      limits === null ? `${classLimits(t, words.money, place.band)} ${classes}` : classes,
      count,
      place.mean === null
        ? t`Quanto hanno dichiarato in media non si può calcolare: il MEF non pubblica tutti gli importi della classe.`
        : t`In media hanno dichiarato ${words.money(place.mean)}.`
    ],
    limits,
    position,
    ...names
  };
}
