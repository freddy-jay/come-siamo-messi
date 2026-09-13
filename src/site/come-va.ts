// Pagine "Come va l'Italia?": lavoro, crescita e pressione fiscale, con i governi in carica
// come fasce sullo sfondo del grafico. Montato da app.js su [data-come-va="lavoro|crescita|fisco"].
// Dati: /data/come-va.json (Eurostat, fonte esterna a BDAP); la cronologia dei governi è la
// stessa di analyses.json. Regola della pagina: i livelli sono della fonte; l'attribuzione di un
// periodo a un governo e ogni variazione "durante il governo X" sono calcoli dichiarati del portale.

// La regola di assegnazione delle tinte ai paesi sta in europe-model.js, condivisa con /europa,
// così la Germania è viola su tutte le pagine. La ricerca della query (?v=) viene passata al
// modulo. I colori stanno in theme.js, che li legge dal blocco :root di styles.css: theme.js ha
// bisogno del DOM, e questo file viene importato anche in Node (i test prendono da qui le
// funzioni pure sui governi), quindi si carica solo nel browser. Stesso guardiano di
// measureContext qui sotto.
import { AGGREGATES, assignCountryColors } from "./europe-model.ts";
import { must, mustBe } from "./errors.ts";
import type { ComeVaSnapshot, Government, Translate } from "./types.ts";
import type { Theme } from "./theme.ts";
import { echartsLibrary } from "./echarts.ts";
import { escapeHtml } from "./text.ts";
import type {
  EChartsAxis,
  EChartsGraphicText,
  EChartsGrid,
  EChartsInstance,
  EChartsMarkArea,
  EChartsMarkLine,
  EChartsMarkLineItem,
  EChartsSeries,
  EChartsTooltip,
  EChartsTitle
} from "./echarts.ts";
// theme.ts legge il blocco :root del documento: senza DOM non si carica, e questo file viene
// importato anche da Node (test/come-va.test.ts ne prende le funzioni pure sui governi). Si tiene
// il modulo intero, non la sola tavolozza, perché i colori vanno riletti a ogni disegno: il sito
// ha due temi e una fotografia presa all'import resterebbe ferma al tema di allora.
const themeModule = typeof document === "undefined" ? null : await import("./theme.ts");
const chartControlsModule = typeof document === "undefined" ? null : await import("./app/chart-controls.ts");

// ---------------------------------------------------------------------------
// Le forme della libreria dei grafici stanno tutte in echarts.ts, una volta sola per tutto
// il sito. Quel modulo non importa nulla e tocca window solo dentro echartsLibrary(), quindi
// si carica anche qui, dove il file arriva pure in Node (i test prendono da questo file le
// funzioni pure sui governi). Restano qui sotto soltanto le forme che portano dati di questa
// pagina: il tipo condiviso le accetta, ma non può dichiararle obbligatorie per tutti.
// ---------------------------------------------------------------------------

// Il parametro che ECharts passa al formatter del tooltip ad "axis": un elemento per serie,
// tutti sullo stesso punto dell'asse dei tempi (un timestamp, non una categoria).
interface AxisTooltipParam {
  readonly axisValue: number;
}

// L'etichetta scritta dentro una fascia: show cambia a ogni ridisegno, quando si scopre se il
// nome ci sta disteso, quindi non è in sola lettura.
interface BandLabel {
  show: boolean;
  readonly fontWeight: number;
  readonly color: string;
}

// L'inizio di una fascia porta il nome del governo, che relabel() rilegge per misurarlo: nel
// tipo condiviso il nome è facoltativo, qui c'è sempre.
interface BandStart {
  readonly name: string;
  readonly xAxis: number;
  readonly itemStyle: { readonly color: string };
  readonly label: BandLabel;
}

interface BandEnd {
  readonly xAxis: number;
}

// Una fascia è la coppia inizio/fine che ECharts si aspetta in markArea.data.
type Band = readonly [BandStart, BandEnd];

// ---------------------------------------------------------------------------
// Le forme di questa pagina
// ---------------------------------------------------------------------------

// Un trimestre o un anno della serie, con gli estremi in millisecondi: start e end delimitano
// il periodo, mid è il punto in cui la serie lo disegna.
export interface Period {
  readonly key: string;
  readonly year: number;
  readonly quarter: number | null;
  readonly start: number;
  readonly end: number;
  readonly mid: number;
}

// Il tratto di un governo dentro la serie: base è l'indice del punto zero, end l'ultimo
// periodo attribuito, truncated dice che la serie comincia dopo l'insediamento.
export interface GovernmentSpan {
  readonly base: number;
  readonly end: number;
  readonly truncated: boolean;
}

// Una variazione comparabile richiede la stessa base e almeno un periodo successivo
// osservato per tutte le serie. Non riempie buchi né tratta il dato mancante come zero.
export function commonComparisonEnd(span: GovernmentSpan, series: readonly (readonly (number | null)[])[]): number | null {
  if (!series.length || series.some(values => !Number.isFinite(values[span.base]))) return null;
  for (let index = span.end; index > span.base; index -= 1) {
    if (series.every(values => Number.isFinite(values[index]))) return index;
  }
  return null;
}

// Le tinte brevi del grafico, prese da THEME.
interface ChartColors {
  readonly eu: string;
  readonly axis: string;
  readonly axisLine: string;
  readonly grid: string;
  readonly ink: string;
  readonly card: string;
  // Il nome del governo scritto sopra la sua fascia quando e' quello scelto. Era il blu scuro dei
  // pannelli (--surface-dark), che sul tema chiaro stava bene sopra la fascia azzurrina e sul tema
  // scuro spariva dentro il pannello, che e' esattamente quel colore. E' l'inchiostro della
  // pagina: scuro sul chiaro, chiaro sullo scuro, con l'alone --band-halo dietro in tutti e due.
  readonly bandName: string;
  readonly pointer: string;
}

// Le opzioni con cui app.ts monta la pagina: la funzione di traduzione e la lingua dei
// formattatori di numeri e date.
export interface MountComeVaOptions {
  readonly t: Translate;
  readonly locale: string;
}

export interface ComeVaController {
  readonly render: () => void;
  readonly dispose: () => void;
}

// Le tre serie del lavoro: la chiave è anche il nome del campo dello snapshot.
type LabourKey = "employed" | "unemployed" | "inactive";
type LabourMeasure = readonly [LabourKey, string, string];

// Le due viste di /lavoro: i livelli o le differenze dal punto zero di ogni governo.
type LabourView = "levels" | "delta";

// Il rettangolo di disegno di un pannello, trovato a tentoni: ECharts non lo espone.
interface PlotBand {
  readonly top: number;
  readonly bottom: number;
}

// Un nome di governo scritto in verticale: posizione in pixel e se è il governo evidenziato.
interface BandName {
  readonly name: string;
  readonly x: number;
  readonly y: number;
  readonly selected: boolean;
}

// Un grafico montato sulla pagina, con la funzione che lo ridisegna dopo un ridimensionamento.
interface MountedChart {
  readonly chart: EChartsInstance;
  readonly render: () => void;
}

// Le due tessere numeriche sopra il grafico: la riga di confine fonte/inferenza e il markup.
interface ValueTiles {
  readonly head: string;
  readonly html: string;
}

// La riga orizzontale di riferimento (indice 2015 = 100).
interface Baseline {
  readonly value: number;
  readonly label: string;
}

// Le serie per paese di /crescita e /pressione-fiscale hanno la stessa forma: qui interessa
// solo il campo che le contiene.
interface SeriesBlock {
  readonly series: Readonly<Record<string, readonly (number | null)[]>>;
}

// La scheda condivisa da /crescita e /pressione-fiscale: cambiano i dati, i testi e il modo
// di calcolare le tessere, non il disegno.
interface EuropeCardOptions {
  readonly block: SeriesBlock;
  readonly periods: readonly Period[];
  readonly annual: boolean;
  readonly title: string;
  readonly number: string;
  readonly chartLabel: string;
  readonly format: (value: number) => string;
  readonly axisFormat: (value: number) => string;
  readonly boundary: string;
  readonly methodNote: string;
  readonly datasets: readonly string[];
  readonly tableCaption: string;
  readonly valuesFor: (government: Government, span: GovernmentSpan, shown: (geo: string) => boolean) => ValueTiles;
  readonly leadFor: (government: Government, span: GovernmentSpan) => string;
  readonly baseline?: Baseline | null | undefined;
}

// La variazione percentuale del PIL durante un governo, con l'indice dell'ultimo periodo
// davvero pubblicato (le serie dei paesi non finiscono tutte lo stesso trimestre).
interface GdpChange {
  readonly value: number;
  readonly end: number;
}

// I due livelli di pressione fiscale fra cui il portale calcola la differenza in punti.
interface TaxChange {
  readonly from: number;
  readonly to: number;
  readonly end: number;
}

// Un paese con il suo calcolo, dopo aver scartato quelli senza dati nel periodo.
interface GeoGdpChange {
  readonly geo: string;
  readonly item: GdpChange;
}

interface GeoTaxChange {
  readonly geo: string;
  readonly item: TaxChange;
}

