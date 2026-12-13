// /pensioni sul modello A2 (CLAUDE.md, «Il modello A2»): «Quanto pesano le pensioni?» risposto con la
// spesa pensionistica in % del PIL dell'Italia e dell'UE-27 nello stesso anno, poi tre domande che si
// seguono (consegna in docs/design/developer-handoff, «Pensioni»): come è cambiato quel peso, quali
// pensioni formano il totale, e quanti beneficiari di pensione ci sono per 100 occupati in Italia,
// Francia, Germania e Spagna. In «Altre domande» resta da dove arrivano i soldi della protezione
// sociale. Dal 12 dicembre 2026 la pagina è il primo prototipo di «Il dato parla da sé»
// (proposta nella PR 87): una forma diversa per ogni domanda (due punti su una scala, una linea, tasselli in
// proporzione, quadrati che si contano) e una frase per scheda. Frasi, cifre, larghezze, altezze e
// classi dei disegni escono da qui: le scrive nell'HTML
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

// I nomi scritti sui tasselli: parole di tutti i giorni, perché il disegno si legga senza una riga di
// spiegazione sotto. I nomi di categoryLabels e quelli ufficiali restano nella tabella dei dettagli.
export function tileLabels(t: Translate): Readonly<Record<SpendingCategory, string>> {
  return {
    ...categoryLabels(t),
    oldAge: t`A chi ha raggiunto l’età della pensione`,
    survivors: t`Ai familiari di chi è morto`,
    anticipatedOldAge: t`A chi va in pensione prima dell’età`
  };
}

// Il disegno della terza domanda: tasselli in proporzione (parti di un totale). Il tassello più grande
// sta a sinistra, largo quanto la sua parte del totale; gli altri in colonna a destra, alti quanto la
// loro parte di quello che resta. Hanno un tassello loro le quattro categorie più grandi; le altre
// pubblicate stanno insieme in «Altre pensioni», che somma solo importi pubblicati (calcolo del portale).
// Una categoria non pubblicata non ha tassello: non è uno zero, e lo dicono i dettagli.
export const MIX_SIDE_TILES = 4;
// Sotto questa parte dell'altezza della colonna il nome non sta nel tassello: lo scrive la riga sotto
// il disegno.
const TILE_NAME_MIN_SHARE = 10;

export interface MixTile {
  // Una categoria, o più d'una per «Altre pensioni».
  readonly categories: readonly SpendingCategory[];
  readonly value: number;
}

export interface MixTiles {
  readonly lead: MixTile;
  readonly side: readonly MixTile[];
  // La base dei tasselli: il totale ufficiale, o la somma pubblicata se lo supera. Una differenza
  // fra i due resta uno spazio vuoto in fondo alla colonna, non si spalma sui tasselli.
  readonly base: number;
}

export function mixTiles(mix: MixFigures): MixTiles | null {
  const published = SPENDING_CATEGORIES.flatMap(category => {
    const value = mix.values[category];
    return value !== null && value > 0 ? [{ category, value }] : [];
  }).sort((left, right) => right.value - left.value);
  const [first, ...others] = published;
  if (first === undefined) return null;
  const tile = (items: readonly { readonly category: SpendingCategory; readonly value: number }[]): MixTile => ({
    categories: items.map(item => item.category),
    value: items.reduce((sum, item) => sum + item.value, 0)
  });
  const named = others.slice(0, others.length > MIX_SIDE_TILES ? MIX_SIDE_TILES - 1 : MIX_SIDE_TILES);
  const rest = others.slice(named.length);
  return { lead: tile([first]), side: [...named.map(item => tile([item])), ...(rest.length ? [tile(rest)] : [])], base: Math.max(mix.total, mix.covered) };
}

// La parte della colonna di destra che un tassello occupa, in %: l'altezza del tassello.
function sideShare(tiles: MixTiles, tile: MixTile): number {
  const column = tiles.base - tiles.lead.value;
  return column > 0 ? (tile.value / column) * 100 : 0;
}

