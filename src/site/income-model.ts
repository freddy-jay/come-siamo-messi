// /redditi sul modello A2 (CLAUDE.md, «Il modello A2»): «Come si distribuiscono i redditi dichiarati?»
// risposto con cinque fasce disgiunte del reddito complessivo, poi due domande che si seguono
// (consegna in docs/design/developer-handoff, «Redditi»): come cambia il reddito dichiarato con l'età
// (le classi MEF che possono contenere P10, primo quartile, mediana, terzo quartile e P90, e la media
// solo dove gli importi sono completi) e in quale classe ufficiale rientra un reddito scritto dal
// lettore. Frasi, cifre, larghezze e classi delle barre escono da qui: le scrive nell'HTML
// scripts/build-leads.ts, le riscrive il browser all'arrivo dei dati (src/site/income-page.ts) e
// test/income.test.ts controlla che dicano quello che dice lo snapshot. Foglia senza DOM.
//
// Una fonte sola, income.json: le statistiche sulle dichiarazioni dei redditi del MEF, Dipartimento
// delle Finanze, anno d'imposta 2024 (dichiarazioni 2025). Sono contribuenti, non tutti i residenti; il
// reddito complessivo comprende la cedolare secca ed esclude il quadro LM (regimi forfetario e di
// vantaggio). La fonte pubblica 34 classi di reddito per cinque fasce d'età, e nasconde alcune celle
// con pochi contribuenti: una cella nascosta non è uno zero, e il suo conteggio resta un intervallo.
// Sono calcoli del portale, e la pagina lo dice dove li mostra: le cinque fasce e le loro quote, le
// classi dei quantili, le medie (ammontare ufficiale diviso per i contribuenti).

import { barWidths, roundedLimit, widthStyle } from "./answer-bars.ts";
import { must, PortalError } from "./errors.ts";
import { countBounds, nationalBounds, type CountBounds, type IncomeCounts } from "./income-counts.ts";
import { numberFormat, type NumberFormat } from "./text.ts";
import type { IncomeBand, IncomeGroup, IncomeSnapshot, Translate } from "./types.ts";

// --- Conteggi con le celle nascoste -----------------------------------------------------------------
// countBounds e nationalBounds stanno in income-counts.ts, la foglia che legge anche /in-un-grafico.

// Di una classe di reddito servono solo i due estremi, non l'etichetta ufficiale: così i test possono
// costruire classi finte senza inventare i nomi della fonte.
export interface IncomeBandBounds {
  readonly lower: number | null;
  readonly upper: number | null;
}

// --- La classe di un importo ------------------------------------------------------------------------
// I limiti delle classi MEF: nelle classi positive («da 29.000 a 35.000») il limite inferiore è escluso
// e quello superiore incluso, come nei nomi della fonte; «zero» è solo lo zero; «da -1.000 a 0» va da
// −1.000 incluso a zero escluso; «minore di -1.000» sta sotto −1.000; «oltre 300.000» non ha un limite
// superiore. Un importo che non è un numero finito si ferma qui invece di finire in una classe sbagliata.
export function locateIncome(bands: readonly IncomeBandBounds[], amount: unknown): number {
  if (typeof amount !== "number" || !Number.isFinite(amount)) throw new PortalError("Reddito non valido");
  const income = amount;
  const index = bands.findIndex(band => {
    if (band.lower === 0 && band.upper === 0) return income === 0;
    // La prima classe non ha un limite sotto: il confronto usa quello sopra, che nella fonte c'è
    // sempre (una classe senza nessuno dei due limiti non esiste).
    if (band.lower === null) return income < must(band.upper, "limite superiore della prima classe di reddito");
    if (band.upper === null) return income > band.lower;
    if (band.upper === 0) return income >= band.lower && income < 0;
    return income > band.lower && income <= band.upper;
  });
  if (index < 0) throw new PortalError("Classe di reddito non disponibile");
  return index;
}

// --- Le cinque fasce della prima domanda ------------------------------------------------------------
// Fino a 20.000; oltre 20.000 fino a 35.000; oltre 35.000 fino a 50.000; oltre 50.000 fino a 100.000;
// oltre 100.000 euro. Ogni classe MEF sta in una fascia sola, quindi le quote sommano 100 e le fasce non
// si sovrappongono. Le soglie sono limiti di classi MEF: nessuna classe viene tagliata.
export interface IncomeRange {
  readonly lower: number | null;
  readonly upper: number | null;
}

