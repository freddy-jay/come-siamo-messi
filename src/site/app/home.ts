// La home: il diagramma del conto dello Stato, il libro mastro con le quattro righe, il
// dettaglio di una voce, "Un dato, tanti anni", i motori del cambiamento e le anomalie.

import { netGroupItems } from "./analyses.ts";
import { missionValue, revenueCollectionTotals, spendingExecutionTotals, spendingMacroLabel } from "./budget.ts";
import { type AppContext, playground } from "../context.ts";
import { assertNever, must, mustBe } from "../errors.ts";
import type {
  AccountAmounts,
  AccountDetailId,
  AccountDetailItem,
  AccountDetails,
  DriverMeasure,
  PlaygroundController,
  SceneSelection,
  SceneView,
  StateAccountRow
} from "../types.ts";
import { renderEchartsSparkline, renderEchartsTimeLine, type MiniBar, type TimeLinePoint } from "./charts.ts";
import { mountYearScrubber, trackEvent } from "./controls.ts";
import { echartsLibrary } from "../echarts.ts";
import type { EChartsGraphicText, EChartsInstance, EChartsItemStyle, EChartsLabel } from "../echarts.ts";
import {
  axisNumberFormatter,
  changePercent,
  countLabel,
  decimalFormatter,
  escapeHtml,
  escapeLabel,
  formatBillions,
  formatCompactMoney,
  formatPercent,
  shortLabel,
  tidyLabel
} from "./format.ts";
import { LANG, localHref, localized, t } from "./i18n.ts";
import { inflationRateBetween, valueModeNote } from "./inflation.ts";
import { controlSelect, explorerSelection, flowMarkup, metric, mountPlayground, sourceMarkup } from "./playground.ts";
import { balanceChangeNote, balanceDirectionNote, isBalanceMeasure, shareOf } from "./state.ts";

// I colori dei grafici stanno nel blocco :root di styles.css e li legge theme.js: qui dentro non
// si scrive nessun esadecimale, così pagina e grafico non possono più scivolare l'uno dall'altro.
import { type SankeyRamp, siteTheme } from "../theme.ts";

// Sotto questa soglia il sankey passa a una geometria compatta che sta tutta nello schermo,
// invece di allargarsi oltre il bordo e costringere allo scroll orizzontale.
const compactSankeyQuery = window.matchMedia("(max-width: 760px)");
// Sotto questa larghezza il diagramma di flusso sta dietro "Vedi come diagramma": la lista è
// la lettura principale e il diagramma la seconda. Sopra, i due stanno affiancati.
const ledgerOnlyQuery = window.matchMedia("(max-width: 991px)");

// ---------------------------------------------------------------------------
// Le forme di questa pagina
// ---------------------------------------------------------------------------

// Da che parte del diagramma sta una voce: a sinistra le entrate, a destra le spese.
type SankeySide = "source" | "destination";

// Il minimo che serve per riconoscere una voce del diagramma: è quello che viaggia dentro
// _meta sui nodi e sui flussi, e che il click e il tooltip rileggono.
interface SankeyMeta {
  readonly id: AccountDetailId;
  readonly label: string;
  readonly fullLabel?: string | undefined;
  readonly value: number;
  readonly childCode?: string | null | undefined;
  readonly leafCode?: string | undefined;
}

// Una voce disegnata: la sua tinta, e (quando il drill-down è aperto) il livello a cui sta.
interface SankeyItem extends SankeyMeta {
  readonly color: string;
  readonly expanded?: boolean | undefined;
  readonly depth?: number | undefined;
  readonly side?: SankeySide | undefined;
}

// Le voci che il rendiconto scompone davvero: sono le quattro chiavi di details/deepDetails.
type BreakdownKey = keyof AccountDetails;

// Quello che netGroupItems restituisce: le righe del rendiconto dopo il raccordo del portale.
interface NetGroupItem {
  readonly key: string;
  readonly code: string;
  readonly label: string;
  readonly value: number;
  readonly inferred: boolean;
}

// Una riga dell'elenco "Dentro i ... miliardi": arriva dal rendiconto, dal raccordo del
// portale oppure dal confronto di ripiego, e in tutti i casi ha un nome e una cifra.
interface BreakdownRowBase {
  readonly code?: string | undefined;
  readonly label: string;
  readonly value: number;
  readonly inferred?: boolean | undefined;
  readonly uncovered?: boolean | undefined;
}

// La riga che accorpa le voci minori: è una somma costruita dal portale, quindi porta con
// sé quante righe ha accorpato e chi la disegna la marca come tale.
interface AggregateBreakdownRow extends BreakdownRowBase {
  readonly aggregate: true;
  readonly aggregateCount: number;
}

type BreakdownRow = BreakdownRowBase | AggregateBreakdownRow;

function isAggregateRow(item: BreakdownRow): item is AggregateBreakdownRow {
  return "aggregate" in item;
}

// La voce del diagramma quando si legge dagli importi dell'anno (le sette voci di partenza).
interface AmountDetailConfig {
  readonly label: string;
  readonly getValue: (values: AccountAmounts) => number;
  readonly breakdown?: BreakdownKey | undefined;
  readonly sourceRole: string;
  readonly description: string;
}

// La voce del diagramma quando si è sceso di un livello: il valore si legge riga per riga,
// non dagli importi complessivi dell'anno.
interface RowDetailConfig {
  readonly label: string;
  readonly sourceRole: string;
  readonly description: string;
  readonly getRowValue: (row: StateAccountRow) => number | null;
  readonly getBreakdown: (row: StateAccountRow) => readonly NetGroupItem[];
  readonly getRawBreakdown: (row: StateAccountRow) => readonly AccountDetailItem[];
}

type DetailConfig = AmountDetailConfig | RowDetailConfig;

// Le due grandezze di cui la scheda dei motori racconta il cambiamento.
interface DriverPart {
  readonly key: string;
  readonly label: string;
  readonly value: number;
}

interface DriverConfig {
  readonly label: string;
  readonly parts: (row: StateAccountRow) => readonly DriverPart[];
}

// Quanto una voce è cambiata da un anno all'altro.
interface DriverChange {
  readonly key: string;
  readonly label: string;
  readonly currentValue: number;
  readonly previousValue: number;
  readonly delta: number;
}

// Una delle tre tessere sopra il diagramma. balance segna quella del saldo, che non porta
// percentuale perché la sua base cambia segno.
interface AccountKpi {
  readonly label: string;
  readonly value: number;
  readonly previous: number | null | undefined;
  readonly tone?: string | undefined;
  readonly balance?: boolean | undefined;
}

// Una riga delle anomalie: la variazione più il punteggio con cui il portale la mette in fila.
interface AnomalyRow extends DriverChange {
  readonly officialLabel: string;
  readonly score: number;
  readonly share: number;
  readonly historyCount: number;
  readonly attention: number;
}

// Number.isFinite non restringe il tipo: qui lo fa, con la stessa risposta (null e NaN sono
// entrambi "non disegnabile").
function isFiniteNumber(value: number | null): value is number {
  return value !== null && Number.isFinite(value);
}

// ---------------------------------------------------------------------------
// Le voci del rendiconto, prese per nome
// ---------------------------------------------------------------------------

// Solo quattro delle sette voci del diagramma hanno un ripartito nel rendiconto: il totale,
// l'avanzo e la parte da finanziare sono somme, non categorie, e chiederne il dettaglio non
// dava niente. Qui la risposta è null invece di un accesso che non trova la chiave.
function breakdownKey(id: AccountDetailId): BreakdownKey | null {
  switch (id) {
    case "taxRevenue":
    case "otherRevenue":
    case "currentSpending":
    case "capitalSpending":
      return id;
    case "financingGap":
    case "total":
    case "surplus":
      return null;
    default:
      return assertNever(id, "breakdownKey");
  }
}

function detailItems(row: StateAccountRow, id: AccountDetailId): readonly AccountDetailItem[] | undefined {
  const key = breakdownKey(id);
  return key === null ? undefined : row.details[key];
}

function deepDetailItems(row: StateAccountRow, id: AccountDetailId, code: string): readonly AccountDetailItem[] | undefined {
  const key = breakdownKey(id);
  return key === null ? undefined : row.deepDetails[key][code];
}

// La scala di gradini di una corsia: le tre voci che non sono corsie (totale, avanzo, parte
// da finanziare) non ne hanno una, e tengono la loro tinta piena.
function sankeyRamp(id: AccountDetailId): SankeyRamp | undefined {
  const key = breakdownKey(id);
  return key === null ? undefined : siteTheme().sankey.ramp[key];
}

function rampColor(ramp: SankeyRamp | undefined, index: number, fallback: string): string {
  return ramp === undefined ? fallback : (ramp[index % ramp.length] ?? fallback);
}

function expandedSankeyItems(ctx: AppContext, items: readonly SankeyItem[], selected: StateAccountRow, side: SankeySide): readonly SankeyItem[] {
  // Quattro gradini per famiglia, tutti sopra 3:1 sul fondo var(--card): la scala lunga
  // arrivava a toni quasi bianchi (1,3:1) proprio sulle voci più piccole, che il pavimento del
  // layout disegna già larghe. Il colore non porta informazione, l'identità della voce sta
  // nell'etichetta accanto al nodo, quindi i toni si riciclano. Le tinte stanno in :root.
  return items.flatMap((item): SankeyItem | readonly SankeyItem[] => {
    const details = detailItems(selected, item.id);
    if (item.id !== ctx.state.accountDetail || !details) return item;
    const ramp = sankeyRamp(item.id);
    return compactBreakdown(netGroupItems(details)).flatMap((detail, index): SankeyItem | readonly SankeyItem[] => {
      const rawChildren = detail.code === undefined ? undefined : deepDetailItems(selected, item.id, detail.code);
      const children = rawChildren ? netGroupItems(rawChildren) : undefined;
      const accountChild = ctx.state.accountChild;
      const drillThisNode =
        accountChild !== null && accountChild.parentId === item.id && accountChild.code === detail.code && children !== undefined && children.length > 0;
      if (drillThisNode)
        return children.map((child, childIndex) => ({
          id: item.id,
          childCode: detail.code,
          leafCode: child.code,
          label: shortLabel(child.label, compactSankeyQuery.matches ? 18 : side === "destination" ? 47 : 31),
          fullLabel: child.label,
          value: child.value,
          color: rampColor(ramp, childIndex, item.color),
          expanded: true,
          depth: 2,
          side
        }));
      return {
        id: item.id,
        childCode: detail.code === "other" ? null : detail.code,
        label: shortLabel(detail.label, compactSankeyQuery.matches ? 18 : 31),
        fullLabel: detail.label,
        value: detail.value,
        color: rampColor(ramp, index, item.color),
        expanded: true,
        depth: 1,
        side
      };
    });
  });
}

