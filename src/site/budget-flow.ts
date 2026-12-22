// «Quali entrate si sommano e come si divide la spesa?», la scomposizione facoltativa sotto la prima
// domanda della home (dicembre 2026, revisione dell'anteprima, punto 3). Da un lato le entrate previste
// (le imposte e le altre entrate) e, a parte e tratteggiato, quello che resta da finanziare; dall'altro
// le spese autorizzate divise in correnti e in conto capitale. Tutto in euro ogni 100 euro di spese
// autorizzate, come la prima domanda.
//
// Due disegni con le stesse cifre e le stesse parole, per una prova con lettori (docs/prove-lettori/):
// A, due barre allineate sulla stessa scala (nell'HTML, scritte da scripts/build-leads.ts), e B, un
// diagramma di flusso con un bilancio unico in mezzo (budget-sankey.ts, caricato e disegnato dal browser
// solo con ?prova=flusso). Il diagramma non dice quale imposta paga quale spesa: tutto passa per il bilancio, in un
// colore neutro. Le larghezze sono sugli importi pieni, le cifre scritte su un decimale e si sommano.
//
// Sono previsioni definitive del rendiconto (entrate previste, spese autorizzate), non incassi né
// pagamenti. Foglia senza DOM: la leggono la pagina, scripts/build-leads.ts e i test.

import { compactMoney, type MoneyFormatters } from "./leads.ts";
import type { StateAccountRow, Translate } from "./types.ts";

export type FlowKey = "tax" | "other" | "finance" | "current" | "capital" | "surplus";

// L'ordine fisso delle parti: prima le due entrate e quello che manca, poi le due spese e l'avanzo.
export const FLOW_SOURCES = ["tax", "other", "finance"] as const;
export const FLOW_USES = ["current", "capital", "surplus"] as const;

export interface FlowPart {
  readonly key: FlowKey;
  // L'importo in euro, pieno: da qui escono lunghezze e spessori.
  readonly amount: number;
  // La parte della cornice, in % e senza arrotondare: la larghezza nella barra e lo spessore nel flusso.
  readonly share: number;
  // Gli euro ogni 100 di spese autorizzate, con un decimale, come si stampano.
  readonly figure: number;
  // Tratteggiata: non è un'entrata né una spesa (da finanziare, avanzo).
  readonly hatched: boolean;
}

export interface BudgetFlow {
  readonly year: number;
  readonly spending: number;
  readonly revenue: number;
  // La cornice dei due lati: le spese autorizzate, o le entrate quando le superano.
  readonly frame: number;
  // La cornice in euro ogni 100 di spese: 100, o più di 100 con un avanzo.
  readonly frameFigure: number;
  readonly sources: readonly FlowPart[];
  readonly uses: readonly FlowPart[];
  // Le spese correnti meno le entrate previste: sopra zero le entrate non bastano neanche per le spese
  // correnti. Calcolo del portale, non è il saldo netto da finanziare né il risparmio pubblico.
  readonly currentGap: number;
  readonly currentGapFigure: number;
  readonly revenueFigure: number;
  readonly currentFigure: number;
}

// Due importi che dovrebbero coincidere (il totale e la somma delle sue parti) possono differire per gli
// arrotondamenti al centesimo della fonte; oltre un milionesimo del totale il rendiconto non torna e la
// scomposizione non si disegna.
function reconciles(a: number, b: number, total: number): boolean {
  return Math.abs(a - b) <= Math.max(1, total * 1e-6);
}

function usable(value: number): boolean {
  return Number.isFinite(value) && value >= 0;
}

// In decimi interi, per non sommare errori di virgola mobile.
function tenths(value: number): number {
  return Math.round(value * 10);
}

// Quanto si allontana al più una cifra calcolata per differenza dalla sua parte piena: oltre, si scrive
// la parte arrotondata, come in home-model.ts.
const REST_TOLERANCE = 0.25;

