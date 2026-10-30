// /pensioni sul modello A2 (CLAUDE.md, «Il modello A2»): «Quanto pesano le pensioni?» risposto con la
// spesa pensionistica in % del PIL dell'Italia e dell'UE-27 nello stesso anno, poi tre domande che si
// seguono (consegna in docs/design/developer-handoff, «Pensioni»): come è cambiato quel peso, quali
// pensioni formano il totale, e quanti beneficiari di pensione ci sono per 100 occupati in Italia,
// Francia, Germania e Spagna. In «Altre domande» resta da dove arrivano i soldi della protezione
// sociale. Frasi, cifre, larghezze e classi delle barre escono da qui: le scrive nell'HTML
// scripts/build-leads.ts, le riscrive il browser all'arrivo dei dati (src/site/pensions-page.ts) e
// test/pensions.test.ts controlla che dicano quello che dice lo snapshot. Foglia senza DOM.
//
// Una fonte sola, pensions.json: Eurostat. ESSPROS (spr_exp_pens) per la spesa, totale, in euro e in %
// del PIL con la stessa definizione per Italia e UE-27; spr_pns_ben per i beneficiari di almeno una
// pensione al 31 dicembre, contati una volta, anche residenti all'estero; lfsi_emp_a per gli occupati
// da 15 a 64 anni, media dell'anno; spr_rec_sumt per le entrate di tutta la protezione sociale. Sono
// calcoli del portale, dichiarati dove compaiono: somma delle categorie pubblicate, differenza
// dal totale, beneficiari per 100 occupati, quote delle entrate, anni sopra l'UE-27.

import { barWidths, roundedLimit, waterfallRows, widthStyle } from "./answer-bars.ts";
import { assertNever } from "./errors.ts";
import { billions, moneyFormatters, percentArticle } from "./leads.ts";
import { numberFormat, type NumberFormat } from "./text.ts";
import type { EurostatFlags, PensionCountry, PensionCountryRow, PensionReceiptsRow, PensionsSnapshot, Translate } from "./types.ts";

// --- Domanda 1: il peso sul PIL, Italia e UE-27 -----------------------------------------------------
export interface WeightFigures {
  readonly year: number;
  readonly italy: number;
  readonly eu: number;
  readonly italyFlag: string;
  readonly euFlag: string;
  // La spesa italiana in euro dello stesso anno (MIO_NAC portati in euro), se pubblicata.
  readonly euros: number | null;
}

function flagOf(flags: EurostatFlags | undefined, column: string): string {
  return flags?.[column] ?? "";
}

// L'ultimo anno con la quota dell'Italia e dell'UE-27: due paesi di anni diversi non si confrontano.
export function weightFigures(data: PensionsSnapshot): WeightFigures | null {
  const row = data.gdpShare.filter(item => item.italy !== null && item.eu27 !== null).at(-1);
  if (row?.italy == null || row.eu27 === null) return null;
  const spending = data.expenditure.find(item => item.year === row.year);
  return {
    year: row.year,
    italy: row.italy,
    eu: row.eu27,
    italyFlag: flagOf(row.flags, "italy"),
    euFlag: flagOf(row.flags, "eu27"),
    euros: spending === undefined ? null : spending.total
  };
}

// --- Domanda 2: la serie della quota sul PIL --------------------------------------------------------
export interface HistoryFigures {
  readonly first: { readonly year: number; readonly value: number };
  readonly last: { readonly year: number; readonly value: number };
  // L'anno con la quota più alta dell'Italia (il primo, a pari valore) e il suo valore.
  readonly peak: { readonly year: number; readonly value: number };
  // Gli anni con tutte e due le serie e, fra questi, quelli in cui l'Italia sta sopra l'UE-27.
  readonly shared: number;
  readonly above: number;
  readonly euFirstYear: number | null;
}

export function historyFigures(data: PensionsSnapshot): HistoryFigures | null {
  const italy = data.gdpShare.flatMap(row => (row.italy === null ? [] : [{ year: row.year, value: row.italy }]));
  const first = italy[0];
  const last = italy.at(-1);
  if (first === undefined || last === undefined || first.year === last.year) return null;
  const peak = italy.reduce((best, point) => (point.value > best.value ? point : best), first);
  const both = data.gdpShare.filter(row => row.italy !== null && row.eu27 !== null);
  const above = both.filter(row => row.italy !== null && row.eu27 !== null && row.italy > row.eu27).length;
  return { first, last, peak, shared: both.length, above, euFirstYear: data.gdpShare.find(row => row.eu27 !== null)?.year ?? null };
}

