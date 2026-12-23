// /italia-in-numeri, «Come sta andando l'Italia?»: la pagina riassunto. Sei misure dell'Italia accanto a
// quella dell'Unione europea (UE-27) nello stesso periodo, una riga ciascuna, poi la crescita dal 2000, il
// lavoro, gli stipendi, le tasse, dove vanno i soldi pubblici e il debito: l'ordine che sette lettori alla
// cieca si aspettano. Tranne gli stipendi (wages-model.ts) e la spesa (public-spending-model.ts), ogni
// cifra è quella che la pagina del tema già scrive dallo stesso snapshot, con le funzioni del suo modello. Frasi, cifre, larghezze e classi escono da qui e le scrive nell'HTML
// scripts/build-leads.ts: la pagina non ha un modulo proprio e non chiede dati nel browser.
// Foglia senza DOM.
//
// Le misure hanno unità diverse (euro ogni 100 di PIL, persone su 100, crescita in percentuale): la scala
// comune è il valore dell'UE, uguale a 1 in ogni riga e quindi allo stesso punto. La barra dell'Italia,
// da zero, dice quante volte il valore dell'UE. Con un valore negativo, o l'UE a zero, non si disegna.

import { type ColumnGroup, columnChart } from "./column-chart.ts";
import { roundedLimit, widthStyle } from "./answer-bars.ts";
import { comeVaWords, quarterMonths, quarterPeriod } from "./come-va-model.ts";
import type { DebtPageData } from "./debt-model.ts";
import { debtStock } from "./debt-model.ts";
import { levelFigures as spendingLevel } from "./europe-page-model.ts";
import { decodeEuropeSnapshot } from "./europe-wire.ts";
import { must } from "./errors.ts";
import { change, EU, ITALY, pairGrowth, recoveryAnswer, recoveryFigures } from "./growth-model.ts";
import { labourFigures } from "./labour-model.ts";
import { changeScale, type LevelSpan, linePair } from "./line-pair.ts";
import { moneyFormatters } from "./leads.ts";
import { weightFigures } from "./pensions-model.ts";
import { spendingSplit, type SpendingSplit, spendingTexts, spendingWidths } from "./public-spending-model.ts";
import { levelFigures as taxLevel } from "./tax-burden-model.ts";
import { realBudget } from "./savings-debt-model.ts";
import { numberFormat } from "./text.ts";
import type {
  ComeVaSnapshot,
  EuropeWireSnapshot,
  ItalyEuYear,
  PensionsSnapshot,
  PublicSpendingSnapshot,
  SavingsDebtSnapshot,
  Translate,
  WagesSnapshot
} from "./types.ts";
import { wageTexts } from "./wages-model.ts";

export interface ItalyData {
  readonly comeVa: ComeVaSnapshot;
  readonly pensions: PensionsSnapshot;
  readonly debt: DebtPageData;
  readonly europe: EuropeWireSnapshot;
  readonly wages: WagesSnapshot;
  // Solo per i disegni negli anni di /risparmio-e-debito.
  readonly savings: SavingsDebtSnapshot;
  readonly spending: PublicSpendingSnapshot;
}

// Le sei righe del confronto con l'UE, nell'ordine della pagina.
export const ITALY_ROWS = ["growth", "labour", "debt", "taxes", "spending", "pensions"] as const;
export type ItalyRow = (typeof ITALY_ROWS)[number];

export interface RowFigures {
  readonly row: ItalyRow;
  readonly italy: number;
  readonly eu: number;
  // Il periodo, già detto con le parole della pagina del tema.
  readonly period: string;
  // Le due cifre come le stampa la pagina del tema.
  readonly italyText: string;
  readonly euText: string;
  // Più alta o più bassa dell'UE, sui valori stampati (alla pari: "same").
  readonly side: "above" | "below" | "same";
}

