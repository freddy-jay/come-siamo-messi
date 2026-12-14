// Le barre disegnate nell'apertura e nelle schede del modello A2 (risposta disegnata, docs in CLAUDE.md
// «Il modello A2»): poche righe con nome e cifra, tutte sulla stessa scala, la più lunga a tutta
// larghezza. Le larghezze escono da qui e da nessun altro posto: le scrive nell'HTML
// scripts/build-leads.ts (data-lead-width) e le riusano i moduli delle pagine, così una barra non
// cambia di un pixel quando il JavaScript arriva. Foglia senza DOM.

// La percentuale della larghezza, con un decimale: abbastanza per non vedere scalini, poca per l'HTML.
function percent(value: number): number {
  return Math.round(value * 10) / 10;
}

// La larghezza di ogni valore sulla scala data (di solito il più grande della serie). Un valore non
// positivo o non finito vale 0: una barra non si disegna in negativo, e chi chiama dice nel testo
// che cosa manca.
export function barWidths(values: readonly number[], scale: number = Math.max(0, ...values)): number[] {
  if (!(scale > 0)) return values.map(() => 0);
  return values.map(value => (Number.isFinite(value) && value > 0 ? percent(Math.min(100, (value / scale) * 100)) : 0));
}

// Il pezzo che manca fra due barre della stessa scala (le entrate che non coprono le spese): la sua
// larghezza è la differenza fra le due larghezze già arrotondate, così il contorno combacia con la
// fine della barra più corta e con quella della più lunga.
export function gapWidth(total: number, part: number): number {
  const [whole = 0, piece = 0] = barWidths([total, part], Math.max(total, part));
  return percent(Math.max(0, whole - piece));
}

// Due valori sulla stessa scala da zero disegnati come due punti (.dot-strip in public/styles.css): la
// posizione della risposta e del riferimento, e il tratto fra i due. Il tratto comincia dove sta il
// punto più basso ed è largo la differenza fra le due posizioni già arrotondate, così combacia con i
// due punti.
export interface DotStrip {
  readonly answer: number;
  readonly reference: number;
  readonly gapStart: number;
  readonly gap: number;
}

export function dotStrip(answer: number, reference: number, limit: number): DotStrip {
  const [first = 0, second = 0] = barWidths([answer, reference], limit);
  return { answer: first, reference: second, gapStart: Math.min(first, second), gap: percent(Math.abs(first - second)) };
}

// Dove va il nome sotto una fila di quadratini in ordine (.rank-strip): allineato al bordo sinistro del
// quadratino scelto, o al suo bordo destro quando il quadratino sta nella metà destra della fila (il nome
// non esce dalla scheda). place è la posizione da zero, count i quadratini; offset è lo spazio vuoto
// prima del nome (o dopo, se end), in % della larghezza della fila.
export function rankPlace(place: number, count: number): { readonly offset: number; readonly end: boolean } {
  const at = Math.max(0, place);
  const end = at + 0.5 > count / 2;
  return { offset: Math.round(((end ? count - at - 1 : at) / count) * 1000) / 10, end };
}

// Il valore di «style="width:…"» di una barra.
export function widthStyle(width: number): string {
  return `${String(width)}%`;
}

// Il waterfall (consegna in docs/design/developer-handoff, «Componenti da condividere»): una riga per il
// totale di partenza, una per ogni uscita, una per quello che resta, tutte sulla stessa scala che parte da
// zero. Ogni uscita riparte da quello che restava dopo la precedente: before è il restante di prima, after
// quello di dopo, ed è before meno l'uscita scritta sulla riga, così il passaggio torna sempre con le cifre
// stampate. La barra di un'uscita galleggia fra after e before: offset è la parte vuota a sinistra, width la
// barra; le due larghezze escono dagli stessi arrotondamenti di barWidths, quindi un'uscita finisce dove
// comincia la precedente, al pixel. L'ultima riga, quello che resta, riparte da zero.
export type WaterfallKind = "start" | "step" | "end";

