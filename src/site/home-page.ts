// La home sul modello A2. Quasi tutto è già nell'HTML: frase, cifre, barre e righe delle missioni e
// delle imposte le scrive scripts/build-leads.ts da src/site/home-model.ts, e le righe si aprono da
// sole (<details>). Qui resta quello che ha bisogno del browser: il grafico della scheda scura «È sempre
// stato così?» (la linea del sito, con tastiera, confronto fra due anni e tabella), che segue
// «Come pubblicato / Rivalutato a oggi», e l'elenco delle fonti nei dettagli della domanda 1.

import { renderEchartsTimeLine } from "./app/charts.ts";
import { formatCompactMoney, moneyAxis } from "./app/format.ts";
import { LOCALE_TAG, t } from "./app/i18n.ts";
import { inflationFactor } from "./app/inflation.ts";
import type { AppContext } from "./context.ts";
import { must } from "./errors.ts";
import { homeTexts, homeWidths } from "./home-model.ts";
import { moneyFormatters } from "./leads.ts";
import { escapeHtml } from "./text.ts";
import type { PlaygroundController } from "./types.ts";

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

// Le scritte e le barre della home riscritte dallo snapshot arrivato, con le stesse funzioni di
// scripts/build-leads.ts: se l'HTML è indietro rispetto ai dati, a dati arrivati la pagina dice quello
// che dice lo snapshot (SITO-03). Di solito non cambia niente.
function renderTexts(ctx: AppContext): void {
  const accounts = must(ctx.state.accounts, "state-account.json");
  const formatters = moneyFormatters(LOCALE_TAG);
  const texts = homeTexts(t, formatters, accounts);
  const widths = homeWidths(t, formatters, accounts);
  for (const node of document.querySelectorAll("main [data-lead]")) {
    if (!(node instanceof HTMLElement)) continue;
    const text = texts?.[node.dataset["lead"] ?? ""];
    if (text !== undefined && node.textContent !== text) node.textContent = text;
  }
  for (const node of document.querySelectorAll("main [data-lead-width]")) {
    if (!(node instanceof HTMLElement)) continue;
    const width = widths?.[node.dataset["leadWidth"] ?? ""];
    if (width !== undefined) node.style.width = width;
  }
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
  const stage = chart.parentElement;
  const details = stage?.querySelector(":scope > .card-details > .card-details-body");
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
    zeroBased: true
  });
}

export function createHomeController(ctx: AppContext): PlaygroundController {
  // L'anno scelto sul grafico della scheda scura vive qui, nel controllo della pagina.
  const selected: { year: number | null } = { year: null };
  return {
    render() {
      renderTexts(ctx);
      renderHistory(ctx, selected);
    },
    bind() {
      renderSources(ctx);
    }
  };
}
