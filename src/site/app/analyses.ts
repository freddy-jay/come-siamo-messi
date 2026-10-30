// Le scene di analisi: bilancio per voce, tasse, rigidità della spesa, governi, opere
// pubbliche, territori, sanità e famiglie. Le prime cinque stanno nel mazzo "Tocca a te";
// opere, territori e sanità sono approfondimenti raggiungibili solo da collegamento.

import { hasUnavailableDeepDetails } from "../budget-items.ts";
import { type AppContext, playground } from "../context.ts";
import { must } from "../errors.ts";
import type {
  AccountDetailItem,
  ExecutionSnapshot,
  BudgetExecutionCategory,
  ExplorerId,
  Government,
  HouseholdMeasureId,
  HouseholdsSnapshot,
  Municipality,
  PlaygroundController,
  RevenueCollectionCategory,
  SceneSelection,
  SceneView,
  StateAccountRow
} from "../types.ts";
import {
  type RevenueCollectionTotals,
  type SpendingExecutionTotals,
  asShownCompact,
  revenueCollectionTotals,
  spendingExecutionTotals
} from "../budget-totals.ts";
import type { BudgetCategoryLike } from "./budget.ts";
import { budgetCategoryLabel } from "./budget.ts";
import type { SceneUrlValues } from "./chart-state.ts";
import { echartsStage, mountStageTimeLine, stackedBarStage } from "./charts.ts";
import { changePercent, decimalFormatter, escapeHtml, formatCompactMoney, formatPercent, numberFormatter, plainAxis } from "./format.ts";
import { localized, ordinal, t } from "./i18n.ts";
import { valueModeNote } from "./inflation.ts";
import { type PlaygroundScene, controlSelect, executionData, explorerSelection, flowMarkup, metric, mountPlayground, sourceMarkup } from "./playground.ts";

export const explorerQuestions = [
  {
    id: "budget",
    short: t`Previsto o incassato?`,
    title: t`Lo Stato ha speso quanto aveva previsto?`,
    lead: t`Seguiamo i soldi dal piano di inizio anno fino ai pagamenti effettivi.`
  },
  {
    id: "taxes",
    short: t`Quali imposte?`,
    title: t`Quali imposte sostengono le entrate?`,
    lead: t`Il totale viene prima delle imposte che lo compongono. Tocca una voce per vedere quanto porta allo Stato e come sta cambiando.`
  },
  {
    id: "rigidity",
    short: t`Spese rigide`,
    title: t`Quali spese sono meno modificabili nel breve?`,
    lead: t`Dividiamo la spesa tra ciò che è difficile toccare e ciò che si può cambiare, e proviamo uno scenario sulla carta.`
  },
  {
    id: "governments",
    short: t`Confronta periodi`,
    title: t`Come si confrontano due periodi di governo?`,
    lead: t`Confrontiamo i numeri di due periodi di governo, senza dare pagelle.`
  },
  {
    id: "households",
    short: t`Come stanno le famiglie?`,
    title: t`Come stanno famiglie, occupazione e redditi?`,
    lead: t`Reddito, occupazione e rischio di povertà arrivano da Eurostat, non da BDAP: stipendi individuali e patrimoni restano fuori.`
  }
] as const satisfies readonly PlaygroundScene<ExplorerId>[];

// Non fanno parte del mazzo minimo "Tocca a te": si raggiungono solo in link diretto
// (percorsi tematici in home, parametro ?analysis=), non compaiono come schede del mazzo.
export const deepDiveQuestions = [
  {
    id: "works",
    short: t`Opere pubbliche`,
    title: t`Le opere finanziate vengono realizzate e pagate?`,
    lead: t`Dal finanziamento al pagamento: seguiamo ogni opera attraverso il suo codice di progetto (CUP).`
  },
  {
    id: "territories",
    short: t`Il mio Comune`,
    title: t`Il tuo Comune spende più o meno dei suoi pari?`,
    lead: t`Confrontiamo il tuo Comune solo con Comuni di dimensioni simili.`
  },
  {
    id: "health",
    short: t`Costi della sanità`,
    title: t`Come sono composti i costi della sanità?`,
    lead: t`Il totale dei costi della sanità regionale, seguito dalle voci che lo compongono.`
  }
] as const satisfies readonly PlaygroundScene<ExplorerId>[];

// Scarti e totali del percorso si fanno sulle cifre come le stampano le tappe (asShownCompact),
// così la sottrazione o la somma che il lettore fa a mente torna; le percentuali restano sui
// valori pieni. La nota dice proprio questo: prima diceva il contrario di quello che fa il codice.
const ROUNDING_NOTE = t` Scarti e totali sono fatti sulle cifre mostrate, così una sottrazione a mente torna; le percentuali sui valori pieni.`;

// I due menu del percorso "previsto → pagato" sono gli stessi per la spesa e per le
// entrate: cambiano solo le colonne dei dati, quindi il markup dei controlli sta qui una
// volta sola e ogni ramo gli passa le proprie righe.
interface BudgetControlsOptions {
  readonly rows: readonly { readonly year: number }[];
  readonly year: number;
  readonly categories: readonly BudgetCategoryLike[];
  readonly isSpesa: boolean;
  readonly selection: SceneSelection;
}

function budgetControls({ rows, year, categories, isSpesa, selection }: BudgetControlsOptions): string {
  return (
    controlSelect(
      "mode",
      t`Ambito`,
      [
        { value: "spesa", label: t`Spesa` },
        { value: "entrate", label: t`Entrate` }
      ],
      selection["mode"] ?? null
    ) +
    controlSelect(
      "year",
      t`Anno`,
      [...rows].reverse().map(item => item.year),
      year
    ) +
    controlSelect(
      "category",
      isSpesa ? t`Voce` : t`Entrata`,
      [
        { value: "total", label: isSpesa ? t`Tutte le spese finali` : t`Tutte le entrate finali` },
        ...categories.map(item => ({ value: item.code, label: budgetCategoryLabel(item, isSpesa) }))
      ],
      selection["category"] ?? null
    )
  );
}

// Le tessere sotto il percorso vanno lette anche da sole: sul telefono il menu che sceglie
// anno e voce è già fuori schermo quando si arriva ai numeri, quindi l'anno entra
// nell'etichetta e la voce nella nota della prima tessera.
function budgetScopeLabel(categories: readonly BudgetCategoryLike[], selectedCategory: string | number | null | undefined, isSpesa: boolean): string {
  const scopeItem = selectedCategory === "total" ? null : categories.find(item => item.code === selectedCategory);
  if (scopeItem) return budgetCategoryLabel(scopeItem, isSpesa);
  return isSpesa ? t`tutte le spese finali` : t`tutte le entrate finali`;
}

