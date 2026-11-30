// /ricchezza sul modello A2 (CLAUDE.md, «Il modello A2»): «Quanto possiede una famiglia italiana?»
// risposto con il patrimonio netto mediano, poi quattro domande che si seguono (consegna in
// docs/design/developer-handoff, «Ricchezza», più la composizione, aggiunta il 30 novembre 2026): la
// mediana dal 2010, la quota del 10% più ricco, le voci che compongono il patrimonio e le
// soglie pubblicate, con la ricerca facoltativa dell'intervallo in cui cade un patrimonio. Frasi, cifre
// e larghezze delle barre escono da qui: le scrive nell'HTML scripts/build-leads.ts, le riscrive il
// browser all'arrivo dei dati e a ogni anno scelto sul grafico (src/site/wealth-page.ts), e
// test/wealth.test.ts controlla che dicano quello che dice lo snapshot. Foglia senza DOM.
//
// Una fonte sola: i Conti distributivi sulla ricchezza (DWA) della Banca d'Italia, statistiche che la
// fonte classifica sperimentali. Mediana, media, quote del 10% più ricco e della metà meno ricca e
// soglie p20…p90 sono pubblicate; il 40% centrale (100 meno le due quote pubblicate), il rapporto fra
// media e mediana e le differenze fra due anni sono calcoli del portale, e la pagina lo dice dove li
// mostra. Patrimonio netto, non reddito: quello che una famiglia possiede meno i debiti, a una data.
//
// La ricerca dice fra quali soglie pubblicate cade un patrimonio, mai una posizione dentro l'intervallo:
// fra due soglie la fonte non pubblica altro, e un percentile interpolato sarebbe un dato inventato.

import { barWidths, roundedLimit, waterfallRows, widthStyle } from "./answer-bars.ts";
import { percentArticle, wealthPartialQuarter, wealthPeriodLabel } from "./leads.ts";
import { MINUS, numberFormat, type NumberFormat } from "./text.ts";
import type { InflationSnapshot, Translate, WealthGroup, WealthSeriesRow, WealthSnapshot, WealthThresholdsRow } from "./types.ts";

// --- Le cifre ----------------------------------------------------------------------------------------

// L'ultimo periodo con la mediana: la risposta della pagina.
export function latestMedianRow(data: WealthSnapshot): (WealthSeriesRow & { readonly medianWealth: number }) | null {
  for (const row of [...data.series].reverse()) {
    const { medianWealth } = row;
    if (medianWealth !== null && Number.isFinite(medianWealth)) return { ...row, medianWealth };
  }
  return null;
}

// Un punto della storia della mediana: un anno senza mediana resta un buco, non uno zero.
export interface HistoryPoint {
  readonly year: number;
  readonly value: number | null;
}

// Tutti gli anni della serie, dal primo con la mediana. Per ogni anno l'ultimo trimestre pubblicato: il
// quarto, salvo l'anno più recente se la serie si ferma prima (coverage.latestQuarter).
export function historySeries(data: WealthSnapshot): readonly HistoryPoint[] {
  const first = data.series.findIndex(row => row.medianWealth !== null);
  if (first < 0) return [];
  return data.series.slice(first).map(row => ({ year: row.year, value: row.medianWealth }));
}

// Annual-average consumer prices measure purchasing power, not changes in asset prices.
// A partial wealth year has no annual comparison, even if an unrelated index entry exists.
export function realHistory(
  data: WealthSnapshot,
  inflation: InflationSnapshot | null
): { readonly baseYear: number; readonly points: readonly HistoryPoint[] } | null {
  if (inflation === null) return null;
  const nominal = historySeries(data);
  const covered = nominal.filter(
    point =>
      point.value !== null &&
      point.year <= inflation.latestYear &&
      (point.year !== data.coverage.latestYear || data.coverage.latestQuarter === null || data.coverage.latestQuarter === 4) &&
      Number.isFinite(inflation.index[String(point.year)]) &&
      (inflation.index[String(point.year)] ?? 0) > 0
  );
  const last = covered.at(-1);
  if (last === undefined) return null;
  const base = inflation.index[String(last.year)];
  if (base === undefined || !Number.isFinite(base) || base <= 0) return null;
  return {
    baseYear: last.year,
    points: nominal.map(point => {
      const index = inflation.index[String(point.year)];
      return {
        year: point.year,
        value:
          point.year <= last.year && point.value !== null && index !== undefined && Number.isFinite(index) && index > 0 ? (point.value * base) / index : null
      };
    })
  };
}

