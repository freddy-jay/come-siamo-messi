// /crescita sul modello A2 (CLAUDE.md, «Il modello A2»): «Cresciamo quanto gli altri?» risposto con
// la crescita del PIL reale dell'Italia e dell'UE-27 nello stesso periodo, poi quattro domande che si
// seguono (consegna in docs/design/developer-handoff, «Crescita»). Frasi, cifre, larghezze e classi
// delle barre escono da qui: le scrive nell'HTML scripts/build-leads.ts, le riscrive il browser
// all'arrivo dei dati (src/site/growth-page.ts) e test/leads.test.ts controlla che dicano quello che
// dice lo snapshot. Foglia senza DOM.
//
// Una fonte sola, come-va.json: il PIL trimestrale in volume di Eurostat (namq_10_gdp, CLV_I15, SCA:
// indice 2015 = 100, corretto per la stagione e i giorni lavorativi) per i 27 paesi e l'UE-27, e la
// cronologia dei governi della Presidenza del Consiglio. Ogni variazione, ogni indice riportato a 100
// e ogni attribuzione di un periodo a un governo sono calcoli del portale, e la pagina lo dice.

import { barWidths, halfWidths, roundedLimit, symmetricLimit, widthStyle } from "./answer-bars.ts";
import { comeVaWords, date, DAY, quarterName, quarterPeriod, type ComeVaWords, type Period } from "./come-va-model.ts";
import { assertNever } from "./errors.ts";
import type { CsvFile } from "./csv.ts";
import { MINUS } from "./text.ts";
import type { ComeVaSnapshot, Government, Translate } from "./types.ts";

// L'aggregato europeo del confronto: i 27 Stati di oggi, anche negli anni in cui l'Unione ne contava
// meno. EA21, l'area euro, resta fuori dalla pagina.
export const EU = "EU27_2020";
export const ITALY = "IT";

// Il livello di confronto della seconda domanda, scelto dalla consegna («Recupero rispetto al T1
// 2008»): l'ultimo trimestre prima del calo del 2008. È una scelta della pagina, non un dato.
export const RECOVERY_BASE = "2008-Q1";

// Quanti paesi mostra la prima vista della classifica (la consegna: «8 paesi su 27»); gli altri sono
// nell'elenco completo che si apre, e la tabella dei dettagli li ha tutti.
export const SHOWN_COUNTRIES = 8;

// I paesi sono le sigle di due lettere; EU27_2020 ed EA21 sono aggregati.
const isCountry = (geo: string): boolean => /^[A-Z]{2}$/.test(geo);

// Un tratto della serie, come posizioni in gdp.quarters: il primo e l'ultimo trimestre confrontati.
export interface QuarterRange {
  readonly start: number;
  readonly end: number;
}

function seriesOf(snapshot: ComeVaSnapshot, geo: string): readonly (number | null)[] {
  return snapshot.gdp.series[geo] ?? [];
}

// Il tratto comune a tutte le serie date: dal primo trimestre in cui tutte hanno un dato all'ultimo.
// Il confronto si fa sugli stessi trimestri (consegna: «stesso intervallo»), anche se una serie
// arriva più avanti. null se non ci sono almeno due trimestri comuni.
export function commonRange(snapshot: ComeVaSnapshot, geos: readonly string[]): QuarterRange | null {
  const lines = geos.map(geo => seriesOf(snapshot, geo));
  const shared = (index: number): boolean => lines.every(line => line[index] != null);
  const count = snapshot.gdp.quarters.length;
  let start = 0;
  while (start < count && !shared(start)) start += 1;
  let end = count - 1;
  while (end > start && !shared(end)) end -= 1;
  return end > start ? { start, end } : null;
}

// La variazione percentuale fra due trimestri: l'ultimo diviso per il primo, meno uno. null se manca
// uno dei due valori o il primo non è positivo (l'indice lo è sempre, ma un buco non diventa zero).
export function change(values: readonly (number | null)[], from: number, to: number): number | null {
  const first = values[from];
  const last = values[to];
  if (first == null || last == null || !(first > 0)) return null;
  return (last / first - 1) * 100;
}

// --- Domanda 1: Italia e UE-27 nello stesso periodo ---------------------------------------------
export interface PairGrowth {
  readonly range: QuarterRange;
  readonly italy: number;
  readonly eu: number;
}

