// /risparmio-e-debito, «Nei paesi con più debito pubblico si risparmia di più?»: tutte le frasi, le cifre,
// le larghezze, le altezze e le classi della pagina, dai conti nazionali per settore di Eurostat
// (savings-debt.json) e, per chi possiede il debito, dallo snapshot di /debito-pubblico (debt.json). Le
// scrive nell'HTML scripts/build-leads.ts e le riscrive il browser all'arrivo dei dati
// (src/site/savings-debt-page.ts), con le stesse funzioni. Foglia senza DOM: la caricano Node e i test.
//
// Che cosa dice la fonte e che cosa calcola il portale:
// - i saldi dei settori (accreditamento o indebitamento netto, B9), il risparmio lordo, il PIL, il debito
//   in % del PIL, i detentori del debito e le attività finanziarie delle famiglie sono pubblicati;
// - il risparmio privato (risparmio dell'economia meno quello pubblico), ogni cifra detta in euro ogni 100
//   di PIL o ogni 100 di debito o di attività, le medie dei gruppi di paesi, la correlazione, il conto
//   degli anni e la somma di due detentori sono calcoli del portale, e la pagina lo scrive.
//
// Revisione di PR 96 (14 dicembre 2026): i conti si fanno sui valori pieni e si arrotonda solo per
// scrivere. Il 2000, con un saldo dell'estero di +178 milioni, spariva dal conto degli anni perché la
// cifra arrotondata a un decimale ogni 100 di PIL era zero.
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

// «in Grecia», «nei Paesi Bassi»; «in Greece», «in the Netherlands».
function inCountry(t: Translate, locale: string, geo: string): string {
  const name = countryName(locale, geo);
  return geo === "NL" ? t`nei ${name}` : t`in ${name}`;
}

export interface SavingsDebtData {
  readonly sectors: SavingsDebtSnapshot;
  readonly debt: DebtSnapshot;
}

// --- Le parole ------------------------------------------------------------------------------------

interface Words {
  // «88,6 miliardi di euro», da milioni, senza segno.
  readonly billions: (millions: number) => string;
  // «88,6 mld €», da milioni, con il segno meno quando è negativo.
  readonly short: (millions: number) => string;
  // «178 mln €», da milioni, senza segno.
  readonly millions: (millions: number) => string;
  // «21,4 €», con il segno meno quando è negativo.
  readonly euros: (value: number) => string;
  // «0,83 €», due decimali, senza segno.
  readonly cents: (value: number) => string;
  // «21,4», con il segno meno quando è negativo.
  readonly one: (value: number) => string;
}

function words(t: Translate, locale: string): Words {
  const one = numberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const two = numberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const integer = numberFormat(locale, { maximumFractionDigits: 0 });
  const minus = (value: number): string => (Math.round(value * 10) / 10 < 0 ? MINUS : "");
  return {
    billions: millions => t`${one.format(Math.abs(millions) / 1000)}\u00a0miliardi di euro`,
    short: millions => t`${minus(millions / 1000)}${one.format(Math.abs(millions) / 1000)}\u00a0mld\u00a0€`,
    millions: millions => t`${integer.format(Math.abs(millions))}\u00a0mln\u00a0€`,
    euros: value => t`${minus(value)}${one.format(Math.abs(value))}\u00a0€`,
    cents: value => t`${two.format(Math.abs(value))}\u00a0€`,
    one: value => `${minus(value)}${one.format(Math.abs(value))}`
  };
}

function signed(w: Words, millions: number): string {
  return Math.round(millions / 100) > 0 ? `+${w.short(millions)}` : w.short(millions);
}

// Un numero della scala senza il «,0» finale: «100», «1.000».
function tick(w: Words, value: number): string {
  return w.one(value).replace(/[,.]0$/, "");
}

function capitalize(text: string): string {
  return text.charAt(0).toLocaleUpperCase() + text.slice(1);
}

