// /pressione-fiscale sul modello A2 (CLAUDE.md, «Il modello A2»): «Quanto pesano tasse e contributi sul
// PIL?» risposto con la pressione fiscale dell'Italia e dell'UE-27 nello stesso anno, poi quattro domande
// che si seguono (consegna in docs/design/developer-handoff, «Pressione fiscale»): la storia dal 1995, i 27
// paesi, i periodi dei governi e le imposte sui redditi delle società. Frasi, cifre, larghezze e classi
// delle barre escono da qui: le scrive nell'HTML scripts/build-leads.ts, le riscrive il browser
// all'arrivo dei dati (src/site/tax-burden-page.ts) e test/leads.test.ts controlla che dicano quello che
// dice lo snapshot. Foglia senza DOM.
//
// Una fonte sola, come-va.json: Eurostat gov_10a_taxag, settore S13, in % del PIL (PC_GDP), annuale. La
// pressione fiscale è la voce D2_D5_D91_D61_M_D995 (imposte e contributi sociali), per i 27 paesi e
// l'UE-27 (blocco taxes); le imposte sui redditi delle società sono la voce D51B_C2, per Italia,
// Germania, Francia, Spagna e UE-27 (blocco corporateTaxes). Ogni confronto si fa sull'ultimo anno che
// hanno tutti i paesi confrontati. Differenze in punti, conteggi degli anni e periodi dei governi sono
// calcoli del portale, e la pagina lo dice. I periodi dei governi descrivono variazioni osservate: nessuna
// causa, nessuna classifica, nessuna variazione riportata a un anno.

import { barWidths, halfWidths, roundedLimit, symmetricLimit, widthStyle } from "./answer-bars.ts";
import { comeVaWords, date, DAY, type ComeVaWords } from "./come-va-model.ts";
import { MINUS } from "./text.ts";
import { CORPORATE_TAX_GEOS, type ComeVaSnapshot, type CorporateTaxGeo, type Government, type Translate } from "./types.ts";

export const ITALY = "IT";
export const EU = "EU27_2020";

// Quanti paesi mostra la prima vista della terza domanda (la consegna: «8 righe · 27 in tabella»): gli
// otto con il rapporto più alto, l'Italia compresa; se l'Italia non è fra loro, i sette più alti e
// l'Italia. Tutti i 27 stanno nella tabella dei dettagli.
export const SHOWN_COUNTRIES = 8;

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
  return { total: both.length, below, first, last, gap: round1((italy[last] ?? 0) - (eu[last] ?? 0)), italyOnly };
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

// La prima vista: gli otto paesi con il rapporto più alto, dal più alto; se l'Italia non è fra loro, i
// sette più alti e l'Italia, perché la domanda è sull'Italia.
export function shownCountries(ranking: CountryRanking): { readonly rows: readonly CountryRow[]; readonly top: boolean } {
  const highest = ranking.rows.slice(0, SHOWN_COUNTRIES);
  if (highest.some(row => row.geo === ITALY)) return { rows: highest, top: true };
  const italy = ranking.rows.find(row => row.geo === ITALY);
  return { rows: [...ranking.rows.slice(0, SHOWN_COUNTRIES - 1), ...(italy ? [italy] : [])], top: false };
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
  return new Intl.DisplayNames([locale], { type: "region" }).of(geo === "EL" ? "GR" : geo) ?? geo;
}

function longDate(locale: string, time: number): string {
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(time));
}

function months(t: Translate, count: number): string {
  return count === 1 ? t`1\u00a0mese` : t`${count}\u00a0mesi`;
}

// Una differenza in punti con il segno sempre scritto («±0,0 punti» alla pari).
function points(t: Translate, words: ComeVaWords, value: number): string {
  return t`${words.sign(value)}${words.one.format(Math.abs(value))}\u00a0punti`;
}

// Una variazione della pressione fiscale: «invariata» quando non cambia.
function signedPoints(t: Translate, words: ComeVaWords, value: number): string {
  return value === 0 ? t`invariata` : points(t, words, value);
}

// Da quanto a quanto, con l'articolo che segue la pronuncia del numero («Dall’11,2% al 12,0%», «Dal 39,8%
// all’8,1%»): in inglese restano i numeri, e la preposizione sta nella traduzione.
function fromTo(t: Translate, words: ComeVaWords, start: number, end: number): string {
  if (start === end) return t`Lo stesso rapporto all’inizio e alla fine: ${words.percent(start)} del PIL.`;
  const from = words.fromPercent(start);
  return t`${from.charAt(0).toUpperCase()}${from.slice(1)} ${words.toPercent(end)} del PIL.`;
}

