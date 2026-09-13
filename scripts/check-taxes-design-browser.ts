import assert from "node:assert/strict";
import { chromium } from "playwright";
import { isStateAccountSnapshot } from "../src/site/types.ts";

const browser = await chromium.launch({ headless: true });
const origin = process.env["DESIGN_ORIGIN"] ?? "http://127.0.0.1:4184";
try {
  for (const width of [390, 820, 1280])
    for (const theme of ["light", "dark"] as const)
      for (const language of ["it", "en"]) {
        const page = await browser.newPage({ viewport: { width, height: width === 390 ? 844 : width === 820 ? 1180 : 900 }, colorScheme: theme });
        const errors: string[] = [];
        page.on("pageerror", error => errors.push(error.message));
        await page.goto(`${origin}/${language === "en" ? "en/" : ""}le-mie-tasse`, { waitUntil: "networkidle" });
        assert.equal(await page.locator("#tax-income").inputValue(), "30000");
        assert.equal(await page.locator("#tax-amount").inputValue(), "7100");
        assert.equal(await page.locator("[data-mission]:visible").count(), 5);
        const answer = await page.locator("#tax-summary").boundingBox();
        const form = await page.locator("#tax-form").boundingBox();
        assert.ok(answer && form && answer.y + answer.height <= form.y && answer.y + answer.height < (width === 390 ? 844 : width === 820 ? 1180 : 900));
        const firstAmount = await page.locator("[data-mission] > b").first().innerText();
        assert.ok((await page.locator("#tax-summary").innerText()).includes(firstAmount), "Answer uses the receipt's actual largest item");
        for (const selector of ["#tax-income", "#tax-amount", "#tax-average", ".tax-receipt-more > summary"]) {
          const target = page.locator(selector);
          const box = await target.boundingBox();
          assert.ok(box && box.width >= 44 && box.height >= 44, selector);
          await target.click({ trial: true });
        }
        await page.locator(".tax-receipt-more > summary").click();
        assert.equal(await page.locator("[data-mission]:visible").count(), 13);
        const others = page.locator('[data-mission="others"]');
        await others.click();
        assert.equal(await others.getAttribute("aria-expanded"), "true");
        assert.equal(await others.evaluate(node => node === document.activeElement), true);
        await page.locator("#tax-amount").fill("1000");
        assert.equal(await page.locator("#tax-amount").inputValue(), "1000");
        assert.equal(await page.locator(".tax-receipt-more").getAttribute("open"), "");
        assert.equal(await others.getAttribute("aria-expanded"), "true");
        const manualNote = await page.locator("#tax-note").innerText();
        assert.match(manualNote, language === "it" ? /scritto da te/ : /you entered/);
        await page.locator("#tax-average").click();
        assert.equal(await page.locator("#tax-income").inputValue(), "25820");
        assert.equal(await page.locator("#tax-amount").inputValue(), "5939");
        await page.locator("#tax-income").fill("0");
        assert.equal(await page.locator("[data-mission]").count(), 0);
        await page.locator("#tax-income").fill("30000");
        assert.equal(await page.locator("[data-mission]:visible").count(), 5);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
        assert.deepEqual(errors, []);
        console.log(`PASS taxes ${language}/${theme}/${width}`);
        await page.close();
      }
  const page = await browser.newPage();
  await page.route("**/data/state-account.json", async route => {
    const response = await route.fetch();
    const payload: unknown = await response.json();
    assert.ok(isStateAccountSnapshot(payload));
    await route.fulfill({
      json: { ...payload, series: payload.series.map(row => ({ ...row, deepDetails: { ...row.deepDetails, currentSpending: {}, capitalSpending: {} } })) }
    });
  });
  await page.goto(`${origin}/le-mie-tasse`, { waitUntil: "networkidle" });
  assert.match(await page.locator("#tax-summary").innerText(), /Non possiamo compilare/);
  assert.match(await page.locator("#tax-receipt").innerText(), /Non possiamo compilare/);
  assert.equal(await page.locator("[data-mission]").count(), 0);
  await page.close();
  console.log("PASS taxes missing breakdown");
} finally {
  await browser.close();
}
