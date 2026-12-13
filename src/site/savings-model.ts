// /risparmi, «Quanti soldi hanno in banca le famiglie italiane?»: tutte le frasi, le cifre e le larghezze
// delle barre della pagina, dai Conti distributivi sulla ricchezza della Banca d'Italia (wealth.json, lo
// stesso snapshot di /ricchezza). La pagina è HTML statico: le scrive scripts/build-leads.ts, e nessun
// modulo le riscrive nel browser. Foglia senza DOM: la caricano Node e i test.
//
// Che cosa dice la fonte e che cosa calcola il portale:
// - i depositi per famiglia (di tutte le famiglie e di ogni gruppo) e i totali per voce sono pubblicati;
// - le quote di ogni voce sul totale delle attività e il patrimonio senza la casa (patrimonio netto meno
//   abitazioni, per famiglia) sono calcoli del portale, e la pagina lo scrive accanto alla cifra;
// - sono tutte medie: la fonte non pubblica la mediana dei depositi, e la pagina lo dice.
import { barWidths, roundedLimit, widthStyle } from "./answer-bars.ts";
import { moneyFormatters, percentArticle, type SearchHead, wealthPartialQuarter, wealthPeriodLabel } from "./leads.ts";
import { MINUS, numberFormat } from "./text.ts";
import type { InflationSnapshot, Translate, WealthGroupKey, WealthGroupPerHousehold, WealthSeriesRow, WealthSnapshot } from "./types.ts";

// I gruppi di famiglie della fonte, in ordine di patrimonio netto: la metà meno ricca, poi un decimo
// alla volta fino al 10% più ricco.
const GROUP_KEYS = ["b50", "d6", "d7", "d8", "d9", "d10"] as const satisfies readonly WealthGroupKey[];

// Le otto voci delle attività: insieme fanno il totale delle attività pubblicato (sync-wealth.ts lo
// verifica sull'identità attività − passività = patrimonio netto). Il codice è quello del file della fonte.
const ASSET_KEYS = [
  "housing",
  "deposits",
  "financialBusiness",
  "nonFinancialBusiness",
  "fundShares",
  "insurance",
  "debtSecurities",
  "listedShares"
] as const satisfies readonly (keyof WealthSeriesRow & keyof WealthGroupPerHousehold)[];

type AssetKey = (typeof ASSET_KEYS)[number];

function groupLabel(t: Translate, key: WealthGroupKey): string {
  switch (key) {
    case "b50":
      return t`Le 50 meno ricche`;
    case "d6":
      return t`Dalla 51ª alla 60ª`;
    case "d7":
      return t`Dalla 61ª alla 70ª`;
    case "d8":
      return t`Dalla 71ª all’80ª`;
    case "d9":
      return t`Dall’81ª alla 90ª`;
    case "d10":
      return t`Le 10 più ricche`;
  }
}

function assetLabel(t: Translate, key: AssetKey): string {
  switch (key) {
    case "housing":
      return t`Case`;
    case "deposits":
      return t`Depositi`;
    case "financialBusiness":
      return t`Quote di società fuori borsa`;
    case "nonFinancialBusiness":
      return t`Aziende di famiglia`;
    case "fundShares":
      return t`Fondi d’investimento`;
    case "insurance":
      return t`Polizze vita`;
    case "debtSecurities":
      return t`Titoli di Stato e obbligazioni`;
    case "listedShares":
      return t`Azioni in borsa`;
  }
}

interface SavingsData {
  readonly row: WealthSeriesRow;
  readonly deposits: number;
  readonly netWealth: number;
  readonly housing: number;
  // Mutui per famiglia, media di tutte le famiglie: il totale dei mutui per il rapporto fra patrimonio netto
  // per famiglia e patrimonio netto totale (lo stesso numero di famiglie della fonte). Calcolo del portale.
  readonly mortgages: number;
  readonly totalAssets: number;
  readonly assets: readonly (readonly [AssetKey, number])[];
  readonly groups: readonly (readonly [WealthGroupKey, WealthGroupPerHousehold])[];
}

