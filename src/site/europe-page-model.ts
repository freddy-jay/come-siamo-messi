// /europa sul modello A2 (CLAUDE.md, «Il modello A2»): «La spesa pubblica italiana è più alta che negli
// altri paesi UE?» risposto con la spesa delle amministrazioni pubbliche in % del PIL, Italia, UE-27 e gli
// altri paesi nello stesso anno, poi due domande che si seguono (consegna in
// docs/design/developer-handoff, «Europa»): la storia dal 2000 e le voci (funzioni COFOG) in cui si
// concentra la differenza con l'UE-27. Frasi, cifre, larghezze e classi delle barre escono da qui: le
// scrive nell'HTML scripts/build-leads.ts, le riscrive il browser all'arrivo dei dati
// (src/site/europe-page.ts) e test/europe-page.test.ts controlla che dicano quello che dice lo
// snapshot. Foglia senza DOM.
//
// Una fonte sola, europe.json nella sua forma compatta (EuropeWireSnapshot, src/site/europe-wire.ts):
// Eurostat gov_10a_exp, settore S13, in % del PIL (PC_GDP), annuale; la spesa totale è la voce TOTAL
// (na_item TE), le dieci funzioni COFOG GF01…GF10. Ogni confronto si fa sull'ultimo anno che hanno tutti
// i paesi confrontati. Differenze in punti, conteggi degli anni e la scelta delle righe del grafico sono
// calcoli del portale, e la pagina lo dice. Nessuna causa: una quota più alta non è un giudizio sulla
// qualità o sull'efficienza dei servizi.

import { barWidths, halfWidths, roundedLimit, symmetricLimit, widthStyle } from "./answer-bars.ts";
import { comeVaWords, type ComeVaWords } from "./come-va-model.ts";
import { europeMetricNames } from "./europe-lead.ts";
import { COUNTRIES } from "./europe-model.ts";
import { MINUS } from "./text.ts";
import type { EuropeMetric, EuropeWireSeries, EuropeWireSnapshot, Translate } from "./types.ts";

export const ITALY = "IT";
export const EU = "EU27_2020";

// La prima domanda mostra sette paesi e l'UE-27 (la consegna: «8 righe · 27 in tabella»): il paese con
// la quota più alta e quello con la più bassa, Francia, Germania e Spagna (le altre grandi economie
// dell'area euro, la domanda di prima della pagina era «E rispetto ai francesi? Ai tedeschi?»),
// l'Italia e, fino a sette, i paesi più vicini all'Italia in classifica, prima quello sopra. Tutti i 27
// stanno nella tabella dei dettagli.
export const SHOWN_COUNTRIES = 7;
export const PEERS: readonly string[] = ["FR", "DE", "ES"];
// La terza domanda mostra le otto differenze più grandi in valore assoluto; tutte e dieci nella tabella.
export const SHOWN_FUNCTIONS = 8;
export const SPENDING_FUNCTIONS = ["GF01", "GF02", "GF03", "GF04", "GF05", "GF06", "GF07", "GF08", "GF09", "GF10"] as const satisfies readonly EuropeMetric[];
export type SpendingFunction = (typeof SPENDING_FUNCTIONS)[number];

// Un valore pubblicato da Eurostat ha un decimale: le differenze si arrotondano allo stesso decimale, così
// 21,3 − 19,5 fa 1,8 e non 1,8000000000000007.
export function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

// Un'osservazione della forma compatta: il valore (null se manca o non è un numero finito) e la nota di
// qualità di Eurostat («p» provvisorio, «b» discontinuità), stringa vuota se non ce n'è.
export interface Observation {
  readonly value: number | null;
  readonly flag: string;
}

function seriesOf(snapshot: EuropeWireSnapshot, metric: EuropeMetric, geo: string): EuropeWireSeries | undefined {
  return snapshot.series[metric]?.PC_GDP?.[geo];
}

export function observationAt(snapshot: EuropeWireSnapshot, metric: EuropeMetric, geo: string, year: number): Observation {
  const series = seriesOf(snapshot, metric, geo);
  if (series === undefined) return { value: null, flag: "" };
  const value = series.values[year - series.from];
  return { value: typeof value === "number" && Number.isFinite(value) ? value : null, flag: series.flags?.[String(year)] ?? "" };
}

