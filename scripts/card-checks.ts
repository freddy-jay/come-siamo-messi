// I due controlli sulle schede di verifica-visiva.ts, come funzioni pure: il browser misura
// (scripts/verifica-visiva.ts raccoglie rettangoli e testi), qui si decide. Le regole sono le
// stesse di test/e2e/harness.ts e di docs/comportamento-atteso.md (SITO-73 e SITO-74, «Misure
// comuni»): una definizione sola per ogni controllo, due strumenti che la applicano.
//
// SITO-73, fascia vuota: in ogni colonna di una scheda, il tratto verticale più alto senza nulla
//   (dentro il bordo interno della scheda) resta entro il 20% dell'altezza della scheda e 200 px.
// SITO-74, cifra ripetuta: la stessa cifra scritta come dato compare al massimo due volte nella
//   stessa scheda (la risposta e il grafico). I limiti di una fascia («Oltre 50.000 €») sono nomi.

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
  // I blocchi della scheda: i figli diretti (scendendo nei contenitori con un figlio solo).
  readonly blocks: readonly Box[];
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

// ─── SITO-95 e SITO-96: il disegno riempie il suo posto e non tocca i dettagli ─────────────────
// Falliscono, come SITO-73. Sono nati dalla revisione del 14 dicembre 2026: dal computer le pile di
// /ricchezza riempivano metà scheda e su /disuguaglianza i quadratini dell'UE toccavano la riga dei
// dettagli e sembravano tagliati, e la verifica dava solo avvisi (narrowRun) o niente.

// SITO-95, disegno stretto: su una scheda larga almeno 900 px (il computer), un disegno (un elemento
// [data-reveal]) e quello che gli sta accanto (una legenda) occupano almeno il 70% della larghezza del
// suo posto: la colonna accanto alla risposta in una scheda .is-beside, altrimenti tutta la scheda.
export const FILL_MIN_CARD_PX = 900;
export const FILL_MIN_SHARE = 0.7;
// SITO-96, dettagli attaccati: fra il contenuto della scheda e la riga dei dettagli almeno 16 px.
export const DETAILS_GAP_MIN_PX = 16;

export interface DrawingSample {
  // «ol.coin-stacks», per il rapporto.
  readonly label: string;
  // Il riquadro del disegno, in px della pagina.
  readonly box: Box;
  // Dove arriva quello che il disegno dipinge (testo, figure, sfondi e bordi dei suoi elementi, anche
  // di quelli con figli: il binario di una barra, la riga dei quadratini vuoti), da sinistra a destra.
  readonly extentLeft: number;
  readonly extentRight: number;
  // Il bordo sinistro e destro del posto (senza padding).
  readonly slotLeft: number;
  readonly slotRight: number;
}

export interface DrawingFillFinding {
  readonly card: string;
  readonly drawing: string;
  readonly share: number;
  readonly slotWidth: number;
  readonly ok: boolean;
}

// Quanto del posto occupano il disegno e quello che gli sta accanto: l'estensione orizzontale di
// quello che il disegno dipinge e del contenuto che gli sta alla stessa altezza dentro il posto. null se la scheda è più
// stretta di FILL_MIN_CARD_PX: sul telefono e sul tablet il posto è già stretto.
export function drawingFill(card: CardGeometry, cardInnerWidth: number, drawing: DrawingSample): DrawingFillFinding | null {
  if (cardInnerWidth < FILL_MIN_CARD_PX) return null;
  const slotWidth = drawing.slotRight - drawing.slotLeft;
  if (slotWidth <= 0) return null;
  const beside = card.content.filter(
    rect => rect.top < drawing.box.bottom - 1 && rect.bottom > drawing.box.top + 1 && rect.right > drawing.slotLeft + 1 && rect.left < drawing.slotRight - 1
  );
  const left = Math.max(drawing.slotLeft, Math.min(drawing.extentLeft, ...beside.map(rect => rect.left)));
  const right = Math.min(drawing.slotRight, Math.max(drawing.extentRight, ...beside.map(rect => rect.right)));
  if (right <= left) return null;
  const share = (right - left) / slotWidth;
  return { card: card.label, drawing: drawing.label, share, slotWidth, ok: share >= FILL_MIN_SHARE };
}

export interface DetailsGapFinding {
  readonly card: string;
  // Negativo quando il contenuto finisce sotto la riga dei dettagli.
  readonly gap: number;
  readonly ok: boolean;
}

// Lo spazio fra il contenuto più basso sopra la riga dei dettagli (detailsTop) e la riga. Conta il
// contenuto che comincia sopra la riga; quello dei dettagli comincia sotto. null se la scheda non
// ha dettagli o non ha contenuto sopra.
export function detailsGap(card: CardGeometry, detailsTop: number | null): DetailsGapFinding | null {
  if (detailsTop === null) return null;
  const above = card.content.filter(rect => rect.top < detailsTop - 1);
  if (above.length === 0) return null;
  const gap = detailsTop - Math.max(...above.map(rect => rect.bottom));
  return { card: card.label, gap, ok: gap >= DETAILS_GAP_MIN_PX };
}

