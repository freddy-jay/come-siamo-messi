// Pagina della ricchezza delle famiglie (Banca d'Italia, conti distributivi DWA): terza
// fonte esterna dichiarata del portale, accanto a ISTAT ed Eurostat. Le soglie dei decili
// sono pubblicate dalla fonte; la posizione fra due soglie e' una stima del portale.

import { type AppContext, playground } from "../context.ts";
import { must } from "../errors.ts";
import type {
  PlaygroundController,
  SceneSelection,
  SceneView,
  WealthCoverage,
  WealthGroup,
  WealthGroupPerHousehold,
  WealthSceneId,
  WealthSeriesRow,
  WealthSnapshot,
  WealthThresholdsRow
} from "../types.ts";
import { type CategoryBarItem, categoryBarStage, echartsStage, mountCategoryBars, mountStageTimeLine } from "./charts.ts";
import { changePercent, decimalFormatter, escapeHtml, escapeLabel, formatCompactMoney, formatPercent, percentText } from "./format.ts";
import { LANG, t } from "./i18n.ts";
import { inflationFactor, realFactor } from "./inflation.ts";
import { type PlaygroundScene, controlSelect, metric, mountPlayground, unavailableScene } from "./playground.ts";
import { shareOf } from "./state.ts";

export const wealthScenes = [
  {
    id: "quanto",
    short: t`Quanta ricchezza`,
    title: t`Quanto possiedono le famiglie italiane?`,
    lead: t`Il patrimonio netto, cioè tutto quello che le famiglie possiedono meno i debiti, nel tempo: mediana (la famiglia di mezzo), media (totale diviso famiglie) e totale nazionale.`
  },
  {
    id: "composizione",
    short: t`Com’è fatta`,
    title: t`Com’è fatta questa ricchezza?`,
    lead: t`Case, conti, titoli, imprese: di che cosa è composto il patrimonio delle famiglie, e quanto pesano i debiti.`
  },
  {
    id: "distribuzione",
    short: t`Chi ha quanto`,
    title: t`Come è divisa tra le famiglie?`,
    lead: t`La ricchezza ripartita per fasce: quanto possiede la metà meno ricca e quanto il 10% più ricco.`
  },
  {
    id: "distanza",
    short: t`Quanto è lontana la cima`,
    title: t`Quanto è lontana la cima?`,
    lead: t`La distanza in euro fra una famiglia media del 10% più ricco e una della metà meno ricca, anno per anno: un altro modo, oltre all’indice di Gini, di leggere la stessa disuguaglianza.`
  },
  {
    id: "scenario",
    short: t`E se le case…`,
    title: t`E se le case valessero di più?`,
    lead: t`Una simulazione del portale: se tutte le case valessero il 10, 20 o 30% in più, quanto guadagnerebbe la famiglia media di ogni fascia, e chi ci guadagnerebbe davvero?`
  },
  {
    id: "gradino",
    short: t`Chi fatica con la casa`,
    title: t`Chi fatica a pagare la casa?`,
    lead: t`Comprare casa è il primo gradino della scala della ricchezza. Eurostat conta chi spende più del 40% del reddito per l’abitazione: in affitto capita molto più spesso che in una casa di proprietà.`
  },
  {
    id: "conti",
    short: t`Conti e depositi`,
    title: t`Quanto c’è su conti e depositi?`,
    lead: t`I soldi che le famiglie tengono liquidi: quanti sono in tutto, quanti in media a famiglia, e come sono distribuiti.`
  }
] as const satisfies readonly PlaygroundScene<WealthSceneId>[];

// Lo snapshot della Banca d'Italia. Le scene non vengono disegnate senza (lo controlla la
// guard del pannello), quindi qui un null vorrebbe dire che qualcuno ha saltato quel
// controllo, non che la pagina e' ancora in caricamento.
function wealthData(ctx: AppContext): WealthSnapshot {
  return must(ctx.state.wealth, "wealth.json");
}

function wealthSelection(ctx: AppContext, id: WealthSceneId, defaults: SceneSelection): SceneSelection {
  const selection: SceneSelection = { ...defaults, ...(ctx.state.wealthSelections[id] ?? {}) };
  ctx.state.wealthSelections[id] = selection;
  return selection;
}

// Il valore di un controllo come lo vuole controlSelect: nello stato una scelta assente e'
// null, e una chiave non ancora scritta e' undefined. Sono la stessa cosa, "non scelto", e
// nessuna delle due combacia con una voce del menu.
function chosen(selection: SceneSelection, key: string): string | number | null {
  return selection[key] ?? null;
}

// Gini, quota del 5% piu' ricco, mediana e numero di famiglie possono mancare in un anno:
// sync-wealth.ts scrive null quando la cella non c'e' nel foglio della Banca d'Italia. Il
// tipo condiviso in types.ts li dichiara sempre presenti, quindi il null si legge passando
// da qui invece che con un'asserzione: la funzione non tocca il valore, allarga il tipo.
function optionalNumber(value: number | null): number | null {
  return value;
}

function wealthSource(ctx: AppContext): string {
  const source = wealthData(ctx).source;
  const link = source.fileUrl ? ` · <a href="${escapeHtml(source.fileUrl)}" target="_blank" rel="noreferrer">${t`apri i dati`} ↗</a>` : "";
  return `${t`Fonte: Banca d’Italia, Conti distributivi sulla ricchezza delle famiglie (statistiche sperimentali)`}${link}`;
}

function wealthValueModeNote(ctx: AppContext): string {
  return ctx.state.valueMode === "real"
    ? t`euro rivalutati a oggi (${ctx.state.inflationBaseYear}), corretti per l’inflazione`
    : t`euro come pubblicati dalla Banca d’Italia, senza rivalutazione`;
}

// Le fasce della classifica come le pubblica la fonte: la metà meno ricca in un
// blocco unico, poi un gradino per ogni decile dal sesto in su.
function wealthGroupShort(group: WealthGroup): string {
  if (group.key === "b50") return t`Metà meno ricca`;
  if (group.key === "d10") return t`10% più ricco`;
  return t`Fascia ${group.fromPercentile}–${group.toPercentile}%`;
}

// La fascia si cerca per chiave scritta a mano nei controlli, che e' una stringa qualunque:
// il confronto sta qui una volta sola, invece di allargare il tipo a ogni chiamata.
function findWealthGroup(data: WealthSnapshot, key: string | number | null): WealthGroup | undefined {
  return data.groups.find(item => item.key === key);
}

const WEALTH_PERCENTILES = [20, 40, 50, 60, 70, 80, 90] as const;

type WealthPercentile = (typeof WEALTH_PERCENTILES)[number];

// Dal percentile al nome del campo pubblicato: una mappa sola, leggibile con un grep.
const WEALTH_THRESHOLD_KEYS = { 20: "p20", 40: "p40", 50: "p50", 60: "p60", 70: "p70", 80: "p80", 90: "p90" } as const;

function thresholdAt(thresholds: WealthThresholdsRow, percentile: WealthPercentile): number {
  return thresholds[WEALTH_THRESHOLD_KEYS[percentile]];
}

type WealthPlacementKind = "bottom" | "mid" | "top";

interface WealthPlacement {
  readonly kind: WealthPlacementKind;
  readonly percentile: number;
}

// Posizione nella classifica ufficiale: sopra o sotto ogni soglia pubblicata il dato
// è della fonte; fra due soglie interpoliamo linearmente, ed è una stima del portale.
function wealthPercentileFor(amount: number, thresholds: WealthThresholdsRow): WealthPlacement | null {
  if (!Number.isFinite(amount)) return null;
  if (amount < thresholds.p20) return { kind: "bottom", percentile: 20 };
  if (amount >= thresholds.p90) return { kind: "top", percentile: 90 };
  for (let index = 1; index < WEALTH_PERCENTILES.length; index += 1) {
    const lower = must(WEALTH_PERCENTILES[index - 1], "percentile inferiore");
    const upper = must(WEALTH_PERCENTILES[index], "percentile superiore");
    const lowerValue = thresholdAt(thresholds, lower);
    const upperValue = thresholdAt(thresholds, upper);
    if (amount >= lowerValue && amount < upperValue) {
      const ratio = (amount - lowerValue) / (upperValue - lowerValue);
      return { kind: "mid", percentile: lower + ratio * (upper - lower) };
    }
  }
  return null;
}

function wealthGroupForPercentile(ctx: AppContext, percentile: number): WealthGroup | undefined {
  const groups = wealthData(ctx).groups;
  if (percentile < 50) return groups.find(group => group.key === "b50");
  return groups.find(group => percentile >= group.fromPercentile && percentile < group.toPercentile) ?? groups.find(group => group.key === "d10");
}

