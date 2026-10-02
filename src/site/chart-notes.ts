// Le note sui salti delle serie storiche: al più una per grafico, una riga corta accanto a un punto
// («2020: +20,5 punti in un anno»). Tutte qui, con il calcolo, le parole e la fonte, così chi le
// verifica le trova in un file solo.
//
// Regola del contenuto (AGENTS.md, «mai dire più di quanto dicono i dati»): la nota dice che cosa fa
// il dato, calcolato qui dallo snapshot, e non nomina una causa. Una causa si potrebbe nominare solo
// se la scrive la fonte ufficiale nel dataset stesso o nelle sue note ufficiali, con il collegamento
// nei dettagli; oggi nessuna delle quattro serie qui sotto la porta (spr_exp_pens, gov_10dd_edpt1,
// lfsi_emp_q e namq_10_gdp non hanno note sul punto scelto), quindi nessuna nota nomina una causa.
//
// La differenza fra due anni (o due trimestri) pubblicati è un calcolo del portale: la didascalia
// della scheda lo dice accanto al grafico (chartNoteCaption), e il nome del grafico lo ripete per
// lo screen reader (il campo aria).
//
// Foglia senza DOM e senza stato, come leads.ts: la caricano il browser e i test. t e i formattatori
// arrivano come parametri.
import { compactMoney, type MoneyFormatters } from "./leads.ts";
// Le parole e i trimestri di /lavoro e /crescita arrivano da chi chiama (come-va.ts, i test): importarli
// qui da come-va-model.ts li porterebbe anche su /pensioni e /debito-pubblico, che non li usano.
import type { ComeVaWords, Period } from "./come-va-model.ts";
import type { ComeVaSnapshot, DebtSnapshot, PensionsSnapshot, Translate } from "./types.ts";

// Il passo fra due punti consecutivi della serie: index è il punto d'arrivo, change la differenza.
export interface SeriesStep {
  readonly index: number;
  readonly change: number;
}