// Una parte su 100 arrotondata a un decimale da sola, senza aggiustarne un'altra per arrivare a 100.
function tenth(value: number): number {
  return Math.round(value * 10) / 10;
}

function barWidth(value: number, limit: number): string {
  return widthStyle(tenth(Math.max(0, Math.min(100, (value / limit) * 100))));
}

// --- I saldi dei settori ----------------------------------------------------------------------------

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

function latest(rows: readonly SectorBalanceRow[]): SectorBalanceRow | null {
  return rows.at(-1) ?? null;
}

function privateBalance(row: SectorBalanceRow): number {
  return row.households + row.corporations;
}

function sectorLimit(row: SectorBalanceRow): number {
  return symmetricLimit(SECTOR_KEYS.map(key => row[key] / 1000));
}

// --- Gli anni: chi ha prestato a chi fra Italia ed estero --------------------------------------------

// Il saldo del resto del mondo (S2) visto dall'Italia: positivo vuol dire che l'estero ha prestato
// all'Italia (l'Italia ha preso in prestito), negativo che l'Italia ha prestato all'estero. Si legge il
// segno del valore pubblicato, mai di una cifra arrotondata. Lo zero esatto e il dato mancante restano
// due cose diverse.
export type ForeignSide = "borrowed" | "lent" | "balanced" | "missing";

export function foreignSide(restOfWorld: number | null | undefined): ForeignSide {
  if (restOfWorld === null || restOfWorld === undefined || !Number.isFinite(restOfWorld)) return "missing";
  if (restOfWorld > 0) return "borrowed";
  if (restOfWorld < 0) return "lent";
  return "balanced";
}

export interface ForeignYears {
  readonly borrowed: readonly number[];
  readonly lent: readonly number[];
  readonly balanced: readonly number[];
  readonly missing: readonly number[];
}

export function foreignYears(rows: readonly { readonly year: number; readonly restOfWorld: number | null }[]): ForeignYears {
  const sides = rows.map(row => ({ year: row.year, side: foreignSide(row.restOfWorld) }));
  const pick = (side: ForeignSide): readonly number[] => sides.filter(item => item.side === side).map(item => item.year);
  return { borrowed: pick("borrowed"), lent: pick("lent"), balanced: pick("balanced"), missing: pick("missing") };
}

// Una casella uguale per anno, sopra la riga quando l'Italia ha prestato, sotto quando ha preso in
// prestito (prestare è positivo, come nella seconda domanda): il disegno dice quante volte, non quanto.
// Lo zero esatto e il dato mancante non hanno casella e tengono il loro posto.
export function foreignTiles(rows: readonly SectorBalanceRow[]): readonly YearGap[] {
  return rows.map(row => {
    const side = foreignSide(row.restOfWorld);
    return { year: String(row.year), gap: side === "lent" ? 1 : side === "borrowed" ? -1 : side === "balanced" ? 0 : null };
  });
}

// Quanto, ogni 100 euro di PIL, sui valori pieni: le colonne nei dettagli, alte quanto il saldo.
export function foreignGaps(rows: readonly SectorBalanceRow[]): readonly YearGap[] {
  return rows.map(row => ({
    year: String(row.year),
    gap: Number.isFinite(row.restOfWorld) && row.gdp > 0 ? lentAbroad(row) : null
  }));
}

// Gli anni detti come intervalli: «nel 2000, dal 2002 al 2012 e nel 2022».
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

// Sotto 5 centesimi ogni 100 euro di PIL una colonna non si vede: la cifra si scrive in milioni.
const TINY_SHARE = 0.05;

// --- Debito e risparmio nei paesi UE ------------------------------------------------------------------

export interface CountryPoint {
  readonly geo: string;
  // Debito pubblico in % del PIL, come pubblicato.
  readonly debt: number;
  // Risparmio lordo di famiglie e imprese (economia meno enti pubblici), euro ogni 100 di PIL, pieno.
  readonly saving: number;
  readonly flag: string;
}