function renderBudgetExplorer(ctx: AppContext): SceneView {
  const analyses = must(executionData(ctx), "execution.json");
  const defaults: SceneSelection = {
    year: must(analyses.budgetExecution.at(-1), "analyses.budgetExecution").year,
    category: "total",
    mode: "spesa"
  };
  // I valori di partenza non entrano nello stato: lì restano solo le scelte del lettore, che sono
  // anche le sole che finiscono nell'URL (writeCardUrl). Con explorerSelection, che li salva,
  // anche una pagina mai toccata avrebbe scritto ?ambito=spesa&anno=…&voce=total.
  const selection: SceneSelection = { ...defaults, ...(ctx.state.explorerSelections.budget ?? {}) };
  return selection["mode"] === "entrate" ? renderRevenueCollectionScene(ctx, analyses, selection) : renderSpendingExecutionScene(ctx, analyses, selection);
}

function renderSpendingExecutionScene(ctx: AppContext, analyses: ExecutionSnapshot, selection: SceneSelection): SceneView {
  const rows = analyses.budgetExecution;
  const row = must(rows.find(item => item.year === Number(selection["year"])) ?? rows.at(-1), "analyses.budgetExecution");
  const categories = row.categories.filter(item => item.definitive > 0);
  const data: SpendingExecutionTotals | BudgetExecutionCategory =
    selection["category"] === "total"
      ? spendingExecutionTotals(row)
      : (categories.find(item => item.code === selection["category"]) ?? spendingExecutionTotals(row));
  const scopeLabel = budgetScopeLabel(categories, selection["category"], true);
  const realization = data.definitive > 0 ? (data.paidCompetence / data.definitive) * 100 : null;
  // La differenza fra le due cifre come le stampa la tappa del percorso, così la sottrazione torna.
  const unspent = asShownCompact(data.definitive) - asShownCompact(data.paidCompetence);
  const changeShare = data.initial > 0 ? (data.variations / data.initial) * 100 : null;
  return {
    title: t`Lo Stato ha speso quanto aveva previsto?`,
    lead: t`Seguiamo i soldi dal piano di inizio anno fino ai pagamenti effettivi.`,
    controls: budgetControls({ rows, year: row.year, categories, isSpesa: true, selection }),
    caption: t`Legge di bilancio e variazioni in corso d’anno, dal rendiconto MEF; la percentuale è un calcolo del portale.`,
    // «Quanto sono cambiate le previsioni durante l’anno?»: quanto il piano votato a inizio anno è cambiato strada facendo
    // (D38, una cifra e un grafico). Previsione definitiva e pagato, che la frase d'apertura e la
    // prima scheda dicono già, stanno nei dettagli: la pagina non li stampa una terza volta.
    stage: flowMarkup(
      [
        { label: t`Previsione iniziale`, value: formatCompactMoney(data.initial), note: t`votata dal Parlamento` },
        {
          label: t`Variazioni`,
          value: formatCompactMoney(data.variations, { signed: true }),
          note: data.variations >= 0 ? t`aggiunte durante l’anno` : t`riduzioni durante l’anno`,
          accent: true
        }
      ],
      { sum: true }
    ),
    readout:
      metric(
        t`Variazioni sulla legge di bilancio · ${row.year}`,
        changeShare !== null && Number.isFinite(changeShare)
          ? `${changeShare > 0 ? "+" : ""}${decimalFormatter.format(changeShare)}%`
          : t`Rapporto non calcolabile`,
        t`variazioni in corso d’anno divise per la previsione iniziale su ${scopeLabel}: calcolo del portale`
      ) +
      metric(
        t`Previsione definitiva · ${row.year}`,
        formatCompactMoney(data.definitive),
        t`previsione iniziale più variazioni: il tetto di spesa di fine anno`
      ) +
      metric(
        t`Quota pagata in conto competenza · ${row.year}`,
        realization !== null && Number.isFinite(realization) ? `${decimalFormatter.format(realization)}%` : t`Rapporto non calcolabile`,
        t`pagato in conto competenza (${formatCompactMoney(data.paidCompetence)}) diviso autorizzazioni definitive: calcolo del portale`
      ) +
      metric(
        t`Autorizzato meno pagato in conto competenza · ${row.year}`,
        formatCompactMoney(unspent, { signed: false }),
        t`autorizzazioni definitive meno pagamenti in conto competenza: calcolo del portale. La differenza non indica da sola risparmi o spese abbandonate.`
      ) +
      metric(
        t`Pagamenti per impegni degli anni precedenti · ${row.year}`,
        formatCompactMoney(data.paidResiduals),
        t`Pagamenti in conto residui: riguardano impegni degli anni precedenti, non necessariamente pagamenti in ritardo.`
      ),
    // Il limite della cifra resta visibile nel piede (D36); la sottrazione che il lettore farebbe da
    // solo, il perimetro e la regola di arrotondamento stanno in «Metodo e limiti».
    boundary: t`Spendere meno del previsto non significa automaticamente risparmiare: può indicare efficienza, rinvio o mancata attuazione.`,
    method: (
      t`Di ${formatCompactMoney(data.definitive)} autorizzati in via definitiva, ${formatCompactMoney(data.paidCompetence)} sono stati pagati in conto competenza. La differenza è ${formatCompactMoney(unspent)}: calcolo del portale. ` +
      (data.definitive > 0 ? t`La differenza è pari al ${decimalFormatter.format((unspent / data.definitive) * 100)}% delle autorizzazioni definitive. ` : "") +
      (selection["category"] === "total"
        ? t` “Tutte le spese finali” lascia fuori il rimborso dei prestiti in scadenza, che trovi come voce a sé: sono le stesse spese finali del resto del sito.`
        : "") +
      ROUNDING_NOTE
    ).trim(),
    source: sourceMarkup(
      ctx,
      "budget-execution",
      t`Fonte: BDAP · Ragioneria Generale dello Stato; quota pagata in conto competenza e differenza rispetto alle autorizzazioni definitive sono calcoli del portale`
    )
  };
}

