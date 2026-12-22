// /disuguaglianza sul modello A2 (CLAUDE.md, «Il modello A2»), nella direzione di «Il dato parla da sé»:
// «Quanto distano i redditi alti da quelli bassi?» risposto con il rapporto S80/S20 dell'Italia e
// dell'UE-27 nella stessa indagine, detto come euro al 20% più ricco per ogni euro al 20% più povero e
// disegnato come quadrati che si contano; poi quattro domande, ognuna con la sua forma: gli altri paesi
// dell'UE (la classifica con i nomi), se in Italia la distanza si sta riducendo (una linea, Italia e UE),
// come si dividono 100 euro di reddito fra i cinque quinti (pile di monete) e quante persone sono a rischio di povertà (100 quadratini). Frasi, cifre,
// larghezze, altezze e classi escono da qui: le scrive nell'HTML scripts/build-leads.ts, le riscrive il
// browser all'arrivo dei dati (src/site/inequality-page.ts) e test/inequality.test.ts controlla che
// dicano quello che dice lo snapshot. Foglia senza DOM.
//
// Una fonte sola, inequality.json: Eurostat, indagine EU-SILC (per l'Italia la conduce ISTAT). L'anno
// di ogni serie è quello dell'indagine; i redditi misurati sono quelli dell'anno prima. Le schede dicono
// l'anno dei redditi («nel 2024»); i dettagli e le tabelle dicono anche quello dell'indagine.
// S80/S20 (ilc_di11) è il rapporto fra il reddito complessivo del 20% delle persone con i redditi più
// alti e quello del 20% con i redditi più bassi: non sono i redditi di chi sta all'80° o al 20°
// percentile. Le quote dei quinti (ilc_di01) sono pubblicate a un decimale e sommano 100. La media di
// un quinto, che resta solo nella tabella dei dettagli, è una stima del portale, in euro correnti:
//   media stimata = reddito medio nazionale (ilc_di03) × quota del quinto / 100 × 5.
// La soglia di povertà (ilc_li01) è annua e cambia con la famiglia: la scheda dice quella di una
// persona sola, i dettagli anche quella di due adulti con due figli sotto i 14 anni. Posizioni, medie
// stimate e quadratini arrotondati sono calcoli del portale, e la pagina lo dice nei dettagli.

import { countryName as regionName } from "./country-name.ts";
import type { CardTable } from "./card-table.ts";
import { barWidths, widthStyle } from "./answer-bars.ts";
import { pileHeight } from "./coin-piles.ts";
import { comeVaWords } from "./come-va-model.ts";
import { COUNTRIES } from "./europe-model.ts";
import { rankBarClass, rankBarWidths, rankBars } from "./rank-bars.ts";
import { numberFormat, type NumberFormat } from "./text.ts";
import type { InequalityPoint, InequalityQuintile, InequalitySnapshot, Translate } from "./types.ts";
import { unitRowWidths } from "./unit-grid.ts";

export const ITALY = "IT";
export const EU = "EU27_2020";
export const QUINTILES: readonly InequalityQuintile[] = ["QU1", "QU2", "QU3", "QU4", "QU5"];

// Le pile della terza domanda, da sinistra: dal quinto più povero al più ricco, nello stesso verso dei
// quadrati della prima domanda (prima il 20% più povero, poi il più ricco).
export const TILE_ORDER: readonly InequalityQuintile[] = ["QU1", "QU2", "QU3", "QU4", "QU5"];

// Quanti quadrati entrano in una fila della prima domanda (.ratio-track in public/styles.css, che
// divide la fila per lo stesso numero): un quadrato è un euro. Oltre, la pagina non taglia in silenzio:
// inequalityWidths non restituisce niente.
export const RATIO_SQUARES = 7;

// L'anno di una serie, o null se Eurostat quell'anno non lo pubblica (mai uno zero).
export function pointAt(points: readonly InequalityPoint[], year: number): InequalityPoint | null {
  return points.find(point => point.year === year) ?? null;
}

function valueAt(points: readonly InequalityPoint[], year: number): number | null {
  return pointAt(points, year)?.value ?? null;
}

// Gli anni coperti da almeno una delle serie, dal primo all'ultimo, senza buchi.
export function yearSpan(series: readonly (readonly InequalityPoint[])[]): readonly number[] {
  const years = series.flatMap(points => points.map(point => point.year));
  if (!years.length) return [];
  const first = Math.min(...years);
  const last = Math.max(...years);
  return Array.from({ length: last - first + 1 }, (_, index) => first + index);
}

