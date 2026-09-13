// Optional integration regressions. Start the compiled site, then set DESIGN_ORIGIN.
// Exercises the real controls, URL serialization and reload against frozen snapshots.
import assert from "node:assert/strict";
import { chromium } from "playwright";

async function main(): Promise<void> {
  const origin = process.env["DESIGN_ORIGIN"] ?? "http://127.0.0.1:4184";
  const width = Number(process.env["DESIGN_WIDTH"] ?? "1280");
  const colorScheme = process.env["DESIGN_THEME"] === "dark" ? "dark" : "light";
  const browser = await chromium.launch({ headless: true });
  try {
    for (const scenario of [
      { path: "/debito-pubblico", prefix: "debt", scene: "stock", measure: "unit", value: "euro" },
      { path: "/pensioni", prefix: "pensions", scene: "spend", measure: null, value: null },
      { path: "/ricchezza", prefix: "wealth", scene: "quanto", measure: "measure", value: "mean" },
      { path: "/ricchezza", prefix: "wealth", scene: "conti", measure: "measure", value: "d10" }
    ]) {
      const page = await browser.newPage({ viewport: { width, height: width === 390 ? 844 : width === 820 ? 1180 : 900 }, colorScheme });
      const errors: string[] = [];
      page.on("pageerror", error => {
        errors.push(error.message);
      });
      // Replace only the external OS share transport; selection and serialization stay real.
      await page.addInitScript(() => {
        Object.defineProperty(navigator, "share", { value: undefined, configurable: true });
        Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.resolve() }, configurable: true });
      });
      await page.goto(origin + scenario.path + "?scene=" + scenario.scene, { waitUntil: "networkidle" });
      const cardId = scenario.scene === "conti" ? "wealth-conti" : `${scenario.prefix}-playground`;
      const measures = page.locator(`#${cardId} [data-playground-measure]`);
      const chart = page.locator(`#${cardId}-stage [role="slider"]`);
      await chart.waitFor();
      if (scenario.measure !== null) {
        const buttons = measures.locator("button[data-mode]");
        assert.equal(await buttons.count(), scenario.measure === "unit" ? 2 : scenario.scene === "conti" ? 4 : 3);
        for (const button of await buttons.all()) {
          const rect = await button.boundingBox();
          assert.ok(
            rect && rect.height >= 44 && rect.width >= 44 && rect.x >= 0 && rect.x + rect.width <= width,
            "Every measure is readable and has a 44px target"
          );
        }
        await measures.locator(`[data-mode="${scenario.value}"]`).click();
      }
      await chart.focus();
      await chart.press("End");
      for (let step = 0; step < 50 && (await chart.getAttribute("aria-valuenow")) !== "2020"; step++) await chart.press("ArrowLeft");
      assert.equal(await chart.getAttribute("aria-valuenow"), "2020");
      if (scenario.measure !== null) {
        const alternate = scenario.measure === "unit" ? "gdpShare" : scenario.scene === "conti" ? "perFamily" : "median";
        await measures.locator(`[data-mode="${alternate}"]`).click();
        assert.equal(await chart.getAttribute("aria-valuenow"), "2020", "Changing measure must preserve an available year");
        await measures.locator(`[data-mode="${scenario.value}"]`).click();
        assert.equal(
          await measures.locator(`[data-mode="${scenario.value}"]`).evaluate(node => node === document.activeElement),
          true,
          "Measure change preserves focus"
        );
      }
      const answer = page.locator(`#${cardId} [data-playground-answer]`);
      const expected = await answer.innerText();
      await page.locator(`#${cardId} .playground-share`).click();
      const shared = new URL(page.url());
      assert.equal(shared.searchParams.get("anno"), "2020", `${scenario.path}: selected year must be shared`);
      if (scenario.value !== null) assert.equal(shared.searchParams.get("modo"), scenario.value);
      await page.reload({ waitUntil: "networkidle" });
      assert.equal(await chart.getAttribute("aria-valuenow"), "2020");
      assert.equal(await answer.innerText(), expected, `${scenario.path}: reload must preserve the answer`);
      await chart.press("ArrowLeft");
      assert.equal(await chart.getAttribute("aria-valuenow"), "2019");
      await page.locator('.lang-toggle a[lang="en"]').click();
      await page.waitForLoadState("networkidle");
      assert.equal(await chart.getAttribute("aria-valuenow"), "2019", "Language switch must capture the current year even without sharing first");
      const method = page.locator(`#${cardId} .card-method`);
      await method.locator("summary").click();
      assert.equal(await method.locator("p").isVisible(), true, "Method remains available after moving it to a disclosure");
      await method.locator("summary").click();
      for (const nextWidth of [width === 390 ? 1280 : 390, width]) {
        await page.setViewportSize({ width: nextWidth, height: 900 });
        const geometry = await chart.evaluate(async node => {
          for (let frame = 0; frame < 8; frame++)
            await new Promise<void>(resolve => {
              requestAnimationFrame(() => {
                resolve();
              });
            });
          const before = node.getBoundingClientRect();
          for (let frame = 0; frame < 8; frame++)
            await new Promise<void>(resolve => {
              requestAnimationFrame(() => {
                resolve();
              });
            });
          const after = node.getBoundingClientRect();
          const svg = node.querySelector("svg")?.getBoundingClientRect();
          return {
            before: before.height,
            height: after.height,
            width: after.width,
            svgWidth: svg?.width,
            svgHeight: svg?.height,
            overflow: document.documentElement.scrollWidth > innerWidth
          };
        });
        assert.ok(geometry.width > 0 && geometry.height >= (nextWidth < 576 ? 240 : nextWidth < 992 ? 300 : 360));
        assert.ok(Math.abs(geometry.height - geometry.before) < 1, "Chart height stabilizes instead of growing on resize");
        assert.ok(geometry.svgWidth !== undefined && Math.abs(geometry.svgWidth - geometry.width) < 1);
        assert.ok(geometry.svgHeight !== undefined && Math.abs(geometry.svgHeight - geometry.height) < 1);
        assert.equal(geometry.overflow, false, "Resize does not overflow the page");
      }
      if (scenario.measure !== null) {
        const selected = measures.locator('[aria-pressed="true"]');
        const previous = await selected.getAttribute("data-mode");
        await selected.press("ArrowRight");
        assert.notEqual(await measures.locator('[aria-pressed="true"]').getAttribute("data-mode"), previous);
        assert.equal(await measures.locator('[aria-pressed="true"]').evaluate(node => node === document.activeElement), true);
        assert.equal(await chart.getAttribute("aria-valuenow"), "2019");
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "Measure tabs do not overflow the page");
      }
      console.log(`PASS ${scenario.path}/${scenario.scene}: historical year, measure, share, reload, language, keyboard`);
      assert.deepEqual(errors, [], "No runtime or ResizeObserver errors");
      await page.close();
    }
    const invalid = await browser.newPage();
    await invalid.goto(origin + "/debito-pubblico?scene=stock&anno=invalid&modo=invalid&voce=unknown", { waitUntil: "networkidle" });
    const chart = invalid.locator('#debt-playground-stage [role="slider"]');
    assert.equal(await chart.getAttribute("aria-valuenow"), await chart.getAttribute("aria-valuemax"), "Invalid year falls back to latest published year");
    assert.equal(
      await invalid.locator('#debt-playground [data-playground-measure] [aria-pressed="true"]').getAttribute("data-mode"),
      "gdpShare",
      "Invalid measure uses the declared default"
    );
    await invalid.close();
  } finally {
    await browser.close();
  }
}

await main();
