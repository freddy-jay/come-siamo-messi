// I due controlli sulle schede di verifica-visiva.ts, come funzioni pure: il browser misura
// (scripts/verifica-visiva.ts raccoglie rettangoli e testi), qui si decide. Le regole sono le
// stesse di test/e2e/harness.ts e di docs/comportamento-atteso.md (SITO-73 e SITO-74, «Misure
// comuni»): una definizione sola per ogni controllo, due strumenti che la applicano.
//
// SITO-73, fascia vuota: in ogni colonna di una scheda, il tratto verticale più alto senza nulla
//   (dentro il bordo interno della scheda) resta entro il 20% dell'altezza della scheda e 200 px.
// SITO-74, cifra ripetuta: la stessa cifra scritta come dato compare al massimo due volte nella
//   stessa scheda (la risposta e il grafico).

// Le schede che falliscono: quelle con la serie o le barre, le schede di /lavoro, /crescita,
// /pressione-fiscale, del bilancio e del viaggio, quelle di /previsto-e-speso e i pannelli di
// /europa. Le schede-vetrina in griglia (catalogo, «Lo sapevi?», carosello, vocabolario) la griglia
// le allunga all'altezza della vicina: per loro la fascia vuota è un avviso da giudicare a occhio.
export const CARD_SELECTOR = "main :is(.analysis-playground, .analysis-card, .execution-card, .europe-panel)";

export const DEAD_SPACE_MAX_SHARE = 0.2;
export const DEAD_SPACE_MAX_PX = 200;
export const FIGURE_MAX_REPEATS = 2;

export interface Box {
  readonly top: number;
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
}

// Una colonna: i figli diretti della scheda con lo stesso bordo sinistro (scendendo nei contenitori
// con un figlio solo), dal bordo sinistro al bordo destro più stretto fra loro.
export interface ColumnSpan {
  readonly left: number;
  readonly right: number;
}

export interface CardGeometry {
  readonly label: string;
  // Il riquadro della scheda e il suo bordo interno (senza padding e bordo), in px della pagina.
  readonly box: Box;
  readonly innerTop: number;
  readonly innerBottom: number;
  readonly columns: readonly ColumnSpan[];
  readonly content: readonly Box[];
}

export interface DeadSpaceFinding {
  readonly card: string;
  readonly height: number;
  readonly emptyPx: number;
  readonly share: number;
  // Dove sta la fascia, in px dal bordo della scheda: «colonna 413–1214, da 330 a 956».
  readonly where: string;
  readonly ok: boolean;
}

export interface RepeatedFigure {
  readonly card: string;
  // Come compare la prima volta, spazi ridotti: «319,3 mld €», «47,6%», «€319.3bn».
  readonly figure: string;
  readonly count: number;
}

// Il tratto più alto della colonna fra innerTop e innerBottom che nessun contenuto copre. Conta come
// contenuto della colonna tutto quello che le sta sopra anche in parte (più di un pixel).
export function largestGap(
  column: ColumnSpan,
  innerTop: number,
  innerBottom: number,
  content: readonly Box[]
): { readonly size: number; readonly from: number } {
  const spans = content
    .filter(rect => rect.right > column.left + 1 && rect.left < column.right - 1)
    .map(rect => ({ top: Math.max(rect.top, innerTop), bottom: Math.min(rect.bottom, innerBottom) }))
    .filter(span => span.bottom > span.top)
    .sort((first, second) => first.top - second.top);
  let cursor = innerTop;
  let size = 0;
  let from = innerTop;
  for (const span of spans) {
    if (span.top - cursor > size) {
      size = span.top - cursor;
      from = cursor;
    }
    cursor = Math.max(cursor, span.bottom);
  }
  if (innerBottom - cursor > size) {
    size = innerBottom - cursor;
    from = cursor;
  }
  return { size, from };
}

// La fascia peggiore della scheda fra tutte le sue colonne (la scheda intera se non ne ha).
export function deadSpace(card: CardGeometry): DeadSpaceFinding {
  const height = card.box.bottom - card.box.top;
  const columns = card.columns.length > 0 ? card.columns : [{ left: card.box.left, right: card.box.right }];
  let worst = 0;
  let where = "";
  for (const column of columns) {
    const gap = largestGap(column, card.innerTop, card.innerBottom, card.content);
    if (gap.size > worst) {
      worst = gap.size;
      const left = Math.round(column.left - card.box.left);
      const right = Math.round(column.right - card.box.left);
      where = `colonna ${left}–${right}, da ${Math.round(gap.from - card.box.top)} a ${Math.round(gap.from + gap.size - card.box.top)}`;
    }
  }
  const share = height > 0 ? worst / height : 0;
  return { card: card.label, height, emptyPx: worst, share, where, ok: worst <= Math.min(DEAD_SPACE_MAX_SHARE * height, DEAD_SPACE_MAX_PX) };
}

// Una cifra scritta come dato: con l'unità (€, %, punti, mld, mln, mila, milioni, miliardi, bn, m,
// k, million, billion, thousand) e con la virgola decimale, il separatore delle migliaia o una
// scala. Anni, numeri nudi e percentuali intere che nominano un gruppo («il 10% più ricco») no.
const FIGURE: Readonly<RegExp> =
  /(?<![\p{L}\p{N}.,])[-+−]?(?:€ ?)?\d+(?:[.,]\d+)*(?: ?(?:mld|mln|mila|milioni|miliardi|bn|m|k|million|billion|thousand)(?!\p{L}))?(?: ?(?:€|%|punti(?!\p{L})|points(?!\p{L})|pp(?!\p{L})))?/gu;
const HAS_UNIT: Readonly<RegExp> = /€|%|\p{L}/u;
const IS_DATUM: Readonly<RegExp> = /\d[.,]\d|\p{L}/u;

// Le cifre di un blocco di testo, come compaiono (spazi ridotti a uno).
export function figureTokens(text: string): string[] {
  const normalized = text.replace(/\s+/g, " ");
  return [...normalized.matchAll(FIGURE)].map(match => match[0].trim()).filter(found => HAS_UNIT.test(found) && IS_DATUM.test(found));
}

// "319,3 mld €" e "319,3mld€", il meno e il trattino: la stessa cifra.
function figureKey(figure: string): string {
  return figure.replace(/\s+/g, "").replaceAll("−", "-");
}

// blocks: il testo visibile della scheda per blocchi (un elemento non inline, un <text> SVG), senza
// celle di tabella né testo nascosto: lo raccoglie il browser.
export function repeatedFigures(card: string, blocks: readonly string[]): RepeatedFigure[] {
  const counts = new Map<string, { figure: string; count: number }>();
  for (const text of blocks) {
    for (const figure of figureTokens(text)) {
      const key = figureKey(figure);
      const known = counts.get(key);
      counts.set(key, { figure: known?.figure ?? figure, count: (known?.count ?? 0) + 1 });
    }
  }
  return [...counts.values()].filter(entry => entry.count > FIGURE_MAX_REPEATS).map(entry => ({ card, figure: entry.figure, count: entry.count }));
}
