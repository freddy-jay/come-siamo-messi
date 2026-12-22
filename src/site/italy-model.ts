// /italia-in-numeri, «Come sta andando l'Italia?»: la pagina riassunto. Sei misure dell'Italia accanto a
// quella dell'Unione europea (UE-27) nello stesso periodo, una riga ciascuna, poi le due distanze più
// grandi nel tempo: il debito anno per anno e la crescita dal 2000. Nessun calcolo nuovo: ogni cifra è quella che la pagina
// del tema già scrive dallo stesso snapshot, con le funzioni del suo modello; questa pagina la ripete e
// porta a quella pagina. Frasi, cifre, larghezze e classi escono da qui e le scrive nell'HTML
// scripts/build-leads.ts: la pagina non ha un modulo proprio e non chiede dati nel browser.
// Foglia senza DOM.
//
// Ogni riga ha la sua scala da zero, larga quanto il più grande dei due valori arrotondato
// (roundedLimit): le misure hanno unità diverse (euro ogni 100 di PIL, persone su 100, crescita in
// percentuale) e non si mettono su una scala sola. Dentro una riga Italia e UE sono sulla stessa scala.
// Una riga con un valore negativo non si disegna (una crescita sotto zero non ha una barra da zero).

import { roundedLimit, widthStyle } from "./answer-bars.ts";
import { type ColumnGroup, columnChart } from "./column-chart.ts";
import { comeVaWords, quarterMonths, quarterPeriod } from "./come-va-model.ts";
import type { DebtPageData } from "./debt-model.ts";
import { debtStock } from "./debt-model.ts";
import { levelFigures as spendingLevel } from "./europe-page-model.ts";
import { decodeEuropeSnapshot } from "./europe-wire.ts";
import { must } from "./errors.ts";
import { change, EU, ITALY, pairGrowth, type Recovery, recoveryFigures } from "./growth-model.ts";
import { labourFigures } from "./labour-model.ts";
import { linePair } from "./line-pair.ts";
import { moneyFormatters } from "./leads.ts";
import { weightFigures } from "./pensions-model.ts";
import { levelFigures as taxLevel } from "./tax-burden-model.ts";
import { numberFormat } from "./text.ts";
import type { ComeVaSnapshot, EuropeWireSnapshot, PensionsSnapshot, Translate, WagesSnapshot } from "./types.ts";
import { wageTexts } from "./wages-model.ts";