// L'ultimo periodo con tutto quello che la pagina mostra; null se lo snapshot non basta, e allora lo
// script si ferma invece di scrivere una pagina con un buco.
function savingsData(data: WealthSnapshot): SavingsData | null {
  const row = data.series.at(-1);
  if (row === undefined) return null;
  const { deposits, netWealth, housing } = row.perHousehold;
  const totalAssets = row.totalAssets;
  if (deposits === null || netWealth === null || housing === null || totalAssets === null) return null;
  if (row.mortgages === null || row.netWealth === null || row.netWealth <= 0) return null;
  const mortgages = (row.mortgages * netWealth) / row.netWealth;
  const assets: (readonly [AssetKey, number])[] = [];
  for (const key of ASSET_KEYS) {
    const value = row[key];
    if (value === null) return null;
    assets.push([key, value]);
  }
  const groups: (readonly [WealthGroupKey, WealthGroupPerHousehold])[] = [];
  for (const key of GROUP_KEYS) {
    const values = data.groups.find(group => group.key === key)?.years.find(item => item.year === row.year)?.perHousehold;
    if (values?.deposits == null || values.housing === null || values.mortgages === null) return null;
    groups.push([key, values]);
  }
  return { row, deposits, netWealth, housing, mortgages, totalAssets, assets: assets.sort((a, b) => b[1] - a[1]), groups };
}

// Domanda 2: i depositi per famiglia a prezzi dell'ultimo anno ISTAT, solo per gli anni chiusi (quarto
// trimestre) che l'indice copre. Il primo anno, il più alto e l'ultimo: tre punti scelti dai dati.
export interface RealDeposits {
  readonly baseYear: number;
  readonly first: { readonly year: number; readonly value: number; readonly nominal: number };
  readonly peak: { readonly year: number; readonly value: number };
  readonly last: { readonly year: number; readonly value: number; readonly nominal: number };
  readonly points: readonly { readonly year: number; readonly value: number }[];
}

export function realDeposits(data: WealthSnapshot, inflation: InflationSnapshot | null): RealDeposits | null {
  if (inflation === null) return null;
  const points = data.series.flatMap(row => {
    const nominal = row.perHousehold.deposits;
    const index = inflation.index[String(row.year)];
    const closed = row.year !== data.coverage.latestYear || data.coverage.latestQuarter === null || data.coverage.latestQuarter === 4;
    return nominal !== null && closed && row.year <= inflation.latestYear && index !== undefined && Number.isFinite(index) && index > 0
      ? [{ year: row.year, nominal, index }]
      : [];
  });
  const firstPoint = points[0];
  const lastPoint = points.at(-1);
  if (firstPoint === undefined || lastPoint === undefined || firstPoint === lastPoint) return null;
  const real = points.map(point => ({ year: point.year, nominal: point.nominal, value: (point.nominal * lastPoint.index) / point.index }));
  const peak = real.reduce((best, point) => (point.value > best.value ? point : best));
  const first = real[0];
  const last = real.at(-1);
  if (first === undefined || last === undefined) return null;
  return { baseYear: lastPoint.year, first, peak, last, points: real };
}

// Il patrimonio senza la casa e il suo mutuo: patrimonio netto meno il valore delle case, più i mutui, che
// tornano fuori dai debiti insieme alla casa. Resta il resto dei beni meno gli altri prestiti.
function withoutHome(values: WealthGroupPerHousehold): number {
  return values.netWealth - (values.housing ?? 0) + (values.mortgages ?? 0);
}

interface Words {
  readonly lang: string;
  // «54.130 €»
  readonly figure: (value: number) => string;
  // «54.130 euro», dentro una frase.
  readonly euros: (value: number) => string;
  // «11,2%»
  readonly percent: (value: number) => string;
  // «l’11,2%», «il 46,3%»
  readonly share: (value: number) => string;
  readonly billions: (value: number) => string;
  // «7,7»
  readonly decimal: (value: number) => string;
}

