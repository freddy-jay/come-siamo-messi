// /ricchezza sul modello A2 (CLAUDE.md, «Il modello A2»): «Quanto possiede una famiglia italiana?»
// risposto con il patrimonio netto mediano fra le altre soglie pubblicate, poi quattro domande che si
// seguono nell'ordine chiesto dai lettori alla cieca del 22 dicembre 2026: la quota del 10% più ricco,
// la stessa quota nel 2010, la mediana dal 2010 ai prezzi di oggi, quanto pesa la casa e la ricerca facoltativa dell'intervallo in cui cade un patrimonio. Frasi, cifre
// e larghezze delle barre escono da qui: le scrive nell'HTML scripts/build-leads.ts, le riscrive il
// browser all'arrivo dei dati e a ogni anno scelto sul grafico (src/site/wealth-page.ts), e
// test/wealth.test.ts controlla che dicano quello che dice lo snapshot. Foglia senza DOM.
//
// Una fonte sola: i Conti distributivi sulla ricchezza (DWA) della Banca d'Italia, statistiche che la
// fonte classifica sperimentali. Mediana, media, quote del 10% più ricco e della metà meno ricca e
// soglie p20…p90 sono pubblicate; il 40% centrale (100 meno le due quote pubblicate), il rapporto fra
// media e mediana e le differenze fra due anni sono calcoli del portale, e la pagina lo dice dove li
// mostra. Patrimonio netto, non reddito: quello che una famiglia possiede meno i debiti, a una data.
//
// La ricerca dice fra quali soglie pubblicate cade un patrimonio, mai una posizione dentro l'intervallo:
// fra due soglie la fonte non pubblica altro, e un percentile interpolato sarebbe un dato inventato.

import { widthStyle } from "./answer-bars.ts";
import type { CardTable } from "./card-table.ts";
import { pileHeight } from "./coin-piles.ts";
import { type SearchHead, wealthPartialQuarter, wealthPeriodLabel } from "./leads.ts";
import { rankBars, rankBarWidths } from "./rank-bars.ts";
import { MINUS, numberFormat, type NumberFormat } from "./text.ts";
import type { InflationSnapshot, Translate, WealthGroupKey, WealthSeriesRow, WealthSnapshot, WealthThresholdsRow } from "./types.ts";

// --- Le cifre ----------------------------------------------------------------------------------------

// L'ultimo periodo con la mediana: la risposta della pagina.
export function latestMedianRow(data: WealthSnapshot): (WealthSeriesRow & { readonly medianWealth: number }) | null {
  for (const row of [...data.series].reverse()) {
    const { medianWealth } = row;
    if (medianWealth !== null && Number.isFinite(medianWealth)) return { ...row, medianWealth };
  }
  return null;
}

// Un punto della storia della mediana: un anno senza mediana resta un buco, non uno zero.
export interface HistoryPoint {
  readonly year: number;
  readonly value: number | null;
}

// Tutti gli anni della serie, dal primo con la mediana. Per ogni anno l'ultimo trimestre pubblicato: il
// quarto, salvo l'anno più recente se la serie si ferma prima (coverage.latestQuarter).
export function historySeries(data: WealthSnapshot): readonly HistoryPoint[] {
  const first = data.series.findIndex(row => row.medianWealth !== null);
  if (first < 0) return [];
  return data.series.slice(first).map(row => ({ year: row.year, value: row.medianWealth }));
}

// Annual-average consumer prices measure purchasing power, not changes in asset prices.
// A partial wealth year has no annual comparison, even if an unrelated index entry exists.
export function realHistory(
  data: WealthSnapshot,
  inflation: InflationSnapshot | null
): { readonly baseYear: number; readonly points: readonly HistoryPoint[] } | null {
  if (inflation === null) return null;
  const nominal = historySeries(data);
  const covered = nominal.filter(
    point =>
      point.value !== null &&
      point.year <= inflation.latestYear &&
      (point.year !== data.coverage.latestYear || data.coverage.latestQuarter === null || data.coverage.latestQuarter === 4) &&
      Number.isFinite(inflation.index[String(point.year)]) &&
      (inflation.index[String(point.year)] ?? 0) > 0
  );
  const last = covered.at(-1);
  if (last === undefined) return null;
  const base = inflation.index[String(last.year)];
  if (base === undefined || !Number.isFinite(base) || base <= 0) return null;
  return {
    baseYear: last.year,
    points: nominal.map(point => {
      const index = inflation.index[String(point.year)];
      return {
        year: point.year,
        value:
          point.year <= last.year && point.value !== null && index !== undefined && Number.isFinite(index) && index > 0 ? (point.value * base) / index : null
      };
    })
  };
}