// ---------------------------------------------------------------------------

// Le tinte brevi del grafico, prese da THEME. Si costruiscono dentro mountComeVa e non qui,
// perché THEME è nullo in Node, dove il file viene importato solo per le funzioni pure.
// pointer è il grigio del cursore verticale del tooltip: prima era il rosso dei disoccupati su
// /lavoro, cioè il rosso di "evidenza" del resto del sito. Un cursore del colore di una serie
// si scambia per la serie stessa.
const chartColors = (theme: Theme): ChartColors => ({
  eu: theme.aggregateGrey,
  axis: theme.axisText,
  axisLine: theme.axisLine,
  grid: theme.grid,
  ink: theme.ink,
  card: theme.card,
  bandName: theme.ink,
  pointer: theme.pointer
});
const DAY = 864e5;
const date = (text: string): number => Date.parse(`${text}T00:00:00Z`);
// La larghezza vera del nome di un governo: serve per sapere se ci sta disteso nella fascia
// o, ruotato di novanta gradi, nell'altezza del pannello. Stimarla sul numero di lettere
// sbagliava di dieci pixel e lasciava senza nome proprio le fasce più larghe.
const BAND_FONT = `12px ${typeof document === "undefined" ? "sans-serif" : getComputedStyle(document.documentElement).getPropertyValue("--font-sans").trim() || "sans-serif"}`;
const measureContext = typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
const nameWidth = (name: string, bold: boolean): number => {
  if (!measureContext) return name.length * 6.4;
  measureContext.font = `${bold ? 700 : 600} ${BAND_FONT}`;
  return measureContext.measureText(name).width;
};

