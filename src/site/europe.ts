// Il modello puro sta in europe-model.ts, i colori in theme.ts (letti dal :root di styles.css);
// la versione (?v=) è quella con cui è stato caricato questo file.
import {
  COUNTRIES,
  AGGREGATES,
  FUNCTIONS,
  observation,
  availableYears,
  historyYears,
  historyExtremes,
  ranking,
  featuredCountries,
  fixedCountryColors
} from "./europe-model.ts";
import { europeRankingCaption, europeMetricNames, europeUnitNames, europeValueFormatter } from "./europe-lead.ts";
import type { EuropeChartMetric, EuropeDisplayUnit, EuropeRankedRow } from "./europe-model.ts";
import { siteTheme } from "./theme.ts";
import {
  axisLine,
  axisTicks,
  barRadius,
  barThickness,
  timeChartGrid,
  timeAxisName,
  chartLine,
  chartName,
  chartNumber,
  chartTooltip,
  denseSeries,
  flaggedPoint,
  labelChip,
  pointSize,
  referenceLine,
  seriesScale,
  textHalo,
  valueAxis,
  type ValueAxisFormat,
  yearAxisLabel,
  yearLabels
} from "./chart-theme.ts";
import { must, mustBe, PortalError } from "./errors.ts";
import { echartsLibrary, echartsReady } from "./echarts.ts";
import { escapeHtml, numberFormat } from "./text.ts";
import { sharePage } from "./app/nav.ts";
import type { EChartsGraphicRect, EChartsInstance, EChartsOption, EChartsSeries } from "./echarts.ts";
import type { Theme } from "./theme.ts";
import type { EuropeMetric, EuropeObservation, EuropeWireSnapshot, Translate } from "./types.ts";
import { decodeEuropeSnapshot } from "./europe-wire.ts";

// ---------------------------------------------------------------------------
// Gli insiemi chiusi della pagina
// ---------------------------------------------------------------------------

// Le tre misure del menu: sono le stesse di EuropeDisplayUnit e servono anche a controllare il
// valore che torna dal menu.
const DISPLAY_UNITS = ["gdp", "spending", "perCapita"] as const satisfies readonly EuropeDisplayUnit[];

// Lo stato della scheda. Vive dentro mountEuropeComparison, una copia per ogni pagina montata:
// non è stato di modulo, quindi non passa da AppContext.
interface EuropeState {
  metric: EuropeChartMetric;
  unit: EuropeDisplayUnit;
  readonly aggregate: string;
  year: number | null;
  // I paesi della serie storica scelti dal lettore; null = quelli di partenza (Italia e UE-27).
  historyGeos: string[] | null;
}

// Le due cose che la pagina passa al modulo: la funzione di traduzione e la lingua con cui si
// formattano numeri, date e nomi dei paesi.
export interface EuropeComparisonOptions {
  readonly t: Translate;
  readonly locale: string;
}

// ---------------------------------------------------------------------------
// ECharts, per quello che serve qui
// ---------------------------------------------------------------------------
// Le forme della libreria stanno tutte in src/site/echarts.ts, una volta sola per tutto il
// sito. Qui restano soltanto i parametri che i formatter di questa pagina ricevono: nel tipo
// condiviso sono dichiarati never proprio perché ogni grafico ne riceve uno diverso.

// Un elemento del tooltip ad "axis": una serie, il suo pallino e il punto che sta sull'anno.
interface EuropeTooltipParam {
  readonly seriesName: string;
  readonly marker?: string | undefined;
  readonly axisValue?: string | undefined;
  readonly data?: EuropeObservation | undefined;
}

// Il tassello toccato, nel tooltip a "item" e nelle etichette dei valori.
interface EuropeIndexParam {
  readonly dataIndex: number;
}

interface EuropeValueParam {
  readonly dataIndex: number;
  readonly value: number;
}

// ---------------------------------------------------------------------------
// Testo e numeri
// ---------------------------------------------------------------------------

// Un valore vale solo se c'è ed è finito, come in europe-model.ts.
const isFiniteNumber = (value: number | null): value is number => Number.isFinite(value);

// Il valore che torna da un menu deve stare nell'insieme chiuso che ha riempito il menu: se non
// c'è ci si ferma qui, invece di scrivere nello stato una voce che nessuna scheda sa disegnare.
function pick<Value extends string>(values: readonly Value[], value: string, what: string): Value {
  const found = values.find(item => item === value);
  if (found === undefined) throw new PortalError(`Valore inatteso per ${what}: ${value}`);
  return found;
}

// Le funzioni di spesa COFOG sono tutte voci del menu: il filtro non toglie mai niente, serve a
// dire ai tipi che le due serie di popolazione non passano di qui.
const isChartMetric = (metric: EuropeMetric): metric is EuropeChartMetric => metric !== "populationAverage" && metric !== "populationJanuary";

