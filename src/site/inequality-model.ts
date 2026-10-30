// /disuguaglianza sul modello A2 (CLAUDE.md, «Il modello A2»): «Quanto distano i redditi alti da quelli
// bassi?» risposto con il rapporto S80/S20 dell'Italia e dell'UE-27 nella stessa indagine, poi tre
// domande che si seguono (consegna in docs/design/developer-handoff, «Disuguaglianza»): se la distanza
// si sta riducendo (la serie del rapporto e le medie stimate dei due quinti estremi), come si dividono
// 100 euro di reddito fra i cinque quinti, e quante persone sono a rischio di povertà, con la soglia in
// euro. Frasi, cifre e larghezze delle barre escono da qui: le scrive nell'HTML scripts/build-leads.ts,
// le riscrive il browser all'arrivo dei dati (src/site/inequality-page.ts) e test/inequality.test.ts
// controlla che dicano quello che dice lo snapshot. Foglia senza DOM.
//
// Una fonte sola, inequality.json: Eurostat, indagine EU-SILC (per l'Italia la conduce ISTAT). L'anno
// di ogni serie è quello dell'indagine; i redditi misurati sono quelli dell'anno prima, e la pagina
// dice sempre tutti e due. S80/S20 (ilc_di11) è il rapporto fra il reddito complessivo del 20% delle
// persone con i redditi più alti e quello del 20% con i redditi più bassi: non sono i redditi di chi sta
// all'80° o al 20° percentile. Le quote dei quinti (ilc_di01) sono pubblicate a un decimale e sommano
// 100. La media di un quinto è una stima del portale, in euro correnti:
//   media stimata = reddito medio nazionale (ilc_di03) × quota del quinto / 100 × 5.
// La soglia di povertà (ilc_li01) è annua e cambia con la famiglia: la pagina dice quella di una
// persona sola e quella di due adulti con due figli sotto i 14 anni. Posizioni, differenze, variazioni
// in percentuale e medie stimate sono calcoli del portale, e la pagina lo dice dove li mostra.

import { barWidths, roundedLimit, waterfallRows, widthStyle } from "./answer-bars.ts";
import { comeVaWords } from "./come-va-model.ts";
import { COUNTRIES } from "./europe-model.ts";
import { numberFormat, type NumberFormat } from "./text.ts";
import type { InequalityPoint, InequalityQuintile, InequalitySnapshot, Translate } from "./types.ts";

export const ITALY = "IT";
export const EU = "EU27_2020";
export const QUINTILES: readonly InequalityQuintile[] = ["QU1", "QU2", "QU3", "QU4", "QU5"];

// La seconda domanda confronta l'ultima indagine con quella di undici anni prima: dodici indagini, la
// finestra della consegna (redditi 2013 → 2024 con l'indagine 2025). I due grafici mostrano comunque
// tutta la serie EU-SILC, dal 2004, e la nota dice il valore della prima indagine.
export const STORY_YEARS = 12;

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

// Una variazione in percentuale, intera, fra due importi positivi; null su una base non positiva.
export function percentChange(from: number, to: number): number | null {
  return from > 0 ? Math.round((to / from - 1) * 100) : null;
}

// --- Domanda 1: il rapporto S80/S20, Italia, UE-27 e i 27 paesi ------------------------------------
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

// --- Domanda 2: la serie del rapporto e le medie stimate dei due quinti estremi --------------------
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
  // Le due indagini confrontate: la prima della finestra e l'ultima con tutte le serie.
  readonly from: Estimate;
  readonly to: Estimate;
  readonly ratioFrom: number;
  readonly ratioTo: number;
  // La prima indagine EU-SILC dell'Italia e il suo rapporto, per chi guarda la serie intera.
  readonly first: { readonly year: number; readonly value: number };
}

export function historyFigures(data: InequalitySnapshot): HistoryFigures | null {
  const series = [data.ratio.italy, data.meanIncome, data.shares.QU1, data.shares.QU5];
  const last = lastCommonYear(series);
  const firstPoint = data.ratio.italy[0];
  if (last === null || firstPoint === undefined) return null;
  const start = yearSpan(series).find(year => year >= last - (STORY_YEARS - 1) && series.every(points => valueAt(points, year) !== null));
  if (start === undefined || start === last) return null;
  const from = estimateAt(data, start);
  const to = estimateAt(data, last);
  const ratioFrom = valueAt(data.ratio.italy, start);
  const ratioTo = valueAt(data.ratio.italy, last);
  if (from === null || to === null || ratioFrom === null || ratioTo === null) return null;
  return { from, to, ratioFrom, ratioTo, first: { year: firstPoint.year, value: firstPoint.value } };
}

