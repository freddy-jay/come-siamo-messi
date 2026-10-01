// Pagine "Come va l'Italia?": lavoro, crescita e pressione fiscale, con i governi in carica
// come fasce sullo sfondo del grafico. Montato da app.js su [data-come-va="lavoro|crescita|fisco"].
// Dati: /data/come-va.json (Eurostat, fonte esterna a BDAP); la cronologia dei governi è la
// stessa di analyses.json. Regola della pagina: i livelli sono della fonte; l'attribuzione di un
// periodo a un governo e ogni variazione "durante il governo X" sono calcoli dichiarati del portale.

import { AGGREGATES } from "./europe-model.ts";
import {
  comeVaWords,
  date,
  DAY,
  gdpChange,
  governmentAt,
  governmentFor,
  governmentSpan,
  growthLead,
  labourLead,
  lastObservedIndex,
  quarterPeriod,
  taxChange,
  taxLead,
  yearPeriod,
  type GovernmentSpan,
  type Lead,
  type Period,
  type TaxChange
} from "./come-va-model.ts";
import {
  axisLine,
  axisTicks,
  bandLabel,
  canvasFont,
  canvasTickFont,
  chartGrid,
  chartLine,
  chartName,
  chartTooltip,
  denseSeries,
  graphicHalo,
  gridLines,
  pointSize,
  selectedPoint,
  structureLine,
  zeroLineItem
} from "./chart-theme.ts";
import type { ChartFont } from "./chart-theme.ts";
import { must, mustBe } from "./errors.ts";
import { glossaryLink } from "./glossary.ts";
import type { ComeVaSnapshot, Government, Translate } from "./types.ts";
import type { Theme } from "./theme.ts";
import { echartsLibrary } from "./echarts.ts";
import { fillScrollTable, initChart, keepChartFitted } from "./chart-frame.ts";
import { escapeHtml } from "./text.ts";
import type {
  EChartsAxis,
  EChartsGraphicText,
  EChartsGrid,
  EChartsInstance,
  EChartsMarkArea,
  EChartsMarkLine,
  EChartsMarkLineItem,
  EChartsMarkPoint,
  EChartsSeries,
  EChartsTitle
} from "./echarts.ts";
// theme.ts legge il blocco :root del documento: senza DOM non si carica, e questo file viene
// importato anche da Node (test/come-va.test.ts ne prende le funzioni pure sui governi). Si tiene
// il modulo intero, non la sola tavolozza, perché i colori vanno riletti a ogni disegno: il sito
// ha due temi e una fotografia presa all'import resterebbe ferma al tema di allora.
const themeModule = typeof document === "undefined" ? null : await import("./theme.ts");
// sharePage per «Condividi»: nav.ts tocca il documento, quindi si carica come theme.ts.
const navModule = typeof document === "undefined" ? null : await import("./app/nav.ts");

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
// nome ci sta disteso, quindi non è in sola lettura. Carattere, misura e peso vengono da
// chart-theme.ts.
interface BandLabel extends ChartFont {
  show: boolean;
}