// La linea della quarta domanda e la sua risposta: ai prezzi dell'ultimo anno coperto dall'indice, perché
// sette lettori alla cieca su sette, davanti alla serie in euro di ogni anno, chiedevano il calo vero
// (22 dicembre 2026). Senza indice resta la serie pubblicata, e la riga sopra il disegno lo dice.
export function historyLine(data: WealthSnapshot, inflation: InflationSnapshot | null): readonly HistoryPoint[] {
  const real = realHistory(data, inflation);
  return real === null ? historySeries(data) : real.points.filter(point => point.year <= real.baseYear);
}

export function wealthRealTexts(t: Translate, locale: string, data: WealthSnapshot, inflation: InflationSnapshot | null): Readonly<Record<string, string>> {
  const history = realHistory(data, inflation);
  if (history === null)
    return {
      "wealth-real-note": t`Il confronto corretto per l’inflazione non è disponibile: manca un indice dei prezzi per gli anni del patrimonio.`,
      "wealth-real-method": "",
      "wealth-history-method": t`La linea riporta i valori come pubblicati, in euro di ogni anno.`,
      "wealth-history-unit": t`In euro di ogni anno, senza togliere l’inflazione.`
    };
  const known = history.points.filter(point => point.value !== null);
  const first = known[0];
  const last = known.at(-1);
  if (first === undefined || last === undefined || first.value === null || last.value === null) return {};
  const euro = numberFormat(locale, { maximumFractionDigits: 0 });
  const coverage = history.points.some(point => point.year > history.baseYear) ? t`Per gli anni successivi manca ancora l’indice annuo.` : "";
  return {
    "wealth-real-note":
      `${t`Calcolo del portale con i prezzi al consumo ISTAT.`} ${t`Corretto per l’inflazione, il confronto arriva al ${history.baseYear}: da ${euro.format(first.value)}\u00a0euro nel ${first.year} a ${euro.format(last.value)}\u00a0euro nel ${last.year}, tutti espressi in euro del ${history.baseYear}.`} ${coverage}`.trim(),
    "wealth-real-method": t`Calcolo del portale: patrimonio dell’anno × indice dei prezzi del ${history.baseYear} ÷ indice dell’anno. Usiamo l’indice medio annuo dei prezzi al consumo ISTAT. Serve a confrontare il potere d’acquisto; non misura l’andamento dei prezzi delle case. Il patrimonio è quello di fine anno.`,
    "wealth-history-method": t`La linea è un calcolo del portale: i valori pubblicati, portati ai prezzi dell’ultimo anno che l’indice ISTAT copre.`,
    "wealth-history-unit": t`Euro del ${history.baseYear}: gli aumenti dei prezzi sono già tolti (calcolo di questo sito).`
  };
}

// Le tre quote di un periodo: il 10% più ricco e la metà meno ricca come la Banca d'Italia le pubblica,
// il 40% centrale come complemento a 100 (calcolo del portale, arrotondato a un decimale come le altre
// due). null se una delle due quote pubblicate manca: il complemento di un dato mancante non esiste.
export interface Concentration {
  readonly year: number;
  readonly top10: number;
  readonly bottom50: number;
  readonly middle40: number;
}

export function concentrationOf(row: WealthSeriesRow): Concentration | null {
  const { top10Share, bottom50Share } = row;
  if (top10Share === null || bottom50Share === null || !Number.isFinite(top10Share) || !Number.isFinite(bottom50Share)) return null;
  return { year: row.year, top10: top10Share, bottom50: bottom50Share, middle40: Math.round((100 - top10Share - bottom50Share) * 10) / 10 };
}

export function latestConcentration(data: WealthSnapshot): Concentration | null {
  for (const row of [...data.series].reverse()) {
    const shares = concentrationOf(row);
    if (shares !== null) return shares;
  }
  return null;
}

// Le soglie pubblicate, in ordine: p20, p40, p50 (la mediana), p60, p70, p80, p90. Fra p20 e p40 la
// fonte non pubblica una soglia.
export const THRESHOLD_KEYS = ["p20", "p40", "p50", "p60", "p70", "p80", "p90"] as const;
export type ThresholdKey = (typeof THRESHOLD_KEYS)[number];

// Il percentile di una soglia: p40 → 40.
export function thresholdPercent(key: ThresholdKey): number {
  return Number(key.slice(1));
}