// Gli anni coperti da almeno una delle serie date, dal primo all'ultimo, senza buchi.
export function yearSpan(snapshot: EuropeWireSnapshot, metric: EuropeMetric, geos: readonly string[]): readonly number[] {
  const ends = geos.flatMap(geo => {
    const series = seriesOf(snapshot, metric, geo);
    return series === undefined || series.values.length === 0 ? [] : [[series.from, series.from + series.values.length - 1] as const];
  });
  if (!ends.length) return [];
  const first = Math.min(...ends.map(([from]) => from));
  const last = Math.max(...ends.map(([, to]) => to));
  return Array.from({ length: last - first + 1 }, (_, index) => first + index);
}

// L'ultimo anno in cui tutte le serie date (una grandezza, più paesi) hanno un valore; null se nessuno.
export function lastCommonYear(snapshot: EuropeWireSnapshot, metrics: readonly EuropeMetric[], geos: readonly string[]): number | null {
  const years = metrics.flatMap(metric => yearSpan(snapshot, metric, geos));
  if (!years.length) return null;
  for (let year = Math.max(...years); year >= Math.min(...years); year -= 1)
    if (metrics.every(metric => geos.every(geo => observationAt(snapshot, metric, geo, year).value !== null))) return year;
  return null;
}

// --- Domanda 1: la spesa pubblica dei 27 paesi e dell'UE-27 nello stesso anno ---------------------
export interface CountryRow {
  readonly geo: string;
  readonly value: number;
  readonly flag: string;
}

export interface LevelFigures {
  readonly year: number;
  // I 27 paesi dalla quota più alta alla più bassa; a parità di valore, in ordine di sigla.
  readonly rows: readonly CountryRow[];
  readonly italy: CountryRow;
  readonly eu: CountryRow;
  // Quanti altri paesi hanno una quota più alta di quella italiana (sui valori pubblicati, a un decimale:
  // alla pari non è più alta).
  readonly higher: number;
}

const byValue = (a: CountryRow, b: CountryRow): number => b.value - a.value || (a.geo === EU ? 1 : 0) - (b.geo === EU ? 1 : 0) || a.geo.localeCompare(b.geo);

// L'ultimo anno che hanno tutti i 27 paesi e l'UE-27: se un paese non ha ancora l'ultimo anno, il
// confronto resta su quello prima per tutti, perché paesi di anni diversi non si mettono in fila.
export function levelFigures(snapshot: EuropeWireSnapshot): LevelFigures | null {
  if (!COUNTRIES.includes(ITALY)) return null;
  const year = lastCommonYear(snapshot, ["TOTAL"], [...COUNTRIES, EU]);
  if (year === null) return null;
  const row = (geo: string): CountryRow | null => {
    const cell = observationAt(snapshot, "TOTAL", geo, year);
    return cell.value === null ? null : { geo, value: cell.value, flag: cell.flag };
  };
  const rows = COUNTRIES.map(row).filter((item): item is CountryRow => item !== null);
  const italy = rows.find(item => item.geo === ITALY);
  const eu = row(EU);
  if (italy === undefined || eu === null) return null;
  rows.sort(byValue);
  return { year, rows, italy, eu, higher: rows.filter(item => item.value > italy.value).length };
}

export interface ShownCountries {
  // Le otto righe del grafico, dalla quota più alta: sette paesi e l'UE-27 al suo posto.
  readonly rows: readonly CountryRow[];
  readonly highest: string;
  readonly lowest: string;
  readonly peers: readonly string[];
  // I paesi entrati come vicini dell'Italia in classifica.
  readonly neighbours: readonly string[];
}

export function shownCountries(level: LevelFigures): ShownCountries {
  const ranked = level.rows;
  const highest = ranked[0]?.geo ?? ITALY;
  const lowest = ranked.at(-1)?.geo ?? ITALY;
  const peers = PEERS.filter(geo => ranked.some(row => row.geo === geo));
  const picked = new Set<string>([highest, lowest, ITALY, ...peers]);
  const neighbours: string[] = [];
  const at = ranked.findIndex(row => row.geo === ITALY);
  for (let step = 1; picked.size < SHOWN_COUNTRIES && step < ranked.length; step += 1) {
    for (const index of [at - step, at + step]) {
      const geo = ranked[index]?.geo;
      if (geo === undefined || picked.has(geo) || picked.size >= SHOWN_COUNTRIES) continue;
      picked.add(geo);
      neighbours.push(geo);
    }
  }
  const rows = [...ranked.filter(row => picked.has(row.geo)), level.eu].sort(byValue);
  return { rows, highest, lowest, peers, neighbours };
}