function tileNamed(tiles: MixTiles, tile: MixTile): boolean {
  return sideShare(tiles, tile) >= TILE_NAME_MIN_SHARE;
}

// --- Domanda 4: beneficiari per 100 occupati, quattro paesi -----------------------------------------
// Il disegno: quadrati che si contano. Un riquadro di UNIT_COLUMNS colonne per UNIT_ROWS righe sono
// 100 occupati; i beneficiari di ogni paese sono i quadrati pieni, arrotondati all'unità, riempiti per
// colonne, così la lunghezza del blocco cresce con il rapporto e i quadrati si possono contare.
export const UNIT_COLUMNS = 25;
export const UNIT_ROWS = 4;

// Quanti quadrati in ogni riga del blocco, dall'alto: null oltre i 100 (il riquadro non li contiene, e
// la pagina non li taglia in silenzio).
export function unitRows(perHundred: number): readonly number[] | null {
  const count = Math.round(perHundred);
  if (!(count >= 0) || count > UNIT_COLUMNS * UNIT_ROWS) return null;
  const full = Math.floor(count / UNIT_ROWS);
  const extra = count % UNIT_ROWS;
  return Array.from({ length: UNIT_ROWS }, (_unused, row) => full + (row < extra ? 1 : 0));
}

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
  // «15,85 €»: la quota sul PIL che Eurostat pubblica (15,85%), detta in euro ogni 100 euro di PIL. È
  // lo stesso numero: così la distanza dall'UE è in euro, e non servono i «punti percentuali».
  readonly euros: (value: number) => string;
  // «l’88,9%»: una quota calcolata dal portale, con un decimale.
  readonly theShare: (value: number) => string;
  readonly money: (value: number) => string;
  // «350,4 miliardi di euro»: la stessa cifra di money, con l'unità per esteso. La frase d'apertura e
  // la risposta della domanda 3 la scrivono così una volta, e «mld €» sui tasselli si capisce da lì.
  readonly longMoney: (value: number) => string;
  readonly preciseMoney: (value: number) => string;
}

