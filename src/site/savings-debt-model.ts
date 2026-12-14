// /risparmio-e-debito, «Il risparmio è alto perché il debito pubblico è alto?»: tutte le frasi, le cifre,
// le larghezze, le altezze e le classi della pagina, dai conti nazionali per settore di Eurostat
// (savings-debt.json) e, per chi possiede il debito, dallo snapshot di /debito-pubblico (debt.json). Le
// scrive nell'HTML scripts/build-leads.ts e le riscrive il browser all'arrivo dei dati
// (src/site/savings-debt-page.ts), con le stesse funzioni. Foglia senza DOM: la caricano Node e i test.
//
// Che cosa dice la fonte e che cosa calcola il portale:
// - i saldi dei settori (accreditamento o indebitamento netto, B9), il risparmio lordo, il PIL, il debito
//   in % del PIL, i detentori del debito e le attività finanziarie delle famiglie sono pubblicati;
// - il risparmio privato (risparmio dell'economia meno quello pubblico), ogni cifra detta in euro ogni 100
//   di PIL o ogni 100 di debito o di attività, le medie dei gruppi di paesi, il conto degli anni e la somma
//   di due detentori sono calcoli del portale, e la pagina lo scrive.
import { halfWidths, roundedLimit, symmetricLimit, widthStyle } from "./answer-bars.ts";
import { coinPiles, pileHeight, type CoinPile } from "./coin-piles.ts";
import type { YearGap } from "./gap-columns.ts";
import { MINUS, numberFormat } from "./text.ts";
import type { DebtHoldersRow, DebtSnapshot, HouseholdFinancialAssets, SavingCountryRow, SavingsDebtSnapshot, SectorBalanceRow, Translate } from "./types.ts";

// Il nome di un paese UE nella lingua della pagina, dal codice Eurostat (la Grecia è EL). Lo stesso di
// europe-page-model.ts, ripetuto qui perché importarlo porterebbe nella pagina i modelli di /europa.
export function countryName(locale: string, geo: string): string {
  return new Intl.DisplayNames([locale], { type: "region" }).of(geo === "EL" ? "GR" : geo) ?? geo;
}

export interface SavingsDebtData {
  readonly sectors: SavingsDebtSnapshot;
  readonly debt: DebtSnapshot;
}

// --- Le parole ------------------------------------------------------------------------------------

interface Words {
  // «88,6 miliardi di euro», da milioni.
  readonly billions: (millions: number) => string;
  // «88,6 mld €», da milioni, con il segno quando è negativo.
  readonly short: (millions: number) => string;
  // «21,4 €»
  readonly euros: (value: number) => string;
  // «21,4»
  readonly one: (value: number) => string;
  // «100»
  readonly integer: (value: number) => string;
}

function words(t: Translate, locale: string): Words {
  const one = numberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const integer = numberFormat(locale, { maximumFractionDigits: 0 });
  const minus = (value: number): string => (Math.round(value * 10) / 10 < 0 ? MINUS : "");
  return {
    billions: millions => t`${one.format(Math.abs(millions) / 1000)}\u00a0miliardi di euro`,
    short: millions => t`${minus(millions / 1000)}${one.format(Math.abs(millions) / 1000)}\u00a0mld\u00a0€`,
    euros: value => t`${minus(value)}${one.format(Math.abs(value))}\u00a0€`,
    one: value => `${minus(value)}${one.format(Math.abs(value))}`,
    integer: value => integer.format(Math.round(value))
  };
}

// --- I saldi dei settori ----------------------------------------------------------------------------

// Le quattro righe di un anno, nell'ordine del disegno: chi presta in alto, chi prende in prestito sotto.
export type SectorKey = "households" | "corporations" | "government" | "restOfWorld";
export const SECTOR_KEYS: readonly SectorKey[] = ["households", "corporations", "government", "restOfWorld"];

export function sectorLabel(t: Translate, key: SectorKey): string {
  switch (key) {
    case "households":
      return t`Famiglie`;
    case "corporations":
      return t`Imprese, banche e assicurazioni`;
    case "government":
      return t`Enti pubblici`;
    case "restOfWorld":
      return t`Estero`;
  }
}