export interface WaterfallRow {
  readonly kind: WaterfallKind;
  readonly before: number;
  readonly after: number;
  readonly change: number;
  readonly offset: number;
  readonly width: number;
}

export function waterfallRows(start: number, outflows: readonly number[], scale: number = start): readonly WaterfallRow[] {
  const at = (value: number): number => barWidths([value], scale)[0] ?? 0;
  const rows: WaterfallRow[] = [{ kind: "start", before: 0, after: start, change: start, offset: 0, width: at(start) }];
  let left = start;
  for (const outflow of outflows) {
    const after = left - outflow;
    const low = Math.min(left, after);
    const high = Math.max(left, after);
    rows.push({ kind: "step", before: left, after, change: -outflow, offset: at(low), width: percent(at(high) - at(low)) });
    left = after;
  }
  rows.push({ kind: "end", before: 0, after: left, change: left, offset: 0, width: at(left) });
  return rows;
}

// Il limite della scala comune, simmetrica sullo zero, uguale per tutte le schede dei governi (/crescita,
// /pressione-fiscale) e per tutte le righe di ogni scheda:
// il passo è 1, 2 o 5 per una potenza di dieci, circa un sesto dell'escursione, e il limite è il primo
// multiplo del passo che contiene il valore più lontano dallo zero (la regola del prototipo,
// mockups/arena-a2/review_charts.py al commit 7c437415). Nessun valore tagliato.
export function symmetricLimit(values: readonly number[]): number {
  const largest = Math.max(0, ...values.map(value => Math.abs(value)));
  const target = (2 * largest) / 6;
  if (!(target > 0)) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(target));
  const step = [1, 2, 5, 10].map(factor => factor * magnitude).find(candidate => candidate >= target) ?? 10 * magnitude;
  return Math.max(step, Math.ceil(largest / step) * step);
}

// Le due mezze barre di un valore sulla scala ±limit: la parte a sinistra dello zero per un valore
// negativo, a destra per uno positivo, in percentuale della propria metà. Un dato che manca non ha barra.
export function halfWidths(value: number | null, limit: number): { readonly negative: number; readonly positive: number } {
  if (value === null || !Number.isFinite(value) || !(limit > 0)) return { negative: 0, positive: 0 };
  const width = Math.round(Math.min(100, (Math.abs(value) / limit) * 100) * 10) / 10;
  return value < 0 ? { negative: width, positive: 0 } : { negative: 0, positive: value > 0 ? width : 0 };
}

// La scala delle quote del PIL (revisione dell'anteprima, 14 dicembre 2026): gli euro ogni 100 euro
// prodotti si disegnano sullo stesso binario da 0 a 100 su /pensioni, /pressione-fiscale e /europa, così
// 15,85 € di pensioni e 42,9 € di tasse si vedono per quello che sono, una parte dei 100 euro, e le pagine
// si confrontano fra loro. Un valore oltre 100 (il debito) allunga la scala con la regola di sempre, e la
// pagina segna dove sta il PIL.
export const GDP_SCALE = 100;

export function gdpLimit(values: readonly number[]): number {
  return Math.max(GDP_SCALE, roundedLimit(values));
}

// Il limite destro di una scala che parte da zero (i confronti di quantità: «0–50% del PIL»): il passo
// è 1, 2 o 5 per una potenza di dieci, circa un quinto del valore più alto, e il limite è il primo
// multiplo del passo che lo contiene (la stessa regola del prototipo, mockups/arena-a2/review_charts.py al commit 7c437415,
// nice_step). Nessun valore tagliato; senza valori positivi la scala va da 0 a 1.
export function roundedLimit(values: readonly number[]): number {
  const largest = Math.max(0, ...values.filter(value => Number.isFinite(value)));
  if (!(largest > 0)) return 1;
  const target = largest / 5;
  const magnitude = 10 ** Math.floor(Math.log10(target));
  const step = [1, 2, 5, 10].map(factor => factor * magnitude).find(candidate => candidate >= target) ?? 10 * magnitude;
  return Math.round(Math.ceil(largest / step - 1e-9) * step * 1e6) / 1e6;
}
