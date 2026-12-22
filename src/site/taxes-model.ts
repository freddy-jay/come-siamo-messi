// /le-mie-tasse sul modello A2 (CLAUDE.md, «Il modello A2»), nella direzione di «Il dato parla da sé»
// (14 dicembre 2026): «Quanto pesa l’IRPEF sui redditi dichiarati?» risposto con il rapporto fra due
// totali ufficiali MEF, detto come euro su 100, poi tre domande che si seguono, ognuna con la sua forma:
// lo stesso rapporto in quattro gruppi di reddito (una barra per gruppo), da chi viene l’IRPEF (due griglie,
// 100 contribuenti e 100 euro di IRPEF, divise negli stessi quattro gruppi) e l’IRPEF
// netta media nella classe ufficiale che comprende un reddito scritto dal lettore. Frasi, cifre,
// larghezze, altezze e classi escono da qui: le scrive nell'HTML scripts/build-leads.ts, le riscrive il
// browser all'arrivo dei dati (src/site/taxes-page.ts) e test/taxes.test.ts controlla che dicano quello
// che dice lo snapshot. Foglia senza DOM.
//
// Una fonte sola, irpef.json: il «Calcolo dell'IRPEF» per classi di reddito complessivo del MEF,
// Dipartimento delle Finanze, anno d'imposta 2024 (dichiarazioni 2025). Gli ammontari sono in migliaia
// di euro. Sono dati osservati nelle dichiarazioni, non il simulatore a scaglioni di irpef.ts, che qui non
// entra: la pagina non calcola l'imposta di nessuno. Le classi sono classi statistiche, non gli scaglioni
// di legge; l'imposta netta è quella dichiarata, non quella incassata. Sono calcoli del portale, e la
// pagina lo dice nei dettagli di ogni scheda: i rapporti fra totali, le cinque fasce, i tre gruppi e le
// loro quote, la media di classe (imposta netta della classe divisa per tutti i suoi contribuenti, anche
// quelli senza imposta).

import type { CardTable } from "./card-table.ts";
import { roundedLimit } from "./answer-bars.ts";
import { must } from "./errors.ts";
import { INCOME_RANGES, locateIncome, rangeClasses, type IncomeRange } from "./income-classes.ts";
import { scaleBarWidth } from "./scale-bars.ts";
import { numberFormat, type NumberFormat } from "./text.ts";
import type { IrpefClass, IrpefFigures, IrpefSnapshot, Translate } from "./types.ts";
import { unitRowWidths } from "./unit-grid.ts";
import { apportion, gridOffset, gridWidths } from "./people-rows.ts";
import { classPosition, placeLabels, type ClassPosition } from "./class-position.ts";

// Il gruppo più alto dei disegni: le due fasce più alte riunite (oltre 50.000 euro), senza dividere
// nessuna classe MEF. Le cinque fasce restano nelle tabelle dei dettagli.
const TOP_BANDS: readonly number[] = [3, 4];

// Gli ammontari del CSV sono in migliaia di euro: tanti euro per unità.
const THOUSAND = 1000;

// --- Le cifre ---------------------------------------------------------------------------------------
// IRPEF netta ogni 100\u00a0euro di reddito complessivo al netto della cedolare secca: un rapporto fra
// totali, null se il reddito non è positivo (un rapporto su una base negativa non si scrive).
export function per100(netTax: number, income: number): number | null {
  return income > 0 ? (netTax / income) * 100 : null;
}

export interface TaxBand {
  readonly range: IncomeRange;
  readonly classes: readonly number[];
  readonly taxpayers: number;
  readonly income: number;
  readonly netTax: number;
  // IRPEF netta ogni 100\u00a0€ di reddito della fascia.
  readonly ratio: number | null;
  // Le quote sui totali ufficiali MEF (la riga TOTALE), in percentuale.
  readonly taxpayerShare: number;
  readonly taxShare: number;
}

