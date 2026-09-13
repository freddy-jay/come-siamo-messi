import assert from "node:assert/strict";
import { chromium } from "playwright";

const browser = await chromium.launch({ headless: true });
const origin = process.env["DESIGN_ORIGIN"] ?? "http://127.0.0.1:4184";
try {
  for (const width of [390, 820, 1280])
    for (const language of ["it", "en"]) {
      const page = await browser.newPage({
        viewport: { width, height: width === 390 ? 844 : width === 820 ? 1180 : 900 },
        colorScheme: width === 820 ? "dark" : "light"
      });
      await page.goto(`${origin}/${language === "en" ? "en/" : ""}?conto_anno=2025&detail=currentSpending&child=2&flusso=1`, { waitUntil: "networkidle" });
      await page.evaluate(() => document.fonts.ready);
      const labels = await page.locator("#account-sankey svg text").allTextContents();
      assert.ok(labels.length > 30);
      assert.deepEqual(
        labels.filter(label => /…|\.{3}/.test(label)),
        [],
        "No label ends in an ellipsis"
      );
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      const clipped = await page.locator("#account-sankey").evaluate(node => {
        const box = node.getBoundingClientRect();
        return [...node.querySelectorAll("svg text")]
          .filter(text => {
            const rect = text.getBoundingClientRect();
            return rect.left < box.left - 1 || rect.right > box.right + 1;
          })
          .map(text => text.textContent);
      });
      assert.deepEqual(clipped, [], "Labels stay inside the SVG viewport");
      const overlap = await page.locator("#account-sankey").evaluate(node => {
        const texts = [...node.querySelectorAll("svg text")]
          .filter(text => text.textContent.trim())
          .map(text => ({ text: text.textContent, rect: text.getBoundingClientRect() }));
        const found: string[] = [];
        for (let a = 0; a < texts.length; a++)
          for (let b = a + 1; b < texts.length; b++) {
            const left = texts[a],
              right = texts[b];
            if (!left || !right) continue;
            const width = Math.min(left.rect.right, right.rect.right) - Math.max(left.rect.left, right.rect.left);
            const height = Math.min(left.rect.bottom, right.rect.bottom) - Math.max(left.rect.top, right.rect.top);
            if (width > 4 && height > 3) found.push(`${left.text} / ${right.text}`);
          }
        return found;
      });
      assert.deepEqual(overlap, [], "Labels do not overlap");
      console.log(`PASS Sankey labels ${language}/${width}`);
      await page.close();
    }
} finally {
  await browser.close();
}
