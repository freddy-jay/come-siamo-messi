// «Il viaggio di un euro»: i calcoli puri della pagina, condivisi con lo script di
// sincronizzazione e con i test. Nessun DOM, nessun colore, nessun testo per il lettore: qui
// si passa dagli importi pubblicati da Eurostat ai passi del viaggio, e ogni passo che non è
// un numero della fonte (la quota di IVA e accise, il giorno di liberazione, lo scenario del
// risparmio) è un calcolo del portale, che la pagina etichetta come tale.
import { assertNever, PortalError } from "./errors.ts";
import type { CardFigure } from "./leads.ts";
import { numberFormat } from "./text.ts";
import type {
  EuroJourneyCase,
  EuroJourneyCaseId,
  EuroJourneyConsumption,
  EuroJourneyEarnings,
  EuroJourneyFuelPrice,
  EuroJourneyRate,
  EuroJourneySnapshot,
  EuroJourneyYield,
  InflationSnapshot,
  Translate
} from "./types.ts";

// I profili, nell'ordine dei bottoni della pagina.
export const CASE_IDS = ["low", "average", "high", "family"] as const satisfies readonly EuroJourneyCaseId[];

// Che cosa si compra: la media dei consumi, un pieno di benzina e tre panieri per aliquota IVA.
export const BASKET_IDS = ["average", "fuel", "food", "bar", "goods"] as const;
export type BasketId = (typeof BASKET_IDS)[number];

// Le cinque destinazioni di un euro di costo del lavoro, nell'ordine del viaggio.
export const STEP_IDS = ["employer", "employee", "incomeTax", "consumption", "goods"] as const;
export type StepId = (typeof STEP_IDS)[number];

// Il primo anno del Bollettino petrolifero: prima non c'è il prezzo senza tasse.
export const FUEL_START_YEAR = 2005;

// Il viaggio di un anno per un profilo e un paniere, in euro l'anno. transfers è quello che il
// netto pubblicato ha in più rispetto a lordo meno contributi e imposte: gli assegni familiari
// più gli altri trasferimenti che Eurostat somma senza scomporli.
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
  // Euro di costo del lavoro per ogni euro di merce nel carrello (al netto di IVA e accise).
  readonly labourPerGoods: number;
  // Euro di costo del lavoro per ogni euro speso alla cassa (IVA e accise comprese).
  readonly labourPerSpent: number;
  // La parte del costo del lavoro che non arriva nel carrello, al netto dei trasferimenti ricevuti.
  readonly netTaxShare: number;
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

// La quota di imposta dentro un prezzo con aliquota r: r / (100 + r). Per un anno in cui
// l'aliquota è cambiata (il 2011 e il 2013 per l'IVA ordinaria) è la media pesata sui giorni:
// un'approssimazione del portale, perché i consumi non sono uguali in ogni giorno dell'anno.
// L'aliquota cambia solo nei giorni in cui parte una voce, quindi si pesa ogni tratto fra due
// di quei giorni per la sua durata, senza scorrere l'anno giorno per giorno.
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

// La quota di IVA e accise su 100 euro spesi, per paniere e anno; null dove la fonte non c'è
// (il carburante prima del 2005). Per la spesa media è gettito diviso consumi delle famiglie.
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

// Il primo anno in cui un paniere ha il dato.
export function basketStartYear(snapshot: EuroJourneySnapshot, basket: BasketId): number {
  return basket === "fuel" ? Math.max(snapshot.coverage.startYear, snapshot.fuel.years[0]?.year ?? FUEL_START_YEAR) : snapshot.coverage.startYear;
}

// ---------------------------------------------------------------------------
// Il viaggio
// ---------------------------------------------------------------------------

