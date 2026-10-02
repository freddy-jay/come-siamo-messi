// Il modello puro di /lavoro, /crescita e /pressione-fiscale: periodi, governi, le parole dei
// numeri e le frasi d'apertura. Niente DOM e niente stato: lo usano come-va.ts nel browser,
// scripts/build-leads.ts per scrivere la frase nell'HTML (D33) e i test. La frase scritta
// nell'HTML e quella riscritta nel browser escono così dalla stessa funzione.
import { must } from "./errors.ts";
import { numberFormat, type NumberFormat } from "./text.ts";
import type { CardFigure } from "./leads.ts";
import type { ComeVaSnapshot, Government, Translate } from "./types.ts";

// Un trimestre o un anno della serie, con gli estremi in millisecondi: start e end delimitano
// il periodo, mid è il punto in cui la serie lo disegna.
export interface Period {
  readonly key: string;
  readonly year: number;
  readonly quarter: number | null;
  readonly start: number;
  readonly end: number;
  readonly mid: number;
}

// Il tratto di un governo dentro la serie: base è l'indice del punto zero, end l'ultimo
// periodo attribuito, truncated dice che la serie comincia dopo l'insediamento.
export interface GovernmentSpan {
  readonly base: number;
  readonly end: number;
  readonly truncated: boolean;
}

// La frase d'apertura in tre parti: il governo e il periodo in tondo, poi la risposta sull'Italia
// in grassetto (D9: in grassetto solo la risposta, non tutta la frase), poi il confronto con la
// UE-27, in tondo.
export interface Lead {
  readonly intro: string;
  readonly answer: string;
  readonly more: string;
}

// La variazione percentuale del PIL durante un governo, con l'indice dell'ultimo periodo
// davvero pubblicato (le serie dei paesi non finiscono tutte lo stesso trimestre).
export interface GdpChange {
  readonly value: number;
  readonly end: number;
}

// I due livelli di pressione fiscale fra cui il portale calcola la differenza in punti.
export interface TaxChange {
  readonly from: number;
  readonly to: number;
  readonly end: number;
}

export const DAY = 864e5;
export const date = (text: string): number => Date.parse(`${text}T00:00:00Z`);

// --- periodi e governi (puri, testati) -------------------------------------------------------
export function quarterPeriod(quarter: string): Period {
  const [year, n] = quarter.split("-Q").map(Number);
  const start = must(year, `anno del trimestre ${quarter}`);
  const index = must(n, `numero del trimestre ${quarter}`);
  const month = (index - 1) * 3;
  return {
    key: quarter,
    year: start,
    quarter: index,
    start: Date.UTC(start, month, 1),
    end: Date.UTC(start, month + 3, 1),
    mid: Date.UTC(start, month + 1, 15)
  };
}
export function yearPeriod(value: string | number): Period {
  const year = Number(value);
  return { key: String(year), year, quarter: null, start: Date.UTC(year, 0, 1), end: Date.UTC(year + 1, 0, 1), mid: Date.UTC(year, 6, 1) };
}
// Ogni periodo va al governo rimasto in carica per più giorni al suo interno: la stessa
// regola con cui analyses.json assegna gli anni di bilancio.
export function governmentFor(governments: readonly Government[], period: Period): Government | null {
  let best: Government | null = null,
    days = 0;
  for (const government of governments) {
    const start = Math.max(period.start, date(government.start));
    const end = Math.min(period.end, government.end ? date(government.end) : Infinity);
    if (end - start > days) {
      days = end - start;
      best = government;
    }
  }
  return best;
}
// Il tratto di un governo nella serie: il primo periodo attribuito, il punto zero (il periodo
// precedente, l'ultimo concluso prima dell'insediamento) e l'ultimo periodo attribuito.
export function governmentSpan(governments: readonly Government[], periods: readonly Period[], government: Government | undefined): GovernmentSpan | null {
  let first = -1,
    end = -1;
  periods.forEach((period, index) => {
    if (governmentFor(governments, period) === government) {
      if (first < 0) first = index;
      end = index;
    }
  });
  if (first < 0) return null;
  return { base: Math.max(first - 1, 0), end, truncated: first === 0 };
}
export const governmentAt = (governments: readonly Government[], time: number): Government | null =>
  governments.find(government => time >= date(government.start) && (government.end ? time < date(government.end) : true)) ?? null;