export function pairGrowth(snapshot: ComeVaSnapshot): PairGrowth | null {
  const range = commonRange(snapshot, [ITALY, EU]);
  if (range === null) return null;
  const italy = change(seriesOf(snapshot, ITALY), range.start, range.end);
  const eu = change(seriesOf(snapshot, EU), range.start, range.end);
  return italy === null || eu === null ? null : { range, italy, eu };
}

// --- Domanda 2: il ritorno al livello del T1 2008 ------------------------------------------------
// L'indice riportato a 100 sul trimestre base: calcolo del portale, che non cambia le variazioni.
export function rebased(values: readonly (number | null)[], base: number): readonly (number | null)[] {
  const start = values[base];
  return values.map(value => (value == null || start == null || !(start > 0) ? null : (value / start) * 100));
}

// Che cosa ha fatto una serie dopo il trimestre base: è scesa sotto e poi tornata sopra (il primo
// trimestre di nuovo sopra), è scesa sotto e non è ancora tornata, o non è mai scesa sotto.
export type Recovery = { readonly kind: "recovered"; readonly index: number } | { readonly kind: "below" } | { readonly kind: "neverBelow" };

export function recovery(values: readonly (number | null)[], base: number): Recovery {
  const level = values[base];
  if (level == null) return { kind: "neverBelow" };
  let fell = false;
  for (let index = base + 1; index < values.length; index += 1) {
    const value = values[index];
    if (value == null) continue;
    if (value < level) fell = true;
    else if (fell && value > level) return { kind: "recovered", index };
  }
  return fell ? { kind: "below" } : { kind: "neverBelow" };
}

export interface RecoveryFigures {
  readonly base: number;
  // L'ultimo trimestre con il dato dell'Italia e quanto sta sopra (o sotto) il livello base, in %.
  readonly last: number;
  readonly italyNow: number;
  readonly italy: Recovery;
  readonly eu: Recovery;
}

export function recoveryFigures(snapshot: ComeVaSnapshot): RecoveryFigures | null {
  const base = snapshot.gdp.quarters.indexOf(RECOVERY_BASE);
  if (base < 0) return null;
  const italy = seriesOf(snapshot, ITALY);
  let last = italy.length - 1;
  while (last > base && italy[last] == null) last -= 1;
  const italyNow = change(italy, base, last);
  if (last <= base || italyNow === null) return null;
  return { base, last, italyNow, italy: recovery(italy, base), eu: recovery(seriesOf(snapshot, EU), base) };
}

// --- Domanda 3: i 27 paesi -------------------------------------------------------------------------
export interface CountryGrowth {
  readonly geo: string;
  readonly value: number;
}

export interface CountryRanking {
  readonly range: QuarterRange;
  // Dalla crescita più alta alla più bassa: la posizione è l'indice più uno.
  readonly rows: readonly CountryGrowth[];
  readonly italyRank: number;
}

// La crescita di ogni paese UE nello stesso tratto, comune a tutti i paesi (l'UE-27 non è in classifica).
export function countryRanking(snapshot: ComeVaSnapshot): CountryRanking | null {
  const countries = snapshot.geographies.filter(isCountry);
  const range = commonRange(snapshot, countries);
  if (range === null || !countries.includes(ITALY)) return null;
  const rows: CountryGrowth[] = [];
  for (const geo of countries) {
    const value = change(seriesOf(snapshot, geo), range.start, range.end);
    if (value === null) return null;
    rows.push({ geo, value });
  }
  rows.sort((a, b) => b.value - a.value);
  const italyRank = rows.findIndex(row => row.geo === ITALY) + 1;
  return { range, rows, italyRank };
}

// La prima vista: gli otto paesi con la crescita più bassa, dal più basso; se l'Italia non è fra loro,
// i sette più bassi e l'Italia, perché la domanda è sull'Italia.
export function shownCountries(ranking: CountryRanking): { readonly rows: readonly CountryGrowth[]; readonly bottom: boolean } {
  const ascending = [...ranking.rows].reverse();
  const lowest = ascending.slice(0, SHOWN_COUNTRIES);
  if (lowest.some(row => row.geo === ITALY)) return { rows: lowest, bottom: true };
  const italy = ascending.find(row => row.geo === ITALY);
  const rows = [...ascending.slice(0, SHOWN_COUNTRIES - 1), ...(italy ? [italy] : [])];
  return { rows, bottom: false };
}