// Un gruppo dei disegni: una fascia, o fasce vicine sommate, con le quote sui totali ufficiali.
export interface TaxGroup {
  readonly lower: number | null;
  readonly upper: number | null;
  // IRPEF netta ogni 100\u00a0€ di reddito del gruppo.
  readonly ratio: number | null;
  readonly taxpayerShare: number;
  readonly taxShare: number;
}

export interface TaxFigures {
  readonly taxYear: number;
  readonly declarationYear: number;
  readonly total: IrpefFigures;
  // Il rapporto nazionale, sulla riga TOTALE.
  readonly ratio: number;
  // La somma delle imposte nette delle classi, che per l'arrotondamento alle migliaia non torna
  // esattamente con il totale ufficiale: la pagina dice la differenza, non la corregge.
  readonly classTaxSum: number;
  readonly bands: readonly TaxBand[];
  readonly top: TaxGroup;
}

function sum(classes: readonly IrpefClass[], members: readonly number[], key: keyof IrpefFigures): number {
  return members.reduce((total, index) => total + must(classes[index], "classe MEF della fascia")[key], 0);
}

export function taxFigures(data: IrpefSnapshot): TaxFigures | null {
  const ratio = per100(data.total.netTax, data.total.incomeNetOfFlatTax);
  const groups = rangeClasses(data.classes);
  if (ratio === null || groups === null || data.total.taxpayers <= 0 || data.total.netTax <= 0) return null;
  const bands = INCOME_RANGES.map((range, index) => {
    const classes = must(groups[index], "classi della fascia");
    const taxpayers = sum(data.classes, classes, "taxpayers");
    const income = sum(data.classes, classes, "incomeNetOfFlatTax");
    const netTax = sum(data.classes, classes, "netTax");
    return {
      range,
      classes,
      taxpayers,
      income,
      netTax,
      ratio: per100(netTax, income),
      taxpayerShare: (taxpayers / data.total.taxpayers) * 100,
      taxShare: (netTax / data.total.netTax) * 100
    };
  });
  const top = TOP_BANDS.map(index => must(bands[index], "fascia del gruppo"));
  return {
    taxYear: data.taxYear,
    declarationYear: data.declarationYear,
    total: data.total,
    ratio,
    classTaxSum: data.classes.reduce((total, item) => total + item.netTax, 0),
    bands,
    // Le somme si fanno sui conteggi e sugli importi, non sulle quote già arrotondate.
    top: {
      lower: must(top[0], "prima fascia del gruppo").range.lower,
      upper: must(top.at(-1), "ultima fascia del gruppo").range.upper,
      ratio: per100(
        top.reduce((total, band) => total + band.netTax, 0),
        top.reduce((total, band) => total + band.income, 0)
      ),
      taxpayerShare: (top.reduce((total, band) => total + band.taxpayers, 0) / data.total.taxpayers) * 100,
      taxShare: (top.reduce((total, band) => total + band.netTax, 0) / data.total.netTax) * 100
    }
  };
}

// La media di una classe: la sua imposta netta (in euro) divisa per tutti i suoi contribuenti, anche
// quelli che non hanno un'imposta netta. Zero è un dato: la classe c'è e non ha imposta.
export function classMeanTax(item: IrpefClass): number | null {
  return item.taxpayers > 0 ? (item.netTax * THOUSAND) / item.taxpayers : null;
}

export interface TaxPlacement {
  readonly value: number;
  readonly classIndex: number;
  readonly item: IrpefClass;
  readonly mean: number | null;
}

// Dove cade un reddito dichiarato: la classe ufficiale (stesse regole dei limiti di /redditi) e la sua
// media. Nessuna imposta personale: la media è della classe.
export function placeTaxIncome(data: IrpefSnapshot, value: number): TaxPlacement {
  const classIndex = locateIncome(data.classes, value);
  const item = must(data.classes[classIndex], "classe dell'importo");
  return { value, classIndex, item, mean: classMeanTax(item) };
}