// --- Domanda 2: la storia dal 2000 ----------------------------------------------------------------
export interface HistoryFigures {
  readonly years: readonly number[];
  readonly italy: readonly (number | null)[];
  readonly eu: readonly (number | null)[];
  // Gli anni con il dato di tutti e due, quanti in cui l'Italia era sopra l'UE-27 (alla pari non è
  // sopra), il primo e l'ultimo di quegli anni.
  readonly total: number;
  readonly above: number;
  readonly first: number;
  readonly last: number;
  // L'Italia meno l'UE-27, in punti, nell'ultimo anno comune.
  readonly gap: number;
  // Il primo anno con il dato dell'UE-27 e il valore italiano più alto della serie (a parità il primo).
  readonly euFirst: number;
  readonly peak: { readonly year: number; readonly value: number };
  // Gli anni dopo l'ultimo comune in cui c'è solo il dato italiano.
  readonly italyOnly: readonly number[];
  // Gli anni in cui Eurostat segna una discontinuità («b») nella serie italiana o in quella dell'UE-27:
  // la linea si interrompe lì, il punto resta.
  readonly breaks: { readonly italy: readonly number[]; readonly eu: readonly number[] };
}

export function historyFigures(snapshot: EuropeWireSnapshot): HistoryFigures | null {
  const years = yearSpan(snapshot, "TOTAL", [ITALY, EU]);
  const at = (geo: string): (number | null)[] => years.map(year => observationAt(snapshot, "TOTAL", geo, year).value);
  const italy = at(ITALY);
  const eu = at(EU);
  const both = years.filter((_, index) => italy[index] != null && eu[index] != null);
  const first = both[0];
  const last = both.at(-1);
  const euFirst = years.find((_, index) => eu[index] != null);
  if (first === undefined || last === undefined || euFirst === undefined) return null;
  const value = (values: readonly (number | null)[], year: number): number => values[years.indexOf(year)] ?? 0;
  const peak = years.reduce<{ readonly year: number; readonly value: number } | null>((best, year, index) => {
    const point = italy[index];
    return point != null && (best === null || point > best.value) ? { year, value: point } : best;
  }, null);
  if (peak === null) return null;
  const breaks = (geo: string): number[] => years.filter(year => observationAt(snapshot, "TOTAL", geo, year).flag.includes("b"));
  return {
    years,
    italy,
    eu,
    total: both.length,
    above: both.filter(year => value(italy, year) > value(eu, year)).length,
    first,
    last,
    gap: round1(value(italy, last) - value(eu, last)),
    euFirst,
    peak,
    italyOnly: years.filter((year, index) => year > last && italy[index] != null && eu[index] == null),
    breaks: { italy: breaks(ITALY), eu: breaks(EU) }
  };
}

// --- Domanda 3: le funzioni di spesa (COFOG), Italia meno UE-27 -----------------------------------
export interface FunctionRow {
  readonly code: SpendingFunction;
  readonly italy: Observation;
  readonly eu: Observation;
  // Italia meno UE-27 in punti di PIL, sulle cifre pubblicate.
  readonly gap: number;
}

export interface FunctionFigures {
  readonly year: number;
  // Le dieci voci, dalla differenza più alta alla più bassa; a parità, nell'ordine dei codici COFOG.
  readonly rows: readonly FunctionRow[];
  // Le otto del grafico (le differenze più grandi in valore assoluto), nello stesso ordine.
  readonly shown: readonly FunctionRow[];
  // La voce della risposta: la differenza più grande in valore assoluto (a parità quella sopra l'UE-27,
  // poi il codice).
  readonly headline: FunctionRow;
}

const byCode = (a: FunctionRow, b: FunctionRow): number => SPENDING_FUNCTIONS.indexOf(a.code) - SPENDING_FUNCTIONS.indexOf(b.code);
const byGap = (a: FunctionRow, b: FunctionRow): number => b.gap - a.gap || byCode(a, b);
const bySize = (a: FunctionRow, b: FunctionRow): number => Math.abs(b.gap) - Math.abs(a.gap) || b.gap - a.gap || byCode(a, b);

