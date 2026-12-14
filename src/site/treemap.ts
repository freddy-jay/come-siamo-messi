// Parti di un totale come tasselli in proporzione (.treemap in public/styles.css): il tassello più
// grande sta a sinistra, largo quanto la sua parte del totale; gli altri in colonna a destra, alti
// quanto la loro parte di quello che resta. Lo usano /pensioni (le categorie di pensione) e
// /debito-pubblico (chi detiene il debito). Qui stanno la scelta dei tasselli, le loro misure e la riga
// che nomina quelli troppo bassi per il proprio nome; i nomi e le cifre li dà la pagina. Foglia senza DOM.

import type { Translate } from "./types.ts";

export interface TreemapItem<Key> {
  readonly key: Key;
  readonly value: number;
}

export interface TreemapTile<Key> {
  // Una voce, o più d'una quando le più piccole sono sommate in un tassello solo.
  readonly keys: readonly Key[];
  readonly value: number;
}

export interface TreemapTiles<Key> {
  readonly lead: TreemapTile<Key>;
  readonly side: readonly TreemapTile<Key>[];
  // La base dei tasselli: il totale ufficiale, o la somma pubblicata se lo supera. Una differenza
  // fra i due resta uno spazio vuoto in fondo alla colonna, non si spalma sui tasselli.
  readonly base: number;
}

// Sotto questa parte dell'altezza della colonna il nome non sta nel tassello: lo scrive la riga sotto
// il disegno.
export const TILE_NAME_MIN_SHARE = 10;

// Le voci pubblicate e positive, dalla più grande: la prima è il tassello di sinistra, le altre vanno
// in colonna. Se sono più di sideTiles, le più piccole si sommano nell'ultimo tassello (solo importi
// pubblicati: una voce che manca non ha tassello e non è uno zero).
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

interface Sized {
  readonly value: number;
}

interface Column {
  readonly lead: Sized;
  readonly base: number;
}

// La parte della colonna di destra che un tassello occupa, in %: l'altezza del tassello.
export function sideShare(tiles: Column, tile: Sized): number {
  const column = tiles.base - tiles.lead.value;
  return column > 0 ? (tile.value / column) * 100 : 0;
}

export function tileNamed(tiles: Column, tile: Sized): boolean {
  return sideShare(tiles, tile) >= TILE_NAME_MIN_SHARE;
}

// In un riquadro a fasce (.treemap.is-rows) le fasce stanno una sotto l'altra e la colonna è il riquadro
// intero: il nome sta nella fascia se questa è alta almeno TILE_NAME_MIN_SHARE del riquadro, non di
// quello che resta sotto la prima fascia. Con la regola della colonna una fascia al 10% del resto, sotto
// una prima fascia grande, tagliava il proprio nome a 820 e 1280 px.
export function rowNamed(tiles: Column, tile: Sized): boolean {
  return tiles.base > 0 && (tile.value / tiles.base) * 100 >= TILE_NAME_MIN_SHARE;
}

// La riga sotto il disegno, per i tasselli troppo bassi per il loro nome. Uno solo, in fondo alla
// colonna e senza spazio vuoto sotto: il suo nome e la sua cifra, scritti sotto la colonna. Altrimenti
// una frase che dice quali sono, dall'alto.
export interface TreemapKey {
  readonly text: string;
  readonly value: string;
}

export interface TreemapWords<Key> {
  readonly name: (tile: TreemapTile<Key>) => string;
  // «1,9 mld €», «1,9 miliardi di euro» e «1,9»: la stessa cifra con l'unità corta, per esteso e nuda.
  readonly money: (value: number) => string;
  readonly longMoney: (value: number) => string;
  readonly bare: (value: number) => string;
}

export function treemapKey<Key>(
  t: Translate,
  tiles: TreemapTiles<Key>,
  words: TreemapWords<Key>,
  named: (tiles: Column, tile: Sized) => boolean = tileNamed
): TreemapKey {
  const unnamed = tiles.side.filter(tile => !named(tiles, tile));
  const [thin] = unnamed;
  if (thin === undefined) return { text: "", value: "" };
  // «In fondo» solo quando è vero: il tassello senza nome è l'ultimo della colonna e sotto non resta
  // lo spazio vuoto di una differenza fra totale e somma pubblicata.
  const last = tiles.side.at(-1);
  const filled = tiles.lead.value + tiles.side.reduce((sum, tile) => sum + tile.value, 0) >= tiles.base;
  const atBottom = last !== undefined && !named(tiles, last) && filled;
  if (unnamed.length > 1)
    return {
      text: t`Le fasce più sottili, dall’alto, in miliardi di euro: ${unnamed.map(tile => `${words.name(tile)} ${words.bare(tile.value)}`).join("; ")}.`,
      value: ""
    };
  if (atBottom) return { text: words.name(thin), value: words.money(thin.value) };
  return { text: t`La fascia più sottile: ${words.name(thin)}, ${words.longMoney(thin.value)}.`, value: "" };
}
