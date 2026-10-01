import test from "node:test";
import assert from "node:assert/strict";
import { MINUS, NBSP, numberFormat, unbreakable } from "../src/site/text.ts";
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

// Un numero e la sua unità non vanno a capo separati ("+55,4 / punti", "30.000 / €"): i
// formattatori condivisi li uniscono con lo spazio che non va a capo (U+00A0). Nessuna uscita ha
// uno spazio normale, in nessuna scala: euro, milioni e miliardi, mila e milioni di persone, tacche
// degli assi, dimensioni dei file.
void test("i formattatori condivisi attaccano l'unità al numero con lo spazio che non va a capo", async () => {
  assert.equal(NBSP, " ");
  assert.equal(unbreakable("3,1 mld €"), `3,1${NBSP}mld${NBSP}€`);
  assert.doesNotMatch(numberFormat("it-IT", { style: "currency", currency: "EUR" }).format(30000), / /);
  // format.ts legge la lingua da <html lang> quando viene caricato: qui è l'italiano.
  Object.defineProperty(globalThis, "document", { value: { documentElement: { lang: "it" } }, configurable: true });
  const format = await import("../src/site/app/format.ts");
  const values = [0.4, 7, 99, 25_820, 30_000, 987_000, 1_500_000, 23_400_000, 186_900_000_000, 3_095_900_000_000];
  const outputs = values.flatMap(value => [
    format.formatBillions(value),
    format.formatBillions(-value, { signed: true }),
    format.formatCompactMoney(value),
    format.formatCompactMoney(-value, { signed: true }),
    format.formatPersonRound(value),
    format.personAxisLabel(value),
    format.billionsAxisLabel(value),
    format.formatBytes(value) ?? ""
  ]);
  const loose = outputs.filter(text => text.includes(" "));
  assert.deepEqual(loose, [], `uscite con uno spazio normale fra numero e unità:\n${loose.join("\n")}`);
  assert.equal(format.formatCompactMoney(30_000), `30.000${NBSP}€`);
  assert.equal(format.formatCompactMoney(25_820), `25.820${NBSP}€`);
  assert.equal(format.formatPersonRound(987_000), `987${NBSP}mila`);
});
