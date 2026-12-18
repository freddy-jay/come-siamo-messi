// /pressione-fiscale sul modello A2 (CLAUDE.md, «Il modello A2»), su «Il dato parla da sé» (13 dicembre
// 2026): «Quanto pesano tasse e contributi sul PIL?» risposto con la pressione fiscale dell'Italia e
// dell'UE nello stesso anno, poi quattro domande che si seguono, ognuna con la sua forma: la storia dal
// 1995 (una linea), i 27 paesi (una fila di quadratini in ordine), i periodi dei governi (righe attorno
// allo zero) e le imposte sui redditi delle società (due punti su una scala). Frasi, cifre, larghezze e
// classi escono da qui: le scrive nell'HTML scripts/build-leads.ts, le riscrive il browser all'arrivo
// dei dati (src/site/tax-burden-page.ts) e test/leads.test.ts controlla che dicano quello che dice lo
// snapshot. Foglia senza DOM.
//
// Una fonte sola, come-va.json: Eurostat gov_10a_taxag, settore S13, in % del PIL (PC_GDP), annuale. La
// pressione fiscale è la voce D2_D5_D91_D61_M_D995 (imposte e contributi sociali), per i 27 paesi e
// l'UE-27 (blocco taxes); le imposte sui redditi delle società sono la voce D51B_C2, per Italia,
// Germania, Francia, Spagna e UE-27 (blocco corporateTaxes). Ogni confronto si fa sull'ultimo anno che
// hanno tutti i paesi confrontati. Nei disegni la percentuale del PIL è detta in euro ogni 100 euro
// prodotti: la stessa cifra pubblicata, con parole che chi legge conosce. Distanze, conteggi degli anni
// e periodi dei governi sono calcoli del portale, e la pagina lo dice nei dettagli. I periodi dei
// governi descrivono variazioni osservate: nessuna causa, nessuna classifica, nessuna variazione
// riportata a un anno.

import { countryName as regionName } from "./country-name.ts";
import type { CardTable } from "./card-table.ts";
import { dotStrip, gdpLimit, halfWidths, roundedLimit, symmetricLimit, widthStyle } from "./answer-bars.ts";
import { comeVaWords, date, DAY, type ComeVaWords } from "./come-va-model.ts";
import { yearGaps, type YearGap } from "./gap-columns.ts";
import { rankBarClass, rankBarWidths, rankBars } from "./rank-bars.ts";
import { pairBarsClass } from "./scale-bars.ts";
import { MINUS } from "./text.ts";
import { CORPORATE_TAX_GEOS, type ComeVaSnapshot, type CorporateTaxGeo, type Government, type Translate } from "./types.ts";

export const ITALY = "IT";
export const EU = "EU27_2020";

// I paesi sono le sigle di due lettere; EU27_2020 ed EA21 sono aggregati.
const isCountry = (geo: string): boolean => /^[A-Z]{2}$/.test(geo);

// Un valore pubblicato da Eurostat ha un decimale: le differenze si arrotondano allo stesso decimale, così
// 42,2 − 40,0 fa 2,2 e non 2,2000000000000028.
export function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function taxSeries(snapshot: ComeVaSnapshot, geo: string): readonly (number | null)[] {
  return snapshot.taxes.series[geo] ?? [];
}

// L'ultimo anno (posizione in years) in cui tutte le serie date hanno un dato, -1 se nessuno.
export function lastCommon(lines: readonly (readonly (number | null)[])[], count: number): number {
  for (let index = count - 1; index >= 0; index -= 1) if (lines.every(line => line[index] != null)) return index;
  return -1;
}

// L'ultimo anno con un dato, fino a until compreso (-1 se nessuno): il dato annuale «non successivo» a una
// data.
export function lastObservedUntil(values: readonly (number | null)[], until: number): number {
  for (let index = Math.min(until, values.length - 1); index >= 0; index -= 1) if (values[index] != null) return index;
  return -1;
}

// --- Domanda 1: Italia e UE-27 nello stesso anno --------------------------------------------------
export interface LevelFigures {
  readonly index: number;
  readonly year: string;
  readonly italy: number;
  readonly eu: number;
}

