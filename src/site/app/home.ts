// La home: il diagramma del conto dello Stato, il libro mastro con le quattro righe, il
// dettaglio di una voce, "Un dato, tanti anni", i motori del cambiamento e le anomalie.

import { netGroupItems } from "./analyses.ts";
import { SPENDING_MACRO_LABELS, executionTotals, missionValue } from "./budget.ts";
import { renderEchartsTimeLine } from "./charts.ts";
import { elements } from "./dom.ts";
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
import { BALANCE_MEASURES, balanceChangeNote, balanceDirectionNote, shareOf, state } from "./state.ts";

// I colori dei grafici stanno nel blocco :root di styles.css e li legge theme.js: qui dentro non
// si scrive nessun esadecimale, cosi' pagina e grafico non possono piu' scivolare l'uno dall'altro.
import { THEME } from "../theme.ts";

// Sotto questa soglia il sankey passa a una geometria compatta che sta tutta nello schermo,
// invece di allargarsi oltre il bordo e costringere allo scroll orizzontale.
const compactSankeyQuery = window.matchMedia("(max-width: 760px)");

function expandedSankeyItems(items, selected, side) {
  // Quattro gradini per famiglia, tutti sopra 3:1 sul fondo var(--card): la scala lunga
  // arrivava a toni quasi bianchi (1,3:1) proprio sulle voci più piccole, che il pavimento del
  // layout disegna già larghe. Il colore non porta informazione, l'identità della voce sta
  // nell'etichetta accanto al nodo, quindi i toni si riciclano. Le tinte stanno in :root.
  const palettes = THEME.sankey.ramp;
  return items.flatMap(item => {
    if (item.id !== state.accountDetail || !selected.details?.[item.id]) return item;
    return compactBreakdown(netGroupItems(selected.details[item.id])).flatMap((detail, index) => {
      const rawChildren = selected.deepDetails?.[item.id]?.[detail.code];
      const children = rawChildren ? netGroupItems(rawChildren) : rawChildren;
      const drillThisNode = state.accountChild?.parentId === item.id && state.accountChild.code === detail.code && children?.length;
      if (drillThisNode)
        return children.map((child, childIndex) => ({
          id: item.id,
          childCode: detail.code,
          leafCode: child.code,
          label: shortLabel(child.label, compactSankeyQuery.matches ? 18 : side === "destination" ? 47 : 31),
          fullLabel: child.label,
          value: child.value,
          color: palettes[item.id]?.[childIndex % palettes[item.id].length] ?? item.color,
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
        color: palettes[item.id]?.[index % palettes[item.id].length] ?? item.color,
        expanded: true,
        depth: 1,
        side
      };
    });
  });
}

// La frase sotto il titolo: prima le cifre autorizzate (subito disponibili), poi, appena
// arrivano i capitoli del rendiconto (analyses.json), anche i soldi mossi davvero.
export function renderHeroIntro() {
  if (!elements.heroIntro) return;
  const latest = state.accounts.series.at(-1);
  const missing = Math.max(0, -latest.actual.netBalance);
  const authorised =
    missing > 0
      ? t`Nel ${latest.year} il bilancio dello Stato autorizzava ${formatBillions(latest.actual.finalSpending)} di spese a fronte di ${formatBillions(latest.actual.finalRevenue)} di entrate previste: ${formatBillions(missing)} da finanziare.`
      : t`Nel ${latest.year} il bilancio dello Stato prevedeva ${formatBillions(latest.actual.finalRevenue)} di entrate e autorizzava ${formatBillions(latest.actual.finalSpending)} di spese.`;
  const execution = state.analyses?.budgetExecution.find(row => row.year === latest.year);
  const collection = state.analyses?.revenueCollection.find(row => row.year === latest.year);
  let moved = "";
  if (execution && collection) {
    const spent = executionTotals(execution, true);
    const collected = executionTotals(collection, false);
    moved = ` ${t`Alla fine ne sono usciti davvero ${formatBillions(spent.paidCompetence + spent.paidResiduals)} e ne sono entrati ${formatBillions(collected.collected)}.`}`;
  }
  elements.heroIntro.textContent = `${authorised}${moved} ${t`Qui vedi da dove arrivano quei soldi e dove finiscono, voce per voce.`}`;
}

function renderAccountLedger(selected, previous, sourceItems, destinationItems, total) {
  const ledger = document.querySelector("[data-account-ledger]");
  if (!ledger) return;
  const toggle = document.querySelector("[data-flow-toggle]");
  ledger.closest(".sankey-shell").classList.toggle("show-full-flow", state.accountFlowOpen);
  toggle.textContent = state.accountFlowOpen ? t`Torna all’elenco` : t`Vedi il flusso completo`;
  toggle.setAttribute("aria-expanded", String(state.accountFlowOpen));
  toggle.onclick = () => {
    state.accountFlowOpen = !state.accountFlowOpen;
    renderSankey();
  };
  if (!compactSankeyQuery.matches || state.accountFlowOpen) return;
  const values = selected.actual;
  const gap = Math.max(0, -values.netBalance),
    surplus = Math.max(0, values.netBalance);
  // "Da finanziare" chiude la colonna delle entrate: senza quella riga le due colonne
  // non quadrano a vista e la barra più lunga delle entrate sembrava fermarsi all'80%
  // per un errore. Resta rossa, come nel diagramma di flusso, e non è un'entrata.
  const groups = [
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
  const items = [];
  const rowMarkup = (item, tail) => {
    const index = items.push(item) - 1;
    const share = shareOf(item.value, total);
    const shareText = share === null ? "" : ` · ${decimalFormatter.format(share)}%`;
    // Una sola tinta per tutte le barre (il verde del sito), rossa solo per la parte
    // non coperta: le tinte chiare del sankey non arrivavano a 3:1 su un segno alto 6 px.
    return `<button type="button" data-ledger-row="${index}" data-account-id="${escapeHtml(item.id)}" aria-controls="sankey-detail"><span>${escapeHtml(item.fullLabel ?? item.label)} <b>${escapeHtml(formatBillions(item.value))}${escapeHtml(shareText)}</b></span><span class="account-ledger-bar${tail ? (item.id === "surplus" ? " surplus" : " uncovered") : ""}" aria-hidden="true"><i style="width:${share === null ? 0 : share}%"></i></span><span class="account-ledger-action">${tail ? t`Come si calcola` : t`Vedi dettaglio`} <i aria-hidden="true">→</i></span></button>`;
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
  ledger.onclick = event => {
    const row = event.target.closest("[data-ledger-row]");
    if (!row) return;
    const item = items[Number(row.dataset.ledgerRow)];
    openAccountDetail(item.id, item.childCode ?? null, item.leafCode ?? null);
    elements.sankeyDetail.scrollIntoView({ block: "start", behavior: "instant" });
    elements.detailClose.focus({ preventScroll: true });
  };
}

export function renderSankey() {
  const index = state.displaySeries.findIndex(item => item.year === state.accountYear);
  const selected = state.displaySeries[index];
  const previous = state.displaySeries[index - 1] ?? null;
  if (!selected) return;
  const values = selected.actual;
  const financingGap = Math.max(0, -values.netBalance);
  const surplus = Math.max(0, values.netBalance);
  const total = Math.max(values.finalRevenue, values.finalSpending);
  const sourceItems = expandedSankeyItems(
    [
      { id: "taxRevenue", label: t`Entrate tributarie`, value: values.taxRevenue, color: THEME.sankey.node.taxRevenue },
      { id: "otherRevenue", label: t`Altre entrate`, value: values.nonTaxRevenue + values.assetSaleRevenue, color: THEME.sankey.node.otherRevenue },
      ...(financingGap ? [{ id: "financingGap", label: t`Da finanziare`, value: financingGap, color: THEME.italyRed }] : [])
    ],
    selected,
    "source"
  );
  const destinationItems = expandedSankeyItems(
    [
      { id: "currentSpending", label: t`Spesa corrente`, value: values.currentSpending, color: THEME.sankey.node.currentSpending },
      { id: "capitalSpending", label: t`Spesa in conto capitale`, value: values.capitalSpending, color: THEME.sankey.node.capitalSpending },
      ...(surplus ? [{ id: "surplus", label: t`Avanzo`, value: surplus, color: THEME.sankey.node.surplus }] : [])
    ],
    selected,
    "destination"
  );
  const maximumItems = Math.max(sourceItems.length, destinationItems.length);
  const compact = compactSankeyQuery.matches;
  renderAccountLedger(selected, previous, sourceItems, destinationItems, total);
  const container = elements.accountSankey;
  if (!window.echarts || !container) return;
  if (!compact || state.accountFlowOpen) {
    const chart = window.echarts.getInstanceByDom(container) ?? window.echarts.init(container, null, { renderer: "svg" });
    // L'altezza cresce con le corsie del drill-down, così le etichette non si accavallano.
    const containerHeight = Math.max(compact ? 400 : 500, maximumItems * (compact ? 40 : 48) + 130);
    container.style.height = `${containerHeight}px`;
    // Una voce piccolissima diventerebbe una striscia di pochi pixel con l'etichetta sopra
    // quella accanto: nel layout ogni voce vale almeno quanto serve a un'altezza leggibile.
    // Etichette e tooltip mostrano sempre il valore vero (_meta.value), non quello del layout.
    const usableHeight = containerHeight - 30 - (compact ? 10 : 16) * Math.max(0, maximumItems - 1);
    const layoutFloor = (total * (compact ? 28 : 34)) / usableHeight;
    const layoutValue = item => Math.max(item.value, layoutFloor, 1);
    container.setAttribute("aria-label", t`Flusso dalle entrate alle spese dello Stato nel ${selected.year}`);
    chart.resize();
    const nodeLabel = side => ({
      position: side === "source" ? "left" : "right",
      fontSize: compact ? 10 : 12,
      fontWeight: 700,
      color: THEME.ink,
      lineHeight: compact ? 13 : 16,
      width: compact ? 88 : 175,
      overflow: "truncate",
      formatter: params => `${params.data._meta.label}\n{value|${formatBillions(params.data._meta.value)}}`,
      rich: { value: { color: THEME.sankey.note, fontSize: compact ? 9 : 11, fontWeight: 600 } }
    });
    const selectedBorder = item => (item.leafCode && item.leafCode === state.accountLeaf ? { borderColor: THEME.italyRed, borderWidth: 2 } : {});
    const nodes = [
      ...sourceItems.map((item, position) => ({
        name: `s${position}`,
        itemStyle: { color: item.color, ...selectedBorder(item) },
        label: nodeLabel("source"),
        _meta: item
      })),
      {
        name: "centro",
        itemStyle: { color: THEME.greenDark },
        label: {
          // Il nodo centrale è largo pochi pixel: la scritta sta in una scatola verde tutta sua,
          // così resta leggibile anche sopra i flussi chiari.
          position: "inside",
          color: THEME.white,
          fontWeight: 800,
          fontSize: compact ? 11 : 15,
          lineHeight: compact ? 14 : 20,
          backgroundColor: THEME.greenDark,
          padding: compact ? [6, 8] : [10, 14],
          borderRadius: 12,
          // Il numero al centro è il massimo fra entrate previste e spese autorizzate, cioè
          // tutto quello che attraversa il conto: ripetere qui il nome del grafico lo faceva
          // sembrare un terzo totale, uguale alla tessera "Spese autorizzate" ma con altro nome.
          formatter: () => `${t`Quanto passa\ndal conto`}\n{value|${formatBillions(total)}}`,
          rich: { value: { color: THEME.lime, fontSize: compact ? 9 : 12, fontWeight: 800 } }
        },
        _meta: { id: "total", label: t`Conto dello Stato`, fullLabel: t`Conto dello Stato`, value: total }
      },
      ...destinationItems.map((item, position) => ({
        name: `d${position}`,
        itemStyle: { color: item.color, ...selectedBorder(item) },
        label: nodeLabel("destination"),
        _meta: item
      }))
    ];
    const links = [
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
    const columnTitle = (text, align) => ({
      type: "text",
      top: 2,
      ...(align === "left" ? { left: 4 } : align === "right" ? { right: 4 } : { left: "center" }),
      // Il grigio piu' chiaro di prima, a 8-10px, dava 3,3:1 sul fondo carta: sono i testi che
      // spiegano la grammatica del disegno, quindi passano al grigio verde dei testi secondari.
      style: { text, fill: THEME.muted, fontSize: compact ? 10 : 11, fontWeight: 800 },
      silent: true
    });
    chart.setOption(
      {
        animation: false,
        // "Da dove arrivano / dove vanno" al presente faceva credere a soldi già incassati e
        // già usciti: sono previsioni definitive di competenza. Sul telefono le tre scritte
        // non stanno affiancate, e quella centrale ripete il nodo che le sta sotto.
        graphic: compact
          ? [columnTitle(t`ENTRATE PREVISTE`, "left"), columnTitle(t`SPESE AUTORIZZATE`, "right")]
          : [columnTitle(t`ENTRATE PREVISTE`, "left"), columnTitle(t`CONTO DELLO STATO`, "center"), columnTitle(t`SPESE AUTORIZZATE`, "right")],
        tooltip: {
          trigger: "item",
          confine: true,
          backgroundColor: THEME.greenDark,
          borderWidth: 0,
          textStyle: { color: THEME.white, fontSize: 12 },
          formatter: params => {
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
    container._sankeyNodes = nodes.map((node, dataIndex) => ({ meta: node._meta, dataIndex }));
    const focusSankeyNode = position => {
      const list = container._sankeyNodes ?? [];
      if (!list.length) return;
      const index = Math.min(Math.max(position, 0), list.length - 1);
      container._sankeyFocus = index;
      const entry = list[index];
      chart.dispatchAction({ type: "downplay", seriesIndex: 0 });
      chart.dispatchAction({ type: "highlight", seriesIndex: 0, dataIndex: entry.dataIndex });
      container.setAttribute(
        "aria-label",
        t`${tidyLabel(entry.meta.fullLabel ?? entry.meta.label)}: ${formatBillions(entry.meta.value)}. Frecce per scorrere le voci, Invio per aprire il dettaglio.`
      );
    };
    if (!container.dataset.sankeyBound) {
      container.dataset.sankeyBound = "1";
      container.tabIndex = 0;
      chart.on("click", params => {
        const meta = params.data?._meta;
        if (!meta?.id) return;
        openAccountDetail(meta.id, meta.childCode ?? null, meta.leafCode ?? null);
      });
      container.addEventListener("keydown", event => {
        const list = container._sankeyNodes ?? [];
        if (!list.length) return;
        const current = container._sankeyFocus ?? 0;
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
          if (meta?.id) openAccountDetail(meta.id, meta.childCode ?? null, meta.leafCode ?? null);
        }
      });
      container.addEventListener("focus", () => focusSankeyNode(container._sankeyFocus ?? 0));
      new ResizeObserver(() => chart.resize()).observe(container);
    }
    if (document.activeElement === container) focusSankeyNode(container._sankeyFocus ?? 0);
  }
  elements.accountEdition.textContent = t`Rendiconto ${selected.year}`;
  elements.sankeyBack.hidden = !state.accountDetail;
  elements.sankeyBack.textContent = state.accountChild ? t`← Torna alle categorie` : t`× Chiudi dettaglio`;
  const realMode = state.valueMode === "real";
  const revaluedNote = realMode ? ` ${t`Importi rivalutati a euro ${state.inflationBaseYear}.`}` : "";
  elements.sankeySummary.textContent = `${t`Nel ${selected.year}, ${formatBillions(values.finalRevenue)} di entrate finali e ${formatBillions(financingGap)} da finanziare coprono ${formatBillions(values.finalSpending)} di spese finali.`}${revaluedNote}`;

  const previousValues = previous?.actual;
  const kpis = [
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
  elements.accountKpis.innerHTML = kpis
    .map(item => {
      const change = changePercent(item.value, item.previous);
      const realNote = realMode ? ` · ${t`al netto dell’inflazione`}` : "";
      const comparison = !previous
        ? t`Primo anno disponibile`
        : item.balance
          ? `${balanceChangeNote(values.netBalance, item.previous, previous.year)}${realNote}`
          : `${t`${formatPercent(change)} rispetto al ${previous.year}`}${realNote}`;
      return `<div class="account-kpi"><small>${item.label}</small><strong class="${item.tone ?? ""}">${escapeHtml(formatBillions(item.value))}</strong><p>${escapeHtml(comparison)}</p></div>`;
    })
    .join("");
  if (state.accountDetail) renderAccountDetail(state.accountDetail);
}

compactSankeyQuery.addEventListener("change", () => {
  if (elements.accountSankey && state.displaySeries?.length) renderSankey();
});

const accountDetailConfig = {
  taxRevenue: {
    label: t`Entrate tributarie`,
    getValue: values => values.taxRevenue,
    breakdown: "taxRevenue",
    sourceRole: "revenue-detail",
    description: t`Imposte e tasse che finanziano la parte più grande del conto dello Stato.`
  },
  otherRevenue: {
    label: t`Altre entrate`,
    getValue: values => values.nonTaxRevenue + values.assetSaleRevenue,
    breakdown: "otherRevenue",
    sourceRole: "revenue-detail",
    description: t`Entrate non tributarie, recuperi, rimborsi, contributi e proventi del patrimonio pubblico.`
  },
  financingGap: {
    label: t`Da finanziare`,
    getValue: values => Math.max(0, -values.netBalance),
    sourceRole: "actual",
    description: t`È la distanza tra entrate finali e spese finali. Indica quanto del conto non è coperto dalle entrate dell’anno.`
  },
  currentSpending: {
    label: t`Spesa corrente`,
    getValue: values => values.currentSpending,
    breakdown: "currentSpending",
    sourceRole: "spending-detail",
    description: t`La gestione ordinaria dello Stato: stipendi e funzionamento della macchina pubblica, interventi economici e sociali, spese comuni a più amministrazioni e interessi sul debito.`
  },
  capitalSpending: {
    label: t`Spesa in conto capitale`,
    getValue: values => values.capitalSpending,
    breakdown: "capitalSpending",
    sourceRole: "spending-detail",
    description: t`Risorse destinate a investimenti e ad altre operazioni che incidono sul patrimonio pubblico.`
  },
  total: {
    label: t`Conto dello Stato`,
    getValue: values => values.finalSpending,
    sourceRole: "actual",
    description: t`Il totale delle spese finali: spesa corrente più spesa in conto capitale, senza i rimborsi dei prestiti.`
  },
  surplus: {
    label: t`Avanzo`,
    getValue: values => Math.max(0, values.netBalance),
    sourceRole: "actual",
    description: t`La parte delle entrate finali che supera le spese finali nell’anno selezionato.`
  }
};

function compactBreakdown(items, limit = 7) {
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

function netDeepChildren(row, id, code) {
  const raw = row.deepDetails?.[id]?.[code];
  return raw ? netGroupItems(raw) : [];
}

function resolvedAccountDetail(id) {
  const parent = accountDetailConfig[id];
  if (!parent || state.accountChild?.parentId !== id) return parent;
  const selectedRow = state.displaySeries.find(item => item.year === state.accountYear);
  const child = selectedRow?.details?.[id] && netGroupItems(selectedRow.details[id]).find(item => item.code === state.accountChild.code);
  if (!child) return parent;
  const spending = id.endsWith("Spending");
  const leaf = state.accountLeaf ? netDeepChildren(selectedRow, id, state.accountChild.code).find(item => item.code === state.accountLeaf) : null;
  if (leaf)
    return {
      label: leaf.label,
      sourceRole: spending ? "spending-deep" : "revenue-deep",
      description: spending
        ? t`Questa missione fa parte di “${child.label}”. Il grafico mostra solo la sua evoluzione.`
        : t`Questa classificazione fa parte di “${child.label}”. Il grafico mostra solo la sua evoluzione.`,
      getRowValue: row => netDeepChildren(row, id, state.accountChild.code).find(item => item.code === state.accountLeaf)?.value ?? null,
      getBreakdown: () => [],
      getRawBreakdown: () => []
    };
  return {
    label: child.label,
    sourceRole: spending ? "spending-deep" : "revenue-deep",
    description: spending
      ? t`Dentro “${parent.label}”, questa voce è distribuita tra le missioni dello Stato.`
      : t`Dentro “${parent.label}”, questa voce è distribuita nelle classificazioni di entrata più specifiche.`,
    getRowValue: row => (row.details?.[id] ? netGroupItems(row.details[id]) : []).find(item => item.code === state.accountChild.code)?.value ?? null,
    getBreakdown: row => netDeepChildren(row, id, state.accountChild.code),
    // Le righe come le pubblica il MEF, prima del raccordo del portale: servono a dire
    // quale voce pubblicata il netting ha azzerato, invece di farla sparire in silenzio.
    getRawBreakdown: row => row.deepDetails?.[id]?.[state.accountChild.code] ?? []
  };
}

function accountSeriesValue(config, row) {
  const value = config.getRowValue ? config.getRowValue(row) : config.getValue(row.actual);
  return Number.isFinite(value) ? value : null;
}

function renderDetailChart(config) {
  const points = state.displaySeries.map(item => {
    const value = accountSeriesValue(config, item);
    return { year: item.year, value: Number.isFinite(value) ? value : null, flag: null };
  });
  renderEchartsTimeLine(elements.detailChart, points, state.accountYear, {
    formatValue: formatBillions,
    shortFormat: value => t`${axisNumberFormatter.format(value / 1_000_000_000)} mld`,
    zeroBased: false,
    money: true,
    ariaTitle: t`Andamento di ${config.label}`,
    // Senza onSelectYear tutto il blocco tastiera di renderEchartsTimeLine (tabIndex,
    // frecce, Home/End, Maiusc+frecce per il confronto, Esc) resta spento: il grafico
    // sarebbe governabile solo con un puntatore, mentre il gemello storico no.
    onSelectYear: year => {
      if (state.accountYear === year) return;
      state.accountYear = year;
      elements.accountYear.value = String(year);
      renderSankey();
      renderHistory();
    }
  });
}

function renderAccountDetail(id) {
  const config = resolvedAccountDetail(id);
  const row = state.displaySeries.find(item => item.year === state.accountYear);
  if (!config || !row) return;
  const value = accountSeriesValue(config, row);
  const firstRow = state.displaySeries.find(item => Number.isFinite(accountSeriesValue(config, item)));
  if (!firstRow) return;
  const firstValue = accountSeriesValue(config, firstRow);
  const hasValue = Number.isFinite(value);
  const longChange = hasValue ? value - firstValue : null;
  const longChangePercent = hasValue ? changePercent(value, firstValue) : null;
  const items = config.getBreakdown
    ? compactBreakdown(config.getBreakdown(row))
    : config.breakdown
      ? compactBreakdown(row.details?.[config.breakdown] ?? [])
      : [];
  // "Da finanziare" mostrava solo entrate e spese finali, cioè due barre quasi uguali:
  // la storia è la differenza, quindi la differenza è una riga con il rosso del sankey.
  const fallbackItems =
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
  const source = state.accounts.source.datasets.find(item => item.role === config.sourceRole);
  // Il netting azzera una riga pubblicata dal MEF quando lo stesso importo compare in due
  // file: senza questa nota la riga sparirebbe dall'elenco senza che nulla lo dica.
  const rawBreakdown = config.getRawBreakdown ? config.getRawBreakdown(row) : [];
  const rawTotals = new Map();
  for (const raw of rawBreakdown) {
    if (raw.inferred) continue;
    const key = `${raw.code}:${raw.label}`;
    rawTotals.set(key, { label: raw.label, value: (rawTotals.get(key)?.value ?? 0) + raw.value });
  }
  const keptKeys = new Set((config.getBreakdown ? config.getBreakdown(row) : []).map(item => `${item.code}:${item.label}`));
  const nettedAway = [...rawTotals.entries()].filter(([key, entry]) => entry.value > 1 && !keptKeys.has(key)).map(([, entry]) => entry);
  // Una sola sotto-voce che vale l'intero titolo non è un grafico: è lo stesso numero,
  // disegnato come barra piena, con quasi lo stesso nome.
  const singleRow = items.length === 1 && hasValue && Math.abs(items[0].value - value) <= Math.max(1_000_000, Math.abs(value) * 1e-6);

  const realSuffix = state.valueMode === "real" ? ` · ${t`rivalutato a oggi`}` : "";
  elements.detailCopy.innerHTML = `
    <p class="detail-kicker">${t`${row.year} · rendiconto`}</p>
    <h3>${escapeLabel(config.label)}</h3>
    <strong>${hasValue ? escapeHtml(formatBillions(value)) : t`Dato non disponibile`}</strong>
    <p>${escapeLabel(config.description)}</p>
    <div class="detail-change"><span>${t`Dal ${firstRow.year} al ${row.year}`}${realSuffix}</span><b>${hasValue ? `${escapeHtml(formatBillions(longChange, { signed: true }))} · ${escapeHtml(formatPercent(longChangePercent))}` : t`Nessun dato per il ${row.year}`}</b></div>
    ${source ? `<a href="${escapeHtml(source.apiUrl)}" target="_blank" rel="noreferrer">${t`Apri i dati MEF`} ↗</a>` : ""}
    ${/debito/i.test(config.label) ? `<p class="detail-next"><a href="${localHref("/debito-pubblico")}">${t`Questo è il costo di un anno solo. Quanto debito abbiamo in tutto?`} →</a></p>` : ""}
  `;
  elements.detailClose.textContent = state.accountChild ? "←" : "×";
  elements.detailClose.setAttribute("aria-label", state.accountChild ? t`Torna al livello precedente` : t`Chiudi approfondimento`);
  renderDetailChart(config);
  elements.detailChartSummary.textContent = hasValue
    ? `${config.label}: ${t`${formatBillions(firstValue)} nel ${firstRow.year} e ${formatBillions(value)} nel ${row.year}, una variazione di ${formatBillions(longChange, { signed: true })}.`}`
    : `${config.label}: ${t`serie disponibile dal ${firstRow.year}; dato non disponibile per il ${row.year}.`}`;
  // La nota di confine vale su tutte le viste, anche su "Da finanziare" e "Conto dello
  // Stato" dove non c'è un ripartito: sono proprio le due voci che si leggono come soldi
  // spesi e soldi mancati davvero, quindi la nota lì serve di più, non di meno.
  const aggregate = breakdownItems.find(item => item.aggregate);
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
  elements.detailBreakdown.innerHTML = breakdownItems.length
    ? `
    <h4>${items.length ? t`Dentro i ${formatBillions(value)}` : escapeHtml(fallbackTitle)}</h4>
    ${
      singleRow
        ? `<p class="detail-single">${t`Questa voce non è scomposta oltre nel rendiconto: l’unica riga pubblicata è “${escapeLabel(items[0].label)}” e vale l’intero importo.`}</p>`
        : `<ul>${breakdownItems
            .map(item => {
              const share = items.length ? shareOf(Math.abs(item.value), Math.abs(value)) : null;
              const shareText = share === null ? "" : ` · ${decimalFormatter.format(share)}%`;
              const chip = item.inferred ? ` <em>${t`raccordo`}</em>` : item.aggregate ? ` <em class="sum">${t`somma`}</em>` : "";
              const barClass = item.aggregate ? ' class="aggregate"' : item.uncovered ? ' class="uncovered"' : "";
              return `<li><div><span>${escapeLabel(item.label)}${chip}</span><b>${escapeHtml(formatBillions(item.value))}${escapeHtml(shareText)}</b></div><i${barClass}><span style="width:${Math.max(2, (Math.abs(item.value) / maximum) * 100)}%"></span></i></li>`;
            })
            .join("")}</ul>`
    }
    <p>${boundaryNote}</p>
  `
    : "";
  elements.sankeyDetail.hidden = false;
}

function openAccountDetail(id, childCode = null, leafCode = null) {
  if (childCode) {
    state.accountChild = { parentId: id, code: childCode };
    state.accountLeaf = leafCode;
  } else if (state.accountDetail !== id) {
    state.accountChild = null;
    state.accountLeaf = null;
  }
  state.accountDetail = id;
  renderSankey();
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

export function closeAccountDetail() {
  const url = new URL(window.location.href);
  if (state.accountChild) {
    state.accountChild = null;
    state.accountLeaf = null;
    url.searchParams.delete("child");
    url.searchParams.delete("leaf");
    window.history.replaceState(null, "", url);
    renderSankey();
    return;
  }
  state.accountDetail = null;
  elements.sankeyDetail.hidden = true;
  renderSankey();
  url.searchParams.delete("detail");
  window.history.replaceState(null, "", url);
}

export function renderHistory() {
  const measure = state.accounts.measures.find(item => item.id === state.historyMeasure);
  const series = state.displaySeries;
  if (!measure || !series.length) return;
  const points = series.map(item => ({ year: item.year, value: item.actual[measure.id], flag: null }));
  renderEchartsTimeLine(elements.historyChart, points, state.accountYear, {
    formatValue: formatBillions,
    shortFormat: value => t`${axisNumberFormatter.format(value / 1_000_000_000)} mld`,
    zeroBased: false,
    dark: true,
    money: true,
    ariaTitle: `${localized(measure.label)}: ${t`andamento dal ${series[0].year} al ${series.at(-1).year}`}`,
    onSelectYear: year => {
      state.accountYear = year;
      elements.accountYear.value = String(year);
      renderSankey();
      renderHistory();
    }
  });
  const realSeriesNote = state.valueMode === "real" ? ` ${t`Serie in euro ${state.inflationBaseYear}, corretta per l’inflazione.`}` : "";
  // Un verbo che vale sia col dito sia col mouse, e il gesto del confronto dichiarato:
  // il trascinamento è già attivo su questo grafico ma nessuna scritta lo diceva.
  elements.historyExplanation.textContent = `${localized(measure.description)} ${t`Scegli un anno sul grafico, oppure trascina da un anno all’altro per confrontarli.`}${realSeriesNote}`;
  elements.historySummary.textContent = `${localized(measure.label)}: ${t`${formatBillions(series[0].actual[measure.id])} nel ${series[0].year} e ${formatBillions(series.at(-1).actual[measure.id])} nel ${series.at(-1).year}.`}`;

  const selectedIndex = series.findIndex(item => item.year === state.accountYear);
  const row = series[selectedIndex];
  const previous = series[selectedIndex - 1];
  const budget = row.budget?.[measure.id];
  const yearDelta = previous ? row.actual[measure.id] - previous.actual[measure.id] : null;
  const budgetDelta = Number.isFinite(budget) ? row.actual[measure.id] - budget : null;
  const previousYearLabel = previous?.year ?? t`n.d.`;
  const yearDeltaText = yearDelta === null ? t`n.d.` : escapeHtml(formatBillions(yearDelta, { signed: true }));
  // Saldo netto, saldo primario e risparmio pubblico attraversano lo zero: la percentuale
  // sarebbe calcolata su una base che cambia segno, quindi si scrive la direzione a parole.
  const isBalance = BALANCE_MEASURES.has(measure.id);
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
  elements.historyComparison.innerHTML = `
    <div><span>${t`${row.year}, previsione definitiva`}</span><b>${escapeHtml(formatBillions(row.actual[measure.id]))}</b><small>${publishedNote}</small></div>
    <div><span>${t`Rispetto al ${previousYearLabel}`}</span><b>${yearDeltaText}</b><small>${yearCompareNote}</small></div>
    <div><span>${t`Rispetto alla legge`}</span><b>${budgetDeltaText}</b><small>${budgetNote}</small></div>
    <p class="history-comparison-note">${t`I due confronti sono calcoli del portale sulle cifre del rendiconto: differenza con l’anno prima e con la legge di bilancio.`}</p>
  `;
}

const driverMeasureConfig = {
  finalSpending: {
    label: t`Spese finali`,
    parts(row) {
      return ["currentSpending", "capitalSpending"].flatMap(group =>
        (row.details?.[group] ?? []).map(item => ({
          key: `${group}:${item.code}`,
          label: item.label,
          value: item.value
        }))
      );
    }
  },
  finalRevenue: {
    label: t`Entrate finali`,
    parts(row) {
      return [
        ...(row.details?.taxRevenue ?? []).map(item => ({ key: `tax:${item.code}`, label: item.label, value: item.value })),
        {
          key: "other-revenue",
          label: t`Entrate extra-tributarie e patrimoniali`,
          value: row.actual.nonTaxRevenue + row.actual.assetSaleRevenue
        }
      ];
    }
  }
};

function driverChanges(row, previous, measureId) {
  const config = driverMeasureConfig[measureId];
  const current = new Map(config.parts(row).map(item => [item.key, item]));
  const prior = new Map(config.parts(previous).map(item => [item.key, item]));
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

function renderDrivers(row, previous) {
  const config = driverMeasureConfig[state.driverMeasure];
  const drivers = driverChanges(row, previous, state.driverMeasure);
  const total = row.actual[state.driverMeasure];
  const previousTotal = previous.actual[state.driverMeasure];
  const totalDelta = total - previousTotal;
  const largest = drivers[0];
  const displayedDrivers =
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
  const inflationRate = state.valueMode === "real" ? inflationRateBetween(previous.year, row.year) : null;
  const inflationNote = Number.isFinite(inflationRate)
    ? t` Tra il ${previous.year} e il ${row.year} i prezzi sono ${inflationRate >= 0 ? t`saliti` : t`scesi`} del ${decimalFormatter.format(Math.abs(inflationRate))}% (indice ISTAT): i valori qui sotto sono già rivalutati a euro di oggi, per confrontare a parità di potere d’acquisto.`
    : "";

  elements.driverExplanation.textContent = t`${config.label} ${direction} di ${formatBillions(Math.abs(totalDelta))}. Le barre mostrano quali voci hanno spinto il cambiamento in alto o in basso.${inflationNote}`;
  elements.driverSummary.innerHTML = `
    <div><span>${t`${row.year}, rendiconto`}</span><b>${escapeHtml(formatBillions(total))}</b><small>${escapeHtml(config.label.toLocaleLowerCase(LANG))}</small></div>
    <div><span>${t`Rispetto al ${previous.year}`}</span><b>${escapeHtml(formatBillions(totalDelta, { signed: true }))}</b><small>${escapeHtml(formatPercent(changePercent(total, previousTotal)))}</small></div>
    <div><span>${t`Impatto maggiore`}</span><b>${escapeHtml(formatBillions(largest.delta, { signed: true }))}</b><small>${escapeLabel(largest.label)}</small></div>
  `;
  elements.driverList.innerHTML = displayedDrivers
    .map(item => {
      const percent = changePercent(item.currentValue, item.previousValue);
      const width = Math.max(1.5, (Math.abs(item.delta) / maximum) * 49.5);
      return `
      <li title="${escapeLabel(item.label)}">
        <div class="driver-row"><span>${escapeLabel(item.label)}</span><b>${escapeHtml(formatBillions(item.delta, { signed: true }))}</b><small>${Number.isFinite(percent) ? t`${escapeHtml(formatPercent(percent))} sulla voce` : t`base precedente non confrontabile`}</small></div>
        <div class="driver-track" aria-hidden="true"><i class="${item.delta >= 0 ? "positive" : "negative"}" style="width:${width}%"></i></div>
      </li>`;
    })
    .join("");
}

export function renderAnalyses() {
  const series = state.displaySeries;
  const index = series.findIndex(item => item.year === state.analysisYear);
  const row = series[index];
  if (!row) return;
  const compareOptions = series.filter(item => item.year !== row.year);
  if (!compareOptions.length) return;
  const autoPrevious = series[index - 1] ?? compareOptions.at(-1);
  const requestedCompare = state.driverCompareYear != null ? compareOptions.find(item => item.year === state.driverCompareYear) : null;
  const previous = requestedCompare ?? autoPrevious;
  if (elements.analysisCompareYear) {
    const optionsHtml = [
      `<option value="">${t`Anno precedente (${autoPrevious.year})`}</option>`,
      ...[...compareOptions].reverse().map(item => `<option value="${item.year}">${item.year}</option>`)
    ].join("");
    if (elements.analysisCompareYear.dataset.forYear !== String(row.year)) {
      elements.analysisCompareYear.innerHTML = optionsHtml;
      elements.analysisCompareYear.dataset.forYear = String(row.year);
    }
    elements.analysisCompareYear.value = requestedCompare ? String(requestedCompare.year) : "";
  }
  renderDrivers(row, previous);
  const actualSource = state.accounts.source.datasets.find(item => item.role === "actual");
  elements.analysisProvenance.innerHTML = actualSource
    ? t`Fonte comune: Rendiconto generale dello Stato · <a href="${escapeHtml(actualSource.apiUrl)}" target="_blank" rel="noreferrer">${escapeHtml(actualSource.code)} ↗</a>. Valori in ${escapeHtml(valueModeNote())}.`
    : t`Fonte comune: Rendiconto generale dello Stato. Valori in ${escapeHtml(valueModeNote())}.`;
}

function anomalyRows(year, measure) {
  const series = state.displaySeries;
  const index = series.findIndex(row => row.year === year);
  if (index < 1) return [];
  const currentDrivers = driverChanges(series[index], series[index - 1], measure);
  return currentDrivers
    .map(driver => {
      const history = [];
      for (let cursor = 1; cursor < index; cursor += 1) {
        const found = driverChanges(series[cursor], series[cursor - 1], measure).find(item => item.key === driver.key);
        if (found) history.push(found.delta);
      }
      const mean = history.length ? history.reduce((sum, value) => sum + value, 0) / history.length : 0;
      const variance = history.length ? history.reduce((sum, value) => sum + (value - mean) ** 2, 0) / history.length : 0;
      const deviation = Math.sqrt(variance);
      const score = deviation > 0 ? Math.abs(driver.delta - mean) / deviation : 0;
      const share = Math.abs(driver.delta) / Math.max(series[index].actual[measure], 1);
      const readableLabel = SPENDING_MACRO_LABELS[driver.key];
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

function renderAnomaliesExplorer() {
  const years = state.displaySeries.slice(4).map(item => item.year);
  const selection = explorerSelection("anomalies", { year: years.at(-1), measure: "finalSpending", focus: null });
  const items = anomalyRows(Number(selection.year), selection.measure).slice(0, 7);
  const focus = items.find(item => item.key === selection.focus) ?? items[0];
  const maximum = Math.max(...items.map(item => item.attention), 1);
  const bubbleMarkup = item => {
    // Pavimento più alto del cerchio: il nome della voce sta dentro la bolla e a 95px,
    // con il corpo del testo portato a una misura leggibile, usciva dal bordo.
    const size = 110 + (item.attention / maximum) * 75;
    return `<button type="button" class="data-bubble ${item.delta >= 0 ? "up" : "down"}${item.key === focus?.key ? " selected" : ""}" style="--size:${size}px" data-stage-key="focus" data-stage-value="${escapeHtml(item.key)}"><b>${escapeHtml(formatCompactMoney(item.delta, { signed: true }))}</b><span>${escapeLabel(item.label)}</span></button>`;
  };
  const increases = items.filter(item => item.delta >= 0);
  const decreases = items.filter(item => item.delta < 0);
  const bubbleGroup = (label, group) =>
    group.length ? `<div class="bubble-group"><p>${label}</p><div class="bubble-field">${group.map(bubbleMarkup).join("")}</div></div>` : "";
  // Il diametro non misura solo lo scostamento: è attention = scostamento × peso sul conto.
  // Dirne solo metà faceva sembrare rotta la scheda, perché la bolla più grande può essere
  // quella che il riquadro di lettura dichiara "vicino al solito".
  const bubbles = `<p class="bubble-note">${t`Il cerchio è grande quanto il movimento è insolito per quella voce e quanto pesa sul bilancio: è un punteggio calcolato dal portale, non la cifra in euro. Apri una bolla per leggerne i numeri.`} ${t`Mostriamo le sette voci col punteggio più alto, fra quelle che hanno alle spalle almeno tre variazioni annuali.`}</p><div class="bubble-columns">${bubbleGroup(t`In aumento`, increases)}${bubbleGroup(t`In calo`, decreases)}</div>`;
  const tierFor = item => (item.score >= 3 ? t`Molto insolito` : item.score >= 2 ? t`Piuttosto insolito` : t`Vicino al solito`);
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
      ? t`Nel ${selection.year} la voce col punteggio più alto è “${headline.label}”: ${formatCompactMoney(headline.delta, { signed: true })}. ${headlineClaim}`
      : t`Qui mettiamo in evidenza le voci che quest’anno sono cambiate molto più del loro solito.`,
    controls:
      controlSelect("year", t`Anno`, [...years].reverse(), selection.year) +
      controlSelect(
        "measure",
        t`Conto`,
        [
          { value: "finalSpending", label: t`Spese finali` },
          { value: "finalRevenue", label: t`Entrate finali` }
        ],
        selection.measure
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
          t`${decimalFormatter.format(focus.score)}× la variazione tipica di questa voce · punteggio della bolla ${decimalFormatter.format(focus.attention)}`
        ) +
        metric(t`Peso sul totale`, `${decimalFormatter.format(focus.share * 100)}%`, t`quanto pesa il movimento sul totale del conto scelto`)
      : metric(t`Risultato`, t`Nessun segnale`, t`storia insufficiente`),
    boundary: t`Insolito non significa sbagliato o sprecato. Il punteggio è un calcolo del portale: combina la distanza dalla storia della voce e il suo peso sul bilancio. Nei primi anni disponibili nasce da pochissime variazioni ed è quindi poco affidabile, e i cambi di classificazione possono ancora influire.${state.valueMode === "real" ? t` Valori corretti per l’inflazione.` : t` Un’inflazione alta può far sembrare insolito un anno che non lo è: prova “Rivalutato a oggi”, l’interruttore nella barra della scheda del rendiconto, in cima alla pagina.`}`,
    source: sourceMarkup("budget-execution", t`Elaborazione su Rendiconto generale dello Stato`, { respectsMode: true })
  };
}

export const homeAnomaliesPlaygroundCtl = mountPlayground({
  deckScenes: [{ id: "anomalies" }],
  selectionsField: "explorerSelections",
  renderers: { anomalies: renderAnomaliesExplorer },
  elementsFor: () => ({
    deck: null,
    lead: elements.homeAnomaliesLead,
    controls: elements.homeAnomaliesControls,
    stage: elements.homeAnomaliesStage,
    readout: elements.homeAnomaliesReadout,
    boundary: elements.homeAnomaliesBoundary,
    source: elements.homeAnomaliesSource
  }),
  guard: () => !!state.analyses
});

export function renderHomeAnomalies() {
  homeAnomaliesPlaygroundCtl.render();
}

export function renderInflationNote() {
  if (elements.valueModeSwitch) {
    elements.valueModeSwitch.querySelectorAll("[data-value-mode]").forEach(button => {
      button.classList.toggle("active", button.dataset.valueMode === state.valueMode);
      button.setAttribute("aria-pressed", String(button.dataset.valueMode === state.valueMode));
    });
  }
  if (!elements.inflationExample || !state.inflation || !state.inflationIndex) return;
  const exampleYear = state.accounts.coverage.startYear;
  const baseYear = state.inflationBaseYear;
  const todayValue = 100 * (state.inflationIndex[baseYear] / state.inflationIndex[exampleYear]);
  elements.inflationExample.innerHTML = flowMarkup([
    { label: `${exampleYear}`, value: t`100 €`, note: t`prezzo di riferimento` },
    { label: `${baseYear}`, value: t`≈ ${decimalFormatter.format(todayValue)} €`, note: t`stesso potere d’acquisto`, accent: true }
  ]);
  elements.inflationSource.innerHTML = `${t`Fonte:`} <a href="${escapeHtml(state.inflation.source.url)}" target="_blank" rel="noreferrer">${escapeHtml(state.inflation.source.label)} ↗</a>. ${t`Serie esterna dichiarata, non proviene da BDAP.`}`;
  if (elements.inflationPanel) {
    elements.inflationPanel.hidden = false;
    const open = state.valueMode === "real" && !state.inflationPanelDismissed;
    elements.inflationPanel.classList.toggle("open", open);
  }
}

export function renderAccounts() {
  state.accountYear = state.accounts.coverage.latestActualYear;
  const parameters = new URLSearchParams(window.location.search);
  const requestedDetail = parameters.get("detail");
  const requestedChild = parameters.get("child");
  const requestedLeaf = parameters.get("leaf");
  if (accountDetailConfig[requestedDetail]) {
    state.accountDetail = requestedDetail;
    if (requestedChild) {
      state.accountChild = { parentId: requestedDetail, code: requestedChild };
      state.accountLeaf = requestedLeaf;
    }
  }
  elements.accountYear.innerHTML = [...state.accounts.series]
    .reverse()
    .map(item => `<option value="${item.year}">${item.year}</option>`)
    .join("");
  elements.accountYear.value = String(state.accountYear);
  elements.historyMeasure.innerHTML = state.accounts.measures
    .map(measure => `<option value="${escapeHtml(measure.id)}">${escapeHtml(localized(measure.label))}</option>`)
    .join("");
  elements.historyMeasure.value = state.historyMeasure;
  const sourceLabels = {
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
  elements.accountSourceLinks.innerHTML = `<details class="account-sources"><summary>${t`Le fonti di questa scheda`}</summary><ul>${state.accounts.source.datasets.map(source => `<li><a href="${escapeHtml(source.apiUrl)}" target="_blank" rel="noreferrer">${sourceLabels[source.role] ?? t`Fonte`} ↗</a><small>${t`scheda del dataset in formato JSON`} · ${escapeHtml(source.code)}</small></li>`).join("")}</ul></details>`;
  renderHeroIntro();
  renderInflationNote();
  renderSankey();
  renderHistory();
}

export function renderDriverPanel() {
  state.analysisYear = state.accounts.coverage.latestActualYear;
  elements.analysisYear.innerHTML = [...state.accounts.series]
    .filter((item, index) => index > 0 && missionValue(item, "025") > 0)
    .reverse()
    .map(item => `<option value="${item.year}">${item.year}</option>`)
    .join("");
  elements.analysisYear.value = String(state.analysisYear);
  elements.driverMeasure.value = state.driverMeasure;
  renderAnalyses();
}