export function countryPoints(snapshot: SavingsDebtSnapshot): readonly CountryPoint[] {
  return snapshot.countries.rows.map((row: SavingCountryRow) => ({
    geo: row.geo,
    debt: row.debt,
    saving: ((row.nationalSaving - row.governmentSaving) / row.gdp) * 100,
    flag: row.flag
  }));
}

// I paesi dal debito più alto al più basso.
function byDebt(points: readonly CountryPoint[]): readonly CountryPoint[] {
  return [...points].sort((a, b) => b.debt - a.debt);
}

// Il paese messo accanto all'Italia all'apertura: quello con il debito più alto, Italia esclusa.
export function defaultPeer(points: readonly CountryPoint[]): string | null {
  return byDebt(points).find(point => point.geo !== "IT")?.geo ?? null;
}

// La media semplice del risparmio: ogni paese conta uno, sui valori pieni.
export function meanSaving(points: readonly CountryPoint[]): number {
  return points.reduce((sum, point) => sum + point.saving, 0) / points.length;
}

export interface GroupMeans {
  readonly size: number;
  readonly high: number;
  readonly low: number;
}

// La media semplice del risparmio dei `size` paesi con più debito e dei `size` con meno, sui valori
// pieni: ogni paese conta uno, perché la domanda è sui paesi, non sull'Europa nel suo insieme.
export function groupMeans(points: readonly CountryPoint[], size: number): GroupMeans | null {
  if (size < 2 || points.length < 2 * size) return null;
  const sorted = byDebt(points);
  return { size, high: meanSaving(sorted.slice(0, size)), low: meanSaving(sorted.slice(-size)) };
}

// La correlazione di Pearson fra debito e risparmio, sui valori pieni.
export function correlation(points: readonly CountryPoint[]): number | null {
  const n = points.length;
  if (n < 3) return null;
  const mx = points.reduce((sum, point) => sum + point.debt, 0) / n;
  const my = points.reduce((sum, point) => sum + point.saving, 0) / n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (const point of points) {
    sxy += (point.debt - mx) * (point.saving - my);
    sxx += (point.debt - mx) ** 2;
    syy += (point.saving - my) ** 2;
  }
  return sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : null;
}

// Sotto questa soglia, in valore assoluto, la pagina dice che non emerge un legame chiaro.
const WEAK_LINK = 0.3;

// --- La coppia della prima domanda: un paese e l'Italia ---------------------------------------------

function pairPoints(
  data: SavingsDebtData,
  peerGeo: string
): { readonly all: readonly CountryPoint[]; readonly peer: CountryPoint; readonly italy: CountryPoint } | null {
  const all = countryPoints(data.sectors);
  const italy = all.find(point => point.geo === "IT");
  const peer = all.find(point => point.geo === peerGeo && point.geo !== "IT");
  return italy === undefined || peer === undefined ? null : { all, peer, italy };
}

// Le scritte delle due righe della prima scheda (il paese scelto e l'Italia), sulla stessa scala del
// risparmio di tutti i paesi: la scala non cambia quando si cambia paese.
export function pairTexts(t: Translate, locale: string, data: SavingsDebtData, peerGeo: string): Readonly<Record<string, string>> | null {
  const found = pairPoints(data, peerGeo);
  if (found === null) return null;
  const w = words(t, locale);
  const limit = roundedLimit(found.all.map(point => point.saving));
  const texts: Record<string, string> = {
    "sd-pair-limit": t`${tick(w, limit)}\u00a0€`,
    "sd-pair-half": tick(w, limit / 2),
    "sd-pair-mean-value": w.euros(meanSaving(found.all))
  };
  for (const [key, point] of [
    ["peer", found.peer],
    ["italy", found.italy]
  ] as const) {
    texts[`sd-pair-${key}-name`] = countryName(locale, point.geo);
    texts[`sd-pair-${key}-debt`] = t`debito ${w.euros(point.debt)}`;
    texts[`sd-pair-${key}-value`] = w.euros(point.saving);
  }
  return texts;
}