export function pensionsWords(t: Translate, locale: string): PensionsWords {
  const two = numberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const lang = locale.startsWith("it") ? "it" : "en";
  const formatters = moneyFormatters(locale);
  const one = numberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const three = numberFormat(locale, { minimumFractionDigits: 3, maximumFractionDigits: 3 });
  return {
    one,
    two,
    integer: numberFormat(locale, { maximumFractionDigits: 0 }),
    tick: numberFormat(locale, { maximumFractionDigits: 1 }),
    euros: value => t`${two.format(value)}\u00a0€`,
    theShare: value => `${percentArticle(lang, value)}${one.format(value)}%`,
    money: value => billions(t, formatters, value),
    longMoney: value => t`${formatters.decimal.format(value / 1_000_000_000)}\u00a0miliardi di euro`,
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
  // La nota di Eurostat sul dato dell'UE-27, detta a parole accanto alla cifra: «provvisorio» diventa
  // quello che vuol dire per chi legge (può ancora cambiare), «stimato» resta una stima.
  const flag = weight.euFlag.includes("p") ? t`, dato che può ancora cambiare` : weight.euFlag.includes("e") ? t`, una stima` : "";
  const total = weight.euros === null ? "" : t`${words.longMoney(weight.euros)}: `;
  const amount = (value: number): string => t`${words.two.format(value)}\u00a0euro`;
  return t`Nel ${weight.year} in Italia si spendono in pensioni ${total}${amount(weight.italy)} ogni 100\u00a0euro che il paese produce in un anno (il PIL). Nell’Unione europea (UE) ${amount(weight.eu)}${flag}.`;
}

function weightTexts(t: Translate, words: PensionsWords, weight: WeightFigures): Record<string, string> {
  // La distanza dall'UE la dice il disegno: il tratto pieno fra i due punti porta la sua cifra, la
  // differenza fra le due quote pubblicate (calcolo del portale, detto nei dettagli), con il segno.
  const gap = weight.italy - weight.eu;
  const limit = weightLimit(weight);
  return {
    "pens-weight-label": t`Italia, ${weight.year}: in pensioni ogni 100\u00a0euro prodotti`,
    "pens-weight-value": words.euros(weight.italy),
    "pens-weight-gap-value": gap === 0 ? "" : t`${gap > 0 ? "+" : ""}${words.two.format(gap)}\u00a0€`,
    "pens-weight-it-value": words.euros(weight.italy),
    "pens-weight-eu-value": words.euros(weight.eu),
    "pens-weight-scale-mid": words.tick.format(limit / 2),
    "pens-weight-scale-high": t`${words.tick.format(limit)}\u00a0€`
  };
}

function historyTexts(t: Translate, words: PensionsWords, history: HistoryFigures): Record<string, string> {
  const { first, last, peak } = history;
  // Le due cifre della risposta dicono già da dove a dove: la frase aggiunge il massimo e il confronto
  // con l'UE, in poche parole.
  const peakText = peak.year === last.year ? t`Il ${last.year} è l’anno più alto.` : t`Massimo nel ${peak.year}: ${words.euros(peak.value)}.`;
  const eu =
    history.euFirstYear === null
      ? ""
      : history.above === history.shared
        ? ` ${t`Sempre sopra l’UE, che ha dati dal ${history.euFirstYear}.`}`
        : ` ${t`Sopra l’UE in ${history.above} anni su ${history.shared} (dati UE dal ${history.euFirstYear}).`}`;
  return {
    "pens-history-label": t`Italia, in pensioni ogni 100\u00a0euro prodotti: dal ${first.year} al ${last.year}`,
    // Due cifre e una freccia: l'unità una volta sola in italiano, davanti a tutte e due in inglese.
    "pens-history-value": t`${words.two.format(first.value)} → ${words.two.format(last.value)}\u00a0€`,
    "pens-history-note": `${peakText}${eu}`
  };
}

function mixTexts(t: Translate, words: PensionsWords, mix: MixFigures, tiles: MixTiles): Record<string, string> {
  const labels = categoryLabels(t);
  const names = tileLabels(t);
  const missing = SPENDING_CATEGORIES.filter(category => mix.values[category] === null);
  const missingNote = missing.length ? t`Dato non disponibile: ${missing.map(category => labels[category]).join(", ")}.` : "";
  const flags = [...new Set(Object.values(mix.flags).flatMap(flag => flag.split("")))];
  const reconciliation =
    mix.rest === 0
      ? t`Le ${SPENDING_CATEGORIES.length - missing.length} categorie disponibili sommano il totale.`
      : t`La differenza fra il totale e la somma degli importi pubblicati è ${words.preciseMoney(mix.rest)}.`;
  // Il nome sul tassello: la categoria, o «Altre pensioni» per quelle sommate (i loro nomi e importi
  // sono nella tabella dei dettagli).
  const shortName = (tile: MixTile): string => {
    const [only] = tile.categories;
    return only !== undefined && tile.categories.length === 1 ? names[only] : t`Altre pensioni`;
  };
  // I tasselli troppo bassi per il loro nome: lo dice la riga sotto il disegno, dall'alto.
  const unnamed = tiles.side.filter(tile => !tileNamed(tiles, tile));
  // «In fondo» solo quando è vero: il tassello senza nome è l'ultimo della colonna e sotto non resta
  // lo spazio vuoto di una differenza fra totale e somma pubblicata.
  const last = tiles.side.at(-1);
  const filled = tiles.lead.value + tiles.side.reduce((sum, tile) => sum + tile.value, 0) >= tiles.base;
  const atBottom = last !== undefined && !tileNamed(tiles, last) && filled;
  const [thin] = unnamed;
  // Sui tasselli le cifre sono nude: l'unità è scritta una volta sopra il riquadro, come sugli assi.
  const bare = (value: number): string => words.one.format(value / 1_000_000_000);
  const key =
    thin === undefined
      ? ""
      : unnamed.length === 1
        ? atBottom
          ? shortName(thin)
          : t`La fascia più sottile: ${shortName(thin)}, ${words.longMoney(thin.value)}.`
        : t`Le fasce più sottili, dall’alto, in miliardi di euro: ${unnamed.map(tile => `${shortName(tile)} ${bare(tile.value)}`).join("; ")}.`;
  const texts: Record<string, string> = {
    "pens-mix-label": t`La parte più grande delle pensioni, ${mix.year}`,
    "pens-mix-value": `${words.one.format((tiles.lead.value / mix.total) * 100)}%`,
    // La divisione è scritta per intero, così «calcolo» ha il suo conto accanto; le note di Eurostat
    // dell'anno seguono in due o tre parole.
    "pens-mix-note": [
      t`Percentuale calcolata da questo sito: ${words.longMoney(tiles.lead.value)} su ${bare(mix.total)}.`,
      ...flags.map(flag => dataFlagSentence(t, flag))
    ].join(" "),
    "pens-mix-sum-note": `${reconciliation} ${t`Somma e differenza sono calcoli del portale.`}`,
    "pens-mix-missing-note": missingNote,
    "pens-mix-total-value": words.longMoney(mix.total),
    "pens-mix-lead-name": shortName(tiles.lead),
    // Il tassello più grande porta l'unità per esteso; gli altri, e il nome sotto la colonna, la cifra.
    "pens-mix-lead-value": words.longMoney(tiles.lead.value),
    "pens-mix-key": key,
    "pens-mix-key-value": thin !== undefined && unnamed.length === 1 && atBottom ? words.money(thin.value) : ""
  };
  for (let index = 0; index < MIX_SIDE_TILES; index += 1) {
    const tile = tiles.side[index];
    texts[`pens-mix-side-${String(index + 1)}-name`] = tile === undefined ? "" : shortName(tile);
    texts[`pens-mix-side-${String(index + 1)}-value`] = tile === undefined ? "" : words.money(tile.value);
  }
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
      return t`dato provvisorio (può ancora cambiare)`;
    case "b":
      return t`interruzione di serie`;
    default:
      return t`nota di Eurostat «${flag}»`;
  }
}

