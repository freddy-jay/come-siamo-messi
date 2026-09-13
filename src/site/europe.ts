// Il modello puro sta in europe-model.ts, i colori in theme.ts (letti dal :root di styles.css);
// la versione (?v=) è quella con cui è stato caricato questo file.
import {
  COUNTRIES,
  AGGREGATES,
  FUNCTIONS,
  observation,
  availableYears,
  historyYears,
  ranking,
  featuredCountries,
  assignCountryColors
} from "./europe-model.ts";
import type { EuropeDisplayUnit } from "./europe-model.ts";
import { siteTheme } from "./theme.ts";
import { must, mustBe, PortalError } from "./errors.ts";
import { echartsLibrary } from "./echarts.ts";
import { escapeHtml } from "./text.ts";
import type { EChartsInstance, EChartsOption } from "./echarts.ts";
import type { EuropeMetric, EuropeObservation, EuropeSnapshot, InflationSnapshot, Translate } from "./types.ts";

// ---------------------------------------------------------------------------
// Gli insiemi chiusi della pagina
// ---------------------------------------------------------------------------

// Le grandezze che entrano nel menu "Che cosa confrontiamo": lo snapshot pubblica anche le due
// serie di popolazione, che servono solo al calcolo per abitante e non sono voci del menu.
type EuropeChartMetric = Exclude<EuropeMetric, "populationAverage" | "populationJanuary">;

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
  real: boolean;
  historyYear: number | null;
  historyCompare: { readonly fromYear: number; readonly toYear: number } | null;
}

