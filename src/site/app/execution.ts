// /previsto-e-speso, «Lo Stato spende davvero quello che mette in bilancio?»: tre schede leggere (D38).
// Le spese autorizzate e pagate nell'anno dal 2011, con l'anno da scegliere toccando il grafico e il
// confronto fra due anni; le voci di spesa che restano indietro, con la serie della voce scelta; le
// entrate previste e riscosse, con la loro serie. Tutto dal rendiconto per capitolo del MEF su BDAP
// (execution.json); il modello e le risposte stanno in execution-model.ts, che scripts/build-leads.ts usa
// per scriverle nell'HTML alla prima resa. Il modulo arriva con import() solo su questa pagina
// (initializeExecution in app.ts, page-start.ts).

import { revenueCollectionTotals, spendingExecutionTotals } from "../budget-totals.ts";
import type { AppContext } from "../context.ts";
import { playground } from "../context.ts";
import { assertNever } from "../errors.ts";
import {
  allItemRows,
  executionLead,
  type ExecutionPoint,
  type ItemRow,
  type ItemSeriesPoint,
  ITEM_COUNT,
  itemFigure,
  itemName,
  itemRows,
  itemSeries,
  laggingItem,
  largestVariation,
  paidShare,
  revenueFigure,
  revenueSeries,
  spendingFigure,
  spendingSeries
} from "../execution-model.ts";
import { glossaryLink } from "../glossary.ts";
import type { AnalysesDataset, ExecutionSceneId, ExecutionSnapshot, PlaygroundController, SceneSelection, SceneView } from "../types.ts";
import { cardToScrollTo, type SceneUrlValues } from "./chart-state.ts";
import { lightChartStage, mountStageTimeLine, type TimeLinePoint } from "./charts.ts";
import { MONEY_FORMATTERS, decimalFormatter, escapeHtml, formatCompactMoney, formatDate, moneyAxis } from "./format.ts";
import { LOCALE_TAG, t } from "./i18n.ts";
import { type PlaygroundScene, holdCardInView, metric, metricFigure, mountPlayground, unavailableScene } from "./playground.ts";

export const executionScenes: readonly PlaygroundScene<ExecutionSceneId>[] = [{ id: "spending" }, { id: "items" }, { id: "revenue" }];

// L'id della scheda di una scena nella pagina. Le due schede di prima (spese, entrate) tengono il loro
// id, così i link condivisi con l'ancora (#spese-finali, #entrate-finali) aprono ancora la scheda giusta.
function executionSectionId(scene: ExecutionSceneId): string {
  switch (scene) {
    case "spending":
      return "spese-finali";
    case "items":
      return "voci-di-spesa";
    case "revenue":
      return "entrate-finali";
    default:
      return assertNever(scene, "executionSectionId");
  }
}

function executionSelection(ctx: AppContext, id: ExecutionSceneId): SceneSelection {
  const selection: SceneSelection = ctx.state.executionSelections[id] ?? {};
  ctx.state.executionSelections[id] = selection;
  return selection;
}

// L'anno scelto in una scheda, se la serie lo ha; altrimenti l'ultimo.
function selectedYear(selection: SceneSelection, points: readonly ExecutionPoint[]): number | null {
  const chosen = Number(selection["focus"]);
  if (points.some(point => point.year === chosen)) return chosen;
  return points.at(-1)?.year ?? null;
}

// Le due linee di una scheda: la cifra della risposta (pagato, riscosso) e, in grigio, il tetto
// (autorizzato, previsto). Un anno senza valore (una voce che quell'anno non c'è) resta un buco.
function actualPoints(points: readonly ItemSeriesPoint[]): readonly TimeLinePoint[] {
  return points.map(point => ({ year: point.year, value: point.actual }));
}

function plannedPoints(points: readonly ItemSeriesPoint[]): readonly TimeLinePoint[] {
  return points.map(point => ({ year: point.year, value: point.planned }));
}