// L'ultimo anno in cui l'Italia e l'UE-27 hanno tutte e dieci le voci.
export function functionFigures(snapshot: EuropeWireSnapshot): FunctionFigures | null {
  const year = lastCommonYear(snapshot, SPENDING_FUNCTIONS, [ITALY, EU]);
  if (year === null) return null;
  const rows: FunctionRow[] = SPENDING_FUNCTIONS.map(code => {
    const italy = observationAt(snapshot, code, ITALY, year);
    const eu = observationAt(snapshot, code, EU, year);
    return { code, italy, eu, gap: round1((italy.value ?? 0) - (eu.value ?? 0)) };
  });
  const headline = [...rows].sort(bySize)[0];
  if (headline === undefined) return null;
  const shownCodes = new Set(
    [...rows]
      .sort(bySize)
      .slice(0, SHOWN_FUNCTIONS)
      .map(row => row.code)
  );
  rows.sort(byGap);
  return { year, rows, shown: rows.filter(row => shownCodes.has(row.code)), headline };
}

// --- Le parole ------------------------------------------------------------------------------------
// Il nome di un paese nella lingua della pagina (EL è la Grecia per Eurostat, GR per lo standard).
export function countryName(t: Translate, locale: string, geo: string): string {
  if (geo === EU) return t`UE-27`;
  return new Intl.DisplayNames([locale], { type: "region" }).of(geo === "EL" ? "GR" : geo) ?? geo;
}

function listNames(t: Translate, names: readonly string[]): string {
  if (names.length <= 1) return names.join("");
  return t`${names.slice(0, -1).join(", ")} e ${names.at(-1) ?? ""}`;
}

// Una differenza in punti con il segno sempre scritto («±0,0 punti» alla pari).
function points(t: Translate, words: ComeVaWords, value: number): string {
  return t`${words.sign(value)}${words.one.format(Math.abs(value))}\u00a0punti`;
}

// Il nome di una voce dentro una frase: «protezione sociale», non «Protezione sociale».
function lowerFirst(text: string): string {
  return `${text.charAt(0).toLocaleLowerCase()}${text.slice(1)}`;
}

// Un valore della prima domanda con il segno del dato provvisorio («57,3% (p)»).
function flagged(words: ComeVaWords, value: number, flag: string): string {
  return flag ? `${words.percent(value)} (${flag})` : words.percent(value);
}

// La frase d'apertura: Italia e UE-27 nello stesso anno, con la stessa definizione.
export function europeLeadSentence(t: Translate, locale: string, snapshot: EuropeWireSnapshot): string | null {
  const level = levelFigures(snapshot);
  if (level === null) return null;
  const words = comeVaWords(t, locale);
  return t`Nel ${level.year} la spesa delle amministrazioni pubbliche era ${words.thePercent(level.italy.value)} del prodotto interno lordo (PIL) in Italia e ${words.thePercent(level.eu.value)} nell’UE-27. Stesso anno e stessa definizione per tutti i paesi.`;
}

function levelTexts(t: Translate, locale: string, words: ComeVaWords, level: LevelFigures): Record<string, string> {
  const gap = round1(level.italy.value - level.eu.value);
  const amount = words.one.format(Math.abs(gap));
  const others = level.rows.length - 1;
  const position =
    level.higher === 0
      ? t`Nessuno degli altri ${others} paesi ha una quota più alta.`
      : level.higher === 1
        ? t`Un solo paese su ${others} ha una quota più alta.`
        : t`${level.higher} degli altri ${others} paesi hanno una quota più alta.`;
  const shown = shownCountries(level);
  const name = (geo: string): string => countryName(t, locale, geo);
  const provisional = shown.rows.filter(row => row.flag.includes("p")).map(row => name(row.geo));
  const texts: Record<string, string> = {
    "eu-level-label": t`Spesa pubblica in Italia in rapporto al PIL, ${level.year}`,
    "eu-level-value": words.percent(level.italy.value),
    "eu-level-note": `${
      gap > 0
        ? t`Nell’UE-27 ${words.thePercent(level.eu.value)}: l’Italia è ${amount}\u00a0punti percentuali sopra.`
        : gap < 0
          ? t`Nell’UE-27 ${words.thePercent(level.eu.value)}: l’Italia è ${amount}\u00a0punti percentuali sotto.`
          : t`Nell’UE-27 la stessa quota, ${words.percent(level.eu.value)}.`
    } ${position}`,
    "eu-level-title": t`Spesa pubblica, % del PIL, ${level.year}: ${shown.rows.length - 1} paesi su ${level.rows.length} e l’UE-27`,
    "eu-level-selection": `${t`Nel grafico: la quota più alta (${name(shown.highest)}) e la più bassa (${name(shown.lowest)}), ${listNames(t, shown.peers.map(name))}, l’Italia`}${
      shown.neighbours.length ? t` e i paesi più vicini all’Italia in classifica (${listNames(t, shown.neighbours.map(name))})` : ""
    }${t`, con l’UE-27 al suo posto. Tutti i ${level.rows.length} paesi sono nella tabella dei dettagli.`}`,
    "eu-level-flags": provisional.length
      ? t`Dato provvisorio (p) secondo Eurostat: ${listNames(t, provisional)}.`
      : t`Nessuno dei dati del grafico è segnato come provvisorio da Eurostat.`
  };
  shown.rows.forEach((row, index) => {
    texts[`eu-level-${String(index + 1)}-name`] = name(row.geo);
    texts[`eu-level-${String(index + 1)}-value`] = flagged(words, row.value, row.flag);
  });
  return texts;
}

