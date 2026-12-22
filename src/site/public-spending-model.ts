// Dove vanno i soldi pubblici (/italia-in-numeri): ogni 100 euro spesi da tutte le amministrazioni
// pubbliche, quanti vanno in pensioni, sanità, istruzione e interessi sul debito, in Italia e nell'UE. Le
// quote sono un calcolo del portale su milioni di euro pubblicati da Eurostat (public-spending.json). Le
// scrive nell'HTML scripts/build-leads.ts; questo modulo non si pubblica. Foglia senza DOM.

import { roundedLimit, widthStyle } from "./answer-bars.ts";
import { moneyFormatters } from "./leads.ts";
import { numberFormat } from "./text.ts";
import type { PublicSpendingSnapshot, SpendingSeries, Translate } from "./types.ts";

// Le righe del disegno: le pensioni sono la vecchiaia più i superstiti, il resto è quello che manca a 100.
export const SPENDING_PARTS = ["pensions", "health", "school", "interest", "rest"] as const;
export type SpendingPart = (typeof SPENDING_PARTS)[number];
// Euro ogni 100 di spesa, a un decimale: le parti stampate sommano a 100.
type Shares = Readonly<Record<SpendingPart, number>>;

export interface SpendingSplit {
  readonly year: number;
  // Gli interessi pagati dall'Italia, in milioni di euro.
  readonly interest: number;
  readonly italy: Shares;
  readonly eu: Shares;
}

const tenth = (value: number): number => Math.round(value * 10) / 10;

function sharesIn({ series }: PublicSpendingSnapshot, geo: "italy" | "eu27", year: number): Shares | null {
  const at = (id: SpendingSeries): number | undefined => series[id][geo].find(point => point.year === year)?.value;
  const [total, oldAge, survivors, health, school, interest] = [at("total"), at("oldAge"), at("survivors"), at("health"), at("school"), at("interest")];
  if (total === undefined || oldAge === undefined || survivors === undefined || health === undefined || school === undefined || interest === undefined)
    return null;
  const share = (value: number): number => tenth((value / total) * 100);
  const parts = { pensions: share(oldAge + survivors), health: share(health), school: share(school), interest: share(interest) };
  return { ...parts, rest: tenth(100 - parts.pensions - parts.health - parts.school - parts.interest) };
}

// L'ultimo anno che ha tutte le voci, per l'Italia e per l'UE.
export function spendingSplit(data: PublicSpendingSnapshot): SpendingSplit | null {
  for (const { year, value } of [...data.series.interest.italy].reverse()) {
    const italy = sharesIn(data, "italy", year);
    const eu = sharesIn(data, "eu27", year);
    if (italy !== null && eu !== null) return { year, interest: value, italy, eu };
  }
  return null;
}

// residents: gli abitanti dell'Italia al 1° gennaio dello stesso anno.
export function spendingTexts(t: Translate, locale: string, split: SpendingSplit, residents: number): Readonly<Record<string, string>> {
  const { decimal } = moneyFormatters(locale);
  const euro = (value: number): string => t`${decimal.format(value)}\u00a0€`;
  const billions = t`${decimal.format(split.interest / 1000)}\u00a0miliardi\u00a0€`;
  const each = numberFormat(locale, { maximumFractionDigits: 0 }).format((split.interest * 1_000_000) / residents);
  const texts: Record<string, string> = {
    "italy-split-label": t`Di 100\u00a0€ di spesa pubblica, nel ${split.year} sono andati in pensioni e altre spese per la vecchiaia`,
    "italy-split-value": euro(split.italy.pensions),
    "italy-split-context": t`Gli interessi sul debito sono ${euro(split.italy.interest)} su 100: ${billions}, cioè ${each}\u00a0€ per abitante.`
  };
  for (const part of SPENDING_PARTS) {
    texts[`italy-split-${part}-it`] = euro(split.italy[part]);
    texts[`italy-split-${part}-eu`] = t`UE ${euro(split.eu[part])}`;
  }
  return texts;
}

export function spendingWidths(split: SpendingSplit): Readonly<Record<string, string>> {
  const limit = roundedLimit([...Object.values(split.italy), ...Object.values(split.eu)]);
  const width = (value: number): string => widthStyle(tenth((value / limit) * 100));
  return Object.fromEntries(
    SPENDING_PARTS.flatMap(part => [
      [`italy-split-${part}-it`, width(split.italy[part])],
      [`italy-split-${part}-eu`, width(split.eu[part])]
    ])
  );
}