function sideOf(italy: number, eu: number): RowFigures["side"] {
  return italy > eu ? "above" : italy < eu ? "below" : "same";
}

// Le righe che lo snapshot permette, nell'ordine di ITALY_ROWS. Una riga che manca non diventa zero:
// la pagina non la scrive e lo script si ferma (build-leads.ts).
export function rowFigures(t: Translate, locale: string, data: ItalyData): readonly RowFigures[] {
  const words = comeVaWords(t, locale);
  const money = moneyFormatters(locale);
  const euro1 = (value: number): string => t`${money.decimal.format(value)}\u00a0€`;
  const euro2 = (value: number): string => t`${numberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)}\u00a0€`;
  const rows: RowFigures[] = [];
  const growth = pairGrowth(data.comeVa);
  const first = growth && data.comeVa.gdp.quarters[growth.range.start];
  const last = growth && data.comeVa.gdp.quarters[growth.range.end];
  if (growth !== null && first !== undefined && last !== undefined && first !== null && last !== null) {
    rows.push({
      row: "growth",
      italy: growth.italy,
      eu: growth.eu,
      period: t`Fra ${quarterMonths(t, quarterPeriod(first))} e ${quarterMonths(t, quarterPeriod(last))}`,
      italyText: words.percentDelta(growth.italy),
      euText: words.percentDelta(growth.eu),
      side: sideOf(Math.round(growth.italy * 10), Math.round(growth.eu * 10))
    });
  }
  const labour = labourFigures(data.comeVa);
  const labourQuarter = labour && data.comeVa.labour.quarters[labour.last];
  if (labour !== null && labourQuarter !== undefined && labourQuarter !== null) {
    rows.push({
      row: "labour",
      italy: labour.italy,
      eu: labour.eu,
      period: quarterMonths(t, quarterPeriod(labourQuarter)),
      italyText: words.percent(labour.italy),
      euText: words.percent(labour.eu),
      side: sideOf(labour.italy, labour.eu)
    });
  }
  const debt = debtStock(t, money, data.debt);
  if (debt !== null) {
    rows.push({
      row: "debt",
      italy: debt.italy,
      eu: debt.eu,
      period: t`Fine ${debt.year}`,
      italyText: euro1(debt.italy),
      euText: euro1(debt.eu),
      side: sideOf(debt.italy, debt.eu)
    });
  }
  const taxes = taxLevel(data.comeVa);
  if (taxes !== null) {
    rows.push({
      row: "taxes",
      italy: taxes.italy,
      eu: taxes.eu,
      period: taxes.year,
      italyText: euro1(taxes.italy),
      euText: euro1(taxes.eu),
      side: sideOf(taxes.italy, taxes.eu)
    });
  }
  const spending = spendingLevel(data.europe);
  if (spending !== null) {
    rows.push({
      row: "spending",
      italy: spending.italy.value,
      eu: spending.eu.value,
      period: String(spending.year),
      italyText: euro1(spending.italy.value),
      euText: euro1(spending.eu.value),
      side: sideOf(spending.italy.value, spending.eu.value)
    });
  }
  const pensions = weightFigures(data.pensions);
  if (pensions !== null) {
    rows.push({
      row: "pensions",
      italy: pensions.italy,
      eu: pensions.eu,
      period: String(pensions.year),
      italyText: euro2(pensions.italy),
      euText: euro2(pensions.eu),
      side: sideOf(pensions.italy, pensions.eu)
    });
  }
  return rows;
}

// I nomi delle righe nella frase d'apertura, dove si dice se l'Italia è sopra o sotto l'UE.
function rowWords(t: Translate, row: ItalyRow): string {
  switch (row) {
    case "growth":
      return t`la crescita del PIL (quanto il paese produce)`;
    case "labour":
      return t`la quota di persone che lavorano`;
    case "debt":
      return t`il debito pubblico`;
    case "taxes":
      return t`tasse e contributi`;
    case "spending":
      return t`la spesa pubblica`;
    case "pensions":
      return t`la spesa per pensioni`;
  }
}

