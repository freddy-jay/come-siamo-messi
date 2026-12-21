// /italia-in-numeri, «Come sta andando l'Italia?»: la pagina riassunto. Sei misure dell'Italia accanto a
// quella dell'Unione europea (UE-27) nello stesso periodo, una riga ciascuna, e due cifre senza confronto
// (abitanti e patrimonio mediano delle famiglie). Nessun calcolo nuovo: ogni cifra è quella che la pagina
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
import { comeVaWords, quarterMonths, quarterPeriod } from "./come-va-model.ts";
import type { DebtPageData } from "./debt-model.ts";
import { debtStock } from "./debt-model.ts";
import { levelFigures as spendingLevel } from "./europe-page-model.ts";
import { decodeEuropeSnapshot } from "./europe-wire.ts";
import { pairGrowth } from "./growth-model.ts";
import { labourFigures } from "./labour-model.ts";
import { moneyFormatters, wealthPartialQuarter } from "./leads.ts";
import { weightFigures } from "./pensions-model.ts";
import { levelFigures as taxLevel } from "./tax-burden-model.ts";
import { numberFormat } from "./text.ts";
import { latestMedianRow } from "./wealth-model.ts";
import type { ComeVaSnapshot, EuropeWireSnapshot, PensionsSnapshot, Translate, WealthSnapshot } from "./types.ts";

export interface ItalyData {
  readonly comeVa: ComeVaSnapshot;
  readonly pensions: PensionsSnapshot;
  readonly debt: DebtPageData;
  readonly europe: EuropeWireSnapshot;
  readonly wealth: WealthSnapshot;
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
  // L'ultimo anno detto da ogni riga: le misure non arrivano tutte allo stesso.
  const years = rows.map(row => Number(row.period.match(/\d{4}/g)?.at(-1))).filter(year => Number.isInteger(year));
  if (years.length === 0) return { value, context: sides };
  const [first, last] = [String(Math.min(...years)), String(Math.max(...years))];
  return { value, context: first === last ? t`${sides} Dati del ${last}.` : t`${sides} Dati dal ${first} al ${last}.` };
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

// Gli abitanti al 1° gennaio dell'ultimo anno pubblicato (Eurostat demo_pjan, in europe.json).
export interface Residents {
  readonly year: number;
  readonly count: number;
}

export function residents(data: EuropeWireSnapshot): Residents | null {
  const series = decodeEuropeSnapshot(data).series.populationJanuary?.NR?.["IT"];
  if (series === undefined) return null;
  const years = Object.keys(series)
    .map(Number)
    .filter(year => Number.isInteger(year) && typeof series[String(year)]?.value === "number")
    .sort((a, b) => a - b);
  const year = years.at(-1);
  const count = year === undefined ? null : (series[String(year)]?.value ?? null);
  return year === undefined || count === null ? null : { year, count };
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
  const people = residents(data.europe);
  const wealth = latestMedianRow(data.wealth);
  if (lead === null || phone === null || people === null || wealth === null) return null;
  const wealthQuarter = wealthPartialQuarter(t, data.wealth.coverage, wealth.year);
  const millions = numberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const integer = numberFormat(locale);
  const texts: Record<string, string> = {
    "italy-lead": lead,
    "italy-phone-value": phone.value,
    "italy-phone-context": phone.context,
    "italy-residents-value": t`${millions.format(people.count / 1_000_000)}\u00a0milioni`,
    "italy-residents-period": t`1° gennaio ${people.year}`,
    "italy-wealth-value": t`${integer.format(Math.round(wealth.medianWealth))}\u00a0€`,
    "italy-wealth-period": wealthQuarter === null ? t`Fine ${wealth.year}` : t`${wealthQuarter} trimestre ${wealth.year}`,
    "italy-read-come-va": readOn(locale, data.comeVa.source.retrievedAt),
    "italy-read-debt": readOn(locale, data.debt.debt.source.retrievedAt),
    "italy-read-europe": readOn(locale, decodeEuropeSnapshot(data.europe).source.retrievedAt),
    "italy-read-pensions": readOn(locale, data.pensions.source.retrievedAt),
    "italy-read-wealth": readOn(locale, data.wealth.source.retrievedAt)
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
  const widths: Record<string, string> = {};
  for (const row of rows) {
    const bar = rowBar(row.italy, row.eu);
    if (bar === null) return null;
    widths[`italy-${row.row}-it`] = bar.italy;
    widths[`italy-${row.row}-eu`] = bar.eu;
  }
  return widths;
}
