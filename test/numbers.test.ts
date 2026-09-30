import test from "node:test";
import assert from "node:assert/strict";
import { MINUS, numberFormat } from "../src/site/text.ts";
import { readSiteModule, siteModules } from "../scripts/site-modules.ts";

// Un numero negativo si scrive con il meno tipografico (U+2212), in tutte e due le lingue e in un
// posto solo. Intl.NumberFormat scrive il trattino ("-1,1 mld €"), e /lavoro scriveva già
// "−804 mila" a mano: sulla stessa pagina convivevano due segni per la stessa cosa.

void test("numberFormat scrive il meno vero e lascia il resto alla lingua", () => {
  assert.equal(MINUS, "−");
  const italian = numberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  assert.equal(italian.format(-1.5), `${MINUS}1,5`);
  assert.equal(italian.format(1.5), "1,5");
  assert.equal(italian.format(0), "0,0");
  assert.equal(numberFormat("it-IT").format(-12000), `${MINUS}12.000`);
  const signed = numberFormat("it-IT", { signDisplay: "exceptZero" });
  assert.equal(signed.format(2), "+2");
  assert.equal(signed.format(-2), `${MINUS}2`);
  // In inglese il segno sta prima della valuta: si cambia il pezzo che Intl chiama segno meno,
  // non il primo carattere della stringa.
  const euro = numberFormat("en-GB", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
  assert.equal(euro.format(-5), `${MINUS}€5`);
  assert.equal(euro.format(5), "€5");
  assert.ok(!italian.format(-1234.5).includes("-"), "nessun trattino dentro un numero formattato");
});

void test("ogni numero del sito passa da numberFormat", () => {
  const modules = siteModules();
  assert.ok(modules.length >= 25, `moduli letti: ${modules.length}`);
  const found = modules
    .filter(file => file !== "text.ts")
    .filter(file => /new Intl\.NumberFormat\(|\.toLocaleString\(/.test(readSiteModule(file)))
    .map(file => `src/site/${file}`);
  assert.deepEqual(
    found,
    [],
    `questi moduli formattano i numeri da sé, con il trattino al posto del meno: usa numberFormat di src/site/text.ts\n${found.join("\n")}`
  );
});