function list(t: Translate, items: readonly string[]): string {
  if (items.length <= 1) return items.join("");
  return t`${items.slice(0, -1).join(", ")} e ${items.at(-1) ?? ""}`;
}

// La frase d'apertura: quali misure sono sopra e quali sotto l'UE, senza giudizi (sopra non vuol dire
// meglio). null se manca una riga: la risposta parlerebbe di meno misure di quante la pagina ne mostra.
export function italyLead(t: Translate, rows: readonly RowFigures[]): string | null {
  if (rows.length !== ITALY_ROWS.length) return null;
  const above = rows.filter(row => row.side === "above").map(row => rowWords(t, row.row));
  const below = rows.filter(row => row.side === "below").map(row => rowWords(t, row.row));
  if (above.length > 0 && below.length > 0) {
    return t`Rispetto all’Unione europea (UE), in Italia sono più alti ${list(t, above)}; sono più bassi ${list(t, below)}.`;
  }
  if (above.length > 0) return t`Rispetto all’Unione europea (UE), in Italia sono più alti ${list(t, above)}.`;
  if (below.length > 0) return t`Rispetto all’Unione europea (UE), in Italia sono più bassi ${list(t, below)}.`;
  return t`In Italia queste misure sono come nell’Unione europea (UE).`;
}

// Il nome corto di una riga, nella cifra grande del telefono.
function shortWords(t: Translate, row: ItalyRow): string {
  switch (row) {
    case "growth":
      return t`crescita`;
    case "labour":
      return t`lavoro`;
    case "debt":
      return t`debito`;
    case "taxes":
      return t`tasse`;
    case "spending":
      return t`spesa pubblica`;
    case "pensions":
      return t`pensioni`;
  }
}

// Sul telefono l'apertura è la crescita, che la seconda domanda riprende, poi dove l'Italia è sopra e dove
// è sotto l'UE. null se manca una riga.
export function italyPhone(t: Translate, rows: readonly RowFigures[]): { readonly value: string; readonly context: string } | null {
  const growth = rows.find(row => row.row === "growth");
  if (growth === undefined || rows.length !== ITALY_ROWS.length) return null;
  const others = rows.filter(row => row.row !== "growth");
  const above = others.filter(row => row.side === "above").map(row => shortWords(t, row.row));
  const below = others.filter(row => row.side === "below").map(row => shortWords(t, row.row));
  const [from = "", to = ""] = growth.period.match(/\d{4}/g) ?? [];
  const sentences = [
    t`la crescita del PIL (quanto il paese produce) dal ${from} al ${to}, tolti gli aumenti dei prezzi. Nell’Unione europea (UE) ${growth.euText}.`
  ];
  // Quote del PIL e di persone, non quantità: «in proporzione».
  if (above.length > 0 && below.length > 0) sentences.push(t`In proporzione l’Italia ha più ${list(t, above)}, e meno ${list(t, below)} dell’UE.`);
  else if (above.length > 0) sentences.push(t`In proporzione l’Italia ha più ${list(t, above)} dell’UE.`);
  else if (below.length > 0) sentences.push(t`In proporzione l’Italia ha meno ${list(t, below)} dell’UE.`);
  return { value: growth.italyText, context: sentences.join(" ") };
}

// Le larghezze di una riga, con il valore dell'UE uguale a 1. null se il confronto non ha una barra da zero.
export interface RowBar {
  readonly italy: string;
  readonly eu: string;
}

export function rowBars(rows: readonly { readonly italy: number; readonly eu: number }[]): readonly RowBar[] | null {
  if (rows.some(({ italy, eu }) => !(italy >= 0) || !(eu > 0))) return null;
  const limit = roundedLimit([1, ...rows.map(({ italy, eu }) => italy / eu)]);
  const width = (value: number): string => widthStyle(Math.round((value / limit) * 1000) / 10);
  return rows.map(({ italy, eu }) => ({ italy: width(italy / eu), eu: width(1) }));
}