function historyTexts(t: Translate, words: ComeVaWords, history: HistoryFigures): Record<string, string> {
  const amount = words.one.format(Math.abs(history.gap));
  const now =
    history.gap > 0
      ? t`Nel ${history.last} l’Italia era ${amount}\u00a0punti percentuali sopra.`
      : history.gap < 0
        ? t`Nel ${history.last} l’Italia era ${amount}\u00a0punti percentuali sotto.`
        : t`Nel ${history.last} erano alla pari.`;
  const start = history.years[0];
  const before =
    start !== undefined && start < history.euFirst
      ? ` ${t`L’UE-27 ha il dato dal ${history.euFirst}: prima c’è solo la linea dell’Italia, e quegli anni non entrano nel conto.`}`
      : "";
  const later = history.italyOnly.map(year => {
    const value = history.italy[history.years.indexOf(year)];
    return t`${year}: Italia ${value == null ? t`n.d.` : words.percent(value)}`;
  });
  const missing = later.length
    ? ` ${t`L’UE-27 non ha ancora un dato dopo il ${history.last} (${later.join("; ")}): sul grafico la sua linea si ferma, non scende a zero.`}`
    : "";
  return {
    "eu-history-label": t`Anni in cui la spesa pubblica italiana era sopra quella dell’UE-27, dal ${history.first} al ${history.last}`,
    "eu-history-value": t`${history.above} su ${history.total}`,
    "eu-history-note": `${now}${before}${missing} ${t`Il valore italiano più alto della serie è del ${history.peak.year}: ${words.percent(history.peak.value)} del PIL.`}`
  };
}

function functionTexts(t: Translate, words: ComeVaWords, functions: FunctionFigures): Record<string, string> {
  const names = europeMetricNames(t);
  const headline = functions.headline;
  const sameSide = functions.rows.filter(row => row.code !== headline.code && Math.sign(row.gap) === Math.sign(headline.gap) && row.gap !== 0);
  const next = [...sameSide].sort(bySize)[0];
  const otherSide = functions.rows.filter(row => row.gap !== 0 && Math.sign(row.gap) !== Math.sign(headline.gap));
  const extreme = otherSide.length ? Math.max(...otherSide.map(row => Math.abs(row.gap))) : 0;
  const group = otherSide.filter(row => Math.abs(row.gap) === extreme).sort(byCode);
  const groupNames = listNames(
    t,
    group.map(row => lowerFirst(names[row.code]))
  );
  // Nella nota le distanze si dicono a parole («0,7 punti in meno»): le cifre con il segno sono quelle
  // delle righe, e la stessa cifra non si ripete tre volte nella scheda (SITO-74).
  const amount = (value: number): string =>
    value > 0 ? t`${words.one.format(value)}\u00a0punti in più` : t`${words.one.format(Math.abs(value))}\u00a0punti in meno`;
  const each = group.length > 1 ? t` ciascuna` : "";
  const parts = [
    next === undefined ? "" : t`Poi ${lowerFirst(names[next.code])}, ${amount(next.gap)}.`,
    group.length === 0
      ? headline.gap > 0
        ? t`Nessuna voce sotto l’UE-27.`
        : t`Nessuna voce sopra l’UE-27.`
      : headline.gap > 0
        ? t`Sotto l’UE-27 soprattutto ${groupNames}, ${amount(group[0]?.gap ?? 0)}${each}.`
        : t`Sopra l’UE-27 soprattutto ${groupNames}, ${amount(group[0]?.gap ?? 0)}${each}.`,
    t`Differenze nella quota sul PIL, non nella qualità dei servizi.`
  ];
  const limit = symmetricLimit(functions.shown.map(row => row.gap));
  const texts: Record<string, string> = {
    "eu-functions-label": t`${names[headline.code]}, Italia meno UE-27, in punti di PIL, ${functions.year}`,
    "eu-functions-value": points(t, words, headline.gap),
    "eu-functions-note": parts.filter(Boolean).join(" "),
    "eu-functions-title": t`Italia meno UE-27, per voce, punti di PIL, ${functions.year}: le ${functions.shown.length} differenze più grandi su ${functions.rows.length}`,
    "eu-functions-scale-low": `${MINUS}${words.tick.format(limit)}`,
    "eu-functions-scale-high": `+${words.tick.format(limit)}`
  };
  functions.shown.forEach((row, index) => {
    texts[`eu-function-${String(index + 1)}-name`] = names[row.code];
    texts[`eu-function-${String(index + 1)}-value`] = points(t, words, row.gap);
  });
  return texts;
}