function words(t: Translate, locale: string): Words {
  const lang = locale.slice(0, 2);
  const integer = numberFormat(locale, { maximumFractionDigits: 0 });
  const decimal = numberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const minus = (value: number): string => (value < 0 ? MINUS : "");
  const percent = (value: number): string => `${decimal.format(value)}%`;
  const money = moneyFormatters(locale);
  return {
    lang,
    figure: value => t`${minus(value)}${integer.format(Math.abs(Math.round(value)))}\u00a0€`,
    euros: value => t`${minus(value)}${integer.format(Math.abs(Math.round(value)))}\u00a0euro`,
    percent,
    share: value => `${percentArticle(lang, value)}${percent(value)}`,
    billions: value => t`${money.decimal.format(value / 1_000_000_000)}\u00a0miliardi di euro`,
    decimal: value => decimal.format(value)
  };
}

// Il periodo detto in una frase: «nel primo trimestre 2026» o «a fine 2025».
function periodPhrase(t: Translate, data: WealthSnapshot, year: number): string {
  const quarter = wealthPartialQuarter(t, data.coverage, year);
  return quarter === null ? t`a fine ${year}` : t`nel ${quarter} trimestre ${year}`;
}

function capitalize(text: string): string {
  return text.charAt(0).toLocaleUpperCase() + text.slice(1);
}

// La frase d'apertura, che è anche l'inizio della descrizione per i motori di ricerca.
function savingsLead(t: Translate, w: Words, data: WealthSnapshot, s: SavingsData): string {
  const total = s.row.deposits;
  return total === null
    ? t`${capitalize(periodPhrase(t, data, s.row.year))} le famiglie italiane avevano in media ${w.euros(s.deposits)} di depositi.`
    : t`${capitalize(periodPhrase(t, data, s.row.year))} le famiglie italiane avevano ${w.billions(total)} di depositi: in media ${w.euros(s.deposits)} per famiglia.`;
}

// I tasselli della terza domanda, in quattro gruppi di voci della fonte: le case, le imprese (quote di
// società e aziende di famiglia), i depositi e «Altro» (le voci rimaste). Il più grande sta a sinistra,
// largo quanto la sua parte del totale; gli altri in colonna a destra, alti quanto la loro parte di
// quello che resta, «Altro» in fondo. Le aree sono i dati.
type TileKey = "housing" | "business" | "deposits" | "other";

interface Tiles {
  readonly lead: readonly [TileKey, number];
  readonly side: readonly (readonly [TileKey, number])[];
  readonly other: readonly AssetKey[];
}

function tileOf(key: AssetKey): TileKey {
  switch (key) {
    case "housing":
    case "deposits":
      return key;
    case "financialBusiness":
    case "nonFinancialBusiness":
      return "business";
    case "fundShares":
    case "insurance":
    case "debtSecurities":
    case "listedShares":
      return "other";
  }
}

function tiles(s: SavingsData): Tiles | null {
  const sums = new Map<TileKey, number>();
  for (const [key, value] of s.assets) sums.set(tileOf(key), (sums.get(tileOf(key)) ?? 0) + value);
  const ranked = [...sums.entries()].sort((a, b) => (a[0] === "other" ? 1 : b[0] === "other" ? -1 : b[1] - a[1]));
  const [lead, ...side] = ranked;
  if (lead === undefined) return null;
  return { lead, side, other: s.assets.map(([key]) => key).filter(key => tileOf(key) === "other") };
}

function lowerFirst(text: string, locale: string): string {
  return text.charAt(0).toLocaleLowerCase(locale) + text.slice(1);
}

function tileLabel(t: Translate, key: TileKey): string {
  switch (key) {
    case "housing":
      return t`Case`;
    case "business":
      return t`Imprese`;
    case "deposits":
      return t`Depositi`;
    case "other":
      return t`Altro`;
  }
}