// --- Domanda 4: i periodi dei governi --------------------------------------------------------------
export interface GovernmentChange {
  readonly government: Government;
  // I trimestri confrontati: l'ultimo concluso prima dell'insediamento e l'ultimo concluso prima della
  // fine (per il governo in carica, l'ultimo con i dati di Italia e UE-27). -1 se la serie non li ha.
  readonly from: number;
  readonly to: number;
  // In carica: il periodo è parziale.
  readonly partial: boolean;
  // La durata in mesi, dalle date della Presidenza del Consiglio (per il governo in carica fino alla
  // fine dell'ultimo trimestre con i dati): distinta dal tratto statistico.
  readonly months: number;
  // La fine contata nella durata, in millisecondi (esclusa).
  readonly until: number;
  readonly italy: number | null;
  readonly eu: number | null;
}

// L'ultimo trimestre concluso entro una data (la sua fine, esclusa, non dopo la data), -1 se nessuno.
export function quarterBefore(periods: readonly Period[], time: number): number {
  let found = -1;
  periods.forEach((period, index) => {
    if (period.end <= time) found = index;
  });
  return found;
}

const MONTH_DAYS = 365.25 / 12;

export function governmentChanges(snapshot: ComeVaSnapshot): readonly GovernmentChange[] {
  const periods = snapshot.gdp.quarters.map(quarterPeriod);
  const shared = commonRange(snapshot, [ITALY, EU]);
  const italy = seriesOf(snapshot, ITALY);
  const eu = seriesOf(snapshot, EU);
  return snapshot.governments.map(government => {
    const partial = government.end === null;
    const from = quarterBefore(periods, date(government.start));
    const to = government.end === null ? (shared?.end ?? -1) : quarterBefore(periods, date(government.end));
    const until = government.end === null ? (periods[to]?.end ?? date(government.start)) : date(government.end);
    const measurable = from >= 0 && to > from;
    return {
      government,
      from,
      to,
      partial,
      months: Math.max(0, Math.round((until - date(government.start)) / DAY / MONTH_DAYS)),
      until,
      italy: measurable ? change(italy, from, to) : null,
      eu: measurable ? change(eu, from, to) : null
    };
  });
}

// --- Le parole ------------------------------------------------------------------------------------
function language(locale: string): "it" | "en" {
  return locale.startsWith("it") ? "it" : "en";
}

// La posizione in classifica: «27ª» (l'Italia), «27th».
export function ordinal(locale: string, rank: number): string {
  if (language(locale) === "it") return `${String(rank)}ª`;
  const tens = rank % 100;
  const suffix = tens >= 11 && tens <= 13 ? "th" : rank % 10 === 1 ? "st" : rank % 10 === 2 ? "nd" : rank % 10 === 3 ? "rd" : "th";
  return `${String(rank)}${suffix}`;
}

// Il nome di un paese nella lingua della pagina (EL è la Grecia per Eurostat, GR per lo standard).
export function countryName(t: Translate, locale: string, geo: string): string {
  if (geo === EU) return t`UE-27`;
  return new Intl.DisplayNames([locale], { type: "region" }).of(geo === "EL" ? "GR" : geo) ?? geo;
}

function longDate(locale: string, time: number): string {
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(time));
}

// «è cresciuto del 14,6%», «è calato dello 0,4%», «è rimasto fermo».
function grew(t: Translate, words: ComeVaWords, value: number): string {
  if (value > 0) return t`è cresciuto ${words.ofArticle(value)}${words.percent(value)}`;
  if (value < 0) return t`è calato ${words.ofArticle(value)}${words.percent(Math.abs(value))}`;
  return t`è rimasto fermo`;
}

function months(t: Translate, count: number): string {
  return count === 1 ? t`1\u00a0mese` : t`${count}\u00a0mesi`;
}

function points(t: Translate, words: ComeVaWords, value: number): string {
  return t`${words.sign(value)}${words.one.format(Math.abs(value))}\u00a0punti`;
}