export function wealthRealTexts(t: Translate, locale: string, data: WealthSnapshot, inflation: InflationSnapshot | null): Readonly<Record<string, string>> {
  const history = realHistory(data, inflation);
  if (history === null)
    return {
      "wealth-real-note": t`Il confronto corretto per l’inflazione non è disponibile: manca un indice dei prezzi per gli anni del patrimonio.`,
      "wealth-real-method": ""
    };
  const known = history.points.filter(point => point.value !== null);
  const first = known[0];
  const last = known.at(-1);
  if (first === undefined || last === undefined || first.value === null || last.value === null) return {};
  const euro = numberFormat(locale, { maximumFractionDigits: 0 });
  const coverage = history.points.some(point => point.year > history.baseYear) ? t`Per gli anni successivi manca ancora l’indice annuo.` : "";
  return {
    "wealth-real-note":
      `${t`Calcolo del portale con i prezzi al consumo ISTAT.`} ${t`Corretto per l’inflazione, il confronto arriva al ${history.baseYear}: da ${euro.format(first.value)}\u00a0euro nel ${first.year} a ${euro.format(last.value)}\u00a0euro nel ${last.year}, tutti espressi in euro del ${history.baseYear}.`} ${coverage}`.trim(),
    "wealth-real-method": t`Calcolo del portale: patrimonio dell’anno × indice dei prezzi del ${history.baseYear} ÷ indice dell’anno. Usiamo l’indice medio annuo dei prezzi al consumo ISTAT. Serve a confrontare il potere d’acquisto; non misura l’andamento dei prezzi delle case. Il patrimonio è quello di fine anno.`
  };
}

// Le tre quote di un periodo: il 10% più ricco e la metà meno ricca come la Banca d'Italia le pubblica,
// il 40% centrale come complemento a 100 (calcolo del portale, arrotondato a un decimale come le altre
// due). null se una delle due quote pubblicate manca: il complemento di un dato mancante non esiste.
export interface Concentration {
  readonly year: number;
  readonly top10: number;
  readonly bottom50: number;
  readonly middle40: number;
}

export function concentrationOf(row: WealthSeriesRow): Concentration | null {
  const { top10Share, bottom50Share } = row;
  if (top10Share === null || bottom50Share === null || !Number.isFinite(top10Share) || !Number.isFinite(bottom50Share)) return null;
  return { year: row.year, top10: top10Share, bottom50: bottom50Share, middle40: Math.round((100 - top10Share - bottom50Share) * 10) / 10 };
}

export function latestConcentration(data: WealthSnapshot): Concentration | null {
  for (const row of [...data.series].reverse()) {
    const shares = concentrationOf(row);
    if (shares !== null) return shares;
  }
  return null;
}

// Le soglie pubblicate, in ordine: p20, p40, p50 (la mediana), p60, p70, p80, p90. Fra p20 e p40 la
// fonte non pubblica una soglia.
export const THRESHOLD_KEYS = ["p20", "p40", "p50", "p60", "p70", "p80", "p90"] as const;
export type ThresholdKey = (typeof THRESHOLD_KEYS)[number];

// Il percentile di una soglia: p40 → 40.
export function thresholdPercent(key: ThresholdKey): number {
  return Number(key.slice(1));
}

export function latestThresholds(data: WealthSnapshot): WealthThresholdsRow | null {
  return data.thresholds.at(-1) ?? null;
}

// --- La composizione ------------------------------------------------------------------------------------

// Le otto voci dell'attivo che la Banca d'Italia pubblica, nell'ordine della pagina: la casa, poi gli
// strumenti finanziari, poi i beni delle attività in proprio. Sommano il totale delle attività: ogni euro
// sta in una sola voce. I codici sono quelli delle serie DWA (INSTRUMENTS in scripts/sync-wealth.ts).
export const ASSET_KEYS = [
  "housing",
  "deposits",
  "debtSecurities",
  "listedShares",
  "fundShares",
  "insurance",
  "financialBusiness",
  "nonFinancialBusiness"
] as const;
export type AssetKey = (typeof ASSET_KEYS)[number];

// Le voci finanziarie fra le otto: tutte tranne la casa e i beni delle attività in proprio.
const FINANCIAL_KEYS: readonly AssetKey[] = ["deposits", "debtSecurities", "listedShares", "fundShares", "insurance", "financialBusiness"];

