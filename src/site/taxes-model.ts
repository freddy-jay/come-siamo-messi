// /le-mie-tasse sul modello A2 (CLAUDE.md, «Il modello A2»): «Quanto pesa l’IRPEF sui redditi
// dichiarati?» risposto con il rapporto fra due totali ufficiali MEF, poi tre domande che si seguono
// (consegna in docs/design/developer-handoff, «Le mie tasse»): quanta IRPEF risulta ogni 100\u00a0euro di
// reddito nelle cinque fasce, quale parte dei contribuenti e dell’IRPEF sta in ogni fascia, e qual è
// l’IRPEF netta media nella classe ufficiale che comprende un reddito scritto dal lettore. Frasi, cifre e
// larghezze delle barre escono da qui: le scrive nell'HTML scripts/build-leads.ts, le riscrive il
// browser all'arrivo dei dati (src/site/taxes-page.ts) e test/taxes.test.ts controlla che dicano quello
// che dice lo snapshot. Foglia senza DOM.
//
// Una fonte sola, irpef.json: il «Calcolo dell'IRPEF» per classi di reddito complessivo del MEF,
// Dipartimento delle Finanze, anno d'imposta 2024 (dichiarazioni 2025). Gli ammontari sono in migliaia
// di euro. Sono dati osservati nelle dichiarazioni, non il simulatore a scaglioni di irpef.ts, che qui non
// entra: la pagina non calcola l'imposta di nessuno. Le classi sono classi statistiche, non gli scaglioni
// di legge; l'imposta netta è quella dichiarata, non quella incassata. Sono calcoli del portale, e la
// pagina lo dice dove li mostra: i rapporti fra totali, le cinque fasce e le loro quote, la media di
// classe (imposta netta della classe divisa per tutti i suoi contribuenti, anche quelli senza imposta).

import { barWidths, roundedLimit, waterfallRows, widthStyle } from "./answer-bars.ts";
import { must } from "./errors.ts";
import { INCOME_RANGES, classLimits, locateIncome, rangeClasses, rangeOf, type IncomeRange } from "./income-classes.ts";
import { percentArticle } from "./leads.ts";
import { numberFormat, type NumberFormat } from "./text.ts";
import type { IrpefClass, IrpefFigures, IrpefSnapshot, Translate } from "./types.ts";

// Il reddito dell'esempio della quarta domanda, scritto nell'HTML prima che il lettore scriva il suo.
export const EXAMPLE_INCOME = 30_000;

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
}

function sum(classes: readonly IrpefClass[], members: readonly number[], key: keyof IrpefFigures): number {
  return members.reduce((total, index) => total + must(classes[index], "classe MEF della fascia")[key], 0);
}

export function taxFigures(data: IrpefSnapshot): TaxFigures | null {
  const ratio = per100(data.total.netTax, data.total.incomeNetOfFlatTax);
  const groups = rangeClasses(data.classes);
  if (ratio === null || groups === null || data.total.taxpayers <= 0 || data.total.netTax <= 0) return null;
  return {
    taxYear: data.taxYear,
    declarationYear: data.declarationYear,
    total: data.total,
    ratio,
    classTaxSum: data.classes.reduce((total, item) => total + item.netTax, 0),
    bands: INCOME_RANGES.map((range, index) => {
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
    })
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
  readonly band: number;
}

// Dove cade un reddito dichiarato: la classe ufficiale (stesse regole dei limiti di /redditi), la sua
// media e la fascia della seconda domanda. Nessuna imposta personale: la media è della classe.
export function placeTaxIncome(data: IrpefSnapshot, value: number): TaxPlacement {
  const classIndex = locateIncome(data.classes, value);
  const item = must(data.classes[classIndex], "classe dell'importo");
  return { value, classIndex, item, mean: classMeanTax(item), band: rangeOf(value) };
}

// --- Le parole --------------------------------------------------------------------------------------
interface TaxWords {
  readonly integer: NumberFormat;
  readonly one: NumberFormat;
  readonly lang: string;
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
    lang: locale.slice(0, 2).toLowerCase(),
    money: value => t`${integer.format(Math.round(value))}\u00a0€`,
    amount: value => t`${cents.format(value)}\u00a0€`,
    euros100: value => (value === null ? t`n.d.` : t`${one.format(value)}\u00a0€`),
    percent: value => `${one.format(value)}%`,
    billions: thousands => one.format(thousands / 1_000_000)
  };
}

