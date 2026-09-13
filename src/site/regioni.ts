// Pagina "Regioni": il residuo fiscale di ogni regione (entrate meno spese
// pubbliche, dai Conti Pubblici Territoriali) e, se disponibile, la spesa dello
// Stato per regione pubblicata da BDAP. Montato da app.js su [data-regions].
// Le tabelle conservano i valori nominali. Residuo, somme, rivalutazione NIC e
// differenze fra anni sono elaborazioni dichiarate del portale.

// Il fondo della scheda (siteTheme().card) serve da alone dietro le etichette scritte sopra
// una linea o una barra, altrimenti il tratto del grafico taglia le cifre.
// I colori arrivano tutti da theme.js, che li legge dal blocco :root di styles.css. Si leggono
// al momento del disegno, non in costanti di modulo: una costante presa all'import resterebbe
// ferma al tema di allora, e il sito ha due temi.
import { assertNever, must, mustBe } from "./errors.ts";
import { siteTheme } from "./theme.ts";
import { echartsLibrary } from "./echarts.ts";
import { escapeHtml } from "./text.ts";
import type { CompareRange } from "./context.ts";
import type { EChartsInstance, EChartsLabel, EChartsMarkLine, EChartsMarkPoint, EChartsSeries, EChartsTooltip } from "./echarts.ts";
import type { InflationSnapshot, StateSpendingRegionsSnapshot, TerritorialAccountsSnapshot, TerritorialRegion, Translate } from "./types.ts";

// Gli insiemi chiusi della pagina: la domanda aperta, la vista della domanda 2, la misura
// della domanda 3 e i nomi dei menu. Sono scritti una volta sola e i menu li ripescano,
// così un valore fuori elenco non può entrare nello stato.
const QUESTION_IDS = ["residuo", "tempo", "stato"] as const;
type QuestionId = (typeof QUESTION_IDS)[number];

const SHOW_MODES = ["residuo", "flussi"] as const;
type ShowMode = (typeof SHOW_MODES)[number];

const STATE_MEASURES = ["perCapita", "total", "gdpShare"] as const;
type StateMeasure = (typeof STATE_MEASURES)[number];

const CONTROL_IDS = ["year", "region", "show", "measure", "stateYear"] as const;

// Il valore arriva sempre da un <option> o da un data-question scritti qui sotto: se non è
// nell'insieme chiuso, il markup e lo stato si sono disallineati e ci si ferma subito.
function toShowMode(value: string): ShowMode {
  return must(
    SHOW_MODES.find(id => id === value),
    `vista ${value}`
  );
}

function toStateMeasure(value: string): StateMeasure {
  return must(
    STATE_MEASURES.find(id => id === value),
    `misura ${value}`
  );
}

// Un valore della serie all'indice dato. Gli indici arrivano sempre da years o dall'asse
// disegnato con years: un buco qui vorrebbe dire che serie e asse si sono disallineati.
function seriesValue(list: readonly number[], index: number): number {
  return must(list[index], `valore della serie all'indice ${index}`);
}

// ---------------------------------------------------------------------------
// Le forme di ECharts stanno tutte in src/site/echarts.ts, una volta sola per tutto il sito.
// Qui restano soltanto i parametri che i formatter di questa pagina ricevono: nel tipo
// condiviso sono dichiarati never proprio perché ogni grafico ne riceve uno diverso.
// ---------------------------------------------------------------------------

// Il tooltip a "item" riceve un elemento solo (la barra toccata), quello ad "axis" un
// elenco con un elemento per serie, tutti sullo stesso anno.
interface RegionsAxisParams {
  readonly dataIndex: number;
}

// ---------------------------------------------------------------------------
// Il modello: residuo, classifica, nomi dei territori, massimo dell'asse
// ---------------------------------------------------------------------------

// Residuo fiscale in milioni di euro: entrate meno spese dello stesso anno.
// Calcolo del portale, non un dato della fonte.
export function residual(region: TerritorialRegion, index: number): number {
  return (
    must(region.revenue.total[index], `entrate di ${region.code} all'indice ${index}`) -
    must(region.spending.total[index], `spese di ${region.code} all'indice ${index}`)
  );
}

// Una riga della classifica: i due valori pubblicati e la differenza calcolata dal portale.
export interface ResidualRow {
  readonly code: string;
  readonly name: string;
  readonly revenue: number;
  readonly spending: number;
  readonly residual: number;
}

// Classifica per residuo, dal più alto al più basso (miliardi, un decimale).
export function rankByResidual(accounts: TerritorialAccountsSnapshot, year: number): ResidualRow[] {
  const index = accounts.years.indexOf(year);
  if (index === -1) return [];
  return accounts.regions
    .map(region => ({
      code: region.code,
      name: region.name,
      revenue: must(region.revenue.total[index], `entrate di ${region.code} all'indice ${index}`),
      spending: must(region.spending.total[index], `spese di ${region.code} all'indice ${index}`),
      residual: residual(region, index)
    }))
    .sort((a, b) => b.residual - a.residual || a.name.localeCompare(b.name, "it"));
}

