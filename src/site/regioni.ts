// Pagina "Regioni": il residuo fiscale di ogni territorio per abitante (entrate meno spese pubbliche,
// senza gli interessi sul debito, dai Conti Pubblici Territoriali; abitanti da Eurostat). Montato da
// app.js su [data-regions]. Regola della pagina: entrate, spese, interessi e abitanti sono quelli
// pubblicati; il residuo e la divisione per abitanti sono calcoli del portale, e ogni scheda lo dice.
//
// Tre schede, una domanda ciascuna, che condividono l'anno e la regione: la classifica per abitante
// (la risposta, con la fila degli anni), com'è cambiata la regione scelta dal primo anno con gli
// abitanti (la linea del sito, con «Confronta due anni» e il trascinamento), perché (entrate e spese
// della regione scelta, due barre con nome). Toccare una riga della classifica sceglie la regione.

// I colori arrivano tutti da theme.js, che li legge dal blocco :root di styles.css. Si leggono al
// momento del disegno, non in costanti di modulo: una costante presa all'import resterebbe ferma al
// tema di allora, e il sito ha due temi.
import { must, mustBe } from "./errors.ts";
import { siteTheme } from "./theme.ts";
import { barRadius, barThickness, chartName, chartNumber, chartTooltip, zeroLine, type ValueAxisFormat } from "./chart-theme.ts";
import { echartsLibrary, echartsReady } from "./echarts.ts";
import { mountYearControls } from "./app/chart-controls.ts";
import { renderEchartsTimeLine } from "./app/charts.ts";
import { sharePage } from "./app/nav.ts";
import { escapeHtml, numberFormat } from "./text.ts";
import {
  euroLabel,
  eurosFigure,
  italyPerHead,
  perHeadChartLabels,
  perHeadRow,
  perHeadTableRows,
  perHeadYears,
  rankPerHead,
  regionsLead,
  residualAnswer,
  residualCaption,
  residualLabel,
  roundedEuros
} from "./regioni-model.ts";
import type { AppContext } from "./context.ts";
import type { EChartsGrid, EChartsInstance } from "./echarts.ts";
import type { InflationSnapshot, TerritorialAccountsSnapshot, TerritorialRegion, Translate } from "./types.ts";

// La guida metodologica dei Conti Pubblici Territoriali (aprile 2007), sul sito della Presidenza del
// Consiglio: il paragrafo 5.1 (dalla pagina 91) dice come la spesa viene attribuita alle regioni, il
// 5.3 (pagina 98) perché la differenza fra entrate e spese non è un residuo fiscale in senso stretto.
const CPT_GUIDE_URL = "https://politichecoesione.governo.it/media/lvijyngd/guida-ai-conti-pubblici-territoriali-cpt.pdf";
// Gli aggiornamenti metodologici del 2022, pubblicati accanto alla guida: dalla pagina 3 la spesa dei
// ministeri parte dai dati della Ragioneria generale dello Stato, con criteri rivisti per la parte
// che la Ragioneria non attribuisce a una regione. Non dicono quanto cambia per il Lazio.
const CPT_UPDATE_2022_URL = "https://politichecoesione.governo.it/media/rprhmduv/sistan_aggiornamenti-metodologici-rispetto-alla-guida-cpt_anno-2022.pdf";

// Il tooltip a "item" riceve un elemento solo (la barra toccata).
interface RegionsItemParams {
  readonly dataIndex: number;
}

// Gli snapshot della pagina: i Conti Pubblici Territoriali sono obbligatori, l'indice ISTAT arriva solo
// se la richiesta è andata a buon fine e vale null quando manca.
export interface RegionsData {
  readonly accounts: TerritorialAccountsSnapshot;
  readonly inflation?: InflationSnapshot | null;
}

// La lingua della pagina e il contesto del sito, che porta la linea storica condivisa (il confronto fra
// due anni sta nel WeakMap di AppContext).
export interface RegionsI18n {
  readonly t: Translate;
  readonly locale: string;
  readonly ctx: AppContext;
}

// Le scelte della pagina: l'anno e la regione valgono per tutte e tre le schede.
interface RegionsState {
  year: number;
  region: string;
}

// I nodi di una scheda leggera (D38): la risposta, la fila degli anni (solo nella prima), il grafico, la
// didascalia, e dentro l'unico «Dettagli, metodo e fonte» note, tabella, metodo e fonte.
interface RegionsCard {
  readonly article: HTMLElement;
  readonly answer: HTMLElement;
  readonly years: HTMLElement | null;
  readonly chart: HTMLElement;
  readonly caption: HTMLElement;
  readonly details: HTMLDetailsElement;
  readonly notes: HTMLElement;
  readonly table: HTMLElement;
  readonly method: HTMLElement;
  readonly source: HTMLElement;
}

