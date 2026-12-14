// /viaggio-di-un-euro su «Il dato parla da sé» (CLAUDE.md): «Quanto resta nel carrello da 100 euro di costo
// del lavoro?» risposto con il viaggio dei 100 euro, quattro binari larghi 100 euro (costo del lavoro,
// lordo, netto, carrello) in cui ogni uscita resta nello stesso punto, nel caso Eurostat dello stipendio
// medio; poi tre domande che si seguono: dove vanno gli altri euro (quattro pile, contributi e imposte), che cosa cambia con uno stipendio più basso o più alto (i tre single del modello) e che cosa
// cambia se si compra una cosa sola (cinque panieri). Frasi, cifre, larghezze, altezze e classi escono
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
import { waterfallRows, type WaterfallRow } from "./answer-bars.ts";
import { pileHeight } from "./coin-piles.ts";
import { assertNever, PortalError } from "./errors.ts";
import { percentArticle } from "./leads.ts";
import { MINUS, numberFormat, type NumberFormat } from "./text.ts";
import { scaleBarWidth } from "./scale-bars.ts";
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
// del salario medio) stanno nella terza domanda; la famiglia con due figli resta nello snapshot ma non
// nella pagina, perché gli assegni per i figli non vengono dal costo del lavoro e sugli stessi 100 euro la
// sua risposta non si confronta con le altre.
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

