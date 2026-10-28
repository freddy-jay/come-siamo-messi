// /viaggio-di-un-euro, «Su 100 euro che l'azienda spende per te, quanti arrivano sul tuo conto?»: i
// calcoli puri della pagina, condivisi con scripts/build-leads.ts e con i test. Nessun DOM, nessun
// colore. Gli importi in euro sono di Eurostat (earn_nt_net); le quote su 100 e i loro
// arrotondamenti sono calcoli del portale, che la pagina etichetta come tali.
import { assertNever, PortalError } from "./errors.ts";
import type { CardFigure } from "./leads.ts";
import { numberFormat } from "./text.ts";
import type { EuroJourneyCase, EuroJourneyCaseId, EuroJourneyEarnings, EuroJourneySnapshot, Translate } from "./types.ts";

// I tre single che la pagina segue: stipendio basso (67% del medio), medio e alto (167%). Il loro
// netto è fatto solo di stipendio, quindi i 100 euro dell'azienda raccontano tutto. La famiglia con
// due figli resta nello snapshot ma non nella pagina: gli assegni per i figli non vengono da quello
// che spende l'azienda, e sugli stessi 100 euro la sua risposta non si confronta con le altre.
export const PAGE_CASE_IDS = ["low", "average", "high"] as const satisfies readonly EuroJourneyCaseId[];
export type PageCaseId = (typeof PAGE_CASE_IDS)[number];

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

// ---------------------------------------------------------------------------
// La busta paga di un anno
// ---------------------------------------------------------------------------

// Un anno di un profilo, in euro l'anno. transfers è quello che il netto pubblicato ha in più
// rispetto a lordo meno contributi e imposte: gli assegni familiari più gli altri trasferimenti che
// Eurostat somma senza scomporli (per i single, dal 2025, una somma che non è stipendio).
export interface WageSplit {
  readonly year: number;
  readonly flag: string;
  readonly labourCost: number;
  readonly employerContributions: number;
  readonly gross: number;
  readonly employeeContributions: number;
  readonly incomeTax: number;
  readonly transfers: number;
  readonly net: number;
}

export function wageSplit(row: EuroJourneyEarnings): WageSplit {
  const transfers = row.net - (row.gross - row.employeeContributions - row.incomeTax);
  return {
    year: row.year,
    flag: row.flag,
    labourCost: row.labourCost,
    employerContributions: row.labourCost - row.gross,
    gross: row.gross,
    employeeContributions: row.employeeContributions,
    incomeTax: row.incomeTax,
    // Sotto il centesimo la differenza è arrotondamento della fonte, non un trasferimento.
    transfers: Math.abs(transfers) < 0.01 ? 0 : transfers,
    net: row.net
  };
}

export function splitFor(snapshot: EuroJourneySnapshot, caseId: EuroJourneyCaseId, year: number): WageSplit {
  return wageSplit(earningsFor(findCase(snapshot, caseId), year));
}

// Una voce in euro su 100 euro che l'azienda spende, con i decimali: tabelle e serie dei dettagli.
export function per100(value: number, split: WageSplit): number {
  return (value / split.labourCost) * 100;
}

// Le voci che la pagina scrive su 100, intere. Il netto è la risposta: si arrotonda da solo, ed è
// lo stesso numero che il lettore ritrova nelle tabelle con un decimale. Anche i trasferimenti si
// arrotondano da soli. Le tre uscite (contributi dell'azienda, contributi tuoi, imposte sul
// reddito) si dividono il resto, 100 meno il netto più i trasferimenti, col metodo dei resti più
// grandi: ognuna parte dalla sua parte intera e l'unità che manca va a quella con i decimali più
// alti. Così le righe della prima scheda fanno sempre 100 (più i trasferimenti, quando ci sono) e
// ogni uscita sta a meno di un punto dalla sua quota vera. Il lordo è 100 meno i contributi
// dell'azienda.
export interface WageShares {
  readonly employer: number;
  readonly employee: number;
  readonly incomeTax: number;
  readonly transfers: number;
  readonly contributions: number;
  readonly gross: number;
  readonly net: number;
}