// --- Domanda 3: tutte le categorie ufficiali, con i mancanti dichiarati -----------------------------
export type SpendingCategory = "oldAge" | "survivors" | "anticipatedOldAge" | "disability" | "earlyLabourMarket" | "earlyReducedCapacity" | "partial";
export const SPENDING_CATEGORIES: readonly SpendingCategory[] = [
  "oldAge",
  "survivors",
  "anticipatedOldAge",
  "disability",
  "earlyLabourMarket",
  "earlyReducedCapacity",
  "partial"
];
const CATEGORY_CODES: Readonly<Record<SpendingCategory, string>> = {
  oldAge: "OLD",
  survivors: "SRV",
  anticipatedOldAge: "AOLD",
  disability: "DIS",
  earlyLabourMarket: "ERLM",
  earlyReducedCapacity: "ERRC",
  partial: "PART"
};

export interface MixFigures {
  readonly year: number;
  readonly total: number;
  readonly values: Readonly<Record<SpendingCategory, number | null>>;
  readonly flags: EurostatFlags;
  // Somma dei soli importi pubblicati e differenza dal totale: calcoli del portale.
  // La differenza non sostituisce il valore di una categoria non pubblicata.
  readonly covered: number;
  readonly rest: number;
}

export function mixFigures(data: PensionsSnapshot): MixFigures | null {
  const row = data.expenditure.filter(item => item.total > 0).at(-1);
  if (row === undefined) return null;
  const values = {
    oldAge: row.oldAge,
    survivors: row.survivors,
    anticipatedOldAge: row.anticipatedOldAge,
    disability: row.disability,
    earlyLabourMarket: row.earlyLabourMarket,
    earlyReducedCapacity: row.earlyReducedCapacity,
    partial: row.partial
  };
  const published = SPENDING_CATEGORIES.flatMap(category => (values[category] === null ? [] : [values[category]]));
  const covered = published.reduce((sum, value) => sum + value, 0);
  return { year: row.year, total: row.total, values, flags: row.flags ?? {}, covered, rest: row.total - covered };
}

export function categoryLabels(t: Translate): Readonly<Record<SpendingCategory, string>> {
  return {
    oldAge: t`Vecchiaia`,
    survivors: t`Superstiti`,
    disability: t`Invalidità`,
    anticipatedOldAge: t`Pensioni anticipate`,
    partial: t`Pensioni parziali`,
    earlyLabourMarket: t`Anticipo per motivi di lavoro`,
    earlyReducedCapacity: t`Anticipo per capacità lavorativa ridotta`
  };
}

// --- Domanda 4: beneficiari per 100 occupati, quattro paesi -----------------------------------------
export const PEOPLE_COUNTRIES: readonly PensionCountry[] = ["IT", "FR", "DE", "ES"];

export interface PeopleRow {
  readonly geo: PensionCountry;
  readonly beneficiaries: number;
  readonly employed: number;
  // Beneficiari per 100 occupati: calcolo del portale, fra persone (gli occupati sono già in persone).
  readonly perHundred: number;
  readonly flags: EurostatFlags;
}

export interface PeopleFigures {
  readonly year: number;
  // Dal rapporto più alto; a parità, nell'ordine di PEOPLE_COUNTRIES.
  readonly rows: readonly PeopleRow[];
  readonly italy: PeopleRow;
}

// Beneficiari per 100 occupati: null senza uno dei due conteggi o con gli occupati a zero.
export function perHundredEmployed(row: PensionCountryRow): number | null {
  if (row.beneficiaries === null || row.employed === null || !(row.employed > 0)) return null;
  return (row.beneficiaries / row.employed) * 100;
}