// Tutte le scritte della pagina, per nome di data-lead.
export function savingsTexts(t: Translate, locale: string, data: WealthSnapshot, inflation: InflationSnapshot | null): Readonly<Record<string, string>> | null {
  const s = savingsData(data);
  const real = realDeposits(data, inflation);
  const map = s === null ? null : tiles(s);
  if (s === null || real === null || map === null) return null;
  const w = words(t, locale);
  const period = wealthPeriodLabel(t, data.coverage, s.row.year);
  const groupDeposits = Object.fromEntries(s.groups.map(([key, values]) => [key, values.deposits ?? 0]));
  const texts: Record<string, string> = {
    "savings-lead": savingsLead(t, w, data, s),
    "savings-deposits-label": t`Depositi per famiglia, media, ${period}`,
    "savings-deposits-value": w.figure(s.deposits),
    "savings-deposits-title": t`Le famiglie più ricche tirano su la media`,
    "savings-deposits-all": w.figure(s.deposits),
    "savings-deposits-scale-high": w.figure(roundedLimit([s.deposits, ...Object.values(groupDeposits)]))
  };
  for (const [key] of s.groups) {
    texts[`savings-group-${key}-name`] = groupLabel(t, key);
    texts[`savings-group-${key}-deposits`] = w.figure(groupDeposits[key] ?? 0);
  }

  // Domanda 2: i depositi per famiglia a prezzi dell'ultimo anno ISTAT, dal primo anno all'ultimo.
  const change = (real.last.value / real.first.value - 1) * 100;
  const sign = change > 0 ? "+" : change < 0 ? MINUS : "";
  texts["savings-history-label"] = t`Depositi per famiglia, dal ${real.first.year} al ${real.last.year}, tolta l’inflazione`;
  texts["savings-history-value"] = `${sign}${w.percent(Math.abs(change))}`;
  texts["savings-history-note"] =
    t`Nel ${real.first.year} erano ${w.euros(real.first.nominal)} di allora, pari a ${w.euros(real.first.value)} del ${real.baseYear}.`;
  texts["savings-history-title"] = t`Depositi per famiglia, in euro del ${real.baseYear}`;

  // Domanda 3: quanto pesano i depositi su tutto quello che le famiglie possiedono, in tasselli.
  const share = (value: number): string => w.percent((value / s.totalAssets) * 100);
  const depositsTotal = s.assets.find(([key]) => key === "deposits")?.[1] ?? 0;
  texts["savings-assets-label"] = t`Depositi, quota di tutto quello che le famiglie possiedono, ${period}`;
  texts["savings-assets-value"] = share(depositsTotal);
  texts["savings-assets-total"] = w.billions(s.totalAssets);
  texts["savings-tile-lead-name"] = tileLabel(t, map.lead[0]);
  texts["savings-tile-lead-value"] = share(map.lead[1]);
  map.side.forEach(([key, value], index) => {
    const n = String(index + 1);
    texts[`savings-tile-${n}-name`] = tileLabel(t, key);
    texts[`savings-tile-${n}-value`] = share(value);
  });
  texts["savings-tiles-key"] = map.other.length
    ? t`Imprese: quote di società e aziende di famiglia. Altro: ${map.other.map(key => lowerFirst(assetLabel(t, key), locale)).join(", ")}.`
    : "";

  // Domanda 4: il patrimonio senza la casa e il suo mutuo, per famiglia.
  const all = s.netWealth - s.housing + s.mortgages;
  texts["savings-nohouse-label"] = t`Ricchezza senza la casa e il suo mutuo, media, ${period}`;
  texts["savings-nohouse-value"] = w.figure(all);
  const richest = s.groups.find(([key]) => key === "d10")?.[1];
  const times = richest === undefined || all <= 0 ? null : withoutHome(richest) / all;
  texts["savings-nohouse-title"] =
    times === null ? t`Ricchezza senza la casa e il suo mutuo, media per famiglia` : t`Le 10 più ricche: ${w.decimal(times)} volte la media`;
  texts["savings-nohouse-all"] = w.figure(all);
  for (const [key, values] of s.groups) {
    texts[`savings-nohouse-${key}-name`] = groupLabel(t, key);
    texts[`savings-nohouse-${key}-value`] = w.figure(withoutHome(values));
  }
  return texts;
}