export function levelFigures(snapshot: ComeVaSnapshot): LevelFigures | null {
  const italy = taxSeries(snapshot, ITALY);
  const eu = taxSeries(snapshot, EU);
  const index = lastCommon([italy, eu], snapshot.taxes.years.length);
  const year = snapshot.taxes.years[index];
  const a = italy[index];
  const b = eu[index];
  return year === undefined || a == null || b == null ? null : { index, year, italy: a, eu: b };
}

// --- Domanda 2: la storia dal 1995 ----------------------------------------------------------------
export interface HistoryFigures {
  // Gli anni con il dato di tutti e due, quanti in cui l'Italia era sotto l'UE-27 (sui valori pubblicati,
  // a un decimale: alla pari non è sotto), il primo e l'ultimo di quegli anni.
  readonly total: number;
  readonly below: number;
  readonly first: number;
  readonly last: number;
  // L'Italia meno l'UE-27, in punti, nell'ultimo anno comune.
  readonly gap: number;
  // Gli anni dopo l'ultimo comune in cui c'è solo il dato italiano (l'UE-27 non è ancora pubblicata).
  readonly italyOnly: readonly number[];
  // Il primo degli ultimi anni di fila in cui l'Italia è sopra l'UE-27 (posizione in years), fino
  // all'ultimo anno comune compreso: da lì «è sempre sopra». null se nell'ultimo anno comune non lo è.
  readonly aboveSince: number | null;
}

export function historyFigures(snapshot: ComeVaSnapshot): HistoryFigures | null {
  const italy = taxSeries(snapshot, ITALY);
  const eu = taxSeries(snapshot, EU);
  const both = snapshot.taxes.years.map((_, index) => index).filter(index => italy[index] != null && eu[index] != null);
  const first = both[0];
  const last = both.at(-1);
  if (first === undefined || last === undefined) return null;
  const below = both.filter(index => (italy[index] ?? 0) < (eu[index] ?? 0)).length;
  const italyOnly = snapshot.taxes.years.map((_, index) => index).filter(index => index > last && italy[index] != null && eu[index] == null);
  let aboveSince: number | null = null;
  for (let at = both.length - 1; at >= 0; at -= 1) {
    const index = both[at];
    if (index === undefined || !((italy[index] ?? 0) > (eu[index] ?? 0))) break;
    aboveSince = index;
  }
  return { total: both.length, below, first, last, gap: round1((italy[last] ?? 0) - (eu[last] ?? 0)), italyOnly, aboveSince };
}

// --- Domanda 3: i 27 paesi ------------------------------------------------------------------------
export interface CountryRow {
  readonly geo: string;
  readonly value: number;
}

export interface CountryRanking {
  readonly index: number;
  readonly year: string;
  // Dal rapporto più alto al più basso; a parità di valore, in ordine di sigla.
  readonly rows: readonly CountryRow[];
  readonly italy: number;
  readonly eu: number;
  // Quanti altri paesi hanno un rapporto più alto di quello italiano, e quali sono alla pari.
  readonly higher: number;
  readonly level: readonly string[];
}

// Tutti i paesi UE sull'ultimo anno che hanno tutti, con l'UE-27 (la linea di riferimento) nello stesso
// anno. L'UE-27 e l'area euro non entrano nella classifica.
export function countryRanking(snapshot: ComeVaSnapshot): CountryRanking | null {
  const countries = snapshot.geographies.filter(isCountry);
  if (!countries.includes(ITALY)) return null;
  const index = lastCommon(
    [...countries, EU].map(geo => taxSeries(snapshot, geo)),
    snapshot.taxes.years.length
  );
  const year = snapshot.taxes.years[index];
  const eu = taxSeries(snapshot, EU)[index];
  if (year === undefined || eu == null) return null;
  const rows: CountryRow[] = [];
  for (const geo of countries) {
    const value = taxSeries(snapshot, geo)[index];
    if (value == null) return null;
    rows.push({ geo, value });
  }
  rows.sort((a, b) => b.value - a.value || a.geo.localeCompare(b.geo));
  const italy = rows.find(row => row.geo === ITALY)?.value ?? 0;
  return {
    index,
    year,
    rows,
    italy,
    eu,
    higher: rows.filter(row => row.value > italy).length,
    level: rows.filter(row => row.geo !== ITALY && row.value === italy).map(row => row.geo)
  };
}