export function journeyFor(row: EuroJourneyEarnings, consumptionShare: number): Journey {
  const employerContributions = row.labourCost - row.gross;
  const transfers = row.net - (row.gross - row.employeeContributions - row.incomeTax);
  const consumptionTaxes = row.net * consumptionShare;
  const goods = row.net - consumptionTaxes;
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
    goods,
    labourPerGoods: row.labourCost / goods,
    labourPerSpent: row.labourCost / row.net,
    netTaxShare: 1 - goods / row.labourCost
  };
}

export function journey(snapshot: EuroJourneySnapshot, caseId: EuroJourneyCaseId, basket: BasketId, year: number): Journey | null {
  const share = basketTaxShare(snapshot, basket, year);
  if (share === null) return null;
  return journeyFor(earningsFor(findCase(snapshot, caseId), year), share);
}

// Le cinque destinazioni in euro l'anno. Le prime quattro escono dalla busta paga o dalla spesa;
// l'ultima è la merce, compresa quella comprata con i trasferimenti ricevuti.
export function stepAmounts(value: Journey): Readonly<Record<StepId, number>> {
  return {
    employer: value.employerContributions,
    employee: value.employeeContributions,
    incomeTax: value.incomeTax,
    consumption: value.consumptionTaxes,
    goods: value.goods
  };
}

// I cinque carrelli di un profilo in un anno, su 100 euro di costo del lavoro: la stessa busta
// paga spesa tutta in un tipo di cose. withheld è la parte che non arriva in busta paga, cioè
// contributi e imposte al netto dei trasferimenti ricevuti (100 meno il netto): è la stessa in ogni
// carrello, e cambia solo quanto del netto si prendono IVA e accise. Un paniere senza il dato
// dell'anno (la benzina prima del 2005) sta fra i mancanti, non a zero. I carrelli vanno dal più
// pieno al meno pieno.
export interface BasketCart {
  readonly basket: BasketId;
  readonly taxShare: number;
  readonly goods: number;
  readonly consumptionTaxes: number;
  readonly labourPerGoods: number;
}

export interface BasketComparison {
  readonly year: number;
  readonly withheld: number;
  readonly transfers: number;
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
    carts.push({
      basket,
      taxShare: share,
      goods: per100(value.goods),
      consumptionTaxes: per100(value.consumptionTaxes),
      labourPerGoods: value.labourPerGoods
    });
  }
  return {
    year,
    withheld: 100 - per100(row.net),
    transfers: per100(row.net - (row.gross - row.employeeContributions - row.incomeTax)),
    carts: carts.sort((left, right) => right.goods - left.goods),
    missing
  };
}

// Le monete. Cento sono il costo del lavoro: ognuna delle quattro uscite (contributi del datore,
// contributi tuoi, imposte sul reddito, IVA e accise) si arrotonda per conto suo su quelle cento, e
// quello che resta è la merce nel carrello, così la somma fa esattamente 100 e un'uscita che vale
// almeno mezza moneta non sparisce. I trasferimenti ricevuti (assegni per i figli, altri
// trasferimenti) non tolgono nulla alle uscite: aggiungono soltanto monete di merce, tratteggiate,
// oltre le cento. Le monete di IVA e accise sono tutte quelle pagate sulla spesa, anche sulla
// parte che viene dai trasferimenti: così la griglia intera (cento più le tratteggiate) torna al
// centesimo con lo scontrino. Arrotondare ogni uscita da sola vuol dire che due profili con gli stessi
// contributi hanno le stesse monete di contributi: prima si ridivideva tutto sul totale con i
// trasferimenti, e poi anche un resto più alto in un'altra voce spostava la moneta, e la
// famiglia, che ha lo stesso costo del lavoro dello stipendio medio, prendeva 25 monete di
// contributi del datore invece di 24, mentre la risposta diceva «su 100» sopra 113 monete.
export interface CoinAllocation {
  // Le cento monete del costo del lavoro: le quattro uscite e la merce comprata con il resto.
  readonly counts: Readonly<Record<StepId, number>>;
  // Le monete di merce in più, comprate con i trasferimenti ricevuti.
  readonly extra: number;
}

