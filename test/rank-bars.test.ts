import assert from "node:assert/strict";
import { test } from "node:test";
import { gapColumnsMarkup, labelledColumns, yearTicks } from "../src/site/gap-columns.ts";
import { rankBarClass, rankBarWidths, rankBars } from "../src/site/rank-bars.ts";
import { must } from "../src/site/errors.ts";

// La classifica con i nomi: tutte le barre sulla stessa scala, da zero, e la più lunga non si taglia.
void test("rankBars: valori positivi partono dal bordo e la più lunga riempie il binario", () => {
  const bars = must(rankBars([254.6, 40, 14.6], 44.7), "barre");
  assert.equal(bars.zero, 0);
  assert.deepEqual(bars.rows[0], { offset: 0, width: 100 });
  assert.equal(must(bars.rows[2], "Italia").width, 5.7);
  assert.equal(bars.reference, 17.6);
});

void test("rankBars: con segni diversi lo zero sta dentro il binario e i negativi vanno a sinistra", () => {
  const bars = must(rankBars([6000, 1000, -4000]), "barre");
  assert.equal(bars.zero, 40);
  assert.deepEqual(bars.rows[0], { offset: 40, width: 60 });
  assert.deepEqual(bars.rows[2], { offset: 0, width: 40 });
  // Ogni barra parte dallo stesso zero, al decimo di punto.
  for (const row of bars.rows) assert.ok(row.offset === bars.zero || row.offset + row.width === bars.zero);
});

void test("rankBars: niente da disegnare o un valore non finito non fa una scala", () => {
  assert.equal(rankBars([]), null);
  assert.equal(rankBars([0, 0]), null);
  assert.equal(rankBars([1, Number.NaN]), null);
  assert.equal(rankBars([1, 2], Number.POSITIVE_INFINITY), null);
});

void test("rankBarWidths e rankBarClass: i nomi che build-leads scrive nell'HTML", () => {
  const widths = rankBarWidths("x", must(rankBars([2, -1], 1), "barre"));
  assert.deepEqual(Object.keys(widths).sort(), ["x-bar-1", "x-bar-2", "x-offset-1", "x-offset-2", "x-ref", "x-zero"]);
  assert.equal(rankBarWidths("x", must(rankBars([2, 1]), "barre"))["x-ref"], undefined, "senza riferimento nessuna linea");
  assert.equal(rankBarClass(3, true), "rank-bar is-answer");
  assert.equal(rankBarClass(-3, false), "rank-bar is-negative");
});

// L'anno in cui l'Italia passa sopra l'UE: scritto sotto la sua colonna, gli anni vicini tolti perché le
// scritte non si accavallino, e il colore che dice solo il segno, anche prima della svolta.
void test("gapColumnsMarkup e yearTicks segnano l'anno della svolta", () => {
  const gaps = Array.from({ length: 16 }, (_, index) => ({ year: String(2010 + index), gap: index < 2 ? -0.5 : 1 }));
  const ticks = yearTicks(gaps, "2012");
  assert.equal(ticks[2], "2012");
  assert.equal(ticks[0], "", "il primo anno è troppo vicino alla svolta");
  assert.equal(ticks.at(-1), "2025", "l'ultimo anno resta");
  const markup = must(gapColumnsMarkup(gaps, "2012"), "colonne");
  assert.match(markup, /class="rank-year is-mark"><span>2012<\/span>/);
  assert.equal(markup.includes("is-before"), false, "una colonna sopra la riga è blu anche prima della svolta");
  assert.equal((markup.match(/rank-cell is-answer/g) ?? []).length, gaps.length, "ogni colonna sopra la riga è nel colore della risposta");
  assert.deepEqual(yearTicks(gaps), yearTicks(gaps, null));
});

// Le cifre sulle colonne: la prima, l'ultima e la più lontana dallo zero, mai due su colonne vicine.
void test("gapColumnsMarkup scrive la cifra sulla prima, sull'ultima e sulla colonna più lontana dallo zero", () => {
  const years = (gaps: readonly (number | null)[]): readonly { year: string; gap: number | null }[] =>
    gaps.map((gap, index) => ({ year: String(2010 + index), gap }));
  assert.deepEqual(labelledColumns(years([-1, 2, 5, 3, 1])), [0, 2, 4]);
  assert.deepEqual(labelledColumns(years([-1, 2, 3, 5, 1])), [0, 3], "l'ultima è accanto alla più alta");
  assert.deepEqual(labelledColumns(years([1, 2, 5])), [0, 2], "la più alta è l'ultima");
  assert.deepEqual(labelledColumns(years([0, 0])), []);
  const markup = must(gapColumnsMarkup(years([-1, 2, 5, 3, 1]), null, String), "colonne");
  assert.deepEqual(
    [...markup.matchAll(/<b>([^<]*)<\/b>/g)].map(found => found[1]),
    ["-1", "5", "1"]
  );
  assert.match(
    must(gapColumnsMarkup(years([-1, 2, 2, 2, 5, 2, 2, 1]), null, String), "colonne"),
    /<li class="rank-year"><span>2014<\/span>/,
    "l'anno della più alta"
  );
  assert.equal(must(gapColumnsMarkup(years([-1, 2, 5, 3, 1])), "colonne").includes("<b>"), false, "senza etichetta nessuna cifra");
});