// L'ultimo anno in cui tutte le serie hanno un valore; null se nessuno.
export function lastCommonYear(series: readonly (readonly InequalityPoint[])[]): number | null {
  const years = yearSpan(series);
  for (let index = years.length - 1; index >= 0; index -= 1) {
    const year = years[index];
    if (year !== undefined && series.every(points => valueAt(points, year) !== null)) return year;
  }
  return null;
}

// Una media stimata, arrotondata all'euro: media nazionale × quota / 100 × 5 (calcolo del portale).
export function quintileMean(mean: number, share: number): number {
  return Math.round(((mean * share) / 100) * 5);
}

// --- Domande 1 e 2: il rapporto S80/S20, Italia, UE-27 e i 27 paesi --------------------------------
export interface RatioRow {
  readonly geo: string;
  readonly value: number;
  readonly flag: string;
  // La posizione dal rapporto più alto: a parità di valore (a due decimali, come Eurostat lo pubblica)
  // la stessa posizione, a pari merito.
  readonly rank: number;
  readonly tied: boolean;
}

export interface RatioFigures {
  readonly year: number;
  // I 27 paesi dal rapporto più alto; a parità di valore, in ordine di sigla.
  readonly rows: readonly RatioRow[];
  readonly italy: RatioRow;
  readonly eu: { readonly value: number; readonly flag: string };
}

const hundredths = (value: number): number => Math.round(value * 100);

// L'ultimo anno che hanno tutti i 27 paesi e l'UE-27: paesi di anni diversi non si mettono in fila.
export function ratioFigures(data: InequalitySnapshot): RatioFigures | null {
  const year = lastCommonYear([data.ratio.eu27, ...data.ratio.countries.map(item => item.points)]);
  if (year === null) return null;
  const eu = pointAt(data.ratio.eu27, year);
  const valued = COUNTRIES.flatMap(geo => {
    const point = pointAt(data.ratio.countries.find(item => item.geo === geo)?.points ?? [], year);
    return point === null ? [] : [{ geo, value: point.value, flag: point.flag }];
  });
  valued.sort((a, b) => hundredths(b.value) - hundredths(a.value) || a.geo.localeCompare(b.geo));
  const rows = valued.map(row => ({
    ...row,
    rank: 1 + valued.filter(other => hundredths(other.value) > hundredths(row.value)).length,
    tied: valued.some(other => other.geo !== row.geo && hundredths(other.value) === hundredths(row.value))
  }));
  const italy = rows.find(row => row.geo === ITALY);
  if (italy === undefined || eu === null) return null;
  return { year, rows, italy, eu: { value: eu.value, flag: eu.flag } };
}

// --- Domanda 3: la serie del rapporto --------------------------------------------------------------
// Una media stimata di un anno d'indagine: resta nella tabella dei dettagli della terza domanda.
export interface Estimate {
  // L'anno d'indagine; i redditi sono dell'anno prima.
  readonly year: number;
  readonly mean: number;
  readonly bottomShare: number;
  readonly topShare: number;
  readonly bottom: number;
  readonly top: number;
}

export function estimateAt(data: InequalitySnapshot, year: number): Estimate | null {
  const mean = valueAt(data.meanIncome, year);
  const bottomShare = valueAt(data.shares.QU1, year);
  const topShare = valueAt(data.shares.QU5, year);
  if (mean === null || bottomShare === null || topShare === null) return null;
  return { year, mean, bottomShare, topShare, bottom: quintileMean(mean, bottomShare), top: quintileMean(mean, topShare) };
}

export interface HistoryFigures {
  // La prima e l'ultima indagine EU-SILC dell'Italia: i due capi della linea. L'anno è quello
  // dell'indagine; i redditi sono dell'anno prima.
  readonly from: { readonly year: number; readonly value: number };
  readonly to: { readonly year: number; readonly value: number };
  // Il valore più alto dell'Italia fra i due capi (il primo in ordine di tempo, a parità).
  readonly peak: { readonly year: number; readonly value: number };
  // L'ultimo valore è il più basso di tutta la serie: solo allora la scheda risponde «Sì».
  readonly lowest: boolean;
}

