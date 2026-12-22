import test from "node:test";
import assert from "node:assert/strict";
import { glob, readFile } from "node:fs/promises";
import { cssRules, declarations, selectorList } from "../scripts/css-rules.ts";

// Un colore, un significato. La risposta di una scheda è una sola ed è primaria (sui pannelli scuri
// l'accento chiaro); ogni altra cifra resta nell'inchiostro. Una scelta fra i dati (il tassello, la
// voce sotto le barre) prende --selected con --on-selected; il primario resta agli
// stati dei comandi. Un valore sotto zero si scrive in --negative-ink, col meno vero e una parola;
// una variazione non prende mai colore, di qualunque segno: la sua direzione la dicono la colonna,
// il segno e la parola, non il verde e il rosso delle pastiglie di stato. Prima la risposta aveva
// tre colori, la scelta tre, e le bolle dicevano che spendere di più è bene e di meno è male.
const root = new URL("../", import.meta.url);
const stylesheet = (): Promise<string> => readFile(new URL("public/styles.css", root), "utf8");

// La dichiarazione di una proprietà nelle regole che nominano esattamente quel selettore.
const valuesOf = (rules: readonly { selector: string; body: string }[], selector: string, property: string): string[] =>
  rules
    .filter(rule => selectorList(rule.selector).includes(selector))
    .flatMap(rule => declarations(rule.body))
    .filter(([name]) => name === property)
    .map(([, value]) => value);

// Il totale dello scontrino di /le-mie-tasse è la risposta della pagina (la tua IRPEF, divisa fra
// le voci di spesa): dalla scheda leggera (D38) sta in .playground-answer b, come ogni altra risposta.
// .analysis-card-value non c'è più: dopo #30, #37 e #39 nessuna scheda la usava (integrazione).
// .europe-result-main > strong non c'è più: con la scheda leggera (D38) la classifica europea non ripete
// la risposta, che sta nella frase d'apertura di /europa.
const ANSWERS = [".playground-answer b"] as const;

void test("la risposta è una sola ed è primaria", async () => {
  const rules = cssRules(await stylesheet());
  for (const selector of ANSWERS) assert.deepEqual(valuesOf(rules, selector, "color"), ["var(--primary)"], `${selector}: la risposta è var(--primary)`);
  assert.deepEqual(
    valuesOf(rules, ".playground-readout b", "color"),
    [],
    "le cifre di contorno della scheda condivisa non sono la risposta: nessun colore loro"
  );
});

const DATA_PICKS = ['.bar-list-legend button[aria-pressed="true"]'] as const;

void test("una scelta fra i dati prende --selected, con la scritta in --on-selected", async () => {
  const rules = cssRules(await stylesheet());
  assert.deepEqual(
    valuesOf(rules, '.bar-row[aria-pressed="true"] .bar-row-bar', "background"),
    ["var(--selected)"],
    "la barra selezionata usa il colore della scelta"
  );
  assert.deepEqual(
    valuesOf(rules, '.bar-row[aria-pressed="true"] .bar-row-name', "text-decoration"),
    ["underline"],
    "la scelta è riconoscibile anche senza colore"
  );
  for (const selector of DATA_PICKS) {
    assert.deepEqual(valuesOf(rules, selector, "background"), ["var(--selected)"], `${selector}: il fondo della scelta`);
    assert.deepEqual(valuesOf(rules, selector, "color"), ["var(--on-selected)"], `${selector}: la scritta sopra la scelta`);
  }
});

// Il rosso del negativo scritto a parole scrive un VALORE sotto zero (il saldo di «Un dato, tanti
// anni»), col meno vero e una parola. Una variazione non lo prende mai, di qualunque segno:
// «−3,6% rispetto al 2022» nell'elenco del conto resta nel grigio delle note, come «+2,6%».
// /risparmi: il patrimonio senza la casa della metà meno ricca, un valore e non una variazione.
const NEGATIVE_VALUES = [".history-comparison b.is-negative", ".bar-row-figure.is-negative"] as const;

void test("il rosso del negativo scrive un valore sotto zero, mai una variazione", async () => {
  const rules = cssRules(await stylesheet());
  const writers = rules
    .filter(({ body }) => declarations(body).some(([property, value]) => property === "color" && value === "var(--negative-ink)"))
    .flatMap(({ selector }) => selectorList(selector));
  assert.deepEqual(writers.sort(), [...NEGATIVE_VALUES].sort(), "--negative-ink colora solo i valori sotto zero elencati qui");
});

void test("ogni classe tone-* usata nelle pagine e nei moduli ha la sua regola", async () => {
  const rules = cssRules(await stylesheet());
  const used = new Set<string>();
  for await (const file of glob(["public/*.html", "public/en/*.html", "src/site/**/*.ts"], { cwd: root })) {
    for (const [name] of (await readFile(new URL(file, root), "utf8")).matchAll(/\btone-[a-z0-9-]+/g)) used.add(name);
  }
  // Senza regola il gruppo prende il grigio di «tutti gli altri» e due parti diverse sembrano la stessa.
  assert.ok(used.size > 0);
  for (const name of used) assert.equal(valuesOf(rules, `.${name}`, "--tone").length, 1, `.${name} non ha una regola in styles.css`);
});
