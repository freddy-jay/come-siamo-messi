// Parti di un totale come pile di monete (.coin-stacks in public/styles.css): il totale sono 100
// monete, una pila è alta quante monete dice la sua parte, e tutte le pile della scheda hanno monete
// dello stesso spessore, così due pile si confrontano anche quando vanno a capo su due righe. Lo usano
// /debito-pubblico (chi detiene il debito) e /pensioni (le categorie di pensione), al posto del riquadro
// a fasce: nelle letture alla cieca del 14 dicembre 2026 le pile sono la forma che più lettori hanno
// capito al primo colpo. La scelta delle voci è quella dei tasselli (src/site/treemap.ts): la più grande
// per prima, le più piccole sommate nell'ultima pila se sono troppe. Foglia senza DOM.

import { treemapTiles, type TreemapItem } from "./treemap.ts";

export interface CoinPile<Key> {
  // Una voce, o più d'una quando le più piccole sono sommate in una pila sola.
  readonly keys: readonly Key[];
  readonly value: number;
  // Le monete della pila: la parte su 100 della base, non arrotondata.
  readonly coins: number;
}

// Le voci pubblicate e positive, dalla più grande, in al più maxPiles pile. La base è il totale
// ufficiale, o la somma pubblicata se lo supera: una differenza fra i due non si spalma sulle pile.
export function coinPiles<Key>(items: readonly TreemapItem<Key>[], total: number, maxPiles: number): readonly CoinPile<Key>[] | null {
  const tiles = treemapTiles(items, total, maxPiles - 1);
  if (tiles === null || !(tiles.base > 0)) return null;
  return [tiles.lead, ...tiles.side].map(tile => ({ keys: tile.keys, value: tile.value, coins: (tile.value / tiles.base) * 100 }));
}

// L'altezza di una pila, per data-lead-height: le sue monete per lo spessore di una moneta, che il
// foglio di stile decide per larghezza di schermo (--coin). Due decimali: sotto non si vede.
export function pileHeight(coins: number): string {
  return `calc(${String(Math.round(Math.max(coins, 0) * 100) / 100)} * var(--coin))`;
}