export function sharesOf(split: WageSplit): WageShares {
  const net = Math.round(per100(split.net, split));
  const transfers = Math.max(0, Math.round(per100(split.transfers, split)));
  const exact = [split.employerContributions, split.employeeContributions, split.incomeTax].map(value => per100(value, split));
  const whole = exact.map(value => Math.floor(value));
  const missing = 100 - net + transfers - whole.reduce((sum, value) => sum + value, 0);
  // Le uscite in ordine di decimali, dal più alto: le prime «missing» prendono un'unità in più.
  const order = exact.map((value, index) => ({ index, rest: value - Math.floor(value) })).sort((left, right) => right.rest - left.rest);
  if (missing < 0 || missing > order.length) throw new PortalError(`Arrotondamento impossibile nel ${split.year}: mancano ${missing} unità`);
  for (const { index } of order.slice(0, missing)) whole[index] = (whole[index] ?? 0) + 1;
  const [employer = 0, employee = 0, incomeTax = 0] = whole;
  return { employer, employee, incomeTax, transfers, contributions: employer + employee, gross: 100 - employer, net };
}

export function sharesFor(snapshot: EuroJourneySnapshot, caseId: EuroJourneyCaseId, year: number): WageShares {
  return sharesOf(splitFor(snapshot, caseId, year));
}

// La lettura al contrario: quanti euro spende l'azienda ogni 100 euro di lordo in busta paga, cioè
// il lordo più i contributi che versa lei (costo del lavoro diviso lordo).
export function companyPerGross(split: WageSplit): number {
  return (split.labourCost / split.gross) * 100;
}

// La serie del netto su 100, con i decimali, anno per anno: il grafico e la tabella dei dettagli.
export interface NetPoint {
  readonly year: number;
  readonly flag: string;
  readonly value: number;
}

export function netSeries(snapshot: EuroJourneySnapshot, caseId: EuroJourneyCaseId): readonly NetPoint[] {
  return findCase(snapshot, caseId).years.map(row => {
    const split = wageSplit(row);
    return { year: row.year, flag: row.flag, value: per100(split.net, split) };
  });
}

// I numeri della frase d'apertura (euroJourneyLead in leads.ts): per lo stipendio medio, nell'ultimo
// anno pubblicato, quanto arriva sul conto e dove va il resto, con le cifre della prima scheda.
export function euroJourneyLeadInput(snapshot: EuroJourneySnapshot): {
  readonly net: number;
  readonly contributions: number;
  readonly incomeTax: number;
  readonly year: number;
} {
  const year = snapshot.coverage.latestYear;
  const shares = sharesFor(snapshot, "average", year);
  return { net: shares.net, contributions: shares.contributions, incomeTax: shares.incomeTax, year };
}

// ---------------------------------------------------------------------------
// Nomi
// ---------------------------------------------------------------------------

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

// Il profilo dentro una frase: «allo stipendio basso».
function caseInSentence(t: Translate, id: PageCaseId): string {
  switch (id) {
    case "low":
      return t`allo stipendio basso`;
    case "average":
      return t`allo stipendio medio`;
    case "high":
      return t`allo stipendio alto`;
    default:
      return assertNever(id, "caseInSentence");
  }
}

// ---------------------------------------------------------------------------
// Le cifre delle tre schede, alla prima resa e nel browser
// ---------------------------------------------------------------------------
// Le scrive scripts/build-leads.ts nell'HTML (data-lead e data-lead-width), e la pagina le
// riscrive uguali quando arriva lo snapshot: le schede sono intere già alla prima resa.

// Una riga a barra: la cifra e la larghezza della barra, in percento di 100.
export interface BarFigure {
  readonly value: string;
  readonly width: string;
}

const bar = (value: number): BarFigure => ({ value: String(value), width: `${value}%` });

// Le quattro righe della prima scheda, nell'ordine: sul conto, poi le tre uscite dalla più grande.
export const PART_IDS = ["net", "employer", "incomeTax", "employee"] as const;
export type PartId = (typeof PART_IDS)[number];

export interface SplitFigures {
  readonly answer: CardFigure;
  readonly parts: Readonly<Record<PartId, BarFigure>>;
  readonly caption: string;
}

export interface WageRowFigure extends BarFigure {
  // Il lordo dell'anno in euro, scritto sotto il nome del profilo.
  readonly gross: string;
}

export interface WagesFigures {
  readonly answer: CardFigure;
  readonly rows: Readonly<Record<PageCaseId, WageRowFigure>>;
  readonly caption: string;
}

// Una riga della terza scheda: «57 → 62» e le posizioni dei due punti sul binario di 100.
export interface ThenRowFigure {
  readonly value: string;
  readonly from: string;
  readonly to: string;
}

export interface ThenFigures {
  readonly answer: CardFigure;
  readonly first: string;
  readonly last: string;
  readonly rows: Readonly<Record<PageCaseId, ThenRowFigure>>;
  readonly caption: string;
}

export interface JourneyFigures {
  readonly split: SplitFigures;
  readonly wages: WagesFigures;
  readonly then: ThenFigures;
}