// L'ultimo periodo pubblicato di una serie, fino a end (−1 se non ce n'è). Le serie dei paesi non
// finiscono insieme: la pressione fiscale italiana ha già il 2025, la UE-27 si ferma al 2024.
// Ogni paese arriva al suo ultimo dato e la tessera ne dice gli anni: tagliare tutti all'ultimo
// anno comune toglieva dalla risposta il dato italiano più recente (42,4% nel 2024 invece di
// 43,1% nel 2025). test/come-va.test.ts lo tiene fermo.
export function lastObservedIndex(values: readonly (number | null)[], end: number): number {
  let index = end;
  while (index >= 0 && values[index] == null) index -= 1;
  return index;
}

// --- le parole dei numeri ----------------------------------------------------------------------
// I formattatori e le frasi brevi delle tre pagine, con la lingua passata da chi chiama.
export interface ComeVaWords {
  readonly one: NumberFormat;
  readonly whole: NumberFormat;
  readonly tick: NumberFormat;
  readonly sign: (value: number) => string;
  readonly people: (value: number) => string;
  readonly peopleDelta: (value: number) => string;
  readonly axisPeople: (value: number) => string;
  readonly percent: (value: number) => string;
  readonly percentDelta: (value: number) => string;
  readonly periodLabel: (period: Period) => string;
  readonly glossedPeriod: (period: Period) => string;
  readonly governmentName: (government: Government) => string;
  readonly ofArticle: (value: number) => string;
  readonly fromPercent: (value: number) => string;
  readonly toPercent: (value: number) => string;
}

export function comeVaWords(t: Translate, locale: string): ComeVaWords {
  const number = (digits: number): NumberFormat => numberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const one = number(1),
    whole = number(0),
    // Le tacche: interi quando lo sono, un decimale quando serve ("97,5", mai "97.5").
    tick = numberFormat(locale, { maximumFractionDigits: 1 });
  const sign = (value: number): string => (value > 0 ? "+" : value < 0 ? "−" : "±");
  const people = (value: number): string =>
    Math.abs(value) >= 1000 ? t`${one.format(Math.abs(value) / 1000)}\u00a0mln` : t`${whole.format(Math.abs(value))}\u00a0mila`;
  const percent = (value: number): string => `${one.format(value)}%`;
  const periodLabel = (period: Period): string => (period.quarter ? t`T${period.quarter} ${period.year}` : String(period.year));
  // L'articolo segue la pronuncia del numero: «dallo 0,9%», «dall’8%», «dal 41,7%», e così «al» e
  // «del». In inglese resta il numero e la preposizione sta nella traduzione.
  const elided = (value: number): "o" | "elided" | "plain" => {
    const n = Math.floor(Math.abs(value));
    if (n === 0) return "o";
    return n === 1 || n === 8 || n === 11 || (n >= 80 && n <= 89) || (n >= 800 && n <= 899) ? "elided" : "plain";
  };
  const articled = (value: number, forms: readonly [string, string, string]): string => {
    if (!locale.startsWith("it")) return percent(value);
    const kind = elided(value);
    return `${kind === "o" ? forms[0] : kind === "elided" ? forms[1] : forms[2]}${percent(value)}`;
  };
  return {
    one,
    whole,
    tick,
    sign,
    people,
    peopleDelta: value => `${sign(value)}${people(value)}`,
    axisPeople: value => (Math.abs(value) >= 1000 ? t`${tick.format(value / 1000)}\u00a0mln` : t`${whole.format(value)}\u00a0mila`),
    percent,
    percentDelta: value => `${sign(value)}${one.format(Math.abs(value))}%`,
    periodLabel,
    // «T3 2022» spiegato la prima volta che si incontra, nella frase d'apertura.
    glossedPeriod: period => {
      switch (period.quarter) {
        case 1:
          return t`${periodLabel(period)} (il primo trimestre, da gennaio a marzo)`;
        case 2:
          return t`${periodLabel(period)} (il secondo trimestre, da aprile a giugno)`;
        case 3:
          return t`${periodLabel(period)} (il terzo trimestre, da luglio a settembre)`;
        case 4:
          return t`${periodLabel(period)} (il quarto trimestre, da ottobre a dicembre)`;
        case null:
        default:
          return periodLabel(period);
      }
    },
    governmentName: government => t`governo ${government.name}`,
    ofArticle: value => {
      if (!locale.startsWith("it")) return "";
      const kind = elided(value);
      return kind === "o" ? "dello " : kind === "elided" ? "dell’" : "del ";
    },
    fromPercent: value => articled(value, ["dallo ", "dall’", "dal "]),
    toPercent: value => articled(value, ["allo ", "all’", "al "])
  };
}