// La riga dell'ultimo anno, con il settore privato (famiglie più imprese) che presta.
function latest(rows: readonly SectorBalanceRow[]): SectorBalanceRow | null {
  return rows.at(-1) ?? null;
}

function privateBalance(row: SectorBalanceRow): number {
  return row.households + row.corporations;
}

function sectorLimit(row: SectorBalanceRow): number {
  return symmetricLimit(SECTOR_KEYS.map(key => row[key] / 1000));
}

// Gli euro ogni 100 di PIL che l'estero presta (+) o prende in prestito (−) dall'Italia, anno per anno,
// a un decimale come le colonne li mostrano.
export function foreignGaps(rows: readonly SectorBalanceRow[]): readonly YearGap[] {
  return rows.map(row => ({ year: String(row.year), gap: Math.round((row.restOfWorld / row.gdp) * 1000) / 10 }));
}

// Gli anni in cui l'estero ha prestato all'Italia, detti come intervalli: «dal 2002 al 2011, nel 2022».
function yearRuns(t: Translate, years: readonly number[]): string {
  const runs: [number, number][] = [];
  for (const year of years) {
    const last = runs.at(-1);
    if (last?.[1] === year - 1) last[1] = year;
    else runs.push([year, year]);
  }
  const parts = runs.map(([from, to]) => (from === to ? t`nel ${from}` : t`dal ${from} al ${to}`));
  if (parts.length <= 1) return parts.join("");
  return t`${parts.slice(0, -1).join(", ")} e ${parts.at(-1) ?? ""}`;
}

// --- Debito e risparmio nei paesi UE ------------------------------------------------------------------

export interface CountryPoint {
  readonly geo: string;
  readonly debt: number;
  // Risparmio lordo di famiglie e imprese (economia meno enti pubblici), euro ogni 100 di PIL.
  readonly saving: number;
  readonly flag: string;
}

export function countryPoints(snapshot: SavingsDebtSnapshot): readonly CountryPoint[] {
  return snapshot.countries.rows.map((row: SavingCountryRow) => ({
    geo: row.geo,
    debt: row.debt,
    saving: Math.round(((row.nationalSaving - row.governmentSaving) / row.gdp) * 1000) / 10,
    flag: row.flag
  }));
}

interface CountryGroups {
  readonly size: number;
  readonly high: number;
  readonly low: number;
  readonly top: CountryPoint;
  // La posizione del paese con più debito fra i risparmi, dal più basso (1 = il più basso).
  readonly topRank: number;
  readonly italy: CountryPoint;
}

// Un terzo dei paesi con più debito e un terzo con meno, e la media semplice del loro risparmio privato:
// la media non pesa i paesi per grandezza, perché la domanda è sui paesi, non sull'Europa nel suo insieme.
function countryGroups(points: readonly CountryPoint[]): CountryGroups | null {
  const byDebt = [...points].sort((a, b) => b.debt - a.debt);
  const size = Math.floor(points.length / 3);
  const top = byDebt[0];
  const italy = points.find(point => point.geo === "IT");
  if (size < 3 || top === undefined || italy === undefined) return null;
  const mean = (list: readonly CountryPoint[]): number => Math.round((list.reduce((sum, point) => sum + point.saving, 0) / list.length) * 10) / 10;
  const bySaving = [...points].sort((a, b) => a.saving - b.saving);
  return { size, high: mean(byDebt.slice(0, size)), low: mean(byDebt.slice(-size)), top, topRank: bySaving.indexOf(top) + 1, italy };
}

// --- Chi possiede il debito ------------------------------------------------------------------------

export type HolderGroup = "restOfWorld" | "centralBank" | "financial" | "householdsFirms";

function holderGroupLabel(t: Translate, key: HolderGroup): string {
  switch (key) {
    case "restOfWorld":
      return t`Estero`;
    case "centralBank":
      return t`Banca d’Italia`;
    case "financial":
      return t`Banche, assicurazioni e fondi italiani`;
    case "householdsFirms":
      return t`Famiglie e imprese italiane`;
  }
}

interface Holders {
  readonly year: number;
  readonly total: number;
  readonly provisional: boolean;
  readonly piles: readonly CoinPile<HolderGroup>[];
  // La cifra scritta sopra ogni pila, con un decimale: l'ultima è quello che resta di 100, così le cifre
  // stampate sommano a 100 (entro un quarto di euro dalla parte piena).
  readonly printed: readonly number[];
}