export function latestThresholds(data: WealthSnapshot): WealthThresholdsRow | null {
  return data.thresholds.at(-1) ?? null;
}

// --- La ricerca dell'intervallo -------------------------------------------------------------------------

// Dove cade un patrimonio fra le soglie pubblicate. Gli intervalli sono chiusi a sinistra: un patrimonio
// pari a una soglia è «la soglia» (fino a lì sta quella quota di famiglie), uno fra due soglie sta fra
// la più bassa inclusa e la più alta esclusa. Sotto p20 e da p90 in su non c'è altro da dire: la fonte non
// pubblica soglie più fini. Un patrimonio negativo (debiti più grandi dei beni) sta sotto p20.
export type WealthPlacement =
  | { readonly kind: "below"; readonly upper: ThresholdKey }
  | { readonly kind: "at"; readonly at: ThresholdKey }
  | { readonly kind: "between"; readonly lower: ThresholdKey; readonly upper: ThresholdKey }
  | { readonly kind: "above"; readonly lower: ThresholdKey };

export function placeWealth(row: WealthThresholdsRow, value: number): WealthPlacement {
  const first = THRESHOLD_KEYS[0];
  if (value < row[first]) return { kind: "below", upper: first };
  const exact = THRESHOLD_KEYS.find(key => row[key] === value);
  if (exact !== undefined) return { kind: "at", at: exact };
  const last = THRESHOLD_KEYS[THRESHOLD_KEYS.length - 1] ?? "p90";
  if (value > row[last]) return { kind: "above", lower: last };
  const index = THRESHOLD_KEYS.findIndex(key => row[key] > value);
  const upper = THRESHOLD_KEYS[index] ?? last;
  const lower = THRESHOLD_KEYS[index - 1] ?? first;
  return { kind: "between", lower, upper };
}

// --- Le parole ---------------------------------------------------------------------------------------

interface Words {
  readonly integer: NumberFormat;
  readonly decimal: NumberFormat;
  // «178.262 euro», «−21.842 euro»: un importo dentro una frase.
  readonly euros: (value: number) => string;
  // «178.262 €»: la cifra di una risposta.
  readonly figure: (value: number) => string;
  // «1° trimestre 2026» o «2025».
  readonly period: (year: number) => string;
  // «T1 2026» o «2025»: lo stesso periodo nella prima colonna delle tabelle, che sul telefono è stretta.
  readonly short: (year: number) => string;
}

function words(t: Translate, locale: string, data: WealthSnapshot): Words {
  const integer = numberFormat(locale, { maximumFractionDigits: 0 });
  const decimal = numberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const minus = (value: number): string => (value < 0 ? MINUS : "");
  return {
    integer,
    decimal,
    euros: value => t`${minus(value)}${integer.format(Math.abs(value))}\u00a0euro`,
    figure: value => t`${minus(value)}${integer.format(Math.abs(value))}\u00a0€`,
    period: year => wealthPeriodLabel(t, data.coverage, year),
    short: year =>
      year === data.coverage.latestYear && data.coverage.latestQuarter !== null && data.coverage.latestQuarter < 4
        ? t`T${data.coverage.latestQuarter}\u00a0${year}`
        : `${year}`
  };
}

function medianTexts(t: Translate, w: Words, data: WealthSnapshot, row: WealthSeriesRow & { readonly medianWealth: number }): Record<string, string> {
  const quarter = wealthPartialQuarter(t, data.coverage, row.year);
  const median = row.medianWealth;
  const lead =
    quarter === null
      ? t`A fine ${row.year} la famiglia italiana di mezzo aveva un patrimonio netto di ${w.euros(median)}: metà delle famiglie ne aveva di meno, metà di più.`
      : t`Nel ${quarter} trimestre ${row.year} la famiglia italiana di mezzo aveva un patrimonio netto di ${w.euros(median)}: metà delle famiglie ne aveva di meno, metà di più.`;
  // La cifra della prima domanda sta nel disegno, sulla riga della 50ª famiglia: la frase d'apertura la
  // dice già, la scheda non la ripete sopra.
  const mean = row.meanWealth;
  const answer =
    mean === null || !Number.isFinite(mean)
      ? t`Per lo stesso periodo la Banca d’Italia non pubblica il patrimonio medio per famiglia.`
      : t`Ogni famiglia avrebbe ${w.figure(mean)}. È la media (il patrimonio netto totale diviso per il numero di famiglie). I patrimoni più alti la spingono verso l’alto.`;
  const period = quarter === null ? t`a fine ${row.year}` : t`nel ${quarter} trimestre ${row.year}`;
  return {
    "wealth-lead": lead,
    "wealth-phone-value": w.figure(median),
    "wealth-phone-context": t`È il patrimonio della famiglia di mezzo, tolti i debiti, ${period} (stima): metà ne ha di meno, metà di più.`,
    "wealth-median-value": w.figure(median),
    "wealth-mean-answer": answer
  };
}

