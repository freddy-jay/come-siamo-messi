// Pagine "Come va l'Italia?": lavoro, crescita e pressione fiscale, con i governi in carica
// come fasce sullo sfondo del grafico. Montato da app.js su [data-come-va="lavoro|crescita|fisco"].
// Dati: /data/come-va.json (Eurostat, fonte esterna a BDAP); la cronologia dei governi è la
// stessa di analyses.json. Regola della pagina: i livelli sono della fonte; l'attribuzione di un
// periodo a un governo e ogni variazione "durante il governo X" sono calcoli dichiarati del portale.

// La regola di assegnazione delle tinte ai paesi sta in europe-model.js, condivisa con /europa,
// cosi' la Germania e' viola su tutte le pagine. La ricerca della query (?v=) viene passata al
// modulo. I colori stanno in theme.js, che li legge dal blocco :root di styles.css: theme.js ha
// bisogno del DOM, e questo file viene importato anche in Node (i test prendono da qui le
// funzioni pure sui governi), quindi si carica solo nel browser. Stesso guardiano di
// measureContext qui sotto.
import { AGGREGATES, assignCountryColors } from "./europe-model.ts";
const { THEME } = typeof document === "undefined" ? { THEME: null } : await import("./theme.ts");

const escape = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
// Le tinte brevi del grafico, prese da THEME. Si costruiscono dentro mountComeVa e non qui,
// perche' THEME e' nullo in Node, dove il file viene importato solo per le funzioni pure.
// pointer e' il grigio del cursore verticale del tooltip: prima era il rosso dei disoccupati su
// /lavoro, cioe' il rosso di "evidenza" del resto del sito. Un cursore del colore di una serie
// si scambia per la serie stessa.
const chartColors = () => ({
  eu: THEME.aggregateGrey,
  axis: THEME.axisText,
  axisLine: THEME.hairline,
  grid: THEME.grid,
  ink: THEME.ink,
  dark: THEME.greenDark,
  pointer: THEME.pointer
});
const DAY = 864e5;
const date = text => Date.parse(`${text}T00:00:00Z`);
// La larghezza vera del nome di un governo: serve per sapere se ci sta disteso nella fascia
// o, ruotato di novanta gradi, nell'altezza del pannello. Stimarla sul numero di lettere
// sbagliava di dieci pixel e lasciava senza nome proprio le fasce piu' larghe.
const BAND_FONT = "11px Arial, Helvetica, sans-serif";
const measureContext = typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
const nameWidth = (name, bold) => {
  if (!measureContext) return name.length * 6.4;
  measureContext.font = `${bold ? 800 : 700} ${BAND_FONT}`;
  return measureContext.measureText(name).width;
};

// --- periodi e governi (puri, testati) -------------------------------------------------------
export function quarterPeriod(quarter) {
  const [year, n] = quarter.split("-Q").map(Number);
  const month = (n - 1) * 3;
  return { key: quarter, year, quarter: n, start: Date.UTC(year, month, 1), end: Date.UTC(year, month + 3, 1), mid: Date.UTC(year, month + 1, 15) };
}
export function yearPeriod(year) {
  year = Number(year);
  return { key: String(year), year, quarter: null, start: Date.UTC(year, 0, 1), end: Date.UTC(year + 1, 0, 1), mid: Date.UTC(year, 6, 1) };
}
// Ogni periodo va al governo rimasto in carica per più giorni al suo interno: la stessa
// regola con cui analyses.json assegna gli anni di bilancio.
export function governmentFor(governments, period) {
  let best = null,
    days = 0;
  for (const government of governments) {
    const start = Math.max(period.start, date(government.start));
    const end = Math.min(period.end, government.end ? date(government.end) : Infinity);
    if (end - start > days) {
      days = end - start;
      best = government;
    }
  }
  return best;
}
// Il tratto di un governo nella serie: il primo periodo attribuito, il punto zero (il periodo
// precedente, l'ultimo concluso prima dell'insediamento) e l'ultimo periodo attribuito.
export function governmentSpan(governments, periods, government) {
  let first = -1,
    end = -1;
  periods.forEach((period, index) => {
    if (governmentFor(governments, period) === government) {
      if (first < 0) first = index;
      end = index;
    }
  });
  if (first < 0) return null;
  return { base: Math.max(first - 1, 0), end, truncated: first === 0 };
}
export const governmentAt = (governments, time) =>
  governments.find(government => time >= date(government.start) && (government.end ? time < date(government.end) : true)) ?? null;
const nearest = (periods, time) =>
  periods.reduce((best, period, index) => (Math.abs(period.mid - time) < Math.abs(periods[best].mid - time) ? index : best), 0);
const lastIndex = (values, end) => {
  let index = end;
  while (index >= 0 && values[index] == null) index -= 1;
  return index;
};

