// Il modello puro di /disuguaglianza: le cifre delle tre schede (l'indice di Gini dell'Italia,
// il tasso di rischio di povertà, la posizione fra i 27 Stati UE) e la frase d'apertura. Niente
// DOM: lo usano la pagina (app/inequality.ts), scripts/build-leads.ts, che scrive le risposte
// nell'HTML, e i test in Node. Le frasi prendono t e la lingua da chi chiama, come in
// pensions-model.ts. Ogni calcolo del portale (la differenza con l'UE-27, la posizione) sta qui,
// una volta sola, e la pagina lo dichiara accanto alla cifra.
import type { CardFigure } from "./leads.ts";
import { MINUS, numberFormat, type NumberFormat } from "./text.ts";
import type { InequalityPoint, InequalitySnapshot, Translate } from "./types.ts";

export const ITALY = "IT";

// Una cifra decimale sempre, come la pubblica Eurostat: "31,0", non "31".
export function inequalityFormat(locale: string): NumberFormat {
  return numberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

// L'anno di una serie, o null se Eurostat quell'anno non lo pubblica (mai uno zero).
export function pointAt(points: readonly InequalityPoint[], year: number): InequalityPoint | null {
  return points.find(point => point.year === year) ?? null;
}

// La cifra come si legge sulla pagina, con un decimale. Le differenze si fanno su queste (D29:
// una differenza mostrata si calcola dalle cifre mostrate), così 31,0 − 29,2 fa 1,8 e non 1,79.
export function shownValue(value: number): number {
  return Math.round(value * 10) / 10;
}

// La differenza in punti fra l'Italia e l'UE-27 nello stesso anno: calcolo del portale.
export function gapPoints(italy: number, reference: number): number {
  return shownValue(shownValue(italy) - shownValue(reference));
}

// L'ultimo anno in cui ci sono tutte e due le serie: un confronto si fa sullo stesso anno.
export function latestCommonYear(left: readonly InequalityPoint[], right: readonly InequalityPoint[]): number | null {
  const years = left.filter(point => pointAt(right, point.year) !== null).map(point => point.year);
  return years.at(-1) ?? null;
}

// Una riga della classifica dei 27 Stati per indice di Gini, dal più alto al più basso.
export interface InequalityRankedRow {
  readonly geo: string;
  readonly value: number;
  readonly flag: string;
  readonly rank: number;
  readonly tied: boolean;
}

export interface InequalityRanking {
  readonly year: number;
  readonly rows: readonly InequalityRankedRow[];
  // Gli Stati senza dato quell'anno: fuori dalla classifica, detti per nome.
  readonly missing: readonly string[];
}

// La classifica di un anno, calcolo del portale: ordinata sulla cifra mostrata (un decimale), con
// la stessa posizione a chi ha la stessa cifra (a pari merito), come la classifica di /europa.
// Primo vuol dire indice più alto, cioè redditi più diseguali: non un giudizio.
export function giniRanking(data: InequalitySnapshot, year: number): InequalityRanking {
  const valued = data.gini.countries.flatMap(country => {
    const point = pointAt(country.points, year);
    return point === null ? [] : [{ geo: country.geo, value: point.value, flag: point.flag }];
  });
  const key = (value: number): number => Math.round(value * 10);
  const sorted = [...valued].sort((left, right) => key(right.value) - key(left.value) || left.geo.localeCompare(right.geo));
  const rows = sorted.map(row => ({
    ...row,
    rank: 1 + sorted.filter(other => key(other.value) > key(row.value)).length,
    tied: sorted.some(other => other.geo !== row.geo && key(other.value) === key(row.value))
  }));
  const missing = data.gini.countries.filter(country => pointAt(country.points, year) === null).map(country => country.geo);
  return { year, rows, missing };
}

// Gli anni della classifica: quelli in cui l'Italia ha l'indice (la classifica parla di lei).
export function rankingYears(data: InequalitySnapshot): readonly number[] {
  return data.gini.italy.map(point => point.year);
}

// La classifica breve della scheda: i primi tre, l'Italia e l'ultimo, nell'ordine vero (con
// around > 0 anche gli Stati accanto all'Italia: a 390px la scheda supererebbe i 675px di D38); dove la classifica salta delle righe, una riga «…» dice quante.
// La classifica intera sta nella tabella dei dettagli.
export type RankingLine = { readonly kind: "row"; readonly row: InequalityRankedRow } | { readonly kind: "gap"; readonly count: number };

export function shortRanking(rows: readonly InequalityRankedRow[], top = 3, around = 0): readonly RankingLine[] {
  const italy = rows.findIndex(row => row.geo === ITALY);
  const keep = new Set<number>();
  for (let index = 0; index < Math.min(top, rows.length); index += 1) keep.add(index);
  if (italy >= 0) for (let index = Math.max(0, italy - around); index <= Math.min(rows.length - 1, italy + around); index += 1) keep.add(index);
  if (rows.length) keep.add(rows.length - 1);
  const lines: RankingLine[] = [];
  let previous = -1;
  rows.forEach((row, index) => {
    if (!keep.has(index)) return;
    if (index - previous > 1) lines.push({ kind: "gap", count: index - previous - 1 });
    lines.push({ kind: "row", row });
    previous = index;
  });
  return lines;
}

// Il nome dello Stato nella lingua della pagina, come su /europa (countryName in europe-lead.ts):
// EL è il codice Eurostat della Grecia, GR quello ISO che il browser conosce. Scritto qui per non
// portare sulla pagina il modello europeo intero per una riga.
export function stateName(locale: string, geo: string): string {
  return new Intl.DisplayNames([locale], { type: "region" }).of(geo === "EL" ? "GR" : geo) ?? geo;
}

// --- le risposte delle schede --------------------------------------------------------------------

// Scheda 1, «Come cambia la disuguaglianza dei redditi?»: l'indice di Gini dell'anno scelto.
export function giniFigure(t: Translate, format: NumberFormat, year: number, value: number | null): CardFigure {
  return {
    label: t`${year}, indice di Gini del reddito in Italia`,
    value: value === null ? t`n.d.` : format.format(value),
    note: value === null ? t`Eurostat non pubblica questo dato per il ${year}.` : ""
  };
}

// L'indice cambiato dal primo anno della serie: la prima scheda non ripete la cifra della frase
// d'apertura (vedi pensionsChangeFigure in leads.ts). In punti, calcolo del portale.
export function giniChangeFigure(t: Translate, format: NumberFormat, firstYear: number, year: number, delta: number): CardFigure {
  return {
    label: t`Dal ${firstYear} al ${year}, indice di Gini del reddito in Italia`,
    value: signedPoints(t, format, delta),
    note: t`calcolo del portale sulle cifre pubblicate da Eurostat`
  };
}

export function giniCardFigure(t: Translate, locale: string, data: InequalitySnapshot): CardFigure | null {
  const first = data.gini.italy[0];
  const latest = data.gini.italy.at(-1);
  if (first === undefined || latest === undefined) return null;
  const format = inequalityFormat(locale);
  return first.year === latest.year
    ? giniFigure(t, format, latest.year, latest.value)
    : giniChangeFigure(t, format, first.year, latest.year, gapPoints(latest.value, first.value));
}

// Scheda 2, «Quante persone su 100 sono a rischio di povertà?»: la quota dell'anno scelto, come la pubblica
// Eurostat (non è un calcolo del portale).
export function povertyFigure(t: Translate, format: NumberFormat, year: number, value: number | null): CardFigure {
  return {
    label: t`${year}, persone a rischio di povertà in Italia`,
    value: value === null ? t`n.d.` : `${format.format(value)}%`,
    note: value === null ? t`Eurostat non pubblica questo dato per il ${year}.` : ""
  };
}

export function povertyCardFigure(t: Translate, locale: string, data: InequalitySnapshot): CardFigure | null {
  const latest = data.poverty.italy.at(-1);
  return latest === undefined ? null : povertyFigure(t, inequalityFormat(locale), latest.year, latest.value);
}

// Il numero ordinale della posizione: «6ª» in italiano (la posizione), «6th» in inglese, con il
// suffisso scelto dalle regole ordinali della lingua (1st, 2nd, 3rd, 11th, 22nd).
export function rankOrdinal(locale: string, rank: number): string {
  if (locale.startsWith("it")) return `${rank}ª`;
  const rule = new Intl.PluralRules(locale, { type: "ordinal" }).select(rank);
  const suffix = rule === "one" ? "st" : rule === "two" ? "nd" : rule === "few" ? "rd" : "th";
  return `${rank}${suffix}`;
}

// Scheda 3, «Dove sta l'Italia fra i 27 Stati UE?»: la posizione dell'Italia nell'anno scelto,
// calcolo del portale sui valori Eurostat. null quando l'Italia quell'anno non ha il dato. Con un
// altro Stato alla stessa cifra la risposta lo dice («8ª su 27, a pari merito»): nel 2023 Italia e
// Spagna hanno tutte e due 31,5.
export function rankFigure(t: Translate, locale: string, ranking: InequalityRanking): CardFigure {
  const italy = ranking.rows.find(row => row.geo === ITALY);
  const count = ranking.rows.length;
  return {
    label: t`${ranking.year}, posizione dell’Italia per indice di Gini`,
    value:
      italy === undefined
        ? t`n.d.`
        : italy.tied
          ? t`${rankOrdinal(locale, italy.rank)} su ${count}, a pari merito`
          : t`${rankOrdinal(locale, italy.rank)} su ${count}`,
    note: italy === undefined ? t`Eurostat non pubblica questo dato per il ${ranking.year}.` : ""
  };
}

export function rankCardFigure(t: Translate, locale: string, data: InequalitySnapshot): CardFigure | null {
  const year = rankingYears(data).at(-1);
  return year === undefined ? null : rankFigure(t, locale, giniRanking(data, year));
}

// La didascalia della classifica: che cosa vuol dire primo, e chi ha fatto le posizioni.
export function rankingCaption(t: Translate, year: number): string {
  return t`Indice di Gini ${year}: primo è lo Stato con i redditi più diseguali, non il peggiore. Posizioni: calcolo del portale.`;
}

export function rankingCardCaption(t: Translate, data: InequalitySnapshot): string | null {
  const year = rankingYears(data).at(-1);
  return year === undefined ? null : rankingCaption(t, year);
}

// La differenza con il segno, per la tabella e la riga di lettura: «+1,8 punti», «−0,4 punti».
export function signedPoints(t: Translate, format: NumberFormat, gap: number): string {
  const sign = gap > 0 ? "+" : gap < 0 ? MINUS : "";
  return t`${sign}${format.format(Math.abs(gap))}\u00a0punti`;
}

// --- la frase d'apertura -------------------------------------------------------------------------

// La risposta in cima alla pagina: l'indice di Gini dell'Italia nell'ultimo anno che ha anche
// l'UE-27, e il confronto in parole. null senza un anno comune: la frase non si scrive senza numeri.
export function inequalityLead(t: Translate, locale: string, data: InequalitySnapshot): string | null {
  const year = latestCommonYear(data.gini.italy, data.gini.eu27);
  const italy = year === null ? null : pointAt(data.gini.italy, year);
  const union = year === null ? null : pointAt(data.gini.eu27, year);
  if (year === null || italy === null || union === null) return null;
  const format = inequalityFormat(locale);
  const gap = gapPoints(italy.value, union.value);
  const comparison =
    gap > 0
      ? t`più alto del dato dell’UE-27 (${format.format(union.value)})`
      : gap < 0
        ? t`più basso del dato dell’UE-27 (${format.format(union.value)})`
        : t`uguale al dato dell’UE-27`;
  // L'anno è quello dell'indagine; i redditi sono dell'anno prima (Eurostat, ilc_sieusilc, punto 5):
  // la frase lo dice una volta, perché «nel 2025» da solo si leggerebbe come redditi del 2025.
  return t`Nel ${year} (redditi del ${year - 1}) l’indice di Gini dell’Italia è ${format.format(italy.value)}: ${comparison}.`;
}