// La quarta domanda: il primo anno della serie pubblicata e l'anno scelto sulla linea (di partenza
// l'ultimo), sulla stessa serie della linea. Scelto il primo anno, la risposta è la sua sola cifra. La
// serie in euro di ogni anno è una colonna della tabella dei dettagli.
function historyTexts(t: Translate, w: Words, points: readonly HistoryPoint[], asked: number | null): Record<string, string> | null {
  const known = points.flatMap(point => (point.value === null ? [] : [{ year: point.year, value: point.value }]));
  const first = known[0];
  const last = known.at(-1);
  if (first === undefined || last === undefined) return null;
  const chosen = known.find(point => point.year === asked) ?? last;
  // In migliaia: 178.112 euro del 2025 accanto ai 178.262 del 2026 della prima domanda sembrava un errore
  // a sette lettori su sette. Le cifre intere sono nella tabella dei dettagli.
  const thousands = (value: number): string => w.integer.format(value / 1000);
  if (chosen.year === first.year)
    return {
      "wealth-history-label": t`La famiglia di mezzo: ${w.period(first.year)}`,
      "wealth-history-value": t`${thousands(first.value)}\u00a0mila\u00a0€`
    };
  return {
    "wealth-history-label": t`La famiglia di mezzo: dal ${w.period(first.year)} al ${w.period(chosen.year)}`,
    "wealth-history-value": t`Da ${thousands(first.value)} a ${thousands(chosen.value)}\u00a0mila\u00a0€`
  };
}

// I tre gruppi dei 100 euro, dalle 50 famiglie meno ricche su 100 alle 10 più ricche, nello stesso verso
// della fila delle 100 famiglie della prima e della quarta domanda (da sinistra, meno patrimonio): ognuno
// ha la sua pila di monete e sotto una casa per ogni famiglia.
const SHARE_TILES = ["bottom", "middle", "top"] as const;
type ShareTile = (typeof SHARE_TILES)[number];

function tileShare(shares: Concentration, tile: ShareTile): number {
  switch (tile) {
    case "top":
      return shares.top10;
    case "middle":
      return shares.middle40;
    case "bottom":
      return shares.bottom50;
  }
}

function tileName(t: Translate, tile: ShareTile): string {
  switch (tile) {
    case "top":
      return t`Le 10 famiglie più ricche`;
    case "middle":
      return t`Le 40 famiglie in mezzo`;
    case "bottom":
      return t`Le 50 famiglie meno ricche`;
  }
}

// La seconda domanda: tutto il patrimonio detto come 100 euro, in tre pile di monete. Le quote del 10% più
// ricco e della metà meno ricca sono pubblicate, quella del 40% in mezzo è 100 meno le due.
// Una quota già in percentuale nella fonte, con il decimale pubblicato.
function percent(w: Words, value: number): string {
  return `${w.decimal.format(value)}%`;
}

function concentrationTexts(t: Translate, w: Words, shares: Concentration): Record<string, string> {
  const euros100 = (value: number): string => t`${w.decimal.format(value)}\u00a0€`;
  const texts: Record<string, string> = {
    "wealth-top-label": t`${w.period(shares.year)}: alle 10 famiglie più ricche su 100`,
    "wealth-top-value": euros100(shares.top10),
    "wealth-top-note": t`ogni 100\u00a0euro di patrimonio.`,
    // Apre i dettagli: la stessa risposta in una frase intera, che un motore di ricerca può citare.
    "wealth-top-finding": t`${w.period(shares.year)}: secondo la Banca d’Italia il 10% più ricco delle famiglie italiane possiede il ${percent(w, shares.top10)} della ricchezza netta, la metà meno ricca il ${percent(w, shares.bottom50)}.`
  };
  for (const tile of SHARE_TILES) {
    texts[`wealth-pile-${tile}-name`] = tileName(t, tile);
    texts[`wealth-pile-${tile}-value`] = euros100(tileShare(shares, tile));
  }
  return texts;
}

