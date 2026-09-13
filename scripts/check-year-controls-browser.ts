import assert from "node:assert/strict";
import { chromium } from "playwright";

const origin = process.env["DESIGN_ORIGIN"] ?? "http://127.0.0.1:4184";
const width = Number(process.env["DESIGN_WIDTH"] ?? 390);
const colorScheme = process.env["DESIGN_THEME"] === "dark" ? "dark" : "light";
const browser = await chromium.launch({ headless: true });
try {
  for (const config of [
    { path: "debito-pubblico", prefix: "debt", scene: "stock" },
    { path: "pensioni", prefix: "pensions", scene: "spend" },
    { path: "ricchezza", prefix: "wealth", scene: "quanto" }
  ]) {
    const page = await browser.newPage({ viewport: { width, height: width === 390 ? 844 : width === 820 ? 1180 : 900 }, colorScheme, hasTouch: width < 768 });
    const errors: string[] = [];
    page.on("pageerror", error => {
      errors.push(error.message);
    });
    await page.goto(`${origin}/${config.path}`, { waitUntil: "networkidle" });
    const stage = page.locator(`#${config.prefix}-playground-stage`);
    const all = stage.locator("[data-all-years]");
    assert.equal(await all.count(), 1, "All years must be reachable without precise chart gestures");
    const plotBox = await stage.locator('[role="slider"]').boundingBox();
    const yearsBox = await all.boundingBox();
    assert.ok(plotBox && yearsBox && yearsBox.y >= plotBox.y + plotBox.height, "Read the chart before choosing another year");
    if (width < 768) await all.tap();
    else await all.click();
    const dialog = stage.locator(width < 768 ? "dialog" : "[popover]");
    assert.equal(await dialog.isVisible(), true);
    assert.equal(await dialog.evaluate(node => node.matches(":modal")), width < 768);
    if (width >= 768) assert.equal(await dialog.evaluate(node => node.matches(":popover-open")), true, "Desktop picker escapes card clipping in the top layer");
    await dialog.press("Escape");
    assert.equal(await all.evaluate(node => node === document.activeElement), true, "Escape restores focus");
    await all.click();
    if (width < 768) await dialog.locator('[data-year="2020"]').tap();
    else await dialog.locator('[data-year="2020"]').click();
    assert.equal(await stage.locator('[role="slider"]').getAttribute("aria-valuenow"), "2020");
    assert.equal(await dialog.isVisible(), false);
    await stage.locator("[data-compare-start]").click();
    await stage.locator("[data-compare-from]").selectOption("2010");
    await stage.locator("[data-compare-to]").selectOption("2020");
    assert.match(await stage.locator(".timeline-compare").innerText(), /2010.*2020/);
    for (const target of await stage.locator(".timeline-controls button:visible, .timeline-controls select:visible, [data-compare-clear]").all()) {
      const rect = await target.boundingBox();
      assert.ok(
        rect && rect.width >= 44 && rect.height >= 44,
        `Comparison controls have full touch targets: ${await target.evaluate(node => node.outerHTML)} ${JSON.stringify(rect)}`
      );
    }
    const key = `${config.prefix}-playground-stage.${config.scene}`;
    assert.equal(new URL(page.url()).searchParams.get(`da.${key}`), "2010");
    assert.equal(new URL(page.url()).searchParams.get(`a.${key}`), "2020");
    await page.reload({ waitUntil: "networkidle" });
    assert.equal(await stage.locator("[data-compare-from]").inputValue(), "2010");
    assert.equal(await stage.locator("[data-compare-to]").inputValue(), "2020");
    await page.locator('.lang-toggle a[lang="en"]').click();
    await page.waitForLoadState("networkidle");
    assert.equal(await stage.locator("[data-compare-from]").inputValue(), "2010");
    assert.match(await stage.locator(".timeline-compare").innerText(), /2010.*2020/);
    await stage.locator("[data-compare-exit]").click();
    assert.equal(await stage.locator(".timeline-compare").isVisible(), false);
    assert.equal(new URL(page.url()).searchParams.has(`da.${key}`), false);
    assert.equal(await stage.locator("[data-compare-start]").evaluate(node => node === document.activeElement), true);
    for (const target of await stage.locator(".recent-years button").all()) {
      const rect = await target.boundingBox();
      assert.ok(rect && rect.width >= 44 && rect.height >= 44 && rect.x >= 0 && rect.x + rect.width <= width);
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.deepEqual(errors, []);
    console.log(`PASS ${config.path} ${width}/${colorScheme}: years, focus, comparison, reload, language, clear`);
    await page.close();
  }
  for (const config of [
    { path: "pensioni", prefix: "pensions", scene: "funding" },
    { path: "debito-pubblico", prefix: "debt", scene: "instruments" },
    { path: "debito-pubblico", prefix: "debt", scene: "holders" },
    { path: "debito-pubblico", prefix: "debt", scene: "maturity" },
    { path: "ricchezza", prefix: "wealth", scene: "composizione" },
    { path: "ricchezza", prefix: "wealth", scene: "distribuzione" }
  ]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme });
    await page.goto(`${origin}/${config.path}?scene=${config.scene}`, { waitUntil: "networkidle" });
    const card = page.locator(
      config.prefix === "pensions" ? "#pensions-funding" : config.prefix === "debt" ? `#debt-${config.scene}` : `#${config.prefix}-playground`
    );
    const all = card.locator(".playground-years [data-all-years]");
    await all.click();
    await card.locator('[data-year-picker]:visible [data-year="2020"]').click();
    assert.equal(new URL(page.url()).searchParams.get("anno"), "2020");
    assert.equal(await all.evaluate(node => node === document.activeElement), true);
    assert.match(await card.locator("[data-playground-answer]").innerText(), /2020/);
    await all.click();
    await page.setViewportSize({ width: width === 390 ? 1280 : 390, height: 900 });
    await card.locator("[data-year-picker]:visible").waitFor({ state: "hidden" });
    assert.equal(await all.evaluate(node => node === document.activeElement), true);
    await page.reload({ waitUntil: "networkidle" });
    assert.match(await card.locator("[data-playground-answer]").innerText(), /2020/);
    console.log(`PASS ${config.path}/${config.scene}: all years, selection, focus, resize, reload`);
    await page.close();
  }
} finally {
  await browser.close();
}
