// Pagine "Come va l'Italia?": lavoro, crescita e pressione fiscale, con i governi in carica
// come fasce sullo sfondo del grafico. Montato da app.js su [data-come-va="lavoro|crescita|fisco"].
// Dati: /data/come-va.json (Eurostat, fonte esterna a BDAP); la cronologia dei governi è la
// stessa di analyses.json. Regola della pagina: i livelli sono della fonte; l'attribuzione di un
// periodo a un governo e ogni variazione "durante il governo X" sono calcoli dichiarati del portale.

// Colori dei confronti fra paesi (azzurro dell'Italia, tinte fisse per paese, grigio degli
// aggregati) e regola di assegnazione: stanno in europe-model.js, condivisi con /europa, cosi'
// la Germania e' viola su tutte le pagine. La ricerca della query (?v=) viene passata al modulo.
const { AGGREGATES, ITALY_COLOR, AGGREGATE_COLOR, COUNTRY_PALETTE, assignCountryColors } = await import(`./europe-model.js${new URL(import.meta.url).search}`);

const escape = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
// green e' il colore del sito: su /lavoro, dove altri paesi non ci sono, resta il colore degli
// occupati. Dove ci sono altri paesi l'Italia usa ITALY_COLOR.
const C = { green: "#164f36", red: "#b64b3e", blue: "#3f6fb5", eu: AGGREGATE_COLOR, axis: "#77847c", axisLine: "#cbd4ca", grid: "rgba(23,37,30,.09)", ink: "#17251e", dark: "#0b3524" };
// I quattro colori dei paesi arrivano da europe-model.js: la palette locale che stava qui
// duplicava le tinte e dava alla Germania un colore su /crescita e un altro su /europa.
const COUNTRY_SLOTS = COUNTRY_PALETTE.length;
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
  let best = null, days = 0;
  for (const government of governments) {
    const start = Math.max(period.start, date(government.start));
    const end = Math.min(period.end, government.end ? date(government.end) : Infinity);
    if (end - start > days) { days = end - start; best = government; }
  }
  return best;
}
// Il tratto di un governo nella serie: il primo periodo attribuito, il punto zero (il periodo
// precedente, l'ultimo concluso prima dell'insediamento) e l'ultimo periodo attribuito.
export function governmentSpan(governments, periods, government) {
  let first = -1, end = -1;
  periods.forEach((period, index) => { if (governmentFor(governments, period) === government) { if (first < 0) first = index; end = index; } });
  if (first < 0) return null;
  return { base: Math.max(first - 1, 0), end, truncated: first === 0 };
}
export const governmentAt = (governments, time) => governments.find(government => time >= date(government.start) && (government.end ? time < date(government.end) : true)) ?? null;
const nearest = (periods, time) => periods.reduce((best, period, index) => Math.abs(period.mid - time) < Math.abs(periods[best].mid - time) ? index : best, 0);
const lastIndex = (values, end) => { let index = end; while (index >= 0 && values[index] == null) index -= 1; return index; };

