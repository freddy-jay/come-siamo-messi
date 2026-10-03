import test from "node:test";
import assert from "node:assert/strict";
import { receiptSecondSentence, staticSecondSentence } from "./tax-answer-helpers.ts";

// /le-mie-tasse ha la frase-risposta già nell'HTML, per il reddito di partenza: la prima metà la
// scrive scripts/build-leads.ts (test/leads.test.ts la controlla), la seconda («la voce più grande
// è…») è una copia di riserva, perché il nome della voce passa dalle etichette di app/budget.ts, che
// Node carica solo con una pagina finta. Qui la si confronta con quella che lo scontrino scrive: se
// lo snapshot cambia e la copia resta indietro, al caricamento la frase si riscrive e la pagina salta.
// La pagina inglese ha il suo file, tax-answer-en.test.ts.
void test("la seconda frase della risposta di /le-mie-tasse nell'HTML è quella dello scontrino", async () => {
  assert.equal(await staticSecondSentence("public/le-mie-tasse.html"), await receiptSecondSentence("it"));
});
