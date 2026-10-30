// /viaggio-di-un-euro sul modello A2 (CLAUDE.md, «Il modello A2»): «Quanto resta nel carrello da 100 euro
// di costo del lavoro?» risposto con il waterfall del caso Eurostat dello stipendio medio, poi due domande
// che si seguono (consegna in docs/design/developer-handoff, «Il viaggio di un euro»): che cosa vuol dire
// «stipendio medio», e quanto resta in cinque panieri diversi. Frasi, cifre e larghezze delle barre escono
// da qui: le scrive nell'HTML scripts/build-leads.ts, le riscrive il browser all'arrivo dei dati
// (src/site/euro-journey-page.ts), e test/euro-journey.test.ts controlla che dicano quello che dice lo
// snapshot. Foglia senza DOM e senza colori: la usano anche lo script di sincronizzazione e i test.
//
// Sono di Eurostat gli importi del modello fiscale (costo del lavoro, lordo, contributi del lavoratore,
// imposta sul reddito, netto), il gettito di IVA e accise e i consumi delle famiglie; sono del Bollettino
// petrolifero della Commissione europea i prezzi della benzina con e senza tasse. Sono calcoli del portale,
// e la pagina lo dice dove li mostra: i contributi del datore (costo del lavoro meno lordo), la quota di IVA
// e accise sul netto speso, le quote su 100 euro e il loro arrotondamento, l'ordine dei panieri.
//
// È un caso modellato, non la busta paga osservata di una persona: un single senza figli con il salario
// medio (codice Eurostat P1_NCH_AW100), che spende tutto il netto in un paniere.
import { barWidths, roundedLimit, waterfallRows, widthStyle, type WaterfallRow } from "./answer-bars.ts";
import { assertNever, PortalError } from "./errors.ts";
import { percentArticle } from "./leads.ts";
import { MINUS, numberFormat, type NumberFormat } from "./text.ts";
import type {
  EuroJourneyCase,
  EuroJourneyCaseId,
  EuroJourneyConsumption,
  EuroJourneyEarnings,
  EuroJourneyFuelPrice,
  EuroJourneyRate,
  EuroJourneySnapshot,
  Translate
} from "./types.ts";

// Il caso della pagina: il single senza figli con lo stipendio medio. Gli altri due single (67% e 167%
// del salario medio) stanno solo nella tabella dei dettagli della seconda domanda; la famiglia con due
// figli resta nello snapshot ma non nella pagina, perché gli assegni per i figli non vengono dal costo del
// lavoro e sugli stessi 100 euro la sua risposta non si confronta con le altre.
export const PAGE_CASE: EuroJourneyCaseId = "average";
export const TABLE_CASE_IDS = ["low", "average", "high"] as const satisfies readonly EuroJourneyCaseId[];

// I cinque panieri: la spesa media e quattro scenari estremi del modello, tutto il netto in una cosa sola.
export const BASKET_IDS = ["average", "fuel", "food", "bar", "goods"] as const;
export type BasketId = (typeof BASKET_IDS)[number];

// Le quattro uscite del viaggio, nell'ordine in cui escono: la quinta destinazione, la merce, è il resto.
export const OUTFLOW_IDS = ["employer", "employee", "incomeTax", "consumption"] as const;
export type OutflowId = (typeof OUTFLOW_IDS)[number];

// Il viaggio di un anno per un profilo e un paniere, in euro l'anno. transfers è quello che il netto
// pubblicato ha in più rispetto a lordo meno contributi e imposta: gli assegni familiari più gli altri
// trasferimenti che Eurostat somma senza scomporli.
export interface Journey {
  readonly year: number;
  readonly flag: string;
  readonly labourCost: number;
  readonly employerContributions: number;
  readonly gross: number;
  readonly employeeContributions: number;
  readonly incomeTax: number;
  readonly familyAllowances: number;
  readonly otherTransfers: number;
  readonly transfers: number;
  readonly net: number;
  readonly consumptionShare: number;
  readonly consumptionTaxes: number;
  readonly goods: number;
}