function byCase<T>(make: (id: PageCaseId) => T): Readonly<Record<PageCaseId, T>> {
  return { low: make("low"), average: make("average"), high: make("high") };
}

export function journeyFigures(t: Translate, locale: string, snapshot: EuroJourneySnapshot): JourneyFigures {
  const { startYear: first, latestYear: year } = snapshot.coverage;
  const integer = numberFormat(locale, { maximumFractionDigits: 0 });
  const euros = (value: number): string => `${integer.format(Math.round(value))}\u00a0€`;
  const now = byCase(id => sharesFor(snapshot, id, year));
  const then = byCase(id => sharesFor(snapshot, id, first));
  const average = splitFor(snapshot, "average", year);

  // 1. Dove vanno i 100 euro: lo stipendio medio.
  const { average: shares } = now;
  const splitCaption = [
    t`Stipendio medio di ${euros(average.gross)} lordi l’anno, lavoratore single. I contributi pagati dall’azienda (${shares.employer}) non compaiono in busta paga: il lordo che leggi è ${shares.gross}.`,
    shares.transfers > 0 ? t`Sul conto arrivano anche ${shares.transfers} di trasferimenti, che Eurostat conta a parte.` : ""
  ]
    .filter(Boolean)
    .join(" ");
  const split: SplitFigures = {
    answer: { label: t`Sul tuo conto, con lo stipendio medio, nel ${year}`, value: t`${shares.net} su 100`, note: "" },
    parts: { net: bar(shares.net), employer: bar(shares.employer), incomeTax: bar(shares.incomeTax), employee: bar(shares.employee) },
    caption: splitCaption
  };

  // 2. Dipende da quanto guadagni: i tre single, lo stesso anno.
  const contributions = PAGE_CASE_IDS.map(id => now[id].contributions);
  const lowest = Math.min(...contributions);
  const highest = Math.max(...contributions);
  const withTransfers = PAGE_CASE_IDS.filter(id => now[id].transfers > 0);
  const wagesCaption = [
    lowest === highest
      ? t`I contributi sono ${lowest} su 100 per tutti e tre: a cambiare sono le imposte sul reddito, da ${now.low.incomeTax} a ${now.high.incomeTax}.`
      : t`I contributi vanno da ${lowest} a ${highest} su 100, le imposte sul reddito da ${now.low.incomeTax} a ${now.high.incomeTax}.`,
    withTransfers.length > 0
      ? t`Nel netto ci sono anche trasferimenti che Eurostat conta a parte: ${withTransfers.map(id => `${now[id].transfers} ${caseInSentence(t, id)}`).join(", ")}.`
      : ""
  ]
    .filter(Boolean)
    .join(" ");
  const wages: WagesFigures = {
    answer: { label: t`Sul tuo conto, dallo stipendio basso a quello alto, nel ${year}`, value: t`Da ${now.low.net} a ${now.high.net} su 100`, note: "" },
    rows: byCase(id => ({ ...bar(now[id].net), gross: t`${euros(splitFor(snapshot, id, year).gross)} lordi l’anno` })),
    caption: wagesCaption
  };

  // 3. Com'era nel primo anno: gli stessi tre profili, che Eurostat ridefinisce ogni anno sul
  // salario medio di quell'anno (67%, 100%, 167%).
  const change = (id: PageCaseId): string => {
    const delta = now[id].net - then[id].net;
    if (delta > 0) return t`${delta} in più`;
    if (delta < 0) return t`${-delta} in meno`;
    return t`lo stesso`;
  };
  const firstBreak = snapshot.coverage.breakYears.find(when => when > first && when <= year);
  const thenCaption = [
    t`Rispetto al ${first}, lo stipendio basso tiene ${change("low")}, il medio ${change("average")}, l’alto ${change("high")}.`,
    firstBreak === undefined ? "" : t`Dal ${firstBreak} Eurostat calcola con un altro modello: la serie anno per anno è nei dettagli.`
  ]
    .filter(Boolean)
    .join(" ");
  const thenFigures: ThenFigures = {
    answer: {
      label: t`Quanto tiene in più lo stipendio basso rispetto a quello alto, su 100`,
      value: t`${then.low.net - then.high.net} nel ${first}, ${now.low.net - now.high.net} nel ${year}`,
      note: ""
    },
    first: String(first),
    last: String(year),
    rows: byCase(id => ({ value: `${then[id].net} → ${now[id].net}`, from: `${then[id].net}%`, to: `${now[id].net}%` })),
    caption: thenCaption
  };

  return { split, wages, then: thenFigures };
}
