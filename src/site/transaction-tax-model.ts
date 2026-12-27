// /tobin-tax, «Quanto costa la Tobin tax a chi investe?»: tutte le frasi, le cifre, le larghezze e le classi
// della pagina, da transaction-tax.json. La pagina è HTML statico: le scrive scripts/build-leads.ts, i due
// disegni nel tempo scripts/build-italy.ts, e nessun modulo le riscrive nel browser. Foglia senza DOM.
//
// Che cosa dice la fonte e che cosa calcola il portale: le aliquote sono della legge, gli incassi del
// Dipartimento delle Finanze; gli euro di tassa sull'acquisto d'esempio, i giri di acquisti in un anno, le
// somme dei mesi e il rapporto fra i due anni sono calcoli del portale, e la pagina lo scrive.
import { roundedLimit } from "./answer-bars.ts";
import { pileHeight } from "./coin-piles.ts";
import { columnChart } from "./column-chart.ts";
import { must } from "./errors.ts";
import type { SearchHead } from "./leads.ts";
import { scaleBarWidth } from "./scale-bars.ts";
import { numberFormat } from "./text.ts";
import type { TransactionTaxRate, TransactionTaxSnapshot, Translate } from "./types.ts";

// L'acquisto d'esempio, in euro.
export const PURCHASE = 10_000;
// Quante volte in un anno si ricompra con gli stessi soldi: una sola, ogni tre mesi, ogni mese.
const ROUNDS = [1, 4, 12] as const;

// L'aliquota in vigore, quella prima e, se c'è, quella che il Parlamento deve ancora approvare.
interface Rates {
  readonly now: TransactionTaxRate;
  readonly before: TransactionTaxRate;
  readonly bill: TransactionTaxRate | null;
}

function currentRates({ rates }: TransactionTaxSnapshot): Rates {
  const laws = rates.filter(rate => rate.status === "law");
  return {
    now: must(laws.at(-1), "l'aliquota in vigore"),
    before: must(laws.at(-2), "l'aliquota di prima"),
    bill: rates.find(rate => rate.status === "bill") ?? null
  };
}

// La tassa in euro su un acquisto, da un'aliquota in %.
export function taxOn(amount: number, rate: number): number {
  return Math.round(amount * rate) / 100;
}

// Gli stessi mesi dei due anni. L'imposta si versa entro il 16 del mese dopo l'acquisto: quello che entra a
// gennaio viene dagli acquisti di dicembre, con l'aliquota dell'anno prima. La pagina confronta tutti i mesi
// pubblicati, gli stessi della domanda prima, e i dettagli dicono il rapporto senza gennaio.
export interface RateEffect {
  readonly after: number;
  readonly before: number;
  // Euro di quest'anno per ogni euro dell'anno prima.
  readonly ratio: number;
  readonly ratioWithoutJanuary: number;
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

export function rateEffect({ monthly }: TransactionTaxSnapshot): RateEffect {
  const [after, before] = [sum(monthly.millions), sum(monthly.yearBefore)];
  return { after, before, ratio: after / before, ratioWithoutJanuary: sum(monthly.millions.slice(1)) / sum(monthly.yearBefore.slice(1)) };
}

// Domanda 5: quanti milioni vale una moneta delle due pile.
const COIN_MILLIONS = 20;

interface Words {
  readonly figure: (value: number) => string;
  readonly euros: (value: number) => string;
  readonly number: (value: number) => string;
  readonly millions: (value: number) => string;
  readonly ratio: (value: number) => string;
  readonly percent: (value: number) => string;
  readonly month: (index: number) => string;
}

function words(t: Translate, locale: string): Words {
  const integer = numberFormat(locale, { maximumFractionDigits: 0, useGrouping: "always" });
  const cents = numberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const decimal = numberFormat(locale, { maximumFractionDigits: 1 });
  const month = new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" });
  return {
    figure: value => t`${integer.format(value)}\u00a0€`,
    euros: value => t`${integer.format(value)}\u00a0euro`,
    number: value => integer.format(value),
    millions: value => t`${integer.format(value)}\u00a0mln\u00a0€`,
    ratio: value => cents.format(value),
    percent: value => `${decimal.format(value)}%`,
    month: index => month.format(new Date(Date.UTC(2026, index, 1)))
  };
}

function readDate(locale: string, retrievedAt: string): string {
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(retrievedAt));
}

function lead(t: Translate, w: Words, { now, before }: Rates): string {
  const [tax, old] = [taxOn(PURCHASE, now.onExchange), taxOn(PURCHASE, before.onExchange)];
  const start = t`Nel ${now.year} chi compra in Borsa ${w.euros(PURCHASE)} di azioni di una grande società italiana paga ${w.euros(tax)} di Tobin tax`;
  return tax === 2 * old ? t`${start}, il doppio del ${before.year}.` : t`${start}; nel ${before.year} erano ${w.number(old)}.`;
}

