import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { isTerritorialAccountsSnapshot, isInflationSnapshot } from "../src/site/types.ts";

const width = Number(process.env["DESIGN_WIDTH"] ?? 390);
const colorScheme = process.env["DESIGN_THEME"] === "dark" ? "dark" : "light";
const origin = process.env["DESIGN_ORIGIN"] ?? "http://127.0.0.1:4184";
const language = process.env["DESIGN_LANG"] === "en" ? "en" : "it";
const accounts: unknown = JSON.parse(await readFile("public/data/territorial-accounts.json", "utf8"));
const inflation: unknown = JSON.parse(await readFile("public/data/inflation.json", "utf8"));
assert.ok(isTerritorialAccountsSnapshot(accounts));
assert.ok(isInflationSnapshot(inflation));
const lazio = accounts.regions.find(region => region.code === "12");
assert.ok(lazio);
const index = accounts.years.indexOf(2010);
const revenue = lazio.revenue.total[index];
const spending = lazio.spending.total[index];
const base = inflation.index[2025];
const at = inflation.index[2010];
assert.ok(revenue !== undefined && spending !== undefined && base !== undefined && at !== undefined);
const expectedReal = new Intl.NumberFormat(language, { minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: "exceptZero" }).format(
  (((revenue - spending) / 1000) * base) / at
);
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width, height: width === 390 ? 844 : width === 820 ? 1180 : 900 }, colorScheme, hasTouch: width === 390 });
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(origin + (language === "en" ? "/en" : "") + "/regioni?scene=tempo&anno=2010&regione=12", { waitUntil: "networkidle" });
  const history = page.locator("#regions-history");
  const primaryValue = page.locator("#regions-panel [data-playground-answer] b");
  const nominal = await primaryValue.innerText();
  assert.equal(await history.locator('[role="switch"]').count(), 1, "Inflation is directly available in the history card");
  await history.locator('[role="switch"]').click();
  assert.notEqual(await primaryValue.innerText(), nominal);
  assert.ok((await primaryValue.innerText()).startsWith(expectedReal), "Revaluation matches the published CPT values and the NIC ratio");
  assert.match(await history.locator(".amount-disclosure").innerText(), /ISTAT NIC.*2025/);
  assert.equal(await page.locator('#regioni [role="switch"][aria-checked="false"]').count(), 0);
  await history.locator("[data-compare-start]").click();
  await history.locator("[data-compare-from]").selectOption("2010");
  await history.locator("[data-compare-to]").selectOption("2020");
  assert.match(await history.locator(".timeline-compare").innerText(), /2010.*2020/s);
  await page.reload({ waitUntil: "networkidle" });
  assert.equal(await history.locator("[data-compare-from]").inputValue(), "2010");
  assert.equal(await history.locator("[data-compare-to]").inputValue(), "2020");
  await history.locator("[data-compare-from]").selectOption("2000");
  assert.match(await history.locator(".timeline-compare").innerText(), /basi diverse|different price bases/);
  await history.locator("[data-compare-exit]").click();
  const chart = history.locator('[role="slider"]');
  await chart.focus();
  await page.keyboard.press("Home");
  assert.equal(await chart.getAttribute("aria-valuenow"), "2000");
  assert.match(await history.locator(".amount-disclosure").innerText(), /resta nominale|remains nominal/);
  await page.keyboard.press("ArrowRight");
  assert.equal(await chart.getAttribute("aria-valuenow"), "2001");
  await page.locator("#regions-state-detail > summary").click();
  const state = page.locator("#regions-state");
  await state.locator('[data-mode="gdpShare"]').click();
  const share = await state.locator("[data-playground-answer]").innerText();
  await history.locator('[role="switch"]').click();
  assert.equal(await state.locator("[data-playground-answer]").innerText(), share, "GDP shares are not revalued");
  await state.locator('[data-mode="total"]').click();
  await page
    .locator("[data-theme-toggle]")
    .first()
    .evaluate(node => {
      if (node instanceof HTMLElement) node.click();
    });
  assert.equal(await chart.getAttribute("aria-valuenow"), "2001", "Theme changes preserve the inactive CPT selection");
  assert.equal(await state.locator('[data-mode="total"]').getAttribute("aria-pressed"), "true");
  assert.equal(await page.locator("#regions-state-detail").getAttribute("open"), "");
  await history.locator('[data-mode="flussi"]').click();
  await history.locator("[data-compare-start]").click();
  await history.locator("[data-compare-to]").selectOption("2020");
  await history.locator("[data-compare-from]").selectOption("2010");
  assert.equal(await history.locator("[data-compare-from]").inputValue(), "2010");
  assert.match(await history.locator(".timeline-compare").innerText(), /Entrate|Revenue/);
  assert.match(await history.locator(".timeline-compare").innerText(), /Spese|Spending/);
  await page.locator(`.lang-toggle a[lang="${language === "it" ? "en" : "it"}"]`).click();
  await page.waitForLoadState("networkidle");
  assert.equal(await history.locator("[data-compare-from]").inputValue(), "2010", "Language change preserves comparison");
  assert.equal(await history.locator('[data-mode="flussi"]').getAttribute("aria-pressed"), "true");
  await chart.scrollIntoViewIfNeeded();
  const box = await chart.boundingBox();
  assert.ok(box);
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.5, { steps: 4 });
  await page.mouse.up();
  assert.notEqual(await history.locator("[data-compare-from]").inputValue(), "2010", "Dragging changes the comparison");
  const comparisonControls = history.locator(".timeline-controls button:visible, .timeline-controls select:visible");
  for (const control of await comparisonControls.all()) {
    const bounds = await control.boundingBox();
    assert.ok(bounds && bounds.width >= 44 && bounds.height >= 44);
  }
  if (width === 390) {
    await chart.scrollIntoViewIfNeeded();
    const touchBox = await chart.boundingBox();
    assert.ok(touchBox);
    await page.touchscreen.tap(touchBox.x + touchBox.width * 0.6, touchBox.y + touchBox.height * 0.5);
    assert.equal(await history.locator(".timeline-compare").isVisible(), false, "A touch selects a year and exits comparison");
    assert.notEqual(await chart.getAttribute("aria-valuenow"), "2001");
  }
  await page.goto(origin + "/regioni?scene=tempo&anno=1900&regione=invalid&da=2020&a=2010&euro=invalid", { waitUntil: "networkidle" });
  assert.equal(await chart.getAttribute("aria-valuenow"), "2023");
  assert.equal(await history.locator(".timeline-compare").isVisible(), false);
  assert.equal(await history.locator('[role="switch"]').getAttribute("aria-checked"), "false");
  await page.route("**/data/inflation.json", route => route.fulfill({ json: { ...inflation, index: {} } }));
  await page.goto(origin + "/regioni?scene=tempo&anno=2010&regione=12&euro=oggi", { waitUntil: "networkidle" });
  assert.match(await history.locator(".amount-disclosure").innerText(), /resta nominale/, "Missing index does not imply successful revaluation");
  assert.equal(
    await primaryValue.innerText(),
    new Intl.NumberFormat("it", { minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: "exceptZero" }).format((revenue - spending) / 1000) +
      "\u00a0mld\u00a0€"
  );
  await page.route("**/data/state-spending-regions.json", route => route.fulfill({ status: 503, body: "Unavailable" }));
  await page.goto(origin + "/regioni#regions-state", { waitUntil: "networkidle" });
  assert.match(await page.locator("#regions-state").innerText(), /non sono disponibili/);
  assert.equal(await page.locator("#regions-state-detail").getAttribute("open"), "");
  assert.equal(await page.locator("#regions-history svg").count(), 1, "CPT history still works when BDAP is unavailable");
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  assert.deepEqual(errors, []);
  console.log(`Regions controls passed at ${width}px, ${colorScheme}, ${language}`);
} finally {
  await browser.close();
}
