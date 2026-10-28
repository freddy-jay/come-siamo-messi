// «Il viaggio di un euro» (/viaggio-di-un-euro): la tua azienda spende 100 euro per te, quanti
// diventano spesa nel carrello. Tre schede leggere (D38, «un grafico, un messaggio»): la scala di 100
// euro (quello che spende l'azienda, il lordo, il netto, il carrello, con le uscite fra una tappa e
// l'altra), i carrelli che cambiano secondo quello che compri, le tasse in un litro di benzina. Le
// tre schede sono già intere nell'HTML (scripts/build-leads.ts scrive risposte, scala, carrelli e
// litro dallo snapshot): qui si riscrive solo quello che lo snapshot arrivato dice di diverso, e si
// riempie l'unico «Dettagli, metodo e fonte» di ogni scheda (che cosa sono i 100 euro e dove vanno
// i contributi, scontrino, giorno di liberazione, serie dal 2002, tabelle, metodo, fonte, Condividi).
// Montato da app.ts su [data-euro-journey] con lo snapshot /data/euro-journey.json (Eurostat e
// Bollettino petrolifero della Commissione europea). I calcoli stanno in euro-journey-model.ts. Le
// scelte del lettore (l'anno del litro) vivono negli attributi data-* del nodo radice: il nodo resta
// quando la pagina si ridisegna per il cambio di tema, e con lui le scelte, senza stato a livello di
// modulo.
import {
  BASKET_IDS,
  MILESTONE_IDS,
  OUTFLOW_IDS,
  PAGE_CASE_IDS,
  averageRateInYear,
  basketComparison,
  cartsFigures,
  coinsFigures,
  coinsRange,
  earningsFor,
  euroJourneyLeadInput,
  findCase,
  freedomDay,
  journey,
  journeyBasketName,
  journeyCaseName,
  litreBreakdown,
  litreFigures,
  rateOn,
  type BasketId,
  type Journey,
  type LitreBreakdown,
  type StepId
} from "./euro-journey-model.ts";
import { fillScrollTable, initChart, keepChartFitted } from "./chart-frame.ts";
import {
  axisLine,
  barRadius,
  barThickness,
  chartGrid,
  chartLine,
  chartName,
  chartTooltip,
  firstValueLabel,
  labelAlign,
  pickedLabel,
  type PlotSize,
  pointSize,
  selectedPoint,
  seriesScale,
  valueAxis,
  type ValueAxisFormat,
  yearAxisLabel,
  yearLabels,
  seriesBreak
} from "./chart-theme.ts";
import { assertNever, must, mustBe } from "./errors.ts";
import { echartsFailed, echartsLibrary } from "./echarts.ts";
import type { EChartsAxis, EChartsAxisTooltipParams, EChartsInstance, EChartsMarkPointItem, EChartsSeries } from "./echarts.ts";
import { sharePage } from "./app/nav.ts";
import { euroJourneyLead } from "./leads.ts";
import { escapeHtml, numberFormat } from "./text.ts";
import { siteTheme } from "./theme.ts";
import type { EuroJourneyCaseId, EuroJourneyFuelYear, EuroJourneyLawId, EuroJourneyRate, EuroJourneySnapshot, Translate } from "./types.ts";

// Quello che app.ts passa alla pagina.
export interface EuroJourneyData {
  readonly snapshot: EuroJourneySnapshot;
}

export interface MountEuroJourneyOptions {
  readonly t: Translate;
  readonly locale: string;
}

// La pagina racconta lo stipendio medio con la spesa media: la scala, lo scontrino, il giorno di
// liberazione e la serie storica. Gli altri carrelli stanno tutti in fila nella seconda scheda.
const CASE: EuroJourneyCaseId = "average";

// Un nodo dentro la radice, cercato per attributo: se manca il markup e il codice non parlano
// più della stessa cosa, e ci si ferma con il nome del nodo.
function part(root: ParentNode, selector: string): HTMLElement {
  return mustBe(root.querySelector(selector), HTMLElement, selector);
}

// Un testo scritto nell'HTML da build-leads: si riscrive solo se lo snapshot arrivato dice altro,
// così la pagina non si muove.
function setLead(root: ParentNode, name: string, text: string): void {
  const node = root.querySelector(`[data-lead="${name}"]`);
  if (node !== null && node.textContent !== text) node.textContent = text;
}

// L'anno del litro sta nell'indirizzo (D30): ?anno=, scritto solo a un tocco o a un tasto sul
// grafico dei dettagli, e tolto quando torna l'ultimo anno.
const FUEL_YEAR_PARAM = "anno";

function writeChoice(name: string, value: string | null): void {
  const url = new URL(window.location.href);
  if (value === null) url.searchParams.delete(name);
  else url.searchParams.set(name, value);
  window.history.replaceState(window.history.state, "", url);
}