export function historyFigures(data: InequalitySnapshot): HistoryFigures | null {
  const years = yearSpan([data.ratio.italy]);
  const first = years.find(year => valueAt(data.ratio.italy, year) !== null);
  const last = lastCommonYear([data.ratio.italy]);
  if (first === undefined || last === null || first === last) return null;
  const from = valueAt(data.ratio.italy, first);
  const to = valueAt(data.ratio.italy, last);
  if (from === null || to === null) return null;
  const peak = data.ratio.italy
    .filter(point => point.year >= first && point.year <= last)
    .reduce((best, point) => (point.value > best.value ? { year: point.year, value: point.value } : best), { year: first, value: from });
  const lowest = data.ratio.italy.every(point => point.year === last || point.value > to);
  return { from: { year: first, value: from }, to: { year: last, value: to }, peak, lowest };
}

// --- Domanda 4: le quote dei cinque quinti ---------------------------------------------------------
export interface SharesFigures {
  readonly year: number;
  readonly values: Readonly<Record<InequalityQuintile, number>>;
  readonly sum: number;
}

export function sharesFigures(data: InequalitySnapshot): SharesFigures | null {
  const year = lastCommonYear(QUINTILES.map(code => data.shares[code]));
  if (year === null) return null;
  const at = (code: InequalityQuintile): number => valueAt(data.shares[code], year) ?? 0;
  const values = { QU1: at("QU1"), QU2: at("QU2"), QU3: at("QU3"), QU4: at("QU4"), QU5: at("QU5") };
  return { year, values, sum: Math.round(QUINTILES.reduce((total, code) => total + values[code] * 10, 0)) / 10 };
}

// --- Domanda 5: il rischio di povertà e la soglia --------------------------------------------------
export interface PovertyFigures {
  readonly year: number;
  readonly italy: number;
  readonly eu: number;
  readonly single: number;
  // La soglia di due adulti con due figli sotto i 14 anni, se pubblicata nello stesso anno.
  readonly family: number | null;
}

export function povertyFigures(data: InequalitySnapshot): PovertyFigures | null {
  const year = lastCommonYear([data.poverty.italy, data.poverty.eu27, data.threshold.A1]);
  if (year === null) return null;
  const italy = valueAt(data.poverty.italy, year);
  const eu = valueAt(data.poverty.eu27, year);
  const single = valueAt(data.threshold.A1, year);
  if (italy === null || eu === null || single === null) return null;
  return { year, italy, eu, single, family: valueAt(data.threshold.A2_CH2_LT14, year) };
}

// --- Le parole ------------------------------------------------------------------------------------
// La posizione in classifica: «6ª» (la posizione), «6th». Come in growth-model.ts, che qui non si
// importa: porterebbe con sé tutto il modello di /crescita.
export function ordinal(locale: string, rank: number): string {
  if (locale.startsWith("it")) return `${String(rank)}ª`;
  const tens = rank % 100;
  const suffix = tens >= 11 && tens <= 13 ? "th" : rank % 10 === 1 ? "st" : rank % 10 === 2 ? "nd" : rank % 10 === 3 ? "rd" : "th";
  return `${String(rank)}${suffix}`;
}

// Il nome di un paese nella lingua della pagina (EL è la Grecia per Eurostat, GR per lo standard).
export function countryName(t: Translate, locale: string, geo: string): string {
  if (geo === EU) return t`UE-27`;
  return regionName(locale, geo);
}

export interface InequalityWords {
  readonly one: NumberFormat;
  readonly two: NumberFormat;
  readonly euros: NumberFormat;
  readonly tick: NumberFormat;
  readonly percent: (value: number) => string;
  readonly money: (value: number) => string;
  // Una quota del reddito detta in euro su 100, con il decimale pubblicato: «38,7 €».
  readonly share: (value: number) => string;
  // Il rapporto detto in euro per ogni euro del gruppo più povero, con i due decimali pubblicati: «5,13 €».
  readonly ratio: (value: number) => string;
}

export function inequalityWords(t: Translate, locale: string): InequalityWords {
  const words = comeVaWords(t, locale);
  const euros = numberFormat(locale, { maximumFractionDigits: 0 });
  const two = numberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return {
    one: words.one,
    two,
    euros,
    tick: words.tick,
    percent: words.percent,
    money: value => t`${euros.format(value)}\u00a0€`,
    share: value => t`${words.one.format(value)}\u00a0€`,
    ratio: value => t`${two.format(value)}\u00a0€`
  };
}