function wealthQuarterLabel(coverage: WealthCoverage): string {
  return coverage.latestQuarter ? t`${coverage.latestQuarter}° trimestre ${coverage.latestYear}` : `${coverage.latestYear}`;
}

// La frase di apertura della pagina: nel sorgente c'e' una copia con i numeri dello
// snapshot (per chi legge prima che i dati arrivino), qui la riscriviamo dai dati veri.
function renderWealthLead(ctx: AppContext): void {
  const lead = ctx.elements.wealthLead;
  if (!lead || !ctx.state.wealth) return;
  const data = ctx.state.wealth;
  const latest = data.series.at(-1);
  const top = data.groups.find(group => group.key === "d10")?.years.at(-1);
  const bottom = data.groups.find(group => group.key === "b50")?.years.at(-1);
  if (!latest || top?.shareOfNetWealth == null || bottom?.shareOfNetWealth == null) return;
  lead.textContent = t`La famiglia italiana a metà classifica possiede ${formatCompactMoney(latest.medianWealth)} fra casa, conti e titoli, tolti i debiti. Il 10% più ricco possiede il ${decimalFormatter.format(top.shareOfNetWealth)}% di tutta la ricchezza netta, la metà meno ricca il ${decimalFormatter.format(bottom.shareOfNetWealth)}%. Qui puoi vedere quanta ricchezza c’è, come è divisa, e dove ti collochi tu.`;
}

export function renderWealthPlacement(ctx: AppContext): void {
  if (!ctx.elements.wealthPlacement || !ctx.state.wealth) return;
  renderWealthLead(ctx);
  const data = ctx.state.wealth;
  const thresholds = must(data.thresholds.at(-1), "ultime soglie dei decili");
  const latest = data.series.find(row => row.year === thresholds.year) ?? must(data.series.at(-1), "ultimo anno della serie");
  // La mediana va usata esatta: arrotondata al migliaio per difetto cadeva 112 € sotto la
  // soglia p50 pubblicata, quindi il caso base della pagina finiva nella metà meno ricca
  // mentre il titolo grande diceva “circa il 50%”.
  const median = latest.medianWealth;
  const medianButton = must(ctx.elements.wealthMedian, "#wealth-median");
  const amountField = must(ctx.elements.wealthAmount, "#wealth-amount");
  medianButton.textContent = t`Usa il patrimonio mediano (${formatCompactMoney(median)})`;
  if (!ctx.state.wealthAmountTouched && amountField.value === "") amountField.value = String(median);
  const amount = Number.parseFloat(amountField.value);
  // Un pulsante che riscrive il numero già presente nel campo non fa niente: resta in
  // pagina, perché è anche il modo in cui il lettore legge la mediana, ma disattivato.
  medianButton.disabled = amount === median;
  const position = wealthPercentileFor(amount, thresholds);
  if (!position) {
    must(ctx.elements.wealthPlacementHeadline, "#wealth-placement-headline").innerHTML =
      `<p class="wealth-placement-empty">${t`Scrivi il patrimonio netto della tua famiglia per vedere dove si colloca.`}</p>`;
    const emptyGroup = must(ctx.elements.wealthPlacementGroup, "#wealth-placement-group");
    emptyGroup.hidden = true;
    emptyGroup.innerHTML = "";
    return;
  }
  const percentile = Math.round(position.percentile);
  const millions = (share: number): string => decimalFormatter.format((latest.households * share) / 100 / 1_000_000);
  let headline: string;
  let detail: string;
  if (position.kind === "top") {
    headline = t`La tua famiglia è nel 10% più ricco`;
    detail = t`Possiede più del 90% delle famiglie italiane, circa ${millions(90)} milioni. Oltre la soglia dei ${formatCompactMoney(thresholds.p90)} i dati pubblici non distinguono di più.`;
  } else if (position.kind === "bottom") {
    headline = t`La tua famiglia è nel 20% meno ricco`;
    detail = t`Almeno l’80% delle famiglie, circa ${millions(80)} milioni, possiede più della tua. Sotto la soglia dei ${formatCompactMoney(thresholds.p20)} i dati pubblici non distinguono di più.`;
  } else {
    headline = t`Più ricca di circa ${percentText(percentile)} delle famiglie`;
    detail = t`E circa ${percentText(100 - percentile)} (${millions(100 - percentile)} milioni di famiglie) possiede più della tua.`;
  }
  // Il gruppo si legge sullo stesso percentile arrotondato che scrive il titolo grande: con
  // quello grezzo (49,977) titolo e riquadro potevano cadere in due fasce diverse.
  const group = must(wealthGroupForPercentile(ctx, percentile), "fascia della classifica");
  const groupRow = must(group.years.at(-1), "ultimo anno della fascia");
  const averages = groupRow.perHousehold;
  const withoutHousing = averages.netWealth - averages.housing;
  const housingShare = shareOf(averages.housing, averages.totalAssets);
  // Il nome del gruppo entra nella frase come complemento ("le famiglie della metà meno
  // ricca"), quindi porta con sé la preposizione articolata: con l'articolo semplice la
  // frase leggeva "le famiglie di la metà meno ricca".
  const groupName =
    group.key === "b50"
      ? t`della metà meno ricca`
      : group.key === "d10"
        ? t`del 10% più ricco`
        : t`della fascia ${group.fromPercentile}–${group.toPercentile}% della classifica`;
  const withoutHousingText =
    withoutHousing >= 0
      ? t`la media della fascia scende a ${formatCompactMoney(withoutHousing)} a famiglia, di cui ${formatCompactMoney(averages.deposits)} su conti e depositi`
      : t`la media della fascia scende sotto zero: mutui e altri debiti superano tutto il resto`;
  const housingShareText = housingShare === null ? t`n.d.` : `${decimalFormatter.format(housingShare)}%`;
  // La metà meno ricca va da zero alla soglia mediana: la sua media non descrive una
  // famiglia che sta in cima alla fascia, e va detto invece di lasciarlo intendere.
  const wideNote =
    group.key === "b50"
      ? ` ${t`Questa fascia è larghissima, da 0 a ${formatCompactMoney(thresholds.p50)}: la media vale per l’insieme, non per una singola famiglia.`}`
      : "";
  must(ctx.elements.wealthPlacementHeadline, "#wealth-placement-headline").innerHTML =
    `<span>${t`Con ${escapeHtml(formatCompactMoney(amount))}`}</span><b>${escapeHtml(headline)}</b><small>${escapeHtml(detail)}</small>`;
  const groupNode = must(ctx.elements.wealthPlacementGroup, "#wealth-placement-group");
  groupNode.hidden = false;
  groupNode.innerHTML = `<b>${t`E senza contare la casa?`}</b><p>${escapeHtml(t`Una classifica ufficiale senza gli immobili non esiste: le soglie valgono solo sul patrimonio totale. Le famiglie ${groupName} possiedono in media ${formatCompactMoney(averages.totalAssets)} fra casa, conti, titoli e imprese, e di questi ${formatCompactMoney(averages.housing)} sono case e immobili: il ${housingShareText}. Tolti mutui e altri debiti restano in media ${formatCompactMoney(averages.netWealth)} a famiglia; tolti anche gli immobili, ${withoutHousingText}.${wideNote}`)}</p>`;
  must(ctx.elements.wealthLocatorBoundary, "#wealth-locator-boundary").textContent =
    t`Le soglie sono pubblicate dalla Banca d’Italia (${wealthQuarterLabel(data.coverage)}) e valgono per il patrimonio netto dell’intera famiglia, non della singola persona. Il patrimonio mediano del pulsante è quello della famiglia a metà classifica: metà delle famiglie possiede meno, metà possiede di più. Fra una soglia e l’altra la posizione è stimata dal portale per interpolazione: per questo diciamo “circa”. Le medie di gruppo vengono dalla stessa fonte; la quota della casa e il patrimonio senza immobili sono calcoli del portale su quelle medie. Questa scheda resta come pubblicata, senza rivalutazione: soglie e medie sono dell’ultimo anno disponibile, quindi l’interruttore “Rivalutato a oggi” non le cambia.`;
}

// Un punto della linea del tempo di questa pagina: l'anno e il valore già rivalutato. Il
// gemello "grezzo" tiene il valore ancora nullabile, prima del filtro.
interface WealthTimePoint {
  readonly year: number;
  readonly value: number;
}

