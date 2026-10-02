// Il modello puro sta in europe-model.ts, i colori in theme.ts (letti dal :root di styles.css);
// la versione (?v=) è quella con cui è stato caricato questo file.
import { COUNTRIES, AGGREGATES, FUNCTIONS, observation, availableYears, historyYears, ranking, featuredCountries, fixedCountryColors } from "./europe-model.ts";
import { europeAnswer, europeLead, europeMetricNames, europeUnitNames, europeValueFormatter } from "./europe-lead.ts";
import type { EuropeChartMetric, EuropeDisplayUnit } from "./europe-model.ts";
import { siteTheme } from "./theme.ts";
import {
  axisLine,
  axisTicks,
  barRadius,
  barThickness,
  chartGrid,
  chartLine,
  chartName,
  chartNumber,
  chartTooltip,
  denseSeries,
  flaggedPoint,
  gridLines,
  labelChip,
  pointSize,
  referenceLine,
  textHalo
} from "./chart-theme.ts";
import { must, mustBe, PortalError } from "./errors.ts";
import { echartsLibrary, echartsReady } from "./echarts.ts";
import { escapeHtml, numberFormat } from "./text.ts";
import { sharePage } from "./app/nav.ts";
import type { EChartsGraphicRect, EChartsInstance, EChartsOption } from "./echarts.ts";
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
  expanded: boolean;
  historyGeos: string[] | null;
  historyHidden: string[];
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

