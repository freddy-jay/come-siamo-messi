// /regioni su «Il dato parla da sé» (CLAUDE.md): «In quali territori le entrate pubbliche superano le spese?»
// risposto con quanti dei 21 territori dei Conti Pubblici Territoriali hanno le entrate sopra le spese,
// su una fila di 21 quadratini in ordine di residuo per abitante; poi due domande che seguono il
// territorio scelto: entrate e spese per abitante come due punti su una scala, e la storia del residuo
// su una linea. Frasi, cifre, larghezze e classi escono da qui: le scrive nell'HTML
// scripts/build-leads.ts, le riscrive il browser all'arrivo dei dati e a ogni scelta del territorio
// (src/site/regioni-page.ts), e test/territorial-accounts.test.ts controlla che dicano quello che dice
// lo snapshot, territorio per territorio. Foglia senza DOM.
//
// Due fonti, una per grandezza: entrate, spese e interessi del settore PA consolidato dai CPT (milioni
// di euro correnti, come pubblicati), abitanti al 1° gennaio da Eurostat (demo_r_d2jan, NUTS 2: Trento e
// Bolzano sono due regioni come nei CPT). Il residuo per abitante è un calcolo del portale:
//
//   [entrate − (spese − interessi)] × 1.000.000 ÷ abitanti al 1° gennaio dello stesso anno
//
// in euro correnti, solo negli anni in cui gli abitanti ci sono (nessuna stima, nessuna interpolazione).
// Ogni cifra per abitante si arrotonda all'euro dopo la divisione, una per una: il residuo arrotondato
// può scostarsi di 1 euro dalla differenza delle due componenti arrotondate, e la pagina lo dice. Il
// residuo non misura quanto pagano e ricevono i residenti, i trasferimenti fra regioni o la qualità dei
// servizi: la pagina lo dice fuori dai dettagli.

import type { CardTable } from "./card-table.ts";
import { type DotStrip, dotStrip, widthStyle } from "./answer-bars.ts";
import { must } from "./errors.ts";
import { inertCsvText } from "./csv.ts";
import { rankBarClass, rankBarWidths, rankBars } from "./rank-bars.ts";
import { pairBarsClass } from "./scale-bars.ts";
import { MINUS, numberFormat, type NumberFormat } from "./text.ts";
import type { TerritorialAccountsSnapshot, TerritorialRegion, Translate } from "./types.ts";

// Il territorio di partenza della seconda e della terza domanda (consegna: «Il territorio preimpostato
// è il Piemonte»), il primo codice CPT.
export const DEFAULT_TERRITORY = "01";

// I territori della pagina sono sempre i 21 dei CPT (lo snapshot li valida uno per uno): l'HTML ha una
// riga per ognuno nella classifica.
export const TERRITORY_COUNT = 21;

const MILLION = 1_000_000;

// Il passo della scala delle barre, in euro per abitante.
const SCALE_STEP = 5_000;

// La spesa di un territorio senza gli interessi sul debito, in milioni. I CPT contano gli interessi
// nella regione di chi detiene i titoli di Stato: sono pagamenti agli investitori, non servizi resi in
// quella regione. La guida CPT del 2007 (paragrafo 5.3) dice che senza toglierli la differenza non è un
// residuo fiscale in senso stretto.
export function spendingWithoutInterest(region: TerritorialRegion, index: number): number {
  return (
    must(region.spending.total[index], `spese di ${region.code} all'indice ${index}`) -
    must(region.interest[index], `interessi di ${region.code} all'indice ${index}`)
  );
}

// Il residuo in milioni di euro: entrate meno spese senza interessi, dello stesso anno. Calcolo del
// portale, non un dato della fonte.
export function residual(region: TerritorialRegion, index: number): number {
  return must(region.revenue.total[index], `entrate di ${region.code} all'indice ${index}`) - spendingWithoutInterest(region, index);
}

// --- Il residuo per abitante -------------------------------------------------------------------------

