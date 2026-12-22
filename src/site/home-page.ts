// La home sul modello A2 e su «Il dato parla da sé». Quasi tutto è già nell'HTML: frase, cifre,
// barre, scontrino e pile li scrive scripts/build-leads.ts da src/site/home-model.ts. Qui resta quello che ha
// bisogno del browser: il grafico della scheda scura «È sempre stato così?» (la linea del sito, con
// tastiera, confronto fra due anni e tabella), che segue «Come pubblicato / Rivalutato a oggi», l'elenco
// delle fonti nei dettagli della domanda 1 e l'ingresso dei disegni quando arrivano in vista.

import { renderEchartsTimeLine } from "./app/charts.ts";
import { bindScrollEdge } from "./chart-frame.ts";
import { formatCompactMoney, moneyAxis } from "./app/format.ts";
import { LOCALE_TAG, t } from "./app/i18n.ts";
import { inflationFactor } from "./app/inflation.ts";
import type { AppContext } from "./context.ts";
import { must } from "./errors.ts";
import { homeClasses, homeHeights, homeHistoryNote, homeMissions, homeRow, homeTexts, homeWidths } from "./home-model.ts";
import { writeLeads } from "./lead-writer.ts";
import { moneyFormatters } from "./leads.ts";
import { bindReveals } from "./reveal.ts";
import { escapeHtml } from "./text.ts";
import type { InflationSnapshot, PlaygroundController, StateAccountSnapshot } from "./types.ts";
import { renderInflationNote } from "./app/inflation-note.ts";
import { scrollToHash } from "./page-module.ts";

const SOURCE_ROLES = ["actual", "budget", "spending-detail", "revenue-detail", "spending-deep", "revenue-deep"] as const;

function sourceLabel(role: string): string {
  switch (role) {
    case "actual":
      return t`Rendiconto`;
    case "budget":
      return t`Legge di bilancio`;
    case "spending-detail":
      return t`Dettaglio spese`;
    case "revenue-detail":
      return t`Dettaglio entrate`;
    case "spending-deep":
      return t`Spese per missione`;
    case "revenue-deep":
      return t`Entrate analitiche`;
    default:
      return t`Fonte`;
  }
}

// Le sei tabelle BDAP da cui escono le cifre della home: il nome leggibile in prima riga, il codice
// sotto in piccolo. L'indirizzo è la risposta JSON dell'API CKAN, non una pagina: la riga lo dice.
function renderSources(ctx: AppContext): void {
  const accounts = must(ctx.state.accounts, "state-account.json");
  const target = document.querySelector("[data-home-sources]");
  if (!(target instanceof HTMLElement)) return;
  const known: readonly string[] = SOURCE_ROLES;
  const datasets = [...accounts.source.datasets].sort((a, b) => known.indexOf(a.role) - known.indexOf(b.role));
  target.innerHTML = `<div class="account-sources"><p>${t`Le fonti di questa scheda`}</p><ul>${datasets
    .map(
      source =>
        `<li><a href="${escapeHtml(source.apiUrl)}" target="_blank" rel="noreferrer">${sourceLabel(source.role)} ↗</a><small>${t`scheda del dataset in formato JSON`} · ${escapeHtml(source.code)}</small></li>`
    )
    .join("")}</ul></div>`;
}

// Le scritte, la barra e le fasce della home riscritti dallo snapshot arrivato, con le stesse
// funzioni di scripts/build-leads.ts: se l'HTML è indietro rispetto ai dati, a dati arrivati la pagina
// dice quello che dice lo snapshot (SITO-03). Di solito non cambia niente.
function renderTexts(ctx: AppContext): void {
  const accounts = must(ctx.state.accounts, "state-account.json");
  const formatters = moneyFormatters(LOCALE_TAG);
  writeLeads({
    texts: homeTexts(t, formatters, accounts),
    widths: homeWidths(t, formatters, accounts),
    heights: homeHeights(t, formatters, accounts),
    classes: homeClasses(t, formatters, accounts)
  });
  renderOtherMissions(ctx);
}

