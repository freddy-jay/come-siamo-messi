// La scelta delle parti di un totale da disegnare: la più grande a parte, fino a N altre, le più piccole
// sommate. La leggono le pile di monete (src/site/coin-piles.ts) e lo scontrino del non pagato di
// /previsto-e-speso (src/site/execution-model.ts). I nomi e le cifre li dà la pagina. Foglia senza DOM.

export interface TreemapItem<Key> {
  readonly key: Key;
  readonly value: number;
}

export interface TreemapTile<Key> {
  // Una voce, o più d'una quando le più piccole sono sommate in una parte sola.
  readonly keys: readonly Key[];
  readonly value: number;
}

export interface TreemapTiles<Key> {
  readonly lead: TreemapTile<Key>;
  readonly side: readonly TreemapTile<Key>[];
  // La base delle parti: il totale ufficiale, o la somma pubblicata se lo supera. Una differenza fra
  // i due non si spalma sulle parti.
  readonly base: number;
}

// Le voci pubblicate e positive, dalla più grande: la prima sta a parte, le altre la seguono in ordine.
// Se sono più di sideTiles, le più piccole si sommano nell'ultima (solo importi pubblicati: una voce
// che manca non ha parte e non è uno zero).
export function treemapTiles<Key>(items: readonly TreemapItem<Key>[], total: number, sideTiles: number): TreemapTiles<Key> | null {
  const published = items.filter(item => Number.isFinite(item.value) && item.value > 0).sort((left, right) => right.value - left.value);
  const [first, ...others] = published;
  if (first === undefined) return null;
  const tile = (parts: readonly TreemapItem<Key>[]): TreemapTile<Key> => ({
    keys: parts.map(part => part.key),
    value: parts.reduce((sum, part) => sum + part.value, 0)
  });
  const named = others.slice(0, others.length > sideTiles ? sideTiles - 1 : sideTiles);
  const rest = others.slice(named.length);
  const covered = published.reduce((sum, item) => sum + item.value, 0);
  return { lead: tile([first]), side: [...named.map(item => tile([item])), ...(rest.length ? [tile(rest)] : [])], base: Math.max(total, covered) };
}