// Un territorio in un anno: le cifre della fonte in milioni, gli abitanti, e le cifre per abitante già
// arrotondate all'euro, ognuna dopo la sua divisione.
export interface PerHeadRow {
  readonly code: string;
  readonly name: string;
  readonly year: number;
  readonly population: number;
  // Milioni di euro, come pubblicati (la spesa senza interessi è una sottrazione del portale).
  readonly revenueMillions: number;
  readonly spendingMillions: number;
  readonly interestMillions: number;
  readonly spendingWithoutInterestMillions: number;
  readonly residualMillions: number;
  // Euro per abitante, arrotondati all'euro dopo la divisione.
  readonly revenue: number;
  readonly spending: number;
  readonly residual: number;
  // Il residuo per abitante non arrotondato: ordina la classifica.
  readonly exactResidual: number;
}

const perHead = (millions: number, population: number): number => (millions * MILLION) / population;

// Le cifre di un territorio in un anno, o null se Eurostat non pubblica i suoi abitanti di quell'anno:
// nessuna stima.
export function perHeadRow(region: TerritorialRegion, year: number, years: readonly number[]): PerHeadRow | null {
  const index = years.indexOf(year);
  if (index === -1) return null;
  const population = region.population[index];
  if (typeof population !== "number" || !(population > 0)) return null;
  const revenueMillions = must(region.revenue.total[index], `entrate di ${region.code} ${year}`);
  const spendingMillions = must(region.spending.total[index], `spese di ${region.code} ${year}`);
  const interestMillions = must(region.interest[index], `interessi di ${region.code} ${year}`);
  const withoutInterest = spendingWithoutInterest(region, index);
  const residualMillions = residual(region, index);
  const exactResidual = perHead(residualMillions, population);
  return {
    code: region.code,
    name: region.name,
    year,
    population,
    revenueMillions,
    spendingMillions,
    interestMillions,
    spendingWithoutInterestMillions: withoutInterest,
    residualMillions,
    revenue: Math.round(perHead(revenueMillions, population)),
    spending: Math.round(perHead(withoutInterest, population)),
    residual: Math.round(exactResidual),
    exactResidual
  };
}

// Gli anni in cui ci sono gli abitanti di tutti i 21 territori: solo lì si fa la classifica.
export function rankingYears(accounts: TerritorialAccountsSnapshot): readonly number[] {
  return accounts.years.filter((_, index) => accounts.regions.every(region => typeof region.population[index] === "number"));
}

// L'anno della classifica e delle componenti: l'ultimo con il join valido per tutti i territori.
export function latestYear(accounts: TerritorialAccountsSnapshot): number | null {
  return rankingYears(accounts).at(-1) ?? null;
}

// La classifica di un anno, dal residuo per abitante più alto; vuota se manca anche un solo territorio.
export function rankPerHead(accounts: TerritorialAccountsSnapshot, year: number): readonly PerHeadRow[] {
  const rows = accounts.regions.map(region => perHeadRow(region, year, accounts.years));
  if (rows.some(row => row === null)) return [];
  return rows.flatMap(row => (row === null ? [] : [row])).sort((a, b) => b.exactResidual - a.exactResidual || a.code.localeCompare(b.code));
}

// La storia di un territorio: un punto per ogni anno con gli abitanti, dal primo anno in cui li hanno
// tutti i territori (il 2001: per il 2000 Eurostat non pubblica Emilia-Romagna e Marche con i confini di
// oggi), così cambiando territorio la serie parte dallo stesso anno, come nei file di prova della consegna.
// Dopo, un anno senza abitanti resta fuori, come vuoto, mai come zero.
export function territoryHistory(accounts: TerritorialAccountsSnapshot, code: string): readonly PerHeadRow[] {
  const region = accounts.regions.find(item => item.code === code);
  const first = rankingYears(accounts)[0];
  if (region === undefined || first === undefined) return [];
  return accounts.years.flatMap(year => {
    if (year < first) return [];
    const row = perHeadRow(region, year, accounts.years);
    return row === null ? [] : [row];
  });
}

// Il territorio chiesto (dall'indirizzo o dal menu), se lo snapshot lo ha; altrimenti quello di
// partenza. Un codice ignoto (?regione=04, il Trentino-Alto Adige che i CPT dividono in due, o un
// codice scritto a mano) non rompe la pagina.
export function territoryCode(accounts: TerritorialAccountsSnapshot, asked: string | null | undefined): string {
  if (asked !== null && asked !== undefined && accounts.regions.some(region => region.code === asked)) return asked;
  return accounts.regions.some(region => region.code === DEFAULT_TERRITORY) ? DEFAULT_TERRITORY : must(accounts.regions[0], "primo territorio").code;
}

