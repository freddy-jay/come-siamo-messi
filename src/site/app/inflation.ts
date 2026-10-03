// "Come pubblicato" contro "Rivalutato a oggi": il fattore ISTAT per anno e le funzioni
// che riscalano dati già caricati invece di richiederli. L'indice parte dal 2003, quindi
// per gli anni scoperti il fattore è null e chi disegna una serie più lunga deve dirlo.

import type { AppContext } from "../context.ts";
import { publishedEuroNote } from "../leads.ts";
import type { AccountAmounts, AccountDeepDetails, AccountDetailItem, AccountDetails, StateAccountRow } from "../types.ts";
import { t } from "./i18n.ts";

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
// più indietro (il debito pubblico parte dal 1995): per quegli anni un fattore non esiste, e il
// fallback a 1 di inflationFactor li lascia in euro come pubblicati. Le schede non tagliano la
// serie: tutti gli anni pubblicati restano, quelli che l'indice non copre sono tratteggiati e lo
// dicono (inflationCoverageNote), e le differenze si fanno solo fra anni con la stessa base
// (samePriceBasis). Questo è il primo anno coperto, per le frasi che lo devono nominare.
export function inflationCoverageStartYear(ctx: AppContext): number | null {
  return inflationIndexYears(ctx)[0] ?? null;
}

// Gli anni che l'indice ISTAT copre, in ordine: il primo e l'ultimo servono alle frasi che dicono
// perché un anno resta come pubblicato.
function inflationIndexYears(ctx: AppContext): readonly number[] {
  const index = ctx.state.inflationIndex;
  if (!index) return [];
  return Object.keys(index)
    .map(Number)
    .filter(year => Number.isFinite(year))
    .sort((a, b) => a - b);
}

// Due anni hanno la stessa base di prezzo quando sono tutti e due rivalutati o tutti e due
// nominali: solo fra due così una differenza ha senso. In "come pubblicato" lo sono sempre.
export function samePriceBasis(ctx: AppContext, yearA: number, yearB: number): boolean {
  return ctx.state.valueMode !== "real" || (realFactor(ctx, yearA) === null) === (realFactor(ctx, yearB) === null);
}

// La riga sopra il grafico quando la serie mescola le due basi: vuota se non le mescola.
export function inflationCoverageNote(ctx: AppContext, years: readonly number[]): string {
  if (ctx.state.valueMode !== "real" || !years.some(year => realFactor(ctx, year) === null)) return "";
  return t`Gli anni senza indice ISTAT dei prezzi restano in euro come pubblicati: il tratteggio li distingue, e la linea si interrompe dove cambia la base.`;
}

// In quali euro è la cifra di una scheda, detto accanto alla cifra: con l'interruttore acceso
// una risposta senza questa nota sarebbe un numero rivalutato spacciato per pubblicato.
export function euroValueModeNote(ctx: AppContext, year?: number): string {
  if (ctx.state.valueMode === "real" && year !== undefined && realFactor(ctx, year) === null)
    return t`euro come pubblicati: l’indice ISTAT dei prezzi non copre il ${year}`;
  return ctx.state.valueMode === "real" ? t`euro rivalutati a oggi (${ctx.state.inflationBaseYear}), corretti per l’inflazione` : publishedEuroNote(t);
}

// La stessa nota solo quando serve: con «Come pubblicato», che è la partenza, la dice una volta il
// commutatore della pagina (D36), e ripeterla sotto ogni cifra in euro era rumore. Con «Rivalutato
// a oggi» resta accanto alla cifra, perché lì il numero non è più quello della fonte.
export function revaluedValueNote(ctx: AppContext, year?: number): string {
  return ctx.state.valueMode === "real" ? euroValueModeNote(ctx, year) : "";
}

// La riga sotto una cifra in euro con la nota attaccata dopo « · » solo quando c'è.
export function withRevaluedNote(ctx: AppContext, text: string, year?: number): string {
  const note = revaluedValueNote(ctx, year);
  return note ? `${text} · ${note}` : text;
}

// Sotto la cifra rivalutata, la cifra come la fonte l'ha pubblicata: il lettore vede tutte e due.
// nominal è il valore dello snapshot, non quello già rivalutato (rivalutarlo due volte è l'errore
// da evitare); derived dice che la cifra è un calcolo del portale e non un dato pubblicato.
export function amountDisclosure(ctx: AppContext, year: number, nominal: number | null, formatValue: (value: number) => string, derived = false): string {
  if (nominal === null || !Number.isFinite(nominal)) return t`Valore come pubblicato non disponibile.`;
  // Nell'anno base la rivalutazione non cambia la cifra: riscriverla qui la stamperebbe per la terza
  // volta nella scheda (risposta, grafico, nota; D27 ne vuole al più due). Lo si dice a parole.
  if (ctx.state.valueMode === "real" && realFactor(ctx, year) === 1)
    return t`È anche la cifra come pubblicata: il ${year} è l’anno base della rivalutazione, che non la cambia.`;
  // Un anno che l'indice non copre resta come pubblicato, quindi la cifra sopra è già quella della
  // fonte: la nota dice il fatto e non la ripete (D27).
  if (ctx.state.valueMode === "real" && realFactor(ctx, year) === null) {
    const years = inflationIndexYears(ctx);
    const first = years[0];
    const last = years.at(-1);
    return first === undefined || last === undefined
      ? t`Il ${year} non si può rivalutare: la cifra resta come pubblicata.`
      : t`Il ${year} non si può rivalutare: l’indice ISTAT dei prezzi va dal ${first} al ${last}, quindi la cifra resta come pubblicata.`;
  }
  const published = derived ? t`Calcolo del portale, senza rivalutazione: ${formatValue(nominal)}.` : t`Come pubblicato: ${formatValue(nominal)}.`;
  if (ctx.state.valueMode !== "real") return published;
  return `${published} ${t`Rivalutazione del portale con l’indice ISTAT dei prezzi, in euro del ${ctx.state.inflationBaseYear}.`}`;
}

// La stessa nota appesa a un riquadro già scritto (la scheda fissa del bilancio su /pensioni),
// solo con l'interruttore acceso: senza rivalutazione la cifra è già quella pubblicata.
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
