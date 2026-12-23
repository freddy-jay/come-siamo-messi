// /regioni su «Il dato parla da sé». Quasi tutto è già nell'HTML: frasi, cifre, larghezze e classi le
// scrive scripts/build-leads.ts da src/site/regioni-model.ts per il territorio di partenza, e i dettagli
// si aprono da soli (<details>). Qui resta quello che ha bisogno del browser: il menu del territorio, che
// riscrive insieme risposta, punti, storia, tabelle e file (consegna: un aggiornamento solo, atomico);
// il grafico della terza domanda; le tabelle e i file CSV dei dettagli; i disegni che entrano quando
// arrivano sullo schermo; la scelta nell'indirizzo (?regione=), così un link riapre lo stesso territorio.
// Tutte le cifre sono in euro correnti: la pagina non rivaluta.

import { renderEchartsTimeLine } from "./app/charts.ts";
import { moneyAxis } from "./app/format.ts";
import { LOCALE_TAG, t } from "./app/i18n.ts";
import { bindScrollEdge } from "./chart-frame.ts";
import { cardTableMarkup } from "./card-table.ts";
import type { AppContext } from "./context.ts";
import { writeLeads } from "./lead-writer.ts";
import {
  DEFAULT_TERRITORY,
  euroFigure,
  historySeries,
  rankingCsv,
  regionsClasses,
  regionsTables,
  regionsTexts,
  regionsWidths,
  territoryCode,
  territoryCsv,
  territoryCsvName
} from "./regioni-model.ts";
import { lensMarkup, lensTerritory, transfersTable, transfersTexts, transfersWidths, type RegionsData } from "./regioni-transfers.ts";
import { bindReveals } from "./reveal.ts";
import type { ComuniTransfersSnapshot, PlaygroundController, TerritorialAccountsSnapshot } from "./types.ts";
import { echartsReady } from "./echarts.ts";

// Il parametro dell'indirizzo: lo stesso della pagina di prima, con gli stessi codici CPT, così i link
// vecchi con ?regione= riaprono il territorio giusto.
const PARAM = "regione";

// Le scritte, i punti e i quadratini per il territorio scelto, con le stesse funzioni di
// scripts/build-leads.ts: se l'HTML è indietro rispetto ai dati, a dati arrivati la pagina dice quello che
// dice lo snapshot (SITO-03).
function renderTexts(data: TerritorialAccountsSnapshot, code: string): void {
  writeLeads({
    texts: regionsTexts(t, LOCALE_TAG, data, code),
    widths: regionsWidths(data, code),
    classes: regionsClasses(data, code)
  });
}

// Le tabelle: la classifica non dipende dal territorio e si scrive una volta, così chi l'ha fatta
// scorrere resta dov'era; le altre due seguono il territorio scelto.
function renderTables(data: TerritorialAccountsSnapshot, code: string, ranking: boolean): void {
  const tables = regionsTables(t, LOCALE_TAG, data, code);
  if (tables === null) return;
  for (const node of document.querySelectorAll("[data-regions-table]")) {
    if (!(node instanceof HTMLElement)) continue;
    const kind = node.dataset["regionsTable"];
    const table = kind === "ranking" ? (ranking ? tables.ranking : null) : kind === "territory" ? tables.territory : kind === "history" ? tables.history : null;
    if (table === null) continue;
    node.innerHTML = cardTableMarkup(table);
    // Una tabella più larga del telefono scorre nel suo riquadro, e il bordo destro sfuma finché c'è
    // altro da vedere (data-more).
    const box = node.querySelector(".card-table");
    if (box instanceof HTMLElement) bindScrollEdge(box);
  }
}

// I file CSV dei dettagli, scritti nella pagina dalle stesse righe delle tabelle: un indirizzo data:,
// senza oggetti da liberare quando il territorio cambia. Senza JavaScript i link restano nascosti.
function renderFiles(data: TerritorialAccountsSnapshot, code: string): void {
  const files = { ranking: rankingCsv(t, data), territory: territoryCsv(t, data, code) };
  for (const link of document.querySelectorAll("a[data-regions-csv]")) {
    if (!(link instanceof HTMLAnchorElement)) continue;
    const kind = link.dataset["regionsCsv"];
    const text = kind === "ranking" ? files.ranking : kind === "territory" ? files.territory : null;
    if (text === null) continue;
    // Il segno d'ordine dei byte in testa fa leggere a un foglio di calcolo le lettere accentate.
    link.href = `data:text/csv;charset=utf-8,${encodeURIComponent(`\ufeff${text}`)}`;
    if (kind === "territory") link.download = territoryCsvName(data, code);
    link.hidden = false;
  }
}

