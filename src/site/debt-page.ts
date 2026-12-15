// /debito-pubblico sul modello A2, nella direzione di «Il dato parla da sé» (13 dicembre 2026). Quasi
// tutto è già nell'HTML: frasi, cifre, i due punti della prima domanda, i tasselli della terza e le
// righe dei dettagli li scrive scripts/build-leads.ts da src/site/debt-model.ts. Qui resta quello che ha
// bisogno del browser: i due grafici a linee (il debito ogni 100 euro di PIL nella scheda scura, gli
// interessi di tutta la PA), ognuno con la tabella dei valori nel suo riquadro chiuso, l'entrata dei
// disegni allo scorrimento e la riscrittura delle frasi dagli snapshot arrivati. Tutte le cifre sono
// come pubblicate dalla fonte: la pagina non rivaluta.

import { renderEchartsTimeLine, type TimeLinePoint } from "./app/charts.ts";
import { decimalFormatter, formatCompactMoney, moneyAxis, plainAxis } from "./app/format.ts";
import { LOCALE_TAG, t } from "./app/i18n.ts";
import { debtShareNote, type ChartNote } from "./chart-notes.ts";
import type { AppContext } from "./context.ts";
import { bindScrollEdge } from "./chart-frame.ts";
import { cardTableMarkup } from "./card-table.ts";
import { debtClasses, debtHeights, debtStockTable, debtTexts, debtWidths, type DebtPageData } from "./debt-model.ts";
import { writeLeads } from "./lead-writer.ts";
import { moneyFormatters } from "./leads.ts";
import { bindReveals } from "./reveal.ts";
import type { PlaygroundController } from "./types.ts";

// Le scritte, le larghezze, le altezze e le classi riscritte dagli snapshot arrivati (src/site/lead-writer.ts).
function renderTexts(data: DebtPageData): void {
  const formatters = moneyFormatters(LOCALE_TAG);
  const lang = document.documentElement.lang === "en" ? "en" : "it";
  writeLeads({
    texts: debtTexts(t, formatters, lang, data),
    widths: debtWidths(t, formatters, data),
    heights: debtHeights(t, formatters, data),
    classes: debtClasses(t, formatters, data)
  });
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
      id: "debt-history-ratio",
      points: data.debt.stock.map(row => ({ year: row.year, value: row.gdpShare, flag: row.flags?.["gdpShare"] ?? null })),
      ariaTitle: t`Debito pubblico ogni 100 euro di PIL, anno per anno`,
      valueLabel: t`Debito ogni 100\u00a0€ prodotti`,
      kind: "share",
      dark: true,
      annotation: debtShareNote(t, moneyFormatters(LOCALE_TAG), data.debt)
    },
    {
      id: "debt-interest-pa",
      // L'interruzione di serie che Eurostat segnala sugli interessi non si disegna: una linea
      // tratteggiata con «cambia il modo di contare» fermava chi legge senza poter dire che cosa
      // cambia (letture alla cieca del 13 dicembre 2026). La dice la frase nei dettagli della scheda.
      points: data.debt.interest.map(row => ({ year: row.year, value: row.euro })),
      ariaTitle: t`Interessi passivi di tutta la pubblica amministrazione, anno per anno`,
      valueLabel: t`Interessi della PA`,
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
    // La quota sul PIL si legge in euro di debito ogni 100 euro prodotti, come nel resto della pagina.
    formatValue: spec.kind === "money" ? value => formatCompactMoney(value) : value => t`${decimalFormatter.format(value)}\u00a0€`,
    axis: spec.kind === "money" ? moneyAxis(values) : plainAxis(t`€`),
    ariaTitle: spec.ariaTitle,
    valueLabel: spec.valueLabel,
    dark: spec.dark,
    share: spec.kind === "share",
    perHundred: spec.kind === "share",
    annotation: spec.annotation,
    anatomy: true,
    zeroBased: true
  });
}

// Il debito di ogni anno in euro, nei dettagli della seconda domanda: la linea disegna gli euro ogni
// 100 euro di PIL, gli importi pubblicati restano a un tocco.
function renderStockTable(data: DebtPageData): void {
  const node = document.querySelector('[data-debt-table="stock"]');
  if (!(node instanceof HTMLElement)) return;
  node.innerHTML = cardTableMarkup(debtStockTable(t, moneyFormatters(LOCALE_TAG), data.debt));
  const box = node.querySelector(".card-table");
  if (box instanceof HTMLElement) bindScrollEdge(box);
}

export function createDebtController(ctx: AppContext, data: DebtPageData): PlaygroundController {
  // L'anno scelto su ogni grafico vive qui, nel controllo della pagina.
  const selected = new Map<string, number>();
  let tableWritten = false;
  return {
    render() {
      renderTexts(data);
      // La tabella non dipende dal tema: si scrive una volta, così chi l'ha fatta scorrere resta dov'era.
      if (!tableWritten) {
        renderStockTable(data);
        tableWritten = true;
      }
      for (const spec of lineSpecs(data)) renderLine(ctx, spec, selected);
    },
    bind() {
      // Le righe e i dettagli sono <details>: si aprono da soli. I disegni sotto il primo schermo si
      // scoprono quando arrivano in vista, una volta sola.
      bindReveals(document);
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

// A dati arrivati (src/site/pages.ts): conto dello Stato, debito e la fetta europea.
export function startPage(
  context: AppContext,
  [account, debt, europe]: readonly [DebtPageData["account"], DebtPageData["debt"], DebtPageData["europe"]]
): void {
  context.state.accounts = account;
  context.state.debt = debt;
  const page = createDebtController(context, { account, debt, europe });
  context.playgrounds.set("debt", page);
  page.bind();
  page.render();
  restoreDebtLocation();
}