// La frase sotto il titolo: prima le cifre autorizzate (subito disponibili), poi, appena
// arrivano i capitoli del rendiconto (analyses.json), anche i soldi mossi davvero.
export function renderHeroIntro(ctx: AppContext): void {
  const { elements, state } = ctx;
  const heroIntro = elements.heroIntro;
  if (!heroIntro) return;
  const latest = must(must(state.accounts, "state-account.json").series.at(-1), "ultimo anno del rendiconto");
  const missing = Math.max(0, -latest.actual.netBalance);
  const authorised =
    missing > 0
      ? t`Nel ${latest.year} il bilancio dello Stato autorizzava ${formatBillions(latest.actual.finalSpending)} di spese a fronte di ${formatBillions(latest.actual.finalRevenue)} di entrate previste: ${formatBillions(missing)} da finanziare.`
      : t`Nel ${latest.year} il bilancio dello Stato prevedeva ${formatBillions(latest.actual.finalRevenue)} di entrate e autorizzava ${formatBillions(latest.actual.finalSpending)} di spese.`;
  const execution = state.analyses?.budgetExecution.find(row => row.year === latest.year);
  const collection = state.analyses?.revenueCollection.find(row => row.year === latest.year);
  let moved = "";
  if (execution && collection) {
    const spent = spendingExecutionTotals(execution);
    const collected = revenueCollectionTotals(collection);
    moved = ` ${t`Alla fine ne sono usciti davvero ${formatBillions(spent.paidCompetence + spent.paidResiduals)} e ne sono entrati ${formatBillions(collected.collected)}.`}`;
  }
  heroIntro.textContent = `${authorised}${moved} ${t`Qui vedi da dove arrivano quei soldi e dove finiscono, voce per voce.`}`;
}

// Un gruppo del libro mastro: il titolo, il totale, le righe e la riga di chiusura (la parte
// da finanziare o l'avanzo), che sta in fondo e non è una voce come le altre.
interface LedgerGroup {
  readonly label: string;
  readonly value: number;
  readonly previous: number | undefined;
  readonly items: readonly SankeyItem[];
  readonly tail: readonly SankeyItem[];
}

function renderAccountLedger(
  ctx: AppContext,
  selected: StateAccountRow,
  previous: StateAccountRow | null,
  sourceItems: readonly SankeyItem[],
  destinationItems: readonly SankeyItem[],
  total: number
): void {
  const { state } = ctx;
  const ledgerNode = document.querySelector("[data-account-ledger]");
  if (!ledgerNode) return;
  const ledger = mustBe(ledgerNode, HTMLElement, "[data-account-ledger]");
  const toggle = mustBe(document.querySelector("[data-flow-toggle]"), HTMLElement, "[data-flow-toggle]");
  must(ledger.closest(".sankey-shell"), ".sankey-shell").classList.toggle("show-full-flow", state.accountFlowOpen);
  toggle.textContent = state.accountFlowOpen ? t`Torna all’elenco` : t`Vedi come diagramma`;
  toggle.setAttribute("aria-expanded", String(state.accountFlowOpen));
  toggle.onclick = () => {
    state.accountFlowOpen = !state.accountFlowOpen;
    renderSankey(ctx);
  };
  if (ledgerOnlyQuery.matches && state.accountFlowOpen) return;
  const values = selected.actual;
  const gap = Math.max(0, -values.netBalance);
  // "Da finanziare" chiude la colonna delle entrate: senza quella riga le due colonne
  // non quadrano a vista e la barra più lunga delle entrate sembrava fermarsi all'80%
  // per un errore. Resta rossa, come nel diagramma di flusso, e non è un'entrata.
  const groups: readonly LedgerGroup[] = [
    {
      label: t`Entrate previste`,
      value: values.finalRevenue,
      previous: previous?.actual.finalRevenue,
      items: sourceItems.filter(item => item.id !== "financingGap"),
      tail: sourceItems.filter(item => item.id === "financingGap")
    },
    {
      label: t`Spese autorizzate`,
      value: values.finalSpending,
      previous: previous?.actual.finalSpending,
      items: destinationItems.filter(item => item.id !== "surplus"),
      tail: destinationItems.filter(item => item.id === "surplus")
    }
  ];
  const items: SankeyItem[] = [];
  const rowMarkup = (item: SankeyItem, tail: boolean): string => {
    const index = items.push(item) - 1;
    const share = shareOf(item.value, total);
    const shareText = share === null ? "" : ` · ${decimalFormatter.format(share)}%`;
    // Una sola tinta per tutte le barre (il verde del sito), rossa solo per la parte
    // non coperta: le tinte chiare del sankey non arrivavano a 3:1 su un segno alto 6 px.
    const open =
      state.accountDetail === item.id &&
      (state.accountChild?.code ?? null) === (item.childCode ?? null) &&
      (state.accountLeaf ?? null) === (item.leafCode ?? null);
    const panelId = `ledger-panel-${index}`;
    // La riga si apre sotto di sé, non in fondo alla lista: il lettore che tocca "Interventi"
    // vede le sottovoci di "Interventi" senza perdere di vista la riga che ha premuto.
    return (
      `<button type="button" data-ledger-row="${index}" data-account-id="${escapeHtml(item.id)}" aria-expanded="${open}" aria-controls="${panelId}">` +
      `<span>${escapeHtml(item.fullLabel ?? item.label)} <b>${escapeHtml(formatBillions(item.value))}${escapeHtml(shareText)}</b></span>` +
      `<span class="account-ledger-bar${tail ? (item.id === "surplus" ? " surplus" : " uncovered") : ""}" aria-hidden="true"><i style="width:${share ?? 0}%"></i></span>` +
      `<span class="account-ledger-action">${tail ? t`Come si calcola` : t`Che cosa c’è dentro`} <i aria-hidden="true">▾</i></span></button>` +
      `<div class="account-ledger-panel" id="${panelId}"${open ? "" : " hidden"}>${open ? ledgerPanelMarkup(ctx, item, selected) : ""}</div>`
    );
  };
  // Su telefono la frase dell'attacco è nascosta e il sankey non c'è: senza questa riga
  // il lettore arriva su "Entrate previste 754,6 mld €" senza sapere che cosa sta guardando.
  const lead = `<p class="account-ledger-lead">${escapeHtml(t`Nel ${selected.year} il bilancio dello Stato autorizzava ${formatBillions(values.finalSpending)} di spese a fronte di ${formatBillions(values.finalRevenue)} di entrate previste. Tocca una voce per vedere che cosa c’è dentro.`)}</p>`;
  ledger.innerHTML =
    lead +
    groups
      .map((group, groupIndex) => {
        const realNote = state.valueMode === "real" ? ` · ${t`al netto dell’inflazione`}` : "";
        const change = previous ? t`${formatPercent(changePercent(group.value, group.previous))} rispetto al ${previous.year}` + realNote : "";
        // Il denominatore delle barre è dichiarato una volta sola, sopra la prima colonna:
        // è il totale del conto, non il totale del gruppo, così le due colonne si confrontano.
        const base =
          groupIndex === 0
            ? `<p class="account-ledger-base">${escapeHtml(t`Ogni barra è in proporzione al totale del conto, ${formatBillions(total)}: le due colonne si leggono sulla stessa scala.`)}</p>`
            : "";
        return `<section class="account-ledger-group"><h3>${escapeHtml(group.label)} <strong>${escapeHtml(formatBillions(group.value))}</strong></h3><p class="account-ledger-change">${escapeHtml(change)}</p>${base}${group.items.map(item => rowMarkup(item, false)).join("")}${group.tail.map(item => rowMarkup(item, true)).join("")}</section>`;
      })
      .join("") +
    `<div class="account-ledger-balance"><p>${escapeHtml(gap ? t`“Da finanziare” è la differenza tra spese autorizzate ed entrate previste: non è un’entrata e non è automaticamente nuovo debito.` : t`Le entrate previste superano le spese autorizzate: la differenza è l’avanzo.`)}</p></div>`;
  // Lo sparkline della riga aperta: ECharts vive dentro un nodo che questa funzione riscrive
  // a ogni render, quindi l'istanza vecchia va chiusa prima, come fa mountPlayground.
  const spark = ledger.querySelector("[data-ledger-spark]");
  if (spark instanceof HTMLElement) {
    const sparkId = spark.dataset["ledgerSpark"] ?? null;
    if (isAccountDetailId(sparkId)) {
      const config = accountDetailConfig(sparkId);
      const bars: readonly MiniBar[] = sparklinePoints(ctx, config).map(point => ({ label: String(point.year), value: point.value }));
      // Senza asse: la riga è alta 48px e gli anni li scrive la riga sotto, in HTML.
      renderEchartsSparkline(spark, bars, { ariaTitle: t`Andamento degli ultimi anni di ${config.label}`, formatValue: formatBillions });
    }
  }
  ledger.onclick = event => {
    const row = mustBe(event.target, Element, "bersaglio del click sul libro mastro").closest("[data-ledger-row]");
    if (!row) return;
    const item = must(items[Number(mustBe(row, HTMLElement, "[data-ledger-row]").dataset["ledgerRow"])], "riga del libro mastro");
    // Un secondo tocco sulla riga già aperta la chiude: senza, l'unica uscita sarebbe aprirne
    // un'altra, e una lista dove niente si richiude non si legge più.
    if (state.accountDetail === item.id && !state.accountChild) {
      closeAccountDetail(ctx);
      return;
    }
    trackEvent("voce_aperta");
    openAccountDetail(ctx, item.id, item.childCode ?? null, item.leafCode ?? null);
    // Il fuoco resta sulla riga premuta: il pannello si apre sotto di lei.
    const reopened = ledger.querySelector(`[data-account-id="${item.id}"]`);
    if (reopened instanceof HTMLElement) reopened.focus({ preventScroll: true });
  };
}

// Gli ultimi sette anni di una voce del conto: sette barre si leggono a 390px, ventitré no.
// Chi vuole tutta la serie ha il grafico grande di "Un dato, tanti anni" più sotto.
const LEDGER_SPARK_YEARS = 7;

function sparklinePoints(ctx: AppContext, config: DetailConfig): readonly TimeLinePoint[] {
  return ctx.state.displaySeries.slice(-LEDGER_SPARK_YEARS).map(row => ({ year: row.year, value: accountSeriesValue(config, row) }));
}

