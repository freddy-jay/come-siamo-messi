// Il modello puro della pagina /regioni: il residuo (calcolo del portale), la classifica e le cifre
// che il grafico e la tabella scrivono. Nessun DOM e nessun colore, così lo leggono anche i test sotto
// Node (regioni.ts importa theme.ts, che legge il foglio di stile appena caricato).
import { must } from "./errors.ts";
import { numberFormat } from "./text.ts";
import type { CardFigure } from "./leads.ts";
import type { TerritorialAccountsSnapshot, TerritorialRegion, Translate } from "./types.ts";

// Residuo fiscale in milioni di euro: entrate meno spese dello stesso anno.
// Calcolo del portale, non un dato della fonte.
export function residual(region: TerritorialRegion, index: number): number {
  return (
    must(region.revenue.total[index], `entrate di ${region.code} all'indice ${index}`) -
    must(region.spending.total[index], `spese di ${region.code} all'indice ${index}`)
  );
}

// Una riga della classifica: i due valori pubblicati e la differenza calcolata dal portale.
export interface ResidualRow {
  readonly code: string;
  readonly name: string;
  readonly revenue: number;
  readonly spending: number;
  readonly residual: number;
}

// Classifica per residuo, dal più alto al più basso (miliardi, un decimale).
export function rankByResidual(accounts: TerritorialAccountsSnapshot, year: number): ResidualRow[] {
  const index = accounts.years.indexOf(year);
  if (index === -1) return [];
  return accounts.regions
    .map(region => ({
      code: region.code,
      name: region.name,
      revenue: must(region.revenue.total[index], `entrate di ${region.code} all'indice ${index}`),
      spending: must(region.spending.total[index], `spese di ${region.code} all'indice ${index}`),
      residual: residual(region, index)
    }))
    .sort((a, b) => b.residual - a.residual || a.name.localeCompare(b.name, "it"));
}

// Il residuo in miliardi, con un decimale e il segno: una funzione sola per la colonna dei valori
// del grafico e per la tabella, che arrotondano una volta sola dal dato in milioni. Prima il
// grafico riceveva valori già arrotondati a due decimali e li riarrotondava a uno: Veneto 2023,
// 13,245 miliardi, era +13,3 nel grafico e +13,2 nella tabella.
export function residualLabel(millions: number, locale: string): string {
  return numberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: "exceptZero" }).format(millions / 1000);
}

// Entrate e spese in miliardi con un decimale, senza segno.
export function billionsLabel(millions: number, locale: string): string {
  return numberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(millions / 1000);
}

// Le etichette della colonna dei valori della classifica, nell'ordine delle righe dell'asse (dal
// basso, cioè dal residuo più basso).
export function residualChartLabels(
  accounts: TerritorialAccountsSnapshot,
  year: number,
  locale: string
): readonly { readonly name: string; readonly label: string }[] {
  return [...rankByResidual(accounts, year)].reverse().map(row => ({ name: row.name, label: residualLabel(row.residual, locale) }));
}

// Le righe della tabella della classifica, dall'alto: territorio, entrate, spese e residuo, in
// miliardi con un decimale (l'unità sta nella didascalia, non in ogni cella).
export function residualTableRows(accounts: TerritorialAccountsSnapshot, year: number, locale: string): readonly (readonly [string, string, string, string])[] {
  return rankByResidual(accounts, year).map(
    row => [row.name, billionsLabel(row.revenue, locale), billionsLabel(row.spending, locale), residualLabel(row.residual, locale)] as const
  );
}

// Un importo in miliardi con la sua unità, un decimale: "+52,5 mld €" (D36, una parola per unità).
export function mldLabel(t: Translate, locale: string, millions: number, signed = false): string {
  return `${numberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: signed ? "exceptZero" : "auto" }).format(millions / 1000)}\u00a0${t`mld €`}`;
}

// La frase d'apertura di /regioni per un anno: la risposta (in grassetto nella pagina) e le due
// estremità della classifica. La usano la pagina e scripts/build-leads.ts, che la scrive nell'HTML.
export function regionsLead(
  t: Translate,
  locale: string,
  accounts: TerritorialAccountsSnapshot,
  year: number
): { readonly answer: string; readonly ends: string } | null {
  const rows = rankByResidual(accounts, year);
  if (!rows.length) return null;
  const positive = rows.filter(row => row.residual > 0).length,
    total = rows.length;
  const top = must(rows[0], "prima riga della classifica per residuo"),
    bottom = must(rows.at(-1), "ultima riga della classifica per residuo");
  return {
    answer:
      positive === 1
        ? t`Nel ${year}, un territorio su ${total} (19 regioni più Trento e Bolzano) ha versato più di quanto ha ricevuto.`
        : t`Nel ${year}, ${positive} territori su ${total} (19 regioni più Trento e Bolzano) hanno versato più di quanto hanno ricevuto.`,
    ends:
      bottom.residual < 0
        ? t`In cima ${top.name}, con un residuo di ${mldLabel(t, locale, top.residual, true)}; in fondo ${bottom.name}, con ${mldLabel(t, locale, bottom.residual, true)}.`
        : t`In cima ${top.name}, con un residuo di ${mldLabel(t, locale, top.residual, true)}.`
  };
}

// La risposta della scheda leggera di /regioni (D38): quanti territori versano più di quanto
// ricevono, per un anno. La fonte pubblica ventuno voci: diciannove regioni più Trento e Bolzano; le
// regioni italiane sono venti, quindi la risposta dice "territori". Le estremità della classifica
// non hanno più una cifra loro: sono scritte sulle barre. La usano la pagina e
// scripts/build-leads.ts, che la scrive nell'HTML per la prima resa (l'ultimo anno).
export function residualAnswer(t: Translate, accounts: TerritorialAccountsSnapshot, year: number): CardFigure | null {
  const rows = rankByResidual(accounts, year);
  if (!rows.length) return null;
  return {
    label: t`${year}: 19 regioni più Trento e Bolzano`,
    value: t`${rows.filter(row => row.residual > 0).length} su ${rows.length}`,
    note: ""
  };
}

// La riga sotto la classifica (D38): che cosa è disegnato, chi l'ha calcolato e il limite più
// grande, il Lazio, che i dettagli spiegano per esteso.
export function residualCaption(t: Translate, year: number): string {
  return t`Entrate meno spese, miliardi di euro, ${year}: a destra dello zero, in blu, chi versa più di quanto riceve. Calcolo del portale sui CPT. Il Lazio conta anche la spesa dei ministeri con sede a Roma: vedi Dettagli.`;
}