export function pairWidths(data: SavingsDebtData, peerGeo: string): Readonly<Record<string, string>> | null {
  const found = pairPoints(data, peerGeo);
  if (found === null) return null;
  const limit = roundedLimit(found.all.map(point => point.saving));
  return {
    "sd-pair-peer": barWidth(found.peer.saving, limit),
    "sd-pair-italy": barWidth(found.italy.saving, limit),
    "sd-pair-mean": barWidth(meanSaving(found.all), limit)
  };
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
  readonly provisional: boolean;
  // Dalla più grande alla più piccola; le monete sono la parte piena, su 100.
  readonly piles: readonly CoinPile<HolderGroup>[];
}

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
  return { year: row.year, provisional: Object.values(row.flags ?? {}).includes("p"), piles };
}

function pileKey(pile: CoinPile<HolderGroup>): HolderGroup | null {
  return pile.keys.length === 1 ? (pile.keys[0] ?? null) : null;
}

// --- Le attività finanziarie delle famiglie -----------------------------------------------------------

export type AssetKey = "deposits" | "debtSecurities" | "sharesAndFunds" | "insurancePensions" | "other";
export const ASSET_KEYS: readonly AssetKey[] = ["deposits", "sharesAndFunds", "insurancePensions", "debtSecurities", "other"];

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
    case "other":
      return t`Altro (prestiti, crediti commerciali, altre voci)`;
  }
}

// La parte di una voce su 100 di attività, piena.
export function assetShare(assets: HouseholdFinancialAssets, key: AssetKey): number {
  const value = key === "other" ? assets.total - assets.deposits - assets.debtSecurities - assets.sharesAndFunds - assets.insurancePensions : assets[key];
  return (value / assets.total) * 100;
}

// Le voci dalla più grande alla più piccola per l'Italia: l'ordine delle righe.
function rankedAssets(assets: HouseholdFinancialAssets): readonly AssetKey[] {
  return [...ASSET_KEYS].sort((a, b) => assetShare(assets, b) - assetShare(assets, a));
}

// --- Il prestito all'estero, Italia e area dell'euro ------------------------------------------------

// Quanto ha prestato al resto del mondo, euro ogni 100 di PIL: −S2 ÷ PIL × 100, così prestare è positivo
// per tutti e due.
export function lentAbroad(row: SectorBalanceRow): number {
  return (-row.restOfWorld / row.gdp) * 100;
}

// --- Le scritte -------------------------------------------------------------------------------------

function sectorRowTexts(prefix: string, t: Translate, w: Words, row: SectorBalanceRow): Record<string, string> {
  const texts: Record<string, string> = {};
  SECTOR_KEYS.forEach(key => {
    texts[`${prefix}-${key}-name`] = sectorLabel(t, key);
    texts[`${prefix}-${key}-value`] = signed(w, row[key]);
  });
  const limit = tick(w, sectorLimit(row));
  texts[`${prefix}-scale-low`] = `${MINUS}${limit}`;
  texts[`${prefix}-scale-high`] = `+${limit}`;
  return texts;
}

function countriesLead(t: Translate, locale: string, w: Words, year: number, points: readonly CountryPoint[]): string | null {
  const [first, second] = byDebt(points);
  const r = correlation(points);
  if (first === undefined || second === undefined || r === null) return null;
  const opening =
    Math.abs(r) < WEAK_LINK
      ? t`Nel ${year} non emerge un legame chiaro nei ${points.length} paesi UE con dati disponibili.`
      : r > 0
        ? t`Nel ${year}, nei ${points.length} paesi UE con dati disponibili, dove il debito è più alto si tende a risparmiare di più.`
        : t`Nel ${year}, nei ${points.length} paesi UE con dati disponibili, dove il debito è più alto si tende a risparmiare di meno.`;
  const pair = t`Ogni 100\u00a0€ di PIL, famiglie e imprese hanno risparmiato ${w.euros(first.saving)} ${inCountry(t, locale, first.geo)} e ${w.euros(second.saving)} ${inCountry(t, locale, second.geo)}.`;
  return `${opening} ${pair}`;
}