// Il pannello che si apre sotto una riga: le sottovoci più grandi, lo sparkline degli ultimi
// anni e la variazione scritta. È un riassunto, non il pannello completo: quello resta
// #sankey-detail, che su desktop sta accanto al diagramma.
function ledgerPanelMarkup(ctx: AppContext, item: SankeyItem, selected: StateAccountRow): string {
  const config = resolvedAccountDetail(ctx, item.id);
  const rows =
    "getBreakdown" in config
      ? config.getBreakdown(selected)
      : (detailItems(selected, item.id) ?? []).length
        ? netGroupItems(must(detailItems(selected, item.id), "sottovoci della corsia"))
        : [];
  const children = [...rows].sort((a, b) => b.value - a.value);
  const shown = children.slice(0, 3);
  const rest = children.slice(3).reduce((sum, entry) => sum + entry.value, 0);
  const lines = [
    ...shown.map(entry => `<li><span>${escapeLabel(entry.label)}</span><b>${escapeHtml(formatBillions(entry.value))}</b></li>`),
    rest > 0 ? `<li class="rest"><span>${t`Altre voci`}</span><b>${escapeHtml(formatBillions(rest))}</b></li>` : ""
  ].join("");
  const points = sparklinePoints(ctx, config);
  const first = points.find(point => isFiniteNumber(point.value));
  const last = [...points].reverse().find(point => isFiniteNumber(point.value));
  // La percentuale si scrive solo fra due valori dello stesso segno: su un saldo che passa
  // da avanzo a disavanzo non vorrebbe dire niente (stessa regola di compareSummary).
  const change =
    first && last && first !== last && isFiniteNumber(first.value) && isFiniteNumber(last.value) && first.value > 0 && last.value > 0
      ? t`${formatPercent(changePercent(last.value, first.value))} in ${countLabel(last.year - first.year, t`anno`, t`anni`)}`
      : "";
  return (
    (lines ? `<ul class="account-ledger-children">${lines}</ul>` : "") +
    `<div class="account-ledger-spark" data-ledger-spark="${escapeHtml(item.id)}" role="img"></div>` +
    `<p class="account-ledger-spark-note"><span>${first?.year ?? ""}</span><b>${escapeHtml(change)}</b><span>${last?.year ?? ""}</span></p>`
  );
}

// ---------------------------------------------------------------------------
// Il diagramma di flusso, disegnato da ECharts
// ---------------------------------------------------------------------------

// Le forme di ECharts stanno in src/site/echarts.ts, una volta sola per tutto il sito. Qui
// restano soltanto quelle che portano dati del portale: _meta è il dato vero appeso al nodo
// o al flusso (etichette e tooltip mostrano quello, non il valore usato dal layout).
interface SankeyLabelParams {
  readonly data: { readonly _meta: SankeyMeta };
}

interface SankeyNodeOption {
  readonly name: string;
  readonly itemStyle: EChartsItemStyle;
  readonly label: EChartsLabel;
  readonly _meta: SankeyMeta;
}

interface SankeyLinkOption {
  readonly source: string;
  readonly target: string;
  readonly value: number;
  readonly lineStyle: { readonly color: string; readonly opacity: number };
  readonly _meta: SankeyMeta;
}

// Il dato che torna indietro al click e al tooltip: un nodo o un flusso, e sui testi liberi
// in alto nessuno dei due.
type SankeyDatum = SankeyNodeOption | SankeyLinkOption;

interface SankeyDataParams {
  readonly data?: { readonly _meta?: SankeyMeta | undefined } | undefined;
}

// Il diagramma è governabile anche da tastiera: queste sono le voci in fila e quella su cui
// sta il fuoco. Vive appesa al nodo del DOM, non al modulo: era una proprietà inventata sul
// contenitore (_sankeyNodes, _sankeyFocus) che nessun tipo copriva.
interface SankeyNodeEntry {
  readonly meta: SankeyMeta;
  readonly dataIndex: number;
}

export interface SankeyKeyboardState {
  nodes: readonly SankeyNodeEntry[];
  focus: number;
}

// I chip degli anni del conto dello Stato. Si rimontano a ogni cambio d'anno perché
// mountYearScrubber riscrive solo classe e aria-pressed: il markup resta quello del primo
// disegno, quindi il fuoco non lascia il chip appena premuto.
export function renderAccountYears(ctx: AppContext): void {
  const { elements, state } = ctx;
  const accounts = must(state.accounts, "state-account.json");
  mountYearScrubber(ctx.chartControls, elements.accountYear, {
    years: accounts.series.map(item => item.year),
    selected: state.accountYear,
    label: t`Anno del rendiconto`,
    onSelect: year => {
      selectAccountYear(ctx, year);
    }
  });
}

// L'unico punto in cui l'anno del conto cambia: chip, tastiera e tocco sul grafico passano
// tutti di qui, così i tre non possono divergere.
export function selectAccountYear(ctx: AppContext, year: number): void {
  if (ctx.state.accountYear === year) return;
  ctx.state.accountYear = year;
  const url = new URL(window.location.href);
  url.searchParams.set("anno", String(year));
  window.history.replaceState(null, "", url);
  renderAccountYears(ctx);
  renderSankey(ctx);
  renderHistory(ctx);
}