// L'ultima riga dello scontrino somma le missioni più piccole: aprendola si leggono una per una, con
// il loro importo. L'elenco si scrive qui, e la riga per aprirlo compare solo quando c'è.
function renderOtherMissions(ctx: AppContext): void {
  const accounts = must(ctx.state.accounts, "state-account.json");
  const target = document.querySelector("[data-home-others]");
  const list = target?.querySelector("ul");
  const row = homeRow(accounts);
  const missions = row === null ? null : homeMissions(t, moneyFormatters(LOCALE_TAG), row);
  if (!(target instanceof HTMLElement) || !(list instanceof HTMLElement) || missions === null) return;
  // Ogni capitolo nella misura delle righe sopra, euro ogni 100, e accanto l'importo in miliardi.
  list.innerHTML = missions.others
    .map(item => `<li><span>${escapeHtml(item.name)}</span><b>${escapeHtml(item.figure)}</b><small>${escapeHtml(item.value)}</small></li>`)
    .join("");
  target.hidden = missions.others.length < 2;
}

// La scheda scura: quanto restava da finanziare ogni anno (spese autorizzate meno entrate previste),
// in euro dell'anno o rivalutati a oggi. La frase in cima resta quella scritta nell'HTML: dice le
// cifre come pubblicate, e i dettagli lo dicono.
function renderHistory(ctx: AppContext, selected: { year: number | null }): void {
  const accounts = must(ctx.state.accounts, "state-account.json");
  const points = accounts.series.map(row => ({
    year: row.year,
    value: (row.actual.finalSpending - row.actual.finalRevenue) * inflationFactor(ctx, row.year)
  }));
  selected.year ??= points.at(-1)?.year ?? null;
  const chart = document.getElementById("home-history-chart");
  if (!chart) return;
  const caption = document.querySelector("[data-home-history-caption]");
  if (caption instanceof HTMLElement)
    caption.textContent =
      ctx.state.valueMode === "real"
        ? t`Saldo netto da finanziare, previsioni definitive del rendiconto. Grafico in euro del ${ctx.state.inflationBaseYear}, rivalutazione del portale con l’indice ISTAT dei prezzi. La frase in cima resta in euro dell’anno, come pubblicati.`
        : t`Saldo netto da finanziare, previsioni definitive del rendiconto. Grafico e frase in cima in euro dell’anno, come pubblicati.`;
  // Il titolo del grafico dice in quali euro è la linea: nella lettura alla cieca cinque lettori su sette
  // non sapevano se gli anni lontani fossero corretti per l'inflazione (22 dicembre 2026).
  const stage = chart.parentElement;
  const heading = stage?.querySelector("h3");
  if (heading)
    heading.textContent =
      ctx.state.valueMode === "real"
        ? t`Spese meno entrate dello Stato, miliardi di euro del ${ctx.state.inflationBaseYear}, corretti per l’inflazione`
        : t`Spese meno entrate dello Stato, miliardi di euro, non corretti per l’inflazione`;
  // Il grafico sta in un riquadro con il suo titolo; i dettagli sono quelli della scheda.
  const details = chart.closest("article")?.querySelector(":scope > .card-details > .card-details-body");
  if (stage && details instanceof HTMLElement) ctx.cardDetails.set(stage, details);
  // Scegliere un anno sposta solo il punto segnato: la frase in cima dice la serie intera.
  renderEchartsTimeLine(ctx, chart, points, selected.year, {
    onSelectYear: year => {
      selected.year = year;
      renderHistory(ctx, selected);
    },
    formatValue: value => formatCompactMoney(value),
    axis: moneyAxis(points.map(point => point.value)),
    ariaTitle: t`Da finanziare, anno per anno`,
    valueLabel: t`Da finanziare`,
    dark: true,
    anatomy: true,
    money: true,
    zeroBased: true,
    // Il salto scritto sulla linea, accanto al suo anno: solo sulle cifre come pubblicate, da cui è calcolato.
    annotation: ctx.state.valueMode === "real" ? null : homeHistoryNote(t, moneyFormatters(LOCALE_TAG), accounts)
  });
}

// L'interruttore dell'unità della scomposizione facoltativa: cambia solo le scritte (euro ogni 100 o
// miliardi), mai il disegno, che resta sugli importi pieni. Le due unità sono tutte e due nell'HTML e il
// foglio di stile mostra quella scelta.
function bindFlowUnits(): void {
  const body = document.querySelector("main [data-flow-unit]");
  if (!(body instanceof HTMLElement)) return;
  const buttons = [...body.querySelectorAll("[data-flow-unit-choice]")].filter((node): node is HTMLButtonElement => node instanceof HTMLButtonElement);
  for (const button of buttons) {
    button.addEventListener("click", () => {
      const unit = button.dataset["flowUnitChoice"] ?? "hundred";
      body.dataset["flowUnit"] = unit;
      for (const other of buttons) {
        const pressed = other === button;
        other.classList.toggle("active", pressed);
        other.setAttribute("aria-pressed", String(pressed));
      }
    });
  }
}

