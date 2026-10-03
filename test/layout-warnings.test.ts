import test from "node:test";
import assert from "node:assert/strict";
import { chartTableMismatches, halfEmptyBlocks, narrowRun, pageBand, parseShownNumber, type Box, type CardGeometry } from "../scripts/card-checks.ts";
import { clippedLabels, scrollFindings } from "../scripts/overflow-checks.ts";

const box = (top: number, bottom: number, left: number, right: number): Box => ({ top, bottom, left, right });
const card = (content: readonly Box[], blocks: readonly Box[], right = 1215): CardGeometry => ({
  label: "article.execution-card",
  box: box(0, 1200, 0, right),
  innerTop: 0,
  innerBottom: 1200,
  columns: [],
  content,
  blocks
});

void test("un blocco con il contenuto centrato e 80 px vuoti sopra e sotto è mezzo vuoto, anche se nessuna fascia supera la soglia", () => {
  const stage = box(400, 700, 0, 1215);
  const found = halfEmptyBlocks(card([box(480, 620, 100, 1100)], [stage]));
  assert.equal(found.length, 1);
  assert.equal(found[0]?.emptyPx, 160);
  assert.deepEqual(halfEmptyBlocks(card([box(410, 690, 100, 1100)], [stage])), []);
});

void test("su una scheda larga, un tratto alto in cui testo e tabelle occupano solo la metà sinistra è segnalato", () => {
  const narrow = narrowRun(card([box(0, 300, 0, 1215), box(320, 1000, 0, 600), box(1010, 1200, 0, 1215)], []), 0, 1215);
  assert.ok(narrow);
  assert.equal(narrow.height, 680);
  assert.ok(narrow.usedShare < 0.6);
  assert.equal(narrowRun(card([box(0, 1200, 0, 1000)], []), 0, 1215), null);
  assert.equal(narrowRun(card([box(320, 1000, 0, 300)], [], 900), 0, 900), null);
});

void test("la fascia vuota fra le sezioni si misura dalla prima all'ultima riga di contenuto", () => {
  assert.deepEqual(pageBand([box(100, 300, 0, 1280), box(560, 900, 0, 1280)], 0, 1280), { size: 260, from: 300 });
  assert.deepEqual(pageBand([], 0, 1280), { size: 0, from: 0 });
});

void test("i numeri mostrati si leggono in italiano e in inglese", () => {
  assert.equal(parseShownNumber("+13,3", "it"), 13.3);
  assert.equal(parseShownNumber("−1.234,5 mld €", "it"), -1234.5);
  assert.equal(parseShownNumber("+13.3bn", "en"), 13.3);
  assert.equal(parseShownNumber("1,234.5", "en"), 1234.5);
  assert.equal(parseShownNumber("Lombardia", "it"), null);
});

void test("un'etichetta del grafico che sfiora il valore della tabella è la stessa quantità arrotondata due volte", () => {
  const rows = [
    { name: "Emilia Romagna", values: ["79,1", "65,9", "+13,2"] },
    { name: "Lombardia", values: ["220,0", "167,5", "+52,5"] }
  ];
  assert.deepEqual(
    chartTableMismatches(
      "article.analysis-playground",
      [
        { name: "Emilia Romagna", value: "+13,3" },
        { name: "Lombardia", value: "+52,5" }
      ],
      rows,
      "it"
    ),
    [{ card: "article.analysis-playground", name: "Emilia Romagna", chart: "+13,3", table: "+13,2" }]
  );
  assert.deepEqual(chartTableMismatches("x", [{ name: "Lombardia", value: "+60,0" }], rows, "it"), []);
});

void test("un riquadro che scorre di lato senza segnale e un'etichetta tagliata non passano", () => {
  assert.equal(scrollFindings([{ label: "div.income-table-scroll", scrollWidth: 620, clientWidth: 358, hasHint: false }]).length, 1);
  assert.deepEqual(scrollFindings([{ label: "div.income-table-scroll", scrollWidth: 620, clientWidth: 358, hasHint: true }]), []);
  assert.deepEqual(scrollFindings([{ label: "div.table", scrollWidth: 358, clientWidth: 358, hasHint: false }]), []);
  assert.equal(clippedLabels([{ label: "span.label", text: "Fiscalità generale", scrollWidth: 140, clientWidth: 96 }]).length, 1);
  assert.deepEqual(clippedLabels([{ label: "span.label", text: "Altro", scrollWidth: 40, clientWidth: 96 }]), []);
});
