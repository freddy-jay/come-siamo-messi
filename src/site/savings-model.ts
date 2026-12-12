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
import { barWidths, roundedLimit, waterfallRows, widthStyle } from "./answer-bars.ts";
import { compactMoney, moneyFormatters, percentArticle, type SearchHead, wealthPartialQuarter, wealthPeriodLabel } from "./leads.ts";
import { MINUS, numberFormat } from "./text.ts";
import type { Translate, WealthGroupKey, WealthGroupPerHousehold, WealthSeriesRow, WealthSnapshot } from "./types.ts";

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
      return t`Metà meno ricca`;
    case "d6":
      return t`Fra il 50% e il 60%`;
    case "d7":
      return t`Fra il 60% e il 70%`;
    case "d8":
      return t`Fra il 70% e l’80%`;
    case "d9":
      return t`Fra l’80% e il 90%`;
    case "d10":
      return t`10% più ricco`;
  }
}

function assetLabel(t: Translate, key: AssetKey): string {
  switch (key) {
    case "housing":
      return t`Case`;
    case "deposits":
      return t`Depositi`;
    case "financialBusiness":
      return t`Azioni non quotate e partecipazioni`;
    case "nonFinancialBusiness":
      return t`Beni delle imprese familiari`;
    case "fundShares":
      return t`Fondi comuni`;
    case "insurance":
      return t`Polizze vita e rendite`;
    case "debtSecurities":
      return t`Titoli, come BTP e obbligazioni`;
    case "listedShares":
      return t`Azioni quotate in borsa`;
  }
}

interface SavingsData {
  readonly row: WealthSeriesRow;
  readonly first: WealthSeriesRow;
  readonly deposits: number;
  readonly firstDeposits: number;
  readonly netWealth: number;
  readonly housing: number;
  readonly totalAssets: number;
  readonly assets: readonly (readonly [AssetKey, number])[];
  readonly groups: readonly (readonly [WealthGroupKey, WealthGroupPerHousehold])[];
}

