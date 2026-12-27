import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { OfficialHostError, SnapshotShapeError } from "../scripts/errors.ts";
import { buildTransactionTax, syncTransactionTax, validateTransactionTax } from "../scripts/sync-transaction-tax.ts";
import { must } from "../src/site/errors.ts";
import { EN } from "../src/site/i18n/en.ts";
import { translator } from "../src/site/leads.ts";
import {
  rateEffect,
  taxOn,
  transactionTaxClasses,
  transactionTaxColumns,
  transactionTaxHead,
  transactionTaxHeights,
  transactionTaxRows,
  transactionTaxTexts,
  transactionTaxWidths
} from "../src/site/transaction-tax-model.ts";
import { isTransactionTaxSnapshot, type TransactionTaxSnapshot } from "../src/site/types.ts";

const IT = translator({});
const texts = (data: TransactionTaxSnapshot): Readonly<Record<string, string>> => transactionTaxTexts(IT, "it-IT", data);
const plain = (value: string | undefined): string => must(value, "una scritta").replaceAll("\u00a0", " ");

function published(): TransactionTaxSnapshot {
  const payload: unknown = JSON.parse(readFileSync(new URL("../public/data/transaction-tax.json", import.meta.url), "utf8"));
  assert.ok(isTransactionTaxSnapshot(payload));
  return payload;
}

// Valori inventati, per non legare le prove ai numeri dell'anno: aliquote 1 e 3, un solo disegno di legge.
function invented(status: "law" | "bill" = "bill"): TransactionTaxSnapshot {
  const url = "https://www.finanze.gov.it/x";
  const rate = { reference: "x", url };
  return {
    ...buildTransactionTax(),
    rates: [
      { year: 2030, status: "law", onExchange: 0.1, offExchange: 0.2, ...rate },
      { year: 2031, status: "law", onExchange: 0.3, offExchange: 0.6, ...rate },
      { year: 2032, status, onExchange: 0.6, offExchange: 1.2, ...rate }
    ],
    yearly: [
      { year: 2029, millions: 90, url },
      { year: 2030, millions: 40, url },
      { year: 2031, millions: 60, url }
    ],
    forecast: { year: 2032, base: 50, extra: 50, url },
    monthly: { year: 2032, url, millions: [100, 9, 9], yearBefore: [1, 10, 10] }
  };
}

void test("Tobin tax: il file pubblicato è quello dello script, e passa i controlli", () => {
  assert.deepEqual(published(), buildTransactionTax());
  assert.doesNotThrow(() => {
    validateTransactionTax(published());
  });
});

void test("Tobin tax: si scrive in modo atomico e due volte di fila lo stesso file", async () => {
  const folder = mkdtempSync(join(tmpdir(), "tobin-"));
  const file = join(folder, "transaction-tax.json");
  await syncTransactionTax(file);
  const first = readFileSync(file, "utf8");
  await syncTransactionTax(file);
  assert.equal(readFileSync(file, "utf8"), first);
  rmSync(folder, { recursive: true });
});

void test("Tobin tax: fonti non ufficiali, aliquote incoerenti e mesi scompagnati fermano la scrittura", () => {
  const good = invented();
  const [first, second, third] = good.rates;
  const [a, b, c] = [must(first, "prima"), must(second, "seconda"), must(third, "terza")];
  assert.throws(() => {
    validateTransactionTax({ ...good, monthly: { ...good.monthly, url: "https://example.com/x" } });
  }, OfficialHostError);
  for (const broken of [
    { ...good, rates: [a, c] },
    { ...good, rates: [a, { ...b, offExchange: 0.3 }, c] },
    { ...good, rates: [a, { ...b, status: "bill" as const }, c] },
    { ...good, forecast: { ...good.forecast, year: 2040 } },
    { ...good, yearly: [...good.yearly].reverse() },
    { ...good, monthly: { ...good.monthly, yearBefore: [1, 10] } },
    { ...good, monthly: { ...good.monthly, millions: [100, 9], yearBefore: [1, 10] } },
    { ...good, monthly: { ...good.monthly, millions: [100, 0, 9] } },
    { ...good, monthly: { ...good.monthly, yearBefore: [1, 10, 90] } }
  ])
    assert.throws(() => {
      validateTransactionTax(broken);
    }, SnapshotShapeError);
});

void test("Tobin tax: la tassa si calcola sull'aliquota in vigore, la proposta resta una proposta", () => {
  assert.equal(taxOn(10_000, 0.3), 30);
  const words = texts(invented());
  assert.equal(
    plain(words["tobin-lead"]),
    "Nel 2031 chi compra in Borsa 10.000 euro di azioni di una grande società italiana paga 30 euro di Tobin tax; nel 2030 erano 10."
  );
  assert.equal(plain(words["tobin-often-value"]), "360 €");
  assert.match(plain(words["tobin-year-3-name"]), /se il Parlamento approva/);
  assert.match(plain(words["tobin-bill-note"]), /non ha ancora approvato/);
  const classes = transactionTaxClasses(invented());
  assert.equal(classes["tobin-year-2"], "scale-bar is-answer");
  assert.equal(classes["tobin-year-3-fill"], "scale-bar-rest");
});

