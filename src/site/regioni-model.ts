// Il modello puro della pagina /regioni: il residuo (calcolo del portale), i valori per abitante, la
// classifica e le cifre che i grafici e le tabelle scrivono. Nessun DOM e nessun colore, così lo leggono
// anche i test sotto Node (regioni.ts importa theme.ts, che legge il foglio di stile appena caricato).
import { must } from "./errors.ts";
import { numberFormat } from "./text.ts";
import type { CardFigure } from "./leads.ts";
import type { TerritorialAccountsSnapshot, TerritorialRegion, Translate } from "./types.ts";

// La spesa di un territorio senza gli interessi sul debito, in milioni. I CPT contano gli interessi
// nella regione di chi detiene i titoli di Stato (banche e fondi con sede soprattutto a Milano e a
// Roma): sono pagamenti agli investitori, non servizi resi in quella regione. La guida CPT del 2007
// (paragrafo 5.3) dice che senza toglierli la differenza non è un residuo fiscale in senso stretto.
export function spendingWithoutInterest(region: TerritorialRegion, index: number): number {
  return (
    must(region.spending.total[index], `spese di ${region.code} all'indice ${index}`) -
    must(region.interest[index], `interessi di ${region.code} all'indice ${index}`)
  );
}

// Residuo fiscale in milioni di euro: entrate meno spese senza interessi, dello stesso anno.
// Calcolo del portale, non un dato della fonte.
export function residual(region: TerritorialRegion, index: number): number {
  return must(region.revenue.total[index], `entrate di ${region.code} all'indice ${index}`) - spendingWithoutInterest(region, index);
}

// La differenza come la si leggerebbe sui totali pubblicati, interessi compresi: resta nei dettagli,
// accanto al residuo, perché il lettore veda quanto pesa la correzione.
export function publishedResidual(region: TerritorialRegion, index: number): number {
  return (
    must(region.revenue.total[index], `entrate di ${region.code} all'indice ${index}`) -
    must(region.spending.total[index], `spese di ${region.code} all'indice ${index}`)
  );
}

// Un importo in milioni diviso per gli abitanti, in euro a testa; null se Eurostat non pubblica gli
// abitanti di quell'anno. Calcolo del portale.
export function perHead(millions: number, population: number | null | undefined): number | null {
  return population === null || population === undefined || population <= 0 ? null : (millions * 1e6) / population;
}

// Gli anni in cui ci sono gli abitanti di tutti i territori: solo lì la classifica per abitante si fa.
export function perHeadYears(accounts: TerritorialAccountsSnapshot): readonly number[] {
  return accounts.years.filter((_, index) => accounts.regions.every(region => typeof region.population[index] === "number"));
}

// Una riga della classifica: i due valori pubblicati (la spesa senza interessi), gli interessi tolti e
// la differenza calcolata dal portale, in milioni.
export interface ResidualRow {
  readonly code: string;
  readonly name: string;
  readonly revenue: number;
  readonly spending: number;
  readonly interest: number;
  readonly residual: number;
  readonly published: number;
}

function residualRow(region: TerritorialRegion, index: number): ResidualRow {
  return {
    code: region.code,
    name: region.name,
    revenue: must(region.revenue.total[index], `entrate di ${region.code} all'indice ${index}`),
    spending: spendingWithoutInterest(region, index),
    interest: must(region.interest[index], `interessi di ${region.code} all'indice ${index}`),
    residual: residual(region, index),
    published: publishedResidual(region, index)
  };
}

// Classifica per residuo totale, dal più alto al più basso (in milioni).
export function rankByResidual(accounts: TerritorialAccountsSnapshot, year: number): ResidualRow[] {
  const index = accounts.years.indexOf(year);
  if (index === -1) return [];
  return accounts.regions.map(region => residualRow(region, index)).sort((a, b) => b.residual - a.residual || a.name.localeCompare(b.name, "it"));
}

// Una riga della classifica per abitante: le stesse cifre divise per gli abitanti, in euro a testa.
export interface PerHeadRow extends ResidualRow {
  readonly population: number;
  readonly revenuePerHead: number;
  readonly spendingPerHead: number;
  readonly interestPerHead: number;
  readonly residualPerHead: number;
}

export function perHeadRow(region: TerritorialRegion, index: number): PerHeadRow | null {
  const population = region.population[index];
  if (typeof population !== "number" || population <= 0) return null;
  const row = residualRow(region, index);
  const head = (millions: number): number => (millions * 1e6) / population;
  return {
    ...row,
    population,
    revenuePerHead: head(row.revenue),
    spendingPerHead: head(row.spending),
    interestPerHead: head(row.interest),
    residualPerHead: head(row.residual)
  };
}

// Classifica per residuo per abitante, dal più alto al più basso; vuota negli anni senza abitanti.
export function rankPerHead(accounts: TerritorialAccountsSnapshot, year: number): PerHeadRow[] {
  const index = accounts.years.indexOf(year);
  if (index === -1) return [];
  const rows = accounts.regions.map(region => perHeadRow(region, index));
  if (rows.some(row => row === null)) return [];
  return rows.flatMap(row => (row === null ? [] : [row])).sort((a, b) => b.residualPerHead - a.residualPerHead || a.name.localeCompare(b.name, "it"));
}

// Italia: le somme dei 21 territori divise per la somma degli abitanti, per lo stesso anno.
export interface ItalyPerHead {
  readonly revenuePerHead: number;
  readonly spendingPerHead: number;
}