// Il nome di una fascia in riga («Oltre 20.000, fino a 35.000\u00a0€», come su /redditi) e dentro una frase
// («oltre 20.000 e fino a 35.000\u00a0euro»).
function rangeName(t: Translate, words: TaxWords, range: IncomeRange): string {
  if (range.lower === null) return t`Fino a ${words.money(must(range.upper, "limite della prima fascia"))}`;
  if (range.upper === null) return t`Oltre ${words.money(range.lower)}`;
  return t`Oltre ${words.integer.format(range.lower)}, fino a ${words.money(range.upper)}`;
}

function rangePhrase(t: Translate, words: TaxWords, range: IncomeRange): string {
  if (range.lower === null) return t`fino a ${words.integer.format(must(range.upper, "limite della prima fascia"))}\u00a0euro`;
  if (range.upper === null) return t`oltre ${words.integer.format(range.lower)}\u00a0euro`;
  return t`oltre ${words.integer.format(range.lower)} e fino a ${words.integer.format(range.upper)}\u00a0euro`;
}

// Una quota con il suo articolo («il 34,1%», «l’1,8%»): in inglese l'articolo non c'è.
function shareWithArticle(words: TaxWords, value: number): string {
  return `${percentArticle(words.lang, Math.round(value * 10) / 10)}${words.percent(value)}`;
}

// La fascia con il valore più alto (a pari valore, la prima): la cifra della seconda e della terza domanda.
function highest(bands: readonly TaxBand[], value: (band: TaxBand) => number | null): number {
  let best = 0;
  bands.forEach((band, index) => {
    const current = value(band);
    const top = value(must(bands[best], "fascia"));
    if (current !== null && (top === null || current > top)) best = index;
  });
  return best;
}

// --- Le scritte della pagina ------------------------------------------------------------------------
function leadSentence(t: Translate, words: TaxWords, figures: TaxFigures): string {
  return t`Per il ${figures.taxYear} risultano circa ${words.one.format(figures.ratio)}\u00a0euro di IRPEF netta dichiarata ogni 100\u00a0euro di reddito complessivo, esclusi gli affitti tassati a parte. Sono ${words.billions(figures.total.netTax)}\u00a0miliardi di imposta su ${words.billions(figures.total.incomeNetOfFlatTax)}\u00a0miliardi di reddito: un rapporto fra totali, non la percentuale dovuta da ciascuno.`;
}

function totalsTexts(t: Translate, words: TaxWords, figures: TaxFigures): Record<string, string> {
  const { total } = figures;
  return {
    "tax-lead": leadSentence(t, words, figures),
    "tax-ratio-label": t`IRPEF netta ogni 100\u00a0€ di reddito complessivo al netto della cedolare secca, anno d’imposta ${figures.taxYear}`,
    "tax-ratio-value": words.euros100(figures.ratio),
    "tax-ratio-note": t`Rapporto fra due totali ufficiali MEF delle dichiarazioni presentate nel ${figures.declarationYear}: non è l’aliquota di ogni contribuente.`,
    "tax-totals-title": t`Due totali dalle stesse dichiarazioni, anno d’imposta ${figures.taxYear}, miliardi di euro`,
    "tax-total-income-value": words.billions(total.incomeNetOfFlatTax),
    "tax-total-tax-value": words.billions(total.netTax),
    "tax-totals-scale-high": t`${words.integer.format(totalsLimit(figures) / 1_000_000)}\u00a0mld\u00a0€`,
    "tax-totals-rounding":
      figures.classTaxSum === total.netTax
        ? t`La somma delle ${figures.bands.reduce((n, band) => n + band.classes.length, 0)} classi dà lo stesso totale dell’imposta netta.`
        : t`La somma delle imposte nette delle ${figures.bands.reduce((n, band) => n + band.classes.length, 0)} classi dà ${words.integer.format(figures.classTaxSum)}\u00a0migliaia di euro, ${words.integer.format(Math.abs(figures.classTaxSum - total.netTax))}\u00a0migliaia ${figures.classTaxSum < total.netTax ? t`in meno` : t`in più`} del totale ufficiale: il MEF arrotonda ogni importo alle migliaia. Il portale usa il totale ufficiale e non corregge nessuna classe.`
  };
}

