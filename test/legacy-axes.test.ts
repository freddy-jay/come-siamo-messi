import test from "node:test";
import assert from "node:assert/strict";

Object.defineProperty(globalThis, "getComputedStyle", { value: () => ({ getPropertyValue: (): string => "1px" }), configurable: true });
Object.defineProperty(globalThis, "window", { value: { matchMedia: () => ({ matches: false }) }, configurable: true });
Object.defineProperty(globalThis, "document", { value: { documentElement: { lang: "it" } }, configurable: true });

void test("legacy driver bars preserve zero, tiny changes and signs on one declared domain", async () => {
  const { driverBarsMarkup } = await import("../src/site/app/home.ts");
  const rows = [100e9, -50e9, 0, 1e6].map((delta, index) => ({
    key: String(index),
    label: String(index),
    previousValue: 100e9,
    currentValue: 100e9 + delta,
    delta
  }));
  const html = driverBarsMarkup(rows);
  const bars = [...html.matchAll(/<i class="(positive|negative)" style="width:([\d.]+)%"/g)];
  assert.deepEqual(
    bars.map(match => [match[1], Number(match[2])]),
    [
      ["positive", 50],
      ["negative", 25],
      ["positive", 0],
      ["positive", 0.0005]
    ]
  );
  assert.match(html, /Variazione rispetto all’anno di confronto \(mld €\)/);
  assert.match(html, /<span>−100<\/span><span>0<\/span><span>100<\/span>/);
  const zero = driverBarsMarkup([{ key: "zero", label: "zero", previousValue: 0, currentValue: 0, delta: 0 }]);
  assert.match(zero, /style="width:0%"/);
  assert.match(zero, /confronto \(€\)/);
  assert.match(zero, /<span>−1<\/span><span>0<\/span><span>1<\/span>/);
});

void test("territory meter places published endpoints exactly and names its comparison population", async () => {
  const { territoryMeterMarkup } = await import("../src/site/app/analyses.ts");
  for (const percentile of [0, 0.5, 50, 99.5, 100]) {
    const html = territoryMeterMarkup({ perCapita: 1234, percentile, band: "Piccoli Comuni" }, 2024);
    assert.ok(html.includes(`style="left:${percentile}%"`));
    assert.match(html, /Posizione fra Comuni della stessa fascia di popolazione \(percentile\)/);
    assert.match(html, /<span>0<\/span><span>50<\/span><span>100<\/span>/);
  }
});