const ASSET_CODES: Readonly<Record<AssetKey, string>> = {
  housing: "NUN",
  deposits: "F2M",
  debtSecurities: "F3",
  listedShares: "F511",
  fundShares: "F52",
  insurance: "F62",
  financialBusiness: "F51M",
  nonFinancialBusiness: "NUB"
};

export function assetName(t: Translate, key: AssetKey): string {
  switch (key) {
    case "housing":
      return t`Abitazioni`;
    case "deposits":
      return t`Conti e depositi`;
    case "debtSecurities":
      return t`Titoli di Stato e obbligazioni`;
    case "listedShares":
      return t`Azioni quotate in borsa`;
    case "fundShares":
      return t`Fondi comuni`;
    case "insurance":
      return t`Assicurazioni sulla vita`;
    case "financialBusiness":
      return t`Quote di società non quotate`;
    case "nonFinancialBusiness":
      return t`Beni delle attività in proprio`;
  }
}

// La composizione dell'ultimo periodo che ha tutte le voci: i totali pubblicati e il numero di famiglie.
// La media per famiglia di una voce è il suo totale diviso per le famiglie, un calcolo del portale (per
// abitazioni e depositi coincide con la media che la fonte pubblica: lo controlla test/wealth.test.ts).
// Se manca una voce il periodo si salta: una composizione senza un addendo non somma il totale.
export interface WealthMix {
  readonly year: number;
  readonly households: number;
  readonly totalAssets: number;
  readonly totalLiabilities: number;
  readonly mortgages: number;
  readonly otherDebt: number;
  readonly netWealth: number;
  readonly assets: Readonly<Record<AssetKey, number>>;
}

function mixOf(row: WealthSeriesRow): WealthMix | null {
  const { households, totalAssets, totalLiabilities, mortgages, otherDebt, netWealth } = row;
  const { housing, deposits, debtSecurities, listedShares, fundShares, insurance, financialBusiness, nonFinancialBusiness } = row;
  if (households === null || totalAssets === null || totalLiabilities === null || mortgages === null || otherDebt === null || netWealth === null) return null;
  if (
    housing === null ||
    deposits === null ||
    debtSecurities === null ||
    listedShares === null ||
    fundShares === null ||
    insurance === null ||
    financialBusiness === null ||
    nonFinancialBusiness === null
  )
    return null;
  if (!(households > 0) || !(totalAssets > 0)) return null;
  return {
    year: row.year,
    households,
    totalAssets,
    totalLiabilities,
    mortgages,
    otherDebt,
    netWealth,
    assets: { housing, deposits, debtSecurities, listedShares, fundShares, insurance, financialBusiness, nonFinancialBusiness }
  };
}

export function latestMix(data: WealthSnapshot): WealthMix | null {
  for (const row of [...data.series].reverse()) {
    const mix = mixOf(row);
    if (mix !== null) return mix;
  }
  return null;
}

// Un totale diviso per le famiglie, all'euro.
export function perHousehold(mix: WealthMix, total: number): number {
  return Math.round(total / mix.households);
}

// La quota di una voce sul totale delle attività, con un decimale.
export function assetShare(mix: WealthMix, key: AssetKey): number {
  return Math.round((mix.assets[key] / mix.totalAssets) * 1000) / 10;
}

// --- La ricerca dell'intervallo -------------------------------------------------------------------------

// Dove cade un patrimonio fra le soglie pubblicate. Gli intervalli sono chiusi a sinistra: un patrimonio
// pari a una soglia è «la soglia» (fino a lì sta quella quota di famiglie), uno fra due soglie sta fra
// la più bassa inclusa e la più alta esclusa. Sotto p20 e da p90 in su non c'è altro da dire: la fonte non
// pubblica soglie più fini. Un patrimonio negativo (debiti più grandi dei beni) sta sotto p20.
export type WealthPlacement =
  | { readonly kind: "below"; readonly upper: ThresholdKey }
  | { readonly kind: "at"; readonly at: ThresholdKey }
  | { readonly kind: "between"; readonly lower: ThresholdKey; readonly upper: ThresholdKey }
  | { readonly kind: "above"; readonly lower: ThresholdKey };

