// Pagina della ricchezza delle famiglie (Banca d'Italia, conti distributivi DWA): terza
// fonte esterna dichiarata del portale, accanto a ISTAT ed Eurostat. Le soglie dei decili
// sono pubblicate dalla fonte; la posizione fra due soglie è una stima del portale.
// Tre domande in vista, in quest'ordine: come è divisa (la risposta sotto il titolo e le fasce),
// dove ti collochi, com'è fatta. Le altre cinque, com'è cambiata nel tempo per prima, stanno in un
// dettaglio solo in fondo alla pagina e si disegnano quando il lettore lo apre: con quattro schede
// in vista la pagina sul telefono passava da 5,7 a 8,7 schermate.

import { pickBreakdown } from "../breakdown.ts";
import { type AppContext, playground } from "../context.ts";
import { assertNever, must } from "../errors.ts";
import { glossaryLink } from "../glossary.ts";
import type {
  PlaygroundController,
  SceneSelection,
  SceneView,
  WealthCoverage,
  WealthGroup,
  WealthGroupPerHousehold,
  WealthGroupYear,
  WealthSceneId,
  WealthSeriesRow,
  WealthSnapshot,
  WealthThresholdsRow
} from "../types.ts";
import {
  isPublishedWealthShare,
  wealthGroupShare,
  wealthLead,
  wealthMedianChangeFigure,
  wealthMedianFigure,
  wealthTopFigure,
  wealthTopLabel
} from "../leads.ts";
import { hasCompleteWealthGroups, parseTypedAmount } from "../wealth-model.ts";
import { cardToScrollTo, type SceneUrlValues } from "./chart-state.ts";
import { type CategoryBarItem, categoryListStage, lightChartStage, mountStageTimeLine } from "./charts.ts";
import {
  changePercent,
  countLabel,
  decimalFormatter,
  escapeHtml,
  escapeLabel,
  formatCompactMoney,
  formatDate,
  formatPercent,
  MONEY_FORMATTERS,
  moneyAxis,
  numberFormatter,
  percentText,
  plainAxis
} from "./format.ts";
import { LANG, LOCALE_TAG, t } from "./i18n.ts";
import { euroValueModeNote, inflationFactor, realFactor, revaluedValueNote, samePriceBasis, withRevaluedNote } from "./inflation.ts";
import { type PlaygroundScene, controlSelect, holdCardInView, metric, metricFigure, mountPlayground, stageSwitch, unavailableScene } from "./playground.ts";
import { shareOf } from "./state.ts";

// L'ordine è quello della pagina: la prima scena è la prima scheda (#wealth-playground, com'era il
// pannello unico), e un link senza ?scene= riapre quella. Le schede leggere (D38) non hanno occhiello
// sotto il titolo: quello che diceva sta nella didascalia e nei dettagli. Il titolo è anche nell'HTML.
export const wealthScenes = [
  { id: "quanto", title: t`Quanto possiede la famiglia a metà classifica?` },
  { id: "distribuzione", title: t`Quanta ricchezza ha il 10% più ricco?` },
  { id: "composizione", title: t`Di che cosa è fatta la ricchezza delle famiglie?` },
  { id: "distanza", title: t`Quanta distanza c’è fra il 10% più ricco e la metà meno ricca?` },
  { id: "scenario", title: t`Chi guadagnerebbe se le case valessero di più?` },
  { id: "gradino", title: t`Chi spende per la casa più del 40% del reddito?` },
  { id: "conti", title: t`Quanto c’è su conti e depositi?` }
] as const satisfies readonly PlaygroundScene<WealthSceneId>[];

// Lo snapshot della Banca d'Italia. Le scene non vengono disegnate senza (lo controlla la
// guard del pannello), quindi qui un null vorrebbe dire che qualcuno ha saltato quel
// controllo, non che la pagina è ancora in caricamento.
function wealthData(ctx: AppContext): WealthSnapshot {
  return must(ctx.state.wealth, "wealth.json");
}

// Le scelte del lettore in una scena, e solo quelle. I valori di partenza (l'ultimo anno, la
// mediana, il 10% più ricco, le case) non si scrivono qui: la scena li legge con un ripiego nel
// punto in cui li usa. Quello che sta nella scelta finisce nell'URL, e un valore di partenza
// nell'URL era un valore che nessuno aveva scelto: il link dell'altra lingua di una pagina mai
// toccata portava ?scene=distribuzione&anno=2025&voce=d10. Come per le pensioni e il debito.
function wealthSelection(ctx: AppContext, id: WealthSceneId): SceneSelection {
  const selection: SceneSelection = ctx.state.wealthSelections[id] ?? {};
  ctx.state.wealthSelections[id] = selection;
  return selection;
}

// Il valore di un controllo come lo vuole controlSelect: nello stato una scelta assente è
// null, e una chiave non ancora scritta è undefined. Sono la stessa cosa, "non scelto", e
// nessuna delle due combacia con una voce del menu.
function chosen(selection: SceneSelection, key: string): string | number | null {
  return selection[key] ?? null;
}

// Gini, quota del 5% più ricco, mediana e numero di famiglie possono mancare in un anno:
// sync-wealth.ts scrive null quando la cella non c'è nel foglio della Banca d'Italia. Il
// tipo condiviso in types.ts lo dice già, quindi qui la funzione non converte niente: dà
// un nome al fatto che il valore letto è facoltativo, lì dove la scena lo stampa.
function optionalNumber(value: number | null): number | null {
  return value;
}

function wealthSource(ctx: AppContext): string {
  const source = wealthData(ctx).source;
  const link = source.fileUrl ? ` · <a href="${escapeHtml(source.fileUrl)}" target="_blank" rel="noreferrer">${t`apri i dati`} ↗</a>` : "";
  // La riga della fonte dice anche la sigla della serie e il giorno in cui il portale l'ha letta (D38).
  const read = source.retrievedAt ? ` · ${escapeHtml(t`dati letti il ${formatDate(source.retrievedAt)}`)}` : "";
  return `${t`Fonte: Banca d’Italia, Conti distributivi sulla ricchezza delle famiglie (statistiche sperimentali)`} · DWA${link}${read}`;
}

// Le fasce della classifica come le pubblica la fonte: la metà meno ricca in un
// blocco unico, poi un gradino per ogni decile dal sesto in su.
function wealthGroupShort(group: WealthGroup): string {
  if (group.key === "b50") return t`Metà meno ricca`;
  if (group.key === "d10") return wealthTopLabel(t);
  return t`Fascia ${group.fromPercentile}–${group.toPercentile}%`;
}

// La fascia si cerca per chiave scritta a mano nei controlli, che è una stringa qualunque:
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

// La frase di apertura della pagina, come su /pensioni e /debito-pubblico: in grassetto la risposta
// alla domanda del titolo (la famiglia a metà classifica, con il periodo), poi la mediana spiegata fra
// parentesi. Nel sorgente c'è una copia con i numeri dello snapshot (per chi legge prima che i dati
// arrivino), qui la riscriviamo dai dati veri. Resta come la Banca d'Italia la pubblica:
// «Rivalutato a oggi» vale per le schede. Le quote delle fasce non stanno qui: sono la
// risposta della prima scheda, subito sotto, e ripeterle le scriveva due volte di fila.
function renderWealthLead(ctx: AppContext): void {
  const answer = ctx.elements.wealthIntroAnswer;
  const context = ctx.elements.wealthIntroContext;
  if (!answer || !context || !ctx.state.wealth) return;
  const data = ctx.state.wealth;
  const latest = data.series.at(-1);
  if (!latest) return;
  // Senza la mediana dell'ultimo anno la frase perde il suo numero di apertura e lo dice:
  // riscriverla con un "n.d." in mezzo, o lasciare la copia statica con il numero vecchio,
  // farebbe leggere come attuale un dato che non c'è.
  if (latest.medianWealth === null) {
    answer.textContent = t`Per l’ultimo anno la Banca d’Italia non pubblica il patrimonio della famiglia a metà classifica.`;
    context.textContent = t`Come è divisa la ricchezza fra le famiglie lo dice la scheda qui sotto.`;
    return;
  }
  // La frase la scrive anche scripts/build-leads.ts nell'HTML, dalla stessa wealthLead: qui si
  // riscrive solo se lo snapshot arrivato dice qualcosa di diverso, così il testo non si muove.
  const lead = wealthLead(t, MONEY_FORMATTERS, data) ?? "";
  if (answer.textContent !== lead) answer.textContent = lead;
  const gloss = t`È il patrimonio mediano (metà delle famiglie ha di meno, metà di più).`;
  if (context.textContent !== gloss) context.textContent = gloss;
}

// Il patrimonio come sta nel campo: con i separatori delle migliaia della lingua della pagina,
// «178.112» e non «178112», che si legge a fatica. Senza decimali: il campo chiede un patrimonio, e i
// centesimi non spostano la posizione.
export function wealthAmountText(value: number): string {
  return numberFormatter.format(Math.round(value));
}

// Quando il lettore lascia il campo, il numero che ha scritto torna con i separatori. Non mentre
// scrive: riscrivere il campo a ogni tasto farebbe saltare il cursore.
function tidyWealthAmountField(ctx: AppContext): void {
  const field = ctx.elements.wealthAmount;
  if (!field) return;
  const amount = parseTypedAmount(field.value);
  if (amount !== null) field.value = wealthAmountText(amount);
}

// «Dove si colloca la tua famiglia nella classifica?» con la stessa forma delle schede: render
// ridisegna la riga (anche al cambio di tema, che ne cambia i colori), bind lega il campo e il
// pulsante della mediana. app.ts la trova nel contesto come "wealthLocator" e non importa questo
// modulo, che arriva con import() solo su /ricchezza.
export function createWealthLocator(ctx: AppContext): PlaygroundController {
  return {
    render: () => {
      renderWealthPlacement(ctx);
    },
    bind: () => {
      bindWealthLocator(ctx);
    }
  };
}

