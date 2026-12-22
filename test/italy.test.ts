import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { italyData } from "../scripts/build-leads.ts";
import { ITALY_PAGES, withItaly } from "../scripts/build-italy.ts";
import { columnChart } from "../src/site/column-chart.ts";
import { must } from "../src/site/errors.ts";
import { debtCost, debtYears, italyTexts, rowBars, taxRise } from "../src/site/italy-model.ts";
import { linePair } from "../src/site/line-pair.ts";
import { translator } from "../src/site/leads.ts";
import { spendingSplit } from "../src/site/public-spending-model.ts";

const data = italyData();
const t = translator({});

void test("l'Italia in numeri: il debito, gli interessi e le tasse sono quelli degli snapshot delle pagine dei temi", () => {
  const years = debtYears(data.debt);
  const stock = must(data.debt.debt.stock.at(-1), "l'ultimo anno del debito");
  assert.equal(years.at(-1)?.year, stock.year);
  assert.equal(years.at(-1)?.italy, stock.gdpShare);
  assert.deepEqual(
    years.map(item => item.year),
    years.map((_, index) => (years[0]?.year ?? 0) + index),
    "nessun anno manca nel mezzo"
  );
  const split = must(spendingSplit(data.spending), "la spesa per voce");
  assert.equal(split.interest * 1_000_000, data.debt.debt.interest.find(row => row.year === split.year)?.euro);
  const taxes = must(taxRise(data.comeVa), "le tasse, prima e adesso");
  assert.equal(taxes.italyFirst, data.comeVa.taxes.series["IT"]?.[data.comeVa.taxes.years.indexOf(taxes.firstYear)]);
  assert.ok(Number(taxes.firstYear) < Number(taxes.lastYear));
});

void test("il costo del debito: l'anno più vecchio si spiega solo se gli interessi ne hanno uno più recente", () => {
  const cost = must(debtCost(data), "il costo del debito");
  const interest = data.debt.debt.interest.filter(row => row.year <= cost.year);
  const last = must(interest.at(-1), "gli interessi dell'anno del confronto");
  const note = (rows: typeof interest): string =>
    must(
      must(italyTexts(t, "it-IT", { ...data, debt: { ...data.debt, debt: { ...data.debt.debt, interest: rows } } }), "le scritte")["italy-cost-year"],
      "la nota sull'anno"
    );
  assert.equal(note(interest), "", "stesso anno: nessuna nota");
  assert.ok(note([...interest, { ...last, year: cost.year + 1 }]).includes(String(cost.year)), "un anno più recente: la nota dice quale anno è questo");
});

void test("l'Italia in numeri: le risposte nel tempo hanno la cifra e il verso giusti", () => {
  const texts = must(italyTexts(t, "it-IT", data), "le frasi della pagina");
  const [before, last] = debtYears(data.debt).slice(-2);
  assert.ok(before && last);
  assert.match(texts["italy-debt-years-label"] ?? "", last.italy > before.italy ? /salito/ : last.italy < before.italy ? /sceso/ : /uguale/);
  assert.ok(Number(texts["italy-growth-years-value"]) > 2008);
});

void test("l'Italia in numeri: la linea dell'UE sta allo stesso punto in ogni riga, la barra è in proporzione", () => {
  assert.deepEqual(
    rowBars([
      { italy: 10, eu: 40 },
      { italy: 160, eu: 100 }
    ]),
    [
      { italy: "12.5%", eu: "50%" },
      { italy: "80%", eu: "50%" }
    ]
  );
  assert.equal(rowBars([{ italy: -1, eu: 40 }]), null);
  assert.equal(rowBars([{ italy: 1, eu: 0 }]), null);
});

void test("colonne e linee: altezze in proporzione, valori mancanti interrotti, forme impossibili rifiutate", () => {
  const group = (value: number): Parameters<typeof columnChart>[0][number] => ({
    tick: "",
    columns: [{ value, tone: "rest", figure: "" }]
  });
  const html = columnChart([group(50), group(100)]);
  assert.match(html, /height:50%.*height:100%/);
  assert.throws(() => columnChart([group(-1)]), RangeError);
  const line = { name: "Italia", figure: "+1", values: [0, null, 1] };
  assert.match(linePair(line, { ...line, name: "UE", values: [0, 2, 1] }, String, []), /class="is-answer" d="M0 100M100 50"/);
  assert.match(linePair({ ...line, values: [0, 60, 40] }, { ...line, values: [0, -30, 80] }, String, []), /line-pair-scale[^>]*>0<.*line-pair-scale[^>]*>50</);
  assert.throws(() => linePair(line, { ...line, values: [0, 1] }, String, []), RangeError);
});

void test("italia-in-numeri.html: i tre disegni sono quelli degli snapshot (npm run build:leads)", () => {
  for (const page of ITALY_PAGES) {
    const html = readFileSync(new URL(`../public/${page}`, import.meta.url), "utf8");
    assert.equal(withItaly(html, page.startsWith("en/") ? "en" : "it", data), html, page);
  }
});