// La scala delle entrate e spese per abitante: una sola per tutti i territori dell'anno, così cambiare
// territorio non cambia la misura delle barre (consegna: «scala componenti stabile»).
// Il limite è il primo multiplo di 5.000 che contiene la cifra più alta: con 40.000 metà di ogni barra restava
// vuota, con una scala per scheda le barre della seconda e della terza domanda non si confrontavano (letture
// alla cieca, 22 dicembre 2026).
export function componentLimit(accounts: TerritorialAccountsSnapshot, year: number): number {
  const highest = Math.max(...rankPerHead(accounts, year).flatMap(row => [row.revenue, row.spending]));
  return Math.ceil(highest / SCALE_STEP) * SCALE_STEP;
}

// --- Le parole ---------------------------------------------------------------------------------------

interface Words {
  readonly integer: NumberFormat;
  readonly million: NumberFormat;
  // «+6.966», «−4.213», «0»: un residuo con il segno sempre scritto.
  readonly signed: (value: number) => string;
  // «+6.966 €»: il residuo con il segno, sul grafico e nel confronto fra due anni.
  readonly figure: (value: number) => string;
  // «6.966 €»: una cifra senza segno, quando le parole accanto dicono già da che parte sta.
  readonly amount: (value: number) => string;
}

function words(t: Translate, locale: string): Words {
  const integer = numberFormat(locale, { maximumFractionDigits: 0 });
  const sign = (value: number): string => (value > 0 ? "+" : value < 0 ? MINUS : "");
  return {
    integer,
    million: numberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
    signed: value => `${sign(value)}${integer.format(Math.abs(value))}`,
    figure: value => t`${sign(value)}${integer.format(Math.abs(value))}\u00a0€`,
    amount: value => t`${integer.format(Math.abs(value))}\u00a0€`
  };
}

// Un residuo per abitante con il segno e l'unità («+1.168 €»): la cifra delle risposte, del grafico e
// del confronto fra due anni.
export function euroFigure(t: Translate, locale: string, value: number): string {
  return words(t, locale).figure(value);
}

// Quanti territori hanno le entrate sopra le spese, sotto o pari, per la frase d'apertura e la risposta
// della prima domanda.
interface Balance {
  readonly above: number;
  readonly below: number;
  readonly even: number;
}

function balance(rows: readonly PerHeadRow[]): Balance {
  const above = rows.filter(row => row.residual > 0).length;
  const below = rows.filter(row => row.residual < 0).length;
  return { above, below, even: rows.length - above - below };
}

// Il nome di un territorio nella classifica, dove la riga è stretta: le due province autonome con il nome
// della città; il nome ufficiale resta nella tabella dei dettagli.
export function shortName(t: Translate, name: string): string {
  const province = /^Provincia Autonoma di (.+)$/.exec(name)?.[1];
  return province === undefined ? name : t`Prov. ${province}`;
}

// La prima domanda: in quanti territori le entrate superano le spese, e la classifica dei 21 territori
// per residuo per abitante, una riga per territorio con il suo nome e la sua cifra con il segno
// (.rank-bars.is-signed, src/site/rank-bars.ts).
function rankingTexts(t: Translate, w: Words, year: number, rows: readonly PerHeadRow[], chosen: PerHeadRow): Record<string, string> {
  const count = balance(rows);
  return {
    "regions-phone-value": t`${count.above} su ${rows.length}`,
    "regions-phone-context": t`Nel ${year} in questi territori le entrate pubbliche superano le spese, senza contare gli interessi sul debito.`,
    "regions-lead":
      count.above === 1
        ? t`Nel ${year}, in un territorio su ${rows.length} le entrate pubbliche superano le spese, senza contare gli interessi sul debito.`
        : t`Nel ${year}, in ${count.above} territori su ${rows.length} le entrate pubbliche superano le spese, senza contare gli interessi sul debito.`,
    "regions-rank-above": String(count.above),
    "regions-rank-below": String(count.below),
    "regions-rank-axis": t`Entrate meno spese, euro per abitante, ${year}`,
    "regions-rank-pick": t`In blu ${chosen.name}, il territorio della domanda 3.`,
    ...Object.fromEntries(
      rows.flatMap((row, index) => [
        [`regions-rank-name-${String(index + 1)}`, shortName(t, row.name)],
        [`regions-rank-value-${String(index + 1)}`, w.figure(row.residual)]
      ])
    )
  };
}