interface WealthRawPoint {
  readonly year: number;
  readonly value: number | null;
}

function hasFiniteValue(point: WealthRawPoint): point is WealthTimePoint {
  return Number.isFinite(point.value);
}

// Le righe della serie in cui i totali ci sono davvero: sono i due filtri che le scene
// applicavano già, scritti come restringimenti di tipo perché il valore resti un numero
// anche dopo il filtro.
interface WealthSeriesRowWithNetWealth extends WealthSeriesRow {
  readonly netWealth: number;
}

interface WealthSeriesRowWithAssets extends WealthSeriesRow {
  readonly totalAssets: number;
}

function hasNetWealth(row: WealthSeriesRow): row is WealthSeriesRowWithNetWealth {
  return Number.isFinite(row.netWealth);
}

function hasTotalAssets(row: WealthSeriesRow): row is WealthSeriesRowWithAssets {
  return Number.isFinite(row.totalAssets);
}

type WealthTotalMeasureId = "mean" | "median" | "total";

interface WealthTotalMeasure {
  readonly label: string;
  readonly note: string;
  readonly value: (row: WealthSeriesRow) => number | null;
}

function isWealthTotalMeasureId(value: string | number | null): value is WealthTotalMeasureId {
  return value === "median" || value === "mean" || value === "total";
}

function renderWealthTotalScene(ctx: AppContext): SceneView {
  const data = wealthData(ctx);
  const selection = wealthSelection(ctx, "quanto", { measure: "median", focus: null });
  const measures: Readonly<Record<WealthTotalMeasureId, WealthTotalMeasure>> = {
    median: { label: t`Mediana per famiglia`, note: t`metà delle famiglie possiede meno, metà possiede di più`, value: row => row.medianWealth },
    mean: { label: t`Media per famiglia`, note: t`il totale nazionale diviso per il numero di famiglie`, value: row => row.perHousehold.netWealth },
    total: { label: t`Totale nazionale`, note: t`il patrimonio netto di tutte le famiglie messe insieme`, value: row => row.netWealth }
  };
  const measureId = chosen(selection, "measure");
  const measure = isWealthTotalMeasureId(measureId) ? measures[measureId] : measures.median;
  const points: readonly WealthTimePoint[] = data.series
    .map(row => ({ year: row.year, value: measure.value(row) }))
    .filter(hasFiniteValue)
    .map(item => ({ year: item.year, value: item.value * inflationFactor(ctx, item.year) }));
  if (!points.length) return unavailableScene(t`Nessun anno di questa serie è disponibile in questi dati.`, wealthSource(ctx));
  const firstPoint = must(points[0], "primo anno della serie");
  const latestPoint = must(points.at(-1), "ultimo anno della serie");
  const selectedYear = Number(selection["focus"]) || latestPoint.year;
  const selected = points.find(item => item.year === selectedYear) ?? latestPoint;
  const row = must(
    data.series.find(item => item.year === selected.year),
    `riga della serie per il ${selected.year}`
  );
  const meanOverMedian = row.medianWealth ? row.perHousehold.netWealth / row.medianWealth : null;
  return {
    // Le voci portano il nome della misura e basta: la glossa fra parentesi ("quella di
    // mezzo") non entrava nel selettore chiuso, che è quello che il lettore vede quasi
    // sempre, e restava "Mediana per famig". Le tre glosse sono già nell'introduzione
    // della scena e nella nota sotto il numero grande, dove hanno tutta la riga.
    controls: controlSelect(
      "measure",
      t`Misura`,
      Object.entries(measures).map(([value, item]) => ({ value, label: item.label })),
      measureId
    ),
    stage: echartsStage(t`Patrimonio netto delle famiglie dal ${firstPoint.year} al ${latestPoint.year} (${measure.label.toLocaleLowerCase(LANG)})`),
    mount: stage => {
      mountStageTimeLine(ctx, stage, points, selected.year, {
        formatValue: formatCompactMoney,
        money: true,
        // Stesso testo dello stage, misura compresa: senza, lo screen reader sentiva lo stesso
        // nome per una serie in euro per famiglia e per una in miliardi nazionali.
        ariaTitle: t`Patrimonio netto delle famiglie dal ${firstPoint.year} al ${latestPoint.year} (${measure.label.toLocaleLowerCase(LANG)})`,
        onSelectYear: year => {
          selection["focus"] = String(year);
          renderWealthExplorer(ctx);
        }
      });
    },
    readout:
      metric(`${measure.label}, ${selected.year}`, formatCompactMoney(selected.value), `${measure.note} · ${wealthValueModeNote(ctx)}`) +
      metric(
        t`Media contro mediana`,
        meanOverMedian === null ? t`n.d.` : t`${decimalFormatter.format(meanOverMedian)} volte`,
        t`rapporto fra la media e la mediana pubblicate, calcolato dal portale: i patrimoni grandi tirano su la media`
      ) +
      metric(t`Famiglie`, t`${decimalFormatter.format(row.households / 1_000_000)} milioni`, t`numero ricavato dal rapporto fra totale e valore per famiglia`),
    boundary: t`Patrimonio netto: tutto quello che le famiglie possiedono (case e immobili a valore di mercato, conti, titoli, imprese) meno mutui e altri debiti. Ogni anno mostra il valore di fine anno (ultimo trimestre pubblicato). La mediana dice com’è messa la famiglia “di mezzo”; la media risente dei patrimoni più grandi, e la distanza fra le due è già una misura di quanto la ricchezza è concentrata.`,
    source: wealthSource(ctx)
  };
}

// Le sette voci pubblicate dalla fonte, le stesse in un totale nazionale e in una media per
// famiglia di fascia: il selettore "Chi guardiamo" cambia solo la riga di dati.
interface WealthInstrumentValues {
  readonly housing: number;
  readonly deposits: number;
  readonly debtSecurities: number;
  readonly listedShares: number;
  readonly fundShares: number;
  readonly insurance: number;
  readonly financialBusiness: number;
  readonly nonFinancialBusiness: number;
}

// La stessa scomposizione per voce vale per il totale nazionale e, in media per
// famiglia, per ogni fascia della classifica: il selettore "Chi guardiamo" cambia
// solo la riga di dati, le voci restano quelle pubblicate dalla fonte.
function wealthCompositionItems(values: WealthInstrumentValues, factor: number): readonly CategoryBarItem[] {
  return [
    {
      key: "housing",
      short: t`Case e immobili`,
      label: t`Abitazioni e altri immobili delle famiglie, al valore di mercato stimato nei conti patrimoniali.`,
      value: values.housing * factor
    },
    {
      key: "business",
      short: t`Imprese e partecipazioni`,
      label: t`Il valore delle imprese, delle partecipazioni e delle azioni non quotate in mano alle famiglie: due voci della fonte sommate qui, dichiarandolo.`,
      value: (values.financialBusiness + values.nonFinancialBusiness) * factor
    },
    {
      key: "deposits",
      short: t`Conti e depositi`,
      label: t`Conti correnti, depositi a risparmio e strumenti simili: la parte più liquida del patrimonio.`,
      value: values.deposits * factor
    },
    { key: "funds", short: t`Fondi comuni`, label: t`Quote di fondi comuni di investimento.`, value: values.fundShares * factor },
    {
      key: "insurance",
      short: t`Assicurazioni e rendite`,
      label: t`Assicurazioni sulla vita e diritti a rendite accumulati dalle famiglie.`,
      value: values.insurance * factor
    },
    {
      key: "securities",
      short: t`Titoli e obbligazioni`,
      label: t`Titoli di Stato e obbligazioni possedute direttamente.`,
      value: values.debtSecurities * factor
    },
    { key: "shares", short: t`Azioni quotate`, label: t`Azioni di società quotate in borsa possedute direttamente.`, value: values.listedShares * factor }
  ].sort((left, right) => right.value - left.value);
}

// Una barra al 100% per fascia: quanto pesano case, finanza e imprese sulle attività medie.
interface WealthBandMix {
  readonly short: string;
  readonly housing: number;
  readonly business: number;
  readonly financial: number;
}

