// /tobin-tax, «Quanto costa la Tobin tax a chi investe?»: tutte le frasi, le cifre, le larghezze e le classi
// della pagina, da transaction-tax.json. La pagina è HTML statico: le scrive scripts/build-leads.ts, i due
// disegni nel tempo scripts/build-italy.ts, e nessun modulo le riscrive nel browser. Foglia senza DOM.
//
// Che cosa dice la fonte e che cosa calcola il portale: le aliquote sono della legge, gli incassi del
// Dipartimento delle Finanze; gli euro di tassa sull'acquisto d'esempio, i giri di acquisti in un anno, le
// somme dei mesi e il rapporto fra i due anni sono calcoli del portale, e la pagina lo scrive.
import { roundedLimit } from "./answer-bars.ts";
import { columnChart } from "./column-chart.ts";
import { must } from "./errors.ts";
import type { SearchHead } from "./leads.ts";
import { linePair, type LineTick } from "./line-pair.ts";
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

// L'imposta si versa entro il 16 del mese dopo l'acquisto: quello che entra a gennaio viene dagli acquisti di
// dicembre, con l'aliquota dell'anno prima. Il confronto fra i due anni parte da febbraio.
export interface RateEffect {
  readonly after: number;
  readonly before: number;
  // Euro di quest'anno per ogni euro dell'anno prima.
  readonly ratio: number;
}

export function rateEffect({ monthly }: TransactionTaxSnapshot): RateEffect {
  const sum = (values: readonly number[]): number => values.slice(1).reduce((total, value) => total + value, 0);
  const after = sum(monthly.millions);
  const before = sum(monthly.yearBefore);
  return { after, before, ratio: after / before };
}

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
  return yearly.some(item => item.year === monthly.year) ? null : monthly.millions.reduce((sum, value) => sum + value, 0);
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
  const lastBought = w.month(monthly.millions.length - 2);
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
    "tobin-often-note": t`La trattiene la banca a ogni acquisto; chi vende non paga. Calcolo di questo sito.`,
    "tobin-often-key": t`Ogni casella piena è un acquisto da ${w.euros(PURCHASE)}: ${w.figure(tax)} di Tobin tax.`,

    ...revenueTexts(t, w, data),

    // Quello che entra in un mese viene dagli acquisti del mese prima: da febbraio a ottobre, gennaio-settembre.
    "tobin-effect-title": rateDoubled(data) ? t`Con l’aliquota raddoppiata è raddoppiato anche l’incasso?` : t`E l’incasso, rispetto all’anno prima?`,
    "tobin-month-now": String(monthly.year),
    "tobin-month-before": String(monthly.year - 1),
    "tobin-effect-label": t`Incasso sugli acquisti da ${w.month(0)} a ${lastBought} ${monthly.year}, rispetto al ${monthly.year - 1}`,
    "tobin-effect-value": effect.ratio >= 1.9 && effect.ratio < 2 ? t`Quasi il doppio` : t`${w.ratio(effect.ratio)} volte`,
    "tobin-effect-note": t`${w.ratio(effect.ratio)}\u00a0euro per ogni euro di prima. Calcolo di questo sito.`,
    "tobin-effect-sums": t`Sugli acquisti da ${w.month(0)} a ${lastBought} lo Stato ha incassato ${w.number(effect.before)}\u00a0milioni di euro nel ${monthly.year - 1} e ${w.number(effect.after)} nel ${monthly.year}.`,
    "tobin-effect-key": t`Milioni di euro, per mese di acquisto`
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
    "tobin-where-off": width(off, off)
  };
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

// Domanda 5: i due anni, mese di acquisto per mese di acquisto, da zero. Quello che entra a febbraio viene da
// gennaio, quindi il primo versamento, di dicembre, resta fuori.
export function transactionTaxLines(locale: string, { monthly }: TransactionTaxSnapshot): string {
  const whole = numberFormat(locale, { maximumFractionDigits: 0 });
  const short = new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" });
  const tick = (at: number): LineTick => ({ at, label: short.format(new Date(Date.UTC(2026, at, 1))) });
  const [now, before] = [monthly.millions.slice(1), monthly.yearBefore.slice(1)];
  const end = now.length - 1;
  const figure = (values: readonly number[]): string => whole.format(must(values.at(-1), "l'ultimo mese"));
  return linePair(
    { name: String(monthly.year), figure: figure(now), values: now },
    { name: String(monthly.year - 1), figure: figure(before), values: before },
    value => whole.format(value),
    end > 6 ? [tick(0), tick(Math.floor(end / 2)), tick(end)] : [tick(0), tick(end)]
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
    title: t`Tobin tax ${now.year}: ${w.figure(taxOn(PURCHASE, now.onExchange))} ogni ${w.figure(PURCHASE)} di azioni`,
    description: `${lead(t, w, currentRates(data))}${next}`
  };
}