// «negli 8», «nei 13»: l'articolo davanti al numero dei paesi.
function groupPhrase(t: Translate, w: Words, g: GroupMeans): string {
  const vowel = /^(8|11|8\d)$/.test(String(g.size));
  return vowel
    ? t`${w.euros(g.high)} negli ${g.size} paesi con più debito e ${w.euros(g.low)} negli ${g.size} con meno`
    : t`${w.euros(g.high)} nei ${g.size} paesi con più debito e ${w.euros(g.low)} nei ${g.size} con meno`;
}

export function savingsDebtTexts(t: Translate, locale: string, data: SavingsDebtData): Readonly<Record<string, string>> | null {
  const { sectors } = data;
  const italy = latest(sectors.balances.italy);
  const area = latest(sectors.balances.euroArea);
  const points = countryPoints(sectors);
  const owners = holders(data.debt);
  const assets = sectors.households;
  const firstItaly = sectors.balances.italy[0];
  const peer = defaultPeer(points);
  if (italy === null || area === null || owners === null || firstItaly === undefined || peer === null) return null;
  const w = words(t, locale);
  const two = numberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const year = sectors.countries.year;
  const lead = countriesLead(t, locale, w, year, points);
  const pair = pairTexts(t, locale, data, peer);
  const third = groupMeans(points, Math.floor(points.length / 3));
  const half = groupMeans(points, Math.floor(points.length / 2));
  const r = correlation(points);
  if (lead === null || pair === null || third === null || half === null || r === null) return null;

  // Domanda 1: debito e risparmio nei paesi UE.
  const texts: Record<string, string> = {
    "sd-lead": lead,
    "sd-phone-value": Math.abs(r) < WEAK_LINK ? t`Non è chiaro` : r > 0 ? t`In genere sì` : t`In genere no`,
    "sd-phone-context": t`Il portale ha confrontato debito e risparmio in ${points.length} paesi UE nel ${year}, senza stabilire cause ed effetti.`,
    "sd-pair-key": t`Risparmio di famiglie e imprese nel ${year}, ogni 100\u00a0€ prodotti dal paese (il PIL). Accanto al nome, il debito pubblico.`,
    ...pair,
    "sd-pair-mean-name": t`Media dei ${points.length} paesi`,
    "sd-countries-key": t`Un punto per ciascuno dei ${points.length} paesi. Debito e risparmio ogni 100\u00a0€ di PIL. Tocca un punto per confrontarlo con l’Italia.`
  };
  const flips = Math.sign(third.high - third.low) !== Math.sign(half.high - half.low);
  texts["sd-countries-groups"] = [
    t`Media semplice del risparmio, ogni paese conta uno: ${groupPhrase(t, w, third)}; dividendo i paesi a metà, ${groupPhrase(t, w, half)}.`,
    flips
      ? t`L’ordine delle due medie cambia con i gruppi: anche per questo la pagina non ne trae una regola.`
      : t`L’ordine delle due medie non cambia con i gruppi.`,
    t`La correlazione fra debito e risparmio è ${two.format(r)}: vicino a zero vuol dire nessun legame lineare. Medie e correlazione sono calcoli del portale sui valori pieni.`
  ].join(" ");
  texts["sd-countries-missing"] =
    sectors.countries.missing.length === 0
      ? t`Nel ${year} tutti i paesi UE hanno le quattro cifre.`
      : t`Senza dati nel ${year}: ${sectors.countries.missing.map(geo => countryName(locale, geo)).join(", ")}. Eurostat non ha ancora tutte e quattro le cifre di quell’anno.`;

  // Domanda 2: chi ha prestato e chi ha preso in prestito, in Italia (il saldo B9 di ogni settore).
  const lent = privateBalance(italy);
  const italyRow = sectors.countries.rows.find(row => row.geo === "IT");
  texts["sd-italy-question"] = t`In Italia, chi ha prestato e chi ha preso in prestito nel ${italy.year}?`;
  texts["sd-italy-label"] =
    lent >= 0 ? t`Famiglie e imprese insieme hanno prestato, nel ${italy.year}` : t`Famiglie e imprese insieme hanno preso in prestito, nel ${italy.year}`;
  texts["sd-italy-value"] = w.short(Math.abs(lent));
  texts["sd-italy-note"] = lent >= 0 ? t`Quello che resta del loro risparmio dopo gli investimenti.` : t`Hanno investito più di quanto hanno risparmiato.`;
  texts["sd-italy-saved"] =
    italyRow !== undefined && sectors.countries.year === italy.year
      ? t`Famiglie e imprese insieme hanno risparmiato, al lordo, ${w.billions(italyRow.nationalSaving - italyRow.governmentSaving)}.`
      : "";
  Object.assign(texts, sectorRowTexts("sd-italy", t, w, italy));
  // Il segno dell'estero si legge al contrario (meno vuol dire che gli abbiamo prestato noi): la riga lo dice.
  const abroadSide = foreignSide(italy.restOfWorld);
  if (abroadSide === "lent") texts["sd-italy-restOfWorld-name"] = t`Estero: l’Italia gli ha prestato`;
  if (abroadSide === "borrowed") texts["sd-italy-restOfWorld-name"] = t`Estero: ha prestato all’Italia`;

  // Domanda 3: chi possiede il debito italiano.
  const top = owners.piles[0];
  const topKey = top === undefined ? null : pileKey(top);
  if (top === undefined || topKey === null) return null;
  texts["sd-holders-label"] = t`${holderGroupLabel(t, topKey)}, fine ${owners.year}`;
  texts["sd-holders-value"] = w.euros(tenth(top.coins));
  texts["sd-holders-note"] = owners.provisional
    ? t`ogni 100\u00a0€ di debito pubblico a fine ${owners.year}. Eurostat può ancora correggere questi dati.`
    : t`ogni 100\u00a0€ di debito pubblico a fine ${owners.year}.`;
  owners.piles.forEach((pile, index) => {
    const n = String(index + 1);
    const key = pileKey(pile);
    texts[`sd-pile-${n}-name`] = key === null ? "" : holderGroupLabel(t, key);
    texts[`sd-pile-${n}-value`] = w.euros(tenth(pile.coins));
  });
  const printedSum = tenth(owners.piles.reduce((sum, pile) => sum + tenth(pile.coins), 0));
  const outside = owners.piles.reduce((sum, pile) => {
    const key = pileKey(pile);
    return key === "restOfWorld" || key === "centralBank" ? sum + pile.coins : sum;
  }, 0);
  texts["sd-holders-rounding"] = [
    Math.abs(printedSum - 100) < 0.05
      ? t`Ogni cifra è arrotondata da sola.`
      : t`Ogni cifra è arrotondata da sola: per questo sommano a ${w.euros(printedSum)} e non a 100\u00a0€.`,
    t`Estero e Banca d’Italia insieme: ${w.euros(tenth(outside))}.`
  ].join(" ");

  // Domanda 4: dove tengono le attività finanziarie le famiglie.
  const ranked = rankedAssets(assets.italy);
  const largest = ranked[0];
  if (largest === undefined) return null;
  texts["sd-assets-label"] = t`${assetLabel(t, largest)}, ogni 100\u00a0€ delle famiglie italiane`;
  texts["sd-assets-value"] = w.euros(assetShare(assets.italy, largest));
  texts["sd-assets-note"] = t`Nell’area dell’euro: ${w.euros(assetShare(assets.euroArea, largest))}.`;
  texts["sd-assets-key"] = t`Ogni 100\u00a0€ sul conto o investiti, case escluse, a fine ${assets.year}`;
  ranked.forEach((key, index) => {
    const n = String(index + 1);
    texts[`sd-asset-${n}-name`] = assetLabel(t, key);
    texts[`sd-asset-${n}-it`] = w.euros(assetShare(assets.italy, key));
    texts[`sd-asset-${n}-ea`] = t`area euro ${w.euros(assetShare(assets.euroArea, key))}`;
  });

  // Domanda 5: in quanti anni l'Italia ha prestato all'estero.
  const years = foreignYears(sectors.balances.italy);
  const counted = years.borrowed.length + years.lent.length + years.balanced.length;
  texts["sd-history-question"] = t`In quanti anni l’Italia ha prestato all’estero?`;
  texts["sd-history-label"] = t`Tutto il paese, non solo lo Stato, dal ${firstItaly.year} al ${italy.year}`;
  texts["sd-history-value"] = t`${years.lent.length} su ${counted}`;
  texts["sd-history-note"] = years.lent.length === 0 ? t`In nessun anno.` : `${capitalize(yearRuns(t, years.lent))}.`;
  texts["sd-history-up"] = years.borrowed.length === 1 ? t`Italia prende in prestito: 1 anno` : t`Italia prende in prestito: ${years.borrowed.length} anni`;
  texts["sd-history-down"] = years.lent.length === 1 ? t`Italia presta: 1 anno` : t`Italia presta: ${years.lent.length} anni`;
  const tiny = sectors.balances.italy.filter(row => row.restOfWorld !== 0 && row.gdp > 0 && Math.abs((row.restOfWorld / row.gdp) * 100) < TINY_SHARE);
  const notes = [
    ...tiny.map(row =>
      row.restOfWorld > 0
        ? t`Nel ${row.year} l’estero ha prestato all’Italia ${w.millions(row.restOfWorld)}: troppo poco perché la colonna si veda, ma l’anno conta.`
        : t`Nel ${row.year} l’Italia ha prestato all’estero ${w.millions(row.restOfWorld)}: troppo poco perché la colonna si veda, ma l’anno conta.`
    ),
    years.balanced.length > 0 ? t`In pari: ${years.balanced.join(", ")}.` : "",
    years.missing.length > 0 ? t`Senza dato: ${years.missing.join(", ")}.` : ""
  ].filter(Boolean);
  texts["sd-history-tiny"] = notes.length > 0 ? notes.join(" ") : t`Ogni colonna è alta quanto il suo saldo.`;

  // Domanda 6: l'area dell'euro accanto all'Italia, su una scala.
  const italyAbroad = lentAbroad(italy);
  const areaAbroad = lentAbroad(area);
  const abroad = (value: number): string => (value >= 0 ? w.cents(value) : t`preso in prestito ${w.cents(value)}`);
  texts["sd-area-label"] = t`Prestato al resto del mondo ogni 100\u00a0€ di PIL, ${area.year}: area dell’euro`;
  texts["sd-area-value"] = abroad(areaAbroad);
  texts["sd-area-note"] = t`Italia: ${abroad(italyAbroad)}.`;
  texts["sd-area-bar-area"] = abroad(areaAbroad);
  texts["sd-area-bar-italy"] = abroad(italyAbroad);
  const abroadLimit = roundedLimit([italyAbroad, areaAbroad]);
  texts["sd-area-limit"] = t`${two.format(abroadLimit).replace(/[,.]00$/, "")}\u00a0€`;
  texts["sd-area-half"] = two.format(abroadLimit / 2).replace(/[,.]?0+$/, "");
  texts["sd-area-amounts"] =
    t`In miliardi, nel ${area.year}: ${w.short(-area.restOfWorld)} prestati dall’area dell’euro al resto del mondo, ${w.short(-italy.restOfWorld)} dall’Italia (negativo vuol dire preso in prestito).`;
  return texts;
}

