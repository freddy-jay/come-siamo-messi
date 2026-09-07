// Tutti i grafici del sito, in Apache ECharts: la serie storica con selezione dell'anno e
// confronto fra due anni trascinando, la barra a tasselli e le barre orizzontali per le
// scomposizioni. I moduli delle pagine descrivono i dati, il disegno sta qui.

import { changePercent, decimalFormatter, escapeHtml, escapeLabel, formatCompactMoney, formatPercent } from "./format.ts";
import { THEME } from "../theme.ts";
import { t } from "./i18n.ts";
import { realFactor } from "./inflation.ts";
import { state } from "./state.ts";

// Chiamata a ogni render, non solo al primo: se il punto selezionato è già visibile
// (per esempio dopo un tocco su un punto già a schermo) non tocchiamo lo scroll, altrimenti
// la vista scatterebbe sotto il dito dell'utente a ogni interazione.
export function scrollChartToLatest(container) {
  if (!container) return;
  requestAnimationFrame(() => {
    const selected = container.querySelector(".selected");
    if (!selected) {
      container.scrollLeft = container.scrollWidth;
      return;
    }
    const containerBox = container.getBoundingClientRect();
    const targetBox = selected.getBoundingClientRect();
    const alreadyVisible = targetBox.left >= containerBox.left - 1 && targetBox.right <= containerBox.right + 1;
    // Solo scroll orizzontale del contenitore: scrollIntoView sposterebbe anche la pagina
    // in verticale, facendola saltare fino al grafico appena aperta.
    if (!alreadyVisible) container.scrollLeft += targetBox.left + targetBox.width / 2 - (containerBox.left + containerBox.width / 2);
  });
}

// Primo passo della migrazione dei grafici a ECharts (vendorizzato in /vendor/echarts.min.js,
// niente npm né build: un solo file statico). Le schede-missione usano la libreria; gli altri
// grafici seguiranno. L'istanza vive sul contenitore e si aggiorna con setOption; la selezione
// dell'anno passa da onSelectYear, così lo stato resta l'unica fonte di verità come per l'SVG.
// Confronto fra due anni: si trascina da un punto all'altro del grafico e sotto compare
// la differenza. Per gli importi in euro aggiungiamo anche il confronto a parità di potere
// d'acquisto, perché fra il 2003 e oggi metà della crescita nominale è inflazione.
function compareSummary(points, fromIndex, toIndex, { formatValue, money, share }) {
  const [start, end] = fromIndex <= toIndex ? [points[fromIndex], points[toIndex]] : [points[toIndex], points[fromIndex]];
  if (!start || !end || !Number.isFinite(start.value) || !Number.isFinite(end.value)) return null;
  const delta = end.value - start.value;
  const sign = delta > 0 ? "+" : "";
  // Su una serie di quote la differenza si misura in punti percentuali, non in percentuale:
  // dal 12,3% al 13,0% sono 0,7 punti, non "+5,7%", che sarebbe la variazione della quota.
  const projectedNote = points.slice(Math.min(fromIndex, toIndex), Math.max(fromIndex, toIndex) + 1).some(item => item.projected)
    ? `<small>${t`Nell’intervallo scelto ci sono anni di previsione, non solo dati osservati.`}</small>`
    : "";
  if (share) {
    return (
      `<b>${start.year} → ${end.year}</b><span>${escapeHtml(t`${sign}${decimalFormatter.format(delta)} punti`)}</span>` +
      `<small>${t`La quota passa da ${escapeHtml(formatValue(start.value))} a ${escapeHtml(formatValue(end.value))}. Essendo un rapporto, non cambia con la rivalutazione per l’inflazione.`}</small>` +
      projectedNote
    );
  }
  // Su una serie di saldi negativi (il fabbisogno) una percentuale col segno mentirebbe:
  // un disavanzo che raddoppia è "+100%" di disavanzo, non un calo. Quando i due valori
  // hanno segno diverso la percentuale non significa niente e non la mostriamo.
  const bothPositive = start.value > 0 && end.value > 0;
  const bothNegative = start.value < 0 && end.value < 0;
  const percent = bothPositive ? changePercent(end.value, start.value) : bothNegative ? changePercent(Math.abs(end.value), Math.abs(start.value)) : null;
  const lines = [
    `<b>${start.year} → ${end.year}</b><span>${escapeHtml(`${sign}${formatValue(delta)}`)}</span>${percent === null ? "" : `<span>${escapeHtml(formatPercent(percent))}</span>`}`
  ];
  if (bothNegative) lines.push(`<small>${t`La percentuale misura quanto è cresciuto o calato il saldo negativo, non un guadagno.`}</small>`);
  if (percent === null) lines.push(`<small>${t`Il valore cambia segno tra i due anni: una variazione percentuale qui non direbbe nulla.`}</small>`);
  if (projectedNote) lines.push(projectedNote);
  if (money) {
    if (state.valueMode === "real") {
      lines.push(`<small>${t`Valori già rivalutati a euro ${state.inflationBaseYear}: la differenza è al netto dell’inflazione.`}</small>`);
    } else {
      const startFactor = realFactor(start.year);
      const endFactor = realFactor(end.year);
      if (startFactor && endFactor) {
        const realStart = start.value * startFactor;
        const realEnd = end.value * endFactor;
        const realDelta = realEnd - realStart;
        const realSign = realDelta > 0 ? "+" : "";
        // Stessa regola di sopra: su valori negativi la percentuale si legge sulla grandezza.
        const realPercent = bothPositive ? changePercent(realEnd, realStart) : bothNegative ? changePercent(Math.abs(realEnd), Math.abs(realStart)) : null;
        lines.push(
          `<small>${t`In euro di oggi il ${start.year} vale ${escapeHtml(formatValue(realStart))}: al netto dell’inflazione la differenza è ${escapeHtml(`${realSign}${formatValue(realDelta)}`)}${realPercent === null ? "" : ` (${escapeHtml(formatPercent(realPercent))})`}.`}</small>`
        );
      } else {
        lines.push(`<small>${t`L’indice ISTAT non copre uno dei due anni: qui il confronto resta in euro come pubblicati.`}</small>`);
      }
    }
  }
  return lines.join("");
}