// La prima domanda: sette famiglie della fila di 100, quelle sulle soglie pubblicate, con il loro
// patrimonio. La 50ª è la mediana, la cifra di wealth-median-value.
function lineTexts(t: Translate, w: Words, row: WealthThresholdsRow): Record<string, string> {
  const texts: Record<string, string> = {};
  for (const key of THRESHOLD_KEYS) {
    const place = thresholdPercent(key);
    texts[`wealth-line-${key}-name`] = key === "p50" ? t`${place}ª, di mezzo` : t`${place}ª famiglia`;
    if (key !== "p50") texts[`wealth-line-${key}-value`] = w.figure(row[key]);
  }
  return texts;
}

// La terza domanda: la quota del 10% più ricco nel primo anno pubblicato e nell'ultimo, sulla stessa
// scala da 0 a 100. Gli anni in mezzo stanno nella tabella dei dettagli.
export function topShareSpan(data: WealthSnapshot): { readonly first: Concentration; readonly last: Concentration } | null {
  const last = latestConcentration(data);
  for (const row of data.series) {
    const first = concentrationOf(row);
    if (first !== null) return last === null || last.year === first.year ? null : { first, last };
  }
  return null;
}

function topShareTexts(t: Translate, w: Words, data: WealthSnapshot): Record<string, string> | null {
  const span = topShareSpan(data);
  if (span === null) return null;
  const from = w.period(span.first.year);
  const to = w.period(span.last.year);
  return {
    "wealth-share-label": t`Alle 10 famiglie più ricche su 100: dal ${from} al ${to}`,
    "wealth-share-value": t`Da ${w.decimal.format(span.first.top10)} a ${w.decimal.format(span.last.top10)}\u00a0€`,
    "wealth-share-first-name": from,
    "wealth-share-first-value": t`${w.decimal.format(span.first.top10)}\u00a0€`,
    "wealth-share-last-name": to,
    "wealth-share-last-value": t`${w.decimal.format(span.last.top10)}\u00a0€`
  };
}

// La quinta domanda: di quello che le famiglie possiedono, prima di togliere i debiti, quanto è la casa,
// quanto i conti in banca e quanto il resto, per gli stessi tre gruppi delle pile. Le 40 famiglie in mezzo
// sono quattro decimi della fonte, ognuno con lo stesso numero di famiglie: la loro somma è un calcolo del
// portale, come le quote su 100.
const ASSET_PARTS = ["home", "deposits", "other"] as const;
export type AssetParts = Readonly<Record<(typeof ASSET_PARTS)[number], number>>;

const TILE_GROUPS: Readonly<Record<ShareTile, readonly WealthGroupKey[]>> = {
  bottom: ["b50"],
  middle: ["d6", "d7", "d8", "d9"],
  top: ["d10"]
};

export function assetParts(data: WealthSnapshot, tile: ShareTile, year: number): AssetParts | null {
  let total = 0;
  let home = 0;
  let deposits = 0;
  for (const key of TILE_GROUPS[tile]) {
    const row = data.groups.find(group => group.key === key)?.years.find(item => item.year === year)?.perHousehold;
    if (row === undefined || row.housing === null || row.deposits === null) return null;
    total += row.totalAssets;
    home += row.housing;
    deposits += row.deposits;
  }
  if (!(total > 0)) return null;
  // Le cifre stampate sommano 100: il resto è 100 meno le altre due.
  const tenth = (value: number): number => Math.round((value / total) * 1000) / 10;
  return { home: tenth(home), deposits: tenth(deposits), other: Math.round((100 - tenth(home) - tenth(deposits)) * 10) / 10 };
}

function homeTexts(t: Translate, w: Words, data: WealthSnapshot, year: number): Record<string, string> | null {
  const top = assetParts(data, "top", year);
  const bottom = assetParts(data, "bottom", year);
  if (top === null || bottom === null) return null;
  const figure = (value: number): string => t`${w.decimal.format(value)}\u00a0€`;
  const texts: Record<string, string> = {
    "wealth-home-label": t`${w.period(year)}: la casa delle 50 famiglie meno ricche`,
    "wealth-home-value": figure(bottom.home),
    "wealth-home-note": t`ogni 100\u00a0euro posseduti. Per le 10 più ricche, ${figure(top.home)}.`
  };
  for (const tile of SHARE_TILES) {
    const parts = assetParts(data, tile, year);
    if (parts === null) return null;
    for (const part of ASSET_PARTS) texts[`wealth-home-${tile}-${part}-value`] = w.decimal.format(parts[part]);
  }
  return texts;
}