function renderRevenueCollectionScene(ctx: AppContext, analyses: ExecutionSnapshot, selection: SceneSelection): SceneView {
  const rows = analyses.revenueCollection;
  const row = must(rows.find(item => item.year === Number(selection["year"])) ?? rows.at(-1), "analyses.revenueCollection");
  const categories = row.categories.filter(item => item.definitive > 0 || item.assessed > 0);
  const data: RevenueCollectionTotals | RevenueCollectionCategory =
    selection["category"] === "total"
      ? revenueCollectionTotals(row)
      : (categories.find(item => item.code === selection["category"]) ?? revenueCollectionTotals(row));
  const scopeLabel = budgetScopeLabel(categories, selection["category"], false);
  const collectionShare = data.assessed ? (data.collected / data.assessed) * 100 : null;
  const assessedGap = asShownCompact(data.assessed) - asShownCompact(data.definitive);
  return {
    title: t`Lo Stato ha incassato quanto aveva previsto?`,
    lead: t`Accertato, riscosso, versato: quanto resta sulla carta a ogni passaggio.`,
    controls: budgetControls({ rows, year: row.year, categories, isSpesa: false, selection }),
    stage: flowMarkup([
      { label: t`Previsione definitiva`, value: formatCompactMoney(data.definitive), note: t`quanto il bilancio prevedeva a fine anno` },
      { label: t`Accertato`, value: formatCompactMoney(data.assessed), note: t`il diritto a incassare maturato nell’anno` },
      { label: t`Riscosso`, value: formatCompactMoney(data.collected), note: t`incassato davvero nell’anno` },
      { label: t`Versato`, value: formatCompactMoney(data.paidToTreasury), note: t`arrivato in Tesoreria`, accent: true }
    ]),
    // Stesso ordine e stessa grammatica del ramo Spesa: il rapporto per primo, con un nome
    // e non una formula, così cambiando Ambito il numero confrontabile resta al suo posto.
    readout:
      metric(
        t`Quota riscossa · ${row.year}`,
        collectionShare === null ? t`Rapporto non calcolabile` : `${decimalFormatter.format(collectionShare)}%`,
        t`riscosso diviso accertato su ${scopeLabel}: calcolo del portale`
      ) +
      metric(t`Accertato ma non riscosso · ${row.year}`, formatCompactMoney(data.awaitingCollection), t`maturato nell’anno e non ancora entrato in cassa`) +
      metric(
        t`Riscosso ma non versato · ${row.year}`,
        formatCompactMoney(data.awaitingTransfer),
        t`già incassato, non ancora in Tesoreria (il conto dello Stato in Banca d’Italia)`
      ),
    boundary: t`Le somme da riscuotere non coincidono con l’evasione: contano tempi, residui e regole di contabilizzazione.`,
    method: (
      (collectionShare === null
        ? ""
        : t`Di ${formatCompactMoney(data.assessed)} accertati ne sono stati riscossi ${formatCompactMoney(data.collected)}: ${decimalFormatter.format(100 - collectionShare)}\u00a0euro ogni 100 non sono stati riscossi nell’anno. `) +
      // Il primo passaggio del percorso sale invece di scendere, e succede quasi ogni anno:
      // se non lo diciamo la freccia fa credere che a ogni tappa si perda qualcosa.
      (data.definitive > 0 && assessedGap !== 0
        ? assessedGap > 0
          ? t`L’accertato supera di ${formatCompactMoney(assessedGap)} la previsione definitiva: il diritto a incassare maturato nell’anno non è un tetto di bilancio, quindi il primo passaggio del percorso può salire. `
          : t`L’accertato resta ${formatCompactMoney(-assessedGap)} sotto la previsione definitiva. `
        : "") +
      (selection["category"] === "total"
        ? t` “Tutte le entrate finali” lascia fuori i nuovi prestiti accesi dallo Stato, che trovi come voce a sé: sono le stesse entrate finali del resto del sito.`
        : "") +
      ROUNDING_NOTE
    ).trim(),
    source: sourceMarkup(
      ctx,
      "revenue-collection",
      t`Fonte: BDAP · Ragioneria Generale dello Stato; il riscosso è la somma di versato e rimasto da versare, e la quota riscossa è un calcolo del portale`
    )
  };
}

// Una voce di dettaglio dopo la compensazione: key la identifica nel grafico, inferred
// dice che la riga arriva dalla riconciliazione fatta dallo script di sincronizzazione.
export interface NetItem {
  key: string;
  code: string;
  label: string;
  value: number;
  inferred: boolean;
}

export function netGroupItems(items: readonly AccountDetailItem[]): NetItem[] {
  const EPS = 1;
  const byKey = new Map<string, NetItem>();
  for (const item of items) {
    const key = `${item.code}:${item.label}`;
    const existing = byKey.get(key);
    if (existing) existing.value += item.value;
    else byKey.set(key, { key, code: item.code, label: item.label, inferred: Boolean(item.inferred), value: item.value });
  }
  const entries = [...byKey.values()];
  // A volte il MEF ripubblica la stessa categoria attraverso due file; lo script di
  // sincronizzazione marca la propria riga di riconciliazione con il codice
  // "reconciliation", così qui si compensa senza dover confrontare le etichette.
  const negatives = entries.filter(item => item.value < -EPS).sort((a, b) => a.value - b.value);
  const positiveCandidate = (): NetItem | undefined => entries.filter(item => !item.inferred && item.value > EPS).sort((a, b) => b.value - a.value)[0];
  for (const negative of negatives) {
    const tolerance = Math.max(2, Math.abs(negative.value) * 1e-6);
    const exactMatch = entries.find(item => !item.inferred && Math.abs(item.value + negative.value) <= tolerance);
    if (exactMatch) {
      exactMatch.value = 0;
      negative.value = 0;
      continue;
    }
    let residual = -negative.value;
    while (residual > EPS) {
      const top = positiveCandidate();
      if (!top) break;
      const cut = Math.min(top.value, residual);
      top.value -= cut;
      residual -= cut;
    }
    negative.value = -residual;
  }
  return entries.filter(item => item.value > EPS).map(({ key, code, label, value, inferred }) => ({ key, code, label, value, inferred }));
}

// Una voce del grafico delle imposte: group c'è solo quando la voce arriva dal dettaglio
// profondo, e dice a quale categoria del rendiconto appartiene.
interface TaxItem {
  readonly key: string;
  readonly code: string;
  readonly label: string;
  readonly value: number;
  readonly inferred?: boolean;
  readonly group?: string;
}

function netTaxGroups(taxGroups: Readonly<Record<string, readonly AccountDetailItem[]>>): TaxItem[] {
  const netted: TaxItem[] = [];
  for (const [group, values] of Object.entries(taxGroups)) {
    netted.push(...netGroupItems(values).map(item => ({ ...item, group })));
  }
  return netted;
}

export function taxItems(row: StateAccountRow): TaxItem[] {
  const items = hasUnavailableDeepDetails(row, ["taxRevenue"]) ? [] : netTaxGroups(row.deepDetails.taxRevenue).sort((a, b) => b.value - a.value);
  if (items.length) return items;
  return row.details.taxRevenue.map(item => ({ key: item.code, ...item }));
}

