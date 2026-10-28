// La scheda «In quali voci l’Italia spende più e meno dell’UE-27?» di /europa: un grafico a punti, una riga per
// funzione di spesa COFOG, l'Italia in blu, l’UE-27 in grigio, gli altri Stati chiari. Il modello
// puro (anno, righe, scarti, risposta, didascalia) sta in europe-spending-model.ts e lo usa anche
// scripts/build-leads.ts, che scrive risposta e didascalia nell'HTML: qui si riscrivono solo se
// cambiano, così alla prima resa non si muove niente (D33). La scheda arriva con import() da app.ts
// solo su /europa, accanto al confronto (europe.ts).
import { SPENDING_AGGREGATE, spendingCaption, spendingCardFigure, spendingComparison, spendingFormatters, spendingLead } from "./europe-spending-model.ts";
import type { SpendingComparison, SpendingDot, SpendingRow } from "./europe-spending-model.ts";
import { countryName, europeMetricNames } from "./europe-lead.ts";
import { decodeEuropeSnapshot } from "./europe-wire.ts";
import { siteTheme } from "./theme.ts";
import type { Theme } from "./theme.ts";
import {
  canvasFont,
  chartGrid,
  chartName,
  type ChartFont,
  chartTooltip,
  flaggedPoint,
  graphicFont,
  markedPoint,
  pointSize,
  valueAxis,
  valueScale,
  yearAxisLabel
} from "./chart-theme.ts";
import { echartsLibrary, echartsReady } from "./echarts.ts";
import type { EChartsGraphicCircle, EChartsGraphicText, EChartsInstance, EChartsScatterPoint } from "./echarts.ts";
import { must, mustBe } from "./errors.ts";
import { escapeHtml, numberFormat } from "./text.ts";
import { sharePage } from "./app/nav.ts";
import type { EuropeWireSnapshot, Translate } from "./types.ts";

export interface EuropeSpendingOptions {
  readonly t: Translate;
  readonly locale: string;
}

// Il punto toccato, nel tooltip a "item".
interface SpendingTooltipParam {
  readonly seriesIndex: number;
  readonly dataIndex: number;
}

// Dove sta, in altezza, ogni cosa di una riga, in parti della riga (--chart-dot-row, 30px): il centro
// del nome a 8px dalla cima (la linea di base a 12px), i punti e i valori a 21px. L'asse verticale va
// da 0 a 10, una unità per riga dall'alto, quindi la riga i ha i punti a i + DOT_Y. L'altezza del
// grafico la decide il foglio di stile (.europe-dots), con le stesse variabili.
const NAME_Y = 8 / 30;
const DOT_Y = 21 / 30;
// Lo spazio fra il pallino della chiave e il suo nome, nell'intestazione.
const LABEL_GAP = 6;

