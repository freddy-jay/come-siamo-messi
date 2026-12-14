import test from "node:test";
import assert from "node:assert/strict";
import { deadSpace, detailsGap, drawingFill, figureTokens, largestGap, repeatedFigures, type Box, type CardGeometry } from "../scripts/card-checks.ts";

// La scheda del finanziamento delle pensioni com'era a 1440 px: colonna del testo a sinistra
// (0-400), colonna del grafico a destra (450-1300) con grafico, legenda e riquadro in alto e
// niente sotto; bordo interno da 20 a 780. Le misure sono quelle della schermata, arrotondate.
const box = (top: number, bottom: number, left: number, right: number): Box => ({ top, bottom, left, right });
const SPLIT_CARD: Readonly<CardGeometry> = {
  label: "article.analysis-playground",
  box: box(0, 800, 0, 1300),
  innerTop: 20,
  innerBottom: 780,
  columns: [
    { left: 0, right: 400 },
    { left: 450, right: 1300 }
  ],
  content: [
    box(30, 100, 20, 380),
    box(110, 300, 20, 380),
    box(320, 600, 20, 380),
    box(620, 780, 20, 380),
    box(40, 180, 470, 1280),
    box(220, 270, 470, 1290),
    box(275, 370, 470, 1290)
  ],
  blocks: []
};

void test("la fascia vuota è il tratto continuo più alto di una colonna, non la somma dei vuoti", () => {
  assert.deepEqual(largestGap({ left: 450, right: 1300 }, 20, 780, SPLIT_CARD.content), { size: 410, from: 370 });
  assert.deepEqual(largestGap({ left: 0, right: 400 }, 20, 780, SPLIT_CARD.content), { size: 20, from: 300 });
  const gaps = [box(20, 100, 0, 100), box(160, 200, 0, 100), box(260, 300, 0, 100)];
  assert.equal(largestGap({ left: 0, right: 100 }, 20, 300, gaps).size, 60);
});

void test("un contenuto conta per la colonna se le sta sopra anche in parte", () => {
  const column = { left: 600, right: 900 };
  assert.equal(largestGap(column, 0, 400, [box(0, 100, 600, 900), box(300, 400, 0, 1300)]).size, 200);
  assert.equal(largestGap(column, 0, 400, [box(0, 100, 600, 900), box(300, 400, 0, 600)]).size, 300);
});

void test("la scheda a due colonne con il grafico in alto non passa; la stessa scheda in una colonna sì", () => {
  const finding = deadSpace(SPLIT_CARD);
  assert.equal(finding.ok, false);
  assert.equal(finding.emptyPx, 410);
  assert.equal(finding.where, "colonna 450–1300, da 370 a 780");
  const oneColumn: CardGeometry = {
    label: "article.analysis-playground",
    box: box(0, 900, 0, 1300),
    innerTop: 20,
    innerBottom: 880,
    columns: [],
    blocks: [],
    content: [box(30, 100, 20, 1280), box(110, 300, 20, 1280), box(320, 600, 20, 1280), box(620, 870, 20, 1280)]
  };
  assert.equal(deadSpace(oneColumn).ok, true);
});

void test("la soglia è il 20% della scheda e anche 200 px: una scheda alta non può nascondere 250 px vuoti", () => {
  const tall = (gapEnd: number): CardGeometry => ({
    label: "article.analysis-card",
    box: box(0, 2000, 0, 600),
    innerTop: 0,
    innerBottom: 2000,
    columns: [],
    blocks: [],
    content: [box(0, 1000, 0, 600), box(gapEnd, 2000, 0, 600)]
  });
  assert.equal(deadSpace(tall(1250)).ok, false);
  assert.equal(deadSpace(tall(1190)).ok, true);
});

void test("conta le cifre scritte come dato, con l'unità e una virgola, un separatore o una scala", () => {
  assert.deepEqual(figureTokens("Contributi 319,3 mld € · 47,6%"), ["319,3 mld €", "47,6%"]);
  assert.deepEqual(figureTokens("3.095,9 mld € a fine 2025, il 137,1 % del PIL"), ["3.095,9 mld €", "137,1 %"]);
  assert.deepEqual(figureTokens("+987 mila occupati, −804 mila disoccupati"), ["+987 mila", "−804 mila"]);
  assert.deepEqual(figureTokens("23,2 milioni di persone, 8.859 € a testa"), ["23,2 milioni", "8.859 €"]);
  assert.deepEqual(figureTokens("€122.2bn in 2025, up 2.0%"), ["€122.2bn", "2.0%"]);
});

void test("anni, numeri nudi e percentuali intere che nominano un gruppo non sono cifre", () => {
  assert.deepEqual(figureTokens("Nel 2023, 9 territori su 21"), []);
  assert.deepEqual(figureTokens("il 10% più ricco, oltre il 40% del reddito, 7100 €"), []);
});