// --- Domanda 4: i periodi dei governi -------------------------------------------------------------
export interface GovernmentChange {
  readonly government: Government;
  // Gli anni confrontati (posizioni in years): l'ultimo dato non successivo all'anno solare
  // dell'insediamento e l'ultimo non successivo all'anno solare della fine (per il governo in carica,
  // l'ultimo pubblicato). -1 se la serie non li ha.
  readonly from: number;
  readonly to: number;
  readonly partial: boolean;
  // La durata in mesi, dalle date della Presidenza del Consiglio (per il governo in carica fino alla fine
  // dell'ultimo anno con il dato): distinta dagli anni confrontati.
  readonly months: number;
  // La fine contata nella durata, in millisecondi (esclusa).
  readonly until: number;
  // Il rapporto all'inizio e alla fine, e la variazione in punti; null se il periodo non ha due anni.
  readonly start: number | null;
  readonly end: number | null;
  readonly change: number | null;
}

const MONTH_DAYS = 365.25 / 12;

function yearIndex(snapshot: ComeVaSnapshot, isoDate: string): number {
  const year = Number(isoDate.slice(0, 4));
  let found = -1;
  snapshot.taxes.years.forEach((key, index) => {
    if (Number(key) <= year) found = index;
  });
  return found;
}

export function governmentChanges(snapshot: ComeVaSnapshot): readonly GovernmentChange[] {
  const italy = taxSeries(snapshot, ITALY);
  const latest = lastObservedUntil(italy, italy.length - 1);
  return snapshot.governments.map(government => {
    const partial = government.end === null;
    const from = lastObservedUntil(italy, yearIndex(snapshot, government.start));
    const to = government.end === null ? latest : lastObservedUntil(italy, yearIndex(snapshot, government.end));
    const lastYear = Number(snapshot.taxes.years[to] ?? government.start.slice(0, 4));
    const until = government.end === null ? Date.UTC(lastYear + 1, 0, 1) : date(government.end);
    const start = from >= 0 ? (italy[from] ?? null) : null;
    const end = to >= 0 ? (italy[to] ?? null) : null;
    const measurable = start !== null && end !== null && to > from;
    return {
      government,
      from,
      to,
      partial,
      months: Math.max(0, Math.round((until - date(government.start)) / DAY / MONTH_DAYS)),
      until,
      start: measurable ? start : null,
      end: measurable ? end : null,
      change: measurable ? round1(end - start) : null
    };
  });
}

// --- Domanda 5: le imposte sui redditi delle società -----------------------------------------------
export interface CorporateRow {
  readonly geo: CorporateTaxGeo;
  readonly value: number;
  readonly flag: string;
}

export interface CorporateFigures {
  readonly index: number;
  readonly year: string;
  // Dal valore più alto al più basso; a parità, l'UE-27 prima e poi in ordine di sigla.
  readonly rows: readonly CorporateRow[];
  readonly italy: number;
  readonly eu: number;
}

export function corporateFigures(snapshot: ComeVaSnapshot): CorporateFigures | null {
  const block = snapshot.corporateTaxes;
  const index = lastCommon(
    CORPORATE_TAX_GEOS.map(geo => block.series[geo]),
    block.years.length
  );
  const year = block.years[index];
  if (year === undefined) return null;
  const rows: CorporateRow[] = [];
  for (const geo of CORPORATE_TAX_GEOS) {
    const value = block.series[geo][index];
    if (value == null) return null;
    rows.push({ geo, value, flag: block.flags[geo][year] ?? "" });
  }
  const rank = (geo: string): string => (geo === EU ? "" : geo);
  rows.sort((a, b) => b.value - a.value || rank(a.geo).localeCompare(rank(b.geo)));
  const italy = rows.find(row => row.geo === ITALY)?.value;
  const eu = rows.find(row => row.geo === EU)?.value;
  return italy === undefined || eu === undefined ? null : { index, year, rows, italy, eu };
}