export function renderSankey(ctx: AppContext): void {
  const { elements, state } = ctx;
  const index = state.displaySeries.findIndex(item => item.year === state.accountYear);
  const selected = state.displaySeries[index];
  const previous = state.displaySeries[index - 1] ?? null;
  if (!selected) return;
  const values = selected.actual;
  const financingGap = Math.max(0, -values.netBalance);
  const surplus = Math.max(0, values.netBalance);
  const total = Math.max(values.finalRevenue, values.finalSpending);
  // Le corsie di partenza. Il diagramma le espande nei figli della corsia aperta; il libro
  // mastro no: lì la riga resta al suo posto e i figli compaiono nel pannello sotto di lei,
  // altrimenti la riga che il lettore ha premuto sparisce sotto il suo stesso dito.
  const sourceLanes: readonly SankeyItem[] = [
    { id: "taxRevenue", label: t`Entrate tributarie`, value: values.taxRevenue, color: siteTheme().sankey.node.taxRevenue },
    { id: "otherRevenue", label: t`Altre entrate`, value: values.nonTaxRevenue + values.assetSaleRevenue, color: siteTheme().sankey.node.otherRevenue },
    ...(financingGap ? [{ id: "financingGap" as const, label: t`Da finanziare`, value: financingGap, color: siteTheme().sankeyGap }] : [])
  ];
  const destinationLanes: readonly SankeyItem[] = [
    { id: "currentSpending", label: t`Spesa corrente`, value: values.currentSpending, color: siteTheme().sankey.node.currentSpending },
    { id: "capitalSpending", label: t`Spesa in conto capitale`, value: values.capitalSpending, color: siteTheme().sankey.node.capitalSpending },
    ...(surplus ? [{ id: "surplus" as const, label: t`Avanzo`, value: surplus, color: siteTheme().sankey.node.surplus }] : [])
  ];
  const sourceItems = expandedSankeyItems(ctx, sourceLanes, selected, "source");
  const destinationItems = expandedSankeyItems(ctx, destinationLanes, selected, "destination");
  const maximumItems = Math.max(sourceItems.length, destinationItems.length);
  const compact = compactSankeyQuery.matches;
  renderAccountLedger(ctx, selected, previous, sourceLanes, destinationLanes, total);
  const container = elements.accountSankey;
  const library = echartsLibrary();
  if (!library || !container) return;
  if (!compact || state.accountFlowOpen) {
    const chart: EChartsInstance<SankeyDatum> =
      library.getInstanceByDom<SankeyDatum>(container) ?? library.init<SankeyDatum>(container, null, { renderer: "svg" });
    // L'altezza cresce con le corsie del drill-down, così le etichette non si accavallano.
    const containerHeight = Math.max(compact ? 400 : 500, maximumItems * (compact ? 40 : 48) + 130);
    container.style.height = `${containerHeight}px`;
    // Una voce piccolissima diventerebbe una striscia di pochi pixel con l'etichetta sopra
    // quella accanto: nel layout ogni voce vale almeno quanto serve a un'altezza leggibile.
    // Etichette e tooltip mostrano sempre il valore vero (_meta.value), non quello del layout.
    const usableHeight = containerHeight - 30 - (compact ? 10 : 16) * Math.max(0, maximumItems - 1);
    const layoutFloor = (total * (compact ? 28 : 34)) / usableHeight;
    const layoutValue = (item: SankeyItem): number => Math.max(item.value, layoutFloor, 1);
    container.setAttribute("aria-label", t`Flusso dalle entrate alle spese dello Stato nel ${selected.year}`);
    chart.resize();
    const nodeLabel = (side: SankeySide): EChartsLabel => ({
      position: side === "source" ? "left" : "right",
      fontSize: compact ? 12 : 12,
      fontWeight: 700,
      color: siteTheme().ink,
      lineHeight: compact ? 13 : 16,
      width: compact ? 88 : 175,
      overflow: "truncate",
      formatter: (params: SankeyLabelParams): string => `${params.data._meta.label}\n{value|${formatBillions(params.data._meta.value)}}`,
      rich: { value: { color: siteTheme().sankey.note, fontSize: compact ? 12 : 12, fontWeight: 600 } }
    });
    const itemStyleFor = (item: SankeyItem): EChartsItemStyle =>
      item.leafCode !== undefined && item.leafCode === state.accountLeaf
        ? { color: item.color, borderColor: siteTheme().selected, borderWidth: 2 }
        : { color: item.color };
    const nodes: readonly SankeyNodeOption[] = [
      ...sourceItems.map((item, position) => ({
        name: `s${position}`,
        itemStyle: itemStyleFor(item),
        label: nodeLabel("source"),
        _meta: item
      })),
      {
        name: "centro",
        itemStyle: { color: siteTheme().surfaceDark },
        label: {
          // Il nodo centrale è largo pochi pixel: la scritta sta in una scatola scura tutta sua,
          // così resta leggibile anche sopra i flussi chiari.
          position: "inside",
          color: siteTheme().onDark,
          fontWeight: 700,
          fontSize: compact ? 12 : 15,
          lineHeight: compact ? 14 : 20,
          backgroundColor: siteTheme().surfaceDark,
          padding: compact ? [6, 8] : [10, 14],
          borderRadius: 12,
          // Il numero al centro è il massimo fra entrate previste e spese autorizzate, cioè
          // tutto quello che attraversa il conto: ripetere qui il nome del grafico lo faceva
          // sembrare un terzo totale, uguale alla tessera "Spese autorizzate" ma con altro nome.
          formatter: () => `${t`Quanto passa\ndal conto`}\n{value|${formatBillions(total)}}`,
          rich: { value: { color: siteTheme().onDarkAccent, fontSize: compact ? 12 : 12, fontWeight: 700 } }
        },
        _meta: { id: "total", label: t`Conto dello Stato`, fullLabel: t`Conto dello Stato`, value: total }
      },
      ...destinationItems.map((item, position) => ({
        name: `d${position}`,
        itemStyle: itemStyleFor(item),
        label: nodeLabel("destination"),
        _meta: item
      }))
    ];
    const links: readonly SankeyLinkOption[] = [
      ...sourceItems.map((item, position) => ({
        source: `s${position}`,
        target: "centro",
        value: layoutValue(item),
        lineStyle: { color: item.color, opacity: 0.58 },
        _meta: item
      })),
      ...destinationItems.map((item, position) => ({
        source: "centro",
        target: `d${position}`,
        value: layoutValue(item),
        lineStyle: { color: item.color, opacity: 0.58 },
        _meta: item
      }))
    ];
    const columnTitle = (text: string, align: "left" | "right" | "center"): EChartsGraphicText => ({
      type: "text",
      top: 2,
      ...(align === "left" ? { left: 4 } : align === "right" ? { right: 4 } : { left: "center" }),
      // Il grigio più chiaro di prima, a 8-10px, dava 3,3:1 sul fondo carta: sono i testi che
      // spiegano la grammatica del disegno, quindi passano al grigio verde dei testi secondari.
      style: { text, fill: siteTheme().muted, fontSize: compact ? 12 : 12, fontWeight: 700 },
      silent: true
    });
    chart.setOption(
      {
        animation: false,
        // "Da dove arrivano / dove vanno" al presente faceva credere a soldi già incassati e
        // già usciti: sono previsioni definitive di competenza. Sul telefono le tre scritte
        // non stanno affiancate, e quella centrale ripete il nodo che le sta sotto.
        graphic: compact
          ? [columnTitle(t`Entrate previste`, "left"), columnTitle(t`Spese autorizzate`, "right")]
          : [columnTitle(t`Entrate previste`, "left"), columnTitle(t`Conto dello Stato`, "center"), columnTitle(t`Spese autorizzate`, "right")],
        tooltip: {
          trigger: "item",
          confine: true,
          backgroundColor: siteTheme().card,
          borderColor: siteTheme().axisLine,
          borderWidth: 1,
          borderRadius: 4,
          padding: [8, 12],
          extraCssText: `box-shadow: ${siteTheme().elevationMedium};`,
          textStyle: { color: siteTheme().ink, fontSize: 12, fontFamily: siteTheme().fontSans },
          formatter: (params: SankeyDataParams): string => {
            const meta = params.data?._meta;
            return meta ? `${escapeLabel(meta.fullLabel ?? meta.label)}: ${formatBillions(meta.value)}` : "";
          }
        },
        series: [
          {
            type: "sankey",
            left: compact ? 98 : 190,
            right: compact ? 104 : 200,
            top: 20,
            bottom: 10,
            nodeWidth: compact ? 12 : 18,
            nodeGap: compact ? 10 : 16,
            nodeAlign: "justify",
            // Zero iterazioni di layout: i nodi restano nell'ordine dei dati
            // (entrate sopra, "da finanziare" in fondo), come nel sankey originale.
            layoutIterations: 0,
            draggable: false,
            cursor: "pointer",
            emphasis: { focus: "adjacency" },
            data: nodes,
            links
          }
        ]
      },
      { notMerge: true }
    );
    // Il diagramma è governabile anche da tastiera: senza questo blocco l'unico modo di
    // aprire una voce era il click del mouse, e tutto il secondo livello della home restava
    // fuori portata per chi naviga con Tab e frecce.
    // Se il nodo è già nel registro del contesto, gli ascoltatori sono già stati messi:
    // il segnale sta lì insieme allo stato che protegge, non come attributo sul nodo.
    const sankeyBound = ctx.sankeyKeyboard.has(container);
    ctx.sankeyKeyboard.set(container, {
      nodes: nodes.map((node, dataIndex) => ({ meta: node._meta, dataIndex })),
      focus: ctx.sankeyKeyboard.get(container)?.focus ?? 0
    });
    const focusSankeyNode = (position: number): void => {
      const keyboard = ctx.sankeyKeyboard.get(container);
      if (!keyboard?.nodes.length) return;
      const focusIndex = Math.min(Math.max(position, 0), keyboard.nodes.length - 1);
      keyboard.focus = focusIndex;
      const entry = must(keyboard.nodes[focusIndex], "voce del diagramma di flusso");
      chart.dispatchAction({ type: "downplay", seriesIndex: 0 });
      chart.dispatchAction({ type: "highlight", seriesIndex: 0, dataIndex: entry.dataIndex });
      container.setAttribute(
        "aria-label",
        t`${tidyLabel(entry.meta.fullLabel ?? entry.meta.label)}: ${formatBillions(entry.meta.value)}. Frecce per scorrere le voci, Invio per aprire il dettaglio.`
      );
    };
    if (!sankeyBound) {
      container.tabIndex = 0;
      chart.on("click", params => {
        const meta = params.data?._meta;
        if (!meta) return;
        openAccountDetail(ctx, meta.id, meta.childCode ?? null, meta.leafCode ?? null);
      });
      container.addEventListener("keydown", event => {
        const keyboard = ctx.sankeyKeyboard.get(container);
        const list = keyboard?.nodes ?? [];
        if (!list.length) return;
        const current = keyboard?.focus ?? 0;
        if (event.key === "ArrowDown" || event.key === "ArrowRight") {
          event.preventDefault();
          focusSankeyNode(current + 1);
          return;
        }
        if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
          event.preventDefault();
          focusSankeyNode(current - 1);
          return;
        }
        if (event.key === "Home") {
          event.preventDefault();
          focusSankeyNode(0);
          return;
        }
        if (event.key === "End") {
          event.preventDefault();
          focusSankeyNode(list.length - 1);
          return;
        }
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          const meta = list[Math.min(current, list.length - 1)]?.meta;
          if (meta) openAccountDetail(ctx, meta.id, meta.childCode ?? null, meta.leafCode ?? null);
        }
      });
      container.addEventListener("focus", () => {
        focusSankeyNode(ctx.sankeyKeyboard.get(container)?.focus ?? 0);
      });
      new ResizeObserver(() => {
        chart.resize();
      }).observe(container);
    }
    if (document.activeElement === container) focusSankeyNode(ctx.sankeyKeyboard.get(container)?.focus ?? 0);
  }
  must(elements.accountEdition, "#account-edition").textContent = t`Rendiconto ${selected.year}`;
  const sankeyBack = must(elements.sankeyBack, "#sankey-back");
  sankeyBack.hidden = !state.accountDetail;
  sankeyBack.textContent = state.accountChild ? t`← Torna alle categorie` : t`× Chiudi dettaglio`;
  const realMode = state.valueMode === "real";
  const revaluedNote = realMode ? ` ${t`Importi rivalutati a euro ${state.inflationBaseYear}.`}` : "";
  must(elements.sankeySummary, "#sankey-summary").textContent =
    `${t`Nel ${selected.year}, ${formatBillions(values.finalRevenue)} di entrate finali e ${formatBillions(financingGap)} da finanziare coprono ${formatBillions(values.finalSpending)} di spese finali.`}${revaluedNote}`;

  const previousValues = previous?.actual;
  const kpis: readonly AccountKpi[] = [
    { label: t`Entrate previste`, value: values.finalRevenue, previous: previousValues?.finalRevenue },
    { label: t`Spese autorizzate`, value: values.finalSpending, previous: previousValues?.finalSpending },
    // Il saldo non porta percentuale: la base cambia segno e la scheda storica più in basso
    // parlerebbe dello stesso anno con il segno opposto. Qui la differenza si scrive in euro.
    {
      label: financingGap ? t`Da finanziare` : t`Avanzo`,
      value: financingGap || surplus,
      previous: previousValues?.netBalance ?? null,
      tone: financingGap ? "negative" : "positive",
      balance: true
    }
  ];
  must(elements.accountKpis, "#account-kpis").innerHTML = kpis
    .map(item => {
      const change = changePercent(item.value, item.previous);
      const realNote = realMode ? ` · ${t`al netto dell’inflazione`}` : "";
      const comparison = !previous
        ? t`Primo anno disponibile`
        : item.balance
          ? `${balanceChangeNote(values.netBalance, previous.actual.netBalance, previous.year)}${realNote}`
          : `${t`${formatPercent(change)} rispetto al ${previous.year}`}${realNote}`;
      return `<div class="account-kpi"><small>${item.label}</small><strong class="${item.tone ?? ""}">${escapeHtml(formatBillions(item.value))}</strong><p>${escapeHtml(comparison)}</p></div>`;
    })
    .join("");
  if (state.accountDetail) renderAccountDetail(ctx, state.accountDetail);
}

// Il diagramma cambia geometria quando la finestra scende sotto la soglia compatta: era un
// ascolto registrato all'import del modulo, cioè uno stato appeso al file. Ora nasce da una
// chiamata esplicita di app.ts, con il contesto in mano.
export function bindHomeMedia(ctx: AppContext): void {
  compactSankeyQuery.addEventListener("change", () => {
    if (ctx.elements.accountSankey && ctx.state.displaySeries.length) renderSankey(ctx);
  });
}

const ACCOUNT_DETAIL_CONFIG = {
  taxRevenue: {
    label: t`Entrate tributarie`,
    getValue: (values: AccountAmounts): number => values.taxRevenue,
    breakdown: "taxRevenue",
    sourceRole: "revenue-detail",
    description: t`Imposte e tasse che finanziano la parte più grande del conto dello Stato.`
  },
  otherRevenue: {
    label: t`Altre entrate`,
    getValue: (values: AccountAmounts): number => values.nonTaxRevenue + values.assetSaleRevenue,
    breakdown: "otherRevenue",
    sourceRole: "revenue-detail",
    description: t`Entrate non tributarie, recuperi, rimborsi, contributi e proventi del patrimonio pubblico.`
  },
  financingGap: {
    label: t`Da finanziare`,
    getValue: (values: AccountAmounts): number => Math.max(0, -values.netBalance),
    sourceRole: "actual",
    description: t`È la distanza tra entrate finali e spese finali. Indica quanto del conto non è coperto dalle entrate dell’anno.`
  },
  currentSpending: {
    label: t`Spesa corrente`,
    getValue: (values: AccountAmounts): number => values.currentSpending,
    breakdown: "currentSpending",
    sourceRole: "spending-detail",
    description: t`La gestione ordinaria dello Stato: stipendi e funzionamento della macchina pubblica, interventi economici e sociali, spese comuni a più amministrazioni e interessi sul debito.`
  },
  capitalSpending: {
    label: t`Spesa in conto capitale`,
    getValue: (values: AccountAmounts): number => values.capitalSpending,
    breakdown: "capitalSpending",
    sourceRole: "spending-detail",
    description: t`Risorse destinate a investimenti e ad altre operazioni che incidono sul patrimonio pubblico.`
  },
  total: {
    label: t`Conto dello Stato`,
    getValue: (values: AccountAmounts): number => values.finalSpending,
    sourceRole: "actual",
    description: t`Il totale delle spese finali: spesa corrente più spesa in conto capitale, senza i rimborsi dei prestiti.`
  },
  surplus: {
    label: t`Avanzo`,
    getValue: (values: AccountAmounts): number => Math.max(0, values.netBalance),
    sourceRole: "actual",
    description: t`La parte delle entrate finali che supera le spese finali nell’anno selezionato.`
  }
} as const satisfies Readonly<Record<AccountDetailId, AmountDetailConfig>>;