export function mountComeVa(root, snapshot, { t, locale }) {
  const page = root.dataset.comeVa;
  const governments = snapshot.governments;
  const current = governments.at(-1);
  const number = (digits = 1) => new Intl.NumberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const one = number(1), whole = number(0);
  const sign = value => value > 0 ? "+" : value < 0 ? "−" : "±";
  const people = value => Math.abs(value) >= 1000 ? t`${one.format(Math.abs(value) / 1000)} mln` : t`${whole.format(Math.abs(value))} mila`;
  const peopleDelta = value => `${sign(value)}${people(value)}`;
  const axisPeople = value => Math.abs(value) >= 1000 ? t`${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value / 1000)} mln` : t`${whole.format(value)} mila`;
  const percent = value => `${one.format(value)}%`;
  const percentDelta = value => `${sign(value)}${one.format(Math.abs(value))}%`;
  const periodLabel = period => period.quarter ? t`T${period.quarter} ${period.year}` : String(period.year);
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
  const geoLabel = geo => geo === "EU27_2020" ? t`UE-27` : geo === "EA21" ? t`Area euro` : regionNames.of(geo === "EL" ? "GR" : geo);
  const lead = document.querySelector("[data-come-va-lead]");
  const sourceOf = id => snapshot.source.datasets.find(dataset => dataset.id === id);
  const dot = color => `<i style="display:inline-block;width:9px;height:9px;margin-right:6px;border-radius:50%;background:${color};vertical-align:middle"></i>`;

  // --- fasce dei governi -------------------------------------------------------------------
  const bandData = (xmin, xmax, highlight) => governments.flatMap((government, index) => {
    const start = Math.max(date(government.start), xmin), end = Math.min(government.end ? date(government.end) : xmax, xmax);
    if (end <= start) return [];
    const selected = government.id === highlight;
    const fill = selected ? "rgba(201,240,106,.5)" : index % 2 ? "rgba(22,79,54,.065)" : "rgba(22,79,54,0)";
    return [[{ name: government.name, xAxis: start, itemStyle: { color: fill }, label: { show: false, fontWeight: selected ? 800 : 700, color: selected ? C.dark : C.eu } }, { xAxis: end }]];
  });
  const boundaryLines = (xmin, xmax) => governments.filter(government => date(government.start) > xmin && date(government.start) < xmax).map(government => ({ xAxis: date(government.start) }));
  const markLine = (xmin, xmax) => ({ silent: true, symbol: "none", label: { show: false }, lineStyle: { color: "rgba(23,37,30,.16)", width: 1, type: "solid" }, data: boundaryLines(xmin, xmax) });
  const markArea = (xmin, xmax, highlight) => ({ silent: true, label: { show: false, position: "insideTop", fontSize: 11, fontFamily: "Arial, Helvetica, sans-serif", distance: 6, overflow: "none", textBorderColor: "rgba(238,243,235,.9)", textBorderWidth: 3 }, data: bandData(xmin, xmax, highlight) });
  // L'altezza dell'area di disegno: ECharts non la espone, si trova chiedendo quali punti
  // verticali di quella colonna cadono dentro la griglia.
  const plotBand = (chart, gridIndex, x) => {
    let top = null, bottom = null;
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
      const left = chart.convertToPixel({ xAxisIndex }, a.xAxis), right = chart.convertToPixel({ xAxisIndex }, b.xAxis);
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
      ...(withLabels ? { graphic: names.map(item => ({
        type: "text", z: 10, silent: true, x: item.x, y: item.y, rotation: Math.PI / 2,
        style: {
          text: item.name, fill: item.selected ? C.dark : C.eu, align: "center", verticalAlign: "middle",
          font: `${item.selected ? 800 : 700} ${BAND_FONT}`,
          stroke: "rgba(238,243,235,.9)", lineWidth: 3
        }
      })) } : {})
    });
  };
  const axes = () => ({
    xAxis: { type: "time", axisLine: { lineStyle: { color: C.axisLine } }, axisTick: { show: false }, axisLabel: { color: C.axis, fontSize: 11, formatter: value => String(new Date(value).getUTCFullYear()), hideOverlap: true }, splitLine: { show: false } },
    yAxis: { type: "value", scale: true, boundaryGap: ["4%", "30%"], axisLabel: { color: C.axis, fontSize: 11 }, splitLine: { lineStyle: { color: C.grid } } }
  });
  const tooltipBase = { trigger: "axis", triggerOn: "mousemove|click", axisPointer: { type: "line", lineStyle: { color: C.red, width: 1 } }, backgroundColor: C.dark, borderWidth: 0, textStyle: { color: "#fff", fontSize: 12 }, confine: true };
  const bindTap = (chart, onGovernment) => chart.getZr().on("click", event => {
    const time = chart.convertFromPixel({ xAxisIndex: 0 }, event.offsetX);
    const government = Number.isFinite(time) ? governmentAt(governments, time) : null;
    if (government) onGovernment(government.id);
  });
  const governmentOptions = periods => governments.filter(government => governmentSpan(governments, periods, government)).map(government =>
    `<option value="${government.id}">${escape(government.name)} (${government.start.slice(0, 4)}${government.end ? `–${government.end.slice(0, 4)}` : ` – ${t`oggi`}`})</option>`).join("");
  const charts = [];
  const initChart = node => window.echarts?.init(node, null, { renderer: "svg" });

  const shared = {
    hint: `<div class="chart-toolbar"><p class="analysis-play-hint"><span aria-hidden="true">↔</span> ${t`Tocca una fascia per evidenziare quel governo`}</p></div>`,
    select: key => `<label class="come-va-select"><span>${t`Evidenzia un governo`}</span><select data-government="${key}"></select></label>`,
    method: (id, note) => `<details class="europe-method"><summary>${t`Fonte e metodo`}</summary>
      <p>${note}</p>
      <p>${t`Ogni periodo è assegnato al governo rimasto in carica per più giorni al suo interno; il punto zero di un governo è l’ultimo periodo concluso prima dell’insediamento. Il primo dato può essere ereditato; shock esterni, come la pandemia del 2020, e la composizione del Parlamento non sono attribuiti automaticamente al governo.`}</p>
      <p>${t`Dati acquisiti il ${new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(new Date(snapshot.source.retrievedAt))}.`} ${id.map(datasetId => { const dataset = sourceOf(datasetId); return `<a href="${escape(dataset.apiUrl)}" target="_blank" rel="noreferrer">${escape(dataset.code)}</a>: ${t`aggiornato il ${new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(new Date(dataset.updated))}`}`; }).join(" · ")} · ${t`Governi:`} <a href="${escape(snapshot.source.governments[0])}" target="_blank" rel="noreferrer">${t`cronologia ufficiale`} ↗</a></p>
    </details>`
  };

  // ============================================================================================
  // Lavoro: occupati, disoccupati, inattivi
  // ============================================================================================
  if (page === "lavoro") {
    const L = snapshot.labour, periods = L.quarters.map(quarterPeriod);
    const xmin = periods[0].start, xmax = periods.at(-1).end + 45 * DAY;
    // Qui non ci sono altri paesi: occupati, disoccupati e inattivi sono tre misure dello stesso
    // paese, quindi restano i colori del sito (verde, rosso, blu del portale). L'azzurro
    // dell'Italia serve solo dove l'Italia va distinta da altri paesi, cioe' su /crescita e
    // /pressione-fiscale: qui non distinguerebbe niente. Il blu C.blue e' il blu del sito per gli
    // inattivi, non il colore di un paese.
    const MEASURES = [["employed", t`Occupati`, C.green], ["unemployed", t`Disoccupati`, C.red], ["inactive", t`Inattivi`, C.blue]];
    let view = "levels", highlight = current.id;
    root.innerHTML = `<article class="analysis-card come-va-card" aria-labelledby="come-va-title">
      <p class="analysis-number">${t`Lavoro · dal 2009, ogni trimestre`}</p>
      <h2 id="come-va-title">${t`Quante persone lavorano, cercano lavoro o non lo cercano?`}</h2>
      <div class="come-va-tools">
        <div class="view-switch" role="group" aria-label="${t`Come leggere le serie`}">
          <button type="button" class="active" data-view="levels" aria-pressed="true">${t`Quante persone`}</button>
          <button type="button" data-view="delta" aria-pressed="false">${t`Dall’inizio di ogni governo`}</button>
        </div>
        ${shared.select("lavoro")}
      </div>
      <div class="analysis-card-value come-va-values values-3" data-values></div>
      ${shared.hint}
      <div class="analysis-echart come-va-chart tall" data-chart role="img" aria-label="${t`Occupati, disoccupati e inattivi in Italia, trimestre per trimestre, con i governi in carica`}"></div>
      <div class="come-va-legend">${MEASURES.map(([, name, color]) => `<span><i style="color:${color}"></i>${name}</span>`).join("")}</div>
      <p class="come-va-note" data-note></p>
      <details class="europe-history-details"><summary>${t`Leggi tutti i valori`}</summary><div class="europe-table-scroll" data-table></div></details>
      <p class="analysis-boundary">${t`Occupati (15–64 anni) e disoccupati (15–74 anni) sono destagionalizzati: Eurostat toglie l’effetto delle stagioni. Gli inattivi (15–64 anni) no, perché la serie destagionalizzata non è pubblicata. Sono le serie trimestrali di Eurostat, non i dati mensili ISTAT citati dai giornali: i totali possono differire di qualche decina di migliaia.`}</p>
      ${shared.method(["employed", "unemployed", "inactive"], t`Fonte: Eurostat, indagine sulle forze di lavoro. Le variazioni “durante il governo” sono calcolate dal portale come differenza tra l’ultimo trimestre attribuito al governo e l’ultimo trimestre concluso prima del suo insediamento.`)}
    </article>`;
    const chartNode = root.querySelector("[data-chart]"), select = root.querySelector("[data-government]"), values = root.querySelector("[data-values]"), note = root.querySelector("[data-note]"), table = root.querySelector("[data-table]");
    select.innerHTML = governmentOptions(periods);
    select.value = highlight;
    const chart = initChart(chartNode);
    const tooltip = params => {
      const index = nearest(periods, params[0].axisValue), period = periods[index], government = governmentFor(governments, period);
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
      chart.clear();
      const ax = axes();
      if (view === "levels") {
        chart.setOption({
          animation: false,
          grid: MEASURES.map((_, i) => ({ left: 8, right: 16, top: `${6 + i * 32}%`, height: "21%", containLabel: true })),
          title: MEASURES.map(([, name], i) => ({ text: name, left: 12, top: `${i * 32}%`, textStyle: { fontSize: 12, fontWeight: 700, color: C.ink, fontFamily: "Arial, Helvetica, sans-serif" } })),
          tooltip: { ...tooltipBase, formatter: tooltip },
          axisPointer: { link: [{ xAxisIndex: "all" }] },
          xAxis: MEASURES.map((_, i) => ({ ...ax.xAxis, gridIndex: i, min: xmin, max: xmax })),
          yAxis: MEASURES.map((_, i) => ({ ...ax.yAxis, gridIndex: i, splitNumber: 3, axisLabel: { ...ax.yAxis.axisLabel, formatter: axisPeople } })),
          series: MEASURES.map(([key, name, color], i) => ({
            id: `level-${key}`, name, type: "line", xAxisIndex: i, yAxisIndex: i, showSymbol: false,
            data: periods.map((period, index) => [period.mid, L[key][index]]), lineStyle: { color, width: 2.2 }, itemStyle: { color },
            markArea: markArea(xmin, xmax, highlight), markLine: markLine(xmin, xmax)
          }))
        });
        MEASURES.forEach(([key], i) => relabel(chart, `level-${key}`, i, xmin, xmax, highlight, i === 0));
        note.textContent = t`Tre scale diverse: ogni pannello si adatta ai propri numeri, così si vede il movimento, non il totale.`;
      } else {
        const series = [];
        for (const government of governments) {
          const span = governmentSpan(governments, periods, government);
          if (!span) continue;
          for (const [key, name, color] of MEASURES) series.push({
            id: `delta-${key}-${government.id}`, name, type: "line", showSymbol: false, emphasis: { disabled: true },
            data: periods.slice(span.base, span.end + 1).map((period, j) => [period.mid, L[key][span.base + j] - L[key][span.base]]),
            lineStyle: { color, width: government.id === highlight ? 3 : 2 }, itemStyle: { color }
          });
        }
        series[0].markArea = markArea(xmin, xmax, highlight);
        series[0].markLine = { ...markLine(xmin, xmax), data: [...boundaryLines(xmin, xmax), { yAxis: 0, lineStyle: { color: "rgba(23,37,30,.45)" } }] };
        chart.setOption({
          animation: false, grid: { left: 8, right: 16, top: 30, bottom: 6, containLabel: true },
          tooltip: { ...tooltipBase, formatter: tooltip },
          xAxis: { ...ax.xAxis, min: xmin, max: xmax },
          yAxis: { ...ax.yAxis, scale: false, axisLabel: { ...ax.yAxis.axisLabel, formatter: value => value === 0 ? "0" : `${sign(value)}${axisPeople(Math.abs(value))}` } },
          series
        });
        relabel(chart, series[0].id, 0, xmin, xmax, highlight, true);
        note.textContent = t`Ogni governo riparte da zero: la linea dice quante persone in più o in meno rispetto all’ultimo trimestre prima dell’insediamento.`;
      }
      const government = governments.find(item => item.id === highlight), span = governmentSpan(governments, periods, government);
      const when = span ? `${t`dal ${periodLabel(periods[span.base])} al ${periodLabel(periods[span.end])}`}${span.truncated ? ` · ${t`primo dato disponibile`}` : ""}` : "";
      values.innerHTML = span ? MEASURES.map(([key, name]) => `<div><span>${name} · ${governmentName(government)}</span><b>${peopleDelta(L[key][span.end] - L[key][span.base])}</b><small>${when}</small></div>`).join("") : "";
      if (lead && span) {
        const delta = key => L[key][span.end] - L[key][span.base];
        const say = (value, more, less, same) => value > 0 ? more(people(value)) : value < 0 ? less(people(value)) : same;
        const range = t`dal ${periodLabel(periods[span.base])} al ${periodLabel(periods[span.end])}`;
        const employed = say(delta("employed"), n => t`${n} in più`, n => t`${n} in meno`, t`rimasti fermi`), unemployed = say(delta("unemployed"), n => t`${n} in più`, n => t`${n} in meno`, t`fermi`), inactive = say(delta("inactive"), n => t`${n} in più`, n => t`${n} in meno`, t`fermi`);
        lead.textContent = `${t`Con il ${governmentName(government)}, ${range}, gli occupati sono ${employed}, i disoccupati ${unemployed} e gli inattivi ${inactive}.`} ${t`Tocca una fascia del grafico per leggere gli altri governi.`}`;
      }
      table.innerHTML = `<table class="europe-table"><caption>${t`Migliaia di persone, per trimestre`}</caption><thead><tr><th scope="col">${t`Trimestre`}</th><th scope="col">${t`Governo`}</th>${MEASURES.map(([, name]) => `<th scope="col">${name}</th>`).join("")}</tr></thead><tbody>${[...periods].map((period, index) => ({ period, index })).reverse().map(({ period, index }) => `<tr><th scope="row">${periodLabel(period)}</th><td>${escape(governmentFor(governments, period)?.name ?? "–")}</td>${MEASURES.map(([key]) => `<td>${whole.format(L[key][index])}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
    };
    const setGovernment = id => { highlight = id; select.value = id; render(); };
    select.addEventListener("change", () => setGovernment(select.value));
    if (chart) bindTap(chart, setGovernment);
    root.querySelectorAll("[data-view]").forEach(button => button.addEventListener("click", () => {
      view = button.dataset.view;
      root.querySelectorAll("[data-view]").forEach(item => { const on = item === button; item.classList.toggle("active", on); item.setAttribute("aria-pressed", String(on)); });
      render();
    }));
    render();
    if (chart) charts.push({ chart, render });
  }

  // ============================================================================================
  // Crescita e pressione fiscale: Italia in evidenza, gli altri paesi si aggiungono e si tolgono
  // ============================================================================================
  const europeCard = ({ block, periods, annual, title, number, chartLabel, format, axisFormat, boundary, methodNote, datasets, valuesFor, leadFor, tableCaption }) => {
    const series = block.series;
    const xmin = periods[0].start, xmax = periods.at(-1).end + (annual ? 120 : 45) * DAY;
    let highlight = current.id, geos = ["IT", "EU27_2020", "DE", "FR", "ES"];
    // Le linee spente restano nella legenda: nasconderle e’ reversibile, toglierle no.
    const hidden = new Set();
    const visible = () => geos.filter(geo => !hidden.has(geo));
    // Le tinte dei paesi e la regola di assegnazione stanno in europe-model.js, le stesse che usa
    // /europa: la Francia e' mattone e la Spagna ocra su tutte e tre le pagine, cosi' chi passa da
    // /europa a /crescita non deve rileggere la legenda.
    let colors = new Map();
    // Qui l'Italia va distinta da altri paesi: prende l'azzurro ITALY_COLOR (Blu Italia del design
    // system della PA), non il verde del sito. Gli aggregati (UE-27, area euro) stanno sul grigio
    // neutro e si distinguono dal tratto: non sono paesi. Il ripiego e' il grigio, come su /europa.
    const colorOf = geo => geo === "IT" ? ITALY_COLOR : AGGREGATES.includes(geo) ? AGGREGATE_COLOR : colors.get(geo) ?? AGGREGATE_COLOR;
    const countries = snapshot.geographies.filter(geo => !AGGREGATES.includes(geo)).sort((a, b) => geoLabel(a).localeCompare(geoLabel(b), locale));
    root.innerHTML = `<article class="analysis-card come-va-card" aria-labelledby="come-va-title">
      <p class="analysis-number">${number}</p>
      <h2 id="come-va-title">${title}</h2>
      <div class="come-va-tools"><p class="come-va-note">${chartLabel}</p>${shared.select("paesi")}</div>
      <div class="analysis-card-value come-va-values values-2" data-values></div>
      <div class="europe-history-legend" data-legend></div>
      ${shared.hint}
      <div class="analysis-echart come-va-chart" data-chart role="img" aria-label="${escape(title)}"></div>
      <details class="europe-country-picker"><summary>${t`Aggiungi o rimuovi paesi`}</summary><p class="come-va-note" data-picker-note hidden></p><fieldset data-picker><legend class="visually-hidden">${t`Paesi nella serie storica`}</legend>${[...AGGREGATES, ...countries].map(geo => `<label><input type="checkbox" data-geo="${geo}" ${geos.includes(geo) ? "checked" : ""}>${escape(geoLabel(geo))}</label>`).join("")}</fieldset></details>
      <details class="europe-history-details"><summary>${t`Leggi tutti i valori`}</summary><div class="europe-table-scroll" data-table></div></details>
      <p class="analysis-boundary">${boundary}</p>
      ${shared.method(datasets, methodNote)}
    </article>`;
    const chartNode = root.querySelector("[data-chart]"), select = root.querySelector("[data-government]"), values = root.querySelector("[data-values]"), legend = root.querySelector("[data-legend]"), picker = root.querySelector("[data-picker]"), pickerNote = root.querySelector("[data-picker-note]"), table = root.querySelector("[data-table]");
    select.innerHTML = governmentOptions(periods);
    select.value = highlight;
    const chart = initChart(chartNode);
    const tooltip = params => {
      const index = nearest(periods, params[0].axisValue), period = periods[index], government = governmentFor(governments, period);
      let html = `<b>${periodLabel(period)}</b> · ${government ? governmentName(government) : "–"}`;
      const rows = visible().map(geo => [geo, series[geo][index]]).sort((a, b) => (b[1] ?? -Infinity) - (a[1] ?? -Infinity));
      for (const [geo, value] of rows) html += `<br>${dot(colorOf(geo))}${geo === "IT" ? `<b>${escape(geoLabel(geo))}</b>` : escape(geoLabel(geo))}: ${value == null ? t`n.d.` : format(value)}`;
      return html;
    };
    const render = () => {
      colors = assignCountryColors(geos, colors);
      legend.innerHTML = geos.map(geo => {
        const on = !hidden.has(geo);
        return `<button type="button" data-toggle-geo="${geo}" aria-pressed="${on}" aria-label="${escape(on ? t`Nascondi ${geoLabel(geo)} dal grafico` : t`Mostra ${geoLabel(geo)} nel grafico`)}" style="--chip:${colorOf(geo)}"><i aria-hidden="true"></i>${escape(geoLabel(geo))}</button>`;
      }).join("") || `<p class="come-va-note">${t`Aggiungi un paese per vedere la serie storica.`}</p>`;
      const picked = geos.filter(geo => geo !== "IT" && !AGGREGATES.includes(geo)).length;
      pickerNote.textContent = picked >= COUNTRY_SLOTS ? t`Puoi confrontare fino a ${COUNTRY_SLOTS} paesi oltre all’Italia: per aggiungerne un altro togline uno.` : "";
      pickerNote.hidden = picked < COUNTRY_SLOTS;
      picker.querySelectorAll("[data-geo]").forEach(box => {
        const geo = box.dataset.geo;
        box.disabled = !box.checked && geo !== "IT" && !AGGREGATES.includes(geo) && picked >= COUNTRY_SLOTS;
      });
      if (chart) {
        chart.clear();
        const ax = axes();
        chart.setOption({
          animation: false, grid: { left: 8, right: 16, top: 30, bottom: 6, containLabel: true },
          tooltip: { ...tooltipBase, formatter: tooltip },
          xAxis: { ...ax.xAxis, min: xmin, max: xmax },
          yAxis: { ...ax.yAxis, axisLabel: { ...ax.yAxis.axisLabel, formatter: axisFormat } },
          // La linea dell'Italia e' nettamente piu' spessa delle altre e passa sopra (z piu' alto):
          // e' il paese di cui parla la pagina, si deve trovare senza cercare la legenda. Spessori
          // uguali a quelli di /europa, 4 contro 1,75: a 390 px le altre restano sottili e
          // leggibili sotto l'azzurro invece di sparirci dentro. I marcatori (solo sulle serie
          // annuali) sono 6 contro 4, piu' piccoli dei 7 e 5 di /europa perche' qui i punti sono
          // trenta anni invece di venticinque e a 390 px si toccherebbero.
          series: [{ id: "_bands", type: "line", data: [], silent: true, markArea: markArea(xmin, xmax, highlight), markLine: markLine(xmin, xmax) }, ...visible().map(geo => ({
            id: geo, name: geoLabel(geo), type: "line", z: geo === "IT" ? 6 : 3, showSymbol: annual, symbol: "circle", symbolSize: geo === "IT" ? 6 : 4, connectNulls: false, emphasis: { disabled: true },
            data: periods.map((period, index) => [period.mid, series[geo][index]]),
            lineStyle: { color: colorOf(geo), width: geo === "IT" ? 4 : 1.75, type: geo === "EA21" ? "dotted" : AGGREGATES.includes(geo) ? "dashed" : "solid" }, itemStyle: { color: colorOf(geo) }
          }))]
        });
        relabel(chart, "_bands", 0, xmin, xmax, highlight, true);
      }
      const government = governments.find(item => item.id === highlight), span = governmentSpan(governments, periods, government);
      // La tessera numerica prende il colore della propria linea: azzurro quella dell'Italia,
      // grigio quella della UE-27. Senza, il numero dell'Italia restava verde (il verde del sito,
      // che qui non e' il colore dell'Italia) e non si legava piu' alla linea del grafico.
      // Il verde di .come-va-values b in styles.css resta per /lavoro, che non ha altri paesi.
      values.innerHTML = span ? valuesFor(government, span, colorOf) : "";
      if (lead && span) lead.textContent = leadFor(government, span);
      table.innerHTML = `<table class="europe-table"><caption>${tableCaption}</caption><thead><tr><th scope="col">${annual ? t`Anno` : t`Trimestre`}</th><th scope="col">${t`Governo`}</th>${geos.map(geo => `<th scope="col">${escape(geoLabel(geo))}</th>`).join("")}</tr></thead><tbody>${[...periods].map((period, index) => ({ period, index })).reverse().map(({ period, index }) => `<tr><th scope="row">${periodLabel(period)}</th><td>${escape(governmentFor(governments, period)?.name ?? "–")}</td>${geos.map(geo => `<td class="${geo === "IT" ? "is-italy" : ""}">${series[geo][index] == null ? t`n.d.` : format(series[geo][index])}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
    };
    const setGovernment = id => { highlight = id; select.value = id; render(); };
    select.addEventListener("change", () => setGovernment(select.value));
    if (chart) bindTap(chart, setGovernment);
    picker.addEventListener("change", event => { const geo = event.target.dataset.geo; if (!geo) return; hidden.delete(geo); geos = event.target.checked ? [...geos, geo] : geos.filter(item => item !== geo); render(); });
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
    const G = snapshot.gdp, periods = G.quarters.map(quarterPeriod);
    const change = (geo, span) => { const end = lastIndex(G.series[geo], span.end), base = G.series[geo][span.base]; return end >= 0 && base != null ? { value: (G.series[geo][end] / base - 1) * 100, end } : null; };
    const grew = value => value > 0 ? t`è cresciuto ${ofArticle(value)}${percent(Math.abs(value))}` : value < 0 ? t`è calato ${ofArticle(value)}${percent(Math.abs(value))}` : t`è rimasto fermo`;
    const grewF = value => value > 0 ? t`è cresciuta ${ofArticle(value)}${percent(Math.abs(value))}` : value < 0 ? t`è calata ${ofArticle(value)}${percent(Math.abs(value))}` : t`è rimasta ferma`;
    europeCard({
      block: G, periods, annual: false, datasets: ["gdp"],
      number: t`Crescita · dal 2000, ogni trimestre`, title: t`Il PIL italiano cresce come quello europeo?`,
      chartLabel: t`PIL a prezzi costanti, indice: 2015 = 100. Sopra 100 l’economia è più grande che nel 2015.`,
      format: value => new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value), axisFormat: value => String(value),
      boundary: t`Il PIL (prodotto interno lordo: il valore di tutto ciò che un paese produce in un anno) è a prezzi costanti, cioè senza l’effetto dell’inflazione, e destagionalizzato. L’indice è quello pubblicato da Eurostat, con il 2015 fissato a 100.`,
      methodNote: t`Fonte: Eurostat, conti nazionali trimestrali. La percentuale accanto al governo è calcolata dal portale tra l’ultimo trimestre concluso prima dell’insediamento e l’ultimo trimestre attribuito al governo.`,
      tableCaption: t`PIL a prezzi costanti, indice 2015 = 100`,
      valuesFor: (government, span, colorOf) => ["IT", "EU27_2020"].map(geo => { const item = change(geo, span); return item ? `<div><span>${escape(geoLabel(geo))} · ${governmentName(government)}</span><b style="color:${colorOf(geo)}">${percentDelta(item.value)}</b><small>${t`PIL reale dal ${periodLabel(periods[span.base])} al ${periodLabel(periods[item.end])}`}</small></div>` : ""; }).join(""),
      leadFor: (government, span) => { const it = change("IT", span), eu = change("EU27_2020", span); if (!it) return ""; const range = t`dal ${periodLabel(periods[span.base])} al ${periodLabel(periods[it.end])}`; const italy = grew(it.value); const europe = eu ? t`; la media UE-27 ${grewF(eu.value)}` : ""; const sentence = t`${range}, con il ${governmentName(government)}, il PIL italiano ${italy}${europe}.`; return `${sentence.charAt(0).toLocaleUpperCase(locale)}${sentence.slice(1)} ${t`Tocca una fascia del grafico per leggere gli altri governi.`}`; }
    });
  }

  if (page === "fisco") {
    const T = snapshot.taxes, periods = T.years.map(yearPeriod);
    const between = (geo, span) => { const end = lastIndex(T.series[geo], span.end), base = T.series[geo][span.base]; return end >= span.base && base != null ? { from: base, to: T.series[geo][end], end } : null; };
    europeCard({
      block: T, periods, annual: true, datasets: ["taxes"],
      number: t`Tasse · dal 1995, ogni anno`, title: t`Quanto pesano tasse e contributi sul PIL?`,
      chartLabel: t`Pressione fiscale: tutte le tasse e i contributi sociali incassati, divisi per il PIL dell’anno.`,
      format: percent, axisFormat: value => `${value}%`,
      boundary: t`È la pressione fiscale come la calcola Eurostat per tutti i paesi con le stesse regole; il dato ISTAT usato nei documenti del governo italiano può differire di qualche decimale. Prima del giugno 2001 la cronologia del portale non copre i governi.`,
      methodNote: t`Fonte: Eurostat, entrate fiscali e contributive delle amministrazioni pubbliche. I due valori accanto al governo sono l’ultimo anno concluso prima dell’insediamento e l’ultimo anno attribuito al governo.`,
      tableCaption: t`Pressione fiscale, % del PIL`,
      valuesFor: (government, span, colorOf) => {
        const it = between("IT", span), eu = between("EU27_2020", span);
        if (!it) return "";
        const diff = it.to - it.from;
        return `<div><span>${escape(geoLabel("IT"))} · ${governmentName(government)}</span><b style="color:${colorOf("IT")}">${t`da ${percent(it.from)} a ${percent(it.to)}`}</b><small>${t`${sign(diff)}${one.format(Math.abs(diff))} punti dal ${periods[span.base].year} al ${periods[it.end].year}`}</small></div>` +
          (eu ? `<div><span>${escape(geoLabel("EU27_2020"))} · ${t`stesso periodo`}</span><b style="color:${colorOf("EU27_2020")}">${t`da ${percent(eu.from)} a ${percent(eu.to)}`}</b><small>${periods[span.base].year} – ${periods[eu.end].year}</small></div>` : "");
      },
      leadFor: (government, span) => {
        const it = between("IT", span), eu = between("EU27_2020", span);
        if (!it) return "";
        const diff = it.to - it.from;
        const move = diff > 0 ? t`${one.format(Math.abs(diff))} punti in più` : diff < 0 ? t`${one.format(Math.abs(diff))} punti in meno` : t`invariata`;
        return `${t`Con il ${governmentName(government)} la pressione fiscale è passata da ${percent(it.from)} nel ${periods[span.base].year} a ${percent(it.to)} nel ${periods[it.end].year}: ${move}.`}${eu ? ` ${t`Nella UE-27, nello stesso periodo, da ${percent(eu.from)} a ${percent(eu.to)}.`}` : ""} ${t`Tocca una fascia del grafico per leggere gli altri governi.`}`;
      }
    });
  }

  root.removeAttribute("aria-busy");
  let timer = null;
  window.addEventListener("resize", () => { clearTimeout(timer); timer = setTimeout(() => charts.forEach(item => { item.chart.resize(); item.render(); }), 120); });
}