// Tutte le scritte della pagina, per nome di data-lead: le scrive nell'HTML scripts/build-leads.ts e le
// riscrive il browser all'arrivo dei dati (src/site/europe-page.ts), con la stessa funzione.
export function europePageTexts(t: Translate, locale: string, snapshot: EuropeWireSnapshot): Readonly<Record<string, string>> | null {
  const words = comeVaWords(t, locale);
  const lead = europeLeadSentence(t, locale, snapshot);
  const level = levelFigures(snapshot);
  const history = historyFigures(snapshot);
  const functions = functionFigures(snapshot);
  if (lead === null || level === null || history === null || functions === null) return null;
  return {
    "eu-lead": lead,
    ...levelTexts(t, locale, words, level),
    "eu-level-scale-high": t`${words.tick.format(levelLimit(level))}% del PIL`,
    ...historyTexts(t, words, history),
    ...functionTexts(t, words, functions)
  };
}

// Il limite della scala da zero della prima domanda: contiene tutti i 27 paesi e l'UE-27, non solo le
// righe mostrate, così la scala non cambia se cambia la selezione.
function levelLimit(level: LevelFigures): number {
  return roundedLimit([level.eu.value, ...level.rows.map(row => row.value)]);
}

// Le larghezze di tutte le barre della pagina, per nome di data-lead-width (vedi europePageTexts): le
// otto righe della prima domanda sulla scala da zero, le otto differenze della terza sulla scala
// simmetrica attorno allo zero, una mezza barra a sinistra per le voci sotto l'UE-27 e una a destra
// per quelle sopra.
export function europePageWidths(snapshot: EuropeWireSnapshot): Readonly<Record<string, string>> | null {
  const level = levelFigures(snapshot);
  const functions = functionFigures(snapshot);
  if (level === null || functions === null) return null;
  const widths: Record<string, string> = {};
  barWidths(
    shownCountries(level).rows.map(row => row.value),
    levelLimit(level)
  ).forEach((width, index) => {
    widths[`eu-level-${String(index + 1)}`] = widthStyle(width);
  });
  const limit = symmetricLimit(functions.shown.map(row => row.gap));
  functions.shown.forEach((row, index) => {
    const half = halfWidths(row.gap, limit);
    widths[`eu-function-${String(index + 1)}-negative`] = widthStyle(half.negative);
    widths[`eu-function-${String(index + 1)}-positive`] = widthStyle(half.positive);
  });
  return widths;
}

// Le classi delle barre della prima domanda, per nome di data-lead-class: l'Italia in primario (la
// risposta), l'UE-27 a righe (un aggregato, non un paese), gli altri paesi in grigio. Dove sta ogni
// riga lo dice lo snapshot.
export function europePageClasses(snapshot: EuropeWireSnapshot): Readonly<Record<string, string>> | null {
  const level = levelFigures(snapshot);
  if (level === null) return null;
  const classes: Record<string, string> = {};
  shownCountries(level).rows.forEach((row, index) => {
    classes[`eu-level-${String(index + 1)}`] = `bar-row-bar ${row.geo === ITALY ? "is-answer" : row.geo === EU ? "is-aggregate" : "is-context"}`;
  });
  return classes;
}