// La pubblicazione BDAP di un anno: ogni anno del rendiconto è una pubblicazione sua.
function yearDataset(data: ExecutionSnapshot, role: string, year: number): AnalysesDataset | undefined {
  return data.source.datasets.find(item => item.role === role && item.title.startsWith(`${year} `));
}

function executionSource(data: ExecutionSnapshot, role: "budget-execution" | "revenue-collection", year: number): string {
  const dataset = yearDataset(data, role, year);
  const what = role === "budget-execution" ? t`apri il rendiconto delle spese ${year}` : t`apri il rendiconto delle entrate ${year}`;
  const link = dataset ? ` · <a href="${escapeHtml(dataset.apiUrl)}" target="_blank" rel="noreferrer">${escapeHtml(what)} ↗</a>` : "";
  const updated = dataset ? ` · ${t`pubblicato il ${formatDate(dataset.updated)}`}` : "";
  return `${escapeHtml(t`Fonte: BDAP · Ragioneria Generale dello Stato, rendiconto generale dello Stato`)}${link}${updated} · ${escapeHtml(t`dati letti il ${formatDate(data.source.retrievedAt)}`)}`;
}

// Una cifra dei dettagli con la nota in HTML, perché la nota porta una glossa che rimanda al vocabolario:
// metric() la scriverebbe come testo. Per il resto fa come metric(): «n.d.» per una cifra che manca, e la
// classe wordy per una cifra lunga.
function metricWithGloss(label: string, value: string | null, noteHtml: string): string {
  const html = metric(label, value);
  return html.replace(/<\/div>$/, `<small>${noteHtml}</small></div>`);
}

// «89,6 pagati» su 100 euro autorizzati, calcolo del portale; «n.d.» se l'autorizzato non è positivo.
function shareText(share: number | null, verb: string): string | null {
  return share === null ? null : `${decimalFormatter.format(share)} ${verb}`;
}

const ROUNDING = t`Le quote sono calcoli del portale sui valori pieni.`;

function renderSpendingScene(ctx: AppContext): SceneView {
  const data = ctx.state.execution;
  if (data === null) return unavailableScene(t`Nessun anno del rendiconto è disponibile in questi dati.`, "");
  const series = spendingSeries(data);
  const first = series[0];
  const year = selectedYear(executionSelection(ctx, "spending"), series);
  const point = series.find(item => item.year === year);
  const row = data.budgetExecution.find(item => item.year === year);
  if (first === undefined || year === null || point === undefined || row === undefined)
    return unavailableScene(t`Nessun anno del rendiconto è disponibile in questi dati.`, "");
  const last = series.at(-1)?.year ?? year;
  const totals = spendingExecutionTotals(row);
  const peak = largestVariation(data);
  const title = t`Spese finali dello Stato pagate nell’anno e autorizzate, dal ${first.year} al ${last}`;
  return {
    controls: "",
    stage: lightChartStage(title),
    mount: stage => {
      mountStageTimeLine(ctx, stage, actualPoints(series), year, {
        formatValue: value => formatCompactMoney(value),
        axis: moneyAxis(series.flatMap(item => [item.planned, item.actual])),
        anatomy: true,
        seriesName: t`Pagato`,
        reference: { name: t`Autorizzato`, points: plannedPoints(series) },
        valueLabel: t`Pagato nell’anno`,
        ariaTitle: title,
        onSelectYear: chosen => {
          executionSelection(ctx, "spending")["focus"] = String(chosen);
          renderExecutionExplorer(ctx, "spending");
        }
      });
    },
    readout:
      metricFigure(spendingFigure(t, MONEY_FORMATTERS, point)) +
      metricWithGloss(
        t`Su 100 euro autorizzati · ${year}`,
        shareText(paidShare(point), t`pagati`),
        t`la ${glossaryLink("previsione-definitiva", t`previsione definitiva`, LOCALE_TAG)} è il tetto di spesa di fine anno: calcolo del portale`
      ) +
      metricWithGloss(
        t`Arretrati pagati · ${year}`,
        formatCompactMoney(totals.paidResiduals),
        t`${glossaryLink("impegno", t`impegni`, LOCALE_TAG)} degli anni prima saldati in quest’anno, fuori da questo confronto`
      ) +
      metric(t`Legge di bilancio · ${year}`, formatCompactMoney(totals.initial), t`previsione iniziale votata dal Parlamento, poi cambiata durante l’anno`),
    caption: t`Pagato nell’anno e, in grigio tratteggiato, spese autorizzate: rendiconto MEF. Non pagato nell’anno non vuol dire risparmiato.`,
    boundary: t`Spendere meno dell’autorizzato non vuol dire per forza risparmiare: può essere efficienza, un rinvio o una spesa mai fatta. Una parte si paga negli anni dopo, come arretrati.`,
    method: [
      t`Autorizzato è la previsione definitiva: la legge di bilancio votata dal Parlamento più le variazioni decise durante l’anno, il tetto di spesa di fine anno. È lo stesso numero che il resto del sito chiama spese autorizzate.`,
      t`Pagato nell’anno è il pagato di competenza: le spese di quell’anno pagate nello stesso anno. Gli arretrati (impegni presi negli anni prima e pagati adesso) restano fuori dalla linea e stanno qui sopra.`,
      t`Sono le spese finali, come nel resto del sito: le somme dei capitoli del rendiconto pubblicato dal MEF su BDAP, senza il rimborso dei prestiti in scadenza. In questi dati il rendiconto per capitolo parte dal ${first.year}.`,
      peak === null || peak.amount <= 0
        ? ""
        : t`Le variazioni più grandi sono del ${peak.year}: ${formatCompactMoney(peak.amount)} aggiunti alla legge di bilancio durante l’anno, ed è per questo che lì la linea dell’autorizzato sale di colpo.`,
      ROUNDING
    ]
      .filter(Boolean)
      .join("\n"),
    source: executionSource(data, "budget-execution", year)
  };
}