// Una voce sola, presa per nome: il tipo di ritorno è quello comune, così chi legge la
// configurazione non deve sapere quali delle sette voci hanno un ripartito.
function accountDetailConfig(id: AccountDetailId): AmountDetailConfig {
  return ACCOUNT_DETAIL_CONFIG[id];
}

// L'indirizzo può chiedere un dettaglio che non esiste: qui si controlla contro le voci vere
// invece di fidarsi del parametro.
function isAccountDetailId(value: string | null): value is AccountDetailId {
  return value !== null && Object.hasOwn(ACCOUNT_DETAIL_CONFIG, value);
}

function compactBreakdown(items: readonly BreakdownRow[], limit = 7): readonly BreakdownRow[] {
  if (items.length <= limit) return items;
  const inferred = items.filter(item => item.inferred);
  const reported = items.filter(item => !item.inferred);
  const visibleCount = Math.max(1, limit - inferred.length - 1);
  const visible = reported.slice(0, visibleCount);
  const remaining = reported.slice(visibleCount);
  return [
    ...visible,
    {
      code: "other",
      label: remaining.length === 1 ? t`Un’altra voce` : t`Altre ${remaining.length} voci`,
      value: remaining.reduce((total, item) => total + item.value, 0),
      // La riga aggregata è una somma costruita dal portale, non una categoria del
      // rendiconto: chi la disegna deve poterla marcare come tale.
      aggregate: true,
      aggregateCount: remaining.length
    },
    ...inferred
  ];
}

function netDeepChildren(row: StateAccountRow, id: AccountDetailId, code: string): readonly NetGroupItem[] {
  const raw = deepDetailItems(row, id, code);
  return raw ? netGroupItems(raw) : [];
}

function resolvedAccountDetail(ctx: AppContext, id: AccountDetailId): DetailConfig {
  const { state } = ctx;
  const parent = accountDetailConfig(id);
  const accountChild = state.accountChild;
  if (accountChild?.parentId !== id) return parent;
  const childCode = accountChild.code;
  const selectedRow = state.displaySeries.find(item => item.year === state.accountYear);
  if (!selectedRow) return parent;
  const parentItems = detailItems(selectedRow, id);
  const child = parentItems ? netGroupItems(parentItems).find(item => item.code === childCode) : undefined;
  if (!child) return parent;
  const spending = id.endsWith("Spending");
  const leafCode = state.accountLeaf;
  const leaf = leafCode ? netDeepChildren(selectedRow, id, childCode).find(item => item.code === leafCode) : null;
  if (leaf && leafCode)
    return {
      label: leaf.label,
      sourceRole: spending ? "spending-deep" : "revenue-deep",
      description: spending
        ? t`Questa missione fa parte di “${child.label}”. Il grafico mostra solo la sua evoluzione.`
        : t`Questa classificazione fa parte di “${child.label}”. Il grafico mostra solo la sua evoluzione.`,
      getRowValue: (row: StateAccountRow): number | null => netDeepChildren(row, id, childCode).find(item => item.code === leafCode)?.value ?? null,
      getBreakdown: (): readonly NetGroupItem[] => [],
      getRawBreakdown: (): readonly AccountDetailItem[] => []
    };
  return {
    label: child.label,
    sourceRole: spending ? "spending-deep" : "revenue-deep",
    description: spending
      ? t`Dentro “${parent.label}”, questa voce è distribuita tra le missioni dello Stato.`
      : t`Dentro “${parent.label}”, questa voce è distribuita nelle classificazioni di entrata più specifiche.`,
    getRowValue: (row: StateAccountRow): number | null => {
      const rowItems = detailItems(row, id);
      return (rowItems ? netGroupItems(rowItems) : []).find(item => item.code === childCode)?.value ?? null;
    },
    getBreakdown: (row: StateAccountRow): readonly NetGroupItem[] => netDeepChildren(row, id, childCode),
    // Le righe come le pubblica il MEF, prima del raccordo del portale: servono a dire
    // quale voce pubblicata il netting ha azzerato, invece di farla sparire in silenzio.
    getRawBreakdown: (row: StateAccountRow): readonly AccountDetailItem[] => deepDetailItems(row, id, childCode) ?? []
  };
}

function accountSeriesValue(config: DetailConfig, row: StateAccountRow): number | null {
  const value = "getRowValue" in config ? config.getRowValue(row) : config.getValue(row.actual);
  return isFiniteNumber(value) ? value : null;
}

// Il primo anno con un dato, con il suo valore: cercare la riga e poi rileggerne il valore
// lasciava un number|null che il codice trattava già come certo.
interface FirstAccountEntry {
  readonly row: StateAccountRow;
  readonly value: number;
}

function firstAccountEntry(ctx: AppContext, config: DetailConfig): FirstAccountEntry | null {
  for (const row of ctx.state.displaySeries) {
    const value = accountSeriesValue(config, row);
    if (isFiniteNumber(value)) return { row, value };
  }
  return null;
}

function renderDetailChart(ctx: AppContext, config: DetailConfig): void {
  const { elements, state } = ctx;
  const points: readonly TimeLinePoint[] = state.displaySeries.map(item => ({
    year: item.year,
    value: accountSeriesValue(config, item),
    flag: null
  }));
  renderEchartsTimeLine(ctx, elements.detailChart, points, state.accountYear, {
    formatValue: formatBillions,
    shortFormat: value => t`${axisNumberFormatter.format(value / 1_000_000_000)} mld`,
    zeroBased: false,
    money: true,
    ariaTitle: t`Andamento di ${config.label}`,
    // Senza onSelectYear tutto il blocco tastiera di renderEchartsTimeLine (tabIndex,
    // frecce, Home/End, Maiusc+frecce per il confronto, Esc) resta spento: il grafico
    // sarebbe governabile solo con un puntatore, mentre il gemello storico no.
    onSelectYear: year => {
      selectAccountYear(ctx, year);
    }
  });
}

function renderAccountDetail(ctx: AppContext, id: AccountDetailId): void {
  const { elements, state } = ctx;
  const config = resolvedAccountDetail(ctx, id);
  const row = state.displaySeries.find(item => item.year === state.accountYear);
  if (!row) return;
  const value = accountSeriesValue(config, row);
  const first = firstAccountEntry(ctx, config);
  if (!first) return;
  const firstRow = first.row;
  const firstValue = first.value;
  const hasValue = isFiniteNumber(value);
  const items =
    "getBreakdown" in config
      ? compactBreakdown(config.getBreakdown(row))
      : config.breakdown !== undefined
        ? compactBreakdown(row.details[config.breakdown])
        : [];
  // "Da finanziare" mostrava solo entrate e spese finali, cioè due barre quasi uguali:
  // la storia è la differenza, quindi la differenza è una riga con il rosso del sankey.
  const fallbackItems: readonly BreakdownRow[] =
    id === "total"
      ? [
          { label: t`Spesa corrente`, value: row.actual.currentSpending },
          { label: t`Spesa in conto capitale`, value: row.actual.capitalSpending }
        ]
      : id === "financingGap"
        ? [
            { label: t`Spese finali`, value: row.actual.finalSpending },
            { label: t`Entrate finali`, value: row.actual.finalRevenue },
            { label: t`Da finanziare`, value: Math.max(0, -row.actual.netBalance), uncovered: true }
          ]
        : [];
  const fallbackTitle =
    id === "total" ? t`Com’è divisa la spesa` : id === "financingGap" ? t`Spese autorizzate, entrate previste e differenza` : t`Il confronto`;
  const breakdownItems = items.length ? items : fallbackItems;
  const maximum = Math.max(...breakdownItems.map(item => Math.abs(item.value)), 1);
  const source = must(state.accounts, "state-account.json").source.datasets.find(item => item.role === config.sourceRole);
  // Il netting azzera una riga pubblicata dal MEF quando lo stesso importo compare in due
  // file: senza questa nota la riga sparirebbe dall'elenco senza che nulla lo dica.
  const rawBreakdown = "getRawBreakdown" in config ? config.getRawBreakdown(row) : [];
  const rawTotals = new Map<string, { readonly label: string; readonly value: number }>();
  for (const raw of rawBreakdown) {
    if (raw.inferred) continue;
    const key = `${raw.code}:${raw.label}`;
    rawTotals.set(key, { label: raw.label, value: (rawTotals.get(key)?.value ?? 0) + raw.value });
  }
  const keptKeys = new Set(("getBreakdown" in config ? config.getBreakdown(row) : []).map(item => `${item.code}:${item.label}`));
  const nettedAway = [...rawTotals.entries()].filter(([key, entry]) => entry.value > 1 && !keptKeys.has(key)).map(([, entry]) => entry);
  // Una sola sotto-voce che vale l'intero titolo non è un grafico: è lo stesso numero,
  // disegnato come barra piena, con quasi lo stesso nome.
  const onlyItem = items[0];
  const singleRow = items.length === 1 && onlyItem !== undefined && hasValue && Math.abs(onlyItem.value - value) <= Math.max(1_000_000, Math.abs(value) * 1e-6);

  const realSuffix = state.valueMode === "real" ? ` · ${t`rivalutato a oggi`}` : "";
  must(elements.detailCopy, "#detail-copy").innerHTML = `
    <p class="detail-kicker">${t`${row.year} · rendiconto`}</p>
    <h3>${escapeLabel(config.label)}</h3>
    <strong>${hasValue ? escapeHtml(formatBillions(value)) : t`Dato non disponibile`}</strong>
    <p>${escapeLabel(config.description)}</p>
    <div class="detail-change"><span>${t`Dal ${firstRow.year} al ${row.year}`}${realSuffix}</span><b>${hasValue ? `${escapeHtml(formatBillions(value - firstValue, { signed: true }))} · ${escapeHtml(formatPercent(changePercent(value, firstValue)))}` : t`Nessun dato per il ${row.year}`}</b></div>
    ${source ? `<a href="${escapeHtml(source.apiUrl)}" target="_blank" rel="noreferrer">${t`Apri i dati MEF`} ↗</a>` : ""}
    ${/debito/i.test(config.label) ? `<p class="detail-next"><a href="${localHref("/debito-pubblico")}">${t`Questo è il costo di un anno solo. Quanto debito abbiamo in tutto?`} →</a></p>` : ""}
  `;
  const detailClose = must(elements.detailClose, "#detail-close");
  detailClose.textContent = state.accountChild ? "←" : "×";
  detailClose.setAttribute("aria-label", state.accountChild ? t`Torna al livello precedente` : t`Chiudi approfondimento`);
  renderDetailChart(ctx, config);
  must(elements.detailChartSummary, "#detail-chart-summary").textContent = hasValue
    ? `${config.label}: ${t`${formatBillions(firstValue)} nel ${firstRow.year} e ${formatBillions(value)} nel ${row.year}, una variazione di ${formatBillions(value - firstValue, { signed: true })}.`}`
    : `${config.label}: ${t`serie disponibile dal ${firstRow.year}; dato non disponibile per il ${row.year}.`}`;
  // La nota di confine vale su tutte le viste, anche su "Da finanziare" e "Conto dello
  // Stato" dove non c'è un ripartito: sono proprio le due voci che si leggono come soldi
  // spesi e soldi mancati davvero, quindi la nota lì serve di più, non di meno.
  const aggregate = breakdownItems.find(isAggregateRow);
  const boundaryNote = [
    t`Sono gli importi definitivi autorizzati per l’anno, non i pagamenti effettivamente usciti.`,
    items.length && !singleRow ? t`Le quote sono calcolate dal portale sul totale della voce aperta.` : "",
    aggregate
      ? t`“${aggregate.label}” è una somma che facciamo noi: ${countLabel(aggregate.aggregateCount, t`riga minore accorpata`, t`righe minori accorpate`)}, non una categoria del rendiconto.`
      : "",
    breakdownItems.some(item => item.inferred) ? t`La riga “raccordo” la aggiungiamo noi per far quadrare il totale: non è pubblicata così dal MEF.` : "",
    nettedAway.length
      ? t`Abbiamo tolto ${nettedAway.map(entry => `“${escapeLabel(entry.label)}” (${formatBillions(entry.value)})`).join(", ")}: il MEF pubblica lo stesso importo in due file diversi. È un calcolo del portale, nel rendiconto quella riga c’è.`
      : ""
  ]
    .filter(Boolean)
    .join(" ");
  must(elements.detailBreakdown, "#detail-breakdown").innerHTML = breakdownItems.length
    ? `
    <h4>${items.length ? t`Dentro i ${formatBillions(value ?? 0)}` : escapeHtml(fallbackTitle)}</h4>
    ${
      singleRow
        ? `<p class="detail-single">${t`Questa voce non è scomposta oltre nel rendiconto: l’unica riga pubblicata è “${escapeLabel(onlyItem.label)}” e vale l’intero importo.`}</p>`
        : `<ul>${breakdownItems
            .map(item => {
              const share = items.length && hasValue ? shareOf(Math.abs(item.value), Math.abs(value)) : null;
              const shareText = share === null ? "" : ` · ${decimalFormatter.format(share)}%`;
              const isAggregate = isAggregateRow(item);
              const chip = item.inferred ? ` <em>${t`raccordo`}</em>` : isAggregate ? ` <em class="sum">${t`somma`}</em>` : "";
              const barClass = isAggregate ? ' class="aggregate"' : item.uncovered ? ' class="uncovered"' : "";
              return `<li><div><span>${escapeLabel(item.label)}${chip}</span><b>${escapeHtml(formatBillions(item.value))}${escapeHtml(shareText)}</b></div><i${barClass}><span style="width:${Math.max(2, (Math.abs(item.value) / maximum) * 100)}%"></span></i></li>`;
            })
            .join("")}</ul>`
    }
    <p>${boundaryNote}</p>
  `
    : "";
  must(elements.sankeyDetail, "#sankey-detail").hidden = false;
}

