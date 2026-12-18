import test from "node:test";
import assert from "node:assert/strict";
import { h1Verdict, sourceVerdict, type SourceSample } from "../scripts/opener-checks.ts";

const source: Readonly<SourceSample> = {
  text: "Fonte Eurostat",
  visible: true,
  inFirstDisclosure: true,
  fontSizePx: 14,
  fontWeight: 400,
  textTransform: "none"
};

void test("anche sulla home l'h1 deve essere visibile e aprire il proprio contenitore", () => {
  const heading = { h1: "Come siamo messi?", h1Visible: true, h1First: true };
  assert.equal(h1Verdict(heading).ok, true);
  assert.equal(h1Verdict({ ...heading, h1: null }).ok, false);
  assert.equal(h1Verdict({ ...heading, h1Visible: false }).ok, false);
  assert.equal(h1Verdict({ ...heading, h1First: false }).ok, false);
});

void test("solo le pagine di dati richiedono la fonte nel riepilogo dei dettagli del primo grafico", () => {
  assert.equal(sourceVerdict(null, false).ok, true);
  assert.equal(sourceVerdict(source, true).ok, true);
  assert.equal(sourceVerdict(null, true).ok, false);
  assert.equal(sourceVerdict({ ...source, text: "  " }, true).ok, false);
  assert.equal(sourceVerdict({ ...source, visible: false }, true).ok, false);
  assert.equal(sourceVerdict({ ...source, inFirstDisclosure: false }, true).ok, false);
});

void test("la fonte è in corpo 14 regolare, senza tutto maiuscolo nel testo o nello stile", () => {
  assert.equal(sourceVerdict({ ...source, fontSizePx: 12 }, true).ok, false);
  assert.equal(sourceVerdict({ ...source, fontWeight: 700 }, true).ok, false);
  assert.equal(sourceVerdict({ ...source, text: "FONTE EUROSTAT" }, true).ok, false);
  assert.equal(sourceVerdict({ ...source, textTransform: "uppercase" }, true).ok, false);
});