// La prova con i lettori (docs/prove-lettori/2026-12-entrate-e-spese.md): ?prova=barre apre la
// scomposizione con le due barre (A), ?prova=flusso la apre con il diagramma di flusso (B) al posto delle
// barre, stesse cifre e stesse parole. Senza il parametro la scomposizione è chiusa e ha le barre: il
// diagramma non è adottato.
type FlowTrial = "barre" | "flusso" | null;

function flowTrial(): FlowTrial {
  const value = new URLSearchParams(window.location.search).get("prova");
  return value === "barre" || value === "flusso" ? value : null;
}

// Il diagramma B, alla larghezza del riquadro, dal suo modulo caricato solo per la prova. Se le etichette
// non ci stanno (budgetSankeySvg dà null) restano le due barre.
async function renderFlowTrial(ctx: AppContext): Promise<void> {
  if (flowTrial() !== "flusso") return;
  const drawing = document.querySelector("main [data-flow-drawing]");
  const simple = drawing?.querySelector("[data-flow-simple]");
  const row = homeRow(must(ctx.state.accounts, "state-account.json"));
  if (!(drawing instanceof HTMLElement) || !(simple instanceof HTMLElement) || row === null) return;
  const { budgetSankeySvg } = await import("./budget-sankey.ts");
  const svg = budgetSankeySvg(t, moneyFormatters(LOCALE_TAG), row, drawing.clientWidth);
  let holder = drawing.querySelector("[data-flow-sankey]");
  if (svg === null) {
    holder?.remove();
    simple.hidden = false;
    return;
  }
  if (!(holder instanceof HTMLElement)) {
    holder = Object.assign(document.createElement("div"), { className: "flow-sankey-box" });
    holder.setAttribute("data-flow-sankey", "");
    drawing.append(holder);
  }
  if (holder.innerHTML !== svg) holder.innerHTML = svg;
  simple.hidden = true;
}

function bindFlowTrial(ctx: AppContext): void {
  const trial = flowTrial();
  const more = document.getElementById("entrate-e-spese");
  const drawing = document.querySelector("main [data-flow-drawing]");
  if (trial === null || !(more instanceof HTMLDetailsElement) || !(drawing instanceof HTMLElement)) return;
  more.open = true;
  if (trial !== "flusso") return;
  const draw = (): void => {
    void renderFlowTrial(ctx);
  };
  more.addEventListener("toggle", draw);
  if (typeof ResizeObserver === "function") new ResizeObserver(draw).observe(drawing);
  draw();
}

export function createHomeController(ctx: AppContext): PlaygroundController {
  // L'anno scelto sul grafico della scheda scura vive qui, nel controllo della pagina.
  const selected: { year: number | null } = { year: null };
  return {
    render() {
      renderTexts(ctx);
      void renderFlowTrial(ctx);
      renderHistory(ctx, selected);
    },
    bind() {
      renderSources(ctx);
      // La tabella della scomposizione ha tre colonne e sul telefono scorre di lato: la sfumatura sul
      // bordo destro lo dice finché c'è altro da vedere, come nelle altre tabelle dei dettagli.
      for (const box of document.querySelectorAll(".flow-details .card-table")) if (box instanceof HTMLElement) bindScrollEdge(box);
      bindFlowUnits();
      bindFlowTrial(ctx);
      bindReveals(document);
    }
  };
}

// A dati arrivati (src/site/pages.ts): il conto e l'inflazione. Frase, cifre e barre sono già nell'HTML
// (scripts/build-leads.ts); qui si disegnano la scheda scura e le fonti.
export function startPage(context: AppContext, [accounts, inflation]: readonly [StateAccountSnapshot, InflationSnapshot]): void {
  const { state } = context;
  state.accounts = accounts;
  state.inflation = inflation;
  state.inflationIndex = inflation.index;
  state.inflationBaseYear = accounts.coverage.latestActualYear;
  const home = createHomeController(context);
  context.playgrounds.set("accounts", home);
  home.render();
  // «Come pubblicato / Rivalutato a oggi» nella scheda scura segue la scelta arrivata con ?euro=oggi.
  renderInflationNote(context);
  home.bind();
  scrollToHash();
}