// Le quattro uscite, nell'ordine del viaggio: la quinta destinazione, la merce, è il resto.
const OUTFLOW_IDS = ["employer", "employee", "incomeTax", "consumption"] as const satisfies readonly StepId[];

export function allocateCoins(value: Journey): CoinAllocation {
  const amounts = stepAmounts(value);
  const [employer = 0, employee = 0, incomeTax = 0, consumption = 0] = OUTFLOW_IDS.map(id => Math.round((amounts[id] / value.labourCost) * 100));
  const goods = 100 - employer - employee - incomeTax - consumption;
  const extra = Math.max(0, Math.round((value.transfers / value.labourCost) * 100));
  return { counts: { employer, employee, incomeTax, consumption, goods }, extra };
}

// Il giorno di liberazione: se l'anno di lavoro pagasse prima contributi e tasse (al netto dei
// trasferimenti ricevuti) e poi il resto, fino a che giorno si lavorerebbe per loro. È un modo di
// leggere la stessa quota, calcolato dal portale; month va da 0 a 11.
export interface FreedomDay {
  readonly dayOfYear: number;
  readonly month: number;
  readonly day: number;
  readonly daysInYear: number;
}

export function freedomDay(year: number, share: number): FreedomDay {
  const total = daysInYear(year);
  const dayOfYear = Math.min(total, Math.max(1, Math.round(share * total)));
  const date = new Date(Date.UTC(year, 0, dayOfYear));
  return { dayOfYear, month: date.getUTCMonth(), day: date.getUTCDate(), daysInYear: total };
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

// ---------------------------------------------------------------------------
// E se li metti da parte?
// ---------------------------------------------------------------------------

// Il livello dei prezzi di un anno: l'indice ISTAT dello snapshot. Il 2002 non ha un livello
// pubblicato nello snapshot, che parte dal 2003 = 100, ma ISTAT pubblica la variazione del 2003
// sul 2002: il livello del 2002 è 100 diviso (1 + quella variazione), un'aritmetica esatta.
export function priceLevel(inflation: InflationSnapshot, year: number): number | null {
  const value = inflation.index[String(year)];
  if (value !== undefined) return value;
  if (year === inflation.startYear - 1) {
    const first = inflation.rates.find(entry => entry.year === inflation.startYear);
    const base = inflation.index[String(inflation.startYear)];
    if (first !== undefined && base !== undefined) return base / (1 + first.rate / 100);
  }
  return null;
}

// Un anno dello scenario: quanto serve per comprare le stesse cose del primo anno, i soldi fermi,
// il BTP al netto delle tasse e lo stesso BTP se le tasse non ci fossero. Euro correnti.
// taxesPaid è la somma delle tasse davvero pagate fino a quell'anno: non è bondGross meno
// bondNet, che comprende anche gli interessi che le tasse pagate avrebbero reso.
export interface SavingsPoint {
  readonly year: number;
  readonly needed: number;
  readonly mattress: number;
  readonly bondNet: number;
  readonly bondGross: number;
  readonly taxesPaid: number;
  readonly yieldRate: number | null;
  readonly inflationRate: number | null;
}

// Lo scenario semplificato del portale: una somma messa da parte nel primo anno e reinvestita ogni
// anno al rendimento medio del BTP decennale di quell'anno, con le tasse sugli interessi all'
// aliquota dei titoli di Stato. Non conta il bollo né le variazioni di prezzo dei titoli: la
// pagina lo dice. Si ferma all'ultimo anno che hanno sia i rendimenti sia i prezzi.
export function savingsPath(
  yields: readonly EuroJourneyYield[],
  inflation: InflationSnapshot,
  bondTax: readonly EuroJourneyRate[],
  startYear: number,
  amount: number
): readonly SavingsPoint[] {
  const base = priceLevel(inflation, startYear);
  if (base === null) throw new PortalError(`Livello dei prezzi mancante per il ${startYear}`);
  const points: SavingsPoint[] = [
    { year: startYear, needed: amount, mattress: amount, bondNet: amount, bondGross: amount, taxesPaid: 0, yieldRate: null, inflationRate: null }
  ];
  let net = amount;
  let gross = amount;
  let taxesPaid = 0;
  for (let year = startYear + 1; ; year += 1) {
    const level = priceLevel(inflation, year);
    const yieldRow = yields.find(row => row.year === year);
    if (level === null || yieldRow === undefined) break;
    const tax = rateOn(bondTax, `${year}-12-31`);
    if (tax === null) throw new PortalError(`Aliquota sui titoli di Stato mancante nel ${year}`);
    gross *= 1 + yieldRow.value / 100;
    const interest = net * (yieldRow.value / 100);
    taxesPaid += interest * (tax / 100);
    net += interest * (1 - tax / 100);
    const inflationRate = inflation.rates.find(entry => entry.year === year)?.rate ?? null;
    points.push({
      year,
      needed: (amount * level) / base,
      mattress: amount,
      bondNet: net,
      bondGross: gross,
      taxesPaid,
      yieldRate: yieldRow.value,
      inflationRate
    });
  }
  return points;
}

// I tre numeri della frase d'apertura (euroJourneyLead in leads.ts): per lo stipendio medio e la
// spesa media, nell'ultimo anno pubblicato, il lordo e le monete che arrivano nel carrello. null
// se l'anno manca.
export function euroJourneyLeadInput(snapshot: EuroJourneySnapshot): { readonly year: number; readonly gross: number; readonly goods: number } | null {
  const year = snapshot.coverage.latestYear;
  const latest = journey(snapshot, "average", "average", year);
  return latest === null ? null : { year, gross: latest.gross, goods: allocateCoins(latest).counts.goods };
}

// Il nome di un profilo, come lo dicono le pillole e la risposta della scheda delle monete.
export function journeyCaseName(t: Translate, id: EuroJourneyCaseId): string {
  switch (id) {
    case "low":
      return t`Stipendio basso`;
    case "average":
      return t`Stipendio medio`;
    case "high":
      return t`Stipendio alto`;
    case "family":
      return t`Famiglia`;
    default:
      return assertNever(id, "journeyCaseName");
  }
}

// La risposta della scheda delle monete (quante delle cento arrivano nel carrello) e le due cifre
// di contorno, per un profilo e un anno. Le usano la pagina e scripts/build-leads.ts, che le scrive
// nell'HTML per la prima resa: lo stipendio medio, l'ultimo anno, la spesa media.
export function coinsFigures(
  t: Translate,
  locale: string,
  caseId: EuroJourneyCaseId,
  year: number,
  value: Journey
): { readonly answer: CardFigure; readonly before: CardFigure; readonly perGoods: CardFigure } {
  const { counts } = allocateCoins(value);
  const before = counts.employer + counts.employee + counts.incomeTax;
  const cents = numberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value.labourPerGoods);
  return {
    answer: {
      label: t`${journeyCaseName(t, caseId)}, ${year}: monete che arrivano nel carrello`,
      value: t`${counts.goods} su 100`,
      note: t`Le altre ${100 - counts.goods} vanno in contributi, imposte sul reddito, IVA e accise.`
    },
    before: { label: t`Prima della busta paga`, value: t`${before} monete`, note: t`contributi e imposte sul reddito, prima ancora dello stipendio netto` },
    perGoods: { label: t`Per mettere 1 euro nel carrello`, value: `${cents}\u00a0€`, note: t`è quanto deve costare il lavoro` }
  };
}

// La scheda delle monete alla prima resa.
export function defaultCoinsFigures(t: Translate, locale: string, snapshot: EuroJourneySnapshot): ReturnType<typeof coinsFigures> | null {
  const year = snapshot.coverage.latestYear;
  const value = journey(snapshot, "average", "average", year);
  return value === null ? null : coinsFigures(t, locale, "average", year, value);
}