// --- i calcoli delle risposte --------------------------------------------------------------------
export function gdpChange(snapshot: ComeVaSnapshot, geo: string, span: GovernmentSpan): GdpChange | null {
  const values = must(snapshot.gdp.series[geo], `serie del PIL del paese ${geo}`);
  const end = lastObservedIndex(values, span.end),
    base = values[span.base];
  return end >= 0 && base != null ? { value: (must(values[end], `PIL del paese ${geo}`) / base - 1) * 100, end } : null;
}

export function taxChange(snapshot: ComeVaSnapshot, geo: string, span: GovernmentSpan): TaxChange | null {
  const values = must(snapshot.taxes.series[geo], `serie della pressione fiscale del paese ${geo}`);
  const end = lastObservedIndex(values, span.end),
    base = values[span.base];
  return end >= span.base && base != null ? { from: base, to: must(values[end], `pressione fiscale del paese ${geo}`), end } : null;
}

// Il governo di cui parla la frase: quello scelto, o l'ultimo della cronologia (in carica).
function chosen(snapshot: ComeVaSnapshot, governmentId: string | null): Government {
  return snapshot.governments.find(item => item.id === governmentId) ?? must(snapshot.governments.at(-1), "ultimo governo della cronologia");
}

// --- le frasi d'apertura ------------------------------------------------------------------------
// /lavoro: di quanto sono cambiati occupati, disoccupati e inattivi durante il governo.
export function labourLead(t: Translate, locale: string, snapshot: ComeVaSnapshot, governmentId: string | null = null): Lead | null {
  const words = comeVaWords(t, locale);
  const L = snapshot.labour,
    periods = L.quarters.map(quarterPeriod);
  const government = chosen(snapshot, governmentId);
  const span = governmentSpan(snapshot.governments, periods, government);
  if (!span) return null;
  const delta = (key: "employed" | "unemployed" | "inactive"): number =>
    must(L[key][span.end], `${key} all'ultimo periodo`) - must(L[key][span.base], `${key} al punto zero`);
  const say = (value: number, still: string): string => (value > 0 ? t`${words.people(value)} in più` : value < 0 ? t`${words.people(value)} in meno` : still);
  const range = t`dal ${words.glossedPeriod(must(periods[span.base], "punto zero"))} al ${words.periodLabel(must(periods[span.end], "ultimo periodo"))}`;
  return {
    intro: t`Con il ${words.governmentName(government)}, ${range},`,
    answer: t`gli occupati sono ${say(delta("employed"), t`rimasti fermi`)}, i disoccupati ${say(delta("unemployed"), t`fermi`)} e gli inattivi ${say(delta("inactive"), t`fermi`)}.`,
    more: ""
  };
}