// --- Le parole ------------------------------------------------------------------------------------
// Il nome di un paese nella lingua della pagina (EL è la Grecia per Eurostat, GR per lo standard).
export function countryName(t: Translate, locale: string, geo: string): string {
  if (geo === EU) return t`UE-27`;
  return regionName(locale, geo);
}

function months(t: Translate, count: number): string {
  return count === 1 ? t`1\u00a0mese` : t`${count}\u00a0mesi`;
}

// Una differenza in punti con il segno sempre scritto («±0,0 punti» alla pari): nelle tabelle dei dettagli.
function points(t: Translate, words: ComeVaWords, value: number): string {
  return t`${words.sign(value)}${words.one.format(Math.abs(value))}\u00a0punti`;
}

// Una variazione della pressione fiscale nelle tabelle: «invariata» quando non cambia.
function signedPoints(t: Translate, words: ComeVaWords, value: number): string {
  return value === 0 ? t`invariata` : points(t, words, value);
}

// «42,9 €»: la percentuale del PIL che Eurostat pubblica (42,9%), detta in euro ogni 100 euro prodotti.
// È la stessa cifra, non un calcolo: nei disegni chi legge non incontra «% del PIL» né «punti».
function euros(t: Translate, words: ComeVaWords, value: number): string {
  return t`${words.one.format(value)}\u00a0€`;
}

// Un cambio in euro ogni 100 prodotti, con il segno: «+1,3 €», «−0,8 €»; niente quando è zero.
function signedEuros(t: Translate, words: ComeVaWords, value: number): string {
  return value === 0 ? "" : t`${words.sign(value)}${words.one.format(Math.abs(value))}\u00a0€`;
}

function listNames(t: Translate, names: readonly string[]): string {
  if (names.length <= 1) return names.join("");
  return t`${names.slice(0, -1).join(", ")} e ${names.at(-1) ?? ""}`;
}

// La frase d'apertura: Italia e UE nello stesso anno, in euro ogni 100 euro prodotti dal paese.
export function taxLead(t: Translate, locale: string, snapshot: ComeVaSnapshot): string | null {
  const level = levelFigures(snapshot);
  if (level === null) return null;
  const words = comeVaWords(t, locale);
  return t`Nel ${level.year} in Italia tasse e contributi erano ${words.one.format(level.italy)}\u00a0euro ogni 100\u00a0euro che il paese produce in un anno (il PIL). Nell’Unione europea (UE) ${words.one.format(level.eu)}\u00a0euro.`;
}

// La distanza dell'Italia dall'UE detta a parole sotto il tratto fra i due punti: «2,4 € in più dell’UE».
// Un numero con il solo segno accanto al valore dell'UE si leggeva come una somma.
function gapWords(t: Translate, words: ComeVaWords, gap: number): string {
  const distance = euros(t, words, Math.abs(gap));
  return gap === 0 ? "" : gap > 0 ? t`${distance} in più dell’UE` : t`${distance} in meno dell’UE`;
}

// I due punti di una domanda (Italia e UE sulla stessa scala da zero) con la distanza scritta sul tratto.
// answer: la cifra grande della scheda; la prima domanda non l'ha, perché la dice già la frase d'apertura.
function stripTexts(t: Translate, words: ComeVaWords, prefix: string, italy: number, eu: number, limit: number, answer: boolean): Record<string, string> {
  return {
    ...(answer ? { [`${prefix}-value`]: euros(t, words, italy) } : {}),
    [`${prefix}-it-value`]: euros(t, words, italy),
    [`${prefix}-eu-value`]: euros(t, words, eu),
    [`${prefix}-gap-value`]: gapWords(t, words, round1(italy - eu)),
    [`${prefix}-scale-mid`]: words.tick.format(limit / 2),
    [`${prefix}-scale-high`]: t`${words.tick.format(limit)}\u00a0€`
  };
}

// «Dal 1995 al 2005 era sotto in 9 anni su 11.»: il contatore concorda («1 anno»), e senza anni sotto
// (prima era alla pari) la frase non c'è.
function belowBefore(t: Translate, first: string, last: string, below: number, total: number): string {
  if (below === 0) return "";
  return below === 1 ? t`Dal ${first} al ${last} era sotto in 1\u00a0anno su ${total}.` : t`Dal ${first} al ${last} era sotto in ${below} anni su ${total}.`;
}