export function placeWealth(row: WealthThresholdsRow, value: number): WealthPlacement {
  const first = THRESHOLD_KEYS[0];
  if (value < row[first]) return { kind: "below", upper: first };
  const exact = THRESHOLD_KEYS.find(key => row[key] === value);
  if (exact !== undefined) return { kind: "at", at: exact };
  const last = THRESHOLD_KEYS[THRESHOLD_KEYS.length - 1] ?? "p90";
  if (value > row[last]) return { kind: "above", lower: last };
  const index = THRESHOLD_KEYS.findIndex(key => row[key] > value);
  const upper = THRESHOLD_KEYS[index] ?? last;
  const lower = THRESHOLD_KEYS[index - 1] ?? first;
  return { kind: "between", lower, upper };
}

// --- Le parole ---------------------------------------------------------------------------------------

interface Words {
  readonly lang: string;
  readonly integer: NumberFormat;
  readonly decimal: NumberFormat;
  // «178.262 euro», «−21.842 euro»: un importo dentro una frase.
  readonly euros: (value: number) => string;
  // «178.262 €»: la cifra di una risposta.
  readonly figure: (value: number) => string;
  // «−21.842 €», «+1.500 €»: una differenza, con il segno sempre scritto.
  readonly signed: (value: number) => string;
  // «60,4%».
  readonly percent: (value: number) => string;
  // «il 60,4%», «l’8,1%»: la quota con l'articolo, in italiano.
  readonly share: (value: number) => string;
  // «1° trimestre 2026» o «2025».
  readonly period: (year: number) => string;
  // «T1 2026» o «2025»: lo stesso periodo nella prima colonna delle tabelle, che sul telefono è stretta.
  readonly short: (year: number) => string;
}

function words(t: Translate, locale: string, data: WealthSnapshot): Words {
  const lang = locale.slice(0, 2);
  const integer = numberFormat(locale, { maximumFractionDigits: 0 });
  const decimal = numberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const minus = (value: number): string => (value < 0 ? MINUS : "");
  const percent = (value: number): string => `${decimal.format(value)}%`;
  return {
    lang,
    integer,
    decimal,
    euros: value => t`${minus(value)}${integer.format(Math.abs(value))}\u00a0euro`,
    figure: value => t`${minus(value)}${integer.format(Math.abs(value))}\u00a0€`,
    signed: value => t`${value > 0 ? "+" : minus(value)}${integer.format(Math.abs(value))}\u00a0€`,
    percent,
    share: value => `${percentArticle(lang, value)}${percent(value)}`,
    period: year => wealthPeriodLabel(t, data.coverage, year),
    short: year =>
      year === data.coverage.latestYear && data.coverage.latestQuarter !== null && data.coverage.latestQuarter < 4
        ? t`T${data.coverage.latestQuarter}\u00a0${year}`
        : `${year}`
  };
}

// Il nome leggibile di una soglia; i codici ufficiali restano nei dettagli.
export function thresholdName(t: Translate, key: ThresholdKey): string {
  return t`${thresholdPercent(key)}% delle famiglie`;
}

function medianTexts(t: Translate, w: Words, data: WealthSnapshot, row: WealthSeriesRow & { readonly medianWealth: number }): Record<string, string> {
  const quarter = wealthPartialQuarter(t, data.coverage, row.year);
  const median = row.medianWealth;
  const mean = row.meanWealth;
  const lead =
    quarter === null
      ? t`A fine ${row.year}, metà delle famiglie italiane aveva un patrimonio netto fino a ${w.euros(median)}, l’altra metà da lì in su.`
      : t`Nel ${quarter} trimestre ${row.year}, metà delle famiglie italiane aveva un patrimonio netto fino a ${w.euros(median)}, l’altra metà da lì in su.`;
  const note =
    mean === null || !(mean > 0)
      ? t`La media di questo periodo non è pubblicata.`
      : t`La media è ${w.euros(mean)}: circa ${w.decimal.format(mean / median)} volte la mediana, calcolo del portale.`;
  return {
    "wealth-lead": lead,
    "wealth-median-label": t`Patrimonio netto mediano per famiglia, ${w.period(row.year)}`,
    "wealth-median-value": w.figure(median),
    "wealth-median-note": note,
    "wealth-median-title": t`Mediana e media del patrimonio netto per famiglia, ${w.period(row.year)}, euro`,
    "wealth-median-median": w.integer.format(median),
    "wealth-median-mean": mean === null ? "" : w.integer.format(mean),
    "wealth-median-scale-high": t`${w.integer.format(roundedLimit([median, mean ?? 0]))}\u00a0€`
  };
}

