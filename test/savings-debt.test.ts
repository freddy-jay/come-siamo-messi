import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { must } from "../src/site/errors.ts";
import { EN } from "../src/site/i18n/en.ts";
import { translator } from "../src/site/leads.ts";
import { assetShare, ASSET_KEYS, countryPoints, foreignGaps, savingsDebtTexts, savingsDebtWidths } from "../src/site/savings-debt-model.ts";
import { isDebtSnapshot, isSavingsDebtSnapshot, type DebtSnapshot, type SavingsDebtSnapshot } from "../src/site/types.ts";

// /risparmio-e-debito: lo snapshot dei conti per settore (Eurostat) e il modello che ne scrive la pagina.
async function data(): Promise<{ sectors: SavingsDebtSnapshot; debt: DebtSnapshot }> {
  const sectors: unknown = JSON.parse(await readFile(new URL("../public/data/savings-debt.json", import.meta.url), "utf8"));
  const debt: unknown = JSON.parse(await readFile(new URL("../public/data/debt.json", import.meta.url), "utf8"));
  if (!isSavingsDebtSnapshot(sectors) || !isDebtSnapshot(debt)) throw new Error("snapshot non nella forma attesa");
  return { sectors, debt };
}

void test("i saldi dei quattro settori si annullano ogni anno, in Italia e nell'area dell'euro", async () => {
  const { sectors } = await data();
  for (const rows of [sectors.balances.italy, sectors.balances.euroArea]) {
    assert.ok(rows.length >= 10);
    for (const row of rows) {
      const sum = row.households + row.corporations + row.government + row.restOfWorld;
      assert.ok(Math.abs(sum) <= row.gdp * 0.001, `${row.year}: i saldi sommano a ${sum}`);
    }
  }
});

void test("solo fonti Eurostat, e i paesi hanno debito e risparmio in un intervallo credibile", async () => {
  const { sectors } = await data();
  for (const dataset of sectors.source.datasets) assert.match(dataset.apiUrl, /^https:\/\/ec\.europa\.eu\/eurostat\//);
  const points = countryPoints(sectors);
  assert.ok(points.length >= 25);
  assert.ok(points.some(point => point.geo === "IT"));
  for (const point of points) {
    assert.ok(point.debt > 0 && point.debt < 300, point.geo);
    assert.ok(point.saving > -20 && point.saving < 60, point.geo);
  }
});

void test("gli anni in cui l'estero presta all'Italia sono quelli con saldo dell'estero positivo", async () => {
  const { sectors } = await data();
  const gaps = foreignGaps(sectors.balances.italy);
  assert.equal(gaps.length, sectors.balances.italy.length);
  for (const [index, row] of sectors.balances.italy.entries()) {
    const gap = must(gaps[index], "anno").gap ?? 0;
    assert.equal(Math.sign(gap), Math.sign(Math.round((row.restOfWorld / row.gdp) * 1000)));
  }
});

void test("le voci delle attività delle famiglie non superano il totale", async () => {
  const { sectors } = await data();
  for (const assets of [sectors.households.italy, sectors.households.euroArea]) {
    const sum = ASSET_KEYS.reduce((total, key) => total + assetShare(assets, key), 0);
    assert.ok(sum <= 100.05, `le voci fanno ${sum}`);
  }
});

void test("la pagina si scrive in italiano e in inglese, con ogni cifra e larghezza", async () => {
  const snapshots = await data();
  const it = must(savingsDebtTexts(translator({}), "it-IT", snapshots), "scritte");
  const en = must(savingsDebtTexts(translator(EN), "en-GB", snapshots), "texts");
  assert.deepEqual(Object.keys(en).sort(), Object.keys(it).sort());
  assert.match(must(it["sd-lead"], "frase"), /^Nel \d{4} gli enti pubblici italiani hanno (speso|incassato)/);
  assert.match(must(en["sd-lead"], "lead"), /^In \d{4} Italian public bodies/);
  for (const [key, value] of Object.entries(it)) assert.doesNotMatch(value, /NaN|undefined|Infinity/, key);
  const widths = must(savingsDebtWidths(snapshots), "larghezze");
  for (const [key, value] of Object.entries(widths)) assert.match(value, /^\d+(\.\d+)?%$/, key);
});