// I due capi delle colonne degli anni: l'anno e la distanza dall'UE a parole sopra la prima e l'ultima colonna. Gli
// anni sotto le colonne li scrive src/site/gap-columns.ts insieme alle colonne.
function historyEnds(t: Translate, words: ComeVaWords, snapshot: ComeVaSnapshot): Record<string, string> {
  const gaps = historyGaps(snapshot);
  // Con l'anno davanti: senza, chi legge prendeva la scritta di destra per la colonna più alta.
  const end = (item: YearGap | undefined): string => {
    const gap = item?.gap ?? null;
    if (item === undefined || gap === null) return "";
    return t`${item.year}: ${gap === 0 ? t`come l’UE` : gapWords(t, words, gap)}`;
  };
  return {
    "tax-history-first-gap": end(gaps[0]),
    "tax-history-last-gap": end(gaps.at(-1))
  };
}

function historyTexts(t: Translate, words: ComeVaWords, snapshot: ComeVaSnapshot, history: HistoryFigures): Record<string, string> {
  const year = (index: number): string => snapshot.taxes.years[index] ?? "";
  const last = year(history.last);
  const italy = taxSeries(snapshot, ITALY);
  const later = history.italyOnly.map(index => {
    const value = italy[index];
    return t`${year(index)}: Italia ${value == null ? t`n.d.` : words.percent(value)}`;
  });
  const first = year(history.first);
  const missing = later.length
    ? t`L’UE-27 non ha ancora un dato dopo il ${last} (${later.join("; ")}): quegli anni non hanno una colonna, perché un dato mancante non è uno zero.`
    : "";
  // Tre risposte possibili alla domanda «È sempre stata sopra l’UE?»: sempre; da un certo anno (e prima
  // in quanti anni era sotto); oppure, se nell'ultimo anno comune non è sopra, il solo conto degli anni sotto.
  if (history.aboveSince === null)
    return {
      "tax-history-label": t`Anni in cui l’Italia era sotto l’UE, dal ${first} al ${last}`,
      "tax-history-value": t`${history.below} su ${history.total}`,
      "tax-history-note": "",
      "tax-history-missing": missing
    };
  if (history.aboveSince === history.first)
    return {
      "tax-history-label": t`Italia e UE, dal ${first} al ${last}`,
      "tax-history-value": t`Sempre sopra l’UE`,
      "tax-history-note": "",
      "tax-history-missing": missing
    };
  const eu = taxSeries(snapshot, EU);
  const since = history.aboveSince;
  const before = snapshot.taxes.years.map((_, index) => index).filter(index => index < since && italy[index] != null && eu[index] != null);
  return {
    "tax-history-label": t`Italia e UE, dal ${first} al ${last}`,
    "tax-history-value": t`Sopra l’UE dal ${year(since)}`,
    "tax-history-note": belowBefore(t, first, year(before.at(-1) ?? history.first), history.below, before.length),
    "tax-history-missing": missing
  };
}

function rankingTexts(t: Translate, locale: string, words: ComeVaWords, ranking: CountryRanking): Record<string, string> {
  const count = ranking.rows.length;
  return {
    "tax-countries-label": t`Posto dell’Italia fra i ${count} paesi dell’UE, ${ranking.year}`,
    "tax-countries-value": t`${ranking.higher + 1}º su ${count}`,
    "tax-rank-eu-label": t`UE ${euros(t, words, ranking.eu)}`,
    ...Object.fromEntries(
      ranking.rows.flatMap((row, index) => [
        [`tax-rank-name-${String(index + 1)}`, countryName(t, locale, row.geo)],
        [`tax-rank-value-${String(index + 1)}`, euros(t, words, row.value)]
      ])
    ),
    "tax-countries-level": ranking.level.length
      ? t`Alla pari con l’Italia: ${listNames(
          t,
          ranking.level.map(geo => countryName(t, locale, geo))
        )}.`
      : ""
  };
}