// /crescita: di quanto è cresciuto il PIL italiano durante il governo, e la media UE-27.
export function growthLead(t: Translate, locale: string, snapshot: ComeVaSnapshot, governmentId: string | null = null): Lead | null {
  const words = comeVaWords(t, locale);
  const periods = snapshot.gdp.quarters.map(quarterPeriod);
  const government = chosen(snapshot, governmentId);
  const span = governmentSpan(snapshot.governments, periods, government);
  if (!span) return null;
  const it = gdpChange(snapshot, "IT", span),
    eu = gdpChange(snapshot, "EU27_2020", span);
  if (!it) return null;
  const grew = (value: number): string =>
    value > 0
      ? t`è cresciuto ${words.ofArticle(value)}${words.percent(Math.abs(value))}`
      : value < 0
        ? t`è calato ${words.ofArticle(value)}${words.percent(Math.abs(value))}`
        : t`è rimasto fermo`;
  const grewF = (value: number): string =>
    value > 0
      ? t`è cresciuta ${words.ofArticle(value)}${words.percent(Math.abs(value))}`
      : value < 0
        ? t`è calata ${words.ofArticle(value)}${words.percent(Math.abs(value))}`
        : t`è rimasta ferma`;
  const range = t`dal ${words.glossedPeriod(must(periods[span.base], "punto zero"))} al ${words.periodLabel(must(periods[it.end], "ultimo periodo"))}`;
  const intro = t`${range}, con il ${words.governmentName(government)},`;
  // Se la serie europea finisce in un altro trimestre lo si dice: la stessa frase farebbe
  // passare per stesso periodo un confronto sbilanciato.
  const more = !eu
    ? ""
    : eu.end === it.end
      ? t`Nello stesso periodo la media UE-27 ${grewF(eu.value)}.`
      : t`La media UE-27, fino al ${words.periodLabel(must(periods[eu.end], "ultimo periodo UE"))}, ${grewF(eu.value)}.`;
  return { intro: `${intro.charAt(0).toLocaleUpperCase(locale)}${intro.slice(1)}`, answer: t`il PIL italiano ${grew(it.value)}.`, more };
}

// /pressione-fiscale: da quanto a quanto è passata la pressione fiscale durante il governo, in
// «punti percentuali» la prima volta (D36), e la UE-27.
export function taxLead(t: Translate, locale: string, snapshot: ComeVaSnapshot, governmentId: string | null = null): Lead | null {
  const words = comeVaWords(t, locale);
  const periods = snapshot.taxes.years.map(yearPeriod);
  const government = chosen(snapshot, governmentId);
  const span = governmentSpan(snapshot.governments, periods, government);
  if (!span) return null;
  const it = taxChange(snapshot, "IT", span),
    eu = taxChange(snapshot, "EU27_2020", span);
  if (!it) return null;
  const diff = it.to - it.from;
  const move =
    diff > 0
      ? t`${words.one.format(Math.abs(diff))}\u00a0punti percentuali in più`
      : diff < 0
        ? t`${words.one.format(Math.abs(diff))}\u00a0punti percentuali in meno`
        : t`invariata`;
  const startYear = must(periods[span.base], "punto zero").year;
  return {
    intro: t`Con il ${words.governmentName(government)} la pressione fiscale è passata ${words.fromPercent(it.from)} del ${startYear}`,
    answer: t`${words.toPercent(it.to)} del ${must(periods[it.end], "ultimo anno").year}: ${move}.`,
    more: eu
      ? t`Nella UE-27 è passata ${words.fromPercent(eu.from)} del ${startYear} ${words.toPercent(eu.to)} del ${must(periods[eu.end], "ultimo anno").year}.`
      : ""
  };
}

// --- la risposta della scheda --------------------------------------------------------------------
// La cifra grande della scheda (answer) e quelle di contorno (readout), per un governo. Le usa
// come-va.ts a ogni scelta e scripts/build-leads.ts, che le scrive nell'HTML per la prima resa (il
// governo in carica, tutte le linee accese): la scheda arrivava intera solo con il JSON.
export interface ComeVaFigures {
  readonly answer: CardFigure | null;
  readonly readout: readonly CardFigure[];
}

// shown: la linea di quel paese è nel grafico? Se la pastiglia l'ha spenta, la cifra lo dice.
export type ShownLine = (geo: string) => boolean;

const allShown: ShownLine = () => true;

// /lavoro: gli occupati in testa, disoccupati e inattivi di contorno. Accanto al numero la
// variazione in percentuale: +987 mila e −804 mila valgono +4,4% e −39,1% di basi molto diverse
// (sempre positive, quindi la percentuale è lecita).
export function labourFigures(t: Translate, locale: string, snapshot: ComeVaSnapshot, governmentId: string | null = null): ComeVaFigures {
  const words = comeVaWords(t, locale);
  const L = snapshot.labour,
    periods = L.quarters.map(quarterPeriod);
  const government = chosen(snapshot, governmentId);
  const span = governmentSpan(snapshot.governments, periods, government);
  if (!span) return { answer: null, readout: [] };
  const figure = (key: "employed" | "unemployed" | "inactive", label: string): CardFigure => {
    const base = must(L[key][span.base], `${key} al punto zero`),
      delta = must(L[key][span.end], `${key} all'ultimo periodo`) - base;
    const share = base > 0 ? `${words.percentDelta((delta / base) * 100)} · ` : "";
    return { label, value: words.peopleDelta(delta), note: `${share}${t`calcolo del portale sui livelli di Eurostat`}` };
  };
  const when = t`dal ${words.periodLabel(must(periods[span.base], "punto zero"))} al ${words.periodLabel(must(periods[span.end], "ultimo periodo"))}`;
  return {
    answer: figure("employed", t`Occupati durante il ${words.governmentName(government)}, ${when}`),
    readout: [figure("unemployed", t`Disoccupati`), figure("inactive", t`Inattivi`)]
  };
}

