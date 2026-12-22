// Gli stipendi al netto dei prezzi (/italia-in-numeri): quanto si compra con lo stipendio medio di ogni anno
// rispetto al primo anno che ha tutte le serie, in Italia e nell'UE. È un calcolo del portale su due serie
// Eurostat (wages.json): stipendio diviso indice dei prezzi. Lo scrivono nell'HTML scripts/build-leads.ts e
// scripts/build-italy.ts; questo modulo non si pubblica. Foglia senza DOM.

import { must } from "./errors.ts";
import { changeScale, linePair } from "./line-pair.ts";
import { numberFormat } from "./text.ts";
import type { Translate, YearPoint, WagesSnapshot } from "./types.ts";

export interface WageYear {
  readonly year: number;
  // Quanto si compra in più (o in meno, negativo) rispetto al primo anno, in %, a un decimale.
  readonly italy: number;
  readonly eu: number;
}

const valueIn = (points: readonly YearPoint[], year: number): number | undefined => points.find(point => point.year === year)?.value;

export function wageYears({ wages, prices }: WagesSnapshot): readonly WageYear[] {
  const real = wages.eu27.flatMap(({ year, value }) => {
    const italy = valueIn(wages.italy, year);
    const italyPrices = valueIn(prices.italy, year);
    const euPrices = valueIn(prices.eu27, year);
    return italy === undefined || italyPrices === undefined || euPrices === undefined ? [] : [{ year, italy: italy / italyPrices, eu: value / euPrices }];
  });
  const first = must(real[0], "il primo anno di stipendi e prezzi");
  const change = (value: number, from: number): number => Math.round((value / from - 1) * 1000) / 10;
  return real.map(item => ({ year: item.year, italy: change(item.italy, first.italy), eu: change(item.eu, first.eu) }));
}

const highest = (years: readonly WageYear[]): WageYear =>
  years.reduce((best, item) => (item.italy > best.italy ? item : best), must(years[0], "il primo anno"));

const percent = (locale: string, value: number): string =>
  numberFormat(locale, { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(Math.abs(value) / 100);

function moreOrLess(t: Translate, locale: string, value: number): string {
  if (value === 0) return t`lo stesso`;
  return value > 0 ? t`il ${percent(locale, value)} in più` : t`il ${percent(locale, value)} in meno`;
}

export function wageTexts(t: Translate, locale: string, data: WagesSnapshot): Readonly<Record<string, string>> {
  const years = wageYears(data);
  const first = must(years[0], "il primo anno");
  const last = must(years.at(-1), "l'ultimo anno");
  const top = highest(years);
  const euros = (points: readonly YearPoint[], year: number): string =>
    `${numberFormat(locale, { maximumFractionDigits: 0 }).format(must(valueIn(points, year), `lo stipendio del ${String(year)}`))}\u00a0€`;
  return {
    "italy-wages-label": t`Con lo stipendio medio del ${last.year}, prima delle tasse (lordo), rispetto al ${first.year} si compra`,
    "italy-wages-value": moreOrLess(t, locale, last.italy),
    "italy-wages-context":
      top === last || top === first
        ? t`Nell’Unione europea ${moreOrLess(t, locale, last.eu)}.`
        : t`Sempre rispetto al ${first.year}: nel ${top.year} ${moreOrLess(t, locale, top.italy)}; nell’Unione europea, nel ${last.year}, ${moreOrLess(t, locale, last.eu)}.`,
    "italy-wages-unit": t`Quanto si compra in più o in meno rispetto al ${first.year}`,
    "italy-wages-raw": t`Senza togliere i prezzi, dal ${first.year} al ${last.year} lo stipendio medio lordo è passato da ${euros(data.wages.italy, first.year)} a ${euros(data.wages.italy, last.year)} in Italia e da ${euros(data.wages.eu27, first.year)} a ${euros(data.wages.eu27, last.year)} nell’UE.`
  };
}

const signed = (locale: string, value: number): string =>
  numberFormat(locale, { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: "exceptZero" }).format(value / 100);

// Le due linee dal primo anno, sopra e sotto il suo livello.
export function wageLines(t: Translate, locale: string, data: WagesSnapshot): string {
  const years = wageYears(data);
  const last = years.length - 1;
  const end = must(years[last], "l'ultimo anno");
  // Il primo anno, l'ultimo, quello del massimo italiano (la frase lo cita) e i decenni lontani da questi.
  const marked = [0, years.indexOf(highest(years)), last];
  const ticks = years.flatMap(({ year }, at) =>
    marked.includes(at) || (year % 10 === 0 && marked.every(mark => Math.abs(at - mark) > 3)) ? [{ at, label: String(year) }] : []
  );
  return linePair(
    { name: t`Italia`, figure: signed(locale, end.italy), values: years.map(item => item.italy) },
    { name: t`UE`, figure: signed(locale, end.eu), values: years.map(item => item.eu) },
    changeScale(locale),
    ticks
  );
}