// Il primo e l'ultimo territorio della classifica, per la seconda domanda: è nelle entrate o nelle spese
// che si allontanano? Le distanze vengono dalle cifre arrotondate che si leggono sulle barre.
interface Ends {
  readonly first: PerHeadRow;
  readonly last: PerHeadRow;
  readonly revenueGap: number;
  readonly spendingGap: number;
  // true quando la distanza più grande, la risposta, è nelle entrate.
  readonly byRevenue: boolean;
}

export function rankingEnds(rows: readonly PerHeadRow[]): Ends {
  const first = must(rows[0], "primo territorio della classifica");
  const last = must(rows.at(-1), "ultimo territorio della classifica");
  const revenueGap = first.revenue - last.revenue;
  const spendingGap = first.spending - last.spending;
  return { first, last, revenueGap, spendingGap, byRevenue: Math.abs(revenueGap) >= Math.abs(spendingGap) };
}

// La seconda domanda: due coppie di barre sulla scala della terza, le entrate e le spese dei due territori ai capi
// della classifica, ognuna con la sua distanza a parole. La risposta è la distanza più grande delle due.
function endsTexts(t: Translate, w: Words, year: number, rows: readonly PerHeadRow[], limit: number): Record<string, string> {
  const { first, last, revenueGap, spendingGap, byRevenue } = rankingEnds(rows);
  const gap = (value: number): string => (value > 0 ? t`${w.amount(value)} in più` : value < 0 ? t`${w.amount(value)} in meno` : t`pari`);
  const names = [shortName(t, first.name), shortName(t, last.name)] as const;
  return {
    "regions-ends-question": t`Fra ${names[0]} e ${names[1]} cambiano le entrate o le spese?`,
    "regions-ends-label": byRevenue
      ? t`Per ogni abitante, nel ${year}, la differenza nelle entrate è di`
      : t`Per ogni abitante, nel ${year}, la differenza nelle spese è di`,
    "regions-ends-value": w.amount(byRevenue ? revenueGap : spendingGap),
    "regions-ends-first": names[0],
    "regions-ends-last": names[1],
    "regions-ends-revenue-first": w.amount(first.revenue),
    "regions-ends-revenue-last": w.amount(last.revenue),
    "regions-ends-revenue-gap-value": gap(revenueGap),
    "regions-ends-spending-first": w.amount(first.spending),
    "regions-ends-spending-last": w.amount(last.spending),
    "regions-ends-spending-gap-value": gap(spendingGap),
    "regions-ends-scale-mid": w.integer.format(limit / 2),
    "regions-ends-scale-high": t`${w.integer.format(limit)}\u00a0€`,
    "regions-ends-axis": t`Euro per abitante, ${year}`
  };
}

// La terza domanda: per il territorio scelto, di quanto le entrate per abitante superano le spese (o le
// spese le entrate), e le due barre sulla scala comune a tutti i territori dell'anno, con la differenza
// come ultimo pezzo della barra delle entrate, piena quando le entrate sono più alte e tratteggiata quando
// sono più basse (.scale-bars.is-pair). La differenza è il residuo, arrotondato a parte: può scostarsi di 1
// euro dalla sottrazione delle due cifre, e i dettagli lo dicono.
function territoryTexts(t: Translate, w: Words, accounts: TerritorialAccountsSnapshot, row: PerHeadRow): Record<string, string> {
  const limit = componentLimit(accounts, row.year);
  return {
    "regions-territory-label":
      row.residual > 0
        ? t`${row.name}, ${row.year}: per ogni abitante, entrate più alte delle spese di`
        : row.residual < 0
          ? t`${row.name}, ${row.year}: per ogni abitante, spese più alte delle entrate di`
          : t`${row.name}, ${row.year}: per ogni abitante, entrate e spese`,
    "regions-territory-value": row.residual === 0 ? t`pari` : w.amount(row.residual),
    "regions-territory-revenue": w.amount(row.revenue),
    "regions-territory-spending": w.amount(row.spending),
    "regions-territory-gap-value":
      row.residual > 0 ? t`${w.amount(row.residual)} in più delle spese` : row.residual < 0 ? t`${w.amount(row.residual)} in meno delle spese` : "",
    "regions-territory-scale-mid": w.integer.format(limit / 2),
    "regions-territory-scale-high": t`${w.integer.format(limit)}\u00a0€`,
    "regions-territory-axis": t`Euro per abitante, ${row.year}: la stessa scala per tutti i territori`
  };
}

