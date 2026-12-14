// /crescita sul modello A2 (CLAUDE.md, «Il modello A2»), nella direzione di «Il dato parla da sé»
// (13 dicembre 2026): «Cresciamo quanto gli altri?» risposto con la crescita del PIL reale dell'Italia e
// dell'UE nello stesso periodo, poi quattro domande, ognuna con la sua forma: quadratini che si contano
// (100 di partenza più quelli aggiunti), due strisce nel tempo piene fino al ritorno al livello del 2008,
// una fila di 27 quadratini in ordine, una fila con un quadratino per periodo di governo. Frasi, cifre,
// larghezze e classi escono da qui: le scrive nell'HTML scripts/build-leads.ts, le riscrive il browser
// all'arrivo dei dati (src/site/growth-page.ts) e test/leads.test.ts controlla che dicano quello che
// dice lo snapshot. Foglia senza DOM.
//
// Una fonte sola, come-va.json: il PIL trimestrale in volume di Eurostat (namq_10_gdp, CLV_I15, SCA:
// indice 2015 = 100, corretto per la stagione e i giorni lavorativi) per i 27 paesi e l'UE-27, e la
// cronologia dei governi della Presidenza del Consiglio. Ogni variazione, ogni confronto con il livello
// del 2008 e ogni attribuzione di un periodo a un governo sono calcoli del portale, e la pagina lo dice.

import { rankPlace, roundedLimit, widthStyle } from "./answer-bars.ts";
import { comeVaWords, date, DAY, quarterMonths, quarterPeriod, type ComeVaWords, type Period } from "./come-va-model.ts";
import { assertNever } from "./errors.ts";
import type { CsvFile } from "./csv.ts";
import { rankColumns } from "./rank-columns.ts";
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

// Le due strisce della seconda domanda, Italia e UE: ognuna va dal trimestre di confronto all'ultimo
// trimestre della serie ed è piena fino al trimestre del ritorno (il tempo passato prima di tornare a
// produrre più di allora). filled sono i trimestri pieni: fino al ritorno, tutta la striscia se il
// ritorno non c'è ancora, zero se la serie non è mai scesa sotto. back è la posizione del trimestre del
// ritorno nella striscia (−1 se non c'è). Un calo sotto quel livello dopo il ritorno (nell'UE, un
// trimestre del 2020) non è disegnato: sette lettori su sette non sapevano dire che cosa fosse quel
// segno, con o senza la sua data. Lo dice una frase nei dettagli (laterBelow).
interface RecoveryStrip {
  readonly key: string;
  readonly values: readonly (number | null)[];
  readonly back: number;
  readonly filled: number;
  readonly total: number;
}

function recoveryStrips(snapshot: ComeVaSnapshot): readonly RecoveryStrip[] | null {
  const figures = recoveryFigures(snapshot);
  const series = recoverySeries(snapshot);
  if (figures === null || series === null) return null;
  const total = series.quarters.length;
  const strip = (key: string, values: readonly (number | null)[], found: Recovery): RecoveryStrip => {
    const back = found.kind === "recovered" ? found.index - figures.base : -1;
    return { key, values, back, filled: found.kind === "recovered" ? back : found.kind === "below" ? total : 0, total };
  };
  return [strip("it", series.italy, figures.italy), strip("eu", series.eu, figures.eu)];
}

// I tratti «sotto» che cominciano dopo il trimestre del ritorno: dove cominciano (posizione nella
// striscia) e quanti trimestri durano. Nei dettagli la pagina li dice a parole.
function laterBelow(strip: RecoveryStrip): readonly { readonly start: number; readonly quarters: number }[] {
  if (strip.back < 0) return [];
  const later: { readonly start: number; readonly quarters: number }[] = [];
  let start = 0;
  for (const run of recoveryRuns(strip.values)) {
    if (run.below && start > strip.back) later.push({ start, quarters: run.quarters });
    start += run.quarters;
  }
  return later;
}

const share = (part: number, total: number): number => (total > 0 ? Math.round((part / total) * 10000) / 100 : 0);

