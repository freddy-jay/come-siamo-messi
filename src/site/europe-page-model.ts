// /europa sul modello A2 (CLAUDE.md, «Il modello A2»), su «Il dato parla da sé» (13 dicembre 2026): «La
// spesa pubblica italiana è più alta che negli altri paesi UE?» risposto con la spesa delle
// amministrazioni pubbliche dell'Italia e dell'UE nello stesso anno, poi tre domande che si seguono,
// ognuna con la sua forma: i 27 paesi (una fila di quadratini in ordine), la storia dal 2000 (una linea)
// e le dieci voci di spesa (righe attorno allo zero, Italia meno UE). Frasi, cifre, larghezze e classi
// escono da qui: le scrive nell'HTML scripts/build-leads.ts, le riscrive il browser all'arrivo dei dati
// (src/site/europe-page.ts) e test/europe-page.test.ts controlla che dicano quello che dice lo
// snapshot. Foglia senza DOM.
//
// Una fonte sola, europe.json nella sua forma compatta (EuropeWireSnapshot, src/site/europe-wire.ts):
// Eurostat gov_10a_exp, settore S13, in % del PIL (PC_GDP), annuale; la spesa totale è la voce TOTAL
// (na_item TE), le dieci funzioni COFOG GF01…GF10. Ogni confronto si fa sull'ultimo anno che hanno tutti
// i paesi confrontati. Nei disegni la percentuale del PIL è detta in euro ogni 100 euro prodotti: la
// stessa cifra pubblicata, con parole che chi legge conosce. Differenze, conteggi degli anni e posto in
// fila sono calcoli del portale, e la pagina lo dice nei dettagli. Nessuna causa: una spesa più alta non
// è un giudizio sulla qualità o sull'efficienza dei servizi.

import { dotStrip, halfWidths, rankPlace, roundedLimit, symmetricLimit, widthStyle } from "./answer-bars.ts";
import { comeVaWords, type ComeVaWords } from "./come-va-model.ts";
import { europeMetricNames } from "./europe-lead.ts";
import { COUNTRIES } from "./europe-model.ts";
import { yearGaps, type YearGap } from "./gap-columns.ts";
import { rankColumns } from "./rank-columns.ts";
import { pairBarsClass } from "./scale-bars.ts";
import { MINUS } from "./text.ts";
import type { EuropeMetric, EuropeWireSeries, EuropeWireSnapshot, Translate } from "./types.ts";

export const ITALY = "IT";
export const EU = "EU27_2020";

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

// --- Domande 1 e 2: la spesa pubblica dei 27 paesi e dell'UE-27 nello stesso anno ----------------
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

// Dove sta l'Italia nella fila dei 27 paesi (posizione da zero) e quali paesi hanno il suo stesso valore.
export function italyPlace(level: LevelFigures): number {
  return level.rows.findIndex(row => row.geo === ITALY);
}

export function levelWith(level: LevelFigures): readonly string[] {
  return level.rows.filter(row => row.geo !== ITALY && row.value === level.italy.value).map(row => row.geo);
}