export function mountEuropeSpending(root: HTMLElement, wire: EuropeWireSnapshot, { t, locale }: EuropeSpendingOptions): () => void {
  const snapshot = decodeEuropeSnapshot(wire);
  const comparison = spendingComparison(snapshot);
  const el = (selector: string): HTMLElement => mustBe(root.querySelector(selector), HTMLElement, selector);
  if (!comparison) {
    root.querySelector("[data-spending-chart]")?.setAttribute("hidden", "");
    el("[data-spending-details]").textContent = t`I dati Eurostat della spesa per funzione non sono disponibili in questo momento.`;
    root.removeAttribute("aria-busy");
    return () => undefined;
  }
  const names = europeMetricNames(t);
  const format = spendingFormatters(locale);
  const whole = numberFormat(locale, { minimumFractionDigits: 0, maximumFractionDigits: 0 });
  const label = (geo: string): string => (geo === SPENDING_AGGREGATE ? t`UE-27` : countryName(locale, geo));
  const flagWords: Readonly<Record<string, string>> = {
    p: t`provvisorio`,
    b: t`interruzione di serie`,
    e: t`stimato`,
    c: t`riservato`,
    m: t`mancante`,
    d: t`definizione diversa`,
    u: t`bassa affidabilità`
  };
  const flagText = (code: string): string =>
    [...new Set(code.replaceAll(" ", ""))].map(flag => flagWords[flag] ?? `${t`Segnalazione Eurostat`}: ${flag}`).join(", ");

  // La risposta e la didascalia: le stesse funzioni di scripts/build-leads.ts, riscritte solo se
  // diverse da quelle già nell'HTML.
  const figure = spendingCardFigure(t, locale, comparison);
  const write = (name: string, value: string | undefined): void => {
    const node = root.querySelector(`[data-lead="${name}"]`);
    if (node && value !== undefined && node.textContent !== value) node.textContent = value;
  };
  write("europe-spending-card-label", figure?.label);
  write("europe-spending-card-value", figure?.value);
  write("europe-spending-caption", spendingCaption(t, comparison));
  // La frase d'apertura della pagina (fuori dalla scheda) è la risposta di questa scheda: come sulle
  // altre pagine, il codice la riscrive dallo snapshot appena arriva, se è diversa da quella scritta
  // nell'HTML da build-leads (uno snapshot più nuovo dell'HTML, per esempio).
  const lead = spendingLead(t, locale, comparison);
  for (const [name, value] of [
    ["europe", lead?.answer],
    ["europe-context", lead?.context]
  ] as const) {
    const node = document.querySelector(`[data-europe-lead] [data-lead="${name}"]`);
    if (node && value !== undefined && node.textContent !== value) node.textContent = value;
  }

  renderDetails(comparison);

  const box = el("[data-spending-chart]");
  box.setAttribute(
    "aria-label",
    t`Spesa pubblica per funzione in % del PIL nel ${comparison.year}: Italia, UE-27 e gli altri Stati. I valori sono nella tabella dei dettagli.`
  );
  let chart: EChartsInstance | null = null;
  // La misura dei testi dell'intestazione (dove va il pallino accanto a «Italia»): una tela sola per
  // montaggio.
  const measure = document.createElement("canvas").getContext("2d");
  const textWidth = (text: string, strong: boolean, theme: Theme): number => {
    if (!measure) return text.length * theme.chart.fontSize * 0.6;
    measure.font = canvasFont(theme, strong);
    return measure.measureText(text).width;
  };
  // I valori nelle due colonne: nudi, con un decimale; l'unità («% del PIL») sta una volta nell'intestazione.
  const tenths = numberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });

  // Il grafico a punti, con la geometria della tavola «Grafici più puliti» (theme.chart.dot): in alto la
  // riga delle intestazioni, con l'unità a sinistra e la chiave delle due colonne a destra («● Italia»,
  // «● UE-27»); poi una riga per voce, il nome sopra e i punti sotto; a destra due colonne di valori,
  // Italia e UE-27; in fondo i numeri dell'asse, nudi. Prima i valori stavano in pastiglie accanto ai
  // punti e si accavallavano («6,1% ◖●◗ 7,7%»): ora si leggono tutti, in colonna. L'Italia è il punto
  // più grande (11px), l’UE-27 9px, gli altri Stati 5px; vuoti i punti che la fonte segnala.
  function draw(target: EChartsInstance, data: SpendingComparison): void {
    const theme = siteTheme();
    const width = target.getWidth();
    if (width <= 0) return;
    const { dot } = theme.chart;
    const italySize = pointSize(theme, "selected");
    const aggregateSize = theme.chart.pointAggregate;
    const otherSize = pointSize(theme, "peer");
    // Le colonne dei valori, da destra: l’UE-27 sul bordo, l'Italia una colonna e uno stacco prima;
    // il disegno finisce uno stacco prima delle colonne e comincia dopo mezzo punto dell'Italia.
    const aggregateRight = width;
    const italyRight = width - dot.column - dot.columnGap;
    const plotLeft = Math.ceil(italySize / 2);
    const plotRight = italyRight - dot.column - dot.gap;
    const rows = data.rows.length;
    const maxValue = Math.max(...data.rows.flatMap(row => [row.italy.value, row.aggregate.value, ...row.others.map(other => other.value)]));
    // L'asse parte da zero (sono quote del PIL) e finisce su una tacca: 3 o 4 righe (0 10 20 30).
    const scale = valueScale(0, maxValue, true, "tick");
    // In pixel della tela: il centro del nome e quello dei punti (e dei valori) della riga index.
    const rowAt = (index: number, at: number): number => dot.head + (index + at) * dot.row;
    const strongName = chartName(theme, true);
    const quietName = chartName(theme, false, theme.muted);
    const italyPoints: EChartsScatterPoint[] = [];
    const aggregatePoints: EChartsScatterPoint[] = [];
    const otherPoints: EChartsScatterPoint[] = [];
    // Il testo del tooltip di ogni punto, nell'ordine delle serie: Italia, UE-27, altri Stati.
    const tips: string[][] = [[], [], []];
    const point = (dot: SpendingDot, y: number, size: number, color: string): EChartsScatterPoint =>
      dot.flag
        ? { value: [dot.value, y], ...flaggedPoint(theme, color, size - 1) }
        : { value: [dot.value, y], symbolSize: size, itemStyle: markedPoint(theme, color) };
    data.rows.forEach((row, index) => {
      const y = index + DOT_Y;
      italyPoints.push(point(row.italy, y, italySize, theme.italyBlue));
      aggregatePoints.push(point(row.aggregate, y, aggregateSize, theme.aggregateGrey));
      const tip = (item: SpendingDot): string =>
        `<b>${escapeHtml(label(item.geo))}</b><br>${escapeHtml(names[row.fn])}: ${escapeHtml(format.share(item.value))}${item.flag ? ` [${escapeHtml(flagText(item.flag))}]` : ""}`;
      must(tips[0], "tooltip dell'Italia").push(tip(row.italy));
      must(tips[1], "tooltip dell’UE-27").push(tip(row.aggregate));
      for (const other of row.others) {
        otherPoints.push(other.flag ? { value: [other.value, y], ...flaggedPoint(theme, theme.contextMark, otherSize) } : { value: [other.value, y] });
        must(tips[2], "tooltip degli altri Stati").push(tip(other));
      }
    });
    // Le scritte fuori dal disegno, in pixel della tela: l'intestazione e le due colonne dei valori.
    const headY = dot.head / 2;
    const italyHead = t`Italia`;
    const aggregateHead = t`UE-27`;
    const text = (id: string, value: string, x: number, y: number, align: string, font: ChartFont): EChartsGraphicText => ({
      type: "text",
      id,
      silent: true,
      x,
      y,
      style: { text: value, align, verticalAlign: "middle", ...graphicFont(font) }
    });
    const key = (id: string, x: number, size: number, color: string): EChartsGraphicCircle => ({
      type: "circle",
      id,
      silent: true,
      shape: { cx: x, cy: headY, r: size / 2 },
      style: { fill: color }
    });
    const graphic: (EChartsGraphicText | EChartsGraphicCircle)[] = [
      text("unit", t`% del PIL`, 0, headY, "left", quietName),
      key("key-italy", italyRight - textWidth(italyHead, true, theme) - LABEL_GAP - pointSize(theme, "focus") / 2, pointSize(theme, "focus"), theme.italyBlue),
      text("head-italy", italyHead, italyRight, headY, "right", strongName),
      key(
        "key-aggregate",
        aggregateRight - textWidth(aggregateHead, false, theme) - LABEL_GAP - pointSize(theme, "focus") / 2,
        pointSize(theme, "focus"),
        theme.aggregateGrey
      ),
      text("head-aggregate", aggregateHead, aggregateRight, headY, "right", quietName),
      ...data.rows.flatMap((row, index) => [
        text(`name-${index}`, names[row.fn], 0, rowAt(index, NAME_Y), "left", chartName(theme)),
        text(`italy-${index}`, tenths.format(row.italy.value), italyRight, rowAt(index, DOT_Y), "right", strongName),
        text(`aggregate-${index}`, tenths.format(row.aggregate.value), aggregateRight, rowAt(index, DOT_Y), "right", quietName)
      ])
    ];
    target.setOption(
      {
        animation: false,
        legend: { show: false },
        grid: chartGrid(theme, { left: plotLeft, right: width - plotRight, top: dot.head, bottom: dot.foot, containLabel: false }),
        graphic,
        tooltip: {
          ...chartTooltip(theme, "item"),
          formatter: (p: SpendingTooltipParam): string => tips[p.seriesIndex]?.[p.dataIndex] ?? ""
        },
        xAxis: {
          ...valueAxis(theme, scale, { unit: "", tick: value => whole.format(value) }),
          // I numeri dell'asse nudi, nella riga in fondo: lo zero allineato al bordo del disegno.
          axisLabel: {
            ...yearAxisLabel(theme),
            margin: (dot.foot - theme.chart.fontSize) / 2,
            alignMaxLabel: "center",
            formatter: (value: number): string => whole.format(value)
          }
        },
        yAxis: { type: "value", min: 0, max: rows, inverse: true, show: false },
        series: [
          // Le serie con un tooltip, nell'ordine di tips: Italia, UE-27, altri Stati.
          { type: "scatter", name: t`Italia`, z: 5, data: italyPoints },
          { type: "scatter", name: t`UE-27`, z: 4, data: aggregatePoints },
          {
            type: "scatter",
            name: t`Altri Stati UE`,
            z: 3,
            symbolSize: otherSize,
            itemStyle: { color: theme.contextMark },
            data: otherPoints
          }
        ]
      },
      true
    );
  }

  function renderDetails(data: SpendingComparison): void {
    const flagged = new Map<string, Set<string>>();
    const missing = new Set<string>();
    for (const row of data.rows) {
      for (const dot of [row.italy, row.aggregate, ...row.others])
        for (const code of [...new Set(dot.flag.replaceAll(" ", ""))]) {
          const geos = flagged.get(code) ?? new Set<string>();
          geos.add(dot.geo);
          flagged.set(code, geos);
        }
      for (const geo of row.missing) missing.add(geo);
    }
    const flagNote = [...flagged.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(
        ([code, geos]) =>
          t`Dati segnalati da Eurostat come «${flagText(code)}», disegnati vuoti: ${[...geos]
            .map(label)
            .sort((a, b) => a.localeCompare(b, locale))
            .join(", ")}.`
      )
      .join(" ");
    const missingNote = missing.size
      ? t`Senza dato nel ${data.year} per almeno una voce: ${[...missing]
          .map(label)
          .sort((a, b) => a.localeCompare(b, locale))
          .join(", ")}.`
      : "";
    const dataset = snapshot.source.datasets.find(source => source.id === "spending_PC_GDP");
    const longDate = (value: string): string => new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(new Date(value));
    const lang = locale.startsWith("it") ? "it" : "en";
    const rows = data.rows
      .map(
        (row: SpendingRow) =>
          `<tr><th scope="row">${escapeHtml(names[row.fn])}</th><td class="is-italy">${escapeHtml(format.share(row.italy.value))}</td><td>${escapeHtml(format.share(row.aggregate.value))}</td><td>${escapeHtml(format.gap(row.gap))}</td></tr>`
      )
      .join("");
    el("[data-spending-details]").innerHTML = `
      <div class="europe-table-scroll" tabindex="0" role="region" aria-label="${escapeHtml(t`Tabella dei valori, scorre se non entra`)}">
        <table class="europe-table europe-spending-table"><caption>${escapeHtml(t`Spesa pubblica in % del PIL, ${data.year}. Scarto: Italia meno UE-27, in punti, calcolo del portale.`)}</caption>
          <thead><tr><th scope="col">${escapeHtml(t`Voce`)}</th><th scope="col" class="is-italy">${escapeHtml(t`Italia`)}</th><th scope="col">${escapeHtml(t`UE-27`)}</th><th scope="col">${escapeHtml(t`Scarto`)}</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      ${flagNote || missingNote ? `<p class="europe-spending-note">${escapeHtml([flagNote, missingNote].filter(Boolean).join(" "))}</p>` : ""}
      <footer class="playground-foot"><div class="card-method-text">
        <p>${escapeHtml(t`Le quote sono la spesa totale delle amministrazioni pubbliche (amministrazioni centrali, regionali e locali, enti di previdenza) per funzione COFOG, in percentuale del prodotto interno lordo, come le pubblica Eurostat. Stesso anno per tutti i paesi: il ${data.year}, l’ultimo con tutte le voci per l’Italia e l’UE-27.`)}</p>
        <p>${escapeHtml(t`Lo scarto è la quota dell’Italia meno quella dell’UE-27, in punti percentuali di PIL: calcolo del portale sulle cifre pubblicate, con un decimale. Anche l’ordine delle voci è del portale e segue lo scarto.`)}</p>
        <p>${escapeHtml(t`L’UE-27 è il totale europeo pubblicato da Eurostat, non la media dei paesi, e comprende l’Italia. Una quota più alta non vuol dire spendere meglio o peggio: dipende anche da quanto è grande il PIL.`)}</p>
        <p>${escapeHtml(t`Protezione sociale comprende le pensioni; servizi pubblici generali comprende anche gli interessi sul debito. Le categorie COFOG non coincidono con le missioni del bilancio dello Stato.`)}</p>
      </div>
      <p>${escapeHtml(t`Fonte: Eurostat`)} · <a href="https://ec.europa.eu/eurostat/databrowser/view/gov_10a_exp/default/table?lang=${lang}" target="_blank" rel="noreferrer">gov_10a_exp <span aria-hidden="true">↗</span></a>${dataset ? ` · ${escapeHtml(t`aggiornato il ${longDate(dataset.updated)}`)}` : ""}</p>
      <button type="button" class="playground-share" data-share>${escapeHtml(t`Condividi`)}</button></footer>`;
  }

  // La scheda resta la stessa a ogni rimontaggio (cambio di tema): l'ascoltatore si stacca con la
  // pulizia, o dopo tre cambi di tema Condividi partiva tre volte. disposed ferma anche un grafico
  // chiesto da un montaggio già sostituito, che altrimenti nascerebbe nel riquadro del nuovo.
  const listeners = new AbortController();
  let disposed = false;
  root.addEventListener(
    "click",
    event => {
      const found = mustBe(event.target, Element, "bersaglio del clic nella scheda della spesa").closest("[data-share]");
      if (!(found instanceof HTMLButtonElement)) return;
      const url = new URL(window.location.href);
      url.hash = root.id;
      sharePage(url.href, found);
    },
    { signal: listeners.signal }
  );

  const start = (library: ReturnType<typeof echartsLibrary>): void => {
    if (disposed || !library || !box.isConnected) {
      if (!library) box.hidden = true;
      return;
    }
    chart = library.init(box, null, { renderer: "svg" });
    draw(chart, comparison);
  };
  const ready = echartsLibrary();
  if (ready) start(ready);
  else void echartsReady().then(start);
  // Le colonne dei valori stanno sul bordo destro: a ogni cambio di larghezza si ridisegna.
  let lastWidth = box.clientWidth;
  const resize = new ResizeObserver(() => {
    if (!box.isConnected || !chart) return;
    chart.resize();
    if (box.clientWidth !== lastWidth) {
      lastWidth = box.clientWidth;
      draw(chart, comparison);
    }
  });
  resize.observe(box);
  root.removeAttribute("aria-busy");
  if (window.location.hash === `#${root.id}`) root.scrollIntoView({ block: "start" });
  return () => {
    disposed = true;
    listeners.abort();
    resize.disconnect();
    chart?.dispose();
  };
}