void test("Tobin tax: quando il disegno di legge diventa legge, la risposta e il disegno cambiano da soli", () => {
  const words = texts(invented("law"));
  assert.match(plain(words["tobin-lead"]), /^Nel 2032 .* paga 60 euro di Tobin tax, il doppio del 2031\.$/);
  assert.equal(words["tobin-year-3-name"], "2032");
  assert.doesNotMatch(plain(words["tobin-bill-note"]), /Parlamento/);
  assert.equal(words["tobin-checked"], "");
  assert.match(plain(words["tobin-next-title"]), /incasserà/);
  assert.doesNotMatch(plain(words["tobin-next-note"]), /Parlamento/);
  assert.doesNotMatch(transactionTaxHead(IT, "it-IT", invented("law")).title, /proposta/);
  assert.match(transactionTaxHead(IT, "it-IT", published()).title, /^Tobin tax 2027, la proposta: 40/);
  const classes = transactionTaxClasses(invented("law"));
  assert.equal(classes["tobin-year-2"], "scale-bar");
  assert.equal(classes["tobin-year-3"], "scale-bar is-answer");
  assert.equal(classes["tobin-year-3-fill"], "scale-bar-fill");
  assert.doesNotMatch(transactionTaxHead(IT, "it-IT", invented("law")).description, /Parlamento/);
});

void test("Tobin tax: il confronto fra i due anni è sugli stessi mesi, i dettagli dicono quello senza gennaio, e «quasi il doppio» si scrive solo quando lo è", () => {
  const data = { ...invented(), monthly: { ...invented().monthly, millions: [10, 9, 9], yearBefore: [20, 10, 10] } };
  assert.deepEqual(rateEffect(data), { after: 28, before: 40, ratio: 0.7, ratioWithoutJanuary: 0.9 });
  const words = texts(data);
  assert.equal(plain(words["tobin-effect-value"]), "0,70 volte");
  assert.equal(plain(words["tobin-effect-label"]), "Incasso da gennaio a marzo 2032, rispetto agli stessi mesi del 2031");
  assert.match(plain(words["tobin-effect-january"]), /0,90 euro/);
  assert.deepEqual(transactionTaxHeights(data), { "tobin-pile-before": "calc(2 * var(--coin))", "tobin-pile-now": "calc(1.4 * var(--coin))" });
  assert.equal(texts(published())["tobin-effect-value"], "Quasi il doppio");
});

void test("Tobin tax: le barre stanno sulla stessa scala, colonne e tabelle hanno tutti gli anni e i mesi", () => {
  const data = published();
  const widths = Object.values(transactionTaxWidths(data)).map(value => Number.parseFloat(value));
  assert.ok(widths.every(value => value > 0 && value <= 100));
  assert.equal(transactionTaxColumns("it-IT", data).split("<li>").length - 1, data.yearly.length + 1);
  const rows = transactionTaxRows("it-IT", data);
  assert.equal(rows["incasso-tabella"].split("<tr>").length - 1, data.yearly.length);
  assert.equal(rows["mesi-tabella"].split("<tr>").length - 1, data.monthly.millions.length);
});

void test("Tobin tax: l'anno in corso è una colonna sua finché il bollettino di dicembre non lo chiude", () => {
  const open = invented();
  assert.equal(plain(texts(open)["tobin-revenue-label"]), "Incasso dello Stato da gennaio a marzo 2032");
  const closed = { ...open, yearly: [...open.yearly, { year: 2032, millions: 150, url: "https://www.finanze.gov.it/x" }] };
  assert.equal(plain(texts(closed)["tobin-revenue-label"]), "Incasso dello Stato nel 2032");
  for (const data of [open, closed]) assert.equal(transactionTaxColumns("it-IT", data).split("<li>").length - 1, 4);
});

void test("Tobin tax: «raddoppiata» e «di prima» si scrivono solo se l'aliquota è cambiata fra i due anni pubblicati", () => {
  const doubled = texts(published());
  assert.match(plain(doubled["tobin-effect-title"]), /raddoppiata/);
  assert.match(plain(doubled["tobin-revenue-note"]), /aliquota di prima/);
  const waiting = texts(invented("bill"));
  assert.doesNotMatch(plain(waiting["tobin-effect-title"]), /raddoppi/);
  assert.doesNotMatch(plain(waiting["tobin-revenue-note"]), /aliquota/);
});

void test("Le ancore delle fonti sono una per pagina, anche per le pagine scritte tutte nell'HTML", () => {
  for (const page of ["catalogo.html", "en/catalogo.html"]) {
    const html = readFileSync(new URL(`../public/${page}`, import.meta.url), "utf8");
    const ids = [...html.matchAll(/ id="(fonte-[^"]+)"/g)].map(match => match[1]);
    assert.equal(new Set(ids).size, ids.length, page);
    assert.ok(ids.includes("fonte-tobin-tax") && ids.includes("fonte-italia-in-numeri"), page);
  }
});

void test("Tobin tax: in inglese ogni scritta è tradotta", () => {
  const english = transactionTaxTexts(translator(EN), "en-GB", published());
  for (const [key, value] of Object.entries(english)) assert.doesNotMatch(value, /\b(?:euro di|paga|incasso|acquisto|Borsa|nel)\b/i, key);
});
