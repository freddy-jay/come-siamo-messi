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
  growthCaption,
  governmentAt,
  governmentFor,
  governmentSpan,
  growthFigures,
  growthLead,
  LABOUR_KEYS,
  labourCaption,
  labourFigures,
  labourLead,
  labourName,
  lastObservedIndex,
  quarterPeriod,
  taxCaption,
  taxComparisonEnd,
  taxFigures,
  taxLead,
  yearPeriod,
  type GovernmentSpan,
  type LabourKey,
  type Lead,
  type Period
} from "./come-va-model.ts";
import type { CardFigure } from "./leads.ts";
import {
  axisLine,
  type AxisScale,
  bandLabel,
  canvasFont,
  chartGrid,
  chartLine,
  chartName,
  type ChartFont,
  chartTooltip,
  denseSeries,
  firstValueLabel,
  graphicHalo,
  labelAlign,
  noteMarks,
  noteSide,
  pickedLabel,
  pointSize,
  selectedPoint,
  seriesScale,
  structureLine,
  valueAxis,
  type ValueAxisFormat,
  yearAxisLabel,
  yearLabels
} from "./chart-theme.ts";
import { chartNoteCaption, growthFallNote, labourEmployedNote, type ChartNote } from "./chart-notes.ts";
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
  EChartsInstance,
  EChartsLabel,
  EChartsMarkArea,
  EChartsMarkLine,
  EChartsMarkLineItem,
  EChartsMarkPoint,
  EChartsMarkPointItem,
  EChartsSeries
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

// Le serie per paese di /crescita e /pressione-fiscale hanno la stessa forma: qui interessa
// solo il campo che le contiene.
interface SeriesBlock {
  readonly series: Readonly<Record<string, readonly (number | null)[]>>;
}

// La scheda condivisa da /crescita e /pressione-fiscale: cambiano i dati, i testi e il modo
// di calcolare la risposta, non il disegno.
interface EuropeCardOptions {
  readonly block: SeriesBlock;
  readonly periods: readonly Period[];
  readonly annual: boolean;
  readonly title: string;
  // true: ogni linea ricalcolata a 100 sul punto zero del governo scelto (/crescita).
  readonly rebase: boolean;
  readonly format: (value: number) => string;
  // L'asse dei valori: l'unità una volta in cima («indice», «% del PIL») e le tacche nude.
  readonly axis: ValueAxisFormat;
  // Il valore scritto accanto al nome, alla fine di ogni linea.
  readonly endValue: (value: number) => string;
  readonly captionFor: (governmentId: string) => string | null;
  readonly methodNote: string;
  readonly sourceName: string;
  readonly datasets: readonly string[];
  readonly tableCaption: string;
  // L'ultimo periodo disegnato dentro il tratto del governo.
  readonly comparisonEnd: (span: GovernmentSpan) => number;
  readonly figuresFor: (government: Government) => CardFigures;
  readonly leadFor: (governmentId: string) => Lead | null;
  // La nota sul salto della linea dell'Italia (chart-notes.ts), o null: si disegna solo quando il
  // grafico del governo scelto contiene il trimestre della nota e quello prima.
  readonly note: ChartNote | null;
}

