import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parseDelimited, SOURCE_CODES } from "../scripts/sync-state-account.mjs";

function closeEnough(left, right) {
  return Math.abs(left - right) <= Math.max(1, Math.abs(left) * 1e-10);
}

test("legge correttamente il CSV separato da punto e virgola", () => {
  assert.deepEqual(
    parseDelimited('"anno";"descrizione"\r\n"2025";"testo; con separatore"\r\n'),
    [["anno", "descrizione"], ["2025", "testo; con separatore"]]
  );
});

test("lo snapshot del conto usa solo serie ufficiali e riconcilia i totali", async () => {
  const account = JSON.parse(await readFile(new URL("../public/data/state-account.json", import.meta.url), "utf8"));
  assert.deepEqual(account.source.datasets.map(source => source.code), Object.values(SOURCE_CODES));
  assert.equal(account.series[0].year, account.coverage.startYear);
  assert.equal(account.series.at(-1).year, account.coverage.latestActualYear);
  assert.ok(account.series.length >= 20);

  for (const source of account.source.datasets) {
    assert.match(new URL(source.apiUrl).hostname, /(^|\.)rgs\.mef\.gov\.it$/);
    assert.match(new URL(source.resourceUrl).hostname, /(^|\.)rgs\.mef\.gov\.it$/);
  }

  for (const { actual, budget, details } of account.series) {
    for (const values of [actual, budget].filter(Boolean)) {
      assert.ok(closeEnough(values.netBalance, values.finalRevenue - values.finalSpending));
      assert.ok(closeEnough(values.finalSpending, values.currentSpending + values.capitalSpending));
      assert.ok(closeEnough(values.finalRevenue, values.taxRevenue + values.nonTaxRevenue + values.assetSaleRevenue));
    }
    assert.ok(closeEnough(details.taxRevenue.reduce((sum, item) => sum + item.value, 0), actual.taxRevenue));
    assert.ok(closeEnough(details.otherRevenue.reduce((sum, item) => sum + item.value, 0), actual.nonTaxRevenue + actual.assetSaleRevenue));
    assert.ok(closeEnough(details.currentSpending.reduce((sum, item) => sum + item.value, 0), actual.currentSpending));
    assert.ok(closeEnough(details.capitalSpending.reduce((sum, item) => sum + item.value, 0), actual.capitalSpending));
  }

  for (const { details, deepDetails } of account.series) {
    for (const [parent, items] of Object.entries(details)) {
      for (const item of items.filter(value => !value.inferred && deepDetails[parent]?.[value.code])) {
        const childTotal = deepDetails[parent][item.code].reduce((sum, child) => sum + child.value, 0);
        assert.ok(closeEnough(childTotal, item.value), `${parent}/${item.code} non riconciliato`);
      }
    }
  }
});

test("la pagina espone il flusso e percorsi tematici azionabili", async () => {
  const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  assert.match(html, /id="account-sankey"/);
  assert.match(html, /id="account-year"/);
  assert.match(html, /id="sankey-detail"/);
  assert.match(html, /id="detail-chart"/);
  assert.match(html, /id="andamento"/);
  assert.match(html, /data-catalog-theme="Opere pubbliche"/);
  assert.match(html, /data-catalog-theme="Sanità"/);
  assert.match(html, /data-catalog-theme="Pubblico impiego"/);
});

test("la serie IRPEF resta semanticamente continua oltre il cambio di classificazione", async () => {
  const account = JSON.parse(await readFile(new URL("../public/data/state-account.json", import.meta.url), "utf8"));
  const irpef = year => account.series
    .find(item => item.year === year)
    ?.deepDetails?.taxRevenue?.["1"]
    ?.find(item => item.code === "irpef");

  assert.equal(irpef(2022)?.label, "Imposta sul reddito delle persone fisiche");
  assert.equal(irpef(2023)?.label, "Imposta sul reddito delle persone fisiche");
  assert.ok(irpef(2022)?.value > 100_000_000_000);
  assert.ok(irpef(2023)?.value > 100_000_000_000);
});
