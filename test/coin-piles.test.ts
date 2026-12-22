import test from "node:test";
import assert from "node:assert/strict";
import { coinPiles, pileHeight } from "../src/site/coin-piles.ts";
import { must } from "../src/site/errors.ts";

void test("le pile di monete: 100 in tutto, dalla voce più grande, le più piccole sommate nell'ultima", () => {
  const items = [
    { key: "c", value: 15 },
    { key: "a", value: 40 },
    { key: "e", value: 10 },
    { key: "b", value: 20 },
    { key: "f", value: 5 },
    { key: "d", value: 10 }
  ];
  const piles = must(coinPiles(items, 100, 5), "pile");
  assert.deepEqual(
    piles.map(pile => pile.keys),
    [["a"], ["b"], ["c"], ["e"], ["d", "f"]],
    "quattro voci con la loro pila, le ultime due insieme"
  );
  assert.deepEqual(
    piles.map(pile => pile.coins),
    [40, 20, 15, 10, 15]
  );
  assert.equal(
    piles.reduce((sum, pile) => sum + pile.coins, 0),
    100
  );
  // Con posto per tutte, nessuna voce è sommata con un'altra.
  assert.ok(must(coinPiles(items, 100, 6), "sei pile").every(pile => pile.keys.length === 1));
});

void test("le pile di monete non spalmano una differenza e non inventano voci", () => {
  // La somma pubblicata non arriva al totale: le pile hanno meno di 100 monete, il resto non va a nessuna.
  const short = must(
    coinPiles(
      [
        { key: "a", value: 60 },
        { key: "b", value: 27 },
        { key: "c", value: 3 }
      ],
      100,
      5
    ),
    "pile"
  );
  assert.deepEqual(
    short.map(pile => pile.coins),
    [60, 27, 3]
  );
  // La somma pubblicata supera il totale: la base è la somma, e le monete restano 100.
  const over = must(
    coinPiles(
      [
        { key: "a", value: 60 },
        { key: "b", value: 60 }
      ],
      100,
      5
    ),
    "pile"
  );
  assert.deepEqual(
    over.map(pile => pile.coins),
    [50, 50]
  );
  // Una voce non pubblicata, zero o negativa non ha pila; senza voci non c'è disegno.
  assert.deepEqual(
    must(
      coinPiles(
        [
          { key: "a", value: 10 },
          { key: "b", value: 0 },
          { key: "c", value: Number.NaN },
          { key: "d", value: -4 }
        ],
        10,
        5
      ),
      "pile"
    ).map(pile => pile.keys),
    [["a"]]
  );
  assert.equal(coinPiles([], 100, 5), null);
});

void test("l'altezza di una pila sono le sue monete per lo spessore di una moneta, senza altezza minima", () => {
  assert.equal(pileHeight(34.3412), "calc(34.34 * var(--coin))");
  assert.equal(pileHeight(0.54), "calc(0.54 * var(--coin))", "una pila di mezza moneta resta alta mezza moneta");
  assert.equal(pileHeight(0), "calc(0 * var(--coin))");
  assert.equal(pileHeight(-3), "calc(0 * var(--coin))");
});