function openAccountDetail(ctx: AppContext, id: AccountDetailId, childCode: string | null = null, leafCode: string | null = null): void {
  const { state } = ctx;
  if (childCode) {
    state.accountChild = { parentId: id, code: childCode };
    state.accountLeaf = leafCode;
  } else if (state.accountDetail !== id) {
    state.accountChild = null;
    state.accountLeaf = null;
  }
  state.accountDetail = id;
  renderSankey(ctx);
  const url = new URL(window.location.href);
  url.searchParams.set("detail", id);
  if (state.accountChild) url.searchParams.set("child", state.accountChild.code);
  else url.searchParams.delete("child");
  if (state.accountLeaf) url.searchParams.set("leaf", state.accountLeaf);
  else url.searchParams.delete("leaf");
  window.history.replaceState(null, "", url);
  // Niente scroll automatico verso il dettaglio: la vista resta sul sankey,
  // il pannello che si apre subito sotto si nota da solo.
}

export function closeAccountDetail(ctx: AppContext): void {
  const { elements, state } = ctx;
  const url = new URL(window.location.href);
  if (state.accountChild) {
    state.accountChild = null;
    state.accountLeaf = null;
    url.searchParams.delete("child");
    url.searchParams.delete("leaf");
    window.history.replaceState(null, "", url);
    renderSankey(ctx);
    return;
  }
  state.accountDetail = null;
  must(elements.sankeyDetail, "#sankey-detail").hidden = true;
  renderSankey(ctx);
  url.searchParams.delete("detail");
  window.history.replaceState(null, "", url);
}

export function renderHistory(ctx: AppContext): void {
  const { elements, state } = ctx;
  const measure = must(state.accounts, "state-account.json").measures.find(item => item.id === state.historyMeasure);
  const series = state.displaySeries;
  if (!measure || !series.length) return;
  const firstRow = must(series[0], "primo anno della serie");
  const lastRow = must(series.at(-1), "ultimo anno della serie");
  const points: readonly TimeLinePoint[] = series.map(item => ({ year: item.year, value: item.actual[measure.id], flag: null }));
  renderEchartsTimeLine(ctx, elements.historyChart, points, state.accountYear, {
    formatValue: formatBillions,
    shortFormat: value => t`${axisNumberFormatter.format(value / 1_000_000_000)} mld`,
    zeroBased: false,
    dark: true,
    money: true,
    ariaTitle: `${localized(measure.label)}: ${t`andamento dal ${firstRow.year} al ${lastRow.year}`}`,
    onSelectYear: year => {
      selectAccountYear(ctx, year);
    }
  });
  const realSeriesNote = state.valueMode === "real" ? ` ${t`Serie in euro ${state.inflationBaseYear}, corretta per l’inflazione.`}` : "";
  // Un verbo che vale sia col dito sia col mouse, e il gesto del confronto dichiarato:
  // il trascinamento è già attivo su questo grafico ma nessuna scritta lo diceva.
  must(elements.historyExplanation, "#history-explanation").textContent =
    `${localized(measure.description)} ${t`Scegli un anno sul grafico, oppure trascina da un anno all’altro per confrontarli.`}${realSeriesNote}`;
  must(elements.historySummary, "#history-summary").textContent =
    `${localized(measure.label)}: ${t`${formatBillions(firstRow.actual[measure.id])} nel ${firstRow.year} e ${formatBillions(lastRow.actual[measure.id])} nel ${lastRow.year}.`}`;

  const selectedIndex = series.findIndex(item => item.year === state.accountYear);
  const row = must(series[selectedIndex], "anno selezionato nella serie");
  const previous = series[selectedIndex - 1];
  // Negli anni in cui la Legge di Bilancio non ha una riga per l’anno del rendiconto la
  // previsione non esiste: senza il termine di paragone non c’è nessuno scarto da calcolare, e
  // la casella scrive «n.d.» invece di confrontare il rendiconto con uno zero che nessuno ha
  // pubblicato.
  const budget = row.budget === null ? null : row.budget[measure.id];
  const yearDelta = previous ? row.actual[measure.id] - previous.actual[measure.id] : null;
  const budgetDelta = isFiniteNumber(budget) ? row.actual[measure.id] - budget : null;
  const previousYearLabel = previous?.year ?? t`n.d.`;
  const yearDeltaText = yearDelta === null ? t`n.d.` : escapeHtml(formatBillions(yearDelta, { signed: true }));
  // Saldo netto, saldo primario e risparmio pubblico attraversano lo zero: la percentuale
  // sarebbe calcolata su una base che cambia segno, quindi si scrive la direzione a parole.
  const isBalance = isBalanceMeasure(measure.id);
  const yearCompareNote = !previous
    ? t`nessun confronto`
    : isBalance
      ? balanceDirectionNote(row.actual[measure.id], previous.actual[measure.id])
      : formatPercent(changePercent(row.actual[measure.id], previous.actual[measure.id]));
  // Sotto i 50 milioni la differenza con la legge di bilancio sparisce nell'arrotondamento
  // ai decimi di miliardo: stampare "+0,0 mld €" sembra un dato non caricato.
  const budgetTiny = budgetDelta !== null && Math.abs(budgetDelta) < 50_000_000;
  const budgetDeltaText = budgetDelta === null ? t`n.d.` : budgetTiny ? t`nessuna differenza` : escapeHtml(formatBillions(budgetDelta, { signed: true }));
  const budgetNote =
    budgetDelta === null
      ? t`dato non disponibile`
      : budgetTiny
        ? t`scarto di ${formatCompactMoney(Math.abs(budgetDelta))}, sotto la soglia di 50 milioni che usiamo noi`
        : t`previsione definitiva meno legge di bilancio`;
  const publishedNote = state.valueMode === "real" ? t`rendiconto MEF · in euro ${state.inflationBaseYear}` : t`rendiconto MEF, competenza`;
  must(elements.historyComparison, "#history-comparison").innerHTML = `
    <div><span>${t`${row.year}, previsione definitiva`}</span><b>${escapeHtml(formatBillions(row.actual[measure.id]))}</b><small>${publishedNote}</small></div>
    <div><span>${t`Rispetto al ${previousYearLabel}`}</span><b>${yearDeltaText}</b><small>${yearCompareNote}</small></div>
    <div><span>${t`Rispetto alla legge`}</span><b>${budgetDeltaText}</b><small>${budgetNote}</small></div>
    <p class="history-comparison-note">${t`I due confronti sono calcoli del portale sulle cifre del rendiconto: differenza con l’anno prima e con la legge di bilancio.`}</p>
  `;
}

const SPENDING_GROUPS = ["currentSpending", "capitalSpending"] as const;

const DRIVER_MEASURE_CONFIG = {
  finalSpending: {
    label: t`Spese finali`,
    parts: (row: StateAccountRow): readonly DriverPart[] =>
      SPENDING_GROUPS.flatMap(group =>
        row.details[group].map(item => ({
          key: `${group}:${item.code}`,
          label: item.label,
          value: item.value
        }))
      )
  },
  finalRevenue: {
    label: t`Entrate finali`,
    parts: (row: StateAccountRow): readonly DriverPart[] => [
      ...row.details.taxRevenue.map(item => ({ key: `tax:${item.code}`, label: item.label, value: item.value })),
      {
        key: "other-revenue",
        label: t`Entrate extra-tributarie e patrimoniali`,
        value: row.actual.nonTaxRevenue + row.actual.assetSaleRevenue
      }
    ]
  }
} as const satisfies Readonly<Record<DriverMeasure, DriverConfig>>;