// «indagine 2025 (redditi 2024)»: l'anno dell'indagine e quello dei redditi insieme, nelle tabelle.
function surveyYears(t: Translate, year: number): string {
  return t`indagine ${year} (redditi ${year - 1})`;
}

// La frase d'apertura: il rapporto dell'Italia e dell'UE-27 nella stessa indagine, detto in euro per
// ogni euro del gruppo più povero e con l'anno dei redditi.
export function inequalityLeadSentence(t: Translate, locale: string, data: InequalitySnapshot): string | null {
  const ratio = ratioFigures(data);
  if (ratio === null) return null;
  const words = inequalityWords(t, locale);
  return t`Nel ${ratio.year - 1} in Italia, per ogni euro ricevuto dal 20% più povero delle persone, il 20% più ricco ne ha ricevuti ${words.two.format(ratio.italy.value)}. Nell’Unione europea (UE) ${words.two.format(ratio.eu.value)}.`;
}

function ratioTexts(t: Translate, locale: string, words: InequalityWords, ratio: RatioFigures): Record<string, string> {
  const position = ratio.italy.tied
    ? t`L’Italia è ${ordinal(locale, ratio.italy.rank)} a pari merito su ${ratio.rows.length} paesi UE, dal rapporto più alto: posizione calcolata dal portale.`
    : t`L’Italia è ${ordinal(locale, ratio.italy.rank)} su ${ratio.rows.length} paesi UE, dal rapporto più alto: posizione calcolata dal portale.`;
  // La frase d'apertura dice già il rapporto: la scheda non lo ripete sopra i quadrati, che hanno la
  // loro cifra accanto.
  return {
    "ineq-ratio-it-value": words.ratio(ratio.italy.value),
    "ineq-ratio-eu-value": words.ratio(ratio.eu.value),
    "ineq-ratio-rank": `${position} ${t`Prima vuol dire rapporto più alto, non peggiore.`}`
  };
}

// La seconda domanda: il posto dell'Italia dalla distanza più alta («6ª più alta»), il nome e la cifra di ogni paese,
// la scritta dell'UE sulla linea tratteggiata. A pari valore il posto è «a pari merito».
function countriesTexts(t: Translate, locale: string, words: InequalityWords, ratio: RatioFigures): Record<string, string> {
  const count = ratio.rows.length;
  const place = ordinal(locale, ratio.italy.rank);
  return {
    "ineq-rank-label": t`La distanza in Italia, fra i ${count} paesi dell’UE, nel ${ratio.year - 1}`,
    "ineq-rank-value": ratio.italy.tied ? t`${place} più alta, a pari merito` : t`${place} più alta`,
    "ineq-rank-eu-label": t`UE ${words.ratio(ratio.eu.value)}`,
    ...Object.fromEntries(
      ratio.rows.flatMap((row, index) => [
        [`ineq-rank-name-${String(index + 1)}`, countryName(t, locale, row.geo)],
        [`ineq-rank-value-${String(index + 1)}`, words.ratio(row.value)]
      ])
    )
  };
}

// I due capi della linea non dicono che cosa c'è in mezzo: la nota sotto la risposta dice il punto più
// alto, così si vede che la distanza è salita e scesa prima di arrivare all'ultimo valore. Risponde «Sì» solo
// quando l'ultimo valore è il più basso della serie: cinque lettori alla cieca su sette non trovavano la risposta.
function historyTexts(t: Translate, words: InequalityWords, history: HistoryFigures): Record<string, string> {
  const note = history.lowest
    ? t`Sì, con alti e bassi: è il valore più basso dal ${history.from.year - 1}. Il più alto è ${words.ratio(history.peak.value)}, nel ${history.peak.year - 1}.`
    : t`In mezzo è salita e scesa: il valore più alto è ${words.ratio(history.peak.value)}, nel ${history.peak.year - 1}.`;
  return {
    "ineq-history-label": t`In Italia, nel ${history.from.year - 1} e nel ${history.to.year - 1}`,
    "ineq-history-value": t`Da ${words.ratio(history.from.value)} a ${words.ratio(history.to.value)}`,
    "ineq-history-note": note
  };
}