// --- Il debito, anno per anno -----------------------------------------------------------------------------

export interface DebtYear {
  readonly year: number;
  readonly italy: number;
  readonly eu: number;
}

// Gli anni con il debito dell'Italia e dell'UE, ogni 100 euro di PIL.
export function debtYears(data: DebtPageData): readonly DebtYear[] {
  const shares = decodeEuropeSnapshot(data.europe).series.debt?.PC_GDP;
  const italy = shares?.[ITALY] ?? {};
  const eu = shares?.[EU] ?? {};
  return Object.keys(italy)
    .map(Number)
    .sort((a, b) => a - b)
    .flatMap(year => {
      const own = italy[String(year)]?.value;
      const union = eu[String(year)]?.value;
      return own == null || union == null ? [] : [{ year, italy: own, eu: union }];
    });
}

function highestDebt(years: readonly DebtYear[]): DebtYear {
  return years.reduce((best, item) => (item.italy > best.italy ? item : best), must(years[0], "il primo anno del debito"));
}

// Le due linee del debito, da zero, con la cifra sull'anno più alto dell'Italia.
export function debtLines(t: Translate, locale: string, data: DebtPageData): string {
  const years = debtYears(data);
  const top = years.indexOf(highestDebt(years));
  const last = years.length - 1;
  const end = must(years[last], "l'ultimo anno del debito");
  const { decimal } = moneyFormatters(locale);
  const whole = numberFormat(locale, { maximumFractionDigits: 0 });
  const euro = (value: number): string => t`${decimal.format(value)}\u00a0€`;
  const marked = [0, top, last];
  const ticks = years.flatMap(({ year }, at) =>
    marked.includes(at) || (year % 10 === 0 && marked.every(mark => Math.abs(at - mark) > 3)) ? [{ at, label: String(year) }] : []
  );
  return linePair(
    { name: t`Italia`, figure: euro(end.italy), values: years.map(item => item.italy) },
    { name: t`UE`, figure: euro(end.eu), values: years.map(item => item.eu) },
    value => (value === 0 ? "0" : t`${whole.format(value)}\u00a0€`),
    ticks,
    { note: top === last ? null : { at: top, figure: euro(must(years[top], "l'anno più alto").italy) } }
  );
}

// I titoli di Stato delle famiglie, una colonna per anno da zero: la cifra solo sul primo anno, sul più
// basso e sull'ultimo, che sono quelli della frase.
export function householdBondColumns(locale: string, savings: SavingsDebtSnapshot): string {
  const years = savings.householdBonds;
  const { decimal } = moneyFormatters(locale);
  const lowest = Math.min(...years.map(item => item.millions));
  const groups = years.map(({ year, millions }, index): ColumnGroup => {
    const last = index === years.length - 1;
    const named = last || index === 0 || millions === lowest;
    const clears = Math.max(years[index - 1]?.millions ?? 0, years[index + 1]?.millions ?? 0);
    return {
      tick: named ? String(year) : "",
      columns: [{ value: millions, tone: last ? "answer" : "rest", figure: named ? decimal.format(millions / 1000) : "", clears }]
    };
  });
  return columnChart(groups);
}

// Il reddito delle famiglie, una colonna per anno a prezzi dell'ultimo anno: in cima la parte che resta dopo le
// spese, con la cifra sul primo anno, sul più alto e sull'ultimo.
export function householdBudgetColumns(locale: string, savings: SavingsDebtSnapshot): string {
  const years = realBudget(savings);
  const whole = numberFormat(locale, { maximumFractionDigits: 0 });
  const highest = Math.max(...years.map(item => item.income - item.spending));
  const groups = years.map(({ year, income, spending }, index): ColumnGroup => {
    const saved = income - spending;
    const named = index === 0 || index === years.length - 1 || saved === highest;
    return {
      tick: named ? String(year) : "",
      columns: [
        { value: income, tone: "rest", top: saved, figure: named ? whole.format(saved / 1000) : "", clears: Math.max(...years.map(item => item.income)) }
      ]
    };
  });
  return columnChart(groups);
}