// L'ultimo anno in cui tutti e quattro i paesi hanno i due conteggi: stesso anno per tutti, o niente.
export function peopleFigures(data: PensionsSnapshot): PeopleFigures | null {
  const years = [...new Set(data.countries.map(row => row.year))].sort((left, right) => right - left);
  for (const year of years) {
    const rows = PEOPLE_COUNTRIES.flatMap((geo): PeopleRow[] => {
      const row = data.countries.find(item => item.geo === geo && item.year === year);
      const perHundred = row === undefined ? null : perHundredEmployed(row);
      if (row === undefined || perHundred === null || row.beneficiaries === null || row.employed === null) return [];
      return [{ geo, beneficiaries: row.beneficiaries, employed: row.employed, perHundred, flags: row.flags ?? {} }];
    });
    if (rows.length !== PEOPLE_COUNTRIES.length) continue;
    const sorted = [...rows].sort(
      (left, right) => right.perHundred - left.perHundred || PEOPLE_COUNTRIES.indexOf(left.geo) - PEOPLE_COUNTRIES.indexOf(right.geo)
    );
    const italy = sorted.find(row => row.geo === "IT");
    if (italy !== undefined) return { year, rows: sorted, italy };
  }
  return null;
}

// --- Altre domande: le entrate della protezione sociale ---------------------------------------------
export type FundingSource = "contributions" | "generalGovernment" | "other";
export const FUNDING_SOURCES: readonly FundingSource[] = ["contributions", "generalGovernment", "other"];

export interface FundingFigures {
  readonly year: number;
  readonly total: number;
  readonly values: Readonly<Record<FundingSource, number>>;
  // Le quote sul totale delle entrate: calcolo del portale.
  readonly shares: Readonly<Record<FundingSource, number>>;
}

function fundingValue(row: PensionReceiptsRow, source: FundingSource): number {
  switch (source) {
    case "contributions":
      return row.contributions;
    case "generalGovernment":
      return row.generalGovernment;
    case "other":
      return row.other;
    default:
      return assertNever(source, "fundingValue");
  }
}

export function fundingFigures(data: PensionsSnapshot): FundingFigures | null {
  const row = data.receipts.filter(item => item.total > 0).at(-1);
  if (row === undefined) return null;
  const share = (source: FundingSource): number => (fundingValue(row, source) / row.total) * 100;
  return {
    year: row.year,
    total: row.total,
    values: { contributions: row.contributions, generalGovernment: row.generalGovernment, other: row.other },
    shares: { contributions: share("contributions"), generalGovernment: share("generalGovernment"), other: share("other") }
  };
}

export function fundingLabels(t: Translate): Readonly<Record<FundingSource, string>> {
  return { contributions: t`Contributi sociali`, generalGovernment: t`Tasse di tutti (fiscalità generale)`, other: t`Altre entrate` };
}

// --- Le parole ------------------------------------------------------------------------------------
export interface PensionsWords {
  readonly one: NumberFormat;
  readonly two: NumberFormat;
  readonly integer: NumberFormat;
  readonly tick: NumberFormat;
  // «15,85%», con due decimali: la quota sul PIL come Eurostat la pubblica.
  readonly percent: (value: number) => string;
  // «il 15,85%», con l'articolo che segue la pronuncia (in inglese niente articolo).
  readonly thePercent: (value: number) => string;
  // «dal 13,37%» e «al 15,85%»: la preposizione articolata italiana; in inglese «13.37%» e «to 15.85%»
  // li mette la traduzione della frase.
  readonly fromPercent: (value: number) => string;
  readonly toPercent: (value: number) => string;
  // «l’88,9%»: una quota calcolata dal portale, con un decimale.
  readonly theShare: (value: number) => string;
  readonly money: (value: number) => string;
  readonly preciseMoney: (value: number) => string;
}

