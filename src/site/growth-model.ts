// /crescita sul modello A2 (CLAUDE.md, «Il modello A2»), nella direzione di «Il dato parla da sé»:
// «Cresciamo quanto gli altri?» risposto con la crescita del PIL reale dell'Italia e dell'UE nello stesso
// periodo (due barre), i 27 paesi in ordine, il ritorno al livello del 2008 e una riga per periodo di
// governo. Le due domande per abitante e per ora lavorata stanno in src/site/growth-rates-model.ts. Frasi,
// cifre, larghezze e classi escono da qui: le scrive nell'HTML scripts/build-leads.ts, le riscrive il browser
// all'arrivo dei dati (src/site/growth-page.ts) e test/leads.test.ts controlla che dicano quello che
// dice lo snapshot. Le due linee nel tempo le disegna scripts/build-italy.ts. Foglia senza DOM.
//
// Una fonte sola, come-va.json: il PIL trimestrale in volume di Eurostat (namq_10_gdp, CLV_I15, SCA:
// indice 2015 = 100, corretto per la stagione e i giorni lavorativi) per i 27 paesi e l'UE-27, e la
// cronologia dei governi della Presidenza del Consiglio. Ogni variazione, ogni confronto con il livello
// del 2008 e ogni attribuzione di un periodo a un governo sono calcoli del portale, e la pagina lo dice.

import { countryName as regionName } from "./country-name.ts";
import type { CardTable } from "./card-table.ts";
import { roundedLimit, widthStyle } from "./answer-bars.ts";
import { comeVaWords, date, DAY, quarterMonths, quarterPeriod, type ComeVaWords, type Period } from "./come-va-model.ts";
import { assertNever } from "./errors.ts";
import type { CsvFile } from "./csv.ts";
import { rankBarClass, rankBarWidths, rankBars } from "./rank-bars.ts";
import type { ComeVaSnapshot, Government, Translate } from "./types.ts";
import { scaleBarWidth } from "./scale-bars.ts";

// L'aggregato europeo del confronto: i 27 Stati di oggi, anche negli anni in cui l'Unione ne contava
// meno. EA21, l'area euro, resta fuori dalla pagina.
export const EU = "EU27_2020";
export const ITALY = "IT";

// Il livello di confronto della seconda domanda, scelto dalla consegna («Recupero rispetto al T1
// 2008»): l'ultimo trimestre prima del calo del 2008. È una scelta della pagina, non un dato.
export const RECOVERY_BASE = "2008-Q1";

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

// --- Domanda 4: il ritorno al livello del T1 2008 ------------------------------------------------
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

// I trimestri di fila in cui si produce meno che nel trimestre di confronto (below) e quelli in cui no.
// values è quanto si produce in più o in meno di allora, in % (recoverySeries): un trimestre senza
// dato non è «sotto».
export interface RecoveryRun {
  readonly below: boolean;
  readonly quarters: number;
}

export function recoveryRuns(values: readonly (number | null)[]): readonly RecoveryRun[] {
  const runs: RecoveryRun[] = [];
  for (const value of values) {
    const below = value !== null && value < 0;
    const last = runs.at(-1);
    if (last?.below === below) runs[runs.length - 1] = { below, quarters: last.quarters + 1 };
    else runs.push({ below, quarters: 1 });
  }
  return runs;
}