// /risparmio-e-debito: una misura anno per anno, Italia e UE, da zero. Dove Eurostat segnala un cambio nel
// calcolo della serie italiana la linea si interrompe, e la chiave del disegno dice perché.
export function italyEuLines(
  t: Translate,
  locale: string,
  series: { readonly years: readonly ItalyEuYear[]; readonly italyBreaks: readonly number[] }
): string {
  const { years, italyBreaks } = series;
  const last = must(years.at(-1), "l'ultimo anno delle due linee");
  const { decimal } = moneyFormatters(locale);
  const whole = numberFormat(locale, { maximumFractionDigits: 0 });
  const euro = (value: number): string => t`${decimal.format(value)}\u00a0€`;
  const end = years.length - 1;
  const ticks = years.flatMap(({ year }, at) => (at === 0 || at === end || (year % 10 === 0 && at > 5 && end - at > 3) ? [{ at, label: String(year) }] : []));
  return linePair(
    { name: t`Italia`, figure: euro(last.italy), values: years.map(item => item.italy) },
    { name: t`UE`, figure: euro(last.eu), values: years.map(item => item.eu) },
    value => (value === 0 ? "0" : t`${whole.format(value)}\u00a0€`),
    ticks,
    { restarts: years.flatMap(({ year }, at) => (italyBreaks.includes(year) ? [at] : [])) }
  );
}

function debtHistoryTexts(t: Translate, locale: string, data: DebtPageData): Readonly<Record<string, string>> | null {
  const years = debtYears(data);
  const last = years.at(-1);
  const before = years.at(-2);
  if (last === undefined || before === undefined) return null;
  const euro = (value: number): string => t`${moneyFormatters(locale).decimal.format(value)}\u00a0€`;
  const top = highestDebt(years);
  const from = String(must(years[0], "il primo anno del debito").year);
  const label =
    last.italy > before.italy
      ? t`Nel ${last.year} è salito. Debito ogni 100\u00a0€ prodotti dal paese:`
      : last.italy < before.italy
        ? t`Nel ${last.year} è sceso. Debito ogni 100\u00a0€ prodotti dal paese:`
        : t`Nel ${last.year} è rimasto uguale. Debito ogni 100\u00a0€ prodotti dal paese:`;
  return {
    "italy-debt-years-label": label,
    "italy-debt-years-value": euro(last.italy),
    "italy-debt-years-context":
      top === last
        ? t`È il valore più alto dal ${from}. Nel ${before.year} era ${euro(before.italy)}.`
        : t`Era ${euro(before.italy)} nel ${before.year}. Il valore più alto dal ${from} è del ${top.year}: ${euro(top.italy)}.`
  };
}

// --- Le tasse, prima e adesso -----------------------------------------------------------------------------

export interface TaxRise {
  readonly firstYear: string;
  readonly lastYear: string;
  readonly italyFirst: number;
  readonly euFirst: number;
  readonly italy: number;
  readonly eu: number;
}

// Dal 2000, l'anno da cui parte anche la crescita, all'ultimo anno comune.
const TAX_FROM = "2000";

export function taxRise(comeVa: ComeVaSnapshot): TaxRise | null {
  const last = taxLevel(comeVa);
  const at = comeVa.taxes.years.indexOf(TAX_FROM);
  const italyFirst = comeVa.taxes.series[ITALY]?.[at];
  const euFirst = comeVa.taxes.series[EU]?.[at];
  if (last === null || italyFirst == null || euFirst == null) return null;
  return { firstYear: TAX_FROM, lastYear: last.year, italyFirst, euFirst, italy: last.italy, eu: last.eu };
}