// --- Domanda 3: la storia dal 2000 ----------------------------------------------------------------
export interface HistoryFigures {
  readonly years: readonly number[];
  readonly italy: readonly (number | null)[];
  readonly eu: readonly (number | null)[];
  // Gli anni con il dato di tutti e due, quanti in cui l'Italia era sotto l'UE-27 (sui valori pubblicati,
  // a un decimale: alla pari non è sotto), il primo e l'ultimo di quegli anni.
  readonly total: number;
  readonly below: number;
  readonly first: number;
  readonly last: number;
  // Il primo degli ultimi anni di fila in cui l'Italia è sopra l'UE-27, fino all'ultimo anno comune
  // compreso: da lì «è sempre sopra». null se nell'ultimo anno comune non lo è.
  readonly aboveSince: number | null;
  // Gli anni comuni prima di aboveSince e quanti di questi con l'Italia sotto l'UE-27.
  readonly before: readonly number[];
  readonly belowBefore: number;
  // Il primo anno con il dato italiano e il primo con il dato dell'UE-27.
  readonly italyFirst: number;
  readonly euFirst: number;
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
  const italyFirst = years.find((_, index) => italy[index] != null);
  const euFirst = years.find((_, index) => eu[index] != null);
  if (first === undefined || last === undefined || italyFirst === undefined || euFirst === undefined) return null;
  const value = (values: readonly (number | null)[], year: number): number => values[years.indexOf(year)] ?? 0;
  const isBelow = (year: number): boolean => value(italy, year) < value(eu, year);
  let aboveSince: number | null = null;
  for (let index = both.length - 1; index >= 0; index -= 1) {
    const year = both[index];
    if (year === undefined || !(value(italy, year) > value(eu, year))) break;
    aboveSince = year;
  }
  const since = aboveSince;
  const before = since === null ? [] : both.filter(year => year < since);
  const breaks = (geo: string): number[] => years.filter(year => observationAt(snapshot, "TOTAL", geo, year).flag.includes("b"));
  return {
    years,
    italy,
    eu,
    total: both.length,
    below: both.filter(isBelow).length,
    first,
    last,
    aboveSince,
    before,
    belowBefore: before.filter(isBelow).length,
    italyFirst,
    euFirst,
    italyOnly: years.filter((year, index) => year > last && italy[index] != null && eu[index] == null),
    breaks: { italy: breaks(ITALY), eu: breaks(EU) }
  };
}

// --- Domanda 4: le funzioni di spesa (COFOG), Italia meno UE-27 -----------------------------------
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
  rows.sort(byGap);
  return { year, rows, headline };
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

// Una differenza in punti con il segno sempre scritto («±0,0 punti» alla pari): per le tabelle.
function points(t: Translate, words: ComeVaWords, value: number): string {
  return t`${words.sign(value)}${words.one.format(Math.abs(value))}\u00a0punti`;
}

// «50,4 €»: la percentuale del PIL che Eurostat pubblica (50,4%), detta in euro ogni 100 euro prodotti.
// È la stessa cifra, non un calcolo: nei disegni chi legge non incontra «% del PIL» né «punti».
function euros(t: Translate, words: ComeVaWords, value: number): string {
  return t`${words.one.format(value)}\u00a0€`;
}

// La distanza dell'Italia dall'UE detta a parole: «1,6 € in più dell’UE». Un numero con il solo segno
// accanto al valore dell'UE si leggeva come una somma.
function gapWords(t: Translate, words: ComeVaWords, gap: number): string {
  const distance = euros(t, words, Math.abs(gap));
  return gap === 0 ? "" : gap > 0 ? t`${distance} in più dell’UE` : t`${distance} in meno dell’UE`;
}

// Il nome di una voce dentro una frase: «protezione sociale», non «Protezione sociale».
function lowerFirst(text: string): string {
  return `${text.charAt(0).toLocaleLowerCase()}${text.slice(1)}`;
}

// Sei nomi della classificazione COFOG non dicono che cosa contengono: sotto il nome, due o tre dei
// loro gruppi ufficiali, con parole di tutti i giorni. Le altre quattro si capiscono dal nome.
export function functionGlosses(t: Translate): Readonly<Record<SpendingFunction, string>> {
  return {
    GF01: t`uffici dello Stato, interessi sul debito`,
    GF02: "",
    GF03: t`polizia, tribunali, carceri`,
    GF04: t`trasporti, energia, agricoltura`,
    GF05: t`rifiuti, fognature, inquinamento`,
    GF06: t`alloggi, acqua, illuminazione delle strade`,
    GF07: "",
    GF08: "",
    GF09: "",
    GF10: t`pensioni, sussidi, assistenza`
  };
}

// La frase d'apertura: Italia e UE nello stesso anno, in euro ogni 100 euro prodotti dal paese.
export function europeLeadSentence(t: Translate, locale: string, snapshot: EuropeWireSnapshot): string | null {
  const level = levelFigures(snapshot);
  if (level === null) return null;
  const words = comeVaWords(t, locale);
  return t`Nel ${level.year} in Italia la spesa pubblica era di ${words.one.format(level.italy.value)}\u00a0euro ogni 100\u00a0euro che il paese produce in un anno (il PIL). Nell’Unione europea (UE) di ${words.one.format(level.eu.value)}\u00a0euro.`;
}