// ─── Avvisi oltre SITO-73: il vuoto che la fascia più alta non vede ─────────────────────────────
// Non fanno fallire: la regola condivisa con harness.ts resta largestGap/deadSpace. Questi tre
// misurano il vuoto che si divide in più fasce o che sta a destra, e il revisore lo guarda.

export const HALF_EMPTY_BLOCK_MIN_PX = 150;
export const HALF_EMPTY_BLOCK_SHARE = 0.4;
export const NARROW_CARD_MIN_WIDTH = 1000;
export const NARROW_CONTENT_SHARE = 0.6;
export const NARROW_RUN_MIN_PX = 200;

export interface EmptyBlock {
  readonly block: Box;
  readonly emptyPx: number;
  readonly share: number;
}

// Quanto di un blocco resta vuoto in verticale, sommando tutte le fasce: un grafico centrato in un
// riquadro alto lascia due fasce di 80 px, ciascuna sotto la soglia di SITO-73, 160 px in tutto
// (/previsto-e-speso, il percorso delle previsioni). Avviso se supera 150 px e il 40% del blocco.
export function halfEmptyBlocks(card: CardGeometry): EmptyBlock[] {
  const found: EmptyBlock[] = [];
  for (const block of card.blocks) {
    const height = block.bottom - block.top;
    if (height <= 0) continue;
    const spans = card.content
      .filter(rect => rect.right > block.left + 1 && rect.left < block.right - 1)
      .map(rect => ({ top: Math.max(rect.top, block.top), bottom: Math.min(rect.bottom, block.bottom) }))
      .filter(span => span.bottom > span.top)
      .sort((first, second) => first.top - second.top);
    let cursor = block.top;
    let covered = 0;
    for (const span of spans) {
      const start = Math.max(cursor, span.top);
      if (span.bottom > start) covered += span.bottom - start;
      cursor = Math.max(cursor, span.bottom);
    }
    const emptyPx = height - covered;
    if (emptyPx > HALF_EMPTY_BLOCK_MIN_PX && emptyPx / height > HALF_EMPTY_BLOCK_SHARE) found.push({ block, emptyPx, share: emptyPx / height });
  }
  return found;
}

export interface NarrowRun {
  readonly height: number;
  // Il bordo destro più lontano del contenuto in quel tratto, in quota della larghezza interna.
  readonly usedShare: number;
  readonly from: number;
}

// Su una scheda larga almeno 1000 px, il tratto verticale più alto in cui il contenuto non supera
// il 60% della larghezza: tabelle e testi del metodo che riempiono la metà sinistra di una scheda di
// 1215 px, con 700 px bianchi a destra (/regioni, dettagli aperti). null se non c'è, o se è più
// basso di 200 px.
export function narrowRun(card: CardGeometry, innerLeft: number, innerRight: number): NarrowRun | null {
  const width = innerRight - innerLeft;
  if (width < NARROW_CARD_MIN_WIDTH) return null;
  const edges = [...new Set(card.content.flatMap(rect => [Math.max(rect.top, card.innerTop), Math.min(rect.bottom, card.innerBottom)]))]
    .filter(edge => edge >= card.innerTop && edge <= card.innerBottom)
    .sort((first, second) => first - second);
  let best: NarrowRun | null = null;
  let runStart: number | null = null;
  let runUsed = 0;
  for (let index = 0; index + 1 < edges.length; index += 1) {
    const top = edges[index] ?? 0;
    const bottom = edges[index + 1] ?? top;
    const covering = card.content.filter(rect => rect.top < bottom && rect.bottom > top);
    const used = covering.length === 0 ? null : (Math.max(...covering.map(rect => rect.right)) - innerLeft) / width;
    if (used !== null && used < NARROW_CONTENT_SHARE) {
      if (runStart === null) {
        runStart = top;
        runUsed = 0;
      }
      runUsed = Math.max(runUsed, used);
      const height = bottom - runStart;
      if (height >= NARROW_RUN_MIN_PX && (best === null || height > best.height)) best = { height, usedShare: runUsed, from: runStart };
    } else if (used !== null) {
      runStart = null;
    }
  }
  return best;
}

// Una cifra scritta come dato: con l'unità (€, %, punti, mld, mln, mila, milioni, miliardi, bn, m,
// k, million, billion, thousand) e con la virgola decimale, il separatore delle migliaia o una
// scala. Anni, numeri nudi e percentuali intere che nominano un gruppo («il 10% più ricco») no.
const FIGURE: Readonly<RegExp> =
  /(?<![\p{L}\p{N}.,])[-+−]?(?:€ ?)?\d+(?:[.,]\d+)*(?: ?(?:mld|mln|mila|milioni|miliardi|bn|m|k|million|billion|thousand)(?!\p{L}))?(?: ?(?:€|%|punti(?!\p{L})|points(?!\p{L})|pp(?!\p{L})))?/gu;