const REST_TOLERANCE = 0.25;

function holders(debt: DebtSnapshot): Holders | null {
  const row: DebtHoldersRow | undefined = debt.holders.at(-1);
  if (row === undefined) return null;
  const total = debt.compositionTotals.find(item => item.year === row.year)?.euro;
  if (total === undefined || !(total > 0)) return null;
  const groups: readonly { readonly key: HolderGroup; readonly value: number }[] = [
    { key: "restOfWorld", value: row.restOfWorld },
    { key: "centralBank", value: row.centralBank },
    { key: "financial", value: row.otherBanks + row.otherFinancial },
    { key: "householdsFirms", value: row.householdsOther + row.nonFinancialCorp }
  ];
  const piles = coinPiles(groups, total, groups.length);
  if (piles?.length !== groups.length) return null;
  const tenths = piles.map(pile => Math.round(pile.coins * 10));
  const covered = piles.reduce((sum, pile) => sum + pile.coins, 0);
  const others = tenths.slice(0, -1).reduce((sum, value) => sum + value, 0);
  const left = (1000 - others) / 10;
  const lastPile = piles.at(-1);
  const fits = lastPile !== undefined && Math.abs(covered - 100) < 0.05 && Math.abs(left - lastPile.coins) <= REST_TOLERANCE;
  const printed = tenths.map((value, index) => (fits && index === tenths.length - 1 ? left : value / 10));
  return { year: row.year, total, provisional: Object.values(row.flags ?? {}).includes("p"), piles, printed };
}

function pileKey(pile: CoinPile<HolderGroup>): HolderGroup | null {
  return pile.keys.length === 1 ? (pile.keys[0] ?? null) : null;
}

// Le due voci della domanda: l'estero e la Banca d'Italia insieme.
function isOutside(key: HolderGroup | null): boolean {
  return key === "restOfWorld" || key === "centralBank";
}

// --- Le attività finanziarie delle famiglie -----------------------------------------------------------

export type AssetKey = "deposits" | "debtSecurities" | "sharesAndFunds" | "insurancePensions";
export const ASSET_KEYS: readonly AssetKey[] = ["deposits", "sharesAndFunds", "insurancePensions", "debtSecurities"];

export function assetLabel(t: Translate, key: AssetKey): string {
  switch (key) {
    case "deposits":
      return t`Conti, depositi e contanti`;
    case "debtSecurities":
      return t`Obbligazioni e titoli di Stato`;
    case "sharesAndFunds":
      return t`Azioni e fondi`;
    case "insurancePensions":
      return t`Polizze e fondi pensione`;
  }
}

export function assetShare(assets: HouseholdFinancialAssets, key: AssetKey | "other"): number {
  const value = key === "other" ? assets.total - assets.deposits - assets.debtSecurities - assets.sharesAndFunds - assets.insurancePensions : assets[key];
  return Math.round((value / assets.total) * 1000) / 10;
}

// --- Le scritte -------------------------------------------------------------------------------------

function sectorRowTexts(prefix: string, t: Translate, w: Words, row: SectorBalanceRow): Record<string, string> {
  const texts: Record<string, string> = {};
  const limit = sectorLimit(row);
  SECTOR_KEYS.forEach(key => {
    texts[`${prefix}-${key}-name`] = sectorLabel(t, key);
    texts[`${prefix}-${key}-value`] = row[key] > 0 ? `+${w.short(row[key])}` : w.short(row[key]);
  });
  texts[`${prefix}-scale-low`] = `${MINUS}${w.one(limit).replace(/,0$/, "").replace(/\.0$/, "")}`;
  texts[`${prefix}-scale-high`] = `+${w.one(limit).replace(/,0$/, "").replace(/\.0$/, "")}`;
  return texts;
}

