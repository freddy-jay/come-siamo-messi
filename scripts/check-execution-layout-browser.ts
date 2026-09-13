import assert from "node:assert/strict";
import { chromium } from "playwright";

const browser = await chromium.launch({ headless: true });
const origin = process.env["DESIGN_ORIGIN"] ?? "http://127.0.0.1:4184";
try {
  for (const width of [390, 820, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    await page.goto(origin + "/previsto-e-speso", { waitUntil: "networkidle" });
    const controls = page.locator("#playground-controls select");
    assert.equal(await controls.count(), 3, "Scope, year and item remain available");
    for (const select of await controls.all()) {
      await select.click({ trial: true, timeout: 2000 });
      const card = await page.locator("#analysis-playground").boundingBox();
      assert.ok(card);
      const box = await select.boundingBox();
      assert.ok(box && box.width >= 44 && box.height >= 44, "Every select has a real touch target");
      assert.ok(box.x >= card.x && box.y >= card.y && box.y + box.height <= card.y + card.height, JSON.stringify({ card, box }));
    }
    assert.equal(await page.locator(".flow-step").count(), 4);
    if (width === 390) {
      const boxes = await page.locator(".flow-step").evaluateAll(nodes =>
        nodes.map(node => {
          const { top, bottom } = node.getBoundingClientRect();
          return { top, bottom };
        })
      );
      for (let index = 1; index < boxes.length; index += 1) {
        const previous = boxes[index - 1],
          current = boxes[index];
        assert.ok(previous && current);
        assert.ok(current.top > previous.bottom);
      }
    }
    await page.locator('[data-control="mode"]').selectOption("entrate");
    assert.match(await page.locator(".flow-steps").innerText(), /Riscosso|riscoss/i);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    console.log(`PASS execution ${width}px`);
    await page.close();
  }
} finally {
  await browser.close();
}