export function renderEchartsTimeLine(container, points, selectedYear, options) {
  const {
    formatValue,
    ariaTitle,
    onSelectYear = null,
    shortFormat = formatValue,
    zeroBased = true,
    dark = false,
    money = false,
    share = false,
    breakLabel = t`interruzione di serie`
  } = options;
  if (!window.echarts || !container) return;
  // Su fondi scuri (pannello storico, scheda interessi) la palette si inverte:
  // linea lime, testi bianchi attenuati, punto selezionato bianco.
  const palette = dark
    ? {
        line: THEME.lime,
        area: THEME.limeArea,
        axis: THEME.onDarkAxis,
        axisLine: THEME.onDarkAxisLine,
        grid: THEME.onDarkGrid,
        selected: { color: THEME.white, borderColor: THEME.italyRed, borderWidth: 2 }
      }
    : {
        line: THEME.green,
        area: THEME.greenArea,
        axis: THEME.axisText,
        axisLine: THEME.hairline,
        grid: THEME.grid,
        selected: { color: THEME.italyRed, borderColor: THEME.white, borderWidth: 2 }
      };
  const chart = window.echarts.getInstanceByDom(container) ?? window.echarts.init(container, null, { renderer: "svg" });
  const years = points.map(item => item.year);
  // Interruzioni di serie (cambi di definizione, inizio delle previsioni): una linea
  // verticale tratteggiata, come nella versione SVG fatta a mano.
  const breakLines = points.map((item, index) => (item.flag ? { xAxis: index, label: { show: false } } : null)).filter(Boolean);
  // Gli anni previsti (non osservati) hanno una fascia di sfondo dedicata e ogni
  // punto lo dichiara nel tooltip: un dato stimato non deve sembrare un dato rilevato.
  const firstProjected = points.findIndex(item => item.projected);
  // Cambiando misura o scena la serie non è più la stessa: un confronto ereditato
  // punterebbe ad anni che non ci sono più.
  const signature = years.join(",");
  if (container._compareSignature !== signature) {
    container._compareSignature = signature;
    container._compare = null;
  }
  container._timeline = { years, selectedYear, onSelectYear, points, formatValue, money, share, dark };
  container.setAttribute("aria-label", ariaTitle);
  const markAreas = () => {
    const ranges = [];
    if (firstProjected >= 0)
      ranges.push([{ name: t`Previsione`, xAxis: Math.max(firstProjected - 1, 0), itemStyle: { color: THEME.forecastBand } }, { xAxis: points.length - 1 }]);
    const compare = container._compare;
    if (compare)
      ranges.push([
        { xAxis: Math.min(compare.from, compare.to), itemStyle: { color: dark ? THEME.compareBandDark : THEME.compareBand } },
        { xAxis: Math.max(compare.from, compare.to) }
      ]);
    return ranges.length
      ? {
          silent: true,
          label: { show: true, position: "insideTop", color: dark ? THEME.onDarkLabel : THEME.forecastLabel, fontSize: 11, fontWeight: 700 },
          data: ranges
        }
      : undefined;
  };
  chart.setOption({
    animation: false,
    grid: { left: 10, right: 16, top: 26, bottom: 6, containLabel: true },
    tooltip: {
      trigger: "axis",
      triggerOn: "mousemove|click",
      axisPointer: { type: "line", lineStyle: { color: THEME.italyRed, width: 1 } },
      formatter: params => {
        const point = points[params[0].dataIndex];
        if (!point || !Number.isFinite(point.value)) return t`${params[0].axisValue}: dato non disponibile`;
        return `${params[0].axisValue}: ${formatValue(point.value)}${point.projected ? `<br>${t`previsione, non dato osservato`}` : ""}${point.flag ? `<br>${breakLabel}` : ""}`;
      },
      backgroundColor: THEME.greenDark,
      borderWidth: 0,
      textStyle: { color: THEME.white, fontSize: 12 }
    },
    xAxis: {
      type: "category",
      data: years,
      boundaryGap: false,
      axisLine: { lineStyle: { color: palette.axisLine } },
      axisTick: { show: false },
      axisLabel: { color: palette.axis, fontSize: 11 }
    },
    yAxis: {
      type: "value",
      // Con serie lontane dallo zero (tassi, quote sul PIL) l'asse si adatta ai dati;
      // per gli importi di bilancio invece lo zero resta il riferimento.
      min: zeroBased ? 0 : undefined,
      scale: !zeroBased,
      axisLabel: { color: palette.axis, fontSize: 11, formatter: value => shortFormat(value) },
      splitLine: { lineStyle: { color: palette.grid } }
    },
    series: [
      {
        type: "line",
        symbol: "circle",
        data: points.map(item => ({
          value: Number.isFinite(item.value) ? item.value : null,
          symbolSize: item.year === selectedYear ? 11 : 6,
          itemStyle: item.year === selectedYear ? palette.selected : { color: item.projected ? THEME.orange : palette.line }
        })),
        lineStyle: { color: palette.line, width: 2.5 },
        areaStyle: zeroBased ? { color: palette.area } : undefined,
        markLine: breakLines.length
          ? {
              silent: true,
              symbol: "none",
              lineStyle: { color: THEME.orange, type: "dashed", width: 1.5, opacity: 0.6 },
              data: breakLines
            }
          : undefined,
        markArea: markAreas()
      }
    ]
  });
  // Il pannello del confronto vive accanto al grafico: così ogni serie del sito lo eredita
  // senza che ciascuna pagina debba aggiungerlo al proprio markup.
  let panel = container.nextElementSibling?.classList.contains("timeline-compare") ? container.nextElementSibling : null;
  if (!panel) {
    panel = document.createElement("div");
    panel.className = "timeline-compare";
    panel.hidden = true;
    container.insertAdjacentElement("afterend", panel);
    panel.addEventListener("click", event => {
      if (!event.target.closest("[data-compare-clear]")) return;
      container._compare = null;
      container._renderCompare?.();
    });
  }
  if (dark) panel.classList.add("dark");
  container._renderCompare = () => {
    const meta = container._timeline;
    const compare = container._compare;
    const summary = compare ? compareSummary(meta.points, compare.from, compare.to, meta) : null;
    panel.hidden = !summary;
    if (summary) panel.innerHTML = `<div>${summary}</div><button type="button" data-compare-clear aria-label="${t`Azzera il confronto`}">×</button>`;
    chart.setOption({ series: [{ markArea: markAreas() }] });
  };
  container._renderCompare();
  if (!container.dataset.timelineBound) {
    container.dataset.timelineBound = "1";
    // Trascinando da un punto all'altro si confrontano due anni; mentre il dito o il mouse
    // sono giù la selezione dell'anno resta ferma, altrimenti il grafico farebbe due cose
    // insieme e l'anno finirebbe sempre sull'estremo del trascinamento.
    let dragOrigin = null;
    const indexAt = event => {
      const box = container.getBoundingClientRect();
      const point = chart.convertFromPixel({ seriesIndex: 0 }, [event.clientX - box.left, event.clientY - box.top]);
      const total = container._timeline?.years.length ?? 0;
      if (!point || !total) return null;
      return Math.max(0, Math.min(total - 1, Math.round(point[0])));
    };
    container.addEventListener("pointerdown", event => {
      if (event.button != null && event.button !== 0) return;
      dragOrigin = indexAt(event);
      container._dragging = false;
      // Con la cattura del puntatore il trascinamento sopravvive anche se il dito esce dal
      // grafico o se la libreria ridisegna l'SVG sotto di lui: senza, un pointerleave a
      // metà corsa interromperebbe il confronto a un anno a caso.
      try {
        container.setPointerCapture(event.pointerId);
      } catch {
        /* niente cattura: si continua con gli eventi normali */
      }
    });
    container.addEventListener("pointermove", event => {
      if (dragOrigin === null) return;
      const index = indexAt(event);
      if (index === null || index === dragOrigin) return;
      container._dragging = true;
      container._compare = { from: dragOrigin, to: index };
      container._renderCompare();
    });
    const endDrag = event => {
      // Una pressione senza trascinamento è un tocco: azzera il confronto e lascia che
      // sia la selezione dell'anno a rispondere.
      if (dragOrigin !== null && !container._dragging && container._compare) {
        container._compare = null;
        container._renderCompare();
      }
      dragOrigin = null;
      container._dragging = false;
      if (event?.pointerId != null && container.hasPointerCapture?.(event.pointerId)) {
        container.releasePointerCapture(event.pointerId);
      }
    };
    container.addEventListener("pointerup", endDrag);
    container.addEventListener("pointercancel", endDrag);
    // updateAxisPointer copre sia il tocco singolo sia il passaggio sul grafico:
    // sostituisce il vecchio scrub manuale. Il confronto con selectedYear evita re-render a vuoto.
    chart.on("updateAxisPointer", event => {
      const meta = container._timeline;
      const axisInfo = event.axesInfo?.[0];
      if (!meta || !meta.onSelectYear || !axisInfo || container._dragging) return;
      const year = meta.years[axisInfo.value];
      if (year != null && year !== meta.selectedYear) meta.onSelectYear(year);
    });
    // Da tastiera: frecce per muoversi di anno in anno, Home/End per gli estremi.
    // Con l'SVG fatto a mano ogni punto era tabbabile; qui il grafico è un unico stop.
    if (onSelectYear) {
      container.tabIndex = 0;
      container.setAttribute("role", "slider");
      container.addEventListener("keydown", event => {
        const meta = container._timeline;
        if (!meta?.onSelectYear) return;
        const index = meta.years.indexOf(meta.selectedYear);
        // Con Maiusc le frecce allargano il confronto invece di spostare l'anno: è
        // l'equivalente da tastiera del trascinamento fra due punti. Esc lo azzera.
        if (event.key === "Escape" && container._compare) {
          event.preventDefault();
          container._compare = null;
          container._renderCompare();
          return;
        }
        if (event.shiftKey && ["ArrowLeft", "ArrowRight"].includes(event.key)) {
          event.preventDefault();
          const from = container._compare?.from ?? index;
          const current = container._compare?.to ?? index;
          const to = event.key === "ArrowLeft" ? Math.max(0, current - 1) : Math.min(meta.years.length - 1, current + 1);
          if (to === from && !container._compare) return;
          container._compare = { from, to };
          container._renderCompare();
          return;
        }
        let next = null;
        if (event.key === "ArrowLeft" || event.key === "ArrowDown") next = Math.max(0, index - 1);
        else if (event.key === "ArrowRight" || event.key === "ArrowUp") next = Math.min(meta.years.length - 1, index + 1);
        else if (event.key === "Home") next = 0;
        else if (event.key === "End") next = meta.years.length - 1;
        if (next === null || meta.years[next] === meta.selectedYear) return;
        event.preventDefault();
        meta.onSelectYear(meta.years[next]);
      });
    }
    new ResizeObserver(() => chart.resize()).observe(container);
  }
  const currentPoint = points.find(item => item.year === selectedYear);
  container.setAttribute(
    "aria-valuetext",
    `${selectedYear}: ${currentPoint && Number.isFinite(currentPoint.value) ? formatValue(currentPoint.value) : t`dato non disponibile`}`
  );
  // Con role="slider" lo screen reader annuncia una posizione: senza aria-valuenow e senza gli
  // estremi resta un cursore che non dice su quale anno si trova ne' quanti anni ha davanti.
  if (onSelectYear && years.length && Number.isFinite(selectedYear)) {
    container.setAttribute("aria-orientation", "horizontal");
    container.setAttribute("aria-valuemin", String(years[0]));
    container.setAttribute("aria-valuemax", String(years.at(-1)));
    container.setAttribute("aria-valuenow", String(selectedYear));
  }
}

