// Pagine "Come va l'Italia?": lavoro, crescita e pressione fiscale, con i governi in carica
// come fasce sullo sfondo del grafico. Montato da app.js su [data-come-va="lavoro|crescita|fisco"].
// Dati: /data/come-va.json (Eurostat, fonte esterna a BDAP); la cronologia dei governi è la
// stessa di analyses.json. Regola della pagina: i livelli sono della fonte; l'attribuzione di un
// periodo a un governo e ogni variazione "durante il governo X" sono calcoli dichiarati del portale.

// Le tinte dei paesi sono fisse (theme.countryColors: Germania, Francia, Spagna, Paesi Bassi),
// le stesse su ogni pagina; gli altri paesi prendono il tratto neutro degli aggregati. I colori
// stanno in theme.js, che li legge dal blocco :root di styles.css: theme.js ha bisogno del DOM,
// e questo file viene importato anche in Node (i test prendono da qui le funzioni pure sui
// governi), quindi si carica solo nel browser. Stesso guardiano di measureContext qui sotto.
import { AGGREGATES } from "./europe-model.ts";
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
import type { ComeVaSnapshot, Government, Translate } from "./types.ts";
import type { Theme } from "./theme.ts";
import { echartsLibrary } from "./echarts.ts";
import { escapeHtml, numberFormat } from "./text.ts";
import type { NumberFormat } from "./text.ts";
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
// «Condividi» nel piede della scheda usa sharePage del sito (navigator.share, o la copia con
// «Link copiato» sul pulsante): nav.ts tocca il documento, quindi si carica come theme.ts.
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

// Le due tessere numeriche sopra il grafico: la riga di confine fonte/inferenza e il markup.
// Una cifra della scheda condivisa: etichetta (chi, quando), cifra, riga sotto (calcolo, anni).
// La risposta della scheda è una sola, in testa; le altre sono cifre di contorno, in inchiostro.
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
  readonly leadFor: (government: Government, span: GovernmentSpan) => Lead | null;
  readonly baseline?: Baseline | null | undefined;
}