// La quarta domanda: in quanti anni della storia le entrate del territorio scelto stanno dalla stessa parte
// dell'ultimo anno, sopra o sotto le spese. Prima la risposta era «Da 3.094 a 1.168 €»: sette lettori su
// sette la leggevano come un calo costante, che la linea smentisce. Sopra il disegno una riga di parole.
function historyTexts(t: Translate, w: Words, history: readonly PerHeadRow[]): Record<string, string> {
  const first = must(history[0], "primo anno della storia");
  const last = must(history.at(-1), "ultimo anno della storia");
  // Le due parole che spiegano la linea: che cosa vuol dire sotto lo zero, se ci scende, e di quanto si sono
  // mosse spese ed entrate nell'ultimo anno. La seconda risponde con i dati, senza nominare una causa, a chi
  // vede l'ultimo salto e chiede se siano salite le une o scese le altre (lettura alla cieca, 22 dicembre 2026).
  const before = history.find(row => row.year === last.year - 1);
  const below = history.some(row => row.residual < 0) ? t`Sotto lo zero: spese più alte delle entrate.` : "";
  const moved =
    before === undefined
      ? ""
      : t`Dal ${before.year} al ${last.year}: spese ${w.figure(last.spending - before.spending)}, entrate ${w.figure(last.revenue - before.revenue)}.`;
  const key = [below, moved].filter(Boolean).join(" ");
  const under = last.residual < 0;
  const count = history.filter(row => (under ? row.residual < 0 : row.residual > 0)).length;
  return {
    "regions-history-key": key,
    "regions-history-label": under
      ? t`${last.name}, anni dal ${first.year} al ${last.year} con spese più alte delle entrate`
      : t`${last.name}, anni dal ${first.year} al ${last.year} con entrate più alte delle spese`,
    "regions-history-value": t`${count} su ${history.length}`
  };
}

// Tutte le frasi e le cifre della pagina per il territorio scelto, per nome di data-lead. null se lo
// snapshot non basta (nessun anno con gli abitanti di tutti i territori).
export function regionsTexts(
  t: Translate,
  locale: string,
  accounts: TerritorialAccountsSnapshot,
  asked: string = DEFAULT_TERRITORY
): Readonly<Record<string, string>> | null {
  const year = latestYear(accounts);
  if (year === null) return null;
  const rows = rankPerHead(accounts, year);
  const code = territoryCode(accounts, asked);
  const row = rows.find(item => item.code === code);
  const history = territoryHistory(accounts, code);
  if (row === undefined || !history.length) return null;
  const w = words(t, locale);
  return {
    ...rankingTexts(t, w, year, rows, row),
    ...endsTexts(t, w, year, rows, componentLimit(accounts, year)),
    ...territoryTexts(t, w, accounts, row),
    ...historyTexts(t, w, history)
  };
}

function endsWidths(prefix: string, strip: DotStrip): Readonly<Record<string, string>> {
  return {
    [`${prefix}-gap-start`]: widthStyle(strip.gapStart),
    [`${prefix}-gap`]: widthStyle(strip.gap),
    [`${prefix}-reference`]: widthStyle(strip.reference)
  };
}

// Le larghezze, per nome di data-lead-width: le barre della classifica dei territori attorno allo zero
// («regions-rank-…», src/site/rank-bars.ts) e le due barre del territorio scelto sulla scala comune a
// tutti i territori dell'anno: la più corta intera, la differenza come ultimo pezzo della barra delle
// entrate.
export function regionsWidths(accounts: TerritorialAccountsSnapshot, asked: string = DEFAULT_TERRITORY): Readonly<Record<string, string>> | null {
  const year = latestYear(accounts);
  if (year === null) return null;
  const rows = rankPerHead(accounts, year);
  const row = rows.find(item => item.code === territoryCode(accounts, asked));
  const bars = rankBars(rows.map(item => item.residual));
  if (row === undefined || bars === null) return null;
  const limit = componentLimit(accounts, year);
  const strip = dotStrip(row.revenue, row.spending, limit);
  const { first, last } = rankingEnds(rows);
  return {
    ...rankBarWidths("regions-rank", bars),
    ...endsWidths("regions-ends-revenue", dotStrip(first.revenue, last.revenue, limit)),
    ...endsWidths("regions-ends-spending", dotStrip(first.spending, last.spending, limit)),
    "regions-territory-gap-start": widthStyle(strip.gapStart),
    "regions-territory-gap": widthStyle(strip.gap),
    "regions-territory-reference": widthStyle(strip.reference)
  };
}