// I nomi delle pile della quarta domanda: sotto ogni pila ci sono venti figure, una per persona, e il nome
// dice quali sono: le due ai capi con il loro numero, le tre in mezzo per il loro posto fra le due. «Sotto la
// metà», «A metà», «Sopra la metà» non erano capiti da nessuno dei sette lettori alla cieca. I nomi di
// Eurostat (i quinti) restano nella tabella dei dettagli (quintileLabels).
export function tileLabels(t: Translate): Readonly<Record<InequalityQuintile, string>> {
  return { QU1: t`Le 20 più povere`, QU2: t`Le 20 medio-basse`, QU3: t`Le 20 in mezzo`, QU4: t`Le 20 medio-alte`, QU5: t`Le 20 più ricche` };
}

function sharesTexts(t: Translate, words: InequalityWords, shares: SharesFigures): Record<string, string> {
  const names = tileLabels(t);
  const texts: Record<string, string> = {
    "ineq-shares-label": t`In Italia nel ${shares.year - 1} alle 20 persone più ricche su 100 vanno`,
    "ineq-shares-value": words.share(shares.values.QU5),
    "ineq-shares-note": t`ogni 100\u00a0euro di reddito.`
  };
  TILE_ORDER.forEach((code, index) => {
    texts[`ineq-share-${String(index + 1)}-name`] = names[code];
    texts[`ineq-share-${String(index + 1)}-value`] = words.share(shares.values[code]);
  });
  return texts;
}

// La distanza fra l'Italia e l'UE, scritta fra le due griglie: la differenza fra le due quote
// pubblicate a un decimale, quindi esatta a un decimale (calcolo del portale, lo dicono i dettagli).
// Le quote dei quinti sono pubblicate a un decimale: il rapporto fra la più ricca e la più povera non
// rifà esattamente quello della prima domanda, che Eurostat calcola sui redditi. La pagina lo dice, così
// nessuno crede che le monete arrotondate riproducano il rapporto pubblicato.
function sharesRounding(t: Translate, words: InequalityWords, ratio: RatioFigures, shares: SharesFigures): string {
  const top = shares.values.QU5;
  const bottom = shares.values.QU1;
  if (!(bottom > 0)) return "";
  const rebuilt = words.two.format(top / bottom);
  const published = words.two.format(ratio.italy.value);
  if (ratio.year !== shares.year || rebuilt === published) return t`Le quote sono pubblicate con un decimale.`;
  return t`Le quote sono pubblicate con un decimale: ${words.one.format(top)} diviso ${words.one.format(bottom)} fa ${rebuilt}, non il ${published} della prima domanda, che Eurostat calcola sui redditi non arrotondati.`;
}

function povertyGap(t: Translate, words: InequalityWords, poverty: PovertyFigures): string {
  const tenths = Math.round(poverty.italy * 10) - Math.round(poverty.eu * 10);
  if (tenths === 0) return t`come l’UE`;
  const gap = words.one.format(Math.abs(tenths) / 10);
  return tenths > 0 ? t`${gap} su 100 in più dell’UE` : t`${gap} su 100 in meno dell’UE`;
}

function povertyTexts(t: Translate, words: InequalityWords, poverty: PovertyFigures): Record<string, string> {
  const single = words.money(poverty.single);
  const thresholds =
    poverty.family === null
      ? t`Soglia italiana sui redditi ${poverty.year - 1} (indagine ${poverty.year}): ${single} l’anno per una persona sola. Quella per due adulti con due figli non è disponibile per questa indagine.`
      : t`Soglie italiane sui redditi ${poverty.year - 1} (indagine ${poverty.year}): ${single} l’anno per una persona sola, ${words.money(poverty.family)} per due adulti con due figli sotto i 14 anni, per tutta la famiglia.`;
  return {
    "ineq-poverty-label": t`Su 100 persone in Italia nel ${poverty.year - 1}, a rischio di povertà`,
    "ineq-poverty-value": words.one.format(poverty.italy),
    "ineq-poverty-note":
      poverty.family === null
        ? t`Vuol dire un reddito basso rispetto agli altri: per chi vive solo, meno di ${single} l’anno dopo le tasse.`
        : t`Vuol dire un reddito basso rispetto agli altri: per chi vive solo, meno di ${single} l’anno dopo le tasse; per una coppia con due figli sotto i 14 anni, meno di ${words.money(poverty.family)}.`,
    "ineq-poverty-it-value": t`${words.one.format(poverty.italy)} su 100`,
    "ineq-poverty-eu-value": t`${words.one.format(poverty.eu)} su 100`,
    "ineq-poverty-gap": povertyGap(t, words, poverty),
    "ineq-threshold-family": thresholds
  };
}

