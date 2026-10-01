import test from "node:test";
import assert from "node:assert/strict";
import { deadSpaceFinding, figureTokens, largestEmptyBand, repeatedFigures, type Box, type CardGeometry } from "../scripts/card-checks.ts";

// La scheda del finanziamento delle pensioni com'era a 1440 px: colonna del testo a sinistra
// (0-400), colonna del grafico a destra (450-1300) con grafico, legenda e riquadro in alto e
// niente sotto. Le misure sono quelle della schermata del difetto, arrotondate.
const box = (top: number, bottom: number, left: number, right: number): Box => ({ top, bottom, left, right });
const SPLIT_CARD: Readonly<CardGeometry> = {
  label: "article.analysis-playground",
  ...box(0, 800, 0, 1300),
  columns: [
    { label: "div.playground-head", ...box(0, 800, 0, 400) },
    { label: "div.playground-stage", ...box(0, 800, 450, 1300) }
  ],
  content: [
    box(30, 100, 20, 380),
    box(110, 300, 20, 380),
    box(320, 600, 20, 380),
    box(620, 780, 20, 380),
    box(40, 180, 470, 1280),
    box(220, 270, 470, 1290),
    box(275, 370, 470, 1290)
  ]
};

void test("la fascia vuota più alta di una colonna conta solo i contenuti di quella colonna", () => {
  const stage = SPLIT_CARD.columns[1];
  assert.ok(stage);
  assert.deepEqual(largestEmptyBand(stage, SPLIT_CARD.content), { column: "div.playground-stage", top: 370, bottom: 800, size: 430 });
  const head = SPLIT_CARD.columns[0];
  assert.ok(head);
  assert.equal(largestEmptyBand(head, SPLIT_CARD.content).size, 30);
});

void test("un contenuto a tutta larghezza riempie ogni colonna sotto cui passa", () => {
  const column = { label: "colonna", ...box(0, 400, 600, 900) };
  assert.equal(largestEmptyBand(column, [box(0, 100, 600, 900), box(300, 400, 0, 1300)]).size, 200);
  assert.equal(largestEmptyBand(column, [box(0, 100, 600, 900), box(300, 400, 0, 500)]).size, 300);
});

void test("la scheda a due colonne con il grafico in alto non passa; la stessa scheda in una colonna sì", () => {
  const finding = deadSpaceFinding(SPLIT_CARD);
  assert.ok(finding);
  assert.equal(finding.column, "div.playground-stage");
  assert.equal(finding.size, 430);
  assert.ok(finding.share > 0.5);
  const oneColumn: CardGeometry = {
    label: "article.analysis-playground",
    ...box(0, 900, 0, 1300),
    columns: [],
    content: [box(30, 100, 20, 1280), box(110, 300, 20, 1280), box(320, 600, 20, 1280), box(620, 870, 20, 1280)]
  };
  assert.equal(deadSpaceFinding(oneColumn), null);
});

void test("la soglia è il 20% della scheda e anche 200 px: una scheda alta non può nascondere 250 px vuoti", () => {
  const tall: CardGeometry = { label: "section", ...box(0, 2000, 0, 600), columns: [], content: [box(0, 1000, 0, 600), box(1250, 2000, 0, 600)] };
  const finding = deadSpaceFinding(tall);
  assert.ok(finding);
  assert.equal(finding.size, 250);
  const short: CardGeometry = { label: "section", ...box(0, 2000, 0, 600), columns: [], content: [box(0, 1000, 0, 600), box(1190, 2000, 0, 600)] };
  assert.equal(deadSpaceFinding(short), null);
});

void test("le cifre si leggono con la loro unità, anche con lo spazio indivisibile e in inglese", () => {
  assert.deepEqual(figureTokens("Contributi 319,3 mld € · 47,6%"), ["319,3 mld €", "47,6%"]);
  assert.deepEqual(figureTokens("3.095,9 mld € a fine 2025, il 137,1 % del PIL"), ["3.095,9 mld €", "137,1%"]);
  assert.deepEqual(figureTokens("+987 mila occupati, −804 mila disoccupati, -804 mila"), ["+987 mila", "−804 mila", "−804 mila"]);
  assert.deepEqual(figureTokens("23,2 milioni di persone, 8.859 € a testa"), ["23,2 milioni", "8.859 €"]);
  assert.deepEqual(figureTokens("€122.2bn in 2025, up 2.0%"), ["€122.2 bn", "2.0%"]);
  assert.deepEqual(figureTokens("Nel 2023, 9 territori su 21; asse 150 mld"), ["150 mld"]);
});

void test("una cifra mostrata tre volte nella stessa scheda è segnalata, due volte no", () => {
  const card = {
    label: "article.analysis-playground",
    texts: ["319,3 mld € · 47,6%", "Contributi", "319,3 mld € · 47,6%", "Contributi · 319,3 mld €", "Contributi 47,6%", "670,3 mld €", "670,3 mld €"]
  };
  assert.deepEqual(repeatedFigures(card), [
    { card: "article.analysis-playground", figure: "319,3 mld €", count: 3 },
    { card: "article.analysis-playground", figure: "47,6%", count: 3 }
  ]);
});
