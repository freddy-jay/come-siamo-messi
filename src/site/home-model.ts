// La home sul modello A2 (CLAUDE.md, «Il modello A2») e, dal 14 dicembre 2026, su «Il dato parla da
// sé»: «Come siamo messi?» risposto con il conto dello Stato, poi cinque domande che si seguono, ognuna
// con un disegno solo: una barra di 100 (le spese che le entrate coprono, e tratteggiato quello che
// resta da finanziare), uno scontrino (dove vanno 100 euro di spese), quattro pile di monete (da dove
// arrivano 100 euro di entrate) e la linea della scheda scura.
// Tutte le frasi, le cifre, le larghezze, le altezze e le classi escono da qui: le scrive nell'HTML
// scripts/build-leads.ts (la pagina si legge senza JavaScript e non si muove quando il JavaScript
// arriva) e test/leads.test.ts controlla che dicano quello che dice lo snapshot. Foglia senza DOM.
//
// Le cifre sono previsioni definitive del rendiconto (spese autorizzate, entrate previste), non
// pagamenti: la frase lo dice con i verbi («ha autorizzato», «prevede»), mai «ha speso».

import { barWidths, widthStyle } from "./answer-bars.ts";
import { budgetFlowClasses, budgetFlowTexts, budgetFlowWidths } from "./budget-flow.ts";
import { pileHeight } from "./coin-piles.ts";
import { hasCode, missionExamples, missionLabels, stateMissions, stateTaxes, taxLabels } from "./budget-items.ts";
import { compactMoney, longBillions, type MoneyFormatters } from "./leads.ts";
import { seriesBreak } from "./series-break.ts";
import { tidyLabel } from "./text.ts";
import type { ChartNote } from "./chart-notes.ts";
import type { StateAccountRow, StateAccountSnapshot, Translate } from "./types.ts";
import { shareBar, shareBarWidths } from "./scale-bars.ts";

// Quante missioni hanno una riga sua nello scontrino della domanda 2 e nella tabella dei dettagli: le
// altre sono una riga sola, che si apre.
export const HOME_MISSIONS = 8;

// Le pile di monete della domanda 3: l'imposta più grande, la seconda, le altre imposte sommate e le
// entrate che non sono imposte.
export const HOME_TAX_PILES = 4;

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
    ? t`Nel ${row.year} lo Stato ha autorizzato ${spending} di spese e prevede ${revenue} di entrate: ${compactMoney(t, formatters, gap)} restano da finanziare con nuovi prestiti.`
    : t`Nel ${row.year} lo Stato ha autorizzato ${spending} di spese e prevede ${revenue} di entrate: le entrate coprono le spese.`;
}

export interface HomeCoverage {
  readonly year: number;
  readonly spending: number;
  readonly revenue: number;
  // Gli euro di entrate previste ogni 100 di spese autorizzate, al più 100: la parte piena della barra.
  readonly share: number;
  // Le spese che le entrate non coprono; sotto zero quando le entrate superano le spese.
  readonly gap: number;
}

// Domanda 1, «Le entrate bastano per le spese?»: quanti euro di entrate previste ci sono ogni 100 di
// spese autorizzate. Null senza spese: una quota su zero non si scrive.
export function homeCoverage(row: StateAccountRow): HomeCoverage | null {
  const { finalSpending, finalRevenue } = row.actual;
  if (!(finalSpending > 0) || !(finalRevenue >= 0)) return null;
  return { year: row.year, spending: finalSpending, revenue: finalRevenue, share: Math.min(100, (finalRevenue / finalSpending) * 100), gap: toFinance(row) };
}