// La seconda domanda all'anno scelto sul grafico (di partenza l'ultimo): la differenza dal primo anno
// della serie, calcolo del portale, in euro correnti.
function historyTexts(t: Translate, w: Words, points: readonly HistoryPoint[], asked: number | null): Record<string, string> | null {
  const known = points.flatMap(point => (point.value === null ? [] : [{ year: point.year, value: point.value }]));
  const first = known[0];
  const last = known.at(-1);
  if (first === undefined || last === undefined) return null;
  const chosen = known.find(point => point.year === asked) ?? last;
  const lowest = known.reduce((low, point) => (point.value < low.value ? point : low), first);
  const delta = chosen.value - first.value;
  const lowestSentence = t`Il valore più basso della serie è del ${w.period(lowest.year)}: ${w.euros(lowest.value)}.`;
  const nominal = t`Euro correnti, non corretti per l’inflazione.`;
  return {
    "wealth-history-label":
      chosen.year === first.year
        ? t`Patrimonio netto mediano per famiglia, ${w.period(first.year)}`
        : t`Patrimonio netto mediano, dal ${w.period(first.year)} al ${w.period(chosen.year)}`,
    "wealth-history-value": chosen.year === first.year ? w.figure(chosen.value) : w.signed(delta),
    "wealth-history-note":
      chosen.year === first.year
        ? t`È il primo anno della serie. ${lowestSentence} ${nominal}`
        : t`Da ${w.euros(first.value)} a ${w.euros(chosen.value)}: la differenza è un calcolo del portale. ${lowestSentence} ${nominal}`,
    "wealth-history-title": t`Patrimonio netto mediano per famiglia, dal ${w.period(first.year)} al ${w.period(last.year)}`
  };
}

function concentrationTexts(t: Translate, w: Words, data: WealthSnapshot, shares: Concentration): Record<string, string> {
  const first = data.series.map(concentrationOf).find(item => item !== null);
  const before = first === undefined || first.year === shares.year ? "" : ` ${t`Nel ${w.period(first.year)} il 10% più ricco aveva ${w.share(first.top10)}.`}`;
  return {
    "wealth-top-label": t`Quota del patrimonio netto di tutte le famiglie che ha il 10% più ricco, ${w.period(shares.year)}`,
    "wealth-top-value": w.percent(shares.top10),
    "wealth-top-note": t`La metà meno ricca ne aveva ${w.share(shares.bottom50)}; il 40% in mezzo ${w.share(shares.middle40)}, cioè 100 meno le due quote pubblicate: calcolo del portale.${before}`,
    "wealth-top-title": t`Quote del patrimonio netto di tutte le famiglie, ${w.period(shares.year)}, per cento`,
    "wealth-share-bottom": w.percent(shares.bottom50),
    "wealth-share-middle": w.percent(shares.middle40),
    "wealth-share-top": w.percent(shares.top10)
  };
}

function thresholdTexts(t: Translate, w: Words, row: WealthThresholdsRow): Record<string, string> {
  const texts: Record<string, string> = {
    "wealth-p90-label": t`Soglia del 10% più ricco, ${w.period(row.year)}`,
    "wealth-p90-value": w.figure(row.p90),
    "wealth-p90-note": t`Da questa cifra in su c’è il 10% delle famiglie con il patrimonio netto più alto. La prima soglia separa il 20% con il patrimonio più basso.`,
    "wealth-thresholds-title": t`Le sette soglie pubblicate, patrimonio netto per famiglia, ${w.period(row.year)}`
  };
  for (const key of THRESHOLD_KEYS) texts[`wealth-threshold-${key}`] = w.figure(row[key]);
  return texts;
}