// L'anno in corso, finché i bollettini non ne hanno tutti i mesi: la somma dei mesi pubblicati.
function partialYear({ yearly, monthly }: TransactionTaxSnapshot): number | null {
  return yearly.some(item => item.year === monthly.year) ? null : sum(monthly.millions);
}

// Le aliquote in vigore nei due anni dei mesi pubblicati: null se la tabella non ha uno dei due anni.
function monthlyRates({ rates, monthly }: TransactionTaxSnapshot): { readonly now: number; readonly before: number } | null {
  const law = (year: number): number | undefined => rates.find(rate => rate.year === year && rate.status === "law")?.onExchange;
  const [now, before] = [law(monthly.year), law(monthly.year - 1)];
  return now === undefined || before === undefined ? null : { now, before };
}

function rateChanged(data: TransactionTaxSnapshot): boolean {
  const pair = monthlyRates(data);
  return pair !== null && pair.now !== pair.before;
}

function rateDoubled(data: TransactionTaxSnapshot): boolean {
  const pair = monthlyRates(data);
  return pair !== null && Math.abs(pair.now - 2 * pair.before) < 1e-9;
}

// Domanda 4: l'anno in corso fino all'ultimo mese pubblicato, o l'ultimo anno intero se non ce n'è uno in corso.
function revenueTexts(t: Translate, w: Words, data: TransactionTaxSnapshot): Readonly<Record<string, string>> {
  const { yearly, monthly } = data;
  const last = must(yearly.at(-1), "l'ultimo anno intero");
  const before = must(yearly.at(-2), "l'anno intero prima dell'ultimo");
  const soFar = partialYear(data);
  const month = w.month(monthly.millions.length - 1);
  return soFar === null
    ? {
        "tobin-revenue-label": t`Incasso dello Stato nel ${last.year}`,
        "tobin-revenue-value": w.millions(last.millions),
        "tobin-revenue-note": t`Nel ${before.year} erano ${w.millions(before.millions)}.`,
        "tobin-revenue-key": t`Milioni di euro ogni anno`
      }
    : {
        "tobin-revenue-label": t`Incasso dello Stato da ${w.month(0)} a ${month} ${monthly.year}`,
        "tobin-revenue-value": w.millions(soFar),
        "tobin-revenue-note": rateChanged(data)
          ? t`In tutto il ${last.year}, con l’aliquota di prima, erano ${w.millions(last.millions)}.`
          : t`In tutto il ${last.year} erano ${w.millions(last.millions)}.`,
        "tobin-revenue-key": t`Milioni di euro ogni anno; il ${monthly.year} fino a ${month}`
      };
}

