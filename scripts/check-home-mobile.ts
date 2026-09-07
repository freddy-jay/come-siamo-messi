// Optional browser check; use the same Playwright runtime as check-europe-browser.mjs.
import assert from "node:assert/strict";
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "playwright");
const browser = await chromium.launch();
try {
  for (const language of ["", "/en"]) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(`${process.env.EUROPE_ORIGIN ?? "http://127.0.0.1:4174"}${language}/`);
    await page.locator("[data-account-ledger] button").first().waitFor({ timeout: 5000 });
    assert.equal(await page.locator("#account-sankey").isVisible(), false);
    assert.equal(await page.locator("#account-kpis").isVisible(), false);
    assert.equal(await page.locator("[data-ledger-row]").count(), 4);
    assert.equal(await page.locator('[data-ledger-row][data-account-id="financingGap"]').count(), 0);
    const before = await page.locator("[data-account-ledger]").innerText();
    await page.locator("#account-year").selectOption("2020");
    assert.notEqual(await page.locator("[data-account-ledger]").innerText(), before);
    const nominal = await page
      .locator("[data-ledger-bar]")
      .first()
      .evaluate(node => window.echarts.getInstanceByDom(node).getOption().series[0].data[0]);
    await page.locator('[data-value-mode="real"]').click();
    const adjusted = await page
      .locator("[data-ledger-bar]")
      .first()
      .evaluate(node => window.echarts.getInstanceByDom(node).getOption().series[0].data[0]);
    assert.notEqual(adjusted, nominal);
    assert.match(await page.locator(".account-ledger-change").first().innerText(), language ? /inflation/i : /inflazione/i);
    await page.locator('[data-value-mode="nominal"]').click();
    await page.locator('[data-ledger-row][data-account-id="taxRevenue"]').click();
    assert.ok(await page.locator("#sankey-detail").isVisible());
    await page.waitForFunction(() => document.querySelector("#sankey-detail").getBoundingClientRect().top < innerHeight);
    await page.locator("#detail-close").click();
    await page.locator("[data-flow-toggle]").click();
    assert.ok(await page.locator("#account-sankey svg").isVisible());
    assert.equal(await page.locator("[data-account-ledger]").isVisible(), false);
    await page.locator("[data-flow-toggle]").click();
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      assert.ok(await page.locator("[data-account-ledger]").isVisible());
      await page.waitForFunction(() => document.documentElement.scrollWidth <= innerWidth);
    }
    for (const width of [820, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      assert.equal(await page.locator("[data-account-ledger]").isVisible(), false);
      assert.ok(await page.locator("#account-sankey svg").isVisible());
      assert.ok(await page.locator("#account-kpis").isVisible());
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log("Mobile accounts passed: IT/EN ledger, year, drilldown, full-flow toggle, 320/390 and unchanged 820/1280 desktop.");
} finally {
  await browser.close();
}