function period(snapshot: ComeVaSnapshot, index: number): Period | null {
  const key = snapshot.gdp.quarters[index];
  return key === undefined ? null : quarterPeriod(key);
}

// La frase d'apertura: la crescita dei due PIL nello stesso periodo, con i trimestri per esteso.
export function growthLead(t: Translate, locale: string, snapshot: ComeVaSnapshot): string | null {
  const pair = pairGrowth(snapshot);
  const first = pair && period(snapshot, pair.range.start);
  const last = pair && period(snapshot, pair.range.end);
  if (pair === null || first === null || last === null) return null;
  const words = comeVaWords(t, locale);
  const from = quarterName(t, first);
  const to = quarterName(t, last);
  return pair.italy > 0 && pair.eu > 0
    ? t`Tra il ${from} e il ${to} il prodotto interno lordo (PIL) reale italiano è cresciuto ${words.ofArticle(pair.italy)}${words.percent(pair.italy)}; nell’UE-27 ${words.ofArticle(pair.eu)}${words.percent(pair.eu)}.`
    : t`Tra il ${from} e il ${to} il prodotto interno lordo (PIL) reale italiano ${grew(t, words, pair.italy)}; nell’UE-27 ${grew(t, words, pair.eu)}.`;
}

function recoveryTexts(t: Translate, words: ComeVaWords, snapshot: ComeVaSnapshot, figures: RecoveryFigures): Record<string, string> | null {
  const base = period(snapshot, figures.base);
  const last = period(snapshot, figures.last);
  if (base === null || last === null) return null;
  const baseLabel = words.periodLabel(base);
  const lastLabel = words.periodLabel(last);
  const level = (index: number): string => {
    const found = period(snapshot, index);
    return found === null ? "" : words.periodLabel(found);
  };
  const gap = Math.abs(figures.italyNow);
  const now =
    figures.italyNow >= 0
      ? t`Nel ${lastLabel} il PIL reale italiano supera quel livello ${words.ofArticle(gap)}${words.percent(gap)}.`
      : t`Nel ${lastLabel} il PIL reale italiano è sotto quel livello ${words.ofArticle(gap)}${words.percent(gap)}.`;
  const eu = ((): string => {
    switch (figures.eu.kind) {
      case "recovered":
        return t`L’UE-27 c’era tornata nel ${level(figures.eu.index)}.`;
      case "below":
        return t`L’UE-27 non ci è ancora tornata.`;
      case "neverBelow":
        return t`L’UE-27 non è mai scesa sotto quel livello.`;
      default:
        return assertNever(figures.eu, "ritorno dell'UE-27");
    }
  })();
  const answer = ((): { readonly label: string; readonly value: string } => {
    switch (figures.italy.kind) {
      case "recovered":
        return { label: t`Il PIL reale italiano torna sopra il livello del ${baseLabel} nel`, value: level(figures.italy.index) };
      case "below":
        return { label: t`Il PIL reale italiano, rispetto al livello del ${baseLabel}`, value: t`Non ancora tornato` };
      case "neverBelow":
        return { label: t`Il PIL reale italiano, rispetto al livello del ${baseLabel}`, value: t`Mai sceso sotto` };
      default:
        return assertNever(figures.italy, "ritorno dell'Italia");
    }
  })();
  return {
    "growth-recovery-label": answer.label,
    "growth-recovery-value": answer.value,
    "growth-recovery-note": `${now} ${eu}`
  };
}