// Tutte le scritte della pagina, per nome di data-lead.
export function transactionTaxTexts(t: Translate, locale: string, data: TransactionTaxSnapshot): Readonly<Record<string, string>> {
  const w = words(t, locale);
  const rates = currentRates(data);
  const { now, bill } = rates;
  const tax = taxOn(PURCHASE, now.onExchange);
  const limit = barLimit(data);
  const often = must(ROUNDS.at(-1), "gli acquisti di chi compra ogni mese");
  const { monthly } = data;
  const effect = rateEffect(data);
  const months = t`da ${w.month(0)} a ${w.month(monthly.millions.length - 1)}`;
  const { forecast } = data;
  const texts: Record<string, string> = {
    "tobin-lead": lead(t, w, rates),
    "tobin-phone-value": w.figure(tax),
    "tobin-phone-context": t`di Tobin tax nel ${now.year} per chi compra in Borsa ${w.euros(PURCHASE)} di azioni di una grande società italiana.`,
    "tobin-cost-label": t`Tobin tax su ${w.euros(PURCHASE)} di azioni comprate in Borsa`,
    "tobin-scale-mid": w.number(limit / 2),
    "tobin-scale-high": w.figure(limit),
    "tobin-bill-note":
      bill === null
        ? t`«Tobin tax» è il nome comune dell’imposta sulle transazioni finanziarie: nel ${now.year} è lo ${w.percent(now.onExchange)} di quanto si compra in Borsa.`
        : t`«Tobin tax» è il nome comune dell’imposta sulle transazioni finanziarie: nel ${now.year} è lo ${w.percent(now.onExchange)} di quanto si compra in Borsa. La cifra del ${bill.year} è nella legge di bilancio che il Parlamento non ha ancora approvato.`,
    "tobin-rates": data.rates
      .map(rate =>
        rate.status === "law"
          ? t`${rate.year}: ${w.percent(rate.onExchange)} in Borsa, ${w.percent(rate.offExchange)} fuori`
          : t`${rate.year}, proposta: ${w.percent(rate.onExchange)} in Borsa, ${w.percent(rate.offExchange)} fuori`
      )
      .join("; "),

    "tobin-checked": bill === null ? "" : t`La proposta è controllata al ${readDate(locale, data.source.retrievedAt)}: se diventa legge, la pagina cambia.`,

    "tobin-where-head": t`${now.year} · Tobin tax su ${w.euros(PURCHASE)}`,
    "tobin-where-on": w.figure(tax),
    "tobin-where-off": w.figure(taxOn(PURCHASE, now.offExchange)),
    "tobin-where-none": w.figure(0),
    "tobin-where-small": t`Azioni di società italiane che valgono in Borsa meno di ${w.number(data.capitalisationThreshold)}\u00a0milioni di euro`,

    "tobin-often-label": t`Chi compra ${w.euros(PURCHASE)} di azioni ogni mese, in un anno`,
    "tobin-often-value": w.figure(tax * often),
    "tobin-often-note": t`Calcolo di questo sito.`,
    "tobin-often-key": t`Ogni casella piena è un acquisto da ${w.euros(PURCHASE)}: ${w.figure(tax)} di Tobin tax.`,

    ...revenueTexts(t, w, data),

    "tobin-effect-title": rateDoubled(data) ? t`Con l’aliquota raddoppiata è raddoppiato anche l’incasso?` : t`E l’incasso, rispetto all’anno prima?`,
    "tobin-month-now": String(monthly.year),
    "tobin-month-before": String(monthly.year - 1),
    "tobin-effect-label": t`Incasso ${months} ${monthly.year}, rispetto agli stessi mesi del ${monthly.year - 1}`,
    "tobin-effect-value": effect.ratio >= 1.85 && effect.ratio < 2 ? t`Quasi il doppio` : t`${w.ratio(effect.ratio)} volte`,
    "tobin-effect-note": t`${w.ratio(effect.ratio)}\u00a0euro per ogni euro di prima. Calcolo di questo sito.`,
    "tobin-effect-key": t`Una moneta vale ${w.number(COIN_MILLIONS)}\u00a0milioni di euro`,
    "tobin-effect-january": t`Senza gennaio sono ${w.ratio(effect.ratioWithoutJanuary)}\u00a0euro per ogni euro di prima.`,
    "tobin-pile-before": w.millions(effect.before),
    "tobin-pile-before-name": `${months} ${monthly.year - 1}`,
    "tobin-pile-now": w.millions(effect.after),
    "tobin-pile-now-name": `${months} ${monthly.year}`,

    "tobin-next-title":
      bill === null ? t`E quanto incasserà lo Stato con l’aliquota del ${forecast.year}?` : t`E se nel ${forecast.year} l’aliquota raddoppia ancora?`,
    "tobin-next-label": t`Incasso dagli acquisti di azioni nel ${forecast.year}, secondo il governo`,
    "tobin-next-value":
      forecast.extra === forecast.base
        ? t`Il doppio del ${forecast.year - 1}`
        : t`${w.ratio((forecast.base + forecast.extra) / forecast.base)} volte il ${forecast.year - 1}`,
    "tobin-next-note":
      bill === null
        ? t`Stima calcolata sugli stessi acquisti di azioni del ${forecast.year - 1}.`
        : t`Se il Parlamento approva, e con gli stessi acquisti di azioni del ${forecast.year - 1}.`,
    "tobin-next-before-name": t`${forecast.year - 1}, previsione per tutto l’anno`,
    "tobin-next-before": w.millions(forecast.base),
    "tobin-next-after-name": t`${forecast.year}, stima`,
    "tobin-next-after": w.millions(forecast.base + forecast.extra)
  };
  for (const rate of data.rates.slice(-3)) {
    const key = `tobin-year-${rateSlot(data, rate)}`;
    texts[`${key}-name`] = rate.status === "law" ? String(rate.year) : t`${rate.year}, se il Parlamento approva`;
    texts[`${key}-value`] = w.figure(taxOn(PURCHASE, rate.onExchange));
  }
  for (const count of ROUNDS) texts[`tobin-often-${String(count)}`] = w.figure(tax * count);
  return texts;
}

// Il posto di un'aliquota nel disegno, da 1 a 3: le ultime tre.
function rateSlot(data: TransactionTaxSnapshot, rate: TransactionTaxRate): string {
  return String(data.rates.slice(-3).indexOf(rate) + 1);
}

function barLimit({ rates }: TransactionTaxSnapshot): number {
  return roundedLimit(rates.slice(-3).map(rate => taxOn(PURCHASE, rate.onExchange)));
}