// --- Le parole --------------------------------------------------------------------------------------
interface TaxWords {
  readonly integer: NumberFormat;
  readonly one: NumberFormat;
  readonly money: (value: number) => string;
  readonly amount: (value: number) => string;
  readonly euros100: (value: number | null) => string;
  readonly percent: (value: number) => string;
  readonly billions: (thousands: number) => string;
}

function taxWords(t: Translate, locale: string): TaxWords {
  const integer = numberFormat(locale, { maximumFractionDigits: 0 });
  const one = numberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const cents = numberFormat(locale, { maximumFractionDigits: 2 });
  return {
    integer,
    one,
    money: value => t`${integer.format(Math.round(value))}\u00a0€`,
    amount: value => t`${cents.format(value)}\u00a0€`,
    euros100: value => (value === null ? t`n.d.` : t`${one.format(value)}\u00a0€`),
    percent: value => `${one.format(value)}%`,
    billions: thousands => one.format(thousands / 1_000_000)
  };
}

// Il nome di una fascia nella tabella («Oltre 20.000, fino a 35.000\u00a0€», come su /redditi), quello corto
// sopra i quadratini («20.000–35.000\u00a0€»: i limiti esatti li dicono la tabella e i dettagli) e quello
// dentro una frase («oltre 20.000 e fino a 35.000\u00a0euro»).
function rangeName(t: Translate, words: TaxWords, range: Limits): string {
  if (range.lower === null) return t`Fino a ${words.money(must(range.upper, "limite della prima fascia"))}`;
  if (range.upper === null) return t`Oltre ${words.money(range.lower)}`;
  return t`Oltre ${words.integer.format(range.lower)}, fino a ${words.money(range.upper)}`;
}

function rangeShort(t: Translate, words: TaxWords, range: Limits): string {
  if (range.lower === null || range.upper === null) return rangeName(t, words, range);
  return t`${words.integer.format(range.lower)}–${words.integer.format(range.upper)}\u00a0€`;
}

interface Limits {
  readonly lower: number | null;
  readonly upper: number | null;
}

function rangePhrase(t: Translate, words: TaxWords, range: Limits): string {
  if (range.lower === null) return t`fino a ${words.integer.format(must(range.upper, "limite della prima fascia"))}\u00a0euro`;
  if (range.upper === null) return t`oltre ${words.integer.format(range.lower)}\u00a0euro`;
  return t`oltre ${words.integer.format(range.lower)} e fino a ${words.integer.format(range.upper)}\u00a0euro`;
}

// Il fondo scala delle barre: il numero tondo sopra il rapporto più alto, uguale per tutte.
function groupLimit(groups: readonly TaxGroup[]): number {
  return roundedLimit(groups.map(group => group.ratio ?? 0));
}

function classCount(figures: TaxFigures): number {
  return figures.bands.reduce((n, band) => n + band.classes.length, 0);
}

// --- Le scritte della pagina ------------------------------------------------------------------------
function leadSentence(t: Translate, words: TaxWords, figures: TaxFigures): string {
  return t`Nel ${figures.taxYear}, su 100\u00a0euro di reddito dichiarato, ${words.one.format(figures.ratio)} sono di imposta sul reddito (IRPEF).`;
}

function totalsTexts(t: Translate, words: TaxWords, figures: TaxFigures): Record<string, string> {
  const { total } = figures;
  return {
    "tax-lead": leadSentence(t, words, figures),
    "tax-phone-value": words.euros100(figures.ratio),
    "tax-phone-context": t`È l’IRPEF ogni 100\u00a0€ di reddito dichiarato nel ${figures.taxYear}.`,
    "tax-totals-note": t`Nelle dichiarazioni presentate nel ${figures.declarationYear} l’IRPEF netta è ${words.billions(total.netTax)}\u00a0miliardi di euro, su ${words.billions(total.incomeNetOfFlatTax)}\u00a0miliardi di reddito complessivo al netto della cedolare secca.`,
    "tax-totals-rounding":
      figures.classTaxSum === total.netTax
        ? t`La somma delle ${classCount(figures)} classi dà lo stesso totale dell’imposta netta.`
        : t`La somma delle imposte nette delle ${classCount(figures)} classi dà ${words.integer.format(figures.classTaxSum)}\u00a0migliaia di euro, ${words.integer.format(Math.abs(figures.classTaxSum - total.netTax))}\u00a0migliaia ${figures.classTaxSum < total.netTax ? t`in meno` : t`in più`} del totale ufficiale: il MEF arrotonda ogni importo alle migliaia. Il portale usa il totale ufficiale e non corregge nessuna classe.`
  };
}

