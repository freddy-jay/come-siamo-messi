import assert from "node:assert/strict";
import { chromium } from "playwright";

const width = Number(process.env["DESIGN_WIDTH"] ?? 390);
const colorScheme = process.env["DESIGN_THEME"] === "dark" ? "dark" : "light";
const origin = process.env["DESIGN_ORIGIN"] ?? "http://127.0.0.1:4184";
const browser = await chromium.launch({ headless: true });
try {
  const height = width === 390 ? 844 : width === 820 ? 1180 : 900;
  const page = await browser.newPage({ viewport: { width, height }, colorScheme });
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(origin + "/regioni", { waitUntil: "networkidle" });
  const answer = page.locator("#regions-panel [data-playground-answer]");
  const rect = await answer.boundingBox();
  assert.ok(rect && rect.y >= 0 && rect.y + rect.height <= height, "The answer is visible without interaction");
  assert.match(await answer.innerText(), /Lombardia, 2023/);
  assert.equal(await page.locator("#regions-state").count(), 0, "State detail is mounted only when opened");
  assert.equal(await page.locator("#regions-panel svg").count(), 0, "Ranking uses native rows");
  await page.locator('#regions-panel [data-control="region"]').selectOption("12");
  assert.match(await page.locator("#regions-history [data-title]").innerText(), /Lazio/, "Region choice also updates its history");
  await page.locator('#regions-panel [data-region-open="03"]').click();
  assert.match(await page.locator("#regions-history [data-title]").innerText(), /Lombardia/);
  await page.waitForFunction(() => document.activeElement?.id === "regions-history-title");
  assert.equal(await page.locator("#regions-history-title").evaluate(node => node === document.activeElement), true);
  await page.locator('#regions-history [data-control="region"]').selectOption("12");
  assert.match(await answer.innerText(), /Lazio/, "The two CPT cards share the territory");
  await page.locator("#regions-panel [data-expand]").click();
  assert.equal(await page.locator("#regions-panel [data-region-open]").count(), 21);
  for (const control of await page.locator("#regions-panel button, #regions-panel select").all()) {
    if (!(await control.isVisible())) continue;
    const box = await control.boundingBox();
    assert.ok(box && box.height >= 44, "Actual controls meet the minimum touch size");
  }
  await page.goto(origin + "/regioni#regions-history", { waitUntil: "networkidle" });
  await page.evaluate(() => document.dispatchEvent(new Event("capturepagestate")));
  assert.equal(new URL(page.url()).searchParams.get("scene"), "tempo", "Bare history anchor preserves the active view");
  await page.evaluate(() => {
    location.hash = "regions-state";
  });
  await page.locator("#regions-state").waitFor({ state: "visible" });
  await page.evaluate(() => document.dispatchEvent(new Event("capturepagestate")));
  assert.equal(new URL(page.url()).searchParams.get("scene"), "stato");
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, "No horizontal page overflow in state detail");
  assert.deepEqual(errors, []);
  console.log(`Regions interaction checks passed at ${width}px, ${colorScheme}`);
} finally {
  await browser.close();
}