// --- Domanda 3: le quote dei cinque quinti ---------------------------------------------------------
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

// --- Domanda 4: il rischio di povertà e la soglia --------------------------------------------------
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
  return new Intl.DisplayNames([locale], { type: "region" }).of(geo === "EL" ? "GR" : geo) ?? geo;
}

export interface InequalityWords {
  readonly one: NumberFormat;
  readonly two: NumberFormat;
  readonly euros: NumberFormat;
  readonly tick: NumberFormat;
  readonly percent: (value: number) => string;
  readonly thePercent: (value: number) => string;
  readonly money: (value: number) => string;
  // Una quota del reddito detta in euro su 100, con il decimale pubblicato: «38,7 €».
  readonly share: (value: number) => string;
}

export function inequalityWords(t: Translate, locale: string): InequalityWords {
  const words = comeVaWords(t, locale);
  const euros = numberFormat(locale, { maximumFractionDigits: 0 });
  return {
    one: words.one,
    two: numberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    euros,
    tick: words.tick,
    percent: words.percent,
    thePercent: words.thePercent,
    money: value => t`${euros.format(value)}\u00a0€`,
    share: value => t`${words.one.format(value)}\u00a0€`
  };
}

// «indagine 2025 (redditi 2024)»: l'anno dell'indagine e quello dei redditi, sempre insieme.
function surveyYears(t: Translate, year: number): string {
  return t`indagine ${year} (redditi ${year - 1})`;
}

// La frase d'apertura: il rapporto dell'Italia e dell'UE-27 nella stessa indagine.
export function inequalityLeadSentence(t: Translate, locale: string, data: InequalitySnapshot): string | null {
  const ratio = ratioFigures(data);
  if (ratio === null) return null;
  const words = inequalityWords(t, locale);
  return t`Con i redditi del ${ratio.year - 1} (indagine ${ratio.year}), il 20% più ricco delle persone in Italia ha ricevuto in tutto ${words.two.format(ratio.italy.value)} volte il reddito del 20% più povero; nell’UE-27 il rapporto è ${words.two.format(ratio.eu.value)}.`;
}

function ratioTexts(t: Translate, locale: string, words: InequalityWords, ratio: RatioFigures): Record<string, string> {
  const position = ratio.italy.tied
    ? t`L’Italia è ${ordinal(locale, ratio.italy.rank)} a pari merito su ${ratio.rows.length} paesi UE, dal rapporto più alto: posizione calcolata dal portale.`
    : t`L’Italia è ${ordinal(locale, ratio.italy.rank)} su ${ratio.rows.length} paesi UE, dal rapporto più alto: posizione calcolata dal portale.`;
  return {
    "ineq-ratio-label": t`Reddito del quinto più ricco rispetto al più povero in Italia, ${surveyYears(t, ratio.year)}`,
    "ineq-ratio-value": t`${words.two.format(ratio.italy.value)} volte`,
    "ineq-ratio-note": `${t`Nell’UE-27 il rapporto è ${words.two.format(ratio.eu.value)}.`} ${position}`,
    "ineq-ratio-title": t`Reddito del quinto più ricco rispetto al più povero, ${surveyYears(t, ratio.year)}`,
    "ineq-ratio-it-value": words.two.format(ratio.italy.value),
    "ineq-ratio-eu-value": words.two.format(ratio.eu.value),
    "ineq-ratio-scale-high": words.tick.format(ratioLimit(ratio))
  };
}

