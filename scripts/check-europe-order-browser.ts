import assert from "node:assert/strict";
import { chromium } from "playwright";
import { readFile } from "node:fs/promises";
import { isEuropeSnapshot } from "../src/site/types.ts";

const width = Number(process.env["DESIGN_WIDTH"] ?? 390);
const colorScheme = process.env["DESIGN_THEME"] === "dark" ? "dark" : "light";
const origin = process.env["DESIGN_ORIGIN"] ?? "http://127.0.0.1:4184";
const browser = await chromium.launch({ headless: true });
try {
  const height = width === 390 ? 844 : width === 820 ? 1180 : 900;
  const page = await browser.newPage({ viewport: { width, height }, colorScheme });
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(origin + "/europa?voce=GF07&modo=perCapita&anno=2020", { waitUntil: "networkidle" });
  assert.match(await page.locator("[data-answer]").innerText(), /Sanità.*2020/s, "A link restores topic and year");
  assert.match(await page.locator("[data-answer]").innerText(), /Euro per abitante/);
  const answer = await page.locator(".europe-result-main strong").boundingBox();
  assert.ok(answer && answer.y + answer.height <= height, "The answer is in the first screen");
  assert.equal(await page.locator("[data-topic]").count(), 4);
  assert.equal(await page.locator('[data-control="metric"] option:not([value=""])').count(), 9, "All thirteen topics remain available");
  assert.equal(await page.locator("[data-bars] svg").count(), 0, "Ranking uses native rows with readable country names");
  await page.locator('[data-topic="debt"]').click();
  await page.locator('[data-units] [data-mode="gdp"]').click();
  assert.equal(await page.locator('[data-history-geo="FR"]').count(), 1);
  await page.locator(".europe-country-picker > summary").click();
  await page.locator('[data-history-geo="ES"]').check();
  await page.locator('[data-toggle-geo="DE"]').click();
  await page.locator("[data-expand]").click();
  assert.equal(await page.locator("[data-country-row]").count(), 27);
  await page
    .locator("[data-theme-toggle]")
    .first()
    .evaluate(node => {
      if (node instanceof HTMLElement) node.click();
    });
  assert.equal(await page.locator('[data-history-geo="ES"]').isChecked(), true, "Theme preserves selected countries");
  assert.equal(await page.locator('[data-toggle-geo="DE"]').getAttribute("aria-pressed"), "false");
  await page.locator('.lang-toggle a[lang="en"]').click();
  await page.waitForLoadState("networkidle");
  assert.equal(await page.locator('[data-history-geo="ES"]').isChecked(), true, "Language preserves selected countries");
  assert.equal(await page.locator('[data-toggle-geo="DE"]').getAttribute("aria-pressed"), "false");
  assert.equal(await page.locator("[data-country-row]").count(), 27);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await page.reload({ waitUntil: "networkidle" });
  assert.equal(await page.locator('[data-history-geo="ES"]').isChecked(), true, "Reload preserves selected countries");
  assert.equal(await page.locator('[data-toggle-geo="DE"]').getAttribute("aria-pressed"), "false");
  await page.locator("[data-history-disclosure] > summary").click();
  await page.waitForURL(url => url.searchParams.get("storia") === "0");
  await page.reload({ waitUntil: "networkidle" });
  assert.equal(await page.locator("[data-history] svg").count(), 0, "A closed history is not initialized");
  await page.evaluate(() => {
    location.hash = "europe-history";
  });
  await page.locator("[data-history] svg").waitFor();
  assert.equal(await page.locator("[data-history-disclosure]").getAttribute("open"), "");

  await page.goto(origin + "/europa?voce=invalid&modo=spending&anno=1900&paesi=IT,FR,FR,invalid&spenti=DE", { waitUntil: "networkidle" });
  const normalized = new URL(page.url()).searchParams;
  assert.equal(normalized.get("voce"), "debt");
  assert.equal(normalized.get("modo"), "gdp", "An inapplicable spending share falls back to GDP");
  assert.notEqual(normalized.get("anno"), "1900");
  assert.equal(normalized.get("paesi"), "IT,FR");
  assert.equal(normalized.has("spenti"), false);
  await page.locator(".europe-other-topics > summary").click();
  const otherSelect = await page.locator('[data-control="metric"]').boundingBox();
  assert.ok(otherSelect && otherSelect.height >= 44);
  await page.locator('[data-control="metric"]').selectOption("pensions");
  assert.match(await page.locator("[data-answer]").innerText(), /Pensioni/);
  assert.equal(await page.locator('[data-mode="spending"]').count(), 0);
  await page.locator('[data-topic="GF07"]').click();
  assert.equal(await page.locator('[data-mode="spending"]').count(), 1, "The share remains available for COFOG functions");
  for (const node of await page.locator("[data-topic]:visible, [data-mode]:visible, [data-all-years]:visible").all()) {
    const box = await node.boundingBox();
    assert.ok(box && box.height >= 44, "The actual control has a 44px target");
  }

  const snapshot: unknown = JSON.parse(await readFile(new URL("../public/data/europe.json", import.meta.url), "utf8"));
  assert.ok(isEuropeSnapshot(snapshot));
  const noGdp = { ...snapshot, series: { ...snapshot.series, debt: { ...snapshot.series.debt, PC_GDP: {} } } };
  await page.route("**/data/europe.json*", route => route.fulfill({ json: noGdp }));
  await page.goto(origin + "/europa?voce=debt&modo=gdp", { waitUntil: "networkidle" });
  assert.equal(await page.locator("[data-answer]").isVisible(), false);
  assert.match(await page.locator("[data-announcement]").innerText(), /Nessun anno comune/);
  await page.locator('[data-mode="perCapita"]').click();
  assert.equal(await page.locator("[data-answer]").isVisible(), true, "A missing measure does not hide the controls needed to recover");
  assert.deepEqual(errors, []);
  console.log(`Europe order passed at ${width}px, ${colorScheme}`);
} finally {
  await browser.close();
}
