// /risparmi, «Quanti soldi hanno in banca le famiglie italiane?»: tutte le frasi, le cifre, le larghezze
// delle barre e le altezze delle pile della pagina, dai Conti distributivi sulla ricchezza della Banca d'Italia (wealth.json, lo
// stesso snapshot di /ricchezza). La pagina è HTML statico: le scrive scripts/build-leads.ts, e nessun
// modulo le riscrive nel browser. Foglia senza DOM: la caricano Node e i test.
//
// Che cosa dice la fonte e che cosa calcola il portale:
// - i depositi per famiglia (di tutte le famiglie e di ogni gruppo) e i totali per voce sono pubblicati;
// - le quote di ogni voce sul totale delle attività e il patrimonio senza la casa (patrimonio netto meno
//   abitazioni, per famiglia) sono calcoli del portale, e la pagina lo scrive accanto alla cifra;
// - sono tutte medie: la fonte non pubblica la mediana dei depositi, e la pagina lo dice.
import { roundedLimit } from "./answer-bars.ts";
import { pileHeight } from "./coin-piles.ts";
import { scaleBarWidth } from "./scale-bars.ts";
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
  // «125.000», la tacca a metà di una scala che dice l'unità all'estremità.
  readonly number: (value: number) => string;
  // «54.130 euro», dentro una frase.
  readonly euros: (value: number) => string;
  // «11,2%»
  readonly percent: (value: number) => string;
  // «l’11,2%», «il 46,3%»
  readonly share: (value: number) => string;
  readonly billions: (value: number) => string;
  // «1.356,3», per una frase che dice l'unità una volta sola.
  readonly billionsNumber: (value: number) => string;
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
    number: value => `${minus(value)}${integer.format(Math.abs(Math.round(value)))}`,
    euros: value => t`${minus(value)}${integer.format(Math.abs(Math.round(value)))}\u00a0euro`,
    percent,
    share: value => `${percentArticle(lang, value)}${percent(value)}`,
    billions: value => t`${money.decimal.format(value / 1_000_000_000)}\u00a0miliardi di euro`,
    billionsNumber: value => money.decimal.format(value / 1_000_000_000),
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
// La frase d'apertura: il totale, la media di tutte le famiglie e, insieme, quella della metà con meno
// patrimonio e del 10% con più patrimonio (revisione dell'anteprima, 14 dicembre 2026: la sola media si
// leggeva come il conto di una famiglia qualsiasi). Quanto ha la famiglia tipica la fonte non lo dice, e
// la riga sotto la frase lo scrive.
function savingsLead(t: Translate, w: Words, data: WealthSnapshot, s: SavingsData): string {
  const total = s.row.deposits;
  const period = capitalize(periodPhrase(t, data, s.row.year));
  const lower = s.groups.find(([key]) => key === "b50")?.[1].deposits ?? null;
  const top = s.groups.find(([key]) => key === "d10")?.[1].deposits ?? null;
  const groups = lower === null || top === null ? "" : t`, ${w.euros(lower)} nella metà con meno patrimonio e ${w.euros(top)} nel 10% con più patrimonio`;
  return total === null
    ? t`${period} le famiglie italiane avevano in media ${w.euros(s.deposits)} di depositi${groups}.`
    : t`${period} le famiglie italiane avevano ${w.billions(total)} di depositi: in media ${w.euros(s.deposits)} per famiglia${groups}.`;
}

// Le pile della terza domanda: tutto quello che le famiglie possiedono detto come 100 euro, in quattro
// gruppi di voci della fonte: le case, le imprese (quote di società e aziende di famiglia), i depositi e
// le altre voci (fondi, polizze, titoli, azioni). Una moneta è un euro ogni 100: le monete di una pila sono
// la sua parte del totale delle attività, senza riscalare, dalla più alta alla più bassa.
type PileKey = "housing" | "business" | "deposits" | "other";

interface Pile {
  readonly key: PileKey;
  readonly value: number;
  // La parte su 100 del totale, piena: l'altezza della pila.
  readonly coins: number;
  // La cifra scritta sopra la pila, con un decimale: quella delle altre voci è quello che resta di 100,
  // così le cifre stampate sommano a 100 (entro un quarto di euro dalla parte piena).
  readonly printed: number;
}

const REST_TOLERANCE = 0.25;

