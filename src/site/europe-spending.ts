// La scheda «Dove spendiamo più e meno degli altri?» di /europa: un grafico a punti, una riga per
// funzione di spesa COFOG, l'Italia in blu, la UE-27 in grigio, gli altri Stati chiari. Il modello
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
  axisLine,
  axisTicks,
  canvasFont,
  chartGrid,
  chartName,
  chartTooltip,
  flaggedPoint,
  gridLines,
  markedPoint,
  pointSize,
  labelChip
} from "./chart-theme.ts";
import { echartsLibrary, echartsReady } from "./echarts.ts";
import type { EChartsInstance, EChartsLabel, EChartsScatterPoint } from "./echarts.ts";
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

// Dove sta, in altezza, ogni cosa di una riga: il nome in alto, i punti sotto. L'asse verticale va
// da 0 a 10 (una unità per riga, dall'alto), quindi la riga i ha il nome a i + NAME_Y e i punti a
// i + DOT_Y. L'altezza della riga in pixel la decide il foglio di stile (.europe-dots).
const NAME_Y = 0.3;
const DOT_Y = 0.72;
// Lo spazio fra un punto e la sua etichetta, e fra due etichette sulla stessa riga.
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
  // La misura dei testi per decidere da che parte va un'etichetta: una tela sola per montaggio.
  const measure = document.createElement("canvas").getContext("2d");
  const textWidth = (text: string, strong: boolean, theme: Theme): number => {
    if (!measure) return text.length * theme.chart.fontSize * 0.6;
    measure.font = canvasFont(theme, strong);
    return measure.measureText(text).width;
  };

  // Le righe in ordine (la voce più sopra la UE-27 in cima), e per ogni riga la posizione delle due
  // etichette: quella del punto più a destra va a destra; quella del punto più a sinistra a sinistra,
  // se c'è posto, altrimenti tutte e due a destra, nell'ordine dei punti («1,3%  1,5%»). Nella prima riga le etichette
  // portano anche il nome (Italia, UE-27): è la legenda, scritta sul grafico.
  function draw(target: EChartsInstance, data: SpendingComparison): void {
    const theme = siteTheme();
    const width = target.getWidth();
    if (width <= 0) return;
    const grid = chartGrid(theme, { left: 0, right: 8, top: 0, bottom: 26, containLabel: false });
    const left = 0,
      right = 8;
    const plotWidth = width - left - right;
    const maxValue = Math.max(...data.rows.flatMap(row => [row.italy.value, row.aggregate.value, ...row.others.map(other => other.value)]));
    // L'asse parte da zero (sono quote del PIL) e arriva al primo multiplo di 5 sopra il massimo.
    const axisMax = Math.max(5, Math.ceil(maxValue / 5) * 5);
    const x = (value: number): number => left + (value / axisMax) * plotWidth;
    const italySize = pointSize(theme, "selected");
    // La UE-27 ha la misura dell'Italia: col filo del fondo un punto più piccolo spariva fra i chiari.
    const aggregateSize = pointSize(theme, "selected");
    const otherSize = pointSize(theme, "peer");
    const strongName = chartName(theme, true);
    const quietName = chartName(theme, false, theme.muted);
    const italyPoints: EChartsScatterPoint[] = [];
    const aggregatePoints: EChartsScatterPoint[] = [];
    // Il testo del tooltip di ogni punto, nell'ordine delle serie: Italia, UE-27, altri Stati.
    const tips: string[][] = [[], [], []];
    const otherPoints: EChartsScatterPoint[] = [];
    // Sul telefono (grafico sotto --chart-narrow) i punti chiari di una riga stanno in pochi pixel e
    // finivano sotto le cifre: lì le due cifre vanno insieme fuori dalla nuvola, a destra del punto più
    // alto della riga (o a sinistra del più basso), su un punto invisibile. Se non c'è posto né di qua
    // né di là (la protezione sociale, che occupa quasi tutto l'asse) restano accanto ai loro punti.
    const narrow = width < theme.chart.narrow;
    const outsidePoints: EChartsScatterPoint[] = [];
    data.rows.forEach((row, index) => {
      const y = index + DOT_Y;
      const first = index === 0;
      const italyText = first ? t`Italia ${format.share(row.italy.value)}` : format.share(row.italy.value);
      const aggregateText = first ? t`UE-27 ${format.share(row.aggregate.value)}` : format.share(row.aggregate.value);
      const italyHigh = row.italy.value >= row.aggregate.value;
      const high = italyHigh
        ? { text: italyText, strong: true, size: italySize, value: row.italy.value }
        : { text: aggregateText, strong: false, size: aggregateSize, value: row.aggregate.value };
      const low = italyHigh
        ? { text: aggregateText, strong: false, size: aggregateSize, value: row.aggregate.value }
        : { text: italyText, strong: true, size: italySize, value: row.italy.value };
      // La pastiglia sotto l'etichetta copre i punti chiari e il binario che le passano dietro: col solo
      // filo intorno alle lettere un punto fra due cifre faceva leggere «6;1%». La sua imbottitura conta
      // nella larghezza.
      const chip = labelChip(theme);
      const pad = 2 * (chip.padding[1] ?? 0);
      const lowFitsLeft = x(low.value) - low.size / 2 - LABEL_GAP - pad - textWidth(low.text, low.strong, theme) >= 0;
      const highFitsRight = x(high.value) + high.size / 2 + LABEL_GAP + pad + textWidth(high.text, high.strong, theme) <= width;
      const style = (strong: boolean): string => (strong ? "it" : "eu");
      const rich = { it: { ...strongName }, eu: { ...quietName } };
      const single = (text: string, strong: boolean, position: string): EChartsLabel => ({
        show: true,
        position,
        distance: LABEL_GAP,
        formatter: `{${style(strong)}|${text}}`,
        rich,
        ...chip
      });
      const both = (position: string, order: readonly (typeof high)[]): EChartsLabel => ({
        show: true,
        position,
        distance: LABEL_GAP,
        formatter: order.map(part => `{${style(part.strong)}|${part.text}}`).join(`{eu|  }`),
        rich,
        ...chip
      });
      // Tre casi: le due etichette ai due lati; tutte e due a destra del punto più alto; tutte e due
      // a sinistra del più basso, quando a destra non c'è posto.
      let highLabel: EChartsLabel | undefined;
      let lowLabel: EChartsLabel | undefined;
      const cloud = [row.italy.value, row.aggregate.value, ...row.others.map(other => other.value)];
      const cloudMax = Math.max(...cloud),
        cloudMin = Math.min(...cloud);
      const pairWidth = textWidth(low.text, low.strong, theme) + textWidth(high.text, high.strong, theme) + textWidth("  ", false, theme) + pad;
      const edge = italySize / 2 + LABEL_GAP;
      const outsideRight = narrow && x(cloudMax) + edge + pairWidth <= width;
      const outsideLeft = narrow && !outsideRight && x(cloudMin) - edge - pairWidth >= 0;
      if (outsideRight || outsideLeft) {
        outsidePoints.push({
          value: [outsideRight ? cloudMax : cloudMin, y],
          label: { ...both(outsideRight ? "right" : "left", [low, high]), distance: edge }
        });
      } else if (highFitsRight && lowFitsLeft) {
        highLabel = single(high.text, high.strong, "right");
        lowLabel = single(low.text, low.strong, "left");
      } else if (highFitsRight) {
        highLabel = both("right", [low, high]);
      } else {
        lowLabel = both("left", [low, high]);
      }
      italyPoints.push({
        value: [row.italy.value, y],
        symbolSize: italySize,
        itemStyle: markedPoint(theme, theme.italyBlue),
        label: italyHigh ? highLabel : lowLabel
      });
      aggregatePoints.push({
        value: [row.aggregate.value, y],
        symbolSize: aggregateSize,
        itemStyle: markedPoint(theme, theme.aggregateGrey),
        label: italyHigh ? lowLabel : highLabel
      });
      const tip = (dot: SpendingDot): string =>
        `<b>${escapeHtml(label(dot.geo))}</b><br>${escapeHtml(names[row.fn])}: ${escapeHtml(format.share(dot.value))}${dot.flag ? ` [${escapeHtml(flagText(dot.flag))}]` : ""}`;
      must(tips[0], "tooltip dell'Italia").push(tip(row.italy));
      must(tips[1], "tooltip della UE-27").push(tip(row.aggregate));
      for (const other of row.others) {
        otherPoints.push(other.flag ? { value: [other.value, y], ...flaggedPoint(theme, theme.contextMark, otherSize) } : { value: [other.value, y] });
        must(tips[2], "tooltip degli altri Stati").push(tip(other));
      }
    });
    target.setOption(
      {
        animation: false,
        legend: { show: false },
        grid,
        tooltip: {
          ...chartTooltip(theme, "item"),
          formatter: (p: SpendingTooltipParam): string => tips[p.seriesIndex]?.[p.dataIndex] ?? ""
        },
        xAxis: {
          type: "value",
          min: 0,
          max: axisMax,
          splitNumber: 3,
          axisLine: axisLine(theme),
          axisTick: { show: false },
          axisLabel: { ...axisTicks(theme), formatter: (value: number): string => `${whole.format(value)}%` },
          splitLine: gridLines(theme)
        },
        yAxis: { type: "value", min: 0, max: data.rows.length, inverse: true, show: false },
        series: [
          // Prima le serie con un tooltip (Italia, UE-27, altri Stati: l'ordine di tips), poi i nomi.
          { type: "scatter", name: t`Italia`, z: 5, data: italyPoints },
          { type: "scatter", name: t`UE-27`, z: 4, data: aggregatePoints },
          {
            type: "scatter",
            name: t`Altri Stati UE`,
            z: 3,
            symbolSize: otherSize,
            itemStyle: { color: theme.contextMark },
            data: otherPoints
          },
          // I nomi delle voci, sopra la loro riga.
          {
            type: "scatter",
            silent: true,
            symbolSize: 0,
            data: data.rows.map((row, index) => ({ value: [0, index + NAME_Y], name: names[row.fn] })),
            label: { show: true, position: "right", distance: 0, formatter: "{b}", ...chartName(theme) }
          },
          // Le cifre portate fuori dalla nuvola, sul telefono: punti che non si disegnano.
          { type: "scatter", silent: true, z: 6, symbolSize: 0, data: outsidePoints }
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
        <p>${escapeHtml(t`Le quote sono la spesa totale delle amministrazioni pubbliche (amministrazioni centrali, regionali e locali, enti di previdenza) per funzione COFOG, in percentuale del prodotto interno lordo, come le pubblica Eurostat. Stesso anno per tutti i paesi: il ${data.year}, l’ultimo con tutte le voci per l’Italia e la UE-27.`)}</p>
        <p>${escapeHtml(t`Lo scarto è la quota dell’Italia meno quella della UE-27, in punti percentuali di PIL: calcolo del portale sulle cifre pubblicate, con un decimale. Anche l’ordine delle voci è del portale e segue lo scarto.`)}</p>
        <p>${escapeHtml(t`La UE-27 è il totale europeo pubblicato da Eurostat, non la media dei paesi, e comprende l’Italia. Una quota più alta non vuol dire spendere meglio o peggio: dipende anche da quanto è grande il PIL.`)}</p>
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
  // Le etichette scelgono il loro lato sulla larghezza del grafico: a ogni cambio di misura si ridisegna.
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
