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

// Uno scarto totale e i contributi con segno che lo compongono. Il totale viene prima, da zero al
// saldo; le parti si sommano da zero, nell'ordine dichiarato. La scala comprende tutti i passaggi,
// non solo il saldo: contributi opposti possono annullarsi o superare il totale in valore assoluto.
export interface SignedCompositionRow {
  readonly before: number;
  readonly after: number;
  readonly change: number;
  readonly offset: number;
  readonly width: number;
}

export interface SignedComposition {
  readonly total: number;
  readonly min: number;
  readonly max: number;
  readonly zero: number;
  readonly rows: readonly SignedCompositionRow[];
}

export function signedCompositionRows(values: readonly number[]): SignedComposition | null {
  if (values.some(value => !Number.isFinite(value))) return null;
  let cumulative = 0;
  const parts = values.map(change => {
    const before = cumulative;
    cumulative += change;
    return { before, after: cumulative, change };
  });
  if (!Number.isFinite(cumulative) || parts.some(row => !Number.isFinite(row.after))) return null;
  const total = cumulative;
  const low = Math.min(0, ...parts.map(row => row.after));
  const high = Math.max(0, ...parts.map(row => row.after));
  const lowerLimit = roundedLimit([-low]);
  const upperLimit = roundedLimit([high]);
  const min = low < 0 ? -Math.max(-low, Number.isFinite(lowerLimit) ? lowerLimit : -low) : 0;
  const max = high > 0 ? Math.max(high, Number.isFinite(upperLimit) ? upperLimit : high) : low < 0 ? 0 : 1;
  if (!Number.isFinite(max - min)) return null;
  const at = (value: number): number => percent(((value - min) / (max - min)) * 100);
  const rows = [{ before: 0, after: total, change: total }, ...parts].map(row => {
    const offset = at(Math.min(row.before, row.after));
    return { ...row, offset, width: percent(at(Math.max(row.before, row.after)) - offset) };
  });
  return { total, min, max, zero: at(0), rows };
}

// Il limite della scala comune, simmetrica sullo zero, uguale per tutte le schede dei governi (/crescita,
// /pressione-fiscale) e per tutte le righe di ogni scheda:
// il passo è 1, 2 o 5 per una potenza di dieci, circa un sesto dell'escursione, e il limite è il primo
// multiplo del passo che contiene il valore più lontano dallo zero (la regola del prototipo,
// mockups/arena-a2/review_charts.py). Nessun valore tagliato.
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

// Il limite destro di una scala che parte da zero (i confronti di quantità: «0–50% del PIL»): il passo
// è 1, 2 o 5 per una potenza di dieci, circa un quinto del valore più alto, e il limite è il primo
// multiplo del passo che lo contiene (la stessa regola del prototipo, mockups/arena-a2/review_charts.py,
// nice_step). Nessun valore tagliato; senza valori positivi la scala va da 0 a 1.
export function roundedLimit(values: readonly number[]): number {
  const largest = Math.max(0, ...values.filter(value => Number.isFinite(value)));
  if (!(largest > 0)) return 1;
  const target = largest / 5;
  const magnitude = 10 ** Math.floor(Math.log10(target));
  const step = [1, 2, 5, 10].map(factor => factor * magnitude).find(candidate => candidate >= target) ?? 10 * magnitude;
  return Math.round(Math.ceil(largest / step - 1e-9) * step * 1e6) / 1e6;
}