export interface ItalyData {
  readonly comeVa: ComeVaSnapshot;
  readonly pensions: PensionsSnapshot;
  readonly debt: DebtPageData;
  readonly europe: EuropeWireSnapshot;
  readonly wages: WagesSnapshot;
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
      return t`la crescita del PIL`;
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

// Sul telefono la frase d'apertura diventa una cifra e una riga: quante misure sono sopra l'UE, quali,
// e quali sotto. null se manca una riga.
export function italyPhone(t: Translate, rows: readonly RowFigures[]): { readonly value: string; readonly context: string } | null {
  if (rows.length !== ITALY_ROWS.length) return null;
  const above = rows.filter(row => row.side === "above").map(row => shortWords(t, row.row));
  const below = rows.filter(row => row.side === "below").map(row => shortWords(t, row.row));
  const value = t`${String(above.length)} su ${String(rows.length)}`;
  const high = above.length > 0 ? t`misure più alte che nell’Unione europea (UE): ${list(t, above)}.` : t`misure più alte che nell’Unione europea (UE).`;
  const sides = below.length > 0 ? t`${high} Più basse: ${list(t, below)}.` : high;
  // Gli anni degli ultimi valori: ogni misura ha il suo, scritto nella sua riga.
  const years = rows.map(row => Number(must(row.period.match(/\d{4}/g)?.at(-1), `l'anno di ${row.row}`)));
  const [from, to] = [Math.min(...years), Math.max(...years)].map(String);
  // «4 su 6» sembra un voto.
  return { value, context: t`${sides} Più alto non vuol dire meglio. Ultimi dati, dal ${from ?? ""} al ${to ?? ""}.` };
}

// Le larghezze di una riga sulla sua scala da zero. null se un valore è negativo.
export interface RowBar {
  readonly limit: number;
  readonly italy: string;
  readonly eu: string;
}

export function rowBar(italy: number, eu: number): RowBar | null {
  if (!(italy >= 0) || !(eu >= 0)) return null;
  const limit = roundedLimit([italy, eu]);
  const width = (value: number): string => widthStyle(Math.round((value / limit) * 1000) / 10);
  return { limit, italy: width(italy), eu: width(eu) };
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

// Una colonna per anno, con la cifra sul primo, sul più alto e sull'ultimo, e la linea dell'UE.
export function debtColumns(locale: string, data: DebtPageData): string {
  const years = debtYears(data);
  const top = highestDebt(years);
  const last = years.length - 1;
  const decimal = moneyFormatters(locale).decimal;
  return columnChart(
    years.map((item, index): ColumnGroup => {
      const labelled = index === 0 || index === last || item === top;
      return {
        tick: labelled || (item.year % 10 === 0 && index > 3 && index < last - 3) ? String(item.year) : "",
        columns: [{ value: item.italy, tone: index === last ? "answer" : "rest", figure: labelled ? decimal.format(item.italy) : "" }],
        reference: item.eu
      };
    })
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
    "italy-debt-years-eu": t`Unione europea: ${euro(last.eu)} nel ${last.year}`,
    "italy-debt-years-value": euro(last.italy),
    "italy-debt-years-context":
      top === last
        ? t`È il valore più alto dal ${from}. Nel ${before.year} era ${euro(before.italy)}.`
        : t`Era ${euro(before.italy)} nel ${before.year}. Il valore più alto dal ${from} è del ${top.year}: ${euro(top.italy)}.`
  };
}

// --- Quanto costa il debito ----------------------------------------------------------------------------

export interface DebtCost {
  readonly year: number;
  // L'ultimo anno degli interessi: può essere più recente di `year`.
  readonly latestInterestYear: number;
  // In milioni di euro, tutti dello stesso anno.
  readonly interest: number;
  readonly school: number;
  readonly health: number;
  readonly residents: number;
}

// Gli interessi dell'ultimo anno in cui ci sono anche istruzione, sanità e abitanti.
export function debtCost(data: ItalyData): DebtCost | null {
  const { series } = decodeEuropeSnapshot(data.europe);
  const at = (year: number, values: Readonly<Record<string, { readonly value: number | null }>> | undefined): number | null =>
    values?.[String(year)]?.value ?? null;
  const latestInterestYear = data.debt.debt.interest.at(-1)?.year;
  if (latestInterestYear === undefined) return null;
  for (const row of [...data.debt.debt.interest].reverse()) {
    const school = at(row.year, series.GF09?.MIO_EUR?.[ITALY]);
    const health = at(row.year, series.GF07?.MIO_EUR?.[ITALY]);
    const residents = at(row.year, series.populationJanuary?.NR?.[ITALY]);
    if (school !== null && health !== null && residents !== null)
      return { year: row.year, latestInterestYear, interest: row.euro / 1_000_000, school, health, residents };
  }
  return null;
}

function debtCostTexts(t: Translate, locale: string, cost: DebtCost): Readonly<Record<string, string>> {
  const { decimal } = moneyFormatters(locale);
  const billions = (value: number): string => t`${decimal.format(value / 1000)}\u00a0miliardi\u00a0€`;
  const each = numberFormat(locale, { maximumFractionDigits: 0 }).format((cost.interest * 1_000_000) / cost.residents);
  return {
    "italy-cost-label": t`Interessi pagati sul debito nel ${cost.year}`,
    "italy-cost-value": billions(cost.interest),
    // Le due righe della quarta domanda di /debito-pubblico, che usa le stesse tre barre: lì la domanda
    // prima può dire gli interessi di un anno più recente, e solo allora l'anno diverso va spiegato.
    "italy-cost-scope": t`Interessi sul debito, ${cost.year}`,
    "italy-cost-year": cost.year < cost.latestInterestYear ? t`Il ${cost.year} è l’ultimo anno con le cifre di sanità e istruzione.` : "",
    "italy-cost-context": t`Sono ${each}\u00a0€ per abitante.`,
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

// Le due linee: quanto è cresciuto il PIL dal primo trimestre comune, in %. Il tratto lega il trimestre
// prima del calo del 2008 a quello in cui l'Italia è tornata sopra quel livello.
export function growthLines(t: Translate, locale: string, comeVa: ComeVaSnapshot): string {
  const pair = must(pairGrowth(comeVa), "la crescita di Italia e UE");
  const { start, end } = pair.range;
  const words = comeVaWords(t, locale);
  const values = (geo: string): readonly (number | null)[] =>
    Array.from({ length: end - start + 1 }, (_, index) => change(comeVa.gdp.series[geo] ?? [], start, start + index));
  const figures = recoveryFigures(comeVa);
  const span = figures?.italy.kind === "recovered" ? { from: figures.base - start, to: figures.italy.index - start } : null;
  const marked = span === null ? [] : [span.from, span.to];
  const ticks = [0, ...marked, end - start].map(at => ({ at, label: yearOf(comeVa.gdp.quarters[start + at]) }));
  return linePair(
    { name: t`Italia`, figure: words.percentDelta(pair.italy), values: values(ITALY) },
    { name: t`UE`, figure: words.percentDelta(pair.eu), values: values(EU) },
    span,
    ticks
  );
}

function growthTexts(t: Translate, comeVa: ComeVaSnapshot): Readonly<Record<string, string>> | null {
  const figures = recoveryFigures(comeVa);
  if (figures === null) return null;
  const back = (found: Recovery): string | null => (found.kind === "recovered" ? yearOf(comeVa.gdp.quarters[found.index]) : null);
  const italy = back(figures.italy);
  const eu = back(figures.eu);
  // Senza un ritorno la domanda ha un'altra risposta: lo script si ferma e la scheda si riscrive.
  if (italy === null || eu === null) return null;
  return {
    "italy-growth-years-label": t`L’Italia è tornata a produrre più che a inizio 2008 solo nel`,
    "italy-growth-years-value": italy,
    "italy-growth-years-context": t`L’Unione europea ci era riuscita nel ${eu}.`
  };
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
  const cost = debtCost(data);
  const jobs = jobsTexts(t, locale, data.comeVa);
  if (lead === null || phone === null || debt === null || growth === null || cost === null || jobs === null) return null;
  const integer = numberFormat(locale);
  const texts: Record<string, string> = {
    "italy-lead": lead,
    "italy-phone-value": phone.value,
    "italy-phone-context": phone.context,
    ...debt,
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
    const bar = rowBar(row.italy, row.eu);
    texts[`italy-${row.row}-scale`] = bar === null ? "" : integer.format(bar.limit);
  }
  return texts;
}

export function italyWidths(t: Translate, locale: string, data: ItalyData): Readonly<Record<string, string>> | null {
  const rows = rowFigures(t, locale, data);
  if (rows.length !== ITALY_ROWS.length) return null;
  const cost = debtCost(data);
  const jobs = labourFigures(data.comeVa);
  if (cost === null || jobs === null) return null;
  const highest = Math.max(cost.interest, cost.school, cost.health);
  const widths: Record<string, string> = {
    "italy-cost-health": shareWidth(cost.health, highest),
    "italy-cost-school": shareWidth(cost.school, highest),
    "italy-cost-interest": shareWidth(cost.interest, highest),
    "italy-jobs-first-it": shareWidth(jobs.italyFirst, 100),
    "italy-jobs-last-it": shareWidth(jobs.italy, 100),
    "italy-jobs-first-eu": shareWidth(jobs.euFirst, 100),
    "italy-jobs-last-eu": shareWidth(jobs.eu, 100)
  };
  for (const row of rows) {
    const bar = rowBar(row.italy, row.eu);
    if (bar === null) return null;
    widths[`italy-${row.row}-it`] = bar.italy;
    widths[`italy-${row.row}-eu`] = bar.eu;
  }
  return widths;
}