function governmentTexts(t: Translate, words: ComeVaWords, snapshot: ComeVaSnapshot): Record<string, string> | null {
  const changes = governmentChanges(snapshot);
  const current = changes.at(-1);
  if (current === undefined) return null;
  const year = (index: number): string => snapshot.taxes.years[index] ?? "";
  const limit = symmetricLimit(changes.map(item => item.change ?? 0));
  const measured = current.start !== null && current.end !== null;
  const texts: Record<string, string> = {
    "tax-gov-label": measured
      ? t`Governo ${current.government.name}, in carica: dal ${year(current.from)} al ${year(current.to)}`
      : t`Governo ${current.government.name}, in carica`,
    "tax-gov-value": current.start === null || current.end === null ? "" : t`Da ${words.one.format(current.start)} a ${words.one.format(current.end)}\u00a0€`,
    "tax-gov-note": measured ? "" : t`Il periodo è troppo breve per un confronto fra due anni.`,
    "tax-gov-scale-low": `${MINUS}${words.tick.format(limit)}`,
    "tax-gov-scale-high": t`+${words.tick.format(limit)}\u00a0€`
  };
  changes.forEach((item, index) => {
    const key = `tax-gov-${String(index + 1)}`;
    texts[`${key}-name`] = item.government.name;
    texts[`${key}-years`] = item.change === null ? "" : `${year(item.from)}-${year(item.to)}`;
    texts[`${key}-value`] = item.change === null ? "" : item.change === 0 ? t`nessun cambio` : signedEuros(t, words, item.change);
  });
  return texts;
}

// La quinta domanda cambia scala (da 0 a pochi euro): la riga sopra le barre lo dice, e dice che queste
// tasse sono una parte del totale della prima domanda, con la sua cifra quando l'anno è lo stesso.
function corporateTexts(t: Translate, locale: string, words: ComeVaWords, corporate: CorporateFigures, level: LevelFigures): Record<string, string> {
  const provisional = corporate.rows.filter(row => row.flag.includes("p")).map(row => countryName(t, locale, row.geo));
  const limit = words.tick.format(pairLimit(corporate.italy, corporate.eu));
  return {
    "tax-corporate-key":
      corporate.year === level.year
        ? t`Scala nuova, da 0 a ${limit}\u00a0€. Sono una parte dei ${words.one.format(level.italy)}\u00a0€ di tasse e contributi della prima domanda.`
        : t`Scala nuova, da 0 a ${limit}\u00a0€. Sono una parte delle tasse e dei contributi della prima domanda.`,
    "tax-corporate-label": t`Italia, ${corporate.year}: tasse sugli utili delle società ogni 100\u00a0euro prodotti`,
    "tax-corporate-flags": provisional.length ? t`Per Eurostat il dato può ancora cambiare (provvisorio, «p»): ${listNames(t, provisional)}.` : ""
  };
}

// Il limite della scala da zero di una coppia Italia e UE.
function pairLimit(italy: number, eu: number): number {
  return roundedLimit([italy, eu]);
}

// Tutte le scritte della pagina, per nome di data-lead: le scrive nell'HTML scripts/build-leads.ts e le
// riscrive il browser all'arrivo dei dati (src/site/tax-burden-page.ts), con la stessa funzione.
export function taxBurdenTexts(t: Translate, locale: string, snapshot: ComeVaSnapshot): Readonly<Record<string, string>> | null {
  const words = comeVaWords(t, locale);
  const lead = taxLead(t, locale, snapshot);
  const level = levelFigures(snapshot);
  const history = historyFigures(snapshot);
  const ranking = countryRanking(snapshot);
  const corporate = corporateFigures(snapshot);
  const governments = governmentTexts(t, words, snapshot);
  if (lead === null || level === null || history === null || ranking === null || corporate === null || governments === null) return null;
  return {
    "tax-burden-lead": lead,
    "tax-burden-phone-value": euros(t, words, level.italy),
    "tax-burden-phone-context": t`Ogni 100\u00a0€ prodotti in Italia nel ${level.year}. È il dato dell’intero paese, non quanto paga ciascuno.`,
    ...stripTexts(t, words, "tax-level", level.italy, level.eu, gdpLimit([level.italy, level.eu]), false),
    ...historyTexts(t, words, snapshot, history),
    ...historyEnds(t, words, snapshot),
    ...rankingTexts(t, locale, words, ranking),
    ...governments,
    ...corporateTexts(t, locale, words, corporate, level),
    ...stripTexts(t, words, "tax-corporate", corporate.italy, corporate.eu, pairLimit(corporate.italy, corporate.eu), true)
  };
}