// Le classi che dipendono dai dati, per nome di data-lead-class: nella classifica la riga del territorio
// scelto in primario e le barre sotto lo zero a sinistra; le due barre del territorio, con la differenza
// piena o tratteggiata secondo da che parte stanno le entrate.
export function regionsClasses(accounts: TerritorialAccountsSnapshot, asked: string = DEFAULT_TERRITORY): Readonly<Record<string, string>> | null {
  const year = latestYear(accounts);
  if (year === null) return null;
  const code = territoryCode(accounts, asked);
  const rows = rankPerHead(accounts, year);
  const chosen = rows.find(item => item.code === code);
  if (chosen === undefined) return null;
  const { first, last, byRevenue } = rankingEnds(rows);
  const classes: Record<string, string> = {
    // In primario c'è solo la distanza che risponde: le barre intere restano grigie (lettura alla cieca, 22
    // dicembre 2026: una scheggia blu in fondo a una barra blu fermava cinque lettori su sette).
    "regions-territory-strip": `${pairBarsClass(chosen.revenue, chosen.spending)} is-gap-answer`,
    "regions-ends-revenue-pair": `${pairBarsClass(first.revenue, last.revenue)} is-tight is-gap-${byRevenue ? "answer" : "quiet"}`,
    "regions-ends-spending-pair": `${pairBarsClass(first.spending, last.spending)} is-tight is-gap-${byRevenue ? "quiet" : "answer"}`
  };
  rows.forEach((item, index) => {
    classes[`regions-rank-row-${String(index + 1)}`] = rankBarClass(item.residual, item.code === code);
  });
  return classes;
}

// --- Le tabelle e i file dei dettagli --------------------------------------------------------------

export type RegionsTable = CardTable;

export interface RegionsTables {
  readonly ranking: RegionsTable;
  readonly territory: RegionsTable;
  readonly history: RegionsTable;
}

// Le tre tabelle, con gli stessi numeri delle barre e del grafico: tutti i territori dell'anno, le
// componenti del territorio scelto in milioni e per abitante, la sua storia anno per anno.
export function regionsTables(t: Translate, locale: string, accounts: TerritorialAccountsSnapshot, asked: string = DEFAULT_TERRITORY): RegionsTables | null {
  const year = latestYear(accounts);
  if (year === null) return null;
  const rows = rankPerHead(accounts, year);
  const code = territoryCode(accounts, asked);
  const row = rows.find(item => item.code === code);
  const history = territoryHistory(accounts, code);
  const first = history[0];
  if (row === undefined || first === undefined) return null;
  const w = words(t, locale);
  return {
    ranking: {
      caption: t`I ${rows.length} territori nel ${year}, dal residuo per abitante più alto: abitanti al 1° gennaio (Eurostat), entrate e spese senza interessi per abitante e residuo per abitante, in euro. Calcoli del portale sui CPT, arrotondati all’euro uno per uno.`,
      head: [t`Territorio`, t`Abitanti al 1° gennaio`, t`Entrate per abitante`, t`Spese senza interessi per abitante`, t`Residuo per abitante`],
      rows: rows.map(item => [
        item.name,
        w.integer.format(item.population),
        w.integer.format(item.revenue),
        w.integer.format(item.spending),
        w.signed(item.residual)
      ])
    },
    territory: {
      caption: t`${row.name}, ${year}: le cifre dei CPT in milioni di euro correnti e, divise per gli abitanti al 1° gennaio, in euro per abitante. Sottrazioni e divisioni sono calcoli del portale.`,
      head: [t`Voce`, t`Milioni di euro`, t`Euro per abitante`],
      rows: [
        [t`Entrate (totale CPT)`, w.million.format(row.revenueMillions), w.integer.format(row.revenue)],
        [t`Spese (totale CPT)`, w.million.format(row.spendingMillions), w.integer.format(Math.round(perHead(row.spendingMillions, row.population)))],
        [t`di cui interessi sul debito`, w.million.format(row.interestMillions), w.integer.format(Math.round(perHead(row.interestMillions, row.population)))],
        [t`Spese senza interessi`, w.million.format(row.spendingWithoutInterestMillions), w.integer.format(row.spending)],
        [t`Residuo (entrate meno spese senza interessi)`, w.million.format(row.residualMillions), w.signed(row.residual)],
        [t`Abitanti al 1° gennaio (Eurostat)`, "", w.integer.format(row.population)]
      ]
    },
    history: {
      caption: t`${row.name}, dal ${first.year} al ${year}, dal più recente: abitanti al 1° gennaio (Eurostat), entrate, spese senza interessi e residuo per abitante, in euro correnti. Calcoli del portale sui CPT.`,
      head: [t`Anno`, t`Abitanti al 1° gennaio`, t`Entrate per abitante`, t`Spese senza interessi per abitante`, t`Residuo per abitante`],
      rows: [...history]
        .reverse()
        .map(item => [
          String(item.year),
          w.integer.format(item.population),
          w.integer.format(item.revenue),
          w.integer.format(item.spending),
          w.signed(item.residual)
        ])
    }
  };
}