// Il nome di un paniere sopra la sua barra e nella tabella: quello che si compra.
export function basketName(t: Translate, id: BasketId): string {
  switch (id) {
    case "average":
      return t`In media, su tutti gli acquisti`;
    case "fuel":
      return t`Benzina`;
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

// Le barre dei panieri, una per paniere, e quelle dei tre stipendi.
export const BASKET_ROWS = BASKET_IDS.length;
export const CASE_ROWS = TABLE_CASE_IDS.length;

// Uno dei tre single del modello Eurostat con la spesa media: il lordo annuo pubblicato, e su 100 euro di
// costo del lavoro i beni nel carrello e l'imposta sul reddito, arrotondati come nella prima e nella
// seconda domanda (roundedJourney: le uscite all'euro, il carrello come residuo), così lo stipendio medio
// ha la stessa cifra dell'apertura.
interface CaseCart {
  readonly id: (typeof TABLE_CASE_IDS)[number];
  readonly gross: number;
  readonly goods: number;
  readonly incomeTax: number;
  // Gli euro l'anno che restano nel carrello, non arrotondati: con lo stipendio alto sono di più anche se
  // su 100 sono di meno.
  readonly goodsPerYear: number;
}

// Le cifre della pagina: il caso dello stipendio medio nell'ultimo anno pubblicato, con la spesa media
// per il carrello della prima domanda. null se lo snapshot non basta.
interface PageFigures {
  readonly year: number;
  readonly code: string;
  readonly earnings: EuroJourneyEarnings;
  readonly value: Journey;
  readonly rounded: RoundedJourney;
  readonly cases: readonly CaseCart[];
  readonly baskets: BasketComparison;
}

function pageFigures(data: EuroJourneySnapshot): PageFigures | null {
  const year = data.coverage.latestYear;
  const item = data.cases.find(entry => entry.id === PAGE_CASE);
  const earnings = item?.years.find(row => row.year === year);
  if (item === undefined || earnings === undefined || !data.consumption.some(row => row.year === year)) return null;
  const share = averageShare(basketTaxShare(data, "average", year));
  const value = journeyFor(earnings, share);
  const cases = TABLE_CASE_IDS.flatMap(id => {
    const row = data.cases.find(entry => entry.id === id)?.years.find(entry => entry.year === year);
    if (row === undefined) return [];
    const one = journeyFor(row, share);
    const rounded = roundedJourney(one);
    return [{ id, gross: one.gross, goods: rounded.residual, incomeTax: rounded.outflows.incomeTax, goodsPerYear: one.goods }];
  });
  return { year, code: item.code, earnings, value, rounded: roundedJourney(value), cases, baskets: basketComparison(data, PAGE_CASE, year) };
}

// La spesa media ha sempre il dato quando c'è l'anno dei consumi: il null è dei soli panieri del Bollettino.
function averageShare(value: number | null): number {
  if (value === null) throw new PortalError("Quota di IVA e accise della spesa media mancante");
  return value;
}

// Le quattro tappe del viaggio della prima domanda, ognuna su un binario largo 100 euro: il costo del
// lavoro, lo stipendio lordo, lo stipendio netto e il carrello. Ogni tappa porta le uscite già tolte fino
// a lì: un pezzo resta nello stesso punto del binario in ogni tappa, così i 100 euro di partenza non si
// perdono mai di vista e si vede dove va ogni euro.
export const JOURNEY_STAGES = 4;
const STAGE_OUTFLOWS: readonly (readonly OutflowId[])[] = [[], ["employer"], ["employer", "employee", "incomeTax"], OUTFLOW_IDS];

// Quanto resta in ogni tappa, sulle uscite stampate: 100, 100 − azienda, … , il carrello.
function stageValues(rounded: RoundedJourney): readonly number[] {
  return STAGE_OUTFLOWS.map(ids => 100 - ids.reduce((sum, id) => sum + rounded.outflows[id], 0));
}

// La prima domanda: la frase d'apertura e le cifre delle quattro tappe e delle uscite fra una tappa e
// l'altra. Il carrello è il residuo delle uscite arrotondate (roundedJourney): per questo «circa».
function journeyStepTexts(t: Translate, w: Words, f: PageFigures): Record<string, string> {
  const goods = f.rounded.residual;
  const net = stageValues(f.rounded)[2] ?? 0;
  const texts: Record<string, string> = {
    // La frase d'apertura mette accanto le due cifre che il lettore confonde: gli euro che arrivano in
    // busta paga e i beni che restano nel carrello, tolte le tasse dentro i prezzi.
    "journey-lead": t`Nel ${f.year}, di 100 euro spesi da un’azienda per un dipendente con lo stipendio medio, ${net} arrivano in busta paga e circa ${goods} restano nel carrello in beni e servizi.`,
    ...pickTexts(t, w, f),
    "journey-cart-exact": t`Senza arrotondare le uscite, i beni nel carrello sono ${w.tenthsFigure((f.value.goods / f.value.labourCost) * 100)} su 100.`
  };
  stageValues(f.rounded).forEach((value, index) => {
    texts[`journey-stage-${index + 1}-value`] = w.figure(value);
  });
  for (const id of OUTFLOW_IDS) texts[`journey-step-${id}`] = w.figure(-f.rounded.outflows[id]);
  // La stessa cifra sotto il suo pezzo del binario, senza l'unità: il pezzo di 7 euro è largo poco più di
  // venti pixel sul telefono, e l'unità è già nella riga sopra il binario.
  for (const id of OUTFLOW_IDS)
    texts[`journey-tick-${id}`] = `${f.rounded.outflows[id] < 0 ? "+" : MINUS}${w.integer.format(Math.abs(f.rounded.outflows[id]))}`;
  return texts;
}

// I quattro bottoni della prima domanda (Azienda, Lordo, Netto, Acquisti) scelgono una tappa del viaggio
// e mostrano una frase sola che la spiega, con le cifre stampate sul disegno. Netto è la scelta di
// partenza: è la risposta alla domanda della scheda. Sotto il disegno, il caso del modello: chi è, come
// spende, gli arrotondamenti e i piccoli trasferimenti che il netto pubblicato porta.
export const JOURNEY_PICKS = ["company", "gross", "net", "shopping"] as const;
export type JourneyPick = (typeof JOURNEY_PICKS)[number];
export const DEFAULT_PICK: JourneyPick = "net";

function pickTexts(t: Translate, w: Words, f: PageFigures): Record<string, string> {
  const [cost, gross, net, goods] = stageValues(f.rounded).map(value => w.figure(value));
  const out = (id: OutflowId): string => w.figure(f.rounded.outflows[id]);
  const transfers = (f.value.transfers / f.value.labourCost) * 100;
  const picks: Record<JourneyPick, string> = {
    company: t`${cost ?? ""} è quello che spende l’azienda: lo stipendio lordo più ${out("employer")} di contributi che versa lei.`,
    gross: t`${gross ?? ""} è lo stipendio lordo, quello del contratto: i ${out("employer")} di contributi dell’azienda non ne fanno parte.`,
    net: t`${net ?? ""} arrivano in busta paga: dal lordo escono ${out("employee")} di contributi del dipendente e ${out("incomeTax")} di imposta sul reddito.`,
    shopping: t`Spendendo tutti i ${net ?? ""} netti, ${out("consumption")} sono IVA e accise dentro i prezzi: restano beni e servizi per circa ${goods ?? ""}.`
  };
  return {
    ...Object.fromEntries(JOURNEY_PICKS.map(id => [`journey-pick-${id}`, picks[id]])),
    // La frase che il lettore vede: quella della scelta di partenza, riscritta dal browser a ogni scelta.
    "journey-pick-note": picks[DEFAULT_PICK],
    "journey-case-note":
      Math.round(transfers * 10) <= 0
        ? t`Caso modello Eurostat, ${f.year}: una persona single senza figli con lo stipendio medio, che spende tutto il netto nel paniere medio. Cifre arrotondate all’euro.`
        : t`Caso modello Eurostat, ${f.year}: una persona single senza figli con lo stipendio medio, che spende tutto il netto nel paniere medio. Cifre arrotondate all’euro; il netto comprende ${w.tenthsFigure(transfers)} di piccoli trasferimenti.`
  };
}

// Il nome di un'uscita nella risposta.
function outflowName(t: Translate, id: OutflowId): string {
  switch (id) {
    case "employer":
      return t`Contributi versati dall’azienda`;
    case "employee":
      return t`Contributi versati dal dipendente`;
    case "incomeTax":
      return t`Imposta sul reddito del dipendente`;
    case "consumption":
      return t`Tasse dentro i prezzi, come l’IVA`;
    default:
      return assertNever(id, "outflowName");
  }
}

// Le pile della seconda domanda, nell'ordine del viaggio e quindi in due gruppi: i contributi (azienda e
// dipendente) e le imposte (sul reddito e dentro i prezzi). Ogni pila ha il suo posto fisso, anche se
// un'uscita fosse nulla (allora non si disegna); la più grande è la risposta. Quello che resta nel carrello
// non ha pila: la domanda chiede degli altri euro, e le pile fanno quella cifra.
export const OUTFLOW_GROUPS = {
  contributions: ["employer", "employee"],
  taxes: ["incomeTax", "consumption"]
} as const satisfies Readonly<Record<string, readonly OutflowId[]>>;

function largestOutflow(rounded: RoundedJourney): OutflowId | null {
  let found: OutflowId | null = null;
  for (const id of OUTFLOW_IDS) {
    const value = rounded.outflows[id];
    if (value > 0 && (found === null || value > rounded.outflows[found])) found = id;
  }
  return found;
}

const groupSum = (rounded: RoundedJourney, ids: readonly OutflowId[]): number => ids.reduce((sum, id) => sum + Math.max(0, rounded.outflows[id]), 0);

// La seconda domanda: dove vanno gli euro che non restano nel carrello. Il titolo ha la cifra, 100 meno
// il carrello della prima domanda; le pile sono le uscite stampate, e la loro somma è quella cifra; i due
// gruppi sommano le loro pile.
function outflowTexts(t: Translate, w: Words, f: PageFigures): Record<string, string> | null {
  const largest = largestOutflow(f.rounded);
  if (largest === null) return null;
  const texts: Record<string, string> = {
    "journey-out-title": t`Dove vanno gli altri ${100 - f.rounded.residual}\u00a0euro?`,
    "journey-out-label": t`${outflowName(t, largest)}: la parte più grande, ${f.year}`,
    "journey-out-value": w.figure(f.rounded.outflows[largest]),
    "journey-out-note": t`ogni 100\u00a0euro spesi dall’azienda.`,
    "journey-group-contributions": w.figure(groupSum(f.rounded, OUTFLOW_GROUPS.contributions)),
    "journey-group-taxes": w.figure(groupSum(f.rounded, OUTFLOW_GROUPS.taxes))
  };
  for (const id of OUTFLOW_IDS) texts[`journey-out-${id}-value`] = f.rounded.outflows[id] > 0 ? w.figure(f.rounded.outflows[id]) : "";
  return texts;
}

// Il nome di uno dei tre stipendi sopra la sua barra, con il lordo annuo pubblicato.
function caseBlockName(t: Translate, w: Words, item: CaseCart): string {
  const gross = w.figure(item.gross);
  switch (item.id) {
    case "low":
      return t`Basso: ${gross} lordi l’anno`;
    case "average":
      return t`Medio: ${gross} lordi l’anno`;
    case "high":
      return t`Alto: ${gross} lordi l’anno`;
    default:
      return assertNever(item.id, "caseBlockName");
  }
}

// La terza domanda: gli stessi 100 euro con lo stipendio basso, medio e alto del modello Eurostat. Nei
// dettagli, l'imposta sul reddito dei tre casi: è lei che cambia.
function caseTexts(t: Translate, w: Words, f: PageFigures): Record<string, string> | null {
  const first = f.cases[0];
  const last = f.cases.at(-1);
  if (first === undefined || last === undefined) return null;
  const [low, average, high] = TABLE_CASE_IDS.map(id => f.cases.find(item => item.id === id));
  const texts: Record<string, string> = {
    "journey-cases-label": t`Nel carrello su 100 euro spesi dall’azienda, ${f.year}: dallo stipendio più basso al più alto`,
    "journey-cases-value": t`Da ${first.goods} a ${w.figure(last.goods)}`,
    // Le barre sono quote su 100: chi guadagna di più ne tiene una quota più piccola, ma in euro l'anno
    // nel carrello gli resta di più. Arrotondati al centinaio: «circa».
    "journey-cases-note": t`su 100 euro di costo. In euro l’anno restano circa ${w.figure(Math.round(first.goodsPerYear / 100) * 100)} con lo stipendio basso e ${w.figure(Math.round(last.goodsPerYear / 100) * 100)} con l’alto.`,
    "journey-cases-tax":
      low === undefined || average === undefined || high === undefined
        ? ""
        : t`Fra i tre casi cambia soprattutto l’imposta sul reddito: ${low.incomeTax}\u00a0euro su 100 con lo stipendio basso, ${average.incomeTax} con il medio, ${high.incomeTax} con l’alto.`
  };
  for (let index = 0; index < CASE_ROWS; index += 1) {
    const item = f.cases[index];
    texts[`journey-case-${index + 1}-name`] = item === undefined ? "" : caseBlockName(t, w, item);
    texts[`journey-case-${index + 1}-value`] = item === undefined ? "" : t`${w.figure(item.goods)} su 100`;
  }
  return texts;
}

// I panieri della quarta domanda: prima la media di tutti gli acquisti delle famiglie, che è la risposta,
// poi gli altri dal prezzo con più tasse dentro a quello con meno. La misura è la quota di IVA e accise
// nel prezzo, su 100 euro spesi.
function pricedBaskets(baskets: BasketComparison): readonly BasketCart[] {
  const sorted = [...baskets.carts].sort((left, right) => right.taxShare - left.taxShare);
  return [...sorted.filter(cart => cart.basket === "average"), ...sorted.filter(cart => cart.basket !== "average")];
}

// La quarta domanda: quante tasse ci sono dentro 100 euro spesi, in media e per quattro tipi di spesa; la
// media è la quota che nella seconda domanda fa la fascia delle tasse dentro i prezzi. Un paniere senza dato è omesso dal
// disegno e detto per esteso nei dettagli.
function basketTexts(t: Translate, w: Words, f: PageFigures): Record<string, string> | null {
  const priced = pricedBaskets(f.baskets);
  const [top] = priced;
  if (top === undefined) return null;
  const { missing } = f.baskets;
  const texts: Record<string, string> = {
    "journey-baskets-label": t`Tasse dentro 100 euro spesi in negozio, in media, ${f.year}`,
    "journey-baskets-value": w.tenthsFigure(top.taxShare * 100),
    // Il ponte con la prima domanda: la stessa quota, sui soldi netti, fa le tasse dentro i prezzi.
    "journey-baskets-note": t`Sui ${w.figure(stageValues(f.rounded)[2] ?? 0)} netti della prima domanda fanno circa ${w.figure(f.rounded.outflows.consumption)}.`,
    "journey-baskets-missing": missing.length === 0 ? "" : t`Dato non disponibile per il ${f.year}: ${missing.map(id => basketName(t, id)).join(", ")}.`
  };
  for (let index = 0; index < BASKET_ROWS; index += 1) {
    const cart = priced[index];
    texts[`journey-basket-${index + 1}-name`] = cart === undefined ? "" : basketName(t, cart.basket);
    texts[`journey-basket-${index + 1}-value`] = cart === undefined ? "" : w.tenthsFigure(cart.taxShare * 100);
  }
  return texts;
}

// Il caso in importi annui, nella tabellina dei dettagli della prima domanda.
function payTexts(t: Translate, w: Words, f: PageFigures): Record<string, string> {
  return {
    "journey-pay-gross": w.figure(f.earnings.gross),
    "journey-pay-cost": w.centsFigure(f.earnings.labourCost),
    "journey-pay-caption": t`Caso Eurostat, ${f.year}: una persona single senza figli con il 100% del salario medio, nel modello fiscale con cui la Commissione europea confronta i paesi. Il portale riporta questi importi a 100 euro per mostrare le quote.`
  };
}

// Tutte le frasi e le cifre della pagina, per nome di data-lead. null se lo snapshot non basta.
export function journeyTexts(t: Translate, locale: string, data: EuroJourneySnapshot): Readonly<Record<string, string>> | null {
  const f = pageFigures(data);
  if (f === null) return null;
  const w = words(t, locale);
  const outflows = outflowTexts(t, w, f);
  const cases = caseTexts(t, w, f);
  const baskets = basketTexts(t, w, f);
  if (outflows === null || cases === null || baskets === null) return null;
  return { ...journeyStepTexts(t, w, f), ...outflows, ...cases, ...baskets, ...payTexts(t, w, f) };
}

// Le classi che dipendono dai dati, per nome di data-lead-class: le pile delle uscite (la più grande nel
// colore della risposta, una nulla non si disegna) e le barre; uno stipendio o un paniere senza dato non
// si disegna.
// Ogni uscita ha il colore del suo tipo in tutti i disegni della pagina (le tappe della prima domanda,
// le pile della seconda, le barre della quarta): i contributi, dell'azienda e del dipendente, in arancio;
// le imposte, sul reddito e dentro i prezzi, in verde acqua, come le due famiglie scritte sopra le pile.
// Il blu resta a quello che arriva nel carrello, nella prima e nella terza domanda. Le tappe della prima
// domanda portano la stessa classe nell'HTML (public/viaggio-di-un-euro.html e la sua copia inglese).
export function outflowTone(id: OutflowId): "tone-1" | "tone-2" {
  switch (id) {
    case "employer":
    case "employee":
      return "tone-1";
    case "incomeTax":
    case "consumption":
      return "tone-2";
  }
}

export function journeyClasses(data: EuroJourneySnapshot): Readonly<Record<string, string>> | null {
  const f = pageFigures(data);
  if (f === null) return null;
  const largest = largestOutflow(f.rounded);
  const pile = (id: OutflowId): string =>
    f.rounded.outflows[id] > 0 ? `coin-stack${id === largest ? " is-answer" : ""} ${outflowTone(id)}` : "coin-stack is-missing-row";
  const block = (present: boolean): string => (present ? "scale-bar is-answer" : "scale-bar is-missing-row");
  // Nella quarta domanda «pieno» sono le tasse dentro i prezzi: tutte le barre nel colore delle imposte,
  // la media è la risposta (la sua cifra in primario).
  const prices = outflowTone("consumption");
  const price = (index: number): string =>
    index >= f.baskets.carts.length ? "scale-bar is-missing-row" : index === 0 ? `scale-bar is-answer ${prices}` : `scale-bar ${prices}`;
  const classes: Record<string, string> = {};
  for (const id of OUTFLOW_IDS) classes[`journey-out-${id}`] = pile(id);
  for (let index = 0; index < CASE_ROWS; index += 1) classes[`journey-case-${index + 1}`] = block(index < f.cases.length);
  for (let index = 0; index < BASKET_ROWS; index += 1) classes[`journey-basket-${index + 1}`] = price(index);
  return classes;
}

// Le altezze delle pile, per nome di data-lead-height: le monete di ognuna sono i suoi euro stampati, per
// lo spessore di una moneta.
export function journeyHeights(data: EuroJourneySnapshot): Readonly<Record<string, string>> | null {
  const f = pageFigures(data);
  if (f === null) return null;
  const heights: Record<string, string> = {};
  for (const id of OUTFLOW_IDS) heights[`journey-out-${id}`] = pileHeight(Math.max(0, f.rounded.outflows[id]));
  return heights;
}

// Le larghezze, per nome di data-lead-width, tutte sulla scala da 0 a 100 euro. Le quattro tappe della
// prima domanda: quello che resta (keep) e ogni uscita già tolta, larga quanto la sua cifra stampata, così
// ogni binario somma a 100. Poi le barre dei tre stipendi e delle tasse dentro i prezzi. Una riga senza
// dato resta vuota (e la sua classe la toglie dalla pagina).
export function journeyWidths(data: EuroJourneySnapshot): Readonly<Record<string, string>> | null {
  const f = pageFigures(data);
  if (f === null) return null;
  const priced = pricedBaskets(f.baskets);
  const widths: Record<string, string> = {};
  const values = stageValues(f.rounded);
  STAGE_OUTFLOWS.forEach((ids, index) => {
    widths[`journey-stage-${index + 1}-keep`] = scaleBarWidth(Math.max(0, values[index] ?? 0), 100) ?? "0%";
    for (const id of ids) widths[`journey-stage-${index + 1}-${id}`] = scaleBarWidth(Math.max(0, f.rounded.outflows[id]), 100) ?? "0%";
  });
  // Le barre dei tre stipendi e delle tasse dentro i prezzi, sulla scala da 0 a 100 euro: lunghe quanto
  // la cifra stampata. Una riga senza dato resta vuota (e la sua classe la toglie dalla pagina).
  const bar = (prefix: string, value: number | undefined): void => {
    widths[`${prefix}-fill`] = scaleBarWidth(value ?? 0, 100) ?? "0%";
  };
  for (let index = 0; index < CASE_ROWS; index += 1) bar(`journey-case-${index + 1}`, f.cases[index]?.goods);
  for (let index = 0; index < BASKET_ROWS; index += 1) bar(`journey-basket-${index + 1}`, Math.round((priced[index]?.taxShare ?? 0) * 1000) / 10);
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
    [t`Contributi versati dall’azienda`, w.figure(-value.employerContributions), signedShare(-value.employerContributions), drawn(-rounded.outflows.employer)],
    [t`Salario lordo`, w.figure(value.gross), share(value.gross), drawn(100 - rounded.outflows.employer)],
    [
      t`Contributi versati dal dipendente`,
      w.figure(-value.employeeContributions),
      signedShare(-value.employeeContributions),
      drawn(-rounded.outflows.employee)
    ],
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
      t`Tasse dentro i prezzi: IVA e accise, stima del portale`,
      w.figure(-value.consumptionTaxes),
      signedShare(-value.consumptionTaxes),
      drawn(-rounded.outflows.consumption)
    ],
    [t`Beni e servizi nel carrello`, w.figure(value.goods), share(value.goods), t`${drawn(rounded.residual)}, il residuo`]
  );
  return {
    caption: t`Il viaggio dello stipendio medio, ${f.year}: euro l’anno, quote su 100 euro di costo del lavoro con un decimale e cifre del disegno`,
    head: [t`Passaggio`, t`Euro l’anno`, t`Su 100`, t`Nel disegno`],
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
        w.tenths.format((value.incomeTax / value.labourCost) * 100),
        w.tenths.format((value.goods / value.labourCost) * 100)
      ]
    ];
  });
  return {
    caption: t`I tre single del modello Eurostat, ${year}: importi annui, imposta sul reddito e beni e servizi per 100 euro di costo del lavoro con la spesa media`,
    head: [t`Caso`, t`Salario lordo`, t`Costo del lavoro`, t`Salario netto`, t`Imposta sul reddito su 100`, t`Beni su 100`],
    rows
  };
}

// I panieri nell'ordine del disegno, con la quota di IVA e accise nel prezzo che li distingue.
function basketsTable(t: Translate, w: Words, f: PageFigures): JourneyTable {
  const rows = pricedBaskets(f.baskets).map(cart => [
    basketName(t, cart.basket),
    w.tenths.format(cart.taxShare * 100),
    w.tenths.format(cart.consumptionTaxes),
    w.tenths.format(cart.goods)
  ]);
  for (const basket of f.baskets.missing) rows.push([basketName(t, basket), t`n.d.`, t`n.d.`, t`n.d.`]);
  return {
    caption: t`Cinque tipi di spesa, ${f.year}: IVA e accise dentro 100 euro spesi; poi, se tutto il netto dello stipendio medio andasse in quella spesa, IVA e accise e beni su 100 euro di costo del lavoro`,
    head: [t`Che cosa si compra`, t`Tasse su 100 euro spesi`, t`Tasse su 100 di costo del lavoro`, t`Beni su 100 di costo del lavoro`],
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