function pileOf(key: AssetKey): PileKey {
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

function piles(s: SavingsData): readonly Pile[] | null {
  if (!(s.totalAssets > 0)) return null;
  const sums = new Map<PileKey, number>();
  for (const [key, value] of s.assets) sums.set(pileOf(key), (sums.get(pileOf(key)) ?? 0) + value);
  const ranked = [...sums.entries()].sort((a, b) => b[1] - a[1]).map(([key, value]) => ({ key, value, coins: (value / s.totalAssets) * 100 }));
  const tenths = ranked.map(pile => Math.round(pile.coins * 10));
  const restIndex = ranked.findIndex(pile => pile.key === "other");
  const covered = ranked.reduce((sum, pile) => sum + pile.value, 0);
  const others = tenths.reduce((sum, value, index) => (index === restIndex ? sum : sum + value), 0);
  const left = (1000 - others) / 10;
  const fits =
    restIndex >= 0 && Math.abs(covered - s.totalAssets) <= s.totalAssets / 2000 && Math.abs(left - (ranked[restIndex]?.coins ?? 0)) <= REST_TOLERANCE;
  return ranked.map((pile, index) => ({ ...pile, printed: fits && index === restIndex ? left : (tenths[index] ?? 0) / 10 }));
}

function pileLabel(t: Translate, key: PileKey): string {
  switch (key) {
    case "housing":
      return t`Case`;
    case "business":
      return t`Imprese di famiglia e quote di società`;
    case "deposits":
      return t`Depositi`;
    case "other":
      return t`Fondi, polizze, titoli e azioni`;
  }
}

// Le barre della prima e della quarta domanda: tutte le famiglie, poi i sei gruppi, sulla stessa scala da
// zero. La scala finisce su un numero tondo sopra la barra più lunga (roundedLimit), con la tacca a metà.
function barLimit(values: readonly number[]): number {
  return roundedLimit(values);
}

// Tutte le scritte della pagina, per nome di data-lead.
export function savingsTexts(t: Translate, locale: string, data: WealthSnapshot, inflation: InflationSnapshot | null): Readonly<Record<string, string>> | null {
  const s = savingsData(data);
  const real = realDeposits(data, inflation);
  const stack = s === null ? null : piles(s);
  if (s === null || real === null || stack === null) return null;
  const w = words(t, locale);
  const period = wealthPeriodLabel(t, data.coverage, s.row.year);
  const groupDeposits = s.groups.map(([, values]) => values.deposits ?? 0);
  const depositsLimit = barLimit([s.deposits, ...groupDeposits]);
  const texts: Record<string, string> = {
    "savings-lead": savingsLead(t, w, data, s),
    "savings-phone-value": w.figure(s.deposits),
    "savings-phone-context": t`Per famiglia, dividendo in parti uguali i depositi stimati ${periodPhrase(t, data, s.row.year)}.`,
    "savings-deposits-label": t`Depositi per famiglia, ${period}: media di tutte le famiglie`,
    "savings-deposits-value": w.figure(s.deposits),
    "savings-deposits-all": w.figure(s.deposits),
    "savings-deposits-scale-mid": w.number(depositsLimit / 2),
    "savings-deposits-scale-high": w.figure(depositsLimit)
  };
  for (const [key, values] of s.groups) {
    texts[`savings-group-${key}-name`] = groupLabel(t, key);
    texts[`savings-group-${key}-deposits`] = w.figure(values.deposits ?? 0);
  }

  // Domanda 2: i depositi per famiglia a prezzi dell'ultimo anno ISTAT, dal primo anno all'ultimo.
  const change = (real.last.value / real.first.value - 1) * 100;
  const sign = change > 0 ? "+" : change < 0 ? MINUS : "";
  texts["savings-history-label"] = t`Depositi per famiglia, dal ${real.first.year} al ${real.last.year}, tolta l’inflazione`;
  texts["savings-history-value"] = `${sign}${w.percent(Math.abs(change))}`;
  texts["savings-history-note"] =
    t`Nel ${real.first.year} erano ${w.euros(real.first.nominal)} di allora, pari a ${w.euros(real.first.value)} del ${real.baseYear}.`;
  texts["savings-history-title"] = t`Depositi per famiglia, in euro del ${real.baseYear}`;

  // Domanda 3: tutto quello che le famiglie possiedono come 100 euro, in quattro pile; i depositi sono la
  // risposta.
  const deposits = stack.find(pile => pile.key === "deposits");
  const depositsTotal = s.assets.find(([key]) => key === "deposits")?.[1];
  if (deposits === undefined || depositsTotal === undefined) return null;
  texts["savings-assets-label"] = t`Depositi, ${period}: su 100 euro di tutto quello che le famiglie possiedono`;
  texts["savings-assets-value"] = t`${w.decimal(deposits.printed)}\u00a0€`;
  texts["savings-assets-note"] = t`Calcolo di questo sito: ${w.billionsNumber(depositsTotal)}\u00a0miliardi di euro su ${w.billionsNumber(s.totalAssets)}.`;
  stack.forEach((pile, index) => {
    const n = String(index + 1);
    texts[`savings-pile-${n}-name`] = pileLabel(t, pile.key);
    texts[`savings-pile-${n}-value`] = t`${w.decimal(pile.printed)}\u00a0€`;
  });

  // Domanda 4: il patrimonio senza la casa e il suo mutuo, per famiglia.
  const all = s.netWealth - s.housing + s.mortgages;
  const groupNoHouse = s.groups.map(([, values]) => withoutHome(values));
  const noHouseLimit = barLimit([all, ...groupNoHouse]);
  texts["savings-nohouse-label"] = t`Ricchezza senza la casa e il suo mutuo, media, ${period}`;
  texts["savings-nohouse-value"] = w.figure(all);
  const richest = s.groups.find(([key]) => key === "d10")?.[1];
  const times = richest === undefined || all <= 0 ? null : withoutHome(richest) / all;
  texts["savings-nohouse-note"] = times === null ? t`per famiglia.` : t`per famiglia. Le 10 più ricche su 100: ${w.decimal(times)} volte la media.`;
  texts["savings-nohouse-all"] = w.figure(all);
  texts["savings-nohouse-scale-mid"] = w.number(noHouseLimit / 2);
  texts["savings-nohouse-scale-high"] = w.figure(noHouseLimit);
  for (const [key, values] of s.groups) {
    texts[`savings-nohouse-${key}-name`] = groupLabel(t, key);
    texts[`savings-nohouse-${key}-value`] = w.figure(withoutHome(values));
  }
  return texts;
}

// Le larghezze, per nome di data-lead-width: le barre della prima e della quarta domanda, ognuna sulla
// scala da zero della sua domanda.
export function savingsWidths(data: WealthSnapshot): Readonly<Record<string, string>> | null {
  const s = savingsData(data);
  if (s === null) return null;
  const widths: Record<string, string> = {};
  const put = (name: string, value: number, limit: number): boolean => {
    const width = scaleBarWidth(value, limit);
    if (width === null) return false;
    widths[name] = width;
    return true;
  };
  const groupDeposits = s.groups.map(([key, values]) => [key, values.deposits ?? 0] as const);
  const depositsLimit = barLimit([s.deposits, ...groupDeposits.map(([, value]) => value)]);
  if (!put("savings-deposits-all", s.deposits, depositsLimit)) return null;
  for (const [key, value] of groupDeposits) if (!put(`savings-group-${key}`, value, depositsLimit)) return null;
  const all = s.netWealth - s.housing + s.mortgages;
  const groupNoHouse = s.groups.map(([key, values]) => [key, withoutHome(values)] as const);
  const noHouseLimit = barLimit([all, ...groupNoHouse.map(([, value]) => value)]);
  if (!put("savings-nohouse-all", Math.max(0, all), noHouseLimit)) return null;
  for (const [key, value] of groupNoHouse) if (!put(`savings-nohouse-${key}`, Math.max(0, value), noHouseLimit)) return null;
  return widths;
}

// Le altezze delle quattro pile, per nome di data-lead-height: le monete di ognuna sono la sua parte, per
// lo spessore di una moneta.
export function savingsHeights(data: WealthSnapshot): Readonly<Record<string, string>> | null {
  const s = savingsData(data);
  const stack = s === null ? null : piles(s);
  if (stack === null) return null;
  return Object.fromEntries(stack.map((pile, index) => [`savings-pile-${String(index + 1)}`, pileHeight(pile.coins)]));
}

// Il dato per famiglia è una media. Le due estremità aiutano a non scambiarla
// per il deposito di una famiglia tipica, senza ripetere due volte la frase d’apertura.
export function savingsHead(t: Translate, locale: string, data: WealthSnapshot): SearchHead | null {
  const s = savingsData(data);
  if (s === null) return null;
  const w = words(t, locale);
  const bottom = s.groups.find(([key]) => key === "b50")?.[1].deposits ?? null;
  const top = s.groups.find(([key]) => key === "d10")?.[1].deposits ?? null;
  if (bottom === null || top === null) return null;
  const period = capitalize(periodPhrase(t, data, s.row.year));
  return {
    title: t`Quanti soldi ha in banca una famiglia italiana? ${w.figure(s.deposits)} in media`,
    description: t`${period} i depositi medi erano ${w.figure(bottom)} per famiglia nella metà con meno patrimonio e ${w.figure(top)} nel 10% più ricco. Stime della Banca d’Italia.`
  };
}

// Le classi che dipendono dai dati: la pila dei depositi è la risposta (in primario).
export function savingsClasses(data: WealthSnapshot): Readonly<Record<string, string>> | null {
  const s = savingsData(data);
  const stack = s === null ? null : piles(s);
  if (stack === null) return null;
  return Object.fromEntries(stack.map((pile, index) => [`savings-pile-${String(index + 1)}`, pile.key === "deposits" ? "coin-stack is-answer" : "coin-stack"]));
}