const taxCategoryExplainers = {
  irpef: t`La principale imposta sul reddito delle persone: si paga a scaglioni su stipendi, pensioni e altri redditi individuali.`,
  ires: t`L’imposta sul reddito delle società: colpisce l’utile di imprese e altri enti, non i redditi delle persone fisiche.`,
  "sostitutive-redditi": t`Imposte che sostituiscono l’IRPEF o l’IRES ordinarie per specifici redditi, come cedolari secche o regimi agevolati.`,
  "altre-redditi": t`Altre imposte dirette minori su patrimonio e reddito, raggruppate perché singolarmente di peso ridotto.`,
  "condoni-redditi": t`Gettito da sanatorie e condoni fiscali su imposte dirette: un’entrata straordinaria, non strutturale.`,
  iva: t`L’imposta sul valore aggiunto: si paga sulla maggior parte degli acquisti di beni e servizi, non solo sui redditi.`,
  "registro-bollo": t`Imposte su atti, contratti e documenti: registrazione di compravendite, bolli su conti e documenti ufficiali.`,
  "altre-affari": t`Altre imposte indirette minori sugli scambi economici, raggruppate perché singolarmente di peso ridotto.`,
  "condoni-affari": t`Gettito da sanatorie e condoni fiscali su imposte indirette: un’entrata straordinaria, non strutturale.`,
  "accise-energia": t`Accise su benzina, gasolio e altri prodotti energetici: incluse nel prezzo pagato alla pompa o in bolletta.`,
  "altre-accise": t`Altre accise su produzione e consumi (es. tabacchi, alcolici), raggruppate perché singolarmente di peso ridotto.`,
  monopoli: t`Gettito dai monopoli di Stato, storicamente legato a tabacchi e gestioni riservate.`,
  giochi: t`Prelievo su scommesse, lotterie e apparecchi da intrattenimento.`,
  "5:tasse-e-imposte-da-attivita-di-gioco": t`Prelievo su scommesse, lotterie e apparecchi da intrattenimento.`
} as const;

// I codici arrivano dai dati, quindi sono stringhe qualsiasi: questa guardia dice se una
// di quelle stringhe è davvero una chiave della tabella, senza asserzioni di tipo.
function hasExplainer<K extends string>(table: Readonly<Record<K, string>>, code: string): code is K {
  return Object.hasOwn(table, code);
}

function renderTaxesExplorer(ctx: AppContext): SceneView {
  const series = must(ctx.state.accounts, "state-account.json").series;
  const selection = explorerSelection(ctx, "taxes", { year: must(series.at(-1), "state-account.series").year, focus: null });
  const index = series.findIndex(item => item.year === Number(selection["year"]));
  const row = must(series[index] ?? series.at(-1), "state-account.series");
  const previous = series[index - 1];
  const allItems = taxItems(row);
  const items: readonly TaxItem[] =
    allItems.length > 9
      ? [
          ...allItems.slice(0, 8),
          { key: "other-taxes", code: "other-taxes", label: t`Altre imposte`, value: allItems.slice(8).reduce((sum, item) => sum + item.value, 0) }
        ]
      : allItems;
  const focus = items.find(item => item.key === selection["focus"]) ?? items[0];
  const previousFocus =
    previous && focus?.key !== "other-taxes" ? taxItems(previous).find(item => item.code === focus?.code || item.label === focus?.label) : null;
  const focusGroup = focus?.group;
  const parentCategory = focusGroup ? row.details.taxRevenue.find(item => item.code === focusGroup) : null;
  const explainer = focus && hasExplainer(taxCategoryExplainers, focus.code) ? taxCategoryExplainers[focus.code] : null;
  const categoryPanel =
    focus && (parentCategory || explainer)
      ? `<div class="tax-category-panel">${parentCategory ? `<p class="tax-category-label">${escapeHtml(parentCategory.label)} <span>${escapeHtml(formatCompactMoney(parentCategory.value))}</span></p>` : ""}${explainer ? `<p>${escapeHtml(explainer)}</p>` : ""}</div>`
      : "";
  return {
    controls: controlSelect(
      "year",
      t`Anno`,
      [...series].reverse().map(item => item.year),
      row.year
    ),
    stage: stackedBarStage(items, row.actual.taxRevenue, focus?.key, "focus", t`Totale entrate tributarie`) + categoryPanel,
    readout: focus
      ? metric(t`Voce scelta`, formatCompactMoney(focus.value), focus.label) +
        metric(t`Peso`, `${decimalFormatter.format((focus.value / row.actual.taxRevenue) * 100)}%`, t`delle entrate tributarie`) +
        metric(
          previous === undefined ? t`Confronto precedente non disponibile` : t`Dal ${previous.year}`,
          previousFocus ? formatCompactMoney(focus.value - previousFocus.value, { signed: true }) : "",
          previousFocus ? formatPercent(changePercent(focus.value, previousFocus.value)) : t`non confrontabile`
        )
      : "",
    boundary: t`La composizione del gettito non dice chi sostiene davvero il carico fiscale: per famiglie e imprese servirebbero dati più dettagliati, che qui non ci sono.`,
    source: sourceMarkup(ctx, "revenue-collection", t`Rendiconto generale dello Stato`)
  };
}

// Un blocco della barra della rigidità: value cresce mentre si sommano le voci del
// rendiconto, quindi è l'unico campo scrivibile.
interface SpendingBlock {
  readonly key: string;
  readonly label: string;
  value: number;
}

interface SpendingBlockRule extends SpendingBlock {
  readonly pattern: RegExp;
}

export function spendingBlocks(row: StateAccountRow): SpendingBlock[] {
  const items = [...row.details.currentSpending, ...row.details.capitalSpending];
  const blocks: SpendingBlockRule[] = [
    { key: "operations", label: t`Funzionamento`, pattern: /^funzionamento$/i },
    { key: "transfers", label: t`Trasferimenti`, pattern: /^interventi$/i },
    { key: "interest", label: t`Interessi`, pattern: /oneri del debito/i },
    { key: "investment", label: t`Investimenti`, pattern: /^investimenti$/i }
  ].map(block => ({ ...block, value: 0 }));
  let other = 0;
  for (const item of items) {
    const block = blocks.find(candidate => candidate.pattern.test(item.label));
    if (block) block.value += item.value;
    else other += item.value;
  }
  return [...blocks, { key: "other", label: t`Altre voci`, value: other }];
}

