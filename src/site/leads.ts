// Le frasi d'apertura che stanno già nell'HTML. La risposta in cima a una pagina ("Nel 2023 in
// Italia le pensioni sono costate 331,9 mld €") arrivava con il JSON: sul telefono, secondi dopo
// il titolo, e quando arrivava allungava il paragrafo e spingeva giù tutta la pagina. Ora la
// scrive scripts/build-leads.ts dentro l'elemento con data-lead, dopo ogni npm run sync, e
// test/leads.test.ts fallisce se l'HTML non dice più quello che dice lo snapshot. Nel browser la
// pagina la riscrive uguale appena i dati arrivano.
//
// Foglia senza DOM e senza stato: la caricano il browser, lo script di Node e i test. Per questo
// la lingua non la legge da <html lang> come app/i18n.ts, ma la riceve: t e locale sono
// parametri, come nei moduli di europa, regioni e come-va.
import { numberFormat, tidyLabel, type NumberFormat } from "./text.ts";
import type { ComeVaSnapshot, DebtSnapshot, IncomeBand, IncomeSnapshot, PensionsSnapshot, Translate, WealthSnapshot } from "./types.ts";

// Il t`…` del sito sopra una tabella di traduzioni: la chiave è il testo italiano con {0}, {1}
// al posto dei valori, e in inglese i valori si rimettono anche in un ordine diverso. In
// italiano la tabella è vuota e ogni chiave resta com'è. app/i18n.ts costruisce il suo t da qui.
export function translator(table: Readonly<Record<string, string>>): Translate {
  return (strings, ...values) => {
    const key = strings.reduce((text, part, index) => text + (index ? `{${index - 1}}` : "") + part, "");
    const template = table[key] ?? key;
    return template.replace(/\{(\d+)\}/g, (_: string, index: string) => {
      const value: unknown = values[Number(index)] ?? "";
      return String(value);
    });
  };
}

export interface MoneyFormatters {
  // Una cifra decimale sempre: "331,9 mld €".
  readonly decimal: NumberFormat;
  // Numeri interi, con il separatore delle migliaia.
  readonly integer: NumberFormat;
}

export function moneyFormatters(locale: string): MoneyFormatters {
  return { decimal: numberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }), integer: numberFormat(locale) };
}

// Un importo in miliardi, milioni o euro, con la sua unità attaccata da uno spazio indivisibile.
// È il corpo di formatCompactMoney (app/format.ts), che lo chiama con i formattatori della pagina:
// la frase scritta nell'HTML e quella riscritta nel browser escono dalla stessa funzione.
export function compactMoney(t: Translate, formatters: MoneyFormatters, value: number | null | undefined, signed = false): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return t`n.d.`;
  const sign = signed && value > 0 ? "+" : "";
  if (Math.abs(value) >= 1_000_000_000) return t`${sign}${formatters.decimal.format(value / 1_000_000_000)}\u00a0mld\u00a0€`;
  if (Math.abs(value) >= 1_000_000) return t`${sign}${formatters.decimal.format(value / 1_000_000)}\u00a0mln\u00a0€`;
  return t`${sign}${formatters.integer.format(Math.round(value))}\u00a0€`;
}

// pensions.json omette la colonna dell'anno quando Eurostat non pubblica il valore: i tipi la
// dichiarano sempre presente, quindi qui la si rilegge come opzionale (come in app/pensions.ts).
function published(value: number | null | undefined): number | null {
  return value ?? null;
}

// /pensioni: l'ultimo anno della spesa ESSPROS, come Eurostat la pubblica. Non segue «Rivalutato a
// oggi», che vale per le schede: una frase che cambiasse cifra senza dirlo sarebbe un numero
// rivalutato spacciato per pubblicato. null se lo snapshot non ha nessun anno con il totale.
export function pensionsLead(t: Translate, formatters: MoneyFormatters, data: PensionsSnapshot): string | null {
  const latest = data.expenditure.filter(row => published(row.total) !== null).at(-1);
  if (latest === undefined) return null;
  return t`Nel ${latest.year} in Italia le pensioni sono costate ${compactMoney(t, formatters, latest.total)}.`;
}

// Un importo in miliardi con una cifra decimale: "3.095,9 mld €". È il corpo di formatBillions
// (app/format.ts), come compactMoney lo è di formatCompactMoney.
export function billions(t: Translate, formatters: MoneyFormatters, value: number, signed = false): string {
  const amount = value / 1_000_000_000;
  const sign = signed && amount > 0 ? "+" : "";
  return t`${sign}${formatters.decimal.format(amount)}\u00a0mld\u00a0€`;
}

// Un numero di persone arrotondato ("23,4 milioni", "804 mila"): il corpo di formatPersonRound.
export function personRound(t: Translate, formatters: MoneyFormatters, value: number | null | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return t`n.d.`;
  if (Math.abs(value) >= 1_000_000) return t`${formatters.decimal.format(value / 1_000_000)}\u00a0milioni`;
  if (Math.abs(value) >= 10_000) return t`${formatters.integer.format(Math.round(value / 1000))}\u00a0mila`;
  return formatters.integer.format(Math.round(value));
}