// L'ultimo periodo con tutto quello che la pagina mostra; null se lo snapshot non basta, e allora lo
// script si ferma invece di scrivere una pagina con un buco.
function savingsData(data: WealthSnapshot): SavingsData | null {
  const row = data.series.at(-1);
  const first = data.series.find(item => item.perHousehold.deposits !== null);
  if (row === undefined || first === undefined) return null;
  const { deposits, netWealth, housing } = row.perHousehold;
  const firstDeposits = first.perHousehold.deposits;
  const totalAssets = row.totalAssets;
  if (deposits === null || netWealth === null || housing === null || firstDeposits === null || totalAssets === null) return null;
  const assets: (readonly [AssetKey, number])[] = [];
  for (const key of ASSET_KEYS) {
    const value = row[key];
    if (value === null) return null;
    assets.push([key, value]);
  }
  const groups: (readonly [WealthGroupKey, WealthGroupPerHousehold])[] = [];
  for (const key of GROUP_KEYS) {
    const values = data.groups.find(group => group.key === key)?.years.find(item => item.year === row.year)?.perHousehold;
    if (values?.deposits == null || values.housing === null) return null;
    groups.push([key, values]);
  }
  return { row, first, deposits, firstDeposits, netWealth, housing, totalAssets, assets: assets.sort((a, b) => b[1] - a[1]), groups };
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
    billions: value => compactMoney(t, money, value)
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

// Tutte le scritte della pagina, per nome di data-lead.
export function savingsTexts(t: Translate, locale: string, data: WealthSnapshot): Readonly<Record<string, string>> | null {
  const s = savingsData(data);
  if (s === null) return null;
  const w = words(t, locale);
  const period = wealthPeriodLabel(t, data.coverage, s.row.year);
  const firstPeriod = wealthPeriodLabel(t, data.coverage, s.first.year);
  const groupDeposits = Object.fromEntries(s.groups.map(([key, values]) => [key, values.deposits ?? 0]));
  const bottom = groupDeposits["b50"] ?? 0;
  const top = groupDeposits["d10"] ?? 0;
  const texts: Record<string, string> = {
    "savings-lead": savingsLead(t, w, data, s),
    "savings-deposits-label": t`Depositi per famiglia, media di tutte le famiglie, ${period}`,
    "savings-deposits-value": w.figure(s.deposits),
    "savings-deposits-note": t`È una media: il totale dei depositi diviso per il numero delle famiglie. Nella metà delle famiglie con meno patrimonio la media è ${w.euros(bottom)}, nel 10% con più patrimonio ${w.euros(top)}.`,
    "savings-deposits-title": t`Depositi per famiglia, media di ogni gruppo, ${period}, euro`,
    "savings-deposits-all": w.figure(s.deposits),
    "savings-deposits-scale-high": w.figure(roundedLimit([s.deposits, ...Object.values(groupDeposits)]))
  };
  for (const [key] of s.groups) {
    texts[`savings-group-${key}-name`] = groupLabel(t, key);
    texts[`savings-group-${key}-deposits`] = w.figure(groupDeposits[key] ?? 0);
  }

  // Domanda 2: i depositi per famiglia del primo anno e dell'ultimo, in euro correnti.
  const change = s.deposits - s.firstDeposits;
  texts["savings-history-label"] = t`Depositi per famiglia, media, dal ${firstPeriod} al ${period}`;
  texts["savings-history-value"] = `${change > 0 ? "+" : ""}${w.figure(change)}`;
  const changePercent = w.percent(Math.abs(change / s.firstDeposits) * 100);
  const direction = change >= 0 ? t`in più` : t`in meno`;
  texts["savings-history-note"] =
    s.first.deposits !== null && s.row.deposits !== null
      ? t`Da ${w.euros(s.firstDeposits)} a ${w.euros(s.deposits)}, il ${changePercent} ${direction}: differenza e percentuale sono calcoli del portale. In totale da ${w.billions(s.first.deposits)} a ${w.billions(s.row.deposits)}. Sono euro correnti, cioè le cifre come pubblicate anno per anno, senza tener conto dell’aumento dei prezzi.`
      : t`Da ${w.euros(s.firstDeposits)} a ${w.euros(s.deposits)}, il ${changePercent} ${direction}: differenza e percentuale sono calcoli del portale. Sono euro correnti, cioè le cifre come pubblicate anno per anno, senza tener conto dell’aumento dei prezzi.`;
  texts["savings-history-title"] = t`Depositi per famiglia, media di tutte le famiglie, euro correnti`;
  texts["savings-history-first-name"] = firstPeriod;
  texts["savings-history-first-value"] = w.figure(s.firstDeposits);
  texts["savings-history-last-name"] = period;
  texts["savings-history-last-value"] = w.figure(s.deposits);
  texts["savings-history-scale-high"] = w.figure(roundedLimit([s.firstDeposits, s.deposits]));

  // Domanda 3: quanto pesano i depositi su tutte le attività, e le otto voci dalla più grande.
  const [largestKey, largestValue] = s.assets[0] ?? ["housing", 0];
  const depositsTotal = s.assets.find(([key]) => key === "deposits")?.[1] ?? 0;
  texts["savings-assets-label"] = t`Depositi, quota delle attività di tutte le famiglie, ${period}`;
  texts["savings-assets-value"] = w.percent((depositsTotal / s.totalAssets) * 100);
  texts["savings-assets-note"] =
    largestKey === "deposits"
      ? t`I depositi sono la voce più grande. Le attività sono tutto quello che le famiglie possiedono, prima di togliere i debiti; le quote sono un calcolo del portale.`
      : t`La voce più grande è «${assetLabel(t, largestKey)}»: ${w.percent((largestValue / s.totalAssets) * 100)}. Le attività sono tutto quello che le famiglie possiedono, prima di togliere i debiti; le quote sono un calcolo del portale.`;
  texts["savings-assets-title"] = t`Attività di tutte le famiglie, per voce, ${period}, miliardi di euro`;
  texts["savings-assets-total"] = w.billions(s.totalAssets);
  s.assets.forEach(([key, value], index) => {
    const n = String(index + 1);
    texts[`savings-asset-${n}-name`] = assetLabel(t, key);
    texts[`savings-asset-${n}-value`] = t`${w.percent((value / s.totalAssets) * 100)} · ${w.billions(value)}`;
  });
  texts["savings-assets-debts"] =
    s.row.totalLiabilities !== null && s.row.mortgages !== null && s.row.otherDebt !== null
      ? t`Dalle attività vanno tolti i debiti per avere il patrimonio netto: ${w.billions(s.row.totalLiabilities)}, di cui ${w.billions(s.row.mortgages)} di mutui e ${w.billions(s.row.otherDebt)} di altri prestiti.`
      : t`Dalle attività vanno tolti i debiti per avere il patrimonio netto.`;

  // Domanda 4: il patrimonio netto senza la casa, per famiglia: patrimonio netto meno abitazioni.
  const withoutHouse = s.netWealth - s.housing;
  const bottomGroup = s.groups.find(([key]) => key === "b50")?.[1];
  const bottomWithout = bottomGroup === undefined ? null : bottomGroup.netWealth - (bottomGroup.housing ?? 0);
  texts["savings-nohouse-label"] = t`Patrimonio netto senza la casa, media di tutte le famiglie, ${period}`;
  texts["savings-nohouse-value"] = w.figure(withoutHouse);
  texts["savings-nohouse-note"] =
    bottomWithout === null
      ? t`Patrimonio netto ${w.euros(s.netWealth)} meno case ${w.euros(s.housing)}: calcolo del portale.`
      : bottomWithout < 0
        ? t`Patrimonio netto ${w.euros(s.netWealth)} meno case ${w.euros(s.housing)}: calcolo del portale. Nella metà meno ricca, senza la casa, i debiti superano gli altri beni: ${w.euros(bottomWithout)} per famiglia.`
        : t`Patrimonio netto ${w.euros(s.netWealth)} meno case ${w.euros(s.housing)}: calcolo del portale. Nella metà meno ricca, senza la casa, restano ${w.euros(bottomWithout)} per famiglia.`;
  texts["savings-nohouse-title"] = t`Patrimonio netto senza la casa, media per famiglia di ogni gruppo, ${period}`;
  texts["savings-nohouse-all"] = w.figure(withoutHouse);
  for (const [key, values] of s.groups) {
    texts[`savings-nohouse-${key}-name`] = groupLabel(t, key);
    texts[`savings-nohouse-${key}-value`] = w.figure(values.netWealth - (values.housing ?? 0));
  }
  return texts;
}

// Le larghezze delle barre, per nome di data-lead-width: i depositi dei gruppi su una scala da zero,
// i due anni della seconda domanda su un'altra, le voci delle attività sul loro totale (waterfall: ogni
// voce riparte da dove finisce la precedente, perché le voci sono parti disgiunte del totale).
export function savingsWidths(data: WealthSnapshot): Readonly<Record<string, string>> | null {
  const s = savingsData(data);
  if (s === null) return null;
  const groupValues = s.groups.map(([, values]) => values.deposits ?? 0);
  const scale = roundedLimit([s.deposits, ...groupValues]);
  const [all = 0, ...groups] = barWidths([s.deposits, ...groupValues], scale);
  const widths: Record<string, string> = { "savings-deposits-all": widthStyle(all) };
  s.groups.forEach(([key], index) => {
    widths[`savings-group-${key}`] = widthStyle(groups[index] ?? 0);
  });
  const [first = 0, last = 0] = barWidths([s.firstDeposits, s.deposits], roundedLimit([s.firstDeposits, s.deposits]));
  widths["savings-history-first"] = widthStyle(first);
  widths["savings-history-last"] = widthStyle(last);
  widths["savings-assets-total"] = "100%";
  waterfallRows(
    s.totalAssets,
    s.assets.map(([, value]) => value),
    s.totalAssets
  )
    .slice(1, -1)
    .forEach((row, index) => {
      const n = String(index + 1);
      widths[`savings-asset-${n}`] = widthStyle(row.width);
      widths[`savings-asset-${n}-offset`] = widthStyle(row.offset);
    });
  return widths;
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

// Le classi che dipendono dai dati: la cifra di un gruppo con il patrimonio senza la casa sotto zero
// prende il colore del negativo (la frase della risposta lo dice anche a parole).
export function savingsClasses(data: WealthSnapshot): Readonly<Record<string, string>> | null {
  const s = savingsData(data);
  if (s === null) return null;
  const classes: Record<string, string> = {};
  for (const [key, values] of s.groups) {
    classes[`savings-nohouse-${key}-figure`] = values.netWealth - (values.housing ?? 0) < 0 ? "bar-row-figure is-negative" : "bar-row-figure";
  }
  s.assets.forEach(([key], index) => {
    classes[`savings-asset-${String(index + 1)}-bar`] = key === "deposits" ? "bar-row-bar is-answer" : "bar-row-bar is-context";
  });
  classes["savings-nohouse-all-figure"] = s.netWealth - s.housing < 0 ? "bar-row-figure is-negative" : "bar-row-figure";
  return classes;
}