export function pensionsWords(t: Translate, locale: string): PensionsWords {
  const two = numberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const lang = locale.startsWith("it") ? "it" : "en";
  const formatters = moneyFormatters(locale);
  const one = numberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const three = numberFormat(locale, { minimumFractionDigits: 3, maximumFractionDigits: 3 });
  // L'articolo («il », «l’», «lo ») diventa la preposizione articolata: «dal», «dall’», «dallo».
  const joined = (preposition: "da" | "a", value: number): string => {
    const article = percentArticle(lang, value);
    const merged = article === "il " ? `${preposition}l ` : article === "l’" ? `${preposition}ll’` : article === "lo " ? `${preposition}llo ` : "";
    return `${merged}${two.format(value)}%`;
  };
  return {
    one,
    two,
    integer: numberFormat(locale, { maximumFractionDigits: 0 }),
    tick: numberFormat(locale, { maximumFractionDigits: 1 }),
    percent: value => `${two.format(value)}%`,
    thePercent: value => `${percentArticle(lang, value)}${two.format(value)}%`,
    fromPercent: value => joined("da", value),
    toPercent: value => joined("a", value),
    theShare: value => `${percentArticle(lang, value)}${one.format(value)}%`,
    money: value => billions(t, formatters, value),
    preciseMoney: value => t`${three.format(value / 1e9)}\u00a0mld\u00a0€`
  };
}

// Il nome di un paese nella lingua della pagina.
export function countryName(locale: string, geo: PensionCountry): string {
  return new Intl.DisplayNames([locale], { type: "region" }).of(geo) ?? geo;
}

// Un valore con la nota di Eurostat fra parentesi, come nelle tabelle di /europa: «12,57% (p)».
function flagged(text: string, flag: string): string {
  return flag ? `${text} (${flag})` : text;
}

// La frase d'apertura: la quota dell'Italia e dell'UE-27 nello stesso anno, e la spesa in euro.
export function pensionsLeadSentence(t: Translate, locale: string, data: PensionsSnapshot): string | null {
  const weight = weightFigures(data);
  if (weight === null) return null;
  const words = pensionsWords(t, locale);
  const provisional = weight.euFlag.includes("p") ? t` (dato provvisorio)` : "";
  const euros = weight.euros === null ? "" : ` ${t`In Italia sono ${words.money(weight.euros)}.`}`;
  return `${t`Nel ${weight.year} la spesa per pensioni vale ${words.thePercent(weight.italy)} del PIL in Italia, contro ${words.thePercent(weight.eu)} nell’UE-27${provisional}.`}${euros}`;
}

function weightTexts(t: Translate, words: PensionsWords, weight: WeightFigures): Record<string, string> {
  const provisional = weight.euFlag.includes("p") ? t`, dato provvisorio` : weight.euFlag.includes("e") ? t`, dato stimato` : "";
  const euros = weight.euros === null ? "" : ` ${t`In euro, la spesa italiana è ${words.money(weight.euros)}.`}`;
  return {
    "pens-weight-label": t`Spesa per pensioni in Italia, ${weight.year}, in % del PIL`,
    "pens-weight-value": words.percent(weight.italy),
    "pens-weight-note": `${t`Nell’UE-27 ${words.thePercent(weight.eu)}${provisional}.`}${euros}`,
    "pens-weight-title": t`Spesa per pensioni in % del PIL, ${weight.year}`,
    "pens-weight-it-value": words.percent(weight.italy),
    "pens-weight-eu-value": words.percent(weight.eu),
    "pens-weight-scale-high": `${words.tick.format(weightLimit(weight))}%`
  };
}

function historyTexts(t: Translate, words: PensionsWords, history: HistoryFigures): Record<string, string> {
  const { first, last, peak } = history;
  const direction =
    last.value === first.value
      ? t`In Italia il peso è ${words.thePercent(last.value)} del PIL sia nel ${first.year} sia nel ${last.year}.`
      : t`In Italia il peso passa ${words.fromPercent(first.value)} del PIL nel ${first.year} ${words.toPercent(last.value)} nel ${last.year}.`;
  const peakText =
    peak.year === last.year ? t`Il ${last.year} è l’anno con la quota più alta.` : t`Il massimo è nel ${peak.year}: ${words.percent(peak.value)}.`;
  const eu =
    history.euFirstYear === null
      ? ""
      : history.above === history.shared
        ? ` ${t`Dal ${history.euFirstYear}, il primo anno con il dato dell’UE-27, l’Italia è sopra l’UE-27 in tutti i ${history.shared} anni.`}`
        : ` ${t`Dal ${history.euFirstYear}, il primo anno con il dato dell’UE-27, l’Italia è sopra l’UE-27 in ${history.above} anni su ${history.shared}.`}`;
  return {
    "pens-history-label": t`Spesa per pensioni in Italia, % del PIL, ${first.year} e ${last.year}`,
    // Due cifre e una freccia, niente parole da tradurre: «{0} → {1}» in en.ts è già una chiave di un'altra
    // pagina, con l'euro davanti.
    "pens-history-value": `${words.two.format(first.value)} → ${words.percent(last.value)}`,
    "pens-history-note": `${direction} ${peakText}${eu}`
  };
}