// Stage dei playground basato su ECharts: il markup resta stabile tra i render della stessa
// scena, così il factory riusa il contenitore e l'istanza si aggiorna con setOption.
export function echartsStage(ariaLabel) {
  return `<p class="analysis-play-hint"><span aria-hidden="true">↔</span> ${t`Tocca un anno per sceglierlo · trascina da un anno all’altro per confrontarli`}</p><div class="stage-echart analysis-echart" role="img" aria-label="${escapeHtml(ariaLabel)}"></div>`;
}

export function mountStageTimeLine(stage, points, selectedYear, options) {
  renderEchartsTimeLine(stage.querySelector(".stage-echart"), points, selectedYear, options);
}

// Barra unica a tasselli in ECharts (imposte, blocchi di spesa, costi sanità): ogni
// tassello è cliccabile con tooltip; la legenda sotto resta in HTML e continua a passare
// dal click del factory (data-stage-key), così tutte le voci hanno un bersaglio comodo.
const STACK_COLORS = [THEME.green, THEME.greenMid, THEME.blue];

export function stackedBarStage(items, total, selected, key = "focus") {
  return `<div class="stack-board"><div class="stack-total"><b>${escapeHtml(formatCompactMoney(total))}</b><span>${t`tocca un colore per aprirlo`}</span></div><div class="stage-echart stack-echart" role="img" aria-label="${t`Composizione per voce`}"></div><div class="stack-legend">${items.map(item => `<button type="button" class="${item.key === selected ? "selected" : ""}" data-stage-key="${key}" data-stage-value="${escapeHtml(item.key)}">${escapeLabel(item.short ?? item.label)}</button>`).join("")}</div></div>`;
}

