// La home: la risposta del conto dello Stato, il diagramma, il libro mastro del telefono, il
// dettaglio di una voce e "Un dato, tanti anni". Qui stanno anche i motori del cambiamento di
// /analisi, che usano le stesse righe del rendiconto.

import { symmetricLimit } from "../answer-bars.ts";
import { netGroupItems } from "./analyses.ts";
import { interestGapNote, missionValue, spendingMacroLabel } from "./budget.ts";
import type { AppContext } from "../context.ts";
import { budgetPathHtml } from "../budget-path.ts";
import { assertNever, must, mustBe, mustBeOneOf } from "../errors.ts";
import { glossaryLink } from "../glossary.ts";
import { accountCardFigure } from "../leads.ts";
import type {
  AccountAmounts,
  AccountDetailId,
  AccountDetailItem,
  AccountDetails,
  AccountMeasure,
  DriverMeasure,
  PlaygroundController,
  StateAccountRow
} from "../types.ts";
import { renderEchartsTimeLine, type TimeLinePoint } from "./charts.ts";
import { drawWhenEchartsArrives, echartsLibrary, echartsReady } from "../echarts.ts";
import type { EChartsGraphicText, EChartsInstance, EChartsItemStyle, EChartsLabel } from "../echarts.ts";
import {
  changePercent,
  countLabel,
  decimalFormatter,
  escapeHtml,
  escapeLabel,
  formatBillions,
  formatCompactMoney,
  formatPercent,
  MONEY_FORMATTERS,
  moneyAxis,
  numberArticle,
  shortLabel,
  tidyLabel
} from "./format.ts";
import { LANG, LOCALE_TAG, localHref, localized, t } from "./i18n.ts";
import { inflationRateBetween, realFactor, valueModeNote } from "./inflation.ts";
import { renderInflationNote } from "./inflation-note.ts";
import { balanceDirectionNote, isBalanceMeasure, shareOf } from "./state.ts";

// I colori dei grafici stanno nel blocco :root di styles.css e li legge theme.js: qui dentro non
// si scrive nessun esadecimale, così pagina e grafico non possono più scivolare l'uno dall'altro.
import { type SankeyRamp, siteTheme } from "../theme.ts";
import { canvasFont, chartName, chartNumber, chartTooltip } from "../chart-theme.ts";

// Sotto questa soglia il sankey passa a una geometria compatta che sta tutta nello schermo,
// invece di allargarsi oltre il bordo e costringere allo scroll orizzontale. È una decisione
// sulla finestra, quindi usa il punto di rottura del foglio (767/768px): prima era 760, e fra
// 761 e 767px il foglio mostrava già la versione del telefono mentre il grafico restava largo.
const compactSankeyQuery = window.matchMedia("(max-width: 767px)");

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
  // Che cosa misura il conto, detto per esteso: sono previsioni definitive (tetti di spesa ed entrate
  // attese), non pagamenti o incassi. Una crescita va letta come «autorizzate di più», non «spese di più».
  readonly basis: string;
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
          // Sul telefono il nome intero: va a capo in renderSankey invece di essere tagliato a 18 lettere.
          label: compactSankeyQuery.matches ? tidyLabel(child.label) : shortLabel(child.label, side === "destination" ? 47 : 31),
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
        label: compactSankeyQuery.matches ? tidyLabel(detail.label) : shortLabel(detail.label, 31),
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

// Una riga del libro mastro del telefono: la voce che apre (per le spese anche il codice del
// macroaggregato del rendiconto), il nome da leggere e la cifra.
interface LedgerRow {
  readonly id: AccountDetailId;
  readonly childCode: string | null;
  readonly label: string;
  readonly value: number;
}

// Un gruppo del libro mastro: il titolo, il totale, le righe e la riga di chiusura (la parte
// da finanziare o l'avanzo), che sta in fondo e non è una voce come le altre.
interface LedgerGroup {
  readonly label: string;
  readonly value: number;
  readonly previous: number | undefined;
  readonly items: readonly LedgerRow[];
  readonly tail: readonly LedgerRow[];
}

// Le voci di spesa che si vedono subito. Le spese sono divise nei sette macroaggregati del
// rendiconto (otto fino al 2007), dal più grande al più piccolo: le prime quattro fanno quasi
// tutta la spesa, e fra loro ci sono gli interessi sul debito; le altre sono voci piccole dal
// nome tecnico e stanno nell'elenco completo, dentro «Dettagli, metodo e fonte».
const LEDGER_VISIBLE_SPENDING = 4;

// Le spese dell'anno per macroaggregato, con i nomi in italiano corrente di budget.ts: sono le
// stesse righe (dopo il raccordo del portale, netGroupItems) che il dettaglio apre e che il
// diagramma disegna, quindi la cifra della riga è quella del dettaglio. Il dettaglio tiene il nome
// della riga come titolo e sotto quello del rendiconto («Nel rendiconto: …»). Se un anno non
// avesse il ripartito, restano le due voci di sempre.
function ledgerSpendingRows(selected: StateAccountRow): readonly LedgerRow[] {
  const groups = ["currentSpending", "capitalSpending"] as const;
  const rows = groups.flatMap(group =>
    netGroupItems(selected.details[group]).map(item => ({
      id: group,
      childCode: item.code,
      label: spendingMacroLabel(`${group}:${item.code}`) ?? tidyLabel(item.label),
      value: item.value
    }))
  );
  if (!rows.length)
    return [
      { id: "currentSpending", childCode: null, label: t`Spesa corrente`, value: selected.actual.currentSpending },
      { id: "capitalSpending", childCode: null, label: t`Spesa in conto capitale`, value: selected.actual.capitalSpending }
    ];
  return [...rows].sort((a, b) => b.value - a.value);
}