function bandsTexts(t: Translate, words: TaxWords, data: IrpefSnapshot, figures: TaxFigures): Record<string, string> {
  const top = must(figures.bands[highest(figures.bands, band => band.ratio)], "fascia del rapporto più alto");
  const first = must(figures.bands[0], "prima fascia");
  const last = must(figures.bands.at(-1), "ultima fascia");
  const middle = figures.bands.slice(1, -1);
  const ratios = figures.bands.map(band => band.ratio);
  const known = ratios.flatMap(value => (value === null ? [] : [value]));
  const middleRatios = middle.flatMap(band => (band.ratio === null ? [] : [words.one.format(band.ratio)]));
  const [a, b, c] = middleRatios;
  const middleText =
    middle.length === 3 && a !== undefined && b !== undefined && c !== undefined ? t`Nelle tre fasce intermedie è ${a}, ${b} e ${c}\u00a0euro.` : "";
  const low = first.ratio;
  const high = last.ratio;
  // «varia da … a …» solo se le due fasce agli estremi hanno davvero il rapporto più basso e il più alto.
  const ends =
    low !== null && high !== null && known.length === ratios.length && low === Math.min(...known) && high === Math.max(...known)
      ? t`Il rapporto fra i totali dichiarati varia da ${words.one.format(low)}\u00a0euro di imposta netta ogni 100\u00a0euro di reddito complessivo al netto della cedolare secca nella fascia ${rangePhrase(t, words, first.range)} a ${words.one.format(high)}\u00a0euro nella fascia ${rangePhrase(t, words, last.range)}.`
      : t`Il rapporto fra i totali dichiarati è ${words.euros100(first.ratio)} di imposta netta ogni 100\u00a0euro di reddito complessivo al netto della cedolare secca nella fascia ${rangePhrase(t, words, first.range)} e ${words.euros100(last.ratio)} nella fascia ${rangePhrase(t, words, last.range)}.`;
  const texts: Record<string, string> = {
    "tax-bands-label": t`IRPEF netta ogni 100\u00a0€ di reddito nella fascia ${rangePhrase(t, words, top.range)}, anno d’imposta ${figures.taxYear}`,
    "tax-bands-value": words.euros100(top.ratio),
    "tax-bands-note":
      known.length < ratios.length
        ? t`Le fasce senza un reddito totale positivo non hanno un rapporto calcolabile e non compaiono nel grafico. I valori pubblicati restano nella tabella.`
        : middleText === ""
          ? ends
          : `${ends} ${middleText}`,
    "tax-bands-title": t`IRPEF netta ogni 100\u00a0€ di reddito della fascia, ${figures.taxYear}, euro`,
    "tax-bands-scale-high": t`${words.integer.format(bandsLimit(figures))}\u00a0€`
  };
  figures.bands.forEach((band, index) => {
    const n = String(index + 1);
    const firstClass = must(data.classes[must(band.classes[0], "prima classe della fascia")], "classe MEF");
    const lastClass = must(data.classes[must(band.classes.at(-1), "ultima classe della fascia")], "classe MEF");
    texts[`tax-band-${n}-name`] = rangeName(t, words, band.range);
    texts[`tax-band-${n}-value`] = band.ratio === null ? "" : words.euros100(band.ratio);
    texts[`tax-band-${n}-official`] =
      t`Classi MEF comprese: da «${firstClass.label}» a «${lastClass.label}» (${band.classes.length} classi). IRPEF netta ${words.billions(band.netTax)}\u00a0miliardi di euro su ${words.billions(band.income)}\u00a0miliardi di reddito complessivo al netto della cedolare secca.`;
  });
  return texts;
}

