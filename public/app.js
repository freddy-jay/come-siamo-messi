const numberFormatter = new Intl.NumberFormat("it-IT");
const dateFormatter = new Intl.DateTimeFormat("it-IT", { day: "2-digit", month: "short", year: "numeric" });
const decimalFormatter = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const PAGE_SIZE = 12;

const state = {
  catalog: null,
  atlas: null,
  accounts: null,
  accountYear: null,
  historyMeasure: "netBalance",
  accountDetail: null,
  accountChild: null,
  accountLeaf: null,
  mode: "families",
  visible: PAGE_SIZE,
  filters: { search: "", content: "", theme: "", cadence: "" }
};

const elements = {
  datasetCount: document.querySelector("#dataset-count"),
  familyCount: document.querySelector("#family-count"),
  themeCount: document.querySelector("#theme-count"),
  themeStrip: document.querySelector("#theme-strip"),
  form: document.querySelector("#catalog-form"),
  search: document.querySelector("#search"),
  contentFilter: document.querySelector("#content-filter"),
  themeFilter: document.querySelector("#theme-filter"),
  cadenceFilter: document.querySelector("#cadence-filter"),
  resultCount: document.querySelector("#result-count"),
  resultLabel: document.querySelector("#result-label"),
  grid: document.querySelector("#dataset-grid"),
  empty: document.querySelector("#empty-state"),
  loadMore: document.querySelector("#load-more"),
  reset: document.querySelector("#reset-filters"),
  dialog: document.querySelector("#dataset-dialog"),
  dialogContent: document.querySelector("#dialog-content"),
  retrievedAt: document.querySelector("#retrieved-at"),
  license: document.querySelector("#license"),
  atlasGrid: document.querySelector("#atlas-grid"),
  atlasMethod: document.querySelector("#atlas-method"),
  accountYear: document.querySelector("#account-year"),
  accountEdition: document.querySelector("#account-edition"),
  sankeyBack: document.querySelector("#sankey-back"),
  accountSankey: document.querySelector("#account-sankey"),
  sankeySummary: document.querySelector("#sankey-summary"),
  sankeyDetail: document.querySelector("#sankey-detail"),
  detailClose: document.querySelector("#detail-close"),
  detailCopy: document.querySelector("#detail-copy"),
  detailChart: document.querySelector("#detail-chart"),
  detailChartSummary: document.querySelector("#detail-chart-summary"),
  detailBreakdown: document.querySelector("#detail-breakdown"),
  accountKpis: document.querySelector("#account-kpis"),
  accountSourceLinks: document.querySelector("#account-source-links"),
  historyMeasure: document.querySelector("#history-measure"),
  historyExplanation: document.querySelector("#history-explanation"),
  historyChart: document.querySelector("#history-chart"),
  historySummary: document.querySelector("#history-summary"),
  historyComparison: document.querySelector("#history-comparison"),
  error: document.querySelector("#error-toast")
};

function normalizeSearch(value) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("it");
}

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"]/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[character]);
}

function formatDate(value) {
  if (!value) return "Non dichiarata";
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? "Non dichiarata" : dateFormatter.format(date);
}

function formatBytes(value) {
  if (!value) return null;
  const units = ["B", "KB", "MB", "GB"];
  const exponent = Math.min(Math.floor(Math.log(value) / Math.log(1024)), units.length - 1);
  return `${new Intl.NumberFormat("it-IT", { maximumFractionDigits: 1 }).format(value / 1024 ** exponent)} ${units[exponent]}`;
}

function formatBillions(value, { signed = false } = {}) {
  const amount = value / 1_000_000_000;
  const sign = signed && amount > 0 ? "+" : "";
  return `${sign}${decimalFormatter.format(amount)} mld €`;
}

function changePercent(current, previous) {
  if (!Number.isFinite(current) || !Number.isFinite(previous) || previous === 0) return null;
  return ((current - previous) / Math.abs(previous)) * 100;
}

function formatPercent(value) {
  if (!Number.isFinite(value)) return "—";
  const sign = value > 0 ? "+" : "";
  return `${sign}${decimalFormatter.format(value)}%`;
}

function populateSelect(select, values) {
  select.insertAdjacentHTML("beforeend", values.map(({ name, count }) =>
    `<option value="${escapeHtml(name)}">${escapeHtml(name)} · ${numberFormatter.format(count)}</option>`
  ).join(""));
}

function renderSummary() {
  const { stats, source } = state.catalog;
  elements.datasetCount.textContent = numberFormatter.format(stats.totalDatasets);
  elements.familyCount.textContent = numberFormatter.format(stats.totalFamilies);
  elements.themeCount.textContent = numberFormatter.format(stats.themes.length);
  elements.retrievedAt.textContent = source.retrievedAt ? formatDate(source.retrievedAt) : "Snapshot non ancora sincronizzato";
  elements.license.textContent = source.license;
  populateSelect(elements.contentFilter, stats.contentTypes);
  populateSelect(elements.themeFilter, stats.themes);

  elements.themeStrip.innerHTML = stats.themes.slice(0, 6).map((theme, index) => `
    <button class="theme-pill" type="button" data-theme="${escapeHtml(theme.name)}">
      <span>0${index + 1}</span>
      <strong>${escapeHtml(theme.name)}</strong>
      <small>${numberFormatter.format(theme.count)}</small>
    </button>
  `).join("");
}

function flowPath(fromX, fromY, height, toX, toY) {
  const bend = (toX - fromX) * 0.52;
  return [
    `M ${fromX} ${fromY}`,
    `C ${fromX + bend} ${fromY}, ${toX - bend} ${toY}, ${toX} ${toY}`,
    `L ${toX} ${toY + height}`,
    `C ${toX - bend} ${toY + height}, ${fromX + bend} ${fromY + height}, ${fromX} ${fromY + height}`,
    "Z"
  ].join(" ");
}