export const INCOME_RANGES: readonly IncomeRange[] = [
  { lower: null, upper: 20_000 },
  { lower: 20_000, upper: 35_000 },
  { lower: 35_000, upper: 50_000 },
  { lower: 50_000, upper: 100_000 },
  { lower: 100_000, upper: null }
];

// La soglia della risposta: la prima fascia.
const ANSWER_RANGE = 0;

function classInRange(band: IncomeBandBounds, range: IncomeRange): boolean {
  const lowerOk = range.lower === null || (band.lower !== null && band.lower >= range.lower);
  const upperOk = range.upper === null || (band.upper !== null && band.upper <= range.upper);
  return lowerOk && upperOk;
}

// Le classi di ogni fascia, o null se una classe non sta in esattamente una fascia (una soglia che
// taglierebbe una classe a metà): allora la pagina non scrive le quote invece di contarla due volte.
export function rangeClasses(bands: readonly IncomeBandBounds[]): readonly (readonly number[])[] | null {
  const groups = INCOME_RANGES.map(range => bands.flatMap((band, index) => (classInRange(band, range) ? [index] : [])));
  const seen = groups.flat();
  if (seen.length !== bands.length || new Set(seen).size !== bands.length || groups.some(group => group.length === 0)) return null;
  return groups;
}

// La fascia di un importo, con la stessa regola delle classi: limite inferiore escluso, superiore incluso.
export function rangeOf(value: number): number {
  const index = INCOME_RANGES.findIndex(range => (range.lower === null || value > range.lower) && (range.upper === null || value <= range.upper));
  if (index < 0) throw new PortalError("Fascia di reddito non disponibile");
  return index;
}

export interface DistributionRow {
  readonly range: IncomeRange;
  readonly classes: readonly number[];
  readonly count: CountBounds;
  // Le quote sul totale dei contribuenti, in percentuale, ai due estremi del conteggio.
  readonly share: readonly [number, number];
}

export interface DistributionFigures {
  readonly taxYear: number;
  readonly declarationYear: number;
  readonly total: number;
  readonly rows: readonly DistributionRow[];
}