// Nell'ordinamento un valore mancante pesa zero, che è quello che faceva la sottrazione prima
// dei tipi: in JavaScript null - 3 fa -3.
const sortValue = (value: number | null): number => value ?? 0;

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
  const state: EuropeState = { metric: "debt", unit: "gdp", aggregate: "EU27_2020", year: null, expanded: false, historyGeos: null, historyHidden: [] };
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
    return geo === "EU27_2020" ? t`UE (${parts[1]} paesi)` : t`Area euro (${parts[1]} paesi, dal ${parts[2]})`;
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
  // d'apertura); lo scarto porta sempre il segno.
  const whole = numberFormat(locale, { minimumFractionDigits: 0, maximumFractionDigits: 0 }),
    signedWhole = numberFormat(locale, { minimumFractionDigits: 0, maximumFractionDigits: 0, signDisplay: "exceptZero" }),
    signedTenths = numberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: "exceptZero" });
  const valueFormat = europeValueFormatter(t, locale);
  const format = (value: number | null, unit: EuropeDisplayUnit = state.unit): string => valueFormat(value, unit);
  // Sugli assi bastano i numeri interi: i decimali restano nelle etichette e nelle tabelle.
  const formatAxis = (value: number): string => whole.format(value) + (state.unit === "perCapita" ? "\u00a0€" : "%");
  const gap = (a: number | null, b: number | null, unit: EuropeDisplayUnit = state.unit): string => {
    if (!isFiniteNumber(a) || !isFiniteNumber(b)) return t`Non disponibile`;
    const decimals = unit === "perCapita" ? 0 : 1;
    const delta = Number((a - b).toFixed(decimals));
    return (unit === "perCapita" ? signedWhole : signedTenths).format(delta) + (unit === "perCapita" ? t`\u00a0€/abitante` : t`\u00a0punti percentuali`);
  };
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
  // Il piè di scheda: la fonte sta sotto ogni grafico, non solo nel riquadro della risposta e nel
  // pannello del metodo, che è chiuso. Chi legge o condivide una sola scheda vede da dove viene.
  const panelSource = (): string =>
    `${escapeHtml(t`Fonte: Eurostat`)} · ${sourceCodes().map(codeLink).join(" · ")}${state.unit === "perCapita" ? ` · ${escapeHtml(t`importo per abitante: calcolo del portale`)}` : ""}`;
  const option = (value: string | number, name: string | number): string => `<option value="${escapeHtml(value)}">${escapeHtml(name)}</option>`;
  const panelId = root.id || "europe";
  const shareHelpId = `${panelId}-share-help`;
  const metricOptions = [...chartMetrics]
    .sort((a, b) => metricNames[a].localeCompare(metricNames[b], locale))
    .map(metric => option(metric, metricNames[metric]))
    .join("");
  // Le misure sono tre: pillole del design system (.view-switch), non un menu a tendina, perché
  // un menu nasconde le scelte e tre scelte stanno in vista. Sul pulsante va il nome breve; quello
  // per esteso resta sotto la risposta e sopra le barre.
  const unitButtons: Record<EuropeDisplayUnit, string> = { gdp: t`% del PIL`, spending: t`% della spesa`, perCapita: t`€ per abitante` };
  // L'ordine della scheda è quello del test del cittadino: la risposta, il grafico, poi i comandi.
  // Voce, misura e anno stanno sotto le barre e fuori da [data-output], che si nasconde quando la
  // scelta non ha anni in comune: resta così la strada per cambiarla.
  // Tutto sta dentro un contenitore nuovo a ogni montaggio, come su /regioni: al cambio di tema
  // app.ts rimonta il confronto sullo stesso [data-europe], e gli ascoltatori appesi al riquadro
  // restavano vivi. Il montaggio di prima rispondeva ancora ai menu e riscriveva il suo stato (la
  // misura, l'anno) nei menu nuovi. Appesi al contenitore, escono dal DOM con lui.
  const host = document.createElement("div");
  root.replaceChildren(host);
  // La classifica è una scheda del sito (D26): la testa ha la domanda e, sotto, la risposta in
  // primary; prima la risposta stava fuori, in un riquadro tinto con la riga laterale, l'ultimo
  // rimasto nel sito.
  host.innerHTML = `
    <p class="europe-announcement" role="status" data-announcement></p>
    <div class="europe-visuals"><section class="europe-panel europe-ranking" id="${escapeHtml(panelId)}-classifica">
        <header class="playground-head europe-head" data-output><div><h2 data-heading></h2><div class="europe-answer" data-answer></div></div></header>
        <div data-output>
          <p class="europe-chart-hint" data-ranking-subject></p>
          <p class="europe-chart-hint" data-ranking-note></p>
          <p class="europe-chart-hint europe-benchmark" data-benchmark></p>
          <div class="europe-bars" data-bars role="img"></div>
          <button type="button" class="europe-expand" data-expand aria-expanded="false">${escapeHtml(t`Apri la classifica completa`)}</button>
        </div>
        <div class="europe-controls">
          ${full ? `<label class="field-box"><span>${escapeHtml(t`Che cosa confrontiamo`)}</span><select data-control="metric">${metricOptions}</select></label>` : ""}
          <label class="field-box"><span>${escapeHtml(t`Anno`)}</span><select data-control="year"></select></label>
          <div class="view-switch europe-unit-switch" role="group" aria-label="${escapeHtml(t`Misura`)}" aria-describedby="${escapeHtml(shareHelpId)}" data-unit-switch>${DISPLAY_UNITS.map(unit => `<button type="button" data-europe-unit="${unit}" aria-pressed="false">${escapeHtml(unitButtons[unit])}</button>`).join("")}</div>
          <p class="europe-chart-hint" id="${escapeHtml(shareHelpId)}" data-share-help hidden></p>
        </div>
        <div data-output>
          <p data-coverage></p>
          <p class="europe-chart-hint" data-flags></p>
          <p class="europe-chart-hint" data-missing></p>
          <details class="europe-history-details"><summary>${escapeHtml(t`Tutti i valori in tabella`)}</summary><div data-ranking></div><p class="europe-chart-hint" data-ranking-table-note></p></details>
        </div>
        <footer class="playground-foot"><p class="card-boundary">${escapeHtml(t`Stesso anno e stessa definizione Eurostat per tutti i paesi; la posizione è calcolata dal portale sui valori mostrati.`)}</p><details class="supporting-details card-method"><summary>${escapeHtml(t`Metodo e limiti`)}</summary><div data-method></div></details><p data-ranking-source></p><button type="button" class="playground-share" data-share>${escapeHtml(t`Condividi`)}</button></footer>
      </section>
      <details class="europe-panel europe-history-panel" id="${escapeHtml(panelId)}-storia" data-history-disclosure data-output open><summary><h2>${escapeHtml(t`Come è cambiato nel tempo?`)}</h2></summary>
        <p data-history-subject></p>
        <p class="europe-chart-hint" data-history-selection></p>
        <details class="europe-country-picker"><summary>${escapeHtml(t`Aggiungi o rimuovi paesi`)}</summary><fieldset data-history-countries><legend>${escapeHtml(t`Paesi e aggregati nella serie storica`)}</legend></fieldset></details>
        <div class="europe-history-legend" data-history-legend></div>
        <p data-history-empty></p>
        <div class="europe-history" data-history role="img"></div>
        <p class="europe-chart-hint" data-history-flags></p>
        <details class="europe-history-details"><summary>${escapeHtml(t`Apri tutti i valori storici`)}</summary><div class="europe-table-scroll" data-history-table tabindex="0" role="region" aria-label="${escapeHtml(t`Tabella dei valori, scorre se non entra`)}"></div><p class="europe-chart-hint" data-history-table-note></p></details>
        <footer class="playground-foot"><p class="card-boundary">${escapeHtml(t`Valori come li pubblica Eurostat oggi: i punti vuoti sono quelli che la fonte segnala (per esempio un valore provvisorio o stimato).`)}</p><details class="supporting-details card-method"><summary>${escapeHtml(t`Metodo e limiti`)}</summary><p data-history-method></p></details><p data-history-source></p><button type="button" class="playground-share" data-share>${escapeHtml(t`Condividi`)}</button></footer>
      </details></div>`;

  if (!full) shapeDebtRankingCard(host, t);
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
    // Un solo annuncio per chi usa un lettore di schermo. Prima la tessera della risposta era una
    // regione live riscritta per intero (sei righe a ogni tocco) e questo paragrafo ne aggiungeva
    // un secondo: adesso parla solo questo, e solo quando il lettore ha cambiato un controllo.
    const speak = announceNext;
    announceNext = false;
    if (full) selectEl('[data-control="metric"]').value = state.metric;
    const oldYear = state.year;
    const oldUnit = state.unit;
    const shareInapplicable = ["debt", "TOTAL", "pensions"].includes(state.metric);
    // La nota sta accanto alle pillole della misura, non due blocchi più in basso: spiega perché
    // la quota sulla spesa non c'è, e sotto il numero grande sembrava invece un limite del numero.
    const shareHelpText: Partial<Record<EuropeChartMetric, string>> = {
      debt: t`Per il debito la % della spesa non si applica: si accumula negli anni, non è una spesa annuale.`,
      pensions: t`Per le pensioni la % della spesa non si applica: queste pensioni includono regimi pubblici e privati.`,
      TOTAL: t`Per la spesa totale la % della spesa non si applica: sarebbe sempre 100% per ogni paese.`
    };
    const shareHelp = shareHelpText[state.metric];
    el("[data-share-help]").textContent = shareHelp ?? "";
    el("[data-share-help]").hidden = !shareHelp;
    if (shareInapplicable && state.unit === "spending") state.unit = "gdp";
    // Una pillola che non si può premere non si mostra: la nota qui sopra dice perché manca. Le
    // pillole si disegnano una volta sola e qui cambiano solo stato e visibilità, così il fuoco
    // resta sul pulsante appena premuto.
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
    const data = geos
      .map(geo => ({ geo, ...observation(snapshot, state.metric, state.unit, geo, year) }))
      .sort((a, b) => sortValue(b.value) - sortValue(a.value) || label(a.geo).localeCompare(label(b.geo), locale));
    const ranks = ranking(snapshot, state.metric, state.unit, year),
      italyRank = ranks.rows.find(row => row.geo === "IT");
    const featured = featuredCountries(ranks.rows);
    const visibleRows = state.expanded ? ranks.rows : featured;
    state.historyGeos ??= featured.map(row => row.geo);
    const historyGeos = state.historyGeos;
    historyColors = fixedCountryColors(historyGeos, siteTheme().countryColors, siteTheme().aggregateGrey);
    // Le linee spente restano nella legenda: spegnerle e’ reversibile con lo stesso tocco.
    const visibleGeos = historyGeos.filter(geo => !state.historyHidden.includes(geo));
    // Italia e aggregati hanno un colore proprio e non consumano la tavolozza: il limite vale solo
    // per gli altri paesi.
    const pickedCountries = historyGeos.filter(geo => geo !== "IT" && !AGGREGATES.includes(geo)).length;
    el("[data-expand]").textContent = state.expanded ? t`Mostra solo 5 paesi` : t`Apri la classifica completa`;
    el("[data-expand]").setAttribute("aria-expanded", String(state.expanded));
    el("[data-expand]").hidden = ranks.rows.length <= 5;
    // Gli aggregati aprono l'elenco: la classifica ha la linea di riferimento UE-27, la serie
    // storica non poteva averla in nessun modo e il tratteggio "aggregato" non compariva mai.
    const pickable = [...AGGREGATES, ...[...COUNTRIES].sort((a, b) => label(a).localeCompare(label(b), locale))];
    el("[data-history-countries]").innerHTML =
      `<legend>${escapeHtml(t`Paesi e aggregati nella serie storica`)}</legend>${pickable.map(geo => `<label><input type="checkbox" data-history-geo="${geo}" ${historyGeos.includes(geo) ? "checked" : ""}${!historyGeos.includes(geo) && geo !== "IT" && !AGGREGATES.includes(geo) && pickedCountries >= historyPalette.length ? " disabled" : ""}><span>${escapeHtml(label(geo))}</span></label>`).join("")}${pickedCountries >= historyPalette.length ? `<p class="europe-chart-hint">${escapeHtml(t`Puoi confrontare fino a ${historyPalette.length} paesi oltre all’Italia: per aggiungerne un altro togline uno.`)}</p>` : ""}`;
    el("[data-flags]").textContent = flagLegend(visibleRows);
    const italy = must(
      data.find(row => row.geo === "IT"),
      "riga dell'Italia nel confronto"
    );
    const aggregate = must(
      data.find(row => row.geo === state.aggregate),
      `riga dell'aggregato ${state.aggregate}`
    );
    el("[data-heading]").textContent = t`Dove si colloca l’Italia?`;
    // Sotto il titolo la scheda dice che cosa mette in fila e in quale unità: scorrendo fino alle
    // barre il riquadro della risposta e i due menu sono già fuori schermo.
    el("[data-ranking-subject]").textContent =
      `${metricNames[state.metric]} · ${units[state.unit]} · ${year}` + (state.unit === "perCapita" ? ` · ${t`calcolo del portale`}` : "");
    // La nota confronta i paesi mostrati con la classifica vera: quanti ne salta la classifica breve
    // prima della sua ultima riga (con i pari merito la posizione da sola non basta).
    const lastShown = ranks.rows.findIndex(row => row.geo === featured.at(-1)?.geo);
    const skipped = lastShown + 1 - featured.length;
    const jumped = !state.expanded && skipped > 0;
    el("[data-ranking-note]").textContent = !jumped
      ? t`Dal valore più alto al più basso, non dal migliore al peggiore.`
      : skipped === 1
        ? t`Con i primi della classifica restano sempre l’Italia, la Francia e la Germania, nella loro posizione reale: 1 paese non è mostrato.`
        : t`Con i primi della classifica restano sempre l’Italia, la Francia e la Germania, nella loro posizione reale: ${skipped} paesi non sono mostrati.`;
    // Il testo del riquadro esce dalla funzione che lo scrive nell'HTML per la prima resa
    // (europeAnswer, con scripts/build-leads.ts); la cifra passa da showCell, che aggiunge la sigla
    // di una segnalazione Eurostat quando c'è.
    const answer = europeAnswer(t, locale, snapshot, { metric: state.metric, unit: state.unit, year, aggregate: state.aggregate });
    // Su /debito-pubblico la cifra dell'Italia è già nella frase d'apertura (D27): la risposta della
    // scheda leggera è la posizione, con l'anno e la misura nell'etichetta.
    el("[data-answer]").innerHTML = full
      ? `<div class="europe-result-main"><span>${escapeHtml(answer.heading)}</span><strong>${showCell(italy)}</strong><span>${escapeHtml(answer.unit)}</span></div><div class="europe-result-context"><strong>${escapeHtml(answer.rank)}</strong><span>${escapeHtml(answer.rankNote)}</span></div><p class="europe-result-note">${escapeHtml(answer.note)}</p>`
      : `<div class="europe-result-main"><span>${escapeHtml(t`${year}, debito in ${units[state.unit].charAt(0).toLocaleLowerCase(locale) + units[state.unit].slice(1)}: posizione dell’Italia`)}</span><strong>${escapeHtml(answer.rank)}</strong><span>${escapeHtml(answer.rankNote)}</span></div>`;
    const rankSaid = italyRank ? t`${italyRank.rank}ª su ${ranks.rows.length}` : t`posizione non disponibile`;
    // Il valore porta già il simbolo (% o €): qui serve solo la coda che dice di che cosa è quota,
    // altrimenti l'annuncio dice "4,0% % del PIL".
    const unitSaid = { gdp: t`del PIL`, spending: t`della spesa pubblica totale`, perCapita: t`per abitante` }[state.unit];
    // Il valore va detto a chi non vede, non riscritto sopra la tessera che lo dice già: la frase
    // sta nella regione live come testo nascosto, gli avvisi su anno e misura restano visibili.
    if (speak)
      el("[data-announcement]").innerHTML =
        `<span class="visually-hidden">${escapeHtml(t`${metricNames[state.metric]}, Italia ${year}: ${format(italy.value)} ${unitSaid}, ${rankSaid}.`)}</span>${escapeHtml(el("[data-announcement]").textContent)}`;
    renderLead(year);
    // Il valore UE-27 e lo scarto stanno accanto alla linea tratteggiata che li disegna, non più nel
    // riquadro della risposta: la frase d’apertura dice già il valore UE-27, e tre volte lo stesso
    // numero nella prima schermata spingevano le barre fuori. Lo scarto è una sottrazione del
    // portale, e lo dice accanto al numero.
    el("[data-benchmark]").textContent =
      `${t`Riferimento UE-27: ${format(aggregate.value)}, Italia inclusa.`} ${t`Differenza Italia-UE27: ${gap(italy.value, aggregate.value)}, calcolo del portale.`}`;
    el("[data-missing]").textContent = ranks.missing.length ? t`Dati non disponibili` + ": " + ranks.missing.map(geo => label(geo)).join(", ") : "";
    el("[data-coverage]").textContent =
      ranks.rows.length < 27 ? t`${ranks.rows.length} paesi su 27 con dati nel ${year}. Aggregati esclusi dalla classifica.` : "";
    // La didascalia porta anche il riferimento UE-27: dentro la tabella lunga la frase sotto le
    // barre è già fuori schermo, e il confronto con la UE è la domanda della pagina. L'unità sta
    // nell'intestazione della terza colonna, che resta agganciata in alto mentre si scorre.
    // .is-peer non c'è più: ranking() costruisce le righe solo dai 27 Stati, quindi l'aggregato
    // non era mai una riga e la classe non si accendeva mai.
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
    el("[data-history-legend]").innerHTML = historyGeos
      .map(geo => {
        const on = !state.historyHidden.includes(geo);
        return `<button type="button" data-toggle-geo="${geo}" aria-pressed="${on}" aria-label="${escapeHtml(on ? t`Nascondi ${label(geo)} dal grafico` : t`Mostra ${label(geo)} nel grafico`)}" style="--chip:${historyColor(geo)}"><i aria-hidden="true"></i>${escapeHtml(label(geo))}</button>`;
      })
      .join("");
    el("[data-history-empty]").textContent = !historyGeos.length
      ? t`Aggiungi un paese per vedere la serie storica.`
      : visibleGeos.length
        ? ""
        : t`Tutte le linee sono spente: tocca una pastiglia per riaccenderla.`;
    el("[data-history]").hidden = !visibleGeos.length;
    const historyYearsList = historyYears(snapshot, state.metric, state.unit, historyGeos);
    // Anche questo grafico dice che cosa disegna e in quale misura: sul telefono i due menu sono
    // circa mille pixel più in alto e sull'asse c'è solo il simbolo "%", uguale per la % del PIL e
    // per la % della spesa.
    el("[data-history-subject]").textContent = historyYearsList.length
      ? `${metricNames[state.metric]} · ${units[state.unit]} · ${must(historyYearsList[0], "primo anno della serie storica")}-${must(historyYearsList.at(-1), "ultimo anno della serie storica")}` +
        (state.unit === "perCapita" ? ` · ${t`calcolo del portale`}` : "")
      : "";
    // La frase smetteva di essere vera al primo tocco sulle caselle: adesso dice quale delle due
    // selezioni si sta guardando.
    const defaultSelection = historyGeos.length === featured.length && featured.every(row => historyGeos.includes(row.geo));
    el("[data-history-selection]").textContent = defaultSelection
      ? t`Gli stessi paesi della classifica, seguiti nel tempo.`
      : historyGeos.length === 1
        ? t`Selezione tua: 1 linea nel grafico.`
        : t`Selezione tua: ${historyGeos.length} linee nel grafico.`;
    const historyCells: EuropeObservation[] = [];
    // Nelle intestazioni della tabella storica torna il pallino della linea e la colonna Italia è
    // evidenziata come nella classifica: il colore è l'unico modo per ritrovare la serie appena
    // vista nel grafico.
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
    // La nota sta fuori dal riquadro che scorre di lato, quindi si legge per intero: la didascalia
    // dentro la tabella è larga quanto la tabella e con molti paesi scorre via a destra.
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
      t`Ogni punto è il valore che Eurostat pubblica oggi per quell’anno, e la fonte può rivedere anche gli anni passati. Le linee tratteggiate sono aggregati (UE-27, area euro), non paesi. Germania, Francia, Spagna e Paesi Bassi hanno una tinta loro, la stessa su ogni pagina del sito; gli altri paesi sono grigi e si riconoscono dal nome in fondo alla linea.`;
    // Il pallino davanti a ogni riga è quello della serie: nel tooltip il colore della linea si
    // ritrova accanto al nome del paese, azzurro per l'Italia.
    // Le righe scendono dal valore più alto al più basso, come le linee sul bordo destro: così la
    // riga in cima al riquadro è la linea in cima al grafico.
    const tooltipRows = (params: readonly EuropeTooltipParam[]): string =>
      [...params]
        .sort((a, b) => (b.data?.value ?? -Infinity) - (a.data?.value ?? -Infinity))
        .map(p => {
          const cell = must(p.data, "punto della serie nel tooltip");
          return `${p.marker ?? ""}${escapeHtml(p.seriesName)}: ${escapeHtml(format(cell.value))}${cell.flag ? ` [${escapeHtml(flags(cell.flag))}]` : ""}`;
        })
        .join("<br>");
    // Stile di tooltip, testi, assi, spessori e punti: tutto da chart-theme.ts, come negli altri
    // grafici del sito. Prima questi due grafici non ne dichiaravano nessuno e restavano ai valori
    // di ECharts: carattere di ripiego del browser, 13px, tooltip bianco anche nel tema scuro.
    const theme = siteTheme();
    const barsNode = el("[data-bars]");
    const barsHeight = visibleRows.length * theme.chart.row + 55;
    barsNode.style.height = `${barsHeight}px`;
    bars?.resize();
    const barSize = barThickness(theme, barsNode.clientWidth);
    // La riga dell'Italia: una fascia del fondo delle tabelle (--row-italy) larga quanto il
    // grafico, nomi compresi, e un pallino azzurro accanto al nome. Il nome resta dello stesso
    // peso degli altri: prima era in grassetto, e il grassetto diceva "più importante" di un
    // paese che nella classifica è uno dei ventisette.
    const grid = chartGrid(theme, { left: 128, right: 80, containLabel: false });
    const { top: gridTop, bottom: gridBottom } = theme.chart.inset;
    const band = (barsHeight - gridTop - gridBottom) / Math.max(visibleRows.length, 1);
    const italyRow = visibleRows.findIndex(row => row.geo === "IT");
    italyBand = italyRow < 0 ? null : { y: gridTop + italyRow * band, height: band };
    const dot = theme.chart.radius * 2;
    // Lo spazio delle etichette è dichiarato (8 di margine + i 120 dei blocchi qui sotto)
    // invece che misurato da containLabel: alla prima resa containLabel ne riservava meno e la
    // colonna delle posizioni finiva fuori dal riquadro, per ricomparire solo al primo tocco.
    bars?.setOption(
      {
        animation: false,
        grid,
        graphic: italyBand ? [italyRect(theme, italyBand, bars.getWidth())] : [],
        tooltip: {
          ...chartTooltip(theme, "item"),
          formatter: (p: EuropeIndexParam): string => {
            const row = must(visibleRows[p.dataIndex], "riga della classifica nel tooltip");
            return `${escapeHtml(label(row.geo))}: ${showCell(row)}`;
          }
        },
        xAxis: { type: "value", min: Math.min(0, ...visibleRows.map(row => row.value)), axisLabel: { show: false }, splitLine: { show: false } },
        // Posizione e nome sono due blocchi a larghezza fissa: con un'unica stringa allineata a
        // destra i numeri di posizione partivano a x diverse e su 27 righe la colonna dei posti
        // diventava un bordo frastagliato.
        yAxis: {
          type: "category",
          inverse: true,
          // 24px bastano al numero più lungo con il segno di pari merito ("27="), 14 al pallino e al
          // suo stacco, 82 al nome più lungo ("Lussemburgo"): insieme fanno i 120 riservati da
          // grid.left, meno gli 8 di margine. Gli altri paesi hanno lo stesso stacco vuoto, così i
          // nomi restano in colonna.
          data: visibleRows.map(row => ({
            value: `{rank|${row.rank}${row.tied ? "=" : ""}}${row.geo === "IT" ? "{italy| }{gap| }" : "{none| }"}{name|${label(row.geo)}}`
          })),
          // La posizione è un numero in colonna (Roboto Mono), il nome un nome (Titillium), tutti
          // allo stesso peso.
          axisLabel: {
            ...chartName(theme),
            rich: {
              rank: { width: 24, align: "left", ...chartNumber(theme, false, theme.ink) },
              // Ogni blocco dichiara align: "left": un blocco senza, in mezzo alla riga, fa centrare
              // a ECharts anche quelli che seguono, e i nomi uscivano dalla colonna.
              italy: { width: dot, height: dot, align: "left", backgroundColor: theme.italyBlue, borderRadius: theme.chart.radius },
              gap: { width: 6, align: "left" },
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
            data: visibleRows.map(row => ({
              value: row.value,
              itemStyle: { color: row.geo === "IT" ? theme.italyBlue : theme.barGrey, borderRadius: barRadius(theme, row.value) }
            })),
            barMaxWidth: barSize,
            // Il riferimento UE-27 è un aggregato, non un paese: grigio tratteggiato come le sue
            // linee nella serie storica. Azzurro resta solo l'Italia. Passa sopra le barre (prima
            // stava sotto con z: 0 e si vedeva solo negli spazi fra una riga e l'altra), su un alone
            // chiaro perché il grigio su una barra scura sparirebbe, e porta scritto che cos'è, così
            // il tratteggio resta leggibile anche alla ventesima riga della classifica completa.
            markLine: isFiniteNumber(aggregate.value) ? referenceLine(theme, "x", aggregate.value, t`UE-27`, "start") : undefined
          },
          // Le etichette dei valori stanno in una serie gemella trasparente e sovrapposta (barGap
          // -100%), disegnata sopra la linea di riferimento: dentro una sola serie ECharts non può
          // mettere le barre sotto la linea e le etichette sopra, e quando l'Italia sta poco sotto il
          // riferimento (istruzione, sanità, difesa) il tratteggio passava proprio sul suo numero.
          // La serie è silent, quindi il tooltip resta quello delle barre.
          {
            type: "bar",
            silent: true,
            z: 7,
            barGap: "-100%",
            barMaxWidth: barSize,
            itemStyle: { color: "transparent" },
            // Sulla riga dell'Italia la pastiglia del numero prende il fondo della fascia, o
            // resterebbe un rettangolo bianco dentro la riga azzurra.
            data: visibleRows.map(row => (row.geo === "IT" ? { value: row.value, label: { backgroundColor: theme.rowItaly } } : row.value)),
            label: {
              show: true,
              position: "right",
              ...labelChip(theme),
              ...chartName(theme, true),
              formatter: (p: EuropeValueParam): string => {
                const row = must(visibleRows[p.dataIndex], "riga della classifica sotto l'etichetta");
                return format(p.value) + (row.flag ? ` [${row.flag}]` : "");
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
    // Il nome di ogni linea sta in fondo alla linea (D22): la pastiglia colorata da sola chiedeva di
    // abbinare a occhio una tinta a un nome. A destra resta lo spazio del nome più lungo; sul
    // telefono i nomi lunghi si accorciano con i puntini.
    const nameRoom = historyWidth > 0 && historyWidth < theme.chart.narrow ? 76 : 100;
    fitted = { bar: barSize, points: historyYearsList.length, dense };
    historyOption = {
      animation: false,
      color: visibleGeos.map(geo => historyColor(geo)),
      legend: { show: false },
      grid: chartGrid(theme, { top: 16, right: nameRoom + 8 }),
      tooltip: {
        ...chartTooltip(theme, "axis"),
        formatter: (params: readonly EuropeTooltipParam[]): string => `${escapeHtml(params[0]?.axisValue ?? "")}<br>${tooltipRows(params)}`
      },
      xAxis: {
        type: "category",
        data: historyYearsList,
        boundaryGap: false,
        axisLine: axisLine(theme),
        axisTick: { show: false },
        axisLabel: axisTicks(theme)
      },
      yAxis: { type: "value", axisLabel: { ...axisTicks(theme), formatter: (value: number): string => formatAxis(value) }, splitLine: gridLines(theme) },
      // La linea dell'Italia è nettamente più spessa e passa sopra le altre: è il paese di cui
      // parla la pagina, si deve trovare senza cercare la pastiglia nella legenda. Gli aggregati
      // sono tratteggiati, l'area euro punteggiata, come su /crescita e /pressione-fiscale.
      series: visibleGeos.map(geo => {
        const italy = geo === "IT";
        const size = pointSize(theme, italy ? "focus" : "peer", dense);
        return {
          type: "line",
          name: AGGREGATES.includes(geo) ? (geo === "EA21" ? t`Area euro` : t`UE-27`) : label(geo),
          connectNulls: false,
          symbol: "circle",
          symbolSize: size,
          z: italy ? 5 : 3,
          lineStyle: chartLine(theme, historyColor(geo), italy ? "focus" : "peer", geo === "EA21" ? "dotted" : AGGREGATES.includes(geo) ? "dashed" : "solid"),
          endLabel: {
            show: true,
            distance: 6,
            width: nameRoom,
            overflow: "truncate",
            ...chartName(theme, italy),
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
    };
    // Le stesse sigle della classifica, ma calcolate sulle linee accese: prima la riga delle
    // segnalazioni parlava solo delle righe della classifica.
    el("[data-history-flags]").textContent = shownFlags.length ? `${flagLegend(shownFlags)} · ${t`i punti segnalati dalla fonte sono disegnati vuoti`}` : "";
    history?.setOption(historyOption, true);
    for (const node of [el("[data-bars]"), el("[data-history]")])
      node.setAttribute("aria-label", t`${metricNames[state.metric]} in ${units[state.unit]}. I valori sono disponibili nelle tabelle.`);
    for (const chart of charts) chart.resize();
  }

  // La frase d'apertura della pagina Europa: la stessa funzione che scripts/build-leads.ts usa per
  // scriverla nell'HTML (europeLead, in europe-lead.ts). Si riscrive solo se cambia, così alla prima
  // resa non si muove niente. Sulla pagina Debito non c'è.
  function renderLead(year: number): void {
    const lead = europeLead(t, locale, snapshot, { metric: state.metric, unit: state.unit, year, aggregate: state.aggregate });
    if (!lead) return;
    for (const [name, value] of [
      ["europe", lead.answer],
      ["europe-context", lead.context]
    ] as const) {
      const node = document.querySelector(`[data-europe-lead] [data-lead="${name}"]`);
      if (node && node.textContent !== value) node.textContent = value;
    }
  }

  function renderMethod(): void {
    const codes = [...sourceCodes()];
    if (state.unit === "perCapita") codes.push(state.metric === "debt" ? "demo_pjan" : "demo_gind");
    const selectedSourceIds = [
      state.metric === "debt"
        ? `debt_${state.unit === "gdp" ? "PC_GDP" : "MIO_EUR"}`
        : state.metric === "pensions"
          ? `pensions_${state.unit === "gdp" ? "PC_GDP" : "MIO_EUR"}`
          : `spending_${state.unit === "gdp" ? "PC_GDP" : state.unit === "spending" ? "PC_TOT" : "MIO_EUR"}`,
      ...(state.unit === "perCapita" ? [state.metric === "debt" ? "populationJanuary" : "populationAverage"] : [])
    ];
    const date = (value: string): string => new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(new Date(value));
    el("[data-method]").innerHTML =
      `<p>${escapeHtml(state.metric === "pensions" ? t`Pensioni ESSPROS: regimi collettivi pubblici e privati, inclusi vecchiaia, invalidità, superstiti e pensionamento anticipato. Il valore per abitante non è la pensione media dei pensionati.` : t`Stesso anno e stessa definizione per tutti: amministrazioni pubbliche, inclusi enti locali e previdenza. Le categorie europee COFOG non coincidono con le missioni del bilancio dello Stato.`)}</p>
      <p>${escapeHtml(state.metric === "debt" ? t`Il debito è lo stock lordo consolidato di Maastricht a fine anno: la stessa definizione Eurostat usata nella pagina Debito. Gli interessi BDAP sono invece una spesa annuale del bilancio dello Stato.` : state.metric === "pensions" ? t`Spesa annuale per pensioni pubblicata da Eurostat; il perimetro non coincide con la sola spesa delle amministrazioni pubbliche.` : t`La spesa è un flusso annuale di contabilità nazionale. Protezione sociale comprende più delle sole pensioni; servizi pubblici generali comprende anche gli interessi.`)}</p>
      <p>${escapeHtml(t`Gli aggregati comprendono l’Italia e usano totali europei, non la media aritmetica dei valori nazionali. Le serie storiche mantengono la composizione fissa indicata dalla fonte.`)} ${escapeHtml(snapshot.geographies[state.aggregate])}.</p>
      ${state.unit === "perCapita" ? `<p>${escapeHtml(t`Elaborazione del portale: importo Eurostat in milioni di euro × 1.000.000 ÷ popolazione dello stesso territorio. Euro nominali, senza correzione per il costo della vita.`)} ${escapeHtml(state.metric === "debt" ? t`Per il debito di fine anno si usa la popolazione al 1° gennaio dell’anno successivo. Non è un debito personale di ciascun abitante.` : t`Per la spesa si usa la popolazione media dello stesso anno.`)}</p>` : `<p>${escapeHtml(t`Le percentuali sono pubblicate direttamente da Eurostat. Gli scarti sono in punti percentuali; il controllo di rivalutazione monetaria non si applica a questi rapporti.`)}</p>`}
      <p>${escapeHtml(t`La posizione segue i valori visualizzati: un decimale per le percentuali, euro interi per abitante. I pari merito condividono la posizione; gli aggregati non sono paesi in classifica.`)}</p>
      <p>${escapeHtml(t`I dati possono essere rivisti. Le segnalazioni della fonte sono conservate accanto ai valori; le interruzioni di serie e le differenze nazionali vanno considerate nei confronti storici.`)}</p>
      <p>${escapeHtml(t`Fonte esclusiva: Eurostat, Commissione europea.`)} ${codes.map(code => `<a href="https://ec.europa.eu/eurostat/databrowser/view/${code}/default/table?lang=${locale.startsWith("it") ? "it" : "en"}" target="_blank" rel="noreferrer">${code}</a>`).join(" · ")} · <a href="https://ec.europa.eu/eurostat/cache/metadata/en/${state.metric === "pensions" ? "spr_esms" : "gov_10a_exp_esms"}.htm" target="_blank" rel="noreferrer">${escapeHtml(t`Metodologia Eurostat`)}</a></p>
      <p>${escapeHtml(t`Dati acquisiti il ${date(snapshot.source.retrievedAt)}.`)} ${snapshot.source.datasets
        .filter(source => selectedSourceIds.includes(source.id))
        .map(source => `${escapeHtml(source.code)}: ${escapeHtml(t`aggiornato il ${date(source.updated)}`)}`)
        .join(" · ")}</p>`;
  }
  host.addEventListener("change", event => {
    const target = mustBe(event.target, HTMLElement, "bersaglio del cambio nel confronto europeo");
    const historyGeo = target.dataset["historyGeo"];
    if (historyGeo) {
      const selected = new Set(state.historyGeos);
      if (mustBe(target, HTMLInputElement, `[data-history-geo="${historyGeo}"]`).checked) selected.add(historyGeo);
      else selected.delete(historyGeo);
      state.historyGeos = [...selected];
      state.historyHidden = state.historyHidden.filter(item => item !== historyGeo);
      render();
      el(`[data-history-geo="${historyGeo}"]`).focus();
      return;
    }
    const control = target.dataset["control"];
    if (!control) return;
    state.historyGeos = null;
    state.historyHidden = [];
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
    state.historyHidden = [];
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
    const found = mustBe(event.target, Element, "bersaglio del clic nel confronto europeo").closest("[data-share]");
    if (!(found instanceof HTMLButtonElement)) return;
    const panel = found.closest(".europe-panel");
    sharePage(syncUrl(panel ? `#${panel.id}` : null), found);
  });
  el("[data-history-legend]").addEventListener("click", event => {
    const target = mustBe(event.target, HTMLElement, "bersaglio del clic sulla legenda");
    const found = target.closest("[data-toggle-geo]");
    if (!found) return;
    const button = mustBe(found, HTMLElement, "[data-toggle-geo]");
    const geo = must(button.dataset["toggleGeo"], "paese della pastiglia nella legenda");
    state.historyHidden = state.historyHidden.includes(geo) ? state.historyHidden.filter(item => item !== geo) : [...state.historyHidden, geo];
    render();
    // La legenda viene riscritta: il fuoco torna sulla stessa pastiglia, non sulla prima.
    const chip = host.querySelector(`[data-history-legend] [data-toggle-geo="${geo}"]`);
    if (chip instanceof HTMLElement) chip.focus({ preventScroll: true });
  });
  el("[data-expand]").addEventListener("click", () => {
    state.expanded = !state.expanded;
    render();
  });
  const disclosure = mustBe(host.querySelector("[data-history-disclosure]"), HTMLDetailsElement, "[data-history-disclosure]");
  disclosure.addEventListener("toggle", () => {
    if (!disclosure.open) return;
    history ??= initChart("[data-history]");
    applyHistoryOption();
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
  render();
  history = initChart("[data-history]");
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
      history ??= initChart("[data-history]");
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

// /debito-pubblico: la classifica europea come scheda leggera (D38, «un grafico, un messaggio»). Su
// /europa la scheda resta com'è; qui il riquadro disegnato da mountEuropeComparison si ricompone:
// sotto la domanda la risposta e le barre, una riga di didascalia, e tutto il resto (la riga del
// riferimento UE-27, «Apri la classifica completa», l'anno, la misura, la tabella, il metodo, la
// fonte, Condividi e la serie storica) dentro un solo «Dettagli, metodo e fonte». Sposta i nodi senza
// riscriverli, così render() e gli ascoltatori di sopra li ritrovano dove li cercano.
function shapeDebtRankingCard(host: HTMLElement, t: Translate): void {
  const panel = mustBe(host.querySelector(".europe-ranking"), HTMLElement, ".europe-ranking");
  const [chartBlock, tableBlock] = [...panel.querySelectorAll(":scope > div[data-output]")].map(node =>
    mustBe(node, HTMLElement, "[data-output] della classifica")
  );
  if (!chartBlock || !tableBlock) throw new PortalError("La classifica europea non ha i due blocchi [data-output]");
  const controls = mustBe(panel.querySelector(":scope > .europe-controls"), HTMLElement, ".europe-controls");
  const foot = mustBe(panel.querySelector(":scope > .playground-foot"), HTMLElement, ".playground-foot della classifica");
  const historyPanel = mustBe(host.querySelector("[data-history-disclosure]"), HTMLDetailsElement, "[data-history-disclosure]");
  // Il metodo dentro un dettaglio a sua volta era un secondo «apri» nella scheda: diventa un paragrafo.
  const unwrapMethod = (scope: Element): void => {
    const method = scope.querySelector(":scope > details.card-method");
    if (!method) return;
    const text = document.createElement("div");
    text.className = "card-method-text";
    text.append(...[...method.childNodes].filter(node => !(node instanceof HTMLElement && node.tagName === "SUMMARY")));
    method.replaceWith(text);
  };
  unwrapMethod(foot);
  const historyFoot = historyPanel.querySelector(":scope > .playground-foot");
  if (historyFoot) {
    unwrapMethod(historyFoot);
    // Un Condividi solo per scheda: quello della classifica, che porta alla scheda.
    historyFoot.querySelector("[data-share]")?.remove();
    historyFoot.querySelector(".card-boundary")?.remove();
  }
  // Le barre restano da sole sotto la risposta, e la frase di confine del piede diventa la didascalia.
  const bars = mustBe(chartBlock.querySelector("[data-bars]"), HTMLElement, "[data-bars]");
  const chart = document.createElement("div");
  chart.dataset["output"] = "";
  chart.append(bars);
  const caption = mustBe(foot.querySelector(".card-boundary"), HTMLElement, ".card-boundary della classifica");
  caption.className = "card-caption";
  const details = document.createElement("details");
  details.className = "card-details";
  const summary = document.createElement("summary");
  summary.textContent = t`Dettagli, metodo e fonte`;
  const body = document.createElement("div");
  body.className = "card-details-body";
  historyPanel.classList.remove("europe-panel");
  // Un livello solo dentro i dettagli (D38): niente dettagli dentro i dettagli. La serie storica resta
  // aperta, con il suo titolo come intestazione e non come comando; i paesi si scelgono dalle caselle
  // in vista; la tabella è una sola, la classifica completa. La tabella storica resta nel DOM (render()
  // la scrive) ma nascosta: i valori di ogni anno li dice il grafico al tocco.
  historyPanel.open = true;
  const historySummary = historyPanel.querySelector(":scope > summary");
  const historyTitle = document.createElement("h3");
  historyTitle.textContent = historySummary?.textContent ?? "";
  historySummary?.after(historyTitle);
  const unwrapDetails = (selector: string, keep: boolean): void => {
    host.querySelectorAll(selector).forEach(node => {
      const box = document.createElement("div");
      box.className = node.className;
      box.hidden = !keep;
      box.append(...[...node.childNodes].filter(child => !(child instanceof HTMLElement && child.tagName === "SUMMARY")));
      node.replaceWith(box);
    });
  };
  unwrapDetails("details.europe-country-picker", true);
  unwrapDetails(".europe-ranking details.europe-history-details", true);
  unwrapDetails("[data-history-disclosure] details.europe-history-details", false);
  body.append(chartBlock, controls, tableBlock, historyPanel, foot);
  details.append(summary, body);
  panel.append(chart, caption, details);
  host.classList.add("europe-light");
}