function renderRigidityExplorer(ctx: AppContext): SceneView {
  const series = must(ctx.state.accounts, "state-account.json").series;
  const selection = explorerSelection(ctx, "rigidity", { year: must(series.at(-1), "state-account.series").year, rate: 5, focus: "operations" });
  const row = must(series.find(item => item.year === Number(selection["year"])) ?? series.at(-1), "state-account.series");
  const items = spendingBlocks(row);
  const focus = must(items.find(item => item.key === selection["focus"]) ?? items[0], "blocco di spesa");
  const lessFlexible = items.filter(item => ["operations", "transfers", "interest"].includes(item.key)).reduce((sum, item) => sum + item.value, 0);
  const scenarioBase = row.actual.finalSpending - lessFlexible;
  const scenarioSaving = (scenarioBase * Number(selection["rate"])) / 100;
  const controls =
    controlSelect(
      "year",
      t`Anno`,
      [...series].reverse().map(item => item.year),
      row.year
    ) +
    `<label><span>${t`Scenario: −${escapeHtml(selection["rate"])}%`}</span><input type="range" min="0" max="20" step="1" value="${escapeHtml(selection["rate"])}" data-control="rate"></label>`;
  return {
    controls,
    stage: stackedBarStage(items, row.actual.finalSpending, focus.key, "focus", t`Totale spese finali`),
    readout:
      metric(
        t`Meno flessibili`,
        `${decimalFormatter.format((lessFlexible / row.actual.finalSpending) * 100)}%`,
        t`già impegnati in funzionamento, interessi e trasferimenti, prima di ogni decisione`
      ) +
      metric(t`Blocco scelto`, formatCompactMoney(focus.value), focus.label) +
      metric(
        t`Effetto dello scenario`,
        formatCompactMoney(-scenarioSaving, { signed: true }),
        t`tagliando solo la spesa flessibile (${decimalFormatter.format((scenarioBase / row.actual.finalSpending) * 100)}% del totale)`
      ),
    boundary: t`È una lente contabile, non un elenco di spese buone o cattive. Lo scenario applica la stessa percentuale al blocco restante e non è una proposta di taglio. Quanto costeranno in futuro pensioni e interessi non è stimabile con questi soli dati: servirebbero demografia, occupazione e regole non presenti nel rendiconto.`,
    source: sourceMarkup(ctx, "budget-execution", t`Elaborazione sul Rendiconto generale dello Stato`)
  };
}

// Le tre misure confrontabili fra periodi di governo: sono chiavi di AccountAmounts, e la
// scelta arriva dal menu, quindi si cerca dentro questa lista invece di fidarsi.
const GOVERNMENT_MEASURES = ["finalSpending", "finalRevenue", "interestSpending"] as const;

type GovernmentMeasure = (typeof GOVERNMENT_MEASURES)[number];

function overlapDays(government: Government, year: number): number {
  const start = Math.max(Date.parse(government.start), Date.parse(`${year}-01-01T00:00:00Z`));
  const end = Math.min(government.end ? Date.parse(government.end) : Date.now(), Date.parse(`${year + 1}-01-01T00:00:00Z`));
  return Math.max(0, end - start);
}

function governmentRows(ctx: AppContext, government: Government): readonly StateAccountRow[] {
  const governments = must(ctx.state.analyses, "analyses.json").governments;
  return ctx.state.displaySeries.filter(row => overlapDays(government, row.year) === Math.max(...governments.map(item => overlapDays(item, row.year))));
}

// La scheda di un periodo: first e last restano indefiniti quando il periodo non ha anni
// nella serie o quando la misura scelta non è fra quelle previste, e le tessere lo
// spiegano come dati non disponibili, senza inventare uno zero.
interface GovernmentCard {
  readonly government: Government;
  readonly rows: readonly StateAccountRow[];
  readonly first: number | undefined;
  readonly last: number | undefined;
  readonly cagr: number | null;
}

function governmentCard(ctx: AppContext, government: Government, measure: GovernmentMeasure | undefined): GovernmentCard {
  const rows = governmentRows(ctx, government);
  const firstRow = rows[0];
  const lastRow = rows.at(-1);
  if (firstRow === undefined || lastRow === undefined) return { government, rows, first: undefined, last: undefined, cagr: null };
  const first = measure === undefined ? undefined : firstRow.actual[measure];
  const last = measure === undefined ? undefined : lastRow.actual[measure];
  const cagr = rows.length > 1 && first !== undefined && last !== undefined && first > 0 ? (Math.pow(last / first, 1 / (rows.length - 1)) - 1) * 100 : null;
  return { government, rows, first, last, cagr };
}

function renderGovernmentsExplorer(ctx: AppContext): SceneView {
  const analyses = must(ctx.state.analyses, "analyses.json");
  const available = analyses.governments.filter(item => governmentRows(ctx, item).length);
  const defaults: SceneSelection = {
    first: available.at(-2)?.id ?? must(available[0], "analyses.governments").id,
    second: must(available.at(-1), "analyses.governments").id,
    measure: "finalSpending"
  };
  const selection = explorerSelection(ctx, "governments", defaults);
  const firstGovernment = must(available.find(item => item.id === selection["first"]) ?? available.at(-2), "primo periodo di governo");
  const secondGovernment = must(available.find(item => item.id === selection["second"]) ?? available.at(-1), "secondo periodo di governo");
  const measure = GOVERNMENT_MEASURES.find(item => item === selection["measure"]);
  const first = governmentCard(ctx, firstGovernment, measure);
  const second = governmentCard(ctx, secondGovernment, measure);
  const options = available.map(item => ({ value: item.id, label: item.name }));
  // La differenza esiste solo se esistono i due estremi: con "?? 0" un periodo senza dati
  // diventava uno zero e la tessera stampava una cifra come se fosse pubblicata. Quando ne
  // manca uno la differenza resta nulla e il riquadro spiega la mancanza.
  const finalDifference = first.last === undefined || second.last === undefined ? null : second.last - first.last;
  const card = (item: GovernmentCard): string =>
    `<div class="flow-step${item === second ? " accent" : ""}"><span>${escapeHtml(item.government.name)} · ${item.rows[0]?.year ?? t`Dati non disponibili`}–${item.rows.at(-1)?.year ?? t`Dati non disponibili`}</span><b>${escapeHtml(item.last === undefined ? t`Dati non disponibili` : formatCompactMoney(item.last))}</b><small>${Number.isFinite(item.cagr) ? t`${escapeHtml(formatPercent(item.cagr))} medio annuo` : t`un solo anno fiscale`}</small></div>`;
  return {
    controls:
      controlSelect("first", t`Primo periodo`, options, firstGovernment.id) +
      controlSelect("second", t`Secondo periodo`, options, secondGovernment.id) +
      controlSelect(
        "measure",
        t`Misura`,
        [
          { value: "finalSpending", label: t`Spese finali` },
          { value: "finalRevenue", label: t`Entrate finali` },
          { value: "interestSpending", label: t`Interessi` }
        ],
        selection["measure"] ?? null
      ),
    stage: `<div class="flow-steps" style="--steps:2">${card(first)}${card(second)}</div>`,
    readout:
      metric(firstGovernment.name, Number.isFinite(first.cagr) ? formatPercent(first.cagr) : t`Variazione non disponibile`, t`variazione media annua`) +
      metric(secondGovernment.name, Number.isFinite(second.cagr) ? formatPercent(second.cagr) : t`Variazione non disponibile`, t`variazione media annua`) +
      metric(t`Differenza finale`, finalDifference === null ? null : formatCompactMoney(finalDifference, { signed: true }), valueModeNote(ctx)),
    boundary: t`Ogni anno è assegnato al governo in carica per più giorni. Il primo bilancio può essere ereditato; shock esterni e composizione del Parlamento non sono attribuiti automaticamente al governo.${ctx.state.valueMode === "real" ? t` Valori corretti per l’inflazione: periodi lontani nel tempo restano confrontabili a parità di potere d’acquisto.` : t` Sono euro come pubblicati: per periodi con inflazione molto diversa, prova “Rivalutato a oggi” qui sopra.`}`,
    source: t`Rendiconto generale dello Stato · <a href="${escapeHtml(analyses.source.governments[0])}" target="_blank" rel="noreferrer">cronologia ufficiale dei governi ↗</a>`
  };
}