// I tratti «sotto» che cominciano dopo il trimestre del ritorno (back, −1 se non c'è): dove cominciano e
// quanti trimestri durano, contando dal trimestre di confronto. Nei dettagli la pagina li dice a parole.
function laterBelow(values: readonly (number | null)[], back: number): readonly { readonly start: number; readonly quarters: number }[] {
  if (back < 0) return [];
  const later: { readonly start: number; readonly quarters: number }[] = [];
  let start = 0;
  for (const run of recoveryRuns(values)) {
    if (run.below && start > back) later.push({ start, quarters: run.quarters });
    start += run.quarters;
  }
  return later;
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

// --- Domanda 6: i periodi dei governi --------------------------------------------------------------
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
// Il nome di un paese nella lingua della pagina (EL è la Grecia per Eurostat, GR per lo standard).
// L'aggregato europeo nelle schede è «UE»; «UE-27» resta nelle tabelle dei dettagli.
export function countryName(t: Translate, locale: string, geo: string): string {
  if (geo === EU) return t`UE-27`;
  return regionName(locale, geo);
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

// Il trimestre con i suoi mesi, «aprile-giugno 2022»: «T2» e «secondo trimestre» chiedevano al lettore
// quali mesi fossero.
function monthsOf(t: Translate, snapshot: ComeVaSnapshot, index: number): string {
  const found = period(snapshot, index);
  return found === null ? "" : quarterMonths(t, found);
}

// La frase d'apertura: la crescita nello stesso periodo, in Italia e nell'UE, con gli anni dei due
// trimestri confrontati (i trimestri, con i loro mesi, sono nei dettagli della prima scheda). Il PIL
// reale è detto con le parole delle altre pagine: quello che il paese produce, tolti gli aumenti dei prezzi.
export function growthLead(t: Translate, locale: string, snapshot: ComeVaSnapshot): string | null {
  const pair = pairGrowth(snapshot);
  const first = pair && period(snapshot, pair.range.start);
  const last = pair && period(snapshot, pair.range.end);
  if (pair === null || first === null || last === null) return null;
  const words = comeVaWords(t, locale);
  return pair.italy > 0 && pair.eu > 0
    ? t`Dal ${first.year} al ${last.year} quello che l’Italia produce in un anno (il PIL) è cresciuto ${words.ofArticle(pair.italy)}${words.percent(pair.italy)}, tolti gli aumenti dei prezzi. Nell’Unione europea (UE) ${words.ofArticle(pair.eu)}${words.percent(pair.eu)}.`
    : t`Dal ${first.year} al ${last.year} quello che l’Italia produce in un anno (il PIL) ${grew(t, words, pair.italy)}, tolti gli aumenti dei prezzi. Nell’Unione europea (UE) ${grew(t, words, pair.eu)}.`;
}

// La risposta della quarta domanda, a parole e in anni: la usa anche /italia-in-numeri. Il primo anno in cui
// l'Italia è tornata a produrre più che nel trimestre di confronto, e quello dell'UE.
export function recoveryAnswer(
  t: Translate,
  snapshot: ComeVaSnapshot,
  figures: RecoveryFigures
): { readonly label: string; readonly value: string; readonly context: string } {
  const eu = figures.eu.kind === "recovered" ? period(snapshot, figures.eu.index) : null;
  const context = eu === null ? "" : t`L’Unione europea ci era riuscita nel ${eu.year}.`;
  const base = monthsOf(t, snapshot, figures.base);
  switch (figures.italy.kind) {
    case "recovered":
      return {
        label: t`L’Italia è tornata a produrre più che a inizio 2008 solo nel`,
        value: String(period(snapshot, figures.italy.index)?.year ?? ""),
        context
      };
    case "below":
      return { label: t`Italia, rispetto a ${base}`, value: t`Non ancora tornata`, context };
    case "neverBelow":
      return { label: t`Italia, rispetto a ${base}`, value: t`Mai scesa sotto`, context };
    default:
      return assertNever(figures.italy, "ritorno dell'Italia");
  }
}

// Da quando la crescita dell'Italia contata dal primo trimestre comune è sempre sotto quella dell'UE: il
// trimestre dopo l'ultimo in cui non lo era. null se oggi l'Italia non è sotto.
export function behindSince(snapshot: ComeVaSnapshot): number | null {
  const range = commonRange(snapshot, [ITALY, EU]);
  if (range === null) return null;
  const italy = seriesOf(snapshot, ITALY);
  const eu = seriesOf(snapshot, EU);
  for (let index = range.end; index >= range.start; index -= 1) {
    const own = change(italy, range.start, index);
    const union = change(eu, range.start, index);
    if (own === null || union === null || own < union) continue;
    return index === range.end ? null : index + 1;
  }
  return null;
}

// La risposta a «Quando siamo rimasti indietro?»: l'anno da cui l'Italia è sempre sotto, poi il ritorno al
// livello di inizio 2008. Senza l'uno o l'altro la scheda risponde solo con il ritorno.
function gapAnswer(
  t: Translate,
  snapshot: ComeVaSnapshot,
  figures: RecoveryFigures
): { readonly label: string; readonly value: string; readonly context: string } {
  const since = behindSince(snapshot);
  const opened = since === null ? null : period(snapshot, since);
  const start = period(snapshot, commonRange(snapshot, [ITALY, EU])?.start ?? -1);
  const italy = figures.italy.kind === "recovered" ? period(snapshot, figures.italy.index) : null;
  const eu = figures.eu.kind === "recovered" ? period(snapshot, figures.eu.index) : null;
  if (opened === null || start === null || italy === null || eu === null) return recoveryAnswer(t, snapshot, figures);
  return {
    label: t`Da quando la crescita dell’Italia, contata dal ${start.year}, è sempre sotto quella dell’UE`,
    value: String(opened.year),
    context: t`L’Italia è tornata a produrre più che a inizio 2008 solo nel ${italy.year}, l’UE già nel ${eu.year}.`
  };
}

function recoveryTexts(t: Translate, words: ComeVaWords, snapshot: ComeVaSnapshot, figures: RecoveryFigures): Record<string, string> {
  const base = monthsOf(t, snapshot, figures.base);
  const last = monthsOf(t, snapshot, figures.last);
  const gap = Math.abs(figures.italyNow);
  const now =
    figures.italyNow >= 0
      ? t`Nel trimestre ${last} l’Italia produce ${words.thePercent(gap)} in più che nel trimestre ${base}.`
      : t`Nel trimestre ${last} l’Italia produce ${words.thePercent(gap)} in meno che nel trimestre ${base}.`;
  const series = recoverySeries(snapshot);
  const again = [
    { italian: true, values: series?.italy ?? [], found: figures.italy },
    { italian: false, values: series?.eu ?? [], found: figures.eu }
  ].flatMap(({ italian, values, found }) =>
    laterBelow(values, found.kind === "recovered" ? found.index - figures.base : -1).map(run => {
      const from = monthsOf(t, snapshot, figures.base + run.start);
      const when = run.quarters === 1 ? t`nel trimestre ${from}` : t`per ${run.quarters} trimestri, da ${from}`;
      return italian
        ? t`Dopo il ritorno, l’Italia ha prodotto di nuovo meno di allora ${when}.`
        : t`Dopo il ritorno, l’UE ha prodotto di nuovo meno di allora ${when}.`;
    })
  );
  const back =
    figures.italy.kind === "recovered" && figures.eu.kind === "recovered"
      ? t`L’Italia ci è tornata nel trimestre ${monthsOf(t, snapshot, figures.italy.index)}, l’UE nel trimestre ${monthsOf(t, snapshot, figures.eu.index)}.`
      : "";
  const answer = gapAnswer(t, snapshot, figures);
  const since = behindSince(snapshot);
  const opened =
    since === null
      ? ""
      : t`L’Italia è sempre sotto l’UE dal trimestre ${monthsOf(t, snapshot, since)}: è un calcolo del portale, contando dal primo trimestre del confronto.`;
  return {
    "growth-recovery-label": answer.label,
    "growth-recovery-value": answer.value,
    "growth-recovery-context": answer.context,
    "growth-recovery-now": [opened, back, now, ...again].filter(text => text !== "").join(" ")
  };
}

// La crescita dell'UE-27 fra gli stessi trimestri della fila dei paesi: la linea di riferimento delle
// colonne. null se la serie dell'UE non ha quei trimestri: la linea non si disegna.
function rankingUnion(snapshot: ComeVaSnapshot, ranking: CountryRanking): number | null {
  return change(seriesOf(snapshot, EU), ranking.range.start, ranking.range.end);
}

function rankingTexts(t: Translate, locale: string, words: ComeVaWords, snapshot: ComeVaSnapshot, ranking: CountryRanking): Record<string, string> | null {
  const union = rankingUnion(snapshot, ranking);
  const first = period(snapshot, ranking.range.start);
  const last = period(snapshot, ranking.range.end);
  if (first === null || last === null || !ranking.rows.length) return null;
  const count = ranking.rows.length;
  return {
    "growth-rank-label": t`Posto dell’Italia per crescita di tutto il paese fra i ${count} paesi dell’UE, dal ${first.year} al ${last.year}`,
    "growth-rank-value": t`${ranking.italyRank}º su ${count}`,
    "growth-rank-eu-label": union === null ? "" : t`UE ${words.percentDelta(union)}`,
    ...Object.fromEntries(
      ranking.rows.flatMap((row, index) => [
        [`growth-rank-name-${String(index + 1)}`, countryName(t, locale, row.geo)],
        [`growth-rank-value-${String(index + 1)}`, words.percentDelta(row.value)]
      ])
    ),
    "growth-rank-quarters": t`I trimestri confrontati sono ${quarterMonths(t, first)} e ${quarterMonths(t, last)}.`
  };
}

// Gli anni in cui un governo è stato in carica, dalle sue date: i trimestri confrontati sono nei dettagli.
function governmentYears(item: GovernmentChange): string {
  if (item.to <= item.from) return "";
  const from = new Date(date(item.government.start)).getUTCFullYear();
  // Per il governo in carica until è il primo giorno dopo l'ultimo trimestre: l'anno è quello del giorno prima.
  const to = new Date(item.partial ? item.until - 1 : item.until).getUTCFullYear();
  return from === to ? String(from) : `${String(from)}-${String(to)}`;
}

// Le righe della sesta domanda: una per periodo di governo, in ordine di tempo, con il nome, gli anni e le due
// crescite. Il quadratino davanti al nome dice se l'Italia è cresciuta meno dell'UE (lower), no (other: di
// più o uguale) o se manca un dato (missing: non è né l'uno né l'altro). Una fila di dodici quadratini con
// tre nomi, fino al 22 dicembre 2026, lasciava ai lettori le domande «quali governi?» e «di quanto?».
type GovernmentState = "lower" | "other" | "missing";

function governmentState(item: GovernmentChange): GovernmentState {
  if (item.italy === null || item.eu === null) return "missing";
  return item.italy < item.eu ? "lower" : "other";
}

function governmentTexts(t: Translate, words: ComeVaWords, snapshot: ComeVaSnapshot): Record<string, string> | null {
  const changes = governmentChanges(snapshot);
  const measured = changes.filter(item => governmentState(item) !== "missing");
  if (!measured.length) return null;
  const lower = measured.filter(item => governmentState(item) === "lower");
  const others = measured.filter(item => governmentState(item) === "other").map(item => item.government.name);
  const years = (item: GovernmentChange): string => {
    const found = governmentYears(item);
    return found && item.partial ? t`${found}, in carica` : found;
  };
  const figure = (value: number | null): string => (value === null ? t`n.d.` : words.percentDelta(value));
  return {
    "growth-gov-label": t`Periodi di governo in cui l’Italia è cresciuta meno dell’UE`,
    "growth-gov-value": t`${lower.length} su ${measured.length}`,
    "growth-gov-note":
      others.length === 0
        ? t`In tutti i periodi l’Italia è cresciuta meno.`
        : others.length === 1
          ? t`L’eccezione è il periodo del governo ${others.join(", ")}.`
          : t`Le eccezioni sono i periodi dei governi ${others.join(", ")}.`,
    ...Object.fromEntries(
      changes.flatMap((item, index) => {
        const name = `growth-gov-${String(index + 1)}`;
        return [
          [`${name}-name`, item.government.name],
          [`${name}-years`, years(item)],
          [`${name}-italy`, figure(item.italy)],
          [`${name}-eu`, figure(item.eu)]
        ];
      })
    )
  };
}

// La scala delle due barre della prima domanda: da zero alla cifra tonda che contiene la crescita più
// alta. Un calo non entra nella scala: la sua barra non si disegna.
function pairLimit(pair: PairGrowth): number {
  return roundedLimit([pair.italy, pair.eu].filter(value => value > 0));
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
  const rankingPart = rankingTexts(t, locale, words, snapshot, ranking);
  const governmentPart = governmentTexts(t, words, snapshot);
  if (rankingPart === null || governmentPart === null) return null;
  return {
    "growth-lead": lead,
    "growth-phone-value": words.percentDelta(pair.italy),
    "growth-phone-context": t`Così è cambiato quanto produce l’Italia dal ${first.year} al ${last.year}, tolti gli aumenti dei prezzi.`,
    "growth-pair-axis": t`Crescita fra ${quarterMonths(t, first)} e ${quarterMonths(t, last)}, tolti gli aumenti dei prezzi`,
    "growth-pair-1-value": words.percentDelta(pair.italy),
    "growth-pair-2-value": words.percentDelta(pair.eu),
    "growth-pair-scale-mid": words.tick.format(pairLimit(pair) / 2),
    "growth-pair-scale-high": `${words.tick.format(pairLimit(pair))}%`,
    "growth-pair-missing":
      pair.italy < 0 || pair.eu < 0 ? t`Un calo non si può disegnare come una barra che parte da zero: la sua barra non c’è, e la cifra resta scritta.` : "",
    "growth-pair-quarters": t`I trimestri confrontati sono ${quarterMonths(t, first)} e ${quarterMonths(t, last)}.`,
    ...recoveryTexts(t, words, snapshot, figures),
    ...rankingPart,
    ...governmentPart
  };
}

// Le cifre che servono solo al titolo di ricerca (search-heads.ts): l'anno da cui parte il confronto.
export function growthHeadFigures(snapshot: ComeVaSnapshot): Readonly<Record<string, string>> | null {
  const pair = pairGrowth(snapshot);
  const first = pair && period(snapshot, pair.range.start);
  return first === null ? null : { "growth-pair-since": `${first.year}` };
}

// Le larghezze della pagina, per nome di data-lead-width: le due barre della prima domanda (la crescita
// dell'Italia e quella dell'UE sulla stessa scala da zero; zero per un calo, che non si disegna) e la
// classifica dei paesi.
export function growthWidths(snapshot: ComeVaSnapshot): Readonly<Record<string, string>> | null {
  const pair = pairGrowth(snapshot);
  const ranking = countryRanking(snapshot);
  if (pair === null || ranking === null) return null;
  const limit = pairLimit(pair);
  return {
    ...rankingWidths(snapshot, ranking),
    "growth-pair-1-fill": scaleBarWidth(pair.italy, limit) ?? widthStyle(0),
    "growth-pair-2-fill": scaleBarWidth(pair.eu, limit) ?? widthStyle(0)
  };
}

// Le barre della classifica dei paesi e la linea dell'UE, tutte sulla stessa scala; un paese sotto lo
// zero ha la sua barra a sinistra della linea dello zero. Senza la crescita dell'UE fra gli stessi
// trimestri la linea tratteggiata sta sullo zero e la sua scritta è vuota.
function rankingWidths(snapshot: ComeVaSnapshot, ranking: CountryRanking): Readonly<Record<string, string>> {
  const bars = rankBars(
    ranking.rows.map(row => row.value),
    rankingUnion(snapshot, ranking)
  );
  return bars === null ? {} : { [`growth-rank-ref`]: widthStyle(bars.zero), ...rankBarWidths("growth-rank", bars) };
}

// Le classi che dipendono dai dati, per nome di data-lead-class: le due barre della prima domanda (una
// crescita sotto zero non ha barra), la riga dell'Italia nella classifica dei paesi, e per ogni governo
// il colore del suo quadratino.
export function growthClasses(snapshot: ComeVaSnapshot): Readonly<Record<string, string>> | null {
  const ranking = countryRanking(snapshot);
  const pair = pairGrowth(snapshot);
  if (ranking === null || pair === null) return null;
  const classes: Record<string, string> = {
    "growth-pair-1-block": pair.italy < 0 ? "scale-bar is-missing-row" : "scale-bar is-answer",
    "growth-pair-2-block": pair.eu < 0 ? "scale-bar is-missing-row" : "scale-bar"
  };
  ranking.rows.forEach((row, index) => {
    classes[`growth-rank-row-${String(index + 1)}`] = rankBarClass(row.value, row.geo === ITALY);
  });
  governmentChanges(snapshot).forEach((item, index) => {
    const state = governmentState(item);
    classes[`growth-gov-${String(index + 1)}-row`] = `period-row${state === "lower" ? " is-answer" : state === "missing" ? " is-missing" : ""}`;
  });
  return classes;
}

// --- Le tabelle dei dettagli ----------------------------------------------------------------------
export type GrowthTable = CardTable;

export interface GrowthTables {
  readonly recovery: GrowthTable;
  readonly countries: GrowthTable;
  readonly governments: GrowthTable;
}

// Le tre tabelle, con gli stessi numeri dei disegni: dal trimestre di confronto in poi quanto si produce
// in più o in meno di allora (dal più recente), tutti i 27 paesi in classifica, tutti i periodi dei
// governi in ordine di tempo. Qui restano «UE-27», i punti del divario e la durata in mesi.
export function growthTables(t: Translate, locale: string, snapshot: ComeVaSnapshot): GrowthTables | null {
  const words = comeVaWords(t, locale);
  const series = recoverySeries(snapshot);
  const ranking = countryRanking(snapshot);
  const base = series && period(snapshot, series.base);
  if (series === null || ranking === null || base === null) return null;
  const versus = (value: number | null | undefined): string => (value == null ? t`n.d.` : words.percentDelta(value));
  const quarters = series.quarters.map((key, position) => ({ key, position })).reverse();
  const first = period(snapshot, ranking.range.start);
  const last = period(snapshot, ranking.range.end);
  return {
    recovery: {
      caption: t`PIL reale rispetto al trimestre ${quarterMonths(t, base)}, in %: calcolo del portale sull’indice Eurostat. Dal trimestre più recente.`,
      head: [t`Trimestre`, t`Italia`, t`UE-27`],
      rows: quarters.map(({ key, position }) => [quarterMonths(t, quarterPeriod(key)), versus(series.italy[position]), versus(series.eu[position])])
    },
    countries: {
      caption:
        first === null || last === null
          ? t`Variazione del PIL reale, %: calcolo del portale.`
          : t`Variazione del PIL reale fra ${quarterMonths(t, first)} e ${quarterMonths(t, last)}, %: calcolo del portale. Dalla più alta.`,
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
          from === null || to === null || item.to <= item.from ? t`n.d.` : `${quarterMonths(t, from)} → ${quarterMonths(t, to)}`,
          months(t, item.months),
          item.italy === null ? t`n.d.` : words.percentDelta(item.italy),
          item.eu === null ? t`n.d.` : words.percentDelta(item.eu),
          item.italy === null || item.eu === null ? t`n.d.` : points(t, words, item.italy - item.eu)
        ];
      })
    }
  };
}

