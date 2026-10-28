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
