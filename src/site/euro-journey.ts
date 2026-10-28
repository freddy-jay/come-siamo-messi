// «Busta paga» (/viaggio-di-un-euro): su 100 euro che l'azienda spende per te, quanti arrivano sul
// tuo conto. Tre schede leggere (D38, «un grafico, un messaggio»): dove vanno i 100 euro con lo
// stipendio medio (sul conto, contributi dell'azienda, imposte sul reddito, contributi tuoi), come
// cambia con lo stipendio basso e alto, e com'era nel primo anno della serie. Le tre schede sono già
// intere nell'HTML (scripts/build-leads.ts scrive risposte, righe, didascalie e larghezze dallo
// snapshot): qui si riscrive solo quello che lo snapshot arrivato dice di diverso, e si riempie
// l'unico «Dettagli, metodo e fonte» di ogni scheda (lo scontrino in euro, la tabella dei tre
// stipendi, la serie dal 2002 col suo grafico, metodo, fonte, Condividi). Montato da app.ts su
// [data-euro-journey] con lo snapshot /data/euro-journey.json (Eurostat). I calcoli stanno in
// euro-journey-model.ts.
import {
  PAGE_CASE_IDS,
  PART_IDS,
  companyPerGross,
  euroJourneyLeadInput,
  journeyCaseName,
  journeyFigures,
  netSeries,
  per100,
  splitFor,
  type PageCaseId,
  type WageSplit
} from "./euro-journey-model.ts";
import { fillScrollTable, initChart, keepChartFitted } from "./chart-frame.ts";
import {
  axisLine,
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
import type { EuroJourneySnapshot, Translate } from "./types.ts";

// Quello che app.ts passa alla pagina.
export interface EuroJourneyData {
  readonly snapshot: EuroJourneySnapshot;
}

export interface MountEuroJourneyOptions {
  readonly t: Translate;
  readonly locale: string;
}

// Lo scontrino e la serie storica mettono in primo piano lo stipendio medio.
const CASE: PageCaseId = "average";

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

// Una larghezza scritta nell'HTML da build-leads (data-lead-width), con la stessa regola.
function setWidth(root: ParentNode, name: string, width: string): void {
  const node = part(root, `[data-lead-width="${name}"]`);
  if (node.style.width !== width) node.style.width = width;
}

export function mountEuroJourney(root: HTMLElement, data: EuroJourneyData, { t, locale }: MountEuroJourneyOptions): void {
  const { snapshot } = data;
  const { coverage } = snapshot;
  const year = coverage.latestYear;
  const theme = siteTheme();
  const mountId = String(Number(root.dataset["journeyMount"] ?? "0") + 1);
  root.dataset["journeyMount"] = mountId;
  // Il grafico del montaggio di prima (tema cambiato, libreria arrivata) si libera prima che i
  // dettagli si riscrivano e lo tolgano dalla pagina.
  root.querySelectorAll(".journey-chart").forEach(node => {
    echartsLibrary()?.getInstanceByDom(node)?.dispose();
  });

  // ---------------------------------------------------------------- formattatori
  // Una regola di decimali per grandezza: le quote su 100 dei dettagli con un decimale, gli euro interi.
  const integer = numberFormat(locale, { maximumFractionDigits: 0 });
  const oneDecimal = numberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const fullDate = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const euros = (value: number): string => `${integer.format(Math.round(value))}\u00a0€`;
  const share = (value: number, split: WageSplit): string => oneDecimal.format(per100(value, split));
  const longDate = (iso: string): string => {
    const date = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
    const text = fullDate.format(date);
    return locale.startsWith("it") && date.getUTCDate() === 1 ? text.replace(/^1 /, "1° ") : text;
  };
  const caseName = (id: PageCaseId): string => journeyCaseName(t, id);
  const shortCaseName = (id: PageCaseId): string => {
    switch (id) {
      case "low":
        return t`basso`;
      case "average":
        return t`medio`;
      case "high":
        return t`alto`;
      default:
        return assertNever(id, "shortCaseName");
    }
  };

  // ---------------------------------------------------------------- le tre schede
  // Già nell'HTML: risposte, cifre, didascalie e larghezze si toccano solo se lo snapshot arrivato
  // dice altro da quello che build-leads ha scritto.
  const figures = journeyFigures(t, locale, snapshot);
  for (const [name, figure] of [
    ["split-card", figures.split.answer],
    ["wages-card", figures.wages.answer],
    ["then-card", figures.then.answer]
  ] as const) {
    setLead(root, `${name}-label`, figure.label);
    setLead(root, `${name}-value`, figure.value);
  }
  for (const id of PART_IDS) {
    setLead(root, `split-${id}`, figures.split.parts[id].value);
    setWidth(root, `split-bar-${id}`, figures.split.parts[id].width);
  }
  setLead(root, "split-caption", figures.split.caption);
  for (const id of PAGE_CASE_IDS) {
    setLead(root, `wages-${id}`, figures.wages.rows[id].value);
    setLead(root, `wages-gross-${id}`, figures.wages.rows[id].gross);
    setWidth(root, `wages-bar-${id}`, figures.wages.rows[id].width);
    setLead(root, `then-${id}`, figures.then.rows[id].value);
    setWidth(root, `then-from-${id}`, figures.then.rows[id].from);
    setWidth(root, `then-to-${id}`, figures.then.rows[id].to);
  }
  setLead(root, "wages-caption", figures.wages.caption);
  setLead(root, "then-first", figures.then.first);
  setLead(root, "then-last", figures.then.last);
  setLead(root, "then-caption", figures.then.caption);

  // ---------------------------------------------------------------- fonti
  const dataset = (id: string): string => {
    const found = snapshot.source.datasets.find(item => item.id === id);
    return found ? `<a href="${escapeHtml(found.apiUrl)}" target="_blank" rel="noreferrer">${escapeHtml(found.code)} ↗</a>` : "";
  };
  const retrieved = t`dati letti il ${longDate(snapshot.source.retrievedAt)}`;
  const source = t`Fonte: Eurostat, ${dataset("earnings")}; ${retrieved}.`;
  const breakYears = coverage.breakYears;
  const firstBreak = must(breakYears[0], "prima interruzione di serie");
  const breakSentence =
    breakYears.length === 1
      ? t`Eurostat segnala il ${firstBreak} come interruzione di serie.`
      : t`Eurostat segnala come interruzioni di serie gli anni ${breakYears.join(", ")}.`;

  // Un solo «Dettagli, metodo e fonte» per scheda (D38): le cifre di contorno, le tabelle, il
  // metodo, la fonte con il codice del dataset e il giorno della lettura, Condividi.
  const foot = (method: string): string =>
    `<footer class="playground-foot"><div class="card-method-text">${method}</div><p>${source}</p><button type="button" class="playground-share" data-share>${t`Condividi`}</button></footer>`;
  // La tabella scorre dentro la sua scatola (D32): una regione con il nome, raggiungibile da tastiera.
  const tableBlock = (name: string, label: string): string =>
    `<p class="scroll-table-caption" aria-hidden="true" data-${name}-caption></p><div class="europe-table-scroll journey-table" tabindex="0" role="region" aria-label="${escapeHtml(label)}" data-${name}-table></div>`;
  const cell = (label: string, value: string, className = ""): string =>
    `<td data-label="${escapeHtml(label)}"${className ? ` class="${className}"` : ""}>${value}</td>`;

  // ---------------------------------------------------------------- 1. dove vanno i 100 euro
  const average = splitFor(snapshot, CASE, year);
  const receiptRow = (label: string, amount: string, value: number, kind: "is-total" | "is-minus" | "is-plus" | "is-sum"): string =>
    `<tr class="${kind}"><th scope="row">${escapeHtml(label)}</th><td>${amount}</td><td>${share(value, average)}</td></tr>`;
  const hasTransfers = average.transfers >= 0.5;
  part(root, "[data-split-details]").innerHTML = `
    <p class="card-method-text">${t`I contributi, i tuoi e quelli dell’azienda, non spariscono: servono soprattutto a pagare le pensioni di oggi e costruiscono il tuo diritto alla pensione di domani. Le imposte pagano i servizi pubblici.`}</p>
    <div class="playground-readout"><div><span>${t`Per 100 euro di lordo in busta paga`}</span><b>${t`${integer.format(companyPerGross(average))}\u00a0euro`}</b><small>${t`è quanto spende l’azienda: il tuo lordo più i contributi che versa lei`}</small></div></div>
    <table class="journey-receipt">
      <caption>${t`La busta paga dello stipendio medio nel ${year}, euro l’anno`}</caption>
      <thead><tr><th scope="col">${t`Voce`}</th><th scope="col">${t`Euro l’anno`}</th><th scope="col">${t`Su 100\u00a0€`}</th></tr></thead>
      <tbody>${[
        receiptRow(t`Quello che l’azienda spende per te`, euros(average.labourCost), average.labourCost, "is-total"),
        receiptRow(t`Contributi pagati dall’azienda`, `−${euros(average.employerContributions)}`, average.employerContributions, "is-minus"),
        receiptRow(t`Il tuo lordo in busta paga`, euros(average.gross), average.gross, "is-sum"),
        receiptRow(t`Contributi pagati da te`, `−${euros(average.employeeContributions)}`, average.employeeContributions, "is-minus"),
        receiptRow(t`Imposte sul reddito`, `−${euros(average.incomeTax)}`, average.incomeTax, "is-minus"),
        ...(hasTransfers ? [receiptRow(t`Trasferimenti`, `+${euros(average.transfers)}`, average.transfers, "is-plus")] : []),
        receiptRow(t`Sul tuo conto`, euros(average.net), average.net, "is-sum")
      ].join("")}</tbody>
    </table>
    ${hasTransfers ? `<p class="journey-receipt-note">${t`Trasferimenti: la parte del netto pubblicato che Eurostat non attribuisce a stipendio, contributi o imposte.`}</p>` : ""}
    ${foot(
      `<p>${t`I 100 euro sono tutto quello che l’azienda spende per te: il tuo stipendio lordo più i contributi che versa lei (per Eurostat è il costo del lavoro). Lordo, contributi a carico del lavoratore, imposte sul reddito e netto sono di Eurostat (${dataset("earnings")}): il modello fiscale con cui la Commissione europea confronta i paesi. I contributi che versa l’azienda sono la differenza fra quel costo e il lordo. Verifica: il cuneo fiscale ricalcolato dal portale coincide con quello pubblicato da Eurostat (${dataset("taxWedge")}).`}</p>
      <p>${t`Le quote su 100 sono un calcolo del portale. Quello che arriva sul conto si arrotonda all’intero; contributi e imposte si dividono il resto, ognuno a meno di un punto dalla sua quota vera, così le righe fanno 100. Nello scontrino hanno un decimale.`}</p>`
    )}`;

  // ---------------------------------------------------------------- 2. dipende da quanto guadagni
  part(root, "[data-wages-details]").innerHTML = `
    ${tableBlock("wages", t`Tabella dei tre stipendi`)}
    ${foot(
      `<p>${t`Eurostat segue tre lavoratori single senza figli: con lo stipendio basso (il 67% del medio), con quello medio e con quello alto (il 167%). Lo stipendio medio è il lordo medio di chi lavora nell’industria e nei servizi (le sezioni da B a N della classificazione NACE; fino al 2007 da C a K). I contributi sono quasi una quota fissa del lordo; le imposte sul reddito crescono più che in proporzione, perché l’IRPEF ha aliquote che salgono per scaglioni.`}</p>
      <p>${t`Eurostat pubblica anche una famiglia con due figli, ma gli assegni per i figli non vengono da quello che spende l’azienda: sugli stessi 100 euro la sua risposta non si confronta con le altre, e qui non c’è.`}</p>`
    )}`;
  const wageColumns = [t`Lordo l’anno`, t`L’azienda spende`, t`Contributi`, t`Imposte`, t`Sul conto`] as const;
  fillScrollTable(
    part(root, "[data-wages-caption]"),
    part(root, "[data-wages-table]"),
    t`${year}: euro l’anno, poi su 100 euro che l’azienda spende per te (contributi dell’azienda e tuoi insieme). Le quote sono un calcolo del portale su dati Eurostat.`,
    `<tr><th scope="col">${t`Stipendio`}</th>${wageColumns.map(name => `<th scope="col">${name}</th>`).join("")}</tr>`,
    PAGE_CASE_IDS.map(id => {
      const split = splitFor(snapshot, id, year);
      const values = [
        euros(split.gross),
        euros(split.labourCost),
        share(split.employerContributions + split.employeeContributions, split),
        share(split.incomeTax, split),
        share(split.net, split)
      ];
      return `<tr${id === CASE ? ' class="is-highlight"' : ""}><th scope="row">${escapeHtml(caseName(id))}</th>${values.map((value, index) => cell(wageColumns[index] ?? "", value)).join("")}</tr>`;
    }).join("")
  );

  // ---------------------------------------------------------------- 3. com'era nel primo anno
  part(root, "[data-then-details]").innerHTML = `
    <h3 class="card-details-title">${t`Dal ${coverage.startYear} a oggi`}</h3>
    <div class="analysis-echart journey-chart" data-history-chart role="img"></div>
    ${tableBlock("history", t`Tabella: euro sul conto su 100, anno per anno`)}
    ${foot(
      `<p>${t`I tre profili sono ridefiniti ogni anno sul salario medio di quell’anno: lo stipendio basso del ${coverage.startYear} e quello di oggi stanno nello stesso punto della scala dei salari, non sono la stessa cifra in euro.`}</p>
      <p>${t`Fino al 2023 le stime sono dell’OCSE, dal 2024 del Centro comune di ricerca della Commissione (EUROMOD): ${breakSentence} Sul grafico ogni interruzione è una linea tratteggiata, e il confronto con il ${coverage.startYear} la attraversa.`}</p>`
    )}`;

  // I sorgenti e il JSON della pagina, in fondo.
  part(root, "[data-sources]").innerHTML = `
    <div class="tax-sources">
      <strong>Eurostat</strong>
      <p>${t`Dati acquisiti il ${longDate(snapshot.source.retrievedAt)}. Non sono dati BDAP: Eurostat è una fonte esterna dichiarata.`}</p>
      <a href="/data/euro-journey.json" download>${t`Scarica i dati della pagina (JSON)`} ↓</a>
    </div>`;

  // ---------------------------------------------------------------- il grafico dei dettagli
  // Il grafico sta nei dettagli: nasce quando il lettore li apre (chiusi non hanno larghezza, ed
  // ECharts misurerebbe zero). Se la libreria non arriva, al suo posto resta una frase che manda
  // alla tabella.
  const series = new Map(PAGE_CASE_IDS.map(id => [id, netSeries(snapshot, id)]));
  const seriesOf = (id: PageCaseId): readonly (number | null)[] => must(series.get(id), `serie ${id}`).map(point => point.value);
  const years = must(series.get(CASE), "serie dello stipendio medio").map(point => point.year);
  const valueIn = (id: PageCaseId, when: number): number | null => seriesOf(id)[years.indexOf(when)] ?? null;
  const shownBreaks = breakYears.filter(when => years.includes(when));
  const historyAxis: ValueAxisFormat = { unit: t`€ su 100`, tick: value => integer.format(value), value: value => oneDecimal.format(value) };
  const tenths = (value: number): string => oneDecimal.format(value);
  const dot = (color: string): string => `<i class="journey-dot" style="--dot:${color}" aria-hidden="true"></i>`;

  const drawHistory = (): void => {
    const node = part(root, "[data-history-chart]");
    const chart: EChartsInstance<number> | null = initChart<number>(node);
    if (chart === null) {
      if (!echartsFailed()) return;
      node.innerHTML = `<p class="playground-empty">${t`Il grafico non è disponibile: i valori sono nella tabella qui sotto.`}</p>`;
      node.classList.add("is-empty");
      return;
    }
    keepChartFitted(chart, node);
    const firstYear = must(years[0], "primo anno");
    // Il disegno stimato prima che ECharts lo disponga: la tela meno tacche, margini e anni.
    const right = 56;
    const plot: PlotSize = {
      width: Math.max(0, chart.getWidth() - right - 2 * theme.chart.labelGap - theme.chart.fontSize * 2),
      height: Math.max(0, chart.getHeight() - theme.chart.inset.top - 2 * theme.chart.labelGap - theme.chart.fontSize)
    };
    const shown = yearLabels(
      theme,
      years.map((when, index) => ({ year: when, at: index / Math.max(1, years.length - 1) })),
      plot.width
    );
    const xAxis: EChartsAxis = {
      type: "category",
      data: years.map(String),
      boundaryGap: false,
      axisLine: axisLine(theme),
      axisTick: { show: false },
      axisLabel: { ...yearAxisLabel(theme), interval: (index: number): boolean => shown.has(index) }
    };
    const values = PAGE_CASE_IDS.flatMap(id => seriesOf(id).filter((point): point is number => point !== null));
    const scale = seriesScale(theme, seriesOf(CASE), values, true, historyAxis, plot);
    // Il primo anno scritto sotto il suo punto, l'ultimo «anno · valore» sopra (chart-theme.ts).
    const firstValue = valueIn(CASE, firstYear);
    const lastValue = valueIn(CASE, year);
    const marks: readonly EChartsMarkPointItem[] = [
      ...(firstValue === null ? [] : [{ coord: [0, firstValue] as const, symbol: "circle", symbolSize: 0, label: firstValueLabel(theme, tenths(firstValue)) }]),
      ...(lastValue === null
        ? []
        : [
            {
              coord: [years.indexOf(year), lastValue] as const,
              symbol: "circle",
              symbolSize: pointSize(theme, "selected"),
              itemStyle: selectedPoint(theme),
              label: pickedLabel(theme, `${year} · ${tenths(lastValue)}`, labelAlign(years.indexOf(year) / Math.max(1, years.length - 1)))
            }
          ])
    ];
    chart.setOption(
      {
        animation: false,
        grid: chartGrid(theme, { right }),
        tooltip: {
          ...chartTooltip(theme, "axis"),
          formatter: (params: readonly EChartsAxisTooltipParams[]): string => {
            const index = params[0]?.dataIndex ?? 0;
            return `<b>${years[index] ?? ""}</b><br>${PAGE_CASE_IDS.map(id => {
              const point = seriesOf(id)[index];
              return `${dot(id === CASE ? theme.primary : theme.aggregateGrey)}${escapeHtml(caseName(id))}: <b>${point === null || point === undefined ? t`n.d.` : tenths(point)}</b>`;
            }).join("<br>")}`;
          }
        },
        xAxis,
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
          ...(id === CASE ? { markPoint: { data: marks } } : {}),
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

  part(root, "[data-history-chart]").setAttribute(
    "aria-label",
    t`Euro che arrivano sul conto su 100 euro che l’azienda spende per te, dal ${years[0] ?? coverage.startYear} al ${year}, per stipendio basso, medio e alto. I valori sono nella tabella.`
  );
  fillScrollTable(
    part(root, "[data-history-caption]"),
    part(root, "[data-history-table]"),
    t`Euro che arrivano sul conto su 100 euro che l’azienda spende per te: calcolo del portale su dati Eurostat; (b) segna gli anni in cui Eurostat interrompe la serie perché cambia il modello di calcolo.`,
    `<tr><th scope="col">${t`Anno`}</th>${PAGE_CASE_IDS.map(id => `<th scope="col"${id === CASE ? ' class="is-italy"' : ""}>${escapeHtml(caseName(id))}</th>`).join("")}</tr>`,
    [...years]
      .reverse()
      .map(
        when =>
          `<tr><th scope="row">${when}${breakYears.includes(when) ? " (b)" : ""}</th>${PAGE_CASE_IDS.map(id => {
            const point = valueIn(id, when);
            return cell(caseName(id), point === null ? t`n.d.` : tenths(point), id === CASE ? "is-italy" : "");
          }).join("")}</tr>`
      )
      .join("")
  );

  // Sul telefono le due tabelle dei dettagli scorrono di lato: data-more accende la sfumatura sul
  // bordo destro finché c'è altro da vedere (D32), come su /europa e /lavoro. L'osservatore sta sul
  // nodo, che si riscrive a ogni montaggio, così un cambio di tema non lascia ascoltatori.
  root.querySelectorAll<HTMLElement>(".journey-table").forEach(box => {
    const edge = (): void => {
      box.toggleAttribute("data-more", box.scrollLeft + box.clientWidth < box.scrollWidth - 1);
    };
    box.addEventListener("scroll", edge, { passive: true });
    new ResizeObserver(edge).observe(box);
  });

  const details = mustBe(root.querySelector("#journey-then-details"), HTMLDetailsElement, "#journey-then-details");
  if (details.open) drawHistory();
  else {
    const first = (): void => {
      // I dettagli restano quando la pagina si rimonta (tema, libreria arrivata): un ascoltatore di un
      // montaggio vecchio si toglie, altrimenti due grafici nascerebbero sullo stesso nodo.
      if (root.dataset["journeyMount"] !== mountId) {
        details.removeEventListener("toggle", first);
        return;
      }
      if (!details.open) return;
      details.removeEventListener("toggle", first);
      drawHistory();
    };
    details.addEventListener("toggle", first);
  }

  // Condividi, nei dettagli di ogni scheda: l'indirizzo della pagina, col sistema del telefono o
  // negli appunti. Un gestore solo, assegnato e non aggiunto: al cambio di tema la pagina si rimonta
  // sullo stesso nodo, e un secondo addEventListener farebbe scattare ogni tocco due volte.
  root.onclick = event => {
    const target = event.target instanceof Element ? event.target : null;
    const button = target?.closest("button[data-share]");
    if (button instanceof HTMLButtonElement) sharePage(window.location.href, button);
  };
}

// La frase d'apertura, che sta nell'intestazione fuori dal nodo che il modulo riscrive. È già
// nell'HTML (scripts/build-leads.ts, dalla stessa euroJourneyLead di leads.ts): qui si riscrive
// solo se lo snapshot arrivato dice altro, così la pagina non si muove.
export function refreshEuroJourneyLead(snapshot: EuroJourneySnapshot, { t }: MountEuroJourneyOptions): void {
  const lead = euroJourneyLead(t, euroJourneyLeadInput(snapshot));
  setLead(document, "euro-journey", lead.answer);
  setLead(document, "euro-journey-detail", lead.detail);
}
