// "Come pubblicato" contro "Rivalutato a oggi": il fattore ISTAT per anno e le funzioni
// che riscalano dati già caricati invece di richiederli. L'indice parte dal 2003, quindi
// per gli anni scoperti il fattore è null e chi disegna una serie più lunga deve dirlo.

import type { AppContext } from "../context.ts";
import type { AccountAmounts, AccountDeepDetails, AccountDetailItem, AccountDetails, StateAccountRow } from "../types.ts";
import { t } from "./i18n.ts";

// Il risultato del taglio: le righe rimaste e quante ne sono state tolte. Chi lo riceve
// scrive la nota solo se trimmed non è zero.
export interface InflationCoverageTrim<T> {
  readonly rows: readonly T[];
  readonly trimmed: number;
}

// Il secondo livello del rendiconto: per ogni codice del primo livello le sue voci.
type DeepDetailGroup = Readonly<Record<string, readonly AccountDetailItem[]>>;

// Quanto vale un euro di quell'anno in euro di oggi, secondo l'indice ISTAT.
// null quando l'anno non è coperto dall'indice: chi lo usa deve dirlo, non arrotondare a 1.
export function realFactor(ctx: AppContext, year: number): number | null {
  const index = ctx.state.inflationIndex;
  if (!index) return null;
  const baseYear = ctx.state.inflationBaseYear;
  // Senza anno base non c'è voce nell'indice, quindi non c'è fattore: è lo stesso esito
  // che dava index[null], che non ha mai trovato niente.
  const base = baseYear === null ? undefined : index[baseYear];
  const at = index[year];
  return base !== undefined && at !== undefined && Number.isFinite(base) && Number.isFinite(at) && at > 0 ? base / at : null;
}

export function inflationFactor(ctx: AppContext, year: number): number {
  if (ctx.state.valueMode !== "real") return 1;
  return realFactor(ctx, year) ?? 1;
}

// L'indice ISTAT parte dal 2003, come il conto dello Stato. Le serie Eurostat però risalgono
// più indietro (il debito pubblico parte dal 1995): per quegli anni un fattore non esiste, e
// il fallback a 1 di inflationFactor mescolerebbe valori nominali e rivalutati nella stessa
// serie, inventando un salto che nei dati non c'è. Chi disegna serie più lunghe del 2003 deve
// tagliarle qui e dirlo, invece di lasciar credere che siano tutte "rivalutate a oggi".
export function inflationCoverageStartYear(ctx: AppContext): number | null {
  const index = ctx.state.inflationIndex;
  if (!index) return null;
  const years = Object.keys(index)
    .map(Number)
    .filter(year => Number.isFinite(year));
  return years.length ? Math.min(...years) : null;
}

// Taglia una serie al primo anno coperto dall'indice, ma solo in modalità "rivalutato":
// "come pubblicato" deve continuare a mostrare tutto quello che la fonte pubblica.
export function trimToInflationCoverage<T extends { readonly year: number }>(ctx: AppContext, rows: readonly T[]): InflationCoverageTrim<T> {
  if (ctx.state.valueMode !== "real") return { rows, trimmed: 0 };
  const start = inflationCoverageStartYear(ctx);
  if (start === null) return { rows, trimmed: 0 };
  const kept = rows.filter(row => row.year >= start);
  return { rows: kept, trimmed: rows.length - kept.length };
}

export function inflationTrimNote(trimmed: number, sourceStartYear: number, shownStartYear: number): string {
  if (!trimmed) return "";
  return ` ${t`Con “Rivalutato a oggi” la serie parte dal ${shownStartYear}: l’indice ISTAT dei prezzi al consumo che usiamo comincia da lì, e gli anni precedenti (dal ${sourceStartYear} al ${shownStartYear - 1}) sono nascosti invece di comparire non rivalutati accanto a quelli rivalutati. Per l’intera serie, usa “Come pubblicato”.`}`;
}