function savingsDebtLead(t: Translate, w: Words, row: SectorBalanceRow): string {
  const lent = privateBalance(row);
  const opening =
    row.government < 0
      ? t`Nel ${row.year} gli enti pubblici italiani hanno speso ${w.billions(row.government)} più di quanto hanno incassato.`
      : t`Nel ${row.year} gli enti pubblici italiani hanno incassato ${w.billions(row.government)} più di quanto hanno speso.`;
  if (lent <= 0) return `${opening} ${t`Famiglie e imprese, insieme, hanno preso in prestito ${w.billions(lent)}.`}`;
  const rest =
    row.restOfWorld < 0
      ? t`Famiglie e imprese hanno messo da parte ${w.billions(lent)} più di quanto hanno investito: abbastanza per coprire quella differenza, e il resto, ${w.billions(row.restOfWorld)}, è andato all’estero.`
      : t`Famiglie e imprese hanno messo da parte ${w.billions(lent)} più di quanto hanno investito; il resto, ${w.billions(row.restOfWorld)}, lo ha prestato l’estero.`;
  return `${opening} ${rest}`;
}

export function savingsDebtTexts(t: Translate, locale: string, data: SavingsDebtData): Readonly<Record<string, string>> | null {
  const { sectors } = data;
  const italy = latest(sectors.balances.italy);
  const area = latest(sectors.balances.euroArea);
  const points = countryPoints(sectors);
  const groups = countryGroups(points);
  const owners = holders(data.debt);
  const assets = sectors.households;
  const firstItaly = sectors.balances.italy[0];
  if (italy === null || area === null || groups === null || owners === null || firstItaly === undefined) return null;
  const w = words(t, locale);
  const lent = privateBalance(italy);
  const texts: Record<string, string> = {
    "sd-lead": savingsDebtLead(t, w, italy),
    // Domanda 1: chi ha prestato a chi, in Italia, nell'ultimo anno.
    "sd-italy-label": t`Prestato da famiglie e imprese agli altri, ${italy.year}`,
    "sd-italy-value": w.short(lent),
    "sd-italy-note":
      italy.restOfWorld < 0
        ? t`Gli enti pubblici ne hanno presi ${w.short(-italy.government)}, l’estero ${w.short(-italy.restOfWorld)}.`
        : t`Gli enti pubblici ne hanno presi ${w.short(-italy.government)}; l’estero ha prestato all’Italia ${w.short(italy.restOfWorld)}.`,
    ...sectorRowTexts("sd-italy", t, w, italy)
  };

  // Domanda 2: gli anni in cui l'estero ha prestato all'Italia.
  const gaps = foreignGaps(sectors.balances.italy);
  const foreignYears = gaps.flatMap(item => (item.gap !== null && item.gap > 0 ? [Number(item.year)] : []));
  const span = sectors.balances.italy.length;
  texts["sd-history-label"] = t`Dal ${firstItaly.year} al ${italy.year}, anni in cui l’estero ha prestato all’Italia`;
  texts["sd-history-value"] = t`${foreignYears.length} su ${span}`;
  texts["sd-history-note"] = foreignYears.length === 0 ? t`In nessun anno.` : `${capitalize(yearRuns(t, foreignYears))}.`;
  const end = (item: YearGap | undefined): string => {
    if (item?.gap === undefined || item.gap === null) return "";
    if (item.gap > 0) return t`${item.year}: ${w.euros(item.gap)} dall’estero`;
    if (item.gap < 0) return t`${item.year}: ${w.euros(-item.gap)} all’estero`;
    return t`${item.year}: in pari`;
  };
  texts["sd-history-first"] = end(gaps[0]);
  texts["sd-history-last"] = end(gaps.at(-1));

  // Domanda 3: debito e risparmio privato nei paesi UE.
  const vowel = /^(8|11|8\d)$/.test(String(groups.size));
  texts["sd-countries-label"] = vowel
    ? t`Risparmio di famiglie e imprese ogni 100\u00a0€ di PIL, ${sectors.countries.year}: media degli ${groups.size} paesi UE con più debito`
    : t`Risparmio di famiglie e imprese ogni 100\u00a0€ di PIL, ${sectors.countries.year}: media dei ${groups.size} paesi UE con più debito`;
  texts["sd-countries-value"] = w.euros(groups.high);
  texts["sd-countries-note"] = vowel
    ? t`Negli ${groups.size} con meno debito: ${w.euros(groups.low)}.`
    : t`Nei ${groups.size} con meno debito: ${w.euros(groups.low)}.`;
  texts["sd-countries-top"] =
    t`Un punto per paese. Debito più alto: ${countryName(locale, groups.top.geo)}, che ha il ${groups.topRank}º risparmio più basso su ${points.length}.`;

  // Domanda 4: chi possiede il debito italiano.
  const outside = owners.piles.reduce((sum, pile, index) => (isOutside(pileKey(pile)) ? sum + (owners.printed[index] ?? 0) : sum), 0);
  texts["sd-holders-label"] = t`Estero e Banca d’Italia insieme, fine ${owners.year}`;
  texts["sd-holders-value"] = w.euros(outside);
  texts["sd-holders-note"] = owners.provisional
    ? t`ogni 100\u00a0€ di debito pubblico. Dati che possono ancora cambiare.`
    : t`ogni 100\u00a0€ di debito pubblico.`;
  owners.piles.forEach((pile, index) => {
    const n = String(index + 1);
    const key = pileKey(pile);
    texts[`sd-pile-${n}-name`] = key === null ? "" : holderGroupLabel(t, key);
    texts[`sd-pile-${n}-value`] = w.euros(owners.printed[index] ?? 0);
  });

  // Domanda 5: l'area dell'euro, con lo stesso disegno della domanda 1.
  texts["sd-area-label"] =
    area.restOfWorld < 0 ? t`Prestato dall’area dell’euro al resto del mondo, ${area.year}` : t`Prestato dal resto del mondo all’area dell’euro, ${area.year}`;
  texts["sd-area-value"] = w.short(Math.abs(area.restOfWorld));
  texts["sd-area-note"] =
    area.restOfWorld < 0
      ? t`Famiglie e imprese dei paesi dell’euro hanno messo da parte più di quanto serviva per i loro investimenti e per i disavanzi pubblici.`
      : t`Il risparmio di famiglie e imprese dei paesi dell’euro non è bastato per i loro investimenti e per i disavanzi pubblici.`;
  Object.assign(texts, sectorRowTexts("sd-area", t, w, area));

  // Domanda 6: dove tengono le attività finanziarie le famiglie.
  texts["sd-assets-label"] = t`Conti, depositi e contanti, fine ${assets.year}: ogni 100\u00a0€ di risparmi delle famiglie italiane`;
  texts["sd-assets-value"] = w.euros(assetShare(assets.italy, "deposits"));
  texts["sd-assets-note"] = t`Nell’area dell’euro: ${w.euros(assetShare(assets.euroArea, "deposits"))}.`;
  ASSET_KEYS.forEach(key => {
    const own = assetShare(assets.italy, key);
    const other = assetShare(assets.euroArea, key);
    texts[`sd-asset-${key}-name`] = assetLabel(t, key);
    texts[`sd-asset-${key}-it`] = w.euros(own);
    texts[`sd-asset-${key}-ea`] = t`linea tratteggiata: area euro ${w.euros(other)}`;
  });
  return texts;
}