// Il limite della scala da zero dei due punti della prima domanda.
function levelLimit(level: LevelFigures): number {
  return roundedLimit([level.italy.value, level.eu.value]);
}

// I due punti della prima domanda (Italia e UE sulla stessa scala da zero) con la distanza scritta sul
// tratto.
function levelTexts(t: Translate, words: ComeVaWords, level: LevelFigures): Record<string, string> {
  const limit = levelLimit(level);
  return {
    "eu-level-label": t`Italia, ${level.year}: spesa pubblica ogni 100\u00a0euro prodotti`,
    "eu-level-value": euros(t, words, level.italy.value),
    "eu-level-it-value": euros(t, words, level.italy.value),
    "eu-level-eu-value": euros(t, words, level.eu.value),
    "eu-level-gap-value": gapWords(t, words, round1(level.italy.value - level.eu.value)),
    "eu-level-scale-mid": words.tick.format(limit / 2),
    "eu-level-scale-high": t`${words.tick.format(limit)}\u00a0€`
  };
}

// La fila dei 27 paesi: il posto dell'Italia, i due estremi scritti sopra i capi, il nome dell'Italia
// sotto il suo quadratino (tranne quando è già uno dei due estremi).
function rankingTexts(t: Translate, locale: string, words: ComeVaWords, level: LevelFigures): Record<string, string> {
  const count = level.rows.length;
  const top = level.rows[0];
  const bottom = level.rows.at(-1);
  const named = top?.geo !== ITALY && bottom?.geo !== ITALY;
  const name = (geo: string): string => countryName(t, locale, geo);
  const provisional = level.rows.filter(row => row.flag.includes("p")).map(row => name(row.geo));
  const same = levelWith(level);
  return {
    "eu-countries-label": t`Posto dell’Italia fra i ${count} paesi dell’UE, ${level.year}`,
    "eu-countries-value": t`${level.higher + 1}º su ${count}`,
    "eu-rank-key": t`${count} colonne, una per paese: più alta dove la spesa pubblica pesa di più.`,
    "eu-rank-eu-label": t`UE ${euros(t, words, level.eu.value)}`,
    "eu-rank-top-name": top === undefined ? "" : name(top.geo),
    "eu-rank-top-value": top === undefined ? "" : euros(t, words, top.value),
    "eu-rank-bottom-name": bottom === undefined ? "" : name(bottom.geo),
    "eu-rank-bottom-value": bottom === undefined ? "" : euros(t, words, bottom.value),
    "eu-rank-italy-name": named ? name(ITALY) : "",
    "eu-rank-italy-value": named ? euros(t, words, level.italy.value) : "",
    "eu-countries-level": same.length ? t`Alla pari con l’Italia: ${listNames(t, same.map(name))}.` : "",
    "eu-countries-flags": provisional.length ? t`Per Eurostat il dato può ancora cambiare (provvisorio, «p»): ${listNames(t, provisional)}.` : ""
  };
}

// «Nel 2010 e nel 2011 era sotto.»: gli anni comuni prima di quello da cui l'Italia è sempre sopra. Se
// non era sotto in tutti, il conto («era sotto in 9 anni su 11», il contatore concorda); senza anni
// sotto (prima era alla pari) la frase non c'è.
function beforeNote(t: Translate, history: HistoryFigures): string {
  const first = history.before[0];
  const last = history.before.at(-1);
  if (first === undefined || last === undefined || history.belowBefore === 0) return "";
  const count = history.before.length;
  if (history.belowBefore === count)
    return count === 1 ? t`Nel ${first} era sotto.` : count === 2 ? t`Nel ${first} e nel ${last} era sotto.` : t`Dal ${first} al ${last} era sempre sotto.`;
  return history.belowBefore === 1
    ? t`Dal ${first} al ${last} era sotto in 1\u00a0anno su ${count}.`
    : t`Dal ${first} al ${last} era sotto in ${history.belowBefore} anni su ${count}.`;
}