export function mountStackedBar(stage, items, selectedKey, onSelectKey) {
  const container = stage.querySelector(".stack-echart");
  if (!window.echarts || !container) return;
  const chart = window.echarts.getInstanceByDom(container) ?? window.echarts.init(container, null, { renderer: "svg" });
  const total = items.reduce((sum, item) => sum + item.value, 0) || 1;
  // Sui contenitori stretti i nomi non stanno dentro i tasselli e si accavallano:
  // lì restano solo colori e tooltip, i nomi sono già tutti nella legenda sotto.
  const narrow = container.clientWidth > 0 && container.clientWidth < 560;
  chart.setOption({
    animation: false,
    grid: { left: 0, right: 0, top: 4, bottom: 4 },
    xAxis: { type: "value", show: false, max: total },
    yAxis: { type: "category", show: false, data: [""] },
    tooltip: {
      trigger: "item",
      confine: true,
      formatter: params => {
        const item = items[params.seriesIndex];
        return `${escapeLabel(item.short ?? item.label)}: ${formatCompactMoney(item.value)} · ${decimalFormatter.format((item.value / total) * 100)}%`;
      },
      backgroundColor: THEME.greenDark,
      borderWidth: 0,
      textStyle: { color: THEME.white, fontSize: 12 }
    },
    series: items.map((item, index) => {
      const share = item.value / total;
      return {
        name: item.short ?? item.label,
        type: "bar",
        stack: "totale",
        barWidth: 72,
        cursor: "pointer",
        data: [item.value],
        itemStyle: {
          color: STACK_COLORS[index % STACK_COLORS.length],
          borderColor: item.key === selectedKey ? THEME.white : THEME.onDarkBorder,
          borderWidth: item.key === selectedKey ? 3 : 1,
          borderRadius: items.length === 1 ? 18 : index === 0 ? [18, 0, 0, 18] : index === items.length - 1 ? [0, 18, 18, 0] : 0
        },
        label: {
          show: !narrow && share >= 0.16,
          color: index % STACK_COLORS.length === 2 ? THEME.ink : THEME.white,
          fontSize: 11,
          fontWeight: 700,
          overflow: "truncate",
          width: 150,
          formatter: () => item.short ?? item.label
        }
      };
    })
  });
  container._stack = { items, onSelectKey, narrow };
  container._remount = () => mountStackedBar(stage, items, selectedKey, onSelectKey);
  if (!container.dataset.stackBound) {
    container.dataset.stackBound = "1";
    chart.on("click", params => {
      const meta = container._stack;
      const item = meta.items[params.seriesIndex];
      if (item) meta.onSelectKey(item.key);
    });
    new ResizeObserver(() => {
      // Stessa guardia dei grafici a barre: l'ultima osservazione di un contenitore
      // rimosso dal DOM non deve rimontare la scena vecchia su quella nuova.
      if (!container.isConnected) return;
      chart.resize();
      const isNarrow = container.clientWidth > 0 && container.clientWidth < 560;
      if (isNarrow !== container._stack?.narrow) container._remount?.();
    }).observe(container);
  }
}