export function distributionFigures(data: IncomeSnapshot): DistributionFigures | null {
  const classes = rangeClasses(data.bands);
  if (classes === null || data.total <= 0) return null;
  return {
    taxYear: data.taxYear,
    declarationYear: data.declarationYear,
    total: data.total,
    rows: INCOME_RANGES.map((range, index) => {
      const members = must(classes[index], "classi della fascia");
      const count = nationalBounds(data, members);
      return { range, classes: members, count, share: [(count[0] / data.total) * 100, (count[1] / data.total) * 100] };
    })
  };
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

// L'età con la classe della mediana più alta (a pari classe, la prima): la cifra della seconda domanda.
function highestMedian(rows: readonly AgeRow[]): AgeRow {
  return rows.reduce((best, row) =>
    row.spans.median.last > best.spans.median.last || (row.spans.median.last === best.spans.median.last && row.spans.median.first > best.spans.median.first)
      ? row
      : best
  );
}

// --- La ricerca della classe ------------------------------------------------------------------------
// Quello che il lettore scrive: niente, un testo che non è un importo, o un importo (anche zero o
// negativo). Le cifre si leggono con i separatori della lingua della pagina: in italiano «20.000» sono
// ventimila e la virgola separa i decimali, in inglese il contrario. Il meno può essere il trattino o il
// meno vero (U+2212); «€» e gli spazi si ignorano.
export type IncomeInput = { readonly kind: "empty" } | { readonly kind: "invalid" } | { readonly kind: "value"; readonly value: number };

export function parseIncomeInput(text: string, locale: string): IncomeInput {
  const clean = text.replace(/[\s\u00a0\u202f€]/g, "").replace(/[−–]/g, "-");
  if (clean === "") return { kind: "empty" };
  const english = locale.toLowerCase().startsWith("en");
  const group = english ? "," : ".";
  const decimal = english ? "." : ",";
  const escape = (symbol: string): string => `\\${symbol}`;
  const pattern = new RegExp(`^(-?)(\\d{1,3}(?:${escape(group)}\\d{3})+|\\d+)(?:${escape(decimal)}(\\d+))?$`);
  const match = pattern.exec(clean);
  if (match === null) return { kind: "invalid" };
  const [, sign = "", whole = "", fraction] = match;
  const value = Number(`${sign}${whole.replaceAll(group, "")}${fraction === undefined ? "" : `.${fraction}`}`);
  return Number.isFinite(value) ? { kind: "value", value: Object.is(value, -0) ? 0 : value } : { kind: "invalid" };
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

function countText(t: Translate, words: IncomeWords, [low, high]: CountBounds): string {
  return low === high ? words.integer.format(low) : t`fra ${words.integer.format(low)} e ${words.integer.format(high)}`;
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

// Le stesse classi come cifra nuda, per le righe del grafico: l'unità («euro l’anno») la dice il titolo,
// come negli assi dei grafici del sito.
function spanFigure(t: Translate, words: IncomeWords, span: ClassSpan): string {
  const { lower, upper } = span;
  if (lower === null && upper === null) return t`qualsiasi importo`;
  if (lower === null) return t`meno di ${words.integer.format(must(upper, "limite superiore"))}`;
  if (upper === null) return t`oltre ${words.integer.format(lower)}`;
  if (lower === upper) return words.integer.format(lower);
  if (lower < 0) return t`da ${words.integer.format(lower)} a ${words.integer.format(upper)}`;
  return t`${words.integer.format(lower)}–${words.integer.format(upper)}`;
}

function joinList(items: readonly string[]): string {
  return items.join("; ");
}

// --- Le scritte della pagina ----------------------------------------------------------------------
function distributionTexts(t: Translate, words: IncomeWords, data: IncomeSnapshot, figures: DistributionFigures): Record<string, string> {
  const answer = must(figures.rows[ANSWER_RANGE], "prima fascia");
  const threshold = words.money(must(answer.range.upper, "soglia della prima fascia"));
  const [low, high] = answer.share;
  const half = high < 50 ? t`meno della metà` : low > 50 ? t`più della metà` : null;
  const texts: Record<string, string> = {
    "inc-share-label": t`Contribuenti con un reddito complessivo fino a ${threshold}, anno d’imposta ${figures.taxYear}`,
    "inc-share-value": shareText(t, words, answer.share),
    "inc-share-note":
      half === null
        ? t`Su ${words.integer.format(figures.total)} contribuenti. Le dichiarazioni sono state presentate nel ${figures.declarationYear}.`
        : t`Su ${words.integer.format(figures.total)} contribuenti: ${half}. Le dichiarazioni sono state presentate nel ${figures.declarationYear}.`,
    "inc-bands-title": t`Contribuenti per fascia di reddito complessivo, ${figures.taxYear}, in % del totale`,
    "inc-bands-scale-high": `${words.integer.format(bandsLimit(figures))}%`
  };
  figures.rows.forEach((row, index) => {
    const n = String(index + 1);
    const first = must(data.bands[must(row.classes[0], "prima classe della fascia")], "classe MEF");
    const last = must(data.bands[must(row.classes.at(-1), "ultima classe della fascia")], "classe MEF");
    texts[`inc-band-${n}-name`] = rangeName(t, words, row.range);
    texts[`inc-band-${n}-value`] = shareText(t, words, row.share);
    texts[`inc-band-${n}-official`] =
      row.count[0] === row.count[1]
        ? t`Classi MEF comprese: da «${first.label}» a «${last.label}» (${row.classes.length} classi). Contribuenti: ${countText(t, words, row.count)}.`
        : t`Classi MEF comprese: da «${first.label}» a «${last.label}» (${row.classes.length} classi). Contribuenti: ${countText(t, words, row.count)}, perché il MEF non pubblica alcune celle con pochi contribuenti.`;
  });
  return texts;
}

function leadSentence(t: Translate, words: IncomeWords, figures: DistributionFigures): string {
  const answer = must(figures.rows[ANSWER_RANGE], "prima fascia");
  const threshold = t`${words.integer.format(must(answer.range.upper, "soglia della prima fascia"))}\u00a0euro`;
  const low = words.one.format(answer.share[0]);
  const high = words.one.format(answer.share[1]);
  return low === high
    ? t`Nel ${figures.taxYear} circa ${low} contribuenti su 100 hanno dichiarato fino a ${threshold} di reddito complessivo. Le dichiarazioni sono quelle presentate nel ${figures.declarationYear}.`
    : t`Nel ${figures.taxYear} fra ${low} e ${high} contribuenti su 100 hanno dichiarato fino a ${threshold} di reddito complessivo. Le dichiarazioni sono quelle presentate nel ${figures.declarationYear}.`;
}

function ageTexts(t: Translate, words: IncomeWords, data: IncomeSnapshot, rows: readonly AgeRow[]): Record<string, string> {
  const best = highestMedian(rows);
  const means = rows.flatMap(row => (row.mean === null ? [] : [t`${ageName(t, row.key)}, ${words.money(row.mean)}`]));
  // La nota dice dove la media c'è e dove no: le classi delle altre età stanno già nel grafico.
  const meanSentence =
    means.length === rows.length
      ? t`Media: ${joinList(means)}.`
      : means.length
        ? t`La media si può calcolare solo dove il MEF pubblica tutti gli importi: ${joinList(means)}.`
        : t`La media non si può calcolare per nessuna età: il MEF non pubblica tutti gli importi.`;
  const limit = agesLimit(rows);
  const texts: Record<string, string> = {
    "inc-age-label": t`Classe della mediana ${agePhrase(t, best.key)}, anno d’imposta ${data.taxYear}`,
    "inc-age-value": spanText(t, words, best.spans.median),
    "inc-age-note": meanSentence,
    "inc-ages-title": t`Classi del reddito complessivo per età, ${data.taxYear}, euro l’anno`,
    "inc-age-scale-mid": words.integer.format(limit / 2),
    "inc-age-scale-high": words.money(limit)
  };
  rows.forEach((row, index) => {
    const n = String(index + 1);
    texts[`inc-age-${n}-name`] = ageName(t, row.key);
    texts[`inc-age-${n}-value`] = t`mediana ${spanFigure(t, words, row.spans.median)}`;
    texts[`inc-age-${n}-mean`] =
      row.mean === null
        ? t`Media non disponibile: il MEF non pubblica tutti gli importi di questa età.`
        : t`Media ${words.money(row.mean)} (calcolo del portale).`;
  });
  return texts;
}

function searchTexts(t: Translate, data: IncomeSnapshot): Record<string, string> {
  const first = must(data.bands[0], "prima classe MEF");
  const last = must(data.bands.at(-1), "ultima classe MEF");
  return {
    "inc-search-label": t`Le classi ufficiali del reddito complessivo, anno d’imposta ${data.taxYear}`,
    "inc-search-value": t`${data.bands.length} classi`,
    "inc-search-note": t`Da «${first.label}» a «${last.label}» euro, di ampiezze diverse; l’ultima non ha un limite superiore.`
  };
}

// Tutte le scritte della pagina, per nome di data-lead: le scrive nell'HTML scripts/build-leads.ts e le
// riscrive il browser all'arrivo dei dati (src/site/income-page.ts), con la stessa funzione.
export function incomeTexts(t: Translate, locale: string, data: IncomeSnapshot): Readonly<Record<string, string>> | null {
  const words = incomeWords(t, locale);
  const figures = distributionFigures(data);
  const rows = ageRows(data);
  if (figures === null || rows === null) return null;
  return {
    "inc-lead": leadSentence(t, words, figures),
    ...distributionTexts(t, words, data, figures),
    ...ageTexts(t, words, data, rows),
    ...searchTexts(t, data)
  };
}

// --- Le larghezze e le classi ---------------------------------------------------------------------
function bandsLimit(figures: DistributionFigures): number {
  return roundedLimit(figures.rows.map(row => row.share[1]));
}

// La scala delle età, da zero: contiene il limite superiore di ogni P90 e ogni media. Una classe aperta in
// alto non ha limite: conta il suo limite inferiore, e la sua linea arriva in fondo alla scala.
function agesLimit(rows: readonly AgeRow[]): number {
  return roundedLimit(rows.flatMap(row => [row.spans.p90.upper ?? row.spans.p90.lower ?? 0, row.mean ?? 0]));
}

// La posizione di un importo sulla scala delle età, in percentuale: sotto zero si ferma a zero (le classi
// negative non entrano negli intervalli di queste età), una classe aperta arriva in fondo.
function at(value: number | null, limit: number, open: "start" | "end"): number {
  if (value === null) return open === "start" ? 0 : 100;
  return Math.round(Math.min(100, Math.max(0, (value / limit) * 100)) * 10) / 10;
}

// Un tratto dell'intervallo come due larghezze affiancate: il vuoto da zero all'inizio del tratto e il
// tratto. Così l'HTML lo scrive con le sole larghezze (data-lead-width), senza posizioni.
function segment(from: number, to: number): readonly [string, string] {
  return [widthStyle(from), widthStyle(Math.round(Math.max(0, to - from) * 10) / 10)];
}

export function incomeWidths(data: IncomeSnapshot): Readonly<Record<string, string>> | null {
  const figures = distributionFigures(data);
  const rows = ageRows(data);
  if (figures === null || rows === null) return null;
  const widths: Record<string, string> = {};
  barWidths(
    figures.rows.map(row => row.share[0]),
    bandsLimit(figures)
  ).forEach((width, index) => {
    widths[`inc-band-${String(index + 1)}`] = widthStyle(width);
  });
  const limit = agesLimit(rows);
  rows.forEach((row, index) => {
    const n = String(index + 1);
    const { p10, q1, median, q3, p90 } = row.spans;
    const parts: readonly (readonly [string, ClassSpan, ClassSpan])[] = [
      ["whisker", p10, p90],
      ["box", q1, q3],
      ["median", median, median]
    ];
    for (const [name, from, to] of parts) {
      const [gap, width] = segment(at(from.lower, limit, "start"), at(to.upper, limit, "end"));
      widths[`inc-age-${n}-${name}-gap`] = gap;
      widths[`inc-age-${n}-${name}`] = width;
    }
    widths[`inc-age-${n}-mean-gap`] = widthStyle(row.mean === null ? 0 : at(row.mean, limit, "start"));
  });
  return widths;
}

// Il segno della media, per nome di data-lead-class: nascosto dove la media non si può calcolare.
export function incomeClasses(data: IncomeSnapshot): Readonly<Record<string, string>> | null {
  const rows = ageRows(data);
  if (rows === null) return null;
  const classes: Record<string, string> = {};
  rows.forEach((row, index) => {
    classes[`inc-age-${String(index + 1)}-mean`] = row.mean === null ? "interval-layer interval-mean is-missing" : "interval-layer interval-mean";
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
      caption: t`Contribuenti per fascia di reddito complessivo, anno d’imposta ${data.taxYear} (MEF). Fasce e quote: calcolo del portale; un intervallo dove il MEF non pubblica alcune celle.`,
      head: [t`Fascia`, t`Classi MEF`, t`Contribuenti`, t`Quota`],
      rows: [
        ...figures.rows.map(row => [
          rangeName(t, words, row.range),
          String(row.classes.length),
          countCell(t, words, row.count),
          shareText(t, words, row.share)
        ]),
        [t`Totale`, String(data.bands.length), words.integer.format(data.total), "100%"]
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

function classLimits(t: Translate, words: IncomeWords, band: IncomeBand): string {
  const { lower, upper } = band;
  if (lower === 0 && upper === 0) return t`Comprende solo i redditi pari a zero.`;
  if (lower === null) return t`Comprende i redditi sotto ${words.money(must(upper, "limite superiore della prima classe"))}.`;
  if (upper === null) return t`Comprende i redditi oltre ${words.money(lower)}: la classe non ha un limite superiore.`;
  if (upper === 0) return t`Comprende i redditi da ${words.money(lower)} incluso fino a zero escluso.`;
  return t`Comprende i redditi oltre ${words.money(lower)} e fino a ${words.money(upper)} incluso.`;
}

export function placementText(t: Translate, locale: string, data: IncomeSnapshot, value: number): PlacementText {
  const words = incomeWords(t, locale);
  const place = placeIncome(data, value);
  const range = must(INCOME_RANGES[place.range], "fascia dell'importo");
  const count =
    place.count[0] === place.count[1]
      ? t`Nell’anno d’imposta ${data.taxYear} questa classe conta ${words.integer.format(place.count[0])} contribuenti, di tutte le età.`
      : t`Nell’anno d’imposta ${data.taxYear} questa classe conta fra ${words.integer.format(place.count[0])} e ${words.integer.format(place.count[1])} contribuenti, di tutte le età: il MEF non pubblica alcune celle con pochi contribuenti.`;
  return {
    title: t`${words.amount(place.value)}: classe MEF «${place.band.label}»`,
    lines: [
      classLimits(t, words, place.band),
      t`Nella prima domanda sta nella fascia «${rangeName(t, words, range)}».`,
      count,
      place.mean === null
        ? t`Il reddito medio della classe non si può calcolare: il MEF non pubblica tutti i suoi importi.`
        : t`Reddito medio della classe: ${words.money(place.mean)} (ammontare MEF diviso per i contribuenti, calcolo del portale).`
    ]
  };
}