function mixTexts(t: Translate, words: PensionsWords, mix: MixFigures): Record<string, string> {
  const labels = categoryLabels(t);
  const missing = SPENDING_CATEGORIES.filter(category => mix.values[category] === null);
  const missingNote = missing.length ? t`Dato non disponibile: ${missing.map(category => labels[category]).join(", ")}.` : "";
  const flags = [...new Set(Object.values(mix.flags).flatMap(flag => flag.split("")))];
  const flagNotes = flags.length ? t`Note Eurostat: ${flags.map(flag => flagWords(t, flag)).join("; ")}.` : "";
  const reconciliation =
    mix.rest === 0
      ? t`Le ${SPENDING_CATEGORIES.length - missing.length} categorie disponibili sommano il totale.`
      : t`La differenza fra il totale e la somma degli importi pubblicati è ${words.preciseMoney(mix.rest)}.`;
  const texts: Record<string, string> = {
    "pens-mix-label": t`Spesa totale per pensioni, ${mix.year}`,
    "pens-mix-value": words.money(mix.total),
    "pens-mix-note": `${reconciliation} ${t`Somma e differenza sono calcoli del portale.`}`,
    "pens-mix-callout": flagNotes || t`Importi pubblicati da Eurostat.`,
    "pens-mix-missing-note": missingNote,
    "pens-mix-title": t`Spesa per pensioni in Italia, ${mix.year}, miliardi di euro`,
    "pens-mix-total-value": words.preciseMoney(mix.total),
    "pens-mix-scale-high": words.preciseMoney(mix.total)
  };
  SPENDING_CATEGORIES.forEach((category, index) => {
    const value = mix.values[category];
    texts[`pens-mix-${String(index + 1)}-name`] = labels[category];
    texts[`pens-mix-${String(index + 1)}-value`] = value === null ? "" : words.preciseMoney(value);
  });
  return texts;
}

// I flag di Eurostat dell'anno del confronto, detti a parole e raggruppati: «occupati di Francia e
// Spagna: definizione nazionale diversa (d)». Solo quelli che ci sono.
function flagWords(t: Translate, flag: string): string {
  switch (flag) {
    case "d":
      return t`definizione diversa da quella europea`;
    case "e":
      return t`dato stimato`;
    case "p":
      return t`dato provvisorio`;
    case "b":
      return t`interruzione di serie`;
    default:
      return t`nota di Eurostat «${flag}»`;
  }
}

function listOf(t: Translate, names: readonly string[]): string {
  if (names.length <= 1) return names.join("");
  return t`${names.slice(0, -1).join(", ")} e ${names.at(-1) ?? ""}`;
}

export function peopleFlagNote(t: Translate, locale: string, people: PeopleFigures): string {
  const groups = new Map<string, PensionCountry[]>();
  for (const row of people.rows) {
    for (const [column, flag] of Object.entries(row.flags)) {
      for (const code of flag.split("")) {
        const key = `${column}|${code}`;
        groups.set(key, [...(groups.get(key) ?? []), row.geo]);
      }
    }
  }
  const parts = [...groups.entries()].map(([key, geos]) => {
    const [column = "", code = ""] = key.split("|");
    const names = listOf(
      t,
      geos.map(geo => countryName(locale, geo))
    );
    return column === "employed" ? t`occupati: ${names}, ${flagWords(t, code)}` : t`beneficiari: ${names}, ${flagWords(t, code)}`;
  });
  return parts.length ? t`Note di Eurostat per il ${people.year}: ${parts.join("; ")}.` : t`Per il ${people.year} Eurostat non mette note su questi dati.`;
}