function renderWorksExplorer(ctx: AppContext): SceneView {
  const regions = must(ctx.state.analyses, "analyses.json").works;
  const selection = explorerSelection(ctx, "works", { region: must(regions[0], "analyses.works").code, project: "total" });
  const region = must(regions.find(item => item.code === selection["region"]) ?? regions[0], "analyses.works");
  const project = selection["project"] === "total" ? null : region.topProjects.find(item => item.key === selection["project"]);
  const data = project ?? region;
  const realizedBase = project ? project.realized + project.remaining : region.realized + region.remaining;
  return {
    controls:
      controlSelect(
        "region",
        t`Territorio`,
        regions.map(item => ({ value: item.code, label: item.label })),
        region.code
      ) +
      controlSelect(
        "project",
        t`Opera`,
        [{ value: "total", label: t`Tutte le opere` }, ...region.topProjects.map(item => ({ value: item.key, label: item.title }))],
        project?.key ?? "total"
      ),
    stage: flowMarkup([
      { label: t`Finanziamenti`, value: formatCompactMoney(data.funding) },
      { label: t`Costo pianificato`, value: formatCompactMoney(data.plannedCost) },
      { label: t`Realizzato`, value: formatCompactMoney(data.realized) },
      { label: t`Pagato`, value: formatCompactMoney(data.paid), accent: true }
    ]),
    // La domanda della scena è se le opere vengono realizzate e pagate: la prima tessera,
    // che diventa la risposta in cima al pannello, porta l'avanzamento (o quante opere sono
    // concluse), non il nome dell'opera né il numero di progetti collegati.
    readout: project
      ? metric(
          t`Avanzamento`,
          realizedBase ? `${decimalFormatter.format((project.realized / realizedBase) * 100)}%` : t`Quota non disponibile`,
          t`quota già realizzata sul totale dell’opera (fatto più da fare)`
        ) +
        metric(t`Opera`, project.title, project.status) +
        metric(t`Fine`, project.actualEnd || project.expectedEnd || t`Data non disponibile`, project.actualEnd ? t`data effettiva` : t`data prevista`)
      : metric(
          t`Conclusi`,
          numberFormatter.format(region.completedCount),
          `${region.projectCount ? decimalFormatter.format((region.completedCount / region.projectCount) * 100) : "0"}%`
        ) +
        metric(t`Progetti collegati`, numberFormatter.format(region.projectCount), t`tramite CUP`) +
        metric(t`Oltre la data prevista`, numberFormatter.format(region.delayedCount), t`senza fine effettiva registrata`),
    boundary: t`Gli aggregati collegano programmazione, avanzamento e pagamenti. Una data superata non basta a dire che il ritardo sia colpa dell’amministrazione.`,
    source: sourceMarkup(ctx, "works-projects", t`Monitoraggio opere pubbliche`)
  };
}

function municipalityKey(item: Municipality): string {
  return `${item.provinceCode}-${item.municipalityCode}`;
}

// La copertura arriva dallo snapshot, ma isAnalysesSnapshot() controlla solo che
// territories.coverage sia un oggetto: i tre campi dentro non li guarda nessuno, quindi qui
// il tipo promette più di quanto la validazione garantisca. Queste due funzioni prendono
// unknown apposta, così il controllo è vero a tempo di esecuzione e non una condizione
// che il compilatore considera già decisa.

