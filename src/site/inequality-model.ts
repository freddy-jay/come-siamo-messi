// /disuguaglianza sul modello A2 (CLAUDE.md, «Il modello A2»), nella direzione di «Il dato parla da sé»:
// «Quanto distano i redditi alti da quelli bassi?» risposto con il rapporto S80/S20 dell'Italia e
// dell'UE-27 nella stessa indagine, detto come euro al 20% più ricco per ogni euro al 20% più povero e
// disegnato come quadrati che si contano; poi tre domande, ognuna con la sua forma: se la distanza si
// sta riducendo (una linea, Italia e UE), come si dividono 100 euro di reddito fra i cinque quinti
// (fasce in proporzione) e quante persone sono a rischio di povertà (100 quadratini). Frasi, cifre,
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

import { barWidths, widthStyle } from "./answer-bars.ts";
import { comeVaWords } from "./come-va-model.ts";
import { COUNTRIES } from "./europe-model.ts";
import { numberFormat, type NumberFormat } from "./text.ts";
import { TILE_NAME_MIN_SHARE } from "./treemap.ts";
import type { InequalityPoint, InequalityQuintile, InequalitySnapshot, Translate } from "./types.ts";
import { unitRowWidths } from "./unit-grid.ts";

export const ITALY = "IT";
export const EU = "EU27_2020";
export const QUINTILES: readonly InequalityQuintile[] = ["QU1", "QU2", "QU3", "QU4", "QU5"];

// Le fasce della terza domanda, dall'alto: dal quinto più ricco al più povero.
export const TILE_ORDER: readonly InequalityQuintile[] = ["QU5", "QU4", "QU3", "QU2", "QU1"];

// Quanti quadrati entrano in una fila della prima domanda (.ratio-track in public/styles.css, che
// divide la fila per lo stesso numero): un quadrato è un euro. Oltre, la pagina non taglia in silenzio:
// inequalityWidths non restituisce niente.
export const RATIO_SQUARES = 8;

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

// --- Domanda 2: la serie del rapporto --------------------------------------------------------------
// Una media stimata di un anno d'indagine: resta nella tabella dei dettagli della seconda domanda.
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
}

export function historyFigures(data: InequalitySnapshot): HistoryFigures | null {
  const years = yearSpan([data.ratio.italy]);
  const first = years.find(year => valueAt(data.ratio.italy, year) !== null);
  const last = lastCommonYear([data.ratio.italy]);
  if (first === undefined || last === null || first === last) return null;
  const from = valueAt(data.ratio.italy, first);
  const to = valueAt(data.ratio.italy, last);
  if (from === null || to === null) return null;
  return { from: { year: first, value: from }, to: { year: last, value: to } };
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
  return {
    "ineq-ratio-label": t`In Italia nel ${ratio.year - 1}, al 20% più ricco per ogni euro al 20% più povero`,
    "ineq-ratio-value": words.ratio(ratio.italy.value),
    "ineq-ratio-it-value": words.ratio(ratio.italy.value),
    "ineq-ratio-eu-value": words.ratio(ratio.eu.value),
    "ineq-ratio-rank": `${position} ${t`Prima vuol dire rapporto più alto, non peggiore.`}`
  };
}

function historyTexts(t: Translate, words: InequalityWords, history: HistoryFigures): Record<string, string> {
  return {
    "ineq-history-label": t`In Italia, nel ${history.from.year - 1} e nel ${history.to.year - 1}`,
    "ineq-history-value": t`Da ${words.two.format(history.from.value)} a ${words.ratio(history.to.value)}`
  };
}

// I nomi delle fasce della terza domanda, per chi riceve: i tre gruppi di mezzo li nomina il portale, e
// i nomi di Eurostat (i quinti) restano nella tabella dei dettagli (quintileLabels).
export function tileLabels(t: Translate): Readonly<Record<InequalityQuintile, string>> {
  return { QU1: t`20% più povero`, QU2: t`20% medio-basso`, QU3: t`20% di mezzo`, QU4: t`20% medio-alto`, QU5: t`20% più ricco` };
}

// Una fascia troppo bassa per il proprio nome (sotto TILE_NAME_MIN_SHARE del riquadro) lo ha scritto
// sotto il riquadro: «In fondo: 20% più povero».
function unnamedTile(shares: SharesFigures): InequalityQuintile | null {
  return tileHeight(shares, "QU1") < TILE_NAME_MIN_SHARE ? "QU1" : null;
}