function restFigure(restTenths: number, exact: number): number {
  return Math.abs(restTenths / 10 - exact) <= REST_TOLERANCE ? restTenths / 10 : tenths(exact) / 10;
}

// Null quando manca un importo, è negativo o le parti non tornano con i totali: la pagina lo dice e non
// disegna niente.
export function budgetFlow(row: StateAccountRow): BudgetFlow | null {
  const { finalSpending, finalRevenue, taxRevenue, nonTaxRevenue, assetSaleRevenue, currentSpending, capitalSpending } = row.actual;
  if (![finalSpending, finalRevenue, taxRevenue, nonTaxRevenue, assetSaleRevenue, currentSpending, capitalSpending].every(usable)) return null;
  if (!(finalSpending > 0)) return null;
  const other = finalRevenue - taxRevenue;
  const capital = finalSpending - currentSpending;
  if (other < 0 || capital < 0) return null;
  if (!reconciles(other, nonTaxRevenue + assetSaleRevenue, finalRevenue) || !reconciles(capital, capitalSpending, finalSpending)) return null;
  const gap = finalSpending - finalRevenue;
  const frame = Math.max(finalSpending, finalRevenue);
  const per = (amount: number): number => (amount / finalSpending) * 100;
  const revenueTenths = tenths(per(finalRevenue));
  const taxTenths = tenths(per(taxRevenue));
  const currentTenths = tenths(per(currentSpending));
  const part = (key: FlowKey, amount: number, figure: number, hatched = false): FlowPart => ({ key, amount, share: (amount / frame) * 100, figure, hatched });
  const sources = [
    part("tax", taxRevenue, taxTenths / 10),
    part("other", other, restFigure(revenueTenths - taxTenths, per(other))),
    part("finance", Math.max(0, gap), gap > 0 ? restFigure(1000 - revenueTenths, per(gap)) : 0, true)
  ];
  const uses = [
    part("current", currentSpending, currentTenths / 10),
    part("capital", capital, restFigure(1000 - currentTenths, per(capital))),
    part("surplus", Math.max(0, -gap), gap < 0 ? restFigure(revenueTenths - 1000, per(-gap)) : 0, true)
  ];
  const currentGap = currentSpending - finalRevenue;
  return {
    year: row.year,
    spending: finalSpending,
    revenue: finalRevenue,
    frame,
    frameFigure: Math.max(100, revenueTenths / 10),
    sources: sources.filter(item => item.amount > 0),
    uses: uses.filter(item => item.amount > 0),
    currentGap,
    currentGapFigure: restFigure(currentTenths - revenueTenths, per(currentGap)),
    revenueFigure: revenueTenths / 10,
    currentFigure: currentTenths / 10
  };
}

export interface FlowLabel {
  readonly name: string;
  // Una seconda riga sotto il nome, solo per le parti che non sono né entrate né spese.
  readonly note: string;
}

// I nomi, gli stessi nei due disegni e nella tabella.
export function flowLabels(t: Translate): Readonly<Record<FlowKey, FlowLabel>> {
  return {
    tax: { name: t`Imposte`, note: "" },
    other: { name: t`Altre entrate`, note: "" },
    finance: { name: t`Da finanziare`, note: t`nuovi prestiti, non entrate` },
    current: { name: t`Spese correnti`, note: "" },
    capital: { name: t`Spese in conto capitale`, note: "" },
    surplus: { name: t`Avanzo`, note: t`entrate oltre le spese` }
  };
}

function hundred(t: Translate, formatters: MoneyFormatters, figure: number): string {
  return t`${formatters.decimal.format(figure)}\u00a0€`;
}