function peopleTexts(t: Translate, locale: string, words: PensionsWords, people: PeopleFigures): Record<string, string> {
  const others = people.rows.filter(row => row.geo !== "IT").map(row => t`${words.one.format(row.perHundred)} in ${countryName(locale, row.geo)}`);
  const texts: Record<string, string> = {
    "pens-people-label": t`Beneficiari di pensione in Italia ogni 100 occupati da 15 a 64 anni, ${people.year}`,
    "pens-people-value": words.one.format(people.italy.perHundred),
    "pens-people-note": t`Il rapporto è ${listOf(t, others)}. Rapporto calcolato dal portale fra due conteggi diversi: non dice chi finanzia le pensioni.`,
    "pens-people-callout": `${t`I beneficiari ricevono almeno una pensione al 31 dicembre, anche all’estero: ogni persona conta una volta. Gli occupati hanno da 15 a 64 anni e sono la media dei quattro trimestri. Chi lavora e prende una pensione può comparire in entrambi; oltre i 64 anni può essere fra i beneficiari, ma non fra gli occupati. Il totale UE non è usato come riferimento: può contare due volte chi riceve pensioni da due paesi.`} ${peopleFlagNote(t, locale, people)}`,
    "pens-people-title": t`Beneficiari di pensione ogni 100 occupati da 15 a 64 anni, ${people.year}`,
    "pens-people-scale-high": words.tick.format(peopleLimit(people))
  };
  people.rows.forEach((row, index) => {
    texts[`pens-people-${String(index + 1)}-name`] = countryName(locale, row.geo);
    texts[`pens-people-${String(index + 1)}-value`] = words.one.format(row.perHundred);
  });
  return texts;
}

// «Metà e metà» quando contributi e fiscalità generale stanno tutti e due fra il 40 e il 60%: dice la
// cosa senza chiedere di leggere due decimali; fuori da lì la risposta dà le due quote.
const HALF_LOW = 40;
const HALF_HIGH = 60;

function fundingTexts(t: Translate, words: PensionsWords, funding: FundingFigures): Record<string, string> {
  const labels = fundingLabels(t);
  const { contributions, generalGovernment } = funding.shares;
  const halves = [contributions, generalGovernment].every(share => share >= HALF_LOW && share <= HALF_HIGH);
  const texts: Record<string, string> = {
    "pens-funding-title": t`Da dove arrivano i soldi della protezione sociale? ${funding.year}`,
    "pens-funding-label": t`${funding.year}, entrate di tutta la protezione sociale`,
    "pens-funding-value": halves
      ? t`Metà dai contributi, metà dalle tasse di tutti`
      : t`${words.one.format(contributions)}% dai contributi, ${words.one.format(generalGovernment)}% dalle tasse di tutti`,
    "pens-funding-note": t`In tutto ${words.money(funding.total)}. Quote sul totale: calcolo del portale.`,
    "pens-funding-total-value": t`100% · ${words.money(funding.total)}`
  };
  FUNDING_SOURCES.forEach((source, index) => {
    texts[`pens-funding-${String(index + 1)}-name`] = labels[source];
    texts[`pens-funding-${String(index + 1)}-value`] = t`${words.one.format(funding.shares[source])}% · ${words.money(funding.values[source])}`;
  });
  return texts;
}

// Tutte le scritte della pagina, per nome di data-lead: le scrive nell'HTML scripts/build-leads.ts e le
// riscrive il browser all'arrivo dei dati (src/site/pensions-page.ts), con la stessa funzione.
export function pensionsTexts(t: Translate, locale: string, data: PensionsSnapshot): Readonly<Record<string, string>> | null {
  const words = pensionsWords(t, locale);
  const lead = pensionsLeadSentence(t, locale, data);
  const weight = weightFigures(data);
  const history = historyFigures(data);
  const mix = mixFigures(data);
  const people = peopleFigures(data);
  const funding = fundingFigures(data);
  if (lead === null || weight === null || history === null || mix === null || people === null || funding === null) return null;
  return {
    "pens-lead": lead,
    ...weightTexts(t, words, weight),
    ...historyTexts(t, words, history),
    ...mixTexts(t, words, mix),
    ...peopleTexts(t, locale, words, people),
    ...fundingTexts(t, words, funding)
  };
}

// I limiti delle scale da zero: contengono tutte le righe mostrate, così nessuna barra è tagliata.
function weightLimit(weight: WeightFigures): number {
  return roundedLimit([weight.italy, weight.eu]);
}