function bindWealthLocator(ctx: AppContext): void {
  const { elements, state } = ctx;
  if (!elements.wealthForm) return;
  elements.wealthForm.addEventListener("submit", event => {
    event.preventDefault();
  });
  // La riga di risposta è una regione aria-live: ridisegnarla a ogni tasto premuto la faceva
  // rileggere per intero sei volte mentre si scrive "178112". Aspettiamo mezzo secondo dall'ultima
  // cifra; il tocco sul pulsante resta invece immediato.
  let placementTimer: number | undefined;
  const wealthAmount = must(elements.wealthAmount, "#wealth-amount");
  wealthAmount.addEventListener("input", () => {
    state.wealthAmountTouched = true;
    window.clearTimeout(placementTimer);
    placementTimer = window.setTimeout(() => {
      renderWealthPlacement(ctx);
    }, 500);
  });
  // Lasciando il campo, il numero torna con i separatori delle migliaia («178.112»).
  wealthAmount.addEventListener("change", () => {
    tidyWealthAmountField(ctx);
  });
  // Invio non invia nulla (la posizione si ricalcola da sola): il tasto della tastiera dice «Fine»
  // (enterkeyhint="done" nell'HTML) e chiude la tastiera. La tastiera resta numerica anche se non ha
  // il meno: ogni patrimonio sotto la soglia del 20% ha la stessa risposta, e la nota sotto il campo
  // dice di scrivere 0 quando i debiti superano i beni (Apple HIG, Virtual keyboards).
  wealthAmount.addEventListener("keydown", event => {
    if (event.key === "Enter") wealthAmount.blur();
  });
  must(elements.wealthMedian, "#wealth-median").addEventListener("click", () => {
    // Stessa mediana esatta del campo precaricato: arrotondata al migliaio finiva sotto la soglia
    // p50 e il pulsante spingeva il lettore nella metà meno ricca.
    const median = state.wealth?.series.at(-1)?.medianWealth;
    if (!median) return;
    window.clearTimeout(placementTimer);
    wealthAmount.value = wealthAmountText(median);
    state.wealthAmountTouched = true;
    renderWealthPlacement(ctx);
  });
}