// La quarta domanda: di che cosa è fatto il patrimonio. La risposta è la voce più grande di tutte, la
// casa, come media su tutte le famiglie; le righe sono le otto voci sul loro totale. I debiti non sono
// sottratti nelle righe: la frase sotto il grafico li dice e arriva al patrimonio netto medio.
function mixTexts(t: Translate, w: Words, mix: WealthMix): Record<string, string> {
  const each = (total: number): number => perHousehold(mix, total);
  const total = each(mix.totalAssets);
  const financial = each(FINANCIAL_KEYS.reduce((sum, key) => sum + mix.assets[key], 0));
  const printed = ASSET_KEYS.reduce((sum, key) => sum + each(mix.assets[key]), 0);
  const gap = printed - total;
  const texts: Record<string, string> = {
    "wealth-mix-label": t`Abitazioni, media su tutte le famiglie, ${w.period(mix.year)}`,
    "wealth-mix-value": w.figure(each(mix.assets.housing)),
    "wealth-mix-note": t`È ${w.share(assetShare(mix, "housing"))} di quello che le famiglie possiedono, in media ${w.euros(total)} per famiglia prima di togliere i debiti. Conti, titoli, azioni, fondi, assicurazioni e quote di società valgono insieme ${w.euros(financial)}: somma del portale.`,
    "wealth-mix-title": t`Che cosa possiedono le famiglie, media per famiglia, ${w.period(mix.year)}, euro`,
    "wealth-mix-total": w.integer.format(total),
    "wealth-mix-scale-high": t`${w.integer.format(roundedLimit([total]))}\u00a0€`,
    "wealth-mix-debt": t`I debiti non sono sottratti in queste righe: in media ${w.euros(each(mix.totalLiabilities))} per famiglia, di cui ${w.euros(each(mix.mortgages))} di mutui per la casa. Tolti i debiti resta il patrimonio netto medio, ${w.euros(each(mix.netWealth))}.`,
    "wealth-mix-rounding":
      gap === 0
        ? ""
        : t`Ogni cifra è arrotondata all’euro per conto suo: le otto righe sommano ${w.euros(printed)}, ${w.integer.format(Math.abs(gap))} ${gap > 0 ? t`in più` : t`in meno`} del totale.`
  };
  for (const key of ASSET_KEYS) texts[`wealth-mix-${key}`] = w.integer.format(each(mix.assets[key]));
  return texts;
}

// Tutte le frasi e le cifre della pagina, per nome di data-lead, con l'anno scelto sul grafico della
// seconda domanda (di partenza l'ultimo). null se lo snapshot non basta.
export function wealthTexts(t: Translate, locale: string, data: WealthSnapshot, year: number | null = null): Readonly<Record<string, string>> | null {
  const row = latestMedianRow(data);
  const shares = latestConcentration(data);
  const thresholds = latestThresholds(data);
  if (row === null || shares === null || thresholds === null) return null;
  const w = words(t, locale, data);
  const history = historyTexts(t, w, historySeries(data), year);
  if (history === null) return null;
  const mix = latestMix(data);
  return {
    ...medianTexts(t, w, data, row),
    ...history,
    ...concentrationTexts(t, w, data, shares),
    ...(mix === null ? {} : mixTexts(t, w, mix)),
    ...thresholdTexts(t, w, thresholds)
  };
}

// Le larghezze delle barre, per nome di data-lead-width: mediana e media sulla stessa scala da zero, le
// tre quote su una scala da 0 a 100.
export function wealthClasses(data: WealthSnapshot): Readonly<Record<string, string>> | null {
  const row = latestMedianRow(data);
  if (row === null) return null;
  return { "wealth-median-mean-row": `bar-row bar-row-static${row.meanWealth === null ? " is-missing-row" : ""}` };
}

export function wealthWidths(data: WealthSnapshot): Readonly<Record<string, string>> | null {
  const row = latestMedianRow(data);
  const shares = latestConcentration(data);
  if (row === null || shares === null) return null;
  const mean = row.meanWealth ?? 0;
  const [median = 0, average = 0] = barWidths([row.medianWealth, mean], roundedLimit([row.medianWealth, mean]));
  const widths: Record<string, string> = {
    "wealth-median-median": widthStyle(median),
    "wealth-median-mean": widthStyle(average),
    "wealth-share-total": "100%"
  };
  const parts = [shares.bottom50, shares.middle40, shares.top10];
  const names = ["bottom", "middle", "top"];
  waterfallRows(100, parts, 100)
    .slice(1, -1)
    .forEach((part, index) => {
      const key = `wealth-share-${names[index] ?? String(index)}`;
      widths[key] = widthStyle(part.width);
      widths[`${key}-offset`] = widthStyle(part.offset);
    });
  // Le otto voci sul loro totale, una dopo l'altra da sinistra: la scala arriva al limite tondo sopra il
  // totale, e ogni riga parte dove finisce la precedente.
  const mix = latestMix(data);
  if (mix !== null) {
    const limit = roundedLimit([mix.totalAssets / mix.households]) * mix.households;
    const reversed = [...ASSET_KEYS].reverse();
    const steps = waterfallRows(
      mix.totalAssets,
      reversed.map(key => mix.assets[key]),
      limit
    );
    widths["wealth-mix-total"] = widthStyle(steps[0]?.width ?? 0);
    steps.slice(1, -1).forEach((part, index) => {
      const key = `wealth-mix-${reversed[index] ?? String(index)}`;
      widths[key] = widthStyle(part.width);
      widths[`${key}-offset`] = widthStyle(part.offset);
    });
  }
  return widths;
}

