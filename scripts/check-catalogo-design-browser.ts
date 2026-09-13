import assert from "node:assert/strict";
import { chromium } from "playwright";

async function main(): Promise<void> {
  const browser = await chromium.launch({ headless: true });
  const origin = process.env["DESIGN_ORIGIN"] ?? "http://127.0.0.1:4184";
  try {
    for (const width of [390, 820, 1280]) {
      for (const theme of ["light", "dark"] as const) {
        for (const language of ["it", "en"] as const) {
          const height = width === 390 ? 844 : width === 820 ? 1180 : 900;
          const page = await browser.newPage({ viewport: { width, height }, colorScheme: theme });
          const prefix = language === "en" ? "/en" : "";
          await page.goto(`${origin}${prefix}/catalogo`, { waitUntil: "networkidle" });
          await page.evaluate(() => document.fonts.ready);
          assert.equal(await page.locator("h1").count(), 1);
          const search = page.locator("#search");
          const searchBox = await search.boundingBox();
          assert.ok(searchBox && searchBox.y + searchBox.height < 844, "Search is reachable in the first screen");
          const filters = page.locator(".catalog-filters");
          assert.equal(await filters.getAttribute("open"), null, "Filters start closed");
          await filters.locator("summary").click();
          for (const id of ["content-filter", "theme-filter", "cadence-filter"]) {
            const box = await page.locator(`#${id}`).boundingBox();
            assert.ok(box && box.width >= 44 && box.height >= 44);
          }
          const initial = await page.locator("#result-count").innerText();
          const loadMore = page.locator("#load-more");
          if (await loadMore.isVisible()) {
            await loadMore.click();
            assert.notEqual(await page.locator("#result-count").innerText(), initial);
          }
          await page.locator('[data-mode="datasets"]').click();
          assert.equal(await page.locator("#result-label").innerText(), language === "en" ? "publications" : "pubblicazioni");
          await page.locator('[data-mode="families"]').click();
          assert.equal(await page.locator("#result-label").innerText(), language === "en" ? "families" : "famiglie");
          await search.fill("termine-impossibile-catalogo");
          assert.equal(await page.locator("#empty-state").isVisible(), true);
          await page.locator("#reset-filters").click();
          assert.equal(await page.locator("#atlante").getAttribute("open"), null, "Atlas starts closed");
          await page.locator("#atlante summary").click();
          assert.equal(await page.locator("#atlas-grid").isVisible(), true);
          await page.goto(`${origin}${prefix}/catalogo#atlante`, { waitUntil: "networkidle" });
          assert.equal(await page.locator("#atlante").getAttribute("open"), "");
          await page.locator("#atlante > summary").click();
          await page.goto(`${origin}${prefix}/catalogo#collegamenti`, { waitUntil: "networkidle" });
          assert.equal(await page.locator("#atlante").getAttribute("open"), null);
          await page.goto(`${origin}${prefix}/catalogo#atlante`, { waitUntil: "networkidle" });
          assert.equal(await page.locator("#atlante").getAttribute("open"), "");
          await page.locator("#atlante > summary").click();
          await page.goto(`${origin}${prefix}/catalogo#copertura`, { waitUntil: "networkidle" });
          assert.equal(await page.locator("#atlante").getAttribute("open"), null);
          await page.goto(`${origin}${prefix}/catalogo#atlante`, { waitUntil: "networkidle" });
          assert.equal(await page.locator("#atlante").getAttribute("open"), "");
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
          console.log(`PASS catalogo ${language} ${theme} ${width}px`);
          await page.close();
        }
      }
    }
  } finally {
    await browser.close();
  }
}

void main();