const HAS_UNIT: Readonly<RegExp> = /€|%|\p{L}/u;
const IS_DATUM: Readonly<RegExp> = /\d[.,]\d|\p{L}/u;

// Un limite di fascia nomina un gruppo, come «il 10% più ricco»: «Oltre 50.000 €», «Fino a 20.000 €»,
// «35.000–50.000 €», «Over €50,000». Non è un dato, e lo stesso nome può stare sotto due disegni e nella
// chiave (revisione del 14 dicembre 2026: /le-mie-tasse scrive «Oltre 50.000 €» sotto le due griglie).
const BAND_LIMIT: Readonly<RegExp> = /(?:(?:^|[^\p{L}])(?:oltre|fino a|over|up to)\s|\d\s?[–-]\s?)$/iu;

// Le cifre di un blocco di testo, come compaiono (spazi ridotti a uno).
export function figureTokens(text: string): string[] {
  const normalized = text.replace(/\s+/g, " ");
  return [...normalized.matchAll(FIGURE)]
    .filter(match => !BAND_LIMIT.test(normalized.slice(0, match.index)))
    .map(match => match[0].trim())
    .filter(found => HAS_UNIT.test(found) && IS_DATUM.test(found));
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

// ─── Il vuoto fuori dalle schede ──────────────────────────────────────────────────────────────
// Le fasce bianche fra una sezione e l'altra e quella sopra l'h1 dell'apertura: avvisi, perché lo
// spazio fra le sezioni è voluto (section-pad, 110 px sul computer); le soglie sono sopra quello.

export const PAGE_BAND_WARN_PX = 240;
export const OPENER_GAP_WARN_PX = 120;

// La fascia più alta di <main>, dalla prima riga di contenuto all'ultima, in cui non c'è niente su
// tutta la larghezza.
export function pageBand(content: readonly Box[], left: number, right: number): { readonly size: number; readonly from: number } {
  if (content.length === 0) return { size: 0, from: 0 };
  const top = Math.min(...content.map(rect => rect.top));
  const bottom = Math.max(...content.map(rect => rect.bottom));
  return largestGap({ left, right }, top, bottom, content);
}

// ─── La stessa quantità, due valori ───────────────────────────────────────────────────────────
// Un'etichetta del grafico e la riga della tabella della stessa voce devono dire lo stesso numero:
// su /regioni il grafico scriveva +13,3 e la tabella +13,2 (due arrotondamenti diversi).

export interface ChartLabel {
  readonly name: string;
  readonly value: string;
}

export interface TableRow {
  readonly name: string;
  readonly values: readonly string[];
}

export interface ValueMismatch {
  readonly card: string;
  readonly name: string;
  readonly chart: string;
  readonly table: string;
}

// "+13,3" → 13.3, "1.234,5" → 1234.5 in italiano; "1,234.5" → 1234.5 in inglese. null se non c'è
// un numero.
export function parseShownNumber(text: string, lang: "it" | "en"): number | null {
  const match = /[-+−]?\d+(?:[.,]\d+)*/u.exec(text.replace(/\s+/g, ""));
  if (match === null) return null;
  const raw = match[0].replace("−", "-");
  const thousands = lang === "it" ? "." : ",";
  const decimal = lang === "it" ? "," : ".";
  const value = Number(raw.split(thousands).join("").replace(decimal, "."));
  return Number.isFinite(value) ? value : null;
}

// Una discordanza è un'etichetta che non coincide con nessun numero della sua riga ma ne sfiora uno
// (entro 0,15 o l'1%): la stessa quantità arrotondata due volte, non due quantità diverse.
export function chartTableMismatches(card: string, labels: readonly ChartLabel[], rows: readonly TableRow[], lang: "it" | "en"): ValueMismatch[] {
  const normalize = (name: string): string => name.replace(/\s+/g, " ").trim().toLowerCase();
  const found: ValueMismatch[] = [];
  for (const label of labels) {
    const chartValue = parseShownNumber(label.value, lang);
    const row = rows.find(candidate => normalize(candidate.name) === normalize(label.name));
    if (chartValue === null || row === undefined) continue;
    const tableValues = row.values.map(text => ({ text, number: parseShownNumber(text, lang) }));
    if (tableValues.some(value => value.number !== null && Math.abs(value.number - chartValue) < 1e-9)) continue;
    const near = tableValues.find(value => value.number !== null && Math.abs(value.number - chartValue) <= Math.max(0.15, Math.abs(chartValue) * 0.01));
    if (near !== undefined) found.push({ card, name: label.name, chart: label.value, table: near.text });
  }
  return found;
}
