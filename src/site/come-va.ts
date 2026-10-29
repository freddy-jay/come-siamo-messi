// Pagina "Come va l'Italia?" di /pressione-fiscale, con il governo scelto e il suo tratto nel grafico.
// Montato da app.js su [data-come-va="fisco"]. /crescita e /lavoro sono passate al modello A2 il 29
// ottobre 2026 e hanno il loro modulo (growth-page.ts e labour-page.ts, con i loro modelli).
// Dati: /data/come-va.json (Eurostat, fonte esterna a BDAP); la cronologia dei governi è la
// stessa di analyses.json. Regola della pagina: i livelli sono della fonte; l'attribuzione di un
// periodo a un governo e ogni variazione "durante il governo X" sono calcoli dichiarati del portale.

import { AGGREGATES } from "./europe-model.ts";
import {
  comeVaWords,
  governmentFor,
  governmentSpan,
  lastObservedIndex,
  taxCaption,
  taxComparisonEnd,
  taxFigures,
  taxLead,
  yearPeriod,
  type GovernmentSpan,
  type Lead,
  type Period
} from "./come-va-model.ts";
import type { CardFigure } from "./leads.ts";
import {
  axisLine,
  canvasFont,
  chartGrid,
  chartLine,
  chartTooltip,
  denseSeries,
  graphicHalo,
  noteMarks,
  pointSize,
  selectedPoint,
  seriesScale,
  valueAxis,
  type ValueAxisFormat,
  yearAxisLabel
} from "./chart-theme.ts";
import { chartNoteCaption, type ChartNote } from "./chart-notes.ts";
import { must, mustBe } from "./errors.ts";
import type { ComeVaSnapshot, Government, Translate } from "./types.ts";
import { echartsLibrary } from "./echarts.ts";
import { fillScrollTable, initChart, keepChartFitted } from "./chart-frame.ts";
import { escapeHtml } from "./text.ts";
import type { EChartsGraphicText, EChartsInstance, EChartsLabel, EChartsMarkPoint, EChartsMarkPointItem, EChartsSeries } from "./echarts.ts";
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

// ---------------------------------------------------------------------------
// Le forme di questa pagina
// ---------------------------------------------------------------------------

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

// Le serie per paese di /pressione-fiscale: qui interessa solo il campo che le contiene.
interface SeriesBlock {
  readonly series: Readonly<Record<string, readonly (number | null)[]>>;
}

// La scheda leggera di /pressione-fiscale (fino al 29 ottobre 2026 la usava anche /crescita, ora sul
// modello A2 in growth-page.ts): i dati, i testi e il modo di calcolare la risposta arrivano da chi la
// monta.
interface EuropeCardOptions {
  readonly block: SeriesBlock;
  readonly periods: readonly Period[];
  readonly annual: boolean;
  readonly title: string;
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

export function mountComeVa(root: Element, snapshot: ComeVaSnapshot, { t, locale }: MountComeVaOptions): void {
  const theme = must(themeModule, "theme.js: i colori del sito").siteTheme();
  const host = mustBe(root, HTMLElement, "[data-come-va]");
  // Al cambio di tema questa funzione viene richiamata da capo e riscrive host.innerHTML:
  // i grafici di prima restano vivi nel registro di ECharts, che li tiene per nodo finché
  // non li si butta. Stessa spazzata che fa playground.ts quando rifà il palco.
  host.querySelectorAll("[data-chart]").forEach(node => {
    if (node instanceof HTMLElement) echartsLibrary()?.getInstanceByDom(node)?.dispose();
  });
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
  const { one, tick, percent, periodLabel } = comeVaWords(t, locale);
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
  const tooltipBase = chartTooltip(theme, "axis");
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
  // Crescita e pressione fiscale: la scheda leggera (D38). Il grafico disegna solo il governo
  // scelto, dal suo punto zero all'ultimo periodo; l'Italia in evidenza, l’UE-27 grigia, gli altri
  // paesi si aggiungono dai dettagli.
  // ============================================================================================
  const europeCard = ({
    block,
    periods,
    annual,
    title,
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
    // Di partenza l'Italia e l’UE-27 (guida 04: gli altri paesi li aggiunge il lettore, fino a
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
      // Il valore disegnato, quello della fonte. Un paese senza il dato del punto zero non ha la linea.
      const valueAt = (geo: string, index: number): number | null => seriesOf(geo)[index] ?? null;
      if (chart && span) {
        chart.clear();
        const window = periods.slice(span.base, end + 1);
        const last = window.length - 1;
        const drawn = geos.filter(geo => valueAt(geo, span.base) != null);
        const lineOf = (geo: string): (number | null)[] => window.map((_, j) => valueAt(geo, span.base + j));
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
          // La linea dell'Italia è più spessa e passa sopra (z più alto); l’UE-27 è tratteggiata e
          // grigia, l'area euro punteggiata.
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
      // La tabella ha tutti i periodi, come li pubblica Eurostat: le righe del governo scelto sono marcate.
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

  if (page === "fisco") {
    const T = snapshot.taxes,
      periods = T.years.map(yearPeriod);
    europeCard({
      block: T,
      periods,
      annual: true,
      datasets: ["taxes"],
      title: t`Di quanto è cambiata la pressione fiscale con questo governo?`,
      format: percent,
      axis: { unit: t`% del PIL`, tick: value => tick.format(value), value: value => one.format(value) },
      endValue: percent,
      // Italia e UE-27 sugli stessi anni (D38): il grafico si ferma all'ultimo anno che hanno tutti e
      // due, e la didascalia lo dice, con l'anno italiano in più quando c'è.
      captionFor: governmentId => taxCaption(t, snapshot, governmentId),
      // La pressione fiscale è annuale e non ha un salto che stacchi dagli altri: nessuna nota.
      note: null,
      methodNote: t`È la pressione fiscale calcolata da Eurostat con regole uguali per tutti i paesi: il dato ISTAT può differire di qualche decimale. La differenza in punti fra l’ultimo anno concluso prima dell’insediamento e l’ultimo anno con i dati sia dell’Italia sia dell’UE-27 la calcola il portale.`,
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
