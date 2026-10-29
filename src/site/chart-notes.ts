// Le note sui salti delle serie storiche: al più una per grafico, una riga corta accanto a un punto
// («2020: +20,5 punti in un anno»). Tutte qui, con il calcolo, le parole e la fonte, così chi le
// verifica le trova in un file solo.
//
// Regola del contenuto (AGENTS.md, «mai dire più di quanto dicono i dati»): la nota dice che cosa fa
// il dato, calcolato qui dallo snapshot, e non nomina una causa. Una causa si potrebbe nominare solo
// se la scrive la fonte ufficiale nel dataset stesso o nelle sue note ufficiali, con il collegamento
// nei dettagli; oggi nessuna delle serie qui sotto la porta (spr_exp_pens e gov_10dd_edpt1 non hanno
// note sul punto scelto), quindi nessuna nota nomina una causa.
//
// La differenza fra due anni (o due trimestri) pubblicati è un calcolo del portale: la didascalia
// della scheda lo dice accanto al grafico (chartNoteCaption), e il nome del grafico lo ripete per
// lo screen reader (il campo aria).
//
// Foglia senza DOM e senza stato, come leads.ts: la caricano il browser e i test. t e i formattatori
// arrivano come parametri.
import { compactMoney, type MoneyFormatters } from "./leads.ts";
import type { DebtSnapshot, PensionsSnapshot, Translate } from "./types.ts";

// Il passo fra due punti consecutivi della serie: index è il punto d'arrivo, change la differenza.
export interface SeriesStep {
  readonly index: number;
  readonly change: number;
}

// La nota pronta per il grafico: l'anno (o il trimestre) del punto, il testo scritto accanto, la
// frase per lo screen reader.
export interface ChartNote {
  // La chiave del punto sull'asse: l'anno per le serie annuali, «2020-Q2» per le trimestrali.
  readonly key: string;
  readonly year: number;
  readonly text: string;
  readonly aria: string;
}

// La variazione più ampia, in valore assoluto, fra due punti consecutivi della serie. values è densa:
// un buco è null, e un passo che tocca un buco non conta (un salto fra due anni lontani non è «in un
// anno»). Con due passi uguali vince il primo. null se la serie non ha due punti consecutivi.
export function largestStep(values: readonly (number | null)[]): SeriesStep | null {
  let best: SeriesStep | null = null;
  for (let index = 1; index < values.length; index += 1) {
    const before = values[index - 1];
    const after = values[index];
    if (before == null || after == null || !Number.isFinite(before) || !Number.isFinite(after)) continue;
    const change = after - before;
    if (best === null || Math.abs(change) > Math.abs(best.change)) best = { index, change };
  }
  return best;
}

// Una serie annuale densa, dal primo all'ultimo anno delle righe: l'anno che manca resta null.
export function denseYears<Row extends { readonly year: number }>(
  rows: readonly Row[],
  value: (row: Row) => number | null
): {
  readonly years: readonly number[];
  readonly values: readonly (number | null)[];
} {
  const first = rows[0]?.year;
  const last = rows.at(-1)?.year;
  if (first === undefined || last === undefined) return { years: [], values: [] };
  const years = Array.from({ length: last - first + 1 }, (_, offset) => first + offset);
  const byYear = new Map(rows.map(row => [row.year, value(row)]));
  return { years, values: years.map(year => byYear.get(year) ?? null) };
}

// La riga sotto il grafico che dice chi ha calcolato la nota (AGENTS.md: ogni elaborazione è
// etichettata nella pagina, accanto al numero).
export function chartNoteCaption(t: Translate): string {
  return t`Nota sul grafico: calcolo del portale.`;
}

// /pensioni, «Quanto spendiamo per le pensioni?». Serie: pensions.json, expenditure[].total (Eurostat,
// spr_exp_pens, spesa pensionistica totale in euro, MIO_NAC: gli anni della lira convertiti al cambio
// fisso, metadati spr_esms). La nota: la variazione più ampia fra due anni consecutivi, in euro come
// pubblicati (la scheda la mostra solo con «Come pubblicato», perché con «Rivalutato a oggi» la linea
// disegna altri valori).

export function pensionsSpendNote(t: Translate, formatters: MoneyFormatters, data: PensionsSnapshot): ChartNote | null {
  const rows = data.expenditure.filter(row => Number.isFinite(row.total));
  const { years, values } = denseYears(rows, row => row.total);
  const step = largestStep(values);
  const year = step === null ? undefined : years[step.index];
  if (step === null || year === undefined) return null;
  const amount = compactMoney(t, formatters, Math.abs(step.change));
  return {
    key: String(year),
    year,
    text: t`${year}: ${compactMoney(t, formatters, step.change, true)} in un anno`,
    aria:
      step.change > 0
        ? t`Nota sul grafico: dal ${year - 1} al ${year} la spesa sale di ${amount}, la variazione più ampia fra due anni della serie (calcolo del portale, euro come pubblicati).`
        : t`Nota sul grafico: dal ${year - 1} al ${year} la spesa scende di ${amount}, la variazione più ampia fra due anni della serie (calcolo del portale, euro come pubblicati).`
  };
}

// /debito-pubblico, «Quanto è grande il debito?». Serie: debt.json, stock[].gdpShare (Eurostat,
// gov_10dd_edpt1, debito in % del PIL, un decimale come pubblicato). La nota: la variazione più ampia
// fra due anni consecutivi, in punti, calcolata dalle due quote pubblicate (D29: la differenza viene
// dalle cifre mostrate). La quota è un rapporto: non cambia con «Rivalutato a oggi».
export function debtShareNote(t: Translate, formatters: MoneyFormatters, data: DebtSnapshot): ChartNote | null {
  const rows = data.stock.filter(row => Number.isFinite(row.gdpShare));
  const { years, values } = denseYears(rows, row => row.gdpShare);
  const step = largestStep(values);
  const year = step === null ? undefined : years[step.index];
  if (step === null || year === undefined) return null;
  // Due quote con un decimale: la differenza si arrotonda a un decimale, o 154,4 − 133,9 diventerebbe
  // 20,500000000000014. Se arrotondata fa zero la nota non c'è: «−0,0 punti» o «scende di 0» non
  // dicono niente, e il segno di una differenza nulla sarebbe inventato.
  const rounded = Math.round(step.change * 10) / 10;
  if (rounded === 0) return null;
  const points = formatters.decimal.format(Math.abs(rounded));
  const sign = rounded > 0 ? "+" : "−";
  return {
    key: String(year),
    year,
    text: t`${year}: ${sign}${points}\u00a0punti in un anno`,
    aria:
      rounded > 0
        ? t`Nota sul grafico: dal ${year - 1} al ${year} la quota sale di ${points}\u00a0punti percentuali, la variazione più ampia fra due anni della serie (calcolo del portale).`
        : t`Nota sul grafico: dal ${year - 1} al ${year} la quota scende di ${points}\u00a0punti percentuali, la variazione più ampia fra due anni della serie (calcolo del portale).`
  };
}
