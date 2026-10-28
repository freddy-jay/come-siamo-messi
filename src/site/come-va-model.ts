// Il modello puro di /lavoro, /crescita e /pressione-fiscale: periodi, governi, le parole dei
// numeri e le frasi d'apertura. Niente DOM e niente stato: lo usano come-va.ts nel browser,
// scripts/build-leads.ts per scrivere la frase nell'HTML (D33) e i test. La frase scritta
// nell'HTML e quella riscritta nel browser escono così dalla stessa funzione.
import { assertNever, must } from "./errors.ts";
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
// finiscono insieme: la pressione fiscale italiana ha già il 2025, la UE-27 si ferma al 2024. Ogni
// linea del grafico arriva al suo ultimo dato; il confronto fra due paesi usa invece sharedEnd.
export function lastObservedIndex(values: readonly (number | null)[], end: number): number {
  let index = end;
  while (index >= 0 && values[index] == null) index -= 1;
  return index;
}
// L'ultimo periodo in cui tutte le serie confrontate hanno un dato, fino a end (−1 se una non ne
// ha). Il confronto Italia-UE-27 di /pressione-fiscale si fa sugli stessi anni (D38): prima l'Italia
// arrivava al 2025 e la UE-27 al 2024, e l'anno in più cambiava il divario.
export function sharedEnd(lines: readonly (readonly (number | null)[])[], end: number): number {
  return lines.length ? Math.min(...lines.map(line => lastObservedIndex(line, end))) : -1;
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
  // Si guarda il numero come verrà scritto, a un decimale: 0,96 si legge «1,0» e vuole «dall’1,0%»,
  // non «dallo».
  const elided = (value: number): "o" | "elided" | "plain" => {
    const n = Math.floor(Math.round(Math.abs(value) * 10) / 10);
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

// until: l'ultimo periodo da guardare, di solito la fine del governo; per il confronto con la UE-27
// l'ultimo anno che hanno tutti e due (taxComparisonEnd).
export function taxChange(snapshot: ComeVaSnapshot, geo: string, span: GovernmentSpan, until: number = span.end): TaxChange | null {
  const values = must(snapshot.taxes.series[geo], `serie della pressione fiscale del paese ${geo}`);
  const end = lastObservedIndex(values, until),
    base = values[span.base];
  return end > span.base && base != null ? { from: base, to: must(values[end], `pressione fiscale del paese ${geo}`), end } : null;
}

// L'ultimo anno del confronto Italia-UE-27 dentro un governo: quello che hanno tutti e due. Se la
// UE-27 non ha dati nel tratto, l'Italia arriva al suo ultimo anno e il confronto non c'è.
export function taxComparisonEnd(snapshot: ComeVaSnapshot, span: GovernmentSpan): number {
  const lines = ["IT", "EU27_2020"].map(geo => must(snapshot.taxes.series[geo], `serie della pressione fiscale del paese ${geo}`));
  const end = sharedEnd(lines, span.end);
  return end > span.base ? end : span.end;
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
  return {
    intro: `${intro.charAt(0).toLocaleUpperCase(locale)}${intro.slice(1)}`,
    answer: t`il PIL italiano (prodotto interno lordo: il valore di tutto ciò che il paese produce) ${grew(it.value)}.`,
    more
  };
}

// /pressione-fiscale: da quanto a quanto è passata la pressione fiscale durante il governo, in
// «punti percentuali» la prima volta (D36), e la UE-27.
export function taxLead(t: Translate, locale: string, snapshot: ComeVaSnapshot, governmentId: string | null = null): Lead | null {
  const words = comeVaWords(t, locale);
  const periods = snapshot.taxes.years.map(yearPeriod);
  const government = chosen(snapshot, governmentId);
  const span = governmentSpan(snapshot.governments, periods, government);
  if (!span) return null;
  const until = taxComparisonEnd(snapshot, span);
  const it = taxChange(snapshot, "IT", span, until),
    eu = taxChange(snapshot, "EU27_2020", span, until);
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
    more:
      eu?.end === it.end
        ? t`Nella UE-27, negli stessi anni, ${words.fromPercent(eu.from)} ${words.toPercent(eu.to)}: il ${must(periods[it.end], "ultimo anno").year} è l’ultimo anno con i dati di tutti e due.`
        : ""
  };
}

// --- la didascalia della scheda ------------------------------------------------------------------
// Una riga sotto il grafico (D38): che cosa è disegnato, chi l'ha calcolato, il limite principale.
// Esce da qui perché scripts/build-leads.ts la scriva nell'HTML per la prima resa, uguale a quella
// che come-va.ts riscrive a ogni governo scelto.

// /crescita: come leggere l'indice ricalcolato, con un esempio fisso (105 vuol dire +5%).
export function growthCaption(t: Translate, snapshot: ComeVaSnapshot, governmentId: string | null = null): string | null {
  const periods = snapshot.gdp.quarters.map(quarterPeriod);
  const span = governmentSpan(snapshot.governments, periods, chosen(snapshot, governmentId));
  if (!span) return null;
  // L'esempio è fisso (105 vuol dire +5%): la cifra vera sta già nella risposta e in fondo alla linea,
  // e una terza volta nella stessa scheda era troppo (SITO-74).
  const start = span.truncated
    ? t`Ogni linea parte da 100 al primo trimestre disponibile: 105 vuol dire +5%.`
    : t`Ogni linea parte da 100 all’inizio del governo scelto: 105 vuol dire +5%.`;
  return `${start} ${t`Indice ricalcolato dal portale sul PIL Eurostat a prezzi costanti.`}`;
}

// /pressione-fiscale: Italia e UE-27 fino all'ultimo anno che hanno tutti e due, e l'anno italiano
// in più quando c'è.
export function taxCaption(t: Translate, snapshot: ComeVaSnapshot, governmentId: string | null = null): string | null {
  const periods = snapshot.taxes.years.map(yearPeriod);
  const span = governmentSpan(snapshot.governments, periods, chosen(snapshot, governmentId));
  if (!span) return null;
  const end = taxComparisonEnd(snapshot, span);
  const italyLast = lastObservedIndex(must(snapshot.taxes.series["IT"], "pressione fiscale dell'Italia"), span.end);
  const endYear = must(periods[end], "ultimo anno del confronto").year;
  const extra = italyLast > end ? ` ${t`Il ${must(periods[italyLast], "ultimo anno dell'Italia").year} italiano è nei dettagli.`}` : "";
  return `${t`Tasse e contributi in % del PIL (Eurostat); la differenza in punti è del portale. Italia e UE-27 fino al ${endYear}, ultimo anno con i dati di tutte e due.`}${extra}`;
}

// --- la risposta della scheda --------------------------------------------------------------------
// La cifra grande della scheda (answer) e quelle di contorno (readout), per un governo. Le usa
// come-va.ts a ogni scelta e scripts/build-leads.ts, che le scrive nell'HTML per la prima resa (il
// governo in carica, tutte le linee accese): la scheda arrivava intera solo con il JSON.
export interface ComeVaFigures {
  readonly answer: CardFigure | null;
  readonly readout: readonly CardFigure[];
}

// Le tre serie di /lavoro: la chiave è anche il nome del campo dello snapshot.
export type LabourKey = "employed" | "unemployed" | "inactive";
export const LABOUR_KEYS: readonly LabourKey[] = ["employed", "unemployed", "inactive"];

// Il nome di una serie di /lavoro, come lo dice la scheda.
export function labourName(t: Translate, key: LabourKey): string {
  switch (key) {
    case "employed":
      return t`Occupati`;
    case "unemployed":
      return t`Disoccupati`;
    case "inactive":
      return t`Inattivi`;
    default:
      return assertNever(key, "serie di /lavoro");
  }
}

// /lavoro: la risposta è la serie scelta nella scheda (gli occupati alla prima resa), le altre due
// di contorno. Nella nota la variazione in percentuale: +987 mila e −804 mila valgono +4,4% e
// −39,1% di basi molto diverse (sempre positive, quindi la percentuale è lecita).
export function labourFigures(
  t: Translate,
  locale: string,
  snapshot: ComeVaSnapshot,
  governmentId: string | null = null,
  key: LabourKey = "employed"
): ComeVaFigures {
  const words = comeVaWords(t, locale);
  const L = snapshot.labour,
    periods = L.quarters.map(quarterPeriod);
  const government = chosen(snapshot, governmentId);
  const span = governmentSpan(snapshot.governments, periods, government);
  if (!span) return { answer: null, readout: [] };
  const when = t`dal ${words.periodLabel(must(periods[span.base], "punto zero"))} al ${words.periodLabel(must(periods[span.end], "ultimo periodo"))}`;
  const figure = (item: LabourKey): CardFigure => {
    const base = must(L[item][span.base], `${item} al punto zero`),
      delta = must(L[item][span.end], `${item} all'ultimo periodo`) - base;
    return {
      label: t`${labourName(t, item)}, ${words.governmentName(government)}, ${when}`,
      value: words.peopleDelta(delta),
      note: base > 0 ? t`${words.percentDelta((delta / base) * 100)} rispetto al ${words.periodLabel(must(periods[span.base], "punto zero"))}` : ""
    };
  };
  return { answer: figure(key), readout: LABOUR_KEYS.filter(item => item !== key).map(figure) };
}

// La didascalia della scheda di /lavoro (D38): chi è contato, la fonte, il calcolo del portale e
// come si sceglie il governo (la prima scheda toccabile della pagina lo dice, guida 04).
export function labourCaption(t: Translate, key: LabourKey): string {
  const who =
    key === "employed"
      ? t`Occupati da 15 a 64 anni, dati Eurostat destagionalizzati.`
      : key === "unemployed"
        ? t`Disoccupati: chi non lavora e cerca lavoro (da 15 a 74 anni), dati Eurostat destagionalizzati.`
        : t`Inattivi: chi non lavora e non cerca lavoro (da 15 a 64 anni), dati Eurostat non destagionalizzati.`;
  // Sugli occupati il grafico porta anche la nota sul salto più ampio (chart-notes.ts): la riga dice
  // che anche quella è un calcolo del portale, in due righe a 390px (la scheda resta sotto i 660px);
  // «destagionalizzati» sta nel metodo dei dettagli.
  return key === "employed"
    ? t`Occupati 15-64 anni (Eurostat). Scegli una fascia per il governo; variazione e nota: calcolo del portale.`
    : `${who} ${t`Scegli la fascia di un governo; la variazione è un calcolo del portale.`}`;
}

// /crescita: la risposta è l'Italia; la UE-27 è la cifra di contorno, con il suo periodo: se la serie
// europea finisce in un altro trimestre, il periodo lo dice invece di far passare per stesso
// periodo un confronto sbilanciato.
export function growthFigures(t: Translate, locale: string, snapshot: ComeVaSnapshot, governmentId: string | null = null): ComeVaFigures {
  const words = comeVaWords(t, locale);
  const periods = snapshot.gdp.quarters.map(quarterPeriod);
  const government = chosen(snapshot, governmentId);
  const span = governmentSpan(snapshot.governments, periods, government);
  if (!span) return { answer: null, readout: [] };
  const it = gdpChange(snapshot, "IT", span),
    eu = gdpChange(snapshot, "EU27_2020", span);
  const range = (end: number): string =>
    t`dal ${words.periodLabel(must(periods[span.base], "punto zero"))} al ${words.periodLabel(must(periods[end], "ultimo periodo"))}`;
  // La scheda leggera (D38) ha etichetta e cifra; che la variazione sia un calcolo del portale lo
  // dice la didascalia sotto il grafico.
  return {
    answer: it ? { label: t`Italia, ${words.governmentName(government)}, ${range(it.end)}`, value: words.percentDelta(it.value), note: "" } : null,
    readout: eu ? [{ label: t`UE-27, stesso calcolo`, value: words.percentDelta(eu.value), note: range(eu.end) }] : []
  };
}

// /pressione-fiscale: Italia e UE-27 sugli stessi anni (D38), l'ultimo è quello che hanno tutti e
// due (taxComparisonEnd): prima l'Italia arrivava al 2025 e la UE-27 si fermava al 2024, e l'anno
// in più cambiava il divario. Il numero grande è la differenza in punti; «punti percentuali» sta
// nella frase in testa alla pagina, la prima volta, qui basta «punti».
export function taxFigures(t: Translate, locale: string, snapshot: ComeVaSnapshot, governmentId: string | null = null): ComeVaFigures {
  const words = comeVaWords(t, locale);
  const periods = snapshot.taxes.years.map(yearPeriod);
  const government = chosen(snapshot, governmentId);
  const span = governmentSpan(snapshot.governments, periods, government);
  if (!span) return { answer: null, readout: [] };
  const until = taxComparisonEnd(snapshot, span);
  const figure = (geo: "IT" | "EU27_2020"): CardFigure | null => {
    const item = taxChange(snapshot, geo, span, until);
    if (!item) return null;
    const diff = item.to - item.from;
    const years = t`dal ${must(periods[span.base], "punto zero").year} al ${must(periods[item.end], "ultimo anno").year}`;
    return {
      label: geo === "IT" ? t`Italia, ${words.governmentName(government)}, ${years}` : t`UE-27, ${years}`,
      value: diff === 0 ? t`invariata` : t`${words.sign(diff)}${words.one.format(Math.abs(diff))}\u00a0punti`,
      // Da quanto a quanto lo dice la frase d'apertura (D27: una cifra, un posto).
      note: ""
    };
  };
  const eu = figure("EU27_2020");
  return { answer: figure("IT"), readout: eu ? [eu] : [] };
}
