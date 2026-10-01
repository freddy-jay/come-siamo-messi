import test from "node:test";
import assert from "node:assert/strict";
import { receiptSecondSentence, staticSecondSentence } from "./tax-answer-helpers.ts";

// La stessa prova di tax-answer.test.ts sulla pagina inglese: file a sé, perché app/i18n.ts fissa la
// lingua al primo import e la cache dei moduli di Node la tiene per tutto il file.
void test("the second sentence of the /en/le-mie-tasse answer in the HTML is the receipt's", async () => {
  assert.equal(await staticSecondSentence("public/en/le-mie-tasse.html"), await receiptSecondSentence("en"));
});