// La riga di una voce: nome, pagato su autorizzato in miliardi, e una barra su un binario lungo quanto
// l'autorizzato della voce. Grigia; la voce scelta prende il colore della scelta (aria-pressed). Toccarla
// apre i dettagli, dove la serie della voce scelta sta in cima (data-stage-detail, come l'elenco per voci).
function itemRowMarkup(item: ItemRow, selected: string): string {
  const width = item.planned > 0 ? Math.max(0, Math.min(100, (item.actual / item.planned) * 100)) : 0;
  const figure = `${decimalFormatter.format(item.actual / 1_000_000_000)} <small>${escapeHtml(t`su ${decimalFormatter.format(item.planned / 1_000_000_000)}`)}</small>`;
  return `<li><button type="button" class="bar-row execution-item" data-stage-key="item" data-stage-value="${escapeHtml(item.code)}" data-stage-detail aria-pressed="${item.code === selected}"><span class="bar-row-name">${escapeHtml(itemName(t, item))}</span><span class="bar-row-figure">${figure}</span><span class="bar-row-track" aria-hidden="true"><span class="bar-row-bar is-context" style="width:${width.toFixed(2)}%"></span></span></button></li>`;
}

const billionsOf = (value: number | null): string => (value === null ? t`n.d.` : decimalFormatter.format(value / 1_000_000_000));

function shareCell(point: Pick<ItemSeriesPoint, "planned" | "actual">): string {
  const share = point.planned === null || point.actual === null ? null : paidShare({ planned: point.planned, actual: point.actual });
  return share === null ? t`n.d.` : decimalFormatter.format(share);
}