function rankingTexts(t: Translate, locale: string, words: ComeVaWords, snapshot: ComeVaSnapshot, ranking: CountryRanking): Record<string, string> | null {
  const first = period(snapshot, ranking.range.start);
  const last = period(snapshot, ranking.range.end);
  const top = ranking.rows[0];
  if (first === null || last === null || top === undefined) return null;
  const count = ranking.rows.length;
  const shown = shownCountries(ranking);
  const texts: Record<string, string> = {
    "growth-rank-label": t`Posizione dell’Italia fra i ${count} paesi UE, dal ${words.periodLabel(first)} al ${words.periodLabel(last)}`,
    "growth-rank-value": t`${ordinal(locale, ranking.italyRank)} su ${count}`,
    "growth-rank-note": t`In ordine dalla crescita più alta, che non vuol dire migliore. In testa: ${countryName(t, locale, top.geo)}, ${words.percentDelta(top.value)}.`,
    "growth-rank-shown-title": shown.bottom
      ? t`La parte bassa della classifica: ${shown.rows.length} paesi su ${count}`
      : t`I ${shown.rows.length - 1} paesi cresciuti meno e l’Italia, su ${count}`,
    "growth-rank-all-summary": t`Mostra tutti i ${count} paesi`,
    "growth-rank-shown-summary": t`Mostra solo ${shown.rows.length} paesi`,
    "growth-rank-all-title": t`Tutti i ${count} paesi UE, dalla crescita più bassa alla più alta`
  };
  shown.rows.forEach((row, index) => {
    texts[`growth-low-${String(index + 1)}-name`] = countryName(t, locale, row.geo);
    texts[`growth-low-${String(index + 1)}-value`] = words.percentDelta(row.value);
  });
  [...ranking.rows].reverse().forEach((row, index) => {
    texts[`growth-all-${String(index + 1)}-name`] = countryName(t, locale, row.geo);
    texts[`growth-all-${String(index + 1)}-value`] = words.percentDelta(row.value);
  });
  return texts;
}

function governmentTexts(t: Translate, locale: string, words: ComeVaWords, snapshot: ComeVaSnapshot): Record<string, string> | null {
  const changes = governmentChanges(snapshot);
  const measured = changes.filter(item => item.italy !== null && item.eu !== null);
  if (!measured.length) return null;
  const lower = measured.filter(item => item.italy !== null && item.eu !== null && item.italy < item.eu);
  const others = measured.filter(item => !lower.includes(item)).map(item => item.government.name);
  const limit = symmetricLimit(measured.flatMap(item => [item.italy ?? 0, item.eu ?? 0]));
  const texts: Record<string, string> = {
    "growth-gov-label": t`Periodi in cui la variazione del PIL italiano è stata più bassa di quella dell’UE-27`,
    "growth-gov-value": t`${lower.length} su ${measured.length}`,
    "growth-gov-note":
      others.length === 0
        ? t`In tutti i periodi la variazione italiana è stata più bassa.`
        : others.length === 1
          ? t`L’eccezione è il periodo del governo ${others.join(", ")}.`
          : t`Le eccezioni sono i periodi dei governi ${others.join(", ")}.`,
    "growth-gov-scale-low": `${MINUS}${words.tick.format(limit)}`,
    "growth-gov-scale-high": `+${words.tick.format(limit)}`
  };
  changes.forEach((item, index) => {
    const key = `growth-gov-${String(index + 1)}`;
    const start = longDate(locale, date(item.government.start));
    const from = period(snapshot, item.from);
    const to = period(snapshot, item.to);
    texts[`${key}-name`] = item.government.name;
    texts[`${key}-dates`] = item.partial
      ? t`${start} → in carica · ${months(t, item.months)} fino al ${longDate(locale, item.until - DAY)}`
      : t`${start} → ${longDate(locale, item.until)} · ${months(t, item.months)}`;
    texts[`${key}-quarters`] =
      from === null || to === null || item.to <= item.from
        ? t`Periodo troppo breve per un confronto fra trimestri.`
        : item.partial
          ? t`Confronto fra il ${words.periodLabel(from)} e il ${words.periodLabel(to)} · periodo parziale`
          : t`Confronto fra il ${words.periodLabel(from)} e il ${words.periodLabel(to)}`;
    texts[`${key}-italy`] = item.italy === null ? "" : words.percentDelta(item.italy);
    texts[`${key}-eu`] = item.eu === null ? "" : words.percentDelta(item.eu);
    texts[`${key}-gap`] =
      item.italy === null || item.eu === null
        ? t`Il confronto non è disponibile: manca una variazione per questo periodo.`
        : t`Italia meno UE-27: ${points(t, words, item.italy - item.eu)}`;
  });
  return texts;
}