// La serie della quarta domanda (tabella e CSV): dal trimestre di confronto (T1 2008) in poi, quanto
// producono Italia e UE-27 in più o in meno di allora, in % (lo zero è il livello di quel trimestre), e
// il trimestre del ritorno dell'Italia (−1 se non c'è). base è la posizione del trimestre di confronto
// in gdp.quarters: quarters[0] è quel trimestre, e back è una posizione in quarters.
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
  const versus = (geo: string): readonly (number | null)[] =>
    rebased(seriesOf(snapshot, geo), figures.base)
      .slice(figures.base)
      .map(value => (value === null ? null : value - 100));
  return {
    quarters: snapshot.gdp.quarters.slice(figures.base),
    italy: versus(ITALY),
    eu: versus(EU),
    base: figures.base,
    back: figures.italy.kind === "recovered" ? figures.italy.index - figures.base : -1
  };
}

// Gli stessi elenchi completi delle tabelle: cifre non arrotondate, trimestri ISO e unità nelle colonne.
// Un valore mancante resta una cella vuota, mai zero.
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
      head: [t`Trimestre`, t`Italia, % rispetto al T1 2008`, t`UE-27, % rispetto al T1 2008`],
      rows: recovery.quarters.map((quarter, index) => [quarter, recovery.italy[index] ?? null, recovery.eu[index] ?? null]).reverse()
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