export function italyPerHead(accounts: TerritorialAccountsSnapshot, year: number): ItalyPerHead | null {
  const rows = rankPerHead(accounts, year);
  if (!rows.length) return null;
  const people = rows.reduce((sum, row) => sum + row.population, 0);
  return {
    revenuePerHead: (rows.reduce((sum, row) => sum + row.revenue, 0) * 1e6) / people,
    spendingPerHead: (rows.reduce((sum, row) => sum + row.spending, 0) * 1e6) / people
  };
}

// Gli euro a testa si scrivono arrotondati alle decine: l'unità non dice niente su cifre stimate con
// una divisione del portale, le centinaia cancellerebbero Trento (+6 € nel 2023).
export function roundedEuros(value: number): number {
  return Math.round(value / 10) * 10;
}

// Euro a testa con l'unità: "+6.970 €" (D36, una parola per unità). useGrouping "always": in italiano
// Intl non separa le migliaia di un numero di quattro cifre, e "6970" accanto a "13.900" si legge male.
export function euroLabel(locale: string, euros: number, signed = false): string {
  return `${eurosFigure(locale, euros, signed)}\u00a0€`;
}

// Gli euro a testa senza unità, per le colonne dei grafici e delle tabelle (l'unità sta nella didascalia).
export function eurosFigure(locale: string, euros: number, signed = false): string {
  return numberFormat(locale, { maximumFractionDigits: 0, useGrouping: "always", signDisplay: signed ? "exceptZero" : "auto" }).format(roundedEuros(euros));
}

// Il residuo in miliardi, con un decimale e il segno: una funzione sola per i grafici e le tabelle, che
// arrotondano una volta sola dal dato in milioni.
export function residualLabel(millions: number, locale: string): string {
  return numberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: "exceptZero" }).format(millions / 1000);
}

// Entrate e spese in miliardi con un decimale, senza segno.
export function billionsLabel(millions: number, locale: string): string {
  return numberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(millions / 1000);
}

// Un importo in miliardi con la sua unità, un decimale: "+52,5 mld €".
export function mldLabel(t: Translate, locale: string, millions: number, signed = false): string {
  return `${numberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: signed ? "exceptZero" : "auto" }).format(millions / 1000)}\u00a0${t`mld €`}`;
}

// Le etichette della colonna dei valori della classifica, nell'ordine delle righe dell'asse (dal basso,
// cioè dal residuo per abitante più basso).
export function perHeadChartLabels(
  accounts: TerritorialAccountsSnapshot,
  year: number,
  locale: string
): readonly { readonly code: string; readonly label: string }[] {
  return [...rankPerHead(accounts, year)].reverse().map(row => ({ code: row.code, label: eurosFigure(locale, row.residualPerHead, true) }));
}

// Le righe della tabella della classifica, dall'alto: territorio, entrate, spese senza interessi e
// residuo per abitante, in euro; poi il residuo totale in miliardi e quello con gli interessi.
export function perHeadTableRows(
  accounts: TerritorialAccountsSnapshot,
  year: number,
  locale: string
): readonly (readonly [string, string, string, string, string, string])[] {
  return rankPerHead(accounts, year).map(
    row =>
      [
        row.name,
        eurosFigure(locale, row.revenuePerHead),
        eurosFigure(locale, row.spendingPerHead),
        eurosFigure(locale, row.residualPerHead, true),
        residualLabel(row.residual, locale),
        residualLabel(row.published, locale)
      ] as const
  );
}

// La frase d'apertura di /regioni per un anno: la risposta (in grassetto nella pagina) con le due
// estremità per abitante, poi quanti territori versano più di quanto ricevono. La usano la pagina e
// scripts/build-leads.ts, che la scrive nell'HTML.
export function regionsLead(
  t: Translate,
  locale: string,
  accounts: TerritorialAccountsSnapshot,
  year: number
): { readonly answer: string; readonly ends: string } | null {
  const rows = rankPerHead(accounts, year);
  const top = rows[0],
    bottom = rows.at(-1);
  if (top === undefined || bottom === undefined) return null;
  const positive = rows.filter(row => row.residual > 0).length,
    total = rows.length;
  return {
    answer:
      bottom.residualPerHead < 0
        ? t`Nel ${year}, per abitante, in cima c’è ${top.name}, che ha versato ${euroLabel(locale, top.residualPerHead)} più di quanto ha ricevuto; in fondo ${bottom.name}, che ha ricevuto ${euroLabel(locale, -bottom.residualPerHead)} più di quanto ha versato.`
        : t`Nel ${year}, per abitante, in cima c’è ${top.name}, che ha versato ${euroLabel(locale, top.residualPerHead)} più di quanto ha ricevuto.`,
    ends:
      positive === 1
        ? t`Un territorio su ${total} (19 regioni più Trento e Bolzano) versa più di quanto riceve.`
        : t`${positive} territori su ${total} (19 regioni più Trento e Bolzano) versano più di quanto ricevono.`
  };
}

// La risposta della prima scheda: il residuo per abitante della regione scelta (all'inizio la prima
// della classifica). La usano la pagina e scripts/build-leads.ts, che la scrive nell'HTML.
export function residualAnswer(t: Translate, locale: string, accounts: TerritorialAccountsSnapshot, year: number, code?: string): CardFigure | null {
  const rows = rankPerHead(accounts, year);
  const row = (code === undefined ? undefined : rows.find(item => item.code === code)) ?? rows[0];
  if (row === undefined) return null;
  return { label: t`${row.name}, ${year}, per abitante`, value: euroLabel(locale, row.residualPerHead, true), note: "" };
}

// La riga sotto la classifica: che cosa è disegnato, chi l'ha calcolato e i due limiti più grandi.
export function residualCaption(t: Translate, year: number): string {
  return t`Senza interessi, euro a testa, ${year}: calcolo del portale. Il Lazio conta anche la spesa dei ministeri con sede a Roma: vedi Dettagli.`;
}
