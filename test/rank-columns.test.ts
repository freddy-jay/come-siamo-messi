import assert from "node:assert/strict";
import { test } from "node:test";

import { gapColumnsMarkup, yearGaps, yearTicks } from "../src/site/gap-columns.ts";
import { rankColumns, signedColumns } from "../src/site/rank-columns.ts";

void test("colonne in ordine: ogni altezza è il valore sul più alto, e il riferimento sta sulla stessa scala da zero", () => {
  assert.deepEqual(rankColumns([50, 25, 10], null), { heights: ["100%", "50%", "20%"], reference: null });
  // Il riferimento più alto di tutte le colonne detta la scala: nessuna colonna arriva in cima.
  assert.deepEqual(rankColumns([40, 20], 50), { heights: ["80%", "40%"], reference: "100%" });
  assert.deepEqual(rankColumns([45.4, 42.9, 20.6], 40.5), { heights: ["100%", "94.5%", "45.4%"], reference: "89.2%" });
  assert.deepEqual(rankColumns([0, 0], null), { heights: ["0%", "0%"], reference: null });
  // Un valore sotto zero o non finito non si disegna da zero in su: niente colonne, mai una tagliata.
  assert.equal(rankColumns([10, -1], null), null);
  assert.equal(rankColumns([10, Number.NaN], null), null);
  assert.equal(rankColumns([10], -2), null);
});

void test("colonne con il segno: sopra e sotto lo zero sulla stessa scala, un dato mancante senza colonna", () => {
  const columns = signedColumns([6, 3, null, -2, 0]);
  assert.ok(columns !== null);
  // La parte sopra lo zero è 6 su 6 + 2: tre quarti del riquadro.
  assert.equal(columns.up, "75%");
  assert.deepEqual(columns.rises, ["100%", "50%", "0%", "0%", "0%"]);
  assert.deepEqual(columns.falls, ["0%", "0%", "0%", "100%", "0%"]);
  // Stessa scala nelle due metà: 3 sopra e 2 sotto occupano 3/8 e 2/8 del riquadro.
  assert.deepEqual(signedColumns([2, -2])?.up, "50%");
  assert.deepEqual(signedColumns([1, 2]), { up: "100%", rises: ["50%", "100%"], falls: ["0%", "0%"] });
  assert.deepEqual(signedColumns([-1, -4]), { up: "0%", rises: ["0%", "0%"], falls: ["25%", "100%"] });
  assert.equal(signedColumns([0, null]), null, "niente da disegnare");
  assert.equal(signedColumns([1, Number.POSITIVE_INFINITY]), null);
});

void test("la distanza anno per anno: dal primo all'ultimo anno con tutti e due i valori, un anno senza dato tiene il posto", () => {
  const gaps = yearGaps(["2000", "2001", "2002", "2003", "2004"], [40, 41.26, 42, null, 43], [null, 41, 42.5, 41, null]);
  // Il 2000, il 2003 e il 2004 hanno un solo valore e stanno ai bordi: escono.
  assert.deepEqual(gaps, [
    { year: "2001", gap: 0.3 },
    { year: "2002", gap: -0.5 }
  ]);
  // Un anno senza uno dei due valori in mezzo agli altri resta al suo posto, senza distanza.
  const inner = yearGaps(["2000", "2001", "2002"], [40, null, 42], [39, 41, 41]);
  assert.deepEqual(inner, [
    { year: "2000", gap: 1 },
    { year: "2001", gap: null },
    { year: "2002", gap: 1 }
  ]);
  assert.deepEqual(yearGaps(["2000"], [null], [40]), []);
  const markup = gapColumnsMarkup(inner);
  assert.ok(markup !== null);
  assert.equal((markup.match(/<li class="rank-cell is-answer"/g) ?? []).length, 3, "una cella per anno sopra lo zero");
  assert.equal((markup.match(/<li class="rank-cell"/g) ?? []).length, 3, "e una sotto");
  assert.match(markup, /^<ol class="rank-strip-cells is-up" style="height:100%" aria-hidden="true">/);
  // L'anno senza dato ha altezza zero in tutte e due le metà: non è una colonna.
  assert.match(markup, /is-up[^>]*>.*?<li class="rank-cell is-answer" style="height:100%"><\/li><li class="rank-cell is-answer" style="height:0%"><\/li>/);
  // Sotto le colonne una fila di anni, un posto per colonna: scritti il primo, l'ultimo e i decenni tondi
  // lontani almeno quattro colonne dai due capi; gli altri posti restano vuoti.
  assert.match(
    markup,
    /<ol class="rank-strip-cells is-years" aria-hidden="true"><li class="rank-year is-first"><span>2000<\/span><\/li><li class="rank-year"><\/li><li class="rank-year is-last"><span>2002<\/span><\/li><\/ol>$/
  );
  const years = (first: number, last: number): readonly string[] =>
    yearTicks(Array.from({ length: last - first + 1 }, (_, index) => ({ year: String(first + index), gap: 1 }))).filter(year => year !== "");
  assert.deepEqual(years(1995, 2025), ["1995", "2000", "2010", "2020", "2025"]);
  assert.deepEqual(years(2010, 2024), ["2010", "2020", "2024"]);
  assert.deepEqual(years(1998, 2022), ["1998", "2010", "2022"], "il 2000 e il 2020 sono troppo vicini ai due capi");
  assert.deepEqual(years(2019, 2021), ["2019", "2021"]);
  assert.equal(gapColumnsMarkup([{ year: "2000", gap: null }]), null);
  assert.equal(gapColumnsMarkup([]), null);
});