// Le larghezze, per nome di data-lead-width.
export function savingsDebtWidths(data: SavingsDebtData): Readonly<Record<string, string>> | null {
  const italy = latest(data.sectors.balances.italy);
  const area = latest(data.sectors.balances.euroArea);
  const peer = defaultPeer(countryPoints(data.sectors));
  const pair = peer === null ? null : pairWidths(data, peer);
  if (italy === null || area === null || pair === null) return null;
  const widths: Record<string, string> = { ...pair };
  const limit = sectorLimit(italy);
  for (const key of SECTOR_KEYS) {
    const half = halfWidths(italy[key] / 1000, limit);
    widths[`sd-italy-${key}-negative`] = widthStyle(half.negative);
    widths[`sd-italy-${key}-positive`] = widthStyle(half.positive);
  }
  const abroadLimit = roundedLimit([lentAbroad(area), lentAbroad(italy)]);
  widths["sd-area-bar-area"] = barWidth(lentAbroad(area), abroadLimit);
  widths["sd-area-bar-italy"] = barWidth(lentAbroad(italy), abroadLimit);
  const assets = data.sectors.households;
  for (const [index, key] of rankedAssets(assets.italy).entries()) {
    const own = assetShare(assets.italy, key);
    const other = assetShare(assets.euroArea, key);
    if (!(own >= 0 && own <= 100 && other >= 0 && other <= 100)) return null;
    widths[`sd-asset-${String(index + 1)}-it`] = widthStyle(tenth(own));
    widths[`sd-asset-${String(index + 1)}-ea`] = widthStyle(tenth(other));
  }
  return widths;
}