// --- La ricerca, in parole ------------------------------------------------------------------------------

export interface PlacementText {
  readonly title: string;
  readonly lines: readonly string[];
}

// Il risultato della ricerca: l'intervallo ufficiale fra due soglie, con il periodo, e che cosa non si
// può dire. Nessun percentile stimato dentro l'intervallo.
export function placementText(t: Translate, locale: string, data: WealthSnapshot, value: number): PlacementText | null {
  const row = latestThresholds(data);
  if (row === null) return null;
  const w = words(t, locale, data);
  const named = (key: ThresholdKey): string => t`${thresholdName(t, key)} (${w.figure(row[key])})`;
  const period = w.period(row.year);
  const place = placeWealth(row, value);
  const noPoint = t`Le soglie non dicono in che punto dell’intervallo: fra l’una e l’altra la Banca d’Italia non pubblica altro, e il portale non stima una posizione.`;
  switch (place.kind) {
    case "below":
      return {
        title: t`Sotto la soglia ${named(place.upper)}`,
        lines: [
          t`Nel 20% delle famiglie con il patrimonio netto più basso, ${period}.`,
          t`Sotto la soglia del 20% la Banca d’Italia non pubblica altre soglie: non si può dire di più. Un patrimonio negativo, con debiti più grandi dei beni, sta qui.`
        ]
      };
    case "at":
      return {
        title: t`Esattamente la soglia ${named(place.at)}`,
        lines: [t`Il ${thresholdPercent(place.at)}% delle famiglie ha un patrimonio netto fino a questa cifra, ${period}.`]
      };
    case "between":
      return {
        title: t`Fra la soglia ${named(place.lower)} e la soglia ${named(place.upper)}`,
        lines: [
          t`Fra il ${thresholdPercent(place.lower)}% e il ${thresholdPercent(place.upper)}% delle famiglie ha un patrimonio netto più basso, ${period}.`,
          noPoint
        ]
      };
    case "above":
      return {
        title: t`Sopra la soglia ${named(place.lower)}`,
        lines: [
          t`Nel 10% delle famiglie con il patrimonio netto più alto, ${period}.`,
          t`Sopra la soglia del 90% la Banca d’Italia non pubblica altre soglie: non si può dire di più.`
        ]
      };
  }
}

// --- Le tabelle dei dettagli ------------------------------------------------------------------------------

export interface WealthTable {
  readonly caption: string;
  readonly head: readonly string[];
  readonly rows: readonly (readonly string[])[];
}

export interface WealthTables {
  readonly median: WealthTable;
  readonly shares: WealthTable;
  readonly thresholds: WealthTable;
  // null se nessun periodo ha tutte le voci della composizione.
  readonly mix: WealthTable | null;
  readonly groups: WealthTable | null;
}

// Il nome di un gruppo di famiglie nella tabella: i due estremi con le parole della terza domanda, i decili
// in mezzo con le loro due soglie.
function groupName(t: Translate, group: WealthGroup): string {
  if (group.fromPercentile === 0) return t`Metà meno ricca`;
  if (group.toPercentile === 100) return t`10% più ricco`;
  return t`Dal ${group.fromPercentile}% al ${group.toPercentile}% delle famiglie`;
}