function sharesTexts(t: Translate, words: InequalityWords, shares: SharesFigures): Record<string, string> {
  const names = tileLabels(t);
  const low = unnamedTile(shares);
  const texts: Record<string, string> = {
    "ineq-shares-label": t`In Italia nel ${shares.year - 1}, al 20% più ricco ogni 100\u00a0euro di reddito`,
    "ineq-shares-value": words.share(shares.values.QU5),
    "ineq-shares-key": low === null ? "" : t`In fondo: ${names[low]}`,
    "ineq-shares-key-value": low === null ? "" : words.share(shares.values[low])
  };
  TILE_ORDER.forEach((code, index) => {
    texts[`ineq-share-${String(index + 1)}-name`] = names[code];
    texts[`ineq-share-${String(index + 1)}-value`] = words.share(shares.values[code]);
  });
  return texts;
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
    "ineq-poverty-note": t`Vuol dire un reddito basso rispetto agli altri: per chi vive solo, meno di ${single} l’anno.`,
    "ineq-poverty-it-value": t`${words.one.format(poverty.italy)} su 100`,
    "ineq-poverty-eu-value": t`${words.one.format(poverty.eu)} su 100`,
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
    ...ratioTexts(t, locale, words, ratio),
    ...historyTexts(t, words, history),
    ...sharesTexts(t, words, shares),
    ...povertyTexts(t, words, poverty)
  };
}

// Le larghezze, per nome di data-lead-width: i quadrati della prima domanda (un euro al gruppo più
// povero, il rapporto al più ricco, su una fila di RATIO_SQUARES quadrati) e le righe piene dei 100
// quadratini della quarta. null se un rapporto non entra nella fila o una quota supera 100.
export function inequalityWidths(data: InequalitySnapshot): Readonly<Record<string, string>> | null {
  const ratio = ratioFigures(data);
  const poverty = povertyFigures(data);
  if (ratio === null || poverty === null) return null;
  if (Math.max(ratio.italy.value, ratio.eu.value) > RATIO_SQUARES) return null;
  const [base, italy, eu] = barWidths([1, ratio.italy.value, ratio.eu.value], RATIO_SQUARES);
  const povertyItaly = unitRowWidths("ineq-poverty-it", poverty.italy);
  const povertyEu = unitRowWidths("ineq-poverty-eu", poverty.eu);
  if (povertyItaly === null || povertyEu === null) return null;
  return {
    "ineq-ratio-base": widthStyle(base ?? 0),
    "ineq-ratio-it": widthStyle(italy ?? 0),
    "ineq-ratio-eu": widthStyle(eu ?? 0),
    ...povertyItaly,
    ...povertyEu
  };
}

// L'altezza di una fascia, in % del riquadro: la quota pubblicata. Le quote possono sommare 99,9 o
// 100,1: nessuna rinormalizzazione. Sotto 100 resta una striscia vuota in fondo; sopra, il riquadro
// vale la somma, così nessuna fascia esce.
function tileHeight(shares: SharesFigures, code: InequalityQuintile): number {
  return barWidths([shares.values[code]], Math.max(100, shares.sum))[0] ?? 0;
}

// Le altezze delle fasce della terza domanda, per nome di data-lead-height, dall'alto.
export function inequalityHeights(data: InequalitySnapshot): Readonly<Record<string, string>> | null {
  const shares = sharesFigures(data);
  if (shares === null) return null;
  return Object.fromEntries(TILE_ORDER.map((code, index) => [`ineq-tile-${String(index + 1)}`, widthStyle(tileHeight(shares, code))]));
}

// Le classi che dipendono dai dati, per nome di data-lead-class: la fascia del 20% più ricco è la
// risposta, e una fascia troppo bassa per il proprio nome lo lascia alla riga sotto il riquadro.
export function inequalityClasses(data: InequalitySnapshot): Readonly<Record<string, string>> | null {
  const shares = sharesFigures(data);
  if (shares === null) return null;
  const low = unnamedTile(shares);
  return Object.fromEntries(
    TILE_ORDER.map((code, index) => [`ineq-tile-${String(index + 1)}`, `treemap-tile${code === "QU5" ? " is-answer" : ""}${code === low ? " is-unnamed" : ""}`])
  );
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

// I nomi dei quinti nella tabella della terza domanda: quelli di Eurostat, dal più povero.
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
// rapporto della seconda domanda e, nei dettagli della quarta, il rischio di povertà e la soglia.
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