function driverConfig(measure: DriverMeasure): DriverConfig {
  return DRIVER_MEASURE_CONFIG[measure];
}

// La misura scelta nel menu della scheda: due sole voci. Un valore diverso vorrebbe dire
// markup cambiato sotto al codice, e ci si ferma qui invece di disegnare una scheda vuota.
function mustDriverMeasure(value: string | number | null | undefined): DriverMeasure {
  return must(value === "finalSpending" || value === "finalRevenue" ? value : null, "misura del conto");
}

function driverChanges(row: StateAccountRow, previous: StateAccountRow, measureId: DriverMeasure): readonly DriverChange[] {
  const config = driverConfig(measureId);
  const current = new Map(config.parts(row).map((item): [string, DriverPart] => [item.key, item]));
  const prior = new Map(config.parts(previous).map((item): [string, DriverPart] => [item.key, item]));
  return [...new Set([...current.keys(), ...prior.keys()])]
    .map(key => {
      const currentItem = current.get(key);
      const previousItem = prior.get(key);
      const currentValue = currentItem?.value ?? 0;
      const previousValue = previousItem?.value ?? 0;
      return {
        key,
        label: currentItem?.label ?? previousItem?.label ?? key,
        currentValue,
        previousValue,
        delta: currentValue - previousValue
      };
    })
    .sort((left, right) => Math.abs(right.delta) - Math.abs(left.delta));
}

function renderDrivers(ctx: AppContext, row: StateAccountRow, previous: StateAccountRow): void {
  const { elements, state } = ctx;
  const config = driverConfig(state.driverMeasure);
  const drivers = driverChanges(row, previous, state.driverMeasure);
  const total = row.actual[state.driverMeasure];
  const previousTotal = previous.actual[state.driverMeasure];
  const totalDelta = total - previousTotal;
  const largest = must(drivers[0], "voce con l’impatto maggiore");
  const displayedDrivers: readonly DriverChange[] =
    drivers.length > 5
      ? [
          ...drivers.slice(0, 4),
          {
            key: "other-drivers",
            label: t`Tutte le altre voci`,
            currentValue: drivers.slice(4).reduce((sum, item) => sum + item.currentValue, 0),
            previousValue: drivers.slice(4).reduce((sum, item) => sum + item.previousValue, 0),
            delta: drivers.slice(4).reduce((sum, item) => sum + item.delta, 0)
          }
        ]
      : drivers;
  const maximum = Math.max(...displayedDrivers.map(item => Math.abs(item.delta)), 1);
  const direction = totalDelta >= 0 ? t`aumentate` : t`diminuite`;
  const inflationRate = state.valueMode === "real" ? inflationRateBetween(ctx, previous.year, row.year) : null;
  const inflationNote = isFiniteNumber(inflationRate)
    ? t` Tra il ${previous.year} e il ${row.year} i prezzi sono ${inflationRate >= 0 ? t`saliti` : t`scesi`} del ${decimalFormatter.format(Math.abs(inflationRate))}% (indice ISTAT): i valori qui sotto sono già rivalutati a euro di oggi, per confrontare a parità di potere d’acquisto.`
    : "";

  must(elements.driverExplanation, "#driver-explanation").textContent =
    t`${config.label} ${direction} di ${formatBillions(Math.abs(totalDelta))}. Le barre mostrano quali voci hanno spinto il cambiamento in alto o in basso.${inflationNote}`;
  must(elements.driverSummary, "#driver-summary").innerHTML = `
    <div><span>${t`${row.year}, rendiconto`}</span><b>${escapeHtml(formatBillions(total))}</b><small>${escapeHtml(config.label.toLocaleLowerCase(LANG))}</small></div>
    <div><span>${t`Rispetto al ${previous.year}`}</span><b>${escapeHtml(formatBillions(totalDelta, { signed: true }))}</b><small>${escapeHtml(formatPercent(changePercent(total, previousTotal)))}</small></div>
    <div><span>${t`Impatto maggiore`}</span><b>${escapeHtml(formatBillions(largest.delta, { signed: true }))}</b><small>${escapeLabel(largest.label)}</small></div>
  `;
  must(elements.driverList, "#driver-list").innerHTML = displayedDrivers
    .map(item => {
      const percent = changePercent(item.currentValue, item.previousValue);
      const width = Math.max(1.5, (Math.abs(item.delta) / maximum) * 49.5);
      return `
      <li title="${escapeLabel(item.label)}">
        <div class="driver-row"><span>${escapeLabel(item.label)}</span><b>${escapeHtml(formatBillions(item.delta, { signed: true }))}</b><small>${isFiniteNumber(percent) ? t`${escapeHtml(formatPercent(percent))} sulla voce` : t`base precedente non confrontabile`}</small></div>
        <div class="driver-track" aria-hidden="true"><i class="${item.delta >= 0 ? "positive" : "negative"}" style="width:${width}%"></i></div>
      </li>`;
    })
    .join("");
}

export function renderAnalyses(ctx: AppContext): void {
  const { elements, state } = ctx;
  const series = state.displaySeries;
  const index = series.findIndex(item => item.year === state.analysisYear);
  const row = series[index];
  if (!row) return;
  const compareOptions = series.filter(item => item.year !== row.year);
  if (!compareOptions.length) return;
  const autoPrevious = must(series[index - 1] ?? compareOptions.at(-1), "anno di confronto");
  const requestedCompare = state.driverCompareYear !== null ? compareOptions.find(item => item.year === state.driverCompareYear) : undefined;
  const previous = requestedCompare ?? autoPrevious;
  const compareYearSelect = elements.analysisCompareYear;
  if (compareYearSelect) {
    const optionsHtml = [
      `<option value="">${t`Anno precedente (${autoPrevious.year})`}</option>`,
      ...[...compareOptions].reverse().map(item => `<option value="${item.year}">${item.year}</option>`)
    ].join("");
    if (compareYearSelect.dataset["forYear"] !== String(row.year)) {
      compareYearSelect.innerHTML = optionsHtml;
      compareYearSelect.dataset["forYear"] = String(row.year);
    }
    compareYearSelect.value = requestedCompare ? String(requestedCompare.year) : "";
  }
  renderDrivers(ctx, row, previous);
  const actualSource = must(state.accounts, "state-account.json").source.datasets.find(item => item.role === "actual");
  must(elements.analysisProvenance, "#analysis-provenance").innerHTML = actualSource
    ? t`Fonte comune: Rendiconto generale dello Stato · <a href="${escapeHtml(actualSource.apiUrl)}" target="_blank" rel="noreferrer">${escapeHtml(actualSource.code)} ↗</a>. Valori in ${escapeHtml(valueModeNote(ctx))}.`
    : t`Fonte comune: Rendiconto generale dello Stato. Valori in ${escapeHtml(valueModeNote(ctx))}.`;
}

function anomalyRows(ctx: AppContext, year: number, measure: DriverMeasure): readonly AnomalyRow[] {
  const series = ctx.state.displaySeries;
  const index = series.findIndex(row => row.year === year);
  if (index < 1) return [];
  const currentRow = must(series[index], "anno selezionato nelle anomalie");
  const previousRow = must(series[index - 1], "anno precedente nelle anomalie");
  const currentDrivers = driverChanges(currentRow, previousRow, measure);
  return currentDrivers
    .map(driver => {
      const history: number[] = [];
      for (let cursor = 1; cursor < index; cursor += 1) {
        const found = driverChanges(must(series[cursor], "anno della storia"), must(series[cursor - 1], "anno precedente della storia"), measure).find(
          item => item.key === driver.key
        );
        if (found) history.push(found.delta);
      }
      const mean = history.length ? history.reduce((sum, value) => sum + value, 0) / history.length : 0;
      const variance = history.length ? history.reduce((sum, value) => sum + (value - mean) ** 2, 0) / history.length : 0;
      const deviation = Math.sqrt(variance);
      const score = deviation > 0 ? Math.abs(driver.delta - mean) / deviation : 0;
      const share = Math.abs(driver.delta) / Math.max(currentRow.actual[measure], 1);
      const readableLabel = spendingMacroLabel(driver.key);
      return {
        ...driver,
        officialLabel: driver.label,
        label: readableLabel ?? driver.label,
        score,
        share,
        historyCount: history.length,
        attention: score * Math.sqrt(share * 100)
      };
    })
    .filter(item => item.historyCount >= 3)
    .sort((a, b) => b.attention - a.attention);
}