// Le larghezze delle barre della prima, della terza e della quinta domanda, per nome di data-lead-width.
export function wealthWidths(data: WealthSnapshot): Readonly<Record<string, string>> | null {
  const thresholds = latestThresholds(data);
  const span = topShareSpan(data);
  if (thresholds === null) return null;
  const bars = rankBars(THRESHOLD_KEYS.map(key => thresholds[key]));
  if (bars === null) return null;
  const lines = rankBarWidths("wealth-line", bars);
  if (span === null) return lines;
  // Come le frasi: se manca un gruppo, le barre della casa restano com'erano, mai a zero.
  const homes = SHARE_TILES.map(tile => ({ tile, parts: assetParts(data, tile, span.last.year) }));
  const complete = homes.every(({ parts }) => parts !== null);
  return {
    ...lines,
    "wealth-share-first-fill": widthStyle(span.first.top10),
    "wealth-share-last-fill": widthStyle(span.last.top10),
    ...Object.fromEntries(
      homes.flatMap(({ tile, parts }) => (complete && parts !== null ? ASSET_PARTS.map(part => [`wealth-home-${tile}-${part}`, widthStyle(parts[part])]) : []))
    )
  };
}

// Il risultato di ricerca apre con le parole di chi cerca («ricchezza famiglie italiane», «patrimonio
// medio») e dà la media e la mediana insieme: la media da sola fa sembrare ricca la famiglia di mezzo. La
// quota del 10% più ricco sta nella descrizione, se è dello stesso periodo. Se la media manca, il titolo
// dà la mediana. Fino al 30 dicembre 2026 il titolo apriva con la quota del 10% più ricco.
export function wealthHead(t: Translate, locale: string, data: WealthSnapshot): SearchHead | null {
  const row = latestMedianRow(data);
  if (row === null) return null;
  const w = words(t, locale, data);
  const mean = row.meanWealth;
  const period = w.short(row.year);
  const source = t`Stime della Banca d’Italia.`;
  const hasMean = mean !== null && Number.isFinite(mean);
  const title = hasMean
    ? t`Ricchezza famiglie italiane: media ${w.figure(mean)}, mediana ${w.figure(row.medianWealth)}`
    : t`Ricchezza delle famiglie italiane: metà ha fino a ${w.figure(row.medianWealth)}`;
  const median = hasMean
    ? t`Metà delle famiglie ha un patrimonio netto fino a ${w.figure(row.medianWealth)} (la mediana), la media è ${w.figure(mean)}.`
    : t`Metà delle famiglie ha un patrimonio netto fino a ${w.figure(row.medianWealth)} (la mediana).`;
  const shares = latestConcentration(data);
  // La quota e la mediana stanno nello stesso risultato solo se sono dello stesso periodo.
  if (shares?.year !== row.year) return { title, description: `${period}. ${median} ${source}` };
  return {
    title,
    description: `${median} ${t`Il 10% più ricco possiede il ${percent(w, shares.top10)} della ricchezza, la metà meno ricca il ${percent(w, shares.bottom50)} (${period}).`} ${source}`
  };
}

// Tutte le frasi e le cifre della pagina, per nome di data-lead; `year` è l'anno scelto sulla linea della
// quarta domanda. null se lo snapshot non basta.
export function wealthTexts(
  t: Translate,
  locale: string,
  data: WealthSnapshot,
  inflation: InflationSnapshot | null = null,
  year: number | null = null
): Readonly<Record<string, string>> | null {
  const row = latestMedianRow(data);
  const shares = latestConcentration(data);
  const thresholds = latestThresholds(data);
  if (row === null || shares === null || thresholds === null) return null;
  const w = words(t, locale, data);
  const history = historyTexts(t, w, historyLine(data, inflation), year);
  const topShare = topShareTexts(t, w, data);
  const home = homeTexts(t, w, data, shares.year);
  if (history === null) return null;
  const [half, rest] = medianSegments(t, locale, row.medianWealth);
  return {
    ...medianTexts(t, w, data, row),
    ...lineTexts(t, w, thresholds),
    ...history,
    ...concentrationTexts(t, w, shares),
    // Se a una di queste due schede manca un dato, resta la sua ultima frase, con il suo periodo; le altre
    // si aggiornano, e scripts/build-leads.ts si ferma.
    ...(topShare ?? {}),
    ...(home ?? {}),
    "wealth-split-less": half.label,
    "wealth-split-more": rest.label
  };
}