// Tutte le scritte della pagina, per nome di data-lead: le scrive nell'HTML scripts/build-leads.ts e
// le riscrive il browser all'arrivo dei dati (src/site/growth-page.ts), con la stessa funzione.
export function growthTexts(t: Translate, locale: string, snapshot: ComeVaSnapshot): Readonly<Record<string, string>> | null {
  const words = comeVaWords(t, locale);
  const lead = growthLead(t, locale, snapshot);
  const pair = pairGrowth(snapshot);
  const figures = recoveryFigures(snapshot);
  const ranking = countryRanking(snapshot);
  if (lead === null || pair === null || figures === null || ranking === null) return null;
  const first = period(snapshot, pair.range.start);
  const last = period(snapshot, pair.range.end);
  if (first === null || last === null) return null;
  const recoveryPart = recoveryTexts(t, words, snapshot, figures);
  const rankingPart = rankingTexts(t, locale, words, snapshot, ranking);
  const governmentPart = governmentTexts(t, locale, words, snapshot);
  if (recoveryPart === null || rankingPart === null || governmentPart === null) return null;
  return {
    "growth-lead": lead,
    "growth-pair-label": t`Italia, dal ${words.periodLabel(first)} al ${words.periodLabel(last)}`,
    "growth-pair-value": words.percentDelta(pair.italy),
    "growth-pair-note": t`crescita totale del PIL reale nel periodo: calcolo del portale`,
    "growth-pair-1-value": words.percentDelta(pair.italy),
    "growth-pair-2-value": words.percentDelta(pair.eu),
    ...comparisonScales(words, "growth-pair", [pair.italy, pair.eu]),
    ...comparisonScales(
      words,
      "growth-low",
      shownCountries(ranking).rows.map(row => row.value)
    ),
    ...comparisonScales(
      words,
      "growth-all",
      ranking.rows.map(row => row.value)
    ),
    ...recoveryPart,
    ...rankingPart,
    ...governmentPart
  };
}

// Ogni confronto dichiara la sua scala. Con un calo, lo zero è al centro e le barre negative
// vanno a sinistra; con soli aumenti, la scala parte da zero e usa tutta la larghezza.
function comparisonDomain(values: readonly number[]): { readonly low: number; readonly high: number } {
  if (values.some(value => value < 0)) {
    const limit = symmetricLimit(values);
    return { low: -limit, high: limit };
  }
  return { low: 0, high: roundedLimit(values) };
}

function comparisonScales(words: ComeVaWords, prefix: string, values: readonly number[]): Record<string, string> {
  const domain = comparisonDomain(values);
  return {
    [`${prefix}-scale-low`]: domain.low < 0 ? `${MINUS}${words.tick.format(-domain.low)}%` : "0",
    [`${prefix}-scale-high`]: `${words.tick.format(domain.high)}%`
  };
}

function comparisonWidths(prefix: string, values: readonly number[]): Record<string, string> {
  const domain = comparisonDomain(values);
  const span = domain.high - domain.low;
  const at = (value: number): number => barWidths([value - domain.low], span)[0] ?? 0;
  const zero = at(0);
  const widths: Record<string, string> = {};
  values.forEach((value, index) => {
    const key = `${prefix}-${String(index + 1)}`;
    const point = at(value);
    widths[key] = widthStyle(Math.round(Math.abs(point - zero) * 10) / 10);
    widths[`${key}-offset`] = widthStyle(Math.min(point, zero));
  });
  return widths;
}

function comparisonClass(values: readonly number[]): string {
  return `bar-row-track waterfall-track${comparisonDomain(values).low < 0 ? " signed-comparison-track" : ""}`;
}

// Le larghezze di tutte le barre della pagina, per nome di data-lead-width (vedi growthTexts).
export function growthWidths(snapshot: ComeVaSnapshot): Readonly<Record<string, string>> | null {
  const pair = pairGrowth(snapshot);
  const ranking = countryRanking(snapshot);
  if (pair === null || ranking === null) return null;
  const widths: Record<string, string> = {
    ...comparisonWidths("growth-pair", [pair.italy, pair.eu]),
    ...comparisonWidths(
      "growth-low",
      shownCountries(ranking).rows.map(row => row.value)
    ),
    ...comparisonWidths(
      "growth-all",
      [...ranking.rows].reverse().map(row => row.value)
    )
  };
  const changes = governmentChanges(snapshot);
  const limit = symmetricLimit(changes.flatMap(item => [item.italy ?? 0, item.eu ?? 0]));
  changes.forEach((item, index) => {
    const key = `growth-gov-${String(index + 1)}`;
    for (const [part, value] of [
      ["italy", item.italy],
      ["eu", item.eu]
    ] as const) {
      const half = halfWidths(value, limit);
      widths[`${key}-${part}-negative`] = widthStyle(half.negative);
      widths[`${key}-${part}-positive`] = widthStyle(half.positive);
    }
  });
  return widths;
}