// Dove sta la data del ritorno sotto la sua striscia: comincia dalla fine del tratto pieno, o ci finisce
// quando quella fine è nella metà destra (la data non esce dalla scheda), come il nome nella fila dei paesi.
function stripMark(strip: RecoveryStrip): { readonly offset: number; readonly end: boolean } {
  const at = Math.max(0, strip.back);
  const end = at > strip.total / 2;
  return { offset: share(end ? strip.total - at : at, strip.total), end };
}

// La scala sotto le due strisce: tre anni scritti dove comincia il loro primo trimestre (il primo anno
// della striscia e due più avanti, a passo uguale) e l'anno dell'ultimo trimestre alla fine. Senza una
// scala due lettori su sette non sapevano dire che cosa misurasse la lunghezza di una striscia. at è la
// posizione nella striscia, in trimestri dal trimestre di confronto.
const SCALE_TICKS = 3;

export interface RecoveryScale {
  readonly ticks: readonly { readonly year: string; readonly at: number }[];
  readonly end: string;
  readonly total: number;
}

export function recoveryScale(quarters: readonly string[]): RecoveryScale | null {
  const years = quarters.flatMap((quarter, at) => (quarter.endsWith("-Q1") ? [{ year: quarter.slice(0, 4), at }] : []));
  const end = quarters.at(-1)?.slice(0, 4);
  if (end === undefined || years.length <= SCALE_TICKS) return null;
  const step = Math.max(1, Math.round((years.length - 1) / SCALE_TICKS));
  const ticks = years.filter((_, index) => index % step === 0).slice(0, SCALE_TICKS);
  return ticks.length === SCALE_TICKS ? { ticks, end, total: quarters.length } : null;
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
// Il nome di un paese nella lingua della pagina (EL è la Grecia per Eurostat, GR per lo standard).
// L'aggregato europeo nelle schede è «UE»; «UE-27» resta nelle tabelle dei dettagli.
export function countryName(t: Translate, locale: string, geo: string): string {
  if (geo === EU) return t`UE-27`;
  return new Intl.DisplayNames([locale], { type: "region" }).of(geo === "EL" ? "GR" : geo) ?? geo;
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

// Quanto dura un tratto di trimestri, in anni e mesi: tre mesi per trimestre. «14 anni e 3 mesi».
function span(t: Translate, quarters: number): string {
  const years = Math.floor(quarters / 4);
  const rest = (quarters % 4) * 3;
  const yearWords = years === 1 ? t`1\u00a0anno` : t`${years}\u00a0anni`;
  if (years === 0) return months(t, rest);
  return rest === 0 ? yearWords : t`${yearWords} e ${months(t, rest)}`;
}

function points(t: Translate, words: ComeVaWords, value: number): string {
  return t`${words.sign(value)}${words.one.format(Math.abs(value))}\u00a0punti`;
}

function period(snapshot: ComeVaSnapshot, index: number): Period | null {
  const key = snapshot.gdp.quarters[index];
  return key === undefined ? null : quarterPeriod(key);
}

// Il trimestre con i suoi mesi, «aprile-giugno 2022»: «T2» e «secondo trimestre» chiedevano al lettore
// quali mesi fossero. Con l'iniziale maiuscola quando è la cifra grande di una scheda.
function monthsOf(t: Translate, snapshot: ComeVaSnapshot, index: number): string {
  const found = period(snapshot, index);
  return found === null ? "" : quarterMonths(t, found);
}

function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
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

// Gli anni della scala sotto le strisce: quelli dei tre segni e l'anno dell'ultimo trimestre.
function scaleTexts(snapshot: ComeVaSnapshot): Record<string, string> {
  const scale = recoveryScale(recoverySeries(snapshot)?.quarters ?? []);
  const texts: Record<string, string> = { "growth-recovery-end": scale?.end ?? "" };
  scale?.ticks.forEach((tick, index) => {
    texts[`growth-recovery-tick-${String(index + 1)}-label`] = tick.year;
  });
  return texts;
}

function recoveryTexts(t: Translate, words: ComeVaWords, snapshot: ComeVaSnapshot, figures: RecoveryFigures): Record<string, string> {
  const base = monthsOf(t, snapshot, figures.base);
  const last = monthsOf(t, snapshot, figures.last);
  const gap = Math.abs(figures.italyNow);
  const now =
    figures.italyNow >= 0
      ? t`Nel trimestre ${last} l’Italia produce ${words.thePercent(gap)} in più che nel trimestre ${base}.`
      : t`Nel trimestre ${last} l’Italia produce ${words.thePercent(gap)} in meno che nel trimestre ${base}.`;
  const mark = (found: Recovery): string => (found.kind === "recovered" ? monthsOf(t, snapshot, found.index) : "");
  const again = (recoveryStrips(snapshot) ?? []).flatMap(strip =>
    laterBelow(strip).map(run => {
      const from = monthsOf(t, snapshot, figures.base + run.start);
      const when = run.quarters === 1 ? t`nel trimestre ${from}` : t`per ${run.quarters} trimestri, da ${from}`;
      return strip.key === "it"
        ? t`Dopo il ritorno, l’Italia ha prodotto di nuovo meno di allora ${when}.`
        : t`Dopo il ritorno, l’UE ha prodotto di nuovo meno di allora ${when}.`;
    })
  );
  const answer = ((): { readonly label: string; readonly value: string } => {
    switch (figures.italy.kind) {
      case "recovered":
        return {
          label: t`Italia: quando è tornata a produrre più che a ${base}`,
          value: capital(monthsOf(t, snapshot, figures.italy.index))
        };
      case "below":
        return { label: t`Italia, rispetto a ${base}`, value: t`Non ancora tornata` };
      case "neverBelow":
        return { label: t`Italia, rispetto a ${base}`, value: t`Mai scesa sotto` };
      default:
        return assertNever(figures.italy, "ritorno dell'Italia");
    }
  })();
  return {
    "growth-recovery-label": answer.label,
    "growth-recovery-value": answer.value,
    "growth-recovery-key": t`Il tempo che ci è voluto per tornare.`,
    "growth-recovery-it-span": figures.italy.kind === "recovered" ? span(t, figures.italy.index - figures.base) : "",
    "growth-recovery-eu-span": figures.eu.kind === "recovered" ? span(t, figures.eu.index - figures.base) : "",
    "growth-recovery-it-mark-label": mark(figures.italy),
    "growth-recovery-eu-mark-label": mark(figures.eu),
    ...scaleTexts(snapshot),
    "growth-recovery-now": [now, ...again].join(" ")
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
  const top = ranking.rows[0];
  const bottom = ranking.rows.at(-1);
  const italy = ranking.rows[ranking.italyRank - 1];
  if (first === null || last === null || top === undefined || bottom === undefined || italy === undefined) return null;
  const count = ranking.rows.length;
  // L'Italia ha il suo nome sotto il quadratino, tranne quando è già uno dei due estremi scritti sopra.
  const named = top.geo !== ITALY && bottom.geo !== ITALY;
  return {
    "growth-rank-label": t`Posto dell’Italia per crescita fra i ${count} paesi dell’UE, dal ${first.year} al ${last.year}`,
    "growth-rank-value": t`${ranking.italyRank}º su ${count}`,
    "growth-rank-key": t`${count} colonne, una per paese: più alta dove la produzione è cresciuta di più.`,
    "growth-rank-eu-label": union === null ? "" : t`UE ${words.percentDelta(union)}`,
    "growth-rank-top-name": countryName(t, locale, top.geo),
    "growth-rank-top-value": words.percentDelta(top.value),
    "growth-rank-bottom-name": countryName(t, locale, bottom.geo),
    "growth-rank-bottom-value": words.percentDelta(bottom.value),
    "growth-rank-italy-name": named ? countryName(t, locale, ITALY) : "",
    "growth-rank-italy-value": named ? words.percentDelta(italy.value) : "",
    "growth-rank-quarters": t`I trimestri confrontati sono ${quarterMonths(t, first)} e ${quarterMonths(t, last)}.`
  };
}

// Gli anni dei due trimestri confrontati per un governo: uno solo quando cadono nello stesso anno.
function governmentYears(snapshot: ComeVaSnapshot, item: GovernmentChange): string {
  const from = period(snapshot, item.from);
  const to = period(snapshot, item.to);
  if (from === null || to === null || item.to <= item.from) return "";
  return from.year === to.year ? String(from.year) : `${String(from.year)}-${String(to.year)}`;
}

// La fila della quarta domanda: un quadratino per periodo di governo, in ordine di tempo. state dice
// se in quel periodo l'Italia è cresciuta meno dell'UE (lower), no (other: di più o uguale) o se manca un
// dato (missing: non è né l'uno né l'altro). Le cifre di ogni periodo sono nella tabella dei dettagli:
// le righe con due cerchi su una scala da −15 a +15% perdevano un lettore su sette a ogni giro.
type GovernmentState = "lower" | "other" | "missing";

function governmentState(item: GovernmentChange): GovernmentState {
  if (item.italy === null || item.eu === null) return "missing";
  return item.italy < item.eu ? "lower" : "other";
}

// L'eccezione nominata sotto il suo quadratino: solo quando è una sola (posizione nella fila, −1 se no).
function governmentPick(changes: readonly GovernmentChange[]): number {
  const others = changes.flatMap((item, index) => (governmentState(item) === "other" ? [index] : []));
  return others.length === 1 ? (others[0] ?? -1) : -1;
}

function governmentTexts(t: Translate, snapshot: ComeVaSnapshot): Record<string, string> | null {
  const changes = governmentChanges(snapshot);
  const measured = changes.filter(item => governmentState(item) !== "missing");
  if (!measured.length) return null;
  const lower = measured.filter(item => governmentState(item) === "lower");
  const others = measured.filter(item => governmentState(item) === "other").map(item => item.government.name);
  const first = changes[0];
  const last = changes.at(-1);
  const picked = changes[governmentPick(changes)];
  const years = (item: GovernmentChange | undefined): string => {
    const found = item === undefined ? "" : governmentYears(snapshot, item);
    return found && item?.partial === true ? t`${found}, governo attuale` : found;
  };
  return {
    "growth-gov-label": t`Periodi di governo in cui l’Italia è cresciuta meno dell’UE`,
    "growth-gov-value": t`${lower.length} su ${measured.length}`,
    "growth-gov-note":
      others.length === 0
        ? t`In tutti i periodi l’Italia è cresciuta meno.`
        : others.length === 1
          ? t`L’eccezione è il periodo del governo ${others.join(", ")}.`
          : t`Le eccezioni sono i periodi dei governi ${others.join(", ")}.`,
    "growth-gov-key": t`${changes.length} quadratini, uno per periodo di governo, dal più lontano al più recente.`,
    "growth-gov-first-name": first?.government.name ?? "",
    "growth-gov-first-years": years(first),
    "growth-gov-last-name": last?.government.name ?? "",
    "growth-gov-last-years": years(last),
    "growth-gov-pick-name": picked?.government.name ?? "",
    "growth-gov-pick-years": years(picked)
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
  const governmentPart = governmentTexts(t, snapshot);
  if (rankingPart === null || governmentPart === null) return null;
  return {
    "growth-lead": lead,
    "growth-pair-label": t`Italia, dal ${first.year} al ${last.year}`,
    "growth-pair-value": words.percentDelta(pair.italy),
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

// Le larghezze della pagina, per nome di data-lead-width: le due barre della prima domanda (la crescita
// dell'Italia e quella dell'UE sulla stessa scala da zero; zero per un calo, che non si disegna), dove
// sta il nome dell'Italia sotto la fila dei paesi, e per ogni governo lo spazio prima del tratto fra i
// due punti e il tratto.
export function growthWidths(snapshot: ComeVaSnapshot): Readonly<Record<string, string>> | null {
  const pair = pairGrowth(snapshot);
  const ranking = countryRanking(snapshot);
  if (pair === null || ranking === null) return null;
  const limit = pairLimit(pair);
  const widths: Record<string, string> = {
    "growth-rank-pick-offset": widthStyle(rankPlace(ranking.italyRank - 1, ranking.rows.length).offset),
    "growth-pair-1-fill": scaleBarWidth(pair.italy, limit) ?? widthStyle(0),
    "growth-pair-2-fill": scaleBarWidth(pair.eu, limit) ?? widthStyle(0)
  };
  for (const strip of recoveryStrips(snapshot) ?? []) {
    widths[`growth-recovery-${strip.key}-fill`] = widthStyle(share(strip.filled, strip.total));
    widths[`growth-recovery-${strip.key}-mark-offset`] = widthStyle(stripMark(strip).offset);
  }
  const scale = recoveryScale(recoverySeries(snapshot)?.quarters ?? []);
  scale?.ticks.slice(0, -1).forEach((tick, index) => {
    const next = scale.ticks[index + 1];
    if (next !== undefined) widths[`growth-recovery-tick-${String(index + 1)}`] = widthStyle(share(next.at - (index === 0 ? 0 : tick.at), scale.total));
  });
  const changes = governmentChanges(snapshot);
  widths["growth-gov-pick-offset"] = widthStyle(rankPlace(governmentPick(changes), changes.length).offset);
  return widths;
}

// Le altezze delle colonne dei paesi e della linea dell'UE, per nome di data-lead-height: tutte sulla
// stessa scala che parte da zero. null se un paese è sotto lo zero: una colonna così qui non si disegna.
export function growthHeights(snapshot: ComeVaSnapshot): Readonly<Record<string, string>> | null {
  const ranking = countryRanking(snapshot);
  const columns =
    ranking &&
    rankColumns(
      ranking.rows.map(row => row.value),
      rankingUnion(snapshot, ranking)
    );
  if (columns === null) return null;
  return {
    ...Object.fromEntries(columns.heights.map((height, index) => [`growth-rank-cell-${String(index + 1)}`, height])),
    "growth-rank-eu": columns.reference ?? "0%"
  };
}

// Le classi che dipendono dai dati, per nome di data-lead-class: le due barre della prima domanda (una
// crescita sotto zero non ha barra), la colonna dell'Italia nella fila dei paesi e da che
// parte sta il suo nome, e per ogni governo se la riga si disegna e da che parte del tratto sta l'Italia.
export function growthClasses(snapshot: ComeVaSnapshot): Readonly<Record<string, string>> | null {
  const ranking = countryRanking(snapshot);
  const pair = pairGrowth(snapshot);
  if (ranking === null || pair === null) return null;
  const classes: Record<string, string> = {
    "growth-pair-1-block": pair.italy < 0 ? "scale-bar is-missing-row" : "scale-bar is-answer",
    "growth-pair-2-block": pair.eu < 0 ? "scale-bar is-missing-row" : "scale-bar",
    "growth-rank-pick": `rank-strip-pick${rankPlace(ranking.italyRank - 1, ranking.rows.length).end ? " is-end" : ""}`,
    "growth-rank-eu": rankingUnion(snapshot, ranking) === null ? "rank-reference is-missing-row" : "rank-reference"
  };
  ranking.rows.forEach((row, index) => {
    classes[`growth-rank-cell-${String(index + 1)}`] = `rank-cell${row.geo === ITALY ? " is-answer" : ""}`;
  });
  for (const strip of recoveryStrips(snapshot) ?? [])
    classes[`growth-recovery-${strip.key}-mark`] = `time-strip-mark${stripMark(strip).end ? " is-end" : ""}${strip.back < 0 ? " is-empty" : ""}`;
  const changes = governmentChanges(snapshot);
  changes.forEach((item, index) => {
    const state = governmentState(item);
    classes[`growth-gov-cell-${String(index + 1)}`] = `rank-cell${state === "lower" ? " is-answer" : state === "missing" ? " is-missing" : ""}`;
  });
  const pick = governmentPick(changes);
  classes["growth-gov-pick"] = `rank-strip-pick${rankPlace(pick, changes.length).end ? " is-end" : ""}${pick < 0 ? " is-empty" : ""}`;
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

// La serie della seconda domanda (strisce, tabella e CSV): dal trimestre di confronto (T1 2008) in poi, quanto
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
