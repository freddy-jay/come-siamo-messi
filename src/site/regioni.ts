// Pagina "Regioni": il residuo fiscale di ogni regione (entrate meno spese
// pubbliche, dai Conti Pubblici Territoriali) e, se disponibile, la spesa dello
// Stato per regione pubblicata da BDAP. Montato da app.js su [data-regions].
// Regola della pagina: i valori sono quelli pubblicati; il residuo è l'unica
// grandezza calcolata qui e ogni scheda lo dice.

// Il fondo della scheda (siteTheme().card) serve da alone dietro le etichette scritte sopra
// una linea o una barra, altrimenti il tratto del grafico taglia le cifre.
// I colori arrivano tutti da theme.js, che li legge dal blocco :root di styles.css. Si leggono
// al momento del disegno, non in costanti di modulo: una costante presa all'import resterebbe
// ferma al tema di allora, e il sito ha due temi.
import { assertNever, must, mustBe } from "./errors.ts";
import { siteTheme } from "./theme.ts";
import { echartsLibrary } from "./echarts.ts";
import { escapeHtml } from "./text.ts";
import type { EChartsGrid, EChartsInstance, EChartsLabel, EChartsMarkLine, EChartsMarkPoint, EChartsSeries, EChartsTooltip } from "./echarts.ts";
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
type ControlId = (typeof CONTROL_IDS)[number];

// Il valore arriva sempre da un <option> o da un data-question scritti qui sotto: se non è
// nell'insieme chiuso, il markup e lo stato si sono disallineati e ci si ferma subito.
function toQuestionId(value: string | undefined): QuestionId {
  return must(
    QUESTION_IDS.find(id => id === value),
    `domanda ${String(value)}`
  );
}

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
  question: QuestionId;
  year: number;
  region: string;
  show: ShowMode;
  measure: StateMeasure;
  stateYear: number | null;
}

interface RegionsQuestion {
  readonly id: QuestionId;
  readonly title: string;
  readonly hint: string;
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
  readonly name: string;
  readonly official: string;
  readonly value: number;
}

