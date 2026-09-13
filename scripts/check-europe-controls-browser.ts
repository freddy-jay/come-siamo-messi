import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { isEuropeSnapshot, isInflationSnapshot } from "../src/site/types.ts";
import { observation } from "../src/site/europe-model.ts";

const width = Number(process.env["DESIGN_WIDTH"] ?? 390);
const colorScheme = process.env["DESIGN_THEME"] === "dark" ? "dark" : "light";
const language = process.env["DESIGN_LANG"] === "en" ? "en" : "it";
const origin = process.env["DESIGN_ORIGIN"] ?? "http://127.0.0.1:4184";
const snapshot: unknown = JSON.parse(await readFile("public/data/europe.json", "utf8"));
const inflation: unknown = JSON.parse(await readFile("public/data/inflation.json", "utf8"));
assert.ok(isEuropeSnapshot(snapshot));
assert.ok(isInflationSnapshot(inflation));
const nominal = observation(snapshot, "debt", "perCapita", "IT", 2020).value;
const base = inflation.index[inflation.latestYear],
  at = inflation.index[2020];
assert.ok(nominal !== null && base !== undefined && at !== undefined);
const expected = new Intl.NumberFormat(language, { maximumFractionDigits: 0 }).format((nominal * base) / at);
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width, height: width === 390 ? 844 : width === 820 ? 1180 : 900 }, colorScheme, hasTouch: width === 390 });
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(origin + (language === "en" ? "/en" : "") + "/europa?modo=perCapita&anno=2020&annostorico=2020", { waitUntil: "networkidle" });
  const history = page.locator("#europe-history");
  assert.equal(await history.locator('[role="switch"]').count(), 1);
  await history.locator('[role="switch"]').click();
  assert.ok((await page.locator(".europe-result-main strong").innerText()).startsWith(expected));
  assert.match(await history.locator("[data-history-values]").innerText(), /ISTAT NIC/);
  assert.match(await history.locator("[data-history-values]").innerText(), /2025/);
  await history.locator("[data-compare-start]").click();
  await history.locator("[data-compare-from]").selectOption("2010");
  await history.locator("[data-compare-to]").selectOption("2020");
  await page.reload({ waitUntil: "networkidle" });
  assert.equal(await history.locator("[data-compare-from]").inputValue(), "2010");
  assert.equal(await history.locator("[data-compare-to]").inputValue(), "2020");
  await history.locator("[data-compare-from]").selectOption("2000");
  assert.match(await history.locator("[data-history-comparison]").innerText(), /basi diverse|different price bases/);
  await history.locator("[data-compare-exit]").click();
  const chart = history.locator('[role="slider"]');
  await chart.focus();
  await page.keyboard.press("Home");
  assert.equal(await chart.getAttribute("aria-valuenow"), "2000");
  await page.keyboard.press("ArrowRight");
  assert.equal(await chart.getAttribute("aria-valuenow"), "2001");
  assert.match(await history.locator("[data-history-values]").innerText(), /resta nominale|remains nominal/);
  await page.locator(`.lang-toggle a[lang="${language === "it" ? "en" : "it"}"]`).click();
  await page.waitForLoadState("networkidle");
  assert.equal(await chart.getAttribute("aria-valuenow"), "2001");
  assert.equal(await history.locator('[role="switch"]').getAttribute("aria-checked"), "true");
  await page
    .locator("[data-theme-toggle]")
    .first()
    .evaluate(node => {
      if (node instanceof HTMLElement) node.click();
    });
  assert.equal(await chart.getAttribute("aria-valuenow"), "2001");
  await chart.scrollIntoViewIfNeeded();
  const box = await chart.boundingBox();
  assert.ok(box);
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.5, { steps: 4 });
  await page.mouse.up();
  assert.equal(await history.locator("[data-history-comparison]").isVisible(), true);
  for (const control of await history.locator(".timeline-controls button:visible, .timeline-controls select:visible, [role=switch]").all()) {
    const bounds = await control.boundingBox();
    assert.ok(bounds && bounds.width >= 44 && bounds.height >= 44);
  }
  if (width === 390) {
    await chart.scrollIntoViewIfNeeded();
    const bounds = await chart.boundingBox();
    assert.ok(bounds);
    await page.touchscreen.tap(bounds.x + bounds.width * 0.6, bounds.y + bounds.height * 0.5);
    assert.equal(await history.locator("[data-history-comparison]").isVisible(), false);
    assert.notEqual(await chart.getAttribute("aria-valuenow"), "2001");
  }
  await page.locator('[data-mode="gdp"]').click();
  const share = await page.locator(".europe-result-main strong").innerText();
  await page.locator('[data-mode="perCapita"]').click();
  await history.locator('[role="switch"]').click();
  await page.locator('[data-mode="gdp"]').click();
  assert.equal(await page.locator(".europe-result-main strong").innerText(), share, "Inflation does not alter percentages");
  await page.goto(origin + "/europa?annostorico=1900&da=2020&a=2010&euro=invalid", { waitUntil: "networkidle" });
  assert.equal(await chart.getAttribute("aria-valuenow"), "2025");
  assert.equal(await history.locator("[data-history-comparison]").isVisible(), false);
  await page.route("**/data/inflation.json", route => route.fulfill({ json: { ...inflation, index: {} } }));
  await page.goto(origin + "/europa?modo=perCapita&anno=2020&euro=oggi", { waitUntil: "networkidle" });
  assert.match(await page.locator(".europe-result-main").innerText(), /resta nominale/);
  assert.ok(
    (await page.locator(".europe-result-main strong").innerText()).startsWith(new Intl.NumberFormat("it", { maximumFractionDigits: 0 }).format(nominal))
  );
  await page.unroute("**/data/inflation.json");
  await page.route("**/data/inflation.json", route => route.fulfill({ status: 503, body: "Unavailable" }));
  await page.reload({ waitUntil: "networkidle" });
  assert.match(await page.locator(".europe-result-main").innerText(), /non è disponibile/);
  assert.equal(await history.locator("svg").count(), 1, "Missing inflation data leaves the nominal chart available");
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  assert.deepEqual(errors, []);
  console.log(`Europe controls passed: ${width}px, ${colorScheme}, ${language}`);
} finally {
  await browser.close();
}