export function renderWealthPlacement(ctx: AppContext): void {
  if (!ctx.elements.wealthPlacement || !ctx.state.wealth) return;
  renderWealthLead(ctx);
  const data = ctx.state.wealth;
  const thresholds = data.thresholds.at(-1);
  const latest = thresholds ? (data.series.find(row => row.year === thresholds.year) ?? data.series.at(-1)) : undefined;
  // Senza soglie pubblicate o senza un anno della serie la scheda non ha di che rispondere:
  // lo dice al posto della posizione, invece di interrompere il disegno della pagina.
  if (!thresholds || !latest) {
    must(ctx.elements.wealthPlacementHeadline, "#wealth-placement-headline").innerHTML =
      `<p class="wealth-placement-empty">${t`Le soglie ufficiali dei decili non sono disponibili in questi dati.`}</p>`;
    const missingGroup = must(ctx.elements.wealthPlacementGroup, "#wealth-placement-group");
    missingGroup.hidden = true;
    missingGroup.innerHTML = "";
    must(ctx.elements.wealthEstimateMethod, "#wealth-estimate-method").hidden = true;
    return;
  }
  // La mediana va usata esatta: arrotondata al migliaio per difetto cadeva 112 € sotto la
  // soglia p50 pubblicata, quindi il caso base della pagina finiva nella metà meno ricca
  // mentre il titolo grande diceva “circa il 50%”.
  const median = latest.medianWealth;
  const medianButton = must(ctx.elements.wealthMedian, "#wealth-median");
  const amountField = must(ctx.elements.wealthAmount, "#wealth-amount");
  // Senza la mediana pubblicata il pulsante non ha un numero da scrivere nel campo: resta
  // in pagina disattivato e dice che il dato manca, invece di riempire il campo con la
  // stringa "null" e mandare il lettore in un risultato vuoto.
  medianButton.textContent =
    median === null ? t`Patrimonio mediano non pubblicato per l’ultimo anno` : t`Usa il patrimonio mediano (${formatCompactMoney(median)})`;
  if (median !== null && !ctx.state.wealthAmountTouched && amountField.value === "") amountField.value = wealthAmountText(median);
  // Il campo è testo, con i separatori delle migliaia: parseTypedAmount (wealth-model.ts) lo legge
  // con o senza. Un testo che non è un numero vale come campo vuoto.
  const amount = parseTypedAmount(amountField.value) ?? Number.NaN;
  // Un pulsante che riscrive il numero già presente nel campo non fa niente: resta in
  // pagina, perché è anche il modo in cui il lettore legge la mediana, ma disattivato.
  medianButton.disabled = median === null || amount === median;
  const position = wealthPercentileFor(amount, thresholds);
  if (!position) {
    must(ctx.elements.wealthPlacementHeadline, "#wealth-placement-headline").innerHTML =
      `<p class="wealth-placement-empty">${t`Scrivi il patrimonio netto della tua famiglia per vedere dove si colloca.`}</p>`;
    const emptyGroup = must(ctx.elements.wealthPlacementGroup, "#wealth-placement-group");
    emptyGroup.hidden = true;
    emptyGroup.innerHTML = "";
    must(ctx.elements.wealthEstimateMethod, "#wealth-estimate-method").hidden = true;
    return;
  }
  const percentile = Math.round(position.percentile);
  // Il numero di famiglie è un calcolo del portale (totale diviso valore per famiglia) e
  // può mancare: in quel caso la frase perde la stima in milioni e tiene la percentuale,
  // che è pubblicata. Moltiplicare un null darebbe "circa 0 milioni".
  const millions = (share: number): string | null =>
    latest.households === null ? null : decimalFormatter.format((latest.households * share) / 100 / 1_000_000);
  let headline: string;
  let detail: string;
  if (position.kind === "top") {
    const families = millions(90);
    headline = t`La tua famiglia è nel 10% più ricco`;
    detail =
      families === null
        ? t`Ha un patrimonio più alto del 90% delle famiglie italiane. Oltre la soglia dei ${formatCompactMoney(thresholds.p90)} i dati pubblici non distinguono di più.`
        : t`Ha un patrimonio più alto del 90% delle famiglie italiane, circa ${families}\u00a0milioni. Oltre la soglia dei ${formatCompactMoney(thresholds.p90)} i dati pubblici non distinguono di più.`;
  } else if (position.kind === "bottom") {
    const families = millions(80);
    headline = t`La tua famiglia è nel 20% meno ricco`;
    detail =
      families === null
        ? t`Almeno l’80% delle famiglie possiede più della tua. Sotto la soglia dei ${formatCompactMoney(thresholds.p20)} i dati pubblici non distinguono di più.`
        : t`Almeno l’80% delle famiglie, circa ${families}\u00a0milioni, possiede più della tua. Sotto la soglia dei ${formatCompactMoney(thresholds.p20)} i dati pubblici non distinguono di più.`;
  } else {
    const families = millions(100 - percentile);
    headline = t`Più ricca di circa ${percentText(percentile)} delle famiglie`;
    detail =
      families === null
        ? t`E circa ${percentText(100 - percentile)} delle famiglie possiede più della tua.`
        : t`E circa ${percentText(100 - percentile)} (${families}\u00a0milioni di famiglie) possiede più della tua.`;
  }
  // Il gruppo si legge sullo stesso percentile arrotondato che scrive il titolo grande: con
  // quello grezzo (49,977) titolo e riquadro potevano cadere in due fasce diverse.
  const group = wealthGroupForPercentile(ctx, percentile);
  const groupRow = group?.years.at(-1);
  must(ctx.elements.wealthPlacementHeadline, "#wealth-placement-headline").innerHTML =
    `<span>${t`Con ${escapeHtml(formatCompactMoney(amount))}`}</span><b>${escapeHtml(headline)}</b><small>${escapeHtml(detail)}</small>`;
  const groupNode = must(ctx.elements.wealthPlacementGroup, "#wealth-placement-group");
  // Il titolo grande sta in piedi da solo: se la fascia non c'è nei dati sparisce solo il
  // riquadro "E senza contare la casa?", non tutta la scheda.
  if (!group || !groupRow) {
    groupNode.hidden = true;
    groupNode.innerHTML = "";
    return;
  }
  groupNode.hidden = false;
  must(ctx.elements.wealthEstimateMethod, "#wealth-estimate-method").hidden = false;
  const averages = groupRow.perHousehold;
  // Case e depositi possono mancare nel foglio della Banca d'Italia: senza il valore
  // delle case la domanda "e senza contare la casa?" non ha risposta, e va detto invece
  // di sottrarre uno zero che sembrerebbe "la casa non conta niente".
  const housing = averages.housing;
  const deposits = averages.deposits;
  const housingShare = housing === null ? null : shareOf(housing, averages.totalAssets);
  // Il nome del gruppo entra nella frase come complemento ("le famiglie della metà meno
  // ricca"), quindi porta con sé la preposizione articolata: con l'articolo semplice la
  // frase leggeva "le famiglie di la metà meno ricca".
  const groupName =
    group.key === "b50"
      ? t`della metà meno ricca`
      : group.key === "d10"
        ? t`del 10% più ricco`
        : t`della fascia ${group.fromPercentile}–${group.toPercentile}% della classifica`;
  const withoutHousingText = (netWithoutHousing: number): string =>
    netWithoutHousing < 0
      ? t`la media della fascia scende sotto zero: mutui e altri debiti superano tutto il resto`
      : deposits === null
        ? t`la media della fascia scende a ${formatCompactMoney(netWithoutHousing)} a famiglia`
        : t`la media della fascia scende a ${formatCompactMoney(netWithoutHousing)} a famiglia, di cui ${formatCompactMoney(deposits)} su conti e depositi`;
  const housingShareText = housingShare === null ? t`n.d.` : `${decimalFormatter.format(housingShare)}%`;
  // La metà meno ricca va da zero alla soglia mediana: la sua media non descrive una
  // famiglia che sta in cima alla fascia, e va detto invece di lasciarlo intendere.
  const wideNote =
    group.key === "b50"
      ? ` ${t`Questa fascia è larghissima, da 0 a ${formatCompactMoney(thresholds.p50)}: la media vale per l’insieme, non per una singola famiglia.`}`
      : "";
  const groupText =
    housing === null
      ? t`Una classifica ufficiale senza gli immobili non esiste: le soglie valgono solo sul patrimonio totale. Le famiglie ${groupName} possiedono in media ${formatCompactMoney(averages.totalAssets)} fra casa, conti, titoli e imprese, e tolti mutui e altri debiti restano in media ${formatCompactMoney(averages.netWealth)} a famiglia. Per questa fascia la Banca d’Italia non pubblica il valore delle case nell’ultimo anno: senza quel dato non possiamo dire quanto pesa la casa, né quanto resterebbe togliendola.${wideNote}`
      : t`Una classifica ufficiale senza gli immobili non esiste: le soglie valgono solo sul patrimonio totale. Le famiglie ${groupName} possiedono in media ${formatCompactMoney(averages.totalAssets)} fra casa, conti, titoli e imprese, e di questi ${formatCompactMoney(housing)} sono case e immobili: il ${housingShareText}. Tolti mutui e altri debiti restano in media ${formatCompactMoney(averages.netWealth)} a famiglia; tolti anche gli immobili, ${withoutHousingText(averages.netWealth - housing)}.${wideNote}`;
  // Il riquadro si riscrive a ogni ricalcolo (500 ms dopo l'ultimo tasto in #wealth-amount,
  // subito dopo il pulsante della mediana): senza rileggere `open` la disclosure che il
  // lettore ha appena aperto gli si richiuderebbe in faccia mentre digita.
  const wasOpen = groupNode.querySelector("details")?.open ?? false;
  groupNode.innerHTML = `<details class="supporting-details"${wasOpen ? " open" : ""}><summary>${t`E senza contare la casa?`}</summary><p>${escapeHtml(groupText)}</p></details>`;
  must(ctx.elements.wealthLocatorBoundary, "#wealth-locator-boundary").textContent =
    t`Le soglie sono pubblicate dalla Banca d’Italia (${wealthQuarterLabel(data.coverage)}) e valgono per il patrimonio netto dell’intera famiglia, non della singola persona. Il patrimonio mediano del pulsante è quello della famiglia a metà classifica: metà delle famiglie possiede meno, metà possiede di più. Fra una soglia e l’altra la posizione è stimata dal portale per interpolazione: per questo diciamo “circa”. Le medie di gruppo vengono dalla stessa fonte; la quota della casa e il patrimonio senza immobili sono calcoli del portale su quelle medie. Questa scheda resta come pubblicata, senza rivalutazione: soglie e medie sono dell’ultimo anno disponibile, quindi «Rivalutato a oggi» delle altre schede non le cambia.`;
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

// Il valore di una riga in ognuna delle tre misure della serie nel tempo: la mediana disegnata dalla
// prima scheda, la media e il totale nei suoi dettagli. wealthUrlValues accetta da un link solo gli
// anni in cui la mediana c'è.
const WEALTH_TOTAL_VALUE = {
  median: (row: WealthSeriesRow): number | null => row.medianWealth,
  mean: (row: WealthSeriesRow): number | null => row.perHousehold.netWealth,
  total: (row: WealthSeriesRow): number | null => row.netWealth
} as const;

// «Quanto possiede la famiglia a metà classifica?» (D38): una linea sola, il patrimonio mediano, la risposta
// della frase d'apertura seguita nel tempo. La media per famiglia e il totale nazionale dello stesso
// anno stanno nei dettagli: l'interruttore «Mediana / Media / Totale» sotto il grafico non c'è più
// (?misura= dei link vecchi si ignora, la scheda apre sulla mediana).
function renderWealthTotalScene(ctx: AppContext): SceneView {
  const data = wealthData(ctx);
  const selection = wealthSelection(ctx, "quanto");
  const points: readonly WealthTimePoint[] = data.series
    .map(row => ({ year: row.year, value: WEALTH_TOTAL_VALUE.median(row) }))
    .filter(hasFiniteValue)
    .map(item => ({ year: item.year, value: item.value * inflationFactor(ctx, item.year) }));
  if (!points.length) return unavailableScene(t`Nessun anno di questa serie è disponibile in questi dati.`, wealthSource(ctx));
  const firstPoint = must(points[0], "primo anno della serie");
  const latestPoint = must(points.at(-1), "ultimo anno della serie");
  const selected = points.find(item => item.year === Number(selection["focus"])) ?? latestPoint;
  const row = must(
    data.series.find(item => item.year === selected.year),
    `riga della serie per il ${selected.year}`
  );
  const factor = inflationFactor(ctx, selected.year);
  // La variazione dal primo anno con la stessa base di prezzo, detta come calcolo del portale.
  const first = must(
    points.find(item => samePriceBasis(ctx, item.year, selected.year)),
    "primo anno con la stessa base di prezzo"
  );
  const mean = WEALTH_TOTAL_VALUE.mean(row);
  const total = WEALTH_TOTAL_VALUE.total(row);
  // Il rapporto fra media e mediana esce solo se la fonte pubblica entrambe: con una delle due
  // mancante la frase non si scrive, invece di dividere per un valore inventato.
  const meanOverMedian = mean !== null && row.medianWealth ? mean / row.medianWealth : null;
  const ratioNote =
    meanOverMedian === null
      ? ""
      : ` ${t`Nel ${selected.year} la media è ${decimalFormatter.format(meanOverMedian)} volte la mediana (rapporto calcolato dal portale): i patrimoni grandi tirano su la media.`}`;
  const ariaTitle = t`Patrimonio netto della famiglia a metà classifica (mediana) dal ${firstPoint.year} al ${latestPoint.year}`;
  return {
    controls: "",
    stage: lightChartStage(ariaTitle),
    mount: stage => {
      mountStageTimeLine(ctx, stage, points, selected.year, {
        formatValue: formatCompactMoney,
        axis: moneyAxis(points.map(point => point.value)),
        valueLabel: t`Patrimonio mediano`,
        money: true,
        anatomy: true,
        ariaTitle,
        onSelectYear: year => {
          selection["focus"] = String(year);
          renderWealthExplorer(ctx, "quanto");
        }
      });
    },
    // La cifra grande segue l'anno scelto: la stessa funzione la scrive nell'HTML (scripts/build-leads.ts).
    // La cifra grande è quanto il patrimonio della famiglia a metà classifica è cambiato dal primo periodo
    // (wealthMedianChangeFigure): quello del periodo scelto lo dice la frase in cima e il grafico sul
    // punto scelto, e resta qui sotto. Scelto il primo periodo, la variazione è zero e la cifra torna
    // il patrimonio di quel periodo.
    readout:
      (first.year === selected.year
        ? ""
        : metricFigure(
            wealthMedianChangeFigure(
              t,
              MONEY_FORMATTERS,
              data.coverage,
              first.year,
              selected.year,
              selected.value - first.value,
              revaluedValueNote(ctx, selected.year)
            )
          )) +
      metricFigure(wealthMedianFigure(t, MONEY_FORMATTERS, data.coverage, selected.year, selected.value, revaluedValueNote(ctx, selected.year))) +
      metric(
        t`Media per famiglia, ${selected.year}`,
        mean === null ? null : formatCompactMoney(mean * factor),
        withRevaluedNote(ctx, t`il totale nazionale diviso per il numero di famiglie`, selected.year)
      ) +
      metric(
        t`Tutte le famiglie, ${selected.year}`,
        total === null ? null : formatCompactMoney(total * factor),
        withRevaluedNote(ctx, t`il patrimonio netto di tutte le famiglie messe insieme`, selected.year)
      ) +
      // La mediana porta al vocabolario, dove c'è l'esempio con i numeri.
      `<p>${glossaryLink("mediana", t`Mediana e media: l’esempio con i numeri nel vocabolario`, LOCALE_TAG)}</p>`,
    caption:
      ctx.state.valueMode === "real"
        ? t`La famiglia a metà classifica (mediana): metà possiede meno, metà di più. Euro rivalutati a oggi dal portale, su dati Banca d’Italia.`
        : t`La famiglia a metà classifica (mediana): metà possiede meno, metà di più. Euro dell’anno, dati Banca d’Italia; case a valore di mercato.`,
    boundary: t`Case e immobili sono contati a valore di mercato: quando i loro prezzi salgono, il patrimonio sale anche senza nuovi risparmi.`,
    method: `${t`Patrimonio netto: tutto quello che le famiglie possiedono (case e immobili a valore di mercato, conti, titoli, imprese) meno mutui e altri debiti.`} ${t`Ogni anno mostra il valore di fine anno (ultimo trimestre pubblicato). La mediana dice com’è messa la famiglia a metà classifica; la media risente dei patrimoni più grandi, e la distanza fra le due è già una misura di quanto la ricchezza è concentrata.`}${ratioNote}`,
    amounts: "euro",
    money: { year: selected.year, nominalValue: row.medianWealth },
    source: wealthSource(ctx)
  };
}

// Le sette voci pubblicate dalla fonte, le stesse in un totale nazionale e in una media per
// famiglia di fascia: il selettore "Chi guardiamo" cambia solo la riga di dati. Ogni voce è
// nullabile perché il foglio della Banca d'Italia può non pubblicarla in un certo anno.
interface WealthInstrumentValues {
  readonly housing: number | null;
  readonly deposits: number | null;
  readonly debtSecurities: number | null;
  readonly listedShares: number | null;
  readonly fundShares: number | null;
  readonly insurance: number | null;
  readonly financialBusiness: number | null;
  readonly nonFinancialBusiness: number | null;
}

// Le sette voci della composizione, nell'ordine della fonte: sono anche i soli valori che ?voce= può
// avere in «Di che cosa è fatta la ricchezza delle famiglie?».
const WEALTH_COMPOSITION_KEYS = ["housing", "business", "deposits", "funds", "insurance", "securities", "shares"] as const;

// Una voce prima di diventare barra: l'importo è ancora nullabile, e il nome corto serve
// anche a elencare nel confine le voci che mancano.
interface WealthCompositionEntry {
  readonly key: (typeof WEALTH_COMPOSITION_KEYS)[number];
  readonly short: string;
  readonly label: string;
  readonly amount: number | null;
}

// Le barre disegnate e i nomi delle voci che la fonte non pubblica per quell'anno: le
// percentuali stampate sulle barre sono calcolate sul totale delle voci mostrate, quindi
// toglierne una in silenzio gonfierebbe tutte le altre.
interface WealthComposition {
  readonly items: readonly CategoryBarItem[];
  readonly missing: readonly string[];
}

// La stessa scomposizione per voce vale per il totale nazionale e, in media per
// famiglia, per ogni fascia della classifica: il selettore "Chi guardiamo" cambia
// solo la riga di dati, le voci restano quelle pubblicate dalla fonte.
function wealthCompositionItems(values: WealthInstrumentValues, factor: number): WealthComposition {
  // "Imprese e partecipazioni" è la somma di due voci: se ne manca una la somma non esiste,
  // non vale l'altra metà.
  const business = values.financialBusiness === null || values.nonFinancialBusiness === null ? null : values.financialBusiness + values.nonFinancialBusiness;
  const entries: readonly WealthCompositionEntry[] = [
    {
      key: "housing",
      short: t`Case e immobili`,
      label: t`Abitazioni e altri immobili delle famiglie, al valore di mercato stimato nei conti patrimoniali.`,
      amount: values.housing
    },
    {
      key: "business",
      short: t`Imprese e partecipazioni`,
      label: t`Il valore delle imprese, delle partecipazioni e delle azioni non quotate in mano alle famiglie: due voci della fonte sommate qui, dichiarandolo.`,
      amount: business
    },
    {
      key: "deposits",
      short: t`Conti e depositi`,
      label: t`Conti correnti, depositi a risparmio e strumenti simili: la parte più liquida del patrimonio.`,
      amount: values.deposits
    },
    { key: "funds", short: t`Fondi comuni`, label: t`Quote di fondi comuni di investimento.`, amount: values.fundShares },
    {
      key: "insurance",
      short: t`Assicurazioni e rendite`,
      label: t`Assicurazioni sulla vita e diritti a rendite accumulati dalle famiglie.`,
      amount: values.insurance
    },
    {
      key: "securities",
      short: t`Titoli e obbligazioni`,
      label: t`Titoli di Stato e obbligazioni possedute direttamente.`,
      amount: values.debtSecurities
    },
    { key: "shares", short: t`Azioni quotate`, label: t`Azioni di società quotate in borsa possedute direttamente.`, amount: values.listedShares }
  ];
  const items = entries
    .flatMap(entry => (entry.amount === null ? [] : [{ key: entry.key, short: entry.short, label: entry.label, value: entry.amount * factor }]))
    .sort((left, right) => right.value - left.value);
  return { items, missing: entries.flatMap(entry => (entry.amount === null ? [entry.short] : [])) };
}

// Un importo pubblicato, portato alla scala scelta dal lettore: se la fonte non lo pubblica
// resta nullo, perché null moltiplicato per un fattore fa zero e finirebbe in pagina come
// "0 €", cioè come una cifra di fonte. formatCompactMoney stampa "n.d." per il null.
function scaledAmount(value: number | null, factor: number): number | null {
  return value === null ? null : value * factor;
}

// La somma di più voci pubblicate: se ne manca una la somma non esiste. Sommare saltando i
// null darebbe un totale più basso, che il lettore leggerebbe come un dato della fonte.
function sumPublished(values: readonly (number | null)[]): number | null {
  let total = 0;
  for (const value of values) {
    if (value === null) return null;
    total += value;
  }
  return total;
}

// Una barra al 100% per fascia: quanto pesano case, finanza e imprese sulle attività medie.
interface WealthBandMix {
  readonly key: string;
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
    const business = sumPublished([values.financialBusiness, values.nonFinancialBusiness]);
    const financial = sumPublished([values.deposits, values.debtSecurities, values.listedShares, values.fundShares, values.insurance]);
    // La barra dichiara di sommare al 100% delle attività: con una voce non pubblicata si
    // accorcerebbe, e una fascia con un dato mancante sembrerebbe una fascia con meno
    // attività. Meglio non disegnarla e dirlo nel confine.
    if (values.housing === null || business === null || financial === null) return [];
    return [
      {
        key: group.key,
        short: wealthGroupShort(group),
        housing: (values.housing / values.totalAssets) * 100,
        business: (business / values.totalAssets) * 100,
        financial: (financial / values.totalAssets) * 100
      }
    ];
  });
  if (!mixes.length) return unavailableScene(t`Nessun anno con le medie di tutte le fasce in questi dati.`, wealthSource(ctx));
  const skipped = data.groups.length - mixes.length;
  const skippedNote =
    skipped > 0
      ? ` ${t`Non compaiono le fasce per cui la fonte non pubblica tutte le voci nel ${row.year}: ${countLabel(skipped, t`fascia`, t`fasce`)} su ${data.groups.length}.`}`
      : "";
  const nationalHousing = row.housing === null ? null : (row.housing / row.totalAssets) * 100;
  // Il 10% più ricco si cerca per chiave: se la fonte non pubblica tutte le sue voci la fascia
  // salta (vedi sopra) e l'ultima barra sarebbe la 80–90%, scritta sotto il nome sbagliato.
  const topKey = data.groups.at(-1)?.key;
  const top = mixes.find(mix => mix.key === topKey);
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
      metric(
        t`Il 10% più ricco`,
        top ? t`${Math.round(top.housing)}% in case` : t`n.d.`,
        t`il resto è soprattutto in imprese, partecipazioni e attività finanziarie`
      ) +
      metric(
        t`Tutte le famiglie`,
        nationalHousing === null ? t`n.d.` : t`${Math.round(nationalHousing)}% in case`,
        nationalHousing === null
          ? t`dato non disponibile`
          : t`totale nazionale nel ${row.year}: è una media pesata sul patrimonio, e il 10% più ricco, che possiede la fetta più grande, la tira verso il basso`
      ),
    boundary: t`Le quote sono rapporti fra le voci pubblicate, calcolati dal portale: ogni barra somma al 100% le attività medie della fascia.`,
    method: `${t`“Imprese e partecipazioni” somma due voci della fonte, dichiarandolo; “conti, titoli, fondi e assicurazioni” raggruppa le attività finanziarie restanti. I debiti qui non compaiono: si confrontano le attività, il patrimonio netto li sottrae. È il motivo per cui un rincaro delle case ridistribuisce le quote: la ricchezza di mezzo sta nel mattone, quella in cima nelle imprese e nella finanza. Sono quote, cioè rapporti fra voci dello stesso anno: «Rivalutato a oggi» non le cambia.`}${skippedNote}`,
    amounts: "share",
    source: wealthSource(ctx)
  };
}

