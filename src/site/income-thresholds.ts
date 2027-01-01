// /redditi, domanda 3: quanti contribuenti hanno dichiarato più di una soglia (50.000, 100.000 e
// 200.000 euro). Ogni soglia è il limite superiore di una classe MEF, quindi il conto è una somma di classi
// intere; i conteggi sono cumulati, cioè chi ha dichiarato più di 100.000 euro è anche fra chi ne ha
// dichiarati più di 50.000. Vengono da irpef.json, dove il MEF pubblica il totale di ogni classe: in
// income.json, diviso per età, alcune celle sono nascoste e il conto sarebbe un intervallo. Conteggi del
// MEF; somme e quote sono calcoli del portale. Le scrive nell'HTML scripts/build-leads.ts e le riscrive
// il browser (src/site/income-page.ts). Foglia senza DOM.

import type { CardTable } from "./card-table.ts";
import { scaleBarWidth } from "./scale-bars.ts";
import { numberFormat } from "./text.ts";
import type { IrpefSnapshot, Translate } from "./types.ts";

export const INCOME_THRESHOLDS = [50_000, 100_000, 200_000] as const;
// La soglia della domanda, in primario nel disegno.
const ANSWER_THRESHOLD = 50_000;
// Da qui in su la tabella dei dettagli.
const TABLE_FROM = 35_000;
// La fine della scala scritta sotto le barre: 4 milioni di contribuenti.
const SCALE_LIMIT = 4_000_000;
const MILLION = 1_000_000;

export interface ThresholdCount {
  readonly threshold: number;
  readonly count: number;
  // Su 100 contribuenti del totale ufficiale.
  readonly share: number;
}

// null se una soglia non è il limite di una classe (la classe andrebbe divisa, e la fonte non lo permette)
// o se le classi non fanno il totale ufficiale.
export function thresholdCounts(data: IrpefSnapshot): readonly ThresholdCount[] | null {
  const total = data.total.taxpayers;
  if (total <= 0 || data.classes.reduce((sum, item) => sum + item.taxpayers, 0) !== total) return null;
  const rows: ThresholdCount[] = [];
  for (const threshold of INCOME_THRESHOLDS) {
    if (!data.classes.some(item => item.upper === threshold)) return null;
    const count = data.classes.reduce((sum, item) => (item.lower !== null && item.lower >= threshold ? sum + item.taxpayers : sum), 0);
    rows.push({ threshold, count, share: (count / total) * 100 });
  }
  return rows;
}

export function thresholdTexts(t: Translate, locale: string, data: IrpefSnapshot): Readonly<Record<string, string>> | null {
  const rows = thresholdCounts(data);
  const answer = rows?.find(row => row.threshold === ANSWER_THRESHOLD);
  if (rows === null || answer === undefined) return null;
  const integer = numberFormat(locale, { maximumFractionDigits: 0 });
  const one = numberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const texts: Record<string, string> = {
    "inc-over-label": t`Oltre ${integer.format(answer.threshold)}\u00a0€, nel ${data.taxYear}`,
    "inc-over-value": t`${one.format(answer.count / MILLION)}\u00a0milioni`,
    "inc-over-note": t`di contribuenti: ${one.format(answer.share)} su 100.`
  };
  rows.forEach((row, index) => {
    const n = String(index + 1);
    texts[`inc-over-${n}-name`] = index === 0 ? t`oltre ${integer.format(row.threshold)}\u00a0€` : t`di cui oltre ${integer.format(row.threshold)}\u00a0€`;
    texts[`inc-over-${n}-count`] = integer.format(row.count);
    texts[`inc-over-${n}-share`] = t`${one.format(row.share)} su 100`;
  });
  return texts;
}

export function thresholdWidths(data: IrpefSnapshot): Readonly<Record<string, string>> | null {
  const widths: Record<string, string> = {};
  for (const [index, row] of (thresholdCounts(data) ?? []).entries()) {
    const width = scaleBarWidth(row.count, SCALE_LIMIT);
    if (width === null) return null;
    widths[`inc-over-${String(index + 1)}-fill`] = width;
  }
  return Object.keys(widths).length ? widths : null;
}

// La tabella dei dettagli: ogni limite di classe da 35.000 euro in su, non solo le soglie disegnate.
export function thresholdTable(t: Translate, locale: string, data: IrpefSnapshot): CardTable | null {
  if (thresholdCounts(data) === null) return null;
  const integer = numberFormat(locale, { maximumFractionDigits: 0 });
  const two = numberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const limits = data.classes.flatMap(item => (item.lower !== null && item.lower >= TABLE_FROM ? [item.lower] : []));
  return {
    caption: t`Contribuenti che hanno dichiarato più di ogni soglia, anno d’imposta ${data.taxYear}: somme delle classi MEF e quote sul totale, calcoli del portale.`,
    head: [t`Reddito complessivo`, t`Contribuenti`, t`Quota`],
    rows: limits.map(limit => {
      const count = data.classes.reduce((sum, item) => (item.lower !== null && item.lower >= limit ? sum + item.taxpayers : sum), 0);
      return [t`oltre ${integer.format(limit)}\u00a0€`, integer.format(count), `${two.format((count / data.total.taxpayers) * 100)}%`];
    })
  };
}