// La frase sotto i due disegni: le entrate previste bastano per le sole spese correnti? Le cifre scritte
// sono quelle stampate (80,1 e 83,8 fanno 3,7), l'importo è sui valori pieni.
function currentGapText(t: Translate, formatters: MoneyFormatters, flow: BudgetFlow): string {
  const revenue = hundred(t, formatters, flow.revenueFigure);
  const current = hundred(t, formatters, flow.currentFigure);
  if (flow.currentGap > 0)
    return t`Le entrate previste, ${revenue}, non bastano neanche per le spese correnti, ${current}: mancano ${hundred(t, formatters, flow.currentGapFigure)} ogni 100 euro di spese autorizzate, ${compactMoney(t, formatters, flow.currentGap)}. Calcolo del portale.`;
  return t`Le entrate previste, ${revenue}, coprono le spese correnti, ${current}, e ne avanzano ${hundred(t, formatters, -flow.currentGapFigure)} per le spese in conto capitale: ${compactMoney(t, formatters, -flow.currentGap)}. Calcolo del portale.`;
}

// Le scritte della scomposizione, per nome di data-lead (prefisso home-flow-). Ogni parte ha il nome, la
// riga sotto, la cifra ogni 100 e l'importo in miliardi: l'interruttore dell'unità mostra l'una o l'altro,
// senza cambiare il disegno. Senza scomposizione le cifre restano vuote e una frase lo dice.
export function budgetFlowTexts(t: Translate, formatters: MoneyFormatters, row: StateAccountRow): Readonly<Record<string, string>> {
  const flow = budgetFlow(row);
  const labels = flowLabels(t);
  const texts: Record<string, string> = {
    "home-flow-question": t`Quali entrate si sommano e come si divide la spesa?`,
    "home-flow-head": t`${row.year}, euro ogni 100 euro di spese autorizzate. Previsioni definitive: somme previste e autorizzate, non incassi né pagamenti.`
  };
  for (const key of [...FLOW_SOURCES, ...FLOW_USES]) {
    const item = flow === null ? undefined : [...flow.sources, ...flow.uses].find(part => part.key === key);
    texts[`home-flow-${key}-name`] = labels[key].name;
    texts[`home-flow-${key}-note`] = labels[key].note;
    texts[`home-flow-${key}-hundred`] = item === undefined ? "" : hundred(t, formatters, item.figure);
    texts[`home-flow-${key}-billions`] = item === undefined ? "" : compactMoney(t, formatters, item.amount);
    // Nella tabella nome e nota stanno in una cella sola, per le parti che hanno una nota.
    if (labels[key].note !== "") texts[`home-flow-${key}-label`] = t`${labels[key].name}: ${labels[key].note}`;
  }
  texts["home-flow-revenue-hundred"] = flow === null ? "" : hundred(t, formatters, flow.revenueFigure);
  texts["home-flow-revenue-billions"] = compactMoney(t, formatters, row.actual.finalRevenue);
  texts["home-flow-spending-hundred"] = t`${formatters.integer.format(100)}\u00a0€`;
  texts["home-flow-spending-billions"] = compactMoney(t, formatters, row.actual.finalSpending);
  // La scala: zero, metà e cornice, in tutte e due le unità.
  const frameFigure = flow?.frameFigure ?? 100;
  const frame = flow?.frame ?? row.actual.finalSpending;
  texts["home-flow-tick-mid-hundred"] = formatters.integer.format(frameFigure / 2);
  texts["home-flow-tick-end-hundred"] = Number.isInteger(frameFigure)
    ? t`${formatters.integer.format(frameFigure)}\u00a0€`
    : hundred(t, formatters, frameFigure);
  texts["home-flow-tick-mid-billions"] = formatters.decimal.format(frame / 2 / 1_000_000_000);
  texts["home-flow-tick-end-billions"] = compactMoney(t, formatters, frame);
  texts["home-flow-axis-hundred"] = t`Euro ogni 100 euro di spese autorizzate`;
  texts["home-flow-axis-billions"] = t`Miliardi di euro`;
  texts["home-flow-current"] =
    flow === null
      ? t`Nel ${row.year} le parti delle entrate e delle spese non tornano con i totali del rendiconto: la scomposizione non si disegna.`
      : currentGapText(t, formatters, flow);
  texts["home-flow-detail"] =
    t`Imposte: entrate tributarie (titolo I). Altre entrate: entrate extratributarie (titolo II) e vendita di beni e riscossione di crediti (titolo III). Spese correnti: stipendi, acquisti, trasferimenti ad altri enti e alle famiglie, interessi sul debito; spese in conto capitale: investimenti e contributi agli investimenti. Le cifre ogni 100 euro sono calcoli del portale: ognuna arrotondata a un decimale, e l’ultima di ciascun lato è 100 meno le altre, così si sommano.`;
  texts["home-flow-distinct"] =
    t`Il confronto con le spese correnti non è il «da finanziare» della domanda 1, che confronta le entrate con tutte le spese, e non è il risparmio pubblico del rendiconto (${compactMoney(t, formatters, row.actual.publicSaving, true)}), che lascia fuori dalle entrate la vendita di beni e la riscossione di crediti.`;
  return texts;
}