export function mountComeVa(root, snapshot, { t, locale }) {
  const C = chartColors();
  // Finite le tinte, il selettore blocca l'aggiunta di un altro paese.
  const COUNTRY_SLOTS = THEME.countryPalette.length;
  const page = root.dataset.comeVa;
  const governments = snapshot.governments;
  const current = governments.at(-1);
  const number = (digits = 1) => new Intl.NumberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const one = number(1),
    whole = number(0);
  const sign = value => (value > 0 ? "+" : value < 0 ? "−" : "±");
  const people = value => (Math.abs(value) >= 1000 ? t`${one.format(Math.abs(value) / 1000)} mln` : t`${whole.format(Math.abs(value))} mila`);
  const peopleDelta = value => `${sign(value)}${people(value)}`;
  const axisPeople = value =>
    Math.abs(value) >= 1000 ? t`${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value / 1000)} mln` : t`${whole.format(value)} mila`;
  const percent = value => `${one.format(value)}%`;
  const percentDelta = value => `${sign(value)}${one.format(Math.abs(value))}%`;
  const periodLabel = period => (period.quarter ? t`T${period.quarter} ${period.year}` : String(period.year));
  const governmentName = government => t`governo ${government.name}`;
  // L'articolo davanti a un numero segue la pronuncia ("dello 0,9%", "dell'8%", "del 12%"); la
  // traduzione inglese lascia cadere il segnaposto.
  const ofArticle = value => {
    if (!locale.startsWith("it")) return "";
    const n = Math.floor(Math.abs(value));
    if (n === 0) return "dello ";
    const vowel = n === 1 || n === 8 || n === 11 || (n >= 80 && n <= 89) || (n >= 800 && n <= 899);
    return vowel ? "dell’" : "del ";
  };
  const regionNames = new Intl.DisplayNames([locale], { type: "region" });
  const geoLabel = geo => (geo === "EU27_2020" ? t`UE-27` : geo === "EA21" ? t`Area euro` : regionNames.of(geo === "EL" ? "GR" : geo));
  const lead = document.querySelector("[data-come-va-lead]");
  const sourceOf = id => snapshot.source.datasets.find(dataset => dataset.id === id);
  const dot = color => `<i style="display:inline-block;width:9px;height:9px;margin-right:6px;border-radius:50%;background:${color};vertical-align:middle"></i>`;

  // --- fasce dei governi -------------------------------------------------------------------
  const bandData = (xmin, xmax, highlight) =>
    governments.flatMap((government, index) => {
      const start = Math.max(date(government.start), xmin),
        end = Math.min(government.end ? date(government.end) : xmax, xmax);
      if (end <= start) return [];
      const selected = government.id === highlight;
      const fill = selected ? THEME.bandSelected : index % 2 ? THEME.bandAlt : "transparent";
      return [
        [
          {
            name: government.name,
            xAxis: start,
            itemStyle: { color: fill },
            label: { show: false, fontWeight: selected ? 800 : 700, color: selected ? C.dark : C.eu }
          },
          { xAxis: end }
        ]
      ];
    });
  const boundaryLines = (xmin, xmax) =>
    governments.filter(government => date(government.start) > xmin && date(government.start) < xmax).map(government => ({ xAxis: date(government.start) }));
  const markLine = (xmin, xmax) => ({
    silent: true,
    symbol: "none",
    label: { show: false },
    lineStyle: { color: THEME.bandBoundary, width: 1, type: "solid" },
    data: boundaryLines(xmin, xmax)
  });
  const markArea = (xmin, xmax, highlight) => ({
    silent: true,
    label: {
      show: false,
      position: "insideTop",
      fontSize: 11,
      fontFamily: "Arial, Helvetica, sans-serif",
      distance: 6,
      overflow: "none",
      textBorderColor: THEME.bandHalo,
      textBorderWidth: 3
    },
    data: bandData(xmin, xmax, highlight)
  });
  // L'altezza dell'area di disegno: ECharts non la espone, si trova chiedendo quali punti
  // verticali di quella colonna cadono dentro la griglia.
  const plotBand = (chart, gridIndex, x) => {
    let top = null,
      bottom = null;
    for (let y = 0; y <= chart.getHeight(); y += 2) {
      if (!chart.containPixel({ gridIndex }, [x, y])) continue;
      if (top === null) top = y;
      bottom = y;
    }
    return top === null ? null : { top, bottom };
  };
  // Il nome sta disteso solo se la fascia e' larga abbastanza. Su telefono nessuna fascia lo e'
  // (nove governi in trecento pixel) e prima restavano otto strisce grigie senza nome: sotto
  // quella soglia il nome si scrive in verticale, che nell'altezza del grafico ci sta.
  // In verticale non si usa l'etichetta della fascia ma un elemento di testo a se': dentro la
  // fascia ECharts taglia il nome alla larghezza della fascia stessa ("Draghi" diventava "Drag").
  // Sotto i quindici pixel di fascia non ci sta nemmeno cosi' e parla solo il tooltip.
  const relabel = (chart, carrierId, xAxisIndex, xmin, xmax, highlight, withLabels) => {
    const names = [];
    const data = bandData(xmin, xmax, highlight).map(([a, b]) => {
      const left = chart.convertToPixel({ xAxisIndex }, a.xAxis),
        right = chart.convertToPixel({ xAxisIndex }, b.xAxis);
      const run = nameWidth(a.name, a.label.fontWeight === 800);
      const wide = right - left >= run + 14;
      a.label.show = withLabels && wide;
      if (withLabels && !wide && right - left >= 15) {
        const plot = plotBand(chart, xAxisIndex, (left + right) / 2);
        // Il nome parte dall'alto della griglia, dove le linee passano di rado: al centro
        // finirebbe sotto le serie anche con l'alone.
        if (plot && plot.bottom - plot.top >= run + 14) {
          names.push({ name: a.name, x: (left + right) / 2, y: plot.top + run / 2 + 8, selected: a.label.fontWeight === 800 });
        }
      }
      return [a, b];
    });
    chart.setOption({
      series: [{ id: carrierId, markArea: { data } }],
      ...(withLabels
        ? {
            graphic: names.map(item => ({
              type: "text",
              z: 10,
              silent: true,
              x: item.x,
              y: item.y,
              rotation: Math.PI / 2,
              style: {
                text: item.name,
                fill: item.selected ? C.dark : C.eu,
                align: "center",
                verticalAlign: "middle",
                font: `${item.selected ? 800 : 700} ${BAND_FONT}`,
                stroke: THEME.bandHalo,
                lineWidth: 3
              }
            }))
          }
        : {})
    });
  };
  // topGap: lo spazio lasciato libero sopra la serie. Serve solo al pannello che porta i nomi
  // dei governi; negli altri il trenta per cento di vuoto schiacciava la linea per niente.
  // splitNumber: su schermo largo si chiedono piu' tacche sull'asse degli anni, altrimenti
  // ECharts ne mette sei su trent'anni e il lettore deve contare a occhio.
  const axes = ({ topGap = "30%", splitNumber = null } = {}) => ({
    xAxis: {
      type: "time",
      ...(splitNumber ? { splitNumber } : {}),
      axisLine: { lineStyle: { color: C.axisLine } },
      axisTick: { show: false },
      axisLabel: { color: C.axis, fontSize: 11, formatter: value => String(new Date(value).getUTCFullYear()), hideOverlap: true },
      splitLine: { show: false }
    },
    yAxis: { type: "value", scale: true, boundaryGap: ["4%", topGap], axisLabel: { color: C.axis, fontSize: 11 }, splitLine: { lineStyle: { color: C.grid } } }
  });
  const tooltipBase = {
    trigger: "axis",
    triggerOn: "mousemove|click",
    axisPointer: { type: "line", lineStyle: { color: C.pointer, width: 1 } },
    backgroundColor: C.dark,
    borderWidth: 0,
    textStyle: { color: THEME.white, fontSize: 12 },
    confine: true
  };
  // Con piu' pannelli il pixel toccato va convertito con l'asse del pannello che lo contiene:
  // i tre riquadri non hanno lo stesso margine sinistro e convertire sempre con il primo
  // sposta il confine di qualche pixel, accendendo il governo accanto a quello toccato.
  const bindTap = (chart, onGovernment, grids = () => 1) =>
    chart.getZr().on("click", event => {
      let index = 0;
      for (let i = 0; i < grids(); i += 1)
        if (chart.containPixel({ gridIndex: i }, [event.offsetX, event.offsetY])) {
          index = i;
          break;
        }
      const time = chart.convertFromPixel({ xAxisIndex: index }, event.offsetX);
      const government = Number.isFinite(time) ? governmentAt(governments, time) : null;
      if (government) onGovernment(government.id);
    });
  const governmentOptions = periods =>
    governments
      .filter(government => governmentSpan(governments, periods, government))
      .map(
        government =>
          `<option value="${government.id}">${escape(government.name)} (${government.start.slice(0, 4)}${government.end ? `–${government.end.slice(0, 4)}` : ` – ${t`oggi`}`})</option>`
      )
      .join("");
  const charts = [];
  const initChart = node => window.echarts?.init(node, null, { renderer: "svg" });

  const shared = {
    // Niente freccia bidirezionale: nel resto del sito annuncia il trascinamento per confrontare
    // due anni, qui il gesto e' un tocco secco su una fascia e la freccia prometteva altro.
    hint: `<div class="chart-toolbar"><p class="analysis-play-hint">${t`Tocca (o clicca) una fascia per evidenziare quel governo`}</p></div>`,
    select: key => `<label class="come-va-select"><span>${t`Evidenzia un governo`}</span><select data-government="${key}"></select></label>`,
    method: (id, note) => `<details class="europe-method"><summary>${t`Fonte e metodo`}</summary>
      <p>${note}</p>
      <p>${t`Ogni periodo è assegnato al governo rimasto in carica per più giorni al suo interno; il punto zero di un governo è l’ultimo periodo concluso prima dell’insediamento. Il primo dato può essere ereditato; shock esterni, come la pandemia del 2020, e la composizione del Parlamento non sono attribuiti automaticamente al governo.`}</p>
      <p>${t`Dati acquisiti il ${new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(new Date(snapshot.source.retrievedAt))}.`} ${id
        .map(datasetId => {
          const dataset = sourceOf(datasetId);
          return `<a href="${escape(dataset.apiUrl)}" target="_blank" rel="noreferrer">${escape(dataset.code)}</a>: ${t`aggiornato il ${new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(new Date(dataset.updated))}`}`;
        })
        .join(" · ")} · ${t`Governi:`} <a href="${escape(snapshot.source.governments[0])}" target="_blank" rel="noreferrer">${t`cronologia ufficiale`} ↗</a></p>
    </details>`
  };

  // ============================================================================================
  // Lavoro: occupati, disoccupati, inattivi
  // ============================================================================================
  if (page === "lavoro") {
    const L = snapshot.labour,
      periods = L.quarters.map(quarterPeriod);
    const xmin = periods[0].start,
      xmax = periods.at(-1).end + 45 * DAY;
    // Qui non ci sono altri paesi: occupati, disoccupati e inattivi sono tre misure dello stesso
    // paese, quindi restano i colori del sito (verde, rosso, blu del portale). L'azzurro
    // dell'Italia serve solo dove l'Italia va distinta da altri paesi, cioe' su /crescita e
    // /pressione-fiscale: qui non distinguerebbe niente. Il blu degli inattivi e' il blu del sito,
    // inattivi, non il colore di un paese.
    const MEASURES = [
      ["employed", t`Occupati`, THEME.employed],
      ["unemployed", t`Disoccupati`, THEME.unemployed],
      ["inactive", t`Inattivi`, THEME.inactive]
    ];
    let view = "levels",
      highlight = current.id;
    root.innerHTML = `<article class="analysis-card come-va-card" aria-labelledby="come-va-title">
      <p class="analysis-number">${t`Lavoro · dal 2009, ogni trimestre`}</p>
      <h2 id="come-va-title">${t`Quante persone lavorano, cercano lavoro o non lo cercano?`}</h2>
      <div class="come-va-tools come-va-tools-start">
        <div class="view-switch" role="group" aria-label="${t`Come leggere le serie`}">
          <button type="button" class="active" data-view="levels" aria-pressed="true">${t`Quante persone`}</button>
          <button type="button" data-view="delta" aria-pressed="false">${t`Dall’inizio di ogni governo`}</button>
        </div>
        ${shared.select("lavoro")}
      </div>
      <p class="come-va-values-head" data-values-head></p>
      <div class="analysis-card-value come-va-values values-3" data-values role="status" aria-live="polite"></div>
      ${shared.hint}
      <div class="analysis-echart come-va-chart tall" data-chart role="img" aria-label="${t`Occupati, disoccupati e inattivi in Italia, trimestre per trimestre, con i governi in carica`}"></div>
      <div class="come-va-legend">${MEASURES.map(([, name, color]) => `<span><i style="color:${color}"></i>${name}</span>`).join("")}</div>
      <p class="come-va-note" data-note aria-live="polite"></p>
      <details class="europe-history-details"><summary>${t`Leggi tutti i valori (${periods.length} trimestri, dal ${periods[0].year})`}</summary><div class="europe-table-scroll" data-table></div></details>
      <p class="analysis-boundary">${t`Occupati (15–64 anni) e disoccupati (15–74 anni) sono destagionalizzati: Eurostat toglie l’effetto delle stagioni. Gli inattivi (15–64 anni) no, perché la serie destagionalizzata non è pubblicata. Sono le serie trimestrali di Eurostat, non i dati mensili ISTAT citati dai giornali: i totali possono differire di qualche decina di migliaia.`}</p>
      ${shared.method(["employed", "unemployed", "inactive"], t`Fonte: Eurostat, indagine sulle forze di lavoro. Le variazioni “durante il governo” sono calcolate dal portale come differenza tra l’ultimo trimestre attribuito al governo e l’ultimo trimestre concluso prima del suo insediamento.`)}
    </article>`;
    const chartNode = root.querySelector("[data-chart]"),
      select = root.querySelector("[data-government]"),
      values = root.querySelector("[data-values]"),
      valuesHead = root.querySelector("[data-values-head]"),
      note = root.querySelector("[data-note]"),
      table = root.querySelector("[data-table]");
    select.innerHTML = governmentOptions(periods);
    select.value = highlight;
    const chart = initChart(chartNode);
    const tooltip = params => {
      const index = nearest(periods, params[0].axisValue),
        period = periods[index],
        government = governmentFor(governments, period);
      let html = `<b>${periodLabel(period)}</b> · ${government ? governmentName(government) : "–"}`;
      if (view === "levels") for (const [key, name, color] of MEASURES) html += `<br>${dot(color)}${name}: ${people(L[key][index])}`;
      else {
        const span = government && governmentSpan(governments, periods, government);
        if (span) {
          html += `<br><span style="opacity:.75">${t`dal ${periodLabel(periods[span.base])}`}${span.truncated ? ` (${t`primo dato disponibile`})` : ""}</span>`;
          for (const [key, name, color] of MEASURES) html += `<br>${dot(color)}${name}: ${peopleDelta(L[key][index] - L[key][span.base])}`;
        }
      }
      return html;
    };
    const render = () => {
      if (!chart) return;
      // La classe "tall" e' l'altezza dei tre pannelli impilati: nella vista a pannello unico
      // schiacciava diciassette anni in un riquadro piu' alto che largo. ECharts non si accorge
      // del cambio di altezza da solo, va rimisurato prima di ridisegnare.
      const wasTall = chartNode.classList.contains("tall");
      chartNode.classList.toggle("tall", view === "levels");
      if (wasTall !== (view === "levels")) chart.resize();
      chartNode.setAttribute(
        "aria-label",
        view === "levels"
          ? t`Occupati, disoccupati e inattivi in Italia, trimestre per trimestre, con i governi in carica`
          : t`Occupati, disoccupati e inattivi: persone in più o in meno rispetto all’ultimo trimestre prima dell’insediamento, governo per governo`
      );
      chart.clear();
      if (view === "levels") {
        // Solo il primo pannello porta i nomi dei governi: agli altri due basta un margine
        // normale sopra la serie. Il margine sinistro e' fisso e uguale per i tre riquadri,
        // perche' containLabel lo adattava alla larghezza dell'etichetta ("4 mln" e' piu' corta
        // di "25 mln") e disallineava di cinque pixel le fasce di uno stesso anno.
        const ax = i => axes({ topGap: i === 0 ? "30%" : "10%" });
        chart.setOption({
          animation: false,
          grid: MEASURES.map((_, i) => ({ left: 54, right: 16, top: `${6 + i * 32}%`, height: "19%", containLabel: false })),
          title: MEASURES.map(([, name], i) => ({
            text: i === 2 ? t`Inattivi (non destagionalizzati)` : name,
            left: 12,
            top: `${i * 32}%`,
            textStyle: { fontSize: 12, fontWeight: 700, color: C.ink, fontFamily: "Arial, Helvetica, sans-serif" }
          })),
          tooltip: { ...tooltipBase, formatter: tooltip },
          axisPointer: { link: [{ xAxisIndex: "all" }] },
          xAxis: MEASURES.map((_, i) => ({ ...ax(i).xAxis, gridIndex: i, min: xmin, max: xmax })),
          yAxis: MEASURES.map((_, i) => ({ ...ax(i).yAxis, gridIndex: i, splitNumber: 3, axisLabel: { ...ax(i).yAxis.axisLabel, formatter: axisPeople } })),
          series: MEASURES.map(([key, name, color], i) => ({
            id: `level-${key}`,
            name,
            type: "line",
            xAxisIndex: i,
            yAxisIndex: i,
            showSymbol: false,
            data: periods.map((period, index) => [period.mid, L[key][index]]),
            lineStyle: { color, width: 2.2 },
            itemStyle: { color },
            markArea: markArea(xmin, xmax, highlight),
            markLine: markLine(xmin, xmax)
          }))
        });
        MEASURES.forEach(([key], i) => relabel(chart, `level-${key}`, i, xmin, xmax, highlight, i === 0));
        note.textContent = t`Tre scale diverse: ogni pannello si adatta ai propri numeri, così si vede il movimento e non il totale. Per lo stesso motivo le pendenze non si confrontano da un pannello all’altro.`;
      } else {
        const ax = axes();
        const series = [];
        for (const government of governments) {
          const span = governmentSpan(governments, periods, government);
          if (!span) continue;
          for (const [key, name, color] of MEASURES)
            series.push({
              id: `delta-${key}-${government.id}`,
              name,
              type: "line",
              showSymbol: false,
              emphasis: { disabled: true },
              data: periods.slice(span.base, span.end + 1).map((period, j) => [period.mid, L[key][span.base + j] - L[key][span.base]]),
              lineStyle: { color, width: government.id === highlight ? 3 : 2 },
              itemStyle: { color }
            });
        }
        series[0].markArea = markArea(xmin, xmax, highlight);
        series[0].markLine = { ...markLine(xmin, xmax), data: [...boundaryLines(xmin, xmax), { yAxis: 0, lineStyle: { color: THEME.zeroLine } }] };
        chart.setOption({
          animation: false,
          grid: { left: 8, right: 16, top: 30, bottom: 6, containLabel: true },
          tooltip: { ...tooltipBase, formatter: tooltip },
          xAxis: { ...ax.xAxis, min: xmin, max: xmax },
          yAxis: {
            ...ax.yAxis,
            scale: false,
            axisLabel: { ...ax.yAxis.axisLabel, formatter: value => (value === 0 ? "0" : `${sign(value)}${axisPeople(Math.abs(value))}`) }
          },
          series
        });
        relabel(chart, series[0].id, 0, xmin, xmax, highlight, true);
        // Il colore qui e' identita' (verde occupati, rosso disoccupati, blu inattivi), non
        // giudizio: sull'asse con lo zero al centro la direzione dice gia' "piu'" o "meno",
        // e per disoccupati e inattivi scendere vuol dire meno persone in quella condizione.
        note.textContent = t`Ogni governo riparte da zero: la linea dice quante persone in più o in meno rispetto all’ultimo trimestre prima dell’insediamento. Per disoccupati e inattivi una linea che scende vuol dire meno persone in quella condizione.`;
      }
      const government = governments.find(item => item.id === highlight),
        span = governmentSpan(governments, periods, government);
      const when = span ? t`dal ${periodLabel(periods[span.base])} al ${periodLabel(periods[span.end])}` : "";
      // Il confine fonte/inferenza sta sopra i numeri, non dentro "Fonte e metodo": i livelli
      // sono di Eurostat, l'attribuzione dei trimestri a un governo e le differenze le calcola
      // il portale. La riga unica toglie anche il nome del governo e il periodo ripetuti tre
      // volte dentro tessere larghe ottantasei pixel sul telefono.
      valuesHead.textContent = span
        ? `${t`Variazioni durante il ${governmentName(government)}, ${when}: le calcola il portale sui livelli di Eurostat.`}${span.truncated ? ` ${t`Il conteggio parte dal primo trimestre disponibile, non dall’insediamento.`}` : ""}`
        : "";
      // Accanto al numero assoluto la variazione in percentuale: +987 mila occupati e −804 mila
      // disoccupati sembrano confrontabili, ma valgono +4,4% e −39,1% di due basi molto diverse.
      // Le basi sono sempre positive, quindi la percentuale e' lecita.
      values.innerHTML = span
        ? MEASURES.map(([key, name, color]) => {
            const base = L[key][span.base],
              delta = L[key][span.end] - base;
            return `<div><span><i style="color:${color}" aria-hidden="true"></i>${name}</span><b>${peopleDelta(delta)}</b><small>${base > 0 ? percentDelta((delta / base) * 100) : ""}</small></div>`;
          }).join("")
        : "";
      if (lead && span) {
        const delta = key => L[key][span.end] - L[key][span.base];
        const say = (value, more, less, same) => (value > 0 ? more(people(value)) : value < 0 ? less(people(value)) : same);
        const range = t`dal ${periodLabel(periods[span.base])} al ${periodLabel(periods[span.end])}`;
        const employed = say(
            delta("employed"),
            n => t`${n} in più`,
            n => t`${n} in meno`,
            t`rimasti fermi`
          ),
          unemployed = say(
            delta("unemployed"),
            n => t`${n} in più`,
            n => t`${n} in meno`,
            t`fermi`
          ),
          inactive = say(
            delta("inactive"),
            n => t`${n} in più`,
            n => t`${n} in meno`,
            t`fermi`
          );
        // L'invito a toccare sta nella pillola accanto al grafico: qui era la stessa frase
        // ripetuta settecento pixel piu' in alto, dove il grafico non si vede nemmeno.
        lead.textContent = t`Con il ${governmentName(government)}, ${range}, gli occupati sono ${employed}, i disoccupati ${unemployed} e gli inattivi ${inactive}.`;
      }
      // La tabella segue la vista scelta: in "Dall'inizio di ogni governo" il grafico disegna
      // differenze dal punto zero del governo e la tabella pubblicava comunque i livelli, cosi'
      // i numeri della curva vivevano solo dentro il tooltip.
      const spans = new Map(governments.map(item => [item.id, governmentSpan(governments, periods, item)]));
      const rows = [...periods]
        .map((period, index) => ({ period, index }))
        .reverse()
        .map(({ period, index }) => {
          const government = governmentFor(governments, period),
            span = spans.get(government?.id);
          const cells = MEASURES.map(([key]) => {
            if (view === "levels") return whole.format(L[key][index]);
            if (!span) return "–";
            const delta = L[key][index] - L[key][span.base];
            return delta === 0 ? "0" : `${sign(delta)}${whole.format(Math.abs(delta))}`;
          });
          return `<tr class="${government && government.id === highlight ? "is-highlight" : ""}"><th scope="row">${periodLabel(period)}</th><td>${escape(government?.name ?? "–")}</td>${cells.map(cell => `<td>${cell}</td>`).join("")}</tr>`;
        })
        .join("");
      // L'unita' sta nelle intestazioni e non solo nella didascalia: dopo dieci righe di
      // scorrimento la didascalia e' fuori schermo e "1250" si legge come milleduecentocinquanta
      // persone invece che come un milione e duecentocinquantamila.
      const caption =
        view === "levels"
          ? t`Migliaia di persone, per trimestre. Il governo di ogni trimestre è un’attribuzione del portale.`
          : t`Persone in più o in meno rispetto all’ultimo trimestre prima dell’insediamento del governo di quel trimestre, in migliaia. Attribuzione e differenze sono calcoli del portale.`;
      table.innerHTML = `<table class="europe-table"><caption>${caption}</caption><thead><tr><th scope="col">${t`Trimestre`}</th><th scope="col">${t`Governo`}</th>${MEASURES.map(([, name]) => `<th scope="col">${name}<small>${t`migliaia`}</small></th>`).join("")}</tr></thead><tbody>${rows}</tbody></table>`;
    };
    const setGovernment = id => {
      highlight = id;
      select.value = id;
      render();
    };
    select.addEventListener("change", () => setGovernment(select.value));
    if (chart) bindTap(chart, setGovernment, () => (view === "levels" ? MEASURES.length : 1));
    root.querySelectorAll("[data-view]").forEach(button =>
      button.addEventListener("click", () => {
        view = button.dataset.view;
        root.querySelectorAll("[data-view]").forEach(item => {
          const on = item === button;
          item.classList.toggle("active", on);
          item.setAttribute("aria-pressed", String(on));
        });
        render();
      })
    );
    render();
    if (chart) charts.push({ chart, render });
  }

  // ============================================================================================
  // Crescita e pressione fiscale: Italia in evidenza, gli altri paesi si aggiungono e si tolgono
  // ============================================================================================
  const europeCard = ({
    block,
    periods,
    annual,
    title,
    number,
    chartLabel,
    format,
    axisFormat,
    boundary,
    methodNote,
    datasets,
    valuesFor,
    leadFor,
    tableCaption,
    baseline = null
  }) => {
    const series = block.series;
    const xmin = periods[0].start,
      xmax = periods.at(-1).end + (annual ? 120 : 45) * DAY;
    let highlight = current.id,
      geos = ["IT", "EU27_2020", "DE", "FR", "ES"];
    // Le linee spente restano nella legenda: nasconderle e’ reversibile, toglierle no.
    const hidden = new Set();
    const visible = () => geos.filter(geo => !hidden.has(geo));
    // Le tinte dei paesi stanno in theme.js e la regola di assegnazione in europe-model.js, le stesse che usa
    // /europa: la Francia e' mattone e la Spagna ocra su tutte e tre le pagine, cosi' chi passa da
    // /europa a /crescita non deve rileggere la legenda.
    let colors = new Map();
    // Qui l'Italia va distinta da altri paesi: prende l'azzurro THEME.italyBlue (Blu Italia del design
    // system della PA), non il verde del sito. Gli aggregati (UE-27, area euro) stanno sul grigio
    // neutro e si distinguono dal tratto: non sono paesi. Il ripiego e' il grigio, come su /europa.
    const colorOf = geo => (geo === "IT" ? THEME.italyBlue : AGGREGATES.includes(geo) ? THEME.aggregateGrey : (colors.get(geo) ?? THEME.aggregateGrey));
    const countries = snapshot.geographies.filter(geo => !AGGREGATES.includes(geo)).sort((a, b) => geoLabel(a).localeCompare(geoLabel(b), locale));
    root.innerHTML = `<article class="analysis-card come-va-card" aria-labelledby="come-va-title">
      <p class="analysis-number">${number}</p>
      <h2 id="come-va-title">${title}</h2>
      <div class="come-va-tools"><p class="come-va-note">${chartLabel}</p>${shared.select("paesi")}</div>
      <p class="come-va-values-head" data-values-head></p>
      <div class="analysis-card-value come-va-values values-2" data-values role="status" aria-live="polite"></div>
      <div class="europe-history-legend" data-legend></div>
      ${shared.hint}
      <div class="analysis-echart come-va-chart" data-chart role="img" aria-label="${escape(title)}"></div>
      <details class="europe-country-picker"><summary>${t`Aggiungi o rimuovi paesi`}</summary><p class="come-va-note" data-picker-note hidden></p><fieldset data-picker><legend class="visually-hidden">${t`Paesi nella serie storica`}</legend>${[...AGGREGATES, ...countries].map(geo => `<label><input type="checkbox" data-geo="${geo}" ${geos.includes(geo) ? "checked" : ""}>${escape(geoLabel(geo))}</label>`).join("")}</fieldset></details>
      <details class="europe-history-details"><summary>${annual ? t`Leggi tutti i valori (${periods.length} anni, dal ${periods[0].year})` : t`Leggi tutti i valori (${periods.length} trimestri, dal ${periods[0].year})`}</summary><div class="europe-table-scroll" data-table></div></details>
      <p class="analysis-boundary">${boundary}</p>
      ${shared.method(datasets, methodNote)}
    </article>`;
    const chartNode = root.querySelector("[data-chart]"),
      select = root.querySelector("[data-government]"),
      values = root.querySelector("[data-values]"),
      valuesHead = root.querySelector("[data-values-head]"),
      legend = root.querySelector("[data-legend]"),
      picker = root.querySelector("[data-picker]"),
      pickerNote = root.querySelector("[data-picker-note]"),
      table = root.querySelector("[data-table]");
    select.innerHTML = governmentOptions(periods);
    select.value = highlight;
    const chart = initChart(chartNode);
    const tooltip = params => {
      const index = nearest(periods, params[0].axisValue),
        period = periods[index],
        government = governmentFor(governments, period);
      let html = `<b>${periodLabel(period)}</b> · ${government ? governmentName(government) : "–"}`;
      const rows = visible()
        .map(geo => [geo, series[geo][index]])
        .sort((a, b) => (b[1] ?? -Infinity) - (a[1] ?? -Infinity));
      for (const [geo, value] of rows)
        html += `<br>${dot(colorOf(geo))}${geo === "IT" ? `<b>${escape(geoLabel(geo))}</b>` : escape(geoLabel(geo))}: ${value == null ? t`n.d.` : format(value)}`;
      return html;
    };
    const render = () => {
      colors = assignCountryColors(geos, colors, THEME.countryPalette, THEME.countryColors);
      legend.innerHTML =
        geos
          .map(geo => {
            const on = !hidden.has(geo);
            return `<button type="button" data-toggle-geo="${geo}" aria-pressed="${on}" aria-label="${escape(on ? t`Nascondi ${geoLabel(geo)} dal grafico` : t`Mostra ${geoLabel(geo)} nel grafico`)}" style="--chip:${colorOf(geo)}"><i aria-hidden="true"></i>${escape(geoLabel(geo))}</button>`;
          })
          .join("") || `<p class="come-va-note">${t`Aggiungi un paese per vedere la serie storica.`}</p>`;
      const picked = geos.filter(geo => geo !== "IT" && !AGGREGATES.includes(geo)).length;
      pickerNote.textContent =
        picked >= COUNTRY_SLOTS ? t`Puoi confrontare fino a ${COUNTRY_SLOTS} paesi oltre all’Italia: per aggiungerne un altro togline uno.` : "";
      pickerNote.hidden = picked < COUNTRY_SLOTS;
      picker.querySelectorAll("[data-geo]").forEach(box => {
        const geo = box.dataset.geo;
        box.disabled = !box.checked && geo !== "IT" && !AGGREGATES.includes(geo) && picked >= COUNTRY_SLOTS;
      });
      if (chart) {
        chart.clear();
        // Su schermo largo l'asse degli anni chiedeva sei tacche su trent'anni: hideOverlap
        // toglie comunque quelle che si sovrappongono, quindi chiederne di piu' non rischia.
        const wide = chartNode.clientWidth >= 700;
        const ax = axes({ splitNumber: wide ? 11 : null });
        // La riga orizzontale sul valore di riferimento (indice 2015 = 100): senza, il numero
        // che tutto il grafico usa come metro e' una linea di griglia uguale alle altre.
        const marks = markLine(xmin, xmax);
        chart.setOption({
          animation: false,
          grid: { left: 8, right: 16, top: 30, bottom: 6, containLabel: true },
          tooltip: { ...tooltipBase, formatter: tooltip },
          xAxis: { ...ax.xAxis, min: xmin, max: xmax },
          yAxis: { ...ax.yAxis, axisLabel: { ...ax.yAxis.axisLabel, formatter: axisFormat } },
          // La linea dell'Italia e' nettamente piu' spessa delle altre e passa sopra (z piu' alto):
          // e' il paese di cui parla la pagina, si deve trovare senza cercare la legenda. Spessori
          // uguali a quelli di /europa, 4 contro 1,75: a 390 px le altre restano sottili e
          // leggibili sotto l'azzurro invece di sparirci dentro. I marcatori (solo sulle serie
          // annuali) sono 6 contro 4, piu' piccoli dei 7 e 5 di /europa perche' qui i punti sono
          // trenta anni invece di venticinque e a 390 px si toccherebbero.
          series: [
            {
              id: "_bands",
              type: "line",
              data: [],
              silent: true,
              markArea: markArea(xmin, xmax, highlight),
              markLine: baseline
                ? {
                    ...marks,
                    data: [
                      ...marks.data,
                      {
                        yAxis: baseline.value,
                        lineStyle: { color: THEME.baseline },
                        label: { show: wide, position: "insideEndTop", distance: 4, formatter: baseline.label, color: C.eu, fontSize: 11, fontWeight: 700 }
                      }
                    ]
                  }
                : marks
            },
            ...visible().map(geo => ({
              id: geo,
              name: geoLabel(geo),
              type: "line",
              z: geo === "IT" ? 6 : 3,
              showSymbol: annual,
              symbol: "circle",
              symbolSize: geo === "IT" ? 6 : 4,
              connectNulls: false,
              emphasis: { disabled: true },
              data: periods.map((period, index) => [period.mid, series[geo][index]]),
              lineStyle: {
                color: colorOf(geo),
                width: geo === "IT" ? 4 : 1.75,
                type: geo === "EA21" ? "dotted" : AGGREGATES.includes(geo) ? "dashed" : "solid"
              },
              itemStyle: { color: colorOf(geo) }
            }))
          ]
        });
        relabel(chart, "_bands", 0, xmin, xmax, highlight, true);
      }
      const government = governments.find(item => item.id === highlight),
        span = governmentSpan(governments, periods, government);
      // La tessera numerica prende il colore della propria linea: azzurro quella dell'Italia,
      // grigio quella della UE-27. Senza, il numero dell'Italia restava verde (il verde del sito,
      // che qui non e' il colore dell'Italia) e non si legava piu' alla linea del grafico.
      // Il verde di .come-va-values b in styles.css resta per /lavoro, che non ha altri paesi.
      // shown dice se la linea di quel paese e' davvero nel grafico: le tessere parlano di
      // Italia e UE-27 anche quando la pastiglia della legenda le ha spente, e senza avviso
      // restava a schermo un numero senza la linea corrispondente.
      const shown = geo => geos.includes(geo) && !hidden.has(geo);
      const tiles = span ? valuesFor(government, span, shown) : { head: "", html: "" };
      valuesHead.textContent = tiles.head;
      values.innerHTML = tiles.html;
      if (lead && span) lead.textContent = leadFor(government, span);
      // Le righe del governo evidenziato sono marcate anche in tabella: e' il governo che
      // comanda tendina, fascia lime e tessere, e cercarlo a mano fra decine di righe era
      // l'unico pezzo della scheda che non teneva la promessa "governo per governo".
      const rows = [...periods]
        .map((period, index) => ({ period, index }))
        .reverse()
        .map(({ period, index }) => {
          const rowGovernment = governmentFor(governments, period);
          return `<tr class="${rowGovernment && rowGovernment.id === highlight ? "is-highlight" : ""}"><th scope="row">${periodLabel(period)}</th><td>${escape(rowGovernment?.name ?? "–")}</td>${geos.map(geo => `<td class="${geo === "IT" ? "is-italy" : ""}">${series[geo][index] == null ? t`n.d.` : format(series[geo][index])}</td>`).join("")}</tr>`;
        })
        .join("");
      table.innerHTML = `<table class="europe-table"><caption>${tableCaption} ${t`Il governo di ogni periodo è un’attribuzione del portale.`}</caption><thead><tr><th scope="col">${annual ? t`Anno` : t`Trimestre`}</th><th scope="col">${t`Governo`}</th>${geos.map(geo => `<th scope="col" class="${geo === "IT" ? "is-italy" : ""}">${escape(geoLabel(geo))}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table>`;
    };
    const setGovernment = id => {
      highlight = id;
      select.value = id;
      render();
    };
    select.addEventListener("change", () => setGovernment(select.value));
    if (chart) bindTap(chart, setGovernment);
    picker.addEventListener("change", event => {
      const geo = event.target.dataset.geo;
      if (!geo) return;
      hidden.delete(geo);
      geos = event.target.checked ? [...geos, geo] : geos.filter(item => item !== geo);
      render();
    });
    legend.addEventListener("click", event => {
      const button = event.target.closest("[data-toggle-geo]");
      if (!button) return;
      const geo = button.dataset.toggleGeo;
      hidden.has(geo) ? hidden.delete(geo) : hidden.add(geo);
      render();
      // La legenda viene riscritta: il fuoco torna sulla stessa pastiglia, non sulla prima.
      legend.querySelector(`[data-toggle-geo="${geo}"]`)?.focus({ preventScroll: true });
    });
    render();
    if (chart) charts.push({ chart, render });
  };

  if (page === "crescita") {
    const G = snapshot.gdp,
      periods = G.quarters.map(quarterPeriod);
    const change = (geo, span) => {
      const end = lastIndex(G.series[geo], span.end),
        base = G.series[geo][span.base];
      return end >= 0 && base != null ? { value: (G.series[geo][end] / base - 1) * 100, end } : null;
    };
    const grew = value =>
      value > 0
        ? t`è cresciuto ${ofArticle(value)}${percent(Math.abs(value))}`
        : value < 0
          ? t`è calato ${ofArticle(value)}${percent(Math.abs(value))}`
          : t`è rimasto fermo`;
    const grewF = value =>
      value > 0
        ? t`è cresciuta ${ofArticle(value)}${percent(Math.abs(value))}`
        : value < 0
          ? t`è calata ${ofArticle(value)}${percent(Math.abs(value))}`
          : t`è rimasta ferma`;
    europeCard({
      block: G,
      periods,
      annual: false,
      datasets: ["gdp"],
      number: t`Crescita · dal 2000, ogni trimestre`,
      title: t`L’Italia cresce meno degli altri?`,
      // La glossa del PIL sta al primo incontro, sotto il titolo: prima compariva quattro volte
      // prima di essere spiegata, e la spiegazione stava seicento pixel piu' in basso.
      chartLabel: t`Il PIL (prodotto interno lordo: il valore di tutto ciò che un paese produce in un anno) è a prezzi costanti, cioè senza l’effetto dell’inflazione. Indice: 2015 = 100, sopra 100 l’economia è più grande che nel 2015.`,
      // Un decimale sempre: senza il minimo la stessa colonna alternava "102" e "102,2" e le
      // unita' finivano incolonnate sotto i decimi.
      format: value => new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value),
      axisFormat: value => String(value),
      baseline: { value: 100, label: t`2015 = 100` },
      boundary: t`L’indice del PIL è quello pubblicato da Eurostat, a prezzi costanti e destagionalizzato, con il 2015 fissato a 100. La cronologia dei governi del portale parte da giugno 2001: i periodi precedenti restano senza fascia e, in tabella, senza governo.`,
      methodNote: t`Fonte: Eurostat, conti nazionali trimestrali. La percentuale accanto al governo è calcolata dal portale tra l’ultimo trimestre concluso prima dell’insediamento e l’ultimo trimestre attribuito al governo.`,
      tableCaption: t`PIL a prezzi costanti, indice 2015 = 100.`,
      valuesFor: (government, span, shown) => {
        const items = ["IT", "EU27_2020"].map(geo => [geo, change(geo, span)]).filter(([, item]) => item);
        if (!items.length) return { head: "", html: "" };
        // Il periodo va sotto ogni tessera solo quando i due finiscono in trimestri diversi:
        // stamparlo due volte identico era la ripetizione segnalata, ometterlo quando differisce
        // farebbe passare per stesso periodo un confronto sbilanciato.
        const same = items.every(([, item]) => item.end === items[0][1].end);
        const range = end => t`dal ${periodLabel(periods[span.base])} al ${periodLabel(periods[end])}`;
        const head = same
          ? t`Variazione del PIL durante il ${governmentName(government)}, ${range(items[0][1].end)}: la calcola il portale sull’indice di Eurostat.`
          : t`Variazione del PIL durante il ${governmentName(government)}: la calcola il portale sull’indice di Eurostat.`;
        return {
          head,
          html: items
            .map(([geo, item]) => {
              const notes = [same ? "" : range(item.end), shown(geo) ? "" : t`linea spenta nel grafico`].filter(Boolean);
              return `<div><span>${escape(geoLabel(geo))}</span><b>${percentDelta(item.value)}</b><small>${notes.join(" · ")}</small></div>`;
            })
            .join("")
        };
      },
      leadFor: (government, span) => {
        const it = change("IT", span),
          eu = change("EU27_2020", span);
        if (!it) return "";
        const range = t`dal ${periodLabel(periods[span.base])} al ${periodLabel(periods[it.end])}`;
        const italy = grew(it.value);
        const europe = eu ? t`; la media UE-27 ${grewF(eu.value)}` : "";
        const sentence = t`${range}, con il ${governmentName(government)}, il PIL italiano ${italy}${europe}.`;
        return `${sentence.charAt(0).toLocaleUpperCase(locale)}${sentence.slice(1)}`;
      }
    });
  }

  if (page === "fisco") {
    const T = snapshot.taxes,
      periods = T.years.map(yearPeriod);
    const between = (geo, span) => {
      const end = lastIndex(T.series[geo], span.end),
        base = T.series[geo][span.base];
      return end >= span.base && base != null ? { from: base, to: T.series[geo][end], end } : null;
    };
    europeCard({
      block: T,
      periods,
      annual: true,
      datasets: ["taxes"],
      number: t`Tasse · dal 1995, ogni anno`,
      title: t`Quanto pesano tasse e contributi sul PIL?`,
      chartLabel: t`Pressione fiscale: tutte le tasse e i contributi sociali incassati, divisi per il PIL (prodotto interno lordo: il valore di tutto ciò che il paese produce in un anno).`,
      format: percent,
      axisFormat: value => `${value}%`,
      boundary: t`È la pressione fiscale come la calcola Eurostat per tutti i paesi con le stesse regole; il dato ISTAT usato nei documenti del governo italiano può differire di qualche decimale. La cronologia dei governi del portale parte da giugno 2001: i periodi precedenti restano senza fascia e, in tabella, senza governo.`,
      methodNote: t`Fonte: Eurostat, entrate fiscali e contributive delle amministrazioni pubbliche. I due valori accanto al governo sono l’ultimo anno concluso prima dell’insediamento e l’ultimo anno attribuito al governo.`,
      tableCaption: t`Pressione fiscale, % del PIL.`,
      // Ogni tessera porta i propri anni. L'etichetta "stesso periodo" era falsa: l'Italia
      // arriva al 2025, la UE-27 si ferma al 2024, e l'anno in piu' raddoppiava il divario.
      // Il numero grande e' la differenza in punti, non piu' la frase "da 41,7% a 43,1%", che
      // a 390 px andava a capo dentro la percentuale.
      valuesFor: (government, span, shown) => {
        const items = ["IT", "EU27_2020"].map(geo => [geo, between(geo, span)]).filter(([, item]) => item);
        if (!items.length) return { head: "", html: "" };
        return {
          head: t`Pressione fiscale durante il ${governmentName(government)}: i livelli sono di Eurostat, l’attribuzione degli anni al governo e la differenza in punti le calcola il portale.`,
          html: items
            .map(([geo, item]) => {
              const diff = item.to - item.from;
              const move = diff === 0 ? t`invariata` : t`${sign(diff)}${one.format(Math.abs(diff))} punti`;
              const notes = [
                t`da ${percent(item.from)} nel ${periods[span.base].year} a ${percent(item.to)} nel ${periods[item.end].year}`,
                shown(geo) ? "" : t`linea spenta nel grafico`
              ].filter(Boolean);
              return `<div><span>${escape(geoLabel(geo))}</span><b>${move}</b><small>${notes.join(" · ")}</small></div>`;
            })
            .join("")
        };
      },
      leadFor: (government, span) => {
        const it = between("IT", span),
          eu = between("EU27_2020", span);
        if (!it) return "";
        const diff = it.to - it.from;
        const move = diff > 0 ? t`${one.format(Math.abs(diff))} punti in più` : diff < 0 ? t`${one.format(Math.abs(diff))} punti in meno` : t`invariata`;
        return `${t`Con il ${governmentName(government)} la pressione fiscale è passata da ${percent(it.from)} nel ${periods[span.base].year} a ${percent(it.to)} nel ${periods[it.end].year}: ${move}.`}${eu ? ` ${t`Nella UE-27 è passata da ${percent(eu.from)} nel ${periods[span.base].year} a ${percent(eu.to)} nel ${periods[eu.end].year}.`}` : ""}`;
      }
    });
  }

  root.removeAttribute("aria-busy");
  let timer = null;
  window.addEventListener("resize", () => {
    clearTimeout(timer);
    timer = setTimeout(
      () =>
        charts.forEach(item => {
          item.chart.resize();
          item.render();
        }),
      120
    );
  });
}