// La vista "Confronta le fasce" è la figura più efficace dell'analisi neozelandese
// rifatta sui dati italiani: una barra al 100% per fascia, e si vede a colpo
// d'occhio che la ricchezza di mezzo sta nel mattone e quella in cima altrove.
function renderWealthBandMixScene(ctx: AppContext, data: WealthSnapshot, rows: readonly WealthSeriesRowWithAssets[], selection: SceneSelection): SceneView {
  const row = rows.find(item => item.year === Number(selection["year"])) ?? must(rows.at(-1), "ultimo anno con le attività totali");
  const mixes: readonly WealthBandMix[] = data.groups.flatMap(group => {
    const groupRow = group.years.find(item => item.year === row.year);
    if (!groupRow || !(groupRow.perHousehold.totalAssets > 0)) return [];
    const values = groupRow.perHousehold;
    return [
      {
        short: wealthGroupShort(group),
        housing: (values.housing / values.totalAssets) * 100,
        business: ((values.financialBusiness + values.nonFinancialBusiness) / values.totalAssets) * 100,
        financial: ((values.deposits + values.debtSecurities + values.listedShares + values.fundShares + values.insurance) / values.totalAssets) * 100
      }
    ];
  });
  if (!mixes.length) return unavailableScene(t`Nessun anno con le medie di tutte le fasce in questi dati.`, wealthSource(ctx));
  const national = { housing: (row.housing / row.totalAssets) * 100 };
  const last = must(mixes.at(-1), "ultima fascia della classifica");
  // La fascia con la quota più alta in case non è la prima barra: nel 2025 è la 50–60%.
  // Dire "la metà meno ricca" davanti a un grafico che mostra un picco altrove sembrava
  // un errore di calcolo.
  const peak = mixes.reduce((best, mix) => (mix.housing > best.housing ? mix : best));
  // I tre segmenti in ordine: case a sinistra e imprese a destra, cioè le due metà della
  // tesi, entrambe allineate a un bordo. In mezzo la finanza, che varia meno.
  const stage = `<div class="bandmix-board">
    <p class="scenario-legend"><span><i class="mix-housing"></i>${t`Case e immobili`}</span><span><i class="mix-financial"></i>${t`Conti, titoli, fondi e assicurazioni`}</span><span><i class="mix-business"></i>${t`Imprese e partecipazioni`}</span><span class="bandmix-legend-note">${t`le sette voci della fonte, qui raccolte in tre gruppi`}</span></p>
    ${mixes
      .map(
        mix => `<div class="bandmix-row">
      <span>${escapeLabel(mix.short)}</span>
      <div class="bandmix-bar" aria-hidden="true"><i class="mix-housing" style="width:${mix.housing}%"></i><i class="mix-financial" style="width:${mix.financial}%"></i><i class="mix-business" style="width:${mix.business}%"></i></div>
      <b><span>${t`${Math.round(mix.housing)}% case`}</span><span>${t`${Math.round(mix.financial)}% conti e titoli`}</span><span>${t`${Math.round(mix.business)}% imprese`}</span></b>
    </div>`
      )
      .join("")}
  </div>`;
  return {
    // I controlli li riscrive sempre la scena che chiama questa, subito dopo lo spread:
    // qui resta il vuoto, non un null che il tipo della view non ammette.
    controls: "",
    lead: t`Di che cosa sono fatte le attività di ogni fascia: il mattone in mezzo alla classifica, imprese e finanza in cima. Qui i debiti non entrano: si confrontano le attività.`,
    stage,
    readout:
      metric(peak.short, t`${Math.round(peak.housing)}% in case`, t`la fascia con la quota più alta in case e immobili`) +
      metric(t`Il 10% più ricco`, t`${Math.round(last.housing)}% in case`, t`il resto è soprattutto in imprese, partecipazioni e attività finanziarie`) +
      metric(
        t`Tutte le famiglie`,
        t`${Math.round(national.housing)}% in case`,
        t`totale nazionale nel ${row.year}: è una media pesata sul patrimonio, e il 10% più ricco, che possiede la fetta più grande, la tira verso il basso`
      ),
    boundary: t`Ogni barra somma al 100% le attività medie di una famiglia della fascia; le quote sono rapporti fra le voci pubblicate, calcolati dal portale. “Imprese e partecipazioni” somma due voci della fonte, dichiarandolo; “conti, titoli, fondi e assicurazioni” raggruppa le attività finanziarie restanti. I debiti qui non compaiono: si confrontano le attività, il patrimonio netto li sottrae. È il motivo per cui un rincaro delle case ridistribuisce le quote: la ricchezza di mezzo sta nel mattone, quella in cima nelle imprese e nella finanza. Sono quote, cioè rapporti fra voci dello stesso anno: l’interruttore “Rivalutato a oggi” non le cambia.`,
    source: wealthSource(ctx)
  };
}

function renderWealthCompositionScene(ctx: AppContext): SceneView {
  const data = wealthData(ctx);
  const rows = data.series.filter(hasTotalAssets);
  const latest = must(rows.at(-1), "ultimo anno con le attività totali");
  const selection = wealthSelection(ctx, "composizione", { year: String(latest.year), band: "all", slice: "housing" });
  const row = rows.find(item => item.year === Number(selection["year"])) ?? latest;
  const factor = inflationFactor(ctx, row.year);
  const band = chosen(selection, "band");
  const group = findWealthGroup(data, band);
  const bandControl = controlSelect(
    "band",
    t`Chi guardiamo`,
    [
      { value: "all", label: t`Tutte le famiglie (totale)` },
      { value: "confronto", label: t`Confronta le fasce` },
      ...data.groups.map(item => ({ value: item.key, label: item.label }))
    ],
    group ? group.key : band === "confronto" ? "confronto" : "all"
  );
  const yearControl = controlSelect(
    "year",
    t`Anno`,
    [...rows].reverse().map(item => item.year),
    row.year
  );
  if (band === "confronto") return { ...renderWealthBandMixScene(ctx, data, rows, selection), controls: bandControl + yearControl };
  const groupRow = group?.years.find(item => item.year === row.year);
  const values: WealthGroupPerHousehold | WealthSeriesRowWithAssets = groupRow ? groupRow.perHousehold : row;
  const items = wealthCompositionItems(values, factor);
  const debts = (values.mortgages + values.otherDebt) * factor;
  const selected = items.find(item => item.key === selection["slice"]) ?? must(items[0], "prima voce della composizione");
  const housingShare = shareOf(values.housing, values.totalAssets);
  const netWealth = must(values.netWealth, "patrimonio netto della riga");
  // La frase di lettura diceva “più di metà della ricchezza è nelle case”: vero nel 2010
  // (55,7%), falso dal 2021 in poi (46,0% nel 2025), e sotto una barra etichettata 46,0%.
  // Ora la quota si calcola e si dice accanto a quella del primo anno pubblicato.
  const firstRow = must(rows[0], "primo anno con le attività totali");
  const firstShare = shareOf(firstRow.housing, firstRow.totalAssets);
  const shareText = (value: number | null): string => (value === null ? t`n.d.` : `${decimalFormatter.format(value)}%`);
  const housingTrend =
    firstShare === null || housingShare === null || firstRow.year === row.year
      ? t`Le case e gli altri immobili sono la voce più grande: da soli pesano ${shareText(housingShare)} delle attività delle famiglie nel ${row.year}.`
      : t`Le case e gli altri immobili sono la voce più grande, ma pesano meno di una volta: ${shareText(housingShare)} delle attività delle famiglie nel ${row.year}, erano ${shareText(firstShare)} nel ${firstRow.year}.`;
  return {
    controls: bandControl + yearControl,
    stage: categoryBarStage(
      items,
      selected,
      group ? t`Composizione del patrimonio, in media per famiglia: ${group.label}` : t`Composizione del patrimonio delle famiglie`
    ),
    mount: stage => {
      mountCategoryBars(ctx, stage, items, selected.key, key => {
        selection["slice"] = key;
        renderWealthExplorer(ctx);
      });
    },
    readout: group
      ? metric(
          `${row.year}`,
          formatCompactMoney(values.totalAssets * factor),
          t`attività in media per una famiglia della fascia · ${wealthValueModeNote(ctx)}`
        ) +
        metric(
          t`Di cui case e immobili`,
          housingShare === null ? t`n.d.` : `${decimalFormatter.format(housingShare)}%`,
          t`rapporto fra due voci pubblicate, calcolato dal portale`
        ) +
        metric(t`Patrimonio netto`, formatCompactMoney(netWealth * factor), t`attività meno debiti, in media per famiglia della fascia`)
      : metric(`${row.year}`, formatCompactMoney(values.totalAssets * factor), t`tutte le attività delle famiglie · ${wealthValueModeNote(ctx)}`) +
        metric(t`Debiti`, `−${formatCompactMoney(debts)}`, t`mutui e altri debiti, già sottratti nel patrimonio netto`) +
        metric(t`Patrimonio netto`, formatCompactMoney(netWealth * factor), t`attività meno debiti`),
    boundary: group
      ? t`${housingTrend} Il patrimonio cambia faccia lungo la classifica: dalla metà meno ricca fino al nono decile la voce più grande è quella delle case, mentre per il 10% più ricco la maggior parte sta in imprese, partecipazioni e attività finanziarie. È la chiave della domanda «E se le case valessero di più?». I valori sono medie per famiglia della fascia; “Imprese e partecipazioni” somma due voci della fonte (partecipazioni finanziarie e ricchezza d’impresa non finanziaria), le altre voci sono come pubblicate. Gli importi sono come pubblicati; le percentuali sono il loro rapporto sul totale delle sette voci, calcolato dal portale.`
      : t`${housingTrend} Per questo la domanda “e senza la casa?” cambia così tanto le classifiche. “Imprese e partecipazioni” somma due voci della fonte (partecipazioni finanziarie e ricchezza d’impresa non finanziaria); le altre voci sono come pubblicate. I depositi comprendono conti correnti e depositi a risparmio. Gli importi sono come pubblicati; le percentuali sono il loro rapporto sul totale delle sette voci, calcolato dal portale.`,
    source: wealthSource(ctx)
  };
}