function sharesTexts(t: Translate, words: TaxWords, figures: TaxFigures): Record<string, string> {
  const topIndex = highest(figures.bands, band => band.taxShare);
  const top = must(figures.bands[topIndex], "fascia con più IRPEF");
  const lastIndex = figures.bands.length - 1;
  const last = must(figures.bands[lastIndex], "ultima fascia");
  // La quota dell'IRPEF della fascia è già la cifra in grande: la frase dice l'altra metà del confronto.
  const main = t`Nella stessa fascia sta ${shareWithArticle(words, top.taxpayerShare)} dei contribuenti.`;
  const tail =
    topIndex === lastIndex
      ? ""
      : t`Nella fascia ${rangePhrase(t, words, last.range)}, ${shareWithArticle(words, last.taxpayerShare)} dei contribuenti rappresenta ${shareWithArticle(words, last.taxShare)} dell’IRPEF netta dichiarata.`;
  const texts: Record<string, string> = {
    "tax-shares-label": t`Quota dell’IRPEF netta dichiarata nella fascia ${rangePhrase(t, words, top.range)}, anno d’imposta ${figures.taxYear}`,
    "tax-shares-value": words.percent(top.taxShare),
    "tax-shares-note": tail === "" ? main : `${main} ${tail}`,
    "tax-shares-title": t`Contribuenti e IRPEF netta dichiarata per fascia, ${figures.taxYear}, in % dei rispettivi totali`,
    "tax-shares-scale-high": "100%",
    "tax-shares-rounding":
      figures.classTaxSum === figures.total.netTax
        ? t`Le imposte delle cinque fasce sommano il totale ufficiale MEF.`
        : t`Le imposte delle cinque fasce sommano ${words.integer.format(Math.abs(figures.classTaxSum - figures.total.netTax) * THOUSAND)}\u00a0euro ${figures.classTaxSum < figures.total.netTax ? t`in meno` : t`in più`} del totale ufficiale: gli importi MEF sono arrotondati alle migliaia. Le quote usano il totale ufficiale, senza correzioni.`
  };
  figures.bands.forEach((band, index) => {
    const n = String(index + 1);
    const name = rangeName(t, words, band.range);
    texts[`tax-share-${n}-people-name`] = name;
    texts[`tax-share-${n}-people-value`] = words.percent(band.taxpayerShare);
    // Ogni composizione ripete i nomi delle fasce: resta leggibile anche da sola.
    texts[`tax-share-${n}-tax-band`] = name;
    texts[`tax-share-${n}-tax-value`] = words.percent(band.taxShare);
  });
  return texts;
}

// La stessa risposta serve all'esempio statico e al reddito scritto dal lettore. Il nome MEF,
// l'anno e la media si aggiornano insieme: nessuna cifra dell'esempio resta sopra un'altra classe.
export function taxClassTexts(t: Translate, locale: string, data: IrpefSnapshot, value: number, kind: "example" | "search"): Readonly<Record<string, string>> {
  const words = taxWords(t, locale);
  const place = placeTaxIncome(data, value);
  const mean = place.mean === null ? t`Media non disponibile` : words.money(place.mean);
  const about = t`${words.amount(value)} di reddito dichiarato: classe MEF «${place.item.label}».`;
  const calculation =
    place.mean === null
      ? t`La media della classe non è disponibile.`
      : t`Imposta netta divisa per tutti i ${words.integer.format(place.item.taxpayers)} contribuenti della classe: calcolo del portale.`;
  return {
    "tax-class-label":
      kind === "example"
        ? t`Esempio con ${words.amount(value)} di reddito: IRPEF netta media della classe, anno d’imposta ${data.taxYear}`
        : t`IRPEF netta media nella classe MEF «${place.item.label}», anno d’imposta ${data.taxYear}`,
    "tax-class-value": mean,
    "tax-class-note": `${about} ${calculation}`
  };
}

// Tutte le scritte della pagina, per nome di data-lead: le scrive nell'HTML scripts/build-leads.ts e le
// riscrive il browser all'arrivo dei dati (src/site/taxes-page.ts), con la stessa funzione.
export function taxesTexts(t: Translate, locale: string, data: IrpefSnapshot): Readonly<Record<string, string>> | null {
  const figures = taxFigures(data);
  if (figures === null) return null;
  const words = taxWords(t, locale);
  return {
    ...totalsTexts(t, words, figures),
    ...bandsTexts(t, words, data, figures),
    ...sharesTexts(t, words, figures),
    ...taxClassTexts(t, locale, data, EXAMPLE_INCOME, "example")
  };
}

// --- Le larghezze -----------------------------------------------------------------------------------
// Le tre scale, da zero: in migliaia di euro per i due totali, in euro ogni 100 per le fasce, in
// percentuale per le quote (contribuenti e IRPEF sulla stessa scala, perché sono righe affiancate).
function totalsLimit(figures: TaxFigures): number {
  return roundedLimit([figures.total.incomeNetOfFlatTax / 1_000_000, figures.total.netTax / 1_000_000]) * 1_000_000;
}

function bandsLimit(figures: TaxFigures): number {
  return roundedLimit(figures.bands.map(band => band.ratio ?? 0));
}