function peopleLimit(people: PeopleFigures): number {
  return roundedLimit(people.rows.map(row => row.perHundred));
}

// Le larghezze delle barre, per nome di data-lead-width.
export function pensionsWidths(data: PensionsSnapshot): Readonly<Record<string, string>> | null {
  const weight = weightFigures(data);
  const mix = mixFigures(data);
  const people = peopleFigures(data);
  const funding = fundingFigures(data);
  if (weight === null || mix === null || people === null || funding === null) return null;
  const [italy = 0, eu = 0] = barWidths([weight.italy, weight.eu], weightLimit(weight));
  const widths: Record<string, string> = { "pens-weight-it": widthStyle(italy), "pens-weight-eu": widthStyle(eu) };
  // Solo i valori pubblicati consumano una parte del totale. Per una categoria mancante
  // la riga principale viene nascosta e la nota spiega la mancanza; nessuno zero entra nei dati o nella somma.
  const published = SPENDING_CATEGORIES.flatMap(category => {
    const value = mix.values[category];
    return value === null ? [] : [{ category, value }];
  });
  const mixRows = waterfallRows(
    mix.total,
    published.map(item => item.value),
    mix.total
  );
  widths["pens-mix-total"] = widthStyle(mixRows[0]?.width ?? 0);
  SPENDING_CATEGORIES.forEach((category, index) => {
    const position = published.findIndex(item => item.category === category);
    const row = position < 0 ? undefined : mixRows[position + 1];
    widths[`pens-mix-${String(index + 1)}`] = widthStyle(row?.width ?? 0);
    widths[`pens-mix-gap-${String(index + 1)}`] = widthStyle(row?.offset ?? 0);
  });
  barWidths(
    people.rows.map(row => row.perHundred),
    peopleLimit(people)
  ).forEach((width, index) => {
    widths[`pens-people-${String(index + 1)}`] = widthStyle(width);
  });
  const fundingRows = waterfallRows(
    funding.total,
    FUNDING_SOURCES.map(source => funding.values[source]),
    funding.total
  );
  widths["pens-funding-total"] = widthStyle(fundingRows[0]?.width ?? 0);
  FUNDING_SOURCES.forEach((_source, index) => {
    const row = fundingRows[index + 1];
    widths[`pens-funding-${String(index + 1)}`] = widthStyle(row?.width ?? 0);
    widths[`pens-funding-gap-${String(index + 1)}`] = widthStyle(row?.offset ?? 0);
  });
  return widths;
}

// Le classi delle barre del confronto fra paesi, per nome di data-lead-class: l'Italia in primario (la
// risposta), gli altri paesi in grigio. Dove sta ogni riga lo dice lo snapshot.
export function pensionsClasses(data: PensionsSnapshot): Readonly<Record<string, string>> | null {
  const people = peopleFigures(data);
  if (people === null) return null;
  const classes: Record<string, string> = {};
  people.rows.forEach((row, index) => {
    classes[`pens-people-${String(index + 1)}`] = `bar-row-bar ${row.geo === "IT" ? "is-answer" : "is-context"}`;
  });
  const mix = mixFigures(data);
  if (mix !== null)
    SPENDING_CATEGORIES.forEach((category, index) => {
      classes[`pens-mix-row-${String(index + 1)}`] = `bar-row bar-row-static${mix.values[category] === null ? " is-missing-row" : ""}`;
      classes[`pens-mix-track-${String(index + 1)}`] = `bar-row-track waterfall-track${mix.values[category] === null ? " is-missing" : ""}`;
    });
  return classes;
}

// --- Le tabelle dei dettagli ----------------------------------------------------------------------
export interface PensionsTable {
  readonly caption: string;
  readonly head: readonly string[];
  readonly rows: readonly (readonly string[])[];
}

export interface PensionsTables {
  readonly history: PensionsTable;
  readonly mix: PensionsTable;
  readonly people: PensionsTable;
  readonly funding: PensionsTable;
}