// Le altezze delle tre pile dei 100 euro, per nome di data-lead-height: le monete di ognuna sono la sua
// quota, per lo spessore di una moneta, senza riscalare.
export function wealthHeights(data: WealthSnapshot): Readonly<Record<string, string>> | null {
  const shares = latestConcentration(data);
  if (shares === null) return null;
  return Object.fromEntries(SHARE_TILES.map(tile => [`wealth-pile-${tile}`, pileHeight(tileShare(shares, tile))]));
}

// --- La serie della quarta domanda, per la tabella dei dettagli ------------------------------------------

// Anno per anno la cifra pubblicata e, accanto, la stessa tolti gli aumenti dei prezzi.
export interface WealthPanel {
  readonly years: readonly number[];
  readonly nominal: readonly (number | null)[];
  // null quando manca l'indice dei prezzi: allora la tabella ha la sola colonna pubblicata.
  readonly real: readonly (number | null)[] | null;
  readonly baseYear: number | null;
}

export function wealthPanel(data: WealthSnapshot, inflation: InflationSnapshot | null): WealthPanel {
  const points = historySeries(data);
  const real = realHistory(data, inflation);
  return {
    years: points.map(point => point.year),
    nominal: points.map(point => point.value),
    real: real === null ? null : real.points.map(point => point.value),
    baseYear: real === null ? null : real.baseYear
  };
}

// --- La ricerca, in parole ------------------------------------------------------------------------------

// Un tratto della fila delle 100 famiglie sotto i quadratini: quante famiglie e se sono quelle con meno,
// quelle dell'intervallo scritto o quelle con più. Le larghezze sono le famiglie su 100.
export interface PlacementSegment {
  readonly kind: "less" | "band" | "more";
  readonly count: number;
  readonly label: string;
}

// Prima che il lettore scriva un importo la fila dice già dove si divide: le due metà e la mediana.
export function medianSegments(t: Translate, locale: string, median: number): readonly [PlacementSegment, PlacementSegment] {
  const figure = numberFormat(locale, { maximumFractionDigits: 0 }).format(median);
  return [
    { kind: "less", count: 50, label: t`con meno di ${figure}\u00a0€` },
    { kind: "more", count: 50, label: t`con di più` }
  ];
}

export interface PlacementText {
  readonly title: string;
  // I tratti scritti sotto la fila, da sinistra: sommano 100.
  readonly segments: readonly PlacementSegment[];
  readonly lines: readonly string[];
  // I quadratini della fila (da 1 a 10, dieci famiglie l'uno) che contengono l'intervallo; null quando
  // l'importo è esattamente una soglia, il confine fra due gruppi.
  readonly cells: readonly [number, number] | null;
}

// Il risultato della ricerca: l'intervallo ufficiale fra due soglie, detto con le famiglie su 100 che
// stanno sotto e sopra. Nessun percentile stimato dentro l'intervallo.
export function placementText(t: Translate, locale: string, data: WealthSnapshot, value: number): PlacementText | null {
  const row = latestThresholds(data);
  if (row === null) return null;
  const w = words(t, locale, data);
  const place = placeWealth(row, value);
  const less = (count: number): PlacementSegment => ({ kind: "less", count, label: t`con meno` });
  const band = (count: number): PlacementSegment => ({ kind: "band", count, label: t`con la tua` });
  const more = (count: number): PlacementSegment => ({ kind: "more", count, label: t`con più` });
  switch (place.kind) {
    case "below": {
      const count = thresholdPercent(place.upper);
      return {
        title: t`${100 - count} famiglie su 100 hanno di più.`,
        lines: [t`La tua è fra le altre ${count}: hanno fino a ${w.euros(row[place.upper])}.`],
        segments: [band(count), more(100 - count)],
        cells: [1, count / 10]
      };
    }
    case "at": {
      const count = thresholdPercent(place.at);
      return {
        title: t`${count} famiglie su 100 hanno fino a questa cifra. Le altre ${100 - count} hanno di più.`,
        lines: [],
        segments: [{ kind: "less", count, label: t`fino a questa cifra` }, more(100 - count)],
        cells: null
      };
    }
    case "between": {
      const lower = thresholdPercent(place.lower);
      const upper = thresholdPercent(place.upper);
      return {
        title: t`${lower} famiglie su 100 hanno meno. ${100 - upper} hanno di più.`,
        lines: [t`In mezzo ce ne sono ${upper - lower}, con la tua: hanno da ${w.integer.format(row[place.lower])} a ${w.euros(row[place.upper])}.`],
        segments: [less(lower), band(upper - lower), more(100 - upper)],
        cells: [lower / 10 + 1, upper / 10]
      };
    }
    case "above": {
      const count = 100 - thresholdPercent(place.lower);
      return {
        title: t`${100 - count} famiglie su 100 hanno meno.`,
        lines: [t`La tua è fra le altre ${count}: hanno oltre ${w.euros(row[place.lower])}.`],
        segments: [less(100 - count), band(count)],
        cells: [thresholdPercent(place.lower) / 10 + 1, 10]
      };
    }
  }
}

