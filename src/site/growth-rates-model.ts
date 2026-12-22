// /crescita, le due domande per anno: quanto è cresciuto quello che si produce per abitante e per ogni ora
// di lavoro, Italia e UE, dal primo all'ultimo anno che hanno tutte e due (growth-rates.json, Eurostat
// nama_10_pc e nama_10_lp_ulc). I livelli sono pubblicati, le variazioni sono calcoli del portale. Le
// frasi, le cifre e le larghezze le scrive nell'HTML scripts/build-leads.ts e le riscrive il browser
// (src/site/growth-page.ts). Foglia senza DOM.

import { roundedLimit, widthStyle } from "./answer-bars.ts";
import type { CardTable } from "./card-table.ts";
import { comeVaWords } from "./come-va-model.ts";
import type { CsvFile } from "./csv.ts";
import { change, EU, ITALY } from "./growth-model.ts";
import { scaleBarWidth } from "./scale-bars.ts";
import type { AnnualSeries, GrowthRatesSnapshot, Translate } from "./types.ts";

export type RateKind = "person" | "hour";
const KINDS: readonly RateKind[] = ["person", "hour"];

function blockOf(data: GrowthRatesSnapshot, kind: RateKind): Readonly<Record<string, AnnualSeries>> {
  return kind === "person" ? data.perPerson : data.perHour;
}

export interface RatePair {
  readonly first: number;
  readonly last: number;
  readonly italy: number;
  readonly eu: number;
}

// L'ultimo anno che hanno sia l'Italia sia l'UE, come posizione in years; il primo è years[0].
function lastShared(block: Readonly<Record<string, AnnualSeries>>): number {
  const italy = block[ITALY]?.values ?? [];
  const eu = block[EU]?.values ?? [];
  let last = italy.length - 1;
  while (last >= 0 && (italy[last] == null || eu[last] == null)) last -= 1;
  return last;
}

export function ratePair(data: GrowthRatesSnapshot, kind: RateKind): RatePair | null {
  const block = blockOf(data, kind);
  const end = lastShared(block);
  const italy = change(block[ITALY]?.values ?? [], 0, end);
  const eu = change(block[EU]?.values ?? [], 0, end);
  const first = data.years[0];
  const last = data.years[end];
  return end < 1 || italy === null || eu === null || first === undefined || last === undefined ? null : { first, last, italy, eu };
}

// Il posto dell'Italia per crescita per abitante fra i paesi che hanno il primo anno e l'ultimo comune.
export function personRank(data: GrowthRatesSnapshot): { readonly rank: number; readonly count: number } | null {
  const end = lastShared(data.perPerson);
  const rows = Object.entries(data.perPerson).flatMap(([geo, series]) => {
    const value = geo === EU ? null : change(series.values, 0, end);
    return value === null ? [] : [{ geo, value }];
  });
  rows.sort((a, b) => b.value - a.value);
  const rank = rows.findIndex(row => row.geo === ITALY) + 1;
  return rank === 0 ? null : { rank, count: rows.length };
}

// Una scala sola per le due domande: le barre si confrontano anche da una scheda all'altra.
function ratesLimit(data: GrowthRatesSnapshot): number {
  return roundedLimit(
    KINDS.flatMap(kind => {
      const pair = ratePair(data, kind);
      return pair === null ? [] : [pair.italy, pair.eu];
    }).filter(value => value > 0)
  );
}

// Le interruzioni di serie che Eurostat segnala («b») per Italia e UE, a parole: «nel 2010 per l'Italia».
function breaksText(t: Translate, data: GrowthRatesSnapshot, kind: RateKind): string {
  const block = blockOf(data, kind);
  const years = (geo: string): string =>
    Object.entries(block[geo]?.flags ?? {})
      .flatMap(([year, flag]) => (flag.includes("b") ? [year] : []))
      .join(", ");
  const parts = [
    { years: years(ITALY), name: t`per l’Italia` },
    { years: years(EU), name: t`per l’UE` }
  ].flatMap(item => (item.years === "" ? [] : [`${item.years} ${item.name}`]));
  return parts.length === 0 ? "" : t`Interruzioni della serie segnalate da Eurostat: ${parts.join("; ")}.`;
}

