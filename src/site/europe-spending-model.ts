// «Dove spendiamo più e meno degli altri?»: la spesa pubblica italiana per funzione (COFOG, le dieci
// voci GF01-GF10 di Eurostat gov_10a_exp) contro la UE-27 e gli altri Stati, in % del PIL. Modello
// puro, senza DOM: lo usano la scheda (europe-spending.ts), scripts/build-leads.ts per scrivere la
// risposta nell'HTML e i test. Sta fuori da europe-model.ts perché quello è anche sul percorso
// critico delle pagine "Come va l'Italia?", che questa scheda non la mostrano.
//
// Che cosa è fonte e che cosa è calcolo: le quote sul PIL le pubblica Eurostat (PC_GDP, un decimale);
// lo scarto Italia meno UE-27, l'ordine delle voci e la voce più lontana sono calcoli del portale,
// fatti sulle cifre pubblicate e quindi mostrate (D29).
import { COUNTRIES, observation } from "./europe-model.ts";
import type { EuropeSeriesHolder } from "./europe-model.ts";
import { europeMetricNames } from "./europe-lead.ts";
import type { CardFigure } from "./leads.ts";
import { numberFormat } from "./text.ts";
import type { EuropeMetric, Translate } from "./types.ts";

// Le dieci funzioni COFOG, senza il totale: la scheda mette in fila le voci, non la somma.
export const SPENDING_FUNCTIONS = ["GF01", "GF02", "GF03", "GF04", "GF05", "GF06", "GF07", "GF08", "GF09", "GF10"] as const satisfies readonly EuropeMetric[];
export type SpendingFunction = (typeof SPENDING_FUNCTIONS)[number];

// Il riferimento: la UE a 27 nel suo complesso (un totale europeo, non la media dei paesi).
export const SPENDING_AGGREGATE = "EU27_2020";

const isFiniteNumber = (value: number | null): value is number => Number.isFinite(value);

// Un punto del grafico: un paese (o la UE-27) con la quota pubblicata e la sua segnalazione.
export interface SpendingDot {
  readonly geo: string;
  readonly value: number;
  readonly flag: string;
}

// Una riga: la funzione, l'Italia, la UE-27, lo scarto in punti (calcolo del portale) e gli altri
// Stati con un dato nello stesso anno; chi non ce l'ha sta in `missing`, mai come zero.
export interface SpendingRow {
  readonly fn: SpendingFunction;
  readonly italy: SpendingDot;
  readonly aggregate: SpendingDot;
  readonly gap: number;
  readonly others: readonly SpendingDot[];
  readonly missing: readonly string[];
}

export interface SpendingComparison {
  readonly year: number;
  readonly rows: readonly SpendingRow[];
}

// La cifra arrotondata come la pubblica Eurostat e come la mostra la pagina: un decimale. Lo scarto
// si calcola sulle cifre mostrate e si arrotonda una volta, così 21,3 − 19,6 fa 1,7 e non
// 1,6999999999999993, e l'ordine delle righe segue la cifra che il lettore vede.
const tenths = (value: number): number => Math.round(value * 10) / 10;

const dot = (snapshot: EuropeSeriesHolder, fn: SpendingFunction, geo: string, year: number): SpendingDot | null => {
  const cell = observation(snapshot, fn, "gdp", geo, year);
  return isFiniteNumber(cell.value) ? { geo, value: cell.value, flag: cell.flag } : null;
};

// L'anno della scheda: l'ultimo in cui l'Italia e la UE-27 hanno tutte e dieci le voci. Lo stesso
// anno per ogni paese: uno Stato che quell'anno non ha ancora pubblicato una voce non si disegna in
// quella riga (e i dettagli lo dicono), non si prende il suo anno prima.
export function spendingYear(snapshot: EuropeSeriesHolder): number | null {
  const years = new Set<number>();
  for (const fn of SPENDING_FUNCTIONS) for (const year of Object.keys(snapshot.series?.[fn]?.PC_GDP?.["IT"] ?? {})) years.add(Number(year));
  const complete = [...years]
    .filter(year => SPENDING_FUNCTIONS.every(fn => dot(snapshot, fn, "IT", year) !== null && dot(snapshot, fn, SPENDING_AGGREGATE, year) !== null))
    .sort((a, b) => a - b);
  return complete.at(-1) ?? null;
}