function renderAccountLedger(ctx: AppContext, selected: StateAccountRow, previous: StateAccountRow | null, total: number): void {
  const { elements, state } = ctx;
  const ledgerNode = document.querySelector("[data-account-ledger]");
  const fullNode = document.querySelector("[data-account-ledger-full]");
  if (!ledgerNode || !fullNode) return;
  const ledger = mustBe(ledgerNode, HTMLElement, "[data-account-ledger]");
  const full = mustBe(fullNode, HTMLElement, "[data-account-ledger-full]");
  // La riga che spiega le due cifre degli interessi sta nei dettagli a ogni larghezza.
  const interestNote = document.querySelector("[data-account-interest-note]");
  const publishedRow = state.accounts?.series.find(item => item.year === selected.year);
  if (interestNote) interestNote.textContent = (publishedRow && interestGapNote(publishedRow, formatBillions, "home", state.valueMode === "real")) ?? "";
  // Sul telefono l'elenco è il solo disegno del conto (D38): il pulsante «Apri il flusso completo»,
  // che apriva il diagramma di flusso come seconda divisione dello stesso totale, non c'è più. Su
  // schermo largo il disegno resta il diagramma, e l'elenco non si scrive.
  if (!compactSankeyQuery.matches) return;
  const values = selected.actual;
  const gap = Math.max(0, -values.netBalance);
  const surplus = Math.max(0, values.netBalance);
  // "Da finanziare" chiude la colonna delle entrate: senza quella riga le due colonne
  // non quadrano a vista e la barra più lunga delle entrate sembrava fermarsi all'80%
  // per un errore. Resta rossa, come nel diagramma di flusso, e non è un'entrata.
  const spending = ledgerSpendingRows(selected);
  const groups: readonly LedgerGroup[] = [
    {
      label: t`Entrate previste`,
      value: values.finalRevenue,
      previous: previous?.actual.finalRevenue,
      items: [
        { id: "taxRevenue", childCode: null, label: t`Entrate tributarie`, value: values.taxRevenue },
        { id: "otherRevenue", childCode: null, label: t`Altre entrate`, value: values.nonTaxRevenue + values.assetSaleRevenue }
      ],
      tail: gap ? [{ id: "financingGap", childCode: null, label: t`Da finanziare`, value: gap }] : []
    },
    {
      label: t`Spese autorizzate`,
      value: values.finalSpending,
      previous: previous?.actual.finalSpending,
      items: spending,
      tail: surplus ? [{ id: "surplus", childCode: null, label: t`Avanzo`, value: surplus }] : []
    }
  ];
  const items: LedgerRow[] = [];
  // La riga stessa è il pulsante (D38), con «% · €»: la quota sul totale del conto e gli euro.
  const rowMarkup = (item: LedgerRow, tail: boolean): string => {
    const index = items.push(item) - 1;
    const share = shareOf(item.value, total);
    const figure = share === null ? formatBillions(item.value) : `${decimalFormatter.format(share)}% · ${formatBillions(item.value)}`;
    // Una sola tinta per tutte le barre (il primario del sito), rossa solo per la parte
    // non coperta: le tinte chiare del sankey non arrivavano a 3:1 su un segno alto 6 px.
    return `<button type="button" data-ledger-row="${index}" data-account-id="${escapeHtml(item.id)}" data-child-code="${escapeHtml(item.childCode ?? "")}" aria-controls="sankey-detail"><span>${escapeHtml(item.label)} <b>${escapeHtml(figure)}</b></span><span class="account-ledger-bar${tail ? (item.id === "surplus" ? " surplus" : " uncovered") : ""}" aria-hidden="true"><i style="width:${share ?? 0}%"></i></span></button>`;
  };
  // In vista (D38): le quattro voci di spesa più grandi in un elenco solo, una riga sola per entrate e
  // «Da finanziare», l'invito a toccare. Il totale delle spese è la risposta in cima alla scheda.
  const coverage = shareOf(values.finalRevenue, values.finalSpending);
  const coverLine =
    gap > 0
      ? t`Le entrate previste coprono ${coverage === null ? t`una parte` : `${numberArticle(coverage)}${decimalFormatter.format(coverage)}%`} delle spese autorizzate: restano ${escapeHtml(formatBillions(gap))} “${glossaryLink("saldo-netto-da-finanziare", t`da finanziare`, LOCALE_TAG)}”.`
      : escapeHtml(t`Le entrate previste superano le spese autorizzate: l’avanzo è di ${formatBillions(surplus)}.`);
  // L'invito a toccare viene dopo l'elenco, non prima: le righe si leggono per prime.
  ledger.innerHTML =
    spending
      .slice(0, LEDGER_VISIBLE_SPENDING)
      .map(item => rowMarkup(item, false))
      .join("") +
    `<p class="account-ledger-cover">${coverLine}</p>` +
    `<p class="account-ledger-lead">${escapeHtml(t`Scegli una voce di spesa per vedere che cosa c’è dentro.`)}</p>`;
  // Nei dettagli l'elenco completo: le due colonne con i loro nomi e la variazione sull'anno prima, le
  // tre righe delle entrate e tutte le voci di spesa, senza un altro «apri».
  full.innerHTML =
    groups
      .map((group, groupIndex) => {
        const realNote = state.valueMode === "real" ? ` · ${t`al netto dell’inflazione`}` : "";
        // Una variazione sull'anno prima resta grigia, di qualunque segno: il colore non giudica
        // un cambiamento ordinario, la direzione la dicono il segno e la parola.
        const change = previous ? t`${formatPercent(changePercent(group.value, group.previous))} rispetto al ${previous.year}` + realNote : "";
        // Il denominatore delle barre è dichiarato una volta sola, sopra la prima colonna:
        // è il totale del conto, non il totale del gruppo, così le due colonne si confrontano.
        const base =
          groupIndex === 0
            ? `<p class="account-ledger-base">${escapeHtml(t`Barre in proporzione al totale del conto: le due colonne si leggono sulla stessa scala.`)}</p>`
            : "";
        return `<section class="account-ledger-group"><h3>${escapeHtml(group.label)} <strong>${escapeHtml(formatBillions(group.value))}</strong></h3><p class="account-ledger-change">${escapeHtml(change)}</p>${base}${group.items.map(item => rowMarkup(item, false)).join("")}${group.tail.map(item => rowMarkup(item, true)).join("")}</section>`;
      })
      .join("") +
    // Le due glosse portano al vocabolario, come la stessa frase sotto il diagramma su schermo largo.
    `<div class="account-ledger-balance"><p>${balanceNote(values)}</p></div>`;
  const openRow = (event: MouseEvent): void => {
    const row = mustBe(event.target, Element, "bersaglio del click sul libro mastro").closest("[data-ledger-row]");
    if (!row) return;
    const item = must(items[Number(mustBe(row, HTMLElement, "[data-ledger-row]").dataset["ledgerRow"])], "riga del libro mastro");
    openAccountDetail(ctx, item.id, item.childCode, null);
    must(elements.sankeyDetail, "#sankey-detail").scrollIntoView({ block: "start", behavior: "instant" });
    must(elements.detailClose, "#detail-close").focus({ preventScroll: true });
  };
  ledger.onclick = openRow;
  full.onclick = openRow;
}

