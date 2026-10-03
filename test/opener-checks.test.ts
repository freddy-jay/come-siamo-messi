import test from "node:test";
import assert from "node:assert/strict";
import { eyebrowVerdict, h1Verdict, type EyebrowSample } from "../scripts/opener-checks.ts";

const sample = (overrides: Partial<EyebrowSample>): EyebrowSample => ({
  present: true,
  dash: true,
  fontSizePx: 14,
  fontWeight: 700,
  onlyInsideCard: false,
  ...overrides
});

void test("l'occhiello del PageOpener passa con il trattino e il testo a 14 px 700", () => {
  assert.deepEqual(eyebrowVerdict(sample({}), false), { ok: true, text: "presente, con il trattino, 14 px 700" });
});

void test("un'apertura senza occhiello, o con l'occhiello solo dentro una scheda, è un rilievo", () => {
  assert.equal(eyebrowVerdict(sample({ present: false }), false).ok, false);
  assert.match(eyebrowVerdict(sample({ present: false, onlyInsideCard: true }), false).text, /dentro una scheda/);
});

void test("un occhiello fuori standard (senza trattino, altro stile di testo) è un rilievo", () => {
  assert.match(eyebrowVerdict(sample({ dash: false }), false).text, /senza il trattino/);
  assert.match(eyebrowVerdict(sample({ fontSizePx: 12, fontWeight: 600 }), false).text, /12 px 600/);
});

void test("la home fa eccezione per l'occhiello ma non per l'h1, che deve vedersi", () => {
  assert.equal(eyebrowVerdict(sample({ present: false }), true).ok, true);
  assert.equal(h1Verdict(true, false).ok, false);
  assert.equal(h1Verdict(true, true).ok, true);
  assert.equal(h1Verdict(false, false).ok, false);
});