// Il parametro del tooltip ad "axis" su un asse per categorie: l'indice del periodo toccato.
interface CategoryTooltipParam {
  readonly dataIndex: number;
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
  const { one, whole, tick, people, percent, percentDelta, periodLabel, governmentName } = comeVaWords(t, locale);
  // L'asse delle persone (la serie è in migliaia): «mln» una volta in cima e le tacche in milioni
  // quando la serie supera il milione, altrimenti «mila». Prima ogni tacca diceva «23,5 mln».
  const peopleAxis = (high: number): ValueAxisFormat =>
    high >= 1000
      ? { unit: t`mln`, tick: value => tick.format(value / 1000), value: value => one.format(value / 1000) }
      : { unit: t`mila`, tick: value => whole.format(value), value: value => whole.format(value) };
  // Le parole e i trimestri per le note sui salti (chart-notes.ts).
  const noteTools = { words: comeVaWords(t, locale), period: quarterPeriod };
  // La frase d'apertura è già nell'HTML (build-leads, D33): si riscrive solo se cambia governo.
  // Tre pezzi: il governo e il periodo (-intro), la risposta in grassetto, il confronto (-more).
  const leadIntro = document.querySelector("[data-come-va-lead] [data-lead$='-intro']");
  const leadAnswer = document.querySelector("[data-come-va-lead] b[data-lead]");
  const leadMore = document.querySelector("[data-come-va-lead] [data-lead$='-more']");
  const writeLead = (lead: Lead | null): void => {
    if (!lead) return;
    if (leadIntro && leadIntro.textContent !== lead.intro) leadIntro.textContent = lead.intro;
    if (leadAnswer && leadAnswer.textContent !== lead.answer) leadAnswer.textContent = lead.answer;
    if (leadMore && leadMore.textContent !== lead.more) leadMore.textContent = lead.more;
  };
  const regionNames = new Intl.DisplayNames([locale], { type: "region" });
  const geoLabel = (geo: string): string =>
    geo === "EU27_2020" ? t`UE-27` : geo === "EA21" ? t`Area euro` : must(regionNames.of(geo === "EL" ? "GR" : geo), `nome del paese ${geo}`);
  const datasetLink = (id: string): string => {
    const dataset = must(
      snapshot.source.datasets.find(item => item.id === id),
      `dataset ${id} nello snapshot`
    );
    return `<a href="${escapeHtml(dataset.apiUrl)}" target="_blank" rel="noreferrer">${escapeHtml(dataset.code)}&nbsp;↗</a> ${t`aggiornato il ${new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(new Date(dataset.updated))}`}`;
  };
  // Come il portale assegna i periodi ai governi: vale per le tre pagine e sta nel metodo di ognuna.
  const governmentMethod = t`Ogni periodo è assegnato al governo rimasto in carica per più giorni al suo interno; il punto zero di un governo è l’ultimo periodo concluso prima dell’insediamento. Il primo dato può essere ereditato; shock esterni, come la pandemia del 2020, e la composizione del Parlamento non sono attribuiti automaticamente al governo.`;
  // Il comando della scheda leggera (D38): il governo, una tendina sola sopra il grafico.
  const lightSelect = `<label><span>${t`Governo`}</span><select data-government></select></label>`;
  // L'unico «Dettagli, metodo e fonte» della scheda leggera (D38): il contenuto della scheda, poi il
  // metodo, la fonte con il codice del dataset e la data di aggiornamento (guida 04), Condividi.
  const lightDetails = (body: string, datasets: readonly string[], method: string, sourceName: string): string => `<details class="card-details" data-details>
      <summary>${t`Dettagli, metodo e fonte`}</summary>
      <div class="card-details-body">
        ${body}
        <footer class="playground-foot">
          <div class="card-method-text">${method}<p>${t`Dati acquisiti il ${new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(new Date(snapshot.source.retrievedAt))}.`}</p></div>
          <p>${t`Fonte: ${sourceName}`} · ${datasets.map(datasetLink).join(" · ")} · ${t`Governi:`} <a href="${escapeHtml(must(snapshot.source.governments[0], "fonte della cronologia dei governi"))}" target="_blank" rel="noreferrer">${t`cronologia ufficiale`}&nbsp;↗</a></p>
          <button type="button" class="playground-share" data-share>${t`Condividi`}</button>
        </footer>
      </div>
    </details>`;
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
  // Lo spazio sopra la serie per i nomi dei governi, in parte dell'escursione dei dati: c'è solo
  // quando i nomi si scrivono.
  const bandTopGap = (chart: EChartsInstance): number => (bandLabelsFit(chart) ? 0.3 : 0);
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
  // Gli assi del pannello di /lavoro. Sull'asse del tempo il primo anno, i decenni e l'ultimo
  // (chart-theme.ts, yearLabels), scritti come valori scelti (customValues): il primo e l'ultimo sul
  // loro trimestre, i decenni sul primo gennaio. L'asse dei valori viene dalla scala, con l'unità in
  // cima.
  const yearTicks = (periods: readonly Period[], width: number): number[] => {
    const first = must(periods[0], "primo periodo"),
      last = must(periods.at(-1), "ultimo periodo");
    const span = last.mid - first.mid || 1;
    const years = Array.from({ length: last.year - first.year - 1 }, (_, index) => first.year + 1 + index);
    const candidates = [first.mid, ...years.map(year => Date.UTC(year, 0, 1)), last.mid];
    const shown = yearLabels(
      theme,
      candidates.map(value => ({ year: new Date(value).getUTCFullYear(), at: (value - first.mid) / span })),
      width
    );
    return candidates.filter((_, index) => shown.has(index));
  };
  const axes = (scale: AxisScale, format: ValueAxisFormat, ticks: readonly number[]): { xAxis: EChartsAxis; yAxis: EChartsAxis } => ({
    xAxis: {
      type: "time",
      axisLine: axisLine(theme),
      axisTick: { show: false },
      axisLabel: {
        ...yearAxisLabel(theme),
        customValues: ticks,
        formatter: (value: number): string => String(new Date(value).getUTCFullYear())
      },
      splitLine: { show: false }
    },
    yAxis: valueAxis(theme, scale, { unit: format.unit, tick: format.tick })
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
          // Niente trattini lunghi nei testi (AGENTS.md): «2021-2022», e «dal 2022» per il governo in carica.
          `<option value="${government.id}">${escapeHtml(government.name)} (${government.end ? `${government.start.slice(0, 4)}-${government.end.slice(0, 4)}` : t`dal ${government.start.slice(0, 4)}`})</option>`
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
    // D32: una regione con un nome, raggiungibile da tastiera.
    table: `<div class="europe-table-scroll" data-table role="region" tabindex="0" aria-label="${t`Tabella dei valori, scorre se non entra`}"></div>`
  };
  const figureHtml = (item: CardFigure): string =>
    `<div><span>${escapeHtml(item.label)}</span><b>${escapeHtml(item.value)}</b>${item.note ? `<small>${escapeHtml(item.note)}</small>` : ""}</div>`;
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
  const pickedPoint = (x: number, y: number | null | undefined, label?: EChartsLabel): EChartsMarkPoint | undefined =>
    y == null ? undefined : { data: [{ coord: [x, y], symbol: "circle", symbolSize: pointSize(theme, "selected"), itemStyle: selectedPoint(theme), label }] };

  // ============================================================================================
  // Lavoro: la scheda leggera (D38). Un gruppo di persone alla volta (occupati, disoccupati o
  // inattivi), un pannello solo, i governi come fasce da toccare.
  // ============================================================================================
  if (page === "lavoro") {
    const L = snapshot.labour,
      periods = L.quarters.map(quarterPeriod);
    const xmin = must(periods[0], "primo trimestre").start,
      xmax = must(periods.at(-1), "ultimo trimestre").end + 45 * DAY;
    // Qui non ci sono altri paesi: occupati, disoccupati e inattivi sono tre misure dello stesso
    // paese, quindi prendono i colori delle misure (--employed, --unemployed, --inactive). Il colore
    // è identità, non giudizio.
    const colorOf = (key: LabourKey): string => (key === "employed" ? theme.employed : key === "unemployed" ? theme.unemployed : theme.inactive);
    // La serie scelta sta nell'indirizzo (?serie=, D30) come il governo: sopravvive al rimontaggio
    // del cambio di tema e a un link condiviso. Gli occupati, la prima resa, non si scrivono.
    const seriesParam = (key: LabourKey): string => (key === "employed" ? "occupati" : key === "unemployed" ? "disoccupati" : "inattivi");
    let key: LabourKey = LABOUR_KEYS.find(item => seriesParam(item) === params.get("serie")) ?? "employed",
      highlight = chosenGovernment;
    // I governi che hanno almeno un trimestre nella serie: le frecce sul grafico passano da uno all'altro.
    const choices = governments.filter(government => governmentSpan(governments, periods, government));
    // La nota sul salto più ampio (chart-notes.ts): solo sugli occupati, dove il passo è uno solo.
    const employedNote = labourEmployedNote(t, noteTools, snapshot);
    const employedNoteIndex = employedNote === null ? -1 : L.quarters.indexOf(employedNote.key);
    host.innerHTML = `<article class="analysis-playground playground-split playground-light come-va-card" id="come-va-card" aria-labelledby="come-va-title">
      <header class="playground-head">
        <div><h2 id="come-va-title">${t`Quante persone lavorano, cercano lavoro o non lo cercano?`}</h2><div class="playground-answer" data-answer role="status" aria-live="polite"></div></div>
        <div class="playground-controls"><div class="view-switch come-va-series" role="group" aria-label="${t`Quale gruppo di persone`}">${LABOUR_KEYS.map(item => `<button type="button" class="${item === key ? "active" : ""}" data-series="${item}" aria-pressed="${item === key}">${labourName(t, item)}</button>`).join("")}</div></div>
      </header>
      <div class="playground-stage come-va-stage"><div class="analysis-echart come-va-chart" data-chart tabindex="0" role="slider" aria-valuemin="1" aria-valuemax="${choices.length}"></div></div>
      <p class="card-caption" data-caption></p>
      ${lightDetails(
        `<div class="come-va-table"><p class="scroll-table-caption" aria-hidden="true" data-table-caption></p>${shared.table}</div>`,
        ["employed", "unemployed", "inactive"],
        `<p>${t`${glossaryLink("occupati", t`Occupati`, locale)} (15–64 anni) e disoccupati (15–74 anni) sono destagionalizzati: Eurostat toglie l’effetto delle stagioni. Gli inattivi (15–64 anni) no, perché la serie destagionalizzata non è pubblicata.`} ${t`Le variazioni “durante il governo” sono calcolate dal portale come differenza tra l’ultimo trimestre attribuito al governo e l’ultimo trimestre concluso prima del suo insediamento.`}</p><p>${t`Sono le serie trimestrali di Eurostat, non i dati mensili ISTAT dei giornali: i totali possono differire di qualche decina di migliaia.`}</p><p>${governmentMethod}</p>`,
        t`Eurostat, indagine sulle forze di lavoro`
      )}
    </article>`;
    bindShare();
    const chartNode = mustBe(host.querySelector("[data-chart]"), HTMLElement, "[data-chart]"),
      answer = mustBe(host.querySelector("[data-answer]"), HTMLElement, "[data-answer]"),
      caption = mustBe(host.querySelector("[data-caption]"), HTMLElement, "[data-caption]"),
      captionNode = mustBe(host.querySelector("[data-table-caption]"), HTMLElement, "[data-table-caption]"),
      table = mustBe(host.querySelector("[data-table]"), HTMLElement, "[data-table]");
    bindTableEdge(table);
    const chart = initChart(chartNode);
    const tooltip = (items: readonly AxisTooltipParam[]): string => {
      const index = nearest(periods, must(items[0], "punto del tooltip").axisValue),
        period = must(periods[index], "trimestre del tooltip"),
        government = governmentFor(governments, period);
      return `<b>${periodLabel(period)}</b> · ${government ? governmentName(government) : "–"}<br>${dot(colorOf(key))}${labourName(t, key)}: ${people(must(L[key][index], `${key} al trimestre ${index}`))}`;
    };
    const labourNoteMark = (note: ChartNote | null): EChartsMarkPointItem[] => {
      const period = periods[employedNoteIndex];
      const value = L[key][employedNoteIndex];
      return note === null || period === undefined || value == null
        ? []
        : [...noteMarks(theme, [period.mid, value], colorOf(key), note.text, { kind: "side", side: noteSide((period.mid - xmin) / (xmax - xmin)) }).points];
    };
    const render = (): void => {
      const government = must(
          governments.find(item => item.id === highlight),
          "governo evidenziato"
        ),
        span = governmentSpan(governments, periods, government);
      // Testi e misure si scrivono anche quando la libreria dei grafici non è ancora arrivata (app.ts
      // monta la pagina con i soli dati e la rimonta quando ECharts è pronto).
      const name = labourName(t, key);
      const note = key === "employed" && employedNoteIndex >= 0 ? employedNote : null;
      chartNode.setAttribute(
        "aria-label",
        `${t`${name} in Italia, trimestre per trimestre, con i governi in carica. Frecce per scegliere il governo; i valori sono nella tabella dei dettagli.`}${note === null ? "" : ` ${note.aria}`}`
      );
      chartNode.setAttribute("aria-valuenow", String(choices.findIndex(item => item.id === highlight) + 1));
      chartNode.setAttribute("aria-valuetext", governmentName(government));
      if (chart) {
        chart.clear();
        // La scala: 3 o 4 righe sui valori della serie, più lo spazio dei nomi dei governi in alto
        // quando si scrivono; l'unità (milioni o migliaia di persone) una volta in cima.
        const values = L[key];
        const low = Math.min(...values),
          high = Math.max(...values);
        const format = peopleAxis(high);
        const plot = {
          width: Math.max(0, chartNode.clientWidth - theme.chart.inset.right - 2 * theme.chart.labelGap - theme.chart.fontSize * 2),
          height: Math.max(0, chartNode.clientHeight - theme.chart.inset.top - 2 * theme.chart.labelGap - theme.chart.fontSize)
        };
        const series = L[key];
        const scale = seriesScale(theme, series, [high + bandTopGap(chart) * (high - low)], false, format, plot);
        const ax = axes(scale, format, yearTicks(periods, plot.width));
        // Il primo trimestre scritto sotto il suo punto, il trimestre scelto (l'ultimo del governo) sopra
        // il suo, con il periodo e il valore senza unità.
        const firstValue = L[key][0];
        const pickIndex = span ? span.end : -1;
        const pickPeriod = periods[pickIndex];
        const pickValue = L[key][pickIndex];
        const firstMark: EChartsMarkPointItem[] =
          firstValue == null || pickIndex === 0
            ? []
            : [
                {
                  coord: [must(periods[0], "primo trimestre").mid, firstValue],
                  symbol: "circle",
                  symbolSize: 0,
                  label: firstValueLabel(theme, format.value(firstValue))
                }
              ];
        const pickLabel =
          pickPeriod && pickValue != null
            ? pickedLabel(theme, `${periodLabel(pickPeriod)} · ${format.value(pickValue)}`, labelAlign((pickPeriod.mid - xmin) / (xmax - xmin)))
            : undefined;
        chart.setOption({
          animation: false,
          // In alto 32px invece di 28: lì stanno i nomi dei governi.
          grid: chartGrid(theme, { top: 32 }),
          tooltip: { ...tooltipBase, formatter: tooltip },
          xAxis: { ...ax.xAxis, min: xmin, max: xmax },
          yAxis: ax.yAxis,
          series: [
            {
              id: `level-${key}`,
              name,
              type: "line",
              showSymbol: false,
              data: periods.map((period, index) => [period.mid, L[key][index]]),
              lineStyle: chartLine(theme, colorOf(key)),
              itemStyle: { color: colorOf(key) },
              markArea: markArea(xmin, xmax, highlight),
              markLine: markLine(xmin, xmax),
              // L'ultimo trimestre del governo evidenziato, il punto a cui arriva la risposta; prima, sotto
              // di lui, la nota sul salto.
              markPoint: {
                data: [
                  ...firstMark,
                  ...labourNoteMark(note),
                  ...(span ? (pickedPoint(must(periods[span.end], "ultimo trimestre del governo").mid, L[key][span.end], pickLabel)?.data ?? []) : [])
                ]
              }
            }
          ]
        });
        relabel(chart, `level-${key}`, 0, xmin, xmax, highlight, true);
      }
      // Le cifre escono dalla funzione che le scrive nell'HTML per la prima resa (labourFigures, con
      // scripts/build-leads.ts).
      const figure = labourFigures(t, locale, snapshot, government.id, key).answer;
      answer.innerHTML =
        span && figure
          ? figureHtml(span.truncated ? { ...figure, note: t`Il conteggio parte dal primo trimestre disponibile, non dall’insediamento.` } : figure)
          : "";
      const captionText = labourCaption(t, key);
      if (caption.textContent !== captionText) caption.textContent = captionText;
      writeLead(labourLead(t, locale, snapshot, government.id));
      const rows = [...periods]
        .map((period, index) => ({ period, index }))
        .reverse()
        .map(({ period, index }) => {
          const rowGovernment = governmentFor(governments, period);
          const cells = LABOUR_KEYS.map(item => `<td>${whole.format(must(L[item][index], `${item} al trimestre ${index}`))}</td>`).join("");
          return `<tr class="${rowGovernment?.id === highlight ? "is-highlight" : ""}"><th scope="row">${periodLabel(period)}</th><td>${escapeHtml(rowGovernment?.name ?? "–")}</td>${cells}</tr>`;
        })
        .join("");
      // L'unità sta nella didascalia e solo lì (D32): «Migliaia di persone».
      fillScrollTable(
        captionNode,
        table,
        t`Migliaia di persone, per trimestre. Il governo di ogni trimestre è un’attribuzione del portale.`,
        `<tr><th scope="col">${t`Trimestre`}</th><th scope="col">${t`Governo`}</th>${LABOUR_KEYS.map(item => `<th scope="col">${labourName(t, item)}</th>`).join("")}</tr>`,
        rows
      );
      tableEdge(table);
    };
    const setGovernment = (id: string): void => {
      highlight = id;
      writeGovernment(id);
      render();
    };
    // Su un tocco il tooltip restava sulla linea dopo la scelta, mentre la risposta sopra il grafico
    // dice già il governo toccato: col dito (non col mouse, che lo usa per leggere) lo si chiude.
    let touched = false;
    chartNode.addEventListener("pointerdown", event => {
      touched = event.pointerType !== "mouse";
    });
    if (chart)
      bindTap(chart, id => {
        setGovernment(id);
        // Dopo il giro corrente: il tooltip di ECharts si apre sullo stesso tocco, dopo questo gestore.
        if (touched)
          setTimeout(() => {
            chart.dispatchAction({ type: "hideTip" });
          }, 0);
      });
    // Da tastiera il grafico è un cursore sui governi (D38: il governo si sceglie sul grafico, la
    // strada da tastiera resta): frecce per il precedente e il seguente, Inizio e Fine per gli estremi.
    chartNode.addEventListener("keydown", event => {
      const index = choices.findIndex(item => item.id === highlight);
      const next =
        event.key === "ArrowLeft" || event.key === "ArrowDown"
          ? index - 1
          : event.key === "ArrowRight" || event.key === "ArrowUp"
            ? index + 1
            : event.key === "Home"
              ? 0
              : event.key === "End"
                ? choices.length - 1
                : null;
      if (next === null) return;
      event.preventDefault();
      const target = choices[Math.min(Math.max(next, 0), choices.length - 1)];
      if (target && target.id !== highlight) setGovernment(target.id);
    });
    host.querySelectorAll("[data-series]").forEach(node => {
      const button = mustBe(node, HTMLButtonElement, "[data-series]");
      button.addEventListener("click", () => {
        key = must(
          LABOUR_KEYS.find(item => item === button.dataset["series"]),
          "[data-series]"
        );
        writeChoice("serie", key === "employed" ? null : seriesParam(key));
        host.querySelectorAll("[data-series]").forEach(item => {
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
  // Crescita e pressione fiscale: la scheda leggera (D38). Il grafico disegna solo il governo
  // scelto, dal suo punto zero all'ultimo periodo; l'Italia in evidenza, la UE-27 grigia, gli altri
  // paesi si aggiungono dai dettagli.
  // ============================================================================================
  const europeCard = ({
    block,
    periods,
    annual,
    title,
    rebase,
    format,
    axis,
    endValue,
    captionFor,
    methodNote,
    sourceName,
    datasets,
    figuresFor,
    leadFor,
    tableCaption,
    comparisonEnd,
    note
  }: EuropeCardOptions): void => {
    const series = block.series;
    const seriesOf = (geo: string): readonly (number | null)[] => must(series[geo], `serie del paese ${geo}`);
    // Di partenza l'Italia e la UE-27 (guida 04: gli altri paesi li aggiunge il lettore, fino a
    // quattro). L'Italia c'è sempre: è la risposta della scheda, e il selettore non la offre.
    const defaultGeos = ["IT", "EU27_2020"];
    // I paesi scelti tornano dall'indirizzo, solo quelli che lo snapshot conosce e al massimo
    // COUNTRY_SLOTS paesi oltre all'Italia e agli aggregati, come se li avesse spuntati il lettore.
    const urlGeos = (params.get("paesi") ?? "").split(",").filter(geo => geo !== "IT" && (AGGREGATES.includes(geo) || snapshot.geographies.includes(geo)));
    const keptGeos = [...new Set(urlGeos)].filter(
      (geo, _, list) => AGGREGATES.includes(geo) || list.filter(item => !AGGREGATES.includes(item)).indexOf(geo) < COUNTRY_SLOTS
    );
    let highlight = chosenGovernment,
      geos = params.has("paesi") ? ["IT", ...keptGeos] : defaultGeos;
    const writeGeos = (): void => {
      writeChoice("paesi", geos.join(",") === defaultGeos.join(",") ? null : geos.filter(geo => geo !== "IT").join(","));
    };
    // Una tinta per paese su ogni pagina (D22): DE, FR, ES, NL la loro, l'Italia il Blu Italia, gli
    // aggregati e ogni altro paese il grigio (mai la tinta di un paese fisso).
    const colorOf = (geo: string): string =>
      geo === "IT" ? theme.italyBlue : geo === "DE" || geo === "FR" || geo === "ES" || geo === "NL" ? theme.countryColors[geo] : theme.aggregateGrey;
    const countries = snapshot.geographies
      .filter(geo => geo !== "IT" && !AGGREGATES.includes(geo))
      .sort((a, b) => geoLabel(a).localeCompare(geoLabel(b), locale));
    // La scheda leggera (D38): la domanda, la risposta sull'Italia, un comando solo (il governo), il
    // grafico, una riga di didascalia; paesi da aggiungere, tabella, metodo, fonte e Condividi
    // dentro l'unico «Dettagli, metodo e fonte».
    host.innerHTML = `<article class="analysis-playground playground-split playground-light come-va-card" id="come-va-card" aria-labelledby="come-va-title">
      <header class="playground-head">
        <div><h2 id="come-va-title">${title}</h2><div class="playground-answer" data-answer role="status" aria-live="polite"></div></div>
        <div class="playground-controls">${lightSelect}</div>
      </header>
      <div class="playground-stage come-va-stage"><div class="analysis-echart come-va-chart" data-chart role="img" aria-label="${escapeHtml(title)}"></div></div>
      <p class="card-caption" data-caption></p>
      ${lightDetails(
        `<div class="come-va-picker" data-picker><label class="field-box"><span>${t`Aggiungi paesi`}</span><select data-add-geo></select></label><div class="come-va-added" data-added></div><p class="come-va-note" data-picker-note hidden></p></div>
        <div class="come-va-table"><p class="scroll-table-caption" aria-hidden="true" data-table-caption></p>${shared.table}<p class="come-va-note" data-table-note></p></div>`,
        datasets,
        `<p>${methodNote}</p><p>${governmentMethod}</p><p>${t`La cronologia dei governi del portale parte da giugno 2001: i periodi precedenti restano, in tabella, senza governo.`}</p>`,
        sourceName
      )}
    </article>`;
    bindShare();
    const chartNode = mustBe(host.querySelector("[data-chart]"), HTMLElement, "[data-chart]"),
      select = mustBe(host.querySelector("[data-government]"), HTMLSelectElement, "[data-government]"),
      answer = mustBe(host.querySelector("[data-answer]"), HTMLElement, "[data-answer]"),
      caption = mustBe(host.querySelector("[data-caption]"), HTMLElement, "[data-caption]"),
      addGeo = mustBe(host.querySelector("[data-add-geo]"), HTMLSelectElement, "[data-add-geo]"),
      added = mustBe(host.querySelector("[data-added]"), HTMLElement, "[data-added]"),
      pickerNote = mustBe(host.querySelector("[data-picker-note]"), HTMLElement, "[data-picker-note]"),
      captionNode = mustBe(host.querySelector("[data-table-caption]"), HTMLElement, "[data-table-caption]"),
      table = mustBe(host.querySelector("[data-table]"), HTMLElement, "[data-table]"),
      tableNote = mustBe(host.querySelector("[data-table-note]"), HTMLElement, "[data-table-note]");
    bindTableEdge(table);
    select.innerHTML = governmentOptions(periods);
    select.value = highlight;
    const chart = initChart(chartNode);
    const render = (): void => {
      const government = must(
          governments.find(item => item.id === highlight),
          "governo evidenziato"
        ),
        span = governmentSpan(governments, periods, government);
      const end = span ? comparisonEnd(span) : -1;
      const noteIndex = note === null ? -1 : periods.findIndex(period => period.key === note.key);
      const noteShown = note !== null && span !== null && noteIndex - 1 >= span.base && noteIndex <= end;
      // Il valore disegnato: quello della fonte o, su /crescita, l'indice ricalcolato a 100 sul punto
      // zero del governo (calcolo del portale, la didascalia lo dice). Senza il punto zero un paese
      // non si può ricalcolare e la sua linea non c'è.
      const valueAt = (geo: string, index: number, base: number): number | null => {
        const value = seriesOf(geo)[index];
        if (value == null) return null;
        if (!rebase) return value;
        const start = seriesOf(geo)[base];
        return start == null || start === 0 ? null : (value / start) * 100;
      };
      if (chart && span) {
        chart.clear();
        const window = periods.slice(span.base, end + 1);
        const last = window.length - 1;
        const drawn = geos.filter(geo => valueAt(geo, span.base, span.base) != null);
        const lineOf = (geo: string): (number | null)[] => window.map((_, j) => valueAt(geo, span.base + j, span.base));
        const lastOf = (geo: string): number => lastObservedIndex(lineOf(geo), last);
        // Il nome alla fine di ogni linea con il suo valore (D38: etichette sul grafico, nessuna
        // legenda): «Italia +2,6%», «UE-27 +4,0%».
        const endText = (geo: string): string => {
          const value = lineOf(geo)[lastOf(geo)];
          return value == null ? geoLabel(geo) : `${geoLabel(geo)} ${endValue(value)}`;
        };
        const labelRoom = Math.ceil(Math.max(0, ...drawn.map(geo => nameWidth(endText(geo), canvasFont(theme, geo === "IT"))))) + 14;
        const dense = denseSeries(theme, window.length, chartNode.clientWidth);
        // Sull'asse il primo e l'ultimo periodo per esteso («T3 2022», «T2 2026»), in mezzo gli anni
        // (il primo trimestre di ogni anno), lontani abbastanza dai due estremi da non toccarli.
        const gap = annual ? 1 : 3;
        const tickShown = (index: number): boolean => {
          if (index === 0 || index === last) return true;
          const period = must(window[index], "periodo dell'asse");
          if (index < gap || last - index < gap) return false;
          return annual ? window.length <= 8 || index % 2 === 0 : period.quarter === 1;
        };
        const tickText = (index: number): string => {
          const period = must(window[index], "periodo dell'asse");
          return index === 0 || index === last ? periodLabel(period) : String(period.year);
        };
        const italyEnd = drawn.includes("IT") ? lastOf("IT") : -1;
        const italyNoteMark = (index: number): EChartsMarkPointItem[] => {
          const value = lineOf("IT")[index];
          // A destra del punto, su una riga: lì c'è il margine dei nomi a fine linea, e in fondo all'asse le linee non
          // passano; a sinistra il testo usciva dalla tela a 390px.
          return note === null || value == null ? [] : [...noteMarks(theme, [index, value], colorOf("IT"), note.text, { kind: "side", side: "right" }).points];
        };
        chart.setOption({
          animation: false,
          grid: chartGrid(theme, { right: labelRoom }),
          tooltip: {
            ...tooltipBase,
            formatter: (items: readonly CategoryTooltipParam[]): string => {
              const index = must(items[0], "punto del tooltip").dataIndex;
              const period = must(window[index], "periodo del tooltip");
              const rows = drawn
                .map((geo): readonly [string, number | null | undefined] => [geo, lineOf(geo)[index]])
                .sort((a, b) => (b[1] ?? -Infinity) - (a[1] ?? -Infinity));
              return `<b>${periodLabel(period)}</b>${rows.map(([geo, value]) => `<br>${dot(colorOf(geo))}${geo === "IT" ? `<b>${escapeHtml(geoLabel(geo))}</b>` : escapeHtml(geoLabel(geo))}: ${value == null ? t`n.d.` : format(value)}`).join("")}`;
            }
          },
          xAxis: {
            type: "category",
            data: window.map(period => period.key),
            boundaryGap: false,
            axisLine: axisLine(theme),
            axisTick: { show: false },
            axisLabel: { ...yearAxisLabel(theme), interval: (index: number) => tickShown(index), formatter: (_value: string, index: number) => tickText(index) }
          },
          // La scala dell'asse da chart-theme.ts: 3 o 4 righe, l'unità sopra la più alta, mai sopra la
          // linea dell'Italia.
          yAxis: valueAxis(
            theme,
            seriesScale(
              theme,
              drawn.includes("IT") ? lineOf("IT") : [],
              drawn.flatMap(geo => lineOf(geo).filter((value): value is number => value !== null)),
              false,
              axis,
              {
                width: Math.max(0, chartNode.clientWidth - labelRoom),
                height: Math.max(0, chartNode.clientHeight - theme.chart.inset.top - 2 * theme.chart.labelGap - theme.chart.fontSize)
              },
              false
            ),
            { unit: axis.unit, tick: axis.tick }
          ),
          // La linea dell'Italia è più spessa e passa sopra (z più alto); la UE-27 è tratteggiata e
          // grigia, l'area euro punteggiata. Su /crescita il filo a 100 è il punto di partenza di
          // tutte le linee.
          series: drawn.map((geo): EChartsSeries => ({
            id: geo,
            name: geoLabel(geo),
            type: "line",
            z: geo === "IT" ? 6 : 3,
            showSymbol: annual,
            symbol: "circle",
            symbolSize: pointSize(theme, geo === "IT" ? "focus" : "peer", dense),
            connectNulls: false,
            emphasis: { disabled: true },
            data: lineOf(geo),
            lineStyle: chartLine(
              theme,
              colorOf(geo),
              geo === "IT" ? "focus" : "peer",
              geo === "EA21" ? "dotted" : AGGREGATES.includes(geo) ? "dashed" : "solid"
            ),
            itemStyle: { color: colorOf(geo) },
            // L'ultimo periodo dell'Italia, il punto a cui arriva la risposta; prima, sotto di lui, la nota
            // sul salto quando cade nel grafico.
            markPoint:
              geo === "IT"
                ? {
                    data: [
                      ...(noteShown ? italyNoteMark(noteIndex - span.base) : []),
                      ...(italyEnd >= 0 ? (pickedPoint(italyEnd, lineOf("IT")[italyEnd])?.data ?? []) : [])
                    ]
                  }
                : undefined,
            markLine:
              geo === "IT" && rebase
                ? { silent: true, symbol: "none", label: { show: false }, lineStyle: structureLine(theme.baseline), data: [{ yAxis: 100 }] }
                : undefined
          }))
        });
        // Sull'asse per categorie la posizione è l'indice del periodo.
        const italyX = chart.convertToPixel({ xAxisIndex: 0 }, Math.max(italyEnd, 0));
        const plot = plotBand(chart, 0, italyX - 4);
        if (plot)
          chart.setOption({
            graphic: endLabelGraphics(
              drawn.flatMap((geo): EndLabel[] => {
                const index = lastOf(geo);
                const value = lineOf(geo)[index];
                return index < 0 || value == null
                  ? []
                  : [
                      {
                        text: endText(geo),
                        x: chart.convertToPixel({ xAxisIndex: 0 }, index) + 8,
                        y: chart.convertToPixel({ yAxisIndex: 0 }, value),
                        strong: geo === "IT"
                      }
                    ];
              }),
              plot.top,
              plot.bottom
            )
          });
        chartNode.setAttribute(
          "aria-label",
          `${t`${title} Il grafico va dal ${periodLabel(must(window[0], "primo periodo"))} al ${periodLabel(must(window[last], "ultimo periodo"))}; i valori sono nella tabella dei dettagli.`}${noteShown ? ` ${note.aria}` : ""}`
        );
      }
      const figures = span ? figuresFor(government) : { answer: null, readout: [] };
      answer.innerHTML = figures.answer ? figureHtml(figures.answer) : "";
      const captionText = [captionFor(government.id) ?? "", noteShown ? chartNoteCaption(t) : ""].filter(Boolean).join(" ");
      if (caption.textContent !== captionText) caption.textContent = captionText;
      writeLead(leadFor(government.id));
      const picked = geos.filter(geo => !AGGREGATES.includes(geo) && geo !== "IT").length;
      pickerNote.textContent =
        picked >= COUNTRY_SLOTS ? t`Puoi confrontare fino a ${COUNTRY_SLOTS} paesi oltre all’Italia: per aggiungerne un altro togline uno.` : "";
      pickerNote.hidden = picked < COUNTRY_SLOTS;
      // Il menu offre gli aggregati e i paesi non ancora nel grafico (finite le tinte, solo gli
      // aggregati); ognuno di quelli già nel grafico, Italia esclusa, è un pulsante che lo toglie.
      const offered = [...AGGREGATES, ...countries].filter(geo => !geos.includes(geo) && (AGGREGATES.includes(geo) || picked < COUNTRY_SLOTS));
      addGeo.innerHTML = `<option value="">${t`Scegli un paese`}</option>${offered.map(geo => `<option value="${geo}">${escapeHtml(geoLabel(geo))}</option>`).join("")}`;
      addGeo.disabled = !offered.length;
      added.innerHTML = geos
        .filter(geo => geo !== "IT")
        .map(
          geo =>
            `<button type="button" data-remove-geo="${geo}" aria-label="${escapeHtml(t`Togli ${geoLabel(geo)} dal grafico`)}">${escapeHtml(geoLabel(geo))} <span aria-hidden="true">×</span></button>`
        )
        .join("");
      // La tabella ha tutti i periodi, come li pubblica Eurostat (su /crescita l'indice 2015 = 100,
      // non quello ricalcolato): le righe del governo scelto sono marcate.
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
    select.addEventListener("change", () => {
      highlight = select.value;
      writeGovernment(highlight);
      render();
    });
    addGeo.addEventListener("change", () => {
      const geo = addGeo.value;
      if (!geo) return;
      geos = [...geos, geo];
      writeGeos();
      render();
      // Il menu viene riscritto: il fuoco resta lì, pronto per un altro paese.
      addGeo.focus({ preventScroll: true });
    });
    added.addEventListener("click", event => {
      const button = mustBe(event.target, Element, "[data-added]").closest("[data-remove-geo]");
      if (!button) return;
      const geo = must(mustBe(button, HTMLElement, "[data-remove-geo]").dataset["removeGeo"], "[data-remove-geo]");
      geos = geos.filter(item => item !== geo);
      writeGeos();
      render();
      // Il pulsante è sparito con il suo paese: il fuoco va al menu, non si perde in cima alla pagina.
      addGeo.focus({ preventScroll: true });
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
      // Il titolo della scheda è la domanda a cui risponde il grafico (D38); la domanda della pagina
      // sta già nel titolo della pagina.
      title: t`Di quanto è cresciuto il PIL con questo governo?`,
      rebase: true,
      // Un decimale sempre: senza il minimo la stessa colonna alternava "102" e "102,2" e le
      // unità finivano incolonnate sotto i decimi.
      format: value => one.format(value),
      axis: { unit: t`indice`, tick: value => tick.format(value), value: value => one.format(value) },
      // L'indice ricalcolato meno 100 è la variazione: 102,6 → «+2,6%».
      endValue: value => percentDelta(value - 100),
      // La didascalia dice come leggere l'indice con il numero vero dell'Italia: 102,6 vuol dire +2,6%.
      captionFor: governmentId => growthCaption(t, snapshot, governmentId),
      note: growthFallNote(t, noteTools, snapshot),
      methodNote: t`Il grafico prende l’indice del PIL di Eurostat (a prezzi costanti, destagionalizzato, 2015 = 100) e lo ricalcola dal portale perché ogni paese valga 100 nell’ultimo trimestre concluso prima dell’insediamento del governo scelto: così tutte le linee partono dallo stesso punto e la distanza da 100 è la crescita. In tabella i valori come li pubblica Eurostat.`,
      sourceName: t`Eurostat, conti nazionali trimestrali`,
      tableCaption: t`PIL a prezzi costanti, indice 2015 = 100, come pubblicato da Eurostat.`,
      comparisonEnd: span => span.end,
      // Le cifre escono dalla funzione che le scrive nell'HTML per la prima resa (growthFigures, con
      // scripts/build-leads.ts).
      figuresFor: government => growthFigures(t, locale, snapshot, government.id),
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
      title: t`Di quanto è cambiata la pressione fiscale con questo governo?`,
      rebase: false,
      format: percent,
      axis: { unit: t`% del PIL`, tick: value => tick.format(value), value: value => one.format(value) },
      endValue: percent,
      // Italia e UE-27 sugli stessi anni (D38): il grafico si ferma all'ultimo anno che hanno tutti e
      // due, e la didascalia lo dice, con l'anno italiano in più quando c'è.
      captionFor: governmentId => taxCaption(t, snapshot, governmentId),
      // La pressione fiscale è annuale e non ha un salto che stacchi dagli altri: nessuna nota.
      note: null,
      methodNote: t`È la pressione fiscale calcolata da Eurostat con regole uguali per tutti i paesi: il dato ISTAT può differire di qualche decimale. La differenza in punti fra l’ultimo anno concluso prima dell’insediamento e l’ultimo anno con i dati sia dell’Italia sia della UE-27 la calcola il portale.`,
      sourceName: t`Eurostat, entrate fiscali e contributive delle amministrazioni pubbliche`,
      tableCaption: t`Pressione fiscale, % del PIL.`,
      comparisonEnd: span => taxComparisonEnd(snapshot, span),
      // Le cifre escono dalla funzione che le scrive nell'HTML per la prima resa (taxFigures, con
      // scripts/build-leads.ts).
      figuresFor: government => taxFigures(t, locale, snapshot, government.id),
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