// Un conteggio pubblicato davvero, oppure niente: mai un numero di ripiego. Il portale non
// può dedurre quante regioni erano state chieste da quante ne sono rimaste, e stampare
// data.regions.length al posto di requestedRegions direbbe "17/17" dove la fonte dice
// "17/20", cioè dichiarerebbe completa una copertura parziale.
function publishedCount(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

// I codici delle regioni escluse, saltando quello che non è una stringa. Se l'elenco manca
// del tutto restano zero codici e la frase sulle esclusioni non compare: senza questo
// controllo .map() su un valore assente fermerebbe l'intera scena.
function publishedCodes(value: unknown): readonly string[] {
  return Array.isArray(value) ? value.filter((code: unknown): code is string => typeof code === "string") : [];
}

export function territoryMeterMarkup(municipality: Pick<Municipality, "perCapita" | "percentile" | "band">, year: number): string {
  return `<div class="meter-board"><div class="big-story-number"><b>${escapeHtml(formatCompactMoney(municipality.perCapita))}</b><span>${t`pagamenti per abitante nel ${year}`}</span></div><div class="meter-line"><div class="meter-marker" style="left:${municipality.percentile}%"><b>${ordinal(municipality.percentile)}</b></div></div><div class="meter-labels"><span>${t`meno dei pari`}</span><span>${escapeHtml(municipality.band)}</span><span>${t`più dei pari`}</span></div><div class="chart-scale"><p class="chart-axis-title">${t`Posizione fra Comuni della stessa fascia di popolazione (percentile)`}</p><p class="bar-scale" aria-hidden="true"><span>0</span><span>50</span><span>100</span></p></div></div>`;
}

function renderTerritoriesExplorer(ctx: AppContext): SceneView {
  const analyses = must(ctx.state.analyses, "analyses.json");
  const data = analyses.territories;
  const defaultMunicipality = must(
    data.municipalities.find(item => item.name.toUpperCase() === "ROMA CAPITALE") ?? data.municipalities[0],
    "analyses.territories.municipalities"
  );
  const selection = explorerSelection(ctx, "territories", { region: defaultMunicipality.regionCode, municipality: municipalityKey(defaultMunicipality) });
  const municipalities = data.municipalities.filter(item => item.regionCode === selection["region"]).sort((a, b) => a.name.localeCompare(b.name, "it"));
  const municipality = must(municipalities.find(item => municipalityKey(item) === selection["municipality"]) ?? municipalities[0], "comune selezionato");
  const regionOptions = data.regions.map(value => ({
    value,
    label: data.regionLabels[value] ?? analyses.works.find(item => item.code === value)?.label ?? t`Regione ${value}`
  }));
  const unavailable = publishedCodes(data.coverage.unavailableRegionCodes)
    .map(code => data.regionLabels[code] ?? code)
    .join(", ");
  // Ogni cifra della copertura vale per sé: se la fonte ne pubblica una sola, quella si
  // legge e l'altra dice "n.d.", invece di far sparire la frase o di inventare un totale.
  const includedRegions = publishedCount(data.coverage.includedRegions);
  const requestedRegions = publishedCount(data.coverage.requestedRegions);
  return {
    controls:
      controlSelect("region", t`Regione`, regionOptions, selection["region"] ?? null) +
      controlSelect(
        "municipality",
        t`Comune`,
        municipalities.map(item => ({ value: municipalityKey(item), label: item.name })),
        municipalityKey(municipality)
      ),
    stage: territoryMeterMarkup(municipality, data.year),
    // La prima tessera diventa la risposta in cima al pannello, quindi deve essere una
    // cifra: il nome del Comune è già scritto sul menu che lo sceglie.
    readout:
      metric(t`Pagamenti`, formatCompactMoney(municipality.total), t`${numberFormatter.format(municipality.population)} abitanti`) +
      metric(t`Comune`, municipality.name, municipality.provinceShort) +
      metric(t`Posizione`, t`${ordinal(municipality.percentile)} percentile`, municipality.band),
    boundary: t`Il confronto usa Comuni della stessa fascia di popolazione. Più spesa non significa automaticamente servizi migliori; qui osserviamo solo i pagamenti di cassa. Copertura ${includedRegions ?? t`n.d.`}/${requestedRegions ?? t`n.d.`} regioni${unavailable ? t`; escluse per dati di dicembre o popolazione mancanti: ${unavailable}` : ""}.`,
    source: sourceMarkup(ctx, "territories", t`SIOPE · pagamenti dei Comuni`)
  };
}

// Le cinque voci di costo pubblicate per ogni regione: sono chiavi di HealthRegion, quindi
// la barra si costruisce leggendole per nome senza indici aperti.
type HealthCostKey = "personnel" | "services" | "pharmaceuticals" | "depreciation" | "other";

interface HealthCostItem {
  readonly key: HealthCostKey;
  readonly label: string;
  readonly value: number;
}

function renderHealthExplorer(ctx: AppContext): SceneView {
  const data = must(ctx.state.analyses, "analyses.json").health;
  const selection = explorerSelection(ctx, "health", { region: must(data.regions[0], "analyses.health.regions").code, focus: "personnel" });
  const region = must(data.regions.find(item => item.code === selection["region"]) ?? data.regions[0], "analyses.health.regions");
  const definitions: readonly { readonly key: HealthCostKey; readonly label: string }[] = [
    { key: "personnel", label: t`Personale` },
    { key: "services", label: t`Servizi` },
    { key: "pharmaceuticals", label: t`Farmaci` },
    { key: "depreciation", label: t`Ammortamenti` },
    { key: "other", label: t`Altri costi` }
  ];
  const items: readonly HealthCostItem[] = definitions.map(item => ({ ...item, value: region[item.key] }));
  const focus = must(items.find(item => item.key === selection["focus"]) ?? items[0], "voce di costo sanitario");
  const national = must(data.series.at(-1), "analyses.health.series");
  const firstNational = must(data.series[0], "analyses.health.series");
  return {
    controls: controlSelect(
      "region",
      t`Regione`,
      data.regions.map(item => ({ value: item.code, label: item.label })),
      region.code
    ),
    stage: stackedBarStage(items, region.total, focus.key, "focus", t`Totale costi regionali`),
    readout:
      metric(focus.label, formatCompactMoney(focus.value), t`${decimalFormatter.format((focus.value / region.total) * 100)}% dei costi regionali`) +
      metric(t`Totale regionale`, formatCompactMoney(region.total), t`valore contabile, non pro capite`) +
      metric(
        t`Italia ${firstNational.year}–${national.year}`,
        formatCompactMoney(national.total - firstNational.total, { signed: true }),
        formatPercent(changePercent(national.total, firstNational.total))
      ),
    boundary: t`Sono costi contabili del Servizio sanitario: da soli, senza dati su popolazione, bisogni ed esiti clinici, non dicono nulla sull’efficienza o sulla qualità delle cure.`,
    source: sourceMarkup(ctx, "health-regional", t`Conti economici degli enti sanitari`)
  };
}

function formatHouseholdValue(value: number, unit: string): string {
  return unit === "index" ? decimalFormatter.format(value) : `${decimalFormatter.format(value)}%`;
}

function formatHouseholdDelta(value: number, unit: string): string {
  const sign = value > 0 ? "+" : "";
  return t`${sign}${decimalFormatter.format(value)} ${unit === "index" ? t`punti indice` : t`punti`}`;
}

// Un anno della serie di un indicatore Eurostat: flag porta la nota di qualità (rottura di
// serie) quando la fonte la pubblica per quell'anno.
interface HouseholdPoint {
  readonly year: number;
  readonly value: number;
  readonly flag: string | null;
}

function householdPoints(data: HouseholdsSnapshot, measureId: HouseholdMeasureId): HouseholdPoint[] {
  const points: HouseholdPoint[] = [];
  for (const row of data.series) {
    const value = row[measureId];
    if (value == null) continue;
    points.push({ year: row.year, value, flag: row.flags?.[measureId] ?? null });
  }
  return points;
}

function renderHouseholdsExplorer(ctx: AppContext): SceneView {
  const data = must(ctx.state.households, "households.json");
  const selection = explorerSelection(ctx, "households", { measure: "employmentRate", focus: null });
  const measure = must(data.measures.find(item => item.id === selection["measure"]) ?? data.measures[0], "households.measures");
  const points = householdPoints(data, measure.id);
  const latest = must(points.at(-1), "serie dell’indicatore Eurostat");
  const first = must(points[0], "serie dell’indicatore Eurostat");
  const selectedYear = Number(selection["focus"]) || latest.year;
  const selected = points.find(item => item.year === selectedYear) ?? latest;
  const delta = selected.value - first.value;
  const crossesBreak = points.some(item => item.year > first.year && item.year <= selected.year && item.flag);
  const currentYearLag = must(ctx.state.accounts, "state-account.json").coverage.latestActualYear - latest.year;
  const dataset = data.source.datasets.find(item => item.id === measure.id);
  return {
    controls: controlSelect(
      "measure",
      t`Indicatore`,
      data.measures.map(item => ({ value: item.id, label: localized(item.label) })),
      measure.id
    ),
    stage: echartsStage(t`${localized(measure.label)} dal ${first.year} al ${latest.year}`),
    mount: stage => {
      mountStageTimeLine(ctx, stage, points, selected.year, {
        formatValue: value => formatHouseholdValue(value, measure.unit),
        axis: plainAxis(measure.unit === "index" ? t`indice` : t`%`),
        zeroBased: false,
        breakLabel: t`interruzione di serie segnalata da Eurostat`,
        ariaTitle: t`${localized(measure.label)} dal ${first.year} al ${latest.year}`,
        onSelectYear: year => {
          selection["focus"] = String(year);
          renderExplorer(ctx);
        }
      });
    },
    readout:
      metric(
        `${selected.year}`,
        formatHouseholdValue(selected.value, measure.unit),
        selected.flag ? t`interruzione di serie segnalata da Eurostat` : t`dato Eurostat`
      ) +
      metric(
        t`Dal ${first.year} al ${selected.year}`,
        formatHouseholdDelta(delta, measure.unit),
        crossesBreak ? t`attraversa una o più interruzioni di serie segnalate da Eurostat` : t`${first.year} è il primo anno pubblicato per questo indicatore`
      ) +
      metric(
        t`Copertura`,
        `${first.year}–${latest.year}`,
        currentYearLag > 0
          ? t`dato più recente con ${currentYearLag} ${currentYearLag === 1 ? t`anno` : t`anni`} di ritardo rispetto al conto dello Stato`
          : t`aggiornato all’ultimo anno del conto`
      ),
    boundary: t`${localized(measure.description)} Non misura salari individuali né patrimonio delle famiglie: servirebbero rispettivamente dati INPS e l’indagine sui bilanci delle famiglie di Banca d’Italia, fonti diverse da questa e non ancora integrate.`,
    source: dataset
      ? t`Fonte: Eurostat, dati trasmessi dall’Italia tramite ISTAT · <a href="${escapeHtml(dataset.apiUrl)}" target="_blank" rel="noreferrer">apri la serie ↗</a>`
      : t`Fonte: Eurostat, dati trasmessi dall’Italia tramite ISTAT.`
  };
}

// Il pannello delle analisi nasce da una funzione che riceve il contesto: le scene lo
// ricevono a loro volta, invece di leggere uno stato appeso al modulo.
// I valori che «Voce per voce» accetta dall'URL: i due ambiti, gli anni e le voci dell'ambito
// letto (le voci di tutti gli anni: una voce che quell'anno non ha ricade sul totale, come dal
// menu). Un ?anno=1990 scritto a mano non arriva alla scena.
function budgetUrlValues(ctx: AppContext, sceneId: ExplorerId, restored: SceneSelection): SceneUrlValues {
  const analyses = executionData(ctx);
  if (sceneId !== "budget" || analyses === null) return {};
  const rows = restored["mode"] === "entrate" ? analyses.revenueCollection : analyses.budgetExecution;
  return {
    mode: ["spesa", "entrate"],
    year: rows.map(row => String(row.year)),
    category: ["total", ...new Set(rows.flatMap(row => row.categories.map(item => item.code)))]
  };
}

export function createAnalysisPlayground(ctx: AppContext): PlaygroundController {
  // /analisi (non pubblicata) resta la scheda di prima. Fino al 29 ottobre 2026 la scena «budget» era
  // anche «Voce per voce» di /previsto-e-speso, in versione leggera (D38); la pagina ora ha il modello A2.
  return mountPlayground<ExplorerId>(ctx, {
    // La scheda condivisa (D26): «Metodo e limiti», «Condividi» e le scelte nell'URL.
    anatomy: true,
    deck: {
      attr: "explorer-id",
      urlParam: "analysis",
      readSceneId: state => state.explorerId,
      writeSceneId: (state, sceneId) => {
        state.explorerId = sceneId;
      }
    },
    deckScenes: explorerQuestions,
    deepScenes: deepDiveQuestions,
    readSelections: state => state.explorerSelections,
    // La scena del rendiconto: ambito, anno e voce nell'URL, così un link riapre la stessa lettura. Le
    // altre scene del mazzo non ne scrivono.
    sceneUrlKeys: { budget: { mode: "ambito", year: "anno", category: "voce" } },
    sceneUrlValues: (sceneId, restored) => budgetUrlValues(ctx, sceneId, restored),
    renderers: {
      budget: () => renderBudgetExplorer(ctx),
      taxes: () => renderTaxesExplorer(ctx),
      rigidity: () => renderRigidityExplorer(ctx),
      governments: () => renderGovernmentsExplorer(ctx),
      households: () => renderHouseholdsExplorer(ctx),
      works: () => renderWorksExplorer(ctx),
      territories: () => renderTerritoriesExplorer(ctx),
      health: () => renderHealthExplorer(ctx)
    },
    elementsFor: () => ({
      deck: ctx.elements.analysisDeck,
      number: ctx.elements.playgroundNumber,
      title: ctx.elements.playgroundTitle,
      lead: ctx.elements.playgroundLead,
      controls: ctx.elements.playgroundControls,
      stage: ctx.elements.playgroundStage,
      readout: ctx.elements.playgroundReadout,
      boundary: ctx.elements.playgroundBoundary,
      source: ctx.elements.playgroundSource,
      playground: ctx.elements.analysisPlayground,
      details: null,
      method: null
    }),
    // La scena del rendiconto chiede solo il rendiconto; le altre scene anche le famiglie.
    guard: () => (ctx.state.explorerId === "budget" ? executionData(ctx) !== null : ctx.state.analyses !== null && ctx.state.households !== null),
    onControlChange: (sceneId, key, selection) => {
      // Le voci delle spese e delle entrate hanno codici diversi: cambiando ambito la voce torna
      // al totale, invece di restare nell'URL una voce che l'altro ambito non ha.
      if (sceneId === "budget" && key === "mode") delete selection["category"];
      if (sceneId === "territories" && key === "region") delete selection["municipality"];
      if (sceneId === "works" && key === "region") selection["project"] = "total";
      if (sceneId === "households" && key === "measure") delete selection["focus"];
    }
  });
}

export function renderExplorer(ctx: AppContext): void {
  playground(ctx, "analysis").render();
}