// Barre orizzontali ECharts per la scomposizione in categorie (finanziamento pensioni,
// strumenti/detentori/durate del debito). Il tocco su una barra o sulla sua etichetta
// apre la spiegazione nel riquadro sotto il grafico.
export function categoryBarStage(items, selected, ariaLabel, key = "slice") {
  const total = items.reduce((sum, item) => sum + item.value, 0) || 1;
  // Il grafico ECharts e' un'immagine sola: senza questi pulsanti la scelta di una voce
  // passerebbe solo dal click, e su schermo stretto la barra mostra la sola percentuale.
  const legend = items
    .map(
      item =>
        `<button type="button" data-stage-key="${escapeHtml(key)}" data-stage-value="${escapeHtml(item.key)}" aria-pressed="${item.key === selected.key}"><b>${escapeHtml(item.short)}</b><span>${escapeHtml(formatCompactMoney(item.value))} · ${escapeHtml(decimalFormatter.format((item.value / total) * 100))}%</span></button>`
    )
    .join("");
  return `<div class="stage-echart analysis-echart stage-echart-bars" role="img" aria-label="${escapeHtml(ariaLabel)}. ${escapeHtml(t`Ogni voce è anche un pulsante qui sotto, con importo e quota.`)}" style="height:${items.length * 52 + 30}px"></div><div class="bar-list-legend">${legend}</div><div class="bar-list-detail"><b>${escapeHtml(selected.short)} · ${escapeHtml(formatCompactMoney(selected.value))}</b><p>${escapeHtml(selected.label)}</p></div>`;
}

