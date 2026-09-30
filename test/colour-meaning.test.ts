import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { cssRules, declarations, selectorList } from "../scripts/css-rules.ts";

// Un colore, un significato. La risposta di una scheda è una sola ed è primaria (sui pannelli scuri
// l'accento chiaro); ogni altra cifra resta nell'inchiostro. Una scelta fra i dati (la bolla, il
// tassello, la voce sotto le barre) prende --selected con --on-selected; il primario resta agli
// stati dei comandi. La direzione di una variazione la dicono la colonna e il segno, non il verde
// e il rosso delle pastiglie di stato. Prima la risposta aveva tre colori, la scelta tre, e le
// bolle dicevano che spendere di più è bene e di meno è male.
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
// le voci di spesa): era nell'inchiostro mentre ogni altra risposta del sito è primaria.
const ANSWERS = [
  ".analysis-card-value:not(.come-va-values) > div:first-child b",
  ".playground-answer b",
  ".question-slide-value",
  ".europe-result-main > strong",
  ".tax-receipt header b"
] as const;

void test("la risposta è una sola ed è primaria; sulle schede scure prende l'accento chiaro", async () => {
  const rules = cssRules(await stylesheet());
  for (const selector of ANSWERS) assert.deepEqual(valuesOf(rules, selector, "color"), ["var(--primary)"], `${selector}: la risposta è var(--primary)`);
  assert.deepEqual(valuesOf(rules, `.analysis-card-dark ${ANSWERS[0]}`, "color"), ["var(--on-dark-accent)"], "sulle schede scure il primario fa 2,36:1");
  assert.deepEqual(valuesOf(rules, ".come-va-values b", "color"), [], "le misure parallele di come-va non sono la risposta: nessun colore loro");
});

const DATA_PICKS = [".data-bubble.selected", ".stack-legend button.selected", '.bar-list-legend button[aria-pressed="true"]'] as const;

void test("una scelta fra i dati prende --selected, con la scritta in --on-selected", async () => {
  const rules = cssRules(await stylesheet());
  for (const selector of DATA_PICKS) {
    assert.deepEqual(valuesOf(rules, selector, "background"), ["var(--selected)"], `${selector}: il fondo della scelta`);
    assert.deepEqual(valuesOf(rules, selector, "color"), ["var(--on-selected)"], `${selector}: la scritta sopra la scelta`);
  }
});

void test("le bolle non colorano la direzione", async () => {
  const rules = cssRules(await stylesheet());
  assert.deepEqual(valuesOf(rules, ".data-bubble", "background"), ["var(--surface-soft)"]);
  const directional = rules.filter(({ selector }) => /\.data-bubble\.(?:up|down)\b/.test(selector)).map(({ selector }) => selector);
  assert.deepEqual(directional, [], "la direzione la dicono la colonna e il segno, non il fondo della bolla");
});