// I due capi delle colonne degli anni: la distanza dall'UE a parole sopra la prima e l'ultima colonna, e i
// due anni sotto, come scala del tempo.
function historyEnds(t: Translate, words: ComeVaWords, gaps: readonly YearGap[]): Record<string, string> {
  const end = (item: YearGap | undefined): string => {
    const gap = item?.gap ?? null;
    return gap === null ? "" : gap === 0 ? t`come l’UE` : gapWords(t, words, gap);
  };
  return {
    "eu-history-first-gap": end(gaps[0]),
    "eu-history-last-gap": end(gaps.at(-1)),
    "eu-history-first-year": gaps[0]?.year ?? "",
    "eu-history-last-year": gaps.at(-1)?.year ?? ""
  };
}

function historyTexts(t: Translate, words: ComeVaWords, history: HistoryFigures): Record<string, string> {
  const later = history.italyOnly.map(year => {
    const value = history.italy[history.years.indexOf(year)];
    return t`${year}: Italia ${value == null ? t`n.d.` : words.percent(value)}`;
  });
  const flagged = [...new Set([...history.breaks.italy, ...history.breaks.eu])].sort((a, b) => a - b);
  // Nei dettagli: da quando c'è il dato dell'UE, gli anni senza colonna, e gli anni con una interruzione
  // di serie.
  const missing = [
    history.italyFirst < history.euFirst
      ? t`L’UE-27 ha il dato dal ${history.euFirst}: gli anni prima hanno solo il dato dell’Italia, non entrano nel conto e non hanno una colonna.`
      : "",
    later.length
      ? t`L’UE-27 non ha ancora un dato dopo il ${history.last} (${later.join("; ")}): quegli anni non hanno una colonna, perché un dato mancante non è uno zero.`
      : "",
    flagged.length ? t`Nel ${flagged.join(", ")} Eurostat segnala un’interruzione di serie (b): i valori prima e dopo non sono del tutto confrontabili.` : ""
  ]
    .filter(Boolean)
    .join(" ");
  const label = t`Italia e UE, dal ${history.first} al ${history.last}`;
  // Tre risposte possibili alla domanda «È sempre stata sopra l’UE?»: sempre; da un certo anno (e prima
  // in quanti anni era sotto); oppure, se nell'ultimo anno comune non è sopra, il conto degli anni sotto.
  if (history.aboveSince === null)
    return {
      "eu-history-label": t`Anni in cui l’Italia era sotto l’UE, dal ${history.first} al ${history.last}`,
      "eu-history-value": t`${history.below} su ${history.total}`,
      "eu-history-note": "",
      "eu-history-missing": missing
    };
  return {
    "eu-history-label": label,
    "eu-history-value": history.aboveSince === history.first ? t`Sempre sopra l’UE` : t`Sopra l’UE dal ${history.aboveSince}`,
    "eu-history-note": beforeNote(t, history),
    "eu-history-missing": missing
  };
}

// Il limite della scala attorno allo zero delle dieci voci.
function functionLimit(functions: FunctionFigures): number {
  return symmetricLimit(functions.rows.map(row => row.gap));
}

// Sotto questa distanza una riga non porta la cifra: i due valori sono arrotondati a un decimale, e una
// differenza di 0,1 sta dentro l'arrotondamento. La barra resta, la cifra è nella tabella dei dettagli.
export const NEAR_GAP = 0.1;

// Gli euro in più o in meno di una riga: «+1,8 €», «−0,7 €»; «quasi come l’UE» fino a 0,1, «come l’UE»
// a zero.
function rowGap(t: Translate, words: ComeVaWords, gap: number): string {
  if (gap === 0) return t`come l’UE`;
  if (Math.abs(gap) < NEAR_GAP + 0.05) return t`quasi come l’UE`;
  return t`${words.sign(gap)}${words.one.format(Math.abs(gap))}\u00a0€`;
}

