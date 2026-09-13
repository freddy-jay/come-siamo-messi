import assert from "node:assert/strict";
import { chromium } from "playwright";
import { isStateAccountSnapshot } from "../src/site/types.ts";

const browser = await chromium.launch({ headless: true });
const origin = process.env["DESIGN_ORIGIN"] ?? "http://127.0.0.1:4184";
try {
  for (const width of [1280, 390, 820]) {
    for (const colorScheme of ["light", "dark"] as const) {
      for (const language of ["it", "en"] as const) {
        const page = await browser.newPage({
          viewport: { width, height: width === 390 ? 844 : width === 820 ? 1180 : 900 },
          reducedMotion: "reduce",
          colorScheme
        });
        const errors: string[] = [];
        page.on("pageerror", error => errors.push(error.message));
        const initialPath = language === "en" ? "/en/" : "/";
        await page.goto(origin + initialPath + "?anno=2020&dato=finalRevenue", { waitUntil: "networkidle" });
        assert.equal(await page.locator("html").getAttribute("lang"), language);
        assert.equal(await page.locator("[data-account-ledger]").isVisible(), true);
        assert.equal(await page.locator(".account-ledger-group").nth(1).locator("[data-ledger-row]:visible").count(), 6);
        assert.equal(await page.locator("#account-year").inputValue(), "2020");
        assert.equal(await page.locator("#history-measure").inputValue(), "finalRevenue");
        assert.match(await page.locator("[data-account-answer]").innerText(), /2020/);
        assert.equal(await page.locator("#account-sankey").getAttribute("_echarts_instance_"), null, "Closed flow has no chart instance");
        const nominal = await page.locator("[data-account-answer] strong").innerText();
        await page.locator('[data-value-mode="real"]').click();
        assert.notEqual(await page.locator("[data-account-answer] strong").innerText(), nominal);
        assert.ok((await page.locator("[data-account-price-note]").innerText()).includes(nominal));
        assert.match(await page.locator("[data-account-price-note]").innerText(), /ISTAT NIC.*2025/);
        await page.locator('[data-value-mode="nominal"]').click();
        assert.equal(await page.locator("[data-account-answer] strong").innerText(), nominal);
        await page.locator(".account-ledger-more > summary").click();
        assert.equal(await page.locator(".account-ledger-group").nth(1).locator("[data-ledger-row]:visible").count(), 7);
        const expense = page.locator(".account-ledger-group").nth(1).locator("[data-ledger-row]").first();
        await expense.click();
        assert.equal(await page.locator("#sankey-detail").isVisible(), true);
        assert.equal(await page.locator("#detail-close").evaluate(node => node === document.activeElement), true);
        const closeBox = await page.locator("#detail-close").boundingBox();
        assert.ok(closeBox && closeBox.width >= 44 && closeBox.height >= 44);
        assert.ok(new URL(page.url()).searchParams.get("child"));
        await page.reload({ waitUntil: "networkidle" });
        assert.equal(await page.locator("#account-year").inputValue(), "2020");
        assert.equal(await page.locator("#sankey-detail").isVisible(), true);
        await page.locator("#detail-close").click();
        await page.locator("#detail-close").click();
        assert.equal(await page.locator("#sankey-detail").isVisible(), false);
        assert.equal(await page.locator("[data-account-id]:focus").count(), 1);
        await page.locator("[data-flow-toggle]").click();
        assert.equal(await page.locator("#account-flow-visual").isVisible(), true);
        assert.ok(await page.locator("#account-sankey").getAttribute("_echarts_instance_"));
        await page.locator("[data-flow-toggle]").click();
        assert.equal(await page.locator("[data-account-ledger]").isVisible(), true);
        await page.locator('#account-years [data-year="2025"]').first().click();
        assert.equal(await page.locator("#account-year").inputValue(), "2025");
        assert.equal(new URL(page.url()).searchParams.get("conto_anno"), "2025");
        for (const selector of ["[data-flow-toggle]", '#account-years [data-year="2025"]', ".account-ledger-more > summary"]) {
          const target = page.locator(selector).first();
          await target.click({ trial: true });
          const box = await target.boundingBox();
          assert.ok(box && box.width >= 44 && box.height >= 44, `${selector} tap target is too small`);
        }
        const oppositeLanguage = language === "it" ? "en" : "it";
        await page.locator(`.lang-toggle a[lang="${oppositeLanguage}"]`).click();
        await page.waitForLoadState("networkidle");
        assert.equal(await page.locator("html").getAttribute("lang"), oppositeLanguage);
        assert.equal(await page.locator("#account-year").inputValue(), "2025");
        assert.equal(await page.locator("#history-measure").inputValue(), "finalRevenue");
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
        assert.deepEqual(errors, []);
        console.log(`PASS home ${width} ${colorScheme} ${language}: ledger, lazy flow, year, detail, reload, language`);
        await page.close();
      }
    }
  }
  const missing = await browser.newPage();
  await missing.route("**/data/state-account.json", route => route.fulfill({ status: 503, body: "Unavailable" }));
  await missing.goto(origin, { waitUntil: "networkidle" });
  assert.match(await missing.locator("[data-account-answer]").innerText(), /non è disponibile/);
  assert.equal((await missing.locator("[data-question-carousel] a").count()) > 0, true);
  await missing.close();
  const partial = await browser.newPage();
  await partial.route("**/data/state-account.json", async route => {
    const response = await route.fetch();
    const payload: unknown = await response.json();
    assert.ok(isStateAccountSnapshot(payload));
    await route.fulfill({
      json: { ...payload, series: payload.series.map(row => ({ ...row, details: { ...row.details, currentSpending: [], capitalSpending: [] } })) }
    });
  });
  await partial.goto(origin + "/?conto_anno=invalid&dato=invalid&detail=currentSpending&child=invalid", { waitUntil: "networkidle" });
  assert.equal(await partial.locator("#account-year").inputValue(), "2025");
  assert.equal(await partial.locator("#history-measure").inputValue(), "finalSpending");
  assert.match(await partial.locator(".account-ledger-group").nth(1).innerText(), /dettaglio.*non è disponibile/);
  assert.match(await partial.locator("#detail-copy h3").innerText(), /Spesa corrente/);
  await partial.close();
  console.log("PASS home missing account, missing breakdown and invalid parameters");
} finally {
  await browser.close();
}