// Il disegno della domanda 1 (dicembre 2026, «insegnare con il disegno»): due barre sulla stessa scala
// da 0 a 100, le spese autorizzate tutte piene e sotto le entrate previste, con il pezzo che manca alle
// entrate per arrivare alle spese tratteggiato e scritto sotto in euro ogni 100. La cifra
// della risposta sta sulla barra delle entrate: la scheda non la ripete sopra il disegno.
function coverageTexts(t: Translate, formatters: MoneyFormatters, coverage: HomeCoverage): Record<string, string> {
  const money = (value: number): string => compactMoney(t, formatters, value);
  const rest = shareBar(coverage.share)?.rest ?? 0;
  return {
    "home-phone-value": money(Math.max(0, coverage.gap)),
    "home-phone-context": t`Da finanziare con nuovi prestiti, nel bilancio dello Stato ${coverage.year}.`,
    "home-gap-value": t`${formatters.decimal.format(coverage.share)}\u00a0€`,
    "home-cover-spending": money(coverage.spending),
    "home-cover-revenue": money(coverage.revenue),
    // Quello che manca a 100, sulle cifre stampate: i miliardi sono già nella frase di apertura.
    "home-cover-rest": rest > 0 ? t`${formatters.decimal.format(rest)}\u00a0€ da prendere in prestito` : "",
    "home-cover-detail":
      coverage.gap > 0
        ? t`Nel ${coverage.year} le spese autorizzate sono ${money(coverage.spending)} e le entrate previste ${money(coverage.revenue)}: restano da finanziare ${money(coverage.gap)}, la differenza. La parte piena della barra sono le entrate divise per le spese, per 100: calcolo del portale.`
        : t`Nel ${coverage.year} le spese autorizzate sono ${money(coverage.spending)} e le entrate previste ${money(coverage.revenue)}: le entrate superano le spese di ${money(-coverage.gap)}, e la barra è tutta piena. Calcolo del portale.`
  };
}

export interface HomeItemRow {
  readonly code: string;
  readonly name: string;
  // Il nome del rendiconto, scritto nella tabella dei dettagli («Nel rendiconto: …»).
  readonly official: string;
  readonly example: string;
  readonly value: string;
  // L'importo pieno: la tabella chiude sul totale ufficiale con questi, non con le cifre scritte.
  readonly amount: number;
}

export interface HomeRemainder {
  readonly name: string;
  readonly value: string;
  readonly amount: number;
}

// Una parte del totale nel disegno: una riga dello scontrino o una pila di monete. La parte su 100 è
// piena (da lì escono lunghezze e altezze); la cifra scritta ha un decimale.
export interface HomePart {
  readonly name: string;
  readonly amount: number;
  readonly share: number;
  readonly figure: number;
  // Più voci sommate in una («Altri 26 capitoli insieme», «Altre imposte»).
  readonly summed: boolean;
}

// Una voce dentro la riga che si apre in fondo allo scontrino.
export interface HomeOther {
  readonly name: string;
  // Gli euro ogni 100 del totale, la stessa misura delle righe, e accanto l'importo.
  readonly figure: string;
  readonly value: string;
}

export interface HomeBreakdown {
  readonly question: string;
  readonly label: string;
  readonly value: string;
  readonly note: string;
  // Le righe della tabella dei dettagli, dalla più grande, e quello che resta fino al totale.
  readonly rows: readonly HomeItemRow[];
  readonly total: number;
  readonly remainders: readonly HomeRemainder[];
  readonly rest: string;
  // Le parti del disegno, in ordine: su 100 euro del totale.
  readonly parts: readonly HomePart[];
  // Le voci sommate nell'ultima riga dello scontrino, con il loro importo.
  readonly others: readonly HomeOther[];
}

// I nomi delle missioni nelle righe dello scontrino, quando quello di missionLabels è lungo per una
// riga con la sua cifra a 390 px. Le altre missioni tengono il loro nome; la tabella dei dettagli ha
// sempre quello di missionLabels e quello del rendiconto.
function missionLineLabels(t: Translate): Readonly<Record<string, string>> {
  return {
    "003": t`Regioni e Comuni, con la sanità`,
    "025": t`Pensioni: soldi dello Stato all’INPS`,
    "026": t`Cassa integrazione e disoccupazione`,
    "029": t`Fisco e rimborsi d’imposta`
  };
}

// Le cifre scritte nel disegno, in decimi di euro ogni 100. Ognuna è la sua parte arrotondata; quella
// che somma le voci più piccole è quello che resta di 100 tolte le altre cifre scritte, così la somma
// che il lettore fa a mente torna a 100. Vale solo se le parti riempiono il totale e se quello che
// resta dista dalla parte piena al più un quarto di euro: altrimenti si scrive la parte arrotondata.
// Lunghezze e altezze restano sulle parti piene.
const REST_TOLERANCE = 0.25;

function printedShares(amounts: readonly number[], total: number, restIndex: number): readonly number[] {
  const shares = amounts.map(amount => (amount / total) * 100);
  const tenths = shares.map(share => Math.round(share * 10));
  const rest = shares[restIndex];
  const covered = amounts.reduce((sum, amount) => sum + amount, 0);
  if (rest === undefined || Math.abs(covered - total) > total / 2000) return tenths.map(value => value / 10);
  const others = tenths.reduce((sum, value, index) => (index === restIndex ? sum : sum + value), 0);
  const left = (1000 - others) / 10;
  return tenths.map((value, index) => (index === restIndex && Math.abs(left - rest) <= REST_TOLERANCE ? left : value / 10));
}