function cardTable(label: string, caption: string, head: readonly string[], rows: readonly (readonly string[])[]): string {
  const body = rows
    .map(([first = "", ...rest]) => `<tr><th scope="row">${escapeHtml(first)}</th>${rest.map(cell => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`)
    .join("");
  return `<div class="card-table" tabindex="0" role="region" aria-label="${escapeHtml(label)}"><table><caption>${escapeHtml(caption)}</caption><thead><tr>${head.map(cell => `<th scope="col">${escapeHtml(cell)}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table></div>`;
}

// La serie della voce scelta, nei dettagli e in cima: anno, autorizzato e pagato in miliardi, quota pagata.
// Un anno senza la voce resta una riga «n.d.».
function itemSeriesTable(name: string, series: readonly ItemSeriesPoint[]): string {
  return cardTable(
    t`La serie della voce, scorre se non entra`,
    t`${name}, in miliardi di euro, dal più recente`,
    [t`Anno`, t`Autorizzato`, t`Pagato`, t`Su 100`],
    [...series].reverse().map(point => [String(point.year), billionsOf(point.planned), billionsOf(point.actual), shareCell(point)])
  );
}

// Tutte le voci dell'anno, nei dettagli: nome, autorizzato e pagato in miliardi (l'unità sta nel titolo
// della tabella, così le colonne restano strette sul telefono) e quota pagata.
function itemsTable(data: ExecutionSnapshot, year: number): string {
  return cardTable(
    t`Tutte le voci di spesa, scorre se non entra`,
    t`Tutte le voci di spesa del ${year}, in miliardi di euro, dalla più grande`,
    [t`Voce`, t`Autorizzato`, t`Pagato`, t`Su 100`],
    allItemRows(data, year).map(item => [itemName(t, item), billionsOf(item.planned), billionsOf(item.actual), shareCell(item)])
  );
}

function renderItemsScene(ctx: AppContext): SceneView {
  const data = ctx.state.execution;
  if (data === null) return unavailableScene(t`Nessun anno del rendiconto è disponibile in questi dati.`, "");
  const selection = executionSelection(ctx, "items");
  const years = data.budgetExecution.map(row => row.year);
  const chosenYear = Number(selection["focus"]);
  const year = years.includes(chosenYear) ? chosenYear : years.at(-1);
  if (year === undefined) return unavailableScene(t`Nessun anno del rendiconto è disponibile in questi dati.`, "");
  const rows = itemRows(data, year);
  // La voce: quella scelta dal lettore se quell'anno c'è, altrimenti la meno pagata dell'anno.
  const item = rows.find(row => row.code === selection["item"]) ?? laggingItem(rows);
  if (item === null) return unavailableScene(t`Nessuna voce di spesa è disponibile in questi dati.`, executionSource(data, "budget-execution", year));
  const name = itemName(t, item);
  const share = paidShare(item);
  const label = t`Le ${ITEM_COUNT} voci di spesa più grandi, ${year}: miliardi pagati nell’anno su quelli autorizzati, dalla più pagata alla meno pagata. Tocca una voce per la sua serie, nei dettagli.`;
  return {
    controls: "",
    stage: `<ol class="bar-rows execution-items" aria-label="${escapeHtml(label)}">${rows.map(row => itemRowMarkup(row, item.code)).join("")}</ol>`,
    // L'anno delle righe: «Tutti gli anni ▾», nei dettagli della scheda leggera.
    year: { key: "focus", selected: year, years },
    readout:
      metricFigure(itemFigure(t, MONEY_FORMATTERS, year, item)) +
      metric(t`Su 100 euro autorizzati · ${year}`, shareText(share, t`pagati`), t`calcolo del portale`) +
      metric(t`Arretrati pagati · ${year}`, formatCompactMoney(item.residualsPaid), t`impegni degli anni prima saldati in quest’anno su questa voce`) +
      `<p class="execution-official">${escapeHtml(t`Nel rendiconto: «${item.official}»`)}</p>` +
      itemSeriesTable(name, itemSeries(data, item.code)) +
      itemsTable(data, year),
    caption: t`Miliardi pagati nell’anno su quelli autorizzati, le ${ITEM_COUNT} voci più grandi: il binario è tutto l’autorizzato, la barra il pagato. Tocca una voce per la sua serie dal ${years[0] ?? year}.`,
    boundary: t`Una voce pagata poco nell’anno non è per forza una voce che non si spende: le opere durano più anni e si pagano anche dopo, come arretrati.`,
    method: [
      t`Le voci sono le categorie economiche del rendiconto dello Stato, con i nomi riscritti in italiano corrente; il nome ufficiale è sotto la cifra. Sono le ${ITEM_COUNT} più grandi per spese autorizzate nell’ultimo anno, le stesse in ogni anno; tutte le altre sono nella tabella qui sopra.`,
      t`La lunghezza della barra è il pagato diviso l’autorizzato della voce: calcolo del portale. La voce di partenza è la meno pagata dell’anno scelto.`,
      ROUNDING
    ].join("\n"),
    source: executionSource(data, "budget-execution", year)
  };
}

function renderRevenueScene(ctx: AppContext): SceneView {
  const data = ctx.state.execution;
  if (data === null) return unavailableScene(t`Nessun anno del rendiconto è disponibile in questi dati.`, "");
  const series = revenueSeries(data);
  const first = series[0];
  const year = selectedYear(executionSelection(ctx, "revenue"), series);
  const point = series.find(item => item.year === year);
  const row = data.revenueCollection.find(item => item.year === year);
  if (first === undefined || year === null || point === undefined || row === undefined)
    return unavailableScene(t`Nessun anno del rendiconto è disponibile in questi dati.`, "");
  const last = series.at(-1)?.year ?? year;
  const totals = revenueCollectionTotals(row);
  const collectedOfAssessed = totals.assessed > 0 ? (totals.collected / totals.assessed) * 100 : null;
  const title = t`Entrate finali dello Stato riscosse nell’anno e previste, dal ${first.year} al ${last}`;
  return {
    controls: "",
    stage: lightChartStage(title),
    mount: stage => {
      mountStageTimeLine(ctx, stage, actualPoints(series), year, {
        formatValue: value => formatCompactMoney(value),
        axis: moneyAxis(series.flatMap(item => [item.planned, item.actual])),
        anatomy: true,
        seriesName: t`Riscosso`,
        reference: { name: t`Previsto`, points: plannedPoints(series) },
        valueLabel: t`Riscosso nell’anno`,
        ariaTitle: title,
        onSelectYear: chosen => {
          executionSelection(ctx, "revenue")["focus"] = String(chosen);
          renderExecutionExplorer(ctx, "revenue");
        }
      });
    },
    readout:
      metricFigure(revenueFigure(t, MONEY_FORMATTERS, point)) +
      metricWithGloss(
        t`Accertato · ${year}`,
        formatCompactMoney(totals.assessed),
        t`${glossaryLink("accertato", t`accertato`, LOCALE_TAG)}: il diritto a incassare maturato nell’anno; ne è stato riscosso ${shareText(collectedOfAssessed, t`su 100`) ?? t`n.d.`} (calcolo del portale)`
      ) +
      metricWithGloss(
        t`Versato in Tesoreria · ${year}`,
        formatCompactMoney(totals.paidToTreasury),
        t`${glossaryLink("versato", t`versato`, LOCALE_TAG)}: arrivato nel conto dello Stato in Banca d’Italia`
      ) +
      metric(
        t`Riscosso ma non ancora versato · ${year}`,
        formatCompactMoney(totals.awaitingTransfer),
        t`già incassato, non ancora in Tesoreria (il conto dello Stato in Banca d’Italia)`
      ),
    caption: t`Riscosso nell’anno e, in grigio tratteggiato, entrate previste: rendiconto MEF. Quello che manca non misura l’evasione.`,
    boundary: t`Le somme da riscuotere non coincidono con l’evasione: contano tempi, residui e regole di contabilizzazione.`,
    method: [
      t`Previsto è la previsione definitiva delle entrate finali; riscosso è quanto è entrato nell’anno: il versato in Tesoreria più quello già riscosso e non ancora versato. Senza i nuovi prestiti, come nel resto del sito.`,
      t`L’accertato (il diritto a incassare) può superare il previsto: non è un tetto di bilancio. In questi dati il rendiconto per capitolo parte dal ${first.year}.`,
      ROUNDING
    ].join("\n"),
    source: executionSource(data, "revenue-collection", year)
  };
}

// I valori che ogni scheda accetta da un link: gli anni che ha, e le voci della scheda delle voci.
function executionUrlValues(ctx: AppContext, sceneId: ExecutionSceneId): SceneUrlValues {
  const data = ctx.state.execution;
  if (data === null) return {};
  const years = data.budgetExecution.map(row => String(row.year));
  switch (sceneId) {
    case "spending":
      return { focus: years };
    case "items": {
      const latest = data.budgetExecution.at(-1)?.year;
      return { focus: years, item: latest === undefined ? [] : itemRows(data, latest).map(row => row.code) };
    }
    case "revenue":
      return { focus: data.revenueCollection.map(row => String(row.year)) };
    default:
      return assertNever(sceneId, "executionUrlValues");
  }
}

// Tre schede fisse, una per scena: ?scene= dice a quale appartengono ?anno= e ?voce=.
export function createExecutionPlayground(ctx: AppContext): PlaygroundController {
  const cards = executionScenes.map(scene =>
    mountPlayground<ExecutionSceneId>(ctx, {
      anatomy: true,
      light: true,
      touchHint: scene.id === "spending",
      fixedScene: scene.id,
      chartStateKey: `previsto.${scene.id}`,
      deck: {
        attr: "execution-scene-id",
        urlParam: "scene",
        readSceneId: state => state.executionSceneId,
        writeSceneId: (state, sceneId) => {
          state.executionSceneId = sceneId;
        }
      },
      deckScenes: executionScenes,
      sceneUrlKeys: { spending: { focus: "anno" }, items: { focus: "anno", item: "voce" }, revenue: { focus: "anno" } },
      sceneUrlValues: sceneId => executionUrlValues(ctx, sceneId),
      readSelections: state => state.executionSelections,
      renderers: {
        spending: () => renderSpendingScene(ctx),
        items: () => renderItemsScene(ctx),
        revenue: () => renderRevenueScene(ctx)
      },
      elementsFor: () => {
        const prefix = executionSectionId(scene.id);
        const details = document.getElementById(`${prefix}-details`);
        return {
          deck: null,
          number: null,
          title: null,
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
      guard: () => ctx.state.execution !== null
    })
  );
  return {
    render: sceneId => {
      cards.forEach((card, index) => {
        if (sceneId === undefined || executionScenes[index]?.id === sceneId) card.render();
      });
      if (sceneId === undefined) renderExecutionIntro(ctx);
    },
    bind: () => {
      cards.forEach(card => {
        card.bind();
      });
      window.addEventListener("hashchange", restoreExecutionLocation);
    }
  };
}

// La frase d'apertura è già nell'HTML (scripts/build-leads.ts); si riscrive solo se lo snapshot
// arrivato dice qualcosa di diverso.
function renderExecutionIntro(ctx: AppContext): void {
  const answer = document.querySelector("[data-lead='execution']");
  const data = ctx.state.execution;
  if (!(answer instanceof HTMLElement) || data === null) return;
  const lead = executionLead(t, MONEY_FORMATTERS, data);
  if (lead !== null && answer.textContent !== lead) answer.textContent = lead;
}

export function restoreExecutionLocation(): void {
  const id = cardToScrollTo(new URLSearchParams(window.location.search), window.location.hash.slice(1), {
    sceneParam: "scene",
    cards: Object.fromEntries(executionScenes.map(scene => [scene.id, executionSectionId(scene.id)])),
    firstCard: executionSectionId("spending"),
    sceneAnchors: []
  });
  const target = id === null ? null : document.getElementById(id);
  if (target) holdCardInView(target);
}

export function renderExecutionExplorer(ctx: AppContext, sceneId?: ExecutionSceneId): void {
  playground(ctx, "execution").render(sceneId);
}