// Le due cose che la pagina passa al modulo: la funzione di traduzione e la lingua con cui si
// formattano numeri, date e nomi dei paesi.
export interface EuropeComparisonOptions {
  readonly t: Translate;
  readonly locale: string;
  readonly years: typeof import("./app/chart-controls.ts").mountYearControls;
  readonly modes: typeof import("./app/charts.ts").createModeTabs;
  readonly euro: typeof import("./app/charts.ts").mountEuroSwitch;
  readonly inflation: InflationSnapshot | null;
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

export interface EuropeController {
  readonly render: () => void;
  readonly dispose: () => void;
}

export function mountEuropeComparison(
  root: HTMLElement,
  snapshot: EuropeSnapshot,
  { t, locale, years: mountYears, modes: mountModes, euro: mountEuro, inflation }: EuropeComparisonOptions
): EuropeController {
  const full = root.dataset["europe"] !== "debt";
  const state: EuropeState = {
    metric: "debt",
    unit: "gdp",
    aggregate: "EU27_2020",
    year: null,
    expanded: false,
    historyGeos: null,
    historyHidden: [],
    real: false,
    historyYear: null,
    historyCompare: null
  };
  const names = new Intl.DisplayNames([locale], { type: "region" });
  const metricNames: Record<EuropeChartMetric, string> = {
    pensions: t`Pensioni`,
    debt: t`Debito pubblico`,
    TOTAL: t`Spesa pubblica totale`,
    GF01: t`Servizi pubblici generali`,
    GF02: t`Difesa`,
    GF03: t`Ordine pubblico e sicurezza`,
    GF04: t`Affari economici`,
    GF05: t`Protezione dell’ambiente`,
    GF06: t`Abitazioni e servizi collettivi`,
    GF07: t`Sanità`,
    GF08: t`Cultura, ricreazione e religione`,
    GF09: t`Istruzione`,
    GF10: t`Protezione sociale`
  };
  const chartMetrics: readonly EuropeChartMetric[] = ["debt", "pensions", ...FUNCTIONS.filter(isChartMetric)];
  const mainMetrics: readonly EuropeChartMetric[] = ["debt", "TOTAL", "GF07", "GF09"];
  const params = new URLSearchParams(location.search);
  state.metric = full ? (chartMetrics.find(metric => metric === params.get("voce")) ?? "debt") : "debt";
  state.unit = DISPLAY_UNITS.find(unit => unit === params.get("modo")) ?? "gdp";
  const requestedYear = Number(params.get("anno"));
  state.year = Number.isInteger(requestedYear) && requestedYear > 0 ? requestedYear : null;
  state.expanded = params.get("tutti") === "1";
  state.real = params.get("euro") === "oggi";
  const requestedHistoryYear = Number(params.get("annostorico"));
  state.historyYear = Number.isInteger(requestedHistoryYear) && requestedHistoryYear > 0 ? requestedHistoryYear : state.year;
  const fromYear = Number(params.get("da")),
    toYear = Number(params.get("a"));
  if (Number.isInteger(fromYear) && Number.isInteger(toYear) && fromYear > 0 && toYear >= fromYear) state.historyCompare = { fromYear, toYear };
  let activeHistoryYears: readonly number[] = [];
  if (params.has("paesi")) {
    const allowed = [...COUNTRIES, ...AGGREGATES];
    let countries = 0;
    state.historyGeos = [...new Set((params.get("paesi") ?? "").split(","))].filter(geo => {
      if (!allowed.includes(geo)) return false;
      if (geo === "IT" || AGGREGATES.includes(geo)) return true;
      countries++;
      return countries <= siteTheme().countryPalette.length;
    });
    state.historyHidden = (params.get("spenti") ?? "").split(",").filter(geo => state.historyGeos?.includes(geo));
  }
  // I colori stanno in theme.ts e la regola di assegnazione in europe-model.ts, condivisi con le
  // pagine "Come va
  // l'Italia?": lo stesso paese ha la stessa tinta ovunque, l'Italia è l'unica azzurra e finite
  // le tinte le caselle in eccesso si disattivano.
  let historyColors = new Map<string, string>();
  const historyColor = (geo: string): string =>
    geo === "IT" ? siteTheme().italyBlue : AGGREGATES.includes(geo) ? siteTheme().aggregateGrey : (historyColors.get(geo) ?? siteTheme().aggregateGrey);
  const units: Record<EuropeDisplayUnit, string> = { gdp: t`% del PIL`, spending: t`% della spesa pubblica totale`, perCapita: t`Euro per abitante` };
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
  const decimalFormatter = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const integerFormatter = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
  const signedDecimalFormatter = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: "exceptZero" });
  const signedIntegerFormatter = new Intl.NumberFormat(locale, { maximumFractionDigits: 0, signDisplay: "exceptZero" });
  const dateFormatter = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });
  const priceFactor = (year: number): number | null => {
    const base = inflation?.index[inflation.latestYear],
      at = inflation?.index[year];
    return base !== undefined && at !== undefined && Number.isFinite(base) && base > 0 && Number.isFinite(at) && at > 0 ? base / at : null;
  };
  const realEuros = (): boolean => state.real && state.unit === "perCapita";
  const uncovered = (year: number): boolean => realEuros() && priceFactor(year) === null;
  const displayFactor = (year: number): number => (realEuros() ? (priceFactor(year) ?? 1) : 1);
  const viewCell = (geo: string, year: number): EuropeObservation => {
    const cell = observation(snapshot, state.metric, state.unit, geo, year);
    return { ...cell, value: cell.value === null ? null : cell.value * displayFactor(year) };
  };
  const format = (value: number | null, unit: EuropeDisplayUnit = state.unit): string =>
    isFiniteNumber(value)
      ? (unit === "perCapita" ? integerFormatter : decimalFormatter).format(value) + (unit === "perCapita" ? "\u00a0€" : "%")
      : t`Non disponibile`;
  // Sugli assi bastano i numeri interi: i decimali restano nelle etichette e nelle tabelle.
  const formatAxis = (value: number): string => integerFormatter.format(value) + (state.unit === "perCapita" ? "\u00a0€" : "%");
  const gap = (a: number | null, b: number | null, unit: EuropeDisplayUnit = state.unit): string => {
    if (!isFiniteNumber(a) || !isFiniteNumber(b)) return t`Non disponibile`;
    const decimals = unit === "perCapita" ? 0 : 1;
    const delta = Number((a - b).toFixed(decimals));
    return (
      (unit === "perCapita" ? signedIntegerFormatter : signedDecimalFormatter).format(delta) + (unit === "perCapita" ? t` €/abitante` : t` punti percentuali`)
    );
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
  const priceBasis = (year: number): string =>
    !realEuros()
      ? ""
      : !inflation
        ? t`L’indice ISTAT NIC non è disponibile: gli importi restano nominali.`
        : uncovered(year)
          ? t`L’indice ISTAT NIC non copre il ${year}: questo valore resta nominale.`
          : t`Euro ${inflation.latestYear}, indice italiano ISTAT NIC: stessa base per tutti i paesi.`;
  const nominalDisclosure = (geo: string, year: number): string =>
    realEuros()
      ? `<small class="amount-disclosure">${escapeHtml(t`Calcolo del portale, senza rivalutazione: ${format(observation(snapshot, state.metric, state.unit, geo, year).value)}.`)} ${escapeHtml(priceBasis(year))}</small>`
      : "";
  const inflationScope = (): string =>
    inflation
      ? t`Usiamo l’indice italiano ISTAT NIC per riportare tutti gli importi alla stessa base. Non misura l’inflazione di ciascun paese né corregge le differenze nel costo della vita.`
      : t`L’indice ISTAT NIC non è disponibile: gli importi restano nominali.`;
  const compactCell = (geo: string, year: number, cell = viewCell(geo, year)): string =>
    `${showCell(cell, state.unit, true)}${realEuros() && !uncovered(year) ? `<small class="europe-nominal">${escapeHtml(t`Nominale: ${format(observation(snapshot, state.metric, state.unit, geo, year).value)}`)}</small>` : ""}`;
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
    `${escapeHtml(t`Fonte: Eurostat`)} · ${sourceCodes().map(codeLink).join(" · ")}${state.unit === "perCapita" ? ` · ${escapeHtml(t`importo per abitante: calcolo del portale`)}` : ""}${realEuros() && inflation ? ` · <a href="${escapeHtml(inflation.source.url)}">ISTAT NIC</a>` : ""}`;
  const option = (value: string | number, name: string | number): string => `<option value="${escapeHtml(value)}">${escapeHtml(name)}</option>`;
  const shareHelpId = `${root.id || "europe"}-share-help`;
  root.innerHTML = `
    <div class="europe-topics" role="group" aria-label="${escapeHtml(t`Che cosa confrontiamo`)}">
      ${
        full
          ? mainMetrics
              .map(metric => `<button type="button" data-topic="${metric}" aria-pressed="false">${escapeHtml(metricNames[metric])}</button>`)
              .join("") +
            `<details class="europe-other-topics"><summary data-other-topic>${escapeHtml(t`Altri ${chartMetrics.length - mainMetrics.length} confronti`)}</summary><label>${escapeHtml(t`Che cosa confrontiamo`)}<select data-control="metric"><option value="" disabled>${escapeHtml(t`Scegli il confronto`)}</option>${chartMetrics
              .filter(metric => !mainMetrics.includes(metric))
              .sort((a, b) => metricNames[a].localeCompare(metricNames[b], locale))
              .map(metric => option(metric, metricNames[metric]))
              .join("")}</select></label></details>`
          : ""
      }
    </div>

    <p class="europe-announcement" role="status" data-announcement></p>
    <div data-output>
      <div class="europe-visuals"><section class="analysis-playground europe-ranking" id="europe-ranking">
        <header class="playground-head"><div class="europe-answer" data-answer></div></header>
        <div class="playground-stage"><div class="europe-ranking-content">
        <div class="europe-chart-heading"><h2 class="card-question" data-heading></h2></div>
        <p class="europe-chart-hint" data-ranking-subject></p>
        <div class="europe-native-bars" data-bars></div>
        <p class="europe-chart-hint" data-ranking-note></p>
        <p class="europe-chart-hint europe-benchmark" data-benchmark></p>
        <button type="button" class="europe-expand" data-expand aria-expanded="false">${escapeHtml(t`Apri la classifica completa`)}</button>
        <p data-coverage></p>
        <p class="europe-chart-hint" data-flags></p>
        <p class="europe-chart-hint" data-missing></p>
        </div></div>
        <div class="playground-years"><div class="timeline-controls" data-years></div></div>
        <div class="playground-measure"><div data-units></div><p class="europe-chart-hint" id="${escapeHtml(shareHelpId)}" data-share-help hidden></p></div>
        <div class="playground-euro"><div data-euro="ranking"></div><p class="europe-chart-hint" data-price-scope="ranking"></p></div>
        <footer class="playground-foot">
        <p class="europe-chart-hint" data-answer-note></p>
        <details class="europe-history-details"><summary>${escapeHtml(t`Tutti i valori in tabella`)}</summary><div data-ranking></div><p class="europe-chart-hint" data-ranking-table-note></p></details>
        <p class="europe-panel-foot" data-ranking-source></p>
        <button type="button" class="playground-share" data-share="europe-ranking">${escapeHtml(t`Condividi`)}</button></footer>
      </section>
      <details class="europe-panel europe-history-panel" id="europe-history" data-history-disclosure open><summary>${escapeHtml(t`Come è cambiato nel tempo`)}</summary><div class="europe-history-layout"><div class="europe-history-intro">
        <p data-history-subject></p>
        <p class="europe-chart-hint" data-history-selection></p>
        <details class="europe-country-picker"><summary>${escapeHtml(t`Aggiungi o rimuovi paesi`)}</summary><fieldset data-history-countries><legend>${escapeHtml(t`Paesi e aggregati nella serie storica`)}</legend></fieldset></details>
        <div class="europe-history-legend" data-history-legend></div>
        <p data-history-empty></p>
        </div><div class="europe-history-plot">
        <div class="europe-history-values" data-history-values></div>
        <div class="europe-history" data-history role="slider" tabindex="0" aria-label="${escapeHtml(t`Anno della serie storica`)}"></div>
        <p class="europe-chart-hint" data-history-flags></p>
        <p class="europe-chart-hint" data-history-price-coverage></p>
        </div><div class="europe-history-controls">
        <div class="timeline-controls" data-history-years></div>
        <div data-euro="history"></div><p class="europe-chart-hint" data-price-scope="history"></p>
        </div><div class="timeline-compare europe-history-comparison" data-history-comparison hidden></div><footer class="europe-history-foot"><p class="europe-panel-foot" data-history-source></p>
        <button type="button" class="playground-share" data-share="europe-history">${escapeHtml(t`Condividi`)}</button></footer></div>
        <details class="europe-history-details"><summary>${escapeHtml(t`Apri tutti i valori storici`)}</summary><div class="europe-table-scroll" data-history-table></div><p class="europe-chart-hint" data-history-table-note></p></details>
      </details></div>
    </div>
    <details class="europe-method"><summary>${escapeHtml(t`Fonti e metodo di calcolo`)}</summary><div data-method></div></details>`;

  const el = (selector: string): HTMLElement => mustBe(root.querySelector(selector), HTMLElement, selector);
  const selectEl = (selector: string): HTMLSelectElement => mustBe(root.querySelector(selector), HTMLSelectElement, selector);
  const charts: EChartsInstance[] = [];
  // Se la libreria non è arrivata (rete lenta, blocco del browser) il riquadro sparisce e la
  // pagina resta leggibile con la tabella dei valori: prima questa pagina era l'unica a
  // fermarsi con un errore, mentre le altre quattro degradavano. Ora fanno tutte così.
  const initChart = (selector: string): EChartsInstance | null => {
    const node = el(selector);
    const chart = echartsLibrary()?.init(node, null, { renderer: "svg" }) ?? null;
    if (!chart) {
      node.hidden = true;
      return null;
    }
    charts.push(chart);
    return chart;
  };
  let history: EChartsInstance | null = null;
  let historyOption: EChartsOption | null = null;
  let appliedHistoryOption: EChartsOption | null = null;
  let historySignature = "";
  let announceNext = false;
  // La serie storica si disegna solo quando il pannello è aperto: chi lo apre, e la prima resa,
  // riusano l'ultima configurazione costruita da render().
  const applyHistoryOption = (): void => {
    if (!history && historyOption && !disclosure.hidden && !el("[data-history]").hidden) history = initChart("[data-history]");
    if (history && historyOption && appliedHistoryOption !== historyOption) {
      history.setOption(historyOption, true);
      appliedHistoryOption = historyOption;
    }
  };
  const geographies = (): string[] => ["IT", state.aggregate];

  function render(): void {
    const historyPalette = siteTheme().countryPalette;
    const geos = geographies();
    // Un solo annuncio per chi usa un lettore di schermo. Prima la tessera della risposta era una
    // regione live riscritta per intero (sei righe a ogni tocco) e questo paragrafo ne aggiungeva
    // un secondo: adesso parla solo questo, e solo quando il lettore ha cambiato un controllo.
    const speak = announceNext;
    announceNext = false;
    if (full) selectEl('[data-control="metric"]').value = state.metric;
    const oldYear = state.year;
    const oldUnit = state.unit;
    const shareDisabled = ["debt", "TOTAL", "pensions"].includes(state.metric);
    // Un link può chiedere una quota non applicabile: il ripiego viene spiegato accanto alle tab.
    const shareHelpText: Partial<Record<EuropeChartMetric, string>> = {
      debt: t`Per il debito la % della spesa non si applica: si accumula negli anni, non è una spesa annuale.`,
      pensions: t`Per le pensioni la % della spesa non si applica: queste pensioni includono regimi pubblici e privati.`,
      TOTAL: t`Per la spesa totale la % della spesa non si applica: sarebbe sempre 100% per ogni paese.`
    };
    const shareHelp = shareHelpText[state.metric];
    el("[data-share-help]").textContent = shareHelp ?? "";
    el("[data-share-help]").hidden = !shareHelp || state.unit !== "spending";
    if (shareDisabled && state.unit === "spending") state.unit = "gdp";
    mountModes(
      el("[data-units]"),
      DISPLAY_UNITS.filter(unit => unit !== "spending" || !shareDisabled).map(id => ({ id, label: units[id] })),
      state.unit,
      value => {
        state.unit = pick(DISPLAY_UNITS, value, "misura del confronto");
        announceNext = true;
        render();
      }
    );
    if (full) {
      for (const button of root.querySelectorAll<HTMLElement>("[data-topic]"))
        button.setAttribute("aria-pressed", String(button.dataset["topic"] === state.metric));
      el("[data-other-topic]").textContent = mainMetrics.includes(state.metric)
        ? t`Altri ${chartMetrics.length - mainMetrics.length} confronti`
        : metricNames[state.metric];
    }
    const years = availableYears(snapshot, state.metric, state.unit, geos);
    const chosenYear = state.year;
    if (chosenYear === null || !years.includes(chosenYear)) state.year = years.at(-1) ?? null;
    mountYears(el("[data-years]"), {
      years,
      selected: state.year,
      compare: null,
      onCompare: null,
      onSelect: year => {
        state.year = year;
        announceNext = true;
        render();
      }
    });
    const notices = [
      !years.length
        ? t`Nessun anno comune disponibile per questo confronto. Prova un’altra misura.`
        : oldYear !== null && oldYear !== state.year
          ? t`Anno aggiornato da ${oldYear} a ${state.year}: è l’ultimo anno comune disponibile per questa selezione.`
          : ""
    ];
    if (oldUnit !== state.unit) notices.push(t`Misura aggiornata a % del PIL: la quota sulla spesa totale non si applica a questo indicatore.`);
    el("[data-announcement]").textContent = notices.filter(Boolean).join(" ");
    el(".europe-ranking-content").hidden = !years.length;
    el("[data-years]").hidden = !years.length;
    disclosure.hidden = !years.length;
    el("[data-answer]").hidden = !years.length;
    const unitHelp =
      state.unit === "gdp"
        ? t`Quanto pesa sull’economia del Paese. Fonte: Eurostat.`
        : state.unit === "spending"
          ? t`Su 100 euro di spesa pubblica, quanti vanno a questa voce. Fonte: Eurostat.`
          : t`Euro nominali per abitante, senza correzione per il costo della vita. Fonte: Eurostat; calcolo del portale.`;

    renderMethod();
    for (const host of root.querySelectorAll<HTMLElement>("[data-euro]"))
      mountEuro(host, {
        kind: state.unit === "perCapita" ? "euro" : "share",
        checked: state.real,
        onChange: real => {
          state.real = real;
          render();
        }
      });
    for (const node of root.querySelectorAll<HTMLElement>("[data-price-scope]")) {
      node.hidden = !realEuros();
      node.textContent = inflationScope();
    }
    if (!years.length) {
      syncUrl();
      return;
    }
    // Da qui in poi l'anno c'è per forza: la riga sopra ha appena scelto l'ultimo disponibile.
    const year = must(state.year, "anno del confronto");
    const data = geos
      .map(geo => ({ geo, ...viewCell(geo, year) }))
      .sort((a, b) => sortValue(b.value) - sortValue(a.value) || label(a.geo).localeCompare(label(b.geo), locale));
    const ranks = ranking(snapshot, state.metric, state.unit, year, displayFactor(year)),
      italyRank = ranks.rows.find(row => row.geo === "IT");
    const featured = [
      ...new Map([...featuredCountries(ranks.rows), ...ranks.rows.filter(row => row.geo === "FR" || row.geo === "DE")].map(row => [row.geo, row])).values()
    ].sort((a, b) => a.rank - b.rank);
    const visibleRows = state.expanded ? ranks.rows : featured;
    state.historyGeos ??= ["IT", "FR", "DE", state.aggregate];
    const historyGeos = state.historyGeos;
    historyColors = assignCountryColors(historyGeos, historyColors, siteTheme().countryPalette, siteTheme().countryColors);
    // Le linee spente restano nella legenda: spegnerle e’ reversibile con lo stesso tocco.
    const visibleGeos = historyGeos.filter(geo => !state.historyHidden.includes(geo));
    // Italia e aggregati hanno un colore proprio e non consumano la tavolozza: il limite vale solo
    // per gli altri paesi.
    const pickedCountries = historyGeos.filter(geo => geo !== "IT" && !AGGREGATES.includes(geo)).length;
    el("[data-expand]").textContent = state.expanded ? t`Mostra la sintesi` : t`Apri la classifica completa`;
    el("[data-expand]").setAttribute("aria-expanded", String(state.expanded));
    el("[data-expand]").hidden = ranks.rows.length <= featured.length;
    // Gli aggregati aprono l'elenco: la classifica ha la linea di riferimento UE-27, la serie
    // storica non poteva averla in nessun modo e il tratteggio "aggregato" non compariva mai.
    const pickable = [...AGGREGATES, ...[...COUNTRIES].sort((a, b) => label(a).localeCompare(label(b), locale))];
    el("[data-history-countries]").innerHTML =
      `<legend>${escapeHtml(t`Paesi e aggregati nella serie storica`)}</legend>${pickable.map(geo => `<label><input type="checkbox" data-history-geo="${geo}" ${historyGeos.includes(geo) ? "checked" : ""}${!historyGeos.includes(geo) && geo !== "IT" && !AGGREGATES.includes(geo) && pickedCountries >= historyPalette.length ? " disabled" : ""}>${escapeHtml(label(geo))}</label>`).join("")}${pickedCountries >= historyPalette.length ? `<p class="europe-chart-hint">${escapeHtml(t`Puoi confrontare fino a ${historyPalette.length} paesi oltre all’Italia: per aggiungerne un altro togline uno.`)}</p>` : ""}`;
    el("[data-flags]").textContent = flagLegend(visibleRows);
    const italy = must(
      data.find(row => row.geo === "IT"),
      "riga dell'Italia nel confronto"
    );
    const aggregate = must(
      data.find(row => row.geo === state.aggregate),
      `riga dell'aggregato ${state.aggregate}`
    );
    el("[data-heading]").textContent = t`Classifica`;
    // Sotto il titolo la scheda dice che cosa mette in fila e in quale unità: scorrendo fino alle
    // barre il riquadro della risposta e i due menu sono già fuori schermo.
    el("[data-ranking-subject]").textContent =
      `${metricNames[state.metric]} · ${units[state.unit]} · ${year}` +
      (state.unit === "perCapita" ? ` · ${t`calcolo del portale`}` : "") +
      (realEuros() ? ` · ${priceBasis(year)}` : "");
    // Le posizioni restano quelle reali anche quando la sintesi salta i paesi intermedi.
    el("[data-ranking-note]").textContent = state.expanded
      ? t`Dal valore più alto al più basso, non dal migliore al peggiore.`
      : t`Sintesi con i paesi in cima, Italia, Francia e Germania quando disponibili. Le posizioni sono quelle della classifica completa.`;
    el("[data-answer]").innerHTML =
      `<div class="europe-result-main"><span>${escapeHtml(t`Italia`)} · ${escapeHtml(metricNames[state.metric])} · ${year}</span><strong>${showCell(italy)}</strong><span>${escapeHtml(units[state.unit])}</span>${nominalDisclosure("IT", year)}</div>
      <div class="europe-result-context"><strong>${escapeHtml(italyRank ? t`${italyRank.rank}ª su ${ranks.rows.length}` : t`Non disponibile`)}</strong><span>${escapeHtml(t`tra gli Stati UE con dati, dal valore più alto al più basso`)}${italyRank?.tied ? ` · ${escapeHtml(t`a pari merito`)}` : ""}</span>
      </div>`;
    el("[data-answer-note]").textContent = [
      realEuros() ? priceBasis(year) : unitHelp,
      realEuros() && !uncovered(year)
        ? t`UE-27 nel complesso: ${format(aggregate.value)}. Differenza Italia-UE27: ${gap(italy.value, aggregate.value)}. Importi rivalutati e differenza: calcoli del portale.`
        : t`UE-27 nel complesso: ${format(aggregate.value)} (Eurostat). Differenza Italia-UE27: ${gap(italy.value, aggregate.value)}, calcolo del portale.`,
      state.metric === "pensions" ? t`Pensioni: regimi collettivi pubblici e privati (ESSPROS).` : ""
    ]
      .filter(Boolean)
      .join(" ");
    const rankSaid = italyRank ? t`${italyRank.rank}ª su ${ranks.rows.length}` : t`posizione non disponibile`;
    // Il valore porta già il simbolo (% o €): qui serve solo la coda che dice di che cosa è quota,
    // altrimenti l'annuncio dice "4,0% % del PIL".
    const unitSaid = { gdp: t`del PIL`, spending: t`della spesa pubblica totale`, perCapita: t`per abitante` }[state.unit];
    // Il valore va detto a chi non vede, non riscritto sopra la tessera che lo dice già: la frase
    // sta nella regione live come testo nascosto, gli avvisi su anno e misura restano visibili.
    if (speak)
      el("[data-announcement]").innerHTML =
        `<span class="visually-hidden">${escapeHtml(t`${metricNames[state.metric]}, Italia ${year}: ${format(italy.value)} ${unitSaid}, ${rankSaid}.`)}</span>${escapeHtml(el("[data-announcement]").textContent)}`;
    el("[data-benchmark]").textContent = t`Riferimento UE-27: ${format(aggregate.value)}, Italia inclusa.`;
    el("[data-missing]").textContent = ranks.missing.length ? t`Dati non disponibili` + ": " + ranks.missing.map(geo => label(geo)).join(", ") : "";
    el("[data-coverage]").textContent =
      ranks.rows.length < 27 ? t`${ranks.rows.length} paesi su 27 con dati nel ${year}. Aggregati esclusi dalla classifica.` : "";
    // La didascalia porta anche il riferimento UE-27: dentro la tabella lunga la frase sotto le
    // barre è già fuori schermo, e il confronto con la UE è la domanda della pagina. L'unità sta
    // nell'intestazione della terza colonna, che resta agganciata in alto mentre si scorre.
    // .is-peer non c'è più: ranking() costruisce le righe solo dai 27 Stati, quindi l'aggregato
    // non era mai una riga e la classe non si accendeva mai.
    el("[data-ranking]").innerHTML =
      `<table class="europe-table europe-ranking-table"><caption>${escapeHtml(t`${metricNames[state.metric]} · ${year} · UE-27 nel complesso: ${format(aggregate.value)}`)}</caption><thead><tr><th scope="col">#</th><th scope="col">${escapeHtml(t`Paese`)}</th><th scope="col">${escapeHtml(units[state.unit])}</th></tr></thead><tbody>${ranks.rows.map(row => `<tr class="${row.geo === "IT" ? "is-italy" : ""}"><td>${row.rank}${row.tied ? ` <abbr class="europe-flag" title="${escapeHtml(t`a pari merito`)}" aria-label="${escapeHtml(t`a pari merito`)}">=</abbr>` : ""}</td><th scope="row">${escapeHtml(label(row.geo))}</th><td>${compactCell(row.geo, year, row)}</td></tr>`).join("")}</tbody></table>`;
    // Sotto la tabella: che cosa è calcolo del portale, che cosa vuol dire "=" e le sigle della
    // fonte presenti in queste righe.
    el("[data-ranking-table-note]").textContent = [
      priceBasis(year),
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
    activeHistoryYears = historyYearsList;
    el("[data-history]").hidden = !visibleGeos.length || !historyYearsList.length;
    if (visibleGeos.length && !historyYearsList.length) el("[data-history-empty]").textContent = t`Dati non disponibili`;
    if (state.historyYear === null || !historyYearsList.includes(state.historyYear)) state.historyYear = historyYearsList.at(-1) ?? null;
    if (state.historyCompare && (!historyYearsList.includes(state.historyCompare.fromYear) || !historyYearsList.includes(state.historyCompare.toYear)))
      state.historyCompare = null;
    mountYears(el("[data-history-years]"), {
      years: historyYearsList,
      selected: state.historyYear,
      compare: state.historyCompare
        ? { from: historyYearsList.indexOf(state.historyCompare.fromYear), to: historyYearsList.indexOf(state.historyCompare.toYear) }
        : null,
      onSelect: year => {
        state.historyYear = year;
        state.historyCompare = null;
        render();
      },
      onCompare: range => {
        state.historyCompare = range
          ? { fromYear: must(historyYearsList[range.from], "primo anno del confronto"), toYear: must(historyYearsList[range.to], "ultimo anno del confronto") }
          : null;
        render();
      }
    });
    renderHistoryValues(visibleGeos);
    // Anche questo grafico dice che cosa disegna e in quale misura: sul telefono i due menu sono
    // circa mille pixel più in alto e sull'asse c'è solo il simbolo "%", uguale per la % del PIL e
    // per la % della spesa.
    el("[data-history-subject]").textContent = historyYearsList.length
      ? `${metricNames[state.metric]} · ${units[state.unit]} · ${must(historyYearsList[0], "primo anno della serie storica")}-${must(historyYearsList.at(-1), "ultimo anno della serie storica")}` +
        (state.unit === "perCapita" ? ` · ${t`calcolo del portale`}` : "")
      : "";
    // La frase smetteva di essere vera al primo tocco sulle caselle: adesso dice quale delle due
    // selezioni si sta guardando.
    const defaultSelection = historyGeos.join(",") === ["IT", "FR", "DE", state.aggregate].join(",");
    el("[data-history-selection]").textContent = defaultSelection
      ? t`Italia, Francia, Germania e UE-27, seguite nel tempo.`
      : historyGeos.length === 1
        ? t`Selezione tua: 1 linea nel grafico.`
        : t`Selezione tua: ${historyGeos.length} linee nel grafico.`;
    const historyCells: EuropeObservation[] = [];
    // Nelle intestazioni della tabella storica torna il pallino della linea e la colonna Italia è
    // evidenziata come nella classifica: il colore è l'unico modo per ritrovare la serie appena
    // vista nel grafico.
    el("[data-history-table]").innerHTML =
      `<table class="europe-table europe-history-table"><caption>${escapeHtml(metricNames[state.metric])} · ${escapeHtml(units[state.unit])}</caption><thead><tr><th scope="col">${escapeHtml(t`Anno`)}</th>${historyGeos.map(geo => `<th scope="col" class="${geo === "IT" ? "is-italy" : ""}"><i aria-hidden="true" style="--chip:${historyColor(geo)}"></i>${escapeHtml(label(geo))}</th>`).join("")}</tr></thead><tbody>${[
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
    // La nota sta fuori dal riquadro che scorre di lato, quindi si legge per intero: la didascalia
    // dentro la tabella è larga quanto la tabella e con molti paesi scorre via a destra.
    el("[data-history-table-note]").textContent = [
      t`Gli anni scendono dal più recente al più lontano; nel grafico qui sopra vanno da sinistra a destra.`,
      state.unit === "perCapita" ? t`Valori per abitante: calcolo del portale su dati Eurostat. La tabella conserva gli importi nominali.` : "",
      t`n.d.: valore non pubblicato per quell’anno.`,
      flagLegend(historyCells)
    ]
      .filter(Boolean)
      .join(" ");
    el("[data-history-source]").innerHTML = panelSource();
    // Il pallino davanti a ogni riga è quello della serie: nel tooltip il colore della linea si
    // ritrova accanto al nome del paese, azzurro per l'Italia.
    // Le righe scendono dal valore più alto al più basso, come le linee sul bordo destro: così la
    // riga in cima al riquadro è la linea in cima al grafico.
    const tooltip = {
      trigger: "axis",
      confine: true,
      formatter: (params: readonly EuropeTooltipParam[]): string =>
        [...params]
          .filter(p => p.data !== undefined && p.data.value !== null)
          .sort((a, b) => (b.data?.value ?? -Infinity) - (a.data?.value ?? -Infinity))
          .map(p => {
            const cell = must(p.data, "punto della serie nel tooltip");
            const year = Number(p.axisValue);
            const geo = historyGeos.find(geo => label(geo) === p.seriesName);
            return `${p.marker ?? ""}${escapeHtml(p.seriesName)}: ${geo && historyYearsList.includes(year) ? compactCell(geo, year, cell) : escapeHtml(format(cell.value))}${cell.flag ? ` [${escapeHtml(flags(cell.flag))}]` : ""}`;
          })
          .join("<br>")
    };
    const min = Math.min(0, ...visibleRows.map(row => row.value), aggregate.value ?? 0);
    const max = Math.max(0, ...visibleRows.map(row => row.value), aggregate.value ?? 0);
    const span = max - min || 1;
    const track = (value: number, color: string, reference = false): string =>
      `<span class="europe-native-track${reference ? " reference" : ""}" aria-hidden="true"><i style="left:${((Math.min(0, value) - min) / span) * 100}%;width:${(Math.abs(value) / span) * 100}%;background:${color}"></i></span>`;
    el("[data-bars]").innerHTML =
      visibleRows
        .map(
          row =>
            `<div class="europe-country-row${row.geo === "IT" ? " is-italy" : ""}" data-country-row="${row.geo}"><span class="europe-rank">${row.rank}${row.tied ? "=" : ""}</span><span>${escapeHtml(label(row.geo))}</span>${track(row.value, row.geo === "IT" ? siteTheme().italyBlue : siteTheme().barGrey)}<b>${compactCell(row.geo, year, row)}</b></div>`
        )
        .join("") +
      `<div class="europe-country-row europe-reference"><span></span><span>${escapeHtml(t`UE-27`)}</span>${aggregate.value === null ? "<span></span>" : track(aggregate.value, siteTheme().aggregateGrey, true)}<b>${compactCell(state.aggregate, year, aggregate)}</b></div>`;

    const nextHistorySignature = JSON.stringify([
      state.metric,
      state.unit,
      historyGeos,
      visibleGeos,
      state.real,
      state.historyYear,
      state.historyCompare,
      siteTheme()
    ]);
    if (historySignature !== nextHistorySignature) {
      historySignature = nextHistorySignature;
      const shownFlags: EuropeObservation[] = [];
      historyOption = {
        animation: false,
        color: visibleGeos.map(geo => historyColor(geo)),
        legend: { show: false },
        grid: { left: 4, right: 12, top: 16, bottom: 24, containLabel: true },
        tooltip: {
          ...tooltip,
          formatter: (params: readonly EuropeTooltipParam[]): string =>
            `${escapeHtml(params[0]?.axisValue ?? "")}<br>${tooltip.formatter(params)}${realEuros() ? `<br>${escapeHtml(priceBasis(Number(params[0]?.axisValue)))}` : ""}`
        },
        xAxis: { type: "category", data: historyYearsList, axisLabel: { color: siteTheme().muted } },
        yAxis: {
          type: "value",
          axisLabel: { color: siteTheme().muted, formatter: (value: number): string => formatAxis(value) },
          splitLine: { lineStyle: { color: siteTheme().line } }
        },
        // La linea dell'Italia è nettamente più spessa e passa sopra le altre: è il paese di cui
        // parla la pagina, si deve trovare senza cercare la pastiglia nella legenda.
        series: visibleGeos.flatMap((geo, geoIndex) => {
          const segments = realEuros() && historyYearsList.some(uncovered) ? [false, true] : [false];
          return segments.map((nominalSegment, segmentIndex) => ({
            id: geo + (nominalSegment ? "-nominal" : "-main"),
            type: "line",
            name: label(geo),
            connectNulls: false,
            symbol: "circle",
            symbolSize: geo === "IT" ? 7 : 5,
            z: geo === "IT" ? 5 : 3,
            itemStyle: { color: historyColor(geo) },
            lineStyle: { color: historyColor(geo), width: geo === "IT" ? 4 : 1.75, type: nominalSegment || AGGREGATES.includes(geo) ? "dashed" : "solid" },
            markLine:
              geoIndex === 0 && segmentIndex === 0 && state.historyYear !== null
                ? {
                    silent: true,
                    symbol: "none",
                    label: { show: false },
                    lineStyle: { color: siteTheme().muted, type: "dashed", width: 1 },
                    data: [{ xAxis: historyYearsList.indexOf(state.historyYear) }]
                  }
                : undefined,
            markArea:
              geoIndex === 0 && segmentIndex === 0 && state.historyCompare
                ? {
                    silent: true,
                    data: [
                      [
                        { xAxis: historyYearsList.indexOf(state.historyCompare.fromYear), itemStyle: { color: siteTheme().bandSelected } },
                        { xAxis: historyYearsList.indexOf(state.historyCompare.toYear) }
                      ]
                    ] as const
                  }
                : undefined,
            data: historyYearsList.map(historyYear => {
              if (nominalSegment !== uncovered(historyYear)) return { value: null, flag: "" };
              const cell = viewCell(geo, historyYear);
              if (cell.flag) shownFlags.push(cell);
              return cell.flag
                ? { ...cell, symbolSize: geo === "IT" ? 8 : 6, itemStyle: { color: siteTheme().card, borderColor: historyColor(geo), borderWidth: 2 } }
                : cell;
            })
          }));
        })
      };
      // Le stesse sigle della classifica, ma calcolate sulle linee accese: prima la riga delle
      // segnalazioni parlava solo delle righe della classifica.
      el("[data-history-flags]").textContent = shownFlags.length ? `${flagLegend(shownFlags)} · ${t`i punti segnalati dalla fonte sono disegnati vuoti`}` : "";
    }
    if (disclosure.open) applyHistoryOption();
    el("[data-history-price-coverage]").textContent =
      realEuros() && historyYearsList.some(uncovered)
        ? t`Gli anni senza indice ISTAT NIC restano nominali. Il tratteggio li distingue e la linea si interrompe al cambio di base: non sono valori rivalutati.`
        : "";
    for (const node of [el("[data-history]")])
      node.setAttribute("aria-label", t`${metricNames[state.metric]} in ${units[state.unit]}. I valori sono disponibili nelle tabelle.`);
    syncUrl();
  }

  function renderHistoryValues(geos: readonly string[]): void {
    const year = state.historyYear;
    const node = el("[data-history]");
    node.setAttribute("aria-valuemin", String(activeHistoryYears[0] ?? ""));
    node.setAttribute("aria-valuemax", String(activeHistoryYears.at(-1) ?? ""));
    node.setAttribute("aria-valuenow", String(year ?? ""));
    node.setAttribute(
      "aria-valuetext",
      year === null ? t`Non disponibile` : `${year}: ${geos.map(geo => `${label(geo)} ${format(viewCell(geo, year).value)}`).join("; ")}`
    );
    el("[data-history-values]").innerHTML =
      year === null
        ? ""
        : `<b>${year}</b><div class="europe-value-grid">${geos.map(geo => `<div data-value-geo="${geo}"><span>${escapeHtml(label(geo))}</span><b>${compactCell(geo, year)}</b></div>`).join("")}</div>${realEuros() ? `<p class="amount-disclosure">${escapeHtml(priceBasis(year))}</p>` : ""}`;
    const comparison = el("[data-history-comparison]");
    const range = state.historyCompare;
    comparison.hidden = !range || !geos.length;
    if (!range || !geos.length) {
      comparison.replaceChildren();
      return;
    }
    const mixed = uncovered(range.fromYear) !== uncovered(range.toYear);
    comparison.innerHTML = `<b>${range.fromYear} → ${range.toYear}</b><div class="europe-comparison-grid">${geos
      .map(geo => {
        const a = viewCell(geo, range.fromYear),
          b = viewCell(geo, range.toYear);
        const difference =
          a.value === null || b.value === null
            ? t`Dati non disponibili`
            : mixed
              ? t`I due valori hanno basi diverse: non calcoliamo la differenza fra un importo nominale e uno rivalutato.`
              : t`Variazione, calcolo del portale: ${gap(b.value, a.value)}.`;
        return `<section><b>${escapeHtml(label(geo))}</b><p>${range.fromYear}: ${compactCell(geo, range.fromYear, a)}<br>${range.toYear}: ${compactCell(geo, range.toYear, b)}</p><p>${escapeHtml(difference)}</p></section>`;
      })
      .join(
        ""
      )}</div>${realEuros() ? `<p>${range.fromYear}: ${escapeHtml(priceBasis(range.fromYear))}<br>${range.toYear}: ${escapeHtml(priceBasis(range.toYear))}</p>` : ""}`;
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
    const date = (value: string): string => dateFormatter.format(new Date(value));
    el("[data-method]").innerHTML = `<h2>${escapeHtml(t`Come leggere il confronto`)}</h2>
      <p>${escapeHtml(state.metric === "pensions" ? t`Pensioni ESSPROS: regimi collettivi pubblici e privati, inclusi vecchiaia, invalidità, superstiti e pensionamento anticipato. Il valore per abitante non è la pensione media dei pensionati.` : t`Stesso anno e stessa definizione per tutti: amministrazioni pubbliche, inclusi enti locali e previdenza. Le categorie europee COFOG non coincidono con le missioni del bilancio dello Stato.`)}</p>
      <p>${escapeHtml(state.metric === "debt" ? t`Il debito è lo stock lordo consolidato di Maastricht a fine anno: la stessa definizione Eurostat usata nella pagina Debito. Gli interessi BDAP sono invece una spesa annuale del bilancio dello Stato.` : state.metric === "pensions" ? t`Spesa annuale per pensioni pubblicata da Eurostat; il perimetro non coincide con la sola spesa delle amministrazioni pubbliche.` : t`La spesa è un flusso annuale di contabilità nazionale. Protezione sociale comprende più delle sole pensioni; servizi pubblici generali comprende anche gli interessi.`)}</p>
      <p>${escapeHtml(t`Gli aggregati comprendono l’Italia e usano totali europei, non la media aritmetica dei valori nazionali. Le serie storiche mantengono la composizione fissa indicata dalla fonte.`)} ${escapeHtml(snapshot.geographies[state.aggregate])}.</p>
      ${state.unit === "perCapita" ? `<p>${escapeHtml(t`Elaborazione del portale: importo Eurostat in milioni di euro × 1.000.000 ÷ popolazione dello stesso territorio. Euro nominali, senza correzione per il costo della vita.`)} ${escapeHtml(state.metric === "debt" ? t`Per il debito di fine anno si usa la popolazione al 1° gennaio dell’anno successivo. Non è un debito personale di ciascun abitante.` : t`Per la spesa si usa la popolazione media dello stesso anno.`)}</p>` : `<p>${escapeHtml(t`Le percentuali sono pubblicate direttamente da Eurostat. Gli scarti sono in punti percentuali; il controllo di rivalutazione monetaria non si applica a questi rapporti.`)}</p>`}
      <p>${escapeHtml(t`La posizione segue i valori visualizzati: un decimale per le percentuali, euro interi per abitante. I pari merito condividono la posizione; gli aggregati non sono paesi in classifica.`)}</p>
      <p>${escapeHtml(t`I dati possono essere rivisti. Le segnalazioni della fonte sono conservate accanto ai valori; le interruzioni di serie e le differenze nazionali vanno considerate nei confronti storici.`)}</p>
      ${realEuros() ? `<p>${escapeHtml(inflationScope())} ${escapeHtml(t`Moltiplichiamo ogni importo nominale per il rapporto fra l’indice dell’anno base e quello dell’anno osservato. Gli anni senza indice restano nominali; la tabella storica conserva i valori senza rivalutazione.`)}</p>` : ""}
      <p>${escapeHtml(realEuros() ? t`Dati Eurostat; rivalutazione del portale con ISTAT NIC.` : t`Fonte esclusiva: Eurostat, Commissione europea.`)} ${codes.map(code => `<a href="https://ec.europa.eu/eurostat/databrowser/view/${code}/default/table?lang=${locale.startsWith("it") ? "it" : "en"}" target="_blank" rel="noreferrer">${code}</a>`).join(" · ")} · <a href="https://ec.europa.eu/eurostat/cache/metadata/en/${state.metric === "pensions" ? "spr_esms" : "gov_10a_exp_esms"}.htm" target="_blank" rel="noreferrer">${escapeHtml(t`Metodologia Eurostat`)}</a></p>
      <p>${escapeHtml(t`Dati acquisiti il ${date(snapshot.source.retrievedAt)}.`)} ${snapshot.source.datasets
        .filter(source => selectedSourceIds.includes(source.id))
        .map(source => `${escapeHtml(source.code)}: ${escapeHtml(t`aggiornato il ${date(source.updated)}`)}`)
        .join(" · ")}</p>`;
  }
  root.addEventListener("change", event => {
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
    const value = mustBe(target, HTMLSelectElement, `[data-control="${control}"]`).value;
    switch (control) {
      case "year":
        state.year = Number(value);
        break;
      case "metric":
        state.metric = pick(chartMetrics, value, "la voce del confronto");
        break;
      case "unit":
        state.unit = pick(DISPLAY_UNITS, value, "la misura del confronto");
        break;
      default:
        throw new PortalError(`Controllo inatteso nel confronto europeo: ${control}`);
    }
    // Il lettore ha cambiato voce, misura o anno: l'annuncio dice il numero nuovo, una volta sola.
    announceNext = true;
    render();
    if (control === "metric") {
      mustBe(root.querySelector(".europe-other-topics"), HTMLDetailsElement, "altri confronti").open = false;
      el("[data-other-topic]").focus({ preventScroll: true });
    }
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
    const chip = root.querySelector(`[data-history-legend] [data-toggle-geo="${geo}"]`);
    if (chip instanceof HTMLElement) chip.focus({ preventScroll: true });
  });
  el("[data-expand]").addEventListener("click", () => {
    state.expanded = !state.expanded;
    render();
  });
  root.querySelector(".europe-topics")?.addEventListener("click", event => {
    const button = event.target instanceof Element ? event.target.closest("[data-topic]") : null;
    if (!(button instanceof HTMLElement)) return;
    state.metric = pick(chartMetrics, button.dataset["topic"] ?? "", "voce del confronto");
    announceNext = true;
    render();
  });
  const disclosure = mustBe(root.querySelector("[data-history-disclosure]"), HTMLDetailsElement, "[data-history-disclosure]");
  disclosure.open = params.get("storia") !== "0" || location.hash === "#europe-history";
  disclosure.addEventListener("toggle", () => {
    syncUrl();
    if (!disclosure.open) return;
    applyHistoryOption();
    history?.resize();
  });
  const resize = new ResizeObserver(() => {
    for (const chart of charts) chart.resize();
  });
  resize.observe(root);
  document.addEventListener("capturepagestate", syncUrl);
  const followHash = (): void => {
    if (location.hash !== "#europe-history") return;
    disclosure.open = true;
    disclosure.scrollIntoView({ block: "start", behavior: "instant" });
  };
  window.addEventListener("hashchange", followHash);
  const historyNode = el("[data-history]");
  const selectHistoryYear = (index: number): void => {
    const year = activeHistoryYears[index];
    if (year === undefined) return;
    state.historyYear = year;
    state.historyCompare = null;
    render();
  };
  historyNode.addEventListener("keydown", event => {
    const current = state.historyYear === null ? 0 : activeHistoryYears.indexOf(state.historyYear);
    const index =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? activeHistoryYears.length - 1
          : event.key === "ArrowLeft"
            ? Math.max(0, current - 1)
            : event.key === "ArrowRight"
              ? Math.min(activeHistoryYears.length - 1, current + 1)
              : null;
    if (index === null) return;
    event.preventDefault();
    selectHistoryYear(index);
  });
  let dragStart: number | null = null;
  const historyIndexAt = (event: PointerEvent, start = false): number | null => {
    if (!history || !activeHistoryYears.length) return null;
    const box = historyNode.getBoundingClientRect();
    const point: readonly [number, number] = [event.clientX - box.left, event.clientY - box.top];
    if (start && !history.containPixel({ gridIndex: 0 }, point)) return null;
    const coords = history.convertFromPixel({ seriesIndex: 0 }, point);
    if (!coords || !Number.isFinite(coords[0])) return null;
    return Math.max(0, Math.min(activeHistoryYears.length - 1, Math.round(coords[0])));
  };
  historyNode.addEventListener("pointerdown", event => {
    if (event.button > 0) return;
    dragStart = historyIndexAt(event, true);
    if (dragStart !== null) historyNode.setPointerCapture(event.pointerId);
  });
  historyNode.addEventListener("pointerup", event => {
    const first = dragStart;
    dragStart = null;
    if (historyNode.hasPointerCapture(event.pointerId)) historyNode.releasePointerCapture(event.pointerId);
    const last = historyIndexAt(event);
    if (first === null || last === null) return;
    if (first === last) selectHistoryYear(last);
    else {
      state.historyCompare = {
        fromYear: must(activeHistoryYears[Math.min(first, last)], "inizio trascinamento"),
        toYear: must(activeHistoryYears[Math.max(first, last)], "fine trascinamento")
      };
      render();
    }
  });
  historyNode.addEventListener("pointercancel", () => {
    dragStart = null;
  });
  root.querySelectorAll<HTMLButtonElement>("[data-share]").forEach(button => {
    button.addEventListener("click", () => {
      syncUrl();
      const url = new URL(location.href);
      url.hash = button.dataset["share"] ?? "europe-ranking";
      window.history.replaceState(null, "", url);
      void navigator.clipboard
        .writeText(url.href)
        .then(() => {
          button.textContent = t`Link copiato`;
        })
        .catch(() => {
          button.textContent = t`Copia il link dalla barra degli indirizzi`;
        });
    });
  });
  function syncUrl(): void {
    if (!full) return;
    const url = new URL(location.href);
    url.searchParams.set("voce", state.metric);
    url.searchParams.set("modo", state.unit);
    if (state.real) url.searchParams.set("euro", "oggi");
    else url.searchParams.delete("euro");
    if (state.historyYear !== null) url.searchParams.set("annostorico", String(state.historyYear));
    else url.searchParams.delete("annostorico");
    if (state.historyCompare) {
      url.searchParams.set("da", String(state.historyCompare.fromYear));
      url.searchParams.set("a", String(state.historyCompare.toYear));
    } else {
      url.searchParams.delete("da");
      url.searchParams.delete("a");
    }
    if (state.year !== null) url.searchParams.set("anno", String(state.year));
    else url.searchParams.delete("anno");
    url.searchParams.set("paesi", (state.historyGeos ?? []).join(","));
    if (state.historyHidden.length) url.searchParams.set("spenti", state.historyHidden.join(","));
    else url.searchParams.delete("spenti");
    if (state.expanded) url.searchParams.set("tutti", "1");
    else url.searchParams.delete("tutti");
    if (!disclosure.open) url.searchParams.set("storia", "0");
    else url.searchParams.delete("storia");
    window.history.replaceState(null, "", url);
  }
  render();
  followHash();
  return {
    render: () => {
      historyColors = new Map();
      render();
    },
    dispose: () => {
      document.removeEventListener("capturepagestate", syncUrl);
      window.removeEventListener("hashchange", followHash);
      resize.disconnect();
      for (const chart of charts) chart.dispose();
    }
  };
}