function mixTables(t: Translate, w: Words, data: WealthSnapshot, mix: WealthMix): { readonly mix: WealthTable; readonly groups: WealthTable } {
  const missing = t`n.d.`;
  const billions = (value: number): string => w.decimal.format(value / 1e9);
  const line = (name: string, code: string, total: number, share: string): readonly string[] => [
    name,
    code,
    w.integer.format(perHousehold(mix, total)),
    billions(total),
    share
  ];
  const money = (value: number | null): string => (value === null ? missing : w.integer.format(value));
  return {
    mix: {
      caption: t`Attività, debiti e patrimonio netto delle famiglie, ${w.period(mix.year)}. I totali sono pubblicati dalla Banca d’Italia; la media per famiglia (totale ÷ numero di famiglie) e la quota sul totale delle attività sono calcoli del portale.`,
      head: [t`Voce`, t`Codice DWA`, t`Media per famiglia (€)`, t`Totale (miliardi di €)`, t`Quota delle attività (%)`],
      rows: [
        ...ASSET_KEYS.map(key => line(assetName(t, key), ASSET_CODES[key], mix.assets[key], w.decimal.format(assetShare(mix, key)))),
        line(t`Totale delle attività`, "F_NNA (A)", mix.totalAssets, w.decimal.format(100)),
        line(t`Mutui per la casa`, "F4B", mix.mortgages, ""),
        line(t`Altri debiti`, "F4X", mix.otherDebt, ""),
        line(t`Totale dei debiti`, "F_NNA (L)", mix.totalLiabilities, ""),
        line(t`Patrimonio netto`, "NWA", mix.netWealth, "")
      ]
    },
    groups: {
      caption: t`Media per famiglia dentro ogni gruppo, ${w.period(mix.year)}, in euro, come pubblicata dalla Banca d’Italia. Le famiglie sono ordinate per patrimonio netto. «Altre attività» è il totale delle attività del gruppo meno abitazioni e depositi: calcolo del portale.`,
      head: [t`Gruppo di famiglie`, t`Abitazioni`, t`Conti e depositi`, t`Altre attività (calcolo del portale)`, t`Debiti`, t`Patrimonio netto`],
      rows: data.groups.flatMap(group => {
        const year = group.years.find(item => item.year === mix.year);
        if (year === undefined) return [];
        const { housing, deposits, totalAssets, totalLiabilities, netWealth } = year.perHousehold;
        const other = housing === null || deposits === null ? null : totalAssets - housing - deposits;
        return [[groupName(t, group), money(housing), money(deposits), money(other), money(totalLiabilities), money(netWealth)]];
      })
    }
  };
}

// Le tabelle dei dettagli, dal periodo più recente, con gli stessi numeri delle risposte e delle barre. Un dato che
// manca è «n.d.», mai zero.
export function wealthTables(t: Translate, locale: string, data: WealthSnapshot): WealthTables | null {
  const first = data.series[0];
  const last = data.series.at(-1);
  if (first === undefined || last === undefined) return null;
  const w = words(t, locale, data);
  const missing = t`n.d.`;
  const money = (value: number | null): string => (value === null ? missing : w.integer.format(value));
  const ratio = (row: WealthSeriesRow): string =>
    row.meanWealth === null || row.medianWealth === null || !(row.medianWealth > 0) ? missing : w.decimal.format(row.meanWealth / row.medianWealth);
  const span = t`dal ${w.period(first.year)} al ${w.period(last.year)}`;
  const recent = [...data.series].reverse();
  const mix = latestMix(data);
  const composition = mix === null ? null : mixTables(t, w, data, mix);
  return {
    mix: composition?.mix ?? null,
    groups: composition?.groups ?? null,
    median: {
      caption: t`Patrimonio netto mediano e medio per famiglia, ${span}, dal più recente, in euro correnti come pubblicati dalla Banca d’Italia. Il rapporto fra media e mediana è un calcolo del portale.`,
      head: [t`Periodo`, t`Mediana`, t`Media`, t`Media ÷ mediana`],
      rows: recent.map(row => [w.short(row.year), money(row.medianWealth), money(row.meanWealth), ratio(row)])
    },
    shares: {
      caption: t`Quote del patrimonio netto di tutte le famiglie, ${span}, dal più recente, per cento. Le quote del 10% più ricco e della metà meno ricca sono pubblicate dalla Banca d’Italia; quella del 40% in mezzo è 100 meno le due, un calcolo del portale.`,
      head: [t`Periodo`, t`10% più ricco`, t`Metà meno ricca`, t`40% in mezzo (calcolo del portale)`],
      rows: recent.map(row => {
        const shares = concentrationOf(row);
        return [
          w.short(row.year),
          row.top10Share === null ? missing : w.decimal.format(row.top10Share),
          row.bottom50Share === null ? missing : w.decimal.format(row.bottom50Share),
          shares === null ? missing : w.decimal.format(shares.middle40)
        ];
      })
    },
    thresholds: {
      caption: t`Soglie del patrimonio netto per famiglia pubblicate dalla Banca d’Italia, dal periodo più recente, in euro correnti. Fra p20 e p40 la fonte non pubblica una soglia.`,
      head: [t`Periodo`, ...THRESHOLD_KEYS.map(key => key)],
      rows: [...data.thresholds].reverse().map(row => [w.short(row.year), ...THRESHOLD_KEYS.map(key => w.integer.format(row[key]))])
    }
  };
}