// --- periodi e governi (puri, testati) -------------------------------------------------------
export function quarterPeriod(quarter: string): Period {
  const [year, n] = quarter.split("-Q").map(Number);
  const start = must(year, `anno del trimestre ${quarter}`);
  const index = must(n, `numero del trimestre ${quarter}`);
  const month = (index - 1) * 3;
  return {
    key: quarter,
    year: start,
    quarter: index,
    start: Date.UTC(start, month, 1),
    end: Date.UTC(start, month + 3, 1),
    mid: Date.UTC(start, month + 1, 15)
  };
}
export function yearPeriod(value: string | number): Period {
  const year = Number(value);
  return { key: String(year), year, quarter: null, start: Date.UTC(year, 0, 1), end: Date.UTC(year + 1, 0, 1), mid: Date.UTC(year, 6, 1) };
}
// Ogni periodo va al governo rimasto in carica per più giorni al suo interno: la stessa
// regola con cui analyses.json assegna gli anni di bilancio.
export function governmentFor(governments: readonly Government[], period: Period): Government | null {
  let best: Government | null = null,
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
export function governmentSpan(governments: readonly Government[], periods: readonly Period[], government: Government | undefined): GovernmentSpan | null {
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
export const governmentAt = (governments: readonly Government[], time: number): Government | null =>
  governments.find(government => time >= date(government.start) && (government.end ? time < date(government.end) : true)) ?? null;
const nearest = (periods: readonly Period[], time: number): number =>
  periods.reduce((best, period, index) => (Math.abs(period.mid - time) < Math.abs(must(periods[best], "periodo più vicino").mid - time) ? index : best), 0);

export function mountComeVa(root: Element, snapshot: ComeVaSnapshot, { t, locale }: MountComeVaOptions): ComeVaController {
  let theme = must(themeModule, "theme.js: i colori del sito").siteTheme();
  const host = mustBe(root, HTMLElement, "[data-come-va]");
  // Si monta una sola volta. Il controller aggiorna i colori conservando nodi e stato;
  // dispose libera grafici, osservatori e listener prima di un eventuale nuovo montaggio.
  let C = chartColors(theme);
  const query = new URLSearchParams(window.location.search);
  let selectedPeriod = query.get("periodo");
  let captureState = (): void => {
    /* Each page installs its own state contract before rendering. */
  };
  const writeState = (government: string, view: string | null, geos: readonly string[] = [], hidden: readonly string[] = []): void => {
    const url = new URL(window.location.href);
    if (selectedPeriod) url.searchParams.set("periodo", selectedPeriod);
    url.searchParams.set("governo", government);
    if (view) {
      url.searchParams.set("vista", view);
      url.searchParams.delete("paesi");
    } else {
      url.searchParams.delete("vista");
      // Anche una selezione intenzionalmente vuota deve sopravvivere al reload.
      url.searchParams.set("paesi", geos.join(","));
    }
    if (hidden.length) url.searchParams.set("spenti", hidden.join(","));
    else url.searchParams.delete("spenti");
    window.history.replaceState(null, "", url);
  };
  // Finite le tinte, il selettore blocca l'aggiunta di un altro paese.
  const COUNTRY_SLOTS = theme.countryPalette.length;
  const page = host.dataset["comeVa"];
  const governments = snapshot.governments;
  const current = must(governments.at(-1), "ultimo governo della cronologia");
  const number = (digits = 1): Intl.NumberFormat => new Intl.NumberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const one = number(1),
    whole = number(0);
  const compactNumber = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const sign = (value: number): string => (value > 0 ? "+" : value < 0 ? "−" : "±");
  const people = (value: number): string => (Math.abs(value) >= 1000 ? t`${one.format(Math.abs(value) / 1000)} mln` : t`${whole.format(Math.abs(value))} mila`);
  const peopleDelta = (value: number): string => `${sign(value)}${people(value)}`;
  const axisPeople = (value: number): string => (Math.abs(value) >= 1000 ? t`${compactNumber.format(value / 1000)} mln` : t`${whole.format(value)} mila`);
  const percent = (value: number): string => `${one.format(value)}%`;
  const percentDelta = (value: number): string => `${sign(value)}${one.format(Math.abs(value))}%`;
  const periodLabel = (period: Period): string => (period.quarter ? t`T${period.quarter} ${period.year}` : String(period.year));
  // Reading a point does not change the government comparison or rebuild the chart.
  // Annual series reuse the shared year picker; quarters use a keyboard/touch range.
  const mountPeriodReader = (
    chartNode: HTMLElement,
    chart: EChartsInstance | null,
    periods: readonly Period[],
    valuesAt: (index: number) => readonly { readonly key: string; readonly label: string; readonly value: string }[],
    descriptionAt: (index: number) => string = () => ""
  ): (() => void) => {
    const restored = periods.findIndex(period => period.key === selectedPeriod);
    let index = restored >= 0 ? restored : periods.length - 1;
    const readout = document.createElement("div");
    readout.className = "come-va-period-readout";
    readout.setAttribute("data-period-readout", "");
    const controls = document.createElement("div");
    controls.className = "come-va-period-controls";
    controls.setAttribute("data-period-controls", "");
    chartNode.before(readout);
    chartNode.after(controls);
    const annual = periods.every(period => period.quarter === null);
    const range = annual ? null : document.createElement("input");
    if (range) {
      range.type = "range";
      range.min = "0";
      range.max = String(periods.length - 1);
      range.step = "1";
      range.setAttribute("data-period-range", "");
      range.setAttribute("aria-label", t`Periodo del grafico`);
      controls.append(range);
      const endpoints = document.createElement("div");
      endpoints.className = "come-va-period-endpoints";
      endpoints.innerHTML = `<span>${periodLabel(must(periods[0], "primo periodo"))}</span><span>${periodLabel(must(periods.at(-1), "ultimo periodo"))}</span>`;
      controls.append(endpoints);
    } else controls.classList.add("timeline-controls");
    const refresh = (): void => {
      const period = must(periods[index], "periodo selezionato");
      selectedPeriod = period.key;
      const items = valuesAt(index);
      const government = governmentFor(governments, period);
      const description = descriptionAt(index);
      const content = `<b>${periodLabel(period)}${government ? ` · ${escapeHtml(governmentName(government))}` : ""}</b><dl>${items.map(item => `<div data-period-geo="${escapeHtml(item.key)}"><dt>${escapeHtml(item.label)}</dt><dd>${escapeHtml(item.value)}</dd></div>`).join("")}</dl>${description ? `<small>${escapeHtml(description)}</small>` : ""}${items.length ? "" : `<p>${t`Nessuna serie visibile nel grafico.`}</p>`}`;
      if (readout.innerHTML !== content) readout.innerHTML = content;
      if (range) {
        range.value = String(index);
        range.setAttribute("aria-valuetext", `${periodLabel(period)}: ${items.map(item => `${item.label} ${item.value}`).join(", ")}`);
      } else {
        must(chartControlsModule, "chart-controls.ts").mountYearControls(controls, {
          years: periods.map(item => item.year),
          selected: period.year,
          compare: null,
          onCompare: null,
          onSelect: year => {
            selectPeriod(periods.findIndex(item => item.year === year));
          }
        });
      }
    };
    const selectPeriod = (next: number): void => {
      index = Math.max(0, Math.min(periods.length - 1, next));
      refresh();
      captureState();
      if (chart)
        chart.dispatchAction({
          type: "updateAxisPointer",
          currTrigger: "mousemove",
          x: chart.convertToPixel({ xAxisIndex: 0 }, must(periods[index], "periodo selezionato").mid),
          y: chart.getHeight() / 2
        });
    };
    range?.addEventListener("input", () => {
      selectPeriod(Number(range.value));
    });
    chart?.on("updateAxisPointer", event => {
      const time = event.axesInfo?.[0]?.value;
      if (time === undefined || !Number.isFinite(time)) return;
      const next = nearest(periods, time);
      if (next === index) return;
      index = next;
      refresh();
    });
    refresh();
    return refresh;
  };
  const governmentName = (government: Government): string => t`governo ${government.name}`;
  // L'articolo davanti a un numero segue la pronuncia ("dello 0,9%", "dell'8%", "del 12%"); la
  // traduzione inglese lascia cadere il segnaposto.
  const ofArticle = (value: number): string => {
    if (!locale.startsWith("it")) return "";
    const n = Math.floor(Math.abs(value));
    if (n === 0) return "dello ";
    const vowel = n === 1 || n === 8 || n === 11 || (n >= 80 && n <= 89) || (n >= 800 && n <= 899);
    return vowel ? "dell’" : "del ";
  };
  const regionNames = new Intl.DisplayNames([locale], { type: "region" });
  const geoLabel = (geo: string): string =>
    geo === "EU27_2020" ? t`UE-27` : geo === "EA21" ? t`Area euro` : must(regionNames.of(geo === "EL" ? "GR" : geo), `nome del paese ${geo}`);
  const lead = document.querySelector("[data-come-va-lead]");
  const datasetLink = (id: string): string => {
    const dataset = must(
      snapshot.source.datasets.find(item => item.id === id),
      `dataset ${id} nello snapshot`
    );
    return `<a href="${escapeHtml(dataset.apiUrl)}" target="_blank" rel="noreferrer">${escapeHtml(dataset.code)}</a>: ${t`aggiornato il ${new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(new Date(dataset.updated))}`}`;
  };
  const dot = (color: string): string =>
    `<i style="display:inline-block;width:9px;height:9px;margin-right:6px;border-radius:50%;background:${color};vertical-align:middle"></i>`;

  // --- fasce dei governi -------------------------------------------------------------------
  const bandData = (xmin: number, xmax: number, highlight: string): Band[] =>
    governments.flatMap((government, index): Band[] => {
      const start = Math.max(date(government.start), xmin),
        end = Math.min(government.end ? date(government.end) : xmax, xmax);
      if (end <= start) return [];
      const selected = government.id === highlight;
      const fill = selected ? theme.bandSelected : index % 2 ? theme.bandAlt : "transparent";
      return [
        [
          {
            name: government.name,
            xAxis: start,
            itemStyle: { color: fill },
            label: { show: false, fontWeight: selected ? 800 : 700, color: selected ? C.bandName : C.eu }
          },
          { xAxis: end }
        ]
      ];
    });
  const boundaryLines = (xmin: number, xmax: number): EChartsMarkLineItem[] =>
    governments.filter(government => date(government.start) > xmin && date(government.start) < xmax).map(government => ({ xAxis: date(government.start) }));
  const markLine = (xmin: number, xmax: number): EChartsMarkLine => ({
    silent: true,
    symbol: "none",
    label: { show: false },
    lineStyle: { color: theme.bandBoundary, width: 1, type: "solid" },
    data: boundaryLines(xmin, xmax)
  });
  const markArea = (xmin: number, xmax: number, highlight: string): EChartsMarkArea => ({
    silent: true,
    label: {
      show: false,
      position: "insideTop",
      fontSize: 12,
      fontFamily: theme.fontSans,
      distance: 6,
      overflow: "none",
      textBorderColor: theme.bandHalo,
      textBorderWidth: 3
    },
    data: bandData(xmin, xmax, highlight)
  });
  // L'altezza dell'area di disegno: ECharts non la espone, si trova chiedendo quali punti
  // verticali di quella colonna cadono dentro la griglia.
  const plotBand = (chart: EChartsInstance, gridIndex: number, x: number): PlotBand | null => {
    let top: number | null = null,
      bottom: number | null = null;
    for (let y = 0; y <= chart.getHeight(); y += 2) {
      if (!chart.containPixel({ gridIndex }, [x, y])) continue;
      top ??= y;
      bottom = y;
    }
    return top === null ? null : { top, bottom: must(bottom, "fondo dell'area di disegno") };
  };
  // Sotto questa larghezza le fasce dei governi restano senza nome: sul telefono il nome
  // coprirebbe le serie. Il valore serve a due decisioni che devono restare la stessa —
  // se scrivere i nomi (relabel) e se riservargli lo spazio in cima (topGap di axes) —
  // quindi sta qui una volta sola e non come numero ripetuto ai quattro punti d'uso.
  const BAND_LABEL_MIN_WIDTH = 480;
  const bandLabelsFit = (chart: EChartsInstance): boolean => chart.getWidth() >= BAND_LABEL_MIN_WIDTH;
  const bandTopGap = (chart: EChartsInstance): string => (bandLabelsFit(chart) ? "30%" : "10%");
  // On roomy charts, narrow government bands use vertical labels. On mobile, the
  // selector and tap tooltip identify governments without covering the plotted lines.
  const relabel = (chart: EChartsInstance, carrierId: string, xAxisIndex: number, xmin: number, xmax: number, highlight: string, withLabels: boolean): void => {
    // On narrow plots the selector and tooltip name the government; labels obscure the data.
    const showLabels = withLabels && bandLabelsFit(chart);
    const names: BandName[] = [];
    const data = bandData(xmin, xmax, highlight).map(([a, b]): Band => {
      const left = chart.convertToPixel({ xAxisIndex }, a.xAxis),
        right = chart.convertToPixel({ xAxisIndex }, b.xAxis);
      const run = nameWidth(a.name, a.label.fontWeight === 800);
      const wide = right - left >= run + 14;
      a.label.show = showLabels && wide;
      if (showLabels && !wide && right - left >= 15) {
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
            graphic: names.map((item): EChartsGraphicText => ({
              type: "text",
              z: 10,
              silent: true,
              x: item.x,
              y: item.y,
              rotation: Math.PI / 2,
              style: {
                text: item.name,
                fill: item.selected ? C.bandName : C.eu,
                align: "center",
                verticalAlign: "middle",
                font: `${item.selected ? 700 : 600} ${BAND_FONT}`,
                stroke: theme.bandHalo,
                lineWidth: 3
              }
            }))
          }
        : {})
    });
  };
  // topGap: lo spazio lasciato libero sopra la serie. Serve solo al pannello che porta i nomi
  // dei governi; negli altri il trenta per cento di vuoto schiacciava la linea per niente.
  // splitNumber: su schermo largo si chiedono più tacche sull'asse degli anni, altrimenti
  // ECharts ne mette sei su trent'anni e il lettore deve contare a occhio.
  const axes = ({ topGap = "30%", splitNumber = null }: { topGap?: string; splitNumber?: number | null } = {}): {
    xAxis: EChartsAxis;
    yAxis: EChartsAxis;
  } => ({
    xAxis: {
      type: "time",
      ...(splitNumber ? { splitNumber } : {}),
      axisLine: { lineStyle: { color: C.axisLine } },
      axisTick: { show: false },
      axisLabel: {
        color: C.axis,
        fontFamily: theme.fontMono,
        fontSize: 12,
        formatter: (value: number): string => String(new Date(value).getUTCFullYear()),
        hideOverlap: true
      },
      splitLine: { show: false }
    },
    yAxis: {
      type: "value",
      scale: true,
      boundaryGap: ["4%", topGap],
      axisLabel: { color: C.axis, fontFamily: theme.fontMono, fontSize: 12 },
      splitLine: { lineStyle: { color: C.grid } }
    }
  });
  const tooltipBase = (): EChartsTooltip => ({
    trigger: "axis",
    triggerOn: "mousemove|click",
    axisPointer: { type: "line", lineStyle: { color: C.pointer, width: 1 } },
    backgroundColor: C.card,
    borderColor: C.axisLine,
    borderWidth: 1,
    borderRadius: 4,
    padding: [8, 12],
    extraCssText: `box-shadow: ${theme.elevationMedium};`,
    textStyle: { color: C.ink, fontSize: 12, fontFamily: theme.fontSans },
    confine: true
  });
  // Con più pannelli il pixel toccato va convertito con l'asse del pannello che lo contiene:
  // i tre riquadri non hanno lo stesso margine sinistro e convertire sempre con il primo
  // sposta il confine di qualche pixel, accendendo il governo accanto a quello toccato.
  const bindTap = (chart: EChartsInstance, onGovernment: (id: string) => void, grids: () => number = () => 1): void => {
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
  };
  const governmentOptions = (periods: readonly Period[]): string =>
    governments
      .filter(government => governmentSpan(governments, periods, government))
      .map(
        government =>
          `<option value="${government.id}">${escapeHtml(government.name)} (${government.start.slice(0, 4)}${government.end ? `–${government.end.slice(0, 4)}` : ` – ${t`oggi`}`})</option>`
      )
      .join("");
  const charts: MountedChart[] = [];
  const observers: ResizeObserver[] = [];
  let disposed = false;
  const renderers: (() => void)[] = [];
  const colorResets: (() => void)[] = [];
  const initChart = (node: HTMLElement): EChartsInstance | null => echartsLibrary()?.init(node, null, { renderer: "svg" }) ?? null;
  // ECharts misura il contenitore una volta sola, quando lo inizializza: se in quel momento il
  // riquadro non ha ancora la larghezza definitiva (il margine negativo di .come-va-chart sul
  // telefono, o i caratteri che arrivano dopo) il disegno resta stretto per sempre e la
  // differenza diventa una striscia vuota a destra — su /lavoro a 390px erano 285px di grafico
  // dentro a un riquadro di 326. Il gestore del ridimensionamento della finestra non basta: chi
  // apre la pagina e non ruota il telefono non lo fa scattare mai.
  //
  // Rimisurare non basta da solo: i nomi dei governi stretti sono elementi `graphic` piazzati in
  // pixel da relabel(), che una resize() non ricalcola — "Letta" restava sopra a "Monti". Perciò
  // qui si rifà la stessa coppia del gestore della finestra, resize() e poi render().
  const keepFitted = (item: MountedChart, node: HTMLElement): void => {
    charts.push(item);
    const fit = (): void => {
      if (disposed) return;
      if (node.clientWidth === item.chart.getWidth() && node.clientHeight === item.chart.getHeight()) return;
      item.chart.resize();
      item.render();
    };
    // Due reti: l'osservatore prende anche i caratteri che arrivano dopo e i cambi di
    // orientamento, ma le sue notifiche viaggiano col disegno della pagina e in una scheda che
    // non sta disegnando non arrivano. Il rinvio a coda vuota non dipende dal disegno.
    if (typeof ResizeObserver !== "undefined") {
      // Se il nodo è già uscito dalla pagina (cambio di tema: il markup viene riscritto)
      // l'osservatore smette di guardarlo, invece di tenerselo attaccato.
      const observer = new ResizeObserver(() => {
        if (node.isConnected) fit();
        else observer.disconnect();
      });
      observer.observe(node);
      observers.push(observer);
    }
    setTimeout(() => {
      if (node.isConnected) fit();
    }, 0);
  };

  const shared = {
    // Niente freccia bidirezionale: nel resto del sito annuncia il trascinamento per confrontare
    // due anni, qui il gesto è un tocco secco su una fascia e la freccia prometteva altro.
    hint: `<p class="analysis-play-hint">${t`Puoi anche toccare una fascia del grafico per evidenziare quel governo.`}</p>`,
    select: (key: string): string => `<label class="come-va-select"><span>${t`Evidenzia un governo`}</span><select data-government="${key}"></select></label>`,
    method: (id: readonly string[], note: string): string => `<details class="europe-method"><summary>${t`Fonte e metodo`}</summary>
      <p>${note}</p>
      <p>${t`Ogni periodo è assegnato al governo rimasto in carica per più giorni al suo interno; il punto zero di un governo è l’ultimo periodo concluso prima dell’insediamento. Il primo dato può essere ereditato; shock esterni, come la pandemia del 2020, e la composizione del Parlamento non sono attribuiti automaticamente al governo.`}</p>
      <p>${t`Dati acquisiti il ${new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(new Date(snapshot.source.retrievedAt))}.`} ${id
        .map(datasetLink)
        .join(
          " · "
        )} · ${t`Governi:`} <a href="${escapeHtml(must(snapshot.source.governments[0], "fonte della cronologia dei governi"))}" target="_blank" rel="noreferrer">${t`cronologia ufficiale`} ↗</a></p>
    </details>`
  };

  // ============================================================================================
  // Lavoro: occupati, disoccupati, inattivi
  // ============================================================================================
  if (page === "lavoro") {
    const L = snapshot.labour,
      periods = L.quarters.map(quarterPeriod);
    const xmin = must(periods[0], "primo trimestre").start,
      xmax = must(periods.at(-1), "ultimo trimestre").end + 45 * DAY;
    // Qui non ci sono altri paesi: occupati, disoccupati e inattivi sono tre misure dello stesso
    // paese, quindi restano i colori del sito (verde, rosso, blu del portale). L'azzurro
    // dell'Italia serve solo dove l'Italia va distinta da altri paesi, cioè su /crescita e
    // /pressione-fiscale: qui non distinguerebbe niente. Il blu degli inattivi è il blu del sito,
    // inattivi, non il colore di un paese.
    const labourMeasures = (): readonly LabourMeasure[] => [
      ["employed", t`Occupati`, theme.employed],
      ["unemployed", t`Disoccupati`, theme.unemployed],
      ["inactive", t`Inattivi`, theme.inactive]
    ];
    let view: LabourView = query.get("vista") === "delta" ? "delta" : "levels",
      highlight = governments.find(item => item.id === query.get("governo") && governmentSpan(governments, periods, item))?.id ?? current.id;
    captureState = () => {
      writeState(highlight, view);
    };
    host.innerHTML = `<article class="analysis-card come-va-card" aria-labelledby="come-va-title">
      <p class="analysis-number">${t`Lavoro · dal 2009, ogni trimestre`}</p>
      <h2 id="come-va-title">${t`Serie storica`}</h2>
      <p class="come-va-values-head" data-values-head></p>
      <div class="analysis-card-value come-va-values values-3" data-values role="status" aria-live="polite"></div>
      <div class="come-va-tools come-va-tools-start">
        <div class="view-switch" role="group" aria-label="${t`Come leggere le serie`}">
          <button type="button" class="active" data-view="levels" aria-pressed="true">${t`Quante persone`}</button>
          <button type="button" data-view="delta" aria-pressed="false">${t`Dall’inizio di ogni governo`}</button>
        </div>
        ${shared.select("lavoro")}
      </div>
      <div class="analysis-echart come-va-chart tall" data-chart role="img" aria-label="${t`Occupati, disoccupati e inattivi in Italia, trimestre per trimestre, con i governi in carica`}"></div>
      ${shared.hint}
      <div class="come-va-legend">${labourMeasures()
        .map(([, name, color]) => `<span><i style="color:${color}"></i>${name}</span>`)
        .join("")}</div>
      <p class="come-va-note" data-note aria-live="polite"></p>
      <details class="europe-history-details"><summary>${t`Apri tutti i valori (${periods.length} trimestri, dal ${must(periods[0], "primo trimestre").year})`}</summary><div class="europe-table-scroll" data-table></div></details>
      <p class="analysis-boundary">${t`Occupati (15–64 anni) e disoccupati (15–74 anni) sono destagionalizzati: Eurostat toglie l’effetto delle stagioni. Gli inattivi (15–64 anni) no, perché la serie destagionalizzata non è pubblicata. Sono le serie trimestrali di Eurostat, non i dati mensili ISTAT citati dai giornali: i totali possono differire di qualche decina di migliaia.`}</p>
      ${shared.method(["employed", "unemployed", "inactive"], t`Fonte: Eurostat, indagine sulle forze di lavoro. Le variazioni “durante il governo” sono calcolate dal portale come differenza tra l’ultimo trimestre attribuito al governo e l’ultimo trimestre concluso prima del suo insediamento.`)}
    </article>`;
    const chartNode = mustBe(host.querySelector("[data-chart]"), HTMLElement, "[data-chart]"),
      select = mustBe(host.querySelector("[data-government]"), HTMLSelectElement, "[data-government]"),
      values = mustBe(host.querySelector("[data-values]"), HTMLElement, "[data-values]"),
      valuesHead = mustBe(host.querySelector("[data-values-head]"), HTMLElement, "[data-values-head]"),
      note = mustBe(host.querySelector("[data-note]"), HTMLElement, "[data-note]"),
      table = mustBe(host.querySelector("[data-table]"), HTMLElement, "[data-table]");
    select.innerHTML = governmentOptions(periods);
    select.value = highlight;
    const chart = initChart(chartNode);
    const refreshPeriod = mountPeriodReader(
      chartNode,
      chart,
      periods,
      index => {
        const government = governmentFor(governments, must(periods[index], "trimestre selezionato"));
        const span = government ? governmentSpan(governments, periods, government) : null;
        return labourMeasures().map(([key, label]) => ({
          key,
          label,
          value:
            view === "levels"
              ? people(must(L[key][index], "valore del trimestre"))
              : span
                ? peopleDelta(must(L[key][index], "valore del trimestre") - must(L[key][span.base], "base del governo"))
                : t`n.d.`
        }));
      },
      index => {
        if (view !== "delta") return "";
        const government = governmentFor(governments, must(periods[index], "trimestre selezionato"));
        const span = government ? governmentSpan(governments, periods, government) : null;
        return span ? t`Variazioni rispetto al ${periodLabel(must(periods[span.base], "punto zero del governo"))}, calcolate dal portale.` : "";
      }
    );
    const tooltip = (params: readonly AxisTooltipParam[]): string => {
      const index = nearest(periods, must(params[0], "punto del tooltip").axisValue),
        period = must(periods[index], "trimestre del tooltip"),
        government = governmentFor(governments, period);
      let html = `<b>${periodLabel(period)}</b> · ${government ? governmentName(government) : "–"}`;
      if (view === "levels")
        for (const [key, name, color] of labourMeasures()) html += `<br>${dot(color)}${name}: ${people(must(L[key][index], `${key} al trimestre ${index}`))}`;
      else {
        const span = government && governmentSpan(governments, periods, government);
        if (span) {
          html += `<br><span style="opacity:.75">${t`dal ${periodLabel(must(periods[span.base], "punto zero del governo"))}`}${span.truncated ? ` (${t`primo dato disponibile`})` : ""}</span>`;
          for (const [key, name, color] of labourMeasures())
            html += `<br>${dot(color)}${name}: ${peopleDelta(must(L[key][index], `${key} al trimestre ${index}`) - must(L[key][span.base], `${key} al punto zero`))}`;
        }
      }
      return html;
    };
    const render = (): void => {
      refreshPeriod();
      captureState();
      host.querySelectorAll("[data-view]").forEach(node => {
        const on = node.getAttribute("data-view") === view;
        node.classList.toggle("active", on);
        node.setAttribute("aria-pressed", String(on));
      });
      mustBe(host.querySelector(".come-va-legend"), HTMLElement, ".come-va-legend").innerHTML = labourMeasures()
        .map(([, name, color]) => `<span><i style="color:${color}"></i>${name}</span>`)
        .join("");
      if (!chart) return;
      // La classe "tall" è l'altezza dei tre pannelli impilati: nella vista a pannello unico
      // schiacciava diciassette anni in un riquadro più alto che largo. ECharts non si accorge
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
        // normale sopra la serie. Il margine sinistro è fisso e uguale per i tre riquadri,
        // perché containLabel lo adattava alla larghezza dell'etichetta ("4 mln" è più corta
        // di "25 mln") e disallineava di cinque pixel le fasce di uno stesso anno.
        const ax = (i: number): { xAxis: EChartsAxis; yAxis: EChartsAxis } => axes({ topGap: i === 0 ? bandTopGap(chart) : "10%" });
        // Reserve the same space in all three panels, including the longer English units.
        // Eight pixels per character bounds our 12 px monospace labels before fonts finish loading.
        const axisMargin = Math.max(
          48,
          ...labourMeasures()
            .flatMap(([key]) => [Math.min(...L[key]), Math.max(...L[key]) * 1.3])
            .map(value => axisPeople(value).length * 8 + 12)
        );
        chart.setOption({
          animation: false,
          grid: labourMeasures().map((_, i): EChartsGrid => ({ left: axisMargin, right: 8, top: `${6 + i * 32}%`, height: "19%", containLabel: false })),
          title: labourMeasures().map(([, name], i): EChartsTitle => ({
            text: i === 2 ? t`Inattivi (non destagionalizzati)` : name,
            left: 12,
            top: `${i * 32}%`,
            textStyle: { fontSize: 12, fontWeight: 700, color: C.ink, fontFamily: theme.fontSans }
          })),
          tooltip: { ...tooltipBase(), formatter: tooltip },
          axisPointer: { link: [{ xAxisIndex: "all" }] },
          xAxis: labourMeasures().map((_, i): EChartsAxis => ({ ...ax(i).xAxis, gridIndex: i, min: xmin, max: xmax })),
          yAxis: labourMeasures().map((_, i): EChartsAxis => ({
            ...ax(i).yAxis,
            gridIndex: i,
            splitNumber: 3,
            axisLabel: { ...ax(i).yAxis.axisLabel, formatter: axisPeople }
          })),
          series: labourMeasures().map(([key, name, color], i): EChartsSeries => ({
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
        labourMeasures().forEach(([key], i) => {
          relabel(chart, `level-${key}`, i, xmin, xmax, highlight, i === 0);
        });
        note.textContent = t`Tre scale diverse: ogni pannello si adatta ai propri numeri, così si vede il movimento e non il totale. Per lo stesso motivo le pendenze non si confrontano da un pannello all’altro.`;
      } else {
        const ax = axes({ topGap: bandTopGap(chart) });
        const series: EChartsSeries[] = [];
        for (const government of governments) {
          const span = governmentSpan(governments, periods, government);
          if (!span) continue;
          for (const [key, name, color] of labourMeasures())
            series.push({
              id: `delta-${key}-${government.id}`,
              name,
              type: "line",
              showSymbol: false,
              emphasis: { disabled: true },
              data: periods
                .slice(span.base, span.end + 1)
                .map((period, j) => [
                  period.mid,
                  must(L[key][span.base + j], `${key} al trimestre ${span.base + j}`) - must(L[key][span.base], `${key} al punto zero`)
                ]),
              lineStyle: { color, width: government.id === highlight ? 3 : 2 },
              itemStyle: { color }
            });
        }
        // Fasce dei governi e linee di confine stanno su una serie sola, la prima: qui la si
        // riscrive con addosso i due segni, invece di modificarla dopo averla messa in elenco.
        const carrier = must(series[0], "prima serie della vista per governo");
        const carrierId = must(carrier.id, "id della prima serie della vista per governo");
        const withBands: readonly EChartsSeries[] = [
          {
            ...carrier,
            markArea: markArea(xmin, xmax, highlight),
            markLine: { ...markLine(xmin, xmax), data: [...boundaryLines(xmin, xmax), { yAxis: 0, lineStyle: { color: theme.zeroLine } }] }
          },
          ...series.slice(1)
        ];
        chart.setOption({
          animation: false,
          grid: { left: 8, right: 16, top: 32, bottom: 8, containLabel: true },
          tooltip: { ...tooltipBase(), formatter: tooltip },
          xAxis: { ...ax.xAxis, min: xmin, max: xmax },
          yAxis: {
            ...ax.yAxis,
            scale: false,
            axisLabel: { ...ax.yAxis.axisLabel, formatter: (value: number): string => (value === 0 ? "0" : `${sign(value)}${axisPeople(Math.abs(value))}`) }
          },
          series: withBands
        });
        relabel(chart, carrierId, 0, xmin, xmax, highlight, true);
        // Il colore qui è identità (verde occupati, rosso disoccupati, blu inattivi), non
        // giudizio: sull'asse con lo zero al centro la direzione dice già "più" o "meno",
        // e per disoccupati e inattivi scendere vuol dire meno persone in quella condizione.
        note.textContent = t`Ogni governo riparte da zero: la linea dice quante persone in più o in meno rispetto all’ultimo trimestre prima dell’insediamento. Per disoccupati e inattivi una linea che scende vuol dire meno persone in quella condizione.`;
      }
      const government = must(
          governments.find(item => item.id === highlight),
          "governo evidenziato"
        ),
        span = governmentSpan(governments, periods, government);
      const when = span ? t`dal ${periodLabel(must(periods[span.base], "punto zero"))} al ${periodLabel(must(periods[span.end], "ultimo periodo"))}` : "";
      // Il confine fonte/inferenza sta sopra i numeri, non dentro "Fonte e metodo": i livelli
      // sono di Eurostat, l'attribuzione dei trimestri a un governo e le differenze le calcola
      // il portale. La riga unica toglie anche il nome del governo e il periodo ripetuti tre
      // volte dentro tessere larghe ottantasei pixel sul telefono.
      valuesHead.textContent = span
        ? `${t`Variazioni durante il ${governmentName(government)}, ${when}: le calcola il portale sui livelli di Eurostat.`}${span.truncated ? ` ${t`Il conteggio parte dal primo trimestre disponibile, non dall’insediamento.`}` : ""}`
        : "";
      // Accanto al numero assoluto la variazione in percentuale: +987 mila occupati e −804 mila
      // disoccupati sembrano confrontabili, ma valgono +4,4% e −39,1% di due basi molto diverse.
      // Le basi sono sempre positive, quindi la percentuale è lecita.
      values.innerHTML = span
        ? labourMeasures()
            .map(([key, name, color]) => {
              const base = must(L[key][span.base], `${key} al punto zero`),
                delta = must(L[key][span.end], `${key} all'ultimo periodo`) - base;
              return `<div><span><i style="color:${color}" aria-hidden="true"></i>${name}</span><b>${peopleDelta(delta)}</b><small>${base > 0 ? percentDelta((delta / base) * 100) : ""}</small></div>`;
            })
            .join("")
        : "";
      if (lead && span) {
        const delta = (key: LabourKey): number => must(L[key][span.end], `${key} all'ultimo periodo`) - must(L[key][span.base], `${key} al punto zero`);
        const say = (value: number, more: (n: string) => string, less: (n: string) => string, same: string): string =>
          value > 0 ? more(people(value)) : value < 0 ? less(people(value)) : same;
        const range = t`dal ${periodLabel(must(periods[span.base], "punto zero"))} al ${periodLabel(must(periods[span.end], "ultimo periodo"))}`;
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
        // ripetuta settecento pixel più in alto, dove il grafico non si vede nemmeno.
        lead.textContent = t`Con il ${governmentName(government)}, ${range}, gli occupati sono ${employed}, i disoccupati ${unemployed} e gli inattivi ${inactive}.`;
      }
      // La tabella segue la vista scelta: in "Dall'inizio di ogni governo" il grafico disegna
      // differenze dal punto zero del governo e la tabella pubblicava comunque i livelli, così
      // i numeri della curva vivevano solo dentro il tooltip.
      const spans = new Map(governments.map(item => [item.id, governmentSpan(governments, periods, item)]));
      const rows = [...periods]
        .map((period, index) => ({ period, index }))
        .reverse()
        .map(({ period, index }) => {
          const rowGovernment = governmentFor(governments, period),
            rowSpan = rowGovernment ? spans.get(rowGovernment.id) : undefined;
          const cells = labourMeasures().map(([key]) => {
            if (view === "levels") return whole.format(must(L[key][index], `${key} al trimestre ${index}`));
            if (!rowSpan) return "–";
            const delta = must(L[key][index], `${key} al trimestre ${index}`) - must(L[key][rowSpan.base], `${key} al punto zero`);
            return delta === 0 ? "0" : `${sign(delta)}${whole.format(Math.abs(delta))}`;
          });
          return `<tr class="${rowGovernment?.id === highlight ? "is-highlight" : ""}"><th scope="row">${periodLabel(period)}</th><td>${escapeHtml(rowGovernment?.name ?? "–")}</td>${cells.map(cell => `<td>${cell}</td>`).join("")}</tr>`;
        })
        .join("");
      // L'unità sta nelle intestazioni e non solo nella didascalia: dopo dieci righe di
      // scorrimento la didascalia è fuori schermo e "1250" si legge come milleduecentocinquanta
      // persone invece che come un milione e duecentocinquantamila.
      const caption =
        view === "levels"
          ? t`Migliaia di persone, per trimestre. Il governo di ogni trimestre è un’attribuzione del portale.`
          : t`Persone in più o in meno rispetto all’ultimo trimestre prima dell’insediamento del governo di quel trimestre, in migliaia. Attribuzione e differenze sono calcoli del portale.`;
      table.innerHTML = `<table class="europe-table"><caption>${caption}</caption><thead><tr><th scope="col">${t`Trimestre`}</th><th scope="col">${t`Governo`}</th>${labourMeasures()
        .map(([, name]) => `<th scope="col">${name}<small>${t`migliaia`}</small></th>`)
        .join("")}</tr></thead><tbody>${rows}</tbody></table>`;
    };
    const setGovernment = (id: string): void => {
      highlight = id;
      select.value = id;
      render();
    };
    select.addEventListener("change", () => {
      setGovernment(select.value);
    });
    if (chart) bindTap(chart, setGovernment, () => (view === "levels" ? labourMeasures().length : 1));
    host.querySelectorAll("[data-view]").forEach(node => {
      const button = mustBe(node, HTMLElement, "[data-view]");
      button.addEventListener("click", () => {
        view = must(button.dataset["view"], "[data-view]") === "delta" ? "delta" : "levels";
        host.querySelectorAll("[data-view]").forEach(item => {
          const on = item === button;
          item.classList.toggle("active", on);
          item.setAttribute("aria-pressed", String(on));
        });
        render();
      });
    });
    renderers.push(render);
    render();
    if (chart) keepFitted({ chart, render }, chartNode);
  }

  // ============================================================================================
  // Crescita e pressione fiscale: Italia in evidenza, gli altri paesi si aggiungono e si tolgono
  // ============================================================================================
  const europeCard = ({
    block,
    periods,
    annual,
    title,
    number: cardNumber,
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
  }: EuropeCardOptions): void => {
    const series = block.series;
    const seriesOf = (geo: string): readonly (number | null)[] => must(series[geo], `serie del paese ${geo}`);
    const xmin = must(periods[0], "primo periodo").start,
      xmax = must(periods.at(-1), "ultimo periodo").end + (annual ? 120 : 45) * DAY;
    let highlight = governments.find(item => item.id === query.get("governo") && governmentSpan(governments, periods, item))?.id ?? current.id,
      geos = query.has("paesi")
        ? [...new Set((query.get("paesi") ?? "").split(","))]
            .filter(geo => snapshot.geographies.includes(geo) && series[geo])
            .filter(
              (geo, index, all) =>
                geo === "IT" ||
                AGGREGATES.includes(geo) ||
                all.slice(0, index + 1).filter(item => item !== "IT" && !AGGREGATES.includes(item)).length <= COUNTRY_SLOTS
            )
        : ["IT", "EU27_2020", "DE", "FR", "ES"];
    // Le linee spente restano nella legenda: nasconderle e’ reversibile, toglierle no.
    const hidden = new Set((query.get("spenti") ?? "").split(",").filter(geo => geos.includes(geo)));
    captureState = () => {
      writeState(highlight, null, geos, [...hidden]);
    };
    const visible = (): string[] => geos.filter(geo => !hidden.has(geo));
    // Le tinte dei paesi stanno in theme.js e la regola di assegnazione in europe-model.js, le stesse che usa
    // /europa: la Francia è mattone e la Spagna ocra su tutte e tre le pagine, così chi passa da
    // /europa a /crescita non deve rileggere la legenda.
    let colors = new Map<string, string>();
    colorResets.push(() => {
      colors = new Map();
    });
    // Qui l'Italia va distinta da altri paesi: prende l'azzurro THEME.italyBlue (Blu Italia del design
    // system della PA), non il verde del sito. Gli aggregati (UE-27, area euro) stanno sul grigio
    // neutro e si distinguono dal tratto: non sono paesi. Il ripiego è il grigio, come su /europa.
    const colorOf = (geo: string): string =>
      geo === "IT" ? theme.italyBlue : AGGREGATES.includes(geo) ? theme.aggregateGrey : (colors.get(geo) ?? theme.aggregateGrey);
    const countries = snapshot.geographies.filter(geo => !AGGREGATES.includes(geo)).sort((a, b) => geoLabel(a).localeCompare(geoLabel(b), locale));
    host.innerHTML = `<article class="analysis-card come-va-card" aria-labelledby="come-va-title">
      <p class="analysis-number">${cardNumber}</p>
      <h2 id="come-va-title">${t`Serie storica`}</h2>
      <p class="come-va-note">${chartLabel}</p>
      <p class="come-va-values-head" data-values-head></p>
      <div class="analysis-card-value come-va-values values-2" data-values role="status" aria-live="polite"></div>
      <div class="come-va-tools">${shared.select("paesi")}</div>
      <div class="europe-history-legend" data-legend></div>
      <div class="analysis-echart come-va-chart" data-chart role="img" aria-label="${escapeHtml(title)}"></div>
      ${shared.hint}
      <details class="europe-country-picker"><summary>${t`Aggiungi o rimuovi paesi`}</summary><p class="come-va-note" data-picker-note hidden></p><fieldset data-picker><legend class="visually-hidden">${t`Paesi nella serie storica`}</legend>${[...AGGREGATES, ...countries].map(geo => `<label><input type="checkbox" data-geo="${geo}" ${geos.includes(geo) ? "checked" : ""}>${escapeHtml(geoLabel(geo))}</label>`).join("")}</fieldset></details>
      <details class="europe-history-details"><summary>${annual ? t`Apri tutti i valori (${periods.length} anni, dal ${must(periods[0], "primo periodo").year})` : t`Apri tutti i valori (${periods.length} trimestri, dal ${must(periods[0], "primo periodo").year})`}</summary><div class="europe-table-scroll" data-table></div></details>
      <p class="analysis-boundary">${boundary}</p>
      <p class="come-va-comparison-note">${t`Italia e UE-27 sono confrontate sullo stesso periodo disponibile per entrambe. Il grafico e la tabella conservano anche i dati successivi.`}</p>
      ${shared.method(datasets, methodNote)}
    </article>`;
    const chartNode = mustBe(host.querySelector("[data-chart]"), HTMLElement, "[data-chart]"),
      select = mustBe(host.querySelector("[data-government]"), HTMLSelectElement, "[data-government]"),
      values = mustBe(host.querySelector("[data-values]"), HTMLElement, "[data-values]"),
      valuesHead = mustBe(host.querySelector("[data-values-head]"), HTMLElement, "[data-values-head]"),
      legend = mustBe(host.querySelector("[data-legend]"), HTMLElement, "[data-legend]"),
      picker = mustBe(host.querySelector("[data-picker]"), HTMLElement, "[data-picker]"),
      pickerNote = mustBe(host.querySelector("[data-picker-note]"), HTMLElement, "[data-picker-note]"),
      table = mustBe(host.querySelector("[data-table]"), HTMLElement, "[data-table]");
    select.innerHTML = governmentOptions(periods);
    select.value = highlight;
    const chart = initChart(chartNode);
    const refreshPeriod = mountPeriodReader(chartNode, chart, periods, index =>
      visible().map(geo => {
        const value = seriesOf(geo)[index];
        return { key: geo, label: geoLabel(geo), value: value == null ? t`n.d.` : format(value) };
      })
    );
    const tooltip = (params: readonly AxisTooltipParam[]): string => {
      const index = nearest(periods, must(params[0], "punto del tooltip").axisValue),
        period = must(periods[index], "periodo del tooltip"),
        government = governmentFor(governments, period);
      let html = `<b>${periodLabel(period)}</b> · ${government ? governmentName(government) : "–"}`;
      const rows = visible()
        .map((geo): readonly [string, number | null | undefined] => [geo, seriesOf(geo)[index]])
        .sort((a, b) => (b[1] ?? -Infinity) - (a[1] ?? -Infinity));
      for (const [geo, value] of rows)
        html += `<br>${dot(colorOf(geo))}${geo === "IT" ? `<b>${escapeHtml(geoLabel(geo))}</b>` : escapeHtml(geoLabel(geo))}: ${value == null ? t`n.d.` : format(value)}`;
      return html;
    };
    const render = (): void => {
      refreshPeriod();
      captureState();
      colors = assignCountryColors(geos, colors, theme.countryPalette, theme.countryColors);
      legend.innerHTML =
        geos
          .map(geo => {
            const on = !hidden.has(geo);
            return `<button type="button" data-toggle-geo="${geo}" aria-pressed="${on}" aria-label="${escapeHtml(on ? t`Nascondi ${geoLabel(geo)} dal grafico` : t`Mostra ${geoLabel(geo)} nel grafico`)}" style="--chip:${colorOf(geo)}"><i aria-hidden="true"></i>${escapeHtml(geoLabel(geo))}</button>`;
          })
          .join("") || `<p class="come-va-note">${t`Aggiungi un paese per vedere la serie storica.`}</p>`;
      const picked = geos.filter(geo => geo !== "IT" && !AGGREGATES.includes(geo)).length;
      pickerNote.textContent =
        picked >= COUNTRY_SLOTS ? t`Puoi confrontare fino a ${COUNTRY_SLOTS} paesi oltre all’Italia: per aggiungerne un altro togline uno.` : "";
      pickerNote.hidden = picked < COUNTRY_SLOTS;
      picker.querySelectorAll("[data-geo]").forEach(node => {
        const box = mustBe(node, HTMLInputElement, "[data-geo]");
        const geo = box.dataset["geo"];
        box.disabled = !box.checked && geo !== "IT" && !AGGREGATES.includes(must(geo, "[data-geo]")) && picked >= COUNTRY_SLOTS;
      });
      if (chart) {
        chart.clear();
        // Su schermo largo l'asse degli anni chiedeva sei tacche su trent'anni: hideOverlap
        // toglie comunque quelle che si sovrappongono, quindi chiederne di più non rischia.
        const wide = chartNode.clientWidth >= 700;
        const ax = axes({ topGap: bandTopGap(chart), splitNumber: wide ? 11 : null });
        // La riga orizzontale sul valore di riferimento (indice 2015 = 100): senza, il numero
        // che tutto il grafico usa come metro è una linea di griglia uguale alle altre.
        const marks = markLine(xmin, xmax);
        chart.setOption({
          animation: false,
          grid: { left: 8, right: 16, top: 32, bottom: 8, containLabel: true },
          tooltip: { ...tooltipBase(), formatter: tooltip },
          xAxis: { ...ax.xAxis, min: xmin, max: xmax },
          yAxis: { ...ax.yAxis, axisLabel: { ...ax.yAxis.axisLabel, formatter: axisFormat } },
          // La linea dell'Italia è nettamente più spessa delle altre e passa sopra (z più alto):
          // è il paese di cui parla la pagina, si deve trovare senza cercare la legenda. Spessori
          // uguali a quelli di /europa, 4 contro 1,75: a 390 px le altre restano sottili e
          // leggibili sotto l'azzurro invece di sparirci dentro. I marcatori (solo sulle serie
          // annuali) sono 6 contro 4, più piccoli dei 7 e 5 di /europa perché qui i punti sono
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
                        lineStyle: { color: theme.baseline },
                        label: { show: wide, position: "insideEndTop", distance: 4, formatter: baseline.label, color: C.eu, fontSize: 12, fontWeight: 700 }
                      }
                    ]
                  }
                : marks
            },
            ...visible().map((geo): EChartsSeries => ({
              id: geo,
              name: geoLabel(geo),
              type: "line",
              z: geo === "IT" ? 6 : 3,
              showSymbol: annual,
              symbol: "circle",
              symbolSize: geo === "IT" ? 6 : 4,
              connectNulls: false,
              emphasis: { disabled: true },
              data: periods.map((period, index) => [period.mid, seriesOf(geo)[index]]),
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
      const government = must(
          governments.find(item => item.id === highlight),
          "governo evidenziato"
        ),
        span = governmentSpan(governments, periods, government);
      // La tessera numerica prende il colore della propria linea: azzurro quella dell'Italia,
      // grigio quella della UE-27. Senza, il numero dell'Italia restava verde (il verde del sito,
      // che qui non è il colore dell'Italia) e non si legava più alla linea del grafico.
      // Il verde di .come-va-values b in styles.css resta per /lavoro, che non ha altri paesi.
      // shown dice se la linea di quel paese è davvero nel grafico: le tessere parlano di
      // Italia e UE-27 anche quando la pastiglia della legenda le ha spente, e senza avviso
      // restava a schermo un numero senza la linea corrispondente.
      const shown = (geo: string): boolean => geos.includes(geo) && !hidden.has(geo);
      const tiles = span ? valuesFor(government, span, shown) : { head: "", html: "" };
      valuesHead.textContent = tiles.head;
      values.innerHTML = tiles.html;
      if (lead && span) lead.textContent = leadFor(government, span);
      // Le righe del governo evidenziato sono marcate anche in tabella: è il governo che
      // comanda tendina, fascia lime e tessere, e cercarlo a mano fra decine di righe era
      // l'unico pezzo della scheda che non teneva la promessa "governo per governo".
      const rows = [...periods]
        .map((period, index) => ({ period, index }))
        .reverse()
        .map(({ period, index }) => {
          const rowGovernment = governmentFor(governments, period);
          const cells = geos
            .map(geo => {
              const value = seriesOf(geo)[index];
              return `<td class="${geo === "IT" ? "is-italy" : ""}">${value == null ? t`n.d.` : format(value)}</td>`;
            })
            .join("");
          return `<tr class="${rowGovernment?.id === highlight ? "is-highlight" : ""}"><th scope="row">${periodLabel(period)}</th><td>${escapeHtml(rowGovernment?.name ?? "–")}</td>${cells}</tr>`;
        })
        .join("");
      table.innerHTML = `<table class="europe-table"><caption>${tableCaption} ${t`Il governo di ogni periodo è un’attribuzione del portale.`}</caption><thead><tr><th scope="col">${annual ? t`Anno` : t`Trimestre`}</th><th scope="col">${t`Governo`}</th>${geos.map(geo => `<th scope="col" class="${geo === "IT" ? "is-italy" : ""}">${escapeHtml(geoLabel(geo))}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table>`;
    };
    const setGovernment = (id: string): void => {
      highlight = id;
      select.value = id;
      render();
    };
    select.addEventListener("change", () => {
      setGovernment(select.value);
    });
    if (chart) bindTap(chart, setGovernment);
    picker.addEventListener("change", event => {
      const box = mustBe(event.target, HTMLInputElement, "[data-geo]");
      const geo = box.dataset["geo"];
      if (!geo) return;
      hidden.delete(geo);
      geos = box.checked ? [...geos, geo] : geos.filter(item => item !== geo);
      render();
    });
    legend.addEventListener("click", event => {
      const button = mustBe(event.target, Element, "[data-legend]").closest("[data-toggle-geo]");
      if (!button) return;
      const geo = must(mustBe(button, HTMLElement, "[data-toggle-geo]").dataset["toggleGeo"], "[data-toggle-geo]");
      if (hidden.has(geo)) hidden.delete(geo);
      else hidden.add(geo);
      render();
      // La legenda viene riscritta: il fuoco torna sulla stessa pastiglia, non sulla prima.
      const chip = legend.querySelector(`[data-toggle-geo="${geo}"]`);
      if (chip) mustBe(chip, HTMLElement, "[data-toggle-geo]").focus({ preventScroll: true });
    });
    renderers.push(render);
    render();
    if (chart) keepFitted({ chart, render }, chartNode);
  };

  if (page === "crescita") {
    const G = snapshot.gdp,
      periods = G.quarters.map(quarterPeriod);
    const change = (geo: string, span: GovernmentSpan): GdpChange | null => {
      const values = must(G.series[geo], `serie del PIL del paese ${geo}`);
      const end = commonComparisonEnd(span, [must(G.series["IT"], "PIL Italia"), must(G.series["EU27_2020"], "PIL UE-27")]),
        base = values[span.base];
      return end !== null && base != null && base > 0 ? { value: (must(values[end], `PIL del paese ${geo}`) / base - 1) * 100, end } : null;
    };
    const grew = (value: number): string =>
      value > 0
        ? t`è cresciuto ${ofArticle(value)}${percent(Math.abs(value))}`
        : value < 0
          ? t`è calato ${ofArticle(value)}${percent(Math.abs(value))}`
          : t`è rimasto fermo`;
    const grewF = (value: number): string =>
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
      title: t`Cresciamo quanto gli altri?`,
      // Definizione, prezzi costanti e base dell'indice restano accanto alla serie.
      chartLabel: t`Il PIL (prodotto interno lordo: il valore di tutto ciò che un paese produce in un anno) è a prezzi costanti, cioè senza l’effetto dell’inflazione. Indice: 2015 = 100, sopra 100 l’economia è più grande che nel 2015.`,
      // Un decimale sempre: senza il minimo la stessa colonna alternava "102" e "102,2" e le
      // unità finivano incolonnate sotto i decimi.
      format: value => one.format(value),
      axisFormat: value => String(value),
      baseline: { value: 100, label: t`2015 = 100` },
      boundary: t`L’indice del PIL è quello pubblicato da Eurostat, a prezzi costanti e destagionalizzato, con il 2015 fissato a 100. La cronologia dei governi del portale parte da giugno 2001: i periodi precedenti restano senza fascia e, in tabella, senza governo.`,
      methodNote: t`Fonte: Eurostat, conti nazionali trimestrali. La base è l’ultimo trimestre concluso prima dell’insediamento; il confronto termina nell’ultimo trimestre del governo disponibile per Italia e UE-27.`,
      tableCaption: t`PIL a prezzi costanti, indice 2015 = 100.`,
      valuesFor: (government, span, shown) => {
        const items: readonly GeoGdpChange[] = ["IT", "EU27_2020"]
          .map(geo => ({ geo, item: change(geo, span) }))
          .filter((entry): entry is GeoGdpChange => entry.item !== null);
        if (items.length === 0) return { head: t`Dati insufficienti per confrontare Italia e UE-27 durante questo governo.`, html: "" };
        // Il periodo va sotto ogni tessera solo quando i due finiscono in trimestri diversi:
        // stamparlo due volte identico era la ripetizione segnalata, ometterlo quando differisce
        // farebbe passare per stesso periodo un confronto sbilanciato.
        const first = must(items[0], "prima tessera").item;
        const same = items.every(entry => entry.item.end === first.end);
        const range = (end: number): string =>
          t`dal ${periodLabel(must(periods[span.base], "punto zero"))} al ${periodLabel(must(periods[end], "ultimo periodo"))}`;
        const head = same
          ? t`Variazione del PIL durante il ${governmentName(government)}, ${range(first.end)}: la calcola il portale sull’indice di Eurostat.`
          : t`Variazione del PIL durante il ${governmentName(government)}: la calcola il portale sull’indice di Eurostat.`;
        return {
          head,
          html: items
            .map(({ geo, item }) => {
              const notes = [same ? "" : range(item.end), shown(geo) ? "" : t`linea spenta nel grafico`].filter(Boolean);
              return `<div><span>${escapeHtml(geoLabel(geo))}</span><b>${percentDelta(item.value)}</b><small>${notes.join(" · ")}</small></div>`;
            })
            .join("")
        };
      },
      leadFor: (government, span) => {
        const it = change("IT", span),
          eu = change("EU27_2020", span);
        if (!it) return t`Dati insufficienti per confrontare Italia e UE-27 durante questo governo.`;
        const range = t`dal ${periodLabel(must(periods[span.base], "punto zero"))} al ${periodLabel(must(periods[it.end], "ultimo periodo"))}`;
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
    const between = (geo: string, span: GovernmentSpan): TaxChange | null => {
      const values = must(T.series[geo], `serie della pressione fiscale del paese ${geo}`);
      const end = commonComparisonEnd(span, [must(T.series["IT"], "pressione fiscale Italia"), must(T.series["EU27_2020"], "pressione fiscale UE-27")]),
        base = values[span.base];
      return end !== null && base != null ? { from: base, to: must(values[end], `pressione fiscale del paese ${geo}`), end } : null;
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
      methodNote: t`Fonte: Eurostat, entrate fiscali e contributive delle amministrazioni pubbliche. La base è l’ultimo anno concluso prima dell’insediamento; il confronto termina nell’ultimo anno del governo disponibile per Italia e UE-27.`,
      tableCaption: t`Pressione fiscale, % del PIL.`,
      // Stesse date nelle due tessere; il numero grande è la differenza in punti.
      // Il dato italiano successivo al comune ultimo anno rimane nel grafico e in tabella.
      valuesFor: (government, span, shown) => {
        const items: readonly GeoTaxChange[] = ["IT", "EU27_2020"]
          .map(geo => ({ geo, item: between(geo, span) }))
          .filter((entry): entry is GeoTaxChange => entry.item !== null);
        if (items.length === 0) return { head: t`Dati insufficienti per confrontare Italia e UE-27 durante questo governo.`, html: "" };
        return {
          head: t`Pressione fiscale durante il ${governmentName(government)}: i livelli sono di Eurostat, l’attribuzione degli anni al governo e la differenza in punti le calcola il portale.`,
          html: items
            .map(({ geo, item }) => {
              const diff = item.to - item.from;
              const move = diff === 0 ? t`invariata` : t`${sign(diff)}${one.format(Math.abs(diff))} punti`;
              const notes = [
                t`da ${percent(item.from)} nel ${must(periods[span.base], "punto zero").year} a ${percent(item.to)} nel ${must(periods[item.end], "ultimo anno").year}`,
                shown(geo) ? "" : t`linea spenta nel grafico`
              ].filter(Boolean);
              return `<div><span>${escapeHtml(geoLabel(geo))}</span><b>${move}</b><small>${notes.join(" · ")}</small></div>`;
            })
            .join("")
        };
      },
      leadFor: (government, span) => {
        const it = between("IT", span),
          eu = between("EU27_2020", span);
        if (!it) return t`Dati insufficienti per confrontare Italia e UE-27 durante questo governo.`;
        const diff = it.to - it.from;
        const move = diff > 0 ? t`${one.format(Math.abs(diff))} punti in più` : diff < 0 ? t`${one.format(Math.abs(diff))} punti in meno` : t`invariata`;
        return `${t`Con il ${governmentName(government)} la pressione fiscale è passata da ${percent(it.from)} nel ${must(periods[span.base], "punto zero").year} a ${percent(it.to)} nel ${must(periods[it.end], "ultimo anno").year}: ${move}.`}${eu ? ` ${t`Nella UE-27 è passata da ${percent(eu.from)} nel ${must(periods[span.base], "punto zero").year} a ${percent(eu.to)} nel ${must(periods[eu.end], "ultimo anno").year}.`}` : ""}`;
      }
    });
  }

  host.removeAttribute("aria-busy");
  // La lettura segue risposta, grafico, controlli e fonti anche senza CSS.
  // Sul desktop il grafico affianca le altre tre sezioni e usa la larghezza disponibile.
  const card = mustBe(host.querySelector(".come-va-card"), HTMLElement, ".come-va-card");
  const summary = document.createElement("div");
  summary.className = "come-va-summary";
  const plot = document.createElement("div");
  plot.className = "come-va-plot";
  const controls = document.createElement("div");
  controls.className = "come-va-controls";
  const foot = document.createElement("div");
  foot.className = "come-va-foot";
  for (const child of [...card.children]) {
    if (child.matches("[data-chart], [data-period-readout], [data-period-controls], .europe-history-legend, .come-va-legend, .analysis-play-hint"))
      plot.append(child);
    else if (child.matches(".come-va-tools, .europe-country-picker")) controls.append(child);
    else if (child.matches(".europe-history-details, .analysis-boundary, .europe-method, .come-va-comparison-note, .come-va-note")) foot.append(child);
    else summary.append(child);
  }
  const timeline = document.createElement("details");
  timeline.className = "come-va-government-list";
  timeline.innerHTML = `<summary>${t`Governi nel periodo`}</summary><ul>${governments
    .filter(government => controls.querySelector(`[data-government] option[value="${CSS.escape(government.id)}"]`))
    .map(
      government =>
        `<li><strong>${escapeHtml(government.name)}</strong> ${escapeHtml(government.start)} – ${government.end ? escapeHtml(government.end) : t`oggi`}</li>`
    )
    .join("")}</ul>`;
  plot.append(timeline);
  card.append(summary, plot, controls, foot);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const resize = (): void => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      charts.forEach(item => {
        item.chart.resize();
        item.render();
      });
    }, 120);
  };
  window.addEventListener("resize", resize);
  const capture = (): void => {
    captureState();
  };
  document.addEventListener("capturepagestate", capture);
  return {
    render: () => {
      theme = must(themeModule, "theme.js: i colori del sito").siteTheme();
      C = chartColors(theme);
      colorResets.forEach(reset => {
        reset();
      });
      renderers.forEach(render => {
        render();
      });
    },
    dispose: () => {
      disposed = true;
      clearTimeout(timer);
      window.removeEventListener("resize", resize);
      document.removeEventListener("capturepagestate", capture);
      observers.forEach(observer => {
        observer.disconnect();
      });
      charts.forEach(item => {
        item.chart.dispose();
      });
    }
  };
}