// --- Le tabelle dei dettagli ------------------------------------------------------------------------------

export type WealthTable = CardTable;

export interface WealthTables {
  readonly median: WealthTable;
  readonly history: WealthTable;
  readonly shares: WealthTable;
  readonly thresholds: WealthTable;
}

// Le quattro tabelle, dal periodo più recente, con gli stessi numeri delle risposte e dei disegni. Un dato
// che manca è «n.d.», mai zero. La tabella della quarta domanda affianca alla cifra pubblicata quella
// tolti gli aumenti dei prezzi, calcolo del portale, solo per gli anni che l'indice ISTAT copre.
export function wealthTables(t: Translate, locale: string, data: WealthSnapshot, inflation: InflationSnapshot | null = null): WealthTables | null {
  const first = data.series[0];
  const last = data.series.at(-1);
  if (first === undefined || last === undefined) return null;
  const w = words(t, locale, data);
  const missing = t`n.d.`;
  const money = (value: number | null): string => (value === null ? missing : w.integer.format(value));
  const ratio = (row: WealthSeriesRow): string =>
    row.meanWealth === null || row.medianWealth === null || !(row.medianWealth > 0) ? missing : w.decimal.format(row.meanWealth / row.medianWealth);
  const span = t`dal ${w.period(first.year)} al ${w.period(last.year)}`;
  const recent = [...data.series].reverse();
  const panel = wealthPanel(data, inflation);
  const real = panel.real;
  return {
    history: {
      caption:
        real === null || panel.baseYear === null
          ? t`Patrimonio netto a metà delle famiglie (mediana), ${span}, dal più recente, in euro correnti come pubblicati dalla Banca d’Italia.`
          : t`Patrimonio netto a metà delle famiglie (mediana), ${span}, dal più recente: in euro correnti come pubblicati dalla Banca d’Italia e in euro del ${panel.baseYear}, tolti gli aumenti dei prezzi, calcolo del portale con l’indice ISTAT.`,
      head:
        real === null || panel.baseYear === null
          ? [t`Periodo`, t`In euro di ogni anno`]
          : [t`Periodo`, t`In euro di ogni anno`, t`Tolti gli aumenti dei prezzi (euro del ${panel.baseYear})`],
      rows: panel.years
        .map((year, index) => [w.short(year), money(panel.nominal[index] ?? null), ...(real === null ? [] : [money(real[index] ?? null)])])
        .reverse()
    },
    median: {
      caption: t`Patrimonio netto mediano e medio per famiglia, ${span}, dal più recente, in euro correnti come pubblicati dalla Banca d’Italia. Il rapporto fra media e mediana è un calcolo del portale.`,
      head: [t`Periodo`, t`Mediana`, t`Media`, t`Media ÷ mediana`],
      rows: recent.map(row => [w.short(row.year), money(row.medianWealth), money(row.meanWealth), ratio(row)])
    },
    shares: {
      caption: t`Quote del patrimonio netto di tutte le famiglie, ${span}, dal più recente, per cento. Le quote del 10% più ricco e della metà meno ricca sono pubblicate dalla Banca d’Italia; quella del 40% in mezzo è 100 meno le due, un calcolo del portale.`,
      head: [t`Periodo`, t`10% più ricco`, t`Metà meno ricca`, t`40% in mezzo (calcolo del portale)`],
      rows: recent.map(row => {
        const shares = concentrationOf(row);
        return [
          w.short(row.year),
          row.top10Share === null ? missing : w.decimal.format(row.top10Share),
          row.bottom50Share === null ? missing : w.decimal.format(row.bottom50Share),
          shares === null ? missing : w.decimal.format(shares.middle40)
        ];
      })
    },
    thresholds: {
      caption: t`Soglie del patrimonio netto per famiglia pubblicate dalla Banca d’Italia, dal periodo più recente, in euro correnti. Fra p20 e p40 la fonte non pubblica una soglia.`,
      head: [t`Periodo`, ...THRESHOLD_KEYS.map(key => key)],
      rows: [...data.thresholds].reverse().map(row => [w.short(row.year), ...THRESHOLD_KEYS.map(key => w.integer.format(row[key]))])
    }
  };
}