// Le classi delle barre dei paesi, per nome di data-lead-class: l'Italia in primario (la risposta), gli
// altri paesi in grigio. La posizione dell'Italia dipende dai dati, quindi la classe la scrive lo
// script come le larghezze.
export function growthClasses(snapshot: ComeVaSnapshot): Readonly<Record<string, string>> | null {
  const ranking = countryRanking(snapshot);
  const pair = pairGrowth(snapshot);
  if (ranking === null || pair === null) return null;
  const role = (row: CountryGrowth): string => `bar-row-bar ${row.geo === ITALY ? "is-answer" : "is-context"}`;
  const classes: Record<string, string> = {
    "growth-pair-track": comparisonClass([pair.italy, pair.eu]),
    "growth-low-track": comparisonClass(shownCountries(ranking).rows.map(row => row.value)),
    "growth-all-track": comparisonClass(ranking.rows.map(row => row.value))
  };
  shownCountries(ranking).rows.forEach((row, index) => {
    classes[`growth-low-${String(index + 1)}`] = role(row);
  });
  [...ranking.rows].reverse().forEach((row, index) => {
    classes[`growth-all-${String(index + 1)}`] = role(row);
  });
  governmentChanges(snapshot).forEach((item, index) => {
    for (const country of ["italy", "eu"] as const) {
      classes[`growth-gov-${index + 1}-${country}-row`] = `gap-row${item[country] === null ? " is-missing-row" : ""}`;
    }
  });
  return classes;
}

// --- Le tabelle dei dettagli ----------------------------------------------------------------------
export interface GrowthTable {
  readonly caption: string;
  readonly head: readonly string[];
  readonly rows: readonly (readonly string[])[];
}

export interface GrowthTables {
  readonly recovery: GrowthTable;
  readonly countries: GrowthTable;
  readonly governments: GrowthTable;
}

// Le tre tabelle, con gli stessi numeri dei grafici: tutti i trimestri dell'indice T1 2008 = 100 (dal
// più recente), tutti i 27 paesi in classifica, tutti i periodi dei governi in ordine di tempo.
export function growthTables(t: Translate, locale: string, snapshot: ComeVaSnapshot): GrowthTables | null {
  const words = comeVaWords(t, locale);
  const figures = recoveryFigures(snapshot);
  const ranking = countryRanking(snapshot);
  const base = figures && period(snapshot, figures.base);
  if (figures === null || ranking === null || base === null) return null;
  const italy = rebased(seriesOf(snapshot, ITALY), figures.base);
  const eu = rebased(seriesOf(snapshot, EU), figures.base);
  const index = (value: number | null | undefined): string => (value == null ? t`n.d.` : words.one.format(value));
  const quarters = snapshot.gdp.quarters.map((key, position) => ({ key, position })).reverse();
  const first = period(snapshot, ranking.range.start);
  const last = period(snapshot, ranking.range.end);
  return {
    recovery: {
      caption: t`PIL reale, indice ${words.periodLabel(base)} = 100: calcolo del portale sull’indice Eurostat. Dal trimestre più recente.`,
      head: [t`Trimestre`, t`Italia`, t`UE-27`],
      rows: quarters.map(({ key, position }) => [words.periodLabel(quarterPeriod(key)), index(italy[position]), index(eu[position])])
    },
    countries: {
      caption:
        first === null || last === null
          ? t`Variazione del PIL reale, %: calcolo del portale.`
          : t`Variazione del PIL reale dal ${words.periodLabel(first)} al ${words.periodLabel(last)}, %: calcolo del portale. Dalla più alta.`,
      head: [t`Paese`, t`Posizione`, t`Variazione`],
      rows: ranking.rows.map((row, position) => [countryName(t, locale, row.geo), String(position + 1), words.percentDelta(row.value)])
    },
    governments: {
      caption: t`Variazione del PIL reale fra i trimestri confrontati, %, e divario in punti percentuali: calcolo del portale. In ordine di tempo.`,
      head: [t`Governo`, t`Trimestri`, t`Durata`, t`Italia`, t`UE-27`, t`Divario`],
      rows: governmentChanges(snapshot).map(item => {
        const from = period(snapshot, item.from);
        const to = period(snapshot, item.to);
        return [
          item.partial ? t`${item.government.name} (in carica)` : item.government.name,
          from === null || to === null || item.to <= item.from ? t`n.d.` : `${words.periodLabel(from)} → ${words.periodLabel(to)}`,
          months(t, item.months),
          item.italy === null ? t`n.d.` : words.percentDelta(item.italy),
          item.eu === null ? t`n.d.` : words.percentDelta(item.eu),
          item.italy === null || item.eu === null ? t`n.d.` : points(t, words, item.italy - item.eu)
        ];
      })
    }
  };
}