// Le righe, dalla voce in cui l'Italia sta più sopra la UE-27 a quella in cui sta più sotto. A pari
// scarto decide l'ordine dei codici COFOG, così l'ordine non cambia da un disegno all'altro.
export function spendingComparison(snapshot: EuropeSeriesHolder, year: number | null = spendingYear(snapshot)): SpendingComparison | null {
  if (year === null) return null;
  const rows: SpendingRow[] = [];
  for (const fn of SPENDING_FUNCTIONS) {
    const italy = dot(snapshot, fn, "IT", year);
    const aggregate = dot(snapshot, fn, SPENDING_AGGREGATE, year);
    if (italy === null || aggregate === null) return null;
    const others: SpendingDot[] = [];
    const missing: string[] = [];
    for (const geo of COUNTRIES) {
      if (geo === "IT") continue;
      const found = dot(snapshot, fn, geo, year);
      if (found) others.push(found);
      else missing.push(geo);
    }
    rows.push({ fn, italy, aggregate, gap: tenths(tenths(italy.value) - tenths(aggregate.value)), others, missing });
  }
  rows.sort((a, b) => b.gap - a.gap || SPENDING_FUNCTIONS.indexOf(a.fn) - SPENDING_FUNCTIONS.indexOf(b.fn));
  return { year, rows };
}

// La voce (o le voci, a pari merito) più lontana dalla UE-27, in valore assoluto. Fra uno scarto
// positivo e uno negativo della stessa misura vince quello positivo, che sta in cima al grafico.
export function largestSpendingGap(comparison: SpendingComparison): readonly SpendingRow[] {
  const widest = Math.max(...comparison.rows.map(row => Math.abs(row.gap)));
  const first = comparison.rows.find(row => Math.abs(row.gap) === widest);
  return first ? comparison.rows.filter(row => row.gap === first.gap) : [];
}

// Le cifre: quote con un decimale e il segno %, scarti con il segno (il meno vero, D25) e un decimale.
export interface SpendingFormatters {
  readonly share: (value: number) => string;
  readonly gap: (value: number) => string;
}

export function spendingFormatters(locale: string): SpendingFormatters {
  const share = numberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const gap = numberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: "exceptZero" });
  return { share: value => `${share.format(value)}%`, gap: value => gap.format(value) };
}

// "Sanità e istruzione": la prima voce con la maiuscola, le altre in minuscolo, unite da "e".
function joinNames(t: Translate, locale: string, names: readonly string[]): string {
  const [head, ...rest] = names;
  if (head === undefined) return "";
  if (!rest.length) return head;
  const lower = rest.map(name => name.toLocaleLowerCase(locale));
  return t`${[head, ...lower.slice(0, -1)].join(", ")} e ${lower.at(-1)}`;
}