// Una fascia della classifica nel grafico a barre: la voce di categoryBarStage più la quota
// pubblicata, che il riquadro sotto stampa così com'è.
interface WealthDistributionItem extends CategoryBarItem {
  // Il nome corto qui c'e' sempre (lo scrive wealthGroupShort) e finisce anche nel riquadro
  // di lettura, che vuole una stringa: nel tipo condiviso e' invece facoltativo.
  readonly short: string;
  readonly share: number;
}

function renderWealthDistributionScene(ctx: AppContext): SceneView {
  const data = wealthData(ctx);
  const rows = data.series.filter(hasNetWealth);
  const years = rows.map(row => row.year);
  const selection = wealthSelection(ctx, "distribuzione", { year: String(years.at(-1)), slice: "d10" });
  const year = years.includes(Number(selection["year"])) ? Number(selection["year"]) : must(years.at(-1), "ultimo anno con la ricchezza netta");
  const row = must(
    rows.find(item => item.year === year),
    `riga della serie per il ${year}`
  );
  const factor = inflationFactor(ctx, year);
  const items: readonly WealthDistributionItem[] = data.groups.flatMap(group => {
    const groupRow = group.years.find(item => item.year === year);
    if (groupRow?.shareOfNetWealth == null) return [];
    const who =
      group.key === "b50"
        ? t`Le famiglie dalla prima alla 50ª su cento nella classifica del patrimonio`
        : t`Le famiglie fra la ${group.fromPercentile}ª e la ${group.toPercentile}ª posizione su cento`;
    return [
      {
        key: group.key,
        short: wealthGroupShort(group),
        label: t`${who}: in media ${formatCompactMoney(groupRow.perHousehold.netWealth * factor)} a famiglia.`,
        value: ((row.netWealth * groupRow.shareOfNetWealth) / 100) * factor,
        share: groupRow.shareOfNetWealth
      }
    ];
  });
  if (!items.length) return unavailableScene(t`Nessun anno con la ripartizione per fasce completa in questi dati.`, wealthSource(ctx));
  const selected = items.find(item => item.key === selection["slice"]) ?? must(items.at(-1), "ultima fascia della classifica");
  const topShare = must(items.at(-1), "ultima fascia della classifica").share;
  // Le quote pubblicate sono arrotondate a un decimale e sommano a 99,9, non a 100: la
  // percentuale stampata sulla barra (rapporto sul totale delle sei fasce) e quella del
  // riquadro (la quota pubblicata) possono quindi differire di un decimo. Se un anno
  // sommasse a 100 la frase non servirebbe, quindi si accende solo quando serve.
  const shareSum = items.reduce((sum, item) => sum + item.share, 0);
  const roundingNote =
    Math.abs(shareSum - 100) < 0.05
      ? ""
      : ` ${t`Le quote pubblicate sono arrotondate a un decimale e sommano a ${decimalFormatter.format(shareSum)}: la percentuale scritta sulla barra, che è il rapporto sul totale delle sei fasce, può differire di un decimo dalla quota pubblicata qui sotto.`}`;
  const top5Share = optionalNumber(row.top5Share);
  const gini = optionalNumber(row.gini);
  return {
    controls: controlSelect("year", t`Anno`, [...years].reverse(), year),
    stage: categoryBarStage(items, selected, t`Ricchezza netta per fascia di famiglie`),
    mount: stage => {
      mountCategoryBars(ctx, stage, items, selected.key, key => {
        selection["slice"] = key;
        renderWealthExplorer(ctx);
      });
    },
    readout:
      metric(selected.short, `${decimalFormatter.format(selected.share)}%`, t`quota di tutta la ricchezza netta nel ${year}`) +
      metric(
        t`Il 5% più ricco`,
        top5Share === null ? t`n.d.` : `${decimalFormatter.format(top5Share)}%`,
        t`cinque famiglie su cento, cioè la metà di sopra del 10% più ricco: da sole hanno quasi tutto quel ${decimalFormatter.format(topShare)}%`
      ) +
      metric(t`Indice di Gini`, gini === null ? t`n.d.` : decimalFormatter.format(gini), t`da 0 (patrimoni tutti uguali) a 100 (tutto a una famiglia sola)`),
    boundary: t`Le fasce non contengono lo stesso numero di famiglie: la metà meno ricca ne raggruppa cinquanta su cento, le altre dieci ciascuna. Per questo la prima barra va confrontata con la somma delle altre cinque, non con una sola. Se la ricchezza fosse distribuita in parti uguali, la metà meno ricca ne avrebbe il 50% e il 10% più ricco il 10%: le barre mostrano quanto la realtà si discosta da lì.${roundingNote} Le fasce sono ordinate per patrimonio, non per reddito: una famiglia con stipendio alto e casa in affitto può stare in basso.`,
    source: wealthSource(ctx)
  };
}

// Le viste per fascia rispondono a "quanto tiene sui conti chi sta in cima?":
// il 10% più ricco è pubblicato come decile, la parte bassa solo come metà
// meno ricca in blocco: un "10% meno ricco" in questi dati non esiste.
const WEALTH_DEPOSIT_VIEWS = [
  { key: "perFamily", label: t`Media per famiglia`, note: t`in media per famiglia` },
  { key: "total", label: t`Totale nazionale`, note: t`in tutto, su conti e depositi` },
  { key: "d10", label: t`Media nel 10% più ricco`, note: t`in media per una famiglia del 10% più ricco` },
  { key: "b50", label: t`Media nella metà meno ricca`, note: t`in media per una famiglia della metà meno ricca` }
] as const;