// La serie del grafico della seconda domanda: tutti i trimestri, Italia e UE-27 riportate a 100 sul T1
// 2008, e il trimestre del ritorno dell'Italia (−1 se non c'è).
export interface RecoverySeries {
  readonly quarters: readonly string[];
  readonly italy: readonly (number | null)[];
  readonly eu: readonly (number | null)[];
  readonly base: number;
  readonly back: number;
}

export function recoverySeries(snapshot: ComeVaSnapshot): RecoverySeries | null {
  const figures = recoveryFigures(snapshot);
  if (figures === null) return null;
  return {
    quarters: snapshot.gdp.quarters,
    italy: rebased(seriesOf(snapshot, ITALY), figures.base),
    eu: rebased(seriesOf(snapshot, EU), figures.base),
    base: figures.base,
    back: figures.italy.kind === "recovered" ? figures.italy.index : -1
  };
}

// Gli stessi elenchi completi delle tabelle: cifre non arrotondate, trimestri ISO e unità nelle colonne.
// Un valore mancante resta una cella vuota, mai zero. Non si esporta la selezione di otto paesi.
export interface GrowthCsvFiles {
  readonly recovery: CsvFile;
  readonly countries: CsvFile;
  readonly governments: CsvFile;
}

export function growthCsvFiles(t: Translate, locale: string, snapshot: ComeVaSnapshot): GrowthCsvFiles | null {
  const recovery = recoverySeries(snapshot);
  const ranking = countryRanking(snapshot);
  if (recovery === null || ranking === null) return null;
  const from = snapshot.gdp.quarters[ranking.range.start];
  const to = snapshot.gdp.quarters[ranking.range.end];
  if (from === undefined || to === undefined) return null;
  return {
    recovery: {
      filename: "crescita-recupero-2008.csv",
      head: [t`Trimestre`, t`Italia, indice T1 2008 = 100`, t`UE-27, indice T1 2008 = 100`],
      rows: snapshot.gdp.quarters.map((quarter, index) => [quarter, recovery.italy[index] ?? null, recovery.eu[index] ?? null]).reverse()
    },
    countries: {
      filename: `crescita-paesi-${from}-${to}.csv`,
      head: [t`Codice paese`, t`Paese`, t`Posizione`, t`Dal trimestre`, t`Al trimestre`, t`Variazione (%)`],
      rows: ranking.rows.map((row, index) => [row.geo, countryName(t, locale, row.geo), index + 1, from, to, row.value])
    },
    governments: {
      filename: "crescita-governi.csv",
      head: [
        t`Governo`,
        t`Dal trimestre`,
        t`Al trimestre`,
        t`Durata (mesi)`,
        t`In carica (1 = sì, 0 = no)`,
        t`Italia (%)`,
        t`UE-27 (%)`,
        t`Italia meno UE-27 (punti percentuali)`
      ],
      rows: governmentChanges(snapshot).map(row => [
        row.government.name,
        snapshot.gdp.quarters[row.from] ?? null,
        snapshot.gdp.quarters[row.to] ?? null,
        row.months,
        row.partial ? 1 : 0,
        row.italy,
        row.eu,
        row.italy === null || row.eu === null ? null : row.italy - row.eu
      ])
    }
  };
}