// La cifra della seconda domanda va dal gruppo con i redditi più bassi a quello con i più alti: con la sola
// cifra del più alto, sette lettori su sette la prendevano per la risposta di tutti o si chiedevano perché
// proprio quella (lettura alla cieca del 22 dicembre 2026).
function bandsTexts(t: Translate, words: TaxWords, figures: TaxFigures): Record<string, string> {
  const groups = pairGroups(figures);
  const drawn = groups.filter(group => group.ratio !== null);
  const limit = groupLimit(groups);
  const texts: Record<string, string> = {
    "tax-bands-label": t`IRPEF ogni 100\u00a0euro di reddito nel ${figures.taxYear}, dai redditi più bassi ai più alti`,
    "tax-bands-value": t`da ${words.euros100(must(drawn[0]?.ratio, "rapporto più basso"))} a ${words.euros100(must(drawn.at(-1)?.ratio, "rapporto più alto"))}`,
    "tax-bands-scale-mid": words.integer.format(limit / 2),
    "tax-bands-scale-high": t`${words.integer.format(limit)}\u00a0€`,
    "tax-bands-missing": figures.bands.some(band => band.ratio === null)
      ? t`Le fasce senza un reddito totale positivo non hanno un rapporto calcolabile e non compaiono nel disegno. I valori pubblicati restano nella tabella.`
      : ""
  };
  groups.forEach((group, index) => {
    const n = String(index + 1);
    texts[`tax-band-${n}-name`] = rangeShort(t, words, group);
    texts[`tax-band-${n}-value`] = group.ratio === null ? "" : words.euros100(group.ratio);
  });
  return texts;
}

// I quattro gruppi dei disegni: le tre fasce più basse una per una e le due più alte insieme (TOP_BANDS).
// Gli stessi nella seconda domanda (una barra per gruppo) e nella terza (persone ed euro di IRPEF), con lo
// stesso nome e lo stesso colore: con cinque fasce prima e quattro dopo, sette lettori su sette si fermavano
// a chiedersi perché (lettura alla cieca del 22 dicembre 2026).
export function pairGroups(figures: TaxFigures): readonly TaxGroup[] {
  const low = figures.bands.filter((_band, index) => !TOP_BANDS.includes(index));
  return [
    ...low.map(band => ({ lower: band.range.lower, upper: band.range.upper, ratio: band.ratio, taxpayerShare: band.taxpayerShare, taxShare: band.taxShare })),
    figures.top
  ];
}

