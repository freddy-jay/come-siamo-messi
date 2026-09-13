import assert from "node:assert/strict";
import { chromium } from "playwright";

const width = Number(process.env["DESIGN_WIDTH"] ?? 390);
const colorScheme = process.env["DESIGN_THEME"] === "dark" ? "dark" : "light";
const origin = process.env["DESIGN_ORIGIN"] ?? "http://127.0.0.1:4184";
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width, height: width === 390 ? 844 : width === 820 ? 1180 : 900 }, colorScheme });
  const errors: string[] = [];
  page.on("pageerror", error => {
    errors.push(error.message);
  });
  await page.goto(origin + "/debito-pubblico", { waitUntil: "networkidle" });
  const primary = page.locator("#debt-playground [data-playground-answer]");
  const answer = await primary.innerText();
  const rect = await primary.boundingBox();
  assert.ok(rect && rect.y >= 0 && rect.y + rect.height <= (width === 390 ? 844 : width === 820 ? 1180 : 900));
  assert.equal(await page.locator("#debt-composition .analysis-playground:visible").count(), 1);
  assert.equal(await page.locator("#interest-chart").isVisible(), false);
  assert.equal(await page.locator("#interest-mini svg").count(), 1);
  assert.match(await page.locator("#interest-latest-value").innerText(), /amministrazione centrale/);
  await page.goto(origin + "/debito-pubblico?scene=instruments&anno=2020#debt-playground", { waitUntil: "networkidle" });
  const compositionBox = await page.locator("#debt-composition").boundingBox();
  assert.ok(compositionBox && compositionBox.y >= 0 && compositionBox.y < 160, "Old scene links open the composition and its tabs");
  assert.equal(await primary.innerText(), answer);
  const tabs = page.locator("#debt-deck");
  await tabs.locator('[data-mode="holders"]').click();
  assert.match(await page.locator("#debt-holders [data-playground-answer]").innerText(), /2020/);
  assert.equal(await primary.innerText(), answer);
  await tabs.locator('[data-mode="holders"]').press("ArrowRight");
  assert.equal(await page.locator("#debt-maturity").isVisible(), true, page.url());
  assert.match(await page.locator("#debt-maturity [data-playground-answer]").innerText(), /2020/);
  await page.locator('.lang-toggle a[lang="en"]').click();
  await page.waitForLoadState("networkidle");
  assert.equal(await page.locator("#debt-maturity").isVisible(), true, page.url());
  assert.match(await page.locator("#debt-maturity [data-playground-answer]").innerText(), /2020/);
  await page.goto(origin + "/debito-pubblico#interest-chart", { waitUntil: "networkidle" });
  assert.equal(await page.locator("#interest-chart").isVisible(), true);
  assert.equal(await page.locator("#interest-chart svg").count(), 1);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.deepEqual(errors, []);
  console.log(`PASS ${width}/${colorScheme}: stock first, grouped composition, year and language, interest summary and legacy links`);
} finally {
  await browser.close();
}