function taxRiseTexts(t: Translate, locale: string, taxes: TaxRise): Readonly<Record<string, string>> {
  const euro = (value: number): string => t`${moneyFormatters(locale).decimal.format(value)}\u00a0€`;
  return {
    "italy-taxrise-label": t`Tasse e contributi di persone e imprese nel ${taxes.lastYear}, ogni 100\u00a0€ prodotti dal paese`,
    "italy-taxrise-value": euro(taxes.italy),
    "italy-taxrise-context": t`Nel ${taxes.firstYear} erano ${euro(taxes.italyFirst)}.`,
    "italy-taxrise-first-period": taxes.firstYear,
    "italy-taxrise-last-period": taxes.lastYear,
    "italy-taxrise-first-it": euro(taxes.italyFirst),
    "italy-taxrise-last-it": euro(taxes.italy),
    "italy-taxrise-first-eu-value": t`UE ${euro(taxes.euFirst)}`,
    "italy-taxrise-last-eu-value": t`UE ${euro(taxes.eu)}`
  };
}

// --- Dove vanno i soldi pubblici --------------------------------------------------------------------------

interface SplitFigures {
  readonly split: SpendingSplit;
  readonly residents: number;
}

function splitFigures(data: ItalyData): SplitFigures | null {
  const split = spendingSplit(data.spending);
  if (split === null) return null;
  const residents = decodeEuropeSnapshot(data.europe).series.populationJanuary?.NR?.[ITALY]?.[String(split.year)]?.value;
  return residents == null ? null : { split, residents };
}

// --- Quanto costa il debito: la quarta domanda di /debito-pubblico -----------------------------------------

export interface DebtCost {
  readonly year: number;
  // L'ultimo anno degli interessi: può essere più recente di `year`.
  readonly latestInterestYear: number;
  // In milioni di euro, tutti dello stesso anno.
  readonly interest: number;
  readonly school: number;
  readonly health: number;
}

// Gli interessi dell'ultimo anno in cui ci sono anche istruzione e sanità.
export function debtCost(data: ItalyData): DebtCost | null {
  const { series } = decodeEuropeSnapshot(data.europe);
  const at = (year: number, values: Readonly<Record<string, { readonly value: number | null }>> | undefined): number | null =>
    values?.[String(year)]?.value ?? null;
  const latestInterestYear = data.debt.debt.interest.at(-1)?.year;
  if (latestInterestYear === undefined) return null;
  for (const row of [...data.debt.debt.interest].reverse()) {
    const school = at(row.year, series.GF09?.MIO_EUR?.[ITALY]);
    const health = at(row.year, series.GF07?.MIO_EUR?.[ITALY]);
    if (school !== null && health !== null) return { year: row.year, latestInterestYear, interest: row.euro / 1_000_000, school, health };
  }
  return null;
}

function debtCostTexts(t: Translate, locale: string, cost: DebtCost): Readonly<Record<string, string>> {
  const { decimal } = moneyFormatters(locale);
  const billions = (value: number): string => t`${decimal.format(value / 1000)}\u00a0miliardi\u00a0€`;
  return {
    "italy-cost-value": billions(cost.interest),
    // La domanda prima può dire gli interessi di un anno più recente: solo allora l'anno diverso va
    // spiegato.
    "italy-cost-scope": t`Interessi sul debito, ${cost.year}`,
    "italy-cost-year": cost.year < cost.latestInterestYear ? t`Il ${cost.year} è l’ultimo anno con le cifre di sanità e istruzione.` : "",
    "italy-cost-health": billions(cost.health),
    "italy-cost-school": billions(cost.school),
    "italy-cost-interest": billions(cost.interest)
  };
}

function shareWidth(value: number, whole: number): string {
  return widthStyle(Math.round((value / whole) * 1000) / 10);
}