export function taxesWidths(data: IrpefSnapshot): Readonly<Record<string, string>> | null {
  const figures = taxFigures(data);
  if (figures === null) return null;
  const widths: Record<string, string> = {};
  const [income = 0, tax = 0] = barWidths([figures.total.incomeNetOfFlatTax, figures.total.netTax], totalsLimit(figures));
  widths["tax-total-income"] = widthStyle(income);
  widths["tax-total-tax"] = widthStyle(tax);
  barWidths(
    figures.bands.map(band => band.ratio ?? 0),
    bandsLimit(figures)
  ).forEach((width, index) => {
    widths[`tax-band-${String(index + 1)}`] = widthStyle(width);
  });
  // Due composizioni distinte. Il denominatore è il totale ufficiale anche quando gli importi
  // arrotondati delle classi lasciano un piccolo residuo: non si rinormalizzano le cinque quote.
  for (const kind of ["people", "tax"] as const) {
    widths[`tax-share-${kind}-total`] = "100%";
    const parts = figures.bands.map(band => (kind === "people" ? band.taxpayerShare : band.taxShare));
    waterfallRows(100, parts, 100)
      .slice(1, -1)
      .forEach((part, index) => {
        const key = `tax-share-${String(index + 1)}-${kind}`;
        widths[key] = widthStyle(part.width);
        widths[`${key}-offset`] = widthStyle(part.offset);
      });
  }
  return widths;
}

// La barra della risposta della seconda domanda (il rapporto più alto) nel primario, le altre in grigio:
// per nome di data-lead-class.
export function taxesClasses(data: IrpefSnapshot): Readonly<Record<string, string>> | null {
  const figures = taxFigures(data);
  if (figures === null) return null;
  const top = highest(figures.bands, band => band.ratio);
  return Object.fromEntries(
    figures.bands.flatMap((band, index) => [
      [`tax-band-${index + 1}`, index === top ? "bar-row-bar is-answer" : "bar-row-bar is-context"],
      [`tax-band-${index + 1}-row`, `tax-band-item${band.ratio === null ? " is-missing-row" : ""}`]
    ])
  );
}

// --- Le tabelle dei dettagli ------------------------------------------------------------------------
export interface TaxTable {
  readonly caption: string;
  readonly head: readonly string[];
  readonly rows: readonly (readonly string[])[];
}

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
        ...figures.bands.map(band => [
          rangeName(t, words, band.range),
          String(band.classes.length),
          n(band.income),
          n(band.netTax),
          words.euros100(band.ratio)
        ]),
        [t`Totale MEF`, String(data.classes.length), n(total.incomeNetOfFlatTax), n(total.netTax), words.euros100(figures.ratio)]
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
  readonly title: string;
  readonly lines: readonly string[];
}

export function taxPlacementText(t: Translate, locale: string, data: IrpefSnapshot, value: number): TaxPlacementText {
  const words = taxWords(t, locale);
  const place = placeTaxIncome(data, value);
  const range = must(INCOME_RANGES[place.band], "fascia dell'importo");
  const figures = taxFigures(data);
  const band = figures?.bands[place.band];
  const { item } = place;
  return {
    title: t`${words.amount(place.value)}: classe MEF «${item.label}»`,
    lines: [
      classLimits(t, words.money, item),
      place.mean === null
        ? t`L’IRPEF netta media della classe non si può calcolare.`
        : t`IRPEF netta media della classe: ${words.money(place.mean)} per contribuente, anno d’imposta ${data.taxYear} (imposta netta MEF divisa per tutti i ${words.integer.format(item.taxpayers)} contribuenti della classe, calcolo del portale).`,
      item.netTaxCount === 1
        ? t`Nella classe 1 contribuente su ${words.integer.format(item.taxpayers)} ha un’imposta netta; la media comprende anche gli altri.`
        : t`Nella classe ${words.integer.format(item.netTaxCount)} contribuenti su ${words.integer.format(item.taxpayers)} hanno un’imposta netta; la media comprende anche gli altri.`,
      band === undefined
        ? t`Sta nella fascia «${rangeName(t, words, range)}».`
        : band.ratio === null
          ? `${t`Sta nella fascia «${rangeName(t, words, range)}».`} ${t`Il rapporto della fascia non è calcolabile perché il reddito totale non è positivo.`}`
          : t`Sta nella fascia «${rangeName(t, words, range)}», con ${words.euros100(band.ratio)} di IRPEF netta ogni 100\u00a0€ di reddito.`,
      t`È la media della classe, non il calcolo della tua imposta: chi è nella stessa classe può dichiarare un’imposta molto diversa.`
    ]
  };
}
