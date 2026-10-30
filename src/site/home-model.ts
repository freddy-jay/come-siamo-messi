// La home sul modello A2 (CLAUDE.md, «Il modello A2»): «Come siamo messi?» risposto con il conto dello
// Stato, poi quattro domande che si seguono, ognuna con la cifra della risposta prima. Tutte le frasi,
// le cifre e le larghezze delle barre escono da qui: le scrive nell'HTML scripts/build-leads.ts (la
// pagina si legge senza JavaScript e non si muove quando il JavaScript arriva) e test/leads.test.ts
// controlla che dicano quello che dice lo snapshot. Foglia senza DOM.
//
// Le cifre sono previsioni definitive del rendiconto (spese autorizzate, entrate previste), non
// pagamenti: la frase lo dice con i verbi («ha autorizzato», «prevede»), mai «ha speso».

import { barWidths, gapWidth, widthStyle } from "./answer-bars.ts";
import { hasCode, missionExamples, missionLabels, stateMissions, stateTaxes, taxLabels } from "./budget-items.ts";
import { compactMoney, type MoneyFormatters } from "./leads.ts";
import { seriesBreak } from "./series-break.ts";
import { tidyLabel } from "./text.ts";
import type { StateAccountRow, StateAccountSnapshot, Translate } from "./types.ts";

// Quante missioni hanno una riga sua nella domanda 2: le altre vanno in una frase sola.
export const HOME_MISSIONS = 8;

// Le cinque imposte della domanda 3, per codice del rendiconto: le più grandi, ognuna con un nome
// che si capisce. Le altre imposte e le altre entrate vanno nella didascalia.
export const HOME_TAXES = ["irpef", "iva", "ires", "sostitutive-redditi", "accise-energia"] as const;

export function homeRow(data: StateAccountSnapshot): StateAccountRow | null {
  return data.series.at(-1) ?? null;
}

// Quanto resta da finanziare: le spese autorizzate meno le entrate previste (il saldo netto da
// finanziare del rendiconto, cambiato di segno).
function toFinance(row: StateAccountRow): number {
  return row.actual.finalSpending - row.actual.finalRevenue;
}

// «941,6»: i miliardi senza unità, per le domande che riprendono la cifra («E dove vanno i 941,6
// miliardi?»).
function billions(formatters: MoneyFormatters, value: number): string {
  return formatters.decimal.format(value / 1_000_000_000);
}

export function homeLead(t: Translate, formatters: MoneyFormatters, row: StateAccountRow): string {
  const spending = compactMoney(t, formatters, row.actual.finalSpending);
  const revenue = compactMoney(t, formatters, row.actual.finalRevenue);
  const gap = toFinance(row);
  return gap > 0
    ? t`Nel ${row.year} lo Stato ha autorizzato ${spending} di spese e prevede ${revenue} di entrate: ${compactMoney(t, formatters, gap)} restano da finanziare.`
    : t`Nel ${row.year} lo Stato ha autorizzato ${spending} di spese e prevede ${revenue} di entrate: le entrate coprono le spese.`;
}

export interface HomeBar {
  readonly label: string;
  readonly value: string;
  readonly width: number;
}

export interface HomeGap {
  readonly label: string;
  readonly value: string;
  readonly note: string;
  readonly spending: HomeBar;
  readonly revenue: HomeBar;
  // La larghezza del pezzo che le entrate non coprono, e la sua scritta.
  readonly gapWidth: number;
  readonly gapLabel: string;
}

// Domanda 1, «Le entrate bastano per le spese?»: la cifra da finanziare e le due barre sulla stessa
// scala, con il pezzo che manca contornato.
export function homeGap(t: Translate, formatters: MoneyFormatters, row: StateAccountRow): HomeGap {
  const { finalSpending, finalRevenue } = row.actual;
  const gap = Math.max(0, toFinance(row));
  const [spendingWidth = 0, revenueWidth = 0] = barWidths([finalSpending, finalRevenue]);
  return {
    label: t`Da finanziare nel ${row.year}`,
    value: compactMoney(t, formatters, gap),
    note: t`le spese autorizzate che le entrate previste non coprono`,
    spending: { label: t`Spese autorizzate`, value: compactMoney(t, formatters, finalSpending), width: spendingWidth },
    revenue: { label: t`Entrate previste`, value: compactMoney(t, formatters, finalRevenue), width: revenueWidth },
    gapWidth: gapWidth(finalSpending, finalRevenue),
    gapLabel: t`${compactMoney(t, formatters, gap)} da finanziare`
  };
}