export function ratesTexts(t: Translate, locale: string, data: GrowthRatesSnapshot): Readonly<Record<string, string>> | null {
  const words = comeVaWords(t, locale);
  const person = ratePair(data, "person");
  const hour = ratePair(data, "hour");
  const place = personRank(data);
  if (person === null || hour === null || place === null) return null;
  const limit = ratesLimit(data);
  const texts: Record<string, string> = {
    "growth-person-label": t`Quanto è cresciuto quello che l’Italia produce per ogni abitante`,
    "growth-hour-label": t`Quanto è cresciuto quello che l’Italia produce per ogni ora lavorata`,
    "growth-rank-note":
      place.rank === place.count
        ? t`Anche per abitante l’Italia è l’ultima, dal ${person.first} al ${person.last}.`
        : t`Per abitante l’Italia è al ${place.rank}º posto, dal ${person.first} al ${person.last}.`
  };
  for (const [kind, pair] of [
    ["person", person],
    ["hour", hour]
  ] as const) {
    texts[`growth-${kind}-value`] = words.percentDelta(pair.italy);
    texts[`growth-${kind}-note`] = t`Dal ${pair.first} al ${pair.last}, l’ultimo anno intero, tolti gli aumenti dei prezzi.`;
    texts[`growth-${kind}-1-value`] = words.percentDelta(pair.italy);
    texts[`growth-${kind}-2-value`] = words.percentDelta(pair.eu);
    texts[`growth-${kind}-scale-mid`] = words.tick.format(limit / 2);
    texts[`growth-${kind}-scale-high`] = `${words.tick.format(limit)}%`;
    texts[`growth-${kind}-breaks`] = breaksText(t, data, kind);
  }
  return texts;
}

// Un calo non ha una barra da zero: resta la cifra.
export function ratesWidths(data: GrowthRatesSnapshot): Readonly<Record<string, string>> {
  const limit = ratesLimit(data);
  return Object.fromEntries(
    KINDS.flatMap(kind => {
      const pair = ratePair(data, kind);
      return [
        [`growth-${kind}-1-fill`, scaleBarWidth(pair?.italy ?? 0, limit) ?? widthStyle(0)],
        [`growth-${kind}-2-fill`, scaleBarWidth(pair?.eu ?? 0, limit) ?? widthStyle(0)]
      ];
    })
  );
}

interface RateYear {
  readonly year: number;
  readonly italy: number | null;
  readonly eu: number | null;
}

// La variazione dal primo anno, anno per anno, dal più recente.
function rateYears(data: GrowthRatesSnapshot, kind: RateKind): readonly RateYear[] {
  const block = blockOf(data, kind);
  return data.years
    .map((year, index) => ({ year, italy: change(block[ITALY]?.values ?? [], 0, index), eu: change(block[EU]?.values ?? [], 0, index) }))
    .reverse();
}

export function ratesTable(t: Translate, locale: string, data: GrowthRatesSnapshot, kind: RateKind): CardTable {
  const words = comeVaWords(t, locale);
  const cell = (value: number | null): string => (value === null ? t`n.d.` : words.percentDelta(value));
  const first = data.years[0] ?? 0;
  return {
    caption:
      kind === "person"
        ? t`PIL reale per abitante rispetto al ${first}, in %: calcolo del portale. Dall’anno più recente.`
        : t`Prodotto reale per ora lavorata rispetto al ${first}, in %: calcolo del portale. Dall’anno più recente.`,
    head: [t`Anno`, t`Italia`, t`UE-27`],
    rows: rateYears(data, kind).map(row => [String(row.year), cell(row.italy), cell(row.eu)])
  };
}

export function ratesCsv(t: Translate, data: GrowthRatesSnapshot, kind: RateKind): CsvFile {
  const first = data.years[0] ?? 0;
  return {
    filename: kind === "person" ? "crescita-per-abitante.csv" : "crescita-per-ora-lavorata.csv",
    head: [t`Anno`, t`Italia, % rispetto al ${first}`, t`UE-27, % rispetto al ${first}`],
    rows: rateYears(data, kind).map(row => [row.year, row.italy, row.eu])
  };
}