function stripWidths(prefix: string, italy: number, eu: number, limit: number): Record<string, string> {
  const strip = dotStrip(italy, eu, limit);
  return {
    [`${prefix}-eu`]: widthStyle(strip.reference),
    [`${prefix}-gap-start`]: widthStyle(strip.gapStart),
    [`${prefix}-gap`]: widthStyle(strip.gap)
  };
}

// Le larghezze di tutti i disegni della pagina, per nome di data-lead-width (vedi taxBurdenTexts): i due
// punti delle domande 1 e 5, ognuna sulla sua scala da zero; il posto del nome dell'Italia sotto la fila
// dei paesi; le due metà delle righe dei governi, sulla scala comune con lo zero al centro.
export function taxBurdenWidths(snapshot: ComeVaSnapshot): Readonly<Record<string, string>> | null {
  const level = levelFigures(snapshot);
  const ranking = countryRanking(snapshot);
  const corporate = corporateFigures(snapshot);
  if (level === null || ranking === null || corporate === null) return null;
  const widths: Record<string, string> = {
    ...stripWidths("tax-level", level.italy, level.eu, gdpLimit([level.italy, level.eu])),
    ...stripWidths("tax-corporate", corporate.italy, corporate.eu, pairLimit(corporate.italy, corporate.eu)),
    ...rankingWidths(ranking)
  };
  const changes = governmentChanges(snapshot);
  const governmentLimit = symmetricLimit(changes.map(item => item.change ?? 0));
  changes.forEach((item, index) => {
    const half = halfWidths(item.change, governmentLimit);
    widths[`tax-gov-${String(index + 1)}-negative`] = widthStyle(half.negative);
    widths[`tax-gov-${String(index + 1)}-positive`] = widthStyle(half.positive);
  });
  return widths;
}

// Le barre della classifica dei paesi e la linea dell'UE, tutte sulla stessa scala che parte da zero.
function rankingWidths(ranking: CountryRanking): Readonly<Record<string, string>> {
  const bars = rankBars(
    ranking.rows.map(row => row.value),
    ranking.eu
  );
  return bars === null ? {} : rankBarWidths("tax-rank", bars);
}

// Le classi che dipendono dai dati, per nome di data-lead-class: la riga dell'Italia nella classifica dei
// paesi (dove sta lo dice lo snapshot) e le righe dei governi senza due anni da confrontare, che non si
// disegnano.
export function taxBurdenClasses(snapshot: ComeVaSnapshot): Readonly<Record<string, string>> | null {
  const ranking = countryRanking(snapshot);
  const level = levelFigures(snapshot);
  const corporate = corporateFigures(snapshot);
  if (ranking === null) return null;
  const classes: Record<string, string> = {
    ...(level === null ? {} : { "tax-level-strip": pairBarsClass(level.italy, level.eu) }),
    ...(corporate === null ? {} : { "tax-corporate-strip": pairBarsClass(corporate.italy, corporate.eu) })
  };
  ranking.rows.forEach((row, index) => {
    classes[`tax-rank-row-${String(index + 1)}`] = rankBarClass(row.value, row.geo === ITALY);
  });
  governmentChanges(snapshot).forEach((item, index) => {
    classes[`tax-gov-${String(index + 1)}-row`] = `gap-row${item.change === null ? " is-missing-row" : ""}`;
  });
  return classes;
}

// --- Le tabelle dei dettagli ----------------------------------------------------------------------
export type TaxTable = CardTable;

export interface TaxTables {
  readonly history: TaxTable;
  readonly countries: TaxTable;
  readonly governments: TaxTable;
  readonly corporate: TaxTable;
}