export interface HomeItemRow {
  readonly code: string;
  readonly name: string;
  // Il nome del rendiconto, scritto nella riga aperta («Nel rendiconto: …»).
  readonly official: string;
  readonly example: string;
  readonly value: string;
  readonly width: number;
}

export interface HomeBreakdown {
  readonly question: string;
  readonly label: string;
  readonly value: string;
  readonly note: string;
  readonly rows: readonly HomeItemRow[];
  readonly rest: string;
}

// Domanda 2, «E dove vanno i 941,6 miliardi?»: le otto missioni più grandi con il nome riscritto, la
// più grande come risposta, le altre in una frase.
export function homeMissions(t: Translate, formatters: MoneyFormatters, row: StateAccountRow): HomeBreakdown | null {
  const missions = stateMissions(row);
  const shown = missions.slice(0, HOME_MISSIONS);
  const top = shown[0];
  if (top === undefined) return null;
  const labels = missionLabels(t);
  const examples = missionExamples(t);
  const widths = barWidths(shown.map(item => item.value));
  const rows = shown.map((item, index) => ({
    code: item.code,
    name: hasCode(labels, item.code) ? labels[item.code] : tidyLabel(item.label),
    official: tidyLabel(item.label),
    example: hasCode(examples, item.code) ? examples[item.code] : "",
    value: compactMoney(t, formatters, item.value),
    width: widths[index] ?? 0
  }));
  const others = missions.slice(HOME_MISSIONS);
  const othersTotal = others.reduce((sum, item) => sum + item.value, 0);
  const rest =
    others.length === 0
      ? ""
      : others.length === 1
        ? t`L’altra missione: ${compactMoney(t, formatters, othersTotal)}.`
        : t`Le altre ${others.length} missioni insieme: ${compactMoney(t, formatters, othersTotal)}.`;
  return {
    question: t`E dove vanno i ${billions(formatters, row.actual.finalSpending)}\u00a0miliardi?`,
    label: t`Il capitolo più grande, ${row.year}`,
    value: compactMoney(t, formatters, top.value),
    note: rows[0]?.name ?? "",
    rows,
    rest
  };
}

// Domanda 3, «E da dove arrivano i 754,6?»: le cinque imposte più grandi per codice, la più grande
// come risposta; nella didascalia le altre imposte e le entrate che non sono imposte.
export function homeTaxes(t: Translate, formatters: MoneyFormatters, row: StateAccountRow): HomeBreakdown | null {
  const labels = taxLabels(t);
  const taxes = stateTaxes(row);
  const shown = HOME_TAXES.flatMap(code => taxes.filter(item => item.code === code)).sort((a, b) => b.value - a.value);
  const top = shown[0];
  if (top === undefined) return null;
  const widths = barWidths(shown.map(item => item.value));
  const rows = shown.map((item, index) => ({
    code: item.code,
    name: hasCode(labels, item.code) ? labels[item.code] : tidyLabel(item.label),
    official: tidyLabel(item.label),
    example: "",
    value: compactMoney(t, formatters, item.value),
    width: widths[index] ?? 0
  }));
  const otherTaxes = row.actual.taxRevenue - shown.reduce((sum, item) => sum + item.value, 0);
  const otherRevenue = row.actual.finalRevenue - row.actual.taxRevenue;
  return {
    question: t`E da dove arrivano i ${billions(formatters, row.actual.finalRevenue)}\u00a0miliardi?`,
    label: t`L’entrata più grande, ${row.year}`,
    value: compactMoney(t, formatters, top.value),
    note: rows[0]?.name ?? "",
    rows,
    rest: t`Le altre imposte insieme: ${compactMoney(t, formatters, otherTaxes)}. Le altre entrate (multe, dividendi, rimborsi): ${compactMoney(t, formatters, otherRevenue)}.`
  };
}

export interface HomeHistory {
  readonly label: string;
  readonly answer: string;
}