function historyTexts(t: Translate, words: InequalityWords, history: HistoryFigures): Record<string, string> {
  const { from, to } = history;
  const bottomChange = percentChange(from.bottom, to.bottom);
  const topChange = percentChange(from.top, to.top);
  const ratioFrom = words.two.format(history.ratioFrom);
  const ratioTo = words.two.format(history.ratioTo);
  const ratio =
    history.ratioTo < history.ratioFrom
      ? t`Dall’indagine ${from.year} a quella ${to.year} il rapporto fra i due quinti è sceso da ${ratioFrom} a ${ratioTo}.`
      : history.ratioTo > history.ratioFrom
        ? t`Dall’indagine ${from.year} a quella ${to.year} il rapporto fra i due quinti è salito da ${ratioFrom} a ${ratioTo}.`
        : t`Dall’indagine ${from.year} a quella ${to.year} il rapporto fra i due quinti è rimasto a ${ratioTo}.`;
  // Il verso di una media stimata, a parole: «è salita del 54%», «è scesa del 3%», «è rimasta uguale».
  const move = (value: number | null): string =>
    value === null ? t`non si può confrontare` : value > 0 ? t`è salita del ${value}%` : value < 0 ? t`è scesa del ${Math.abs(value)}%` : t`è rimasta uguale`;
  return {
    "ineq-history-label": t`Media stimata del quinto più povero, euro correnti, redditi ${from.year - 1} e ${to.year - 1}`,
    "ineq-history-value": t`${words.euros.format(from.bottom)} → ${words.money(to.bottom)}`,
    "ineq-history-note": `${ratio} ${t`Nello stesso periodo la media stimata del quinto più povero ${move(bottomChange)}; quella del più ricco ${move(topChange)}, da ${words.euros.format(from.top)} a ${words.money(to.top)}.`} ${t`Nella prima indagine EU-SILC, nel ${history.first.year}, il rapporto era ${words.two.format(history.first.value)}.`}`,
    "ineq-history-callout": t`Le medie sono stime del portale: usano le quote arrotondate di Eurostat, quindi sono approssimate. Sono euro correnti, non corretti per l’inflazione: un aumento non significa per forza poter comprare di più. Formula e dati nei dettagli.`
  };
}

function sharesTexts(t: Translate, words: InequalityWords, shares: SharesFigures): Record<string, string> {
  const texts: Record<string, string> = {
    "ineq-shares-label": t`Al quinto più ricco, ogni 100\u00a0€ di reddito, ${surveyYears(t, shares.year)}`,
    "ineq-shares-value": words.share(shares.values.QU5),
    "ineq-shares-note": t`Al quinto più povero ${words.share(shares.values.QU1)}. Ogni quinto è un quinto delle persone, ordinate per reddito; le cinque quote pubblicate sommano ${words.one.format(shares.sum)}.`,
    "ineq-shares-title": t`Su 100\u00a0€ di reddito disponibile equivalente, ${surveyYears(t, shares.year)}`,
    "ineq-shares-scale-high": Number.isInteger(sharesLimit(shares)) ? words.money(sharesLimit(shares)) : words.share(sharesLimit(shares))
  };
  QUINTILES.forEach((code, index) => {
    texts[`ineq-share-${String(index + 1)}-value`] = words.share(shares.values[code]);
  });
  return texts;
}

function povertyTexts(t: Translate, words: InequalityWords, poverty: PovertyFigures): Record<string, string> {
  const family =
    poverty.family === null
      ? t`La soglia per la famiglia non è disponibile per questa indagine.`
      : t`Per due adulti con due figli sotto i 14 anni: ${words.money(poverty.family)} l’anno per tutta la famiglia.`;
  return {
    "ineq-poverty-label": t`Persone a rischio di povertà in Italia, ${surveyYears(t, poverty.year)}`,
    "ineq-poverty-value": words.percent(poverty.italy),
    "ineq-poverty-note": t`Hanno un reddito sotto la soglia del proprio paese. Il confronto con l’UE usa la stessa indagine.`,
    "ineq-poverty-title": t`Quante persone sono sotto la soglia? ${surveyYears(t, poverty.year)}`,
    "ineq-poverty-it-value": words.percent(poverty.italy),
    "ineq-poverty-eu-value": words.percent(poverty.eu),
    "ineq-poverty-scale-high": words.percent(roundedLimit([poverty.italy, poverty.eu])),
    "ineq-threshold-example": t`Per una persona sola: ${words.money(poverty.single)} l’anno.`,
    "ineq-threshold-family": family,
    "ineq-threshold-year": t`Soglie italiane sui redditi ${poverty.year - 1}, indagine ${poverty.year}`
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
    ...ratioTexts(t, locale, words, ratio),
    ...historyTexts(t, words, history),
    ...sharesTexts(t, words, shares),
    ...povertyTexts(t, words, poverty)
  };
}