function renderAnomaliesExplorer(ctx: AppContext): SceneView {
  const { state } = ctx;
  const years = state.displaySeries.slice(4).map(item => item.year);
  const defaults: SceneSelection = { year: years.at(-1) ?? null, measure: "finalSpending", focus: null };
  const selection = explorerSelection(ctx, "anomalies", defaults);
  const year = Number(selection["year"]);
  const measure = mustDriverMeasure(selection["measure"]);
  const items = anomalyRows(ctx, year, measure).slice(0, 7);
  const focus = items.find(item => item.key === selection["focus"]) ?? items[0];
  // Le bolle erano cerchi di 110-185px con il nome dentro: a 390px ne stavano due per riga,
  // il diametro non si confronta a occhio e la riga di lettura restava vuota ("Tocca una
  // bolla") finché non se ne apriva una. Qui sono le barre divergenti già in uso su /regioni:
  // gli aumenti a destra, i cali a sinistra, il numero scritto accanto al nome.
  const largestDelta = Math.max(...items.map(item => Math.abs(item.delta)), 1);
  const barMarkup = (item: AnomalyRow): string => {
    const width = Math.max(1.5, (Math.abs(item.delta) / largestDelta) * 49.5);
    const selected = item.key === focus?.key;
    return (
      `<li><button type="button" class="anomaly-bar${selected ? " selected" : ""}" data-stage-key="focus" data-stage-value="${escapeHtml(item.key)}" aria-pressed="${selected}">` +
      `<span class="driver-row"><span>${escapeLabel(item.label)}</span><b>${escapeHtml(formatCompactMoney(item.delta, { signed: true }))}</b><small>${escapeHtml(t`punteggio ${decimalFormatter.format(item.score)}`)}</small></span>` +
      `<span class="driver-track" aria-hidden="true"><i class="${item.delta >= 0 ? "positive" : "negative"}" style="width:${width}%"></i></span>` +
      `</button></li>`
    );
  };
  // L'ordine è quello del punteggio, non della cifra: è lo stesso che la frase d'attacco
  // dichiara ("la voce col punteggio più alto"), e ordinare per euro la smentirebbe.
  const bubbles =
    `<p class="bubble-note">${t`La barra misura quanto la voce è cambiata in euro rispetto all’anno prima: a destra chi sale, a sinistra chi scende. L’ordine invece segue il punteggio del portale, che tiene conto anche di quanto quel movimento è insolito per quella voce e di quanto pesa sul bilancio.`} ${t`Mostriamo le sette voci col punteggio più alto, fra quelle che hanno alle spalle almeno tre variazioni annuali.`}</p>` +
    `<ul class="anomaly-bars">${items.map(barMarkup).join("")}</ul>`;
  const tierFor = (item: AnomalyRow): string => (item.score >= 3 ? t`Molto insolito` : item.score >= 2 ? t`Piuttosto insolito` : t`Vicino al solito`);
  const tier = focus ? tierFor(focus) : null;
  const headline = items[0];
  const headlineClaim = headline
    ? headline.score >= 2
      ? t`Un movimento molto lontano dal solito di questa voce: ${decimalFormatter.format(headline.score)} volte la sua oscillazione abituale.`
      : t`Grande in euro, ma nella norma per questa voce: ${decimalFormatter.format(headline.score)} volte la sua oscillazione abituale.`
    : null;
  return {
    // headline è items[0], cioè la voce col punteggio più alto: non è quasi mai la voce
    // che si è mossa di più in euro, e dirlo era un'affermazione falsa stampata come fatto.
    lead: headline
      ? t`Nel ${year} la voce col punteggio più alto è “${headline.label}”: ${formatCompactMoney(headline.delta, { signed: true })}. ${headlineClaim}`
      : t`Qui mettiamo in evidenza le voci che quest’anno sono cambiate molto più del loro solito.`,
    years: { years: [...years], selected: year },
    controls: controlSelect(
      "measure",
      t`Conto`,
      [
        { value: "finalSpending", label: t`Spese finali` },
        { value: "finalRevenue", label: t`Entrate finali` }
      ],
      measure
    ),
    stage: bubbles,
    readout: focus
      ? metric(
          t`Movimento`,
          formatCompactMoney(focus.delta, { signed: true }),
          focus.officialLabel !== focus.label ? t`Nel rendiconto: ${focus.officialLabel}` : focus.label
        ) +
        metric(
          t`Quanto è insolito`,
          tier,
          t`${decimalFormatter.format(focus.score)}× la variazione tipica di questa voce · punteggio ${decimalFormatter.format(focus.attention)}`
        ) +
        metric(t`Peso sul totale`, `${decimalFormatter.format(focus.share * 100)}%`, t`quanto pesa il movimento sul totale del conto scelto`)
      : metric(t`Risultato`, t`Nessun segnale`, t`storia insufficiente`),
    boundary: t`Insolito non significa sbagliato o sprecato. Il punteggio è un calcolo del portale: combina la distanza dalla storia della voce e il suo peso sul bilancio. Nei primi anni disponibili nasce da pochissime variazioni ed è quindi poco affidabile, e i cambi di classificazione possono ancora influire.${state.valueMode === "real" ? t` Valori corretti per l’inflazione.` : t` Un’inflazione alta può far sembrare insolito un anno che non lo è: prova “Rivalutato a oggi”, l’interruttore nella barra della scheda del rendiconto, in cima alla pagina.`}`,
    source: sourceMarkup(ctx, "budget-execution", t`Elaborazione su Rendiconto generale dello Stato`, { respectsMode: true })
  };
}

// Le anomalie sono un pannello come gli altri, ma senza mazzo: una scena sola,
// disegnata in home. Nasce da qui con il contesto in mano e vive in ctx.playgrounds.
export function createHomeAnomaliesPlayground(ctx: AppContext): PlaygroundController {
  return mountPlayground<"anomalies">(ctx, {
    deckScenes: [{ id: "anomalies" }],
    readSelections: state => state.explorerSelections,
    renderers: { anomalies: () => renderAnomaliesExplorer(ctx) },
    elementsFor: () => ({
      deck: null,
      number: null,
      title: null,
      lead: ctx.elements.homeAnomaliesLead,
      controls: ctx.elements.homeAnomaliesControls,
      stage: ctx.elements.homeAnomaliesStage,
      readout: ctx.elements.homeAnomaliesReadout,
      boundary: ctx.elements.homeAnomaliesBoundary,
      source: ctx.elements.homeAnomaliesSource,
      playground: null
    }),
    guard: () => ctx.state.analyses !== null
  });
}

export function renderHomeAnomalies(ctx: AppContext): void {
  playground(ctx, "homeAnomalies").render();
}

export function renderInflationNote(ctx: AppContext): void {
  const { elements, state } = ctx;
  const valueModeSwitch = elements.valueModeSwitch;
  if (valueModeSwitch) {
    valueModeSwitch.querySelectorAll("[data-value-mode]").forEach(node => {
      const button = mustBe(node, HTMLElement, "[data-value-mode]");
      const mode = button.dataset["valueMode"];
      button.classList.toggle("active", mode === state.valueMode);
      button.setAttribute("aria-selected", String(mode === state.valueMode));
    });
  }
  const inflationExample = elements.inflationExample;
  const inflation = state.inflation;
  const inflationIndex = state.inflationIndex;
  if (!inflationExample || !inflation || !inflationIndex) return;
  // Lo snapshot del rendiconto e l’anno base non sono un dato che può mancare: ogni pagina che
  // disegna questa nota li carica prima di chiamarla (initializeHome e le sorelle in app.ts),
  // quindi qui ci si ferma solo se il portale è stato montato male.
  const exampleYear = must(state.accounts, "state-account.json").coverage.startYear;
  const baseYear = must(state.inflationBaseYear, "anno base dell’inflazione");
  // L’indice ISTAT è tenuto a mano (scripts/sync-inflation.ts) mentre il rendiconto arriva da
  // un’altra pipeline: appena il MEF pubblica un anno che l’indice non copre ancora, qui non
  // c’è niente da calcolare. Si dice che il dato manca, invece di stampare un «≈ NaN €» o di
  // far cadere l’intera home: diagramma, libro mastro, riquadri e storia restano in piedi.
  const baseIndex = inflationIndex[baseYear];
  const exampleIndex = inflationIndex[exampleYear];
  if (baseIndex === undefined || exampleIndex === undefined || exampleIndex === 0) {
    const missingYear = baseIndex === undefined ? baseYear : exampleYear;
    inflationExample.innerHTML = `<p class="playground-empty">${escapeHtml(t`Esempio non disponibile: l’indice dei prezzi ISTAT non copre il ${missingYear}.`)}</p>`;
  } else {
    const todayValue = 100 * (baseIndex / exampleIndex);
    inflationExample.innerHTML = flowMarkup([
      { label: `${exampleYear}`, value: t`100 €`, note: t`prezzo di riferimento` },
      { label: `${baseYear}`, value: t`≈ ${decimalFormatter.format(todayValue)} €`, note: t`stesso potere d’acquisto`, accent: true }
    ]);
  }
  must(elements.inflationSource, "#inflation-source").innerHTML =
    `${t`Fonte:`} <a href="${escapeHtml(inflation.source.url)}" target="_blank" rel="noreferrer">${escapeHtml(inflation.source.label)} ↗</a>. ${t`Serie esterna dichiarata, non proviene da BDAP.`}`;
  const inflationPanel = elements.inflationPanel;
  if (inflationPanel) {
    inflationPanel.hidden = false;
    const open = state.valueMode === "real" && !state.inflationPanelDismissed;
    inflationPanel.classList.toggle("open", open);
  }
}

export function renderAccounts(ctx: AppContext): void {
  const { elements, state } = ctx;
  const accounts = must(state.accounts, "state-account.json");
  const parameters = new URLSearchParams(window.location.search);
  // L'anno arriva dal link condiviso, se ce n'è uno pubblicato con quel numero: così
  // "Condividi" riporta chi apre il link sullo stesso anno che aveva chi l'ha mandato.
  const requestedYear = Number(parameters.get("anno"));
  state.accountYear = accounts.series.some(item => item.year === requestedYear) ? requestedYear : accounts.coverage.latestActualYear;
  const requestedDetail = parameters.get("detail");
  const requestedChild = parameters.get("child");
  const requestedLeaf = parameters.get("leaf");
  if (isAccountDetailId(requestedDetail)) {
    state.accountDetail = requestedDetail;
    if (requestedChild) {
      state.accountChild = { parentId: requestedDetail, code: requestedChild };
      state.accountLeaf = requestedLeaf;
    }
  } else {
    // Una riga aperta di partenza: la più grande delle due colonne (la spesa corrente, che
    // da sola vale otto decimi delle spese autorizzate). Il lettore che non tocca niente
    // vede comunque che cosa c'è dentro una voce, invece di una lista tutta chiusa.
    state.accountDetail = "currentSpending";
  }
  renderAccountYears(ctx);
  const historyMeasure = must(elements.historyMeasure, "#history-measure");
  historyMeasure.innerHTML = accounts.measures
    .map(measure => `<option value="${escapeHtml(measure.id)}">${escapeHtml(localized(measure.label))}</option>`)
    .join("");
  historyMeasure.value = state.historyMeasure;
  const sourceLabels: Readonly<Record<string, string>> = {
    actual: t`Rendiconto`,
    budget: t`Legge di bilancio`,
    "spending-detail": t`Dettaglio spese`,
    "revenue-detail": t`Dettaglio entrate`,
    "spending-deep": t`Spese per missione`,
    "revenue-deep": t`Entrate analitiche`
  };
  // Sei righe di codici BDAP in grassetto erano il blocco più insistente della sezione e
  // non dicevano niente al lettore. Ora il nome leggibile sta in prima riga, il codice
  // sotto in piccolo, e l'elenco si apre solo a chi lo chiede. L'indirizzo è la risposta
  // JSON dell'API CKAN, non una pagina: la riga piccola lo dice.
  must(elements.accountSourceLinks, "#account-source-links").innerHTML =
    `<details class="account-sources"><summary>${t`Le fonti di questa scheda`}</summary><ul>${accounts.source.datasets.map(source => `<li><a href="${escapeHtml(source.apiUrl)}" target="_blank" rel="noreferrer">${sourceLabels[source.role] ?? t`Fonte`} ↗</a><small>${t`scheda del dataset in formato JSON`} · ${escapeHtml(source.code)}</small></li>`).join("")}</ul></details>`;
  renderHeroIntro(ctx);
  renderInflationNote(ctx);
  renderSankey(ctx);
  renderHistory(ctx);
}

export function renderDriverPanel(ctx: AppContext): void {
  const { elements, state } = ctx;
  const accounts = must(state.accounts, "state-account.json");
  state.analysisYear = accounts.coverage.latestActualYear;
  const analysisYear = must(elements.analysisYear, "#analysis-year");
  analysisYear.innerHTML = [...accounts.series]
    .filter((item, index) => index > 0 && missionValue(item, "025") > 0)
    .reverse()
    .map(item => `<option value="${item.year}">${item.year}</option>`)
    .join("");
  analysisYear.value = String(state.analysisYear);
  must(elements.driverMeasure, "#driver-measure").value = state.driverMeasure;
  renderAnalyses(ctx);
}