// Tutte le scritte della pagina, per nome di data-lead: le scrive nell'HTML scripts/build-leads.ts e le
// riscrive il browser all'arrivo dei dati (src/site/inequality-page.ts), con la stessa funzione.
export function inequalityTexts(t: Translate, locale: string, data: InequalitySnapshot): Readonly<Record<string, string>> | null {
  const words = inequalityWords(t, locale);
  const lead = inequalityLeadSentence(t, locale, data);
  const ratio = ratioFigures(data);
  const history = historyFigures(data);
  const shares = sharesFigures(data);
  const poverty = povertyFigures(data);
  if (lead === null || ratio === null || history === null || shares === null || poverty === null) return null;
  return {
    "ineq-lead": lead,
    "ineq-phone-value": words.ratio(ratio.italy.value),
    "ineq-phone-context": t`In Italia nel ${ratio.year - 1} il 20% più ricco ha ricevuto questa cifra per ogni euro del 20% più povero.`,
    ...ratioTexts(t, locale, words, ratio),
    ...countriesTexts(t, locale, words, ratio),
    ...historyTexts(t, words, history),
    ...sharesTexts(t, words, shares),
    "ineq-shares-rounding": sharesRounding(t, words, ratio, shares),
    ...povertyTexts(t, words, poverty)
  };
}

// Le larghezze, per nome di data-lead-width: i quadrati della prima domanda (un euro al gruppo più
// povero, il rapporto al più ricco, su una fila di RATIO_SQUARES quadrati), le barre della classifica dei
// paesi con la linea dell'UE e le righe piene dei 100 quadratini della quinta. null se un rapporto non entra nella fila o una quota supera 100.
export function inequalityWidths(data: InequalitySnapshot): Readonly<Record<string, string>> | null {
  const ratio = ratioFigures(data);
  const poverty = povertyFigures(data);
  if (ratio === null || poverty === null) return null;
  if (Math.max(ratio.italy.value, ratio.eu.value) > RATIO_SQUARES) return null;
  const [italy, eu] = barWidths([ratio.italy.value, ratio.eu.value], RATIO_SQUARES);
  const povertyItaly = unitRowWidths("ineq-poverty-it", poverty.italy);
  const povertyEu = unitRowWidths("ineq-poverty-eu", poverty.eu);
  const bars = rankBars(
    ratio.rows.map(row => row.value),
    ratio.eu.value
  );
  if (povertyItaly === null || povertyEu === null || bars === null) return null;
  return {
    "ineq-ratio-it": widthStyle(italy ?? 0),
    "ineq-ratio-eu": widthStyle(eu ?? 0),
    ...rankBarWidths("ineq-rank", bars),
    ...povertyItaly,
    ...povertyEu
  };
}

// Le altezze delle pile della quarta domanda, per nome di data-lead-height, dal gruppo più ricco: le
// monete di ognuna sono la sua quota pubblicata, per lo spessore di una moneta. Le quote possono sommare
// 99,9 o 100,1: nessuna rinormalizzazione, le monete sono quelle pubblicate.
export function inequalityHeights(data: InequalitySnapshot): Readonly<Record<string, string>> | null {
  const shares = sharesFigures(data);
  if (shares === null) return null;
  return Object.fromEntries(TILE_ORDER.map((code, index) => [`ineq-pile-${String(index + 1)}`, pileHeight(shares.values[code])]));
}

// Le classi che dipendono dai dati, per nome di data-lead-class: nella classifica la riga dell'Italia,
// nelle pile quella delle 20 persone più ricche.
export function inequalityClasses(data: InequalitySnapshot): Readonly<Record<string, string>> | null {
  const shares = sharesFigures(data);
  const ratio = ratioFigures(data);
  if (shares === null || ratio === null) return null;
  return {
    ...Object.fromEntries(ratio.rows.map((row, index) => [`ineq-rank-row-${String(index + 1)}`, rankBarClass(row.value, row.geo === ITALY)])),
    ...Object.fromEntries(TILE_ORDER.map((code, index) => [`ineq-pile-${String(index + 1)}`, `coin-stack${code === "QU5" ? " is-answer" : ""}`]))
  };
}