// Il grafico della terza domanda: il residuo per abitante del territorio scelto, anno per anno, sulla
// linea del sito con la fila degli anni e «Confronta due anni». La tabella dei valori sta nei dettagli del
// riquadro (ctx.cardDetails).
function renderHistory(ctx: AppContext, data: TerritorialAccountsSnapshot, state: RegionsState): void {
  const chart = document.getElementById("regions-history-chart");
  if (!chart) return;
  const panel = chart.parentElement;
  const details = panel?.querySelector(":scope > .card-details > .card-details-body");
  if (panel && details instanceof HTMLElement) ctx.cardDetails.set(panel, details);
  const points = historySeries(data, state.code);
  const years = points.flatMap(point => (point.value === null ? [] : [point.year]));
  if (state.year === null || !years.includes(state.year)) state.year = years.at(-1) ?? null;
  const figure = (value: number): string => euroFigure(t, LOCALE_TAG, value);
  renderEchartsTimeLine(ctx, chart, points, state.year, {
    onSelectYear: year => {
      state.year = year;
      renderHistory(ctx, data, state);
    },
    formatValue: figure,
    tableFormat: figure,
    axis: moneyAxis(points.map(point => point.value)),
    ariaTitle: t`Entrate meno spese per abitante del territorio scelto, anno per anno`,
    valueLabel: t`Entrate meno spese per abitante`,
    missingNote: () => t`abitanti non pubblicati da Eurostat per quell’anno`,
    anatomy: true,
    centredLastYear: true,
    firstValue: false,
    zeroBased: true
  });
  const box = panel?.querySelector(":scope > .card-details .card-table");
  if (box instanceof HTMLElement) bindScrollEdge(box);
}

// La mappa dei comuni: la lente ha un menu suo e segue anche quello della terza domanda; finché nessuno sceglie sta sul
// territorio con la parte più alta.
function renderTransfers(data: RegionsData, chosen: string | null): void {
  writeLeads({ texts: transfersTexts(t, LOCALE_TAG, data.transfers), widths: transfersWidths(data.transfers) });
  const lens = document.getElementById("regions-lens");
  if (lens) lens.innerHTML = lensMarkup(t, LOCALE_TAG, data, chosen);
  const select = document.getElementById("regions-lens-territory");
  if (select instanceof HTMLSelectElement) select.value = lensTerritory(data.transfers, chosen)?.code ?? "";
  const table = document.getElementById("regions-transfers-table");
  if (table) table.innerHTML = cardTableMarkup(transfersTable(t, LOCALE_TAG, data));
}

interface RegionsState {
  // Il territorio scelto, sempre un codice dello snapshot.
  code: string;
  // Il territorio nella lente della mappa dei comuni; null finché nessuno sceglie, da un menu o dall'indirizzo.
  lens: string | null;
  // L'anno scelto sul grafico della storia.
  year: number | null;
}

// Il territorio dall'indirizzo: un codice ignoto si ignora e sparisce dall'indirizzo, così il link che
// si condivide dopo non lo porta con sé.
function askedTerritory(data: TerritorialAccountsSnapshot): string {
  const url = new URL(window.location.href);
  const asked = url.searchParams.get(PARAM);
  const code = territoryCode(data, asked);
  if (asked !== null && asked !== code) {
    url.searchParams.delete(PARAM);
    window.history.replaceState(window.history.state, "", url);
  }
  return code;
}

function writeTerritory(code: string): void {
  const url = new URL(window.location.href);
  if (code === DEFAULT_TERRITORY) url.searchParams.delete(PARAM);
  else url.searchParams.set(PARAM, code);
  window.history.replaceState(window.history.state, "", url);
}

