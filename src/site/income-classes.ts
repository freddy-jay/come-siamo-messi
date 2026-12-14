// Le classi ufficiali MEF del reddito complessivo, condivise da /redditi (income-model.ts) e da
// /le-mie-tasse (taxes-model.ts): in quale classe cade un importo, le cinque fasce disgiunte che le
// riuniscono e la lettura dell'importo scritto dal lettore. Foglia senza DOM e senza dipendenze dai
// modelli delle pagine, così ognuna delle due pagine non si porta dietro il modello dell'altra.

import { must, PortalError } from "./errors.ts";
import type { Translate } from "./types.ts";

// Di una classe di reddito servono solo i due estremi, non l'etichetta ufficiale: così i test possono
// costruire classi finte senza inventare i nomi della fonte.
export interface IncomeBandBounds {
  readonly lower: number | null;
  readonly upper: number | null;
}

// --- La classe di un importo ------------------------------------------------------------------------
// I limiti delle classi MEF: nelle classi positive («da 29.000 a 35.000») il limite inferiore è escluso
// e quello superiore incluso, come nei nomi della fonte; «zero» è solo lo zero; «da -1.000 a 0» va da
// −1.000 incluso a zero escluso; «minore di -1.000» sta sotto −1.000; «oltre 300.000» non ha un limite
// superiore. Un importo che non è un numero finito si ferma qui invece di finire in una classe sbagliata.
export function locateIncome(bands: readonly IncomeBandBounds[], amount: unknown): number {
  if (typeof amount !== "number" || !Number.isFinite(amount)) throw new PortalError("Reddito non valido");
  const income = amount;
  const index = bands.findIndex(band => {
    if (band.lower === 0 && band.upper === 0) return income === 0;
    // La prima classe non ha un limite sotto: il confronto usa quello sopra, che nella fonte c'è
    // sempre (una classe senza nessuno dei due limiti non esiste).
    if (band.lower === null) return income < must(band.upper, "limite superiore della prima classe di reddito");
    if (band.upper === null) return income > band.lower;
    if (band.upper === 0) return income >= band.lower && income < 0;
    return income > band.lower && income <= band.upper;
  });
  if (index < 0) throw new PortalError("Classe di reddito non disponibile");
  return index;
}

// I limiti di una classe in una frase, con le stesse regole: la scrivono il risultato della ricerca di
// /redditi e quello di /le-mie-tasse. money scrive un importo in euro nella lingua della pagina.
export function classLimits(t: Translate, money: (value: number) => string, band: IncomeBandBounds): string {
  const { lower, upper } = band;
  if (lower === 0 && upper === 0) return t`Comprende solo i redditi pari a zero.`;
  if (lower === null) return t`Comprende i redditi sotto ${money(must(upper, "limite superiore della prima classe"))}.`;
  if (upper === null) return t`Comprende i redditi oltre ${money(lower)}: la classe non ha un limite superiore.`;
  if (upper === 0) return t`Comprende i redditi da ${money(lower)} incluso fino a zero escluso.`;
  return t`Comprende i redditi oltre ${money(lower)} e fino a ${money(upper)} incluso.`;
}

// --- Le cinque fasce (/redditi, domanda 1; /le-mie-tasse, domande 2 e 3) ----------------------------
// Fino a 20.000; oltre 20.000 fino a 35.000; oltre 35.000 fino a 50.000; oltre 50.000 fino a 100.000;
// oltre 100.000 euro. Ogni classe MEF sta in una fascia sola, quindi le quote sommano 100 e le fasce non
// si sovrappongono. Le soglie sono limiti di classi MEF: nessuna classe viene tagliata.
export interface IncomeRange {
  readonly lower: number | null;
  readonly upper: number | null;
}

export const INCOME_RANGES: readonly IncomeRange[] = [
  { lower: null, upper: 20_000 },
  { lower: 20_000, upper: 35_000 },
  { lower: 35_000, upper: 50_000 },
  { lower: 50_000, upper: 100_000 },
  { lower: 100_000, upper: null }
];

function classInRange(band: IncomeBandBounds, range: IncomeRange): boolean {
  const lowerOk = range.lower === null || (band.lower !== null && band.lower >= range.lower);
  const upperOk = range.upper === null || (band.upper !== null && band.upper <= range.upper);
  return lowerOk && upperOk;
}

// Le classi di ogni fascia, o null se una classe non sta in esattamente una fascia (una soglia che
// taglierebbe una classe a metà): allora la pagina non scrive le quote invece di contarla due volte.
export function rangeClasses(bands: readonly IncomeBandBounds[]): readonly (readonly number[])[] | null {
  const groups = INCOME_RANGES.map(range => bands.flatMap((band, index) => (classInRange(band, range) ? [index] : [])));
  const seen = groups.flat();
  if (seen.length !== bands.length || new Set(seen).size !== bands.length || groups.some(group => group.length === 0)) return null;
  return groups;
}

// La fascia di un importo, con la stessa regola delle classi: limite inferiore escluso, superiore incluso.
export function rangeOf(value: number): number {
  const index = INCOME_RANGES.findIndex(range => (range.lower === null || value > range.lower) && (range.upper === null || value <= range.upper));
  if (index < 0) throw new PortalError("Fascia di reddito non disponibile");
  return index;
}

// --- Quello che scrive il lettore -------------------------------------------------------------------
// Quello che il lettore scrive: niente, un testo che non è un importo, o un importo (anche zero o
// negativo). Le cifre si leggono con i separatori della lingua della pagina: in italiano «20.000» sono
// ventimila e la virgola separa i decimali, in inglese il contrario. Il meno può essere il trattino o il
// meno vero (U+2212); «€» e gli spazi si ignorano. Dopo il separatore dei decimali si arriva ai
// centesimi: tre cifre o più non sono un importo in euro (reason "cents"), e così si fermano anche le
// cifre scritte con i separatori dell'altra lingua, «40.000» in inglese o «40,000» in italiano, che
// altrimenti diventerebbero quaranta euro senza che il lettore se ne accorga.
export type IncomeInput =
  { readonly kind: "empty" } | { readonly kind: "invalid"; readonly reason: "format" | "cents" } | { readonly kind: "value"; readonly value: number };

export function parseIncomeInput(text: string, locale: string): IncomeInput {
  const clean = text.replace(/[\s\u00a0\u202f€]/g, "").replace(/[−–]/g, "-");
  if (clean === "") return { kind: "empty" };
  const english = locale.toLowerCase().startsWith("en");
  const group = english ? "," : ".";
  const decimal = english ? "." : ",";
  const escape = (symbol: string): string => `\\${symbol}`;
  const pattern = new RegExp(`^(-?)(\\d{1,3}(?:${escape(group)}\\d{3})+|\\d+)(?:${escape(decimal)}(\\d+))?$`);
  const match = pattern.exec(clean);
  if (match === null) return { kind: "invalid", reason: "format" };
  const [, sign = "", whole = "", fraction] = match;
  if (fraction !== undefined && fraction.length > 2) return { kind: "invalid", reason: "cents" };
  const value = Number(`${sign}${whole.replaceAll(group, "")}${fraction === undefined ? "" : `.${fraction}`}`);
  return Number.isFinite(value) ? { kind: "value", value: Object.is(value, -0) ? 0 : value } : { kind: "invalid", reason: "format" };
}