// /crescita: la risposta è l'Italia; la UE-27 è la cifra di contorno, con il suo periodo: se la serie
// europea finisce in un altro trimestre, il periodo lo dice invece di far passare per stesso
// periodo un confronto sbilanciato.
export function growthFigures(
  t: Translate,
  locale: string,
  snapshot: ComeVaSnapshot,
  governmentId: string | null = null,
  shown: ShownLine = allShown
): ComeVaFigures {
  const words = comeVaWords(t, locale);
  const periods = snapshot.gdp.quarters.map(quarterPeriod);
  const government = chosen(snapshot, governmentId);
  const span = governmentSpan(snapshot.governments, periods, government);
  if (!span) return { answer: null, readout: [] };
  const it = gdpChange(snapshot, "IT", span),
    eu = gdpChange(snapshot, "EU27_2020", span);
  const range = (end: number): string =>
    t`dal ${words.periodLabel(must(periods[span.base], "punto zero"))} al ${words.periodLabel(must(periods[end], "ultimo periodo"))}`;
  const off = (geo: string): string => (shown(geo) ? "" : ` · ${t`linea spenta nel grafico`}`);
  return {
    answer: it
      ? {
          label: t`Italia, durante il ${words.governmentName(government)}, ${range(it.end)}`,
          value: words.percentDelta(it.value),
          note: `${t`variazione del PIL: calcolo del portale sull’indice di Eurostat`}${off("IT")}`
        }
      : null,
    readout: eu ? [{ label: t`UE-27, stesso calcolo`, value: words.percentDelta(eu.value), note: `${range(eu.end)}${off("EU27_2020")}` }] : []
  };
}

// /pressione-fiscale: ogni cifra porta i propri anni. L'etichetta "stesso periodo" era falsa:
// l'Italia arriva al 2025, la UE-27 si ferma al 2024, e l'anno in più raddoppiava il divario. Il
// numero grande è la differenza in punti; «punti percentuali» sta nella frase in testa alla pagina,
// la prima volta, qui basta «punti».
export function taxFigures(
  t: Translate,
  locale: string,
  snapshot: ComeVaSnapshot,
  governmentId: string | null = null,
  shown: ShownLine = allShown
): ComeVaFigures {
  const words = comeVaWords(t, locale);
  const periods = snapshot.taxes.years.map(yearPeriod);
  const government = chosen(snapshot, governmentId);
  const span = governmentSpan(snapshot.governments, periods, government);
  if (!span) return { answer: null, readout: [] };
  const figure = (geo: "IT" | "EU27_2020"): CardFigure | null => {
    const item = taxChange(snapshot, geo, span);
    if (!item) return null;
    const diff = item.to - item.from;
    const notes = [
      t`${words.fromPercent(item.from)} del ${must(periods[span.base], "punto zero").year} ${words.toPercent(item.to)} del ${must(periods[item.end], "ultimo anno").year}`,
      geo === "IT" ? t`differenza calcolata dal portale` : "",
      shown(geo) ? "" : t`linea spenta nel grafico`
    ].filter(Boolean);
    return {
      label: geo === "IT" ? t`Italia, durante il ${words.governmentName(government)}` : t`UE-27`,
      value: diff === 0 ? t`invariata` : t`${words.sign(diff)}${words.one.format(Math.abs(diff))}\u00a0punti`,
      note: notes.join(" · ")
    };
  };
  const eu = figure("EU27_2020");
  return { answer: figure("IT"), readout: eu ? [eu] : [] };
}
