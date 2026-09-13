// "Come pubblicato" contro "Rivalutato a oggi": il fattore ISTAT per anno e le funzioni
// che riscalano dati già caricati invece di richiederli. L'indice parte dal 2003, quindi
// per gli anni scoperti il fattore è null e chi disegna una serie più lunga deve dirlo.

import type { AppContext } from "../context.ts";
import type { AccountAmounts, AccountDeepDetails, AccountDetailItem, AccountDetails, StateAccountRow } from "../types.ts";
import { t } from "./i18n.ts";

// The caller supplies the unscaled snapshot value (or a declared unscaled calculation).
// Keep this separate from displaySeries, which is already adjusted and must not be scaled twice.
export function amountDisclosure(ctx: AppContext, year: number, nominal: number | null, formatValue: (value: number) => string, derived = false): string {
  if (nominal === null || !Number.isFinite(nominal)) return t`Valore nominale non disponibile.`;
  const published = derived ? t`Calcolo del portale, senza rivalutazione: ${formatValue(nominal)}.` : t`Come pubblicato: ${formatValue(nominal)}.`;
  if (ctx.state.valueMode !== "real") return published;
  if (realFactor(ctx, year) === null) return `${published} ${t`L’indice ISTAT NIC non copre il ${year}: questo valore resta nominale.`}`;
  return `${published} ${t`Rivalutazione del portale con ISTAT NIC, in euro ${ctx.state.inflationBaseYear}.`}`;
}

export function appendAmountDisclosure(
  ctx: AppContext,
  host: Element | null,
  year: number,
  nominal: number | null,
  formatValue: (value: number) => string
): void {
  if (!host || ctx.state.valueMode !== "real") return;
  const note = document.createElement("small");
  note.className = "amount-disclosure";
  note.textContent = amountDisclosure(ctx, year, nominal, formatValue);
  host.append(note);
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

export function samePriceBasis(ctx: AppContext, yearA: number, yearB: number): boolean {
  return ctx.state.valueMode !== "real" || (realFactor(ctx, yearA) === null) === (realFactor(ctx, yearB) === null);
}

export function inflationCoverageNote(ctx: AppContext, years: readonly number[], shape: "line" | "bar" = "line"): string {
  if (ctx.state.valueMode !== "real" || !years.some(year => realFactor(ctx, year) === null)) return "";
  if (shape === "bar") return t`Negli anni senza indice ISTAT NIC gli importi restano nominali: il tratteggio nella barra indica che non sono rivalutati.`;
  return t`Gli anni senza indice ISTAT NIC restano nominali. Il tratteggio li distingue e la linea si interrompe al cambio di base: non sono valori rivalutati.`;
}

// The first available index year is a disclosure boundary, not a reason to hide data.
export function inflationCoverageStartYear(ctx: AppContext): number | null {
  const index = ctx.state.inflationIndex;
  if (!index) return null;
  const years = Object.keys(index)
    .map(Number)
    .filter(year => Number.isFinite(year));
  return years.length ? Math.min(...years) : null;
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

export function euroValueModeNote(ctx: AppContext, year?: number): string {
  if (ctx.state.valueMode === "real" && year !== undefined && realFactor(ctx, year) === null)
    return t`euro nominali: indice ISTAT NIC non disponibile per il ${year}`;
  return ctx.state.valueMode === "real"
    ? t`euro rivalutati a oggi (${ctx.state.inflationBaseYear}), corretti per l’inflazione`
    : t`euro come pubblicati dalla fonte, senza rivalutazione`;
}
