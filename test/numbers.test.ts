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

// Il separatore delle migliaia c'è sempre: l'italiano di Intl lo toglieva sotto le cinque cifre, e
// la stessa pagina scriveva "3095,9 mld €" accanto a "12.000 €".
void test("numberFormat mette il separatore delle migliaia anche sulle quattro cifre", () => {
  assert.equal(numberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(3095.9), "3.095,9");
  assert.equal(numberFormat("it-IT").format(8859), "8.859");
  assert.equal(numberFormat("it-IT").format(-1234), `${MINUS}1.234`);
  assert.equal(numberFormat("en-GB", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(3095.9), "3,095.9");
  assert.equal(numberFormat("it-IT", { useGrouping: false }).format(2024), "2024", "chi non vuole il separatore lo chiede con useGrouping: false");
});

// Fra una cifra e la sua unità lo spazio è indivisibile (U+00A0, scritto come escape nel testo):
// con uno spazio normale "324 mila" andava a capo fra il numero e la parola, e su /lavoro a 820 e
// 1280px si leggeva "324" su una riga e "mila" sotto. Si cerca un segnaposto ${…} (in un modello)
// o {n} (in una traduzione) seguito da uno spazio normale e da un'unità, in italiano e in inglese.
const UNIT_AFTER_PLAIN_SPACE = /\}[ ](mila|milioni|mln|mld|miliardi|punti|euro|€|thousand|million|billion|points|euros)(?!\p{L})/gu;

void test("fra la cifra e la sua unità lo spazio non va a capo, in italiano e in inglese", () => {
  const modules = siteModules();
  assert.ok(modules.length >= 25, `moduli letti: ${modules.length}`);
  assert.ok(modules.includes("i18n/en.ts"), "la scansione legge anche le traduzioni inglesi");
  const found = modules.flatMap(file => [...readSiteModule(file).matchAll(UNIT_AFTER_PLAIN_SPACE)].map(match => `src/site/${file}: …${match[0]}`));
  assert.deepEqual(found, [], `unità staccate dalla cifra da uno spazio normale: scrivi lo spazio indivisibile come escape (u00a0)\n${found.join("\n")}`);
  // Il posto da cui passano quasi tutti gli importi del sito, nominato: la scansione qui sopra lo
  // copre già, ma una riga di formatBillions tornata allo spazio normale deve dire che cosa rompe.
  // Il corpo di formatBillions sta in leads.ts (billions), che scrive anche il carosello nell'HTML.
  assert.match(
    readSiteModule("leads.ts"),
    /\$\{formatters\.decimal\.format\(amount\)\}\\u00a0mld\\u00a0€/,
    "formatBillions (billions in leads.ts): 3.095,9 mld € tutto su una riga"
  );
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