function spacedNodes(items, total, { start = 94, height = 350, gap = 27 } = {}) {
  let cursor = start;
  return items.map(item => {
    const node = { ...item, y: cursor, height: (item.value / total) * height };
    cursor += node.height + gap;
    return node;
  });
}

function shortLabel(value, maximum = 31) {
  return value.length <= maximum ? value : `${value.slice(0, maximum - 1).trim()}…`;
}

function expandedSankeyItems(items, selected, side) {
  const palettes = {
    taxRevenue: ["#1e6748", "#347b5c", "#4e8e70", "#69a187", "#88b6a0", "#a5c9b8"],
    otherRevenue: ["#4e8370", "#609482", "#76a594", "#8db6a7", "#a5c7bb", "#bdd8cf", "#d2e4dd"],
    currentSpending: ["#1e6748", "#397b5d", "#5b9275", "#80aa91", "#a4c3b1"],
    capitalSpending: ["#5d999f", "#78aab0", "#98bec2", "#b4d0d3"]
  };
  return items.flatMap(item => {
    if (item.id !== state.accountDetail || !selected.details?.[item.id]) return item;
    return compactBreakdown(selected.details[item.id]).filter(detail => detail.value > 0).flatMap((detail, index) => {
      const children = selected.deepDetails?.[item.id]?.[detail.code];
      const drillThisNode = state.accountChild?.parentId === item.id && state.accountChild.code === detail.code && children?.length;
      if (drillThisNode) return children.filter(child => child.value > 0).map((child, childIndex) => ({
        id: item.id,
        childCode: detail.code,
        leafCode: child.code,
        label: shortLabel(child.label, side === "destination" ? 47 : 31),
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
        label: shortLabel(detail.label),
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

function renderSankey() {
  const index = state.accounts.series.findIndex(item => item.year === state.accountYear);
  const selected = state.accounts.series[index];
  const previous = state.accounts.series[index - 1] ?? null;
  if (!selected) return;
  const values = selected.actual;
  const financingGap = Math.max(0, -values.netBalance);
  const surplus = Math.max(0, values.netBalance);
  const total = Math.max(values.finalRevenue, values.finalSpending);
  const sourceItems = expandedSankeyItems([
    { id: "taxRevenue", label: "Entrate tributarie", value: values.taxRevenue, color: "#287354" },
    { id: "otherRevenue", label: "Altre entrate", value: values.nonTaxRevenue + values.assetSaleRevenue, color: "#7eaa91" },
    ...(financingGap ? [{ id: "financingGap", label: "Da finanziare", value: financingGap, color: "#b64b3e" }] : [])
  ], selected, "source");
  const destinationItems = expandedSankeyItems([
    { id: "currentSpending", label: "Spesa corrente", value: values.currentSpending, color: "#397b5d" },
    { id: "capitalSpending", label: "Spesa in conto capitale", value: values.capitalSpending, color: "#8bb8bd" },
    ...(surplus ? [{ id: "surplus", label: "Avanzo", value: surplus, color: "#9ebc66" }] : [])
  ], selected, "destination");
  const maximumItems = Math.max(sourceItems.length, destinationItems.length);
  const laneGap = maximumItems > 14 ? 30 : maximumItems > 7 ? 24 : 27;
  const chartHeight = Math.max(540, 350 + (maximumItems - 1) * laneGap + 140);
  const chartWidth = maximumItems > 14 ? 1250 : 1100;
  const layout = items => {
    const contentHeight = 350 + Math.max(0, items.length - 1) * laneGap;
    return spacedNodes(items, total, { start: (chartHeight - contentHeight) / 2, height: 350, gap: laneGap });
  };
  const sources = layout(sourceItems);
  const destinations = layout(destinationItems);

  const leftX = 245;
  const middleX = 522;
  const middleWidth = 56;
  const rightX = 862;
  const nodeWidth = 18;
  const centerY = (chartHeight - 350) / 2;
  const centerHeight = 350;
  let incomingY = centerY;
  const incoming = sources.map(node => {
    const path = flowPath(leftX + nodeWidth, node.y, node.height, middleX, incomingY);
    incomingY += node.height;
    return `<path class="flow sankey-target${node.expanded ? " expanded" : ""}${node.leafCode === state.accountLeaf ? " selected" : ""}" data-detail="${node.id}"${node.childCode ? ` data-child="${escapeHtml(node.childCode)}"` : ""}${node.leafCode ? ` data-leaf="${escapeHtml(node.leafCode)}"` : ""} d="${path}" fill="${node.color}"><title>${escapeHtml(node.fullLabel ?? node.label)}: ${escapeHtml(formatBillions(node.value))}</title></path>`;
  }).join("");
  let outgoingY = centerY;
  const outgoing = destinations.map(node => {
    const path = flowPath(middleX + middleWidth, outgoingY, node.height, rightX, node.y);
    outgoingY += node.height;
    return `<path class="flow sankey-target${node.expanded ? " expanded" : ""}${node.leafCode === state.accountLeaf ? " selected" : ""}" data-detail="${node.id}"${node.childCode ? ` data-child="${escapeHtml(node.childCode)}"` : ""}${node.leafCode ? ` data-leaf="${escapeHtml(node.leafCode)}"` : ""} d="${path}" fill="${node.color}"><title>${escapeHtml(node.fullLabel ?? node.label)}: ${escapeHtml(formatBillions(node.value))}</title></path>`;
  }).join("");
  const sourceNodes = sources.map(node => `
    <g class="sankey-target${node.expanded ? " expanded" : ""}${node.leafCode === state.accountLeaf ? " selected" : ""}" role="button" tabindex="0" data-detail="${node.id}"${node.childCode ? ` data-child="${escapeHtml(node.childCode)}"` : ""}${node.leafCode ? ` data-leaf="${escapeHtml(node.leafCode)}"` : ""} aria-label="${node.expanded ? "Dettaglio" : "Apri"} ${escapeHtml(node.fullLabel ?? node.label)}">
      <rect class="node" x="${leftX}" y="${node.y}" width="${nodeWidth}" height="${Math.max(node.height, 2)}" fill="${node.color}"></rect>
      <text class="node-label" x="225" y="${node.y + node.height / 2 - 3}" text-anchor="end">${escapeHtml(node.label)}</text>
      <text class="node-value" x="225" y="${node.y + node.height / 2 + 15}" text-anchor="end">${escapeHtml(formatBillions(node.value))}</text>
    </g>
  `).join("");
  const destinationNodes = destinations.map(node => `
    <g class="sankey-target${node.expanded ? " expanded" : ""}${node.leafCode === state.accountLeaf ? " selected" : ""}" role="button" tabindex="0" data-detail="${node.id}"${node.childCode ? ` data-child="${escapeHtml(node.childCode)}"` : ""}${node.leafCode ? ` data-leaf="${escapeHtml(node.leafCode)}"` : ""} aria-label="${node.expanded ? "Dettaglio" : "Apri"} ${escapeHtml(node.fullLabel ?? node.label)}">
      <rect class="node" x="${rightX}" y="${node.y}" width="${nodeWidth}" height="${Math.max(node.height, 2)}" fill="${node.color}"></rect>
      <text class="node-label" x="895" y="${node.y + node.height / 2 - 3}">${escapeHtml(node.label)}</text>
      <text class="node-value" x="895" y="${node.y + node.height / 2 + 15}">${escapeHtml(formatBillions(node.value))}</text>
    </g>
  `).join("");

  elements.accountSankey.setAttribute("viewBox", `0 0 ${chartWidth} ${chartHeight}`);
  elements.accountSankey.innerHTML = `
    <title id="sankey-title">Flusso dalle entrate alle spese dello Stato nel ${selected.year}</title>
    <text class="column-label" x="245" y="38" text-anchor="middle">DA DOVE ARRIVANO</text>
    <text class="column-label" x="550" y="38" text-anchor="middle">CONTO DELLO STATO</text>
    <text class="column-label" x="871" y="38" text-anchor="middle">DOVE VANNO</text>
    ${incoming}${outgoing}${sourceNodes}${destinationNodes}
    <g class="sankey-target" role="button" tabindex="0" data-detail="total" aria-label="Apri il totale del conto dello Stato">
      <rect class="node" x="${middleX}" y="${centerY}" width="${middleWidth}" height="${centerHeight}" fill="#0b3524"></rect>
      <text class="center-label" x="550" y="${centerY + 156}"><tspan x="550">Conto</tspan><tspan x="550" dy="22">dello Stato</tspan></text>
      <text class="center-value" x="550" y="${centerY + 209}">${escapeHtml(formatBillions(total))}</text>
    </g>
  `;
  elements.accountEdition.textContent = `Rendiconto ${selected.year}`;
  elements.sankeyBack.hidden = !state.accountDetail;
  elements.sankeyBack.textContent = state.accountChild ? "← Torna alle categorie" : "× Chiudi dettaglio";
  elements.sankeySummary.textContent = `Nel ${selected.year}, ${formatBillions(values.finalRevenue)} di entrate finali e ${formatBillions(financingGap)} da finanziare coprono ${formatBillions(values.finalSpending)} di spese finali.`;

  const previousValues = previous?.actual;
  const kpis = [
    { label: "Entrano", value: values.finalRevenue, previous: previousValues?.finalRevenue },
    { label: "Escono", value: values.finalSpending, previous: previousValues?.finalSpending },
    { label: financingGap ? "Da finanziare" : "Avanzo", value: financingGap || surplus, previous: previousValues ? Math.abs(previousValues.netBalance) : null, tone: financingGap ? "negative" : "positive" }
  ];
  elements.accountKpis.innerHTML = kpis.map(item => {
    const change = changePercent(item.value, item.previous);
    const comparison = previous ? `${formatPercent(change)} rispetto al ${previous.year}` : "Primo anno disponibile";
    return `<div class="account-kpi"><small>${item.label}</small><strong class="${item.tone ?? ""}">${escapeHtml(formatBillions(item.value))}</strong><p>${escapeHtml(comparison)}</p></div>`;
  }).join("");
  if (state.accountDetail) renderAccountDetail(state.accountDetail);
}

const accountDetailConfig = {
  taxRevenue: {
    label: "Entrate tributarie",
    getValue: values => values.taxRevenue,
    breakdown: "taxRevenue",
    sourceRole: "revenue-detail",
    description: "Imposte e tasse che finanziano la parte più grande del conto dello Stato."
  },
  otherRevenue: {
    label: "Altre entrate",
    getValue: values => values.nonTaxRevenue + values.assetSaleRevenue,
    breakdown: "otherRevenue",
    sourceRole: "revenue-detail",
    description: "Entrate non tributarie, recuperi, rimborsi, contributi e proventi del patrimonio pubblico."
  },
  financingGap: {
    label: "Da finanziare",
    getValue: values => Math.max(0, -values.netBalance),
    sourceRole: "actual",
    description: "È la distanza tra entrate finali e spese finali. Indica quanto del conto non è coperto dalle entrate dell’anno."
  },
  currentSpending: {
    label: "Spesa corrente",
    getValue: values => values.currentSpending,
    breakdown: "currentSpending",
    sourceRole: "spending-detail",
    description: "La gestione ordinaria dello Stato: funzionamento, interventi, oneri comuni e oneri del debito."
  },
  capitalSpending: {
    label: "Spesa in conto capitale",
    getValue: values => values.capitalSpending,
    breakdown: "capitalSpending",
    sourceRole: "spending-detail",
    description: "Risorse destinate a investimenti e ad altre operazioni che incidono sul patrimonio pubblico."
  },
  total: {
    label: "Conto dello Stato",
    getValue: values => values.finalSpending,
    sourceRole: "actual",
    description: "Il totale delle spese finali: spesa corrente più spesa in conto capitale, senza i rimborsi dei prestiti."
  },
  surplus: {
    label: "Avanzo",
    getValue: values => Math.max(0, values.netBalance),
    sourceRole: "actual",
    description: "La parte delle entrate finali che supera le spese finali nell’anno selezionato."
  }
};

function compactBreakdown(items, limit = 7) {
  if (items.length <= limit) return items;
  const inferred = items.filter(item => item.inferred);
  const reported = items.filter(item => !item.inferred);
  const visibleCount = Math.max(1, limit - inferred.length - 1);
  const visible = reported.slice(0, visibleCount);
  const remaining = reported.slice(visibleCount);
  return [...visible, {
    code: "other",
    label: `Altre ${remaining.length} voci`,
    value: remaining.reduce((total, item) => total + item.value, 0)
  }, ...inferred];
}

function resolvedAccountDetail(id) {
  const parent = accountDetailConfig[id];
  if (!parent || state.accountChild?.parentId !== id) return parent;
  const selectedRow = state.accounts.series.find(item => item.year === state.accountYear);
  const child = selectedRow?.details?.[id]?.find(item => item.code === state.accountChild.code);
  if (!child) return parent;
  const spending = id.endsWith("Spending");
  const leaf = state.accountLeaf
    ? selectedRow.deepDetails?.[id]?.[state.accountChild.code]?.find(item => item.code === state.accountLeaf)
    : null;
  if (leaf) return {
    label: leaf.label,
    sourceRole: spending ? "spending-deep" : "revenue-deep",
    description: spending
      ? `Questa missione fa parte di “${child.label}”. Il grafico mostra solo la sua evoluzione.`
      : `Questa classificazione fa parte di “${child.label}”. Il grafico mostra solo la sua evoluzione.`,
    getRowValue: row => row.deepDetails?.[id]?.[state.accountChild.code]?.find(item => item.code === state.accountLeaf)?.value ?? null,
    getBreakdown: () => []
  };
  return {
    label: child.label,
    sourceRole: spending ? "spending-deep" : "revenue-deep",
    description: spending
      ? `Dentro “${parent.label}”, questa voce è distribuita tra le missioni dello Stato.`
      : `Dentro “${parent.label}”, questa voce è distribuita nelle classificazioni di entrata più specifiche.`,
    getRowValue: row => row.details?.[id]?.find(item => item.code === state.accountChild.code)?.value ?? null,
    getBreakdown: row => row.deepDetails?.[id]?.[state.accountChild.code] ?? []
  };
}

function accountSeriesValue(config, row) {
  const value = config.getRowValue ? config.getRowValue(row) : config.getValue(row.actual);
  return Number.isFinite(value) ? value : null;
}

function detailChartMarkup(config) {
  const series = state.accounts.series;
  const values = series.map(item => {
    const value = accountSeriesValue(config, item);
    return Number.isFinite(value) ? value / 1_000_000_000 : null;
  });
  const available = values.map((value, index) => ({ value, index })).filter(item => Number.isFinite(item.value));
  const width = 620;
  const height = 260;
  const margin = { top: 24, right: 18, bottom: 37, left: 53 };
  if (!available.length) return `<title id="detail-chart-title">${escapeHtml(config.label)}: dati non disponibili</title><text class="detail-axis-label" x="310" y="130" text-anchor="middle">Dati non disponibili per questa serie</text>`;
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const rawMinimum = Math.min(...available.map(item => item.value));
  const rawMaximum = Math.max(...available.map(item => item.value));
  const padding = Math.max((rawMaximum - rawMinimum) * 0.08, 1);
  const minimum = rawMinimum < 0 ? rawMinimum - padding : 0;
  const maximum = rawMaximum > 0 ? rawMaximum + padding : Math.max(padding, 1);
  const x = index => margin.left + (index / (series.length - 1)) * plotWidth;
  const y = value => margin.top + ((maximum - value) / (maximum - minimum)) * plotHeight;
  const points = available.map(item => `${x(item.index)},${y(item.value)}`).join(" ");
  const grid = Array.from({ length: 4 }, (_, index) => {
    const value = maximum - (index / 3) * (maximum - minimum);
    const position = y(value);
    return `<line class="detail-grid" x1="${margin.left}" y1="${position}" x2="${width - margin.right}" y2="${position}"></line><text class="detail-axis-label" x="${margin.left - 8}" y="${position + 4}" text-anchor="end">${Math.round(value)}</text>`;
  }).join("");
  const firstAvailableYear = series[available[0].index].year;
  const lastAvailableYear = series[available.at(-1).index].year;
  const years = series.map((item, index) => (item.year === firstAvailableYear || item.year === lastAvailableYear || (item.year % 5 === 0 && Number.isFinite(values[index])))
    ? `<text class="detail-axis-label" x="${x(index)}" y="${height - 10}" text-anchor="middle">${item.year}</text>`
    : "").join("");
  const selectedIndex = series.findIndex(item => item.year === state.accountYear);
  const selected = values[selectedIndex];
  const selectedMarker = Number.isFinite(selected) ? `
    <circle class="detail-dot" cx="${x(selectedIndex)}" cy="${y(selected)}" r="6"></circle>
    <text class="detail-value-label" x="${x(selectedIndex)}" y="${y(selected) - 12}" text-anchor="middle">${escapeHtml(decimalFormatter.format(selected))}</text>` : "";
  return `
    <title id="detail-chart-title">${escapeHtml(config.label)} dal ${firstAvailableYear} al ${lastAvailableYear}</title>
    ${grid}<polyline class="detail-line" points="${points}"></polyline>
    ${selectedMarker}
    ${years}
  `;
}

function renderAccountDetail(id) {
  const config = resolvedAccountDetail(id);
  const row = state.accounts.series.find(item => item.year === state.accountYear);
  if (!config || !row) return;
  const value = accountSeriesValue(config, row);
  const firstRow = state.accounts.series.find(item => Number.isFinite(accountSeriesValue(config, item)));
  if (!firstRow) return;
  const firstValue = accountSeriesValue(config, firstRow);
  const hasValue = Number.isFinite(value);
  const longChange = hasValue ? value - firstValue : null;
  const longChangePercent = hasValue ? changePercent(value, firstValue) : null;
  const items = config.getBreakdown
    ? compactBreakdown(config.getBreakdown(row))
    : config.breakdown ? compactBreakdown(row.details?.[config.breakdown] ?? []) : [];
  const fallbackItems = id === "total" ? [
    { label: "Spesa corrente", value: row.actual.currentSpending },
    { label: "Spesa in conto capitale", value: row.actual.capitalSpending }
  ] : id === "financingGap" ? [
    { label: "Entrate finali", value: row.actual.finalRevenue },
    { label: "Spese finali", value: row.actual.finalSpending }
  ] : [];
  const breakdownItems = items.length ? items : fallbackItems;
  const maximum = Math.max(...breakdownItems.map(item => Math.abs(item.value)), 1);
  const source = state.accounts.source.datasets.find(item => item.role === config.sourceRole);

  elements.detailCopy.innerHTML = `
    <p class="detail-kicker">${row.year} · rendiconto</p>
    <h3>${escapeHtml(config.label)}</h3>
    <strong>${hasValue ? escapeHtml(formatBillions(value)) : "Dato non disponibile"}</strong>
    <p>${escapeHtml(config.description)}</p>
    <div class="detail-change"><span>Serie disponibile dal ${firstRow.year}</span><b>${hasValue ? `${escapeHtml(formatBillions(longChange, { signed: true }))} · ${escapeHtml(formatPercent(longChangePercent))}` : `Nessun dato per il ${row.year}`}</b></div>
    ${source ? `<a href="${escapeHtml(source.apiUrl)}" target="_blank" rel="noreferrer">Apri i dati MEF ↗</a>` : ""}
  `;
  elements.detailClose.textContent = state.accountChild ? "←" : "×";
  elements.detailClose.setAttribute("aria-label", state.accountChild ? "Torna al livello precedente" : "Chiudi approfondimento");
  elements.detailChart.innerHTML = detailChartMarkup(config);
  elements.detailChartSummary.textContent = hasValue
    ? `${config.label}: ${formatBillions(firstValue)} nel ${firstRow.year} e ${formatBillions(value)} nel ${row.year}, una variazione di ${formatBillions(longChange, { signed: true })}.`
    : `${config.label}: serie disponibile dal ${firstRow.year}; dato non disponibile per il ${row.year}.`;
  elements.detailBreakdown.innerHTML = breakdownItems.length ? `
    <h4>${items.length ? `Dentro i ${formatBillions(value)}` : "Il confronto"}</h4>
    <ul>${breakdownItems.map(item => `
      <li><div><span>${escapeHtml(item.label)}${item.inferred ? " <em>raccordo</em>" : ""}</span><b>${escapeHtml(formatBillions(item.value))}</b></div><i><span style="width:${Math.max(2, (Math.abs(item.value) / maximum) * 100)}%"></span></i></li>
    `).join("")}</ul>
    ${items.length ? "<p>Voci del rendiconto, previsioni definitive di competenza.</p>" : ""}
  ` : "";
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
  requestAnimationFrame(() => elements.sankeyDetail.scrollIntoView({ behavior: "smooth", block: "nearest" }));
}

function closeAccountDetail() {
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

function renderHistory() {
  const measure = state.accounts.measures.find(item => item.id === state.historyMeasure);
  const series = state.accounts.series;
  if (!measure || !series.length) return;
  const values = series.map(item => item.actual[measure.id] / 1_000_000_000);
  const width = 760;
  const height = 330;
  const margin = { top: 25, right: 24, bottom: 43, left: 58 };
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const rawMin = Math.min(...values);
  const rawMax = Math.max(...values);
  const padding = Math.max((rawMax - rawMin) * 0.08, 1);
  const minimum = rawMin < 0 ? rawMin - padding : 0;
  const maximum = rawMax > 0 ? rawMax + padding : 0;
  const x = index => margin.left + (index / (series.length - 1)) * plotWidth;
  const y = value => margin.top + ((maximum - value) / (maximum - minimum)) * plotHeight;
  const zeroY = y(0);
  const points = values.map((value, index) => `${x(index)},${y(value)}`).join(" ");
  const area = `M ${x(0)} ${zeroY} L ${points.replaceAll(" ", " L ")} L ${x(values.length - 1)} ${zeroY} Z`;
  const grid = Array.from({ length: 5 }, (_, index) => {
    const value = maximum - (index / 4) * (maximum - minimum);
    const position = y(value);
    return `<line class="history-grid" x1="${margin.left}" y1="${position}" x2="${width - margin.right}" y2="${position}"></line><text class="history-axis-label" x="${margin.left - 9}" y="${position + 4}" text-anchor="end">${Math.round(value)}</text>`;
  }).join("");
  const yearLabels = series.map((item, index) => (item.year === series[0].year || item.year === series.at(-1).year || item.year % 5 === 0)
    ? `<text class="history-axis-label" x="${x(index)}" y="${height - 13}" text-anchor="middle">${item.year}</text>`
    : "").join("");
  const selectedIndex = series.findIndex(item => item.year === state.accountYear);
  const selectedValue = values[selectedIndex];

  elements.historyChart.innerHTML = `
    <title id="history-title">${escapeHtml(measure.label.it)} dal ${series[0].year} al ${series.at(-1).year}</title>
    <defs><linearGradient id="history-area-gradient" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c9f06a" stop-opacity=".28"></stop><stop offset="1" stop-color="#c9f06a" stop-opacity="0"></stop></linearGradient></defs>
    ${grid}<line class="history-zero" x1="${margin.left}" y1="${zeroY}" x2="${width - margin.right}" y2="${zeroY}"></line>
    <path class="history-area" d="${area}"></path><polyline class="history-line" points="${points}"></polyline>
    <circle class="history-dot" cx="${x(selectedIndex)}" cy="${y(selectedValue)}" r="6"></circle>
    <text class="history-value-label" x="${x(selectedIndex)}" y="${y(selectedValue) - 13}" text-anchor="middle">${escapeHtml(decimalFormatter.format(selectedValue))}</text>
    ${yearLabels}
  `;
  elements.historyExplanation.textContent = measure.description.it;
  elements.historySummary.textContent = `${measure.label.it}: ${formatBillions(series[0].actual[measure.id])} nel ${series[0].year} e ${formatBillions(series.at(-1).actual[measure.id])} nel ${series.at(-1).year}.`;

  const row = series[selectedIndex];
  const previous = series[selectedIndex - 1];
  const budget = row.budget?.[measure.id];
  const yearDelta = previous ? row.actual[measure.id] - previous.actual[measure.id] : null;
  const budgetDelta = Number.isFinite(budget) ? row.actual[measure.id] - budget : null;
  elements.historyComparison.innerHTML = `
    <div><span>${row.year}, rendiconto</span><b>${escapeHtml(formatBillions(row.actual[measure.id]))}</b><small>dato pubblicato</small></div>
    <div><span>Rispetto al ${previous?.year ?? "—"}</span><b>${yearDelta === null ? "—" : escapeHtml(formatBillions(yearDelta, { signed: true }))}</b><small>${previous ? formatPercent(changePercent(row.actual[measure.id], previous.actual[measure.id])) : "nessun confronto"}</small></div>
    <div><span>Rispetto alla legge</span><b>${budgetDelta === null ? "—" : escapeHtml(formatBillions(budgetDelta, { signed: true }))}</b><small>${budgetDelta === null ? "dato non disponibile" : "risultato meno previsione"}</small></div>
  `;
}

function renderAccounts() {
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
  elements.accountYear.innerHTML = [...state.accounts.series].reverse().map(item => `<option value="${item.year}">${item.year}</option>`).join("");
  elements.accountYear.value = String(state.accountYear);
  elements.historyMeasure.innerHTML = state.accounts.measures.map(measure => `<option value="${escapeHtml(measure.id)}">${escapeHtml(measure.label.it)}</option>`).join("");
  elements.historyMeasure.value = state.historyMeasure;
  const sourceLabels = { actual: "Rendiconto", budget: "Legge di bilancio", "spending-detail": "Dettaglio spese", "revenue-detail": "Dettaglio entrate", "spending-deep": "Spese per missione", "revenue-deep": "Entrate analitiche" };
  elements.accountSourceLinks.innerHTML = state.accounts.source.datasets.map(source => `<a href="${escapeHtml(source.apiUrl)}" target="_blank" rel="noreferrer">${sourceLabels[source.role] ?? "Fonte"} · ${escapeHtml(source.code)} ↗</a>`).join("");
  renderSankey();
  renderHistory();
}

function filteredItems() {
  const query = normalizeSearch(state.filters.search.trim());
  const tokens = query.split(/\s+/).filter(Boolean);
  const items = state.mode === "families" ? state.catalog.families : state.catalog.datasets;
  return items.filter(item => {
    if (state.filters.content && item.contentType !== state.filters.content) return false;
    if (state.filters.theme && item.theme !== state.filters.theme) return false;
    const cadences = state.mode === "families" ? item.cadences : [item.temporal.cadence];
    if (state.filters.cadence && !cadences.includes(state.filters.cadence)) return false;
    if (!tokens.length) return true;
    const haystack = normalizeSearch([
      item.title,
      item.description,
      item.code,
      item.theme,
      item.contentType,
      ...item.tags
    ].join(" "));
    return tokens.every(token => haystack.includes(token));
  });
}

function familyCard(family) {
  const period = family.yearStart && family.yearEnd
    ? (family.yearStart === family.yearEnd ? family.yearStart : `${family.yearStart}–${family.yearEnd}`)
    : family.cadences.join(", ");
  return `
    <article class="dataset-card family-card">
      <div class="dataset-meta">
        <span class="content-badge">${escapeHtml(family.contentType)}</span>
        <span class="edition-count">${numberFormatter.format(family.datasetCount)} pubblicazioni</span>
      </div>
      <h3>${escapeHtml(family.title)}</h3>
      <p>${escapeHtml(family.description || "Descrizione non disponibile nei metadati.")}</p>
      <div class="dataset-facts">
        <span><b>Periodo catalogo</b>${escapeHtml(String(period || "—"))}</span>
        <span><b>Formato</b>${escapeHtml(family.formats.join(", ") || "—")}</span>
      </div>
      <button type="button" class="card-link" data-family-id="${escapeHtml(family.id)}">Capire questa famiglia <span aria-hidden="true">↗</span></button>
    </article>
  `;
}

function datasetCard(dataset) {
  const years = dataset.temporal.years;
  const period = years.length > 1 ? `${years[0]}–${years.at(-1)}` : years[0] ?? dataset.temporal.cadence;
  const formats = dataset.formats.slice(0, 3);
  return `
    <article class="dataset-card">
      <div class="dataset-meta">
        <span class="content-badge">${escapeHtml(dataset.contentType)}</span>
        <time datetime="${escapeHtml(dataset.updated ?? "")}">${escapeHtml(formatDate(dataset.updated))}</time>
      </div>
      <h3>${escapeHtml(dataset.title)}</h3>
      <p>${escapeHtml(dataset.description || "Descrizione non disponibile nei metadati.")}</p>
      <div class="dataset-facts">
        <span><b>Periodo</b>${escapeHtml(String(period))}</span>
        <span><b>Formato</b>${escapeHtml(formats.join(", ") || "—")}</span>
      </div>
      <button type="button" class="card-link" data-dataset-id="${escapeHtml(dataset.id)}">Apri la scheda <span aria-hidden="true">↗</span></button>
    </article>
  `;
}

function renderCatalog({ resetVisible = false } = {}) {
  if (resetVisible) state.visible = PAGE_SIZE;
  const items = filteredItems();
  elements.resultCount.textContent = numberFormatter.format(items.length);
  elements.resultLabel.textContent = state.mode === "families" ? "famiglie" : "pubblicazioni";
  elements.grid.innerHTML = items.slice(0, state.visible).map(item => state.mode === "families" ? familyCard(item) : datasetCard(item)).join("");
  elements.grid.setAttribute("aria-busy", "false");
  elements.empty.hidden = items.length !== 0;
  elements.loadMore.hidden = items.length <= state.visible;
  elements.loadMore.textContent = `Mostra altre ${numberFormatter.format(Math.min(PAGE_SIZE, items.length - state.visible))} ${state.mode === "families" ? "famiglie" : "pubblicazioni"}`;
}

function resourceList(resources) {
  if (!resources.length) return "<p class=\"no-resources\">Nessuna risorsa ufficiale collegata nei metadati.</p>";
  return `<ul class="resource-list">${resources.map(resource => `
    <li>
      <span class="format-icon">${escapeHtml(resource.format.slice(0, 4))}</span>
      <span><b>${escapeHtml(resource.name)}</b><small>${escapeHtml(resource.kind)}${formatBytes(resource.size) ? ` · ${formatBytes(resource.size)}` : ""}</small></span>
      <a href="${escapeHtml(resource.url)}" target="_blank" rel="noreferrer" aria-label="Apri ${escapeHtml(resource.name)}">↗</a>
    </li>
  `).join("")}</ul>`;
}

function openDataset(id) {
  const dataset = state.catalog.datasets.find(item => item.id === id);
  if (!dataset) return;
  const yearLabel = dataset.temporal.years.length ? dataset.temporal.years.join(", ") : "Non esplicitato";
  elements.dialogContent.innerHTML = `
    <p class="dialog-theme">${escapeHtml(dataset.theme)}</p>
    <h2>${escapeHtml(dataset.title)}</h2>
    ${dataset.code ? `<p class="dataset-code">${escapeHtml(dataset.code)}</p>` : ""}
    <p class="dialog-description">${escapeHtml(dataset.description || "Descrizione non disponibile nei metadati MEF.")}</p>
    <div class="dialog-facts">
      <div><span>Contenuto <i>inferenza</i></span><b>${escapeHtml(dataset.contentType)}</b></div>
      <div><span>Copertura <i>inferenza</i></span><b>${escapeHtml(dataset.temporal.cadence)}</b></div>
      <div><span>Anni nei metadati</span><b>${escapeHtml(yearLabel)}</b></div>
      <div><span>Aggiornato</span><b>${escapeHtml(formatDate(dataset.updated))}</b></div>
    </div>
    <h3>Risorse ufficiali</h3>
    ${resourceList(dataset.resources)}
    <div class="dialog-tags">${dataset.tags.map(tag => `<span>${escapeHtml(tag)}</span>`).join("")}</div>
    <a class="api-link" href="${escapeHtml(dataset.apiUrl)}" target="_blank" rel="noreferrer">Vedi i metadati originali nell’API BDAP ↗</a>
  `;
  if (!elements.dialog.open) elements.dialog.showModal();
}

function openFamily(id) {
  const family = state.catalog.families.find(item => item.id === id);
  if (!family) return;
  const members = state.catalog.datasets.filter(dataset => dataset.familyId === id);
  const representative = members.find(dataset => dataset.id === family.representativeId) ?? members[0];
  const period = family.yearStart ? `${family.yearStart}${family.yearEnd !== family.yearStart ? `–${family.yearEnd}` : ""}` : "Non espresso nei titoli";
  elements.dialogContent.innerHTML = `
    <p class="dialog-theme">${escapeHtml(family.theme)} · Famiglia di prodotto</p>
    <h2>${escapeHtml(family.title)}</h2>
    <p class="dialog-description">${escapeHtml(family.description || "Descrizione non disponibile nei metadati MEF.")}</p>
    <div class="dialog-facts">
      <div><span>Pubblicazioni collegate</span><b>${numberFormatter.format(family.datasetCount)}</b></div>
      <div><span>Periodo nei titoli</span><b>${escapeHtml(period)}</b></div>
      <div><span>Contenuto <i>inferenza</i></span><b>${escapeHtml(family.contentType)}</b></div>
      <div><span>Formati dati</span><b>${escapeHtml(family.formats.join(", ") || "—")}</b></div>
    </div>
    <h3>Pubblicazioni più recenti</h3>
    <ul class="edition-list">${members.slice(0, 8).map(member => `
      <li><button type="button" data-dialog-dataset="${escapeHtml(member.id)}"><span>${escapeHtml(member.title)}</span><small>${escapeHtml(formatDate(member.updated))} ↗</small></button></li>
    `).join("")}</ul>
    ${members.length > 8 ? `<p class="edition-note">Altre ${numberFormatter.format(members.length - 8)} pubblicazioni della stessa famiglia sono ricercabili nel catalogo.</p>` : ""}
    <a class="api-link" href="${escapeHtml(representative.apiUrl)}" target="_blank" rel="noreferrer">Apri un record rappresentativo nell’API BDAP ↗</a>
  `;
  if (!elements.dialog.open) elements.dialog.showModal();
}

function renderAtlas() {
  elements.atlasMethod.textContent = state.atlas.method;
  elements.atlasGrid.innerHTML = state.atlas.profiles.map((profile, index) => `
    <article class="atlas-card">
      <div class="atlas-card-head"><span>${String(index + 1).padStart(2, "0")}</span><p>${escapeHtml(profile.theme)}</p></div>
      <h3>${escapeHtml(profile.title)}</h3>
      <dl>
        <div><dt>Grana</dt><dd>${escapeHtml(profile.grain)}</dd></div>
        <div><dt>Copertura</dt><dd>${escapeHtml(profile.coverage)}</dd></div>
        <div><dt>Misure osservate</dt><dd>${escapeHtml(profile.measures.join(" · "))}</dd></div>
        <div><dt>Chiavi</dt><dd>${escapeHtml(profile.keys.join(" · "))}</dd></div>
      </dl>
      <p class="atlas-use"><b>Ci permette di</b> ${escapeHtml(profile.use)}</p>
      <p class="atlas-limit"><b>Attenzione</b> ${escapeHtml(profile.limit)}</p>
      <div class="atlas-evidence">Schemi verificati: ${profile.evidence.map(code => `<code>${escapeHtml(code)}</code>`).join(" ")}</div>
    </article>
  `).join("");
}

function readFilters() {
  state.filters.search = elements.search.value;
  state.filters.content = elements.contentFilter.value;
  state.filters.theme = elements.themeFilter.value;
  state.filters.cadence = elements.cadenceFilter.value;
  renderCatalog({ resetVisible: true });
}

function bindEvents() {
  elements.sankeyBack.addEventListener("click", closeAccountDetail);
  elements.accountSankey.addEventListener("click", event => {
    const target = event.target.closest("[data-detail]");
    if (target) openAccountDetail(target.dataset.detail, target.dataset.child ?? null, target.dataset.leaf ?? null);
  });
  elements.accountSankey.addEventListener("keydown", event => {
    const target = event.target.closest("[data-detail]");
    if (target && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      openAccountDetail(target.dataset.detail, target.dataset.child ?? null, target.dataset.leaf ?? null);
    }
  });
  elements.detailClose.addEventListener("click", closeAccountDetail);
  elements.accountYear.addEventListener("change", () => {
    state.accountYear = Number(elements.accountYear.value);
    renderSankey();
    renderHistory();
  });
  elements.historyMeasure.addEventListener("change", () => {
    state.historyMeasure = elements.historyMeasure.value;
    renderHistory();
  });
  elements.form.addEventListener("input", readFilters);
  elements.form.addEventListener("submit", event => event.preventDefault());
  elements.loadMore.addEventListener("click", () => {
    state.visible += PAGE_SIZE;
    renderCatalog();
  });
  elements.reset.addEventListener("click", () => {
    elements.form.reset();
    readFilters();
  });
  elements.themeStrip.addEventListener("click", event => {
    const button = event.target.closest("[data-theme]");
    if (!button) return;
    elements.themeFilter.value = button.dataset.theme;
    readFilters();
    elements.grid.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  document.querySelectorAll("[data-catalog-theme]").forEach(link => link.addEventListener("click", () => {
    elements.themeFilter.value = link.dataset.catalogTheme;
    readFilters();
  }));
  elements.grid.addEventListener("click", event => {
    const familyButton = event.target.closest("[data-family-id]");
    if (familyButton) {
      openFamily(familyButton.dataset.familyId);
      return;
    }
    const button = event.target.closest("[data-dataset-id]");
    if (button) openDataset(button.dataset.datasetId);
  });
  document.querySelectorAll("[data-mode]").forEach(button => button.addEventListener("click", () => {
    state.mode = button.dataset.mode;
    document.querySelectorAll("[data-mode]").forEach(item => item.classList.toggle("active", item === button));
    renderCatalog({ resetVisible: true });
  }));
  document.querySelector(".dialog-close").addEventListener("click", () => elements.dialog.close());
  elements.dialogContent.addEventListener("click", event => {
    const button = event.target.closest("[data-dialog-dataset]");
    if (button) openDataset(button.dataset.dialogDataset);
  });
  elements.dialog.addEventListener("click", event => {
    if (event.target === elements.dialog) elements.dialog.close();
  });
  document.addEventListener("keydown", event => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLocaleLowerCase() === "k") {
      event.preventDefault();
      elements.search.focus();
    }
  });
}

async function initialize() {
  try {
    const [catalogResponse, atlasResponse, accountsResponse] = await Promise.all([
      fetch("/data/catalog.json", { cache: "no-store" }),
      fetch("/data/atlas.json", { cache: "no-store" }),
      fetch("/data/state-account.json", { cache: "no-store" })
    ]);
    if (!catalogResponse.ok || !atlasResponse.ok || !accountsResponse.ok) throw new Error(`HTTP ${catalogResponse.status}/${atlasResponse.status}/${accountsResponse.status}`);
    [state.catalog, state.atlas, state.accounts] = await Promise.all([catalogResponse.json(), atlasResponse.json(), accountsResponse.json()]);
    renderSummary();
    renderAccounts();
    renderCatalog();
    renderAtlas();
    bindEvents();
  } catch (error) {
    console.error(error);
    elements.grid.setAttribute("aria-busy", "false");
    elements.error.hidden = false;
  }
}

initialize();