// Le larghezze, per nome di data-lead-width: i depositi dei gruppi su una scala da zero e il tassello
// più grande della terza domanda, largo quanto la sua parte del totale.
export function savingsWidths(data: WealthSnapshot): Readonly<Record<string, string>> | null {
  const s = savingsData(data);
  const map = s === null ? null : tiles(s);
  if (s === null || map === null) return null;
  const groupValues = s.groups.map(([, values]) => values.deposits ?? 0);
  const scale = roundedLimit([s.deposits, ...groupValues]);
  const [all = 0, ...groups] = barWidths([s.deposits, ...groupValues], scale);
  const widths: Record<string, string> = { "savings-deposits-all": widthStyle(all) };
  s.groups.forEach(([key], index) => {
    widths[`savings-group-${key}`] = widthStyle(groups[index] ?? 0);
  });
  widths["savings-tile-lead"] = widthStyle(barWidths([map.lead[1]], s.totalAssets)[0] ?? 0);
  return widths;
}

// Le altezze dei tasselli in colonna, per nome di data-lead-height: la loro parte di quello che resta
// dopo il tassello più grande.
export function savingsHeights(data: WealthSnapshot): Readonly<Record<string, string>> | null {
  const s = savingsData(data);
  const map = s === null ? null : tiles(s);
  if (s === null || map === null) return null;
  const rest = s.totalAssets - map.lead[1];
  const heights: Record<string, string> = {};
  const values = barWidths(
    map.side.map(([, value]) => value),
    rest
  );
  values.forEach((value, index) => {
    heights[`savings-tile-${String(index + 1)}`] = `${String(value)}%`;
  });
  return heights;
}

// Il risultato di ricerca della pagina: la media dei depositi nel titolo, perché si cerca «quanti soldi
// ha in banca una famiglia media»; nella descrizione la frase d'apertura e le due estremità.
export function savingsHead(t: Translate, locale: string, data: WealthSnapshot): SearchHead | null {
  const s = savingsData(data);
  if (s === null) return null;
  const w = words(t, locale);
  const bottom = s.groups.find(([key]) => key === "b50")?.[1].deposits ?? null;
  const top = s.groups.find(([key]) => key === "d10")?.[1].deposits ?? null;
  const spread = bottom === null || top === null ? "" : ` ${t`Nella metà meno ricca ${w.euros(bottom)}, nel 10% più ricco ${w.euros(top)}.`}`;
  return {
    title: t`Quanti soldi hanno in banca le famiglie italiane? In media ${w.figure(s.deposits)} di depositi · Come siamo messi?`,
    description: `${savingsLead(t, w, data, s)}${spread} ${t`E dove tengono il resto del patrimonio, con e senza la casa. Banca d’Italia, conti distributivi.`}`
  };
}

// Le classi che dipendono dai dati: il tassello dei depositi è la risposta (in primario), e un tassello
// troppo basso per il suo nome lo lascia alla riga sotto il disegno.
export function savingsClasses(data: WealthSnapshot): Readonly<Record<string, string>> | null {
  const s = savingsData(data);
  const map = s === null ? null : tiles(s);
  if (s === null || map === null) return null;
  const classes: Record<string, string> = {};
  const rest = s.totalAssets - map.lead[1];
  map.side.forEach(([key, value], index) => {
    const names = ["treemap-tile"];
    if (key === "deposits") names.push("is-answer");
    if (value / rest < 0.08) names.push("is-unnamed");
    classes[`savings-tile-${String(index + 1)}`] = names.join(" ");
  });
  classes["savings-tile-lead"] = map.lead[0] === "deposits" ? "treemap-tile treemap-lead is-answer" : "treemap-tile treemap-lead";
  return classes;
}
