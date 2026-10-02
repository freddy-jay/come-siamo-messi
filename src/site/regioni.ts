// Pagina "Regioni": il residuo fiscale di ogni regione (entrate meno spese
// pubbliche, dai Conti Pubblici Territoriali) e, se disponibile, la spesa dello
// Stato per regione pubblicata da BDAP. Montato da app.js su [data-regions].
// Regola della pagina: i valori sono quelli pubblicati; il residuo è l'unica
// grandezza calcolata qui e ogni scheda lo dice.
//
// L'anatomia è quella delle schede di /pensioni: la risposta, il grafico, poi i comandi, le cifre
// di contorno e il piede con «Metodo e limiti» e la fonte. Due schede sempre aperte (la classifica
// e la storia di una regione, che condividono l'anno) e la spesa dello Stato in un dettaglio da
// aprire. Prima le tre domande stavano in un mazzo di schede sopra un pannello solo, e sul telefono
// il mazzo arrivava prima del grafico.

// Il fondo della scheda (siteTheme().card) serve da alone dietro le etichette scritte sopra
// una linea o una barra, altrimenti il tratto del grafico taglia le cifre.
// I colori arrivano tutti da theme.js, che li legge dal blocco :root di styles.css. Si leggono
// al momento del disegno, non in costanti di modulo: una costante presa all'import resterebbe
// ferma al tema di allora, e il sito ha due temi.
import { must, mustBe } from "./errors.ts";
import { siteTheme } from "./theme.ts";
import {
  axisLine,
  axisTicks,
  barRadius,
  barThickness,
  canvasFont,
  chartGrid,
  chartLine,
  chartName,
  chartNumber,
  chartTooltip,
  gridLines,
  markedPoint,
  pointSize,
  referenceLine,
  selectedPoint,
  textHalo,
  zeroLine
} from "./chart-theme.ts";
import { echartsLibrary, echartsReady } from "./echarts.ts";
import { mountYearControls } from "./app/chart-controls.ts";
import { sharePage } from "./app/nav.ts";
import { escapeHtml, numberFormat } from "./text.ts";
import {
  billionsLabel,
  mldLabel,
  rankByResidual,
  regionsLead,
  residual,
  residualChartLabels,
  residualFigures,
  residualLabel,
  residualTableRows
} from "./regioni-model.ts";
import type { EChartsGrid, EChartsInstance, EChartsLabel, EChartsMarkPoint, EChartsSeries } from "./echarts.ts";
import type { InflationSnapshot, StateSpendingRegionsSnapshot, TerritorialAccountsSnapshot, TerritorialRegion, Translate } from "./types.ts";

// Gli insiemi chiusi della pagina: la vista della storia di una regione, la misura della spesa
// dello Stato e i nomi dei menu. Sono scritti una volta sola e i comandi li ripescano, così un
// valore fuori elenco non può entrare nello stato.
const SHOW_MODES = ["residuo", "flussi"] as const;
type ShowMode = (typeof SHOW_MODES)[number];

const STATE_MEASURES = ["perCapita", "total", "gdpShare"] as const;
type StateMeasure = (typeof STATE_MEASURES)[number];

// I menu a tendina: resta solo la regione. Gli anni si scelgono dalla fila degli anni del sito
// (gli ultimi tre a un tocco e «Tutti gli anni ▾», chart-controls.ts), come su /pensioni; le scelte
// da due o tre voci sono pillole e hanno i loro attributi (data-regions-show, data-regions-measure).
const CONTROL_IDS = ["region"] as const;
type ControlId = (typeof CONTROL_IDS)[number];

// La guida metodologica dei Conti Pubblici Territoriali (aprile 2007), sul sito della Presidenza del
// Consiglio: il paragrafo 5.1 (dalla pagina 91) dice come la spesa viene attribuita alle regioni, il
// 5.3 (pagina 98) perché la differenza fra entrate e spese non è un residuo fiscale in senso stretto.
const CPT_GUIDE_URL = "https://politichecoesione.governo.it/media/lvijyngd/guida-ai-conti-pubblici-territoriali-cpt.pdf";
// Gli aggiornamenti metodologici del 2022, pubblicati accanto alla guida: dalla pagina 3 la spesa dei
// ministeri parte dai dati della Ragioneria generale dello Stato, con criteri rivisti per la parte
// che la Ragioneria non attribuisce a una regione. Non dicono quanto cambia per il Lazio.
const CPT_UPDATE_2022_URL = "https://politichecoesione.governo.it/media/rprhmduv/sistan_aggiornamenti-metodologici-rispetto-alla-guida-cpt_anno-2022.pdf";

// Il valore arriva sempre da un <button> scritto qui sotto: se non è nell'insieme chiuso, il
// markup e lo stato si sono disallineati e ci si ferma subito.
function toShowMode(value: string | undefined): ShowMode {
  return must(
    SHOW_MODES.find(id => id === value),
    `vista ${String(value)}`
  );
}

