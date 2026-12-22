// Gruppo F (/ricchezza, /disuguaglianza): le pile di monete vanno da sinistra dal gruppo con meno al
// gruppo con più, nello stesso verso della fila delle 100 famiglie e dei quadrati della prima domanda,
// quindi la pila della risposta (il gruppo più ricco) è l'ultima, non la prima. Stessi controlli di
// assertCoinPiles in harness.ts, con la posizione della risposta come argomento.

import type { CoinPileShape } from "./harness.ts";
import { E2EError } from "./services.ts";

export function assertCoinPilesAnswerAt(shape: readonly CoinPileShape[], coins: readonly number[], answer: number, what: string): void {
  if (shape.length !== coins.length) throw new E2EError(`${what}: ${String(shape.length)} pile, attese ${String(coins.length)}`);
  coins.forEach((expected, index) => {
    const pile = shape[index];
    if (pile === undefined || Math.abs(pile.coins - expected) > 0.34)
      throw new E2EError(`${what}: la pila ${String(index + 1)} ha ${String(pile?.coins)} monete, attese ${expected.toFixed(2)}`);
    if (pile.answer !== (index === answer)) throw new E2EError(`${what}: solo la pila ${String(answer + 1)} è in primario (pila ${String(index + 1)})`);
    const row = shape.filter(other => other.bottom > pile.top && other.top < pile.bottom + 1);
    if (row.some(other => Math.abs(other.bottom - pile.bottom) > 0.6))
      throw new E2EError(`${what}: le pile della stessa riga non hanno la stessa base (pila ${String(index + 1)})`);
  });
}