export function createRegionsController(ctx: AppContext, data: TerritorialAccountsSnapshot, transfers: ComuniTransfersSnapshot): PlaygroundController {
  // askedTerritory toglie dall'indirizzo un codice ignoto: se il parametro resta, è una scelta.
  const code = askedTerritory(data);
  const state: RegionsState = { code, lens: new URL(window.location.href).searchParams.has(PARAM) ? code : null, year: null };
  let rankingWritten = false;
  let bound = false;
  // Tutto quello che dipende dal territorio, insieme: frasi, punti, tabelle, file e storia.
  const render = (): void => {
    renderTexts(data, state.code);
    renderTables(data, state.code, !rankingWritten);
    rankingWritten = true;
    renderFiles(data, state.code);
    renderHistory(ctx, data, state);
    renderTransfers({ accounts: data, transfers }, state.lens);
  };
  return {
    render,
    bind() {
      if (bound) return;
      bound = true;
      // I disegni sotto il primo schermo si scoprono quando arrivano in vista, una volta sola.
      bindReveals(document);
      // Un link della pagina che porta a dei dettagli li apre: chiusi, non mostrerebbero la tabella promessa.
      for (const link of document.querySelectorAll('main a[href="#residuo-dettagli"]'))
        link.addEventListener("click", () => {
          const details = document.getElementById("residuo-dettagli");
          if (details instanceof HTMLDetailsElement) details.open = true;
        });
      const lens = document.getElementById("regions-lens-territory");
      if (lens instanceof HTMLSelectElement) {
        lens.disabled = false;
        lens.addEventListener("change", () => {
          state.lens = territoryCode(data, lens.value);
          renderTransfers({ accounts: data, transfers }, state.lens);
        });
      }
      const select = document.getElementById("regions-territory");
      if (!(select instanceof HTMLSelectElement)) return;
      select.value = state.code;
      select.disabled = false;
      select.addEventListener("change", () => {
        const code = territoryCode(data, select.value);
        if (code === state.code) return;
        state.code = code;
        state.lens = code;
        writeTerritory(code);
        render();
      });
    }
  };
}

// I link della pagina di prima portano ancora alla domanda giusta: la classifica (#regions-residual) alla
// prima, la storia (#regions-history, #regions-more) alla terza; la scheda della spesa dello Stato
// (#regions-state, #regions-state-card) non c'è più e porta in cima. Le chiavi della consegna (#residual,
// #components, #history) valgono come le ancore nuove. L'indirizzo si riscrive senza i parametri di prima
// (?anno=, ?misura=, ?anno-stato=): la pagina mostra l'ultimo anno con gli abitanti di tutti i territori.
const LEGACY_ANCHORS: Readonly<Record<string, string>> = {
  "regions-residual": "residuo",
  "regions-history": "storia",
  "regions-more": "storia",
  "regions-state": "regioni",
  "regions-state-card": "regioni",
  "regions-explorer": "residuo",
  residual: "residuo",
  components: "componenti",
  history: "storia"
};

const LEGACY_PARAMS: readonly string[] = ["anno", "misura", "anno-stato"];

export function restoreRegionsLocation(): void {
  const url = new URL(window.location.href);
  const legacyParams = LEGACY_PARAMS.some(name => url.searchParams.has(name));
  for (const name of LEGACY_PARAMS) url.searchParams.delete(name);
  const asked = url.hash.slice(1);
  const id = LEGACY_ANCHORS[asked] ?? asked;
  const target = id ? document.getElementById(id) : null;
  const address = `${url.pathname}${url.search}`;
  if (!target) {
    if (legacyParams) window.history.replaceState(window.history.state, "", `${address}${url.hash}`);
    return;
  }
  const details = target.closest("details");
  if (details instanceof HTMLDetailsElement) details.open = true;
  if (legacyParams || asked !== id) window.history.replaceState(window.history.state, "", `${address}#${id}`);
  target.scrollIntoView({ block: "start" });
}

// A dati arrivati (src/site/pages.ts): frasi e barre per il territorio chiesto, la storia, tabelle e file.
export function startPage(context: AppContext, [data, transfers]: readonly [TerritorialAccountsSnapshot, ComuniTransfersSnapshot]): void {
  const page = createRegionsController(context, data, transfers);
  context.playgrounds.set("regions", page);
  page.render();
  page.bind();
  restoreRegionsLocation();
  // La storia arriva con ECharts: allora la pagina si ridisegna.
  void echartsReady().then(() => {
    page.render();
  });
}
