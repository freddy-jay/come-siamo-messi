// I due controlli sulle schede di verifica-visiva.ts, come funzioni pure: il browser misura
// (scripts/verifica-visiva.ts raccoglie rettangoli e testi), qui si decide. Stanno in un file a sé
// perché test/card-checks.test.ts li prova su dati scritti a mano, senza browser.
//
// 1. Spazio vuoto: in nessuna colonna di una scheda una fascia verticale senza contenuto visibile
//    supera il 20% dell'altezza della scheda o i 200 px (/pensioni, ottobre 2026: la colonna del
//    grafico era vuota per il 30-69% della scheda a 1280 e 1440 px).
// 2. Cifra ripetuta: dentro una scheda la stessa cifra con la sua unità ("319,3 mld €", "47,6%",
//    "23,2 milioni") non compare tre volte o più (la stessa scheda la mostrava quattro volte).

export const DEAD_SPACE_MAX_SHARE = 0.2;
export const DEAD_SPACE_MAX_PX = 200;
export const FIGURE_MAX_REPEATS = 2;

// Un intervallo verticale in pixel della pagina, e un rettangolo con anche i lati.
export interface Band {
  readonly top: number;
  readonly bottom: number;
}

export interface Box extends Band {
  readonly left: number;
  readonly right: number;
}

// Una colonna: la sua striscia orizzontale e l'altezza della riga in cui sta (la colonna più
// alta fra quelle affiancate), così lo spazio vuoto conta anche se il riquadro non è stirato.
export interface ColumnSample extends Box {
  readonly label: string;
}

export interface CardGeometry extends Box {
  readonly label: string;
  readonly columns: readonly ColumnSample[];
  readonly content: readonly Box[];
}

export interface CardText {
  readonly label: string;
  readonly texts: readonly string[];
}

export interface EmptyBand extends Band {
  readonly column: string;
  readonly size: number;
}

export interface DeadSpaceFinding extends EmptyBand {
  readonly card: string;
  readonly cardHeight: number;
  readonly share: number;
}

export interface RepeatedFigure {
  readonly card: string;
  readonly figure: string;
  readonly count: number;
}

// Un contenuto appartiene a una colonna se almeno metà della sua larghezza (o di quella della
// colonna, se è più stretta) ci sta sopra: un titolo a tutta larghezza conta per ogni colonna,
// il testo della colonna accanto no.
function belongsTo(column: Box, item: Box): boolean {
  const overlap = Math.min(column.right, item.right) - Math.max(column.left, item.left);
  return overlap > 0 && overlap >= Math.min(item.right - item.left, column.right - column.left) / 2;
}

// La fascia verticale più alta della colonna in cui nessun contenuto della colonna compare.
export function largestEmptyBand(column: ColumnSample, content: readonly Box[]): EmptyBand {
  const spans = content
    .filter(item => belongsTo(column, item))
    .map(item => ({ top: Math.max(item.top, column.top), bottom: Math.min(item.bottom, column.bottom) }))
    .filter(span => span.bottom > span.top)
    .sort((first, second) => first.top - second.top);
  let cursor = column.top;
  let best: EmptyBand = { column: column.label, top: column.top, bottom: column.top, size: 0 };
  for (const span of spans) {
    if (span.top - cursor > best.size) best = { column: column.label, top: cursor, bottom: span.top, size: span.top - cursor };
    cursor = Math.max(cursor, span.bottom);
  }
  if (column.bottom - cursor > best.size) best = { column: column.label, top: cursor, bottom: column.bottom, size: column.bottom - cursor };
  return best;
}

// null se la scheda passa; altrimenti la fascia peggiore, in pixel dall'alto della scheda.
export function deadSpaceFinding(card: CardGeometry): DeadSpaceFinding | null {
  const height = card.bottom - card.top;
  if (height <= 0) return null;
  const whole: ColumnSample = { label: card.label, top: card.top, bottom: card.bottom, left: card.left, right: card.right };
  const worst = [whole, ...card.columns]
    .map(column => largestEmptyBand(column, card.content))
    .reduce((first, second) => (second.size > first.size ? second : first));
  const share = worst.size / height;
  if (share <= DEAD_SPACE_MAX_SHARE && worst.size <= DEAD_SPACE_MAX_PX) return null;
  return { ...worst, top: worst.top - card.top, bottom: worst.bottom - card.top, card: card.label, cardHeight: height, share };
}

const UNITS = [
  "miliardi di euro",
  "milioni di euro",
  "punti percentuali",
  "mld €",
  "mln €",
  "mila €",
  "miliardi",
  "milioni",
  "mila",
  "mld",
  "mln",
  "billion",
  "million",
  "thousand",
  "bn",
  "€",
  "%"
] as const;

// Segno, euro davanti (in inglese: "€122.2bn"), cifra con separatori, unità dopo. Una cifra senza
// unità né euro (un anno, un'etichetta d'asse senza unità) non è una cifra da contare.
const FIGURE: Readonly<RegExp> = new RegExp(`(?<![\\p{L}\\p{N}.,])([+\\-−]?)(€?)(\\p{N}+(?:[.,]\\p{N}+)*) ?(${UNITS.join("|")})?(?![\\p{L}\\p{N}])`, "gu");

// "319,3 mld €" scritto con lo spazio normale o con quello indivisibile è la stessa cifra (\s in
// JavaScript copre anche U+00A0 e U+202F): gli spazi diventano uno, il trattino diventa il meno.
export function figureTokens(text: string): string[] {
  const flat = text.replace(/\s+/gu, " ");
  const tokens: string[] = [];
  for (const match of flat.matchAll(FIGURE)) {
    const sign = (match[1] ?? "").replace("-", "−");
    const euro = match[2] ?? "";
    const number = match[3] ?? "";
    const unit = match[4] ?? "";
    if (euro === "" && unit === "") continue;
    tokens.push(`${sign}${euro}${number}${unit === "" || unit === "%" ? unit : ` ${unit}`}`);
  }
  return tokens;
}

export function repeatedFigures(card: CardText): RepeatedFigure[] {
  const counts = new Map<string, number>();
  for (const text of card.texts) for (const figure of figureTokens(text)) counts.set(figure, (counts.get(figure) ?? 0) + 1);
  return [...counts].filter(([, count]) => count > FIGURE_MAX_REPEATS).map(([figure, count]) => ({ card: card.label, figure, count }));
}