// Che cosa vuol dire la riga di chiusura del conto: la differenza fra spese autorizzate ed
// entrate previste, che non è un'entrata e non diventa da sola nuovo debito; o l'avanzo. È
// markup: le due glosse portano al vocabolario (glossaryLink passa il testo da escapeHtml).
function balanceNote(values: AccountAmounts): string {
  return values.netBalance < 0
    ? t`“${glossaryLink("saldo-netto-da-finanziare", t`Da finanziare`, LOCALE_TAG)}” è la differenza tra ${glossaryLink("previsione-definitiva", t`spese autorizzate`, LOCALE_TAG)} ed entrate previste: non è un’entrata e non è automaticamente nuovo debito.`
    : escapeHtml(t`Le entrate previste superano le spese autorizzate: la differenza è l’avanzo.`);
}

// La risposta del conto (D38): la cifra delle spese autorizzate nell'anno scelto, con le entrate
// previste nella nota. Sono previsioni definitive di competenza, non pagamenti né incassi: l'etichetta
// dice «autorizzate» e la nota «previste». Con «Rivalutato a oggi» le cifre sono rivalutate, e la nota
// lo dice. La stessa funzione la scrive nell'HTML per la prima resa (scripts/build-leads.ts); qui si
// riscrive solo se cambia, così alla prima resa non si muove niente.
function renderAccountAnswer(ctx: AppContext, selected: StateAccountRow): void {
  const node = document.querySelector("[data-account-answer]");
  if (!node) return;
  const values = selected.actual;
  const revalued = ctx.state.valueMode === "real" && realFactor(ctx, selected.year) !== null ? t`importi rivalutati a euro ${ctx.state.inflationBaseYear}` : "";
  const figure = accountCardFigure(t, MONEY_FORMATTERS, selected.year, values.finalSpending, revalued);
  const parts: readonly (readonly [string, string])[] = [
    ["account-card-label", figure.label],
    ["account-card-value", figure.value]
  ];
  for (const [name, text] of parts) {
    const part = node.querySelector(`[data-lead="${name}"]`);
    if (part && part.textContent !== text) part.textContent = text;
  }
  // La spesa per abitante (scripts/build-leads.ts, spendingPerResident in leads.ts) è calcolata
  // sull'ultimo anno e in euro come pubblicati: con un altro anno o con «Rivalutato a oggi» la riga
  // direbbe una cifra di un'altra base, quindi si nasconde.
  const perResident = node.querySelector("[data-lead='account-per-head']");
  if (perResident instanceof HTMLElement) {
    const latestYear = ctx.state.accounts?.series.at(-1)?.year;
    perResident.hidden = selected.year !== latestYear || ctx.state.valueMode === "real";
  }
  // La nota della rivalutazione: c'è solo con «Rivalutato a oggi», e nascosta non tiene spazio.
  const valueNote = node.querySelector("[data-account-value-note]");
  if (valueNote instanceof HTMLElement) {
    if (valueNote.textContent !== figure.note) valueNote.textContent = figure.note;
    valueNote.hidden = figure.note === "";
  }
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
  const sourceItems = expandedSankeyItems(
    ctx,
    [
      { id: "taxRevenue", label: t`Entrate tributarie`, value: values.taxRevenue, color: siteTheme().sankey.node.taxRevenue },
      { id: "otherRevenue", label: t`Altre entrate`, value: values.nonTaxRevenue + values.assetSaleRevenue, color: siteTheme().sankey.node.otherRevenue },
      ...(financingGap ? [{ id: "financingGap" as const, label: t`Da finanziare`, value: financingGap, color: siteTheme().sankeyGap }] : [])
    ],
    selected,
    "source"
  );
  const destinationItems = expandedSankeyItems(
    ctx,
    [
      { id: "currentSpending", label: t`Spesa corrente`, value: values.currentSpending, color: siteTheme().sankey.node.currentSpending },
      { id: "capitalSpending", label: t`Spesa in conto capitale`, value: values.capitalSpending, color: siteTheme().sankey.node.capitalSpending },
      ...(surplus ? [{ id: "surplus" as const, label: t`Avanzo`, value: surplus, color: siteTheme().sankey.node.surplus }] : [])
    ],
    selected,
    "destination"
  );
  const maximumItems = Math.max(sourceItems.length, destinationItems.length);
  const compact = compactSankeyQuery.matches;
  renderAccountAnswer(ctx, selected);
  renderAccountLedger(ctx, selected, previous, total);
  const container = elements.accountSankey;
  if (!container) return;
  const library = echartsLibrary();
  if (!library) {
    drawWhenEchartsArrives(container, () => {
      renderSankey(ctx);
    });
    return;
  }
  if (!compact) {
    const chart: EChartsInstance<SankeyDatum> =
      library.getInstanceByDom<SankeyDatum>(container) ?? library.init<SankeyDatum>(container, null, { renderer: "svg" });
    const theme = siteTheme();
    // Il diagramma si disegna solo su schermo largo (sul telefono il conto è l'elenco, D38): il nome
    // sta su una riga, e la cifra sotto.
    const labelWidth = 175;
    const lineHeight = 16;
    const floorHeight = 34;
    // L'altezza cresce con le corsie del drill-down, così le etichette non si accavallano.
    const containerHeight = Math.max(500, maximumItems * 48 + 130);
    container.style.height = `${containerHeight}px`;
    // Una voce piccolissima diventerebbe una striscia di pochi pixel con l'etichetta sopra
    // quella accanto: nel layout ogni voce vale almeno quanto serve a un'altezza leggibile.
    // Etichette e tooltip mostrano sempre il valore vero (_meta.value), non quello del layout.
    const usableHeight = containerHeight - 30 - 16 * Math.max(0, maximumItems - 1);
    const layoutFloor = (total * floorHeight) / usableHeight;
    const layoutValue = (item: SankeyItem): number => Math.max(item.value, layoutFloor, 1);
    // Il nome dice l'anno e i tasti a ogni disegno: scritto una volta sola, al primo, il cambio d'anno
    // lo riscriveva senza i tasti.
    container.setAttribute(
      "aria-label",
      t`Flusso dalle entrate alle spese dello Stato nel ${selected.year}. Frecce per scorrere le voci, Invio per aprire il dettaglio.`
    );
    chart.resize();
    // Il nome della voce in Titillium 700, la cifra sotto in Titillium 600 come le colonne di valori:
    // prima tutte e due le righe finivano nel carattere di ripiego del browser.
    const nodeLabel = (side: SankeySide): EChartsLabel => ({
      position: side === "source" ? "left" : "right",
      ...chartName(theme, true),
      lineHeight,
      width: labelWidth,
      overflow: "truncate",
      formatter: (params: SankeyLabelParams): string => `${params.data._meta.label}\n{value|${formatBillions(params.data._meta.value)}}`,
      rich: { value: chartNumber(theme, true, theme.sankey.note) }
    });
    const itemStyleFor = (item: SankeyItem): EChartsItemStyle =>
      item.leafCode !== undefined && item.leafCode === state.accountLeaf
        ? { color: item.color, borderColor: theme.selected, borderWidth: theme.chart.ring }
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
        itemStyle: { color: theme.surfaceDark },
        label: {
          // Il nodo centrale è largo pochi pixel: la scritta sta in una scatola scura tutta sua,
          // così resta leggibile anche sopra i flussi chiari. Stesso testo a 12px e stesso raggio
          // del resto del sito (prima 15px e 12px di raggio, gli unici).
          position: "inside",
          ...chartName(theme, true, theme.onDark),
          lineHeight: 16,
          backgroundColor: theme.surfaceDark,
          padding: [10, 14],
          borderRadius: theme.chart.radius,
          // Il numero al centro è il massimo fra entrate previste e spese autorizzate, cioè
          // tutto quello che attraversa il conto: ripetere qui il nome del grafico lo faceva
          // sembrare un terzo totale, uguale alla tessera "Spese autorizzate" ma con altro nome.
          formatter: () => `${t`Quanto passa\ndal conto`}\n{value|${formatBillions(total)}}`,
          rich: { value: chartNumber(theme, true, theme.onDarkAccent) }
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
        lineStyle: { color: item.color, opacity: theme.chart.linkOpacity },
        _meta: item
      })),
      ...destinationItems.map((item, position) => ({
        source: "centro",
        target: `d${position}`,
        value: layoutValue(item),
        lineStyle: { color: item.color, opacity: theme.chart.linkOpacity },
        _meta: item
      }))
    ];
    const columnTitle = (text: string, align: "left" | "right" | "center"): EChartsGraphicText => ({
      type: "text",
      top: 2,
      ...(align === "left" ? { left: 4 } : align === "right" ? { right: 4 } : { left: "center" }),
      // Il grigio più chiaro di prima, a 8-10px, dava 3,3:1 sul fondo carta: sono i testi che
      // spiegano la grammatica del disegno, quindi passano al grigio dei testi secondari (--muted).
      style: { text, fill: theme.muted, font: canvasFont(theme, true) },
      silent: true
    });
    chart.setOption(
      {
        animation: false,
        // "Da dove arrivano / dove vanno" al presente faceva credere a soldi già incassati e
        // già usciti: sono previsioni definitive di competenza.
        graphic: [columnTitle(t`Entrate previste`, "left"), columnTitle(t`Conto dello Stato`, "center"), columnTitle(t`Spese autorizzate`, "right")],
        tooltip: {
          ...chartTooltip(theme, "item"),
          formatter: (params: SankeyDataParams): string => {
            const meta = params.data?._meta;
            return meta ? `${escapeLabel(meta.fullLabel ?? meta.label)}: ${formatBillions(meta.value)}` : "";
          }
        },
        series: [
          {
            type: "sankey",
            left: 190,
            right: 200,
            top: 20,
            bottom: 10,
            nodeWidth: 18,
            nodeGap: 16,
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
    // Il valore del cursore c'è da subito, non solo dal primo tasto: un role="slider" senza
    // aria-valuenow è un cursore senza posizione per il lettore di schermo.
    const describeSankeyNode = (position: number): number | null => {
      const keyboard = ctx.sankeyKeyboard.get(container);
      if (!keyboard?.nodes.length) return null;
      const focusIndex = Math.min(Math.max(position, 0), keyboard.nodes.length - 1);
      keyboard.focus = focusIndex;
      const entry = must(keyboard.nodes[focusIndex], "voce del diagramma di flusso");
      // Un cursore e non un'immagine: un lettore di schermo in modalità lettura tiene le frecce per sé
      // davanti a role="img", e il cambio di etichetta su un'immagine non sempre viene letto. Il
      // nome resta fisso, la voce scelta è il valore (HIG Charts, «Make an interactive chart easy to
      // navigate when using keyboard commands»).
      container.setAttribute("aria-valuemax", String(keyboard.nodes.length));
      container.setAttribute("aria-valuenow", String(focusIndex + 1));
      container.setAttribute("aria-valuetext", `${tidyLabel(entry.meta.fullLabel ?? entry.meta.label)}: ${formatBillions(entry.meta.value)}`);
      return entry.dataIndex;
    };
    const focusSankeyNode = (position: number): void => {
      const dataIndex = describeSankeyNode(position);
      if (dataIndex === null) return;
      chart.dispatchAction({ type: "downplay", seriesIndex: 0 });
      chart.dispatchAction({ type: "highlight", seriesIndex: 0, dataIndex });
    };
    if (!sankeyBound) {
      container.tabIndex = 0;
      container.setAttribute("role", "slider");
      container.setAttribute("aria-valuemin", "1");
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
    else describeSankeyNode(ctx.sankeyKeyboard.get(container)?.focus ?? 0);
  }
  must(elements.accountEdition, "#account-edition").textContent = t`Rendiconto ${selected.year}`;
  const sankeyBack = must(elements.sankeyBack, "#sankey-back");
  sankeyBack.hidden = !state.accountDetail;
  sankeyBack.textContent = detailStepsBack(ctx) ? t`← Torna alle categorie` : t`× Chiudi dettaglio`;
  const realMode = state.valueMode === "real";
  const revaluedNote = realMode ? ` ${t`Importi rivalutati a euro ${state.inflationBaseYear}.`}` : "";
  must(elements.sankeySummary, "#sankey-summary").textContent =
    `${t`Nel ${selected.year}, ${formatBillions(values.finalRevenue)} di entrate finali e ${formatBillions(financingGap)} da finanziare coprono ${formatBillions(values.finalSpending)} di spese finali.`}${revaluedNote}`;

  // Sotto il diagramma, al posto delle tre tessere che ripetevano le cifre della frase in cima,
  // la sola cosa che il diagramma non dice: che cos'è «Da finanziare». Sul telefono la stessa
  // frase chiude l'elenco, e questa riga compare solo su schermo largo (styles.css).
  const flowNote = document.querySelector("[data-account-flow-note]");
  if (flowNote) flowNote.innerHTML = balanceNote(values);
  if (state.accountDetail) renderAccountDetail(ctx, state.accountDetail);
  syncBudgetPath(ctx);
}

// La striscia «Il bilancio in 4 domande» in fondo alla scheda dei conti: la home è il capitolo 1
// (le entrate), e diventa il capitolo 3 quando è aperta la voce «Da finanziare», che è la tappa
// del percorso (/?detail=financingGap). La copia nell'HTML dice capitolo 1; qui la si riscrive
// solo quando il capitolo cambia, dalla stessa funzione che l'ha scritta (src/site/budget-path.ts).
function syncBudgetPath(ctx: AppContext): void {
  const strip = document.querySelector("[data-budget-path]");
  if (!(strip instanceof HTMLElement)) return;
  const current = ctx.state.accountDetail === "financingGap" ? "gap" : "revenue";
  if (strip.dataset["budgetPath"] === current) return;
  strip.outerHTML = budgetPathHtml(t, LANG, current);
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
    axis: moneyAxis(points.map(point => point.value)),
    zeroBased: false,
    money: true,
    ariaTitle: t`Andamento di ${config.label}`,
    // Senza onSelectYear tutto il blocco tastiera di renderEchartsTimeLine (tabIndex,
    // frecce, Home/End, Maiusc+frecce per il confronto, Esc) resta spento: il grafico
    // sarebbe governabile solo con un puntatore, mentre il gemello storico no.
    onSelectYear: year => {
      if (state.accountYear === year) return;
      state.accountYear = year;
      must(elements.accountYear, "#account-year").value = String(year);
      renderSankey(ctx);
      renderHistory(ctx);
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
  // Il macroaggregato di spesa ha nell'elenco del telefono il nome in italiano corrente di
  // budget.ts («Interessi e oneri sul debito»): il titolo del dettaglio resta quello che il lettore
  // ha toccato, e sotto c'è il nome del rendiconto («Oneri del debito pubblico»), come nella
  // ricevuta delle tasse. Le missioni (un livello sotto) hanno già il nome ufficiale.
  const plainLabel =
    state.accountChild !== null && state.accountLeaf === null && state.accountChild.parentId === id
      ? spendingMacroLabel(`${id}:${state.accountChild.code}`)
      : undefined;
  const officialLine = plainLabel ? `<p>${t`Nel rendiconto: “${escapeLabel(config.label)}”`}</p>` : "";
  must(elements.detailCopy, "#detail-copy").innerHTML = `
    <p class="detail-kicker">${t`${row.year} · rendiconto`}</p>
    <h3>${escapeLabel(plainLabel ?? config.label)}</h3>
    ${officialLine}
    <strong>${hasValue ? escapeHtml(formatBillions(value)) : t`Dato non disponibile`}</strong>
    <p>${escapeLabel(config.description)}</p>
    <div class="detail-change"><span>${t`Dal ${firstRow.year} al ${row.year}`}${realSuffix}</span><b>${hasValue ? `${escapeHtml(formatBillions(value - firstValue, { signed: true }))} · ${escapeHtml(formatPercent(changePercent(value, firstValue)))}` : t`Nessun dato per il ${row.year}`}</b></div>
    ${source ? `<a href="${escapeHtml(source.apiUrl)}" target="_blank" rel="noreferrer">${t`Apri i dati MEF`} ↗</a>` : ""}
    ${/debito/i.test(config.label) ? `<p class="detail-next"><a href="${localHref("/debito-pubblico")}">${t`Questo è il costo di un anno solo. Quanto debito abbiamo in tutto?`} →</a></p>` : ""}
  `;
  const detailClose = must(elements.detailClose, "#detail-close");
  const stepsBack = detailStepsBack(ctx);
  detailClose.textContent = stepsBack ? "←" : "×";
  detailClose.setAttribute("aria-label", stepsBack ? t`Torna al livello precedente` : t`Chiudi approfondimento`);
  renderDetailChart(ctx, config);
  must(elements.detailChartSummary, "#detail-chart-summary").textContent = hasValue
    ? `${config.label}: ${t`${formatBillions(firstValue)} nel ${firstRow.year} e ${formatBillions(value)} nel ${row.year}, una variazione di ${formatBillions(value - firstValue, { signed: true })}.`}`
    : `${config.label}: ${t`serie disponibile dal ${firstRow.year}; dato non disponibile per il ${row.year}.`}`;
  // La nota di confine vale su tutte le viste, anche su "Da finanziare" e "Conto dello
  // Stato" dove non c'è un ripartito: sono proprio le due voci che si leggono come soldi
  // spesi e soldi mancati davvero, quindi la nota lì serve di più, non di meno.
  const aggregate = breakdownItems.find(isAggregateRow);
  const breakdownGroup = breakdownKey(id);
  const missingSourceValues =
    breakdownGroup !== null &&
    state.accountChild?.parentId === id &&
    row.deepDetailsUnavailable?.[breakdownGroup]?.[state.accountChild.code] === "missing-source-values";
  const boundaryNote = [
    missingSourceValues ? t`Dettaglio non disponibile: il file MEF contiene importi mancanti. Il totale della voce resta quello pubblicato.` : "",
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

// Il dettaglio di una sotto-voce torna al livello sopra solo se il lettore l'ha attraversato, cioè
// quando ci è arrivato dal diagramma, cioè sul computer. Sul telefono,
// dall'elenco, una riga di spesa apre direttamente la sua voce: il livello sopra (spesa corrente o
// in conto capitale) l'elenco non lo mostra, e tornarci voleva due tocchi per chiudere.
function detailStepsBack(ctx: AppContext): boolean {
  return ctx.state.accountChild !== null && !compactSankeyQuery.matches;
}

export function closeAccountDetail(ctx: AppContext): void {
  const { elements, state } = ctx;
  const url = new URL(window.location.href);
  if (detailStepsBack(ctx)) {
    state.accountChild = null;
    state.accountLeaf = null;
    url.searchParams.delete("child");
    url.searchParams.delete("leaf");
    window.history.replaceState(null, "", url);
    renderSankey(ctx);
    return;
  }
  const closedDetail = state.accountDetail;
  const closedChild = state.accountChild?.code ?? "";
  state.accountDetail = null;
  state.accountChild = null;
  state.accountLeaf = null;
  must(elements.sankeyDetail, "#sankey-detail").hidden = true;
  renderSankey(ctx);
  url.searchParams.delete("detail");
  url.searchParams.delete("child");
  url.searchParams.delete("leaf");
  window.history.replaceState(null, "", url);
  // Chiuso il dettaglio, il fuoco torna sulla riga dell'elenco che l'aveva aperto: il pulsante
  // di chiusura sparisce con il pannello, e senza questo il lettore da tastiera ripartirebbe da capo.
  const row = closedDetail ? document.querySelector(`[data-ledger-row][data-account-id="${closedDetail}"][data-child-code="${closedChild}"]`) : null;
  if (row instanceof HTMLElement && row.offsetParent !== null) row.focus();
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
    axis: moneyAxis(points.map(point => point.value)),
    zeroBased: false,
    dark: true,
    money: true,
    ariaTitle: `${localized(measure.label)}: ${t`andamento dal ${firstRow.year} al ${lastRow.year}`}`,
    onSelectYear: year => {
      state.accountYear = year;
      must(elements.accountYear, "#account-year").value = String(year);
      renderSankey(ctx);
      renderHistory(ctx);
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
        ? t`scarto di ${formatCompactMoney(Math.abs(budgetDelta))}, sotto la soglia di 50\u00a0milioni che usiamo noi`
        : t`previsione definitiva meno legge di bilancio`;
  const publishedNote = state.valueMode === "real" ? t`rendiconto MEF · in euro ${state.inflationBaseYear}` : t`rendiconto MEF, competenza`;
  // Un valore sotto zero (il saldo netto, il saldo primario, il risparmio pubblico di molti anni)
  // si scrive col meno vero, con la parola «sotto zero» e nel rosso del negativo (styles.css).
  const selectedValue = row.actual[measure.id];
  const belowZero = selectedValue < 0;
  must(elements.historyComparison, "#history-comparison").innerHTML = `
    <div><span>${t`${row.year}, previsione definitiva`}</span><b${belowZero ? ' class="is-negative"' : ""}>${escapeHtml(formatBillions(selectedValue))}</b><small>${belowZero ? `${t`sotto zero`} · ` : ""}${publishedNote}</small></div>
    <div><span>${t`Rispetto al ${previousYearLabel}`}</span><b>${yearDeltaText}</b><small>${yearCompareNote}</small></div>
    <div><span>${t`Rispetto alla legge`}</span><b>${budgetDeltaText}</b><small>${budgetNote}</small></div>
    <p class="history-comparison-note">${t`I due confronti sono calcoli del portale sulle cifre del rendiconto: differenza con l’anno prima e con la legge di bilancio.`}</p>
  `;
}

const SPENDING_GROUPS = ["currentSpending", "capitalSpending"] as const;

const DRIVER_MEASURE_CONFIG = {
  finalSpending: {
    label: t`Spese finali`,
    basis: t`Spese finali autorizzate`,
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
    basis: t`Entrate finali previste`,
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

// Ogni riga condivide una scala simmetrica: zero resta zero, anche per una variazione minima.
export function driverBarsMarkup(displayedDrivers: readonly DriverChange[]): string {
  const limit = symmetricLimit(displayedDrivers.map(item => item.delta));
  const rows = displayedDrivers
    .map(item => {
      const percent = changePercent(item.currentValue, item.previousValue);
      const width = (Math.abs(item.delta) / limit) * 50;
      return `
      <li title="${escapeLabel(item.label)}">
        <div class="driver-row"><span>${escapeLabel(item.label)}</span><b>${escapeHtml(formatBillions(item.delta, { signed: true }))}</b><small>${isFiniteNumber(percent) ? t`${escapeHtml(formatPercent(percent))} sulla voce` : t`base precedente non confrontabile`}</small></div>
        <div class="driver-track" aria-hidden="true"><i class="${item.delta >= 0 ? "positive" : "negative"}" style="width:${width}%"></i></div>
      </li>`;
    })
    .join("");
  const axis = moneyAxis([limit]);
  const tick = axis.tick(limit);
  return (
    rows +
    `<li class="driver-axis"><div class="chart-scale"><p class="chart-axis-title">${t`Variazione rispetto all’anno di confronto (${axis.unit})`}</p><p class="bar-scale" aria-hidden="true"><span>−${tick}</span><span>0</span><span>${tick}</span></p></div></li>`
  );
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
  const direction = totalDelta >= 0 ? t`aumentate` : t`diminuite`;
  const inflationRate = state.valueMode === "real" ? inflationRateBetween(ctx, previous.year, row.year) : null;
  const inflationNote = isFiniteNumber(inflationRate)
    ? t` Tra il ${previous.year} e il ${row.year} i prezzi sono ${inflationRate >= 0 ? t`saliti` : t`scesi`} del ${decimalFormatter.format(Math.abs(inflationRate))}% (indice ISTAT): i valori qui sotto sono già rivalutati a euro di oggi, per confrontare a parità di potere d’acquisto.`
    : "";

  must(elements.driverExplanation, "#driver-explanation").textContent =
    t`${config.basis} ${direction} di ${formatBillions(Math.abs(totalDelta))} nella previsione definitiva. Le barre mostrano quali voci hanno spinto il cambiamento in alto o in basso.${inflationNote}`;
  must(elements.driverSummary, "#driver-summary").innerHTML = `
    <div><span>${t`${row.year}, previsione definitiva`}</span><b>${escapeHtml(formatBillions(total))}</b><small>${escapeHtml(config.basis.toLocaleLowerCase(LANG))}</small></div>
    <div><span>${t`Rispetto al ${previous.year}`}</span><b>${escapeHtml(formatBillions(totalDelta, { signed: true }))}</b><small>${escapeHtml(formatPercent(changePercent(total, previousTotal)))}</small></div>
    <div><span>${t`Impatto maggiore`}</span><b>${escapeHtml(formatBillions(largest.delta, { signed: true }))}</b><small>${escapeLabel(largest.label)}</small></div>
  `;
  must(elements.driverList, "#driver-list").innerHTML = driverBarsMarkup(displayedDrivers);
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

export function renderAccounts(ctx: AppContext): void {
  const { elements, state } = ctx;
  const accounts = must(state.accounts, "state-account.json");
  state.accountYear = accounts.coverage.latestActualYear;
  const parameters = new URLSearchParams(window.location.search);
  const requestedDetail = parameters.get("detail");
  const requestedChild = parameters.get("child");
  const requestedLeaf = parameters.get("leaf");
  if (isAccountDetailId(requestedDetail)) {
    state.accountDetail = requestedDetail;
    if (requestedChild) {
      state.accountChild = { parentId: requestedDetail, code: requestedChild };
      state.accountLeaf = requestedLeaf;
    }
  }
  const accountYear = must(elements.accountYear, "#account-year");
  accountYear.innerHTML = [...accounts.series]
    .reverse()
    .map(item => `<option value="${item.year}">${item.year}</option>`)
    .join("");
  accountYear.value = String(state.accountYear);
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
    `<div class="account-sources"><p>${t`Le fonti di questa scheda`}</p><ul>${accounts.source.datasets.map(source => `<li><a href="${escapeHtml(source.apiUrl)}" target="_blank" rel="noreferrer">${sourceLabels[source.role] ?? t`Fonte`} ↗</a><small>${t`scheda del dataset in formato JSON`} · ${escapeHtml(source.code)}</small></li>`).join("")}</ul></div>`;
  renderInflationNote(ctx);
  renderSankey(ctx);
  renderHistory(ctx);
  // Un link che apre una voce (/?detail=currentSpending) porta alla voce: prima il dettaglio si
  // apriva ma la pagina restava in cima, sotto il carosello, e chi seguiva il link non lo vedeva.
  // Il carosello tiene già il suo posto prima di riempirsi, quindi l'arrivo non si sposta dopo.
  // Il dettaglio si apre solo quando il conto si disegna, cioè dopo l'arrivo della libreria dei
  // grafici (renderSankey aspetta echartsReady anche sul telefono): se a questo punto è ancora chiuso,
  // lo scorrimento aspetta la stessa promessa, che risolve dopo il disegno chiesto prima. E aspetta
  // anche due fotogrammi: la voce che si apre sotto lo schermo e lo scorrimento nello stesso
  // fotogramma contavano come spostamento della pagina (0,57 a 390px, misurato), separati no.
  if (isAccountDetailId(requestedDetail)) {
    const detail = must(elements.sankeyDetail, "#sankey-detail");
    const scrollToDetail = (): void => {
      if (!detail.hidden) detail.scrollIntoView({ block: "start", behavior: "instant" });
    };
    if (detail.hidden)
      void echartsReady().then(() =>
        requestAnimationFrame(() => {
          requestAnimationFrame(scrollToDetail);
        })
      );
    else scrollToDetail();
  }
}

export function renderDriverPanel(ctx: AppContext): void {
  const { elements, state } = ctx;
  const accounts = must(state.accounts, "state-account.json");
  state.analysisYear = accounts.coverage.latestActualYear;
  const analysisYear = must(elements.analysisYear, "#analysis-year");
  analysisYear.innerHTML = [...accounts.series]
    .filter((item, index) => {
      const value = missionValue(item, "025");
      return index > 0 && value !== null && value > 0;
    })
    .reverse()
    .map(item => `<option value="${item.year}">${item.year}</option>`)
    .join("");
  analysisYear.value = String(state.analysisYear);
  must(elements.driverMeasure, "#driver-measure").value = state.driverMeasure;
  renderAnalyses(ctx);
}

// Gli insiemi chiusi dei due menu a tendina di questo modulo, per restringerne il valore senza
// asserzioni.
const ACCOUNT_MEASURES = ["finalRevenue", "finalSpending", "netBalance", "primaryBalance", "publicSaving"] as const satisfies readonly AccountMeasure[];
const DRIVER_MEASURES = ["finalSpending", "finalRevenue"] as const satisfies readonly DriverMeasure[];

// Questo modulo arriva con import() solo sulla home e su /analisi: app.ts non lo importa più, e il
// ridisegno condiviso (tema, «Rivalutato a oggi») e i comandi passano da questi due pannelli, che la
// pagina registra in ctx.playgrounds appena il modulo arriva. Il conto dello Stato della home:
// ridisegno del diagramma e dello storico, e i suoi comandi.
export function createAccountsController(ctx: AppContext): PlaygroundController {
  const { elements, state } = ctx;
  return {
    render: () => {
      renderSankey(ctx);
      renderHistory(ctx);
    },
    bind: () => {
      bindHomeMedia(ctx);
      // Il click sui nodi/flussi del sankey passa dagli eventi ECharts (in renderSankey).
      must(elements.sankeyBack, "#sankey-back").addEventListener("click", () => {
        closeAccountDetail(ctx);
      });
      must(elements.detailClose, "#detail-close").addEventListener("click", () => {
        closeAccountDetail(ctx);
      });
      const accountYear = must(elements.accountYear, "#account-year");
      accountYear.addEventListener("change", () => {
        state.accountYear = Number(accountYear.value);
        renderSankey(ctx);
        renderHistory(ctx);
      });
      elements.inflationPanelClose?.addEventListener("click", () => {
        state.inflationPanelDismissed = true;
        renderInflationNote(ctx);
      });
      const historyMeasure = must(elements.historyMeasure, "#history-measure");
      historyMeasure.addEventListener("change", () => {
        state.historyMeasure = mustBeOneOf(historyMeasure.value, ACCOUNT_MEASURES, "#history-measure");
        renderHistory(ctx);
      });
      // Il grafico storico è gestito da ECharts: selezione anno via updateAxisPointer.
    }
  };
}

// Il pannello dei movimenti di /analisi (non pubblicata).
export function createDriversController(ctx: AppContext): PlaygroundController {
  const { elements, state } = ctx;
  return {
    render: () => {
      renderDriverPanel(ctx);
    },
    bind: () => {
      const analysisYear = must(elements.analysisYear, "#analysis-year");
      analysisYear.addEventListener("change", () => {
        state.analysisYear = Number(analysisYear.value);
        state.driverCompareYear = null;
        renderAnalyses(ctx);
      });
      const analysisCompareYear = must(elements.analysisCompareYear, "#analysis-compare-year");
      analysisCompareYear.addEventListener("change", () => {
        state.driverCompareYear = analysisCompareYear.value ? Number(analysisCompareYear.value) : null;
        renderAnalyses(ctx);
      });
      const driverMeasure = must(elements.driverMeasure, "#driver-measure");
      driverMeasure.addEventListener("change", () => {
        state.driverMeasure = mustBeOneOf(driverMeasure.value, DRIVER_MEASURES, "#driver-measure");
        renderAnalyses(ctx);
      });
    }
  };
}