function renderWealthDepositsScene(ctx: AppContext): SceneView {
  const data = wealthData(ctx);
  const selection = wealthSelection(ctx, "conti", { measure: "perFamily", focus: null });
  const view = WEALTH_DEPOSIT_VIEWS.find(item => item.key === selection["measure"]) ?? WEALTH_DEPOSIT_VIEWS[0];
  const group = findWealthGroup(data, view.key);
  const baseRows: readonly WealthTimePoint[] = group
    ? group.years.map(item => ({ year: item.year, value: item.perHousehold.deposits }))
    : data.series.map(row => ({ year: row.year, value: view.key === "perFamily" ? row.perHousehold.deposits : row.deposits }));
  const points: readonly WealthTimePoint[] = baseRows
    .filter(item => Number.isFinite(item.value))
    .map(item => ({ year: item.year, value: item.value * inflationFactor(ctx, item.year) }));
  if (!points.length) return unavailableScene(t`Nessun anno di questa serie è disponibile in questi dati.`, wealthSource(ctx));
  const firstPoint = must(points[0], "primo anno della serie");
  const latestPoint = must(points.at(-1), "ultimo anno della serie");
  const selectedYear = Number(selection["focus"]) || latestPoint.year;
  const selected = points.find(item => item.year === selectedYear) ?? latestPoint;
  const factor = inflationFactor(ctx, selected.year);
  const topGroup = data.groups.find(item => item.key === "d10")?.years.find(item => item.year === selected.year);
  const bottomGroup = data.groups.find(item => item.key === "b50")?.years.find(item => item.year === selected.year);
  // "Il 10% più ricco ha solo 235.000 €?" No: qui si contano solo i depositi.
  // Titoli, fondi, azioni e polizze della stessa famiglia stanno in questa cifra,
  // mostrata accanto per non far leggere i conti correnti come tutta la liquidità.
  const investmentsOf = (groupRow: { readonly perHousehold: WealthGroupPerHousehold } | undefined): number | null =>
    groupRow
      ? (groupRow.perHousehold.debtSecurities + groupRow.perHousehold.listedShares + groupRow.perHousehold.fundShares + groupRow.perHousehold.insurance) *
        factor
      : null;
  const bandInvestments = view.key === "d10" ? investmentsOf(topGroup) : view.key === "b50" ? investmentsOf(bottomGroup) : null;
  // In "Come pubblicato" la linea sale e chi non tocca niente conclude che le famiglie
  // tengono sempre più soldi sul conto. In euro di oggi la stessa serie è quasi ferma:
  // la nota lo dice con i numeri, invece di lasciarlo scoprire all'interruttore.
  const inTodayEuros = (point: WealthTimePoint): number | null => {
    if (ctx.state.valueMode === "real") return point.value;
    const factorAt = realFactor(ctx, point.year);
    return factorAt === null ? null : point.value * factorAt;
  };
  const realStart = inTodayEuros(firstPoint);
  const realEnd = inTodayEuros(latestPoint);
  const realChange = realStart !== null && realEnd !== null && realStart > 0 ? changePercent(realEnd, realStart) : null;
  const inflationNote =
    realChange === null
      ? t`L’indice ISTAT non copre tutti gli anni della serie: qui il confronto resta in euro come pubblicati.`
      : ctx.state.valueMode === "real"
        ? t`I valori sono già corretti per l’inflazione, in euro ${ctx.state.inflationBaseYear}: dal ${firstPoint.year} al ${latestPoint.year} la variazione è ${formatPercent(realChange)}.`
        : t`Sono euro come pubblicati: in euro di oggi il ${firstPoint.year} varrebbe ${formatCompactMoney(realStart)}, quindi dal ${firstPoint.year} al ${latestPoint.year} la variazione al netto dell’inflazione è ${formatPercent(realChange)}. Per vederla sul grafico usa “Rivalutato a oggi”, nella barra “Leggi i valori” in cima alla pagina.`;
  return {
    controls: controlSelect(
      "measure",
      t`Misura`,
      WEALTH_DEPOSIT_VIEWS.map(item => ({ value: item.key, label: item.label })),
      view.key
    ),
    stage: echartsStage(t`Conti e depositi delle famiglie dal ${firstPoint.year} al ${latestPoint.year} (${view.label.toLocaleLowerCase(LANG)})`),
    mount: stage => {
      mountStageTimeLine(ctx, stage, points, selected.year, {
        formatValue: formatCompactMoney,
        money: true,
        // Con la misura nel nome: le quattro viste vanno da 54 mila euro per famiglia a
        // 1.360 miliardi nazionali, e senza dirlo lo screen reader le annuncia uguali.
        ariaTitle: t`Conti e depositi delle famiglie dal ${firstPoint.year} al ${latestPoint.year} (${view.label.toLocaleLowerCase(LANG)})`,
        onSelectYear: year => {
          selection["focus"] = String(year);
          renderWealthExplorer(ctx);
        }
      });
    },
    readout:
      metric(`${selected.year}`, formatCompactMoney(selected.value), `${view.note} · ${wealthValueModeNote(ctx)}`) +
      (bandInvestments !== null
        ? metric(
            t`In titoli, fondi e polizze`,
            formatCompactMoney(bandInvestments),
            t`la stessa famiglia media, oltre ai conti: somma di quattro voci della fonte (titoli di debito, azioni quotate, quote di fondi e riserve assicurative), calcolata dal portale. Il quadro completo è in «Com’è fatta questa ricchezza?»`
          )
        : metric(
            t`Nel 10% più ricco`,
            topGroup ? formatCompactMoney(topGroup.perHousehold.deposits * factor) : t`n.d.`,
            t`solo depositi medi per famiglia della fascia: i suoi investimenti sono contati a parte`
          )) +
      (view.key === "b50"
        ? metric(
            t`Nel 10% più ricco`,
            topGroup ? formatCompactMoney(topGroup.perHousehold.deposits * factor) : t`n.d.`,
            t`depositi medi per famiglia della fascia`
          )
        : metric(
            t`Nella metà meno ricca`,
            bottomGroup ? formatCompactMoney(bottomGroup.perHousehold.deposits * factor) : t`n.d.`,
            t`depositi medi per famiglia della fascia`
          )),
    boundary: t`Qui si contano solo i soldi tenuti liquidi: conti correnti, depositi a risparmio e strumenti simili (la voce “Depositi” dei conti finanziari). Titoli, fondi, azioni e polizze non ci sono: sono contati a parte, e per le fasce si vedono in «Com’è fatta questa ricchezza?» scegliendo chi guardare. La media nasconde distanze grandi: una famiglia del 10% più ricco tiene sui conti molte volte quello che tiene una famiglia della metà meno ricca. Un “10% meno ricco” non esiste in questi dati: la fonte pubblica la parte bassa della classifica come metà meno ricca, in blocco unico. ${inflationNote}`,
    source: wealthSource(ctx)
  };
}

// La distanza in euro fra le medie di due fasce è aritmetica su valori pubblicati
// (la sottrazione è del portale, detta come tale). Va letta accanto al Gini: il
// Gini guarda le proporzioni, la distanza gli euro, e possono muoversi in
// direzioni diverse; idea ripresa da un'analisi del Tesoro neozelandese (AN 21/01).
function renderWealthGapScene(ctx: AppContext): SceneView {
  const data = wealthData(ctx);
  const selection = wealthSelection(ctx, "distanza", { focus: null });
  const top = data.groups.find(item => item.key === "d10");
  const bottom = data.groups.find(item => item.key === "b50");
  const points: readonly WealthTimePoint[] = data.series.flatMap(row => {
    const topRow = top?.years.find(item => item.year === row.year);
    const bottomRow = bottom?.years.find(item => item.year === row.year);
    if (!topRow || !bottomRow) return [];
    return [{ year: row.year, value: (topRow.perHousehold.netWealth - bottomRow.perHousehold.netWealth) * inflationFactor(ctx, row.year) }];
  });
  if (!points.length) return unavailableScene(t`Nessun anno con le medie di entrambe le fasce in questi dati.`, wealthSource(ctx));
  const firstPoint = must(points[0], "primo anno della serie");
  const latestPoint = must(points.at(-1), "ultimo anno della serie");
  const selectedYear = Number(selection["focus"]) || latestPoint.year;
  const selected = points.find(item => item.year === selectedYear) ?? latestPoint;
  const row = data.series.find(item => item.year === selected.year);
  const topRow = must(
    must(top, "fascia del 10% più ricco").years.find(item => item.year === selected.year),
    `anno ${selected.year} del 10% più ricco`
  );
  const bottomRow = must(
    must(bottom, "fascia della metà meno ricca").years.find(item => item.year === selected.year),
    `anno ${selected.year} della metà meno ricca`
  );
  const ratio = bottomRow.perHousehold.netWealth > 0 ? topRow.perHousehold.netWealth / bottomRow.perHousehold.netWealth : null;
  return {
    controls: "",
    stage: echartsStage(t`Distanza fra il patrimonio medio del 10% più ricco e quello della metà meno ricca, dal ${firstPoint.year} al ${latestPoint.year}`),
    mount: stage => {
      mountStageTimeLine(ctx, stage, points, selected.year, {
        formatValue: formatCompactMoney,
        // Senza un formato d'asse fisso le tacche sopra il milione leggono "3,0 mln €" e
        // quelle sotto "500.000 €": stessa colonna, due unità di misura.
        shortFormat: value => t`${decimalFormatter.format(value / 1_000_000)} mln €`,
        money: true,
        ariaTitle: t`Distanza fra il patrimonio medio del 10% più ricco e quello della metà meno ricca, dal ${firstPoint.year} al ${latestPoint.year}`,
        onSelectYear: year => {
          selection["focus"] = String(year);
          renderWealthExplorer(ctx);
        }
      });
    },
    readout:
      metric(`${selected.year}`, formatCompactMoney(selected.value), t`distanza fra il patrimonio medio delle due fasce · ${wealthValueModeNote(ctx)}`) +
      metric(
        t`In proporzione`,
        ratio === null ? t`n.d.` : t`${decimalFormatter.format(ratio)} volte`,
        t`il patrimonio medio del 10% più ricco rispetto a quello della metà meno ricca: divisione fra due medie pubblicate, calcolo del portale`
      ) +
      metric(t`Indice di Gini`, row?.gini == null ? t`n.d.` : decimalFormatter.format(row.gini), t`la misura ufficiale di concentrazione nello stesso anno`),
    boundary: t`Gini e distanza in euro rispondono a domande diverse: il Gini guarda le proporzioni (se tutti i patrimoni raddoppiassero non si muoverebbe), la distanza guarda gli euro (raddoppierebbe anche lei). Per questo possono raccontare storie diverse sullo stesso anno. In Italia dal 2010 sono saliti entrambi. Ogni anno è fotografato al quarto trimestre, come pubblica la Banca d’Italia. Le medie per fascia sono pubblicate dalla fonte; la sottrazione e il rapporto in volte sono calcoli del portale.`,
    source: wealthSource(ctx)
  };
}