function partsOf(items: readonly { readonly name: string; readonly amount: number; readonly summed: boolean }[], total: number): readonly HomePart[] {
  const figures = printedShares(
    items.map(item => item.amount),
    total,
    items.findIndex(item => item.summed)
  );
  return items.map((item, index) => ({ ...item, share: (item.amount / total) * 100, figure: figures[index] ?? 0 }));
}

// Una voce piccola ogni 100 euro, senza unità come le righe dello scontrino, con un decimale; sotto il
// decimo «meno di 0,1», così una missione minuscola non diventa «0,0», che direbbe zero.
function smallPerHundred(t: Translate, formatters: MoneyFormatters, value: number): string {
  return value >= 0.05 ? formatters.decimal.format(value) : t`meno di ${formatters.decimal.format(0.1)}`;
}

// «16,4 €»: gli euro ogni 100 del totale, con un decimale.
function perHundred(t: Translate, formatters: MoneyFormatters, value: number): string {
  return t`${formatters.decimal.format(value)}\u00a0€`;
}

// Domanda 2, «E dove vanno i 941,6 miliardi?»: uno scontrino di 100 euro di spese autorizzate, una riga
// per ognuna delle otto missioni più grandi e una, in fondo, per tutte le altre sommate, che si apre; la
// più grande è la risposta. Le otto missioni, con il nome del rendiconto e un esempio, sono anche la
// tabella dei dettagli, in miliardi.
export function homeMissions(t: Translate, formatters: MoneyFormatters, row: StateAccountRow): HomeBreakdown | null {
  const missions = stateMissions(row);
  const shown = missions.slice(0, HOME_MISSIONS);
  const top = shown[0];
  if (top === undefined) return null;
  const labels = missionLabels(t);
  const examples = missionExamples(t);
  const total = row.actual.finalSpending;
  const remainder = total - shown.reduce((sum, item) => sum + item.value, 0);
  if (!(total > 0) || remainder < 0) return null;
  const nameOf = (code: string, official: string): string => (hasCode(labels, code) ? labels[code] : tidyLabel(official));
  const rows = shown.map(item => ({
    code: item.code,
    name: nameOf(item.code, item.label),
    official: tidyLabel(item.label),
    example: hasCode(examples, item.code) ? examples[item.code] : "",
    value: compactMoney(t, formatters, item.value),
    amount: item.value
  }));
  const others = missions.slice(HOME_MISSIONS);
  const othersTotal = others.reduce((sum, item) => sum + item.value, 0);
  const rest =
    others.length === 0
      ? ""
      : others.length === 1
        ? t`L’altra missione: ${compactMoney(t, formatters, othersTotal)}.`
        : t`Le altre ${others.length} missioni insieme: ${compactMoney(t, formatters, othersTotal)}.`;
  const short = missionLineLabels(t);
  const parts = partsOf(
    [
      ...shown.map(item => ({ name: short[item.code] ?? nameOf(item.code, item.label), amount: item.value, summed: false })),
      ...(remainder > 0
        ? [{ name: others.length === 1 ? t`L’altro capitolo` : t`Altri ${others.length} capitoli insieme`, amount: remainder, summed: true }]
        : [])
    ],
    total
  );
  const lead = parts[0];
  if (lead === undefined) return null;
  return {
    question: t`E dove vanno i ${billions(formatters, row.actual.finalSpending)}\u00a0miliardi?`,
    label: t`${lead.name}: il capitolo più grande, ${row.year}`,
    value: perHundred(t, formatters, lead.figure),
    note: t`ogni 100 euro di spese autorizzate.`,
    rows,
    total,
    remainders: [
      {
        name: t`Altre missioni, differenza dal totale`,
        value: compactMoney(t, formatters, remainder),
        amount: remainder
      }
    ],
    rest: `${rest} ${t`Il resto è la differenza dal totale autorizzato: calcolo del portale.`}`,
    parts,
    others: others.map(item => ({
      name: short[item.code] ?? nameOf(item.code, item.label),
      figure: smallPerHundred(t, formatters, (item.value / total) * 100),
      value: compactMoney(t, formatters, item.value)
    }))
  };
}