// La frase d'apertura di /europa (D9: la risposta della prima scheda). In grassetto le due estremità:
// dove l'Italia spende di più rispetto alla UE-27 (lo scarto positivo più grande) e dove di meno (il
// più negativo), a pari merito tutte le voci; una parte manca se nessuna voce sta da quel lato. Dopo,
// chi ha calcolato gli scarti e dove sta la classifica. La scrive scripts/build-leads.ts nell'HTML, e
// la pagina (europe-spending.ts) la riscrive dallo snapshot appena arriva, se è diversa: come sulle
// altre pagine, la frase segue i dati e non l'HTML (SITO-03).
export function spendingLead(t: Translate, locale: string, comparison: SpendingComparison): { readonly answer: string; readonly context: string } | null {
  const names = europeMetricNames(t);
  const format = spendingFormatters(locale);
  const top = Math.max(...comparison.rows.map(row => row.gap));
  const bottom = Math.min(...comparison.rows.map(row => row.gap));
  const side = (gap: number): string => {
    const rows = comparison.rows.filter(row => row.gap === gap);
    return joinNames(
      t,
      locale,
      rows.map(row => names[row.fn].toLocaleLowerCase(locale))
    );
  };
  const many = (gap: number): boolean => comparison.rows.filter(row => row.gap === gap).length > 1;
  // PIL si scioglie la prima volta che compare nella pagina (AGENTS.md, punto 4): è qui, nella prima
  // cifra della frase d'apertura. La seconda cifra dice solo "punti".
  const more =
    top > 0
      ? many(top)
        ? t`più della UE-27 soprattutto in ${side(top)}, ${format.gap(top)}\u00a0punti percentuali di PIL ciascuna (prodotto interno lordo: il valore di tutto ciò che il paese produce)`
        : t`più della UE-27 soprattutto in ${side(top)}, ${format.gap(top)}\u00a0punti percentuali di PIL (prodotto interno lordo: il valore di tutto ciò che il paese produce)`
      : "";
  const lessAfterMore = many(bottom)
    ? t`meno soprattutto in ${side(bottom)}, ${format.gap(bottom)}\u00a0punti ciascuna`
    : t`meno soprattutto in ${side(bottom)}, ${format.gap(bottom)}\u00a0punti`;
  const lessAlone = many(bottom)
    ? t`meno soprattutto in ${side(bottom)}, ${format.gap(bottom)}\u00a0punti percentuali di PIL ciascuna (prodotto interno lordo: il valore di tutto ciò che il paese produce)`
    : t`meno soprattutto in ${side(bottom)}, ${format.gap(bottom)}\u00a0punti percentuali di PIL (prodotto interno lordo: il valore di tutto ciò che il paese produce)`;
  if (!more && bottom >= 0) return null;
  // Senza la parte "più" il riferimento alla UE-27 va scritto nella parte "meno".
  const answer = more
    ? bottom < 0
      ? t`Nel ${comparison.year} l’Italia spende ${more}, e ${lessAfterMore}.`
      : t`Nel ${comparison.year} l’Italia spende ${more}.`
    : t`Nel ${comparison.year} l’Italia spende rispetto alla UE-27 ${lessAlone}.`;
  return {
    answer,
    context: t`Scarti in punti di PIL: calcolo del portale su dati Eurostat. Più sotto, la classifica dei 27 Stati a partire dal debito pubblico.`
  };
}

// La risposta della scheda: l'anno e che cosa è la cifra nell'etichetta, la voce e lo scarto nella
// cifra. Lo scarto è un calcolo del portale e lo dice l'etichetta, accanto al numero.
export function spendingCardFigure(t: Translate, locale: string, comparison: SpendingComparison): CardFigure | null {
  const widest = largestSpendingGap(comparison);
  const head = widest[0];
  if (head === undefined) return null;
  // I nomi delle voci sono quelli del menu di /europa (europe-lead.ts), una copia sola.
  const names = europeMetricNames(t);
  const format = spendingFormatters(locale);
  const label =
    head.gap >= 0
      ? t`${comparison.year}, la voce più sopra la UE-27, in punti percentuali di PIL (calcolo del portale)`
      : t`${comparison.year}, la voce più sotto la UE-27, in punti percentuali di PIL (calcolo del portale)`;
  return {
    label,
    value: t`${joinNames(
      t,
      locale,
      widest.map(row => names[row.fn])
    )}: ${format.gap(head.gap)}\u00a0punti`,
    note: ""
  };
}

// La riga sotto il grafico (D38): che cosa è disegnato, l'anno, chi ha messo in fila le voci.
export function spendingCaption(t: Translate, comparison: SpendingComparison): string {
  // I punti vuoti si spiegano solo se ci sono: con i dati di oggi sono tutti provvisori (sigla «p»);
  // una sigla diversa (stimato, interruzione di serie) ha la sua frase, perché "provvisori" sarebbe falso.
  const flags = new Set(comparison.rows.flatMap(row => [row.italy, row.aggregate, ...row.others]).flatMap(dot => [...new Set(dot.flag.replaceAll(" ", ""))]));
  const hollow = !flags.size
    ? ""
    : [...flags].every(flag => flag === "p")
      ? t`I punti vuoti sono dati provvisori.`
      : t`I punti vuoti sono segnalati dalla fonte.`;
  return [
    t`Spesa pubblica in % del PIL nel ${comparison.year}, dati Eurostat; i punti chiari sono gli altri Stati. Voci in ordine di scarto dalla UE-27: calcolo del portale.`,
    hollow
  ]
    .filter(Boolean)
    .join(" ");
}