// Le quattro tabelle, con gli stessi numeri dei grafici e delle barre: tutti gli anni dal più recente (un
// anno senza dato è «n.d.», non zero), tutti i 27 paesi, tutti i periodi dei governi in ordine di tempo,
// i cinque valori delle imposte societarie con il loro flag.
export function taxTables(t: Translate, locale: string, snapshot: ComeVaSnapshot): TaxTables | null {
  const words = comeVaWords(t, locale);
  const ranking = countryRanking(snapshot);
  const corporate = corporateFigures(snapshot);
  if (ranking === null || corporate === null) return null;
  const italy = taxSeries(snapshot, ITALY);
  const eu = taxSeries(snapshot, EU);
  const value = (point: number | null | undefined): string => (point == null ? t`n.d.` : words.one.format(point));
  const years = snapshot.taxes.years.map((key, index) => ({ key, index })).reverse();
  const year = (index: number): string => snapshot.taxes.years[index] ?? "";
  return {
    history: {
      caption: t`Pressione fiscale, % del PIL (Eurostat); la differenza, Italia meno UE-27 in punti, è un calcolo del portale. Dall’anno più recente; «n.d.»: dato non ancora pubblicato.`,
      head: [t`Anno`, t`Italia`, t`UE-27`, t`Differenza`],
      rows: years.map(({ key, index }) => {
        const a = italy[index];
        const b = eu[index];
        return [key, value(a), value(b), a == null || b == null ? t`n.d.` : points(t, words, round1(a - b))];
      })
    },
    countries: {
      caption: t`Pressione fiscale dei 27 paesi UE nel ${ranking.year}, % del PIL (Eurostat), dal rapporto più alto: il primo è il valore più alto, non il migliore. L’UE-27 (${words.percent(ranking.eu)}) è un aggregato e non entra nell’elenco.`,
      head: [t`Paese`, t`% del PIL`],
      rows: ranking.rows.map(row => [countryName(t, locale, row.geo), words.one.format(row.value)])
    },
    governments: {
      caption: t`Pressione fiscale italiana all’inizio e alla fine del periodo di ogni governo, % del PIL (Eurostat), e variazione in punti: calcolo del portale. In ordine di tempo.`,
      head: [t`Governo`, t`Anni`, t`Durata`, t`Inizio`, t`Fine`, t`Variazione`],
      rows: governmentChanges(snapshot).map(item => [
        item.partial ? t`${item.government.name} (in carica)` : item.government.name,
        // Gli spazi indivisibili tengono «2001 → 2005» su una riga anche nella colonna stretta del telefono.
        item.change === null ? t`n.d.` : `${year(item.from)}\u00a0→\u00a0${year(item.to)}`,
        months(t, item.months),
        value(item.start),
        value(item.end),
        item.change === null ? t`n.d.` : signedPoints(t, words, item.change)
      ])
    },
    corporate: {
      caption: t`Imposte sui redditi o profitti delle società (D51B_C2), % del PIL, ${corporate.year} (Eurostat). (p): dato provvisorio.`,
      head: [t`Paese`, t`% del PIL`],
      rows: corporate.rows.map(row => [
        countryName(t, locale, row.geo),
        row.flag ? `${words.one.format(row.value)} (${row.flag})` : words.one.format(row.value)
      ])
    }
  };
}

// La serie del grafico della seconda domanda: tutti gli anni, Italia e UE-27, null dove manca il dato.
export interface HistorySeries {
  readonly years: readonly string[];
  readonly italy: readonly (number | null)[];
  readonly eu: readonly (number | null)[];
}

export function historySeries(snapshot: ComeVaSnapshot): HistorySeries {
  return { years: snapshot.taxes.years, italy: taxSeries(snapshot, ITALY), eu: taxSeries(snapshot, EU) };
}

// L'anno da segnare sotto le colonne della seconda domanda: il primo della corsa sopra l'UE-27 fino
// all'ultimo anno comune, quando prima c'erano anni sotto o alla pari. null se non c'è una svolta.
export function crossingYear(snapshot: ComeVaSnapshot): string | null {
  const history = historyFigures(snapshot);
  const since = history?.aboveSince ?? null;
  if (since === null || since === history?.first) return null;
  return snapshot.taxes.years[since] ?? null;
}

// Le colonne della seconda domanda: Italia meno UE-27, dal primo all'ultimo anno che hanno tutte e due.
export function historyGaps(snapshot: ComeVaSnapshot): readonly YearGap[] {
  const series = historySeries(snapshot);
  return yearGaps(series.years, series.italy, series.eu);
}