// Una cella CSV: tra virgolette solo se serve.
function csvCell(value: string | number): string {
  const text = typeof value === "string" ? inertCsvText(value) : String(value);
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function csv(rows: readonly (readonly (string | number)[])[]): string {
  return rows.map(row => row.map(csvCell).join(",")).join("\n") + "\n";
}

// Il file della classifica: i 21 territori dell'anno, con i milioni della fonte, gli abitanti e le cifre
// per abitante. Numeri senza separatore delle migliaia e con il punto decimale, come li legge un foglio
// di calcolo in qualunque lingua; le intestazioni nella lingua della pagina.
export function rankingCsv(t: Translate, accounts: TerritorialAccountsSnapshot): string | null {
  const year = latestYear(accounts);
  if (year === null) return null;
  return csv([csvHead(t), ...rankPerHead(accounts, year).map(csvRow)]);
}

// Il file del territorio scelto: tutti i suoi anni con il join valido.
export function territoryCsv(t: Translate, accounts: TerritorialAccountsSnapshot, asked: string): string | null {
  const history = territoryHistory(accounts, territoryCode(accounts, asked));
  return history.length ? csv([csvHead(t), ...history.map(csvRow)]) : null;
}

function csvHead(t: Translate): readonly string[] {
  return [
    t`codice CPT`,
    t`territorio`,
    t`anno`,
    t`abitanti al 1° gennaio`,
    t`entrate (milioni di euro)`,
    t`spese (milioni di euro)`,
    t`interessi (milioni di euro)`,
    t`entrate per abitante (euro)`,
    t`spese senza interessi per abitante (euro)`,
    t`residuo per abitante (euro)`
  ];
}

function csvRow(row: PerHeadRow): readonly (string | number)[] {
  const million = (value: number): number => Math.round(value * 1e5) / 1e5;
  return [
    row.code,
    row.name,
    row.year,
    row.population,
    million(row.revenueMillions),
    million(row.spendingMillions),
    million(row.interestMillions),
    row.revenue,
    row.spending,
    row.residual
  ];
}

// Il nome del file del territorio: il codice CPT, mai il nome (che ha spazi e apostrofi).
export function territoryCsvName(accounts: TerritorialAccountsSnapshot, asked: string): string {
  return `regioni-${territoryCode(accounts, asked)}.csv`;
}

// --- Il grafico della terza domanda -------------------------------------------------------------------

export interface HistoryPoint {
  readonly year: number;
  readonly value: number | null;
}

// La serie del grafico: tutti gli anni dello snapshot, con null dove gli abitanti mancano (un vuoto
// nella linea, non uno zero).
export function historySeries(accounts: TerritorialAccountsSnapshot, asked: string): readonly HistoryPoint[] {
  const history = new Map(territoryHistory(accounts, territoryCode(accounts, asked)).map(row => [row.year, row.residual]));
  const first = Math.min(...history.keys());
  return accounts.years.filter(year => year >= first).map(year => ({ year, value: history.get(year) ?? null }));
}