// --- Le tabelle dei dettagli ----------------------------------------------------------------------
export type InequalityTable = CardTable;

export interface InequalityTables {
  readonly countries: InequalityTable;
  readonly ratio: InequalityTable;
  readonly estimates: InequalityTable;
  readonly shares: InequalityTable;
  readonly poverty: InequalityTable;
  readonly threshold: InequalityTable;
}

// Le sei tabelle, con gli stessi numeri dei disegni e dei grafici: tutti i 27 paesi con l'UE-27, tutti
// gli anni EU-SILC dal più recente (un anno senza dato è «n.d.», non zero), tutti e cinque i quinti.
export function inequalityTables(t: Translate, locale: string, data: InequalitySnapshot): InequalityTables | null {
  const words = inequalityWords(t, locale);
  const ratio = ratioFigures(data);
  const shares = sharesFigures(data);
  if (ratio === null || shares === null) return null;
  const flagged = (text: string, flag: string): string => (flag ? `${text} (${flag})` : text);
  const cell = (points: readonly InequalityPoint[], year: number, format: (value: number) => string): string => {
    const point = pointAt(points, year);
    return point === null ? t`n.d.` : flagged(format(point.value), point.flag);
  };
  const newestFirst = (series: readonly (readonly InequalityPoint[])[]): readonly number[] => [...yearSpan(series)].reverse();
  const two = (value: number): string => words.two.format(value);
  const one = (value: number): string => words.one.format(value);
  const euros = (value: number): string => words.euros.format(value);
  const quintileNames = quintileLabels(t);
  // L'anno dell'indagine con quello dei redditi in una cella sola: «2025 (redditi 2024)».
  const surveyCell = (year: number): string => t`${year} (redditi ${year - 1})`;
  return {
    countries: {
      caption: t`Rapporto S80/S20 dei 27 paesi UE, ${surveyYears(t, ratio.year)} (Eurostat), dal più alto: il primo è il più alto, non il peggiore. Le posizioni sono un calcolo del portale; «=» vuol dire a pari merito. L’UE-27, in fondo, è un aggregato e non entra nell’ordine. Note di Eurostat: (p) provvisorio, (b) interruzione di serie, (e) stimato.`,
      head: [t`Paese`, t`Posizione`, t`S80/S20`],
      rows: [
        ...ratio.rows.map(row => [countryName(t, locale, row.geo), `${row.tied ? "=" : ""}${String(row.rank)}`, flagged(two(row.value), row.flag)]),
        [t`UE-27`, "", flagged(two(ratio.eu.value), ratio.eu.flag)]
      ]
    },
    ratio: {
      caption: t`Rapporto S80/S20 per anno d’indagine (Eurostat); i redditi sono quelli dell’anno prima. Dall’indagine più recente; «n.d.»: dato non pubblicato; (b) interruzione di serie, (e) stimato.`,
      head: [t`Indagine (redditi)`, t`Italia`, t`UE-27`],
      rows: newestFirst([data.ratio.italy, data.ratio.eu27]).map(year => [
        surveyCell(year),
        cell(data.ratio.italy, year, two),
        cell(data.ratio.eu27, year, two)
      ])
    },
    estimates: {
      caption: t`Reddito disponibile equivalente medio e quote dei due quinti estremi (Eurostat), con le medie stimate dal portale: media × 5 × quota ÷ 100, euro correnti. Per anno del reddito, dal più recente.`,
      head: [t`Redditi`, t`Media nazionale, €`, t`Quota del quinto più povero`, t`Media stimata, €`, t`Quota del quinto più ricco`, t`Media stimata, €`],
      rows: newestFirst([data.meanIncome, data.shares.QU1, data.shares.QU5]).map(year => {
        const estimate = estimateAt(data, year);
        return [
          String(year - 1),
          cell(data.meanIncome, year, euros),
          cell(data.shares.QU1, year, value => `${one(value)}%`),
          estimate === null ? t`n.d.` : euros(estimate.bottom),
          cell(data.shares.QU5, year, value => `${one(value)}%`),
          estimate === null ? t`n.d.` : euros(estimate.top)
        ];
      })
    },
    shares: {
      caption: t`Quota del reddito disponibile equivalente di ogni quinto in Italia, ${surveyYears(t, shares.year)} (Eurostat), in euro su 100. La somma delle quote pubblicate, arrotondate a un decimale, è nell’ultima riga.`,
      head: [t`Quinto`, t`Su 100\u00a0€`],
      rows: [...QUINTILES.map(code => [quintileNames[code], one(shares.values[code])]), [t`Somma`, one(shares.sum)]]
    },
    poverty: {
      caption: t`Persone a rischio di povertà, % della popolazione (Eurostat), per anno d’indagine; i redditi sono quelli dell’anno prima. Dall’indagine più recente; «n.d.»: dato non pubblicato; (b) interruzione di serie.`,
      head: [t`Indagine (redditi)`, t`Italia`, t`UE-27`],
      rows: newestFirst([data.poverty.italy, data.poverty.eu27]).map(year => [
        surveyCell(year),
        cell(data.poverty.italy, year, value => `${one(value)}%`),
        cell(data.poverty.eu27, year, value => `${one(value)}%`)
      ])
    },
    threshold: {
      caption: t`Soglia di rischio di povertà in Italia, euro l’anno (Eurostat): il 60% del reddito mediano, per una persona sola e per due adulti con due figli sotto i 14 anni. Dall’indagine più recente.`,
      head: [t`Indagine (redditi)`, t`Persona sola, €`, t`Due adulti e due figli, €`],
      rows: newestFirst([data.threshold.A1, data.threshold.A2_CH2_LT14]).map(year => [
        surveyCell(year),
        cell(data.threshold.A1, year, euros),
        cell(data.threshold.A2_CH2_LT14, year, euros)
      ])
    }
  };
}