// Domanda 4, «È sempre stato così?», la scheda scura: la frase legge da seriesBreak gli anni e le cifre
// (il passo più grande, il minimo e il massimo prima, il minimo dopo), senza cause. «No.» apre la
// frase solo se dopo il passo la serie non è mai tornata dentro il campo di prima.
export function homeHistory(t: Translate, formatters: MoneyFormatters, data: StateAccountSnapshot): HomeHistory | null {
  const points = data.series.map(row => ({ year: row.year, value: toFinance(row) }));
  const step = seriesBreak(points);
  if (step === null) return null;
  const whole = (value: number): string => formatters.integer.format(Math.round(value / 1_000_000_000));
  const before = t`Fino al ${step.beforeLastYear} restavano da finanziare fra ${whole(step.beforeMin)} e ${whole(step.beforeMax)}\u00a0mld\u00a0€ l’anno.`;
  const pivot =
    step.afterMin === null
      ? t`Nel ${step.breakYear} ${billions(formatters, step.breakValue)}.`
      : t`Nel ${step.breakYear} ${billions(formatters, step.breakValue)}, e da allora mai meno di ${whole(step.afterMin)}.`;
  const shifted = step.afterMin !== null && step.afterMin > step.beforeMax;
  return {
    label: t`Da finanziare, dal ${step.firstYear} al ${step.lastYear}`,
    answer: shifted ? `${t`No.`} ${before} ${pivot}` : `${before} ${pivot}`
  };
}

// Tutte le scritte della home, per nome di data-lead: le scrive nell'HTML scripts/build-leads.ts e le
// riscrive il browser all'arrivo dello snapshot (src/site/home-page.ts), con la stessa funzione. Così
// la pagina si legge senza JavaScript e, se l'HTML è indietro rispetto ai dati, a dati arrivati dice
// quello che dice lo snapshot (SITO-03).
export function homeTexts(t: Translate, formatters: MoneyFormatters, data: StateAccountSnapshot): Readonly<Record<string, string>> | null {
  const row = homeRow(data);
  if (row === null) return null;
  const gap = homeGap(t, formatters, row);
  const missions = homeMissions(t, formatters, row);
  const taxes = homeTaxes(t, formatters, row);
  const history = homeHistory(t, formatters, data);
  if (missions === null || taxes === null || history === null) return null;
  const texts: Record<string, string> = {
    "home-lead": homeLead(t, formatters, row),
    "home-year": String(row.year),
    "home-gap-label": gap.label,
    "home-gap-value": gap.value,
    "home-gap-note": gap.note,
    "home-gap-bar-label": gap.gapLabel,
    "home-bar-spending-label": gap.spending.label,
    "home-bar-spending-value": gap.spending.value,
    "home-bar-revenue-label": gap.revenue.label,
    "home-bar-revenue-value": gap.revenue.value,
    "home-history-label": history.label,
    "home-history-answer": history.answer
  };
  for (const [kind, prefix, breakdown] of [
    ["mission", "home-missions", missions],
    ["tax", "home-taxes", taxes]
  ] as const) {
    texts[`${prefix}-question`] = breakdown.question;
    texts[`${prefix}-label`] = breakdown.label;
    texts[`${prefix}-value`] = breakdown.value;
    texts[`${prefix}-note`] = breakdown.note;
    texts[`${prefix}-rest`] = breakdown.rest;
    breakdown.rows.forEach((item, index) => {
      const key = `home-${kind}-${String(index + 1)}`;
      texts[`${key}-name`] = item.name;
      texts[`${key}-value`] = item.value;
      texts[`${key}-official`] = item.official;
      if (kind === "mission") texts[`${key}-example`] = item.example;
    });
  }
  return texts;
}

// Le larghezze di tutte le barre della home, per nome di data-lead-width (vedi homeTexts).
export function homeWidths(t: Translate, formatters: MoneyFormatters, data: StateAccountSnapshot): Readonly<Record<string, string>> | null {
  const row = homeRow(data);
  if (row === null) return null;
  const gap = homeGap(t, formatters, row);
  const widths: Record<string, string> = {
    "home-bar-spending": widthStyle(gap.spending.width),
    "home-bar-revenue": widthStyle(gap.revenue.width),
    "home-bar-gap": widthStyle(gap.gapWidth)
  };
  for (const [kind, breakdown] of [
    ["mission", homeMissions(t, formatters, row)],
    ["tax", homeTaxes(t, formatters, row)]
  ] as const)
    breakdown?.rows.forEach((item, index) => {
      widths[`home-${kind}-${String(index + 1)}`] = widthStyle(item.width);
    });
  return widths;
}