export function mountRegionsExplorer(root: Element, { accounts, stateSpending = null, inflation = null }: RegionsData, { t, locale }: RegionsI18n): () => void {
  const years = accounts.years;
  const firstYear = must(years[0], "primo anno dei Conti Pubblici Territoriali");
  const lastYear = must(years.at(-1), "ultimo anno dei Conti Pubblici Territoriali");
  const state: RegionsState = {
    question: "residuo",
    year: lastYear,
    region: "03",
    show: "residuo",
    measure: "perCapita",
    stateYear: stateSpending?.years.at(-1) ?? null
  };
  const byCode = new Map(accounts.regions.map(region => [region.code, region]));
  const compact = (): boolean => window.innerWidth < 600;
  // Etichette dell'asse: il nome ufficiale resta nel selettore, nella tabella e
  // nei riquadri; qui basta che stia nella colonna. Le stesse abbreviazioni valgono
  // per tutti e due i grafici a barre, altrimenti la stessa regione ha due nomi.
  const shortName = (name: string): string => {
    const base = name.replace("Provincia Autonoma di ", compact() ? "Prov. aut. " : "Prov. aut. di ");
    return compact() ? base.replace(/Friuli[ -]Venezia Giulia/, "Friuli V. G.").replace("Trentino-Alto Adige", "Trentino-A. A.") : base;
  };

  const number = (value: number, decimals = 1, signed = false): string =>
    new Intl.NumberFormat(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals, signDisplay: signed ? "exceptZero" : "auto" }).format(
      value
    );
  // Intl in italiano non separa le migliaia sotto le cinque cifre ("5000" ma "10.000"):
  // sullo stesso asse i due formati sembrano due unità diverse.
  const grouped = (value: number, decimals = 0): string =>
    new Intl.NumberFormat(locale, { useGrouping: "always", minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(value);
  const billions = (value: number): number => value / 1000;
  const mld = (value: number, signed = false): string => `${number(billions(value), 1, signed)} ${t`mld €`}`;
  const date = (value: string): string => new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(new Date(value));

  const questions: readonly RegionsQuestion[] = [
    { id: "residuo", title: t`Chi versa più di quanto riceve?`, hint: t`Residuo fiscale, tutte le regioni` },
    { id: "tempo", title: t`Com’è cambiato dal ${firstYear}?`, hint: t`Una regione alla volta` },
    // Il pulsante ripete la domanda del titolo della scena: la misura la sceglie il
    // lettore dal menu, quindi non può stare nel testo del pulsante.
    ...(stateSpending ? [{ id: "stato", title: t`Quanto spende lo Stato in ogni regione?`, hint: t`Solo bilancio dello Stato, dati BDAP` } as const] : [])
  ];

  root.innerHTML = `
    <div class="question-deck" role="tablist" aria-label="${escapeHtml(t`Domande sulle regioni`)}" data-deck>
      ${questions.map(question => `<button type="button" class="question-card" role="tab" id="regions-tab-${question.id}" aria-controls="regions-panel" data-question="${question.id}" aria-selected="false"><span><b>${escapeHtml(question.title)}</b><small>${escapeHtml(question.hint)}</small></span></button>`).join("")}
    </div>
    <article class="analysis-playground regions-playground" id="regions-panel" role="tabpanel" aria-live="polite">
      <header class="playground-head">
        <div><p class="analysis-number" data-number></p><h2 data-title></h2><p data-lead></p><div class="playground-answer" data-playground-answer></div></div>
        <div class="playground-controls" data-controls></div>
      </header>
      <div class="playground-stage regions-stage">
        <div class="regions-stage-inner">
          <p class="regions-hint" data-hint></p>
          <div class="regions-chart" data-chart role="img"></div>
        </div>
      </div>
      <div class="playground-readout regions-readout" data-readout></div>
      <details class="regions-table-details" data-table-details><summary>${escapeHtml(t`Tutti i valori in tabella`)}</summary><div class="europe-table-scroll" data-table></div></details>
      <footer class="playground-foot"><p data-boundary></p><p data-source></p></footer>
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
  const chart: EChartsInstance | null = echartsLibrary()?.init(chartNode, null, { renderer: "svg" }) ?? null;
  if (!chart) {
    chartNode.hidden = true;
    mustBe(root.querySelector("[data-table-details]"), HTMLDetailsElement, "[data-table-details]").open = true;
  }

  const select = (label: string, control: ControlId, options: readonly SelectOption[], value: string | number): string =>
    `<label><span>${escapeHtml(label)}</span><select data-control="${control}">${options.map(option => `<option value="${escapeHtml(option.value)}"${String(option.value) === String(value) ? " selected" : ""}>${escapeHtml(option.label)}</option>`).join("")}</select></label>`;
  const yearOptions: readonly SelectOption[] = [...years].reverse().map(year => ({ value: year, label: String(year) }));
  const regionOptions: readonly SelectOption[] = [...accounts.regions]
    .sort((a, b) => a.name.localeCompare(b.name, locale))
    .map(region => ({ value: region.code, label: region.name }));
  // Pastiglia di colore accanto alla parola: il testo non indossa mai il colore del
  // dato, una tinta pensata per una linea da 2,5px non regge il contrasto come testo.
  const key = (color: string, text: string): string => `<span class="regions-key"><i style="background:${color}"></i>${escapeHtml(text)}</span>`;

  const head = (numberText: string, title: string, lead: string, controls: string): void => {
    el("[data-number]").textContent = numberText;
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
  const tone = (value: number): string => (value > 0 ? "pos" : value < 0 ? "neg" : "");
  const table = (caption: string, columns: readonly string[], rows: readonly (readonly string[])[]): string =>
    `<table class="europe-table"><caption>${escapeHtml(caption)}</caption><thead><tr>${columns.map(column => `<th scope="col">${escapeHtml(column)}</th>`).join("")}</tr></thead><tbody>${rows.map(cells => `<tr>${cells.map((cell, index) => (index === 0 ? `<th scope="row">${cell}</th>` : `<td>${escapeHtml(cell)}</td>`)).join("")}</tr>`).join("")}</tbody></table>`;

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
    if (!fromIndex || !toIndex) return t`Miliardi di euro dell’anno, come pubblicati.`;
    const rise = Math.round((toIndex / fromIndex - 1) * 100);
    return t`Miliardi di euro dell’anno, come pubblicati: dal ${from} al ${to} i prezzi sono saliti di circa il ${rise}%, quindi una parte della salita è aumento dei prezzi. Confronto con l’indice ISTAT dei prezzi al consumo, calcolo del portale.`;
  };

  const baseGrid = (tall: boolean): EChartsGrid => ({ left: compact() ? 122 : 176, right: compact() ? 50 : 62, top: tall ? 8 : 30, bottom: 30 });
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

  // L'attacco della pagina è un fatto, non una definizione: appena i dati arrivano
  // sostituiamo il testo di riserva con la risposta per l'anno scelto, come su Europa.
  function renderLead(): void {
    const lead = document.querySelector("[data-regions-lead]");
    if (!lead) return;
    const rows = rankByResidual(accounts, state.year);
    if (!rows.length) return;
    const positive = rows.filter(row => row.residual > 0).length,
      total = rows.length;
    const top = must(rows[0], "prima riga della classifica per residuo"),
      bottom = must(rows.at(-1), "ultima riga della classifica per residuo");
    const count =
      positive === 1
        ? t`Nel ${state.year} un territorio su ${total} ha versato più di quanto ha ricevuto.`
        : t`Nel ${state.year} ${positive} territori su ${total} hanno versato più di quanto hanno ricevuto.`;
    const ends =
      bottom.residual < 0
        ? t`In cima ${top.name}: ${number(billions(top.residual), 1)} miliardi in più. In fondo ${bottom.name}: ${number(Math.abs(billions(bottom.residual)), 1)} miliardi in meno.`
        : t`In cima ${top.name}: ${number(billions(top.residual), 1)} miliardi in più.`;
    lead.textContent = `${count} ${ends} ${t`La differenza fra quanto un territorio versa e quanto riceve si chiama residuo fiscale: è un calcolo del portale sui Conti Pubblici Territoriali della Presidenza del Consiglio.`}`;
    // La stessa risposta anche nel blocco sotto il titolo, dove la cerca chi scorre: la cifra
    // del primo in classifica sta dentro una frase di tre righe e non si stacca.
    // Il finto DOM dei test non costruisce veri HTMLElement: si controllano le proprietà che
    // il codice scrive, con `in`, invece di restringere con instanceof.
    const answer: (Element & { innerHTML: string; hidden?: boolean }) | null = document.querySelector("[data-page-answer]");
    if (!answer) return;
    answer.innerHTML =
      `<p class="page-answer-label">${escapeHtml(t`Residuo fiscale · ${state.year} · Conti Pubblici Territoriali`)}</p>` +
      `<p class="page-answer-value">${escapeHtml(t`${number(billions(top.residual), 1)} mld €`)}</p>` +
      `<p class="page-answer-sentence">${escapeHtml(t`è quanto versa in più di quanto riceve ${top.name}: è il territorio più in attivo. In fondo ${bottom.name}, con ${number(Math.abs(billions(bottom.residual)), 1)} mld € in meno.`)}</p>` +
      `<p class="page-answer-note">${escapeHtml(t`Il residuo fiscale è un calcolo del portale: entrate versate allo Stato meno spesa pubblica ricevuta, sui dati dei Conti Pubblici Territoriali. Non misura quanto una regione "guadagna" o "perde".`)}</p>`;
    answer.hidden = false;
  }

  function renderResidual(): void {
    const year = state.year;
    const rows = rankByResidual(accounts, year);
    const ascending = [...rows].reverse();
    const positive = rows.filter(row => row.residual > 0).length;
    const values = ascending.map(row => Number(billions(row.residual).toFixed(2)));
    head(
      t`Domanda 1 di ${questions.length} · Conti Pubblici Territoriali`,
      t`Residuo fiscale: chi versa più di quanto riceve?`,
      // Come nella domanda 3: in valore assoluto la classifica è in buona parte una
      // classifica per numero di abitanti, e va detto qui, non solo là.
      t`Entrate meno spese pubbliche in ogni territorio nel ${year}, in miliardi di euro. Sono importi totali: i territori con più abitanti stanno in cima e in fondo anche per questo.`,
      select(t`Anno`, "year", yearOptions, year)
    );
    el("[data-hint]").innerHTML =
      `<b>${escapeHtml(t`Tocca una regione`)}</b> ${escapeHtml(t`per vedere com’è cambiata dal ${firstYear}.`)} ${key(siteTheme().primary, t`versa più di quanto riceve`)} ${key(siteTheme().negative, t`riceve più di quanto versa`)}`;
    chartNode.className = "regions-chart tall";
    chartNode.setAttribute("aria-label", t`Residuo fiscale per territorio nel ${year}. I valori sono nella tabella.`);
    chart?.resize();
    chart?.setOption(
      {
        animationDuration: 300,
        grid: baseGrid(true),
        tooltip: {
          ...tooltipStyle,
          trigger: "item",
          formatter: (params: RegionsItemParams) =>
            `<b>${escapeHtml(must(ascending[params.dataIndex], `riga ${params.dataIndex} della classifica`).name)}</b> · ${year}<br>${escapeHtml(t`Residuo`)}: ${escapeHtml(mld(must(ascending[params.dataIndex], `riga ${params.dataIndex} della classifica`).residual, true))}`
        },
        xAxis: {
          type: "value",
          splitNumber: compact() ? 3 : 6,
          axisLabel: {
            color: siteTheme().axisText,
            fontFamily: siteTheme().fontMono,
            fontSize: 12,
            hideOverlap: true,
            formatter: (value: number) => number(value, 0, true)
          },
          splitLine: { lineStyle: { color: siteTheme().grid } },
          axisLine: { show: false },
          axisTick: { show: false }
        },
        yAxis: [
          {
            type: "category",
            data: ascending.map(row => shortName(row.name)),
            triggerEvent: true,
            axisTick: { show: false },
            axisLine: { show: false },
            axisLabel: { color: siteTheme().ink, fontSize: compact() ? 12 : 12.5, fontWeight: 600, width: compact() ? 116 : 168, overflow: "truncate" }
          },
          // Colonna dei valori a destra invece dell'etichetta appesa alla punta: su una
          // barra negativa "destra" è l'estremo dello zero, quindi tutti i numeri negativi
          // finivano incolonnati dal lato positivo, staccati dalla propria barra.
          {
            type: "category",
            position: "right",
            data: ascending.map(row => shortName(row.name)),
            axisTick: { show: false },
            axisLine: { show: false },
            axisLabel: {
              color: siteTheme().ink,
              fontSize: compact() ? 12 : 12,
              fontWeight: 700,
              formatter: (_value: string, index: number) => number(seriesValue(values, index), 1, true)
            }
          }
        ],
        series: [
          {
            type: "bar",
            yAxisIndex: 0,
            barWidth: compact() ? 18 : 22,
            cursor: "pointer",
            // Tredici barre su ventuno sono larghe fra 1 e 3 pixel: la traccia di fondo dà a
            // ogni riga un corpo visibile e il clic sulla riga (non solo sulla barra) apre la regione.
            showBackground: true,
            backgroundStyle: { color: siteTheme().trackFill },
            data: ascending.map(row => ({
              value: Number(billions(row.residual).toFixed(2)),
              itemStyle: {
                color: row.residual >= 0 ? siteTheme().primary : siteTheme().negative,
                borderRadius: row.residual >= 0 ? [0, 4, 4, 0] : [4, 0, 0, 4]
              }
            })),
            // Lo zero e’ una linea di struttura, non un dato incerto: senza type ECharts la disegna
            // tratteggiata, e il tratteggio nel sito significa gia’ altro.
            markLine: {
              silent: true,
              symbol: "none",
              label: { show: false },
              lineStyle: { color: siteTheme().ink, width: 1, type: "solid" },
              data: [{ xAxis: 0 }]
            }
          }
        ]
      },
      true
    );
    const top = must(rows[0], "prima riga della classifica per residuo"),
      bottom = must(rows.at(-1), "ultima riga della classifica per residuo");
    readout([
      // La fonte pubblica ventuno voci: diciannove regioni più Trento e Bolzano. Le
      // regioni italiane sono venti, quindi la tessera dice "territori", non "regioni".
      {
        label: t`Territori che versano più di quanto ricevono`,
        value: t`${positive} su ${rows.length}`,
        note: t`nel ${year}: 19 regioni più Trento e Bolzano`
      },
      { label: t`Residuo più alto`, value: mld(top.residual, true), tone: tone(top.residual), note: top.name },
      { label: t`Residuo più basso`, value: mld(bottom.residual, true), tone: tone(bottom.residual), note: bottom.name }
    ]);
    el("[data-table]").innerHTML = table(
      t`Residuo fiscale per territorio nel ${year}, miliardi di euro`,
      [t`Territorio`, t`Entrate`, t`Spese`, t`Residuo (calcolo del portale)`],
      rows.map(row => [escapeHtml(row.name), mld(row.revenue), mld(row.spending), mld(row.residual, true)])
    );
    el("[data-boundary]").textContent = cptBoundary;
    el("[data-source]").innerHTML = cptSource;
  }

  function renderHistory(): void {
    const region = must(byCode.get(state.region), `territorio ${state.region}`);
    const year = state.year;
    const index = years.indexOf(year);
    const last = years.length - 1;
    const residuals = years.map((_, k) => Number(billions(residual(region, k)).toFixed(2)));
    const revenue = years.map((_, k) => Number(billions(must(region.revenue.total[k], `entrate di ${region.code} all'indice ${k}`)).toFixed(2)));
    const spending = years.map((_, k) => Number(billions(must(region.spending.total[k], `spese di ${region.code} all'indice ${k}`)).toFixed(2)));
    const flows = state.show === "flussi";
    head(
      t`Domanda 2 di ${questions.length} · Conti Pubblici Territoriali`,
      t`${region.name}: com’è cambiato dal ${firstYear}?`,
      `${t`Scegli l’anno dal menu Anno o toccalo sul grafico: i riquadri seguono.`} ${inflationSentence()}`,
      `<button type="button" class="regions-back" data-back>← ${escapeHtml(t`Tutte le regioni`)}</button>` +
        select(t`Regione`, "region", regionOptions, region.code) +
        // Senza questo menu l'anno si cambia solo toccando il grafico, dove a 390px un anno
        // è largo circa 12px: da tastiera era irraggiungibile e col dito si sbagliava.
        select(t`Anno`, "year", yearOptions, year) +
        select(
          t`Mostra`,
          "show",
          [
            { value: "residuo", label: t`Residuo` },
            { value: "flussi", label: t`Entrate e spese` }
          ],
          state.show
        )
    );
    el("[data-hint]").innerHTML = flows
      ? `${escapeHtml(t`Entrate e spese pubbliche nella regione, anno per anno.`)} ${key(siteTheme().primary, t`entrate`)} ${key(siteTheme().accent, t`spese`)}`
      : `${escapeHtml(t`Residuo fiscale anno per anno.`)} ${key(siteTheme().primary, t`versa più di quanto riceve`)} ${key(siteTheme().negative, t`riceve più di quanto versa`)}. ${escapeHtml(t`Il ${year} è evidenziato.`)}`;
    chartNode.className = "regions-chart";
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
                  label: activeLabel(
                    residuals,
                    compact() ? number(seriesValue(residuals, index), 1, true) : `${number(seriesValue(residuals, index), 1, true)} ${t`mld`}`
                  )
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
    chart?.resize();
    chart?.setOption(
      {
        animationDuration: 300,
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
        series
      },
      true
    );
    const value = residual(region, index);
    // La prima tessera diventa la risposta in cima al pannello: qui la risposta è il
    // residuo, non le entrate che ne sono un addendo. Entrate e spese restano sotto al
    // grafico, dove spiegano da dove esce il residuo.
    readout([
      {
        label: t`Residuo fiscale (calcolo del portale)`,
        value: mld(value, true),
        tone: tone(value),
        note: value >= 0 ? t`versa più di quanto riceve` : t`riceve più di quanto versa`
      },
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
    ]);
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
    el("[data-boundary]").textContent = cptBoundary;
    el("[data-source]").innerHTML = cptSource;
  }

  function renderStateSpending(): void {
    const snapshot = must(stateSpending, "snapshot della spesa statale regionalizzata");
    const year = must(state.stateYear, "anno della spesa statale regionalizzata");
    const measure = state.measure;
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
    head(
      t`Domanda 3 di ${questions.length} · BDAP, Spesa Statale Regionalizzata`,
      t`Quanto spende lo Stato in ogni regione?`,
      t`Spesa del bilancio dello Stato attribuita a ogni regione nel ${year}, come pubblicata da BDAP. Non è la spesa pubblica totale: mancano Regioni, Comuni e previdenza.`,
      select(
        t`Misura`,
        "measure",
        [
          { value: "perCapita", label: t`Per abitante` },
          { value: "total", label: t`Totale, miliardi` },
          { value: "gdpShare", label: t`In % del PIL regionale` }
        ],
        measure
      ) +
        select(
          t`Anno`,
          "stateYear",
          [...snapshot.years].reverse().map(item => ({ value: item, label: String(item) })),
          year
        )
    );
    // L'avvertenza sul perimetro stava nel piè di scheda, il testo più piccolo della
    // pagina, mentre i due grafici a barre si somigliano abbastanza da invitare al
    // confronto: qui sta dove guarda l'occhio, sopra il grafico.
    const warning = `<b class="regions-alert">${escapeHtml(t`Attenzione: qui c’è solo il bilancio dello Stato, non la spesa pubblica totale delle prime due domande: i due grafici non si confrontano.`)}</b>`;
    el("[data-hint]").innerHTML =
      measure === "total"
        ? `${warning} ${escapeHtml(t`Totale in miliardi: le regioni grandi spendono di più perché hanno più abitanti.`)}`
        : italyValue === null
          ? warning
          : `${warning} ${escapeHtml(t`La linea grigia tratteggiata segna il valore Italia.`)}`;
    chartNode.className = "regions-chart tall";
    chartNode.setAttribute("aria-label", t`Spesa dello Stato per regione nel ${year}, ${unit}. I valori sono nella tabella.`);
    const highest = must(rows[0], "regione con il valore più alto"),
      lowest = must(rows.at(-1), "regione con il valore più basso");
    const axisMax = niceMax(Math.max(highest.value, italyValue ?? 0));
    chart?.resize();
    chart?.setOption(
      {
        animationDuration: 300,
        grid: { ...baseGrid(true), top: 32, right: compact() ? 56 : 70 },
        tooltip: {
          ...tooltipStyle,
          trigger: "item",
          formatter: (params: RegionsItemParams) =>
            `<b>${escapeHtml(must(ascending[params.dataIndex], `riga ${params.dataIndex} della classifica`).name)}</b> · ${year}<br>${escapeHtml(format(params.value))} ${escapeHtml(unit)}`
        },
        // Massimo esplicito: con l'arrotondamento automatico l'asse arrivava a 25.000 con un
        // massimo di 20.394 e un quinto della zona di disegno restava vuoto.
        xAxis: {
          type: "value",
          min: 0,
          max: axisMax,
          splitNumber: compact() ? 3 : 5,
          axisLabel: {
            color: siteTheme().axisText,
            fontSize: 12,
            hideOverlap: true,
            formatter: (value: number) => (measure === "perCapita" ? grouped(value, 0) : format(value))
          },
          splitLine: { lineStyle: { color: siteTheme().grid } },
          axisLine: { show: false },
          axisTick: { show: false }
        },
        yAxis: [
          {
            type: "category",
            data: ascending.map(row => shortName(row.name)),
            axisTick: { show: false },
            axisLine: { show: false },
            axisLabel: { color: siteTheme().ink, fontSize: compact() ? 12 : 12.5, fontWeight: 600, width: compact() ? 116 : 168, overflow: "truncate" }
          },
          // Come nella domanda 1: i valori in colonna, così la linea Italia non attraversa
          // più le cifre delle regioni vicine alla media, che sono quelle che contano.
          {
            type: "category",
            position: "right",
            data: ascending.map(row => shortName(row.name)),
            axisTick: { show: false },
            axisLine: { show: false },
            axisLabel: {
              color: siteTheme().ink,
              fontSize: compact() ? 12 : 12,
              fontWeight: 700,
              formatter: (_value: string, index: number) => format(must(ascending[index], `riga ${index} della classifica`).value)
            }
          }
        ],
        series: [
          {
            type: "bar",
            yAxisIndex: 0,
            barWidth: compact() ? 18 : 22,
            data: ascending.map(row => Number(row.value.toFixed(2))),
            itemStyle: { color: siteTheme().primary, borderRadius: [0, 4, 4, 0] },
            showBackground: true,
            backgroundStyle: { color: siteTheme().trackFill },
            // Il tratteggio qui e’ voluto e dichiarato: e’ un riferimento (il valore Italia), non una
            // linea di struttura. Grigio e non rosso: nella domanda 1 il rosso è il segno del dato
            // ("riceve più di quanto versa") e riusarlo qui fa leggere l'Italia come una soglia negativa.
            markLine:
              italyValue === null || measure === "total"
                ? undefined
                : {
                    silent: true,
                    symbol: "none",
                    lineStyle: { color: siteTheme().axisText, width: 1.5, type: "dashed" },
                    label: {
                      position: "end",
                      color: siteTheme().ink,
                      fontWeight: 700,
                      fontSize: 12,
                      textBorderColor: siteTheme().card,
                      textBorderWidth: 3,
                      formatter: `${t`Italia`} ${format(italyValue)}`
                    },
                    data: [{ xAxis: Number(italyValue.toFixed(2)) }]
                  }
          }
        ]
      },
      true
    );
    readout([
      { label: t`Italia`, value: italyValue === null ? t`Non disponibile` : `${format(italyValue)} ${unit}`, note: t`${year}, bilancio dello Stato` },
      { label: t`Valore più alto`, value: `${format(highest.value)} ${unit}`, note: highest.name },
      { label: t`Valore più basso`, value: `${format(lowest.value)} ${unit}`, note: lowest.name }
    ]);
    el("[data-table]").innerHTML = table(
      t`Spesa dello Stato per regione nel ${year}, ${unit}`,
      [t`Regione (nome come pubblicato da BDAP)`, t`Valore`],
      rows.map(row => [`${escapeHtml(row.name)} <small>${escapeHtml(row.official)}</small>`, `${format(row.value)} ${unit}`])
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
      <p><b>${escapeHtml(t`Valori come pubblicati.`)}</b> ${escapeHtml(t`Milioni di euro dell’anno, senza correzione per l’inflazione; qui li mostriamo in miliardi con un decimale. Trento e Bolzano sono due territori separati, come nella fonte: le voci sono ventuno, cioè diciannove regioni più le due province autonome.`)}</p>
      <p><b>${escapeHtml(t`Niente percentuali sul residuo.`)}</b> ${escapeHtml(t`Cambia segno da regione a regione: un rapporto tra un più e un meno non dice nulla.`)}</p>
      <p>${escapeHtml(t`Dati acquisiti il ${date(accounts.source.retrievedAt)}.`)} ${escapeHtml(t`Licenza ${accounts.source.license.name}: riutilizzo libero citando la fonte.`)} <a href="${escapeHtml(accounts.source.license.termsUrl)}" target="_blank" rel="noreferrer">${escapeHtml(t`Note legali della fonte`)} ↗</a></p>`;
  }

  function render(): void {
    root.querySelectorAll("[data-question]").forEach(node => {
      const button = mustBe(node, HTMLElement, "[data-question]");
      button.setAttribute("aria-selected", String(button.dataset["question"] === state.question));
    });
    el("#regions-panel").setAttribute("aria-labelledby", `regions-tab-${state.question}`);
    renderLead();
    if (state.question === "tempo") renderHistory();
    else if (state.question === "stato" && stateSpending) renderStateSpending();
    else renderResidual();
  }

  // Il nome del menu arriva dal data-control scritto da select(): ogni voce dell'insieme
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

  el("[data-deck]").addEventListener("click", event => {
    const button = mustBe(event.target, Element, "bersaglio del clic sul mazzo delle domande").closest("[data-question]");
    if (!button) return;
    state.question = toQuestionId(mustBe(button, HTMLElement, "[data-question]").dataset["question"]);
    render();
  });
  el("[data-controls]").addEventListener("change", event => {
    const target = mustBe(event.target, HTMLElement, "controllo della scheda regioni");
    const control = target.dataset["control"];
    if (!control) return;
    applyControl(control, mustBe(target, HTMLSelectElement, `menu ${control}`).value);
    render();
    optionalEl(`[data-control="${control}"]`)?.focus();
  });
  el("[data-controls]").addEventListener("click", event => {
    if (!mustBe(event.target, Element, "bersaglio del clic sui controlli").closest("[data-back]")) return;
    state.question = "residuo";
    render();
    el('[data-question="residuo"]').focus();
  });

  function openRegion(region: TerritorialRegion | undefined): void {
    if (!region || state.question !== "residuo") return;
    state.region = region.code;
    state.question = "tempo";
    render();
    el(".regions-playground").scrollIntoView({ block: "start", behavior: "smooth" });
  }
  if (chart) {
    // Il nome sull'asse sta fuori dalla griglia, quindi lo raccoglie l'evento di ECharts.
    chart.on("click", params => {
      if (params.componentType !== "yAxis") return;
      openRegion(accounts.regions.find(item => shortName(item.name) === params.value));
    });
    // Dentro la griglia basta toccare un punto qualsiasi della riga (domanda 1) o della
    // colonna dell'anno (domanda 2): con barre da 1-3px e anni larghi 12px il bersaglio
    // esatto non è centrabile col dito. Fuori dalla griglia non succede niente, altrimenti
    // toccare la legenda della vista flussi cambierebbe l'anno.
    chart.getZr().on("click", event => {
      const point: readonly [number, number] = [event.offsetX, event.offsetY];
      if (!chart.containPixel({ gridIndex: 0 }, point)) return;
      const coords = chart.convertFromPixel({ seriesIndex: 0 }, point);
      if (!coords) return;
      if (state.question === "residuo") {
        const ascending = [...rankByResidual(accounts, state.year)].reverse();
        const row = ascending[Math.round(coords[1])];
        openRegion(row === undefined ? undefined : byCode.get(row.code));
        return;
      }
      if (state.question !== "tempo") return;
      const index = Math.round(coords[0]);
      if (index < 0 || index >= years.length || years[index] === state.year) return;
      state.year = must(years[index], `anno all'indice ${index}`);
      render();
    });
  }
  const resize = new ResizeObserver(() => {
    chart?.resize();
  });
  resize.observe(root);
  let lastCompact = compact();
  window.addEventListener("resize", () => {
    if (compact() !== lastCompact) {
      lastCompact = compact();
      render();
    }
  });

  renderMethod();
  render();
  return () => {
    resize.disconnect();
    chart?.dispose();
  };
}