function scaleAmounts(values: AccountAmounts, factor: number): AccountAmounts {
  if (factor === 1) return values;
  const scale = (value: number): number => (Number.isFinite(value) ? value * factor : value);
  return {
    finalRevenue: scale(values.finalRevenue),
    finalSpending: scale(values.finalSpending),
    netBalance: scale(values.netBalance),
    primaryBalance: scale(values.primaryBalance),
    publicSaving: scale(values.publicSaving),
    currentSpending: scale(values.currentSpending),
    interestSpending: scale(values.interestSpending),
    capitalSpending: scale(values.capitalSpending),
    taxRevenue: scale(values.taxRevenue),
    nonTaxRevenue: scale(values.nonTaxRevenue),
    assetSaleRevenue: scale(values.assetSaleRevenue)
  };
}

function scaleItemList(items: readonly AccountDetailItem[], factor: number): readonly AccountDetailItem[] {
  if (factor === 1) return items;
  return items.map(item => ({ ...item, value: item.value * factor }));
}

function scaleDetails(details: AccountDetails, factor: number): AccountDetails {
  return {
    taxRevenue: scaleItemList(details.taxRevenue, factor),
    otherRevenue: scaleItemList(details.otherRevenue, factor),
    currentSpending: scaleItemList(details.currentSpending, factor),
    capitalSpending: scaleItemList(details.capitalSpending, factor)
  };
}

function scaleDeepGroup(byCode: DeepDetailGroup, factor: number): DeepDetailGroup {
  return Object.fromEntries(Object.entries(byCode).map(([code, items]): [string, readonly AccountDetailItem[]] => [code, scaleItemList(items, factor)]));
}

function scaleDeepDetails(deepDetails: AccountDeepDetails, factor: number): AccountDeepDetails {
  if (factor === 1) return deepDetails;
  return {
    taxRevenue: scaleDeepGroup(deepDetails.taxRevenue, factor),
    otherRevenue: scaleDeepGroup(deepDetails.otherRevenue, factor),
    currentSpending: scaleDeepGroup(deepDetails.currentSpending, factor),
    capitalSpending: scaleDeepGroup(deepDetails.capitalSpending, factor)
  };
}

function scaleAccountRow(ctx: AppContext, row: StateAccountRow): StateAccountRow {
  const factor = inflationFactor(ctx, row.year);
  if (factor === 1) return row;
  return {
    year: row.year,
    actual: scaleAmounts(row.actual, factor),
    // budget è null negli anni in cui la Legge di Bilancio non ha una riga per l'anno del
    // rendiconto: resta null, non diventa uno zero rivalutato. scaleAmounts legge i campi
    // dell'oggetto e su null solleverebbe un TypeError proprio qui, dove nessuno lo prende:
    // rebuildDisplaySeries è chiamata dal click su "Rivalutato a oggi" (src/site/app.ts),
    // fuori dal try/catch di initialize(), quindi il bottone cambierebbe stato mentre la
    // serie mostrata resta quella nominale sotto un'etichetta che dice il contrario.
    budget: row.budget === null ? null : scaleAmounts(row.budget, factor),
    details: scaleDetails(row.details, factor),
    deepDetails: scaleDeepDetails(row.deepDetails, factor)
  };
}

export function rebuildDisplaySeries(ctx: AppContext): void {
  ctx.state.displaySeries = (ctx.state.accounts?.series ?? []).map(row => scaleAccountRow(ctx, row));
}

export function valueModeNote(ctx: AppContext): string {
  return ctx.state.valueMode === "real"
    ? t`euro rivalutati a oggi (${ctx.state.inflationBaseYear}), corretti per l’inflazione`
    : t`euro come pubblicati dal MEF, senza rivalutazione`;
}

export function inflationRateBetween(ctx: AppContext, yearA: number, yearB: number): number | null {
  const index = ctx.state.inflationIndex;
  if (!index) return null;
  const a = index[yearA];
  const b = index[yearB];
  return a !== undefined && b !== undefined && Number.isFinite(a) && Number.isFinite(b) && a > 0 ? (b / a - 1) * 100 : null;
}