function listNames(t: Translate, names: readonly string[]): string {
  if (names.length <= 1) return names.join("");
  return t`${names.slice(0, -1).join(", ")} e ${names.at(-1) ?? ""}`;
}

// La frase d'apertura: Italia e UE-27 nello stesso anno, e che cosa il rapporto non è.
export function taxLead(t: Translate, locale: string, snapshot: ComeVaSnapshot): string | null {
  const level = levelFigures(snapshot);
  if (level === null) return null;
  const words = comeVaWords(t, locale);
  return t`Nel ${level.year} imposte e contributi sociali erano ${words.thePercent(level.italy)} del prodotto interno lordo (PIL) in Italia e ${words.thePercent(level.eu)} nell’UE-27. Il confronto riguarda il paese, non le tasse pagate da ciascuno.`;
}

function levelTexts(t: Translate, words: ComeVaWords, level: LevelFigures): Record<string, string> {
  const gap = round1(level.italy - level.eu);
  const points = words.one.format(Math.abs(gap));
  return {
    "tax-level-label": t`Tasse e contributi in rapporto al PIL in Italia, ${level.year}`,
    "tax-level-value": words.percent(level.italy),
    "tax-level-note":
      gap > 0
        ? t`Nell’UE-27 ${words.thePercent(level.eu)}: l’Italia è ${points}\u00a0punti percentuali sopra.`
        : gap < 0
          ? t`Nell’UE-27 ${words.thePercent(level.eu)}: l’Italia è ${points}\u00a0punti percentuali sotto.`
          : t`Nell’UE-27 lo stesso rapporto, ${words.percent(level.eu)}.`,
    "tax-level-it-value": words.percent(level.italy),
    "tax-level-eu-value": words.percent(level.eu)
  };
}

function historyTexts(t: Translate, words: ComeVaWords, snapshot: ComeVaSnapshot, history: HistoryFigures): Record<string, string> {
  const first = snapshot.taxes.years[history.first] ?? "";
  const last = snapshot.taxes.years[history.last] ?? "";
  const points = words.one.format(Math.abs(history.gap));
  const now =
    history.gap > 0
      ? t`Nel ${last} l’Italia era ${points}\u00a0punti percentuali sopra.`
      : history.gap < 0
        ? t`Nel ${last} l’Italia era ${points}\u00a0punti percentuali sotto.`
        : t`Nel ${last} erano alla pari.`;
  const italy = taxSeries(snapshot, ITALY);
  const later = history.italyOnly.map(index => {
    const value = italy[index];
    return t`${snapshot.taxes.years[index] ?? ""}: Italia ${value == null ? t`n.d.` : words.percent(value)}`;
  });
  const missing = later.length
    ? ` ${t`L’UE-27 non ha ancora un dato dopo il ${last} (${later.join("; ")}): sul grafico la sua linea si ferma, non scende a zero.`}`
    : "";
  return {
    "tax-history-label": t`Anni in cui la pressione fiscale italiana era sotto quella dell’UE-27, dal ${first} al ${last}`,
    "tax-history-value": t`${history.below} su ${history.total}`,
    "tax-history-note": `${now}${missing}`
  };
}

function rankingTexts(t: Translate, locale: string, words: ComeVaWords, ranking: CountryRanking): Record<string, string> {
  const count = ranking.rows.length;
  const top = ranking.rows[0];
  const bottom = ranking.rows.at(-1);
  const shown = shownCountries(ranking);
  const extremes =
    top === undefined || bottom === undefined
      ? ""
      : t`Più alto: ${countryName(t, locale, top.geo)}, ${words.percent(top.value)}. Più basso: ${countryName(t, locale, bottom.geo)}, ${words.percent(bottom.value)}.`;
  const level = ranking.level.length
    ? ` ${t`Alla pari con l’Italia: ${listNames(
        t,
        ranking.level.map(geo => countryName(t, locale, geo))
      )}.`}`
    : "";
  const texts: Record<string, string> = {
    "tax-countries-label": t`Paesi UE con una pressione fiscale più alta di quella italiana, ${ranking.year}`,
    "tax-countries-value": t`${ranking.higher} su ${count - 1}`,
    "tax-countries-note": `${extremes}${level} ${t`Più alto non vuol dire migliore né peggiore: è un rapporto, non un giudizio sui servizi o sulle politiche.`}`,
    "tax-countries-title": shown.top
      ? t`${shown.rows.length} paesi su ${count}, quelli con il rapporto più alto, ${ranking.year}`
      : t`${shown.rows.length - 1} paesi su ${count}, quelli con il rapporto più alto, e l’Italia, ${ranking.year}`,
    "tax-countries-reference": t`La linea tratteggiata in ogni riga è l’UE-27: ${words.percent(ranking.eu)}. Italia meno UE-27: ${points(t, words, round1(ranking.italy - ranking.eu))} di PIL.`
  };
  shown.rows.forEach((row, index) => {
    texts[`tax-country-${String(index + 1)}-name`] = countryName(t, locale, row.geo);
    texts[`tax-country-${String(index + 1)}-value`] = words.percent(row.value);
  });
  return texts;
}