// I nomi dei quinti nella tabella della quarta domanda: quelli di Eurostat, dal più povero.
export function quintileLabels(t: Translate): Readonly<Record<InequalityQuintile, string>> {
  return { QU1: t`Quinto più povero`, QU2: t`2° quinto`, QU3: t`3° quinto`, QU4: t`4° quinto`, QU5: t`Quinto più ricco` };
}

// --- Le serie dei grafici -------------------------------------------------------------------------
export interface InequalityLine {
  readonly id: string;
  readonly values: readonly (number | null)[];
  // Le posizioni degli anni in cui Eurostat segna un'interruzione di serie («b») dentro la serie: lì la
  // linea si spezza e il punto resta. La prima indagine EU-SILC porta «b» rispetto alla vecchia ECHP,
  // che il portale non mostra: lì non c'è niente da spezzare.
  readonly breaks: readonly number[];
}

export interface InequalityPanel {
  readonly years: readonly number[];
  readonly lines: readonly InequalityLine[];
}

export interface InequalityPanels {
  readonly ratio: InequalityPanel;
  readonly poverty: InequalityPanel;
  readonly threshold: InequalityPanel;
}

function line(id: string, years: readonly number[], points: readonly InequalityPoint[]): InequalityLine {
  return {
    id,
    values: years.map(year => valueAt(points, year)),
    breaks: points
      .filter((point, index) => index > 0 && point.flag.includes("b"))
      .map(point => years.indexOf(point.year))
      .filter(index => index > 0)
  };
}

// Le tre serie dei grafici, tutte sull'anno del reddito (l'indagine meno uno), come le schede: il
// rapporto della terza domanda e, nei dettagli della quinta, il rischio di povertà e la soglia.
export function inequalityPanels(data: InequalitySnapshot): InequalityPanels {
  const ratioYears = yearSpan([data.ratio.italy, data.ratio.eu27]);
  const povertyYears = yearSpan([data.poverty.italy, data.poverty.eu27]);
  const thresholdYears = yearSpan([data.threshold.A1]);
  const incomeYears = (years: readonly number[]): readonly number[] => years.map(year => year - 1);
  return {
    ratio: { years: incomeYears(ratioYears), lines: [line(ITALY, ratioYears, data.ratio.italy), line(EU, ratioYears, data.ratio.eu27)] },
    poverty: { years: incomeYears(povertyYears), lines: [line(ITALY, povertyYears, data.poverty.italy), line(EU, povertyYears, data.poverty.eu27)] },
    threshold: { years: incomeYears(thresholdYears), lines: [line("A1", thresholdYears, data.threshold.A1)] }
  };
}