// Il limite della scala da zero della prima domanda: contiene tutti i 27 paesi e l'UE-27, non solo le
// due righe mostrate, così la scala non cambia con la classifica.
function ratioLimit(ratio: RatioFigures): number {
  return roundedLimit([ratio.eu.value, ...ratio.rows.map(row => row.value)]);
}

function sharesLimit(shares: SharesFigures): number {
  return Math.max(100, shares.sum);
}

// Le larghezze delle barre, per nome di data-lead-width: Italia e UE-27 sulla scala da zero della
// prima domanda, i cinque quinti sulla scala da zero della terza.
export function inequalityWidths(data: InequalitySnapshot): Readonly<Record<string, string>> | null {
  const ratio = ratioFigures(data);
  const shares = sharesFigures(data);
  if (ratio === null || shares === null) return null;
  const [italy, eu] = barWidths([ratio.italy.value, ratio.eu.value], ratioLimit(ratio));
  const poverty = povertyFigures(data);
  if (poverty === null) return null;
  const [povertyItaly, povertyEu] = barWidths([poverty.italy, poverty.eu], roundedLimit([poverty.italy, poverty.eu]));
  const widths: Record<string, string> = {
    "ineq-poverty-it": widthStyle(povertyItaly ?? 0),
    "ineq-poverty-eu": widthStyle(povertyEu ?? 0),
    "ineq-ratio-it": widthStyle(italy ?? 0),
    "ineq-ratio-eu": widthStyle(eu ?? 0)
  };
  const limit = sharesLimit(shares);
  widths["ineq-share-total"] = widthStyle(barWidths([100], limit)[0] ?? 0);
  // Le quote pubblicate possono sommare 99,9 o 100,1: nessuna rinormalizzazione e nessun
  // pezzo tagliato. Il totale resta 100; le parti occupano la loro somma sulla stessa scala.
  waterfallRows(
    shares.sum,
    QUINTILES.map(code => shares.values[code]),
    limit
  )
    .slice(1, -1)
    .forEach((part, index) => {
      const key = `ineq-share-${String(index + 1)}`;
      widths[key] = widthStyle(part.width);
      widths[`${key}-offset`] = widthStyle(part.offset);
    });
  return widths;
}

// --- Le tabelle dei dettagli ----------------------------------------------------------------------
export interface InequalityTable {
  readonly caption: string;
  readonly head: readonly string[];
  readonly rows: readonly (readonly string[])[];
}

export interface InequalityTables {
  readonly countries: InequalityTable;
  readonly ratio: InequalityTable;
  readonly estimates: InequalityTable;
  readonly shares: InequalityTable;
  readonly poverty: InequalityTable;
  readonly threshold: InequalityTable;
}

// Le sei tabelle, con gli stessi numeri delle barre e dei grafici: tutti i 27 paesi con l'UE-27, tutti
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

// I nomi dei quinti, come sulle righe della terza domanda.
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
  readonly estimates: InequalityPanel;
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

// Le quattro serie dei grafici. Le medie stimate stanno sull'anno del reddito (l'indagine meno uno),
// come dice il titolo del loro grafico; le altre sull'anno dell'indagine.
export function inequalityPanels(data: InequalitySnapshot): InequalityPanels {
  const ratioYears = yearSpan([data.ratio.italy, data.ratio.eu27]);
  const estimateYears = yearSpan([data.meanIncome]).filter(year => estimateAt(data, year) !== null);
  const povertyYears = yearSpan([data.poverty.italy, data.poverty.eu27]);
  const thresholdYears = yearSpan([data.threshold.A1]);
  const estimates = (pick: (estimate: Estimate) => number): readonly (number | null)[] =>
    estimateYears.map(year => {
      const estimate = estimateAt(data, year);
      return estimate === null ? null : pick(estimate);
    });
  return {
    ratio: { years: ratioYears, lines: [line(ITALY, ratioYears, data.ratio.italy), line(EU, ratioYears, data.ratio.eu27)] },
    estimates: {
      years: estimateYears.map(year => year - 1),
      lines: [
        { id: "QU1", values: estimates(estimate => estimate.bottom), breaks: [] },
        { id: "QU5", values: estimates(estimate => estimate.top), breaks: [] }
      ]
    },
    poverty: { years: povertyYears, lines: [line(ITALY, povertyYears, data.poverty.italy), line(EU, povertyYears, data.poverty.eu27)] },
    threshold: { years: thresholdYears, lines: [line("A1", thresholdYears, data.threshold.A1)] }
  };
}