export function mountCategoryBars(stage, items, selectedKey, onSelectKey) {
  const container = stage.querySelector(".stage-echart");
  if (!window.echarts || !container) return;
  const chart = window.echarts.getInstanceByDom(container) ?? window.echarts.init(container, null, { renderer: "svg" });
  const total = items.reduce((sum, item) => sum + item.value, 0) || 1;
  // Su contenitori stretti "1063,2 mld € · 34,3%" non sta né dentro né fuori dalla barra:
  // resta solo la percentuale, l'importo completo è nel riquadro di spiegazione e nei numeri sotto.
  const narrow = container.clientWidth > 0 && container.clientWidth < 520;
  chart.setOption({
    animation: false,
    grid: { left: 8, right: 12, top: 6, bottom: 6, containLabel: true },
    xAxis: { type: "value", show: false, max: total },
    yAxis: {
      type: "category",
      inverse: true,
      triggerEvent: true,
      data: items.map(item => item.short ?? item.label),
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: THEME.ink, fontWeight: 700, fontSize: 12 }
    },
    tooltip: { show: false },
    series: [
      {
        type: "bar",
        barWidth: 24,
        cursor: "pointer",
        showBackground: true,
        backgroundStyle: { color: THEME.trackFill, borderRadius: 999 },
        data: items.map(item => {
          // L'etichetta sta fuori a destra, tranne sulle barre che occupano quasi tutta la
          // traccia, dove fuori non ci starebbe. Il confronto e' sul totale, cioe' sul fondo
          // scala dell'asse: misurandolo sulla barra piu' lunga, una barra al 20% del totale
          // finiva "dentro" pur essendo lunga pochi pixel, e a 390px l'importo si sovrapponeva
          // al nome della voce (")0,0%" su "Banche italiane").
          const inside = item.value / total > 0.72;
          return {
            value: item.value,
            itemStyle: { color: item.key === selectedKey ? THEME.italyRed : THEME.green, borderRadius: 999 },
            label: { position: inside ? "insideRight" : "right", color: inside ? THEME.white : THEME.ink, distance: inside ? 10 : 5 }
          };
        }),
        label: {
          show: true,
          fontWeight: 700,
          fontSize: 11,
          formatter: params => {
            const share = `${decimalFormatter.format((items[params.dataIndex].value / total) * 100)}%`;
            return narrow ? share : `${formatCompactMoney(items[params.dataIndex].value)} · ${share}`;
          }
        }
      },
      {
        // Zona di tocco invisibile larga quanto tutta la riga: una barra dell'1,8%
        // sarebbe altrimenti quasi impossibile da centrare col dito.
        type: "bar",
        barWidth: 24,
        barGap: "-100%",
        z: 10,
        cursor: "pointer",
        itemStyle: { color: "transparent" },
        label: { show: false },
        data: items.map(() => total)
      }
    ]
  });
  container._bars = { items, onSelectKey };
  container._narrow = narrow;
  container._remount = () => mountCategoryBars(stage, items, selectedKey, onSelectKey);
  if (!container.dataset.barsBound) {
    container.dataset.barsBound = "1";
    chart.on("click", params => {
      const meta = container._bars;
      const index = params.componentType === "yAxis" ? meta.items.findIndex(item => (item.short ?? item.label) === params.value) : params.dataIndex;
      const item = meta.items[index];
      if (item) meta.onSelectKey(item.key);
    });
    new ResizeObserver(() => {
      // Quando la scena cambia il contenitore esce dal DOM ma l'osservatore scatta
      // un'ultima volta (larghezza 0): senza questa guardia rimonterebbe i dati della
      // scena vecchia sopra il grafico nuovo, che vive in un contenitore diverso.
      if (!container.isConnected) return;
      chart.resize();
      // Ruotando il telefono o ridimensionando la finestra il formato delle etichette
      // (solo percentuale vs importo completo) va ricalcolato.
      const isNarrow = container.clientWidth > 0 && container.clientWidth < 520;
      if (isNarrow !== container._narrow) container._remount?.();
    }).observe(container);
  }
}