// Dove comincia e finisce ogni parte nella sua barra, in % della cornice; un'etichetta che comincerebbe
// oltre la metà si allinea alla fine della sua parte, così resta sotto la parte e dentro la scheda.
interface FlowSpan {
  readonly start: number;
  readonly end: number;
}

function spans(flow: BudgetFlow | null): ReadonlyMap<FlowKey, FlowSpan> {
  const map = new Map<FlowKey, FlowSpan>();
  if (flow === null) return map;
  for (const side of [flow.sources, flow.uses]) {
    let start = 0;
    for (const part of side) {
      map.set(part.key, { start, end: start + part.share });
      start += part.share;
    }
  }
  return map;
}

function atEnd(span: FlowSpan): boolean {
  return span.start > 50;
}

function percent(value: number): string {
  return `${String(Math.round(value * 1000) / 1000)}%`;
}

// Le larghezze nella barra delle entrate e in quella delle spese, sugli importi pieni e sulla stessa
// cornice: a millesimi di punto, perché due parti piccole non si arrotondino una sull'altra.
export function budgetFlowWidths(row: StateAccountRow): Readonly<Record<string, string>> {
  const flow = budgetFlow(row);
  const placed = spans(flow);
  const widths: Record<string, string> = {};
  for (const key of [...FLOW_SOURCES, ...FLOW_USES]) {
    const item = flow === null ? undefined : [...flow.sources, ...flow.uses].find(part => part.key === key);
    widths[`home-flow-${key}`] = percent(item?.share ?? 0);
    const span = placed.get(key);
    widths[`home-flow-${key}-lead`] = percent(span === undefined ? 0 : atEnd(span) ? 100 - span.end : span.start);
  }
  return widths;
}

// Le classi delle parti: nascosta quella che non c'è (l'avanzo quando le spese superano le entrate).
export function budgetFlowClasses(row: StateAccountRow): Readonly<Record<string, string>> {
  const flow = budgetFlow(row);
  const placed = spans(flow);
  const classes: Record<string, string> = {};
  for (const key of [...FLOW_SOURCES, ...FLOW_USES]) {
    const item = flow === null ? undefined : [...flow.sources, ...flow.uses].find(part => part.key === key);
    const base = FLOW_SOURCES.some(source => source === key) ? "flow-part is-source" : "flow-part is-use";
    classes[`home-flow-${key}`] = item === undefined ? `${base} is-missing-row` : `${base}${item.hatched ? " is-hatched" : ""}`;
    const side = base.endsWith("is-source") ? " is-source" : " is-use";
    classes[`home-flow-${key}-row`] = item === undefined ? "flow-table-row is-missing-row" : "flow-table-row";
    const span = placed.get(key);
    const end = span !== undefined && atEnd(span) ? " is-end" : "";
    classes[`home-flow-${key}-key`] = item === undefined ? `flow-key${side} is-missing-row` : `flow-key${side}${item.hatched ? " is-hatched" : ""}${end}`;
  }
  return classes;
}