// Le parole delle pagine «Come va» (comeVaWords) e il trimestre da una chiave come «2020-Q2»
// (quarterPeriod), passati da chi chiama.
export interface ComeVaNoteTools {
  readonly words: ComeVaWords;
  readonly period: (quarter: string) => Period;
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
// spr_exp_pens, spesa pensionistica totale in euro dell'anno, come pubblicata). La nota: la variazione
// più ampia fra due anni consecutivi, in euro come pubblicati (la scheda la mostra solo con «Come
// pubblicato», perché con «Rivalutato a oggi» la linea disegna altri valori).
//
// Solo dal 1999, l'anno dell'euro. Prima, la serie in euro di spr_exp_pens (unità MIO_EUR) cala nel 1993
// e nel 1995 e sale di 22,8 mld nel 1996, mentre la stessa serie in moneta nazionale (MIO_NAC) sale ogni
// anno, di 12,4 mld nel 1996 (API Eurostat, lette il 2 ottobre 2026). Dal confronto delle due serie si
// deduce (inferenza del portale, i metadati Eurostat non lo scrivono) che prima del 1999 gli euro
// seguono il cambio della lira: una nota sul 1996 avrebbe indicato un salto del cambio come un salto
// della spesa.
const EURO_START = 1999;

export function pensionsSpendNote(t: Translate, formatters: MoneyFormatters, data: PensionsSnapshot): ChartNote | null {
  const rows = data.expenditure.filter(row => row.year >= EURO_START && Number.isFinite(row.total));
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
        ? t`Nota sul grafico: dal ${year - 1} al ${year} la spesa sale di ${amount}, la variazione più ampia fra due anni dal ${EURO_START}, l’anno dell’euro (calcolo del portale, euro come pubblicati).`
        : t`Nota sul grafico: dal ${year - 1} al ${year} la spesa scende di ${amount}, la variazione più ampia fra due anni dal ${EURO_START}, l’anno dell’euro (calcolo del portale, euro come pubblicati).`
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
  // 20,500000000000014.
  const points = formatters.decimal.format(Math.abs(Math.round(step.change * 10) / 10));
  const sign = step.change > 0 ? "+" : "−";
  return {
    key: String(year),
    year,
    text: t`${year}: ${sign}${points}\u00a0punti in un anno`,
    aria:
      step.change > 0
        ? t`Nota sul grafico: dal ${year - 1} al ${year} la quota sale di ${points}\u00a0punti percentuali, la variazione più ampia fra due anni della serie (calcolo del portale).`
        : t`Nota sul grafico: dal ${year - 1} al ${year} la quota scende di ${points}\u00a0punti percentuali, la variazione più ampia fra due anni della serie (calcolo del portale).`
  };
}

// /lavoro, gli occupati. Serie: come-va.json, labour.employed (Eurostat, lfsi_emp_q, migliaia di
// persone 15-64 anni, destagionalizzati). La nota: la variazione più ampia fra due trimestri
// consecutivi. Solo gli occupati: i disoccupati hanno il passo più ampio (T3 2020) subito dopo un
// calo, e una nota sola sul rimbalzo direbbe metà della storia; gli inattivi non sono
// destagionalizzati, quindi fra due trimestri c'è anche l'effetto delle stagioni.
export function labourEmployedNote(t: Translate, { words, period: quarterPeriod }: ComeVaNoteTools, data: ComeVaSnapshot): ChartNote | null {
  const step = largestStep(data.labour.employed);
  const quarter = step === null ? undefined : data.labour.quarters[step.index];
  const before = step === null ? undefined : data.labour.quarters[step.index - 1];
  if (step === null || quarter === undefined || before === undefined) return null;
  const { people, peopleDelta, periodLabel } = words;
  const period = quarterPeriod(quarter);
  const label = periodLabel(period);
  return {
    key: quarter,
    year: period.year,
    text: t`${label}: ${peopleDelta(step.change)} in un trimestre`,
    aria:
      step.change > 0
        ? t`Nota sul grafico: dal ${periodLabel(quarterPeriod(before))} al ${label} gli occupati salgono di ${people(step.change)}, la variazione più ampia fra due trimestri della serie (calcolo del portale).`
        : t`Nota sul grafico: dal ${periodLabel(quarterPeriod(before))} al ${label} gli occupati scendono di ${people(step.change)}, la variazione più ampia fra due trimestri della serie (calcolo del portale).`
  };
}

// /crescita, la linea dell'Italia. Serie: come-va.json, gdp.series.IT (Eurostat, namq_10_gdp, PIL in
// volume, indice 2015 = 100, destagionalizzato). La nota: il calo più forte fra due trimestri
// consecutivi, in percentuale (l'indice è sempre positivo, e la percentuale non cambia quando la
// scheda ricalcola la linea a 100 sul punto zero del governo). Il calo e non la variazione più ampia:
// il passo più ampio della serie è il rimbalzo del trimestre dopo, che da solo, senza il calo, direbbe
// metà della storia. La scheda mostra la nota solo se il grafico del governo scelto contiene i due
// trimestri.
export function growthFallNote(t: Translate, { words, period: quarterPeriod }: ComeVaNoteTools, data: ComeVaSnapshot): ChartNote | null {
  const series = data.gdp.series["IT"];
  if (series === undefined) return null;
  const step = quarterlyFall(series);
  const quarter = step === null ? undefined : data.gdp.quarters[step.index];
  const previous = step === null ? undefined : data.gdp.quarters[step.index - 1];
  if (step === null || quarter === undefined || previous === undefined) return null;
  const { one, percentDelta, periodLabel, ofArticle } = words;
  const fall = Math.abs(step.change);
  const period = quarterPeriod(quarter);
  const label = periodLabel(period);
  return {
    key: quarter,
    year: period.year,
    text: t`${label}: ${percentDelta(step.change)} in un trimestre`,
    aria: t`Nota sul grafico: dal ${periodLabel(quarterPeriod(previous))} al ${label} il PIL dell’Italia scende ${ofArticle(fall)}${one.format(fall)}%, il calo più forte fra due trimestri della serie (calcolo del portale).`
  };
}

// Il calo percentuale più forte fra due trimestri consecutivi di un indice: change è la variazione in
// percento sul trimestre prima, index il trimestre d'arrivo. Un passo che tocca un buco non conta.
// null se la serie non scende mai.
export function quarterlyFall(values: readonly (number | null)[]): SeriesStep | null {
  let best: SeriesStep | null = null;
  for (let index = 1; index < values.length; index += 1) {
    const before = values[index - 1];
    const after = values[index];
    if (before == null || after == null || !(before > 0) || !Number.isFinite(after)) continue;
    const change = ((after - before) / before) * 100;
    if (change < 0 && (best === null || change < best.change)) best = { index, change };
  }
  return best;
}