function sharesTexts(t: Translate, words: TaxWords, figures: TaxFigures): Record<string, string> {
  const { top } = figures;
  const texts: Record<string, string> = {
    "tax-shares-label": t`Su 100\u00a0euro di IRPEF nel ${figures.taxYear}, vengono da chi ha dichiarato ${rangePhrase(t, words, top)}`,
    "tax-shares-value": words.euros100(top.taxShare),
    "tax-shares-note": t`Sono ${words.one.format(top.taxpayerShare)} contribuenti su 100.`,
    // Le due parentesi dicono lo stesso gruppo, con lo stesso nome della chiave: sono le stesse persone. Le
    // cifre stanno nella risposta e nella chiave, non una terza volta qui (lettura alla cieca del 22
    // dicembre 2026: «7,7 persone» sotto figure intere fermava sei lettori su sette).
    "tax-top-people-value": rangeShort(t, words, top),
    "tax-top-tax-value": rangeShort(t, words, top),
    "tax-shares-totals": t`Totali MEF: ${words.one.format(figures.total.taxpayers / 1_000_000)}\u00a0milioni di contribuenti · ${words.billions(figures.total.netTax)}\u00a0miliardi di euro di IRPEF netta dichiarata.`,
    "tax-shares-rounding":
      figures.classTaxSum === figures.total.netTax
        ? t`Le imposte delle cinque fasce sommano il totale ufficiale MEF.`
        : t`Le imposte delle cinque fasce sommano ${words.integer.format(Math.abs(figures.classTaxSum - figures.total.netTax) * THOUSAND)}\u00a0euro ${figures.classTaxSum < figures.total.netTax ? t`in meno` : t`in più`} del totale ufficiale: gli importi MEF sono arrotondati alle migliaia. Le quote usano il totale ufficiale, senza correzioni.`
  };
  pairGroups(figures).forEach((group, index) => {
    const n = String(index + 1);
    texts[`tax-pair-${n}-name`] = rangeShort(t, words, group);
    texts[`tax-pair-${n}-people`] = words.one.format(group.taxpayerShare);
    texts[`tax-pair-${n}-tax`] = words.one.format(group.taxShare);
  });
  return texts;
}

// Tutte le scritte della pagina, per nome di data-lead: le scrive nell'HTML scripts/build-leads.ts e le
// riscrive il browser all'arrivo dei dati (src/site/taxes-page.ts), con la stessa funzione.
export function taxesTexts(t: Translate, locale: string, data: IrpefSnapshot): Readonly<Record<string, string>> | null {
  const figures = taxFigures(data);
  if (figures === null) return null;
  const words = taxWords(t, locale);
  return {
    ...totalsTexts(t, words, figures),
    ...bandsTexts(t, words, figures),
    ...sharesTexts(t, words, figures)
  };
}

// --- Le larghezze e le classi -----------------------------------------------------------
// L'IRPEF ogni 100 euro di reddito: i quadratini pieni, arrotondati all'unità, per tutti i contribuenti
// insieme (prima domanda), e una barra per ogni gruppo sulla stessa scala da zero (seconda). Un gruppo
// senza rapporto resta vuota, e la sua classe la toglie dalla pagina.
export function taxesWidths(data: IrpefSnapshot): Readonly<Record<string, string>> | null {
  const figures = taxFigures(data);
  if (figures === null) return null;
  const all = unitRowWidths("tax-all", figures.ratio);
  if (all === null) return null;
  const widths: Record<string, string> = { ...all };
  const groups = pairGroups(figures);
  const limit = groupLimit(groups);
  for (const [index, group] of groups.entries()) {
    const fill = scaleBarWidth(group.ratio ?? 0, limit);
    if (fill === null) return null;
    widths[`tax-band-${String(index + 1)}-fill`] = fill;
  }
  // Domanda 3: le stesse quattro parti come 100 persone e come 100 euro di IRPEF, ognuna con i resti più
  // grandi (people-rows.ts), così le due griglie hanno 100 segni ciascuna; il gruppo più alto è l'ultimo,
  // a destra in tutte e due, e le parentesi sotto partono dove finiscono i gruppi prima di lui.
  const people = apportion(groups.map(group => group.taxpayerShare));
  const tax = apportion(groups.map(group => group.taxShare));
  const peopleGrid = people === null ? null : gridWidths("tax-people", people);
  const taxGrid = tax === null ? null : gridWidths("tax-euro", tax);
  if (people === null || tax === null || peopleGrid === null || taxGrid === null) return null;
  const before = (counts: readonly number[]): number => counts.slice(0, -1).reduce((sum, count) => sum + count, 0);
  return { ...widths, ...peopleGrid, ...taxGrid, "tax-people-top-start": gridOffset(before(people)), "tax-euro-top-start": gridOffset(before(tax)) };
}

// Le classi delle barre, per nome di data-lead-class: ogni gruppo ha lo stesso colore nelle due griglie della
// terza domanda (arancio, verde acqua, rosso, come le figure là) e il più alto, «oltre 50.000 euro», è in
// primario in tutte e due. Un gruppo senza rapporto non si disegna.
const LOW_TONES = ["tone-1", "tone-2", "tone-3", "tone-4"] as const;