function renderWealthCompositionScene(ctx: AppContext): SceneView {
  const data = wealthData(ctx);
  const rows = data.series.filter(hasTotalAssets);
  const latest = rows.at(-1);
  // Nessun anno con le attività totali: la scomposizione non si può disegnare, e la scena
  // lo dice invece di interrompersi.
  if (!latest) return unavailableScene(t`Nessun anno di questa serie è disponibile in questi dati.`, wealthSource(ctx));
  // Senza una scelta del lettore: l'ultimo anno, tutte le famiglie e le case.
  const selection = wealthSelection(ctx, "composizione");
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
      ...data.groups.map(item => ({ value: item.key, label: wealthGroupShort(item) }))
    ],
    group ? group.key : band === "confronto" ? "confronto" : "all"
  );
  // L'anno si sceglie dalla fila degli anni sopra le barre, come nelle altre schede a barre.
  const yearRow = { key: "year", selected: row.year, years: rows.map(item => item.year) };
  if (band === "confronto") return { ...renderWealthBandMixScene(ctx, data, rows, selection), controls: bandControl, year: yearRow };
  const groupRow = group?.years.find(item => item.year === row.year);
  // Una fascia scelta senza la riga di quell'anno non prende le medie nazionali: sotto le etichette
  // «per famiglia della fascia» sarebbero cifre di un'altra cosa.
  // Fascia e anno restano sceglibili, così il lettore esce da lì senza ricaricare la pagina.
  if (group && !groupRow)
    return {
      ...unavailableScene(t`Per questo anno la fonte non pubblica le medie di questa fascia.`, wealthSource(ctx)),
      controls: bandControl,
      year: yearRow
    };
  const values: WealthGroupPerHousehold | WealthSeriesRowWithAssets = groupRow ? groupRow.perHousehold : row;
  const composition = wealthCompositionItems(values, factor);
  const items = composition.items;
  if (!items.length) return unavailableScene(t`Per questo anno la fonte non pubblica nessuna delle voci del patrimonio.`, wealthSource(ctx));
  // Mutui e altri debiti sono due voci: se ne manca una il riquadro dice "n.d." invece di
  // stampare un debito più piccolo di quello vero.
  const debts = sumPublished([values.mortgages, values.otherDebt]);
  // Senza una scelta del lettore la cifra grande racconta le case, o la voce più grande se la fonte
  // non le pubblica. La quota si calcola sulle voci mostrate, come le percentuali sulle barre:
  // pickBreakdown (breakdown.ts) dà alla cifra grande lo stesso cento per cento del grafico.
  const pick = pickBreakdown(items, selection["slice"], items.find(item => item.key === "housing") ?? must(items[0], "prima voce della composizione"));
  const { selected, total: shown } = pick;
  const ranked = [...items].sort((left, right) => right.value - left.value);
  const visibleItems = ranked.slice(0, 4);
  const hiddenItems = ranked.slice(4);
  const housingShare = values.housing === null ? null : shareOf(values.housing, values.totalAssets);
  // Il patrimonio netto del totale nazionale può mancare (nelle fasce c'è sempre): in quel
  // caso resta senza cifra solo il suo riquadro, il resto della scheda si disegna.
  const netWealth = values.netWealth;
  // Il conteggio va concordato: con una sola voce mancante "Voci non pubblicate" davanti a
  // un elenco di uno leggeva come un errore.
  const missingList = composition.missing.join(", ");
  const missingNote =
    composition.missing.length === 0
      ? ""
      : composition.missing.length === 1
        ? ` ${t`Voce non pubblicata per il ${row.year} e quindi non mostrata: ${missingList}. Le percentuali sono calcolate sulle voci presenti.`}`
        : ` ${t`Voci non pubblicate per il ${row.year} e quindi non mostrate: ${missingList}. Le percentuali sono calcolate sulle voci presenti.`}`;
  // La frase di lettura diceva “più di metà della ricchezza è nelle case”: vero nel 2010
  // (55,7%), falso dal 2021 in poi (46,0% nel 2025), e sotto una barra etichettata 46,0%.
  // Ora dice la quota del primo anno pubblicato e rimanda alla barra per quella dell'anno scelto:
  // scritta anche qui, la stessa cifra stava tre volte nella scheda (risposta, barra, metodo).
  const firstRow = must(rows[0], "primo anno con le attività totali");
  const firstShare = firstRow.housing === null ? null : shareOf(firstRow.housing, firstRow.totalAssets);
  const shareText = (value: number | null): string => (value === null ? t`n.d.` : `${decimalFormatter.format(value)}%`);
  const housingTrend =
    housingShare === null
      ? t`Per questo anno la fonte non pubblica il valore delle case e degli altri immobili: la loro quota sulle attività delle famiglie non si può calcolare.`
      : firstShare === null || firstRow.year === row.year
        ? t`Le case e gli altri immobili sono la voce più grande: quanto pesano sulle attività delle famiglie nel ${row.year} lo dice la loro barra, qui sopra.`
        : housingShare < firstShare
          ? t`Le case e gli altri immobili sono la voce più grande, ma pesano meno di una volta: nel ${firstRow.year} erano ${shareText(firstShare)} delle attività delle famiglie, e la loro barra qui sopra dice quanto pesano nel ${row.year}.`
          : t`Le case e gli altri immobili sono la voce più grande, e pesano più di una volta: nel ${firstRow.year} erano ${shareText(firstShare)} delle attività delle famiglie, e la loro barra qui sopra dice quanto pesano nel ${row.year}.`;
  return {
    controls: bandControl,
    year: yearRow,
    // Un elenco solo (D38): nome, barra e «% · €» sulla stessa riga, la riga è il pulsante.
    // In vista le quattro voci più grandi (D38: la scheda entra in un telefono); le altre stanno nei
    // dettagli, con la stessa quota sul totale delle sette voci (base: shown).
    stage: categoryListStage(visibleItems, {
      ariaLabel: group ? t`Composizione del patrimonio, in media per famiglia: ${wealthGroupShort(group)}` : t`Composizione del patrimonio delle famiglie`,
      base: shown,
      // Premuta solo la voce toccata dal lettore; prima del tocco le barre hanno un colore solo.
      selected: selection["slice"] === undefined ? null : selected.key
    }),
    // La cifra grande è la voce scelta (le case, all'apertura), non il totale delle attività: il
    // tocco su una barra la cambia. Sotto, il patrimonio netto con i debiti già tolti.
    readout:
      metric(t`${selected.short}, ${row.year}: quota delle attività`, `${decimalFormatter.format(pick.share)}%`, revaluedValueNote(ctx, row.year)) +
      metric(
        group ? t`Attività medie della fascia` : t`Attività delle famiglie`,
        formatCompactMoney(shown),
        withRevaluedNote(ctx, `${selected.short}: ${formatCompactMoney(selected.value)}`, row.year)
      ) +
      hiddenItems
        .map(item => metric(t`${item.short}, ${row.year}`, `${decimalFormatter.format((item.value / shown) * 100)}%`, formatCompactMoney(item.value)))
        .join("") +
      (group
        ? metric(t`Patrimonio netto`, formatCompactMoney(scaledAmount(netWealth, factor)), t`attività meno debiti, in media per famiglia della fascia`)
        : metric(
            t`Patrimonio netto`,
            formatCompactMoney(scaledAmount(netWealth, factor)),
            debts === null ? t`attività meno debiti` : t`attività meno ${formatCompactMoney(debts * factor)} di mutui e altri debiti`
          )),
    caption: t`Le quattro voci più grandi; le altre nei dettagli. Quote: calcolo del portale.`,
    boundary: t`“Imprese e partecipazioni” somma due voci della fonte; le altre voci sono come pubblicate.`,
    method: `${
      group
        ? t`${housingTrend} Il patrimonio cambia faccia lungo la classifica: dalla metà meno ricca fino alla fascia 80–90% la voce più grande è quella delle case, mentre per il 10% più ricco la maggior parte sta in imprese, partecipazioni e attività finanziarie. È la chiave della domanda «Chi guadagnerebbe se le case valessero di più?». I valori sono medie per famiglia della fascia.`
        : t`${housingTrend} Per questo la domanda “e senza la casa?” cambia così tanto le classifiche. I depositi comprendono conti correnti e depositi a risparmio.`
    } ${t`“Imprese e partecipazioni” unisce le partecipazioni finanziarie e la ricchezza d’impresa non finanziaria.`} ${t`Gli importi sono in ${euroValueModeNote(ctx, row.year)}; le percentuali sono il loro rapporto sul totale delle sette voci, calcolato dal portale.`}${missingNote}`,
    amounts: "euro",
    source: wealthSource(ctx)
  };
}