export function transactionTaxWidths(data: TransactionTaxSnapshot): Readonly<Record<string, string>> {
  const limit = barLimit(data);
  const off = taxOn(PURCHASE, currentRates(data).now.offExchange);
  const width = (value: number, top: number): string => must(scaleBarWidth(value, top), "una barra dentro la sua scala");
  return {
    ...Object.fromEntries(data.rates.slice(-3).map(rate => [`tobin-year-${rateSlot(data, rate)}`, width(taxOn(PURCHASE, rate.onExchange), limit)])),
    "tobin-where-on": width(taxOn(PURCHASE, currentRates(data).now.onExchange), off),
    "tobin-where-off": width(off, off),
    "tobin-next-base": width(data.forecast.base, data.forecast.base + data.forecast.extra),
    "tobin-next-extra": width(data.forecast.extra, data.forecast.base + data.forecast.extra)
  };
}

// Le due pile della domanda 5, alte quante monete valgono.
export function transactionTaxHeights(data: TransactionTaxSnapshot): Readonly<Record<string, string>> {
  const { after, before } = rateEffect(data);
  return { "tobin-pile-before": pileHeight(before / COIN_MILLIONS), "tobin-pile-now": pileHeight(after / COIN_MILLIONS) };
}

// L'aliquota in vigore è la risposta; quella di un disegno di legge è tratteggiata.
export function transactionTaxClasses(data: TransactionTaxSnapshot): Readonly<Record<string, string>> {
  const { now } = currentRates(data);
  return Object.fromEntries(
    data.rates.slice(-3).flatMap(rate => {
      const key = `tobin-year-${rateSlot(data, rate)}`;
      return [
        [key, rate === now ? "scale-bar is-answer" : "scale-bar"],
        [`${key}-fill`, rate.status === "bill" ? "scale-bar-rest" : "scale-bar-fill"]
      ];
    })
  );
}

// Domanda 4: una colonna per anno da zero, l'ultima è l'anno in corso; la cifra sul primo anno, sul più basso,
// sull'ultimo intero e su quello in corso.
export function transactionTaxColumns(locale: string, data: TransactionTaxSnapshot): string {
  const whole = numberFormat(locale, { maximumFractionDigits: 0, useGrouping: "always" });
  const { yearly, monthly } = data;
  const soFar = partialYear(data);
  const rows = [...yearly, ...(soFar === null ? [] : [{ year: monthly.year, millions: soFar }])];
  const lowest = Math.min(...yearly.map(item => item.millions));
  return columnChart(
    rows.map(({ year, millions }, index) => {
      const last = index === rows.length - 1;
      const ticked = last || index === 0 || millions === lowest;
      const named = ticked || index === yearly.length - 1;
      const clears = ticked ? Math.max(rows[index - 1]?.millions ?? 0, rows[index + 1]?.millions ?? 0) : 0;
      return {
        tick: ticked ? String(year) : "",
        columns: [{ value: millions, tone: last ? "answer" : "rest", figure: named ? whole.format(millions) : "", clears }]
      };
    })
  );
}

// Le righe delle due tabelle dei dettagli: gli stessi valori dei due disegni.
export function transactionTaxRows(locale: string, { yearly, monthly }: TransactionTaxSnapshot): Readonly<Record<"incasso-tabella" | "mesi-tabella", string>> {
  const whole = numberFormat(locale, { maximumFractionDigits: 0 });
  const long = new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" });
  const row = (head: string, cells: readonly number[]): string =>
    `<tr><th scope="row">${head}</th>${cells.map(value => `<td>${whole.format(value)}</td>`).join("")}</tr>`;
  return {
    "incasso-tabella": yearly.map(({ year, millions }) => row(String(year), [millions])).join(""),
    "mesi-tabella": monthly.millions
      .map((value, index) => row(long.format(new Date(Date.UTC(2026, index, 1))), [value, must(monthly.yearBefore[index], "il mese dell'anno prima")]))
      .join("")
  };
}

export function transactionTaxHead(t: Translate, locale: string, data: TransactionTaxSnapshot): SearchHead {
  const w = words(t, locale);
  const { now, bill } = currentRates(data);
  const next =
    bill === null ? "" : t` Nel ${bill.year} sarebbero ${w.number(taxOn(PURCHASE, bill.onExchange))}, se il Parlamento approva la legge di bilancio.`;
  return {
    // Chi cerca adesso cerca l'anno che viene: finché è un disegno di legge il titolo lo dice prima della cifra.
    title:
      bill === null
        ? t`Tobin tax ${now.year}: ${w.figure(taxOn(PURCHASE, now.onExchange))} ogni ${w.figure(PURCHASE)} di azioni`
        : t`Tobin tax ${bill.year}, la proposta: ${w.figure(taxOn(PURCHASE, bill.onExchange))} ogni ${w.figure(PURCHASE)} di azioni`,
    description: `${lead(t, w, currentRates(data))}${next}`
  };
}