void test("i limiti di una fascia nominano un gruppo e non sono cifre; la cifra che li segue sì", () => {
  assert.deepEqual(figureTokens("Oltre 50.000 €: 44,8 € di IRPEF"), ["44,8 €"]);
  assert.deepEqual(figureTokens("Fino a 20.000 € · 35.000–50.000 €"), []);
  assert.deepEqual(figureTokens("Over €50,000: €44.8 of IRPEF"), ["€44.8"]);
  assert.deepEqual(figureTokens("Controllo 50.000 € ricevuti"), ["50.000 €"]);
});

void test("una cifra mostrata tre volte nella stessa scheda è segnalata, due volte no, con o senza spazi", () => {
  const blocks = ["319,3 mld € · 47,6%", "Contributi", "319,3 mld€ · 47,6%", "Contributi · 319,3 mld €", "Contributi 47,6%", "670,3 mld €", "670,3 mld €"];
  assert.deepEqual(repeatedFigures("article.analysis-playground", blocks), [
    { card: "article.analysis-playground", figure: "319,3 mld €", count: 3 },
    { card: "article.analysis-playground", figure: "47,6%", count: 3 }
  ]);
});

// /ricchezza, domanda 3, com'era a 1440 px: le tre pile larghe 640 px in una scheda di 1222, con la
// risposta sopra (SITO-95). Accanto alla risposta (.is-beside) lo stesso disegno riempie la sua colonna.
const PILES_CARD: Readonly<CardGeometry> = {
  label: "article.analysis-card.step-card",
  box: box(0, 700, 0, 1286),
  innerTop: 24,
  innerBottom: 700,
  columns: [],
  blocks: [],
  content: [box(30, 120, 32, 400), box(160, 600, 32, 672), box(640, 680, 32, 220)]
};

void test("un disegno che dal computer riempie metà del suo posto non passa; accanto alla risposta sì", () => {
  const narrow = drawingFill(PILES_CARD, 1222, {
    label: "ol.coin-stacks",
    box: box(160, 600, 32, 672),
    extentLeft: 32,
    extentRight: 672,
    slotLeft: 32,
    slotRight: 1254
  });
  assert.equal(narrow?.ok, false);
  assert.equal(Math.round(narrow.share * 100), 52);
  const beside: CardGeometry = { ...PILES_CARD, content: [box(300, 360, 32, 400), box(30, 600, 560, 1254)] };
  const filled = drawingFill(beside, 1222, {
    label: "ol.coin-stacks",
    box: box(30, 600, 560, 1254),
    extentLeft: 560,
    extentRight: 1254,
    slotLeft: 560,
    slotRight: 1254
  });
  assert.equal(filled?.ok, true);
});

void test("la legenda accanto al disegno conta; il testo sopra no; sul telefono non si misura", () => {
  const withKey: CardGeometry = { ...PILES_CARD, content: [box(30, 60, 32, 1254), box(160, 600, 32, 700), box(200, 400, 760, 1200)] };
  assert.equal(
    drawingFill(withKey, 1222, { label: "div.crowd-figure", box: box(160, 600, 32, 700), extentLeft: 32, extentRight: 700, slotLeft: 32, slotRight: 1254 })?.ok,
    true
  );
  const textAbove: CardGeometry = { ...PILES_CARD, content: [box(30, 60, 32, 1254), box(160, 600, 32, 600)] };
  assert.equal(
    drawingFill(textAbove, 1222, { label: "ol.coin-stacks", box: box(160, 600, 32, 600), extentLeft: 32, extentRight: 600, slotLeft: 32, slotRight: 1254 })?.ok,
    false
  );
  assert.equal(
    drawingFill(PILES_CARD, 358, { label: "ol.coin-stacks", box: box(160, 600, 16, 300), extentLeft: 16, extentRight: 300, slotLeft: 16, slotRight: 374 }),
    null
  );
});

void test("i quadratini attaccati alla riga dei dettagli non passano, con 24 px sì (SITO-96)", () => {
  const card: CardGeometry = { ...PILES_CARD, content: [box(30, 120, 32, 400), box(279, 321, 32, 600), box(331, 351, 50, 250)] };
  assert.deepEqual(detailsGap(card, 321), { card: card.label, gap: 0, ok: false });
  const spaced: CardGeometry = { ...card, content: [box(30, 120, 32, 400), box(279, 321, 32, 600), box(355, 375, 50, 250)] };
  assert.deepEqual(detailsGap(spaced, 345), { card: card.label, gap: 24, ok: true });
  const overlapping: CardGeometry = { ...card, content: [box(279, 322, 32, 600)] };
  assert.equal(detailsGap(overlapping, 321)?.gap, -1);
  assert.equal(detailsGap(card, null), null);
});

void test("il binario di una barra conta anche se ha figli: una barra corta su un binario largo riempie il posto", () => {
  const bars: CardGeometry = { ...PILES_CARD, content: [box(160, 200, 32, 600)] };
  const track = { label: "ol.scale-bars", box: box(160, 200, 32, 1254), extentLeft: 32, extentRight: 1254, slotLeft: 32, slotRight: 1254 };
  assert.equal(drawingFill(bars, 1222, track)?.ok, true);
});