// --- Chi lavora, prima e adesso ---------------------------------------------------------------------------

function jobsTexts(t: Translate, locale: string, comeVa: ComeVaSnapshot): Readonly<Record<string, string>> | null {
  const figures = labourFigures(comeVa);
  const first = figures && comeVa.labour.quarters[figures.first];
  const last = figures && comeVa.labour.quarters[figures.last];
  if (figures === null || first == null || last == null) return null;
  const { percent } = comeVaWords(t, locale);
  return {
    "italy-jobs-label": t`Lavorano, fra le persone da 15 a 64 anni`,
    "italy-jobs-value": percent(figures.italy),
    "italy-jobs-context": t`Nel ${yearOf(first)} erano ${percent(figures.italyFirst)}. Nell’Unione europea sono ${percent(figures.eu)}.`,
    "italy-jobs-first-period": quarterMonths(t, quarterPeriod(first)),
    "italy-jobs-last-period": quarterMonths(t, quarterPeriod(last)),
    "italy-jobs-first-it": percent(figures.italyFirst),
    "italy-jobs-last-it": percent(figures.italy),
    "italy-jobs-first-eu-value": t`UE ${percent(figures.euFirst)}`,
    "italy-jobs-last-eu-value": t`UE ${percent(figures.eu)}`
  };
}

// --- La crescita dal 2000 ---------------------------------------------------------------------------------

const yearOf = (quarter: string | undefined): string => quarter?.slice(0, 4) ?? "";

const QUARTERS = 4;
// Le due linee: quanto è cresciuto il PIL dal primo trimestre comune, in %. Il tratto lega il trimestre
// prima del calo del 2008 a quello in cui l'Italia è tornata sopra quel livello.
// labelled: su /crescita il disegno porta anche il nome del tratto (lettura del 22 dicembre 2026).
export function growthLines(t: Translate, locale: string, comeVa: ComeVaSnapshot, labelled = false): string {
  const pair = must(pairGrowth(comeVa), "la crescita di Italia e UE");
  const { start, end } = pair.range;
  const words = comeVaWords(t, locale);
  const values = (geo: string): readonly (number | null)[] =>
    Array.from({ length: end - start + 1 }, (_, index) => change(comeVa.gdp.series[geo] ?? [], start, start + index));
  const figures = recoveryFigures(comeVa);
  // Gli anni interi fra i due trimestri: dicono che cosa è il tratto.
  const spanOf = (from: number, to: number): LevelSpan => ({ from, to, label: t`${Math.floor((to - from) / QUARTERS)} anni` });
  const span = figures?.italy.kind === "recovered" ? spanOf(figures.base - start, figures.italy.index - start) : null;
  const marked = span === null ? [] : [span.from, span.to];
  const ticks = [0, ...marked, end - start].map(at => ({ at, label: yearOf(comeVa.gdp.quarters[start + at]) }));
  return linePair(
    { name: t`Italia`, figure: words.percentDelta(pair.italy), values: values(ITALY) },
    { name: t`UE`, figure: words.percentDelta(pair.eu), values: values(EU) },
    changeScale(locale),
    ticks,
    { span, spanName: labelled ? t`Inizio 2008` : null }
  );
}

function growthTexts(t: Translate, comeVa: ComeVaSnapshot): Readonly<Record<string, string>> | null {
  const figures = recoveryFigures(comeVa);
  if (figures === null) return null;
  // Senza un ritorno la domanda ha un'altra risposta: lo script si ferma e la scheda si riscrive.
  if (figures.italy.kind !== "recovered" || figures.eu.kind !== "recovered") return null;
  const { label, value, context } = recoveryAnswer(t, comeVa, figures);
  return { "italy-growth-years-label": label, "italy-growth-years-value": value, "italy-growth-years-context": context };
}