export function mountEuroJourney(root: HTMLElement, data: EuroJourneyData, { t, locale }: MountEuroJourneyOptions): void {
  const { snapshot } = data;
  const { coverage } = snapshot;
  const year = coverage.latestYear;
  const theme = siteTheme();
  const mountId = String(Number(root.dataset["journeyMount"] ?? "0") + 1);
  root.dataset["journeyMount"] = mountId;

  // ---------------------------------------------------------------- formattatori
  // Una regola di decimali per grandezza, uguale in risposta, figura, tabella e tooltip: euro su
  // 100 spesi dall'azienda con un decimale, prezzi al litro e «per 1 €» con due, somme in euro intere.
  const integer = numberFormat(locale, { maximumFractionDigits: 0 });
  const oneDecimal = numberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const twoDecimals = numberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const rateFormat = numberFormat(locale, { maximumFractionDigits: 2 });
  const dayMonth = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", timeZone: "UTC" });
  const fullDate = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const monthShort = new Intl.DateTimeFormat(locale, { month: "narrow", timeZone: "UTC" });
  const euros = (value: number): string => `${integer.format(Math.round(value))}\u00a0€`;
  const cents = (value: number): string => `${twoDecimals.format(value)}\u00a0€`;
  const tenthsEuro = (value: number): string => `${oneDecimal.format(value)}\u00a0€`;
  const percent = (share: number): string => `${oneDecimal.format(share * 100)}%`;
  const rate = (value: number): string => `${rateFormat.format(value)}%`;
  const firstOfMonth = (text: string, date: Date): string => (locale.startsWith("it") && date.getUTCDate() === 1 ? text.replace(/^1 /, "1° ") : text);
  const longDate = (iso: string): string => {
    const date = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
    return firstOfMonth(fullDate.format(date), date);
  };
  const shortDate = (iso: string): string => {
    const date = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
    return firstOfMonth(dayMonth.format(date), date);
  };
  const since = (date: string | null): string => (date === null ? t`già nel ${coverage.startYear}` : longDate(date));
  const per100 = (value: number, total: number): string => oneDecimal.format((value / total) * 100);

  // ---------------------------------------------------------------- nomi
  const caseName = (id: EuroJourneyCaseId): string => journeyCaseName(t, id);
  const shortCaseName = (id: EuroJourneyCaseId): string => {
    switch (id) {
      case "low":
        return t`basso`;
      case "average":
        return t`medio`;
      case "high":
        return t`alto`;
      case "family":
        return t`famiglia`;
      default:
        return assertNever(id, "shortCaseName");
    }
  };
  const consumptionName = t`IVA e accise`;
  const stepName = (id: StepId): string => {
    switch (id) {
      case "employer":
        return t`Contributi che versa l’azienda`;
      case "employee":
        return t`Contributi che versi tu`;
      case "incomeTax":
        return t`Imposte sul tuo reddito`;
      case "consumption":
        return consumptionName;
      case "goods":
        return t`Spesa nel carrello`;
      default:
        return assertNever(id, "stepName");
    }
  };
  // L'aliquota IVA di un paniere nell'anno: se è cambiata durante l'anno si dicono le due aliquote
  // e il giorno del cambio, perché la quota del carrello è la media pesata sui giorni.
  const vatDetail = (list: readonly EuroJourneyRate[], when: number): string => {
    const opening = rateOn(list, `${when}-01-01`);
    const closing = rateOn(list, `${when}-12-31`);
    const changed = list
      .flatMap(entry => (entry.since !== null && entry.since > `${when}-01-01` && entry.since <= `${when}-12-31` ? [entry.since] : []))
      .at(-1);
    if (closing === null) return t`IVA`;
    if (opening === null || changed === undefined || opening === closing) return t`IVA al ${rate(closing)}`;
    return t`IVA al ${rate(opening)}, al ${rate(closing)} dal ${shortDate(changed)}`;
  };
  const basketDetail = (id: BasketId): string => {
    switch (id) {
      case "average":
        return t`IVA e accise di tutto quello che comprano le famiglie, stima del portale`;
      case "fuel":
        return t`accisa e IVA, dai prezzi del Bollettino petrolifero`;
      case "food":
        return vatDetail(snapshot.rates.vatSuperReduced, year);
      case "bar":
        return vatDetail(snapshot.rates.vatReduced, year);
      case "goods":
        return vatDetail(snapshot.rates.vatStandard, year);
      default:
        return assertNever(id, "basketDetail");
    }
  };

  // ---------------------------------------------------------------- fonti e norme
  const dataset = (id: string): string => {
    const found = snapshot.source.datasets.find(item => item.id === id);
    return found ? `<a href="${escapeHtml(found.apiUrl)}" target="_blank" rel="noreferrer">${escapeHtml(found.code)} ↗</a>` : "";
  };
  // Una norma con il link al testo ufficiale. Il riferimento resta in italiano anche nella pagina
  // inglese: è il nome della fonte, come i titoli dei dataset.
  const law = (id: EuroJourneyLawId): string => {
    const found = must(
      snapshot.source.laws.find(item => item.id === id),
      `norma ${id}`
    );
    return `<a href="${escapeHtml(found.url)}" target="_blank" rel="noreferrer">${escapeHtml(found.reference)} ↗</a>`;
  };
  const siteName = (url: string): string => (new URL(url).hostname === "eur-lex.europa.eu" ? "EUR-Lex" : "Normattiva");
  const rateItem = (label: string, entry: EuroJourneyRate): string =>
    `<li>${escapeHtml(label)}: ${escapeHtml(entry.reference)} · <a href="${escapeHtml(entry.url)}" target="_blank" rel="noreferrer">${siteName(entry.url)} ↗</a></li>`;
  const bulletin = `<a href="${escapeHtml(snapshot.source.oilBulletin.pageUrl)}" target="_blank" rel="noreferrer">${t`Bollettino petrolifero della Commissione europea`} ↗</a>`;
  const retrieved = t`dati letti il ${longDate(snapshot.source.retrievedAt)}`;
  const breakYears = coverage.breakYears;
  const firstBreak = must(breakYears[0], "prima interruzione di serie");
  const breakSentence =
    breakYears.length === 1
      ? t`Eurostat segnala il ${firstBreak} come interruzione di serie.`
      : t`Eurostat segnala come interruzioni di serie gli anni ${breakYears.join(", ")}.`;

  // ---------------------------------------------------------------- i dettagli di ogni scheda
  // Un solo «Dettagli, metodo e fonte» per scheda (D38): le cifre di contorno, le tabelle, il
  // metodo, la fonte con il codice del dataset e il giorno della lettura, Condividi.
  const readoutItem = (label: string, value: string, note: string): string =>
    `<div><span>${escapeHtml(label)}</span><b>${escapeHtml(value)}</b><small>${escapeHtml(note)}</small></div>`;
  const foot = (method: string, source: string): string =>
    `<footer class="playground-foot"><div class="card-method-text">${method}</div><p>${source}</p><button type="button" class="playground-share" data-share>${t`Condividi`}</button></footer>`;
  // La tabella scorre dentro la sua scatola (D32): una regione con il nome, raggiungibile da tastiera.
  const tableBlock = (name: string, label: string): string =>
    `<p class="scroll-table-caption" aria-hidden="true" data-${name}-caption></p><div class="europe-table-scroll journey-table" tabindex="0" role="region" aria-label="${escapeHtml(label)}" data-${name}-table></div>`;
  const chartBlock = (name: string): string => `<div class="analysis-echart journey-chart" data-${name}-chart role="img"></div>`;

  root.querySelectorAll(".journey-chart").forEach(node => {
    echartsLibrary()?.getInstanceByDom(node)?.dispose();
  });
  const fuelYears = snapshot.fuel.years;
  const latestFuelYear = must(fuelYears.at(-1), "ultimo anno dei carburanti").year;
  const firstFuelYear = must(fuelYears[0], "primo anno dei carburanti").year;
  const fromUrl = root.dataset["journeyUrlRead"] === undefined ? new URL(window.location.href).searchParams : null;
  root.dataset["journeyUrlRead"] = "1";
  const urlFuelYear = Number(fromUrl?.get(FUEL_YEAR_PARAM));
  const sharedFuelYear = fuelYears.some(item => item.year === urlFuelYear);
  if (sharedFuelYear) root.dataset["journeyFuelYear"] = String(urlFuelYear);
  const averageGross = euros(earningsFor(findCase(snapshot, CASE), year).gross);

  // I dettagli della prima scheda aprono con quello che la scala non dice: i contributi non
  // spariscono, che cosa sono i 100 euro, e che il carrello non è denaro ricevuto.
  part(root, "[data-coins-details]").innerHTML = `
    <p class="card-method-text">${t`I contributi, i tuoi e quelli dell’azienda, non spariscono: servono soprattutto a pagare le pensioni di oggi e costruiscono il tuo diritto alla pensione di domani. Le imposte pagano i servizi pubblici.`}</p>
    <div class="playground-readout" data-coins-readout></div>
    <p class="card-method-text">${t`I 100 euro sono tutto quello che l’azienda spende per te: il tuo stipendio lordo più i contributi che versa lei. Il netto è quello che arriva sul tuo conto. La spesa nel carrello non sono soldi che ricevi: è quanto valgono le cose che compri se spendi tutto il netto nella spesa media, tolte IVA e accise, che stanno nel prezzo. Lo stipendio medio è di ${averageGross} lordi l’anno nel ${year}: la media di chi lavora nell’industria e nei servizi, qui per un lavoratore single.`}</p>
    <div data-receipt></div>
    <div class="journey-calendar" data-calendar></div>
    <h3 class="card-details-title">${t`Dal ${coverage.startYear} a oggi`}</h3>
    ${chartBlock("history")}
    ${tableBlock("history", t`Tabella: euro nel carrello su 100, anno per anno`)}
    ${foot(
      `<p>${t`Quello che l’azienda spende per te (per Eurostat è il costo del lavoro), stipendio lordo, contributi a carico del lavoratore, imposte sul reddito e netto sono di Eurostat (${dataset("earnings")}): il modello fiscale con cui la Commissione europea confronta i paesi. Lo stipendio medio è il lordo medio di chi lavora nell’industria e nei servizi (le sezioni da B a N della classificazione NACE; fino al 2007 da C a K). I contributi che versa l’azienda sono la differenza fra quel costo e il lordo. Verifica: il cuneo fiscale ricalcolato dal portale coincide con quello pubblicato da Eurostat (${dataset("taxWedge")}).`}</p>
      <p>${t`IVA e accise della spesa media sono il gettito di IVA e di accise e imposte di consumo di tutte le amministrazioni pubbliche (${dataset("taxes")}) diviso la spesa per consumi finali delle famiglie (${dataset("consumption")}): una stima del portale, un po’ per eccesso perché parte di IVA e accise la pagano imprese ed enti pubblici, un po’ per difetto perché altre imposte sui consumi restano fuori. I contributi pagano anche la pensione di chi li versa.`}</p>
      <p>${t`La pagina segue tre single: stipendio basso (67% del medio), medio e alto (167%). Eurostat pubblica anche una famiglia con due figli, ma gli assegni per i figli non vengono da quello che spende l’azienda: sugli stessi 100 euro la sua risposta non si confronta con le altre, e qui non c’è.`}</p>
      <p>${t`Fino al 2023 le stime sono dell’OCSE, dal 2024 del Centro comune di ricerca della Commissione (EUROMOD): ${breakSentence} Sul grafico ogni interruzione è una linea tratteggiata.`}</p>`,
      t`Fonte: Eurostat, ${dataset("earnings")} · ${dataset("taxes")} · ${dataset("consumption")}; ${retrieved}.`
    )}`;

  part(root, "[data-carts-details]").innerHTML = `
    ${tableBlock("carts", t`Tabella dei carrelli`)}
    ${foot(
      `<p data-carts-method></p>
      <p>${t`Calcolo del portale: come se tutto il netto andasse in un solo tipo di spesa. Per pane e latte, bar e ristorante, vestiti e telefono conta solo l’IVA, alle aliquote di legge: le norme sono nell’elenco in fondo alla pagina.`}</p>`,
      t`Fonte: Eurostat, ${dataset("earnings")} · ${dataset("taxes")}; ${bulletin}; ${retrieved}.`
    )}`;

  part(root, "[data-fuel-details]").innerHTML = `
    <div class="journey-litre" data-litre></div>
    <p class="card-method-text" data-fuel-aha></p>
    <div class="playground-readout" data-fuel-readout></div>
    <h3 class="card-details-title">${t`Dal ${firstFuelYear} a oggi, anno per anno`}</h3>
    ${chartBlock("fuel")}
    <p class="journey-calendar-key journey-fuel-key" aria-hidden="true"><span class="is-product"><i></i>${t`Prodotto e distribuzione`}</span><span class="is-fuel-taxes"><i></i>${t`Accisa e IVA`}</span></p>
    <p class="card-method-text">${t`Scegli un anno per vederne il litro in cima alla scheda.`}</p>
    ${tableBlock("fuel", t`Tabella: un litro di benzina, anno per anno`)}
    ${foot(
      `<p>${t`Per la benzina il portale usa i prezzi settimanali con e senza tasse del Bollettino petrolifero della Commissione europea, in media sull’anno. La benzina paga l’IVA ordinaria (${law("petrolVat")}), calcolata sul prezzo che comprende già l’accisa (${law("vatOnExcise")}): per questo l’accisa è la differenza fra prezzo senza IVA e prezzo senza tasse, e una parte dell’IVA cade sull’accisa.`}</p>`,
      t`Fonte: ${bulletin}, aggiornato alla settimana del ${longDate(snapshot.source.oilBulletin.latestWeek)}.`
    )}`;

  part(root, "[data-laws]").innerHTML = `
    <p>${t`Le aliquote IVA sono parametri curati a mano. Accanto a ciascuna c’è la norma, con il link al testo ufficiale:`}</p>
    <ul class="journey-laws">${[
      ...snapshot.rates.vatStandard.map(entry => rateItem(t`IVA ordinaria ${rate(entry.rate)} (${since(entry.since)})`, entry)),
      ...snapshot.rates.vatReduced.map(entry => rateItem(t`IVA ridotta ${rate(entry.rate)}`, entry)),
      ...snapshot.rates.vatSuperReduced.map(entry => rateItem(t`IVA minima ${rate(entry.rate)}`, entry))
    ].join("")}</ul>
    <div class="tax-sources">
      <strong>${t`Eurostat · Commissione europea`}</strong>
      <p>${t`Dati acquisiti il ${longDate(snapshot.source.retrievedAt)}; Bollettino petrolifero aggiornato alla settimana del ${longDate(snapshot.source.oilBulletin.latestWeek)}. Non sono dati BDAP: sono fonti esterne dichiarate.`}</p>
      <a href="/data/euro-journey.json" download>${t`Scarica i dati della pagina (JSON)`} ↓</a>
    </div>`;

  // ---------------------------------------------------------------- grafici
  // I grafici stanno nei dettagli: nascono quando il lettore li apre (chiusi non hanno larghezza, ed
  // ECharts misurerebbe zero). Se la libreria non arriva, al loro posto resta una frase che manda
  // alla tabella.
  const chartOn = (selector: string): EChartsInstance<number> | null => {
    const node = part(root, selector);
    const chart = initChart<number>(node);
    if (chart === null) {
      if (!echartsFailed()) return null;
      node.innerHTML = `<p class="playground-empty">${t`Il grafico non è disponibile: i valori sono nella tabella qui sotto.`}</p>`;
      node.classList.add("is-empty");
      return null;
    }
    keepChartFitted(chart, node);
    return chart;
  };
  const whenOpen = (selector: string, draw: () => void): void => {
    const details = mustBe(root.querySelector(selector), HTMLDetailsElement, selector);
    if (details.open) {
      draw();
      return;
    }
    const first = (): void => {
      // I dettagli restano quando la pagina si rimonta (tema, libreria arrivata): un ascoltatore di un
      // montaggio vecchio si toglie, altrimenti due grafici nascerebbero sullo stesso nodo.
      if (root.dataset["journeyMount"] !== mountId) {
        details.removeEventListener("toggle", first);
        return;
      }
      if (!details.open) return;
      details.removeEventListener("toggle", first);
      draw();
    };
    details.addEventListener("toggle", first);
  };
  const tooltipBase = chartTooltip(theme, "axis");
  // Gli anni sotto i due grafici: il primo, i decenni, l'ultimo (chart-theme.ts, yearLabels). bars
  // per le barre della benzina, dove ogni anno sta al centro della sua colonna.
  const categoryAxis = (years: readonly number[], width: number, bars = false): EChartsAxis => {
    const count = years.length;
    const shown = yearLabels(
      theme,
      years.map((when, index) => ({ year: when, at: bars ? (index + 0.5) / Math.max(1, count) : index / Math.max(1, count - 1) })),
      width
    );
    return {
      type: "category",
      data: years.map(String),
      boundaryGap: bars,
      axisLine: axisLine(theme),
      axisTick: { show: false },
      axisLabel: { ...yearAxisLabel(theme), interval: (index: number): boolean => shown.has(index) }
    };
  };
  // Il disegno stimato prima che ECharts lo disponga: la tela meno tacche, margini e anni.
  const plotOf = (chart: EChartsInstance | EChartsInstance<number>, right: number): PlotSize => ({
    width: Math.max(0, chart.getWidth() - right - 2 * theme.chart.labelGap - theme.chart.fontSize * 2),
    height: Math.max(0, chart.getHeight() - theme.chart.inset.top - 2 * theme.chart.labelGap - theme.chart.fontSize)
  });
  // L'asse degli euro su 100 spesi dall'azienda e quello del prezzo al litro: l'unità una volta in cima.
  const historyAxis: ValueAxisFormat = { unit: t`€ su 100`, tick: value => integer.format(value), value: value => oneDecimal.format(value) };
  const litreAxis: ValueAxisFormat = { unit: t`€ al litro`, tick: value => rateFormat.format(value), value: value => twoDecimals.format(value) };
  const dot = (color: string): string => `<i class="journey-dot" style="--dot:${color}" aria-hidden="true"></i>`;
  const cell = (label: string, value: string, className = ""): string =>
    `<td data-label="${escapeHtml(label)}"${className ? ` class="${className}"` : ""}>${value}</td>`;
  // Il primo anno e l'anno scelto scritti sulla linea (chart-theme.ts): il primo sotto il suo punto,
  // che non si disegna; l'anno scelto sopra il punto scelto, «anno · valore» senza unità.
  const lineMarks = (
    first: readonly [number, number | null],
    picked: readonly [number, number | null],
    pickedYear: number,
    count: number,
    format: ValueAxisFormat
  ): readonly EChartsMarkPointItem[] => [
    ...(first[0] < 0 || first[1] === null || first[0] === picked[0]
      ? []
      : [{ coord: [first[0], first[1]] as const, symbol: "circle", symbolSize: 0, label: firstValueLabel(theme, format.value(first[1])) }]),
    ...(picked[0] < 0 || picked[1] === null
      ? []
      : [
          {
            coord: [picked[0], picked[1]] as const,
            symbol: "circle",
            symbolSize: pointSize(theme, "selected"),
            itemStyle: selectedPoint(theme),
            label: pickedLabel(theme, `${pickedYear} · ${format.value(picked[1])}`, labelAlign(picked[0] / Math.max(1, count - 1)))
          }
        ])
  ];

  // ---------------------------------------------------------------- 1. il viaggio di 100 euro
  const value = journey(snapshot, CASE, "average", year);
  const renderCoins = (current: Journey): void => {
    const figures = coinsFigures(t, locale, CASE, year, current);
    setLead(root, "coins-card-label", figures.answer.label);
    setLead(root, "coins-card-value", figures.answer.value);
    // La scala è già nell'HTML (build-leads): cifre e larghezze si toccano solo se sono cambiate.
    for (const id of MILESTONE_IDS) {
      setLead(root, `coins-mile-${id}`, figures.milestones[id].value);
      const bar = part(root, `[data-lead-width="coins-bar-${id}"]`);
      if (bar.style.width !== figures.milestones[id].width) bar.style.width = figures.milestones[id].width;
    }
    for (const id of OUTFLOW_IDS) setLead(root, `coins-step-${id}`, figures.outflows[id]);
    const range = coinsRange(t, snapshot, year);
    if (range !== null) setLead(root, "coins-range", range);
    part(root, "[data-coins-readout]").innerHTML = [figures.perGoods, figures.perGross].map(item => readoutItem(item.label, item.value, item.note)).join("");
  };

  const renderReceipt = (current: Journey): void => {
    const total = current.labourCost;
    const row = (label: string, amount: string, share: string, step: StepId | null, kind: "is-total" | "is-minus" | "is-plus" | "is-sum"): string =>
      `<tr class="${kind}"${step ? ` data-step="${step}"` : ""}><th scope="row">${step ? `<i class="journey-swatch" aria-hidden="true"></i>` : ""}${escapeHtml(label)}</th><td>${amount}</td><td>${share}</td></tr>`;
    const hasOthers = current.otherTransfers >= 0.5;
    const othersMark = "*";
    const consumptionMark = hasOthers ? "**" : "*";
    const rows = [
      row(t`Quello che l’azienda spende per te`, euros(total), per100(total, total), null, "is-total"),
      row(stepName("employer"), `−${euros(current.employerContributions)}`, per100(current.employerContributions, total), "employer", "is-minus"),
      row(t`Il tuo lordo in busta paga`, euros(current.gross), per100(current.gross, total), null, "is-sum"),
      row(stepName("employee"), `−${euros(current.employeeContributions)}`, per100(current.employeeContributions, total), "employee", "is-minus"),
      row(stepName("incomeTax"), `−${euros(current.incomeTax)}`, per100(current.incomeTax, total), "incomeTax", "is-minus"),
      ...(hasOthers
        ? [row(`${t`Altri trasferimenti`}${othersMark}`, `+${euros(current.otherTransfers)}`, per100(current.otherTransfers, total), null, "is-plus")]
        : []),
      row(hasOthers ? t`Netto più trasferimenti` : t`Il tuo netto, sul conto`, euros(current.net), per100(current.net, total), null, "is-sum"),
      row(
        `${stepName("consumption")}${consumptionMark}`,
        `−${euros(current.consumptionTaxes)}`,
        per100(current.consumptionTaxes, total),
        "consumption",
        "is-minus"
      ),
      row(stepName("goods"), euros(current.goods), per100(current.goods, total), "goods", "is-sum")
    ];
    const notes = [
      hasOthers
        ? `${othersMark} ${t`Altri trasferimenti: la parte del netto pubblicato che Eurostat non attribuisce a imposte, contributi o assegni per i figli.`}`
        : "",
      `${consumptionMark} ${t`IVA e accise: stima del portale, il ${percent(current.consumptionShare)} della spesa, cioè il gettito di IVA e accise diviso i consumi delle famiglie nel ${year}.`}`
    ].filter(Boolean);
    part(root, "[data-receipt]").innerHTML = `
      <table class="journey-receipt">
        <caption>${t`Lo scontrino del tuo euro: ${caseName(CASE).toLowerCase()}, ${year}, euro l’anno`}</caption>
        <thead><tr><th scope="col">${t`Voce`}</th><th scope="col">${t`Euro l’anno`}</th><th scope="col">${t`Su 100\u00a0€`}</th></tr></thead>
        <tbody>${rows.join("")}</tbody>
      </table>
      ${notes.map(note => `<p class="journey-receipt-note">${escapeHtml(note)}</p>`).join("")}`;
  };

  const renderCalendar = (current: Journey): void => {
    const day = freedomDay(year, current.netTaxShare);
    const date = shortDate(new Date(Date.UTC(year, day.month, day.day)).toISOString());
    const months = Array.from({ length: 12 }, (_, month) => `<span>${escapeHtml(monthShort.format(new Date(Date.UTC(2021, month, 1))))}</span>`).join("");
    const width = ((day.dayOfYear / day.daysInYear) * 100).toFixed(2);
    part(root, "[data-calendar]").innerHTML = `
      <p class="journey-calendar-title">${t`Il giorno di liberazione`}: <b>${escapeHtml(date)}</b></p>
      <div class="journey-calendar-bar" role="img" aria-label="${t`Dal 1° gennaio al ${date} per contributi e tasse, poi per te`}" style="--free:${width}%">
        <span class="journey-calendar-taxes"></span><span class="journey-calendar-you"></span>
        <span class="journey-calendar-mark"></span>
      </div>
      <div class="journey-calendar-months" aria-hidden="true">${months}</div>
      <p class="journey-calendar-key" aria-hidden="true"><span class="is-taxes"><i></i>${t`Contributi e tasse`}</span><span class="is-you"><i></i>${t`Per te`}</span></p>
      <p class="journey-calendar-note">${t`Se contributi e tasse si pagassero per primi, con lo stipendio medio si lavorerebbe per loro dal 1° gennaio al ${date}: il ${percent(current.netTaxShare)} di quello che l’azienda spende per te. È un modo di leggere la stessa quota, calcolato dal portale; i contributi finanziano anche la pensione di chi li versa.`}</p>`;
  };

  // La serie dal 2002: euro nel carrello su 100 spesi dall'azienda, con la spesa media, per i tre single. Lo
  // stipendio medio è la linea in primo piano, gli altri due stanno dietro in grigio.
  const years = must(snapshot.cases[0], "primo profilo").years.map(row => row.year);
  const historySeries = new Map<EuroJourneyCaseId, readonly (number | null)[]>(
    PAGE_CASE_IDS.map(id => [
      id,
      years.map(when => {
        const point = journey(snapshot, id, "average", when);
        return point === null ? null : (point.goods / point.labourCost) * 100;
      })
    ])
  );
  const seriesOf = (id: EuroJourneyCaseId): readonly (number | null)[] => must(historySeries.get(id), `serie storica ${id}`);
  const valueIn = (id: EuroJourneyCaseId, when: number): number | null => seriesOf(id)[years.indexOf(when)] ?? null;
  const shownBreaks = breakYears.filter(when => years.includes(when));
  const drawHistory = (): void => {
    const chart = chartOn("[data-history-chart]");
    if (chart === null) return;
    const firstYear = must(years[0], "primo anno");
    const plot = plotOf(chart, 56);
    const caseValues = PAGE_CASE_IDS.flatMap(id => seriesOf(id).filter((point): point is number => point !== null));
    const scale = seriesScale(theme, seriesOf(CASE), caseValues, true, historyAxis, plot);
    chart.setOption(
      {
        animation: false,
        grid: chartGrid(theme, { right: 56 }),
        tooltip: {
          ...tooltipBase,
          formatter: (params: readonly EChartsAxisTooltipParams[]): string => {
            const index = params[0]?.dataIndex ?? 0;
            return `<b>${years[index] ?? ""}</b><br>${PAGE_CASE_IDS.map(id => {
              const point = seriesOf(id)[index];
              return `${dot(id === CASE ? theme.primary : theme.aggregateGrey)}${escapeHtml(caseName(id))}: <b>${point === null || point === undefined ? t`n.d.` : tenthsEuro(point)}</b>`;
            }).join("<br>")}`;
          }
        },
        xAxis: categoryAxis(years, plot.width),
        yAxis: valueAxis(theme, scale, { unit: historyAxis.unit, tick: historyAxis.tick }),
        series: PAGE_CASE_IDS.map((id): EChartsSeries => ({
          id,
          name: caseName(id),
          type: "line",
          z: id === CASE ? 3 : 2,
          showSymbol: false,
          symbol: "circle",
          symbolSize: pointSize(theme, "selected"),
          data: [...seriesOf(id)],
          endLabel: { show: true, distance: 6, formatter: shortCaseName(id), ...chartName(theme, id === CASE, id === CASE ? theme.ink : theme.muted) },
          lineStyle: chartLine(theme, id === CASE ? theme.primary : theme.aggregateGrey, id === CASE ? "focus" : "peer"),
          itemStyle: { color: id === CASE ? theme.primary : theme.aggregateGrey },
          ...(id === CASE
            ? {
                markPoint: {
                  data: lineMarks([years.indexOf(firstYear), valueIn(id, firstYear)], [years.indexOf(year), valueIn(id, year)], year, years.length, historyAxis)
                }
              }
            : {}),
          ...(id === CASE && shownBreaks.length > 0
            ? {
                markLine: {
                  silent: true,
                  symbol: "none",
                  data: shownBreaks.map(when => ({
                    xAxis: years.indexOf(when),
                    lineStyle: seriesBreak(theme),
                    label: { show: true, position: "insideStartTop", ...chartName(theme, false, theme.muted), formatter: t`nuovo modello` }
                  }))
                }
              }
            : {})
        }))
      },
      { notMerge: true }
    );
  };
  const renderHistoryTable = (): void => {
    const node = part(root, "[data-history-chart]");
    node.setAttribute(
      "aria-label",
      t`Euro di spesa nel carrello su 100 euro che l’azienda spende per te, dal ${years[0] ?? coverage.startYear} al ${year}, per stipendio basso, medio e alto. I valori sono nella tabella.`
    );
    fillScrollTable(
      part(root, "[data-history-caption]"),
      part(root, "[data-history-table]"),
      t`Euro di spesa nel carrello su 100 euro che l’azienda spende per te (spesa media). Calcolo del portale su dati Eurostat; (b) segna gli anni in cui Eurostat interrompe la serie perché cambia il modello di calcolo.`,
      `<tr><th scope="col">${t`Anno`}</th>${PAGE_CASE_IDS.map(id => `<th scope="col"${id === CASE ? ' class="is-italy"' : ""}>${escapeHtml(shortCaseName(id).replace(/^./u, letter => letter.toUpperCase()))}</th>`).join("")}</tr>`,
      [...years]
        .reverse()
        .map(
          when =>
            `<tr><th scope="row">${when}${breakYears.includes(when) ? " (b)" : ""}</th>${PAGE_CASE_IDS.map(id => {
              const point = valueIn(id, when);
              return cell(caseName(id), point === null ? t`n.d.` : tenthsEuro(point), id === CASE ? "is-italy" : "");
            }).join("")}</tr>`
        )
        .join("")
    );
  };

  // ---------------------------------------------------------------- 2. i carrelli
  // La barra di ogni carrello è il netto (uguale per tutti): il pieno blu è quello che arriva nel
  // carrello, il grigio del binario è IVA e accise. Cambia solo la larghezza del blu, che parte
  // sempre dallo zero: la pagina non si muove quando arrivano i dati.
  const renderCarts = (): void => {
    const figures = cartsFigures(t, locale, snapshot, CASE, year);
    if (figures === null) return;
    setLead(root, "carts-card-label", figures.answer.label);
    setLead(root, "carts-card-value", figures.answer.value);
    setLead(root, "carts-withheld", figures.withheld);
    const comparison = basketComparison(snapshot, CASE, year);
    for (const basket of BASKET_IDS) {
      const row = part(root, `[data-carts] [data-basket="${basket}"]`);
      const cart = comparison.carts.find(item => item.basket === basket);
      setLead(root, `carts-${basket}`, figures.values[basket] ?? t`n.d.`);
      const bar = part(row, ".bar-row-bar");
      const net = cart === undefined ? 0 : cart.goods + cart.consumptionTaxes;
      bar.style.width = cart === undefined || net <= 0 ? "0%" : `${((cart.goods / net) * 100).toFixed(2)}%`;
    }
    part(root, "[data-carts-method]").textContent =
      t`La spesa media usa la stima di IVA e accise del portale, il ${percent(comparison.carts.find(cart => cart.basket === "average")?.taxShare ?? 0)} della spesa nel ${year}; la benzina il prezzo medio dell’anno con e senza tasse; gli altri carrelli la sola IVA di legge.`;
    const columns = [t`Tasse sul prezzo`, t`Nel carrello`, t`IVA e accise`, t`Costo per 1\u00a0€`] as const;
    fillScrollTable(
      part(root, "[data-carts-caption]"),
      part(root, "[data-carts-table]"),
      t`Su 100\u00a0€ che l’azienda spende per te: ${caseName(CASE).toLowerCase()}, ${year}. Calcolo del portale su dati Eurostat e del Bollettino petrolifero della Commissione europea.`,
      `<tr><th scope="col">${t`Carrello`}</th>${columns.map(name => `<th scope="col">${name}</th>`).join("")}</tr>`,
      [
        ...comparison.carts.map(
          cart =>
            `<tr><th scope="row">${escapeHtml(journeyBasketName(t, cart.basket))} <small>${escapeHtml(basketDetail(cart.basket))}</small></th>${[
              percent(cart.taxShare),
              tenthsEuro(cart.goods),
              tenthsEuro(cart.consumptionTaxes),
              cents(cart.labourPerGoods)
            ]
              .map((item, index) => cell(columns[index] ?? "", item))
              .join("")}</tr>`
        ),
        ...comparison.missing.map(basket => `<tr><th scope="row">${escapeHtml(journeyBasketName(t, basket))}</th><td colspan="4">${t`n.d.`}</td></tr>`)
      ].join("")
    );
  };

  // ---------------------------------------------------------------- 3. un litro di benzina
  const litreFor = (row: EuroJourneyFuelYear): LitreBreakdown => litreBreakdown(row.petrol, averageRateInYear(snapshot.rates.vatStandard, row.year));
  const fuelYear = (): EuroJourneyFuelYear => {
    const stored = Number(root.dataset["journeyFuelYear"]);
    return fuelYears.find(item => item.year === stored) ?? must(fuelYears.at(-1), "ultimo anno dei carburanti");
  };
  const charts: { fuel: EChartsInstance<number> | null } = { fuel: null };
  const drawFuelChart = (selected: number): void => {
    const chart = charts.fuel;
    if (chart === null) return;
    const litres = fuelYears.map(litreFor);
    // L'anno scelto ha il filo del colore della selezione, le altre barre quello del fondo.
    const edge = (index: number): string => (fuelYears[index]?.year === selected ? theme.selected : theme.card);
    const thickness = barThickness(theme, chart.getWidth());
    const plot = plotOf(chart, theme.chart.inset.right);
    const litreScale = seriesScale(
      theme,
      litres.map(item => item.product + item.taxes),
      [],
      true,
      litreAxis,
      plot,
      false
    );
    chart.setOption(
      {
        animation: false,
        grid: chartGrid(theme),
        tooltip: {
          ...tooltipBase,
          formatter: (params: readonly EChartsAxisTooltipParams[]): string => {
            const index = params[0]?.dataIndex ?? 0;
            const item = litres[index];
            const when = fuelYears[index]?.year ?? 0;
            if (item === undefined) return "";
            return `<b>${when}</b><br>${t`Prezzo`}: <b>${cents(item.price)}</b><br>${dot(theme.aggregateGrey)}${t`Prodotto e distribuzione`}: ${cents(item.product)}<br>${dot(theme.primary)}${t`Accisa e IVA`}: ${cents(item.taxes)} (${percent(item.taxShare)})`;
          }
        },
        xAxis: categoryAxis(
          fuelYears.map(item => item.year),
          plot.width,
          true
        ),
        yAxis: valueAxis(theme, litreScale, { unit: litreAxis.unit, tick: litreAxis.tick }),
        series: [
          {
            id: "product",
            name: t`Prodotto e distribuzione`,
            type: "bar",
            stack: "litre",
            barMaxWidth: thickness,
            data: litres.map((item, index) => ({
              value: item.product,
              itemStyle: { color: theme.aggregateGrey, borderColor: edge(index), borderWidth: theme.chart.ring }
            }))
          },
          {
            id: "taxes",
            name: t`Accisa e IVA`,
            type: "bar",
            stack: "litre",
            barMaxWidth: thickness,
            data: litres.map((item, index) => ({
              value: item.taxes,
              itemStyle: {
                color: theme.primary,
                borderColor: edge(index),
                borderWidth: theme.chart.ring,
                borderRadius: barRadius(theme, item.taxes, "vertical")
              }
            }))
          }
        ]
      },
      { notMerge: true }
    );
  };
  const renderFuel = (): void => {
    const row = fuelYear();
    const litre = litreFor(row);
    // La risposta e la barra in cima alla scheda seguono l'anno toccato sul grafico dei dettagli.
    const figures = litreFigures(t, locale, row.year, litre);
    setLead(root, "litre-card-label", figures.answer.label);
    setLead(root, "litre-card-value", figures.answer.value);
    setLead(root, "litre-product", figures.product);
    setLead(root, "litre-taxes", figures.taxes);
    part(root, "[data-litre-taxes]").style.width = `${(litre.taxShare * 100).toFixed(2)}%`;
    part(root, "[data-fuel-aha]").textContent =
      t`Accisa ${cents(litre.excise)}, IVA ${cents(litre.vatOnProduct + litre.vatOnExcise)}: e ${cents(litre.vatOnExcise)} di quell’IVA si pagano sull’accisa, una tassa sulla tassa.`;
    const segments: readonly (readonly [string, string, number, string])[] = [
      ["journey-litre-product", "journey-litre-key-product", litre.product, t`Prodotto e distribuzione`],
      ["journey-litre-excise", "journey-litre-key-excise", litre.excise, t`Accisa`],
      ["journey-litre-vat", "journey-litre-key-vat", litre.vatOnProduct, t`IVA sul prodotto`],
      ["journey-litre-vat-excise", "journey-litre-key-vat-excise", litre.vatOnExcise, t`IVA sull’accisa`]
    ];
    part(root, "[data-litre]").innerHTML = `
      <div class="journey-litre-bar" role="img" aria-label="${escapeHtml(segments.map(([, , amount, label]) => `${label} ${cents(amount)}`).join(", "))}">
        ${segments.map(([bar, , amount]) => `<span class="${bar}" style="flex-grow:${amount.toFixed(4)}"></span>`).join("")}
      </div>
      <ul class="journey-litre-parts">${segments
        .map(([, key, amount, label]) => `<li class="${key}"><i aria-hidden="true"></i><span>${escapeHtml(label)}</span><b>${cents(amount)}</b></li>`)
        .join("")}</ul>`;
    const latest = snapshot.fuel.latest;
    const now = litreBreakdown(latest.petrol, must(rateOn(snapshot.rates.vatStandard, latest.date), "IVA ordinaria nella settimana del Bollettino"));
    part(root, "[data-fuel-readout]").innerHTML = readoutItem(
      t`Ultima settimana pubblicata, ${longDate(latest.date)}`,
      t`${cents(now.price)} al litro`,
      t`di cui ${cents(now.taxes)} di tasse`
    );
    const fuelChartNode = part(root, "[data-fuel-chart]");
    fuelChartNode.setAttribute("aria-label", t`Prezzo medio di un litro di benzina e tasse, anno per anno dal ${firstFuelYear}`);
    if (charts.fuel !== null) {
      fuelChartNode.setAttribute("aria-valuenow", String(row.year));
      fuelChartNode.setAttribute("aria-valuetext", t`${row.year}: ${cents(litre.taxes)} di tasse su ${cents(litre.price)} al litro`);
    }
    drawFuelChart(row.year);
    fillScrollTable(
      part(root, "[data-fuel-caption]"),
      part(root, "[data-fuel-table]"),
      t`Benzina, media delle settimane dell’anno, euro al litro. Accisa e IVA sull’accisa sono calcoli del portale.`,
      `<tr><th scope="col">${t`Anno`}</th><th scope="col">${t`Prezzo`}</th><th scope="col">${t`Senza tasse`}</th><th scope="col">${t`Accisa`}</th><th scope="col">${t`IVA`}</th><th scope="col">${t`Tasse sul prezzo`}</th></tr>`,
      [...fuelYears]
        .reverse()
        .map(item => {
          const point = litreFor(item);
          return `<tr${item.year === row.year ? ' class="is-highlight"' : ""}><th scope="row">${item.year}</th>${cell(t`Prezzo`, cents(point.price))}${cell(t`Senza tasse`, cents(point.product))}${cell(t`Accisa`, cents(point.excise))}${cell(t`IVA`, cents(point.vatOnProduct + point.vatOnExcise))}${cell(t`Tasse sul prezzo`, percent(point.taxShare))}</tr>`;
        })
        .join("")
    );
  };

  // ---------------------------------------------------------------- disegno e scelte
  if (value !== null) {
    renderCoins(value);
    renderReceipt(value);
    renderCalendar(value);
  }
  renderHistoryTable();
  whenOpen("#journey-coins-details", drawHistory);
  renderCarts();
  renderFuel();

  // Condividi, nei dettagli di ogni scheda: l'indirizzo della pagina, col sistema del telefono o
  // negli appunti. Un gestore solo, assegnato e non aggiunto: al cambio di tema la pagina si rimonta
  // sullo stesso nodo, e un secondo addEventListener farebbe scattare ogni tocco due volte.
  root.onclick = event => {
    const target = event.target instanceof Element ? event.target : null;
    const share = target?.closest("button[data-share]");
    if (share instanceof HTMLButtonElement) sharePage(window.location.href, share);
  };
  // Il grafico della benzina nasce quando il lettore apre i dettagli; un anno toccato cambia la
  // risposta e il litro in cima alla scheda.
  whenOpen("#journey-fuel-details", () => {
    charts.fuel = chartOn("[data-fuel-chart]");
    const chart = charts.fuel;
    if (chart === null) return;
    const pick = (index: number): void => {
      const picked = fuelYears[index]?.year;
      if (picked === undefined || picked === fuelYear().year) return;
      root.dataset["journeyFuelYear"] = String(picked);
      writeChoice(FUEL_YEAR_PARAM, picked === latestFuelYear ? null : String(picked));
      renderFuel();
    };
    chart.getZr().on("click", event => {
      pick(Math.round(chart.convertFromPixel({ xAxisIndex: 0 }, event.offsetX)));
    });
    // Da tastiera: il grafico è un solo stop di tabulazione, un cursore sugli anni.
    const node = part(root, "[data-fuel-chart]");
    node.tabIndex = 0;
    node.setAttribute("role", "slider");
    node.setAttribute("aria-orientation", "horizontal");
    node.setAttribute("aria-valuemin", String(firstFuelYear));
    node.setAttribute("aria-valuemax", String(latestFuelYear));
    node.onkeydown = event => {
      const index = fuelYears.findIndex(item => item.year === fuelYear().year);
      const next =
        event.key === "ArrowLeft" || event.key === "ArrowDown"
          ? Math.max(0, index - 1)
          : event.key === "ArrowRight" || event.key === "ArrowUp"
            ? Math.min(fuelYears.length - 1, index + 1)
            : event.key === "Home"
              ? 0
              : event.key === "End"
                ? fuelYears.length - 1
                : null;
      if (next === null) return;
      event.preventDefault();
      pick(next);
    };
    renderFuel();
  });
  // Un link con l'anno del litro apre i dettagli della benzina e porta alla scheda.
  if (sharedFuelYear) {
    mustBe(root.querySelector("#journey-fuel-details"), HTMLDetailsElement, "#journey-fuel-details").open = true;
    part(root, "#journey-fuel").scrollIntoView({ block: "start" });
  }
}

// La frase d'apertura, che sta nell'intestazione fuori dal nodo che il modulo riscrive. È già
// nell'HTML (scripts/build-leads.ts, dalla stessa euroJourneyLead di leads.ts): qui si riscrive
// solo se lo snapshot arrivato dice altro, così la pagina non si muove.
export function refreshEuroJourneyLead(snapshot: EuroJourneySnapshot, { t }: MountEuroJourneyOptions): void {
  const input = euroJourneyLeadInput(snapshot);
  if (input === null) return;
  const lead = euroJourneyLead(t, input);
  setLead(document, "euro-journey", lead.answer);
  setLead(document, "euro-journey-detail", lead.detail);
}