function toStateMeasure(value: string | undefined): StateMeasure {
  return must(
    STATE_MEASURES.find(id => id === value),
    `misura ${String(value)}`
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
interface RegionsItemParams {
  readonly dataIndex: number;
  readonly value: number;
}

interface RegionsAxisParams {
  readonly dataIndex: number;
}

// ---------------------------------------------------------------------------
// Il modello: residuo, classifica, nomi dei territori, massimo dell'asse
// ---------------------------------------------------------------------------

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
// Le schede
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

// Le scelte della pagina: l'anno e la regione valgono per le due schede dei Conti Pubblici
// Territoriali, la vista per la storia della regione, misura e anno per la spesa dello Stato.
interface RegionsState {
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
  readonly note?: string | undefined;
}

interface StateSpendingRow {
  readonly name: string;
  readonly official: string;
  readonly value: number;
}

// I nodi di una scheda: la risposta, il palco con la riga sopra il grafico, il grafico e le note
// sotto, le cifre di contorno, e nel piede la tabella, il metodo e la fonte.
interface RegionsCard {
  readonly article: HTMLElement;
  readonly answer: HTMLElement;
  readonly hint: HTMLElement;
  readonly chart: HTMLElement;
  readonly notes: HTMLElement;
  readonly readout: HTMLElement;
  readonly table: HTMLElement;
  readonly boundary: HTMLElement;
  readonly method: HTMLElement;
  readonly source: HTMLElement;
  readonly years: HTMLElement;
  readonly share: HTMLButtonElement;
}

// I tre grafici della pagina, ognuno con la larghezza con cui è stato disegnato l'ultima volta.
type ChartKey = "residual" | "history" | "state";

export function mountRegionsExplorer(root: Element, { accounts, stateSpending = null, inflation = null }: RegionsData, { t, locale }: RegionsI18n): () => void {
  const years = accounts.years;
  const firstYear = must(years[0], "primo anno dei Conti Pubblici Territoriali");
  const lastYear = must(years.at(-1), "ultimo anno dei Conti Pubblici Territoriali");
  const state: RegionsState = {
    year: lastYear,
    region: "03",
    show: "residuo",
    measure: "perCapita",
    stateYear: stateSpending?.years.at(-1) ?? null
  };
  const byCode = new Map(accounts.regions.map(region => [region.code, region]));
  // Un link condiviso porta le scelte del lettore (D30): l'anno dei Conti Pubblici Territoriali, la
  // regione della storia, la misura della spesa dello Stato. Un valore fuori elenco si ignora.
  const asked = new URLSearchParams(window.location.search);
  const askedYear = Number(asked.get("anno"));
  if (years.includes(askedYear)) state.year = askedYear;
  const askedRegion = asked.get("regione");
  if (askedRegion !== null && byCode.has(askedRegion)) state.region = askedRegion;
  const askedMeasure = STATE_MEASURES.find(item => item === asked.get("misura"));
  if (askedMeasure !== undefined) state.measure = askedMeasure;
  // Nomi abbreviati, margini stretti e meno tacche seguono la larghezza del GRAFICO, non della
  // finestra (--chart-compact): prima era window.innerWidth < 600, cioè una soglia sulla finestra
  // diversa da tutte le altre del sito. Lo spessore delle barre lo decide chart-theme.ts.
  // La larghezza è quella letta all'inizio dell'ultimo disegno di ogni grafico: una lettura sola
  // del layout per disegno, e il tocco sul nome di una regione confronta il nome con quello
  // disegnato davvero. Un grafico non ancora disposto (larghezza 0) prende la misura piena, come
  // in barThickness().
  const widths: Record<ChartKey, number> = { residual: 0, history: 0, state: 0 };
  const compactAt = (width: number): boolean => width > 0 && width < siteTheme().chart.compact;
  // Etichette dell'asse: il nome ufficiale resta nella tabella e nei riquadri; qui basta che stia
  // nella colonna. Le stesse abbreviazioni valgono per tutti e due i grafici a barre, altrimenti
  // la stessa regione ha due nomi.
  const shortName = (name: string, compact: boolean): string => {
    const base = name.replace("Provincia Autonoma di ", compact ? "Prov. aut. " : "Prov. aut. di ");
    return compact ? base.replace(/Friuli[ -]Venezia Giulia/, "Friuli V. G.").replace("Trentino-Alto Adige", "Trentino-A. A.") : base;
  };

  const number = (value: number, decimals = 1, signed = false): string =>
    numberFormat(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals, signDisplay: signed ? "exceptZero" : "auto" }).format(value);
  const grouped = (value: number, decimals = 0): string =>
    numberFormat(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(value);
  const billions = (value: number): number => value / 1000;
  const mld = (value: number, signed = false): string => mldLabel(t, locale, value, signed);
  const date = (value: string): string => new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(new Date(value));

  // ---------------------------------------------------------------------------
  // Il markup, scritto una volta sola: a ogni scelta cambiano i valori dei comandi, non i comandi,
  // così il fuoco resta sul menu o sulla pillola appena usati.
  // ---------------------------------------------------------------------------

  const regionOptions: readonly SelectOption[] = [...accounts.regions]
    .sort((a, b) => a.name.localeCompare(b.name, locale))
    .map(region => ({ value: region.code, label: region.name }));
  const select = (label: string, control: ControlId, options: readonly SelectOption[]): string =>
    `<label class="field-box"><span>${escapeHtml(label)}</span><select data-control="${control}">${options.map(option => `<option value="${escapeHtml(option.value)}">${escapeHtml(option.label)}</option>`).join("")}</select></label>`;
  // Le scelte da due o tre voci sono pillole del design system (.view-switch), non menu a tendina:
  // tre scelte stanno in vista, e un menu le nasconde dietro un tocco in più.
  const pills = (label: string, attribute: string, options: readonly SelectOption[]): string =>
    `<div class="view-switch regions-switch" role="group" aria-label="${escapeHtml(label)}">${options.map(option => `<button type="button" ${attribute}="${escapeHtml(option.value)}" aria-pressed="false">${escapeHtml(option.label)}</button>`).join("")}</div>`;
  const tableDetails = `<details class="regions-table-details"><summary>${escapeHtml(t`Tutti i valori in tabella`)}</summary><div class="europe-table-scroll" data-table tabindex="0" role="region" aria-label="${escapeHtml(t`Tabella dei valori, scorre se non entra`)}"></div></details>`;
  // L'anatomia della scheda del sito (D26), come su /pensioni: la domanda e la risposta, la fila
  // degli anni (gli ultimi tre a un tocco, «Tutti gli anni ▾» per gli altri), il grafico con sotto
  // gli altri comandi (la regione, le pillole), le cifre di contorno e il piede: la tabella,
  // «Metodo e limiti», la fonte e «Condividi» (D36).
  const card = (id: string, labelledBy: string, head: string, controls: string): string =>
    `<article class="analysis-playground playground-split" id="${id}" aria-labelledby="${labelledBy}">
      <header class="playground-head"><div>${head}<div class="playground-answer" data-answer></div></div></header>
      <div class="timeline-controls playground-years" data-years></div>
      <div class="playground-stage regions-stage"><div class="regions-stage-inner"><p class="regions-hint" data-hint></p><div class="regions-chart" data-chart role="img"></div><div data-notes></div>${controls ? `<div class="regions-controls">${controls}</div>` : ""}</div></div>
      <div class="playground-readout" data-readout></div>
      <footer class="playground-foot"><p class="card-boundary" data-boundary></p>${tableDetails}<details class="supporting-details card-method"><summary>${escapeHtml(t`Metodo e limiti`)}</summary><div class="regions-method" data-method></div></details><p data-source></p><button type="button" class="playground-share" data-share>${escapeHtml(t`Condividi`)}</button></footer>
    </article>`;

  // Tutto sta dentro un contenitore nuovo a ogni montaggio: al cambio di tema app.ts rimonta la
  // pagina sullo stesso [data-regions], e gli ascoltatori del montaggio di prima, appesi al
  // contenitore vecchio, escono dal DOM con lui. Appesi a root, restavano vivi e riscrivevano nei
  // menu nuovi le scelte di prima.
  const host = document.createElement("div");
  root.replaceChildren(host);
  host.innerHTML = `
    ${card("regions-residual", "regioni-title", `<h2 class="visually-hidden">${escapeHtml(t`Il residuo fiscale, territorio per territorio`)}</h2>`, "")}
    ${card(
      "regions-history",
      "regions-history-title",
      `<h2 id="regions-history-title" data-title></h2><p data-lead></p>`,
      select(t`Regione`, "region", regionOptions) +
        pills(t`Mostra`, "data-regions-show", [
          { value: "residuo", label: t`Residuo` },
          { value: "flussi", label: t`Entrate e spese` }
        ])
    )}
    ${
      stateSpending
        ? `<details class="page-detail" id="regions-state" data-state-detail><summary id="regions-state-title">${escapeHtml(t`Quanto spende lo Stato in ogni regione?`)}</summary>${card(
            "regions-state-card",
            "regions-state-title",
            `<p data-lead></p>`,
            pills(t`Misura`, "data-regions-measure", [
              { value: "perCapita", label: t`Per abitante` },
              { value: "total", label: t`In miliardi` },
              { value: "gdpShare", label: t`% del PIL` }
            ])
          )}</details>`
        : ""
    }`;

  // I nodi scritti qui sopra ci sono sempre: se uno manca, il markup e il codice si sono separati.
  const el = (parent: ParentNode, selector: string): HTMLElement => mustBe(parent.querySelector(selector), HTMLElement, selector);
  const cardNodes = (id: string): RegionsCard => {
    const article = el(host, `#${id}`);
    return {
      article,
      answer: el(article, "[data-answer]"),
      hint: el(article, "[data-hint]"),
      chart: el(article, "[data-chart]"),
      notes: el(article, "[data-notes]"),
      readout: el(article, "[data-readout]"),
      table: el(article, "[data-table]"),
      boundary: el(article, "[data-boundary]"),
      method: el(article, "[data-method]"),
      source: el(article, "[data-source]"),
      years: el(article, "[data-years]"),
      share: mustBe(article.querySelector("[data-share]"), HTMLButtonElement, "[data-share]")
    };
  };
  const residualCard = cardNodes("regions-residual");
  const historyCard = cardNodes("regions-history");
  const stateCard = stateSpending ? cardNodes("regions-state-card") : null;
  const stateDetail = stateSpending ? mustBe(host.querySelector("[data-state-detail]"), HTMLDetailsElement, "[data-state-detail]") : null;

  // La pagina non aspetta la libreria dei grafici: risposta, cifre, note e tabelle si scrivono
  // appena arrivano i dati, e i grafici nascono quando ECharts è pronto (in fondo, echartsReady).
  // Finché non c'è, initChart restituisce null e i render lasciano stare il grafico; il riquadro
  // tiene già la sua altezza dal CSS, quindi la pagina non si muove quando il disegno arriva.
  const initChart = (target: RegionsCard): EChartsInstance | null => echartsLibrary()?.init(target.chart, null, { renderer: "svg" }) ?? null;
  // Se la libreria non arriva (rete lenta, blocco del browser) il grafico sparisce e la tabella
  // dei valori si apre da sola: la scheda resta leggibile.
  const withoutChart = (target: RegionsCard): void => {
    target.chart.hidden = true;
    mustBe(target.article.querySelector(".regions-table-details"), HTMLDetailsElement, ".regions-table-details").open = true;
  };
  let residualChart = initChart(residualCard);
  let historyChart = initChart(historyCard);
  // La spesa dello Stato sta in un dettaglio chiuso: il suo grafico nasce quando il lettore lo
  // apre, perché dentro un <details> chiuso ECharts disegnerebbe una tela larga zero.
  let stateChart: EChartsInstance | null = null;

  // Pastiglia di colore accanto alla parola: il testo non indossa mai il colore del
  // dato, una tinta pensata per una linea da 2,5px non regge il contrasto come testo.
  const key = (color: string, text: string): string => `<span class="regions-key"><i style="background:${color}"></i>${escapeHtml(text)}</span>`;
  const metric = (item: ReadoutItem): string =>
    `<div><span>${escapeHtml(item.label)}</span><b>${escapeHtml(item.value)}</b>${item.note ? `<small>${escapeHtml(item.note)}</small>` : ""}</div>`;
  // La prima cifra è la risposta della scheda, in cima; le altre stanno sotto il grafico.
  const figures = (target: RegionsCard, answer: ReadoutItem, others: readonly ReadoutItem[]): void => {
    target.answer.innerHTML = metric(answer);
    target.readout.innerHTML = others.map(metric).join("");
  };
  const table = (caption: string, columns: readonly string[], rows: readonly (readonly string[])[]): string =>
    `<table class="europe-table"><caption>${escapeHtml(caption)}</caption><thead><tr>${columns.map(column => `<th scope="col">${escapeHtml(column)}</th>`).join("")}</tr></thead><tbody>${rows.map(cells => `<tr>${cells.map((cell, index) => (index === 0 ? `<th scope="row">${cell}</th>` : `<td>${escapeHtml(cell)}</td>`)).join("")}</tr>`).join("")}</tbody></table>`;

  // Il limite visibile è uno, il più importante; perimetro, imprese pubbliche e percentuali stanno in
  // «Metodo e limiti» (renderMethod).
  const cptBoundary = t`Il residuo è un calcolo del portale: entrate meno spese dei Conti Pubblici Territoriali, che non pubblicano il residuo.`;
  const cptSource = `${escapeHtml(t`Fonte: Conti Pubblici Territoriali (CPT), Presidenza del Consiglio dei Ministri, Dipartimento per le politiche di coesione. Tavole ${new Intl.ListFormat(locale, { type: "conjunction" }).format(accounts.source.datasets.map(dataset => dataset.code))}, settore PA consolidato, milioni di euro dell’anno, serie dal ${firstYear} al ${lastYear}, acquisite il ${date(accounts.source.retrievedAt)}.`)} <b>${escapeHtml(t`Residuo = entrate meno spese: calcolo del portale.`)}</b> <a href="${escapeHtml(accounts.source.catalogUrl)}" target="_blank" rel="noreferrer">${escapeHtml(t`Catalogo open CPT`)} ↗</a>`;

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
    if (!fromIndex || !toIndex) return t`Miliardi di euro dell’anno, come pubblicati.`;
    const rise = Math.round((toIndex / fromIndex - 1) * 100);
    return t`Miliardi di euro dell’anno, come pubblicati: dal ${from} al ${to} i prezzi sono saliti di circa il ${rise}%, quindi una parte della salita è aumento dei prezzi. Confronto con l’indice ISTAT dei prezzi al consumo, calcolo del portale.`;
  };

  // La griglia delle due classifiche a barre: a sinistra i nomi (104px bastano a "Prov. aut.
  // Bolzano", il più lungo), a destra la colonna dei valori. Prima erano 122 e 50: ogni pixel
  // tolto ai margini va alle barre, che per tredici territori su ventuno sono corte.
  const rankingGrid = (compact: boolean): EChartsGrid => ({ left: compact ? 108 : 176, right: compact ? 48 : 62, top: 8, bottom: 30 });

  // L'attacco della pagina è un fatto, non una definizione: la risposta per l'anno scelto nella
  // classifica, in grassetto, poi le due estremità. La scrive la stessa funzione che la mette
  // nell'HTML (regionsLead, in regioni-model.ts, con scripts/build-leads.ts): si riscrive solo se
  // cambia, così alla prima resa la pagina non si muove (D33).
  function renderLead(): void {
    const lead = regionsLead(t, locale, accounts, state.year);
    if (!lead) return;
    for (const [name, value] of [
      ["regions", lead.answer],
      ["regions-ends", lead.ends]
    ] as const) {
      const node = document.querySelector(`[data-lead="${name}"]`);
      if (node && node.textContent !== value) node.textContent = value;
    }
  }

  function renderResidual(): void {
    const year = state.year;
    const rows = rankByResidual(accounts, year);
    const ascending = [...rows].reverse();
    const labels = residualChartLabels(accounts, year, locale);
    const width = widths.residual;
    const compact = compactAt(width);
    const theme = siteTheme();
    // La risposta e le due estremità escono dalla stessa funzione che le scrive nell'HTML per la
    // prima resa (residualFigures, con scripts/build-leads.ts).
    const residualText = must(residualFigures(t, locale, accounts, year), "cifre della classifica per residuo");
    figures(residualCard, residualText.answer, [residualText.highest, residualText.lowest]);
    residualCard.hint.innerHTML = `${escapeHtml(t`Entrate meno spese, in miliardi di euro, nel ${year}.`)} ${key(theme.primary, t`versa più di quanto riceve`)} ${key(theme.negative, t`riceve più di quanto versa`)}`;
    // Sotto il grafico, due note: che cosa succede toccando una regione, con l'avvertenza che gli
    // importi sono totali, e come i CPT contano la spesa delle sedi centrali dello Stato, che è la
    // prima domanda davanti al Lazio. La nota sul Lazio dice la regola della guida con la sua data
    // e la sua conseguenza diretta, poi che cosa ha cambiato l'aggiornamento del 2022; non quanto
    // pesa: quello la fonte non lo pubblica.
    residualCard.notes.innerHTML = `<p class="chart-note"><b>${escapeHtml(t`Tocca una regione`)}</b> ${escapeHtml(t`per vedere com’è cambiata dal ${firstYear}.`)} ${escapeHtml(t`Sono importi totali: i territori con più abitanti stanno in cima e in fondo anche per questo.`)}</p>
      <p class="chart-note">${escapeHtml(t`Un’avvertenza sul Lazio: secondo la guida CPT del 2007, la spesa per il personale, gli acquisti e gli investimenti va alla regione in cui si trovano uffici e opere, quindi la spesa delle sedi centrali dei ministeri, a Roma, conta come spesa del Lazio.`)} <a href="${escapeHtml(`${CPT_GUIDE_URL}#page=91`)}" target="_blank" rel="noreferrer">${escapeHtml(t`Guida CPT del 2007, paragrafo 5.1`)}\u00a0↗</a> ${escapeHtml(t`Dal 2022, per la spesa dei ministeri, i CPT partono dai dati della Ragioneria generale dello Stato (la Spesa Statale Regionalizzata) e hanno rivisto i criteri per la parte che la Ragioneria non attribuisce a una regione.`)} <a href="${escapeHtml(`${CPT_UPDATE_2022_URL}#page=3`)}" target="_blank" rel="noreferrer">${escapeHtml(t`Aggiornamenti metodologici CPT del 2022`)}\u00a0↗</a></p>`;
    residualCard.chart.className = "regions-chart tall";
    residualCard.chart.setAttribute("aria-label", t`Residuo fiscale per territorio nel ${year}. I valori sono nella tabella.`);
    residualChart?.resize();
    // Ventuno righe su un asse lineare solo, lo stesso per tutte: le barre fra −2,4 e +1,2
    // miliardi restano corte anche con i margini stretti, e non si allungano per finta. Ogni riga
    // resta leggibile per le altre due cose che porta sempre: il nome a sinistra e il valore con il
    // segno a destra (interval: 0 chiede a ECharts di non saltarne nessuno), sopra la traccia di
    // fondo che dà a ogni riga un corpo e un bersaglio. Gli estremi dell'asse restano quelli
    // tondi di ECharts: stretti sui dati guadagnavano un decimo di lunghezza e scrivevano tacche
    // come "−18" e "+53".
    residualChart?.setOption(
      {
        // Niente animazione, come in tutti i grafici del sito: le barre che crescevano per 300ms a
        // ogni cambio d'anno facevano leggere un movimento dove c'è solo un altro anno.
        animation: false,
        grid: rankingGrid(compact),
        tooltip: {
          ...chartTooltip(theme, "item"),
          formatter: (params: RegionsItemParams) =>
            `<b>${escapeHtml(must(ascending[params.dataIndex], `riga ${params.dataIndex} della classifica`).name)}</b> · ${year}<br>${escapeHtml(t`Residuo`)}: ${escapeHtml(mld(must(ascending[params.dataIndex], `riga ${params.dataIndex} della classifica`).residual, true))}`
        },
        xAxis: {
          type: "value",
          splitNumber: compact ? 3 : 6,
          axisLabel: {
            ...axisTicks(theme),
            hideOverlap: true,
            formatter: (value: number) => number(value, 0, true)
          },
          splitLine: gridLines(theme),
          axisLine: { show: false },
          axisTick: { show: false }
        },
        yAxis: [
          {
            type: "category",
            data: ascending.map(row => shortName(row.name, compact)),
            triggerEvent: true,
            axisTick: { show: false },
            axisLine: { show: false },
            axisLabel: { ...chartName(theme), interval: 0, width: compact ? 100 : 168, overflow: "truncate" }
          },
          // Colonna dei valori a destra invece dell'etichetta appesa alla punta: su una
          // barra negativa "destra" è l'estremo dello zero, quindi tutti i numeri negativi
          // finivano incolonnati dal lato positivo, staccati dalla propria barra.
          {
            type: "category",
            position: "right",
            data: ascending.map(row => shortName(row.name, compact)),
            axisTick: { show: false },
            axisLine: { show: false },
            axisLabel: {
              ...chartNumber(theme, true),
              interval: 0,
              formatter: (_value: string, index: number) => must(labels[index], `etichetta della riga ${index}`).label
            }
          }
        ],
        series: [
          {
            type: "bar",
            yAxisIndex: 0,
            barWidth: barThickness(theme, width),
            cursor: "pointer",
            // Tredici barre su ventuno sono larghe pochi pixel: la traccia di fondo dà a ogni riga
            // un corpo visibile e il clic sulla riga (non solo sulla barra) apre la regione.
            showBackground: true,
            backgroundStyle: { color: theme.trackFill },
            data: ascending.map(row => ({
              value: billions(row.residual),
              itemStyle: {
                color: row.residual >= 0 ? theme.primary : theme.negative,
                borderRadius: barRadius(theme, row.residual)
              }
            })),
            // Lo zero e’ una linea di struttura, non un dato incerto: piena e nel colore dello zero di
            // tutto il sito (prima era l'inchiostro, solo qui).
            markLine: zeroLine(theme, "x")
          }
        ]
      },
      true
    );
    residualCard.table.innerHTML = table(
      t`Residuo fiscale per territorio nel ${year}, miliardi di euro. Residuo = entrate meno spese, calcolo del portale.`,
      [t`Territorio`, t`Entrate`, t`Spese`, t`Residuo`],
      residualTableRows(accounts, year, locale).map(([name, revenue, spending, value]) => [escapeHtml(name), revenue, spending, value])
    );
    residualCard.boundary.textContent = cptBoundary;
    residualCard.source.innerHTML = cptSource;
    mountYears(residualCard, years, state.year, chosen => {
      state.year = chosen;
    });
  }

  function renderHistory(): void {
    const region = must(byCode.get(state.region), `territorio ${state.region}`);
    const year = state.year;
    const index = years.indexOf(year);
    const last = years.length - 1;
    const compact = compactAt(widths.history);
    const residuals = years.map((_, k) => billions(residual(region, k)));
    const revenue = years.map((_, k) => billions(must(region.revenue.total[k], `entrate di ${region.code} all'indice ${k}`)));
    const spending = years.map((_, k) => billions(must(region.spending.total[k], `spese di ${region.code} all'indice ${k}`)));
    const flows = state.show === "flussi";
    const theme = siteTheme();
    el(historyCard.article, "[data-title]").textContent = t`${region.name}: com’è cambiato dal ${firstYear}?`;
    el(historyCard.article, "[data-lead]").textContent = inflationSentence();
    const value = residual(region, index);
    // La risposta è il residuo, non le entrate che ne sono un addendo. Entrate e spese restano
    // sotto il grafico, dove spiegano da dove esce il residuo.
    figures(
      historyCard,
      {
        label: t`Residuo fiscale (calcolo del portale)`,
        value: mld(value, true),
        note: `${year} · ${value >= 0 ? t`versa più di quanto riceve` : t`riceve più di quanto versa`}`
      },
      [
        {
          label: t`Entrate pubbliche nella regione`,
          value: mld(must(region.revenue.total[index], `entrate di ${region.code} all'indice ${index}`)),
          note: t`${year}, settore PA consolidato`
        },
        {
          label: t`Spese pubbliche nella regione`,
          value: mld(must(region.spending.total[index], `spese di ${region.code} all'indice ${index}`)),
          note: t`${year}, settore PA consolidato`
        }
      ]
    );
    historyCard.hint.innerHTML = flows
      ? `${escapeHtml(t`Entrate e spese pubbliche nella regione, anno per anno.`)} ${key(theme.primary, t`entrate`)} ${key(theme.accent, t`spese`)}`
      : `${escapeHtml(t`Residuo fiscale anno per anno.`)} ${key(theme.primary, t`versa più di quanto riceve`)} ${key(theme.negative, t`riceve più di quanto versa`)}. ${escapeHtml(t`Il ${year} è evidenziato.`)}`;
    historyCard.notes.innerHTML = `<p class="chart-note">${escapeHtml(t`Scegli l’anno con i pulsanti degli anni o toccalo nel grafico: le cifre seguono.`)}</p>`;
    historyCard.chart.setAttribute(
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
      ...chartName(theme, true),
      formatter,
      // Alone del colore della scheda: senza, la linea passa dentro le cifre e del "+"
      // resta visibile solo il trattino, cioè il segno si legge rovesciato.
      ...textHalo(theme)
    });
    const marker = (data: readonly number[], color: string, above: boolean): EChartsMarkPoint => ({
      data: [
        {
          coord: [index, seriesValue(data, index)],
          symbol: "circle",
          symbolSize: pointSize(theme, "selected"),
          itemStyle: markedPoint(theme, color),
          label: { ...activeLabel(data, number(seriesValue(data, index), 1)), position: above ? "top" : "bottom" }
        }
      ]
    });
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
            symbolSize: pointSize(theme, "series"),
            showSymbol: false,
            lineStyle: chartLine(theme, theme.primary),
            itemStyle: { color: theme.primary },
            emphasis: { focus: "none" },
            markPoint: marker(revenue, theme.primary, seriesValue(revenue, index) >= seriesValue(spending, index))
          },
          {
            name: t`Spese`,
            type: "line",
            data: spending,
            symbol: "circle",
            symbolSize: pointSize(theme, "series"),
            showSymbol: false,
            lineStyle: chartLine(theme, theme.accent),
            itemStyle: { color: theme.accent },
            emphasis: { focus: "none" },
            markPoint: marker(spending, theme.accent, seriesValue(spending, index) > seriesValue(revenue, index))
          }
        ]
      : // Blu sopra lo zero, rosso sotto: la classifica insegna quel codice colore una scheda
        // prima, e qui una curva tutta negativa era blu. Il visualMap piecewise di ECharts va in
        // errore in questa build, quindi il segno lo portano due aree mute ritagliate a zero e la
        // linea resta il tratto neutro che porta punto e tooltip.
        [
          {
            name: t`Residuo`,
            type: "line",
            data: residuals,
            symbol: "circle",
            symbolSize: pointSize(theme, "series"),
            showSymbol: false,
            cursor: "pointer",
            z: 3,
            lineStyle: chartLine(theme, theme.primary),
            itemStyle: { color: theme.primary },
            emphasis: { focus: "none" },
            markPoint: {
              data: [
                {
                  coord: [index, seriesValue(residuals, index)],
                  symbol: "circle",
                  symbolSize: pointSize(theme, "selected"),
                  itemStyle: selectedPoint(theme),
                  label: activeLabel(
                    residuals,
                    compact ? number(seriesValue(residuals, index), 1, true) : `${number(seriesValue(residuals, index), 1, true)}\u00a0${t`mld €`}`
                  )
                }
              ]
            },
            markLine: zeroLine(theme, "y")
          },
          {
            type: "line",
            data: residuals.map(item => Math.max(item, 0)),
            silent: true,
            symbol: "none",
            z: 1,
            lineStyle: { opacity: 0 },
            areaStyle: { color: theme.primaryFill, origin: 0 }
          },
          {
            type: "line",
            data: residuals.map(item => Math.min(item, 0)),
            silent: true,
            symbol: "none",
            z: 1,
            lineStyle: { opacity: 0 },
            areaStyle: { color: theme.negativeFill, origin: 0 }
          }
        ];
    // Il margine destro si misura sull'etichetta del punto scelto quando cade sull'ultimo anno (sta
    // a destra del punto): con il margine fisso, a 820 e 1280px «+52,5 mld €» usciva di 3-5px dal
    // grafico e il «€» restava tagliato. La misura usa il carattere dell'etichetta (canvasFont).
    const endLabels =
      index !== last
        ? []
        : flows
          ? [number(seriesValue(revenue, index), 1), number(seriesValue(spending, index), 1)]
          : [compact ? number(seriesValue(residuals, index), 1, true) : `${number(seriesValue(residuals, index), 1, true)} ${t`mld €`}`];
    const ruler = document.createElement("canvas").getContext("2d");
    if (ruler) ruler.font = canvasFont(theme, true);
    const endLabelWidth = ruler ? Math.max(0, ...endLabels.map(text => ruler.measureText(text).width)) : 0;
    const historyRight = Math.max(compact ? 48 : 74, Math.ceil(endLabelWidth + 8 + pointSize(theme, "selected") / 2 + 8));
    historyChart?.resize();
    historyChart?.setOption(
      {
        animation: false,
        // Spazio a destra per l'etichetta del punto attivo quando cade sull'ultimo anno,
        // in tutte e due le viste: prima la vista flussi ne prendeva 96px su 341 per le
        // etichette di fine linea e la vista residuo appena 16, e il numero usciva dal bordo.
        // Nessuna legenda dentro la tela: entrate e spese sono già nominate, con il loro colore,
        // nella riga sopra il grafico, come le legende di tutto il sito.
        grid: chartGrid(theme, { right: historyRight, top: 32 }),
        tooltip: {
          ...chartTooltip(theme, "axis"),
          formatter: (params: readonly RegionsAxisParams[]) => {
            const k = must(params[0], "primo elemento del tooltip").dataIndex;
            return `<b>${escapeHtml(region.name)}</b> · ${years[k]}<br>${escapeHtml(t`Entrate`)} ${escapeHtml(number(seriesValue(revenue, k)))} ${escapeHtml(t`mld €`)} · ${escapeHtml(t`Spese`)} ${escapeHtml(number(seriesValue(spending, k)))} ${escapeHtml(t`mld €`)}<br>${escapeHtml(t`Residuo`)} ${escapeHtml(number(seriesValue(residuals, k), 1, true))} ${escapeHtml(t`mld €`)}`;
          }
        },
        // L'ultimo anno è l'informazione più cercata di una serie storica ed era l'unica che
        // l'asse non diceva: la tacca finale resta sempre, la penultima salta se è troppo vicina.
        xAxis: {
          type: "category",
          data: years,
          boundaryGap: false,
          axisLabel: {
            ...axisTicks(theme),
            interval: (item: number) => {
              const step = compact ? 6 : 3;
              return item === last || (item % step === 0 && last - item >= step / 2);
            }
          },
          axisLine: axisLine(theme),
          axisTick: { show: false }
        },
        yAxis: {
          type: "value",
          scale: flows,
          // L'unità sta sulle tacche ("60 mld"), come in ogni serie storica del sito (TimeLine):
          // il nome dell'asse in cima era un'etichetta in più da cercare.
          axisLabel: { ...axisTicks(theme), formatter: (item: number) => `${number(item, 0)}\u00a0${t`mld`}` },
          splitLine: gridLines(theme),
          axisLine: { show: false }
        },
        series
      },
      true
    );
    historyCard.table.innerHTML = table(
      t`${region.name}: entrate, spese e residuo per anno, miliardi di euro. Residuo = entrate meno spese, calcolo del portale.`,
      [t`Anno`, t`Entrate`, t`Spese`, t`Residuo`],
      [...years].reverse().map(item => {
        const k = years.indexOf(item);
        return [
          String(item),
          billionsLabel(must(region.revenue.total[k], `entrate di ${region.code} all'indice ${k}`), locale),
          billionsLabel(must(region.spending.total[k], `spese di ${region.code} all'indice ${k}`), locale),
          residualLabel(residual(region, k), locale)
        ];
      })
    );
    historyCard.boundary.textContent = cptBoundary;
    historyCard.source.innerHTML = cptSource;
    mountYears(historyCard, years, state.year, chosen => {
      state.year = chosen;
    });
  }

  function renderStateSpending(): void {
    if (!stateCard || !stateSpending) return;
    const snapshot = stateSpending;
    const year = must(state.stateYear, "anno della spesa statale regionalizzata");
    const measure = state.measure;
    const width = widths.state;
    const compact = compactAt(width);
    const unit = { perCapita: t`€ per abitante`, total: t`mld €`, gdpShare: t`% del PIL regionale` }[measure];
    const convert = (value: number): number => (measure === "total" ? billions(value) : value);
    const format = (value: number): string => (measure === "perCapita" ? grouped(value, 0) : number(value, 1));
    const rows: StateSpendingRow[] = snapshot.territories
      .flatMap(territory => {
        if (territory.kind !== "region") return [];
        const published = territory.values[measure][year];
        if (published === undefined || !Number.isFinite(published)) return [];
        return [{ name: displayTerritory(territory.name), official: territory.name, value: convert(published) }];
      })
      .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name, locale));
    const italy = snapshot.territories.find(territory => territory.kind === "country");
    const italyPublished = italy === undefined ? undefined : italy.values[measure][year];
    const italyValue = italyPublished !== undefined && Number.isFinite(italyPublished) ? convert(italyPublished) : null;
    const dataset = snapshot.source.datasets.find(item => item.year === year);
    const ascending = [...rows].reverse();
    const theme = siteTheme();
    el(stateCard.article, "[data-lead]").textContent =
      t`Spesa del bilancio dello Stato attribuita a ogni regione nel ${year}, come pubblicata da BDAP. Non è la spesa pubblica totale: mancano Regioni, Comuni e previdenza.`;
    const highestRow = must(rows[0], "regione con il valore più alto"),
      lowestRow = must(rows.at(-1), "regione con il valore più basso");
    figures(
      stateCard,
      { label: t`Italia`, value: italyValue === null ? t`Non disponibile` : `${format(italyValue)}\u00a0${unit}`, note: t`${year}, bilancio dello Stato` },
      [
        { label: t`Valore più alto`, value: `${format(highestRow.value)}\u00a0${unit}`, note: highestRow.name },
        { label: t`Valore più basso`, value: `${format(lowestRow.value)}\u00a0${unit}`, note: lowestRow.name }
      ]
    );
    // L'avvertenza sul perimetro sta sopra il grafico, dove guarda l'occhio: i due grafici a barre
    // della pagina si somigliano abbastanza da invitare al confronto, e non si confrontano.
    const warning = `<b class="regions-alert">${escapeHtml(t`Attenzione: qui c’è solo il bilancio dello Stato, non la spesa pubblica totale dei Conti Pubblici Territoriali su cui è calcolato il residuo: questo grafico non si confronta con la classifica e con la storia del residuo.`)}</b>`;
    stateCard.hint.innerHTML =
      measure === "total"
        ? `${warning} ${escapeHtml(t`Totale in miliardi: le regioni grandi spendono di più perché hanno più abitanti.`)}`
        : italyValue === null
          ? warning
          : `${warning} ${escapeHtml(t`La linea grigia tratteggiata segna il valore Italia.`)}`;
    stateCard.chart.className = "regions-chart tall";
    stateCard.chart.setAttribute("aria-label", t`Spesa dello Stato per regione nel ${year}, ${unit}. I valori sono nella tabella.`);
    // Il valore Italia entra nell'asse solo quando è disegnato: in miliardi è la somma di tutte le
    // regioni (565 contro 82 della più alta) e schiacciava le barre in un settimo del grafico.
    const axisMax = niceMax(Math.max(highestRow.value, measure === "total" ? 0 : (italyValue ?? 0)));
    stateChart?.resize();
    stateChart?.setOption(
      {
        animation: false,
        grid: { ...rankingGrid(compact), top: 32, right: compact ? 56 : 70 },
        tooltip: {
          ...chartTooltip(theme, "item"),
          formatter: (params: RegionsItemParams) =>
            `<b>${escapeHtml(must(ascending[params.dataIndex], `riga ${params.dataIndex} della classifica`).name)}</b> · ${year}<br>${escapeHtml(format(params.value))} ${escapeHtml(unit)}`
        },
        // Massimo esplicito: con l'arrotondamento automatico l'asse arrivava a 25.000 con un
        // massimo di 20.394 e un quinto della zona di disegno restava vuoto.
        xAxis: {
          type: "value",
          min: 0,
          max: axisMax,
          // Le cifre per abitante sono larghe ("15.000"): a 390px tre tacche si toccavano e
          // hideOverlap ne toglieva una a caso, lasciando "0 5.000 15.000". Lì bastano due passi.
          splitNumber: compact ? (measure === "perCapita" ? 2 : 3) : 5,
          // Sulle tacche bastano gli interi ("200", non "200,0"): i decimali restano nella colonna.
          // Il massimo stretto sui dati (130 per 125) di solito non cade su una tacca: la sua
          // etichetta si toglie, altrimenti l'asse leggeva "… 90 120 130" o "0 50 100 130".
          axisLabel: {
            ...axisTicks(theme),
            hideOverlap: true,
            showMaxLabel: false,
            formatter: (value: number) => grouped(value, 0)
          },
          splitLine: gridLines(theme),
          axisLine: { show: false },
          axisTick: { show: false }
        },
        yAxis: [
          {
            type: "category",
            data: ascending.map(row => shortName(row.name, compact)),
            axisTick: { show: false },
            axisLine: { show: false },
            axisLabel: { ...chartName(theme), interval: 0, width: compact ? 100 : 168, overflow: "truncate" }
          },
          // Come nella classifica del residuo: i valori in colonna, così la linea Italia non
          // attraversa più le cifre delle regioni vicine alla media, che sono quelle che contano.
          {
            type: "category",
            position: "right",
            data: ascending.map(row => shortName(row.name, compact)),
            axisTick: { show: false },
            axisLine: { show: false },
            axisLabel: {
              ...chartNumber(theme, true),
              interval: 0,
              formatter: (_value: string, index: number) => format(must(ascending[index], `riga ${index} della classifica`).value)
            }
          }
        ],
        series: [
          {
            type: "bar",
            yAxisIndex: 0,
            barWidth: barThickness(theme, width),
            data: ascending.map(row => row.value),
            itemStyle: { color: theme.primary, borderRadius: barRadius(theme, highestRow.value) },
            showBackground: true,
            backgroundStyle: { color: theme.trackFill },
            // Il tratteggio qui e’ voluto e dichiarato: e’ un riferimento (il valore Italia), non una
            // linea di struttura. Grigio e non rosso: nella classifica del residuo il rosso è il segno
            // del dato ("riceve più di quanto versa") e riusarlo qui fa leggere l'Italia come una
            // soglia negativa. È la stessa linea di riferimento della classifica di /europa.
            markLine:
              italyValue === null || measure === "total" ? undefined : referenceLine(theme, "x", italyValue, `${t`Italia`} ${format(italyValue)}`, "end")
          }
        ]
      },
      true
    );
    stateCard.table.innerHTML = table(
      t`Spesa dello Stato per regione nel ${year}, ${unit}. Sotto ogni nome, quello pubblicato da BDAP.`,
      [t`Regione`, unit],
      rows.map(row => [`${escapeHtml(row.name)} <small>${escapeHtml(row.official)}</small>`, format(row.value)])
    );
    // Il limite resta una frase visibile in testa al piede; il perimetro per esteso sta in «Metodo e limiti».
    stateCard.boundary.textContent = t`Solo il bilancio dello Stato, non la spesa pubblica totale: questi valori non si sommano e non si confrontano con quelli del residuo.`;
    stateCard.method.innerHTML = `<p>${escapeHtml(t`Solo il bilancio dello Stato, quota attribuita alle regioni, al netto degli interessi sul debito: è quello che BDAP pubblica come Spesa Statale Regionalizzata. Perimetro diverso dai Conti Pubblici Territoriali su cui è calcolato il residuo: questi valori non si sommano e non si confrontano con quelli del residuo. Trentino-Alto Adige è pubblicato come una sola voce.`)}</p>`;
    mountYears(stateCard, snapshot.years, year, chosen => {
      state.stateYear = chosen;
    });
    stateCard.source.innerHTML = `${escapeHtml(t`Fonte: BDAP (MEF), Spesa Statale Regionalizzata, tavola “Territorio destinatario finale della spesa consolidata”, anno ${year}.`)} ${dataset?.observedAt ? escapeHtml(t`Dati osservati dalla fonte al ${date(dataset.observedAt)}.`) : ""} ${dataset ? `<a href="${escapeHtml(dataset.url)}" target="_blank" rel="noreferrer">${escapeHtml(t`Tavola BDAP`)} ↗</a>` : ""}`;
  }

  // Il metodo dei Conti Pubblici Territoriali sta in «Metodo e limiti» delle due schede che li usano:
  // chi condivide la storia di una regione porta con sé anche come è fatto il residuo.
  function renderMethod(): void {
    historyCard.method.innerHTML = residualCard.method.innerHTML = `
      <p><b>${escapeHtml(t`Che cosa c’è dentro.`)}</b> ${escapeHtml(t`Entrate e spese di Stato, Regioni, Province, Comuni ed enti di previdenza: i Conti Pubblici Territoriali lo chiamano “settore Pubblica Amministrazione consolidato”. Restano fuori le imprese pubbliche (per esempio Ferrovie o Poste), che i CPT contano in un insieme più largo, il “settore pubblico allargato”, non usato qui.`)}</p>
      <p><b>${escapeHtml(t`Il residuo lo calcoliamo noi.`)}</b> ${escapeHtml(t`I CPT pubblicano le entrate e le spese di ogni regione; la sottrazione è del portale ed è etichettata come tale. Dice dove i soldi pubblici entrano e dove escono in un anno, non chi “mantiene” chi.`)}</p>
      <p><b>${escapeHtml(t`Come i CPT assegnano i soldi ai territori.`)}</b> ${escapeHtml(t`Secondo la guida CPT del 2007, la spesa va alla regione in cui l’amministrazione lavora o investe (il posto di lavoro del personale, le opere), gli interessi sul debito dello Stato alla regione di chi ne detiene i titoli, le entrate alla regione in cui nasce la base su cui si pagano le imposte. La stessa guida avverte che con questi criteri la differenza fra entrate e spese non è un residuo fiscale in senso stretto: servirebbero correzioni, per esempio togliere gli interessi e ripartire per abitanti la spesa per difesa e sicurezza. Qui la differenza è calcolata sui dati come pubblicati, senza quelle correzioni. Dal 2022, per la spesa dei ministeri, i CPT partono dai dati della Ragioneria generale dello Stato.`)} <a href="${escapeHtml(`${CPT_GUIDE_URL}#page=91`)}" target="_blank" rel="noreferrer">${escapeHtml(t`Guida CPT del 2007, paragrafi 5.1 e 5.3`)} ↗</a> · <a href="${escapeHtml(`${CPT_UPDATE_2022_URL}#page=3`)}" target="_blank" rel="noreferrer">${escapeHtml(t`Aggiornamenti metodologici CPT del 2022`)} ↗</a> · <a href="${escapeHtml(accounts.source.methodUrl)}" target="_blank" rel="noreferrer">${escapeHtml(t`Sistema CPT`)} ↗</a></p>
      <p><b>${escapeHtml(t`Valori come pubblicati.`)}</b> ${escapeHtml(t`Milioni di euro dell’anno, senza correzione per l’inflazione; qui li mostriamo in miliardi con un decimale. Trento e Bolzano sono due territori separati, come nella fonte: le voci sono ventuno, cioè diciannove regioni più le due province autonome.`)}</p>
      <p><b>${escapeHtml(t`Niente percentuali sul residuo.`)}</b> ${escapeHtml(t`Cambia segno da regione a regione: un rapporto tra un più e un meno non dice nulla.`)}</p>
      <p>${escapeHtml(t`Dati acquisiti il ${date(accounts.source.retrievedAt)}.`)} ${escapeHtml(t`Licenza ${accounts.source.license.name}: riutilizzo libero citando la fonte.`)} <a href="${escapeHtml(accounts.source.license.termsUrl)}" target="_blank" rel="noreferrer">${escapeHtml(t`Note legali della fonte`)} ↗</a></p>`;
  }

  // I comandi si aggiornano, non si riscrivono: il menu mostra la regione scelta, le pillole
  // dicono con aria-pressed quale scelta è attiva.
  function syncControls(): void {
    host.querySelectorAll('[data-control="region"]').forEach(node => {
      mustBe(node, HTMLSelectElement, "menu della regione").value = state.region;
    });
    const press = (selector: string, active: (button: HTMLButtonElement) => boolean): void => {
      host.querySelectorAll(selector).forEach(node => {
        const button = mustBe(node, HTMLButtonElement, selector);
        const on = active(button);
        button.classList.toggle("active", on);
        button.setAttribute("aria-pressed", String(on));
      });
    };
    press("[data-regions-show]", button => button.dataset["regionsShow"] === state.show);
    press("[data-regions-measure]", button => button.dataset["regionsMeasure"] === state.measure);
  }

  function render(): void {
    widths.residual = residualCard.chart.clientWidth;
    widths.history = historyCard.chart.clientWidth;
    if (stateCard) widths.state = stateCard.chart.clientWidth;
    syncControls();
    renderLead();
    renderResidual();
    renderHistory();
    // La spesa dello Stato si disegna solo a dettaglio aperto: chiuso, il suo grafico non ha misure.
    if (stateDetail?.open) renderStateSpending();
  }

  // Il nome del menu arriva dal data-control scritto da select(): un nome fuori elenco non tocca nulla.
  function applyControl(control: string, value: string): void {
    if (CONTROL_IDS.some(item => item === control)) state.region = value;
  }

  // La fila degli anni del sito sotto la risposta di ogni scheda: una scelta deliberata ridisegna la
  // pagina e va nell'URL (D30). I gestori si riassegnano a ogni disegno: mountYearControls riscrive
  // il markup solo quando cambia l'elenco degli anni.
  function mountYears(target: RegionsCard, list: readonly number[], selected: number, choose: (year: number) => void): void {
    mountYearControls(target.years, {
      years: list,
      selected,
      compare: null,
      onCompare: null,
      onSelect: chosen => {
        choose(chosen);
        render();
        syncUrl();
      }
    });
  }

  // Le scelte del lettore nell'URL, solo quando sono diverse da quelle di partenza: un link alla
  // pagina senza scelte resta /regioni. Condividi aggiunge la scheda (#…) da cui parte.
  function syncUrl(anchor: string | null = null): string {
    const url = new URL(window.location.href);
    const write = (name: string, value: string, fallback: string): void => {
      if (value === fallback) url.searchParams.delete(name);
      else url.searchParams.set(name, value);
    };
    write("anno", String(state.year), String(lastYear));
    write("regione", state.region, "03");
    write("misura", state.measure, "perCapita");
    if (anchor !== null) url.hash = anchor;
    window.history.replaceState(null, "", url);
    return url.href;
  }

  host.addEventListener("change", event => {
    const target = mustBe(event.target, HTMLElement, "controllo della pagina regioni");
    const control = target.dataset["control"];
    if (!control) return;
    applyControl(control, mustBe(target, HTMLSelectElement, `menu ${control}`).value);
    render();
    syncUrl();
  });
  host.addEventListener("click", event => {
    const target = mustBe(event.target, Element, "bersaglio del clic sulla pagina regioni");
    const show = target.closest("[data-regions-show]");
    if (show) {
      state.show = toShowMode(mustBe(show, HTMLElement, "[data-regions-show]").dataset["regionsShow"]);
      render();
      return;
    }
    // Condividi porta nel link le scelte e la scheda da cui parte.
    const share = target.closest("[data-share]");
    if (share instanceof HTMLButtonElement) {
      const article = share.closest("article");
      sharePage(syncUrl(article ? `#${article.id}` : null), share);
      return;
    }
    const measure = target.closest("[data-regions-measure]");
    if (measure) {
      state.measure = toStateMeasure(mustBe(measure, HTMLElement, "[data-regions-measure]").dataset["regionsMeasure"]);
      render();
      syncUrl();
    }
  });
  // Aperto il dettaglio, il grafico della spesa dello Stato nasce e si disegna.
  if (stateDetail && stateCard) {
    stateDetail.addEventListener("toggle", () => {
      if (!stateDetail.open) return;
      stateChart ??= initChart(stateCard);
      widths.state = stateCard.chart.clientWidth;
      syncControls();
      renderStateSpending();
    });
  }

  // Toccare una regione nella classifica apre la sua storia nella scheda che segue, e la porta
  // in vista: sul telefono è una schermata più in basso.
  function openRegion(region: TerritorialRegion | undefined): void {
    if (!region) return;
    state.region = region.code;
    render();
    syncUrl();
    historyCard.article.scrollIntoView({ block: "start", behavior: "smooth" });
  }
  function bindResidualChart(residualChart: EChartsInstance): void {
    // Il nome sull'asse sta fuori dalla griglia, quindi lo raccoglie l'evento di ECharts.
    residualChart.on("click", params => {
      if (params.componentType !== "yAxis") return;
      const compact = compactAt(widths.residual);
      openRegion(accounts.regions.find(item => shortName(item.name, compact) === params.value));
    });
    // Dentro la griglia basta toccare un punto qualsiasi della riga: con barre da pochi pixel il
    // bersaglio esatto non è centrabile col dito. Fuori dalla griglia non succede niente.
    residualChart.getZr().on("click", event => {
      const point: readonly [number, number] = [event.offsetX, event.offsetY];
      if (!residualChart.containPixel({ gridIndex: 0 }, point)) return;
      const coords = residualChart.convertFromPixel({ seriesIndex: 0 }, point);
      if (!coords) return;
      const ascending = [...rankByResidual(accounts, state.year)].reverse();
      const row = ascending[Math.round(coords[1])];
      openRegion(row === undefined ? undefined : byCode.get(row.code));
    });
  }
  function bindHistoryChart(historyChart: EChartsInstance): void {
    // Nella storia di una regione un anno è largo circa 12px a 390px: vale tutta la colonna
    // dell'anno, dentro la griglia.
    historyChart.getZr().on("click", event => {
      const point: readonly [number, number] = [event.offsetX, event.offsetY];
      if (!historyChart.containPixel({ gridIndex: 0 }, point)) return;
      const coords = historyChart.convertFromPixel({ seriesIndex: 0 }, point);
      if (!coords) return;
      const index = Math.round(coords[0]);
      if (index < 0 || index >= years.length || years[index] === state.year) return;
      state.year = must(years[index], `anno all'indice ${index}`);
      render();
      syncUrl();
    });
  }
  // Nomi e margini (--chart-compact) e spessore delle barre (--chart-narrow) dipendono dalla
  // larghezza di ogni grafico: quando una larghezza nuova cade dall'altra parte di una delle due
  // soglie rispetto a quella del disegno si ridisegna. Lo guarda l'osservatore del riquadro, non la
  // finestra, perché la soglia è sul grafico. Al cambio di tema app.ts rimonta la pagina sullo
  // stesso riquadro e l'osservatore di prima resta attaccato: i suoi grafici sono usciti dal DOM, e
  // senza la guardia ridisegnerebbe lo stato di prima (l'anno e la regione scelti allora) dentro
  // la pagina nuova.
  const layoutAt = (width: number): string => `${compactAt(width)}:${barThickness(siteTheme(), width)}`;
  const resize = new ResizeObserver(() => {
    if (!residualCard.chart.isConnected) return;
    residualChart?.resize();
    historyChart?.resize();
    stateChart?.resize();
    const changed =
      layoutAt(residualCard.chart.clientWidth) !== layoutAt(widths.residual) ||
      layoutAt(historyCard.chart.clientWidth) !== layoutAt(widths.history) ||
      (stateCard !== null && stateDetail?.open === true && layoutAt(stateCard.chart.clientWidth) !== layoutAt(widths.state));
    if (changed) render();
  });
  resize.observe(host);

  renderMethod();
  // Un link con la misura della spesa dello Stato, o che punta alla sua scheda, la apre.
  if (stateDetail && (askedMeasure !== undefined || window.location.hash === "#regions-state-card")) stateDetail.open = true;
  render();
  if (residualChart) bindResidualChart(residualChart);
  if (historyChart) bindHistoryChart(historyChart);
  // I grafici arrivano dopo le cifre: pronta la libreria, nascono nei loro riquadri e la pagina si
  // ridisegna una volta (le cifre restano quelle, cambia solo il disegno). Se non arriva, le
  // tabelle si aprono al posto dei grafici. Se nel frattempo la pagina è stata rimontata (cambio di
  // tema) il contenitore è uscito dal DOM: ci pensa il montaggio nuovo.
  if (!residualChart || !historyChart)
    void echartsReady().then(library => {
      if (!host.isConnected) return;
      if (!library) {
        withoutChart(residualCard);
        withoutChart(historyCard);
        if (stateCard) withoutChart(stateCard);
        return;
      }
      residualChart ??= initChart(residualCard);
      historyChart ??= initChart(historyCard);
      if (residualChart) bindResidualChart(residualChart);
      if (historyChart) bindHistoryChart(historyChart);
      if (stateCard && stateDetail?.open === true) stateChart ??= initChart(stateCard);
      render();
    });
  // La scheda nominata dal link (#…) nasce qui, dopo il caricamento: il browser non l'ha trovata.
  const named = window.location.hash.length > 1 ? host.querySelector(`article#${CSS.escape(window.location.hash.slice(1))}`) : null;
  if (named) named.scrollIntoView({ block: "start" });
  return () => {
    resize.disconnect();
    residualChart?.dispose();
    historyChart?.dispose();
    stateChart?.dispose();
  };
}