// Il giorno in cui il portale ha letto uno snapshot, all'ora di Roma.
export function readOn(locale: string, iso: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "Europe/Rome" }).format(new Date(iso));
}

// Tutte le frasi e le cifre della pagina, per nome di data-lead. null se lo snapshot non basta.
export function italyTexts(t: Translate, locale: string, data: ItalyData): Readonly<Record<string, string>> | null {
  const rows = rowFigures(t, locale, data);
  const lead = italyLead(t, rows);
  const phone = italyPhone(t, rows);
  const debt = debtHistoryTexts(t, locale, data.debt);
  const growth = growthTexts(t, data.comeVa);
  const spent = splitFigures(data);
  const taxes = taxRise(data.comeVa);
  const jobs = jobsTexts(t, locale, data.comeVa);
  const cost = debtCost(data);
  if (lead === null || phone === null || debt === null || growth === null || spent === null || taxes === null || jobs === null || cost === null) return null;
  const texts: Record<string, string> = {
    "italy-lead": lead,
    "italy-phone-value": phone.value,
    "italy-phone-context": phone.context,
    ...debt,
    ...spendingTexts(t, locale, spent.split, spent.residents),
    ...taxRiseTexts(t, locale, taxes),
    ...debtCostTexts(t, locale, cost),
    ...growth,
    ...jobs,
    ...wageTexts(t, locale, data.wages),
    "italy-read-come-va": readOn(locale, data.comeVa.source.retrievedAt),
    "italy-read-debt": readOn(locale, data.debt.debt.source.retrievedAt),
    "italy-read-europe": readOn(locale, decodeEuropeSnapshot(data.europe).source.retrievedAt),
    "italy-read-pensions": readOn(locale, data.pensions.source.retrievedAt)
  };
  for (const row of rows) {
    texts[`italy-${row.row}-it-value`] = row.italyText;
    texts[`italy-${row.row}-eu-value`] = t`UE ${row.euText}`;
    texts[`italy-${row.row}-period`] = row.period;
  }
  return texts;
}

export function italyWidths(t: Translate, locale: string, data: ItalyData): Readonly<Record<string, string>> | null {
  const rows = rowFigures(t, locale, data);
  if (rows.length !== ITALY_ROWS.length) return null;
  const split = spendingSplit(data.spending);
  const taxes = taxRise(data.comeVa);
  const jobs = labourFigures(data.comeVa);
  const bars = rowBars(rows);
  const cost = debtCost(data);
  if (split === null || taxes === null || jobs === null || bars === null || cost === null) return null;
  const highestCost = Math.max(cost.interest, cost.school, cost.health);
  const taxLimit = roundedLimit([taxes.italyFirst, taxes.euFirst, taxes.italy, taxes.eu]);
  const widths: Record<string, string> = {
    ...spendingWidths(split),
    "italy-cost-health": shareWidth(cost.health, highestCost),
    "italy-cost-school": shareWidth(cost.school, highestCost),
    "italy-cost-interest": shareWidth(cost.interest, highestCost),
    "italy-taxrise-first-it": shareWidth(taxes.italyFirst, taxLimit),
    "italy-taxrise-last-it": shareWidth(taxes.italy, taxLimit),
    "italy-taxrise-first-eu": shareWidth(taxes.euFirst, taxLimit),
    "italy-taxrise-last-eu": shareWidth(taxes.eu, taxLimit),
    "italy-jobs-first-it": shareWidth(jobs.italyFirst, 100),
    "italy-jobs-last-it": shareWidth(jobs.italy, 100),
    "italy-jobs-first-eu": shareWidth(jobs.euFirst, 100),
    "italy-jobs-last-eu": shareWidth(jobs.eu, 100)
  };
  bars.forEach((bar, index) => {
    const { row } = must(rows[index], "la riga della barra");
    widths[`italy-${row}-it`] = bar.italy;
    widths[`italy-${row}-eu`] = bar.eu;
  });
  return widths;
}