// Le dieci voci, Italia meno UE: la risposta è la differenza più grande, detta a parole; ogni riga ha il
// nome della voce, che cosa contiene quando il nome non lo dice, e gli euro in più o in meno.
function functionTexts(t: Translate, words: ComeVaWords, functions: FunctionFigures): Record<string, string> {
  const names = europeMetricNames(t);
  const glosses = functionGlosses(t);
  const headline = functions.headline;
  const limit = functionLimit(functions);
  const texts: Record<string, string> = {
    "eu-functions-label": t`La differenza più grande, ${functions.year}: ${lowerFirst(names[headline.code])}`,
    "eu-functions-value": headline.gap === 0 ? t`Come l’UE in ogni voce` : gapWords(t, words, headline.gap),
    "eu-functions-scale-low": `${MINUS}${words.tick.format(limit)}`,
    "eu-functions-scale-high": t`+${words.tick.format(limit)}\u00a0€`
  };
  functions.rows.forEach((row, index) => {
    const key = `eu-function-${String(index + 1)}`;
    texts[`${key}-name`] = names[row.code];
    texts[`${key}-gloss`] = glosses[row.code];
    texts[`${key}-value`] = rowGap(t, words, row.gap);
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
    ...levelTexts(t, words, level),
    ...rankingTexts(t, locale, words, level),
    ...historyTexts(t, words, history),
    ...historyEnds(t, words, historyGaps(snapshot)),
    ...functionTexts(t, words, functions)
  };
}

// Le larghezze di tutti i disegni della pagina, per nome di data-lead-width (vedi europePageTexts): i due
// punti della prima domanda sulla scala da zero, il posto del nome dell'Italia sotto la fila dei paesi,
// le due metà delle righe delle voci sulla scala comune con lo zero al centro (a sinistra le voci sotto
// l'UE-27, a destra quelle sopra).
export function europePageWidths(snapshot: EuropeWireSnapshot): Readonly<Record<string, string>> | null {
  const level = levelFigures(snapshot);
  const functions = functionFigures(snapshot);
  if (level === null || functions === null) return null;
  const strip = dotStrip(level.italy.value, level.eu.value, levelLimit(level));
  const widths: Record<string, string> = {
    "eu-level-eu": widthStyle(strip.reference),
    "eu-level-gap-start": widthStyle(strip.gapStart),
    "eu-level-gap": widthStyle(strip.gap),
    "eu-rank-pick-offset": widthStyle(rankPlace(italyPlace(level), level.rows.length).offset)
  };
  const limit = functionLimit(functions);
  functions.rows.forEach((row, index) => {
    const half = halfWidths(row.gap, limit);
    widths[`eu-function-${String(index + 1)}-negative`] = widthStyle(half.negative);
    widths[`eu-function-${String(index + 1)}-positive`] = widthStyle(half.positive);
  });
  return widths;
}

// Le altezze delle colonne dei paesi e della linea dell'UE, per nome di data-lead-height: tutte sulla
// stessa scala che parte da zero.
export function europePageHeights(snapshot: EuropeWireSnapshot): Readonly<Record<string, string>> | null {
  const level = levelFigures(snapshot);
  const columns =
    level &&
    rankColumns(
      level.rows.map(row => row.value),
      level.eu.value
    );
  if (columns === null) return null;
  return {
    ...Object.fromEntries(columns.heights.map((height, index) => [`eu-rank-cell-${String(index + 1)}`, height])),
    "eu-rank-eu": columns.reference ?? "0%"
  };
}

// Le classi che dipendono dai dati, per nome di data-lead-class: da che parte dell'UE sta l'Italia sui due
// punti, il quadratino dell'Italia nella fila dei paesi (dove sta lo dice lo snapshot) e da che parte sta
// il suo nome.
export function europePageClasses(snapshot: EuropeWireSnapshot): Readonly<Record<string, string>> | null {
  const level = levelFigures(snapshot);
  if (level === null) return null;
  const classes: Record<string, string> = {
    "eu-level-strip": pairBarsClass(level.italy.value, level.eu.value),
    "eu-rank-pick": `rank-strip-pick${rankPlace(italyPlace(level), level.rows.length).end ? " is-end" : ""}`
  };
  level.rows.forEach((row, index) => {
    classes[`eu-rank-cell-${String(index + 1)}`] = `rank-cell${row.geo === ITALY ? " is-answer" : ""}`;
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

// Le colonne della terza domanda: Italia meno UE-27, dal primo all'ultimo anno che hanno tutte e due.
export function historyGaps(snapshot: EuropeWireSnapshot): readonly YearGap[] {
  const series = historySeries(snapshot);
  return series === null ? [] : yearGaps(series.years, series.italy, series.eu);
}