export function mountEuropeComparison(root: HTMLElement, wire: EuropeWireSnapshot, { t, locale }: EuropeComparisonOptions): () => void {
  // europe.json viaggia compatto (europe-wire.ts): qui torna alla forma che il modello legge.
  const snapshot = decodeEuropeSnapshot(wire);
  const full = root.dataset["europe"] !== "debt";
  const state: EuropeState = { metric: "debt", unit: "gdp", aggregate: "EU27_2020", year: null, historyGeos: null };
  const names = new Intl.DisplayNames([locale], { type: "region" });
  const metricNames = europeMetricNames(t);
  const chartMetrics: readonly EuropeChartMetric[] = ["debt", "pensions", ...FUNCTIONS.filter(isChartMetric)];
  // Un link condiviso da /europa porta voce, misura e anno (D30). Dentro /debito-pubblico il
  // confronto non legge e non scrive l'indirizzo: lì ?anno è delle schede del debito.
  if (full) {
    const asked = new URLSearchParams(window.location.search);
    const askedMetric = chartMetrics.find(metric => metric === asked.get("voce"));
    if (askedMetric !== undefined) state.metric = askedMetric;
    const askedUnit = DISPLAY_UNITS.find(unit => unit === asked.get("misura"));
    if (askedUnit !== undefined) state.unit = askedUnit;
    const askedYear = Number(asked.get("anno"));
    if (Number.isInteger(askedYear) && askedYear > 0) state.year = askedYear;
  }
  // I colori stanno in theme.ts e la regola in europe-model.ts (fixedCountryColors): Germania,
  // Francia, Spagna e Paesi Bassi hanno la loro tinta, la stessa delle pagine "Come va l'Italia?";
  // gli altri paesi sono grigi e portano il nome in fondo alla linea; l'Italia è l'unica azzurra.
  // Oltre quattro paesi le caselle in eccesso si disattivano (D22: l'Italia più quattro).
  let historyColors = new Map<string, string>();
  const historyPalette = siteTheme().countryPalette;
  const historyColor = (geo: string): string =>
    geo === "IT" ? siteTheme().italyBlue : AGGREGATES.includes(geo) ? siteTheme().aggregateGrey : (historyColors.get(geo) ?? siteTheme().aggregateGrey);
  const units = europeUnitNames(t);
  const label = (geo: string): string => {
    if (!AGGREGATES.includes(geo)) return must(names.of(geo === "EL" ? "GR" : geo), `nome del paese ${geo}`);
    const description = must(snapshot.geographies[geo], `descrizione dell'aggregato ${geo}`);
    const parts = /(\d+) countries.*?(\d{4})/.exec(description);
    if (!parts) return description;
    return geo === "EU27_2020" ? t`UE-${parts[1]}` : t`Area euro (${parts[1]} paesi, dal ${parts[2]})`;
  };
  const flags = (code: string): string => {
    const words: Readonly<Record<string, string>> = {
      p: t`provvisorio`,
      b: t`interruzione di serie`,
      e: t`stimato`,
      c: t`riservato`,
      m: t`mancante`,
      d: t`definizione diversa`,
      u: t`bassa affidabilità`
    };
    return [...new Set(code.replaceAll(" ", ""))].map(flag => words[flag] ?? `${t`Segnalazione Eurostat`}: ${flag}`).join(", ");
  };
  // I formattatori, costruiti una volta per montaggio: costruirne uno a ogni cifra voleva dire un
  // Intl.NumberFormat per ogni riga, cella, tacca ed etichetta a ogni disegno (oltre duecento).
  // Euro per abitante interi, quote con un decimale (europeValueFormatter, condiviso con la frase
  // d'apertura).
  const whole = numberFormat(locale, { minimumFractionDigits: 0, maximumFractionDigits: 0 });
  const valueFormat = europeValueFormatter(t, locale);
  const format = (value: number | null, unit: EuropeDisplayUnit = state.unit): string => valueFormat(value, unit);
  // Sull'asse della serie storica i numeri interi, nudi, con l'unità una volta in cima: i decimali
  // restano nelle etichette e nelle tabelle.
  const axisUnits: Readonly<Record<EuropeDisplayUnit, string>> = { gdp: t`% del PIL`, spending: t`% della spesa`, perCapita: t`€ per abitante` };
  const historyAxis = (): ValueAxisFormat => ({ unit: axisUnits[state.unit], tick: value => whole.format(value), value: value => format(value) });
  // Le sigle della fonte, una sola volta e in ordine: "pb" diventa "[b][p]" -> in tabella si legge
  // "[bp]" e la legenda sotto la tabella traduce ogni lettera.
  const flagCodes = (code: string): string[] => [...new Set(code.replaceAll(" ", ""))].sort();
  // Nelle tabelle la segnalazione sta nella sigla breve fra parentesi quadre, come sulle barre: la
  // parola per esteso dentro la cella spostava il numero e rompeva l'incolonnamento della colonna.
  // Nel riquadro della risposta resta per esteso, perché lì non c'è nessuna colonna da tenere
  // dritta. Stessa cosa per i buchi: "n.d." in tabella, "Non disponibile" nel riquadro.
  const showCell = (cell: EuropeObservation, unit: EuropeDisplayUnit = state.unit, short = false): string => {
    const text = escapeHtml(short && !Number.isFinite(cell.value) ? t`n.d.` : format(cell.value, unit));
    if (!cell.flag) return text;
    const long = escapeHtml(flags(cell.flag));
    return `${text} <abbr class="europe-flag" title="${long}" aria-label="${long}">${short ? `[${escapeHtml(flagCodes(cell.flag).join(""))}]` : long}</abbr>`;
  };
  // La legenda delle sole segnalazioni presenti in quello che si sta guardando.
  const flagLegend = (cells: readonly EuropeObservation[]): string =>
    [...new Set(cells.filter(cell => cell.flag).flatMap(cell => flagCodes(cell.flag)))]
      .sort()
      .map(code => `[${code}]: ${flags(code)}`)
      .join(" · ");
  const sourceCodes = (): string[] => (state.metric === "debt" ? ["gov_10dd_edpt1"] : state.metric === "pensions" ? ["spr_exp_pens"] : ["gov_10a_exp"]);
  const codeLink = (code: string): string =>
    `<a href="https://ec.europa.eu/eurostat/databrowser/view/${code}/default/table?lang=${locale.startsWith("it") ? "it" : "en"}" target="_blank" rel="noreferrer">${code} <span aria-hidden="true">↗</span></a>`;
  // Le serie dello snapshot dietro la scelta del lettore (voce e misura, più la popolazione per gli
  // euro per abitante): servono alla riga della fonte, con la data di aggiornamento, e al metodo.
  const selectedSourceIds = (): string[] => [
    state.metric === "debt"
      ? `debt_${state.unit === "gdp" ? "PC_GDP" : "MIO_EUR"}`
      : state.metric === "pensions"
        ? `pensions_${state.unit === "gdp" ? "PC_GDP" : "MIO_EUR"}`
        : `spending_${state.unit === "gdp" ? "PC_GDP" : state.unit === "spending" ? "PC_TOT" : "MIO_EUR"}`,
    ...(state.unit === "perCapita" ? [state.metric === "debt" ? "populationJanuary" : "populationAverage"] : [])
  ];
  const longDate = (value: string): string => new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(new Date(value));
  // La riga della fonte nei dettagli (guida 04): il codice del dataset con il link e la data di
  // aggiornamento della serie disegnata.
  const panelSource = (): string => {
    const updated = snapshot.source.datasets.find(source => source.id === must(selectedSourceIds()[0], "serie della scelta"))?.updated;
    return `${escapeHtml(t`Fonte: Eurostat`)} · ${sourceCodes().map(codeLink).join(" · ")}${updated ? ` · ${escapeHtml(t`aggiornato il ${longDate(updated)}`)}` : ""}${state.unit === "perCapita" ? ` · ${escapeHtml(t`importo per abitante: calcolo del portale`)}` : ""}`;
  };
  const option = (value: string | number, name: string | number): string => `<option value="${escapeHtml(value)}">${escapeHtml(name)}</option>`;
  const panelId = root.id || "europe";
  const metricOptions = [...chartMetrics]
    .sort((a, b) => metricNames[a].localeCompare(metricNames[b], locale))
    .map(metric => option(metric, metricNames[metric]))
    .join("");
  // Le misure sono tre: pillole del design system (.view-switch), non un menu a tendina, perché
  // un menu nasconde le scelte e tre scelte stanno in vista. Stanno nei dettagli (D38): sopra le
  // barre resta un comando solo, la voce.
  const unitButtons: Record<EuropeDisplayUnit, string> = { gdp: t`% del PIL`, spending: t`% della spesa`, perCapita: t`€ per abitante` };
  // Tutto sta dentro un contenitore nuovo a ogni montaggio, come su /regioni: al cambio di tema
  // app.ts rimonta il confronto sullo stesso [data-europe], e gli ascoltatori appesi al riquadro
  // restavano vivi. Il montaggio di prima rispondeva ancora ai menu e riscriveva il suo stato (la
  // misura, l'anno) nei menu nuovi. Appesi al contenitore, escono dal DOM con lui.
  const host = document.createElement("div");
  root.replaceChildren(host);
  // La classifica è una scheda leggera (D38): la domanda e, su /europa, un comando solo (la voce),
  // le barre con la cifra accanto a ogni paese, una riga di didascalia; anno, misura, tabella,
  // metodo, fonte e Condividi dentro «Dettagli, metodo e fonte». La risposta in cifre la dice già
  // la frase d'apertura della pagina: la scheda non la ripete. La serie storica sta in un dettaglio
  // della pagina, chiuso.
  host.innerHTML = `
    <p class="europe-announcement" role="status" data-announcement></p>
    <article class="analysis-playground playground-split playground-light europe-panel europe-ranking" id="${escapeHtml(panelId)}-classifica" aria-labelledby="${escapeHtml(panelId)}-classifica-title">
      <header class="playground-head"><div><h2 id="${escapeHtml(panelId)}-classifica-title">${escapeHtml(t`Dove si colloca l’Italia fra i 27 Stati UE?`)}</h2></div>${full ? `<div class="playground-controls"><label class="field-box"><span>${escapeHtml(t`Voce`)}</span><select data-control="metric">${metricOptions}</select></label></div>` : ""}</header>
      <div class="playground-stage europe-stage" data-output><div class="europe-bars" data-bars role="img"></div></div>
      <p class="card-caption" data-output data-ranking-caption></p>
      <details class="card-details"><summary>${escapeHtml(t`Dettagli, metodo e fonte`)}</summary><div class="card-details-body">
        <div class="europe-controls">
          <label class="field-box"><span>${escapeHtml(t`Anno`)}</span><select data-control="year"></select></label>
          <div class="view-switch europe-unit-switch" role="group" aria-label="${escapeHtml(t`Misura`)}" data-unit-switch>${DISPLAY_UNITS.map(unit => `<button type="button" data-europe-unit="${unit}" aria-pressed="false">${escapeHtml(unitButtons[unit])}</button>`).join("")}</div>
        </div>
        <div data-output class="europe-details-output">
          <p data-coverage></p>
          <p data-missing></p>
          <div class="europe-table-scroll" data-ranking tabindex="0" role="region" aria-label="${escapeHtml(t`Tabella dei valori, scorre se non entra`)}"></div>
          <p data-ranking-table-note></p>
        </div>
        <footer class="playground-foot"><div class="card-method-text" data-method></div><p data-ranking-source></p><button type="button" class="playground-share" data-share>${escapeHtml(t`Condividi`)}</button></footer>
      </div></details>
    </article>
    <details class="page-detail europe-panel europe-history-panel" id="${escapeHtml(panelId)}-storia" data-history-disclosure data-output><summary>${escapeHtml(t`Come è cambiato nel tempo?`)}</summary>
      <article class="analysis-playground playground-split playground-light" aria-labelledby="${escapeHtml(panelId)}-storia-title">
        <header class="playground-head"><div><h2 id="${escapeHtml(panelId)}-storia-title" data-history-subject></h2></div></header>
        <div class="playground-stage europe-stage"><p data-history-empty></p><div class="europe-history" data-history role="img"></div></div>
        <p class="card-caption" data-history-caption></p>
        <details class="card-details"><summary>${escapeHtml(t`Dettagli, metodo e fonte`)}</summary><div class="card-details-body">
          <div class="come-va-picker"><label class="field-box"><span>${escapeHtml(t`Aggiungi paesi`)}</span><select data-history-add></select></label><div class="come-va-added" data-history-added></div><p class="come-va-note" data-history-note hidden></p></div>
          <div class="europe-table-scroll" data-history-table tabindex="0" role="region" aria-label="${escapeHtml(t`Tabella dei valori, scorre se non entra`)}"></div>
          <p data-history-table-note></p>
          <footer class="playground-foot"><div class="card-method-text"><p data-history-method></p></div><p data-history-source></p><button type="button" class="playground-share" data-share>${escapeHtml(t`Condividi`)}</button></footer>
        </div></details>
      </article>
    </details>`;

  const el = (selector: string): HTMLElement => mustBe(host.querySelector(selector), HTMLElement, selector);
  // La tabella storica con cinque colonne di paesi a 390px scorre di lato di 14-21px: data-more
  // accende la sfumatura sul bordo destro finché c'è altro da vedere (D32), come su /lavoro.
  const historyTableBox = el("[data-history-table]");
  const historyTableEdge = (): void => {
    historyTableBox.toggleAttribute("data-more", historyTableBox.scrollLeft + historyTableBox.clientWidth < historyTableBox.scrollWidth - 1);
  };
  historyTableBox.addEventListener("scroll", historyTableEdge, { passive: true });
  // Il riquadro cambia misura quando il dettaglio si apre o la finestra si allarga: l'osservatore
  // sta sul nodo e non sulla finestra, così un rimontaggio (cambio di tema) non lascia ascoltatori.
  new ResizeObserver(historyTableEdge).observe(historyTableBox);
  const selectEl = (selector: string): HTMLSelectElement => mustBe(host.querySelector(selector), HTMLSelectElement, selector);
  const charts: EChartsInstance[] = [];
  // La pagina non aspetta la libreria dei grafici: la risposta, la classifica in parole e le
  // tabelle si scrivono appena arrivano i dati, e i due grafici nascono quando ECharts è pronto (in
  // fondo, echartsReady). Finché non c'è, initChart restituisce null e render() salta il disegno;
  // i riquadri tengono la loro altezza dal CSS. Se la libreria non arriva (rete lenta, blocco del
  // browser) i riquadri spariscono e la pagina resta leggibile con la tabella dei valori.
  const initChart = (selector: string): EChartsInstance | null => {
    const chart = echartsLibrary()?.init(el(selector), null, { renderer: "svg" }) ?? null;
    if (chart) charts.push(chart);
    return chart;
  };
  let bars = initChart("[data-bars]");
  let history: EChartsInstance | null = null;
  let historyOption: EChartsOption | null = null;
  // Lo spessore delle barre e la misura dei punti dipendono dalla larghezza dei due grafici
  // (chart-theme.ts): render() si segna quelli usati, e l'osservatore in fondo ridisegna quando
  // una soglia cambia lato (il telefono ruotato, la finestra allargata oltre una colonna).
  let fitted: { readonly bar: number; readonly points: number; readonly dense: boolean } | null = null;
  // La fascia della riga dell'Italia, in pixel del grafico: la posizione la decide render(), la
  // larghezza la prende ogni volta dal grafico. Letta una volta sola al disegno, dopo un
  // ridimensionamento che non cambia soglia (1280 → 991px) la fascia si fermava a metà riga.
  let italyBand: { readonly y: number; readonly height: number } | null = null;
  const italyRect = (theme: Theme, band: { readonly y: number; readonly height: number }, width: number): EChartsGraphicRect => ({
    type: "rect",
    silent: true,
    z: 0,
    shape: { x: 0, y: band.y, width, height: band.height, r: theme.chart.radius },
    style: { fill: theme.rowItaly }
  });
  let announceNext = false;
  // La serie storica si disegna solo quando il pannello è aperto: chi lo apre, e la prima resa,
  // riusano l'ultima configurazione costruita da render().
  const applyHistoryOption = (): void => {
    if (historyOption) history?.setOption(historyOption, true);
  };
  const geographies = (): string[] => ["IT", state.aggregate];

  function render(): void {
    const geos = geographies();
    // Un solo annuncio per chi usa un lettore di schermo, e solo quando il lettore ha cambiato un
    // controllo.
    const speak = announceNext;
    announceNext = false;
    if (full) selectEl('[data-control="metric"]').value = state.metric;
    const oldYear = state.year;
    const oldUnit = state.unit;
    // Per il debito, la spesa totale e le pensioni la quota sulla spesa non si applica (il debito si
    // accumula negli anni, la spesa totale sarebbe sempre 100%, le pensioni includono regimi
    // privati): la pillola non si mostra. Le pillole si disegnano una volta sola e qui cambiano
    // solo stato e visibilità, così il fuoco resta sul pulsante appena premuto.
    const shareInapplicable = ["debt", "TOTAL", "pensions"].includes(state.metric);
    if (shareInapplicable && state.unit === "spending") state.unit = "gdp";
    host.querySelectorAll("[data-europe-unit]").forEach(node => {
      const button = mustBe(node, HTMLButtonElement, "[data-europe-unit]");
      const unit = button.dataset["europeUnit"];
      button.hidden = unit === "spending" && shareInapplicable;
      button.classList.toggle("active", unit === state.unit);
      button.setAttribute("aria-pressed", String(unit === state.unit));
    });
    const years = availableYears(snapshot, state.metric, state.unit, geos);
    const chosenYear = state.year;
    if (chosenYear === null || !years.includes(chosenYear)) state.year = years.at(-1) ?? null;
    selectEl('[data-control="year"]').innerHTML = [...years]
      .reverse()
      .map(year => option(year, year))
      .join("");
    selectEl('[data-control="year"]').value = String(state.year ?? "");
    selectEl('[data-control="year"]').disabled = !years.length;
    const notices = [
      !years.length
        ? t`Nessun anno comune disponibile per questo confronto. Prova un’altra misura.`
        : oldYear !== null && oldYear !== state.year
          ? t`Anno aggiornato da ${oldYear} a ${state.year}: è l’ultimo anno comune disponibile per questa selezione.`
          : ""
    ];
    if (oldUnit !== state.unit) notices.push(t`Misura aggiornata a % del PIL: la quota sulla spesa totale non si applica a questo indicatore.`);
    el("[data-announcement]").textContent = notices.filter(Boolean).join(" ");
    host.querySelectorAll("[data-output]").forEach(node => {
      mustBe(node, HTMLElement, "[data-output]").hidden = !years.length;
    });
    renderMethod();
    if (!years.length) return;
    // Da qui in poi l'anno c'è per forza: la riga sopra ha appena scelto l'ultimo disponibile.
    const year = must(state.year, "anno del confronto");
    const ranks = ranking(snapshot, state.metric, state.unit, year),
      italyRank = ranks.rows.find(row => row.geo === "IT");
    const featured = featuredCountries(ranks.rows);
    // Le righe disegnate: i paesi della classifica breve e, dove la classifica salta dei posti, una
    // riga di buco «… altri N paesi …» (D38): prima lo diceva una nota sopra le barre.
    const drawn: (EuropeRankedRow | number)[] = [];
    featured.forEach((row, index) => {
      const previous = index === 0 ? null : must(featured[index - 1], "riga precedente della classifica breve");
      const skipped = previous === null ? 0 : ranks.rows.findIndex(item => item.geo === row.geo) - ranks.rows.findIndex(item => item.geo === previous.geo) - 1;
      if (skipped > 0) drawn.push(skipped);
      drawn.push(row);
    });
    // E la fine della classifica: senza l'ultimo paese, l'ultimo disegnato (la Germania all'11º
    // posto) sembrava il valore più basso e sedici paesi sparivano. Un buco, poi l'ultima riga, così
    // si vede tutto il ventaglio dei valori.
    const lastShown = ranks.rows.findIndex(item => item.geo === featured.at(-1)?.geo);
    const lastRow = ranks.rows.at(-1);
    if (lastRow && lastShown >= 0 && lastShown < ranks.rows.length - 1) {
      const skippedAtEnd = ranks.rows.length - 2 - lastShown;
      if (skippedAtEnd > 0) drawn.push(skippedAtEnd);
      drawn.push(lastRow);
    }
    const historyGeos = state.historyGeos ?? ["IT", state.aggregate];
    historyColors = fixedCountryColors(historyGeos, siteTheme().countryColors, siteTheme().aggregateGrey);
    const italy = observation(snapshot, state.metric, state.unit, "IT", year);
    const aggregate = observation(snapshot, state.metric, state.unit, state.aggregate, year);
    // Sotto le barre, una riga sola (D38). La stessa funzione la scrive nell'HTML per la prima resa
    // (europeRankingCaption, con scripts/build-leads.ts): si riscrive solo se cambia.
    const caption = europeRankingCaption(t, { metric: state.metric, unit: state.unit, year, aggregate: state.aggregate });
    if (el("[data-ranking-caption]").textContent !== caption) el("[data-ranking-caption]").textContent = caption;
    const rankSaid = italyRank ? t`${italyRank.rank}ª su ${ranks.rows.length}` : t`posizione non disponibile`;
    // Il valore porta già il simbolo (% o €): qui serve solo la coda che dice di che cosa è quota,
    // altrimenti l'annuncio dice "4,0% % del PIL".
    const unitSaid = { gdp: t`del PIL`, spending: t`della spesa pubblica totale`, perCapita: t`per abitante` }[state.unit];
    // Il valore va detto a chi non vede: la frase sta nella regione live come testo nascosto, gli
    // avvisi su anno e misura restano visibili.
    if (speak)
      el("[data-announcement]").innerHTML =
        `<span class="visually-hidden">${escapeHtml(t`${metricNames[state.metric]}, Italia ${year}: ${format(italy.value)} ${unitSaid}, ${rankSaid}.`)}</span>${escapeHtml(el("[data-announcement]").textContent)}`;
    el("[data-missing]").textContent = ranks.missing.length ? t`Dati non disponibili` + ": " + ranks.missing.map(geo => label(geo)).join(", ") : "";
    el("[data-coverage]").textContent =
      ranks.rows.length < 27 ? t`${ranks.rows.length} paesi su 27 con dati nel ${year}. Aggregati esclusi dalla classifica.` : "";
    // La tabella ha tutti i paesi: è la classifica completa. La didascalia porta anche il riferimento
    // UE-27; l'unità sta nell'intestazione della terza colonna.
    el("[data-ranking]").innerHTML =
      `<table class="europe-table europe-ranking-table"><caption>${escapeHtml(t`${metricNames[state.metric]} · ${year} · UE-27 nel complesso: ${format(aggregate.value)}`)}</caption><thead><tr><th scope="col">#</th><th scope="col">${escapeHtml(t`Paese`)}</th><th scope="col">${escapeHtml(units[state.unit])}</th></tr></thead><tbody>${ranks.rows.map(row => `<tr class="${row.geo === "IT" ? "is-italy" : ""}"><td>${row.rank}${row.tied ? ` <abbr class="europe-flag" title="${escapeHtml(t`a pari merito`)}" aria-label="${escapeHtml(t`a pari merito`)}">=</abbr>` : ""}</td><th scope="row">${escapeHtml(label(row.geo))}</th><td>${showCell(row, state.unit, true)}</td></tr>`).join("")}</tbody></table>`;
    // Sotto la tabella: che cosa è calcolo del portale, che cosa vuol dire "=" e le sigle della
    // fonte presenti in queste righe.
    el("[data-ranking-table-note]").textContent = [
      state.unit === "perCapita" ? t`Valori per abitante: calcolo del portale su dati Eurostat.` : "",
      t`Posizione calcolata dal portale sui valori mostrati.`,
      ranks.rows.some(row => row.tied) ? t`= due o più paesi con lo stesso valore arrotondato.` : "",
      flagLegend(ranks.rows)
    ]
      .filter(Boolean)
      .join(" ");
    el("[data-ranking-source]").innerHTML = panelSource();
    // La serie storica: Italia e UE-27 di partenza (guida 04), gli altri paesi li aggiunge il
    // lettore dai dettagli, fino a historyPalette.length oltre all'Italia.
    const pickedCountries = historyGeos.filter(geo => geo !== "IT" && !AGGREGATES.includes(geo)).length;
    const full4 = pickedCountries >= historyPalette.length;
    const offered = [...AGGREGATES, ...[...COUNTRIES].sort((a, b) => label(a).localeCompare(label(b), locale))].filter(
      geo => geo !== "IT" && !historyGeos.includes(geo) && (AGGREGATES.includes(geo) || !full4)
    );
    const addSelect = selectEl("[data-history-add]");
    addSelect.innerHTML = `${option("", t`Scegli un paese`)}${offered.map(geo => option(geo, label(geo))).join("")}`;
    addSelect.disabled = !offered.length;
    el("[data-history-added]").innerHTML = historyGeos
      .filter(geo => geo !== "IT")
      .map(
        geo =>
          `<button type="button" data-history-remove="${geo}" aria-label="${escapeHtml(t`Togli ${label(geo)} dal grafico`)}">${escapeHtml(label(geo))} <span aria-hidden="true">×</span></button>`
      )
      .join("");
    el("[data-history-note]").textContent = full4
      ? t`Puoi confrontare fino a ${historyPalette.length} paesi oltre all’Italia: per aggiungerne un altro togline uno.`
      : "";
    el("[data-history-note]").hidden = !full4;
    const historyYearsList = historyYears(snapshot, state.metric, state.unit, historyGeos);
    el("[data-history-empty]").textContent = historyYearsList.length ? "" : t`Nessun anno disponibile per questa selezione.`;
    el("[data-history]").hidden = !historyYearsList.length;
    // Il titolo della scheda storica è una domanda (D38); che cosa disegna, in quale misura e su
    // quali anni lo dice la didascalia.
    const historySubject = historyYearsList.length
      ? `${metricNames[state.metric]}, ${units[state.unit]}, ${must(historyYearsList[0], "primo anno della serie storica")}-${must(historyYearsList.at(-1), "ultimo anno della serie storica")}.`
      : `${metricNames[state.metric]}.`;
    el("[data-history-subject]").textContent = historyYearsList.length
      ? t`Come si sono mossi l’Italia e gli altri Stati dal ${must(historyYearsList[0], "primo anno della serie storica")}?`
      : t`Come si sono mossi l’Italia e gli altri Stati?`;
    const historyCells: EuropeObservation[] = [];
    historyTableBox.innerHTML = `<table class="europe-table europe-history-table"><caption>${escapeHtml(metricNames[state.metric])} · ${escapeHtml(units[state.unit])}</caption><thead><tr><th scope="col">${escapeHtml(t`Anno`)}</th>${historyGeos.map(geo => `<th scope="col" class="${geo === "IT" ? "is-italy" : ""}"><i aria-hidden="true" style="--chip:${historyColor(geo)}"></i>${escapeHtml(label(geo))}</th>`).join("")}</tr></thead><tbody>${[
      ...historyYearsList
    ]
      .reverse()
      .map(
        historyYear =>
          `<tr><th scope="row">${historyYear}</th>${historyGeos
            .map(geo => {
              const cell = observation(snapshot, state.metric, state.unit, geo, historyYear);
              historyCells.push(cell);
              return `<td class="${geo === "IT" ? "is-italy" : ""}">${showCell(cell, state.unit, true)}</td>`;
            })
            .join("")}</tr>`
      )
      .join("")}</tbody></table>`;
    historyTableEdge();
    el("[data-history-table-note]").textContent = [
      t`Gli anni scendono dal più recente al più lontano; nel grafico qui sopra vanno da sinistra a destra.`,
      state.unit === "perCapita" ? t`Valori per abitante: calcolo del portale su dati Eurostat.` : "",
      t`n.d.: valore non pubblicato per quell’anno.`,
      flagLegend(historyCells)
    ]
      .filter(Boolean)
      .join(" ");
    el("[data-history-source]").innerHTML = panelSource();
    el("[data-history-method]").textContent =
      t`Ogni punto è il valore che Eurostat pubblica oggi per quell’anno, e la fonte può rivedere anche gli anni passati. Le linee tratteggiate sono aggregati (UE-27, area euro), non paesi. Le linee sottili chiare sono tutti gli altri Stati UE, per vedere dove sta l’Italia nel gruppo: se ne nominano solo il più alto e il più basso nell’ultimo anno, gli altri valori sono nella fonte Eurostat. I paesi che aggiungi prendono una linea propria: Germania, Francia, Spagna e Paesi Bassi con la loro tinta, la stessa su ogni pagina del sito, gli altri in grigio con il nome in fondo alla linea.`;
    // Le linee chiare degli altri Stati (D38: l'Italia sopra tutti, come la pagina del debito del CBS):
    // ogni Stato UE che il lettore non ha scelto. Di queste se ne nominano due, la più alta e la più
    // bassa nell'ultimo anno dell'asse (historyExtremes, europe-model.ts); il tooltip di un anno dice
    // le linee nominate e, fra le chiare, la più alta e la più bassa di quell'anno, non tutte e
    // ventisei.
    const contextGeos = COUNTRIES.filter(geo => !historyGeos.includes(geo));
    const lastHistoryYear = historyYearsList.at(-1);
    const extremes = lastHistoryYear === undefined ? null : historyExtremes(snapshot, state.metric, state.unit, contextGeos, lastHistoryYear);
    const contextNames = new Set(contextGeos.map(geo => label(geo)));
    const tooltipRows = (params: readonly EuropeTooltipParam[]): string => {
      const valued = (p: EuropeTooltipParam): boolean => Number.isFinite(p.data?.value ?? Number.NaN);
      const context = params.filter(p => contextNames.has(p.seriesName) && valued(p));
      const byValue = [...context].sort((a, b) => (b.data?.value ?? 0) - (a.data?.value ?? 0));
      const ends = new Set([byValue[0], byValue.at(-1)].filter((p): p is EuropeTooltipParam => p !== undefined));
      return [...params.filter(p => !contextNames.has(p.seriesName)), ...ends]
        .sort((a, b) => (b.data?.value ?? -Infinity) - (a.data?.value ?? -Infinity))
        .map(p => {
          const cell = must(p.data, "punto della serie nel tooltip");
          return `${p.marker ?? ""}${escapeHtml(p.seriesName)}: ${escapeHtml(format(cell.value))}${cell.flag ? ` [${escapeHtml(flags(cell.flag))}]` : ""}`;
        })
        .join("<br>");
    };
    // Stile di tooltip, testi, assi, spessori e punti: tutto da chart-theme.ts.
    const theme = siteTheme();
    const barsNode = el("[data-bars]");
    // Fino a otto righe (la voce di partenza) ognuna è alta --chart-row; con più buchi (l'Italia a
    // metà classifica) le righe si stringono e il grafico resta alto otto righe, così la scheda sta
    // in 0,8 schermate con ogni voce.
    const rowHeight = Math.min(theme.chart.row, (8 * theme.chart.row) / Math.max(drawn.length, 1));
    const barsHeight = Math.round(drawn.length * rowHeight + 55 + theme.chart.fontSize + 2 * theme.chart.labelGap);
    barsNode.style.height = `${barsHeight}px`;
    bars?.resize();
    const barSize = barThickness(theme, barsNode.clientWidth);
    // La riga dell'Italia: una fascia del fondo delle tabelle (--row-italy) larga quanto il
    // grafico, nomi compresi, e un pallino azzurro accanto al nome.
    const grid = timeChartGrid(theme, { left: 128, right: 80, containLabel: false });
    const { top: gridTop, bottom: gridBottom } = theme.chart.inset;
    const band = (barsHeight - gridTop - gridBottom - theme.chart.fontSize - 2 * theme.chart.labelGap) / Math.max(drawn.length, 1);
    const italyRow = drawn.findIndex(row => typeof row !== "number" && row.geo === "IT");
    italyBand = italyRow < 0 ? null : { y: gridTop + italyRow * band, height: band };
    const dot = theme.chart.radius * 2;
    const rowOf = (index: number): EuropeRankedRow | null => {
      const row = must(drawn[index], "riga della classifica disegnata");
      return typeof row === "number" ? null : row;
    };
    const values = drawn.map(row => (typeof row === "number" ? null : row.value));
    bars?.setOption(
      {
        animation: false,
        grid,
        graphic: italyBand ? [italyRect(theme, italyBand, bars.getWidth())] : [],
        tooltip: {
          ...chartTooltip(theme, "item"),
          formatter: (p: EuropeIndexParam): string => {
            const row = rowOf(p.dataIndex);
            return row ? `${escapeHtml(label(row.geo))}: ${showCell(row)}` : "";
          }
        },
        xAxis: {
          type: "value",
          min: Math.min(0, ...drawn.flatMap(row => (typeof row === "number" ? [] : [row.value]))),
          ...timeAxisName(theme, units[state.unit]),
          splitNumber: 2,
          axisLine: axisLine(theme),
          axisTick: { show: true },
          axisLabel: { ...axisTicks(theme), formatter: (value: number): string => historyAxis().tick(value) },
          splitLine: { show: false }
        },
        // Posizione e nome sono due blocchi a larghezza fissa; la riga di buco è scritta in grigio,
        // a tutta larghezza.
        yAxis: {
          type: "category",
          inverse: true,
          data: drawn.map(row => ({
            value:
              typeof row === "number"
                ? `{skip|${row === 1 ? t`… un altro paese …` : t`… altri ${row} paesi …`}}`
                : `{rank|${row.rank}${row.tied ? "=" : ""}}${row.geo === "IT" ? "{italy| }{gap| }" : "{none| }"}{name|${label(row.geo)}}`
          })),
          axisLabel: {
            ...chartName(theme),
            rich: {
              rank: { width: 24, align: "left", ...chartNumber(theme, false, theme.ink) },
              // Ogni blocco dichiara align: "left": un blocco senza, in mezzo alla riga, fa centrare
              // a ECharts anche quelli che seguono, e i nomi uscivano dalla colonna.
              italy: { width: dot, height: dot, align: "left", backgroundColor: theme.italyBlue, borderRadius: theme.chart.radius },
              gap: { width: 6, align: "left" },
              skip: { align: "left", ...chartName(theme, false, theme.muted) },
              none: { width: dot + 6, align: "left" },
              name: { width: 82, align: "left", overflow: "truncate", ...chartName(theme) }
            }
          },
          axisTick: { show: false },
          axisLine: { show: false }
        },
        series: [
          {
            type: "bar",
            data: values.map((value, index) => {
              const row = rowOf(index);
              return row
                ? { value, itemStyle: { color: row.geo === "IT" ? theme.italyBlue : theme.barGrey, borderRadius: barRadius(theme, row.value) } }
                : { value: null };
            }),
            barMaxWidth: barSize,
            // Il riferimento UE-27 è un aggregato, non un paese: grigio tratteggiato, sopra le barre,
            // su un alone chiaro, con il suo nome.
            markLine: isFiniteNumber(aggregate.value) ? referenceLine(theme, "x", aggregate.value, t`UE-27`, "start") : undefined
          },
          // Le etichette dei valori stanno in una serie gemella trasparente e sovrapposta (barGap
          // -100%), disegnata sopra la linea di riferimento. La serie è silent, quindi il tooltip
          // resta quello delle barre.
          {
            type: "bar",
            silent: true,
            z: 7,
            barGap: "-100%",
            barMaxWidth: barSize,
            itemStyle: { color: "transparent" },
            data: drawn.map(row =>
              typeof row === "number" ? { value: null } : row.geo === "IT" ? { value: row.value, label: { backgroundColor: theme.rowItaly } } : row.value
            ),
            label: {
              show: true,
              position: "right",
              ...labelChip(theme),
              ...chartName(theme, true),
              formatter: (p: EuropeValueParam): string => {
                const row = rowOf(p.dataIndex);
                return row ? format(p.value) : "";
              }
            }
          }
        ]
      },
      true
    );
    const shownFlags: EuropeObservation[] = [];
    // Su un telefono con venticinque anni di punti quelli dei paesi scendono di un pixel.
    const historyWidth = el("[data-history]").clientWidth;
    const dense = denseSeries(theme, historyYearsList.length, historyWidth);
    // Il nome di ogni linea sta in fondo alla linea (D22, D38): nessuna legenda. A destra resta lo
    // spazio del nome più lungo; sul telefono i nomi lunghi si accorciano con i puntini.
    const nameRoom = historyWidth > 0 && historyWidth < theme.chart.narrow ? 76 : 100;
    // La scala e gli anni della serie storica da chart-theme.ts: 3 o 4 righe, l'unità in cima, il
    // primo anno, i decenni e l'ultimo. Finché i dettagli sono chiusi la tela non ha larghezza: si
    // stima da quella della classifica, che sta nella stessa colonna.
    const axisFormat = historyAxis();
    const plotWidth = Math.max(0, (historyWidth || barsNode.clientWidth) - nameRoom - 8 - 2 * theme.chart.labelGap - theme.chart.fontSize * 2);
    const valuesOf = (geo: string): (number | null)[] =>
      historyYearsList.map(historyYear => {
        const value = observation(snapshot, state.metric, state.unit, geo, historyYear).value;
        return isFiniteNumber(value) ? value : null;
      });
    const historyScale = seriesScale(
      theme,
      valuesOf("IT"),
      [...contextGeos, ...historyGeos].flatMap(geo => valuesOf(geo).filter((value): value is number => value !== null)),
      true,
      axisFormat,
      { width: plotWidth, height: Math.max(0, el("[data-history]").clientHeight - theme.chart.inset.top - 2 * theme.chart.labelGap - theme.chart.fontSize) },
      false
    );
    const shownYears = yearLabels(
      theme,
      historyYearsList.map((historyYear, index) => ({ year: historyYear, at: index / Math.max(1, historyYearsList.length - 1) })),
      plotWidth
    );
    fitted = { bar: barSize, points: historyYearsList.length, dense };
    historyOption = {
      animation: false,
      color: [...contextGeos.map(() => theme.contextMark), ...historyGeos.map(geo => historyColor(geo))],
      legend: { show: false },
      grid: timeChartGrid(theme, { right: nameRoom + 8 }),
      tooltip: {
        ...chartTooltip(theme, "axis"),
        formatter: (params: readonly EuropeTooltipParam[]): string => `${escapeHtml(params[0]?.axisValue ?? "")}<br>${tooltipRows(params)}`
      },
      xAxis: {
        ...timeAxisName(theme, t`Anno`),
        type: "category",
        data: historyYearsList,
        boundaryGap: false,
        axisLine: axisLine(theme),
        axisTick: { show: false },
        axisLabel: { ...yearAxisLabel(theme), interval: (index: number): boolean => shownYears.has(index) }
      },
      yAxis: valueAxis(theme, historyScale, { unit: axisFormat.unit, tick: axisFormat.tick }),
      // Sotto tutto, gli altri Stati: linee sottili e chiare, senza punti e senza nome, tranne la più
      // alta e la più bassa nell'ultimo anno. Sopra, la linea dell'Italia, nettamente più spessa; gli
      // aggregati tratteggiati, l'area euro punteggiata, come su /crescita e /pressione-fiscale; i
      // paesi aggiunti dal lettore nella loro tinta.
      series: [
        ...contextGeos.map((geo): EChartsSeries => {
          const named = extremes !== null && (geo === extremes.highest || geo === extremes.lowest);
          return {
            type: "line",
            name: label(geo),
            connectNulls: false,
            symbol: "none",
            z: 1,
            emphasis: { disabled: true },
            lineStyle: chartLine(theme, theme.contextMark, "context"),
            endLabel: named
              ? {
                  show: true,
                  distance: 6,
                  width: nameRoom,
                  overflow: "truncate",
                  ...chartName(theme, false, theme.muted),
                  ...textHalo(theme),
                  formatter: label(geo)
                }
              : { show: false },
            labelLayout: { moveOverlap: "shiftY" },
            data: historyYearsList.map(historyYear => observation(snapshot, state.metric, state.unit, geo, historyYear))
          };
        }),
        ...historyGeos.map((geo): EChartsSeries => {
          const isItaly = geo === "IT";
          const size = pointSize(theme, isItaly ? "focus" : "peer", dense);
          return {
            type: "line",
            name: AGGREGATES.includes(geo) ? (geo === "EA21" ? t`Area euro` : t`UE-27`) : label(geo),
            connectNulls: false,
            symbol: "circle",
            symbolSize: size,
            z: isItaly ? 5 : 3,
            lineStyle: chartLine(
              theme,
              historyColor(geo),
              isItaly ? "focus" : "peer",
              geo === "EA21" ? "dotted" : AGGREGATES.includes(geo) ? "dashed" : "solid"
            ),
            endLabel: {
              show: true,
              distance: 6,
              width: nameRoom,
              overflow: "truncate",
              ...chartName(theme, isItaly),
              ...textHalo(theme),
              formatter: AGGREGATES.includes(geo) ? (geo === "EA21" ? t`Area euro` : t`UE-27`) : label(geo)
            },
            labelLayout: { moveOverlap: "shiftY" },
            // Un punto segnalato dalla fonte (provvisorio, stimato, interruzione di serie) si disegna
            // vuoto: su venticinque anni un salto di definizione non deve sembrare un fatto.
            data: historyYearsList.map(historyYear => {
              const cell = observation(snapshot, state.metric, state.unit, geo, historyYear);
              if (cell.flag) shownFlags.push(cell);
              return cell.flag ? { ...cell, ...flaggedPoint(theme, historyColor(geo), size) } : cell;
            })
          };
        })
      ]
    };
    // La didascalia della serie storica: che cosa sono i punti vuoti, quando ci sono.
    el("[data-history-caption]").textContent = [
      historySubject,
      // Una frase sola, per non allungare la scheda: che cosa è tratteggiato e che cosa è chiaro.
      extremes && lastHistoryYear !== undefined
        ? t`Valori Eurostat di oggi. UE-27 tratteggiata; in chiaro gli altri Stati, nominati il più alto e il più basso nel ${lastHistoryYear}.`
        : t`Valori come li pubblica Eurostat oggi; l’UE-27 è tratteggiata.`,
      shownFlags.length
        ? t`I punti vuoti sono segnalati dalla fonte (${[...new Set(shownFlags.flatMap(row => flagCodes(row.flag)))].map(flags).join("; ")}).`
        : ""
    ]
      .filter(Boolean)
      .join(" ");
    if (disclosure.open) history?.setOption(historyOption, true);
    for (const node of [el("[data-bars]"), el("[data-history]")])
      node.setAttribute("aria-label", t`${metricNames[state.metric]} in ${units[state.unit]}. I valori sono disponibili nelle tabelle.`);
    for (const chart of charts) chart.resize();
  }

  function renderMethod(): void {
    const codes = [...sourceCodes()];
    if (state.unit === "perCapita") codes.push(state.metric === "debt" ? "demo_pjan" : "demo_gind");
    const selected = selectedSourceIds();
    const date = (value: string): string => new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(new Date(value));
    el("[data-method]").innerHTML =
      `<p>${escapeHtml(state.metric === "pensions" ? t`Pensioni ESSPROS: regimi collettivi pubblici e privati, inclusi vecchiaia, invalidità, superstiti e pensionamento anticipato. Il valore per abitante non è la pensione media dei pensionati.` : t`Stesso anno e stessa definizione per tutti: amministrazioni pubbliche, inclusi enti locali e previdenza. Le categorie europee COFOG non coincidono con le missioni del bilancio dello Stato.`)}</p>
      <p>${escapeHtml(state.metric === "debt" ? t`Il debito è quello di tutte le amministrazioni pubbliche a fine anno, senza contare due volte i debiti fra un ente e l’altro (in gergo, debito di Maastricht): la stessa misura di Eurostat usata in tutto il sito. La pagina Debito pubblico mostra gli interessi maturati in un anno da tutte le amministrazioni pubbliche (Eurostat) e, separatamente, quelli autorizzati dal bilancio dello Stato (BDAP).` : state.metric === "pensions" ? t`Spesa annuale per pensioni pubblicata da Eurostat; il perimetro non coincide con la sola spesa delle amministrazioni pubbliche.` : t`La spesa è un flusso annuale di contabilità nazionale. Protezione sociale comprende più delle sole pensioni; servizi pubblici generali comprende anche gli interessi.`)}</p>
      <p>${escapeHtml(t`Gli aggregati comprendono l’Italia e usano totali europei, non la media aritmetica dei valori nazionali. Le serie storiche mantengono la composizione fissa indicata dalla fonte, che chiama questo aggregato «${snapshot.geographies[state.aggregate] ?? ""}».`)}</p>
      ${state.unit === "perCapita" ? `<p>${escapeHtml(t`Elaborazione del portale: importo Eurostat in milioni di euro × 1.000.000 ÷ popolazione dello stesso territorio. Euro nominali, senza correzione per il costo della vita.`)} ${escapeHtml(state.metric === "debt" ? t`Per il debito di fine anno si usa la popolazione al 1° gennaio dell’anno successivo. Non è un debito personale di ciascun abitante.` : t`Per la spesa si usa la popolazione media dello stesso anno.`)}</p>` : `<p>${escapeHtml(t`Le percentuali sono pubblicate direttamente da Eurostat. Gli scarti sono in punti percentuali; «Rivalutato a oggi» non cambia queste percentuali, perché sono rapporti.`)}</p>`}
      <p>${escapeHtml(t`La posizione segue i valori visualizzati: un decimale per le percentuali, euro interi per abitante. I pari merito condividono la posizione; gli aggregati non sono paesi in classifica.`)}</p>
      <p>${escapeHtml(t`I dati possono essere rivisti. Le segnalazioni della fonte sono conservate accanto ai valori; le interruzioni di serie e le differenze nazionali vanno considerate nei confronti storici.`)}</p>
      <p>${escapeHtml(t`Fonte esclusiva: Eurostat, Commissione europea.`)} ${codes.map(code => `<a href="https://ec.europa.eu/eurostat/databrowser/view/${code}/default/table?lang=${locale.startsWith("it") ? "it" : "en"}" target="_blank" rel="noreferrer">${code}</a>`).join(" · ")} · <a href="https://ec.europa.eu/eurostat/cache/metadata/en/${state.metric === "pensions" ? "spr_esms" : "gov_10a_exp_esms"}.htm" target="_blank" rel="noreferrer">${escapeHtml(t`Metodologia Eurostat`)}</a></p>
      <p>${escapeHtml(t`Dati acquisiti il ${date(snapshot.source.retrievedAt)}.`)} ${snapshot.source.datasets
        .filter(source => selected.includes(source.id))
        .map(source => `${escapeHtml(source.code)}: ${escapeHtml(t`aggiornato il ${date(source.updated)}`)}`)
        .join(" · ")}</p>`;
  }
  host.addEventListener("change", event => {
    const target = mustBe(event.target, HTMLElement, "bersaglio del cambio nel confronto europeo");
    // Un paese aggiunto alla serie storica dal menu dei dettagli: il fuoco resta sul menu, pronto
    // per un altro paese.
    if (target.matches("[data-history-add]")) {
      const geo = mustBe(target, HTMLSelectElement, "[data-history-add]").value;
      if (!geo) return;
      state.historyGeos = [...(state.historyGeos ?? geographies()), geo];
      render();
      el("[data-history-add]").focus({ preventScroll: true });
      return;
    }
    const control = target.dataset["control"];
    if (!control) return;
    state.historyGeos = null;
    const value = mustBe(target, HTMLSelectElement, `[data-control="${control}"]`).value;
    switch (control) {
      case "year":
        state.year = Number(value);
        break;
      case "metric":
        state.metric = pick(chartMetrics, value, "la voce del confronto");
        break;
      default:
        throw new PortalError(`Controllo inatteso nel confronto europeo: ${control}`);
    }
    // Il lettore ha cambiato voce, misura o anno: l'annuncio dice il numero nuovo, una volta sola.
    announceNext = true;
    render();
    syncUrl();
  });
  // Le pillole della misura: stesso effetto dei due menu (la serie storica torna ai paesi della
  // classifica, l'annuncio dice il numero nuovo), ma con un tocco solo.
  el("[data-unit-switch]").addEventListener("click", event => {
    const found = mustBe(event.target, Element, "bersaglio del clic sulle pillole della misura").closest("[data-europe-unit]");
    if (!found) return;
    const unit = pick(
      DISPLAY_UNITS,
      must(mustBe(found, HTMLElement, "[data-europe-unit]").dataset["europeUnit"], "misura della pillola"),
      "la misura del confronto"
    );
    if (unit === state.unit) return;
    state.unit = unit;
    state.historyGeos = null;
    announceNext = true;
    render();
    syncUrl();
  });
  // Le scelte del lettore nell'indirizzo, solo su /europa e solo se diverse da quelle di partenza.
  // Condividi aggiunge la scheda (#…) da cui parte; dentro /debito-pubblico porta la pagina e la scheda.
  function syncUrl(anchor: string | null = null): string {
    const url = new URL(window.location.href);
    if (full) {
      const write = (name: string, value: string, fallback: string): void => {
        if (value === fallback) url.searchParams.delete(name);
        else url.searchParams.set(name, value);
      };
      const latest = availableYears(snapshot, state.metric, state.unit, geographies()).at(-1);
      write("voce", state.metric, "debt");
      write("misura", state.unit, "gdp");
      write("anno", String(state.year ?? ""), String(latest ?? ""));
    }
    if (anchor !== null) url.hash = anchor;
    // Dentro /debito-pubblico l'indirizzo resta quello delle schede del debito: la scheda (#…) va
    // solo nel link condiviso, altrimenti il Condividi del debito la porterebbe con sé.
    if (full) window.history.replaceState(null, "", url);
    return url.href;
  }
  host.addEventListener("click", event => {
    const target = mustBe(event.target, Element, "bersaglio del clic nel confronto europeo");
    // Un paese tolto dalla serie storica: il pulsante sparisce con lui, il fuoco va al menu.
    const remove = target.closest("[data-history-remove]");
    if (remove) {
      const geo = must(mustBe(remove, HTMLElement, "[data-history-remove]").dataset["historyRemove"], "paese da togliere");
      state.historyGeos = (state.historyGeos ?? geographies()).filter(item => item !== geo);
      render();
      el("[data-history-add]").focus({ preventScroll: true });
      return;
    }
    const found = target.closest("[data-share]");
    if (!(found instanceof HTMLButtonElement)) return;
    const panel = found.closest(".europe-panel");
    sharePage(syncUrl(panel ? `#${panel.id}` : null), found);
  });
  const disclosure = mustBe(host.querySelector("[data-history-disclosure]"), HTMLDetailsElement, "[data-history-disclosure]");
  disclosure.addEventListener("toggle", () => {
    if (!disclosure.open) return;
    history ??= initChart("[data-history]");
    // Si ricostruisce la configurazione ora che la tela ha una larghezza: gli anni scritti e la scala
    // dipendono da quanto è largo il disegno (chart-theme.ts, yearLabels e seriesScale).
    render();
    history?.resize();
  });
  const barsBox = el("[data-bars]"),
    historyBox = el("[data-history]");
  const resize = new ResizeObserver(() => {
    // Al cambio di tema app.ts rimonta il confronto sullo stesso riquadro e questo osservatore resta
    // attaccato: i grafici di prima sono usciti dal DOM, e non devono ridisegnare niente.
    if (!barsBox.isConnected) return;
    for (const chart of charts) chart.resize();
    // La fascia dell'Italia segue la larghezza nuova del grafico anche quando non si ridisegna.
    if (bars && italyBand) bars.setOption({ graphic: [italyRect(siteTheme(), italyBand, bars.getWidth())] });
    if (!fitted) return;
    // Un grafico nascosto (larghezza 0, il pannello storico chiuso) non decide niente: si
    // ridisegna quando torna visibile con una misura diversa da quella usata.
    const theme = siteTheme();
    const barWidth = barsBox.clientWidth,
      historyWidth = historyBox.clientWidth;
    if (
      (barWidth > 0 && barThickness(theme, barWidth) !== fitted.bar) ||
      (historyWidth > 0 && denseSeries(theme, fitted.points, historyWidth) !== fitted.dense)
    )
      render();
  });
  resize.observe(host);
  // La serie storica sta in un dettaglio chiuso: il suo grafico nasce quando il lettore lo apre (o
  // quando un link punta alla sua scheda), perché in un <details> chiuso la tela sarebbe larga zero.
  if (window.location.hash === `#${disclosure.id}`) disclosure.open = true;
  if (disclosure.open) history = initChart("[data-history]");
  render();
  applyHistoryOption();
  if (!bars)
    void echartsReady().then(library => {
      // Rimontato nel frattempo (cambio di tema): il montaggio nuovo ha i suoi grafici.
      if (!barsBox.isConnected) return;
      if (!library) {
        barsBox.hidden = true;
        historyBox.hidden = true;
        return;
      }
      bars = initChart("[data-bars]");
      if (disclosure.open) history ??= initChart("[data-history]");
      render();
      applyHistoryOption();
    });
  // La scheda nominata dal link (#…) nasce qui, dopo il caricamento: il browser non l'ha trovata.
  const named = window.location.hash.length > 1 ? host.querySelector(`.europe-panel#${CSS.escape(window.location.hash.slice(1))}`) : null;
  if (named) named.scrollIntoView({ block: "start" });
  return () => {
    resize.disconnect();
    for (const chart of charts) chart.dispose();
  };
}