// Una fascia nello scenario del rincaro: prima i valori pubblicati, poi quelli simulati.
interface WealthScenarioBand {
  readonly key: WealthGroup["key"];
  readonly short: string;
  readonly share: number;
  readonly netWealth: number;
  readonly housing: number;
  readonly perHousehold: WealthGroupPerHousehold;
}

interface WealthScenarioGain extends WealthScenarioBand {
  readonly newShare: number;
  readonly gain: number;
  readonly relGain: number | null;
}

function hasScenarioTotals(row: WealthSeriesRow): row is WealthSeriesRowWithNetWealth {
  return Number.isFinite(row.netWealth) && Number.isFinite(row.households);
}

// Simulazione dichiarata, ispirata all'analisi del Tesoro neozelandese "The Wealth
// Ladder" (AN 21/01): rincariamo solo le abitazioni sull'ultimo anno pubblicato e
// ripartiamo di nuovo il totale. Niente Gini qui: dalle sei fasce non si può
// ricalcolare l'indice ufficiale, quindi mostriamo solo quote e distanze.
function renderWealthScenarioScene(ctx: AppContext): SceneView {
  const data = wealthData(ctx);
  const years = data.series.filter(hasScenarioTotals);
  const row = must(years.at(-1), "ultimo anno con i totali della serie");
  const selection = wealthSelection(ctx, "scenario", { pct: "10" });
  const pct = [10, 20, 30].includes(Number(selection["pct"])) ? Number(selection["pct"]) : 10;
  const bands: readonly WealthScenarioBand[] = data.groups.flatMap(group => {
    const groupRow = group.years.find(item => item.year === row.year);
    if (groupRow?.shareOfNetWealth == null) return [];
    const weight = (group.toPercentile - group.fromPercentile) / 100;
    return [
      {
        key: group.key,
        short: wealthGroupShort(group),
        share: groupRow.shareOfNetWealth,
        netWealth: (row.netWealth * groupRow.shareOfNetWealth) / 100,
        housing: groupRow.perHousehold.housing * row.households * weight,
        perHousehold: groupRow.perHousehold
      }
    ];
  });
  if (!bands.length) return unavailableScene(t`Nessun anno con la ripartizione per fasce completa in questi dati.`, wealthSource(ctx));
  const housingTotal = bands.reduce((sum, band) => sum + band.housing, 0);
  const newTotal = row.netWealth + (housingTotal * pct) / 100;
  const factor = inflationFactor(ctx, row.year);
  const gains: readonly WealthScenarioGain[] = bands.map(band => ({
    ...band,
    newShare: ((band.netWealth + (band.housing * pct) / 100) / newTotal) * 100,
    gain: ((band.perHousehold.housing * pct) / 100) * factor,
    relGain: band.perHousehold.netWealth > 0 ? ((band.perHousehold.housing * pct) / 100 / band.perHousehold.netWealth) * 100 : null
  }));
  const topBand = must(
    gains.find(band => band.key === "d10"),
    "fascia del 10% più ricco"
  );
  const bottomBand = must(
    gains.find(band => band.key === "b50"),
    "fascia della metà meno ricca"
  );
  // Fondo scala fisso sul rincaro più alto simulabile (+30%): normalizzando sul massimo
  // dello scenario scelto la percentuale si semplificava e il disegno restava identico
  // passando da +10% a +30%, cioè il comando principale della scena sembrava rotto.
  const fullScaleGain = Math.max(...gains.map(band => band.perHousehold.housing * 0.3 * factor));
  const stage = `<div class="scenario-board">
    <p class="scenario-legend"><span>${t`Quanto guadagnerebbe la famiglia media di ogni fascia nel ${row.year}, in euro (${wealthValueModeNote(ctx)})`}</span><span>${t`fondo scala: il guadagno più alto con le case a +30%, ${formatCompactMoney(fullScaleGain)}`}</span></p>
    ${gains
      .map(
        band => `<div class="scenario-row">
      <span>${escapeLabel(band.short)}</span>
      <div class="scenario-bars" aria-hidden="true"><i class="after" style="width:${Math.max((band.gain / fullScaleGain) * 100, 1)}%"></i></div>
      <b><span>+${formatCompactMoney(band.gain)}</span>${band.relGain === null ? "" : `<span>${t`+${decimalFormatter.format(band.relGain)}% del patrimonio che ha già`}</span>`}</b>
    </div>`
      )
      .join("")}
  </div>`;
  return {
    controls: controlSelect(
      "pct",
      t`Rincaro simulato`,
      [
        { value: "10", label: t`Case a +10%` },
        { value: "20", label: t`Case a +20%` },
        { value: "30", label: t`Case a +30%` }
      ],
      String(pct)
    ),
    stage,
    readout:
      metric(
        t`La metà meno ricca`,
        `+${formatCompactMoney(bottomBand.gain)}`,
        bottomBand.relGain === null
          ? t`per la famiglia media della fascia · ${wealthValueModeNote(ctx)}`
          : t`pochi euro ma pari a +${decimalFormatter.format(bottomBand.relGain)}% del patrimonio netto della famiglia media: quel poco che le resta, tolti i debiti, è quasi tutto casa · ${wealthValueModeNote(ctx)}`
      ) +
      metric(
        t`Il 10% più ricco`,
        `+${formatCompactMoney(topBand.gain)}`,
        topBand.relGain === null
          ? t`per la famiglia media della fascia`
          : t`molti euro ma solo +${decimalFormatter.format(topBand.relGain)}% del patrimonio netto della famiglia media: il grosso non è in case`
      ) +
      // "po’" con l'apostrofo tipografico: tidyLabel rimette gli accenti alle etichette BDAP
      // scritte "Competitivita'", e con l'apostrofo dritto trasformava "un po'" in "un pò".
      metric(
        t`Le quote`,
        `${decimalFormatter.format(topBand.share)}% → ${decimalFormatter.format(topBand.newShare)}%`,
        t`la fetta del totale in mano al 10% più ricco scenderebbe un po’: in proporzione guadagna meno delle altre fasce`
      ),
    boundary: t`È una simulazione del portale, non un dato pubblicato: prendiamo l'ultimo anno disponibile e aumentiamo solo il valore delle abitazioni, tenendo fermo tutto il resto (affitti, mutui, altri prezzi, comportamenti). Chi ha quasi tutto in case guadagna pochi euro ma tanto in proporzione; chi ha molto altro guadagna molti euro ma pochi punti. Per questo un rincaro allarga le distanze in euro mentre avvicina le quote: lo stesso risultato trovato dal Tesoro della Nuova Zelanda, da cui viene l'idea. La percentuale è calcolata sul patrimonio netto, cioè dopo aver tolto mutui e altri debiti: per la metà meno ricca la casa da sola vale già più di tutto il patrimonio netto della fascia, quindi quel numero misura anche quanto la fascia è indebitata. Nella domanda «Com'è fatta questa ricchezza?» lo stesso rapporto è calcolato sulle attività totali, e viene più basso. E le fasce non distinguono chi la casa la possiede da chi è in affitto: per chi non possiede nulla, ogni rincaro allontana il primo gradino della scala.`,
    source: `${wealthSource(ctx)} · ${t`guadagni simulati: calcolo del portale`}`
  };
}

// Unica scena della pagina che non usa la Banca d'Italia: l'indicatore Eurostat di
// "sovraccarico dei costi abitativi" (EU-SILC), ripartito per titolo di godimento.
// Chiude il discorso della scala: chi non è sul primo gradino paga di più per
// abitare e intanto non accumula il patrimonio che la casa rappresenta.
const WEALTH_LADDER_TENURES = [
  { id: "housingCostRentMarket", label: t`In affitto a prezzo di mercato`, note: t`persone in affitto a prezzo di mercato` },
  { id: "housingCostRentReduced", label: t`In affitto ridotto o gratuito`, note: t`persone in affitto a canone ridotto o in alloggio gratuito` },
  { id: "housingCostOwnerMortgage", label: t`Proprietari con mutuo`, note: t`persone in case di proprietà con un mutuo in corso` },
  { id: "housingCostOwnerOutright", label: t`Proprietari senza mutuo`, note: t`persone in case di proprietà senza mutuo` },
  { id: "housingCostTotal", label: t`Tutta la popolazione`, note: t`tutte le persone, qualunque sia il titolo di godimento` }
] as const;