function capitalize(text: string): string {
  return text.charAt(0).toLocaleUpperCase() + text.slice(1);
}

// Le larghezze, per nome di data-lead-width: le mezze barre delle domande 1 e 5 sulla scala con lo zero al
// centro, e le barre della domanda 6 sulla scala da 0 a 100.
export function savingsDebtWidths(data: SavingsDebtData): Readonly<Record<string, string>> | null {
  const italy = latest(data.sectors.balances.italy);
  const area = latest(data.sectors.balances.euroArea);
  if (italy === null || area === null) return null;
  const widths: Record<string, string> = {};
  for (const [prefix, row] of [
    ["sd-italy", italy],
    ["sd-area", area]
  ] as const) {
    const limit = sectorLimit(row);
    for (const key of SECTOR_KEYS) {
      const half = halfWidths(row[key] / 1000, limit);
      widths[`${prefix}-${key}-negative`] = widthStyle(half.negative);
      widths[`${prefix}-${key}-positive`] = widthStyle(half.positive);
    }
  }
  const assets = data.sectors.households;
  for (const key of ASSET_KEYS) {
    const own = assetShare(assets.italy, key);
    const other = assetShare(assets.euroArea, key);
    if (!(own >= 0 && own <= 100 && other >= 0 && other <= 100)) return null;
    widths[`sd-asset-${key}-it`] = widthStyle(own);
    widths[`sd-asset-${key}-ea`] = widthStyle(other);
  }
  return widths;
}

