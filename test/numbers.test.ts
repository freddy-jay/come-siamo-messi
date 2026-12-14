import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { MINUS, NBSP, numberFormat, unbreakable } from "../src/site/text.ts";
import { readSiteModule, siteModules } from "../scripts/site-modules.ts";

// Un numero negativo si scrive con il meno tipografico (U+2212), in tutte e due le lingue e in un
// posto solo. Intl.NumberFormat scrive il trattino ("-1,1 mld €"), e /lavoro scriveva già
// "−804 mila" a mano: sulla stessa pagina convivevano due segni per la stessa cosa.

// Il testo che resta togliendo commenti, script e tag. Si ripete finché la pagina non cambia più:
// un solo passaggio lascerebbe un tag nato dall'unione di due pezzi tolti («<scr<script>…»).
function visibleText(html: string): string {
  let previous: string;
  let text = html;
  do {
    previous = text;
    text = text
      .replace(/<!--[\s\S]*?--!?>/g, "")
      .replace(/<script\b[\s\S]*?<\/script\b[^>]*>/gi, "")
      .replace(/<[^>]+>/g, " ");
  } while (text !== previous);
  return text;
}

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

// La stessa regola per le cifre scritte a mano, che il segnaposto qui sopra non vede: «100 €»,
// «25.820 €», «50 milioni» nei moduli (commenti esclusi) e nel testo delle pagine statiche.
const DIGIT_UNIT_AFTER_PLAIN_SPACE = /\d[ ](mila|milioni|mln|mld|miliardi|punti|€|thousand|million|billion|points)(?!\p{L})/gu;
// E l'unità attaccata dopo, come coda di una cifra già scritta: formatter.format(x) + t` punti
// percentuali` (lo scarto Italia-UE27 su /europa e /debito-pubblico diceva «+55,4 punti» con lo
// spazio normale). Una stringa o un modello che comincia con uno spazio e poi l'unità.
const UNIT_TAIL_AFTER_PLAIN_SPACE = /[`"'][ ](mila|milioni|mln|mld|miliardi|punti|€|thousand|million|billion|points|percentage points)(?!\p{L})/gu;

// Un escape dello spazio indivisibile a cui è caduta la barra rovescia («100», l'escape e «€»
// diventati «10000a0€»)
// stampa le cifre del codice sulla pagina e passa tutte le altre scansioni: si cerca a parte.
void test("nessun escape dello spazio indivisibile ha perso la barra", () => {
  const broken = siteModules().flatMap(file =>
    [...readSiteModule(file).matchAll(/(?<!\\u)00a0/g)].map(match => `src/site/${file}: …${match.input.slice(Math.max(0, match.index - 12), match.index + 6)}`)
  );
  assert.deepEqual(broken, []);
});

void test("le cifre scritte a mano si attaccano all'unità con lo spazio che non va a capo", () => {
  const inModules = siteModules().flatMap(file =>
    readSiteModule(file)
      .split("\n")
      .filter(line => !/^\s*(\/\/|\/?\*)/.test(line))
      .flatMap(line =>
        [...line.matchAll(DIGIT_UNIT_AFTER_PLAIN_SPACE), ...line.matchAll(UNIT_TAIL_AFTER_PLAIN_SPACE)].map(match => `src/site/${file}: …${match[0]}`)
      )
  );
  const pages = [
    ...readdirSync("public")
      .filter(name => name.endsWith(".html"))
      .map(name => `public/${name}`),
    ...readdirSync("public/en")
      .filter(name => name.endsWith(".html"))
      .map(name => `public/en/${name}`)
  ];
  assert.ok(pages.length >= 30, `pagine lette: ${pages.length}`);
  const inPages = pages.flatMap(page => {
    const text = visibleText(readFileSync(page, "utf8"));
    return [...text.matchAll(DIGIT_UNIT_AFTER_PLAIN_SPACE)].map(match => `${page}: …${match[0]}`);
  });
  assert.deepEqual([...inModules, ...inPages], [], "cifra e unità staccate da uno spazio normale: nei moduli \\u00a0, nelle pagine &nbsp;");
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
  assert.equal(NBSP, "\u00a0");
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
    format.moneyAxis([value]).tick(value),
    format.moneyAxis([value]).value(value),
    format.formatBytes(value) ?? ""
  ]);
  const loose = outputs.filter(text => text.includes(" "));
  assert.deepEqual(loose, [], `uscite con uno spazio normale fra numero e unità:\n${loose.join("\n")}`);
  assert.equal(format.formatCompactMoney(30_000), `30.000${NBSP}€`);
  assert.equal(format.formatCompactMoney(25_820), `25.820${NBSP}€`);
  assert.equal(format.formatPersonRound(987_000), `987${NBSP}mila`);
});