export function mountRegionsExplorer(root: Element, { accounts, inflation = null }: RegionsData, { t, locale, ctx }: RegionsI18n): () => void {
  const years = perHeadYears(accounts);
  const firstYear = must(years[0], "primo anno con gli abitanti di tutti i territori");
  const lastYear = must(years.at(-1), "ultimo anno con gli abitanti di tutti i territori");
  const byCode = new Map(accounts.regions.map(region => [region.code, region]));
  const topCode = must(rankPerHead(accounts, lastYear)[0], "prima riga della classifica per abitante").code;
  const state: RegionsState = { year: lastYear, region: topCode };
  // Un link condiviso porta le scelte del lettore (D30): l'anno e la regione. Un valore fuori elenco si ignora.
  const asked = new URLSearchParams(window.location.search);
  const askedYear = Number(asked.get("anno"));
  if (years.includes(askedYear)) state.year = askedYear;
  const askedRegion = asked.get("regione");
  if (askedRegion !== null && byCode.has(askedRegion)) state.region = askedRegion;

  // Il confronto fra due anni della linea dice anche quanto vale in euro di oggi: l'indice ISTAT entra nel
  // contesto del sito, con l'ultimo anno dell'indice come base. Senza indice il confronto resta in euro
  // come pubblicati.
  if (inflation) {
    ctx.state.inflation = inflation;
    ctx.state.inflationIndex = inflation.index;
    const indexYears = Object.keys(inflation.index).map(Number).filter(Number.isFinite);
    ctx.state.inflationBaseYear = indexYears.length ? Math.max(...indexYears) : null;
  }

  // Nomi abbreviati, margini stretti e meno tacche seguono la larghezza del GRAFICO, non della finestra
  // (--chart-compact). La larghezza è quella letta all'inizio dell'ultimo disegno.
  let rankingWidth = 0;
  const compactAt = (width: number): boolean => width > 0 && width < siteTheme().chart.compact;
  const shortName = (name: string, compact: boolean): string => {
    const base = name.replace("Provincia Autonoma di ", compact ? "Prov. aut. " : "Prov. aut. di ");
    return compact ? base.replace(/Friuli[ -]Venezia Giulia/, "Friuli V. G.").replace("Trentino-Alto Adige", "Trentino-A. A.") : base;
  };
  const grouped = (value: number): string => numberFormat(locale, { maximumFractionDigits: 0, useGrouping: "always" }).format(value);
  const date = (value: string): string => new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(new Date(value));
  const region = (): TerritorialRegion => must(byCode.get(state.region), `territorio ${state.region}`);

  // ---------------------------------------------------------------------------
  // Il markup, scritto una volta sola: a ogni scelta cambiano i valori, non i comandi, così il fuoco
  // resta sul menu o sulla riga appena usati.
  // ---------------------------------------------------------------------------
  const regionOptions = [...accounts.regions]
    .sort((a, b) => a.name.localeCompare(b.name, locale))
    .map(item => `<option value="${escapeHtml(item.code)}">${escapeHtml(item.name)}</option>`)
    .join("");
  // stateKey è la chiave del confronto fra due anni nell'indirizzo (?da.<chiave>=, ?a.<chiave>=), letta
  // da renderEchartsTimeLine sul palco del grafico.
  const card = (
    id: string,
    title: string,
    { years: withYears = false, controls = "", stage, stateKey = "" }: { years?: boolean; controls?: string; stage: string; stateKey?: string }
  ): string =>
    `<article class="analysis-playground playground-split playground-light" id="${id}" aria-labelledby="${id}-title">
      <header class="playground-head"><div><h2 id="${id}-title">${escapeHtml(title)}</h2><div class="playground-answer" data-answer></div></div>${controls ? `<div class="playground-controls regions-controls">${controls}</div>` : ""}</header>
      <div class="playground-stage regions-stage"${stateKey ? ` data-chart-state-key="${stateKey}"` : ""}>${withYears ? `<div class="timeline-controls" data-years></div>` : ""}${stage}</div>
      <p class="card-caption" data-caption></p>
      <details class="card-details" data-details><summary>${escapeHtml(t`Dettagli, metodo e fonte`)}</summary><div class="card-details-body">
        <div class="regions-notes" data-notes></div>
        <div class="europe-table-scroll" data-table tabindex="0" role="region" aria-label="${escapeHtml(t`Tabella dei valori, scorre se non entra`)}"></div>
        <footer class="playground-foot"><div class="card-method-text regions-method" data-method></div><p data-source></p><button type="button" class="playground-share" data-share>${escapeHtml(t`Condividi`)}</button></footer>
      </div></details>
    </article>`;

  // Tutto sta dentro un contenitore nuovo a ogni montaggio: al cambio di tema app.ts rimonta la pagina
  // sullo stesso [data-regions], e gli ascoltatori del montaggio di prima escono dal DOM con lui.
  const host = document.createElement("div");
  root.replaceChildren(host);
  host.innerHTML = `
    ${card("regions-residual", t`Quanto versa o riceve ogni regione, a testa?`, { years: true, stage: `<div class="regions-chart tall" data-chart role="img"></div>` })}
    ${card("regions-history", t`Com’è cambiata la tua regione dal ${firstYear}?`, {
      controls: `<label class="field-box"><span>${escapeHtml(t`Regione`)}</span><select data-control="region">${regionOptions}</select></label>`,
      stage: `<div class="analysis-echart" id="regions-history-chart" data-chart role="img"></div>`,
      stateKey: "regione"
    })}
    ${card("regions-why", t`Perché? Quanto entra e quanto si spende`, { stage: `<div class="regions-bars" data-chart></div>` })}`;

  // I nodi scritti qui sopra ci sono sempre: se uno manca, il markup e il codice si sono separati.
  const el = (parent: ParentNode, selector: string): HTMLElement => mustBe(parent.querySelector(selector), HTMLElement, selector);
  const cardNodes = (id: string): RegionsCard => {
    const article = el(host, `#${id}`);
    const yearsNode = article.querySelector("[data-years]");
    return {
      article,
      answer: el(article, "[data-answer]"),
      years: yearsNode instanceof HTMLElement ? yearsNode : null,
      chart: el(article, "[data-chart]"),
      caption: el(article, "[data-caption]"),
      details: mustBe(article.querySelector("[data-details]"), HTMLDetailsElement, "[data-details]"),
      notes: el(article, "[data-notes]"),
      table: el(article, "[data-table]"),
      method: el(article, "[data-method]"),
      source: el(article, "[data-source]")
    };
  };
  const rankingCard = cardNodes("regions-residual");
  const historyCard = cardNodes("regions-history");
  const whyCard = cardNodes("regions-why");

  // La pagina non aspetta la libreria dei grafici: risposte, cifre e tabelle si scrivono appena arrivano
  // i dati, e la classifica nasce quando ECharts è pronto. La linea la disegna renderEchartsTimeLine,
  // che aspetta la libreria da sé.
  const initChart = (target: HTMLElement): EChartsInstance | null => echartsLibrary()?.init(target, null, { renderer: "svg" }) ?? null;
  let rankingChart = initChart(rankingCard.chart);

  const answer = (target: RegionsCard, label: string, value: string, note = "", wordy = false): void => {
    target.answer.innerHTML = `<div><span>${escapeHtml(label)}</span><b${wordy ? ' class="wordy"' : ""}>${escapeHtml(value)}</b>${note ? `<small>${escapeHtml(note)}</small>` : ""}</div>`;
  };
  const table = (caption: string, columns: readonly string[], rows: readonly (readonly string[])[]): string =>
    `<table class="europe-table"><caption>${escapeHtml(caption)}</caption><thead><tr>${columns.map(column => `<th scope="col">${escapeHtml(column)}</th>`).join("")}</tr></thead><tbody>${rows.map(cells => `<tr>${cells.map((cell, index) => (index === 0 ? `<th scope="row">${escapeHtml(cell)}</th>` : `<td>${escapeHtml(cell)}</td>`)).join("")}</tr>`).join("")}</tbody></table>`;
  const link = (url: string, label: string): string => `<a href="${escapeHtml(url)}" target="_blank" rel="noreferrer">${escapeHtml(label)}\u00a0↗</a>`;

  // La fonte di tutte e tre le schede: le tre tavole CPT, gli abitanti Eurostat, e i due calcoli del portale.
  const tables = new Intl.ListFormat(locale, { type: "conjunction" }).format(accounts.source.datasets.map(dataset => dataset.code));
  const source = `${escapeHtml(t`Fonte: Conti Pubblici Territoriali (CPT), Presidenza del Consiglio dei Ministri, Dipartimento per le politiche di coesione, tavole ${tables}, settore PA consolidato, milioni di euro dell’anno, dal ${accounts.years[0] ?? firstYear} al ${lastYear}; abitanti al 1° gennaio: Eurostat, tavola ${accounts.source.population.code}. Dati acquisiti il ${date(accounts.source.retrievedAt)}.`)} <b>${escapeHtml(t`Residuo = entrate meno spese senza interessi, e diviso per gli abitanti: calcoli del portale.`)}</b> ${link(accounts.source.catalogUrl, t`Catalogo open CPT`)} · ${link(accounts.source.population.url, t`Abitanti Eurostat`)}`;

  // Quanto pesano gli interessi nell'ultimo anno, e dove i CPT li contano di più: le cifre del metodo
  // escono dallo snapshot, non dalla copia.
  const lastIndex = accounts.years.indexOf(lastYear);
  const interestTotal = accounts.regions.reduce((sum, item) => sum + must(item.interest[lastIndex], `interessi di ${item.code}`), 0);
  const [firstHolder, secondHolder] = [...accounts.regions].sort((a, b) => must(b.interest[lastIndex], b.code) - must(a.interest[lastIndex], a.code));
  const billions = (millions: number): string => numberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(millions / 1000);
  const holders =
    firstHolder && secondHolder
      ? t`nel ${lastYear} sono stati ${billions(interestTotal)}\u00a0miliardi, di cui ${firstHolder.name} ${billions(must(firstHolder.interest[lastIndex], firstHolder.code))} e ${secondHolder.name} ${billions(must(secondHolder.interest[lastIndex], secondHolder.code))}.`
      : t`nel ${lastYear} sono stati ${billions(interestTotal)}\u00a0miliardi.`;

  // Il metodo, uguale nelle tre schede: chi condivide una scheda porta con sé come è fatto il residuo.
  const method = `
    <p><b>${escapeHtml(t`Che cosa c’è dentro.`)}</b> ${escapeHtml(t`Entrate e spese di Stato, Regioni, Province, Comuni ed enti di previdenza: i Conti Pubblici Territoriali lo chiamano “settore Pubblica Amministrazione consolidato”. Restano fuori le imprese pubbliche (per esempio Ferrovie o Poste). Le entrate non comprendono i prestiti e le spese non comprendono la loro restituzione: dentro ci sono solo piccole voci finanziarie, come i crediti concessi e riscossi.`)}</p>
    <p><b>${escapeHtml(t`Perché togliamo gli interessi.`)}</b> ${escapeHtml(t`I CPT contano gli interessi sul debito pubblico come spesa della regione in cui ha sede chi possiede i titoli di Stato, e banche e fondi stanno soprattutto a Milano e a Roma:`)} ${escapeHtml(holders)} ${escapeHtml(t`Sono pagamenti agli investitori, non scuole, ospedali o pensioni pagati in quella regione. La guida CPT del 2007 dice che senza questa correzione la differenza non è un residuo fiscale in senso stretto. La differenza con gli interessi resta nella tabella della prima scheda.`)} ${link(`${CPT_GUIDE_URL}#page=98`, t`Guida CPT del 2007, paragrafo 5.3`)}</p>
    <p><b>${escapeHtml(t`Il residuo lo calcoliamo noi.`)}</b> ${escapeHtml(t`I CPT pubblicano le entrate, le spese e gli interessi di ogni territorio; la sottrazione è del portale. Dice dove i soldi pubblici entrano e dove escono in un anno, non chi “mantiene” chi.`)}</p>
    <p><b>${escapeHtml(t`Per abitante.`)}</b> ${escapeHtml(t`Ogni importo è diviso per gli abitanti del territorio al 1° gennaio dello stesso anno, come li pubblica Eurostat, e scritto arrotondato alle decine di euro. Eurostat pubblica tutti i 21 territori con i confini di oggi dal ${firstYear}: nel 2000 mancano Emilia-Romagna e Marche, per questo le schede per abitante partono dal ${firstYear}.`)}</p>
    <p><b>${escapeHtml(t`Come i CPT assegnano i soldi ai territori.`)}</b> ${escapeHtml(t`Secondo la guida CPT del 2007, la spesa va alla regione in cui l’amministrazione lavora o investe (il posto di lavoro del personale, le opere), le entrate alla regione in cui nasce la base su cui si pagano le imposte. La stessa guida suggerisce anche di ripartire per abitanti la spesa per difesa e sicurezza: qui non lo facciamo. Dal 2022, per la spesa dei ministeri, i CPT partono dai dati della Ragioneria generale dello Stato.`)} ${link(`${CPT_GUIDE_URL}#page=91`, t`Guida CPT del 2007, paragrafi 5.1 e 5.3`)} · ${link(`${CPT_UPDATE_2022_URL}#page=3`, t`Aggiornamenti metodologici CPT del 2022`)} · ${link(accounts.source.methodUrl, t`Sistema CPT`)}</p>
    <p><b>${escapeHtml(t`Valori come pubblicati.`)}</b> ${escapeHtml(t`Euro dell’anno, senza correzione per l’inflazione. Trento e Bolzano sono due territori separati, come nella fonte: le voci sono ventuno, cioè diciannove regioni più le due province autonome.`)}</p>
    <p>${escapeHtml(t`Licenza ${accounts.source.license.name}: riutilizzo libero citando la fonte.`)} ${link(accounts.source.license.termsUrl, t`Note legali della fonte`)}</p>`;
  for (const target of [rankingCard, historyCard, whyCard]) {
    target.method.innerHTML = method;
    target.source.innerHTML = source;
  }

  // L'attacco della pagina: la risposta per l'anno scelto, scritta dalla stessa funzione che la mette
  // nell'HTML (regionsLead, con scripts/build-leads.ts): si riscrive solo se cambia (D33).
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

  // La griglia della classifica: a sinistra i nomi (104px bastano a "Prov. aut. Bolzano"), a destra la
  // colonna dei valori.
  const rankingGrid = (compact: boolean): EChartsGrid => ({ left: compact ? 108 : 176, right: compact ? 56 : 68, top: 8, bottom: 8 });

  function renderRanking(): void {
    const year = state.year;
    const rows = rankPerHead(accounts, year);
    const ascending = [...rows].reverse();
    const labels = perHeadChartLabels(accounts, year, locale);
    const compact = compactAt(rankingWidth);
    const theme = siteTheme();
    // La risposta è la regione scelta (all'inizio la prima della classifica): la sua riga è l'unica nel
    // colore della risposta, le altre sono il contesto in grigio.
    const figure = must(residualAnswer(t, locale, accounts, year, state.region), "risposta della classifica per abitante");
    answer(rankingCard, figure.label, figure.value);
    const caption = residualCaption(t, year);
    if (rankingCard.caption.textContent !== caption) rankingCard.caption.textContent = caption;
    rankingCard.notes.innerHTML = `<p class="chart-note"><b>${escapeHtml(t`Scegli una regione`)}</b> ${escapeHtml(t`per vederla nelle due schede qui sotto: com’è cambiata dal ${firstYear} e quanto entra e quanto si spende.`)}</p>
      <p class="chart-note">${escapeHtml(t`Un’avvertenza sul Lazio: secondo la guida CPT del 2007, la spesa per il personale, gli acquisti e gli investimenti va alla regione in cui si trovano uffici e opere, quindi la spesa delle sedi centrali dei ministeri, a Roma, conta come spesa del Lazio.`)} <a href="${escapeHtml(`${CPT_GUIDE_URL}#page=91`)}" target="_blank" rel="noreferrer">${escapeHtml(t`Guida CPT del 2007, paragrafo 5.1`)}\u00a0↗</a> ${escapeHtml(t`Dal 2022, per la spesa dei ministeri, i CPT partono dai dati della Ragioneria generale dello Stato (la Spesa Statale Regionalizzata) e hanno rivisto i criteri per la parte che la Ragioneria non attribuisce a una regione.`)} <a href="${escapeHtml(`${CPT_UPDATE_2022_URL}#page=3`)}" target="_blank" rel="noreferrer">${escapeHtml(t`Aggiornamenti metodologici CPT del 2022`)}\u00a0↗</a></p>`;
    rankingCard.chart.setAttribute(
      "aria-label",
      t`Residuo fiscale per abitante, senza interessi, per territorio nel ${year}. I valori sono nella tabella dei dettagli.`
    );
    rankingChart?.resize();
    // Ventuno righe su un asse lineare solo, lo stesso per tutte; il nome a sinistra e il valore con il
    // segno a destra (interval: 0 chiede a ECharts di non saltarne nessuno), sopra la traccia di fondo
    // che dà a ogni riga un corpo e un bersaglio.
    rankingChart?.setOption(
      {
        animation: false,
        grid: rankingGrid(compact),
        tooltip: {
          ...chartTooltip(theme, "item"),
          formatter: (params: RegionsItemParams) => {
            const row = must(ascending[params.dataIndex], `riga ${params.dataIndex} della classifica`);
            return `<b>${escapeHtml(row.name)}</b> · ${year}<br>${escapeHtml(t`Residuo per abitante`)}: ${escapeHtml(euroLabel(locale, row.residualPerHead, true))}`;
          }
        },
        xAxis: { type: "value", axisLabel: { show: false }, splitLine: { show: false }, axisLine: { show: false }, axisTick: { show: false } },
        yAxis: [
          {
            type: "category",
            data: ascending.map(row => shortName(row.name, compact)),
            triggerEvent: true,
            axisTick: { show: false },
            axisLine: { show: false },
            axisLabel: { ...chartName(theme), interval: 0, width: compact ? 100 : 168, overflow: "truncate" }
          },
          // Colonna dei valori a destra invece dell'etichetta appesa alla punta: su una barra negativa
          // "destra" è l'estremo dello zero, e la cifra finirebbe staccata dalla sua barra.
          {
            type: "category",
            position: "right",
            data: ascending.map(row => row.code),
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
            barWidth: barThickness(theme, rankingWidth),
            cursor: "pointer",
            showBackground: true,
            backgroundStyle: { color: theme.trackFill },
            data: ascending.map(row => ({
              value: roundedEuros(row.residualPerHead),
              itemStyle: { color: row.code === state.region ? theme.primary : theme.barGrey, borderRadius: barRadius(theme, row.residualPerHead) }
            })),
            markLine: zeroLine(theme, "x")
          }
        ]
      },
      true
    );
    rankingCard.table.innerHTML = table(
      t`Residuo fiscale per territorio nel ${year}: entrate, spese senza interessi e residuo in euro per abitante, poi il residuo in miliardi senza e con gli interessi. Calcoli del portale.`,
      [t`Territorio`, t`Entrate a testa`, t`Spese a testa`, t`Residuo a testa`, t`Residuo, mld €`, t`Con gli interessi, mld €`],
      perHeadTableRows(accounts, year, locale)
    );
    if (rankingCard.years)
      mountYearControls(rankingCard.years, {
        years,
        selected: state.year,
        compare: null,
        onCompare: null,
        onSelect: chosen => {
          state.year = chosen;
          render();
          syncUrl();
        }
      });
  }

  function renderHistory(): void {
    const chosen = region();
    const points = accounts.years.flatMap((year, index) => {
      if (!years.includes(year)) return [];
      const row = perHeadRow(chosen, index);
      return [{ year, value: row === null ? null : roundedEuros(row.residualPerHead) }];
    });
    const first = must(points[0], "primo anno della storia");
    const now = points.find(point => point.year === state.year) ?? first;
    // La risposta dice dove era la regione all'inizio e dove sta nell'anno scelto: il cambiamento è il
    // messaggio della scheda, la cifra dell'anno sta già nella classifica qui sopra.
    const valueText = (value: number | null): string => (value === null ? t`n.d.` : euroLabel(locale, value, true));
    answer(
      historyCard,
      t`${chosen.name}, per abitante`,
      now.year === first.year
        ? t`${valueText(first.value)} nel ${first.year}`
        : t`${valueText(first.value)} nel ${first.year}, ${valueText(now.value)} nel ${now.year}`,
      "",
      true
    );
    historyCard.caption.textContent = t`Entrate meno spese senza interessi, per abitante, euro dell’anno, dal ${firstYear} al ${lastYear}. Scegli un anno: le altre schede passano a quell’anno. «Confronta due anni», o trascinare sul grafico, dà la differenza fra due anni.`;
    historyCard.notes.innerHTML = `<p class="chart-note">${escapeHtml(inflationSentence())}</p>`;
    const select = mustBe(historyCard.article.querySelector('[data-control="region"]'), HTMLSelectElement, "menu della regione");
    if (select.value !== state.region) select.value = state.region;
    const axis: ValueAxisFormat = {
      unit: t`€ a testa`,
      tick: value => grouped(value),
      value: value => eurosFigure(locale, value, true)
    };
    renderEchartsTimeLine(ctx, historyCard.chart, points, state.year, {
      formatValue: value => euroLabel(locale, value, true),
      ariaTitle: t`${chosen.name}: residuo fiscale per abitante, senza interessi, dal ${firstYear} al ${lastYear}`,
      axis,
      zeroBased: true,
      money: true,
      anatomy: true,
      valueLabel: t`Residuo a testa`,
      onSelectYear: year => {
        if (year === state.year) return;
        state.year = year;
        render();
        syncUrl();
      }
    });
    historyCard.table.innerHTML = table(
      t`${chosen.name}: residuo per abitante e residuo totale per anno, senza e con gli interessi. Calcoli del portale.`,
      [t`Anno`, t`Abitanti`, t`Residuo a testa`, t`Residuo, mld €`, t`Con gli interessi, mld €`],
      [...years].reverse().map(year => {
        const index = accounts.years.indexOf(year);
        const row = perHeadRow(chosen, index);
        return row === null
          ? [String(year), t`n.d.`, t`n.d.`, t`n.d.`, t`n.d.`]
          : [
              String(year),
              grouped(row.population),
              eurosFigure(locale, row.residualPerHead, true),
              residualLabel(row.residual, locale),
              residualLabel(row.published, locale)
            ];
      })
    );
  }

  // I valori sono in euro dell'anno: su più di vent'anni l'inflazione è più grande della variazione
  // mostrata, quindi la salita della curva non è tutta residuo. L'indice ISTAT del portale parte dal
  // 2003: la frase copre solo gli anni coperti dall'indice e lo dice.
  function inflationSentence(): string {
    const index = inflation?.index;
    const from = Math.max(inflation?.startYear ?? NaN, firstYear);
    const fromIndex = index === undefined ? undefined : index[from];
    const toIndex = index === undefined ? undefined : index[lastYear];
    if (!fromIndex || !toIndex) return t`Euro dell’anno, come pubblicati.`;
    const rise = Math.round((toIndex / fromIndex - 1) * 100);
    return t`Euro dell’anno, come pubblicati: dal ${from} al ${lastYear} i prezzi sono saliti di circa il ${rise}%, quindi una parte del cambiamento è aumento dei prezzi. Confronto con l’indice ISTAT dei prezzi al consumo, calcolo del portale; «Confronta due anni» dice anche la differenza in euro di oggi.`;
  }

  function renderWhy(): void {
    const chosen = region();
    const index = accounts.years.indexOf(state.year);
    const row = must(perHeadRow(chosen, index), `abitanti di ${chosen.name} nel ${state.year}`);
    const italy = italyPerHead(accounts, state.year);
    answer(
      whyCard,
      t`${chosen.name}, ${state.year}, per abitante`,
      t`Entrano ${euroLabel(locale, row.revenuePerHead)}, si spendono ${euroLabel(locale, row.spendingPerHead)}`,
      "",
      true
    );
    // Una scala sola per tutte le regioni e tutti gli anni: cambiando regione o anno le barre si
    // confrontano con quelle di prima, non con un massimo che si sposta.
    const scale = Math.max(...years.flatMap(year => rankPerHead(accounts, year).flatMap(item => [item.revenuePerHead, item.spendingPerHead])));
    const bar = (name: string, value: number): string =>
      `<li class="bar-row bar-row-static"><span class="bar-row-name">${escapeHtml(name)}</span><span class="bar-row-figure">${escapeHtml(euroLabel(locale, value))}</span><span class="bar-row-track" aria-hidden="true"><span class="bar-row-bar is-context" style="width:${Math.round((value / scale) * 1000) / 10}%"></span></span></li>`;
    whyCard.chart.innerHTML = `<ul class="bar-rows" aria-label="${escapeHtml(t`${chosen.name}, ${state.year}: entrate e spese pubbliche per abitante`)}">${bar(t`Entrate pubbliche`, row.revenuePerHead)}${bar(t`Spese pubbliche, senza interessi`, row.spendingPerHead)}</ul>`;
    whyCard.caption.textContent = italy
      ? t`Per abitante, ${state.year}, la stessa scala per tutte le regioni e tutti gli anni. In Italia ${euroLabel(locale, italy.revenuePerHead)} di entrate e ${euroLabel(locale, italy.spendingPerHead)} di spese senza interessi a testa. CPT divisi per gli abitanti Eurostat: calcolo del portale.`
      : t`Per abitante, ${state.year}, la stessa scala per tutte le regioni e tutti gli anni. CPT divisi per gli abitanti Eurostat: calcolo del portale.`;
    whyCard.notes.innerHTML = `<p class="chart-note">${escapeHtml(t`Gli interessi sul debito che i CPT attribuiscono al territorio nel ${state.year}: ${euroLabel(locale, row.interestPerHead)} a testa, tolti dalla spesa qui sopra perché vanno a chi possiede i titoli di Stato.`)}</p>`;
    whyCard.table.innerHTML = table(
      t`${chosen.name}, ${state.year}: entrate e spese per abitante, euro. Calcoli del portale.`,
      [t`Voce`, t`Euro a testa`],
      [
        [t`Entrate pubbliche`, eurosFigure(locale, row.revenuePerHead)],
        [t`Spese pubbliche, senza interessi`, eurosFigure(locale, row.spendingPerHead)],
        [t`Interessi sul debito attribuiti al territorio`, eurosFigure(locale, row.interestPerHead)],
        [t`Residuo, senza interessi`, eurosFigure(locale, row.residualPerHead, true)]
      ]
    );
  }

  function render(): void {
    rankingWidth = rankingCard.chart.clientWidth;
    renderLead();
    renderRanking();
    renderHistory();
    renderWhy();
  }

  // Le scelte del lettore nell'URL, solo quando sono diverse da quelle di partenza: un link alla pagina
  // senza scelte resta /regioni. Condividi aggiunge la scheda (#…) da cui parte.
  function syncUrl(anchor: string | null = null): string {
    const url = new URL(window.location.href);
    const write = (name: string, value: string, fallback: string): void => {
      if (value === fallback) url.searchParams.delete(name);
      else url.searchParams.set(name, value);
    };
    write("anno", String(state.year), String(lastYear));
    write("regione", state.region, topCode);
    if (anchor !== null) url.hash = anchor;
    window.history.replaceState(null, "", url);
    return url.href;
  }

  // Scegliere una regione (dal menu o toccando la sua riga) la porta in tutte e tre le schede.
  function chooseRegion(code: string | undefined): void {
    if (code === undefined || !byCode.has(code) || code === state.region) return;
    state.region = code;
    render();
    syncUrl();
  }

  host.addEventListener("change", event => {
    const target = event.target;
    if (target instanceof HTMLSelectElement && target.dataset["control"] === "region") chooseRegion(target.value);
  });
  host.addEventListener("click", event => {
    const target = mustBe(event.target, Element, "bersaglio del clic sulla pagina regioni");
    const share = target.closest("[data-share]");
    if (share instanceof HTMLButtonElement) {
      const article = share.closest("article");
      sharePage(syncUrl(article ? `#${article.id}` : null), share);
    }
  });

  function bindRankingChart(chart: EChartsInstance): void {
    // Il nome sull'asse sta fuori dalla griglia, quindi lo raccoglie l'evento di ECharts.
    chart.on("click", params => {
      if (params.componentType !== "yAxis") return;
      const compact = compactAt(rankingWidth);
      chooseRegion(accounts.regions.find(item => shortName(item.name, compact) === params.value)?.code);
    });
    // Dentro la griglia basta toccare un punto qualsiasi della riga: con barre da pochi pixel il
    // bersaglio esatto non è centrabile col dito.
    chart.getZr().on("click", event => {
      const point: readonly [number, number] = [event.offsetX, event.offsetY];
      if (!chart.containPixel({ gridIndex: 0 }, point)) return;
      const coords = chart.convertFromPixel({ seriesIndex: 0 }, point);
      if (!coords) return;
      const ascending = [...rankPerHead(accounts, state.year)].reverse();
      chooseRegion(ascending[Math.round(coords[1])]?.code);
    });
  }

  // Nomi, margini e spessore delle barre della classifica dipendono dalla sua larghezza: quando una
  // larghezza nuova cade dall'altra parte di una soglia si ridisegna. Al cambio di tema app.ts rimonta la
  // pagina, e senza la guardia l'osservatore di prima ridisegnerebbe dentro la pagina nuova.
  const layoutAt = (width: number): string => `${compactAt(width)}:${barThickness(siteTheme(), width)}`;
  const resize = new ResizeObserver(() => {
    if (!rankingCard.chart.isConnected) return;
    rankingChart?.resize();
    if (layoutAt(rankingCard.chart.clientWidth) !== layoutAt(rankingWidth)) render();
  });
  resize.observe(host);

  render();
  if (rankingChart) bindRankingChart(rankingChart);
  // La classifica arriva dopo le cifre: pronta la libreria, nasce nel suo riquadro e la pagina si
  // ridisegna una volta. Se non arriva, i dettagli con la tabella si aprono al posto del grafico.
  if (!rankingChart)
    void echartsReady().then(library => {
      if (!host.isConnected) return;
      if (!library) {
        rankingCard.chart.hidden = true;
        rankingCard.details.open = true;
        return;
      }
      rankingChart ??= initChart(rankingCard.chart);
      if (rankingChart) bindRankingChart(rankingChart);
      render();
    });
  // La scheda nominata dal link (#…) nasce qui, dopo il caricamento: il browser non l'ha trovata.
  const named = window.location.hash.length > 1 ? host.querySelector(`article#${CSS.escape(window.location.hash.slice(1))}`) : null;
  if (named) named.scrollIntoView({ block: "start" });

  return () => {
    resize.disconnect();
    rankingChart?.dispose();
  };
}