// Le altezze delle pile di chi possiede il debito: le monete di ognuna sono la sua parte, per lo spessore
// di una moneta.
export function savingsDebtHeights(data: SavingsDebtData): Readonly<Record<string, string>> | null {
  const owners = holders(data.debt);
  if (owners === null) return null;
  return Object.fromEntries(owners.piles.map((pile, index) => [`sd-pile-${String(index + 1)}`, pileHeight(pile.coins)]));
}

// Le classi: le pile dell'estero e della Banca d'Italia sono la risposta (in primario).
export function savingsDebtClasses(data: SavingsDebtData): Readonly<Record<string, string>> | null {
  const owners = holders(data.debt);
  if (owners === null) return null;
  return Object.fromEntries(
    owners.piles.map((pile, index) => [`sd-pile-${String(index + 1)}`, isOutside(pileKey(pile)) ? "coin-stack is-answer" : "coin-stack"])
  );
}

// La scala della domanda 3: debito e risparmio sullo stesso tipo di numero, euro ogni 100 di PIL.
export function countryScale(points: readonly CountryPoint[]): { readonly debt: number; readonly saving: number } {
  return { debt: roundedLimit(points.map(point => point.debt)), saving: roundedLimit(points.map(point => point.saving)) };
}

// --- Le tabelle dei dettagli ------------------------------------------------------------------------

export interface SavingsDebtTable {
  readonly caption: string;
  readonly head: readonly string[];
  readonly rows: readonly (readonly string[])[];
}

export interface SavingsDebtTables {
  readonly italy: SavingsDebtTable;
  readonly area: SavingsDebtTable;
  readonly countries: SavingsDebtTable;
  readonly assets: SavingsDebtTable;
}

function balanceTable(t: Translate, w: Words, rows: readonly SectorBalanceRow[], caption: string): SavingsDebtTable {
  return {
    caption,
    head: [t`Anno`, ...SECTOR_KEYS.map(key => sectorLabel(t, key)), t`PIL`],
    rows: [...rows].reverse().map(row => [String(row.year), ...SECTOR_KEYS.map(key => w.short(row[key])), w.short(row.gdp)])
  };
}

export function savingsDebtTables(t: Translate, locale: string, data: SavingsDebtData): SavingsDebtTables {
  const w = words(t, locale);
  const { sectors } = data;
  const points = [...countryPoints(sectors)].sort((a, b) => b.debt - a.debt);
  const flag = (value: string): string => (value.includes("p") ? t`può ancora cambiare` : value.includes("e") ? t`stima` : "");
  const assets = sectors.households;
  return {
    italy: balanceTable(t, w, sectors.balances.italy, t`Italia, prestato (+) o preso in prestito (−) da ogni settore, e PIL, miliardi di euro correnti`),
    area: balanceTable(
      t,
      w,
      sectors.balances.euroArea,
      t`Area dell’euro (${sectors.euroArea}), prestato (+) o preso in prestito (−) da ogni settore, e PIL, miliardi di euro correnti`
    ),
    countries: {
      caption: t`Paesi UE, ${sectors.countries.year}: debito pubblico e risparmio lordo di famiglie e imprese, euro ogni 100 di PIL`,
      head: [t`Paese`, t`Debito pubblico`, t`Risparmio di famiglie e imprese`, t`Nota Eurostat`],
      rows: points.map(point => [countryName(locale, point.geo), w.euros(point.debt), w.euros(point.saving), flag(point.flag)])
    },
    assets: {
      caption: t`Attività finanziarie delle famiglie, fine ${assets.year}: euro ogni 100 di attività`,
      head: [t`Voce`, t`Italia`, t`Area dell’euro`],
      rows: [
        ...ASSET_KEYS.map(key => [assetLabel(t, key), w.euros(assetShare(assets.italy, key)), w.euros(assetShare(assets.euroArea, key))]),
        [t`Altro (prestiti, crediti commerciali, altre voci)`, w.euros(assetShare(assets.italy, "other")), w.euros(assetShare(assets.euroArea, "other"))],
        [t`Totale, miliardi di euro`, w.short(assets.italy.total), w.short(assets.euroArea.total)]
      ]
    }
  };
}