// La frase d'apertura in due parti, come su /pensioni: la risposta sull'Italia in grassetto, il
// confronto con la UE-27 dopo, in tondo.
interface Lead {
  readonly answer: string;
  readonly more: string;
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
const DAY = 864e5;
const date = (text: string): number => Date.parse(`${text}T00:00:00Z`);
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
// L'ultimo periodo pubblicato di una serie, fino a end (−1 se non ce n'è). Le serie dei paesi non
// finiscono insieme: la pressione fiscale italiana ha già il 2025, la UE-27 si ferma al 2024.
// Ogni paese arriva al suo ultimo dato e la tessera ne dice gli anni: tagliare tutti all'ultimo
// anno comune toglieva dalla risposta il dato italiano più recente (42,4% nel 2024 invece di
// 43,1% nel 2025). test/come-va.test.ts lo tiene fermo.
export function lastObservedIndex(values: readonly (number | null)[], end: number): number {
  let index = end;
  while (index >= 0 && values[index] == null) index -= 1;
  return index;
}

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
  // Le scelte del lettore stanno nell'indirizzo (D30): ?governo=, ?vista= su /lavoro, ?paesi= su
  // /crescita e /pressione-fiscale. Al cambio di tema app.ts rimonta la pagina da capo, e senza
  // l'indirizzo il governo scelto tornava quello in carica (SITO-13); così anche un link condiviso
  // apre la scheda con la stessa scelta. Un valore uguale a quello di partenza esce dall'indirizzo.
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
  const number = (digits = 1): NumberFormat => numberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const one = number(1),
    whole = number(0),
    // Le tacche: interi quando lo sono, un decimale quando serve ("97,5", mai "97.5").
    tick = numberFormat(locale, { maximumFractionDigits: 1 });
  const sign = (value: number): string => (value > 0 ? "+" : value < 0 ? "−" : "±");
  const people = (value: number): string =>
    Math.abs(value) >= 1000 ? t`${one.format(Math.abs(value) / 1000)}\u00a0mln` : t`${whole.format(Math.abs(value))}\u00a0mila`;
  const peopleDelta = (value: number): string => `${sign(value)}${people(value)}`;
  const axisPeople = (value: number): string => (Math.abs(value) >= 1000 ? t`${tick.format(value / 1000)}\u00a0mln` : t`${whole.format(value)}\u00a0mila`);
  const percent = (value: number): string => `${one.format(value)}%`;
  const percentDelta = (value: number): string => `${sign(value)}${one.format(Math.abs(value))}%`;
  const periodLabel = (period: Period): string => (period.quarter ? t`T${period.quarter} ${period.year}` : String(period.year));
  // «T3 2022» spiegato la prima volta che si incontra, nella frase d'apertura: chi non legge le
  // statistiche non sa che T vuol dire trimestre. Le altre occorrenze restano brevi.
  const glossedPeriod = (period: Period): string => {
    switch (period.quarter) {
      case 1:
        return t`${periodLabel(period)} (il primo trimestre, da gennaio a marzo)`;
      case 2:
        return t`${periodLabel(period)} (il secondo trimestre, da aprile a giugno)`;
      case 3:
        return t`${periodLabel(period)} (il terzo trimestre, da luglio a settembre)`;
      case 4:
        return t`${periodLabel(period)} (il quarto trimestre, da ottobre a dicembre)`;
      // Le serie annuali (null) non hanno trimestre da spiegare.
      case null:
      default:
        return periodLabel(period);
    }
  };
  // «dal 41,7%», «dall’8%», «dallo 0,9%», e così «al»: l'articolo segue la pronuncia del numero,
  // come ofArticle qui sotto. In inglese resta il numero e la preposizione sta nella traduzione.
  const elided = (value: number): "o" | "elided" | "plain" => {
    const n = Math.floor(Math.abs(value));
    if (n === 0) return "o";
    return n === 1 || n === 8 || n === 11 || (n >= 80 && n <= 89) || (n >= 800 && n <= 899) ? "elided" : "plain";
  };
  const fromPercent = (value: number): string => {
    if (!locale.startsWith("it")) return percent(value);
    const kind = elided(value);
    return `${kind === "o" ? "dallo " : kind === "elided" ? "dall’" : "dal "}${percent(value)}`;
  };
  const toPercent = (value: number): string => {
    if (!locale.startsWith("it")) return percent(value);
    const kind = elided(value);
    return `${kind === "o" ? "allo " : kind === "elided" ? "all’" : "al "}${percent(value)}`;
  };
  const governmentName = (government: Government): string => t`governo ${government.name}`;
  // L'articolo davanti a un numero segue la pronuncia ("dello 0,9%", "dell'8%", "del 12%"); la
  // traduzione inglese lascia cadere il segnaposto.
  const ofArticle = (value: number): string => {
    if (!locale.startsWith("it")) return "";
    const kind = elided(value);
    return kind === "o" ? "dello " : kind === "elided" ? "dell’" : "del ";
  };
  const regionNames = new Intl.DisplayNames([locale], { type: "region" });
  const geoLabel = (geo: string): string =>
    geo === "EU27_2020" ? t`UE-27` : geo === "EA21" ? t`Area euro` : must(regionNames.of(geo === "EL" ? "GR" : geo), `nome del paese ${geo}`);
  const lead = document.querySelector("[data-come-va-lead]");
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
  // La tabella dei valori scorre di lato sul telefono: data-more accende la sfumatura sul bordo
  // destro (styles.css) finché c'è altro da vedere, e la spegne quando si arriva in fondo. Le
  // righe della tabella hanno un fondo pieno, quindi un'ombra disegnata sotto non si vedeva.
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
    charts.push({ ...item, node });
    const fit = (): void => {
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
    }
    setTimeout(() => {
      if (node.isConnected) fit();
    }, 0);
  };

  const shared = {
    // Niente freccia bidirezionale: nel resto del sito annuncia il trascinamento per confrontare
    // due anni, qui il gesto è un tocco secco su una fascia e la freccia prometteva altro.
    hint: `<p class="analysis-play-hint">${t`Puoi anche toccare una fascia del grafico per evidenziare quel governo.`}</p>`,
    // La tendina dei governi è un campo del sito (FieldBox): etichetta dentro il riquadro.
    select: (key: string): string => `<label class="field-box"><span>${t`Evidenzia un governo`}</span><select data-government="${key}"></select></label>`,
    // La tabella scorre di lato nel suo riquadro quando non entra (D32): il riquadro è una regione
    // con un nome, raggiungibile da tastiera, e sfuma sul bordo finché c'è altro da vedere.
    table: `<div class="europe-table-scroll" data-table role="region" tabindex="0" aria-label="${t`Tabella dei valori, scorre se non entra`}"></div>`,
    // Il piede della scheda condivisa (D36): il confine sempre visibile, «Metodo e limiti» da
    // aprire, la fonte con il nome del dataset, «Condividi».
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
  // Le cifre della scheda: la risposta in testa (primario, --type-answer) e quelle di contorno
  // sotto il grafico, impilate come etichetta, cifra e riga di calcolo.
  const figureHtml = (item: CardFigure): string =>
    `<div><span>${escapeHtml(item.label)}</span><b>${escapeHtml(item.figure)}</b><small>${escapeHtml(item.caption)}</small></div>`;
  const bindShare = (): void => {
    const button = host.querySelector("[data-share]");
    if (!(button instanceof HTMLButtonElement)) return;
    button.addEventListener("click", () => {
      must(navModule, "nav.js: la condivisione del sito").sharePage(window.location.href, button);
    });
  };
  // I nomi alla fine delle linee, dall'alto in basso, mai uno sopra l'altro: se due linee finiscono
  // vicine i nomi si scostano di una riga, restando dentro l'area del grafico.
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
  // Il punto scelto (D31): il periodo a cui si riferisce la risposta, disegnato come segno e non
  // come simbolo della serie, così resta anche quando ECharts sfoltisce i punti sui grafici stretti.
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
    // La scheda condivisa del sito (D26), come su /pensioni: la domanda e una risposta sola in
    // testa (gli occupati), poi il grafico con i suoi comandi sotto, le altre due misure come cifre
    // di contorno, il piede con confine, metodo, fonte e «Condividi». Nessun occhiello dentro la
    // scheda e nessuna legenda a soli colori: i tre pannelli portano il proprio nome, e nella vista
    // per governo il nome sta alla fine di ogni linea.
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
        <details class="europe-history-details"><summary>${t`Apri tutti i valori (${periods.length} trimestri, dal ${must(periods[0], "primo trimestre").year})`}</summary>${shared.table}</details>
      </div>
      <div class="playground-readout" data-values></div>
      ${shared.foot(
        ["employed", "unemployed", "inactive"],
        t`Occupati (15–64 anni) e disoccupati (15–74 anni) sono destagionalizzati: Eurostat toglie l’effetto delle stagioni. Gli inattivi (15–64 anni) no, perché la serie destagionalizzata non è pubblicata. Sono le serie trimestrali di Eurostat, non i dati mensili ISTAT citati dai giornali: i totali possono differire di qualche decina di migliaia.`,
        t`Le variazioni “durante il governo” sono calcolate dal portale come differenza tra l’ultimo trimestre attribuito al governo e l’ultimo trimestre concluso prima del suo insediamento.`,
        t`Eurostat, indagine sulle forze di lavoro`
      )}
    </article>`;
    bindShare();
    const chartNode = mustBe(host.querySelector("[data-chart]"), HTMLElement, "[data-chart]"),
      select = mustBe(host.querySelector("[data-government]"), HTMLSelectElement, "[data-government]"),
      values = mustBe(host.querySelector("[data-values]"), HTMLElement, "[data-values]"),
      answer = mustBe(host.querySelector("[data-answer]"), HTMLElement, "[data-answer]"),
      note = mustBe(host.querySelector("[data-note]"), HTMLElement, "[data-note]"),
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
      if (!chart) return;
      const government = must(
          governments.find(item => item.id === highlight),
          "governo evidenziato"
        ),
        span = governmentSpan(governments, periods, government);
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
        note.textContent = t`Tre scale diverse: ogni pannello si adatta ai propri numeri, così si vede il movimento e non il totale. Per lo stesso motivo le pendenze non si confrontano da un pannello all’altro.`;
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
        note.textContent = t`Ogni governo riparte da zero: la linea dice quante persone in più o in meno rispetto all’ultimo trimestre prima dell’insediamento. Per disoccupati e inattivi una linea che scende vuol dire meno persone in quella condizione.`;
      }
      const when = span ? t`dal ${periodLabel(must(periods[span.base], "punto zero"))} al ${periodLabel(must(periods[span.end], "ultimo periodo"))}` : "";
      // La risposta della scheda è una sola, gli occupati; disoccupati e inattivi sono cifre di
      // contorno sotto il grafico. Accanto al numero assoluto la variazione in percentuale: +987
      // mila occupati e −804 mila disoccupati sembrano confrontabili, ma valgono +4,4% e −39,1% di
      // due basi molto diverse. Le basi sono sempre positive, quindi la percentuale è lecita. Il
      // confine fonte/inferenza sta nella riga sotto ogni cifra: i livelli sono di Eurostat,
      // l'attribuzione dei trimestri a un governo e le differenze le calcola il portale.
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
      if (lead && span) {
        const delta = (key: LabourKey): number => must(L[key][span.end], `${key} all'ultimo periodo`) - must(L[key][span.base], `${key} al punto zero`);
        const say = (value: number, more: (n: string) => string, less: (n: string) => string, same: string): string =>
          value > 0 ? more(people(value)) : value < 0 ? less(people(value)) : same;
        const range = t`dal ${glossedPeriod(must(periods[span.base], "punto zero"))} al ${periodLabel(must(periods[span.end], "ultimo periodo"))}`;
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
        // In grassetto, come la risposta in testa a /pensioni: la frase è la risposta della pagina.
        lead.innerHTML = `<b>${escapeHtml(t`Con il ${governmentName(government)}, ${range}, gli occupati sono ${employed}, i disoccupati ${unemployed} e gli inattivi ${inactive}.`)}</b>`;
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
      table.innerHTML = `<table class="europe-table"><caption>${caption}</caption><thead><tr><th scope="col">${t`Trimestre`}</th><th scope="col">${t`Governo`}</th>${MEASURES.map(([, name]) => `<th scope="col">${name}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table>`;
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
    // Una tinta per paese, la stessa su ogni pagina (D22): Germania, Francia, Spagna e Paesi Bassi
    // hanno la loro (theme.countryColors), l'Italia l'azzurro Blu Italia, gli aggregati (UE-27, area
    // euro) il grigio, distinti dal tratto. Un altro paese aggiunto dal lettore prende il grigio
    // neutro, mai la tinta di un paese fisso: prima la prendeva dal posto libero, e la Grecia su
    // /crescita poteva essere viola come la Germania su /europa. Il nome alla fine della linea dice
    // comunque quale linea è quale.
    const colorOf = (geo: string): string =>
      geo === "IT" ? theme.italyBlue : geo === "DE" || geo === "FR" || geo === "ES" || geo === "NL" ? theme.countryColors[geo] : theme.aggregateGrey;
    const countries = snapshot.geographies.filter(geo => !AGGREGATES.includes(geo)).sort((a, b) => geoLabel(a).localeCompare(geoLabel(b), locale));
    // La scheda condivisa del sito (D26): la domanda e la risposta sull'Italia in testa, con la
    // glossa del PIL o della pressione fiscale sotto (al primo incontro con la parola, sopra il
    // grafico); poi il grafico con i nomi alla fine delle linee, le pastiglie che accendono e
    // spengono le linee, i comandi; la UE-27 come cifra di contorno; il piede del sito.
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
        <details class="europe-history-details"><summary>${annual ? t`Apri tutti i valori (${periods.length} anni, dal ${must(periods[0], "primo periodo").year})` : t`Apri tutti i valori (${periods.length} trimestri, dal ${must(periods[0], "primo periodo").year})`}</summary>${shared.table}<p class="come-va-note" data-table-note></p></details>
      </div>
      <div class="playground-readout" data-values></div>
      ${shared.foot(datasets, boundary, methodNote, sourceName)}
    </article>`;
    bindShare();
    const chartNode = mustBe(host.querySelector("[data-chart]"), HTMLElement, "[data-chart]"),
      select = mustBe(host.querySelector("[data-government]"), HTMLSelectElement, "[data-government]"),
      values = mustBe(host.querySelector("[data-values]"), HTMLElement, "[data-values]"),
      answer = mustBe(host.querySelector("[data-answer]"), HTMLElement, "[data-answer]"),
      legend = mustBe(host.querySelector("[data-legend]"), HTMLElement, "[data-legend]"),
      picker = mustBe(host.querySelector("[data-picker]"), HTMLElement, "[data-picker]"),
      pickerNote = mustBe(host.querySelector("[data-picker-note]"), HTMLElement, "[data-picker-note]"),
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
        // I nomi alla fine delle linee, all'altezza dell'ultimo dato di ogni paese, sul bordo destro
        // dell'area del grafico: le serie non finiscono tutte nello stesso periodo.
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
      // Una risposta sola in testa, l'Italia; la UE-27 è una cifra di contorno in inchiostro. Il
      // nome del paese dice di quale linea si parla. shown dice se la linea di quel paese è
      // davvero nel grafico: le cifre parlano di Italia e UE-27 anche quando la pastiglia le ha
      // spente, e senza avviso restava a schermo un numero senza la linea corrispondente.
      const shown = (geo: string): boolean => geos.includes(geo) && !hidden.has(geo);
      const figures = span ? figuresFor(government, span, shown) : { answer: null, readout: [] };
      answer.innerHTML = figures.answer ? figureHtml(figures.answer) : "";
      values.innerHTML = figures.readout.map(figureHtml).join("");
      const opening = span ? leadFor(government, span) : null;
      if (lead && opening) lead.innerHTML = `<b>${escapeHtml(opening.answer)}</b>${opening.more ? ` ${escapeHtml(opening.more)}` : ""}`;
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
      // Un dato che manca dice perché (SITO-36): in coda alla serie è un periodo che Eurostat non
      // ha ancora pubblicato per quel paese (la pressione fiscale 2025 c'è per l'Italia, non per la
      // UE-27); prima della serie è un periodo che Eurostat non pubblica per quel paese.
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
    const change = (geo: string, span: GovernmentSpan): GdpChange | null => {
      const values = must(G.series[geo], `serie del PIL del paese ${geo}`);
      const end = lastObservedIndex(values, span.end),
        base = values[span.base];
      return end >= 0 && base != null ? { value: (must(values[end], `PIL del paese ${geo}`) / base - 1) * 100, end } : null;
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
      // Il titolo della scheda dice che cosa mostra il grafico: la domanda della pagina sta già
      // nel titolo della pagina, e ripeterla qui la faceva leggere due volte di fila.
      title: t`Quanto è cresciuto il PIL dal 2000?`,
      // La glossa del PIL sta al primo incontro, sotto il titolo: prima compariva quattro volte
      // prima di essere spiegata, e la spiegazione stava seicento pixel più in basso.
      chartLabel: t`Il PIL (prodotto interno lordo: il valore di tutto ciò che un paese produce in un anno) è a prezzi costanti, cioè senza l’effetto dell’inflazione. Indice: 2015 = 100, sopra 100 l’economia è più grande che nel 2015.`,
      // Un decimale sempre: senza il minimo la stessa colonna alternava "102" e "102,2" e le
      // unità finivano incolonnate sotto i decimi.
      format: value => one.format(value),
      axisFormat: value => tick.format(value),
      baseline: { value: 100, label: t`2015 = 100` },
      boundary: t`L’indice del PIL è quello pubblicato da Eurostat, a prezzi costanti e destagionalizzato, con il 2015 fissato a 100. La cronologia dei governi del portale parte da giugno 2001: i periodi precedenti restano senza fascia e, in tabella, senza governo.`,
      methodNote: t`La percentuale accanto al governo è calcolata dal portale tra l’ultimo trimestre concluso prima dell’insediamento e l’ultimo trimestre attribuito al governo.`,
      sourceName: t`Eurostat, conti nazionali trimestrali`,
      tableCaption: t`PIL a prezzi costanti, indice 2015 = 100.`,
      // La risposta è l'Italia; la UE-27 è la cifra di contorno, con il suo periodo: se la serie
      // europea finisce in un altro trimestre, il periodo lo dice invece di far passare per stesso
      // periodo un confronto sbilanciato.
      figuresFor: (government, span, shown) => {
        const it = change("IT", span),
          eu = change("EU27_2020", span);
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
      leadFor: (government, span) => {
        const it = change("IT", span),
          eu = change("EU27_2020", span);
        if (!it) return null;
        const range = t`dal ${glossedPeriod(must(periods[span.base], "punto zero"))} al ${periodLabel(must(periods[it.end], "ultimo periodo"))}`;
        const sentence = t`${range}, con il ${governmentName(government)}, il PIL italiano ${grew(it.value)}.`;
        // Se la serie europea finisce in un altro trimestre lo si dice: la stessa frase farebbe
        // passare per stesso periodo un confronto sbilanciato.
        const more = !eu
          ? ""
          : eu.end === it.end
            ? t`Nello stesso periodo la media UE-27 ${grewF(eu.value)}.`
            : t`La media UE-27, fino al ${periodLabel(must(periods[eu.end], "ultimo periodo UE"))}, ${grewF(eu.value)}.`;
        return { answer: `${sentence.charAt(0).toLocaleUpperCase(locale)}${sentence.slice(1)}`, more };
      }
    });
  }

  if (page === "fisco") {
    const T = snapshot.taxes,
      periods = T.years.map(yearPeriod);
    const between = (geo: string, span: GovernmentSpan): TaxChange | null => {
      const values = must(T.series[geo], `serie della pressione fiscale del paese ${geo}`);
      const end = lastObservedIndex(values, span.end),
        base = values[span.base];
      return end >= span.base && base != null ? { from: base, to: must(values[end], `pressione fiscale del paese ${geo}`), end } : null;
    };
    europeCard({
      block: T,
      periods,
      annual: true,
      datasets: ["taxes"],
      title: t`Com’è cambiata la pressione fiscale dal 1995?`,
      chartLabel: t`Pressione fiscale: tutte le tasse e i contributi sociali incassati, divisi per il PIL (prodotto interno lordo: il valore di tutto ciò che il paese produce in un anno).`,
      format: percent,
      axisFormat: value => `${tick.format(value)}%`,
      boundary: t`È la pressione fiscale come la calcola Eurostat per tutti i paesi con le stesse regole; il dato ISTAT usato nei documenti del governo italiano può differire di qualche decimale. La cronologia dei governi del portale parte da giugno 2001: i periodi precedenti restano senza fascia e, in tabella, senza governo.`,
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
          .map(geo => ({ geo, item: between(geo, span) }))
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
      leadFor: (government, span) => {
        const it = between("IT", span),
          eu = between("EU27_2020", span);
        if (!it) return null;
        const diff = it.to - it.from;
        const move =
          diff > 0
            ? t`${one.format(Math.abs(diff))}\u00a0punti percentuali in più`
            : diff < 0
              ? t`${one.format(Math.abs(diff))}\u00a0punti percentuali in meno`
              : t`invariata`;
        const startYear = must(periods[span.base], "punto zero").year;
        return {
          answer: t`Con il ${governmentName(government)} la pressione fiscale è passata ${fromPercent(it.from)} del ${startYear} ${toPercent(it.to)} del ${must(periods[it.end], "ultimo anno").year}: ${move}.`,
          more: eu
            ? t`Nella UE-27 è passata ${fromPercent(eu.from)} del ${startYear} ${toPercent(eu.to)} del ${must(periods[eu.end], "ultimo anno").year}.`
            : ""
        };
      }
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
