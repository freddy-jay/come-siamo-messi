// Il modello puro della pagina /regioni: il residuo (calcolo del portale), la classifica e le cifre
// che il grafico e la tabella scrivono. Nessun DOM e nessun colore, così lo leggono anche i test sotto
// Node (regioni.ts importa theme.ts, che legge il foglio di stile appena caricato).
import { must } from "./errors.ts";
import { numberFormat } from "./text.ts";
import type { TerritorialAccountsSnapshot, TerritorialRegion } from "./types.ts";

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
