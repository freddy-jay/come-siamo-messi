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
  await page.goto(origin + "/pensioni", { waitUntil: "networkidle" });
  const main = page.locator("#pensions-playground");
  const primary = main.locator("[data-playground-answer]");
  const answer = await primary.innerText();
  const rect = await primary.boundingBox();
  assert.ok(rect && rect.y >= 0 && rect.y + rect.height <= (width === 390 ? 844 : width === 820 ? 1180 : 900), "ESSPROS answer is in the first screen");
  assert.equal(await page.locator("#pensions-funding").isVisible(), true);
  assert.equal(await page.locator("#pensions-pensioners").isVisible(), true);
  assert.equal(await page.locator("#pension-chart").isVisible(), false);
  assert.match(await page.locator("#pensions-funding-lead").innerText(), /non solo alle pensioni/);
  assert.match(await page.locator("#pensions-pensioners-lead").innerText(), /due volte/);
  const changedOtherCards = await page.evaluate(() => {
    const changed: string[] = [];
    const watchers = ["pensions-funding", "pensions-pensioners"].map(id => {
      const observer = new MutationObserver(() => undefined);
      const card = document.getElementById(id);
      if (card) observer.observe(card, { subtree: true, childList: true, attributes: true, characterData: true });
      return { id, observer };
    });
    document.querySelector('#pensions-playground-stage [role="slider"]')?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
    for (const { id, observer } of watchers) {
      if (observer.takeRecords().length) changed.push(id);
      observer.disconnect();
    }
    return changed;
  });
  assert.deepEqual(changedOtherCards, [], "Changing one year must not rebuild unrelated cards");
  await page.goto(origin + "/pensioni?scene=funding&anno=2020#pensions-playground", { waitUntil: "networkidle" });
  const fundingBox = await page.locator("#pensions-funding").boundingBox();
  assert.ok(fundingBox && fundingBox.y >= 0 && fundingBox.y < 160, "Old shared anchors open the funding section");
  assert.equal(await primary.innerText(), answer, "A secondary scene link does not replace the primary answer");
  assert.match(await page.locator("#pensions-funding [data-playground-answer]").innerText(), /2020/);
  const beneficiaries = page.locator('#pensions-pensioners-stage [role="slider"]');
  await beneficiaries.press("End");
  await beneficiaries.press("ArrowLeft");
  const selected = await beneficiaries.getAttribute("aria-valuenow");
  await page.locator('.lang-toggle a[lang="en"]').click();
  await page.waitForLoadState("networkidle");
  assert.equal(new URL(page.url()).searchParams.get("scene"), "pensioners");
  assert.equal(await beneficiaries.getAttribute("aria-valuenow"), selected);
  await page.goto(
    origin + "/en/pensioni?scene=retirement&eta=67&anno=2028&da.pensions-playground-stage.retirement=2025&a.pensions-playground-stage.retirement=2030",
    { waitUntil: "networkidle" }
  );
  assert.equal(await page.locator("#pension-projections").getAttribute("open"), "");
  assert.equal(await page.locator('#pensions-retirement-controls [data-control="age"]').inputValue(), "67");
  assert.equal(await page.locator('#pensions-retirement-stage [role="slider"]').getAttribute("aria-valuenow"), "2028");
  assert.match(await page.locator("#pensions-retirement-stage .timeline-compare").innerText(), /2025.*2030/);
  await page.goto(origin + "/pensioni#pension-chart", { waitUntil: "networkidle" });
  assert.equal(await page.locator("#pension-chart").isVisible(), true);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.deepEqual(errors, []);
  console.log(`PASS ${width}/${colorScheme}: primary answer, independent sections, language, legacy scene/range/anchor`);
  await page.close();
} finally {
  await browser.close();
}