// L'inizio di una fascia porta il nome del governo, che relabel() rilegge per misurarlo, e se è il
// governo scelto: nel tipo condiviso il nome è facoltativo, qui c'è sempre. chosen è un dato della
// pagina, che ECharts ignora; prima la scelta si deduceva dal peso del carattere (800).
interface BandStart {
  readonly name: string;
  readonly chosen: boolean;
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

// Le due tinte dei nomi dei governi, prese dal tema di theme.ts. Assi, griglia, tooltip e cursore
// le decide chart-theme.ts per tutti i grafici del sito.
interface ChartColors {
  // I nomi dei governi non scelti e il nome della linea di riferimento: il grigio degli aggregati.
  readonly eu: string;
  // Il nome del governo scritto sopra la sua fascia quando e' quello scelto. Era il blu scuro dei
  // pannelli (--surface-dark), che sul tema chiaro stava bene sopra la fascia azzurrina e sul tema
  // scuro spariva dentro il pannello, che e' esattamente quel colore. E' l'inchiostro della
  // pagina: scuro sul chiaro, chiaro sullo scuro, con l'alone --band-halo dietro in tutti e due.
  readonly bandName: string;
}

// Le opzioni con cui app.ts monta la pagina: la funzione di traduzione e la lingua dei
// formattatori di numeri e date.
export interface MountComeVaOptions {
  readonly t: Translate;
  readonly locale: string;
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

// Lo stesso grafico con il suo riquadro: il riquadro dice se il grafico è ancora nella pagina.
interface FittedChart extends MountedChart {
  readonly node: HTMLElement;
}

// Una cifra della scheda: etichetta, cifra, riga di calcolo. Una risposta in testa, il resto contorno.
interface CardFigure {
  readonly label: string;
  readonly figure: string;
  readonly caption: string;
}

interface CardFigures {
  readonly answer: CardFigure | null;
  readonly readout: readonly CardFigure[];
}

// Il nome scritto alla fine di una linea (D22: etichette dirette, nessuna legenda a soli colori).
interface EndLabel {
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly strong: boolean;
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
  readonly chartLabel: string;
  readonly format: (value: number) => string;
  readonly axisFormat: (value: number) => string;
  readonly boundary: string;
  readonly methodNote: string;
  readonly sourceName: string;
  readonly datasets: readonly string[];
  readonly tableCaption: string;
  readonly figuresFor: (government: Government, span: GovernmentSpan, shown: (geo: string) => boolean) => CardFigures;
  readonly leadFor: (governmentId: string) => Lead | null;
  readonly baseline?: Baseline | null | undefined;
}

// Un paese con il suo calcolo, dopo aver scartato quelli senza dati nel periodo.
interface GeoTaxChange {
  readonly geo: string;
  readonly item: TaxChange;
}

// ---------------------------------------------------------------------------

// Le due tinte, prese dal tema. Si costruiscono dentro mountComeVa e non qui, perché themeModule è
// nullo in Node, dove il file viene importato solo per le funzioni pure. Il cursore verticale del
// tooltip è il grigio --pointer di chart-theme.ts: su /lavoro era il rosso dei disoccupati, e un
// cursore del colore di una serie si scambia per la serie stessa.
const chartColors = (theme: Theme): ChartColors => ({
  eu: theme.aggregateGrey,
  bandName: theme.ink
});
// La larghezza vera del nome di un governo: serve per sapere se ci sta disteso nella fascia
// o, ruotato di novanta gradi, nell'altezza del pannello. Stimarla sul numero di lettere
// sbagliava di dieci pixel e lasciava senza nome proprio le fasce più larghe. font è quello con
// cui il nome si disegna (canvasFont di chart-theme.ts), così si misura quello che si vedrà.
const measureContext = typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
const nameWidth = (name: string, font: string): number => {
  if (!measureContext) return name.length * 6.4;
  measureContext.font = font;
  return measureContext.measureText(name).width;
};

const nearest = (periods: readonly Period[], time: number): number =>
  periods.reduce((best, period, index) => (Math.abs(period.mid - time) < Math.abs(must(periods[best], "periodo più vicino").mid - time) ? index : best), 0);

export function mountComeVa(root: Element, snapshot: ComeVaSnapshot, { t, locale }: MountComeVaOptions): void {
  const theme = must(themeModule, "theme.js: i colori del sito").siteTheme();
  const host = mustBe(root, HTMLElement, "[data-come-va]");
  // Al cambio di tema questa funzione viene richiamata da capo e riscrive host.innerHTML:
  // i grafici di prima restano vivi nel registro di ECharts, che li tiene per nodo finché
  // non li si butta. Stessa spazzata che fa playground.ts quando rifà il palco.
  host.querySelectorAll("[data-chart]").forEach(node => {
    if (node instanceof HTMLElement) echartsLibrary()?.getInstanceByDom(node)?.dispose();
  });
  const C = chartColors(theme);
  // Finite le tinte, il selettore blocca l'aggiunta di un altro paese.
  const COUNTRY_SLOTS = theme.countryPalette.length;
  const page = host.dataset["comeVa"];
  const governments = snapshot.governments;
  const current = must(governments.at(-1), "ultimo governo della cronologia");
  // Le scelte del lettore stanno nell'indirizzo (D30: ?governo=, ?vista=, ?paesi=): sopravvivono al
  // rimontaggio del cambio di tema (SITO-13) e a un link condiviso. Il valore di partenza ne esce.
  const params = new URLSearchParams(window.location.search);
  const chosenGovernment = governments.find(item => item.id === params.get("governo"))?.id ?? current.id;
  const writeChoice = (name: string, value: string | null): void => {
    const url = new URL(window.location.href);
    if (value === null) url.searchParams.delete(name);
    else url.searchParams.set(name, value);
    window.history.replaceState(window.history.state, "", url);
  };
  const writeGovernment = (id: string): void => {
    writeChoice("governo", id === current.id ? null : id);
  };
  const { one, whole, tick, sign, people, peopleDelta, axisPeople, percent, percentDelta, periodLabel, governmentName, fromPercent, toPercent } = comeVaWords(
    t,
    locale
  );
  // La frase d'apertura è già nell'HTML (build-leads, D33): si riscrive solo se cambia governo.
  const leadAnswer = document.querySelector("[data-come-va-lead] [data-lead]:not([data-lead$='-more'])");
  const leadMore = document.querySelector("[data-come-va-lead] [data-lead$='-more']");
  const writeLead = (lead: Lead | null): void => {
    if (!lead) return;
    if (leadAnswer && leadAnswer.textContent !== lead.answer) leadAnswer.textContent = lead.answer;
    if (leadMore && leadMore.textContent !== lead.more) leadMore.textContent = lead.more;
  };
  const regionNames = new Intl.DisplayNames([locale], { type: "region" });
  const geoLabel = (geo: string): string =>
    geo === "EU27_2020" ? t`UE-27` : geo === "EA21" ? t`Area euro` : must(regionNames.of(geo === "EL" ? "GR" : geo), `nome del paese ${geo}`);
  const datasetUrl = (id: string): string =>
    must(
      snapshot.source.datasets.find(item => item.id === id),
      `dataset ${id} nello snapshot`
    ).apiUrl;
  const datasetLink = (id: string): string => {
    const dataset = must(
      snapshot.source.datasets.find(item => item.id === id),
      `dataset ${id} nello snapshot`
    );
    return `<a href="${escapeHtml(dataset.apiUrl)}" target="_blank" rel="noreferrer">${escapeHtml(dataset.code)}</a>: ${t`aggiornato il ${new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(new Date(dataset.updated))}`}`;
  };
  // data-more accende la sfumatura sul bordo destro della tabella finché c'è altro da vedere.
  const tableEdge = (scroller: HTMLElement): void => {
    scroller.toggleAttribute("data-more", scroller.scrollLeft + scroller.clientWidth < scroller.scrollWidth - 1);
  };
  const bindTableEdge = (scroller: HTMLElement): void => {
    const update = (): void => {
      tableEdge(scroller);
    };
    scroller.addEventListener("scroll", update, { passive: true });
    // Chiusa, la tabella non ha larghezza: si misura quando si apre.
    scroller.closest("details")?.addEventListener("toggle", update);
    window.addEventListener("resize", update);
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
            chosen: selected,
            xAxis: start,
            itemStyle: { color: fill },
            // Il governo scelto in 700, gli altri in 600: prima erano 800 e 700, e l'800 Titillium
            // non ce l'ha, quindi il browser lo simulava.
            label: { show: false, ...chartName(theme, selected, selected ? C.bandName : C.eu) }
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
    lineStyle: structureLine(theme.bandBoundary),
    data: boundaryLines(xmin, xmax)
  });
  const markArea = (xmin: number, xmax: number, highlight: string): EChartsMarkArea => ({
    silent: true,
    label: {
      show: false,
      position: "insideTop",
      distance: 6,
      overflow: "none",
      ...bandLabel(theme, false, C.eu, theme.bandHalo)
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
  // Sotto --chart-band-names di larghezza le fasce dei governi restano senza nome: sul telefono
  // il nome coprirebbe le serie. Il valore serve a due decisioni che devono restare la stessa —
  // se scrivere i nomi (relabel) e se riservargli lo spazio in cima (topGap di axes) —
  // quindi si legge in un posto solo e non come numero ripetuto ai quattro punti d'uso.
  const bandLabelsFit = (chart: EChartsInstance): boolean => chart.getWidth() >= theme.chart.bandNames;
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
      const run = nameWidth(a.name, canvasFont(theme, a.chosen));
      const wide = right - left >= run + 14;
      a.label.show = showLabels && wide;
      if (showLabels && !wide && right - left >= 15) {
        const plot = plotBand(chart, xAxisIndex, (left + right) / 2);
        // Il nome parte dall'alto della griglia, dove le linee passano di rado: al centro
        // finirebbe sotto le serie anche con l'alone.
        if (plot && plot.bottom - plot.top >= run + 14) {
          names.push({ name: a.name, x: (left + right) / 2, y: plot.top + run / 2 + 8, selected: a.chosen });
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
                font: canvasFont(theme, item.selected),
                ...graphicHalo(theme.bandHalo)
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
      axisLine: axisLine(theme),
      axisTick: { show: false },
      axisLabel: {
        ...axisTicks(theme),
        formatter: (value: number): string => String(new Date(value).getUTCFullYear()),
        hideOverlap: true
      },
      splitLine: { show: false }
    },
    yAxis: {
      type: "value",
      scale: true,
      boundaryGap: ["4%", topGap],
      axisLabel: axisTicks(theme),
      splitLine: gridLines(theme)
    }
  });
  const tooltipBase = chartTooltip(theme, "axis");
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
  const charts: FittedChart[] = [];
  // Il gestore del ridimensionamento della finestra (in fondo) non basta: chi apre la pagina e non
  // ruota il telefono non lo fa scattare mai, e su /lavoro a 390px restavano 285px di grafico dentro
  // a un riquadro di 326. keepChartFitted rimisura il grafico quando il riquadro cambia; render()
  // rifà i nomi dei governi stretti, elementi `graphic` piazzati in pixel da relabel() che una
  // resize() non ricalcola ("Letta" restava sopra a "Monti").
  const keepFitted = (item: MountedChart, node: HTMLElement): void => {
    // Il riquadro resta accanto al grafico: il gestore della finestra, in fondo, salta i grafici di
    // un montaggio di prima, usciti dalla pagina al cambio di tema.
    charts.push({ ...item, node });
    keepChartFitted(item.chart, node, item.render);
  };

  const shared = {
    // Niente freccia bidirezionale: nel resto del sito annuncia il trascinamento per confrontare
    // due anni, qui il gesto è un tocco secco su una fascia e la freccia prometteva altro.
    hint: `<p class="analysis-play-hint">${t`Puoi anche toccare una fascia del grafico per evidenziare quel governo.`}</p>`,
    select: (key: string): string => `<label class="field-box"><span>${t`Evidenzia un governo`}</span><select data-government="${key}"></select></label>`,
    // D32: una regione con un nome, raggiungibile da tastiera.
    table: `<div class="europe-table-scroll" data-table role="region" tabindex="0" aria-label="${t`Tabella dei valori, scorre se non entra`}"></div>`,
    // Il piede (D36): confine visibile, «Metodo e limiti», fonte, «Condividi».
    foot: (id: readonly string[], boundary: string, note: string, sourceName: string): string => `<footer class="playground-foot">
      <p class="card-boundary">${boundary}</p>
      <details class="supporting-details card-method"><summary>${t`Metodo e limiti`}</summary>
        <p>${note}</p>
        <p>${t`Ogni periodo è assegnato al governo rimasto in carica per più giorni al suo interno; il punto zero di un governo è l’ultimo periodo concluso prima dell’insediamento. Il primo dato può essere ereditato; shock esterni, come la pandemia del 2020, e la composizione del Parlamento non sono attribuiti automaticamente al governo.`}</p>
        <p>${t`Dati acquisiti il ${new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(new Date(snapshot.source.retrievedAt))}.`} ${id.map(datasetLink).join(" · ")} · ${t`Governi:`} <a href="${escapeHtml(must(snapshot.source.governments[0], "fonte della cronologia dei governi"))}" target="_blank" rel="noreferrer">${t`cronologia ufficiale`} ↗</a></p>
      </details>
      <p>${t`Fonte: ${sourceName}`} · <a href="${escapeHtml(datasetUrl(must(id[0], "primo dataset della scheda")))}" target="_blank" rel="noreferrer">${t`apri la serie`} ↗</a></p>
      <button type="button" class="playground-share" data-share>${t`Condividi`}</button>
    </footer>`
  };
  const figureHtml = (item: CardFigure): string =>
    `<div><span>${escapeHtml(item.label)}</span><b>${escapeHtml(item.figure)}</b><small>${escapeHtml(item.caption)}</small></div>`;
  const bindShare = (): void => {
    const button = host.querySelector("[data-share]");
    if (!(button instanceof HTMLButtonElement)) return;
    button.addEventListener("click", () => {
      must(navModule, "nav.js: la condivisione del sito").sharePage(window.location.href, button);
    });
  };
  // I nomi alla fine delle linee (D22), scostati di una riga se due linee finiscono vicine.
  const endLabelGraphics = (labels: readonly EndLabel[], top: number, bottom: number): EChartsGraphicText[] => {
    const gap = theme.chart.fontSize + 3;
    const sorted = [...labels].sort((a, b) => a.y - b.y);
    const ys = sorted.map(item => item.y);
    ys.forEach((y, i) => {
      ys[i] = Math.max(y, i === 0 ? top : must(ys[i - 1], "nome precedente") + gap);
    });
    const overflow = (ys.at(-1) ?? bottom) - bottom;
    if (overflow > 0) {
      for (let i = ys.length - 1; i >= 0; i -= 1) {
        const limit = i === ys.length - 1 ? bottom : must(ys[i + 1], "nome seguente") - gap;
        ys[i] = Math.max(Math.min(must(ys[i], "nome"), limit), top);
      }
    }
    return sorted.map((item, i): EChartsGraphicText => ({
      type: "text",
      id: `end-${item.text}`,
      z: 10,
      silent: true,
      x: item.x,
      y: must(ys[i], "posizione del nome"),
      style: { text: item.text, fill: theme.ink, align: "left", verticalAlign: "middle", font: canvasFont(theme, item.strong), ...graphicHalo(theme.card) }
    }));
  };
  // Il punto scelto (D31): un segno, non un simbolo che ECharts sfoltisce sui grafici stretti.
  const pickedPoint = (x: number, y: number | null | undefined): EChartsMarkPoint | undefined =>
    y == null ? undefined : { data: [{ coord: [x, y], symbol: "circle", symbolSize: pointSize(theme, "selected"), itemStyle: selectedPoint(theme) }] };

  // ============================================================================================
  // Lavoro: occupati, disoccupati, inattivi
  // ============================================================================================
  if (page === "lavoro") {
    const L = snapshot.labour,
      periods = L.quarters.map(quarterPeriod);
    const xmin = must(periods[0], "primo trimestre").start,
      xmax = must(periods.at(-1), "ultimo trimestre").end + 45 * DAY;
    // Qui non ci sono altri paesi: occupati, disoccupati e inattivi sono tre misure dello stesso
    // paese, quindi prendono i colori delle misure (--employed, --unemployed, --inactive: il
    // primario, il rosso del negativo e l'accento verde acqua). L'azzurro dell'Italia serve solo
    // dove l'Italia va distinta da altri paesi, cioè su /crescita e /pressione-fiscale: il blu degli
    // occupati coincide con quell'azzurro, ma qui è il colore di una misura, non di un paese.
    const MEASURES: readonly LabourMeasure[] = [
      ["employed", t`Occupati`, theme.employed],
      ["unemployed", t`Disoccupati`, theme.unemployed],
      ["inactive", t`Inattivi`, theme.inactive]
    ];
    let view: LabourView = params.get("vista") === "delta" ? "delta" : "levels",
      highlight = chosenGovernment;
    // La scheda condivisa (D26): risposta in testa (gli occupati), grafico e comandi, le altre due
    // misure come contorno, il piede. I pannelli portano il proprio nome: nessuna legenda a colori.
    host.innerHTML = `<article class="analysis-playground playground-split come-va-card" aria-labelledby="come-va-title">
      <header class="playground-head"><div>
        <h2 id="come-va-title">${t`Quante persone lavorano, cercano lavoro o non lo cercano?`}</h2>
        <div class="playground-answer" data-answer role="status" aria-live="polite"></div>
      </div></header>
      <div class="playground-stage come-va-stage">
        <div class="analysis-echart come-va-chart tall" data-chart role="img" aria-label="${t`Occupati, disoccupati e inattivi in Italia, trimestre per trimestre, con i governi in carica`}"></div>
        ${shared.hint}
        <div class="come-va-tools">
          <div class="view-switch" role="group" aria-label="${t`Come leggere le serie`}">
            <button type="button" class="${view === "levels" ? "active" : ""}" data-view="levels" aria-pressed="${view === "levels"}">${t`Quante persone`}</button>
            <button type="button" class="${view === "delta" ? "active" : ""}" data-view="delta" aria-pressed="${view === "delta"}">${t`Dall’inizio di ogni governo`}</button>
          </div>
          ${shared.select("lavoro")}
        </div>
        <p class="come-va-note" data-note aria-live="polite"></p>
        <details class="europe-history-details"><summary>${t`Apri tutti i valori (${periods.length} trimestri, dal ${must(periods[0], "primo trimestre").year})`}</summary><p class="scroll-table-caption" aria-hidden="true" data-table-caption></p>${shared.table}</details>
      </div>
      <div class="playground-readout" data-values></div>
      ${shared.foot(
        ["employed", "unemployed", "inactive"],
        // Il limite visibile è una frase sola, il più importante (si legge d'un fiato, ~140
        // caratteri); il resto sta in «Metodo e limiti».
        t`Sono le serie trimestrali di Eurostat, non i dati mensili ISTAT dei giornali: i totali possono differire di qualche decina di migliaia.`,
        `${t`${glossaryLink("occupati", t`Occupati`, locale)} (15–64 anni) e disoccupati (15–74 anni) sono destagionalizzati: Eurostat toglie l’effetto delle stagioni. Gli inattivi (15–64 anni) no, perché la serie destagionalizzata non è pubblicata.`} ${t`Le variazioni “durante il governo” sono calcolate dal portale come differenza tra l’ultimo trimestre attribuito al governo e l’ultimo trimestre concluso prima del suo insediamento.`}`,
        t`Eurostat, indagine sulle forze di lavoro`
      )}
    </article>`;
    bindShare();
    const chartNode = mustBe(host.querySelector("[data-chart]"), HTMLElement, "[data-chart]"),
      select = mustBe(host.querySelector("[data-government]"), HTMLSelectElement, "[data-government]"),
      values = mustBe(host.querySelector("[data-values]"), HTMLElement, "[data-values]"),
      answer = mustBe(host.querySelector("[data-answer]"), HTMLElement, "[data-answer]"),
      note = mustBe(host.querySelector("[data-note]"), HTMLElement, "[data-note]"),
      captionNode = mustBe(host.querySelector("[data-table-caption]"), HTMLElement, "[data-table-caption]"),
      table = mustBe(host.querySelector("[data-table]"), HTMLElement, "[data-table]");
    bindTableEdge(table);
    select.innerHTML = governmentOptions(periods);
    select.value = highlight;
    const chart = initChart(chartNode);
    const tooltip = (params: readonly AxisTooltipParam[]): string => {
      const index = nearest(periods, must(params[0], "punto del tooltip").axisValue),
        period = must(periods[index], "trimestre del tooltip"),
        government = governmentFor(governments, period);
      let html = `<b>${periodLabel(period)}</b> · ${government ? governmentName(government) : "–"}`;
      if (view === "levels")
        for (const [key, name, color] of MEASURES) html += `<br>${dot(color)}${name}: ${people(must(L[key][index], `${key} al trimestre ${index}`))}`;
      else {
        const span = government && governmentSpan(governments, periods, government);
        if (span) {
          html += `<br><span style="opacity:.75">${t`dal ${periodLabel(must(periods[span.base], "punto zero del governo"))}`}${span.truncated ? ` (${t`primo dato disponibile`})` : ""}</span>`;
          for (const [key, name, color] of MEASURES)
            html += `<br>${dot(color)}${name}: ${peopleDelta(must(L[key][index], `${key} al trimestre ${index}`) - must(L[key][span.base], `${key} al punto zero`))}`;
        }
      }
      return html;
    };
    const render = (): void => {
      const government = must(
          governments.find(item => item.id === highlight),
          "governo evidenziato"
        ),
        span = governmentSpan(governments, periods, government);
      // La nota sotto il grafico, la sua altezza e il suo nome sono testo e misure: si scrivono anche
      // quando la libreria dei grafici non è ancora arrivata (app.ts monta la pagina con i soli dati
      // e la rimonta quando ECharts è pronto), così il riquadro ha già la sua altezza e il disegno
      // non sposta niente.
      note.textContent =
        view === "levels"
          ? t`Tre scale diverse: ogni pannello si adatta ai propri numeri, così si vede il movimento e non il totale. Per lo stesso motivo le pendenze non si confrontano da un pannello all’altro.`
          : t`Ogni governo riparte da zero: la linea dice quante persone in più o in meno rispetto all’ultimo trimestre prima dell’insediamento. Per disoccupati e inattivi una linea che scende vuol dire meno persone in quella condizione.`;
      // La classe "tall" è l'altezza dei tre pannelli impilati: nella vista a pannello unico
      // schiacciava diciassette anni in un riquadro più alto che largo. ECharts non si accorge
      // del cambio di altezza da solo, va rimisurato prima di ridisegnare.
      const wasTall = chartNode.classList.contains("tall");
      chartNode.classList.toggle("tall", view === "levels");
      if (wasTall !== (view === "levels")) chart?.resize();
      chartNode.setAttribute(
        "aria-label",
        view === "levels"
          ? t`Occupati, disoccupati e inattivi in Italia, trimestre per trimestre, con i governi in carica`
          : t`Occupati, disoccupati e inattivi: persone in più o in meno rispetto all’ultimo trimestre prima dell’insediamento, governo per governo`
      );
      if (chart) {
        chart.clear();
        if (view === "levels") {
          // Solo il primo pannello porta i nomi dei governi: agli altri due basta un margine
          // normale sopra la serie. Il margine sinistro è fisso e uguale per i tre riquadri,
          // perché containLabel lo adattava alla larghezza dell'etichetta ("4 mln" è più corta
          // di "25 mln") e disallineava di cinque pixel le fasce di uno stesso anno. Fisso, ma misurato
          // sulla tacca più larga che l'asse può scrivere: a 48px «24 million» in inglese perdeva la
          // prima cifra sul bordo (SITO-08). La tacca più alta sta al massimo un milione sopra il dato.
          const widestTick = Math.max(
            ...MEASURES.map(([key]) => {
              const top = Math.max(...L[key]);
              return nameWidth(axisPeople((Math.ceil(top / 1000) + 1) * 1000), canvasTickFont(theme));
            })
          );
          const tickRoom = Math.ceil(widestTick) + 14;
          const ax = (i: number): { xAxis: EChartsAxis; yAxis: EChartsAxis } => axes({ topGap: i === 0 ? bandTopGap(chart) : "10%" });
          chart.setOption({
            animation: false,
            // Ogni riquadro alto il 21%: col 19% sotto il terzo restavano 70px vuoti a 390px.
            grid: MEASURES.map((_, i): EChartsGrid => ({ left: tickRoom, right: 8, top: `${6 + i * 32}%`, height: "21%", containLabel: false })),
            title: MEASURES.map(([, name], i): EChartsTitle => ({
              text: i === 2 ? t`Inattivi (non destagionalizzati)` : name,
              left: 12,
              top: `${i * 32}%`,
              textStyle: chartName(theme, true)
            })),
            tooltip: { ...tooltipBase, formatter: tooltip },
            axisPointer: { link: [{ xAxisIndex: "all" }] },
            xAxis: MEASURES.map((_, i): EChartsAxis => ({ ...ax(i).xAxis, gridIndex: i, min: xmin, max: xmax })),
            yAxis: MEASURES.map((_, i): EChartsAxis => ({
              ...ax(i).yAxis,
              gridIndex: i,
              splitNumber: 3,
              axisLabel: { ...ax(i).yAxis.axisLabel, formatter: axisPeople }
            })),
            series: MEASURES.map(([key, name, color], i): EChartsSeries => ({
              id: `level-${key}`,
              name,
              type: "line",
              xAxisIndex: i,
              yAxisIndex: i,
              showSymbol: false,
              data: periods.map((period, index) => [period.mid, L[key][index]]),
              lineStyle: chartLine(theme, color),
              itemStyle: { color },
              markArea: markArea(xmin, xmax, highlight),
              markLine: markLine(xmin, xmax),
              // L'ultimo trimestre del governo evidenziato: il punto a cui arriva la risposta.
              markPoint: span ? pickedPoint(must(periods[span.end], "ultimo trimestre del governo").mid, L[key][span.end]) : undefined
            }))
          });
          MEASURES.forEach(([key], i) => {
            relabel(chart, `level-${key}`, i, xmin, xmax, highlight, i === 0);
          });
        } else {
          const ax = axes({ topGap: bandTopGap(chart) });
          const series: EChartsSeries[] = [];
          const deltaAt = (key: LabourKey, base: number, index: number): number =>
            must(L[key][index], `${key} al trimestre ${index}`) - must(L[key][base], `${key} al punto zero`);
          for (const item of governments) {
            const itemSpan = governmentSpan(governments, periods, item);
            if (!itemSpan) continue;
            const chosen = item.id === highlight;
            for (const [key, name, color] of MEASURES)
              series.push({
                id: `delta-${key}-${item.id}`,
                name,
                type: "line",
                showSymbol: false,
                emphasis: { disabled: true },
                data: periods.slice(itemSpan.base, itemSpan.end + 1).map((period, j) => [period.mid, deltaAt(key, itemSpan.base, itemSpan.base + j)]),
                // Il governo scelto ha lo spessore di una serie, gli altri quello dei comprimari.
                lineStyle: chartLine(theme, color, chosen ? "series" : "peer"),
                itemStyle: { color },
                markPoint: chosen
                  ? pickedPoint(must(periods[itemSpan.end], "ultimo trimestre del governo").mid, deltaAt(key, itemSpan.base, itemSpan.end))
                  : undefined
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
              markLine: { ...markLine(xmin, xmax), data: [...boundaryLines(xmin, xmax), zeroLineItem(theme, "y")] }
            },
            ...series.slice(1)
          ];
          // A destra il posto per i nomi delle tre misure, scritti alla fine delle linee del governo
          // evidenziato: il colore da solo non bastava a dire quale linea è quale.
          const labelRoom = Math.ceil(Math.max(...MEASURES.map(([, name]) => nameWidth(name, canvasFont(theme, true))))) + 14;
          chart.setOption({
            animation: false,
            // In alto 32px invece di 24: lì stanno i nomi dei governi.
            grid: chartGrid(theme, { top: 32, right: labelRoom }),
            tooltip: { ...tooltipBase, formatter: tooltip },
            xAxis: { ...ax.xAxis, min: xmin, max: xmax },
            yAxis: {
              ...ax.yAxis,
              scale: false,
              axisLabel: { ...ax.yAxis.axisLabel, formatter: (value: number): string => (value === 0 ? "0" : `${sign(value)}${axisPeople(Math.abs(value))}`) }
            },
            series: withBands
          });
          relabel(chart, carrierId, 0, xmin, xmax, highlight, true);
          if (span) {
            const x = chart.convertToPixel({ xAxisIndex: 0 }, must(periods[span.end], "ultimo trimestre del governo").mid) + 8;
            const plot = plotBand(chart, 0, x - 10);
            if (plot)
              chart.setOption({
                graphic: endLabelGraphics(
                  MEASURES.map(([key, name]) => ({
                    text: name,
                    x,
                    y: chart.convertToPixel({ yAxisIndex: 0 }, deltaAt(key, span.base, span.end)),
                    strong: key === "employed"
                  })),
                  plot.top,
                  plot.bottom
                )
              });
          }
          // Il colore qui è identità (blu occupati, rosso disoccupati, verde acqua inattivi), non
          // giudizio: sull'asse con lo zero al centro la direzione dice già "più" o "meno",
          // e per disoccupati e inattivi scendere vuol dire meno persone in quella condizione.
        }
      }
      const when = span ? t`dal ${periodLabel(must(periods[span.base], "punto zero"))} al ${periodLabel(must(periods[span.end], "ultimo periodo"))}` : "";
      // Accanto al numero la variazione in percentuale: +987 mila e −804 mila valgono +4,4% e
      // −39,1% di basi molto diverse (sempre positive, quindi la percentuale è lecita).
      const figureOf = ([key, name]: LabourMeasure, label: string): CardFigure => {
        if (!span) return { label: name, figure: "", caption: "" };
        const base = must(L[key][span.base], `${key} al punto zero`),
          delta = must(L[key][span.end], `${key} all'ultimo periodo`) - base;
        const share = base > 0 ? `${percentDelta((delta / base) * 100)} · ` : "";
        return { label, figure: peopleDelta(delta), caption: `${share}${t`calcolo del portale sui livelli di Eurostat`}` };
      };
      const [employedMeasure, ...others] = MEASURES;
      answer.innerHTML =
        span && employedMeasure
          ? `${figureHtml(figureOf(employedMeasure, t`Occupati durante il ${governmentName(government)}, ${when}`))}${span.truncated ? `<small>${escapeHtml(t`Il conteggio parte dal primo trimestre disponibile, non dall’insediamento.`)}</small>` : ""}`
          : "";
      values.innerHTML = span ? others.map(measure => figureHtml(figureOf(measure, measure[1]))).join("") : "";
      writeLead(labourLead(t, locale, snapshot, government.id));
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
          const cells = MEASURES.map(([key]) => {
            if (view === "levels") return whole.format(must(L[key][index], `${key} al trimestre ${index}`));
            if (!rowSpan) return "–";
            const delta = must(L[key][index], `${key} al trimestre ${index}`) - must(L[key][rowSpan.base], `${key} al punto zero`);
            return delta === 0 ? "0" : `${sign(delta)}${whole.format(Math.abs(delta))}`;
          });
          return `<tr class="${rowGovernment?.id === highlight ? "is-highlight" : ""}"><th scope="row">${periodLabel(period)}</th><td>${escapeHtml(rowGovernment?.name ?? "–")}</td>${cells.map(cell => `<td>${cell}</td>`).join("")}</tr>`;
        })
        .join("");
      // L'unità sta nella didascalia e solo lì (D32): «migliaia» sotto ogni intestazione allargava
      // le colonne, e a 390px l'ultima finiva tagliata. La didascalia apre la tabella e la dice
      // per prima: «Migliaia di persone».
      const caption =
        view === "levels"
          ? t`Migliaia di persone, per trimestre. Il governo di ogni trimestre è un’attribuzione del portale.`
          : t`Persone in più o in meno rispetto all’ultimo trimestre prima dell’insediamento del governo di quel trimestre, in migliaia. Attribuzione e differenze sono calcoli del portale.`;
      fillScrollTable(
        captionNode,
        table,
        caption,
        `<tr><th scope="col">${t`Trimestre`}</th><th scope="col">${t`Governo`}</th>${MEASURES.map(([, name]) => `<th scope="col">${name}<small>${t`migliaia`}</small></th>`).join("")}</tr>`,
        rows
      );
      tableEdge(table);
    };
    const setGovernment = (id: string): void => {
      highlight = id;
      select.value = id;
      writeGovernment(id);
      render();
    };
    select.addEventListener("change", () => {
      setGovernment(select.value);
    });
    if (chart) bindTap(chart, setGovernment, () => (view === "levels" ? MEASURES.length : 1));
    host.querySelectorAll("[data-view]").forEach(node => {
      const button = mustBe(node, HTMLElement, "[data-view]");
      button.addEventListener("click", () => {
        view = must(button.dataset["view"], "[data-view]") === "delta" ? "delta" : "levels";
        writeChoice("vista", view === "delta" ? "delta" : null);
        host.querySelectorAll("[data-view]").forEach(item => {
          const on = item === button;
          item.classList.toggle("active", on);
          item.setAttribute("aria-pressed", String(on));
        });
        render();
      });
    });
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
    chartLabel,
    format,
    axisFormat,
    boundary,
    methodNote,
    sourceName,
    datasets,
    figuresFor,
    leadFor,
    tableCaption,
    baseline = null
  }: EuropeCardOptions): void => {
    const series = block.series;
    const seriesOf = (geo: string): readonly (number | null)[] => must(series[geo], `serie del paese ${geo}`);
    const xmin = must(periods[0], "primo periodo").start,
      xmax = must(periods.at(-1), "ultimo periodo").end + (annual ? 120 : 45) * DAY;
    const defaultGeos = ["IT", "EU27_2020", "DE", "FR", "ES"];
    // I paesi scelti tornano dall'indirizzo, solo quelli che lo snapshot conosce e al massimo
    // COUNTRY_SLOTS paesi oltre all'Italia e agli aggregati, come se li avesse spuntati il lettore.
    const urlGeos = (params.get("paesi") ?? "").split(",").filter(geo => geo === "IT" || AGGREGATES.includes(geo) || snapshot.geographies.includes(geo));
    const keptGeos = [...new Set(urlGeos)].filter(
      (geo, _, list) =>
        geo === "IT" || AGGREGATES.includes(geo) || list.filter(item => item !== "IT" && !AGGREGATES.includes(item)).indexOf(geo) < COUNTRY_SLOTS
    );
    let highlight = chosenGovernment,
      geos = params.has("paesi") ? keptGeos : defaultGeos;
    const writeGeos = (): void => {
      writeChoice("paesi", geos.join(",") === defaultGeos.join(",") ? null : geos.join(","));
    };
    // Le linee spente restano nella legenda: nasconderle e’ reversibile, toglierle no.
    const hidden = new Set<string>();
    const visible = (): string[] => geos.filter(geo => !hidden.has(geo));
    // Una tinta per paese su ogni pagina (D22): DE, FR, ES, NL la loro, l'Italia il Blu Italia, gli
    // aggregati e ogni altro paese il grigio (mai la tinta di un paese fisso).
    const colorOf = (geo: string): string =>
      geo === "IT" ? theme.italyBlue : geo === "DE" || geo === "FR" || geo === "ES" || geo === "NL" ? theme.countryColors[geo] : theme.aggregateGrey;
    const countries = snapshot.geographies.filter(geo => !AGGREGATES.includes(geo)).sort((a, b) => geoLabel(a).localeCompare(geoLabel(b), locale));
    // La scheda condivisa (D26): risposta sull'Italia e glossa in testa, grafico e comandi, la UE-27
    // come contorno, il piede.
    host.innerHTML = `<article class="analysis-playground playground-split come-va-card" aria-labelledby="come-va-title">
      <header class="playground-head"><div>
        <h2 id="come-va-title">${title}</h2>
        <div class="playground-answer" data-answer role="status" aria-live="polite"></div>
        <p>${chartLabel}</p>
      </div></header>
      <div class="playground-stage come-va-stage">
        <div class="analysis-echart come-va-chart" data-chart role="img" aria-label="${escapeHtml(title)}"></div>
        <div class="europe-history-legend" data-legend></div>
        ${shared.hint}
        <div class="come-va-tools">${shared.select("paesi")}</div>
        <details class="europe-country-picker"><summary>${t`Aggiungi o rimuovi paesi`}</summary><p class="come-va-note" data-picker-note hidden></p><fieldset data-picker><legend class="visually-hidden">${t`Paesi nella serie storica`}</legend>${[...AGGREGATES, ...countries].map(geo => `<label><input type="checkbox" data-geo="${geo}" ${geos.includes(geo) ? "checked" : ""}>${escapeHtml(geoLabel(geo))}</label>`).join("")}</fieldset></details>
        <details class="europe-history-details"><summary>${annual ? t`Apri tutti i valori (${periods.length} anni, dal ${must(periods[0], "primo periodo").year})` : t`Apri tutti i valori (${periods.length} trimestri, dal ${must(periods[0], "primo periodo").year})`}</summary><p class="scroll-table-caption" aria-hidden="true" data-table-caption></p>${shared.table}<p class="come-va-note" data-table-note></p></details>
      </div>
      <div class="playground-readout" data-values></div>
      ${shared.foot(datasets, boundary, `${methodNote} ${t`La cronologia dei governi del portale parte da giugno 2001: i periodi precedenti restano senza fascia e, in tabella, senza governo.`}`, sourceName)}
    </article>`;
    bindShare();
    const chartNode = mustBe(host.querySelector("[data-chart]"), HTMLElement, "[data-chart]"),
      select = mustBe(host.querySelector("[data-government]"), HTMLSelectElement, "[data-government]"),
      values = mustBe(host.querySelector("[data-values]"), HTMLElement, "[data-values]"),
      answer = mustBe(host.querySelector("[data-answer]"), HTMLElement, "[data-answer]"),
      legend = mustBe(host.querySelector("[data-legend]"), HTMLElement, "[data-legend]"),
      picker = mustBe(host.querySelector("[data-picker]"), HTMLElement, "[data-picker]"),
      pickerNote = mustBe(host.querySelector("[data-picker-note]"), HTMLElement, "[data-picker-note]"),
      captionNode = mustBe(host.querySelector("[data-table-caption]"), HTMLElement, "[data-table-caption]"),
      table = mustBe(host.querySelector("[data-table]"), HTMLElement, "[data-table]"),
      tableNote = mustBe(host.querySelector("[data-table-note]"), HTMLElement, "[data-table-note]");
    bindTableEdge(table);
    select.innerHTML = governmentOptions(periods);
    select.value = highlight;
    const chart = initChart(chartNode);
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
      const government = must(
          governments.find(item => item.id === highlight),
          "governo evidenziato"
        ),
        span = governmentSpan(governments, periods, government);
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
        const wide = chartNode.clientWidth >= theme.chart.wide;
        const ax = axes({ topGap: bandTopGap(chart), splitNumber: wide ? 11 : null });
        // Sui grafici stretti con più di venticinque punti (i trent'anni di /pressione-fiscale a
        // 390px) i punti dei paesi scendono di un pixel, o si toccherebbero.
        const dense = denseSeries(theme, periods.length, chartNode.clientWidth);
        // La riga orizzontale sul valore di riferimento (indice 2015 = 100): senza, il numero
        // che tutto il grafico usa come metro è una linea di griglia uguale alle altre.
        const marks = markLine(xmin, xmax);
        // A destra il posto per i nomi dei paesi alla fine delle linee (D22).
        const labelRoom = Math.ceil(Math.max(0, ...visible().map(geo => nameWidth(geoLabel(geo), canvasFont(theme, geo === "IT"))))) + 14;
        // Il punto scelto (D31): l'ultimo dato dell'Italia dentro il governo evidenziato, quello a
        // cui arriva la risposta della scheda.
        const italyEnd = span ? lastObservedIndex(seriesOf("IT"), span.end) : -1;
        chart.setOption({
          animation: false,
          // In alto 32px invece di 24: lì stanno i nomi dei governi.
          grid: chartGrid(theme, { top: 32, right: labelRoom }),
          tooltip: { ...tooltipBase, formatter: tooltip },
          xAxis: { ...ax.xAxis, min: xmin, max: xmax },
          yAxis: { ...ax.yAxis, axisLabel: { ...ax.yAxis.axisLabel, formatter: axisFormat } },
          // La linea dell'Italia è nettamente più spessa delle altre e passa sopra (z più alto):
          // è il paese di cui parla la pagina, si deve trovare senza cercare la legenda. Spessori
          // e punti sono quelli di /europa (chart-theme.ts): a 390 px le altre restano sottili e
          // leggibili sotto l'azzurro invece di sparirci dentro. I marcatori ci sono solo sulle
          // serie annuali.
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
                        label: { show: wide, position: "insideEndTop", distance: 4, formatter: baseline.label, ...chartName(theme, true, C.eu) }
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
              symbolSize: pointSize(theme, geo === "IT" ? "focus" : "peer", dense),
              connectNulls: false,
              emphasis: { disabled: true },
              data: periods.map((period, index) => [period.mid, seriesOf(geo)[index]]),
              lineStyle: chartLine(
                theme,
                colorOf(geo),
                geo === "IT" ? "focus" : "peer",
                geo === "EA21" ? "dotted" : AGGREGATES.includes(geo) ? "dashed" : "solid"
              ),
              itemStyle: { color: colorOf(geo) },
              markPoint:
                geo === "IT" && italyEnd >= 0 ? pickedPoint(must(periods[italyEnd], "ultimo periodo dell'Italia").mid, seriesOf("IT")[italyEnd]) : undefined
            }))
          ]
        });
        relabel(chart, "_bands", 0, xmin, xmax, highlight, true);
        // Ogni nome all'altezza dell'ultimo dato del suo paese, sul bordo destro del grafico.
        const x = chart.convertToPixel({ xAxisIndex: 0 }, xmax) + 6;
        const plot = plotBand(chart, 0, x - 12);
        if (plot)
          chart.setOption({
            graphic: endLabelGraphics(
              visible().flatMap((geo): EndLabel[] => {
                const line = seriesOf(geo);
                const last = lastObservedIndex(line, periods.length - 1);
                const value = line[last];
                return last < 0 || value == null ? [] : [{ text: geoLabel(geo), x, y: chart.convertToPixel({ yAxisIndex: 0 }, value), strong: geo === "IT" }];
              }),
              plot.top,
              plot.bottom
            )
          });
      }
      // shown: la linea di quel paese è nel grafico? Se la pastiglia l'ha spenta, la cifra lo dice.
      const shown = (geo: string): boolean => geos.includes(geo) && !hidden.has(geo);
      const figures = span ? figuresFor(government, span, shown) : { answer: null, readout: [] };
      answer.innerHTML = figures.answer ? figureHtml(figures.answer) : "";
      values.innerHTML = figures.readout.map(figureHtml).join("");
      writeLead(leadFor(government.id));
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
      fillScrollTable(
        captionNode,
        table,
        `${tableCaption} ${t`Il governo di ogni periodo è un’attribuzione del portale.`}`,
        `<tr><th scope="col">${annual ? t`Anno` : t`Trimestre`}</th><th scope="col">${t`Governo`}</th>${geos.map(geo => `<th scope="col" class="${geo === "IT" ? "is-italy" : ""}">${escapeHtml(geoLabel(geo))}</th>`).join("")}</tr>`,
        rows
      );
      // Un dato che manca dice perché (SITO-36): in coda, non ancora pubblicato; prima, non pubblicato.
      const lastPeriod = periods.length - 1;
      const late = geos.filter(geo => lastObservedIndex(seriesOf(geo), lastPeriod) < lastPeriod);
      const firstMissing = (geo: string): number => lastObservedIndex(seriesOf(geo), lastPeriod) + 1;
      const earlier = geos.some(geo => seriesOf(geo).some((value, index) => value == null && index < firstMissing(geo)));
      const pending = late.map(geo => {
        const from = must(periods[firstMissing(geo)], "primo periodo mancante");
        return `${geoLabel(geo)} (${firstMissing(geo) === lastPeriod ? periodLabel(from) : t`dal ${periodLabel(from)}`})`;
      });
      tableNote.textContent = [
        pending.length ? t`«n.d.»: Eurostat non ha ancora pubblicato il dato per ${pending.join(", ")}.` : "",
        earlier ? t`Gli altri «n.d.» sono periodi che Eurostat non pubblica per quel paese.` : ""
      ]
        .filter(Boolean)
        .join(" ");
      tableEdge(table);
    };
    const setGovernment = (id: string): void => {
      highlight = id;
      select.value = id;
      writeGovernment(id);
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
      writeGeos();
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
    render();
    if (chart) keepFitted({ chart, render }, chartNode);
  };

  if (page === "crescita") {
    const G = snapshot.gdp,
      periods = G.quarters.map(quarterPeriod);
    europeCard({
      block: G,
      periods,
      annual: false,
      datasets: ["gdp"],
      // Il titolo della scheda dice che cosa mostra il grafico: la domanda della pagina sta già
      // nel titolo della pagina, e ripeterla qui la faceva leggere due volte di fila.
      title: t`Quanto è cresciuto il PIL dal 2000?`,
      // La glossa del PIL sta al primo incontro, sotto il titolo: prima compariva quattro volte
      // prima di essere spiegata, e la spiegazione stava seicento pixel più in basso.
      chartLabel: t`Il ${glossaryLink("pil", t`PIL`, locale)} (prodotto interno lordo: il valore di tutto ciò che un paese produce in un anno) è a prezzi costanti, cioè senza l’effetto dell’inflazione. Indice: 2015 = 100, sopra 100 l’economia è più grande che nel 2015.`,
      // Un decimale sempre: senza il minimo la stessa colonna alternava "102" e "102,2" e le
      // unità finivano incolonnate sotto i decimi.
      format: value => one.format(value),
      axisFormat: value => tick.format(value),
      baseline: { value: 100, label: t`2015 = 100` },
      boundary: t`L’indice del PIL è quello di Eurostat, a prezzi costanti e destagionalizzato, con il 2015 fissato a 100.`,
      methodNote: t`La percentuale accanto al governo è calcolata dal portale tra l’ultimo trimestre concluso prima dell’insediamento e l’ultimo trimestre attribuito al governo.`,
      sourceName: t`Eurostat, conti nazionali trimestrali`,
      tableCaption: t`PIL a prezzi costanti, indice 2015 = 100.`,
      // La risposta è l'Italia; la UE-27 è la cifra di contorno, con il suo periodo: se la serie
      // europea finisce in un altro trimestre, il periodo lo dice invece di far passare per stesso
      // periodo un confronto sbilanciato.
      figuresFor: (government, span, shown) => {
        const it = gdpChange(snapshot, "IT", span),
          eu = gdpChange(snapshot, "EU27_2020", span);
        const range = (end: number): string =>
          t`dal ${periodLabel(must(periods[span.base], "punto zero"))} al ${periodLabel(must(periods[end], "ultimo periodo"))}`;
        const off = (geo: string): string => (shown(geo) ? "" : ` · ${t`linea spenta nel grafico`}`);
        return {
          answer: it
            ? {
                label: t`Italia, durante il ${governmentName(government)}, ${range(it.end)}`,
                figure: percentDelta(it.value),
                caption: `${t`variazione del PIL: calcolo del portale sull’indice di Eurostat`}${off("IT")}`
              }
            : null,
          readout: eu ? [{ label: t`UE-27, stesso calcolo`, figure: percentDelta(eu.value), caption: `${range(eu.end)}${off("EU27_2020")}` }] : []
        };
      },
      leadFor: governmentId => growthLead(t, locale, snapshot, governmentId)
    });
  }

  if (page === "fisco") {
    const T = snapshot.taxes,
      periods = T.years.map(yearPeriod);
    europeCard({
      block: T,
      periods,
      annual: true,
      datasets: ["taxes"],
      title: t`Com’è cambiata la pressione fiscale dal 1995?`,
      chartLabel: t`${glossaryLink("pressione-fiscale", t`Pressione fiscale`, locale)}: tutte le tasse e i contributi sociali incassati, divisi per il ${glossaryLink("pil", t`PIL`, locale)} (prodotto interno lordo: il valore di tutto ciò che il paese produce in un anno).`,
      format: percent,
      axisFormat: value => `${tick.format(value)}%`,
      boundary: t`È la pressione fiscale calcolata da Eurostat con regole uguali per tutti i paesi: il dato ISTAT può differire di qualche decimale.`,
      methodNote: t`I due valori accanto al governo sono l’ultimo anno concluso prima dell’insediamento e l’ultimo anno attribuito al governo; la differenza in punti la calcola il portale.`,
      sourceName: t`Eurostat, entrate fiscali e contributive delle amministrazioni pubbliche`,
      tableCaption: t`Pressione fiscale, % del PIL.`,
      // Ogni cifra porta i propri anni. L'etichetta "stesso periodo" era falsa: l'Italia
      // arriva al 2025, la UE-27 si ferma al 2024, e l'anno in più raddoppiava il divario.
      // Il numero grande è la differenza in punti, non più la frase "da 41,7% a 43,1%", che
      // a 390 px andava a capo dentro la percentuale. «punti percentuali» sta nella frase in
      // testa alla pagina, la prima volta; qui basta «punti».
      figuresFor: (government, span, shown) => {
        const items: readonly GeoTaxChange[] = ["IT", "EU27_2020"]
          .map(geo => ({ geo, item: taxChange(snapshot, geo, span) }))
          .filter((entry): entry is GeoTaxChange => entry.item !== null);
        const figures = items.map(({ geo, item }): readonly [string, CardFigure] => {
          const diff = item.to - item.from;
          const move = diff === 0 ? t`invariata` : t`${sign(diff)}${one.format(Math.abs(diff))}\u00a0punti`;
          const notes = [
            t`${fromPercent(item.from)} del ${must(periods[span.base], "punto zero").year} ${toPercent(item.to)} del ${must(periods[item.end], "ultimo anno").year}`,
            geo === "IT" ? t`differenza calcolata dal portale` : "",
            shown(geo) ? "" : t`linea spenta nel grafico`
          ].filter(Boolean);
          return [geo, { label: geo === "IT" ? t`Italia, durante il ${governmentName(government)}` : geoLabel(geo), figure: move, caption: notes.join(" · ") }];
        });
        const italy = figures.find(([geo]) => geo === "IT");
        return { answer: italy ? italy[1] : null, readout: figures.filter(([geo]) => geo !== "IT").map(([, figure]) => figure) };
      },
      leadFor: governmentId => taxLead(t, locale, snapshot, governmentId)
    });
  }

  host.removeAttribute("aria-busy");
  let timer: ReturnType<typeof setTimeout> | undefined;
  window.addEventListener("resize", () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      // Al cambio di tema app.ts rimonta la pagina e questo gestore resta: i grafici del montaggio
      // di prima sono già stati buttati (dispose) e i loro riquadri sono usciti dal DOM, e
      // ridisegnarli fermava la pagina con un TypeError a ogni ridimensionamento della finestra.
      charts.forEach(item => {
        if (!item.node.isConnected) return;
        item.chart.resize();
        item.render();
      });
    }, 120);
  });
}