// Un anno della curva Eurostat: quota di persone oltre la soglia e la sigla con cui la
// fonte segnala un'interruzione di serie.
interface WealthLadderPoint {
  readonly year: number;
  readonly value: number;
  readonly flag: string | null;
}

function renderWealthLadderScene(ctx: AppContext): SceneView {
  const data = ctx.state.households;
  if (!data)
    return unavailableScene(t`Gli indicatori Eurostat su chi fatica a pagare la casa non sono disponibili in questi dati.`, t`Fonte: Eurostat, EU-SILC`);
  const selection = wealthSelection(ctx, "gradino", { tenure: "housingCostRentMarket", focus: null });
  const tenure = WEALTH_LADDER_TENURES.find(item => item.id === selection["tenure"]) ?? WEALTH_LADDER_TENURES[0];
  const points: readonly WealthLadderPoint[] = data.series.flatMap(row => {
    const value = row[tenure.id];
    if (value == null) return [];
    return [{ year: row.year, value, flag: row.flags?.[tenure.id] ?? null }];
  });
  if (!points.length) return unavailableScene(t`Nessun anno di questa serie è disponibile in questi dati.`, t`Fonte: Eurostat, EU-SILC`);
  const first = must(points[0], "primo anno della serie");
  const latestPoint = must(points.at(-1), "ultimo anno della serie");
  const selectedYear = Number(selection["focus"]) || latestPoint.year;
  const selected = points.find(item => item.year === selectedYear) ?? latestPoint;
  const sameYear = data.series.find(item => item.year === selected.year);
  // Il divario si misura sul gruppo scelto, non sempre sugli affittuari: con "Proprietari
  // con mutuo" selezionato il riquadro continuava a parlare di affittuari mentre il
  // grafico disegnava un'altra curva.
  const owners = sameYear?.housingCostOwnerOutright;
  const isReference = tenure.id === "housingCostOwnerOutright";
  const gapRatio = !isReference && owners !== undefined && owners > 0 ? selected.value / owners : null;
  const percent = (value: number): string => `${decimalFormatter.format(value)}%`;
  const peak = points.reduce((best, item) => (item.value > best.value ? item : best));
  const dataset = data.source.datasets.find(item => item.id === tenure.id);
  return {
    controls: controlSelect(
      "tenure",
      t`Chi guardiamo`,
      WEALTH_LADDER_TENURES.map(item => ({ value: item.id, label: item.label })),
      tenure.id
    ),
    stage: echartsStage(t`Quota di persone con costi della casa oltre il 40% del reddito, dal ${first.year} al ${latestPoint.year}: ${tenure.label}`),
    mount: stage => {
      mountStageTimeLine(ctx, stage, points, selected.year, {
        formatValue: percent,
        // Sull'asse le tacche sono multipli di cinque: il decimale ("35,0%") allargava la
        // colonna senza aggiungere niente, e la larghezza andava via al grafico.
        shortFormat: value => (Number.isInteger(value) ? `${value}%` : percent(value)),
        // È una quota: fra due anni la differenza si misura in punti, non in percentuale.
        share: true,
        zeroBased: true,
        breakLabel: t`interruzione di serie segnalata da Eurostat`,
        ariaTitle: t`Quota di persone con costi della casa oltre il 40% del reddito, dal ${first.year} al ${latestPoint.year}: ${tenure.label}`,
        onSelectYear: year => {
          selection["focus"] = String(year);
          renderWealthExplorer(ctx);
        }
      });
    },
    readout:
      metric(`${selected.year}`, percent(selected.value), t`${tenure.note} con costi della casa oltre il 40% del reddito disponibile`) +
      (isReference
        ? metric(
            t`Il divario`,
            t`gruppo di riferimento`,
            t`i proprietari senza mutuo sono il gruppo con cui si confrontano gli altri: chi possiede già una casa raramente supera la soglia, chi è in affitto ci finisce molte volte più spesso e intanto non accumula il patrimonio che per le altre famiglie è fatto proprio di case`
          )
        : metric(
            t`Il divario`,
            gapRatio === null ? t`n.d.` : t`${decimalFormatter.format(gapRatio)} volte`,
            t`quante volte capita più spesso nel gruppo scelto che ai proprietari senza mutuo, nel ${selected.year}: divisione fra due quote pubblicate, calcolo del portale. Chi possiede già una casa raramente supera la soglia, e intanto accumula il patrimonio che per le altre famiglie è fatto proprio di case`
          )) +
      metric(
        t`Dal ${first.year}`,
        t`${selected.value - first.value >= 0 ? "+" : "−"}${decimalFormatter.format(Math.abs(selected.value - first.value))} punti`,
        t`variazione della quota dal primo anno pubblicato al ${selected.year}; nel mezzo il massimo è ${percent(peak.value)} nel ${peak.year}`
      ),
    boundary: t`Nei costi dell’abitazione Eurostat conta quanto si spende per abitare (affitto o interessi del mutuo, utenze, manutenzione), non il prezzo per comprare casa, né la parte di rata che ripaga il capitale. La curva dice solo quante persone spendono oltre il 40% del proprio reddito per abitare, e non scende in modo regolare: nel gruppo scelto sale fino al ${peak.year} (${percent(peak.value)}) e nel ${latestPoint.year} è ${percent(latestPoint.value)}. Da questi dati non si legge il perché (redditi, canoni e tassi dei mutui si muovono insieme), e non significa che comprare la prima casa sia diventato più facile: il prezzo d’acquisto qui non entra. Questa scena usa Eurostat, non la Banca d’Italia: il patrimonio delle persone in affitto non si può incrociare con i decili delle altre domande di questa pagina.`,
    source: `${dataset ? `${t`Fonte: Eurostat, EU-SILC, dati trasmessi dall’Italia tramite ISTAT`} · <a href="${escapeHtml(dataset.apiUrl)}" target="_blank" rel="noreferrer">${t`apri la serie`} ↗</a>` : t`Fonte: Eurostat, EU-SILC, dati trasmessi dall’Italia tramite ISTAT`} · ${t`divario fra i gruppi: calcolo del portale`}`
  };
}

// Il pannello della ricchezza nasce con il contesto in mano, come quelli di debito e
// pensioni: niente controller costruito all'import.
export function createWealthPlayground(ctx: AppContext): PlaygroundController {
  return mountPlayground<WealthSceneId>(ctx, {
    deck: {
      attr: "wealth-scene-id",
      urlParam: "scene",
      readSceneId: state => state.wealthSceneId,
      writeSceneId: (state, sceneId) => {
        state.wealthSceneId = sceneId;
      }
    },
    deckScenes: wealthScenes,
    readSelections: state => state.wealthSelections,
    renderers: {
      quanto: () => renderWealthTotalScene(ctx),
      composizione: () => renderWealthCompositionScene(ctx),
      distribuzione: () => renderWealthDistributionScene(ctx),
      distanza: () => renderWealthGapScene(ctx),
      scenario: () => renderWealthScenarioScene(ctx),
      gradino: () => renderWealthLadderScene(ctx),
      conti: () => renderWealthDepositsScene(ctx)
    },
    elementsFor: () => ({
      deck: ctx.elements.wealthDeck,
      number: ctx.elements.wealthPlaygroundNumber,
      title: ctx.elements.wealthPlaygroundTitle,
      lead: ctx.elements.wealthPlaygroundLead,
      controls: ctx.elements.wealthPlaygroundControls,
      stage: ctx.elements.wealthPlaygroundStage,
      readout: ctx.elements.wealthPlaygroundReadout,
      boundary: ctx.elements.wealthPlaygroundBoundary,
      source: ctx.elements.wealthPlaygroundSource,
      playground: ctx.elements.wealthPlayground
    }),
    guard: () => !!(ctx.state.wealth && ctx.state.households),
    onControlChange: (_sceneId, key, selection) => {
      if (key === "year") delete selection["slice"];
      if (key === "measure") delete selection["focus"];
      if (key === "tenure") delete selection["focus"];
    }
  });
}

export function renderWealthExplorer(ctx: AppContext): void {
  playground(ctx, "wealth").render();
}