// Una fascia della classifica nel grafico a barre: la voce di categoryBarStage più la quota
// pubblicata, che la risposta in cima alla scheda stampa così com'è.
interface WealthDistributionItem extends CategoryBarItem {
  // Il nome corto qui c'è sempre (lo scrive wealthGroupShort) e finisce anche nel riquadro
  // di lettura, che vuole una stringa: nel tipo condiviso è invece facoltativo.
  readonly short: string;
  readonly share: number;
}

// «Quanta ricchezza ha il 10% più ricco?» (D38): un elenco solo, una riga per fascia con nome, barra e
// «% · €». La risposta è la quota del 10% più ricco e non cambia toccando una riga: la riga toccata
// dice la sua media per famiglia dentro «Dettagli». «Il 5% più ricco» non c'è più.
function renderWealthDistributionScene(ctx: AppContext): SceneView {
  const data = wealthData(ctx);
  const rows = data.series.filter(hasNetWealth);
  const lastRow = rows.at(-1);
  // Senza un anno con la ricchezza netta totale non c'è la torta da ripartire fra le fasce.
  if (!lastRow) return unavailableScene(t`Nessun anno di questa serie è disponibile in questi dati.`, wealthSource(ctx));
  const years = rows.map(row => row.year);
  const selection = wealthSelection(ctx, "distribuzione");
  const year = years.includes(Number(selection["year"])) ? Number(selection["year"]) : lastRow.year;
  const row = must(
    rows.find(item => item.year === year),
    `riga della serie per il ${year}`
  );
  const factor = inflationFactor(ctx, year);
  const items: readonly WealthDistributionItem[] = data.groups.flatMap(group => {
    const groupRow = group.years.find(item => item.year === year);
    // La quota pubblicata dove la fonte la pubblica (metà meno ricca, 10% più ricco), altrimenti il
    // calcolo di sync-wealth.ts sui totali pubblicati (wealthGroupShare, leads.ts).
    const share = groupRow ? wealthGroupShare(row, group.key, groupRow.shareOfNetWealth) : null;
    if (!groupRow || share === null) return [];
    const who = wealthGroupWho(group);
    const origin = isPublishedWealthShare(group.key)
      ? t`quota pubblicata dalla Banca d’Italia`
      : t`quota calcolata dal portale sui totali della Banca d’Italia`;
    return [
      {
        key: group.key,
        short: wealthGroupShort(group),
        label: t`${who}: in media ${formatCompactMoney(groupRow.perHousehold.netWealth * factor)} a famiglia; ${origin}.`,
        value: ((row.netWealth * share) / 100) * factor,
        share
      }
    ];
  });
  const yearRow = { key: "year", selected: year, years };
  if (!hasCompleteWealthGroups(items))
    return {
      ...unavailableScene(t`Per il ${year} la ripartizione per fasce è incompleta: non ricalcoliamo le quote sulle sole fasce disponibili.`, wealthSource(ctx)),
      year: yearRow
    };
  const top = must(
    items.find(item => item.key === "d10"),
    "fascia del 10% più ricco"
  );
  // La fascia che il lettore ha toccato: nessuna finché non ne tocca una.
  const picked = items.find(item => item.key === selection["slice"]) ?? null;
  // Le quote (due pubblicate, quattro calcolate da scripts/sync-wealth.ts sui totali, tutte a un decimale)
  // sommano a 99,9 o 100,1, non a 100. Le righe si
  // misurano sul patrimonio di tutte le famiglie, come la risposta: riportare a cento la somma delle
  // sei fasce trasformerebbe il 60,6% della frase in un 60,7% sulla riga. La frase si accende solo
  // quando serve.
  const nationalTotal = row.netWealth * factor;
  const shareSum = items.reduce((sum, item) => sum + item.share, 0);
  const roundingNote =
    Math.abs(shareSum - 100) < 0.05
      ? ""
      : ` ${t`Le quote, arrotondate a un decimale, sommano a ${decimalFormatter.format(shareSum)}%: le mostriamo così, senza riportarle a 100%.`}`;
  // L'indice di Gini resta scritto, nel metodo: è la misura ufficiale di concentrazione, ma è un
  // numero da spiegare, e nella scheda basta la quota del 10% più ricco.
  const gini = optionalNumber(row.gini);
  const giniNote =
    gini === null
      ? ""
      : ` ${t`L’indice di Gini, la misura ufficiale di concentrazione, da 0 (patrimoni tutti uguali) a 100 (tutto a una famiglia sola), nel ${year} vale ${decimalFormatter.format(gini)}.`}`;
  return {
    controls: "",
    year: yearRow,
    // Le quote della metà meno ricca e del 10% più ricco sono pubblicate dalla Banca d'Italia; quelle delle
    // fasce in mezzo sono un calcolo del portale sui totali pubblicati: la didascalia lo dice.
    stage: categoryListStage(items, {
      ariaLabel: t`Ricchezza netta per fascia di famiglie nel ${year}: quote della metà meno ricca e del 10% più ricco come le pubblica la Banca d’Italia, delle altre fasce calcolate dal portale sui totali pubblicati`,
      selected: picked?.key ?? null,
      base: nationalTotal
    }),
    readout:
      // La stessa funzione scrive la risposta nell'HTML per la prima resa (scripts/build-leads.ts).
      metricFigure(wealthTopFigure(t, MONEY_FORMATTERS, data.coverage, top.share, year)) +
      (picked === null ? "" : metric(t`${picked.short}, ${year}`, `${decimalFormatter.format(picked.share)}%`, withRevaluedNote(ctx, picked.label, year))),
    caption: t`Metà meno ricca e 10% più ricco: quote della Banca d’Italia. Fasce in mezzo: calcolo del portale sui suoi totali.`,
    boundary: t`Le fasce non contengono lo stesso numero di famiglie: la metà meno ricca ne raggruppa cinquanta su cento, le altre dieci ciascuna.`,
    method:
      t`Per questo la prima barra va confrontata con la somma delle altre cinque, non con una sola. Se la ricchezza fosse distribuita in parti uguali, la metà meno ricca ne avrebbe il 50% e il 10% più ricco il 10%: le barre mostrano quanto la realtà si discosta da lì.${roundingNote} Le fasce sono ordinate per patrimonio, non per reddito: una famiglia con stipendio alto e casa in affitto può stare in basso.` +
      giniNote,
    amounts: "euro",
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

// La serie dei conti e depositi nella vista scelta, col valore ancora nullabile: la scena ne disegna
// gli anni pubblicati, wealthUrlValues accetta solo quelli da un link.
function wealthDepositRows(data: WealthSnapshot, view: (typeof WEALTH_DEPOSIT_VIEWS)[number]): readonly WealthRawPoint[] {
  const group = findWealthGroup(data, view.key);
  return group
    ? group.years.map(item => ({ year: item.year, value: item.perHousehold.deposits }))
    : data.series.map(row => ({ year: row.year, value: view.key === "perFamily" ? row.perHousehold.deposits : row.deposits }));
}

function renderWealthDepositsScene(ctx: AppContext): SceneView {
  const data = wealthData(ctx);
  const selection = wealthSelection(ctx, "conti");
  const view = WEALTH_DEPOSIT_VIEWS.find(item => item.key === selection["measure"]) ?? WEALTH_DEPOSIT_VIEWS[0];
  // I depositi possono mancare in un anno: gli anni senza il dato escono dalla linea
  // (il filtro è anche il restringimento di tipo), non ci entrano come zeri.
  const baseRows = wealthDepositRows(data, view);
  const points: readonly WealthTimePoint[] = baseRows
    .filter(hasFiniteValue)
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
  // Le quattro voci vanno sommate tutte e quattro: se la fonte non ne pubblica una, la
  // somma non esiste e il riquadro passa alla metrica di ripiego, invece di stampare un
  // totale più piccolo del vero.
  const investmentsOf = (groupRow: WealthGroupYear | undefined): number | null =>
    groupRow === undefined
      ? null
      : scaledAmount(
          sumPublished([
            groupRow.perHousehold.debtSecurities,
            groupRow.perHousehold.listedShares,
            groupRow.perHousehold.fundShares,
            groupRow.perHousehold.insurance
          ]),
          factor
        );
  const bandInvestments = view.key === "d10" ? investmentsOf(topGroup) : view.key === "b50" ? investmentsOf(bottomGroup) : null;
  // I depositi medi delle due fasce di confronto: mancano se manca la fascia in quell'anno
  // o se la fonte non pubblica la voce, e in entrambi i casi il riquadro dice "n.d.".
  const topDeposits = scaledAmount(topGroup?.perHousehold.deposits ?? null, factor);
  const bottomDeposits = scaledAmount(bottomGroup?.perHousehold.deposits ?? null, factor);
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
        : t`Sono euro come pubblicati: in euro di oggi il ${firstPoint.year} varrebbe ${formatCompactMoney(realStart)}, quindi dal ${firstPoint.year} al ${latestPoint.year} la variazione al netto dell’inflazione è ${formatPercent(realChange)}. Per vederla sul grafico scegli «Rivalutato a oggi», qui sopra.`;
  return {
    controls: controlSelect(
      "measure",
      t`Misura`,
      WEALTH_DEPOSIT_VIEWS.map(item => ({ value: item.key, label: item.label })),
      view.key
    ),
    stage: lightChartStage(t`Conti e depositi delle famiglie dal ${firstPoint.year} al ${latestPoint.year} (${view.label.toLocaleLowerCase(LANG)})`),
    mount: stage => {
      mountStageTimeLine(ctx, stage, points, selected.year, {
        formatValue: formatCompactMoney,
        axis: moneyAxis(points.map(point => point.value)),
        money: true,
        anatomy: true,
        // Con la misura nel nome: le quattro viste vanno da 54 mila euro per famiglia a
        // 1.360 miliardi nazionali, e senza dirlo lo screen reader le annuncia uguali.
        ariaTitle: t`Conti e depositi delle famiglie dal ${firstPoint.year} al ${latestPoint.year} (${view.label.toLocaleLowerCase(LANG)})`,
        onSelectYear: year => {
          selection["focus"] = String(year);
          renderWealthExplorer(ctx, "conti");
        }
      });
    },
    readout:
      metric(`${selected.year}`, formatCompactMoney(selected.value), withRevaluedNote(ctx, view.note, selected.year)) +
      (bandInvestments !== null
        ? metric(
            t`In titoli, fondi e polizze`,
            formatCompactMoney(bandInvestments),
            t`la stessa famiglia media, oltre ai conti: somma di quattro voci della fonte (titoli di debito, azioni quotate, quote di fondi e riserve assicurative), calcolata dal portale. Il quadro completo è in «Di che cosa è fatta la ricchezza delle famiglie?»`
          )
        : metric(
            t`Nel 10% più ricco`,
            formatCompactMoney(topDeposits),
            t`solo depositi medi per famiglia della fascia: i suoi investimenti sono contati a parte`
          )) +
      (view.key === "b50"
        ? metric(t`Nel 10% più ricco`, formatCompactMoney(topDeposits), t`depositi medi per famiglia della fascia`)
        : metric(t`Nella metà meno ricca`, formatCompactMoney(bottomDeposits), t`depositi medi per famiglia della fascia`)),
    boundary: t`Qui si contano solo i soldi tenuti liquidi: conti correnti, depositi a risparmio e strumenti simili.`,
    method: t`È la voce “Depositi” dei conti finanziari. Titoli, fondi, azioni e polizze non ci sono: sono contati a parte, e per le fasce si vedono in «Di che cosa è fatta la ricchezza delle famiglie?» scegliendo chi guardare. La media nasconde distanze grandi: una famiglia del 10% più ricco tiene sui conti molte volte quello che tiene una famiglia della metà meno ricca. Un “10% meno ricco” non esiste in questi dati: la fonte pubblica la parte bassa della classifica come metà meno ricca, in blocco unico. ${inflationNote}`,
    amounts: "euro",
    money: { year: selected.year, nominalValue: baseRows.find(item => item.year === selected.year)?.value ?? null },
    source: wealthSource(ctx)
  };
}

// La distanza in euro fra le medie di due fasce è aritmetica su valori pubblicati
// (la sottrazione è del portale, detta come tale). Va letta accanto al Gini: il
// Gini guarda le proporzioni, la distanza gli euro, e possono muoversi in
// direzioni diverse; idea ripresa da un'analisi del Tesoro neozelandese (AN 21/01).
function renderWealthGapScene(ctx: AppContext): SceneView {
  const data = wealthData(ctx);
  const selection = wealthSelection(ctx, "distanza");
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
    stage: lightChartStage(t`Distanza fra il patrimonio medio del 10% più ricco e quello della metà meno ricca, dal ${firstPoint.year} al ${latestPoint.year}`),
    mount: stage => {
      mountStageTimeLine(ctx, stage, points, selected.year, {
        formatValue: formatCompactMoney,
        // Senza un formato d'asse fisso le tacche sopra il milione leggono "3,0 mln €" e
        // quelle sotto "500.000 €": stessa colonna, due unità di misura.
        axis: moneyAxis(points.map(point => point.value)),
        money: true,
        anatomy: true,
        ariaTitle: t`Distanza fra il patrimonio medio del 10% più ricco e quello della metà meno ricca, dal ${firstPoint.year} al ${latestPoint.year}`,
        onSelectYear: year => {
          selection["focus"] = String(year);
          renderWealthExplorer(ctx, "distanza");
        }
      });
    },
    readout:
      metric(
        `${selected.year}`,
        formatCompactMoney(selected.value),
        withRevaluedNote(ctx, t`distanza fra il patrimonio medio delle due fasce`, selected.year)
      ) +
      metric(
        t`In proporzione`,
        ratio === null ? t`n.d.` : t`${decimalFormatter.format(ratio)} volte`,
        t`il patrimonio medio del 10% più ricco rispetto a quello della metà meno ricca: divisione fra due medie pubblicate, calcolo del portale`
      ) +
      metric(
        t`Indice di Gini`,
        row?.gini == null ? t`n.d.` : decimalFormatter.format(row.gini),
        t`la misura ufficiale di concentrazione nello stesso anno: 0 se i patrimoni sono tutti uguali, 100 se una famiglia ha tutto`
      ),
    boundary: t`Gini e distanza in euro misurano cose diverse: se tutti i patrimoni raddoppiassero, il Gini resterebbe fermo e la distanza raddoppierebbe.`,
    method: t`Per questo possono raccontare storie diverse sullo stesso anno. In Italia dal 2010 sono saliti entrambi. Ogni anno è fotografato all’ultimo trimestre pubblicato dalla Banca d’Italia: il quarto, tranne l’anno più recente se la serie si ferma prima. Le medie per fascia sono pubblicate dalla fonte; la sottrazione e il rapporto in volte sono calcoli del portale.`,
    amounts: "euro",
    money: { year: selected.year, nominalValue: topRow.perHousehold.netWealth - bottomRow.perHousehold.netWealth, derived: true },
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
  // Il valore delle case della famiglia media della fascia: qui è sempre pubblicato,
  // perché una fascia senza quel dato non entra nella simulazione.
  readonly housingPerHousehold: number;
  readonly perHousehold: WealthGroupPerHousehold;
}

interface WealthScenarioGain extends WealthScenarioBand {
  readonly newShare: number;
  readonly gain: number;
  readonly relGain: number | null;
}

// La simulazione parte dal totale nazionale e dal numero di famiglie: servono entrambi, e
// il numero di famiglie è già un calcolo del portale che può mancare.
interface WealthSeriesRowWithScenarioTotals extends WealthSeriesRow {
  readonly netWealth: number;
  readonly households: number;
}

function hasScenarioTotals(row: WealthSeriesRow): row is WealthSeriesRowWithScenarioTotals {
  return Number.isFinite(row.netWealth) && Number.isFinite(row.households);
}

// Simulazione dichiarata, ispirata all'analisi del Tesoro neozelandese "The Wealth
// Ladder" (AN 21/01): rincariamo solo le abitazioni sull'ultimo anno pubblicato e
// ripartiamo di nuovo il totale. Niente Gini qui: dalle sei fasce non si può
// ricalcolare l'indice ufficiale, quindi mostriamo solo quote e distanze.
// Le fasce di un anno: ognuna vuole la sua quota (calcolata da sync-wealth.ts sui totali pubblicati) e il valore delle case, perché il
// rincaro riguarda proprio le case e una fascia senza quel dato entrerebbe nella somma
// come se non ne avesse nemmeno una.
function wealthScenarioBands(data: WealthSnapshot, row: WealthSeriesRowWithScenarioTotals): readonly WealthScenarioBand[] {
  return data.groups.flatMap(group => {
    const groupRow = group.years.find(item => item.year === row.year);
    if (groupRow?.shareOfNetWealth == null || groupRow.perHousehold.housing === null) return [];
    const weight = (group.toPercentile - group.fromPercentile) / 100;
    return [
      {
        key: group.key,
        short: wealthGroupShort(group),
        share: groupRow.shareOfNetWealth,
        netWealth: (row.netWealth * groupRow.shareOfNetWealth) / 100,
        housing: groupRow.perHousehold.housing * row.households * weight,
        housingPerHousehold: groupRow.perHousehold.housing,
        perHousehold: groupRow.perHousehold
      }
    ];
  });
}

// Chi sta in una fascia, senza cifre: il riquadro sotto le barre spiega la fascia scelta, le cifre
// stanno sulla barra e nel pulsante.
function wealthGroupWho(group: WealthGroup): string {
  return group.key === "b50"
    ? t`Le famiglie dalla prima alla 50ª su cento nella classifica del patrimonio`
    : t`Le famiglie fra la ${group.fromPercentile}ª e la ${group.toPercentile}ª posizione su cento`;
}

function renderWealthScenarioScene(ctx: AppContext): SceneView {
  const data = wealthData(ctx);
  const years = data.series.filter(hasScenarioTotals);
  const selection = wealthSelection(ctx, "scenario");
  const pct = [10, 20, 30].includes(Number(selection["pct"])) ? Number(selection["pct"]) : 10;
  // La simulazione ripartisce di nuovo tutto il patrimonio netto fra le fasce: se ne manca
  // anche una il valore delle case è incompleto e ogni quota nuova sarebbe sbagliata.
  // Si prende quindi l'ultimo anno completo, non l'ultimo pubblicato: la risposta e la frase
  // dell'immagine dicono di quale anno si parla, quindi il salto indietro è dichiarato.
  const complete = [...years]
    .reverse()
    .map(candidate => ({ row: candidate, bands: wealthScenarioBands(data, candidate) }))
    .find(item => hasCompleteWealthGroups(item.bands));
  if (!complete) return unavailableScene(t`Nessun anno con la ripartizione per fasce completa in questi dati.`, wealthSource(ctx));
  const row = complete.row;
  const bands = complete.bands;
  const housingTotal = bands.reduce((sum, band) => sum + band.housing, 0);
  const newTotal = row.netWealth + (housingTotal * pct) / 100;
  const factor = inflationFactor(ctx, row.year);
  const gains: readonly WealthScenarioGain[] = bands.map(band => ({
    ...band,
    newShare: ((band.netWealth + (band.housing * pct) / 100) / newTotal) * 100,
    gain: ((band.housingPerHousehold * pct) / 100) * factor,
    relGain: band.perHousehold.netWealth > 0 ? ((band.housingPerHousehold * pct) / 100 / band.perHousehold.netWealth) * 100 : null
  }));
  const topBand = gains.find(band => band.key === "d10");
  const bottomBand = gains.find(band => band.key === "b50");
  // Le due fasce agli estremi sono la lettura della scena: senza una delle due il confronto
  // non esiste, e mostrare solo le barre di mezzo direbbe un'altra cosa.
  if (!topBand || !bottomBand) return unavailableScene(t`Nessun anno con la ripartizione per fasce completa in questi dati.`, wealthSource(ctx));
  // Fondo scala fisso sul rincaro più alto simulabile (+30%): normalizzando sul massimo
  // dello scenario scelto il disegno restava identico passando da +10% a +30%, cioè il comando
  // principale della scena sembrava rotto. È la base del grafico a voci.
  const fullScaleGain = Math.max(...gains.map(band => band.housingPerHousehold * 0.3 * factor));
  // Senza una scelta del lettore la risposta è la metà meno ricca: pochi euro, ma la fascia per
  // cui il rincaro pesa di più sul patrimonio che ha già.
  const selected = gains.find(band => band.key === selection["slice"]) ?? bottomBand;
  const items: readonly CategoryBarItem[] = gains.map(band => {
    const group = must(findWealthGroup(data, band.key), `fascia ${band.key}`);
    return { key: band.key, short: band.short, label: `${wealthGroupWho(group)}.`, value: band.gain };
  });
  const selectedItem = must(
    items.find(item => item.key === selected.key),
    "fascia scelta"
  );
  // Un elenco solo (D38): una riga per fascia con il nome, la barra e la cifra, il guadagno in euro e
  // quanto vale sul patrimonio che la famiglia media della fascia ha già. Le barre stanno sulla stessa
  // scala con le case a +10, +20 o +30%: il fondo è il guadagno più alto a +30%. La fascia toccata
  // diventa la risposta.
  // Una cifra per riga (D38): il guadagno in euro. Quanto vale sul patrimonio che la fascia ha già sta
  // nei dettagli, per la fascia della risposta.
  const rowFigure = (item: CategoryBarItem): string => `+${formatCompactMoney(item.value)}`;
  return {
    controls: "",
    // Il rincaro si sceglie con tre pillole sopra l'elenco (un comando solo, più basso del menu: la
    // scheda entra in un telefono, D38).
    stage:
      stageSwitch(
        "pct",
        t`Rincaro simulato delle case`,
        [
          { value: "10", label: "+10%" },
          { value: "20", label: "+20%" },
          { value: "30", label: "+30%" }
        ],
        String(pct)
      ) +
      categoryListStage(items, {
        ariaLabel: t`Quanto guadagnerebbe in euro la famiglia media di ogni fascia nel ${row.year}, con le case a +${pct}%`,
        selected: selection["slice"] === undefined ? null : selectedItem.key,
        base: fullScaleGain,
        figure: rowFigure
      }),
    readout:
      metric(t`${selected.short}, ${row.year}: guadagno con le case a +${pct}%`, `+${formatCompactMoney(selected.gain)}`, revaluedValueNote(ctx, row.year)) +
      metric(
        t`Sul patrimonio che ha già`,
        selected.relGain === null ? t`n.d.` : `+${decimalFormatter.format(selected.relGain)}%`,
        t`il guadagno diviso per il patrimonio netto medio della fascia, calcolo del portale`
      ) +
      // "po’" con l'apostrofo tipografico: tidyLabel rimette gli accenti alle etichette BDAP
      // scritte "Competitivita'", e con l'apostrofo dritto trasformava "un po'" in "un pò".
      metric(
        t`Le quote`,
        `${decimalFormatter.format(topBand.share)}% → ${decimalFormatter.format(topBand.newShare)}%`,
        t`la fetta del totale in mano al 10% più ricco scenderebbe un po’: in proporzione guadagna meno delle altre fasce`
      ),
    caption: t`Simulazione del portale, in euro per famiglia media.`,
    boundary: t`Si muove solo il valore delle case: affitti, mutui, altri prezzi e comportamenti restano quelli dell’ultimo anno. Le barre stanno sulla scala del rincaro a +30%.`,
    method: t`È una simulazione del portale, non un dato pubblicato, fatta sull’ultimo anno disponibile. Chi ha quasi tutto in case guadagna pochi euro ma tanto in proporzione; chi ha molto altro guadagna molti euro ma pochi punti. Per questo un rincaro allarga le distanze in euro mentre avvicina le quote: lo stesso risultato trovato dal Tesoro della Nuova Zelanda, da cui viene l'idea. La percentuale è calcolata sul patrimonio netto, cioè dopo aver tolto mutui e altri debiti: per la metà meno ricca la casa da sola vale già più di tutto il patrimonio netto della fascia, quindi quel numero misura anche quanto la fascia è indebitata. Nella domanda «Com'è fatta questa ricchezza?» lo stesso rapporto è calcolato sulle attività totali, e viene più basso. E le fasce non distinguono chi la casa la possiede da chi è in affitto: per chi non possiede nulla, ogni rincaro allontana il primo gradino della scala.`,
    amounts: "euro",
    money: { year: row.year, nominalValue: (selected.housingPerHousehold * pct) / 100, derived: true },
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
  const selection = wealthSelection(ctx, "gradino");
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
    stage: lightChartStage(t`Quota di persone con costi della casa oltre il 40% del reddito, dal ${first.year} al ${latestPoint.year}: ${tenure.label}`),
    mount: stage => {
      mountStageTimeLine(ctx, stage, points, selected.year, {
        formatValue: percent,
        // Sull'asse le tacche sono multipli di cinque: il decimale ("35,0%") allargava la
        // colonna senza aggiungere niente, e la larghezza andava via al grafico.
        axis: plainAxis(t`%`),
        // È una quota: fra due anni la differenza si misura in punti, non in percentuale.
        share: true,
        zeroBased: true,
        anatomy: true,
        breakLabel: t`interruzione di serie segnalata da Eurostat`,
        ariaTitle: t`Quota di persone con costi della casa oltre il 40% del reddito, dal ${first.year} al ${latestPoint.year}: ${tenure.label}`,
        onSelectYear: year => {
          selection["focus"] = String(year);
          renderWealthExplorer(ctx, "gradino");
        }
      });
    },
    readout:
      metric(t`${selected.year}, oltre il 40% del reddito per la casa`, percent(selected.value)) +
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
        t`${selected.value - first.value >= 0 ? "+" : "−"}${decimalFormatter.format(Math.abs(selected.value - first.value))}\u00a0punti`,
        t`variazione della quota dal primo anno pubblicato al ${selected.year}; nel mezzo il massimo è ${percent(peak.value)} nel ${peak.year}`
      ),
    caption: t`Eurostat: costi per abitare (affitto, mutuo, utenze), non il prezzo per comprare casa.`,
    boundary: t`La curva conta quanto si spende per abitare (affitto, interessi del mutuo, utenze), non il prezzo per comprare casa.`,
    method: t`Nei costi dell’abitazione Eurostat conta anche la manutenzione, ma non la parte di rata che ripaga il capitale. La curva dice solo quante persone spendono oltre il 40% del proprio reddito per abitare, e non scende in modo regolare: nel gruppo scelto sale fino al ${peak.year} e poi cambia strada più volte. Da questi dati non si legge il perché (redditi, canoni e tassi dei mutui si muovono insieme), e non significa che comprare la prima casa sia diventato più facile: il prezzo d’acquisto qui non entra. Questa scena usa Eurostat, non la Banca d’Italia: il patrimonio delle persone in affitto non si può incrociare con i decili delle altre domande di questa pagina.`,
    amounts: "share",
    source: `${dataset ? `${t`Fonte: Eurostat, EU-SILC, dati trasmessi dall’Italia tramite ISTAT`} · <a href="${escapeHtml(dataset.apiUrl)}" target="_blank" rel="noreferrer">${t`apri la serie`} ↗</a>` : t`Fonte: Eurostat, EU-SILC, dati trasmessi dall’Italia tramite ISTAT`} · ${t`divario fra i gruppi: calcolo del portale`}`
  };
}

// L'id della scheda di una scena nella pagina: la prima è #wealth-playground, com'era il pannello
// unico, così i link vecchi a quell'ancora portano alla prima scheda.
function wealthSectionId(scene: WealthSceneId): string {
  return scene === "quanto" ? "wealth-playground" : `wealth-${scene}`;
}

// Gli anni come li scrive l'URL.
function wealthUrlYears(rows: readonly { readonly year: number }[]): readonly string[] {
  return rows.map(row => String(row.year));
}

// I valori che ogni scena accetta da un link (acceptSceneUrl in chart-state.ts): gli anni che la sua
// serie disegna, le fasce, le voci, le misure, i rincari e i gruppi dei menu. Gli anni di «Com'è
// cambiata nel tempo?», dei conti e del gradino dipendono dalla misura o dal gruppo, quindi si
// leggono per quelli del link se sono validi, altrimenti per quelli di partenza. Un valore scritto a
// mano, o rimasto da una versione vecchia della pagina, non arriva alla scena e non torna nell'URL.
function wealthUrlValues(ctx: AppContext, sceneId: WealthSceneId, restored: SceneSelection): SceneUrlValues {
  const data = ctx.state.wealth;
  if (data === null) return {};
  const groupKeys = data.groups.map(group => group.key);
  switch (sceneId) {
    case "distribuzione":
      return { year: wealthUrlYears(data.series.filter(hasNetWealth)), slice: groupKeys };
    case "composizione":
      return { year: wealthUrlYears(data.series.filter(hasTotalAssets)), band: ["all", "confronto", ...groupKeys], slice: WEALTH_COMPOSITION_KEYS };
    case "quanto":
      return { focus: wealthUrlYears(data.series.filter(row => Number.isFinite(WEALTH_TOTAL_VALUE.median(row)))) };
    case "distanza": {
      const top = findWealthGroup(data, "d10");
      const bottom = findWealthGroup(data, "b50");
      const published = (group: WealthGroup | undefined, year: number): boolean => group?.years.some(item => item.year === year) === true;
      return { focus: wealthUrlYears(data.series.filter(row => published(top, row.year) && published(bottom, row.year))) };
    }
    case "scenario":
      return { pct: ["10", "20", "30"], slice: groupKeys };
    case "gradino": {
      const tenure = WEALTH_LADDER_TENURES.find(item => item.id === restored["tenure"]) ?? WEALTH_LADDER_TENURES[0];
      const rows = ctx.state.households?.series.filter(row => row[tenure.id] != null) ?? [];
      return { tenure: WEALTH_LADDER_TENURES.map(item => item.id), focus: wealthUrlYears(rows) };
    }
    case "conti": {
      const view = WEALTH_DEPOSIT_VIEWS.find(item => item.key === restored["measure"]) ?? WEALTH_DEPOSIT_VIEWS[0];
      return { measure: WEALTH_DEPOSIT_VIEWS.map(item => item.key), focus: wealthUrlYears(wealthDepositRows(data, view).filter(hasFiniteValue)) };
    }
    default:
      return assertNever(sceneId, "wealthUrlValues");
  }
}

// Sette schede fisse, una per scena, tutte leggere (D38): due in vista (con «Dove ti collochi?» in
// mezzo) e cinque in «Altre domande sulla ricchezza», in fondo. La prima dice nella didascalia come si
// sceglie un anno. Il mazzo resta dichiarato (senza pulsanti) perché ?scene= nei link vecchi e in
// quelli di Condividi dice a quale scheda appartengono ?anno=, ?voce= e le altre scelte. Come per
// debito e pensioni, il pannello nasce con il contesto in mano: niente controller costruito all'import.
export function createWealthPlayground(ctx: AppContext): PlaygroundController {
  const cards = wealthScenes.map(scene =>
    mountPlayground<WealthSceneId>(ctx, {
      anatomy: true,
      light: true,
      touchHint: scene.id === "quanto",
      fixedScene: scene.id,
      chartStateKey: `ricchezza.${scene.id}`,
      deck: {
        attr: "wealth-scene-id",
        urlParam: "scene",
        readSceneId: state => state.wealthSceneId,
        writeSceneId: (state, sceneId) => {
          state.wealthSceneId = sceneId;
        }
      },
      deckScenes: wealthScenes,
      sceneUrlKeys: {
        distribuzione: { year: "anno", slice: "voce" },
        composizione: { year: "anno", band: "fascia", slice: "voce" },
        quanto: { focus: "anno" },
        distanza: { focus: "anno" },
        scenario: { pct: "rincaro", slice: "voce" },
        gradino: { focus: "anno", tenure: "abitazione" },
        conti: { focus: "anno", measure: "misura" }
      },
      sceneUrlValues: (sceneId, restored) => wealthUrlValues(ctx, sceneId, restored),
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
      // Ogni scheda ha la sua domanda e nessun occhiello (D38); niente commutatore degli euro nella
      // scheda: sta in testa alla pagina. La didascalia è il nodo -boundary, sotto il grafico.
      elementsFor: () => {
        const prefix = wealthSectionId(scene.id);
        const details = document.getElementById(`${prefix}-details`);
        return {
          deck: null,
          number: null,
          title: document.getElementById(`${prefix}-title`),
          lead: null,
          controls: document.getElementById(`${prefix}-controls`),
          stage: document.getElementById(`${prefix}-stage`),
          readout: document.getElementById(`${prefix}-readout`),
          boundary: document.getElementById(`${prefix}-boundary`),
          source: document.getElementById(`${prefix}-source`),
          playground: document.getElementById(prefix),
          details: details instanceof HTMLDetailsElement ? details : null,
          method: document.getElementById(`${prefix}-method`)
        };
      },
      guard: () => !!(ctx.state.wealth && ctx.state.households),
      onControlChange: (_sceneId, key, selection) => {
        // Cambiando misura o gruppo cambia la serie: l'anno scelto sull'altra non vale più, e la scheda
        // torna all'ultimo. Vale per la misura scelta dal menu («Conti e depositi») come per quella
        // scelta dall'interruttore sotto il grafico («Com'è cambiata nel tempo?»): anche i comandi sul
        // palco passano da updateControl (playground.ts), e quindi da qui.
        if (key === "measure") delete selection["focus"];
        if (key === "tenure") delete selection["focus"];
      }
    })
  );
  return {
    render: sceneId => {
      cards.forEach((card, index) => {
        if (sceneId === undefined || wealthScenes[index]?.id === sceneId) card.render();
      });
    },
    bind: () => {
      cards.forEach(card => {
        card.bind();
      });
      // Le schede dentro il dettaglio delle altre domande si disegnano quando il lettore lo apre.
      document.querySelectorAll("#ricchezza details.page-detail").forEach(details => {
        details.addEventListener("toggle", () => {
          cards.forEach(card => {
            card.render();
          });
        });
      });
      // Un'ancora nuova (un link nella pagina, un indirizzo scritto a mano) porta alla sua scheda.
      // Tornando indietro da un'ancora l'indirizzo resta senza: non c'è niente da raggiungere, e
      // ?scene= della scheda toccata per ultima riportava lì chi tornava indietro.
      if (ctx.elements.wealthPlayground)
        window.addEventListener("hashchange", () => {
          if (!window.location.hash) return;
          restoreWealthLocation();
        });
    }
  };
}

// Un link con ?scene= o con l'ancora di una scheda porta a quella scheda, e se sta nel dettaglio
// chiuso delle altre domande lo apre. La prima scheda no: sta già sotto il titolo, e scorrere fino
// a lei nasconderebbe la domanda e la risposta (cardToScrollTo, come su /pensioni). Le ancore del
// pannello unico di prima valgono solo insieme a ?scene=, che dice di quale scheda si parla.
export function restoreWealthLocation(): void {
  const id = cardToScrollTo(new URLSearchParams(window.location.search), window.location.hash.slice(1), {
    sceneParam: "scene",
    cards: Object.fromEntries(wealthScenes.map(scene => [scene.id, wealthSectionId(scene.id)])),
    firstCard: wealthSectionId("quanto"),
    sceneAnchors: ["wealth-playground", "wealth-playground-stage", "ricchezza-esplora"]
  });
  const target = id === null ? null : document.getElementById(id);
  if (!target) return;
  // La scheda resta agganciata in cima finché le schede sopra di lei finiscono di crescere
  // (holdCardInView): con un solo scorrimento, a 390px i conti si fermavano a 492px dal bordo.
  const scroll = (): void => {
    holdCardInView(target);
  };
  // Il dettaglio disegna le sue schede quando si apre (l'ascoltatore di bind, registrato prima):
  // si scorre dopo, quando le schede che stanno sopra quella chiesta hanno già la loro altezza.
  // Scorrendo subito, le tre schede sopra i conti crescevano dopo e la spingevano giù.
  const details = target.closest("details");
  if (details instanceof HTMLDetailsElement && !details.open) {
    details.addEventListener("toggle", scroll, { once: true });
    details.open = true;
  } else scroll();
}

// Ridisegna la pagina, o la sola scheda che è cambiata. Non decide quale scheda racconta l'URL: lo
// decidono il tocco e il fuoco sulla scheda (pointerdown e focusin in mountPlayground) e i suoi
// comandi. onSelectYear arriva anche al solo passaggio del puntatore sul grafico: prima bastava
// sfiorare una linea del tempo per portare via l'URL alla scheda che il lettore aveva toccato.
export function renderWealthExplorer(ctx: AppContext, sceneId?: WealthSceneId): void {
  playground(ctx, "wealth").render(sceneId);
}