// I nomi dei territori come pubblicati (BDAP li scrive in maiuscolo, con la
// versione bilingue dopo la barra): riscritti per la lettura, l'originale resta
// nella tabella.
export function displayTerritory(name: string): string {
  const base = must(name.split("/")[0], `nome del territorio ${name}`).trim().toLowerCase();
  return base
    .replace(/(^|[\s'-])(\p{L})/gu, (_match: string, before: string, letter: string) => before + letter.toUpperCase())
    .replace(/ D'/g, " d'")
    .replace(/-Alto/, "-Alto");
}

// Massimo dell'asse arrotondato per eccesso al primo passo leggibile: lasciato a
// ECharts, un massimo di 20.394 diventa 25.000 e un quinto del grafico resta vuoto.
export function niceMax(value: number): number | undefined {
  if (!(value > 0)) return undefined;
  const step = Math.pow(10, Math.floor(Math.log10(value)) - 1);
  return Number((Math.ceil(value / step) * step).toPrecision(12));
}

// ---------------------------------------------------------------------------
// La scheda interattiva
// ---------------------------------------------------------------------------

// Gli snapshot della pagina: i Conti Pubblici Territoriali sono obbligatori, gli altri due
// arrivano solo se la richiesta è andata a buon fine e valgono null quando mancano.
export interface RegionsData {
  readonly accounts: TerritorialAccountsSnapshot;
  readonly stateSpending?: StateSpendingRegionsSnapshot | null;
  readonly inflation?: InflationSnapshot | null;
}

// La lingua della pagina: la funzione di traduzione e il tag di locale per Intl.
export interface RegionsI18n {
  readonly t: Translate;
  readonly locale: string;
}

// Lo stato della scheda: la domanda aperta e le scelte dei menu.
interface RegionsState {
  compare: CompareRange | null;
  expanded: boolean;
  question: QuestionId;
  year: number;
  region: string;
  show: ShowMode;
  measure: StateMeasure;
  stateYear: number | null;
}

interface SelectOption {
  readonly value: string | number;
  readonly label: string;
}

interface ReadoutItem {
  readonly label: string;
  readonly value: string;
  readonly tone?: string | undefined;
  readonly note?: string | undefined;
}

interface StateSpendingRow {
  readonly nominal: number;
  readonly name: string;
  readonly official: string;
  readonly value: number;
}

interface RegionsCardOptions {
  readonly real: () => boolean;
  readonly setReal: (real: boolean) => void;
  readonly question: QuestionId;
  readonly activate: () => void;
  readonly isActive: () => boolean;
  readonly openRegion: (code: string, year: number) => void;
  readonly selectionChanged: (code: string, year: number) => void;
}

interface RegionsCardController {
  readonly render: () => void;
  readonly dispose: () => void;
  readonly capture: () => void;
  readonly selectRegion: (code: string, year: number) => void;
}

export interface RegionsControls {
  readonly euro: typeof import("./app/charts.ts").mountEuroSwitch;
  readonly years: typeof import("./app/chart-controls.ts").mountYearControls;
  readonly modes: typeof import("./app/charts.ts").createModeTabs;
}

function mountRegionsCard(
  root: Element,
  { accounts, stateSpending = null, inflation = null }: RegionsData,
  { t, locale }: RegionsI18n,
  ui: RegionsControls,
  options: RegionsCardOptions
): RegionsCardController {
  const years = accounts.years;
  const firstYear = must(years[0], "primo anno dei Conti Pubblici Territoriali");
  const lastYear = must(years.at(-1), "ultimo anno dei Conti Pubblici Territoriali");
  const state: RegionsState = {
    compare: null,
    expanded: false,
    question: options.question,
    year: lastYear,
    region: "03",
    show: "residuo",
    measure: "perCapita",
    stateYear: stateSpending?.years.at(-1) ?? null
  };
  const byCode = new Map(accounts.regions.map(region => [region.code, region]));
  const params = new URLSearchParams(location.search);
  const requestedRegion = params.get("regione");
  if (requestedRegion && byCode.has(requestedRegion)) state.region = requestedRegion;
  const requestedYear = Number(params.get("anno"));
  if (options.question === "stato") {
    if (stateSpending?.years.includes(requestedYear) && params.get("scene") === "stato") state.stateYear = requestedYear;
  } else if (years.includes(requestedYear) && params.get("scene") !== "stato") state.year = requestedYear;
  const requestedMode = params.get("modo");
  state.show = SHOW_MODES.find(mode => mode === requestedMode) ?? "residuo";
  state.measure = STATE_MEASURES.find(mode => mode === requestedMode) ?? "perCapita";
  if (state.question === "tempo") {
    const from = years.indexOf(Number(params.get("da")));
    const to = years.indexOf(Number(params.get("a")));
    if (from >= 0 && to >= from) state.compare = { from, to };
  }
  const panelId = options.question === "residuo" ? "regions-panel" : options.question === "tempo" ? "regions-history" : "regions-state";
  const compact = (): boolean => window.innerWidth < 600;

  // A year change formats the table as well as the chart: reuse the few locale formats.
  const numberFormats = new Map<string, Intl.NumberFormat>();
  const number = (value: number, decimals = 1, signed = false): string => {
    const key = `${decimals}:${signed}`;
    let formatter = numberFormats.get(key);
    if (!formatter) {
      formatter = new Intl.NumberFormat(locale, {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
        signDisplay: signed ? "exceptZero" : "auto"
      });
      numberFormats.set(key, formatter);
    }
    return formatter.format(value);
  };
  // Intl in italiano non separa le migliaia sotto le cinque cifre ("5000" ma "10.000"):
  // sullo stesso asse i due formati sembrano due unità diverse.
  const groupedFormat = new Intl.NumberFormat(locale, { useGrouping: "always", maximumFractionDigits: 0 });
  const billions = (value: number): number => value / 1000;
  const moneyUnit = t`mld €`.replaceAll(" ", "\u00a0");
  const mld = (value: number, signed = false): string => `${number(billions(value), 1, signed)}\u00a0${moneyUnit}`;
  const factor = (year: number): number | null => {
    const base = inflation?.index[inflation.latestYear];
    const at = inflation?.index[year];
    return base !== undefined && at !== undefined && Number.isFinite(base) && base > 0 && Number.isFinite(at) && at > 0 ? base / at : null;
  };
  const uncovered = (year: number): boolean => options.real() && factor(year) === null;
  const amount = (value: number, year: number): number => value * (options.real() ? (factor(year) ?? 1) : 1);
  const disclosure = (year: number, nominal: string, derived = false): string => {
    if (!options.real()) return "";
    const published = derived ? t`Calcolo del portale, senza rivalutazione: ${nominal}.` : t`Come pubblicato: ${nominal}.`;
    return `${published} ${factor(year) === null ? t`L’indice ISTAT NIC non copre il ${year}: questo valore resta nominale.` : t`Rivalutazione del portale con ISTAT NIC, in euro ${inflation?.latestYear}.`}`;
  };
  const date = (value: string): string => new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(new Date(value));

  root.innerHTML = `
    <article class="analysis-playground regions-playground" id="${panelId}" data-panel aria-labelledby="${panelId}-title">
      <header class="playground-head">
        <div><h2 id="${panelId}-title" class="card-question" data-title tabindex="-1"></h2><p data-lead></p><div class="playground-answer" data-playground-answer></div></div>
        <div class="playground-controls" data-controls></div>
      </header>
      <div class="playground-stage regions-stage">
        <div class="regions-stage-inner">
          <p class="regions-hint" data-hint></p>
          <div class="regions-chart" data-chart role="img"></div>
        </div>
      </div>
      <div class="playground-years"><div class="timeline-controls" data-years></div></div>
      <div class="playground-measure" data-mode-wrap><div data-modes></div></div>
      <div class="playground-readout regions-readout" data-readout></div>
      <div class="playground-euro" data-euro></div>
      <div class="timeline-compare" data-comparison hidden></div>
      <details class="regions-table-details" data-table-details><summary>${escapeHtml(t`Tutti i valori in tabella`)}</summary><div class="europe-table-scroll" data-table></div></details>
      <footer class="playground-foot"><details class="supporting-details card-method"><summary>${escapeHtml(t`Metodo e limiti`)}</summary><p data-boundary></p></details><p data-source></p><button type="button" class="playground-share" data-share>${escapeHtml(t`Condividi`)}</button></footer>
    </article>
    <details class="europe-method regions-method"><summary>${escapeHtml(t`Come leggere questi numeri`)}</summary><div data-method></div></details>`;

  // I nodi scritti qui sopra ci sono sempre; il menu di un controllo, invece, sparisce
  // quando la domanda cambia, e il fuoco lo cerca solo per rimettercelo.
  const el = (selector: string): HTMLElement => mustBe(root.querySelector(selector), HTMLElement, selector);
  const optionalEl = (selector: string): HTMLElement | null => {
    const node = root.querySelector(selector);
    return node === null ? null : mustBe(node, HTMLElement, selector);
  };
  const chartNode = el("[data-chart]");
  const chart: EChartsInstance | null = options.question === "tempo" ? (echartsLibrary()?.init(chartNode, null, { renderer: "svg" }) ?? null) : null;
  if (!chart && options.question === "tempo") {
    chartNode.hidden = true;
    mustBe(root.querySelector("[data-table-details]"), HTMLDetailsElement, "[data-table-details]").open = true;
  }

  const regionSelect = (value: string): string =>
    `<label><span>${escapeHtml(t`Regione`)}</span><select data-control="region">${regionOptions.map(option => `<option value="${escapeHtml(option.value)}"${String(option.value) === value ? " selected" : ""}>${escapeHtml(option.label)}</option>`).join("")}</select></label>`;
  const regionOptions: readonly SelectOption[] = [...accounts.regions]
    .sort((a, b) => a.name.localeCompare(b.name, locale))
    .map(region => ({ value: region.code, label: region.name }));
  // Pastiglia di colore accanto alla parola: il testo non indossa mai il colore del
  // dato, una tinta pensata per una linea da 2,5px non regge il contrasto come testo.
  const key = (color: string, text: string): string => `<span class="regions-key"><i style="background:${color}"></i>${escapeHtml(text)}</span>`;

  const head = (title: string, lead: string, controls: string): void => {
    el("[data-title]").textContent = title;
    el("[data-lead]").textContent = lead;
    el("[data-controls]").innerHTML = controls;
  };
  const readout = (items: readonly ReadoutItem[]): void => {
    const metrics = items.map(
      item =>
        `<div><span>${escapeHtml(item.label)}</span><b class="${item.tone ?? ""}">${escapeHtml(item.value)}</b>${item.note ? `<small>${escapeHtml(item.note)}</small>` : ""}</div>`
    );
    el("[data-playground-answer]").innerHTML = metrics[0] ?? "";
    el("[data-readout]").innerHTML = metrics.slice(1).join("");
  };
  const addDisclosure = (text: string): void => {
    if (!text) return;
    const note = document.createElement("small");
    note.className = "amount-disclosure";
    note.textContent = text;
    el("[data-playground-answer]").append(note);
  };
  const tone = (value: number): string => (value > 0 ? "pos" : value < 0 ? "neg" : "");
  const table = (caption: string, columns: readonly string[], rows: readonly (readonly string[])[]): string =>
    `<table class="europe-table"><caption>${escapeHtml(caption)}. ${escapeHtml(t`Valori senza rivalutazione.`)}</caption><thead><tr>${columns.map(column => `<th scope="col">${escapeHtml(column)}</th>`).join("")}</tr></thead><tbody>${rows.map(cells => `<tr>${cells.map((cell, index) => (index === 0 ? `<th scope="row">${cell}</th>` : `<td>${escapeHtml(cell)}</td>`)).join("")}</tr>`).join("")}</tbody></table>`;

  const cptBoundary = t`Il residuo è una differenza calcolata dal portale: i Conti Pubblici Territoriali pubblicano entrate e spese di Stato, Regioni, Comuni ed enti di previdenza (settore PA consolidato), non il residuo. Restano fuori le imprese pubbliche. Niente percentuali: il segno cambia da regione a regione.`;
  const cptSource = `${escapeHtml(t`Fonte: Conti Pubblici Territoriali (CPT), Presidenza del Consiglio dei Ministri, Dipartimento per le politiche di coesione. Tavole ${accounts.source.datasets.map(dataset => dataset.code).join(" e ")}, settore PA consolidato, milioni di euro dell’anno, serie dal ${firstYear} al ${lastYear}, acquisite il ${date(accounts.source.retrievedAt)}.`)} <b>${escapeHtml(t`Residuo = entrate meno spese: calcolo del portale.`)}</b> <a href="${escapeHtml(accounts.source.catalogUrl)}" target="_blank" rel="noreferrer">${escapeHtml(t`Catalogo open CPT`)} ↗</a>`;

  // I valori sono in euro dell'anno: su ventiquattro anni l'inflazione è più grande
  // della variazione mostrata, quindi la salita della curva non è tutta residuo.
  // L'indice ISTAT del portale parte dal 2003, la serie CPT dal 2000: la frase copre
  // solo gli anni coperti dall'indice e lo dice.
  const inflationSentence = (): string => {
    const index = inflation?.index;
    const from = Math.max(inflation?.startYear ?? NaN, firstYear);
    const to = lastYear;
    const fromIndex = index === undefined ? undefined : index[from];
    const toIndex = index === undefined ? undefined : index[to];
    if (!fromIndex || !toIndex) return t`La fonte pubblica importi nominali, in euro dell’anno.`;
    const rise = Math.round((toIndex / fromIndex - 1) * 100);
    return t`La fonte pubblica importi nominali, in euro dell’anno. Dal ${from} al ${to} i prezzi sono saliti di circa il ${rise}%: confronto con ISTAT NIC, calcolo del portale. L’interruttore permette di leggere gli importi tenendo conto dell’inflazione.`;
  };

  const tooltipStyle: EChartsTooltip = {
    backgroundColor: siteTheme().card,
    borderColor: siteTheme().axisLine,
    borderWidth: 1,
    borderRadius: 4,
    padding: [8, 12],
    extraCssText: `box-shadow: ${siteTheme().elevationMedium};`,
    textStyle: { color: siteTheme().ink, fontSize: 12, fontFamily: siteTheme().fontSans },
    confine: true
  };

  function renderResidual(): void {
    const year = state.year;
    const rows = rankByResidual(accounts, year);
    const positive = rows.filter(row => row.residual > 0).length;
    const selected = must(rows.find(row => row.code === state.region) ?? rows[0], "territorio selezionato");
    head(t`Il residuo fiscale`, t`Entrate meno spese pubbliche: una differenza calcolata dal portale, in miliardi di euro.`, regionSelect(selected.code));
    el("[data-hint]").textContent = t`Scegli una regione per leggerne lo storico. Gli importi totali risentono del numero di abitanti.`;
    chartNode.className = "regions-ranking";
    chartNode.removeAttribute("role");
    chartNode.removeAttribute("aria-label");
    const max = Math.max(...rows.map(row => Math.abs(row.residual)), 1);
    const rowMarkup = (row: ResidualRow): string =>
      `<button type="button" class="territory-row" data-region-open="${row.code}" aria-pressed="${row.code === state.region}"><span>${escapeHtml(row.name)}</span><span class="territory-track" aria-hidden="true"><i class="${row.residual < 0 ? "negative" : "positive"}" style="width:${(Math.abs(row.residual) / max) * 50}%"></i></span><b>${escapeHtml(mld(amount(row.residual, year), true))}</b></button>`;
    const shown = new Set([...rows.slice(0, 4), ...rows.slice(-4), selected].map(row => row.code));
    const sumMarkup = (items: readonly ResidualRow[]): string =>
      items.length === 1 && items[0]
        ? rowMarkup(items[0])
        : items.length
          ? `<div class="territory-sum"><span>${escapeHtml(t`Altri ${items.length} territori, sommati`)}</span><b>${escapeHtml(
              mld(
                amount(
                  items.reduce((total, row) => total + row.residual, 0),
                  year
                ),
                true
              )
            )}</b></div>`
          : "";
    const positiveRows = rows.filter(row => row.residual >= 0);
    const negativeRows = rows.filter(row => row.residual < 0);
    chartNode.innerHTML = state.expanded
      ? rows.map(rowMarkup).join("")
      : positiveRows
          .filter(row => shown.has(row.code))
          .map(rowMarkup)
          .join("") +
        sumMarkup(positiveRows.filter(row => !shown.has(row.code))) +
        sumMarkup(negativeRows.filter(row => !shown.has(row.code))) +
        negativeRows
          .filter(row => shown.has(row.code))
          .map(rowMarkup)
          .join("");
    chartNode.innerHTML += `<button type="button" class="regions-back" data-expand aria-expanded="${state.expanded}">${escapeHtml(state.expanded ? t`Mostra la sintesi` : t`Tutti i ${rows.length} territori`)}</button>`;
    const top = must(rows[0], "prima riga della classifica per residuo"),
      bottom = must(rows.at(-1), "ultima riga della classifica per residuo");
    readout([
      {
        label: t`${selected.name}, ${year}`,
        value: mld(amount(selected.residual, year), true),
        note: t`Residuo fiscale: entrate meno spese, calcolo del portale.`
      },
      // La fonte pubblica ventuno voci: diciannove regioni più Trento e Bolzano. Le
      // regioni italiane sono venti, quindi la tessera dice "territori", non "regioni".
      {
        label: t`Territori che versano più di quanto ricevono`,
        value: t`${positive} su ${rows.length}`,
        note: t`nel ${year}: 19 regioni più Trento e Bolzano`
      },
      { label: t`Residuo più alto`, value: mld(amount(top.residual, year), true), tone: tone(top.residual), note: top.name },
      { label: t`Residuo più basso`, value: mld(amount(bottom.residual, year), true), tone: tone(bottom.residual), note: bottom.name }
    ]);
    addDisclosure(disclosure(year, mld(selected.residual, true), true));
    el("[data-table]").innerHTML = table(
      t`Residuo fiscale per territorio nel ${year}, miliardi di euro`,
      [t`Territorio`, t`Entrate`, t`Spese`, t`Residuo (calcolo del portale)`],
      rows.map(row => [escapeHtml(row.name), mld(row.revenue), mld(row.spending), mld(row.residual, true)])
    );
    el("[data-boundary]").innerHTML = `${escapeHtml(cptBoundary)}<br><br>${cptSource}`;
    el("[data-source]").innerHTML =
      `<a href="${escapeHtml(accounts.source.catalogUrl)}" target="_blank" rel="noreferrer">${escapeHtml(t`Fonte: Conti Pubblici Territoriali (CPT)`)}</a>`;
  }

  function renderHistory(): void {
    const region = must(byCode.get(state.region), `territorio ${state.region}`);
    const year = state.year;
    const index = years.indexOf(year);
    const last = years.length - 1;
    const residuals = years.map((y, k) => billions(amount(residual(region, k), y)));
    const revenue = years.map((y, k) => billions(amount(seriesValue(region.revenue.total, k), y)));
    const spending = years.map((y, k) => billions(amount(seriesValue(region.spending.total, k), y)));
    const flows = state.show === "flussi";
    head(
      t`${region.name}: com’è cambiato dal ${firstYear}?`,
      t`Scegli un anno o tocca il grafico per leggerne i valori.`,
      `<button type="button" class="regions-back" data-back>← ${escapeHtml(t`Tutte le regioni`)}</button>` + regionSelect(region.code)
    );
    el("[data-hint]").innerHTML = flows
      ? `${escapeHtml(t`Entrate e spese pubbliche nella regione, anno per anno.`)} ${key(siteTheme().primary, t`entrate`)} ${key(siteTheme().accent, t`spese`)}`
      : `${escapeHtml(t`Residuo fiscale anno per anno.`)} ${key(siteTheme().primary, t`versa più di quanto riceve`)} ${key(siteTheme().negative, t`riceve più di quanto versa`)}. ${escapeHtml(t`Il ${year} è evidenziato.`)}`;
    chartNode.className = "regions-chart";
    chartNode.setAttribute("role", "slider");
    chartNode.tabIndex = 0;
    chartNode.setAttribute("aria-valuemin", String(firstYear));
    chartNode.setAttribute("aria-valuemax", String(lastYear));
    chartNode.setAttribute("aria-valuenow", String(year));
    chartNode.setAttribute(
      "aria-valuetext",
      flows
        ? `${year}: ${t`Entrate`} ${mld(amount(seriesValue(region.revenue.total, index), year))}, ${t`Spese`} ${mld(amount(seriesValue(region.spending.total, index), year))}`
        : `${year}: ${mld(amount(residual(region, index), year), true)}`
    );
    chartNode.setAttribute(
      "aria-label",
      flows
        ? t`${region.name}: entrate e spese pubbliche dal ${firstYear} al ${lastYear}. I valori sono nella tabella.`
        : t`${region.name}: residuo fiscale dal ${firstYear} al ${lastYear}. I valori sono nella tabella.`
    );
    // L'etichetta del punto attivo non deve mai finire sul segmento che entra nel punto:
    // sull'ultimo anno non c'è segmento a destra, prima si guarda l'anno precedente.
    const activeLabel = (data: readonly number[], formatter: string): EChartsLabel => ({
      show: true,
      position: index === last ? "right" : index > 0 && seriesValue(data, index - 1) > seriesValue(data, index) ? "bottom" : "top",
      distance: 8,
      color: siteTheme().ink,
      fontWeight: 700,
      fontSize: 12,
      formatter,
      // Alone del colore della scheda: senza, la linea passa dentro le cifre e del "+"
      // resta visibile solo il trattino, cioè il segno si legge rovesciato.
      textBorderColor: siteTheme().card,
      textBorderWidth: 3
    });
    const marker = (data: readonly number[], color: string, above: boolean): EChartsMarkPoint => ({
      data: [
        {
          coord: [index, seriesValue(data, index)],
          symbol: "circle",
          symbolSize: 12,
          itemStyle: { color, borderColor: siteTheme().card, borderWidth: 2 },
          label: { ...activeLabel(data, number(seriesValue(data, index), 1)), position: above ? "top" : "bottom" }
        }
      ]
    });
    const zeroLine: EChartsMarkLine = {
      silent: true,
      symbol: "none",
      label: { show: false },
      lineStyle: { color: siteTheme().ink, width: 1, type: "solid" },
      data: [{ yAxis: 0 }]
    };
    const series: readonly EChartsSeries[] = flows
      ? // Niente endLabel: ECharts non gestisce le collisioni fra etichette di fine linea di
        // serie diverse e per quattro regioni (Piemonte, Bolzano, Marche, Umbria) le due
        // finivano una dentro l'altra. Il numero sta sull'anno scelto, come nella vista Residuo.
        [
          {
            name: t`Entrate`,
            type: "line",
            data: revenue,
            symbol: "circle",
            symbolSize: 8,
            showSymbol: false,
            lineStyle: { color: siteTheme().primary, width: 2.5 },
            itemStyle: { color: siteTheme().primary },
            emphasis: { focus: "none" },
            markPoint: marker(revenue, siteTheme().primary, seriesValue(revenue, index) >= seriesValue(spending, index))
          },
          {
            name: t`Spese`,
            type: "line",
            data: spending,
            symbol: "circle",
            symbolSize: 8,
            showSymbol: false,
            lineStyle: { color: siteTheme().accent, width: 2.5 },
            itemStyle: { color: siteTheme().accent },
            emphasis: { focus: "none" },
            markPoint: marker(spending, siteTheme().accent, seriesValue(spending, index) > seriesValue(revenue, index))
          }
        ]
      : // Blu sopra lo zero, rosso sotto: la domanda 1 insegna quel codice colore una
        // schermata prima, e qui una curva tutta negativa era blu. Il visualMap piecewise
        // di ECharts va in errore in questa build, quindi il segno lo portano due aree mute
        // ritagliate a zero e la linea resta il tratto neutro che porta punto e tooltip.
        [
          {
            name: t`Residuo`,
            type: "line",
            data: residuals,
            symbol: "circle",
            symbolSize: 7,
            showSymbol: false,
            cursor: "pointer",
            z: 3,
            lineStyle: { color: siteTheme().ink, width: 2 },
            itemStyle: { color: siteTheme().ink },
            emphasis: { focus: "none" },
            markPoint: {
              data: [
                {
                  coord: [index, seriesValue(residuals, index)],
                  symbol: "circle",
                  symbolSize: 12,
                  itemStyle: { color: siteTheme().ink, borderColor: siteTheme().card, borderWidth: 2 },
                  label: activeLabel(residuals, number(seriesValue(residuals, index), 1, true))
                }
              ]
            },
            markLine: zeroLine
          },
          {
            type: "line",
            data: residuals.map(value => Math.max(value, 0)),
            silent: true,
            symbol: "none",
            z: 1,
            lineStyle: { opacity: 0 },
            areaStyle: { color: siteTheme().primaryFill, origin: 0 }
          },
          {
            type: "line",
            data: residuals.map(value => Math.min(value, 0)),
            silent: true,
            symbol: "none",
            z: 1,
            lineStyle: { opacity: 0 },
            areaStyle: { color: siteTheme().negativeFill, origin: 0 }
          }
        ];
    const displayedSeries = series.flatMap((item, seriesIndex): EChartsSeries[] => {
      const common = {
        ...item,
        connectNulls: false,
        markArea:
          seriesIndex === 0 && state.compare
            ? {
                silent: true,
                label: { show: false },
                data: [[{ xAxis: state.compare.from, itemStyle: { color: siteTheme().bandSelected } }, { xAxis: state.compare.to }]] as const
              }
            : undefined
      };
      if (!years.some(uncovered)) return [common];
      return [
        {
          ...common,
          data: item.data?.map((value, k) => (uncovered(seriesValue(years, k)) ? null : value)),
          markPoint: uncovered(year) ? undefined : item.markPoint
        },
        {
          ...common,
          data: item.data?.map((value, k) => (uncovered(seriesValue(years, k)) ? value : null)),
          markPoint: uncovered(year) ? item.markPoint : undefined,
          markArea: undefined,
          lineStyle: { ...item.lineStyle, type: "dashed" }
        }
      ];
    });
    if (years.some(uncovered))
      el("[data-hint]").innerHTML +=
        `<br>${escapeHtml(t`Gli anni senza indice ISTAT NIC restano nominali. Il tratteggio li distingue e la linea si interrompe al cambio di base: non sono valori rivalutati.`)}`;
    chart?.resize();
    chart?.setOption(
      {
        // Year and measure changes respond immediately instead of restarting a line animation.
        animation: false,
        // Spazio a destra per l'etichetta del punto attivo quando cade sull'ultimo anno,
        // in tutte e due le viste: prima la vista flussi ne prendeva 96px su 341 per le
        // etichette di fine linea e la vista residuo appena 16, e il numero usciva dal bordo.
        grid: { left: compact() ? 46 : 58, right: compact() ? 48 : 74, top: 32, bottom: 32 },
        legend: flows
          ? {
              top: 0,
              right: 0,
              icon: "roundRect",
              itemWidth: 14,
              itemHeight: 6,
              textStyle: { color: siteTheme().ink, fontWeight: 600, fontFamily: siteTheme().fontSans },
              data: [t`Entrate`, t`Spese`]
            }
          : undefined,
        tooltip: {
          ...tooltipStyle,
          trigger: "axis",
          axisPointer: { type: "line", lineStyle: { color: siteTheme().ink, width: 1 } },
          formatter: (params: readonly RegionsAxisParams[]) => {
            const k = must(params[0], "primo elemento del tooltip").dataIndex;
            return `<b>${escapeHtml(region.name)}</b> · ${years[k]}<br>${escapeHtml(t`Entrate`)} ${escapeHtml(number(seriesValue(revenue, k)))} ${escapeHtml(t`mld €`)} · ${escapeHtml(t`Spese`)} ${escapeHtml(number(seriesValue(spending, k)))} ${escapeHtml(t`mld €`)}<br>${escapeHtml(t`Residuo`)} ${escapeHtml(number(seriesValue(residuals, k), 1, true))} ${escapeHtml(t`mld €`)}<br>${escapeHtml(disclosure(seriesValue(years, k), mld(residual(region, k), true), true))}`;
          }
        },
        // L'ultimo anno è l'informazione più cercata di una serie storica ed era l'unica che
        // l'asse non diceva: la tacca finale resta sempre, la penultima salta se è troppo vicina.
        xAxis: {
          type: "category",
          data: years,
          boundaryGap: false,
          axisLabel: {
            color: siteTheme().axisText,
            fontSize: 12,
            interval: (index: number) => {
              const step = compact() ? 6 : 3;
              return index === last || (index % step === 0 && last - index >= step / 2);
            }
          },
          axisLine: { lineStyle: { color: siteTheme().axisLine } },
          axisTick: { show: false }
        },
        yAxis: {
          type: "value",
          scale: flows,
          name: t`mld €`,
          nameLocation: "end",
          nameGap: 8,
          nameTextStyle: { color: siteTheme().axisText, fontSize: 12, align: "left" },
          axisLabel: { color: siteTheme().axisText, fontFamily: siteTheme().fontMono, fontSize: 12, formatter: (value: number) => number(value, 0) },
          splitLine: { lineStyle: { color: siteTheme().grid } },
          axisLine: { show: false }
        },
        series: displayedSeries
      },
      true
    );
    const value = residual(region, index);
    // La prima tessera diventa la risposta in cima al pannello: qui la risposta è il
    // residuo, non le entrate che ne sono un addendo. Entrate e spese restano sotto al
    // grafico, dove spiegano da dove esce il residuo.
    readout([
      {
        label: t`Residuo fiscale nel ${year}`,
        value: mld(amount(value, year), true),
        tone: tone(value),
        note: value >= 0 ? t`versa più di quanto riceve` : t`riceve più di quanto versa`
      },
      {
        label: t`Entrate pubbliche nella regione`,
        value: mld(amount(seriesValue(region.revenue.total, index), year)),
        note: `${t`${year}, settore PA consolidato`} ${disclosure(year, mld(seriesValue(region.revenue.total, index)))}`
      },
      {
        label: t`Spese pubbliche nella regione`,
        value: mld(amount(seriesValue(region.spending.total, index), year)),
        note: `${t`${year}, settore PA consolidato`} ${disclosure(year, mld(seriesValue(region.spending.total, index)))}`
      }
    ]);
    addDisclosure(disclosure(year, mld(value, true), true));
    el("[data-table]").innerHTML = table(
      t`${region.name}: entrate, spese e residuo per anno, miliardi di euro`,
      [t`Anno`, t`Entrate`, t`Spese`, t`Residuo (calcolo del portale)`],
      [...years].reverse().map(item => {
        const k = years.indexOf(item);
        return [
          String(item),
          mld(must(region.revenue.total[k], `entrate di ${region.code} all'indice ${k}`)),
          mld(must(region.spending.total[k], `spese di ${region.code} all'indice ${k}`)),
          mld(residual(region, k), true)
        ];
      })
    );
    el("[data-boundary]").innerHTML = `${escapeHtml(`${cptBoundary} ${inflationSentence()}`)}<br><br>${cptSource}`;
    el("[data-source]").innerHTML =
      `<a href="${escapeHtml(accounts.source.catalogUrl)}" target="_blank" rel="noreferrer">${escapeHtml(t`Fonte: Conti Pubblici Territoriali (CPT)`)}</a>`;
  }

  function renderStateSpending(): void {
    const snapshot = must(stateSpending, "snapshot della spesa statale regionalizzata");
    const year = must(state.stateYear, "anno della spesa statale regionalizzata");
    const measure = state.measure;
    const unit = { perCapita: t`€ per abitante`, total: t`mld €`, gdpShare: t`% del PIL regionale` }[measure];
    const convert = (value: number): number => (measure === "total" ? billions(value) : value);
    const format = (value: number): string => (measure === "perCapita" ? groupedFormat.format(value) : number(value, 1));
    const rows: StateSpendingRow[] = snapshot.territories
      .flatMap(territory => {
        if (territory.kind !== "region") return [];
        const published = territory.values[measure][year];
        if (published === undefined || !Number.isFinite(published)) return [];
        const nominal = convert(published);
        return [{ name: displayTerritory(territory.name), official: territory.name, nominal, value: measure === "gdpShare" ? nominal : amount(nominal, year) }];
      })
      .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name, locale));
    const italy = snapshot.territories.find(territory => territory.kind === "country");
    const italyPublished = italy === undefined ? undefined : italy.values[measure][year];
    const italyNominal = italyPublished !== undefined && Number.isFinite(italyPublished) ? convert(italyPublished) : null;
    const italyValue = italyNominal === null ? null : measure === "gdpShare" ? italyNominal : amount(italyNominal, year);
    const dataset = snapshot.source.datasets.find(item => item.year === year);
    head(
      t`Quanto spende lo Stato in ogni regione?`,
      t`Spesa del bilancio dello Stato attribuita a ogni regione nel ${year}, come pubblicata da BDAP. Non è la spesa pubblica totale: mancano Regioni, Comuni e previdenza.`,
      ""
    );
    // L'avvertenza sul perimetro stava nel piè di scheda, il testo più piccolo della
    // pagina, mentre i due grafici a barre si somigliano abbastanza da invitare al
    // confronto: qui sta dove guarda l'occhio, sopra il grafico.
    const warning = `<b class="regions-alert">${escapeHtml(t`Qui conta solo il bilancio dello Stato: questo dato non è confrontabile con i Conti Pubblici Territoriali.`)}</b>`;
    el("[data-hint]").innerHTML =
      measure === "total"
        ? `${warning} ${escapeHtml(t`Totale in miliardi: le regioni grandi spendono di più perché hanno più abitanti.`)}`
        : italyValue === null
          ? warning
          : `${warning} ${escapeHtml(t`Il valore Italia è riportato nella risposta.`)}`;
    chartNode.className = "regions-ranking";
    chartNode.removeAttribute("role");
    const highest = rows[0],
      lowest = rows.at(-1);
    const axisMax = niceMax(Math.max(highest?.value ?? 0, italyValue ?? 0)) ?? 1;
    chartNode.innerHTML =
      rows
        .map(
          row =>
            `<div class="territory-row"><span>${escapeHtml(row.name)}</span><span class="territory-track state-track" aria-hidden="true"><i style="width:${(row.value / axisMax) * 100}%"></i></span><b>${escapeHtml(format(row.value))} ${escapeHtml(unit)}</b></div>`
        )
        .join("") || `<p>${escapeHtml(t`Nessun dato disponibile per questo anno.`)}</p>`;
    readout([
      { label: t`Italia`, value: italyValue === null ? t`Non disponibile` : `${format(italyValue)} ${unit}`, note: t`${year}, bilancio dello Stato` },
      { label: t`Valore più alto`, value: highest ? `${format(highest.value)} ${unit}` : t`Non disponibile`, note: highest?.name },
      { label: t`Valore più basso`, value: lowest ? `${format(lowest.value)} ${unit}` : t`Non disponibile`, note: lowest?.name }
    ]);
    if (measure !== "gdpShare" && italyNominal !== null) addDisclosure(disclosure(year, `${format(italyNominal)} ${unit}`));
    el("[data-table]").innerHTML = table(
      t`Spesa dello Stato per regione nel ${year}, ${unit}`,
      [t`Regione (nome come pubblicato da BDAP)`, t`Valore`],
      rows.map(row => [`${escapeHtml(row.name)} <small>${escapeHtml(row.official)}</small>`, `${format(row.nominal)} ${unit}`])
    );
    el("[data-boundary]").textContent =
      t`Solo il bilancio dello Stato, quota attribuita alle regioni, al netto degli interessi sul debito: è quello che BDAP pubblica come Spesa Statale Regionalizzata. Perimetro diverso dai Conti Pubblici Territoriali delle altre due domande: i due grafici non si sommano e non si confrontano tra loro. Trentino-Alto Adige è pubblicato come una sola voce.`;
    el("[data-source]").innerHTML =
      `${escapeHtml(t`Fonte: BDAP (MEF), Spesa Statale Regionalizzata, tavola “Territorio destinatario finale della spesa consolidata”, anno ${year}.`)} ${dataset?.observedAt ? escapeHtml(t`Dati osservati dalla fonte al ${date(dataset.observedAt)}.`) : ""} ${dataset ? `<a href="${escapeHtml(dataset.url)}" target="_blank" rel="noreferrer">${escapeHtml(t`Tavola BDAP`)} ↗</a>` : ""}`;
  }

  function renderMethod(): void {
    el("[data-method]").innerHTML = `
      <p><b>${escapeHtml(t`Che cosa c’è dentro.`)}</b> ${escapeHtml(t`Entrate e spese di Stato, Regioni, Province, Comuni ed enti di previdenza: i Conti Pubblici Territoriali lo chiamano “settore Pubblica Amministrazione consolidato”. Restano fuori le imprese pubbliche (per esempio Ferrovie o Poste), che i CPT contano in un insieme più largo, il “settore pubblico allargato”, non usato qui.`)}</p>
      <p><b>${escapeHtml(t`Il residuo lo calcoliamo noi.`)}</b> ${escapeHtml(t`I CPT pubblicano le entrate e le spese di ogni regione; la sottrazione è del portale ed è etichettata come tale. Dice dove i soldi pubblici entrano e dove escono in un anno, non chi “mantiene” chi.`)}</p>
      <p><b>${escapeHtml(t`Come i CPT assegnano i soldi ai territori.`)}</b> ${escapeHtml(t`Le regole con cui entrate e spese, comprese quelle delle amministrazioni centrali, vengono attribuite a una regione sono nella guida metodologica del Sistema CPT.`)} <a href="${escapeHtml(accounts.source.methodUrl)}" target="_blank" rel="noreferrer">${escapeHtml(t`Sistema CPT`)} ↗</a></p>
      <p><b>${escapeHtml(t`Valori come pubblicati.`)}</b> ${escapeHtml(t`La fonte pubblica milioni di euro dell’anno; le tabelle li mostrano in miliardi senza rivalutazione. L’interruttore rivaluta le schede in euro con ISTAT NIC, indicando anno base e valori nominali. Trento e Bolzano restano separati, come nella fonte: diciannove regioni più due province autonome.`)}</p>
      <p><b>${escapeHtml(t`Niente percentuali sul residuo.`)}</b> ${escapeHtml(t`Cambia segno da regione a regione: un rapporto tra un più e un meno non dice nulla.`)}</p>
      <p>${escapeHtml(t`Dati acquisiti il ${date(accounts.source.retrievedAt)}.`)} ${escapeHtml(t`Licenza ${accounts.source.license.name}: riutilizzo libero citando la fonte.`)} <a href="${escapeHtml(accounts.source.license.termsUrl)}" target="_blank" rel="noreferrer">${escapeHtml(t`Note legali della fonte`)} ↗</a></p>`;
  }

  function syncUrl(): void {
    if (!options.isActive()) return;
    const url = new URL(location.href);
    url.searchParams.set("scene", state.question);
    url.searchParams.set("anno", String(state.question === "stato" ? state.stateYear : state.year));
    url.searchParams.set("regione", state.region);
    if (state.question === "tempo") url.searchParams.set("modo", state.show);
    else if (state.question === "stato") url.searchParams.set("modo", state.measure);
    else url.searchParams.delete("modo");
    if (options.real()) url.searchParams.set("euro", "oggi");
    else url.searchParams.delete("euro");
    if (state.question === "tempo" && state.compare) {
      url.searchParams.set("da", String(years[state.compare.from]));
      url.searchParams.set("a", String(years[state.compare.to]));
    } else {
      url.searchParams.delete("da");
      url.searchParams.delete("a");
    }
    if (["#regions-panel", "#regions-history", "#regions-state"].includes(url.hash)) url.hash = panelId;
    history.replaceState(null, "", url);
  }

  function render(): void {
    if (state.question === "tempo") renderHistory();
    else if (state.question === "stato" && stateSpending) renderStateSpending();
    else renderResidual();
    const activeYears = state.question === "stato" ? (stateSpending?.years ?? []) : years;
    ui.years(el("[data-years]"), {
      years: activeYears,
      selected: state.question === "stato" ? state.stateYear : state.year,
      compare: state.compare,
      onCompare:
        state.question === "tempo"
          ? range => {
              options.activate();
              state.compare = range;
              render();
            }
          : null,
      onSelect: year => {
        options.activate();
        applyControl(state.question === "stato" ? "stateYear" : "year", String(year));
        state.compare = null;
        render();
        if (state.question !== "stato") options.selectionChanged(state.region, state.year);
      }
    });
    el("[data-mode-wrap]").hidden = state.question === "residuo";
    if (state.question === "tempo")
      ui.modes(
        el("[data-modes]"),
        [
          { id: "residuo", label: t`Residuo` },
          { id: "flussi", label: t`Entrate e spese` }
        ],
        state.show,
        value => {
          options.activate();
          state.show = toShowMode(value);
          render();
        }
      );
    else if (state.question === "stato")
      ui.modes(
        el("[data-modes]"),
        [
          { id: "perCapita", label: t`Per abitante` },
          { id: "total", label: t`Totale, miliardi` },
          { id: "gdpShare", label: t`In % del PIL regionale` }
        ],
        state.measure,
        value => {
          options.activate();
          state.measure = toStateMeasure(value);
          render();
        }
      );
    ui.euro(el("[data-euro]"), {
      kind: state.question === "stato" && state.measure === "gdpShare" ? "share" : "euro",
      checked: options.real(),
      onChange: real => {
        options.activate();
        options.setReal(real);
      }
    });
    chartNode.classList.toggle(
      "unadjusted",
      state.question !== "tempo" &&
        uncovered(state.question === "stato" ? (state.stateYear ?? state.year) : state.year) &&
        !(state.question === "stato" && state.measure === "gdpShare")
    );
    renderComparison();
    syncUrl();
  }

  function renderComparison(): void {
    const host = el("[data-comparison]");
    const range = state.compare;
    host.hidden = range === null;
    if (!range) return;
    const from = seriesValue(years, range.from);
    const to = seriesValue(years, range.to);
    const region = must(byCode.get(state.region), "regione del confronto");
    const mixed = uncovered(from) !== uncovered(to);
    const metrics =
      state.show === "flussi"
        ? [
            { label: t`Entrate`, start: seriesValue(region.revenue.total, range.from), end: seriesValue(region.revenue.total, range.to), derived: false },
            { label: t`Spese`, start: seriesValue(region.spending.total, range.from), end: seriesValue(region.spending.total, range.to), derived: false }
          ]
        : [{ label: t`Residuo`, start: residual(region, range.from), end: residual(region, range.to), derived: true }];
    host.innerHTML =
      `<b>${escapeHtml(t`${region.name}: ${from} → ${to}`)}</b>` +
      metrics
        .map(metric => {
          const a = amount(metric.start, from);
          const b = amount(metric.end, to);
          return `<section class="regions-comparison-metric"><b>${escapeHtml(metric.label)}</b><p class="regions-comparison-values"><span>${from}: ${escapeHtml(mld(a, metric.derived))}</span><span>${to}: ${escapeHtml(mld(b, metric.derived))}</span></p><p>${escapeHtml(mixed ? t`I due valori hanno basi diverse: non calcoliamo la differenza fra un importo nominale e uno rivalutato.` : t`Variazione, calcolo del portale: ${mld(b - a, true)}.`)}</p>${options.real() ? `<small>${from}: ${escapeHtml(disclosure(from, mld(metric.start, metric.derived), metric.derived))}<br>${to}: ${escapeHtml(disclosure(to, mld(metric.end, metric.derived), metric.derived))}</small>` : ""}</section>`;
        })
        .join("");
  }

  // Il nome del menu arriva dal data-control scritto da regionSelect(): ogni voce dell'insieme
  // chiuso ha il proprio campo dello stato, e un nome fuori elenco non tocca nulla.
  function applyControl(control: string, value: string): void {
    const id = CONTROL_IDS.find(item => item === control);
    if (id === undefined) return;
    switch (id) {
      case "year":
        state.year = Number(value);
        return;
      case "stateYear":
        state.stateYear = Number(value);
        return;
      case "region":
        state.region = value;
        return;
      case "show":
        state.show = toShowMode(value);
        return;
      case "measure":
        state.measure = toStateMeasure(value);
        return;
      default:
        return assertNever(id, "applyControl");
    }
  }

  el("[data-controls]").addEventListener("change", event => {
    const target = mustBe(event.target, HTMLElement, "controllo della scheda regioni");
    const control = target.dataset["control"];
    if (!control) return;
    options.activate();
    applyControl(control, mustBe(target, HTMLSelectElement, `menu ${control}`).value);
    render();
    if (state.question !== "stato") options.selectionChanged(state.region, state.year);
    optionalEl(`[data-control="${control}"]`)?.focus();
  });
  el("[data-controls]").addEventListener("click", event => {
    if (!mustBe(event.target, Element, "bersaglio del clic sui controlli").closest("[data-back]")) return;
    location.hash = "regions-panel";
  });

  function openRegion(region: TerritorialRegion | undefined): void {
    if (!region || state.question !== "residuo") return;
    state.region = region.code;
    render();
    options.openRegion(region.code, state.year);
  }
  if (chart) {
    const selectYear = (index: number): void => {
      options.activate();
      state.compare = null;
      state.year = must(years[index], `anno all'indice ${index}`);
      render();
      options.selectionChanged(state.region, state.year);
    };
    chartNode.addEventListener("keydown", event => {
      const current = years.indexOf(state.year);
      const index =
        event.key === "Home"
          ? 0
          : event.key === "End"
            ? years.length - 1
            : event.key === "ArrowLeft"
              ? Math.max(0, current - 1)
              : event.key === "ArrowRight"
                ? Math.min(years.length - 1, current + 1)
                : null;
      if (index === null) return;
      event.preventDefault();
      selectYear(index);
    });
    let dragStart: number | null = null;
    const indexAt = (event: PointerEvent, start = false): number | null => {
      const box = chartNode.getBoundingClientRect();
      const point: readonly [number, number] = [event.clientX - box.left, event.clientY - box.top];
      if (start && !chart.containPixel({ gridIndex: 0 }, point)) return null;
      const coords = chart.convertFromPixel({ seriesIndex: 0 }, point);
      if (!coords || !Number.isFinite(coords[0])) return null;
      return Math.max(0, Math.min(years.length - 1, Math.round(coords[0])));
    };
    chartNode.addEventListener("pointerdown", event => {
      if (event.button > 0) return;
      dragStart = indexAt(event, true);
      if (dragStart !== null) chartNode.setPointerCapture(event.pointerId);
    });
    chartNode.addEventListener("pointerup", event => {
      const first = dragStart;
      dragStart = null;
      if (chartNode.hasPointerCapture(event.pointerId)) chartNode.releasePointerCapture(event.pointerId);
      const last = indexAt(event);
      if (first === null || last === null) return;
      if (first === last) selectYear(last);
      else {
        options.activate();
        state.compare = { from: Math.min(first, last), to: Math.max(first, last) };
        render();
      }
    });
    chartNode.addEventListener("pointercancel", () => {
      dragStart = null;
    });
  }
  const resize = new ResizeObserver(() => {
    chart?.resize();
  });
  if (chart) resize.observe(chartNode);
  let lastCompact = compact();
  const onResize = (): void => {
    if (compact() !== lastCompact) {
      lastCompact = compact();
      render();
    }
  };
  window.addEventListener("resize", onResize);
  root.addEventListener("pointerdown", options.activate);
  root.addEventListener("focusin", options.activate);
  document.addEventListener("capturepagestate", syncUrl);
  chartNode.addEventListener("click", event => {
    const target = event.target instanceof Element ? event.target : null;
    const row = target?.closest("[data-region-open]");
    if (row instanceof HTMLElement) {
      options.activate();
      openRegion(byCode.get(row.dataset["regionOpen"] ?? ""));
    }
    if (target?.closest("[data-expand]")) {
      state.expanded = !state.expanded;
      render();
      el("[data-expand]").focus({ preventScroll: true });
    }
  });
  el("[data-share]").addEventListener("click", () => {
    options.activate();
    syncUrl();
    const url = new URL(location.href);
    url.hash = panelId;
    history.replaceState(null, "", url);
    void navigator.clipboard
      .writeText(url.href)
      .then(() => {
        el("[data-share]").textContent = t`Link copiato`;
      })
      .catch(() => {
        el("[data-share]").textContent = t`Copia il link dalla barra degli indirizzi`;
      });
  });
  renderMethod();
  render();
  return {
    render,
    capture: syncUrl,
    selectRegion: (code, year) => {
      if (byCode.has(code)) state.region = code;
      if (years.includes(year)) state.year = year;
      render();
    },
    dispose: () => {
      resize.disconnect();
      chart?.dispose();
      window.removeEventListener("resize", onResize);
      document.removeEventListener("capturepagestate", syncUrl);
    }
  };
}

export interface RegionsExplorerController {
  readonly render: () => void;
  readonly dispose: () => void;
}

export function mountRegionsExplorer(root: Element, data: RegionsData, i18n: RegionsI18n, ui: RegionsControls): RegionsExplorerController {
  const { t } = i18n;
  const params = new URLSearchParams(location.search);
  let real = params.get("euro") === "oggi";
  const anchorQuestion = (): QuestionId | undefined => {
    if (location.hash === "#regions-panel") return "residuo";
    if (location.hash === "#regions-history") return "tempo";
    if (location.hash === "#regions-state" || location.hash === "#regions-state-detail") return "stato";
    return undefined;
  };
  let active: QuestionId = anchorQuestion() ?? QUESTION_IDS.find(id => id === params.get("scene")) ?? "residuo";
  root.innerHTML = `<div data-region-card="residuo"></div><div data-region-card="tempo"></div><details class="page-detail" id="regions-state-detail"><summary>${escapeHtml(t`Quanto spende il solo Stato nelle regioni?`)}</summary><div data-region-card="stato"></div></details>`;
  const cards = new Map<QuestionId, RegionsCardController>();
  const render = (): void => {
    cards.forEach((card, id) => {
      if (id !== "stato" || details.open) card.render();
    });
  };
  const mount = (question: QuestionId): void => {
    if (cards.has(question) || (question === "stato" && !data.stateSpending)) return;
    const container = mustBe(root.querySelector(`[data-region-card="${question}"]`), HTMLElement, "sezione regionale");
    cards.set(
      question,
      mountRegionsCard(container, data, i18n, ui, {
        real: () => real,
        setReal: value => {
          real = value;
          render();
        },
        question,
        activate: () => {
          active = question;
        },
        isActive: () => active === question,
        selectionChanged: (code, year) => {
          const other = question === "residuo" ? "tempo" : "residuo";
          cards.get(other)?.selectRegion(code, year);
        },
        openRegion: (code, year) => {
          active = "tempo";
          cards.get("tempo")?.selectRegion(code, year);
          location.hash = "regions-history";
        }
      })
    );
  };
  mount("residuo");
  mount("tempo");
  const details = mustBe(root.querySelector("#regions-state-detail"), HTMLDetailsElement, "dettaglio BDAP");
  if (!data.stateSpending) {
    mustBe(details.querySelector('[data-region-card="stato"]'), HTMLElement, "dettaglio non disponibile").innerHTML =
      `<p id="regions-state">${escapeHtml(t`I dati sulla spesa del solo Stato non sono disponibili. Le altre schede restano consultabili.`)}</p>`;
  }
  details.addEventListener("toggle", () => {
    if (details.open) {
      if (cards.has("stato")) cards.get("stato")?.render();
      else mount("stato");
    }
  });
  const restoreLocation = (focus: boolean): void => {
    active = anchorQuestion() ?? active;
    if (active === "stato") {
      details.open = true;
      mount("stato");
    }
    cards.get(active)?.capture();
    const target = active === "residuo" ? "regions-panel" : active === "tempo" ? "regions-history" : "regions-state";
    requestAnimationFrame(() => {
      document.getElementById(target)?.scrollIntoView({ block: "start", behavior: "instant" });
      if (focus) document.getElementById(`${target}-title`)?.focus({ preventScroll: true });
    });
  };
  const hashChanged = (): void => {
    restoreLocation(true);
  };
  window.addEventListener("hashchange", hashChanged);
  if (active !== "residuo" || location.hash) restoreLocation(false);
  return {
    render,
    dispose: () => {
      window.removeEventListener("hashchange", hashChanged);
      cards.forEach(card => {
        card.dispose();
      });
    }
  };
}