export function pensionsTables(t: Translate, locale: string, data: PensionsSnapshot): PensionsTables | null {
  const words = pensionsWords(t, locale);
  const mix = mixFigures(data);
  const people = peopleFigures(data);
  const funding = fundingFigures(data);
  if (mix === null || people === null || funding === null) return null;
  const labels = categoryLabels(t);
  const share = (value: number | null, flag: string): string => (value === null ? t`n.d.` : flagged(words.two.format(value), flag));
  const millions = (value: number): string => words.one.format(value / 1_000_000);
  const fundingNames = fundingLabels(t);
  return {
    history: {
      caption: t`Spesa per pensioni in % del PIL (Eurostat, ESSPROS), dall’anno più recente. «n.d.»: dato non pubblicato; note di Eurostat: (p) provvisorio, (e) stimato, (b) interruzione di serie.`,
      head: [t`Anno`, t`Italia`, t`UE-27`],
      rows: [...data.gdpShare]
        .reverse()
        .map(row => [String(row.year), share(row.italy, flagOf(row.flags, "italy")), share(row.eu27, flagOf(row.flags, "eu27"))])
    },
    mix: {
      caption: t`Spesa per pensioni in Italia, ${mix.year}, milioni di euro (Eurostat, ESSPROS). (p): dato provvisorio. Le ultime due righe sono calcoli del portale.`,
      head: [t`Voce`, t`Milioni di euro`],
      rows: [
        [t`Totale pensioni`, flagged(words.integer.format(mix.total / 1e6), flagOf(mix.flags, "total"))],
        ...SPENDING_CATEGORIES.map(category => {
          const value = mix.values[category];
          return [
            `${labels[category]} (${CATEGORY_CODES[category]})`,
            value === null ? t`Non pubblicato` : flagged(words.integer.format(value / 1e6), flagOf(mix.flags, category))
          ];
        }),
        [t`Somma degli importi pubblicati (calcolo del portale)`, words.integer.format(mix.covered / 1e6)],
        [t`Differenza dal totale (calcolo del portale)`, words.integer.format(mix.rest / 1e6)]
      ]
    },
    people: {
      caption: t`Beneficiari di pensione al 31 dicembre e occupati da 15 a 64 anni, media dei quattro trimestri, ${people.year}, in milioni di persone (Eurostat); il rapporto per 100 occupati è un calcolo del portale. Note di Eurostat: (d) definizione diversa da quella europea, (e) stimato, (b) interruzione di serie.`,
      head: [t`Paese`, t`Beneficiari, milioni`, t`Occupati, milioni`, t`Per 100 occupati`],
      rows: people.rows.map(row => [
        countryName(locale, row.geo),
        flagged(millions(row.beneficiaries), flagOf(row.flags, "beneficiaries")),
        flagged(millions(row.employed), flagOf(row.flags, "employed")),
        words.one.format(row.perHundred)
      ])
    },
    funding: {
      caption: t`Entrate di tutta la protezione sociale in Italia, ${funding.year} (Eurostat, ESSPROS): miliardi di euro e quota sul totale, calcolo del portale.`,
      head: [t`Voce`, t`Miliardi di euro`, t`Quota`],
      rows: [
        [t`Totale`, words.one.format(funding.total / 1e9), "100%"],
        ...FUNDING_SOURCES.map(source => [fundingNames[source], words.one.format(funding.values[source] / 1e9), `${words.one.format(funding.shares[source])}%`])
      ]
    }
  };
}

// --- La serie del grafico -------------------------------------------------------------------------
export interface PensionsLine {
  readonly id: "IT" | "EU27_2020";
  readonly values: readonly (number | null)[];
  // Le posizioni degli anni in cui Eurostat segna un'interruzione di serie («b»): lì la linea si spezza
  // e il punto resta.
  readonly breaks: readonly number[];
}

export interface PensionsPanel {
  readonly years: readonly number[];
  readonly lines: readonly PensionsLine[];
}

export function historyPanel(data: PensionsSnapshot): PensionsPanel {
  const years = data.gdpShare.map(row => row.year);
  const breaks = (column: "italy" | "eu27"): readonly number[] =>
    data.gdpShare.flatMap((row, index) => (index > 0 && flagOf(row.flags, column).includes("b") ? [index] : []));
  return {
    years,
    lines: [
      { id: "IT", values: data.gdpShare.map(row => row.italy), breaks: breaks("italy") },
      { id: "EU27_2020", values: data.gdpShare.map(row => row.eu27), breaks: breaks("eu27") }
    ]
  };
}