export function taxesClasses(data: IrpefSnapshot): Readonly<Record<string, string>> | null {
  const figures = taxFigures(data);
  if (figures === null) return null;
  const groups = pairGroups(figures);
  const classes: Record<string, string> = {};
  groups.forEach((group, index) => {
    const tone = index === groups.length - 1 ? "is-answer tone-primary" : (LOW_TONES[index] ?? "tone-rest");
    classes[`tax-band-${String(index + 1)}-block`] = group.ratio === null ? "scale-bar is-missing-row" : `scale-bar ${tone}`;
  });
  return classes;
}

// --- Le tabelle dei dettagli ------------------------------------------------------------------------
export type TaxTable = CardTable;

export interface TaxTables {
  readonly totals: TaxTable;
  readonly bands: TaxTable;
  readonly shares: TaxTable;
  readonly classes: TaxTable;
}

export function taxesTables(t: Translate, locale: string, data: IrpefSnapshot): TaxTables | null {
  const figures = taxFigures(data);
  if (figures === null) return null;
  const words = taxWords(t, locale);
  const { total } = figures;
  const n = (value: number): string => words.integer.format(value);
  // I nomi ufficiali delle classi che una fascia riunisce: «da «…» a «…» (n classi)».
  const members = (band: TaxBand): string => {
    const first = must(data.classes[must(band.classes[0], "prima classe della fascia")], "classe MEF");
    const last = must(data.classes[must(band.classes.at(-1), "ultima classe della fascia")], "classe MEF");
    return t`da «${first.label}» a «${last.label}» (${band.classes.length} classi)`;
  };
  return {
    totals: {
      caption: t`Riga TOTALE del calcolo dell’IRPEF, anno d’imposta ${data.taxYear}, come la pubblica il MEF: frequenze in numero di contribuenti, ammontari in migliaia di euro.`,
      head: [t`Voce MEF`, t`Contribuenti`, t`Ammontare (migliaia di €)`],
      rows: [
        [t`Numero contribuenti`, n(total.taxpayers), t`non è un ammontare`],
        [t`Reddito complessivo`, n(total.incomeCount), n(total.income)],
        [t`Reddito complessivo al netto della cedolare secca`, n(total.incomeNetOfFlatTaxCount), n(total.incomeNetOfFlatTax)],
        [t`Imposta netta`, n(total.netTaxCount), n(total.netTax)]
      ]
    },
    bands: {
      caption: t`IRPEF netta e reddito complessivo al netto della cedolare secca per fascia, anno d’imposta ${data.taxYear}: somme delle classi MEF in migliaia di euro; rapporto ogni 100\u00a0€ calcolato dal portale.`,
      head: [
        t`Fascia`,
        t`Classi MEF`,
        t`Reddito al netto della cedolare secca (migliaia di €)`,
        t`IRPEF netta (migliaia di €)`,
        t`IRPEF ogni 100\u00a0€ di reddito`
      ],
      rows: [
        ...figures.bands.map(band => [rangeName(t, words, band.range), members(band), n(band.income), n(band.netTax), words.euros100(band.ratio)]),
        [t`Totale MEF`, t`${data.classes.length} classi`, n(total.incomeNetOfFlatTax), n(total.netTax), words.euros100(figures.ratio)]
      ]
    },
    shares: {
      caption: t`Contribuenti e IRPEF netta dichiarata per fascia, anno d’imposta ${data.taxYear}: quote sui totali ufficiali MEF, calcolo del portale. Per l’arrotondamento le quote possono non sommare esattamente a 100.`,
      head: [t`Fascia`, t`Contribuenti`, t`Quota dei contribuenti`, t`IRPEF netta (migliaia di €)`, t`Quota dell’IRPEF netta`],
      rows: [
        ...figures.bands.map(band => [
          rangeName(t, words, band.range),
          n(band.taxpayers),
          words.percent(band.taxpayerShare),
          n(band.netTax),
          words.percent(band.taxShare)
        ]),
        [t`Totale MEF`, n(total.taxpayers), "100%", n(total.netTax), "100%"]
      ]
    },
    classes: {
      caption: t`Le ${data.classes.length} classi ufficiali MEF del reddito complessivo, anno d’imposta ${data.taxYear}: contribuenti, quanti hanno un’imposta netta, imposta netta in migliaia di euro e media per contribuente (imposta netta divisa per tutti i contribuenti della classe, calcolo del portale).`,
      head: [t`Classe MEF`, t`Contribuenti`, t`Con imposta netta`, t`Imposta netta (migliaia di €)`, t`Media per contribuente`],
      rows: data.classes.map(item => {
        const mean = classMeanTax(item);
        return [item.label, n(item.taxpayers), n(item.netTaxCount), n(item.netTax), mean === null ? t`n.d.` : words.money(mean)];
      })
    }
  };
}