// La nota di Eurostat sugli importi di un anno, in una frase di due o tre parole.
function dataFlagSentence(t: Translate, flag: string): string {
  switch (flag) {
    case "p":
      return t`Dati che possono ancora cambiare.`;
    case "e":
      return t`Dati stimati.`;
    default:
      return t`Nota Eurostat: ${flagWords(t, flag)}.`;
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
  const texts: Record<string, string> = {
    "pens-people-label": t`Italia, ${people.year}: pensionati ogni 100 persone che lavorano`,
    "pens-people-value": words.one.format(people.italy.perHundred),
    "pens-people-note": t`Numero calcolato da questo sito. Non dice chi paga le pensioni.`,
    "pens-people-flags": peopleFlagNote(t, locale, people)
  };
  people.rows.forEach((row, index) => {
    texts[`pens-people-${String(index + 1)}-name`] = countryName(locale, row.geo);
    texts[`pens-people-${String(index + 1)}-value`] = t`${words.one.format(row.perHundred)}\u00a0pensionati`;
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
  const tiles = mix === null ? null : mixTiles(mix);
  if (lead === null || weight === null || history === null || mix === null || tiles === null || people === null || funding === null) return null;
  return {
    "pens-lead": lead,
    ...weightTexts(t, words, weight),
    ...historyTexts(t, words, history),
    ...mixTexts(t, words, mix, tiles),
    ...peopleTexts(t, locale, words, people),
    ...fundingTexts(t, words, funding)
  };
}

// I limiti delle scale da zero: contengono tutte le righe mostrate, così nessuna barra è tagliata.
function weightLimit(weight: WeightFigures): number {
  return roundedLimit([weight.italy, weight.eu]);
}

// Le larghezze dei disegni, per nome di data-lead-width.
export function pensionsWidths(data: PensionsSnapshot): Readonly<Record<string, string>> | null {
  const weight = weightFigures(data);
  const mix = mixFigures(data);
  const people = peopleFigures(data);
  const funding = fundingFigures(data);
  const tiles = mix === null ? null : mixTiles(mix);
  if (weight === null || mix === null || tiles === null || people === null || funding === null) return null;
  // Domanda 1: i due punti sulla stessa scala da zero, e il tratto fra i due. Il tratto comincia dove
  // sta il punto più basso ed è largo la differenza fra le due posizioni già arrotondate, così combacia
  // con i due punti.
  const [italy = 0, eu = 0] = barWidths([weight.italy, weight.eu], weightLimit(weight));
  const widths: Record<string, string> = {
    "pens-weight-it": widthStyle(italy),
    "pens-weight-eu": widthStyle(eu),
    "pens-weight-gap-start": widthStyle(Math.min(italy, eu)),
    "pens-weight-gap": widthStyle(Math.round(Math.abs(italy - eu) * 10) / 10)
  };
  // Domanda 3: il tassello più grande è largo quanto la sua parte della base; la colonna prende il resto.
  widths["pens-mix-lead"] = widthStyle(barWidths([tiles.lead.value], tiles.base)[0] ?? 0);
  // Domanda 4: i quadrati di ogni riga di ogni paese, in colonne del riquadro.
  for (const [index, row] of people.rows.entries()) {
    const cells = unitRows(row.perHundred);
    if (cells === null) return null;
    cells.forEach((count, line) => {
      widths[`pens-people-${String(index + 1)}-row-${String(line + 1)}`] = widthStyle(barWidths([count], UNIT_COLUMNS)[0] ?? 0);
    });
  }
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

// Le altezze dei tasselli della colonna, per nome di data-lead-height: la parte di ciascuno di quello
// che resta dopo il tassello più grande. Un tassello che non c'è vale zero ed è nascosto dalla classe.
export function pensionsHeights(data: PensionsSnapshot): Readonly<Record<string, string>> | null {
  const mix = mixFigures(data);
  const tiles = mix === null ? null : mixTiles(mix);
  if (tiles === null) return null;
  const heights: Record<string, string> = {};
  for (let index = 0; index < MIX_SIDE_TILES; index += 1) {
    const tile = tiles.side[index];
    heights[`pens-mix-side-${String(index + 1)}`] = widthStyle(tile === undefined ? 0 : (barWidths([sideShare(tiles, tile)], 100)[0] ?? 0));
  }
  return heights;
}

// Le classi che dipendono dai dati, per nome di data-lead-class: il blocco dell'Italia in primario (la
// risposta) e gli altri paesi in grigio; i tasselli della colonna, nascosti se non ci sono e senza nome
// dentro se sono troppo bassi per contenerlo.
export function pensionsClasses(data: PensionsSnapshot): Readonly<Record<string, string>> | null {
  const people = peopleFigures(data);
  const mix = mixFigures(data);
  const tiles = mix === null ? null : mixTiles(mix);
  if (people === null || tiles === null) return null;
  const classes: Record<string, string> = {};
  people.rows.forEach((row, index) => {
    classes[`pens-people-${String(index + 1)}`] = `unit-block ${row.geo === "IT" ? "is-answer" : "is-context"}`;
  });
  for (let index = 0; index < MIX_SIDE_TILES; index += 1) {
    const tile = tiles.side[index];
    classes[`pens-mix-side-${String(index + 1)}`] =
      tile === undefined ? "treemap-tile is-missing-row" : `treemap-tile${tileNamed(tiles, tile) ? "" : " is-unnamed"}`;
  }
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