function governmentTexts(t: Translate, locale: string, words: ComeVaWords, snapshot: ComeVaSnapshot): Record<string, string> | null {
  const changes = governmentChanges(snapshot);
  const current = changes.at(-1);
  if (current === undefined) return null;
  const year = (index: number): string => snapshot.taxes.years[index] ?? "";
  const limit = symmetricLimit(changes.map(item => item.change ?? 0));
  const texts: Record<string, string> = {
    "tax-gov-label":
      current.change === null
        ? t`${current.government.name}, in carica`
        : t`${current.government.name}, in carica: dal ${year(current.from)} al ${year(current.to)}`,
    "tax-gov-value": current.change === null ? "" : signedPoints(t, words, current.change),
    "tax-gov-note":
      current.start === null || current.end === null
        ? t`Il periodo è troppo breve per un confronto fra due anni.`
        : `${fromTo(t, words, current.start, current.end)} ${t`Il periodo è parziale: l’ultimo dato annuale è del ${year(current.to)}.`}`,
    "tax-gov-scale-low": `${MINUS}${words.tick.format(limit)}`,
    "tax-gov-scale-high": `+${words.tick.format(limit)}`
  };
  changes.forEach((item, index) => {
    const key = `tax-gov-${String(index + 1)}`;
    const start = longDate(locale, date(item.government.start));
    texts[`${key}-name`] = item.government.name;
    texts[`${key}-dates`] = item.partial
      ? t`${start} → in carica · ${months(t, item.months)} fino al ${longDate(locale, item.until - DAY)}`
      : t`${start} → ${longDate(locale, item.until)} · ${months(t, item.months)}`;
    texts[`${key}-years`] =
      item.change === null
        ? t`Periodo troppo breve per un confronto fra due anni.`
        : item.partial
          ? t`Confronto fra il ${year(item.from)} e il ${year(item.to)} · periodo parziale`
          : t`Confronto fra il ${year(item.from)} e il ${year(item.to)}`;
    texts[`${key}-italy`] = item.change === null ? "" : signedPoints(t, words, item.change);
  });
  return texts;
}

function corporateTexts(t: Translate, locale: string, words: ComeVaWords, corporate: CorporateFigures): Record<string, string> {
  const gap = round1(corporate.eu - corporate.italy);
  const points = words.one.format(Math.abs(gap));
  const provisional = corporate.rows.filter(row => row.flag.includes("p")).map(row => countryName(t, locale, row.geo));
  const texts: Record<string, string> = {
    "tax-corporate-label": t`Imposte sui redditi delle società in Italia, ${corporate.year}`,
    "tax-corporate-value": t`${words.percent(corporate.italy)} del PIL`,
    "tax-corporate-note":
      gap > 0
        ? t`Nell’UE-27 ${words.thePercent(corporate.eu)}: in Italia questa voce vale ${points}\u00a0punti di PIL in meno.`
        : gap < 0
          ? t`Nell’UE-27 ${words.thePercent(corporate.eu)}: in Italia questa voce vale ${points}\u00a0punti di PIL in più.`
          : t`Nell’UE-27 lo stesso rapporto, ${words.percent(corporate.eu)}.`,
    "tax-corporate-title": t`Imposte sui redditi delle società, % del PIL, ${corporate.year}`,
    "tax-corporate-flags": provisional.length
      ? t`Dato provvisorio secondo Eurostat: ${listNames(t, provisional)}.`
      : t`Nessuno dei ${corporate.rows.length} dati è segnato come provvisorio da Eurostat.`
  };
  corporate.rows.forEach((row, index) => {
    texts[`tax-corporate-${String(index + 1)}-name`] = countryName(t, locale, row.geo);
    // Il numero senza «%»: l'unità sta nel titolo del grafico, e tre paesi alla pari non ripetono la stessa cifra.
    texts[`tax-corporate-${String(index + 1)}-value`] = words.one.format(row.value);
  });
  return texts;
}