// I nomi delle due imposte sotto le loro pile: corti, perché sul telefono le quattro pile stanno su
// una riga. La risposta e la tabella dei dettagli hanno il nome di taxLabels.
function taxPileLabels(t: Translate): Readonly<Record<string, string>> {
  return {
    irpef: t`IRPEF, sui redditi`,
    iva: t`IVA, su quello che si compra`,
    ires: t`IRES, sugli utili delle società`
  };
}

// Domanda 3, «E da dove arrivano i 754,6?»: 100 euro di entrate previste come quattro pile di monete,
// in ordine fisso: l'imposta più grande (la risposta), la seconda, le altre imposte sommate e le
// entrate che non sono imposte. Le cinque imposte più grandi per codice, con il nome del rendiconto,
// sono la tabella dei dettagli.
export function homeTaxes(t: Translate, formatters: MoneyFormatters, row: StateAccountRow): HomeBreakdown | null {
  const labels = taxLabels(t);
  const taxes = stateTaxes(row);
  const shown = HOME_TAXES.flatMap(code => taxes.filter(item => item.code === code)).sort((a, b) => b.value - a.value);
  const [top, second] = shown;
  if (top === undefined || second === undefined) return null;
  const total = row.actual.finalRevenue;
  const otherTaxes = row.actual.taxRevenue - shown.reduce((sum, item) => sum + item.value, 0);
  const otherRevenue = total - row.actual.taxRevenue;
  if (!(total > 0) || otherTaxes < 0 || otherRevenue < 0) return null;
  const nameOf = (code: string, official: string): string => (hasCode(labels, code) ? labels[code] : tidyLabel(official));
  const rows = shown.map(item => ({
    code: item.code,
    name: nameOf(item.code, item.label),
    official: tidyLabel(item.label),
    example: "",
    value: compactMoney(t, formatters, item.value),
    amount: item.value
  }));
  // Le pile in ordine fisso, non per grandezza: una somma («Altre imposte») non passa davanti a
  // un'imposta con il suo nome.
  const short = taxPileLabels(t);
  const pileName = (code: string, official: string): string => short[code] ?? nameOf(code, official);
  const parts = partsOf(
    [
      { name: pileName(top.code, top.label), amount: top.value, summed: false },
      { name: pileName(second.code, second.label), amount: second.value, summed: false },
      { name: t`Altre imposte: utili, energia…`, amount: row.actual.taxRevenue - top.value - second.value, summed: true },
      { name: t`Multe, dividendi e altro`, amount: otherRevenue, summed: false }
    ].filter(part => part.amount > 0),
    total
  );
  const lead = parts[0];
  if (lead === undefined) return null;
  return {
    question: t`E da dove arrivano i ${billions(formatters, row.actual.finalRevenue)}\u00a0miliardi?`,
    label: t`${nameOf(top.code, top.label)}: l’entrata più grande, ${row.year}`,
    value: perHundred(t, formatters, lead.figure),
    note: t`ogni 100 euro di entrate previste. Sono ${longBillions(t, formatters, top.value)}.`,
    rows,
    total,
    remainders: [
      {
        name: t`Altre imposte, differenza dal totale tributario`,
        value: compactMoney(t, formatters, otherTaxes),
        amount: otherTaxes
      },
      {
        name: t`Altre entrate, escluse le imposte`,
        value: compactMoney(t, formatters, otherRevenue),
        amount: otherRevenue
      }
    ],
    rest: t`Nel disegno le monete sono 100, tutte dello stesso spessore. «Altre imposte» somma tutte le imposte tranne le due con il loro nome: calcolo del portale. Le entrate che non sono imposte sono multe, dividendi, rimborsi e vendite di beni.`,
    parts,
    others: []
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
  // La cifra dell'anno del salto è scritta sulla linea (homeHistoryNote): la frase dice il campo di prima
  // e il minimo dopo, e ripete la cifra solo quando il salto è l'ultimo anno e non c'è un dopo.
  const before = t`Fino al ${step.beforeLastYear} fra ${whole(step.beforeMin)} e ${whole(step.beforeMax)}\u00a0mld\u00a0€ l’anno;`;
  const pivot =
    step.afterMin === null ? t`nel ${step.breakYear} ${billions(formatters, step.breakValue)}.` : t`dal ${step.breakYear} mai meno di ${whole(step.afterMin)}.`;
  const shifted = step.afterMin !== null && step.afterMin > step.beforeMax;
  return {
    label: t`Da prendere in prestito secondo le previsioni: spese meno entrate, dal ${step.firstYear} al ${step.lastYear}`,
    answer: shifted ? `${t`No.`} ${before} ${pivot}` : `${before} ${pivot}`
  };
}

// La nota sul grafico della scheda scura: il passo più grande scritto accanto al suo punto, con la cifra
// dell'anno, così la frase sopra può restare corta e il lettore trova l'anno sulla linea. Come la frase,
// senza cause. Vale per gli euro come pubblicati: la pagina non la passa quando la linea è rivalutata.
export function homeHistoryNote(t: Translate, formatters: MoneyFormatters, data: StateAccountSnapshot): ChartNote | null {
  const step = seriesBreak(data.series.map(row => ({ year: row.year, value: toFinance(row) })));
  if (step === null) return null;
  const value = billions(formatters, step.breakValue);
  return {
    key: String(step.breakYear),
    year: step.breakYear,
    text: t`${step.breakYear}: ${value}\u00a0mld\u00a0€`,
    aria: t`Nota sul grafico: nel ${step.breakYear} restavano da finanziare ${value}\u00a0miliardi di euro, il salto più grande della serie rispetto all’anno prima.`
  };
}

// Tutte le scritte della home, per nome di data-lead: le scrive nell'HTML scripts/build-leads.ts e le
// riscrive il browser all'arrivo dello snapshot (src/site/home-page.ts), con la stessa funzione. Così
// la pagina si legge senza JavaScript e, se l'HTML è indietro rispetto ai dati, a dati arrivati dice
// quello che dice lo snapshot (SITO-03).
export function homeTexts(t: Translate, formatters: MoneyFormatters, data: StateAccountSnapshot): Readonly<Record<string, string>> | null {
  const row = homeRow(data);
  if (row === null) return null;
  const coverage = homeCoverage(row);
  const history = homeHistory(t, formatters, data);
  const missions = homeMissions(t, formatters, row);
  const taxes = homeTaxes(t, formatters, row);
  if (coverage === null || history === null || missions === null || taxes === null) return null;
  const texts: Record<string, string> = {
    "home-lead": homeLead(t, formatters, row),
    "home-year": String(row.year),
    ...coverageTexts(t, formatters, coverage),
    "home-history-label": history.label,
    "home-history-answer": history.answer,
    // La scomposizione facoltativa sotto la domanda 1 (src/site/budget-flow.ts).
    ...budgetFlowTexts(t, formatters, row)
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
    texts[`home-${kind}-total-name`] = kind === "mission" ? t`Totale delle spese autorizzate` : t`Totale delle entrate previste`;
    texts[`home-${kind}-total-value`] = compactMoney(t, formatters, breakdown.total);
    breakdown.remainders.forEach((remainder, index) => {
      const key = `home-${kind}-rest-${String(index + 1)}`;
      texts[`${key}-name`] = remainder.name;
      texts[`${key}-value`] = remainder.value;
    });
    breakdown.rows.forEach((item, index) => {
      const key = `home-${kind}-${String(index + 1)}`;
      texts[`${key}-name`] = item.name;
      texts[`${key}-value`] = item.value;
      texts[`${key}-official`] = item.official;
      if (kind === "mission") texts[`${key}-example`] = item.example;
    });
  }
  // Lo scontrino: le righe delle missioni con la loro cifra senza unità (l'unità è nell'intestazione),
  // la riga che somma le altre, il totale delle cifre scritte e, sotto, il totale in miliardi.
  // Accanto a ogni cifra, sotto, l'importo in miliardi: la stessa riga detta in euro veri.
  const lines = missions.parts.filter(part => !part.summed);
  const summed = missions.parts.find(part => part.summed);
  for (let index = 0; index < HOME_MISSIONS; index += 1) {
    const line = lines[index];
    texts[`home-line-${String(index + 1)}-name`] = line?.name ?? "";
    texts[`home-line-${String(index + 1)}-value`] = line === undefined ? "" : formatters.decimal.format(line.figure);
    texts[`home-line-${String(index + 1)}-amount`] = line === undefined ? "" : compactMoney(t, formatters, line.amount);
  }
  texts["home-line-rest-name"] = summed?.name ?? "";
  texts["home-line-rest-value"] = summed === undefined ? "" : formatters.decimal.format(summed.figure);
  texts["home-line-rest-amount"] = summed === undefined ? "" : compactMoney(t, formatters, summed.amount);
  texts["home-line-rest-more"] = missions.others.length < 2 ? "" : t`Apri gli altri ${missions.others.length} capitoli`;
  texts["home-receipt-head"] = t`Lo Stato, ${row.year} · ogni 100 euro di spese autorizzate`;
  texts["home-receipt-total"] = perHundred(t, formatters, missions.parts.reduce((sum, part) => sum + Math.round(part.figure * 10), 0) / 10);
  texts["home-receipt-foot"] = t`In tutto ${longBillions(t, formatters, missions.total)}`;
  for (let index = 0; index < HOME_TAX_PILES; index += 1) {
    const pile = taxes.parts[index];
    texts[`home-tax-pile-${String(index + 1)}-name`] = pile?.name ?? "";
    texts[`home-tax-pile-${String(index + 1)}-value`] = pile === undefined ? "" : perHundred(t, formatters, pile.figure);
  }
  return texts;
}

// Le larghezze della home, per nome di data-lead-width: le entrate e il tratteggio della domanda 1 e le
// barrette dello scontrino della domanda 2, sulla missione più grande. La riga che somma gli altri
// capitoli non ha barretta: è un totale parziale, non una voce in gara con le altre, e una barretta
// sua sarebbe la più lunga dello scontrino.
export function homeWidths(t: Translate, formatters: MoneyFormatters, data: StateAccountSnapshot): Readonly<Record<string, string>> | null {
  const row = homeRow(data);
  const coverage = row === null ? null : homeCoverage(row);
  const missions = row === null ? null : homeMissions(t, formatters, row);
  if (coverage === null || missions === null) return null;
  const widths: Record<string, string> = { ...shareBarWidths("home-cover", coverage.share), ...(row === null ? {} : budgetFlowWidths(row)) };
  const lines = missions.parts.filter(part => !part.summed);
  const top = Math.max(...lines.map(part => part.share));
  const bar = (part: HomePart | undefined): string => widthStyle(part === undefined ? 0 : (barWidths([part.share], top)[0] ?? 0));
  for (let index = 0; index < HOME_MISSIONS; index += 1) widths[`home-line-${String(index + 1)}`] = bar(lines[index]);
  return widths;
}

// Le altezze delle pile della domanda 3, per nome di data-lead-height: le monete di ciascuna (la sua
// parte piena su 100) per lo spessore di una moneta, uguale per tutte.
export function homeHeights(t: Translate, formatters: MoneyFormatters, data: StateAccountSnapshot): Readonly<Record<string, string>> | null {
  const row = homeRow(data);
  const taxes = row === null ? null : homeTaxes(t, formatters, row);
  if (taxes === null) return null;
  const heights: Record<string, string> = {};
  for (let index = 0; index < HOME_TAX_PILES; index += 1) heights[`home-tax-pile-${String(index + 1)}`] = pileHeight(taxes.parts[index]?.share ?? 0);
  return heights;
}

// Le classi per nome di data-lead-class: le righe dello scontrino e le pile, la prima nel colore della
// risposta, nascoste quelle che non ci sono.
export function homeClasses(t: Translate, formatters: MoneyFormatters, data: StateAccountSnapshot): Readonly<Record<string, string>> | null {
  const row = homeRow(data);
  const missions = row === null ? null : homeMissions(t, formatters, row);
  const taxes = row === null ? null : homeTaxes(t, formatters, row);
  if (missions === null || taxes === null) return null;
  const classes: Record<string, string> = row === null ? {} : { ...budgetFlowClasses(row) };
  const lines = missions.parts.filter(part => !part.summed);
  for (let index = 0; index < HOME_MISSIONS; index += 1) {
    classes[`home-line-${String(index + 1)}`] = lines[index] === undefined ? "receipt-line is-missing-row" : `receipt-line${index === 0 ? " is-answer" : ""}`;
  }
  classes["home-line-rest"] = missions.parts.some(part => part.summed) ? "receipt-line is-rest" : "receipt-line is-missing-row";
  for (let index = 0; index < HOME_TAX_PILES; index += 1) {
    classes[`home-tax-pile-${String(index + 1)}`] =
      taxes.parts[index] === undefined ? "coin-stack is-missing-row" : `coin-stack${index === 0 ? " is-answer" : ""}`;
  }
  return classes;
}