// --- Le tabelle dei dettagli ----------------------------------------------------------------------
export interface EuropeTable {
  readonly caption: string;
  readonly head: readonly string[];
  readonly rows: readonly (readonly string[])[];
}

export interface EuropeTables {
  readonly countries: EuropeTable;
  readonly history: EuropeTable;
  readonly functions: EuropeTable;
}

// Le tre tabelle, con gli stessi numeri delle barre e del grafico: tutti i 27 paesi con l'UE-27, tutti
// gli anni dal più recente (un anno senza dato è «n.d.», non zero), tutte e dieci le voci.
export function europeTables(t: Translate, locale: string, snapshot: EuropeWireSnapshot): EuropeTables | null {
  const words = comeVaWords(t, locale);
  const level = levelFigures(snapshot);
  const history = historyFigures(snapshot);
  const functions = functionFigures(snapshot);
  if (level === null || history === null || functions === null) return null;
  const names = europeMetricNames(t);
  const cell = (observation: Observation): string =>
    observation.value === null
      ? t`n.d.`
      : observation.flag
        ? `${words.one.format(observation.value)} (${observation.flag})`
        : words.one.format(observation.value);
  return {
    countries: {
      caption: t`Spesa delle amministrazioni pubbliche dei 27 paesi UE nel ${level.year}, % del PIL (Eurostat), dalla quota più alta: la prima è la più alta, non la migliore. L’UE-27, in fondo, è un aggregato e non entra nell’ordine. (p): dato provvisorio.`,
      head: [t`Paese`, t`% del PIL`],
      rows: [...level.rows, level.eu].map(row => [countryName(t, locale, row.geo), cell(row)])
    },
    history: {
      caption: t`Spesa pubblica, % del PIL (Eurostat); la differenza, Italia meno UE-27 in punti, è un calcolo del portale. Dall’anno più recente; «n.d.»: dato non pubblicato.`,
      head: [t`Anno`, t`Italia`, t`UE-27`, t`Differenza`],
      rows: [...history.years].reverse().map(year => {
        const a = observationAt(snapshot, "TOTAL", ITALY, year);
        const b = observationAt(snapshot, "TOTAL", EU, year);
        return [String(year), cell(a), cell(b), a.value === null || b.value === null ? t`n.d.` : points(t, words, round1(a.value - b.value))];
      })
    },
    functions: {
      caption: t`Spesa pubblica per voce (funzioni COFOG) nel ${functions.year}, % del PIL (Eurostat), e la differenza Italia meno UE-27 in punti: calcolo del portale. Dalla differenza più alta.`,
      head: [t`Voce`, t`Italia`, t`UE-27`, t`Differenza`],
      rows: functions.rows.map(row => [names[row.code], cell(row.italy), cell(row.eu), points(t, words, row.gap)])
    }
  };
}

// Le serie del grafico della seconda domanda: tutti gli anni, Italia e UE-27, null dove manca il dato.
export interface HistorySeries {
  readonly years: readonly string[];
  readonly italy: readonly (number | null)[];
  readonly eu: readonly (number | null)[];
  readonly breaks: { readonly italy: readonly number[]; readonly eu: readonly number[] };
}

export function historySeries(snapshot: EuropeWireSnapshot): HistorySeries | null {
  const history = historyFigures(snapshot);
  return history === null ? null : { years: history.years.map(String), italy: history.italy, eu: history.eu, breaks: history.breaks };
}

// I tratti di una linea: la serie si spezza in ogni anno con la discontinuità («b»), che apre il tratto
// nuovo; ogni tratto ha null fuori dai suoi anni, così i due tratti non si collegano e nessun punto si
// perde.
export function lineSegments(years: readonly string[], values: readonly (number | null)[], breaks: readonly number[]): readonly (readonly (number | null)[])[] {
  const cuts = breaks.map(year => years.indexOf(String(year))).filter(index => index > 0);
  const starts = [0, ...cuts].sort((a, b) => a - b);
  return starts.map((start, position) => {
    const end = starts[position + 1] ?? values.length;
    return values.map((value, index) => (index >= start && index < end ? value : null));
  });
}
