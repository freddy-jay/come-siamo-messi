import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { INCOME_THRESHOLDS, thresholdCounts, thresholdTable, thresholdTexts, thresholdWidths } from "../src/site/income-thresholds.ts";
import { nationalBounds } from "../src/site/income-counts.ts";
import { must } from "../src/site/errors.ts";
import { EN } from "../src/site/i18n/en.ts";
import { translator } from "../src/site/leads.ts";
import { isIncomeSnapshot, isIrpefSnapshot, type IncomeSnapshot, type IrpefSnapshot } from "../src/site/types.ts";

async function read(file: string): Promise<unknown> {
  return JSON.parse(await readFile(new URL(`../public/data/${file}`, import.meta.url), "utf8"));
}

async function irpefData(): Promise<IrpefSnapshot> {
  const data = await read("irpef.json");
  assert.ok(isIrpefSnapshot(data));
  return data;
}

async function incomeData(): Promise<IncomeSnapshot> {
  const data = await read("income.json");
  assert.ok(isIncomeSnapshot(data));
  return data;
}

void test("i contribuenti sopra ogni soglia stanno nell'intervallo dei conteggi per età, stesso anno e stesso totale", async () => {
  const [irpef, income] = await Promise.all([irpefData(), incomeData()]);
  assert.equal(irpef.taxYear, income.taxYear);
  assert.equal(irpef.total.taxpayers, income.total);
  const rows = must(thresholdCounts(irpef), "conteggi");
  assert.deepEqual(
    rows.map(row => row.threshold),
    [...INCOME_THRESHOLDS]
  );
  for (const row of rows) {
    const above = income.bands.flatMap((band, index) => (band.lower !== null && band.lower >= row.threshold ? [index] : []));
    const [low, high] = nationalBounds(income, above);
    assert.ok(row.count >= low && row.count <= high, `oltre ${String(row.threshold)}: ${String(row.count)} fuori da ${String(low)}–${String(high)}`);
  }
  rows.slice(1).forEach((row, index) => {
    assert.ok(row.count < must(rows[index], "soglia prima").count, "ogni soglia comprende quelle dopo");
  });
});

void test("la risposta è la soglia dei 50.000 euro, con le stesse cifre della sua barra e della tabella", async () => {
  const irpef = await irpefData();
  for (const [locale, t] of [
    ["it-IT", translator({})],
    ["en-GB", translator(EN)]
  ] as const) {
    const texts = must(thresholdTexts(t, locale, irpef), "testi");
    const share = must(texts["inc-over-1-share"], "quota");
    assert.ok(must(texts["inc-over-note"], "nota").includes(must(share.split(" ")[0], "cifra")));
    const table = must(thresholdTable(t, locale, irpef), "tabella");
    for (const n of INCOME_THRESHOLDS.keys()) {
      const name = must(texts[`inc-over-${String(n + 1)}-name`], "nome");
      assert.ok(
        table.rows.some(row => name.endsWith(must(row[0], "soglia")) && row[1] === texts[`inc-over-${String(n + 1)}-count`]),
        name
      );
    }
  }
});

void test("senza un limite di classe alla soglia, o se le classi non fanno il totale, non si scrive niente", async () => {
  const irpef = await irpefData();
  const merged = { ...irpef, classes: irpef.classes.map(item => (item.upper === 50_000 ? { ...item, upper: 49_000 } : item)) };
  const short = { ...irpef, classes: irpef.classes.slice(1) };
  for (const data of [merged, short]) {
    assert.equal(thresholdCounts(data), null);
    assert.equal(thresholdTexts(translator({}), "it-IT", data), null);
    assert.equal(thresholdWidths(data), null);
    assert.equal(thresholdTable(translator({}), "it-IT", data), null);
  }
});