// Le altezze delle pile di chi possiede il debito: le monete di ognuna sono la sua parte piena.
export function savingsDebtHeights(data: SavingsDebtData): Readonly<Record<string, string>> | null {
  const owners = holders(data.debt);
  if (owners === null) return null;
  return Object.fromEntries(owners.piles.map((pile, index) => [`sd-pile-${String(index + 1)}`, pileHeight(pile.coins)]));
}

// Le classi: la pila più grande è la risposta, le altre sono gruppi come gli altri.
export function savingsDebtClasses(data: SavingsDebtData): Readonly<Record<string, string>> | null {
  const owners = holders(data.debt);
  if (owners === null) return null;
  return Object.fromEntries(owners.piles.map((_pile, index) => [`sd-pile-${String(index + 1)}`, index === 0 ? "coin-stack is-answer" : "coin-stack"]));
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
    rows: [...rows].reverse().map(row => [String(row.year), ...SECTOR_KEYS.map(key => signed(w, row[key])), w.short(row.gdp)])
  };
}

export function savingsDebtTables(t: Translate, locale: string, data: SavingsDebtData): SavingsDebtTables {
  const w = words(t, locale);
  const { sectors } = data;
  const points = byDebt(countryPoints(sectors));
  const flag = (value: string): string => (value.includes("p") ? t`può ancora cambiare` : value.includes("e") ? t`stima` : "");
  const assets = sectors.households;
  return {
    italy: balanceTable(t, w, sectors.balances.italy, t`Italia, saldo netto di ogni settore (+ avanzo, − disavanzo) e PIL, miliardi di euro correnti`),
    area: balanceTable(
      t,
      w,
      sectors.balances.euroArea,
      t`Area dell’euro (${sectors.euroArea}), saldo netto di ogni settore (+ avanzo, − disavanzo) e PIL, miliardi di euro correnti`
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
        ...rankedAssets(assets.italy).map(key => [assetLabel(t, key), w.euros(assetShare(assets.italy, key)), w.euros(assetShare(assets.euroArea, key))]),
        [t`Totale, miliardi di euro`, w.short(assets.italy.total), w.short(assets.euroArea.total)]
      ]
    }
  };
}