export function findCase(snapshot: EuroJourneySnapshot, id: EuroJourneyCaseId): EuroJourneyCase {
  const found = snapshot.cases.find(item => item.id === id);
  if (found === undefined) throw new PortalError(`Profilo mancante nello snapshot: ${id}`);
  return found;
}

export function earningsFor(item: EuroJourneyCase, year: number): EuroJourneyEarnings {
  const found = item.years.find(row => row.year === year);
  if (found === undefined) throw new PortalError(`Anno ${year} mancante per il profilo ${item.id}`);
  return found;
}

function consumptionFor(snapshot: EuroJourneySnapshot, year: number): EuroJourneyConsumption {
  const found = snapshot.consumption.find(row => row.year === year);
  if (found === undefined) throw new PortalError(`Consumi mancanti per il ${year}`);
  return found;
}

// ---------------------------------------------------------------------------
// Aliquote nel tempo
// ---------------------------------------------------------------------------

function daysInYear(year: number): number {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 366 : 365;
}

// L'aliquota in vigore in un giorno (AAAA-MM-GG): l'ultima voce che parte entro quel giorno.
// Una voce senza data era già in vigore all'inizio della serie.
export function rateOn(list: readonly EuroJourneyRate[], date: string): number | null {
  let found: number | null = null;
  for (const entry of list) {
    if (entry.since === null || entry.since <= date) found = entry.rate;
  }
  return found;
}

const DAY_MS = 86_400_000;

