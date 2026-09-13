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
      { path: "/ricchezza", prefix: "wealth", scene: "quanto", measure: "measure", value: "mean" }
    ]) {
      const page = await browser.newPage({ viewport: { width, height: width === 390 ? 844 : width === 820 ? 1180 : 900 }, colorScheme });
      // Replace only the external OS share transport; selection and serialization stay real.
      await page.addInitScript(() => {
        Object.defineProperty(navigator, "share", { value: undefined, configurable: true });
        Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.resolve() }, configurable: true });
      });
      await page.goto(origin + scenario.path, { waitUntil: "networkidle" });
      const controls = page.locator(`#${scenario.prefix}-playground-controls`);
      const chart = page.locator(`#${scenario.prefix}-playground-stage [role="slider"]`);
      await chart.waitFor();
      if (scenario.measure !== null) {
        await controls.locator(`[data-control="${scenario.measure}"]`).selectOption(scenario.value);
      }
      await chart.focus();
      await chart.press("End");
      for (let step = 0; step < 50 && (await chart.getAttribute("aria-valuenow")) !== "2020"; step++) await chart.press("ArrowLeft");
      assert.equal(await chart.getAttribute("aria-valuenow"), "2020");
      if (scenario.measure !== null) {
        const alternate = scenario.measure === "unit" ? "gdpShare" : "median";
        await controls.locator(`[data-control="${scenario.measure}"]`).selectOption(alternate);
        assert.equal(await chart.getAttribute("aria-valuenow"), "2020", "Changing measure must preserve an available year");
        await controls.locator(`[data-control="${scenario.measure}"]`).selectOption(scenario.value);
      }
      const answer = page.locator(`#${scenario.prefix}-playground [data-playground-answer]`);
      const expected = await answer.innerText();
      await page.locator(`#${scenario.prefix}-playground .playground-share`).click();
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
      console.log(`PASS ${scenario.path}: historical year, measure, share, reload, language`);
      await page.close();
    }
    const invalid = await browser.newPage();
    await invalid.goto(origin + "/debito-pubblico?scene=stock&anno=invalid&modo=invalid&voce=unknown", { waitUntil: "networkidle" });
    const chart = invalid.locator('#debt-playground-stage [role="slider"]');
    assert.equal(await chart.getAttribute("aria-valuenow"), await chart.getAttribute("aria-valuemax"), "Invalid year falls back to latest published year");
    assert.equal(
      await invalid.locator('#debt-playground-controls [data-control="unit"]').inputValue(),
      "gdpShare",
      "Invalid measure uses the declared default"
    );
    await invalid.close();
  } finally {
    await browser.close();
  }
}

await main();
