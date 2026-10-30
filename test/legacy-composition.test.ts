import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { isAnalysesSnapshot, isStateAccountSnapshot } from "../src/site/types.ts";

// Il modulo legge tema e lingua all'import; il disegno HTML non usa un canvas.
Object.defineProperty(globalThis, "getComputedStyle", { value: () => ({ getPropertyValue: (): string => "1px" }), configurable: true });
Object.defineProperty(globalThis, "window", { value: globalThis, configurable: true });

void test("le componenti interattive usano il totale ufficiale e mostrano il residuo senza rinormalizzare", async () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "document", { value: { documentElement: { lang: "it" } }, configurable: true });
  try {
    const { stackedBarStage } = await import("../src/site/app/charts.ts");
    const html = stackedBarStage(
      [
        { key: "a", label: "Prima", value: 40 },
        { key: "b", label: "Seconda", value: 30 }
      ],
      100,
      "b"
    );
    assert.match(html, /Totale/);
    assert.match(html, /waterfall-gap[^>]*width:60%/);
    assert.match(html, /waterfall-gap[^>]*width:30%/);
    assert.match(html, /Differenza dal totale/);
    assert.match(html, /data-stage-value="b"[^>]*aria-pressed="true"/);
    assert.doesNotMatch(html, /stack-echart/);
    assert.match(html, /Quota del totale/);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, "document", descriptor);
    else Reflect.deleteProperty(globalThis, "document");
  }
});

void test("una voce negativa resta un confronto dichiarato, senza falsa composizione né quote su totale zero", async () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "document", { value: { documentElement: { lang: "it" } }, configurable: true });
  try {
    const { stackedBarStage } = await import("../src/site/app/charts.ts");
    const negative = stackedBarStage(
      [
        { key: "a", label: "Voce negativa", value: -10 },
        { key: "b", label: "Positiva", value: 110 }
      ],
      100,
      "a"
    );
    assert.match(negative, /confronto/);
    assert.match(negative, /Voce negativa/);
    assert.doesNotMatch(negative, /waterfall-gap/);
    const empty = stackedBarStage([{ key: "a", label: "Zero", value: 0 }], 0, "a");
    assert.doesNotMatch(empty, /NaN|Infinity/);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, "document", descriptor);
    else Reflect.deleteProperty(globalThis, "document");
  }
});

void test("tutte le annate delle imposte e della rigidità e tutte le regioni sanitarie ricompongono il totale ufficiale", async () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "document", { value: { documentElement: { lang: "it" } }, configurable: true });
  try {
    const { taxItems, spendingBlocks } = await import("../src/site/app/analyses.ts");
    const { stackedBarStage } = await import("../src/site/app/charts.ts");
    const accountData: unknown = JSON.parse(await readFile(new URL("../public/data/state-account.json", import.meta.url), "utf8"));
    const healthData: unknown = JSON.parse(await readFile(new URL("../public/data/analyses.json", import.meta.url), "utf8"));
    assert.ok(isStateAccountSnapshot(accountData));
    assert.ok(isAnalysesSnapshot(healthData));
    for (const row of accountData.series) {
      for (const [items, total] of [
        [taxItems(row), row.actual.taxRevenue],
        [spendingBlocks(row), row.actual.finalSpending]
      ] as const) {
        assert.ok(
          items.every(item => item.value >= 0),
          `${row.year}: nessuna componente negativa nascosta`
        );
        assert.ok(Math.abs(items.reduce((sum, item) => sum + item.value, 0) - total) < 0.01, `${row.year}: somma e totale`);
        const html = stackedBarStage(items, total, items[0]?.key);
        assert.match(html, /waterfall-gap/);
        assert.doesNotMatch(html, /Differenza dal totale|mostrate come confronto/);
      }
    }
    for (const region of healthData.health.regions) {
      const values = [region.personnel, region.services, region.pharmaceuticals, region.depreciation, region.other];
      assert.ok(
        values.every(value => value >= 0),
        region.label
      );
      assert.ok(Math.abs(values.reduce((sum, value) => sum + value, 0) - region.total) < 0.01, region.label);
    }
  } finally {
    if (descriptor) Object.defineProperty(globalThis, "document", descriptor);
    else Reflect.deleteProperty(globalThis, "document");
  }
});