// Mezzanotte UTC di una data AAAA-MM-GG, in millisecondi.
function dayStart(date: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (match === null) throw new PortalError(`Data non valida nelle aliquote: ${date}`);
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

// La quota di imposta dentro un prezzo con aliquota r: r / (100 + r). Per un anno in cui l'aliquota è
// cambiata (il 2011 e il 2013 per l'IVA ordinaria) è la media pesata sui giorni: un'approssimazione del
// portale, perché i consumi non sono uguali in ogni giorno dell'anno. L'aliquota cambia solo nei giorni in
// cui parte una voce, quindi si pesa ogni tratto fra due di quei giorni per la sua durata.
export function taxShareInYear(list: readonly EuroJourneyRate[], year: number): number {
  const start = Date.UTC(year, 0, 1);
  const end = Date.UTC(year + 1, 0, 1);
  const changes = list
    .flatMap(entry => (entry.since === null ? [] : [dayStart(entry.since)]))
    .filter(time => time > start && time < end)
    .sort((left, right) => left - right);
  let share = 0;
  let from = start;
  for (const to of [...changes, end]) {
    if (to > from) {
      const date = new Date(from).toISOString().slice(0, 10);
      const rate = rateOn(list, date);
      if (rate === null) throw new PortalError(`Aliquota mancante il ${date}`);
      share += ((to - from) / DAY_MS) * (rate / (100 + rate));
    }
    from = to;
  }
  return share / daysInYear(year);
}

// L'aliquota media dell'anno, pesata sui giorni: serve a scomporre l'IVA del carburante.
export function averageRateInYear(list: readonly EuroJourneyRate[], year: number): number {
  const share = taxShareInYear(list, year);
  return (share / (1 - share)) * 100;
}

// ---------------------------------------------------------------------------
// IVA e accise dentro un euro speso
// ---------------------------------------------------------------------------

// La quota di IVA e accise su 100 euro spesi, per paniere e anno; null dove la fonte non c'è (la benzina
// prima del 2005, o un anno che il Bollettino non ha ancora chiuso). Per la spesa media è gettito diviso
// consumi delle famiglie.
export function basketTaxShare(snapshot: EuroJourneySnapshot, basket: BasketId, year: number): number | null {
  switch (basket) {
    case "average": {
      const row = consumptionFor(snapshot, year);
      return (row.vat + row.excise) / row.householdSpending;
    }
    case "fuel": {
      const row = snapshot.fuel.years.find(item => item.year === year);
      return row === undefined ? null : (row.petrol.withTaxes - row.petrol.withoutTaxes) / row.petrol.withTaxes;
    }
    case "food":
      return taxShareInYear(snapshot.rates.vatSuperReduced, year);
    case "bar":
      return taxShareInYear(snapshot.rates.vatReduced, year);
    case "goods":
      return taxShareInYear(snapshot.rates.vatStandard, year);
    default:
      return assertNever(basket, "basketTaxShare");
  }
}

// ---------------------------------------------------------------------------
// Il viaggio
// ---------------------------------------------------------------------------

export function journeyFor(row: EuroJourneyEarnings, consumptionShare: number): Journey {
  const employerContributions = row.labourCost - row.gross;
  const transfers = row.net - (row.gross - row.employeeContributions - row.incomeTax);
  const consumptionTaxes = row.net * consumptionShare;
  return {
    year: row.year,
    flag: row.flag,
    labourCost: row.labourCost,
    employerContributions,
    gross: row.gross,
    employeeContributions: row.employeeContributions,
    incomeTax: row.incomeTax,
    familyAllowances: row.familyAllowances,
    // Sotto il centesimo la differenza è arrotondamento della fonte, non un trasferimento.
    otherTransfers: Math.abs(transfers - row.familyAllowances) < 0.01 ? 0 : transfers - row.familyAllowances,
    transfers,
    net: row.net,
    consumptionShare,
    consumptionTaxes,
    goods: row.net - consumptionTaxes
  };
}

export function journey(snapshot: EuroJourneySnapshot, caseId: EuroJourneyCaseId, basket: BasketId, year: number): Journey | null {
  const share = basketTaxShare(snapshot, basket, year);
  if (share === null) return null;
  return journeyFor(earningsFor(findCase(snapshot, caseId), year), share);
}

// Le quattro uscite in euro l'anno, nell'ordine del viaggio.
export function outflowAmounts(value: Journey): Readonly<Record<OutflowId, number>> {
  return {
    employer: value.employerContributions,
    employee: value.employeeContributions,
    incomeTax: value.incomeTax,
    consumption: value.consumptionTaxes
  };
}

// Il waterfall su 100 euro di costo del lavoro (data-plan, «Viaggio dei 100 euro»): ogni uscita si
// calcola dagli importi non arrotondati e si arrotonda a euro interi per conto suo; il carrello è il
// residuo, 100 meno le quattro uscite arrotondate, così ogni passaggio è il precedente meno l'uscita
// stampata e la somma torna a 100. Il residuo comprende i trasferimenti che il netto pubblicato porta
// (pochi decimi per un single) e l'arrotondamento: i valori non arrotondati stanno nella tabella dei
// dettagli, accanto.
export interface RoundedJourney {
  readonly outflows: Readonly<Record<OutflowId, number>>;
  readonly residual: number;
  readonly rows: readonly WaterfallRow[];
}

export function roundedJourney(value: Journey): RoundedJourney {
  const amounts = outflowAmounts(value);
  const per100 = (amount: number): number => Math.round((amount / value.labourCost) * 100);
  const outflows = {
    employer: per100(amounts.employer),
    employee: per100(amounts.employee),
    incomeTax: per100(amounts.incomeTax),
    consumption: per100(amounts.consumption)
  };
  const rows = waterfallRows(
    100,
    OUTFLOW_IDS.map(id => outflows[id])
  );
  return { outflows, residual: rows.at(-1)?.after ?? 0, rows };
}

// I cinque panieri di un profilo in un anno, su 100 euro di costo del lavoro: la stessa busta paga spesa
// tutta in un tipo di cose. withheld è la parte che non arriva nel netto (contributi e imposta al netto
// dei trasferimenti, 100 meno il netto): è la stessa in ogni paniere, e cambia solo quanto del netto si
// prendono IVA e accise. Un paniere senza il dato dell'anno (la benzina prima del 2005) sta fra i
// mancanti, non a zero. I panieri vanno dal valore dei beni più alto al più basso.
export interface BasketCart {
  readonly basket: BasketId;
  readonly taxShare: number;
  readonly goods: number;
  readonly consumptionTaxes: number;
}

export interface BasketComparison {
  readonly year: number;
  readonly withheld: number;
  readonly carts: readonly BasketCart[];
  readonly missing: readonly BasketId[];
}

export function basketComparison(snapshot: EuroJourneySnapshot, caseId: EuroJourneyCaseId, year: number): BasketComparison {
  const row = earningsFor(findCase(snapshot, caseId), year);
  const per100 = (value: number): number => (value / row.labourCost) * 100;
  const carts: BasketCart[] = [];
  const missing: BasketId[] = [];
  for (const basket of BASKET_IDS) {
    const share = basketTaxShare(snapshot, basket, year);
    if (share === null) {
      missing.push(basket);
      continue;
    }
    const value = journeyFor(row, share);
    carts.push({ basket, taxShare: share, goods: per100(value.goods), consumptionTaxes: per100(value.consumptionTaxes) });
  }
  return { year, withheld: 100 - per100(row.net), carts: carts.sort((left, right) => right.goods - left.goods), missing };
}

// ---------------------------------------------------------------------------
// Un litro di benzina
// ---------------------------------------------------------------------------

// Il prezzo con le tasse è (prodotto + accisa) × (1 + IVA): l'accisa si ricava per differenza, e
// comprende quindi ogni altra imposta indiretta sul prodotto. L'IVA si paga anche sull'accisa.
export interface LitreBreakdown {
  readonly price: number;
  readonly product: number;
  readonly excise: number;
  readonly vatOnProduct: number;
  readonly vatOnExcise: number;
  readonly taxes: number;
  readonly taxShare: number;
  readonly vatRate: number;
}

export function litreBreakdown(price: EuroJourneyFuelPrice, vatRate: number): LitreBreakdown {
  const factor = 1 + vatRate / 100;
  const excise = price.withTaxes / factor - price.withoutTaxes;
  const vatOnProduct = price.withoutTaxes * (vatRate / 100);
  const vatOnExcise = excise * (vatRate / 100);
  const taxes = price.withTaxes - price.withoutTaxes;
  return { price: price.withTaxes, product: price.withoutTaxes, excise, vatOnProduct, vatOnExcise, taxes, taxShare: taxes / price.withTaxes, vatRate };
}

// Il litro di un anno del Bollettino, con l'IVA ordinaria media di quell'anno; null se l'anno manca.
export function litreIn(snapshot: EuroJourneySnapshot, year: number): LitreBreakdown | null {
  const row = snapshot.fuel.years.find(item => item.year === year);
  return row === undefined ? null : litreBreakdown(row.petrol, averageRateInYear(snapshot.rates.vatStandard, year));
}

// ---------------------------------------------------------------------------
// Le frasi e le cifre della pagina
// ---------------------------------------------------------------------------

interface Words {
  readonly integer: NumberFormat;
  readonly tenths: NumberFormat;
  readonly cents: NumberFormat;
  // «45 €», «−24 €»: una cifra intera con l'unità, il meno vero.
  readonly figure: (value: number) => string;
  // «44,6 €».
  readonly tenthsFigure: (value: number) => string;
  // «52.905,96 €».
  readonly centsFigure: (value: number) => string;
  // «59,5%».
  readonly percent: (share: number) => string;
}

function words(t: Translate, locale: string): Words {
  const integer = numberFormat(locale, { maximumFractionDigits: 0 });
  const tenths = numberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const cents = numberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const minus = (value: number): string => (value < 0 ? MINUS : "");
  return {
    integer,
    tenths,
    cents,
    figure: value => t`${minus(value)}${integer.format(Math.abs(value))}\u00a0€`,
    tenthsFigure: value => t`${minus(value)}${tenths.format(Math.abs(value))}\u00a0€`,
    centsFigure: value => t`${minus(value)}${cents.format(Math.abs(value))}\u00a0€`,
    percent: share => `${tenths.format(share * 100)}%`
  };
}

// Il nome di un paniere sulla riga del grafico e nella tabella.
export function basketName(t: Translate, id: BasketId): string {
  switch (id) {
    case "average":
      return t`Spesa media`;
    case "fuel":
      return t`Solo benzina`;
    case "food":
      return t`Pane e latte`;
    case "bar":
      return t`Bar e ristorante`;
    case "goods":
      return t`Vestiti e telefono`;
    default:
      return assertNever(id, "basketName");
  }
}

// Lo stesso paniere dentro una frase: «con pane e latte».
function basketPhrase(t: Translate, id: BasketId): string {
  switch (id) {
    case "average":
      return t`con la spesa media`;
    case "fuel":
      return t`con la sola benzina`;
    case "food":
      return t`con pane e latte`;
    case "bar":
      return t`al bar e al ristorante`;
    case "goods":
      return t`con vestiti e telefono`;
    default:
      return assertNever(id, "basketPhrase");
  }
}

// Il nome di un caso Eurostat nella tabella dei dettagli.
export function caseName(t: Translate, id: EuroJourneyCaseId): string {
  switch (id) {
    case "low":
      return t`Stipendio basso, 67% del medio`;
    case "average":
      return t`Stipendio medio`;
    case "high":
      return t`Stipendio alto, 167% del medio`;
    case "family":
      return t`Coppia con due figli, un solo stipendio medio`;
    default:
      return assertNever(id, "caseName");
  }
}

// Le righe del waterfall nell'ordine della pagina: il costo del lavoro, le quattro uscite, il carrello.
export const WATERFALL_KEYS = ["labour", ...OUTFLOW_IDS, "goods"] as const;
export type WaterfallKey = (typeof WATERFALL_KEYS)[number];

// Il numero di righe del grafico dei panieri, una per paniere.
export const BASKET_ROWS = BASKET_IDS.length;

// Le cifre della pagina: il caso dello stipendio medio nell'ultimo anno pubblicato, con la spesa media
// per il carrello della prima domanda. null se lo snapshot non basta.
interface PageFigures {
  readonly year: number;
  readonly code: string;
  readonly earnings: EuroJourneyEarnings;
  readonly value: Journey;
  readonly rounded: RoundedJourney;
  readonly baskets: BasketComparison;
}

function pageFigures(data: EuroJourneySnapshot): PageFigures | null {
  const year = data.coverage.latestYear;
  const item = data.cases.find(entry => entry.id === PAGE_CASE);
  const earnings = item?.years.find(row => row.year === year);
  if (item === undefined || earnings === undefined || !data.consumption.some(row => row.year === year)) return null;
  const value = journeyFor(earnings, averageShare(basketTaxShare(data, "average", year)));
  return { year, code: item.code, earnings, value, rounded: roundedJourney(value), baskets: basketComparison(data, PAGE_CASE, year) };
}

// La spesa media ha sempre il dato quando c'è l'anno dei consumi: il null è dei soli panieri del Bollettino.
function averageShare(value: number | null): number {
  if (value === null) throw new PortalError("Quota di IVA e accise della spesa media mancante");
  return value;
}

// La prima domanda: la frase d'apertura, la risposta e il waterfall.
function journeyStepTexts(t: Translate, w: Words, f: PageFigures): Record<string, string> {
  const [, employer, employee, incomeTax, consumption] = f.rounded.rows;
  const left = (row: WaterfallRow | undefined): number => row?.after ?? 0;
  const goods = f.rounded.residual;
  return {
    "journey-lead": t`Nel ${f.year}, nel caso Eurostat di una persona single senza figli con lo stipendio medio, di ogni 100 euro di costo del lavoro restano circa ${goods}\u00a0euro di beni e servizi nel carrello, dopo contributi, imposta sul reddito, IVA e accise.`,
    "journey-cart-label": t`Beni e servizi nel carrello per 100 euro di costo del lavoro, stipendio medio, ${f.year}`,
    "journey-cart-value": t`Circa ${w.figure(goods)}`,
    "journey-cart-note": t`Da 100 euro si passa a ${left(employer)} dopo i contributi del datore, a ${left(employee)} dopo i contributi del lavoratore, a ${left(incomeTax)} dopo l’imposta sul reddito e a ${left(consumption)} dopo IVA e accise.`,
    "journey-steps-title": t`Da 100 euro di costo del lavoro ai beni nel carrello, stipendio medio, ${f.year}, euro arrotondati dal portale`,
    "journey-step-labour": w.figure(100),
    "journey-step-employer": w.figure(-f.rounded.outflows.employer),
    "journey-step-employee": w.figure(-f.rounded.outflows.employee),
    "journey-step-incomeTax": w.figure(-f.rounded.outflows.incomeTax),
    "journey-step-consumption": w.figure(-f.rounded.outflows.consumption),
    "journey-step-goods": w.figure(goods),
    "journey-left-employer": t`Restano ${w.figure(left(employer))}, lo stipendio lordo`,
    "journey-left-employee": t`Restano ${w.figure(left(employee))}`,
    "journey-left-incomeTax": t`Restano ${w.figure(left(incomeTax))}, lo stipendio netto`,
    "journey-left-consumption": t`Restano ${w.figure(left(consumption))}`
  };
}

// La seconda domanda: il caso Eurostat in importi annui.
function payTexts(t: Translate, w: Words, f: PageFigures): Record<string, string> {
  return {
    "journey-pay-label": t`Salario lordo annuo del caso «stipendio medio», ${f.year}`,
    "journey-pay-value": w.figure(f.earnings.gross),
    "journey-pay-note": t`Il costo per il datore di lavoro è ${w.centsFigure(f.earnings.labourCost)} l’anno: il salario lordo più i contributi a suo carico. Sono importi annui, non mensili.`,
    "journey-pay-gross": w.figure(f.earnings.gross),
    "journey-pay-cost": w.centsFigure(f.earnings.labourCost),
    "journey-pay-caption": t`Caso Eurostat, ${f.year}: una persona single senza figli con il 100% del salario medio, nel modello fiscale con cui la Commissione europea confronta i paesi. Il portale riporta questi importi a 100 euro per mostrare le quote.`
  };
}

// La terza domanda: i cinque panieri, dal valore dei beni più alto al più basso; un paniere senza dato in
// omesso dal grafico e spiegato nella nota.
function basketTexts(t: Translate, w: Words, f: PageFigures): Record<string, string> | null {
  const { carts, missing } = f.baskets;
  const fullest = carts[0];
  const emptiest = carts.at(-1);
  if (fullest === undefined || emptiest === undefined) return null;
  const average = carts.find(cart => cart.basket === "average");
  const averageSentence =
    average === undefined
      ? ""
      : ` ${t`Con la spesa media ${w.tenthsFigure(average.goods)}: è il carrello della prima domanda senza l’arrotondamento a euro interi.`}`;
  const missingSentence = missing.length === 0 ? "" : ` ${t`Dato non disponibile per il ${f.year}: ${missing.map(id => basketName(t, id)).join(", ")}.`}`;
  const texts: Record<string, string> = {
    "journey-baskets-label": t`Beni e servizi per 100 euro di costo del lavoro, stipendio medio, ${f.year}, cinque panieri`,
    "journey-baskets-value": t`Da ${w.tenths.format(emptiest.goods)} a ${w.tenthsFigure(fullest.goods)}`,
    "journey-baskets-note": t`Il valore più alto ${basketPhrase(t, fullest.basket)}, il più basso ${basketPhrase(t, emptiest.basket)}.${averageSentence}${missingSentence}`,
    "journey-baskets-title": t`Beni e servizi rimasti per 100 euro di costo del lavoro, stipendio medio, ${f.year}, dal valore più alto al più basso`,
    "journey-baskets-scale-high": w.figure(roundedLimit(carts.map(cart => cart.goods)))
  };
  const rows = [...carts.map(cart => ({ basket: cart.basket, value: w.tenthsFigure(cart.goods) })), ...missing.map(basket => ({ basket, value: "" }))];
  rows.forEach((row, index) => {
    texts[`journey-basket-${index + 1}-name`] = basketName(t, row.basket);
    texts[`journey-basket-${index + 1}-value`] = row.value;
  });
  return texts;
}

// Tutte le frasi e le cifre della pagina, per nome di data-lead. null se lo snapshot non basta.
export function journeyTexts(t: Translate, locale: string, data: EuroJourneySnapshot): Readonly<Record<string, string>> | null {
  const f = pageFigures(data);
  if (f === null) return null;
  const w = words(t, locale);
  const baskets = basketTexts(t, w, f);
  if (baskets === null) return null;
  return { ...journeyStepTexts(t, w, f), ...payTexts(t, w, f), ...baskets };
}

// Le larghezze delle barre, per nome di data-lead-width: il waterfall su 0–100, dove ogni uscita ha il
// vuoto a sinistra (journey-gap-…) e la sua barra; i panieri sulla scala arrotondata che contiene il più
// alto, nello stesso ordine delle righe.
export function journeyClasses(data: EuroJourneySnapshot): Readonly<Record<string, string>> | null {
  const f = pageFigures(data);
  if (f === null) return null;
  return Object.fromEntries(
    Array.from({ length: BASKET_ROWS }, (_, index) => [
      `journey-basket-${index + 1}-row`,
      `bar-row bar-row-static${index >= f.baskets.carts.length ? " is-missing-row" : ""}`
    ])
  );
}

export function journeyWidths(data: EuroJourneySnapshot): Readonly<Record<string, string>> | null {
  const f = pageFigures(data);
  if (f === null) return null;
  const widths: Record<string, string> = {};
  f.rounded.rows.forEach((row, index) => {
    const key = WATERFALL_KEYS[index];
    if (key === undefined) return;
    widths[`journey-bar-${key}`] = widthStyle(row.width);
    if (row.kind === "step") widths[`journey-gap-${key}`] = widthStyle(row.offset);
  });
  const values = f.baskets.carts.map(cart => cart.goods);
  const scaled = barWidths(values, roundedLimit(values));
  for (let index = 0; index < BASKET_ROWS; index += 1) widths[`journey-basket-${index + 1}`] = widthStyle(scaled[index] ?? 0);
  return widths;
}

// --- Le tabelle dei dettagli -------------------------------------------------------------------------

export interface JourneyTable {
  readonly caption: string;
  readonly head: readonly string[];
  readonly rows: readonly (readonly string[])[];
}

export interface JourneyTables {
  readonly steps: JourneyTable;
  readonly cases: JourneyTable;
  readonly baskets: JourneyTable;
}

// Il viaggio passaggio per passaggio: gli importi annui (Eurostat, tranne IVA e accise, stima del
// portale), le quote su 100 non arrotondate e le cifre del grafico, con il carrello come residuo.
function stepsTable(t: Translate, w: Words, f: PageFigures): JourneyTable {
  const { value, rounded } = f;
  const share = (amount: number): string => w.tenths.format((amount / value.labourCost) * 100);
  const signedShare = (amount: number): string => `${amount < 0 ? MINUS : "+"}${share(Math.abs(amount))}`;
  const drawn = (amount: number): string => `${amount < 0 ? MINUS : ""}${w.integer.format(Math.abs(amount))}`;
  const rows: string[][] = [
    [t`Costo del lavoro`, w.figure(value.labourCost), share(value.labourCost), drawn(100)],
    [t`Contributi del datore`, w.figure(-value.employerContributions), signedShare(-value.employerContributions), drawn(-rounded.outflows.employer)],
    [t`Salario lordo`, w.figure(value.gross), share(value.gross), drawn(100 - rounded.outflows.employer)],
    [t`Contributi del lavoratore`, w.figure(-value.employeeContributions), signedShare(-value.employeeContributions), drawn(-rounded.outflows.employee)],
    [t`Imposta sul reddito`, w.figure(-value.incomeTax), signedShare(-value.incomeTax), drawn(-rounded.outflows.incomeTax)]
  ];
  if (Math.abs(value.transfers) >= 0.01)
    rows.push([
      t`Trasferimenti compresi nel netto`,
      `${value.transfers > 0 ? "+" : ""}${w.figure(value.transfers)}`,
      signedShare(value.transfers),
      t`nel residuo`
    ]);
  rows.push(
    [t`Salario netto`, w.figure(value.net), share(value.net), drawn(100 - rounded.outflows.employer - rounded.outflows.employee - rounded.outflows.incomeTax)],
    [
      t`IVA e accise nel carrello, stima del portale`,
      w.figure(-value.consumptionTaxes),
      signedShare(-value.consumptionTaxes),
      drawn(-rounded.outflows.consumption)
    ],
    [t`Beni e servizi nel carrello`, w.figure(value.goods), share(value.goods), t`${drawn(rounded.residual)}, il residuo`]
  );
  return {
    caption: t`Il viaggio dello stipendio medio, ${f.year}: euro l’anno, quote su 100 euro di costo del lavoro con un decimale e cifre del grafico`,
    head: [t`Passaggio`, t`Euro l’anno`, t`Su 100`, t`Nel grafico`],
    rows
  };
}

// I tre single del modello Eurostat nello stesso anno, con la spesa media: la tabella che dice dove sta lo
// stipendio medio fra gli altri casi pubblicati.
function casesTable(t: Translate, w: Words, data: EuroJourneySnapshot, year: number): JourneyTable {
  const rows = TABLE_CASE_IDS.flatMap(id => {
    const item = findCase(data, id);
    const value = journey(data, id, "average", year);
    if (value === null) return [];
    return [
      [
        `${caseName(t, id)} (${item.code})`,
        w.figure(value.gross),
        w.figure(value.labourCost),
        w.figure(value.net),
        w.tenths.format((value.goods / value.labourCost) * 100)
      ]
    ];
  });
  return {
    caption: t`I tre single del modello Eurostat, ${year}: importi annui e beni e servizi per 100 euro di costo del lavoro con la spesa media`,
    head: [t`Caso`, t`Salario lordo`, t`Costo del lavoro`, t`Salario netto`, t`Beni su 100`],
    rows
  };
}

// I panieri nell'ordine del grafico, con la quota di IVA e accise nel prezzo che li distingue.
function basketsTable(t: Translate, w: Words, f: PageFigures): JourneyTable {
  const rows = f.baskets.carts.map(cart => [
    basketName(t, cart.basket),
    w.percent(cart.taxShare),
    w.tenths.format(cart.consumptionTaxes),
    w.tenths.format(cart.goods)
  ]);
  for (const basket of f.baskets.missing) rows.push([basketName(t, basket), t`n.d.`, t`n.d.`, t`n.d.`]);
  return {
    caption: t`I cinque panieri, stipendio medio, ${f.year}: IVA e accise nel prezzo e quote su 100 euro di costo del lavoro`,
    head: [t`Paniere`, t`IVA e accise nel prezzo`, t`IVA e accise su 100`, t`Beni su 100`],
    rows
  };
}

export function journeyTables(t: Translate, locale: string, data: EuroJourneySnapshot): JourneyTables | null {
  const f = pageFigures(data);
  if (f === null) return null;
  const w = words(t, locale);
  return { steps: stepsTable(t, w, f), cases: casesTable(t, w, data, f.year), baskets: basketsTable(t, w, f) };
}

// La frase del litro nei dettagli della terza domanda: perché la sola benzina lascia così poco. null se il
// Bollettino non ha l'anno della pagina.
export function litreSentence(t: Translate, locale: string, data: EuroJourneySnapshot): string | null {
  const year = data.coverage.latestYear;
  const litre = litreIn(data, year);
  if (litre === null) return null;
  const w = words(t, locale);
  return t`Un litro di benzina nel ${year} costava in media ${w.centsFigure(litre.price)}, senza tasse ${w.centsFigure(litre.product)}: accisa e IVA erano ${w.centsFigure(litre.taxes)}, ${percentArticle(locale.slice(0, 2), litre.taxShare * 100)}${w.percent(litre.taxShare)} del prezzo, e ${w.centsFigure(litre.vatOnExcise)} erano IVA pagata sull’accisa. Medie annue dei prezzi settimanali del Bollettino petrolifero; la divisione fra accisa e IVA è del portale.`;
}