// Il limite della scala da zero delle domande 1 e 3: uguale per le due, perché sono lo stesso rapporto.
function levelLimit(level: LevelFigures, ranking: CountryRanking): number {
  return roundedLimit([level.italy, level.eu, ranking.eu, ...ranking.rows.map(row => row.value)]);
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
  const governments = governmentTexts(t, locale, words, snapshot);
  if (lead === null || level === null || history === null || ranking === null || corporate === null || governments === null) return null;
  const scale = (limit: number): string => t`${words.tick.format(limit)}% del PIL`;
  return {
    "tax-burden-lead": lead,
    ...levelTexts(t, words, level),
    "tax-scale-high": scale(levelLimit(level, ranking)),
    ...historyTexts(t, words, snapshot, history),
    ...rankingTexts(t, locale, words, ranking),
    ...governments,
    ...corporateTexts(t, locale, words, corporate),
    "tax-corporate-scale-high": scale(roundedLimit(corporate.rows.map(row => row.value)))
  };
}

// Le larghezze di tutte le barre della pagina, per nome di data-lead-width (vedi taxBurdenTexts). Le
// domande 1 e 3 sulla stessa scala da zero; la linea dell'UE-27 nella terza è una larghezza anche lei, dal
// bordo sinistro della riga.
export function taxBurdenWidths(snapshot: ComeVaSnapshot): Readonly<Record<string, string>> | null {
  const level = levelFigures(snapshot);
  const ranking = countryRanking(snapshot);
  const corporate = corporateFigures(snapshot);
  if (level === null || ranking === null || corporate === null) return null;
  const limit = levelLimit(level, ranking);
  const widths: Record<string, string> = {};
  const [italy = 0, eu = 0, reference = 0] = barWidths([level.italy, level.eu, ranking.eu], limit);
  widths["tax-level-it"] = widthStyle(italy);
  widths["tax-level-eu"] = widthStyle(eu);
  widths["tax-countries-eu"] = widthStyle(reference);
  const shown = shownCountries(ranking).rows;
  barWidths(
    shown.map(row => row.value),
    limit
  ).forEach((width, index) => {
    widths[`tax-country-${String(index + 1)}`] = widthStyle(width);
  });
  const changes = governmentChanges(snapshot);
  const governmentLimit = symmetricLimit(changes.map(item => item.change ?? 0));
  changes.forEach((item, index) => {
    const half = halfWidths(item.change, governmentLimit);
    widths[`tax-gov-${String(index + 1)}-italy-negative`] = widthStyle(half.negative);
    widths[`tax-gov-${String(index + 1)}-italy-positive`] = widthStyle(half.positive);
  });
  const corporateLimit = roundedLimit(corporate.rows.map(row => row.value));
  barWidths(
    corporate.rows.map(row => row.value),
    corporateLimit
  ).forEach((width, index) => {
    widths[`tax-corporate-${String(index + 1)}`] = widthStyle(width);
  });
  return widths;
}

// Le classi delle barre che dipendono dai dati, per nome di data-lead-class: l'Italia in primario (la
// risposta), gli altri paesi e l'UE-27 in grigio. Dove sta l'Italia lo dice lo snapshot.
export function taxBurdenClasses(snapshot: ComeVaSnapshot): Readonly<Record<string, string>> | null {
  const ranking = countryRanking(snapshot);
  const corporate = corporateFigures(snapshot);
  if (ranking === null || corporate === null) return null;
  const role = (geo: string): string => `bar-row-bar ${geo === ITALY ? "is-answer" : "is-context"}`;
  const classes: Record<string, string> = {};
  shownCountries(ranking).rows.forEach((row, index) => {
    classes[`tax-country-${String(index + 1)}`] = role(row.geo);
  });
  corporate.rows.forEach((row, index) => {
    classes[`tax-corporate-${String(index + 1)}`] = role(row.geo);
  });
  governmentChanges(snapshot).forEach((item, index) => {
    classes[`tax-gov-${index + 1}-chart`] = `gap-rows gap-rows-wide${item.change === null ? " is-missing-row" : ""}`;
  });
  return classes;
}

// --- Le tabelle dei dettagli ----------------------------------------------------------------------
export interface TaxTable {
  readonly caption: string;
  readonly head: readonly string[];
  readonly rows: readonly (readonly string[])[];
}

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
