import assert from "node:assert/strict";
import { chromium } from "playwright";

const browser = await chromium.launch({ headless: true });
const origin = process.env["DESIGN_ORIGIN"] ?? "http://127.0.0.1:4184";
const width = Number(process.env["DESIGN_WIDTH"] ?? 390);
try {
  for (const route of ["lavoro", "crescita", "pressione-fiscale"]) {
    const page = await browser.newPage({ viewport: { width, height: width === 820 ? 1180 : width === 390 ? 844 : 900 } });
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(origin + "/en/" + route, { waitUntil: "networkidle" });
    const clippedFigures = await page.locator("[data-values] b").evaluateAll(nodes =>
      nodes.flatMap(node => {
        const cell = node.parentElement?.getBoundingClientRect();
        const summary = node.closest("[data-values]")?.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(node);
        const text = range.getBoundingClientRect();
        return !cell || !summary || text.left < Math.max(cell.left, summary.left) - 1 || text.right > Math.min(cell.right, summary.right) + 1
          ? [node.textContent]
          : [];
      })
    );
    assert.deepEqual(clippedFigures, [], "English figures and units fit their summary cells");
    await page.goto(origin + "/" + route, { waitUntil: "networkidle" });
    const select = page.locator("[data-government]");
    const government = await select.locator("option").nth(1).getAttribute("value");
    assert.ok(government);
    await select.selectOption(government);
    if (route === "lavoro") await page.locator('[data-view="delta"]').click();
    else await page.locator('[data-toggle-geo="DE"]').click();
    const chartId = await page.locator("[data-chart]").getAttribute("_echarts_instance_");
    await page
      .locator("[data-theme-toggle]")
      .first()
      .evaluate(node => {
        if (node instanceof HTMLElement) node.click();
      });
    assert.equal(await select.inputValue(), government, "Theme preserves the government");
    assert.equal(await page.locator("[data-chart]").getAttribute("_echarts_instance_"), chartId, "Theme reuses the chart");
    await page.reload({ waitUntil: "networkidle" });
    assert.equal(await select.inputValue(), government, "Reload restores the government");
    if (route === "lavoro") assert.equal(await page.locator('[data-view="delta"]').getAttribute("aria-pressed"), "true");
    else assert.equal(await page.locator('[data-toggle-geo="DE"]').getAttribute("aria-pressed"), "false");
    await page.locator('.lang-toggle a[lang="en"]').click();
    await page.waitForLoadState("networkidle");
    assert.equal(await select.inputValue(), government, "Language preserves the government");
    const box = await select.boundingBox();
    assert.ok(box && box.width >= 44 && box.height >= 44);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await page.locator(".come-va-government-list > summary").click();
    assert.ok((await page.locator(".come-va-government-list li").count()) > 1, "Government names exist outside the chart");
    await page.goto(origin + "/" + route + "?governo=invalid&vista=invalid&paesi=IT,IT,DE,invalid&spenti=FR", { waitUntil: "networkidle" });
    assert.notEqual(await select.inputValue(), "invalid");
    if (route !== "lavoro") {
      assert.equal(await page.locator("[data-toggle-geo]").count(), 2);
      assert.equal(new URL(page.url()).searchParams.has("spenti"), false);
      await page.goto(origin + "/" + route + "?paesi=", { waitUntil: "networkidle" });
      await page.reload({ waitUntil: "networkidle" });
      assert.equal(await page.locator("[data-toggle-geo]").count(), 0, "An empty selection remains empty");
    }
    assert.deepEqual(errors, []);
    console.log(`PASS ${route} ${width}px`);
    await page.close();
  }
} finally {
  await browser.close();
}