// --- Il risultato della ricerca ---------------------------------------------------------------------
export interface TaxPlacementText {
  // Sopra la cifra: di quale gruppo è la media, «Media di chi ha dichiarato tra 40.000 e 50.000 euro».
  readonly label: string;
  readonly title: string;
  readonly lines: readonly string[];
  readonly position: ClassPosition | null;
  readonly band: string;
  readonly official: string;
  readonly description: string;
}

// La media della classe è la cifra, e sopra la cifra c'è il gruppo di cui è la media: chi legge non la
// prende per la propria imposta. Sotto, la classe fra 100 contribuenti (class-position.ts), dentro la sua
// fascia della seconda domanda; due righe dicono quante persone sono e che la media non è il calcolo di
// nessuno. Che la media conta anche chi non ha imposta sta nei dettagli della scheda.
export function taxPlacementText(t: Translate, locale: string, data: IrpefSnapshot, value: number): TaxPlacementText {
  const words = taxWords(t, locale);
  const place = placeTaxIncome(data, value);
  const { item } = place;
  const groups = rangeClasses(data.classes);
  const members = groups?.find(group => group.includes(place.classIndex)) ?? null;
  const range = members === null || groups === null ? null : (INCOME_RANGES[groups.indexOf(members)] ?? null);
  const taxpayers = (indices: readonly number[]): number => indices.reduce((sum, index) => sum + (data.classes[index]?.taxpayers ?? 0), 0);
  const position =
    members === null
      ? null
      : classPosition(data.classes.length, place.classIndex, members, data.total.taxpayers, {
          bounds: indices => [taxpayers(indices), taxpayers(indices)],
          known: taxpayers
        });
  const names =
    range === null ? { band: "", official: "", description: "" } : placeLabels(t, value => words.integer.format(value), words.money, range, item.label);
  return {
    label: t`Media di ${classPhrase(t, words.integer, item).toLowerCase()}`,
    title: place.mean === null ? t`L’IRPEF media non si può calcolare` : t`${words.money(place.mean)} di IRPEF`,
    lines: [t`Nel ${data.taxYear} sono ${words.integer.format(item.taxpayers)} persone.`, t`È una media: non è il calcolo della tua imposta.`],
    position,
    ...names
  };
}

// Chi sta nella classe MEF, detto con i suoi due limiti: quale dei due è compreso sta nei dettagli.
function classPhrase(t: Translate, integer: NumberFormat, item: IrpefClass): string {
  const { lower, upper } = item;
  if (lower === 0 && upper === 0) return t`Chi ha dichiarato zero euro`;
  if (lower === null) return t`Chi ha dichiarato meno di ${integer.format(must(upper, "limite superiore della prima classe"))}\u00a0euro`;
  if (upper === null) return t`Chi ha dichiarato oltre ${integer.format(lower)}\u00a0euro`;
  return t`Chi ha dichiarato tra ${integer.format(lower)} e ${integer.format(upper)}\u00a0euro`;
}