// --- il carosello della home ---------------------------------------------------------------------
// La cifra e la frase di ogni scheda del carosello. Stanno nell'HTML della home dalla prima
// pittura (scripts/build-leads.ts, D33): disegnate dal JavaScript dopo i cinque JSON, sul telefono
// arrivavano secondi dopo il titolo e spingevano giù il conto dello Stato.
export interface CardAnswer {
  readonly value: string;
  readonly sentence: string;
}

export function debtCardAnswer(t: Translate, formatters: MoneyFormatters, data: DebtSnapshot): CardAnswer | null {
  const last = data.stock.at(-1);
  if (!last) return null;
  return {
    value: billions(t, formatters, last.euro),
    sentence: t`a fine ${last.year}: il ${Math.round(last.gdpShare)}% di quello che l’Italia produce in un anno.`
  };
}

export function pensionsCardAnswer(t: Translate, formatters: MoneyFormatters, data: PensionsSnapshot): CardAnswer | null {
  const last = data.expenditure.at(-1);
  if (!last) return null;
  return { value: billions(t, formatters, last.total), sentence: t`di pensioni nel ${last.year}: vecchiaia, superstiti e invalidità messe insieme.` };
}

// Eurostat scrive i trimestri come "2026-Q1": nella frase diventa "T1 2026", la forma di /lavoro.
export function quarterName(t: Translate, quarter: string): string {
  const [year, part] = quarter.split("-Q");
  return year !== undefined && part !== undefined ? t`T${part} ${year}` : quarter;
}

export function labourCardAnswer(t: Translate, formatters: MoneyFormatters, data: ComeVaSnapshot): CardAnswer | null {
  const employed = data.labour.employed.at(-1);
  const quarter = data.labour.quarters.at(-1);
  if (employed === undefined || quarter === undefined) return null;
  // Eurostat pubblica le forze di lavoro in migliaia: senza il fattore mille la scheda direbbe
  // "23 mila occupati" invece di ventitré milioni.
  return {
    value: personRound(t, formatters, employed * 1000),
    sentence: t`di persone al lavoro nel ${quarterName(t, quarter)}, fra dipendenti e autonomi.`
  };
}

// Gli euro di una famiglia, non di un paese: "178.112 €".
export function euroAmount(t: Translate, formatters: MoneyFormatters, value: number): string {
  return t`${formatters.integer.format(Math.round(value))}\u00a0€`;
}

export function wealthCardAnswer(t: Translate, formatters: MoneyFormatters, data: WealthSnapshot): CardAnswer | null {
  const median = data.thresholds.at(-1)?.p50;
  if (median === undefined || !Number.isFinite(median)) return null;
  return {
    value: euroAmount(t, formatters, median),
    sentence: t`è la ricchezza netta della famiglia a metà classifica: metà delle famiglie ne ha meno.`
  };
}

// Quanti contribuenti stanno in una classe, sommando le cinque fasce d’età. Una cella che il MEF
// non pubblica vale zero in questa somma, che serve solo a ordinare le classi fra loro.
export function bandCounts(data: IncomeSnapshot): readonly number[] {
  return data.bands.map((_, index) => data.groups.reduce((sum, group) => sum + (group.counts[index] ?? 0), 0));
}

// La classe in cui cade il contribuente a metà classifica: si dice la classe, non una cifra
// inventata dentro la classe (lo stesso confine di /redditi).
function medianBandIndex(counts: readonly number[]): number | null {
  const total = counts.reduce((sum, count) => sum + count, 0);
  if (total <= 0) return null;
  let running = 0;
  for (const [index, count] of counts.entries()) {
    running += count;
    if (running >= total / 2) return index;
  }
  return null;
}

// Il nome della classe come cifra della scheda: "da 20.000 a 26.000 €". Le classi aperte si
// leggono come le scrive il MEF.
function bandFigure(t: Translate, formatters: MoneyFormatters, band: IncomeBand): string {
  const { lower, upper } = band;
  if (lower !== null && upper !== null) return t`da ${formatters.integer.format(lower)} a ${formatters.integer.format(upper)}\u00a0€`;
  if (lower !== null) return t`oltre ${formatters.integer.format(lower)}\u00a0€`;
  if (upper !== null) return t`meno di ${formatters.integer.format(upper)}\u00a0€`;
  return tidyLabel(band.label);
}

export function incomeCardAnswer(t: Translate, formatters: MoneyFormatters, data: IncomeSnapshot): CardAnswer | null {
  const median = medianBandIndex(bandCounts(data));
  const band = median === null ? undefined : data.bands[median];
  if (!band) return null;
  return {
    value: bandFigure(t, formatters, band),
    sentence: t`è la classe del contribuente a metà classifica nell’anno d’imposta ${data.taxYear}: metà dei ${personRound(t, formatters, data.total)} che dichiarano sta sotto.`
  };
}
