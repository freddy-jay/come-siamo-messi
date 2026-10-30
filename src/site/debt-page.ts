// /debito-pubblico sul modello A2. Quasi tutto è già nell'HTML: frasi, cifre e barre le scrive
// scripts/build-leads.ts da src/site/debt-model.ts, e le righe si aprono da sole (<details>). Qui
// resta quello che ha bisogno del browser: i quattro grafici a linee (il debito in euro e in
// percentuale del PIL nella scheda scura, gli interessi della PA e quelli autorizzati dallo Stato),
// ognuno con la tabella dei valori nel suo riquadro chiuso, e la riscrittura delle frasi dagli
// snapshot arrivati. Tutte le cifre sono come pubblicate dalla fonte: la pagina non rivaluta.

import { renderEchartsTimeLine, type TimeLinePoint } from "./app/charts.ts";
import { decimalFormatter, formatCompactMoney, moneyAxis, plainAxis } from "./app/format.ts";
import { LOCALE_TAG, t } from "./app/i18n.ts";
import { debtShareNote, type ChartNote } from "./chart-notes.ts";
import type { AppContext } from "./context.ts";
import { debtTexts, debtWidths, type DebtPageData } from "./debt-model.ts";
import { moneyFormatters } from "./leads.ts";
import type { PlaygroundController } from "./types.ts";

// Le scritte e le barre riscritte dagli snapshot arrivati, con le stesse funzioni di
// scripts/build-leads.ts: se l'HTML è indietro rispetto ai dati, a dati arrivati la pagina dice quello
// che dicono gli snapshot (SITO-03). Di solito non cambia niente.
function renderTexts(data: DebtPageData): void {
  const formatters = moneyFormatters(LOCALE_TAG);
  const lang = document.documentElement.lang === "en" ? "en" : "it";
  const texts = debtTexts(t, formatters, lang, data);
  const widths = debtWidths(t, formatters, data);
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

interface LineSpec {
  readonly id: string;
  readonly points: readonly TimeLinePoint[];
  readonly ariaTitle: string;
  readonly valueLabel: string;
  readonly kind: "money" | "share";
  readonly dark: boolean;
  // La nota sul salto più ampio (src/site/chart-notes.ts): solo sul grafico della quota sul PIL.
  readonly annotation: ChartNote | null;
}

function lineSpecs(data: DebtPageData): readonly LineSpec[] {
  return [
    {
      id: "debt-history-euro",
      points: data.debt.stock.map(row => ({ year: row.year, value: row.euro, flag: row.flags?.["euro"] ?? null })),
      ariaTitle: t`Debito pubblico in euro, anno per anno`,
      valueLabel: t`Debito`,
      kind: "money",
      dark: true,
      annotation: null
    },
    {
      id: "debt-history-ratio",
      points: data.debt.stock.map(row => ({ year: row.year, value: row.gdpShare, flag: row.flags?.["gdpShare"] ?? null })),
      ariaTitle: t`Debito pubblico in percentuale del PIL, anno per anno`,
      valueLabel: t`% del PIL`,
      kind: "share",
      dark: true,
      annotation: debtShareNote(t, moneyFormatters(LOCALE_TAG), data.debt)
    },
    {
      id: "debt-interest-pa",
      points: data.debt.interest.map(row => ({ year: row.year, value: row.euro, flag: row.flags?.["euro"] ?? null })),
      ariaTitle: t`Interessi passivi di tutta la pubblica amministrazione, anno per anno`,
      valueLabel: t`Interessi della PA`,
      kind: "money",
      dark: false,
      annotation: null
    },
    {
      id: "debt-interest-state",
      points: data.account.series.map(row => ({ year: row.year, value: row.actual.interestSpending })),
      ariaTitle: t`Interessi autorizzati dal bilancio dello Stato, anno per anno`,
      valueLabel: t`Autorizzati dallo Stato`,
      kind: "money",
      dark: false,
      annotation: null
    }
  ];
}

// Un grafico: l'anno scelto si sposta con il tocco o le frecce, e la tabella dei valori, «Tutti gli
// anni» e il confronto fra due anni stanno nei dettagli del suo riquadro (ctx.cardDetails).
function renderLine(ctx: AppContext, spec: LineSpec, selected: Map<string, number>): void {
  const chart = document.getElementById(spec.id);
  if (!chart) return;
  const panel = chart.parentElement;
  const details = panel?.querySelector(":scope > .card-details > .card-details-body");
  if (panel && details instanceof HTMLElement) ctx.cardDetails.set(panel, details);
  const year = selected.get(spec.id) ?? spec.points.at(-1)?.year ?? null;
  const values = spec.points.map(point => point.value);
  renderEchartsTimeLine(ctx, chart, spec.points, year, {
    onSelectYear: picked => {
      selected.set(spec.id, picked);
      renderLine(ctx, spec, selected);
    },
    formatValue: spec.kind === "money" ? value => formatCompactMoney(value) : value => `${decimalFormatter.format(value)}%`,
    axis: spec.kind === "money" ? moneyAxis(values) : plainAxis(t`% del PIL`),
    ariaTitle: spec.ariaTitle,
    valueLabel: spec.valueLabel,
    dark: spec.dark,
    share: spec.kind === "share",
    annotation: spec.annotation,
    anatomy: true,
    zeroBased: true
  });
}

export function createDebtController(ctx: AppContext, data: DebtPageData): PlaygroundController {
  // L'anno scelto su ogni grafico vive qui, nel controllo della pagina.
  const selected = new Map<string, number>();
  return {
    render() {
      renderTexts(data);
      for (const spec of lineSpecs(data)) renderLine(ctx, spec, selected);
    },
    bind() {
      // Le righe e i dettagli sono <details>: si aprono da soli.
    }
  };
}

// I link della pagina di prima portano ancora alla domanda giusta: ?scene= (con ?anno= e ?voce=, che
// la pagina nuova non usa) e le ancore delle cinque schede diventano l'ancora della domanda, e
// l'indirizzo si riscrive con quella. Forma e durata stanno dentro «Altre domande», che si apre.
const LEGACY_ANCHORS: Readonly<Record<string, string>> = {
  stock: "quanto-debito",
  "debt-playground": "quanto-debito",
  interest: "interessi",
  "debt-interest": "interessi",
  holders: "chi-lo-detiene",
  "debt-holders": "chi-lo-detiene",
  instruments: "debt-instruments",
  maturity: "debt-maturity"
};

export function restoreDebtLocation(): void {
  const url = new URL(window.location.href);
  const asked = url.searchParams.get("scene") ?? url.hash.slice(1);
  const id = LEGACY_ANCHORS[asked] ?? asked;
  const target = id ? document.getElementById(id) : null;
  if (!target) return;
  const details = target.closest("details");
  if (details instanceof HTMLDetailsElement) details.open = true;
  for (const key of ["scene", "anno", "voce"]) url.searchParams.delete(key);
  url.hash = id;
  if (url.href !== window.location.href) window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  target.scrollIntoView({ block: "start" });
}
