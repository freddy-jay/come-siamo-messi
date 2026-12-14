import assert from "node:assert/strict";
import { test } from "node:test";

import { pairBarsClass, scaleBarWidth, shareBar, shareBarWidths } from "../src/site/scale-bars.ts";

void test("una quota di 100 come barra: la parte piena e il tratteggio fanno 100 sulle cifre stampate", () => {
  assert.deepEqual(shareBar(96.53), { fill: 96.5, rest: 3.5 });
  assert.deepEqual(shareBar(92.04), { fill: 92, rest: 8 });
  // 95,84 si stampa 95,8: il tratteggio è 4,2, non 4,16.
  assert.deepEqual(shareBar(95.84), { fill: 95.8, rest: 4.2 });
  assert.deepEqual(shareBar(0), { fill: 0, rest: 100 });
  for (const value of [0.04, 18.66, 33.33, 49.95, 80.07, 99.96]) {
    const bar = shareBar(value);
    assert.ok(bar !== null);
    assert.equal(Math.round((bar.fill + bar.rest) * 10) / 10, 100, String(value));
  }
});

void test("oltre 100 la barra è tutta piena e non manca niente; una quota che non c'è non si disegna", () => {
  assert.deepEqual(shareBar(130), { fill: 100, rest: 0 });
  assert.equal(shareBar(-1), null);
  assert.equal(shareBar(Number.NaN), null);
  assert.deepEqual(shareBarWidths("x", 96.53), { "x-fill": "96.5%", "x-rest": "3.5%" });
  // Senza quota né pieno né tratteggio: un tratteggio intero direbbe «manca tutto».
  assert.deepEqual(shareBarWidths("x", null), { "x-fill": "0%", "x-rest": "0%" });
  assert.deepEqual(shareBarWidths("x", Number.NaN), { "x-fill": "0%", "x-rest": "0%" });
});

void test("due barre, risposta e riferimento: sotto il riferimento la distanza è tratteggiata; una barra fuori scala non si disegna", () => {
  assert.equal(pairBarsClass(42.9, 40.5), "scale-bars is-pair");
  assert.equal(pairBarsClass(40.5, 40.5), "scale-bars is-pair", "alla pari non è sotto");
  assert.equal(pairBarsClass(2.5, 3.2), "scale-bars is-pair is-below");
  assert.equal(pairBarsClass(63.2, 71, true), "scale-bars is-share is-pair is-below");
  assert.equal(scaleBarWidth(18.66, 40), "46.7%");
  assert.equal(scaleBarWidth(0, 40), "0%");
  assert.equal(scaleBarWidth(40, 40), "100%");
  // Mai tagliata in silenzio: oltre il limite, sotto zero o senza un numero la barra non ha larghezza.
  assert.equal(scaleBarWidth(40.1, 40), null);
  assert.equal(scaleBarWidth(-1, 40), null);
  assert.equal(scaleBarWidth(Number.NaN, 40), null);
  assert.equal(scaleBarWidth(1, 0), null);
});
