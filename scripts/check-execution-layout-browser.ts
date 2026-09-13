import assert from "node:assert/strict";
import { chromium } from "playwright";

const browser = await chromium.launch({ headless: true });
const origin = process.env["DESIGN_ORIGIN"] ?? "http://127.0.0.1:4184";
try {
  for (const width of [390, 820, 1280]) {
    for (const language of ["it", "en"] as const) {
      for (const theme of ["light", "dark"] as const) {
        const height = width === 390 ? 844 : width === 820 ? 1180 : 900;
        const page = await browser.newPage({ viewport: { width, height }, colorScheme: theme });
        const errors: Error[] = [];
        page.on("pageerror", error => errors.push(error));
        const route = language === "en" ? "/en/previsto-e-speso" : "/previsto-e-speso";
        await page.goto(origin + route, { waitUntil: "networkidle" });
        assert.equal(errors.length, 0, `${language} ${theme} ${width}px page errors: ${errors.map(error => error.message).join("; ")}`);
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
        const stepLabels = await page.locator(".flow-step b").evaluateAll(nodes =>
          nodes.map(node => {
            const range = document.createRange();
            range.selectNodeContents(node);
            const rects = [...range.getClientRects()];
            const parent = node.closest(".flow-step")?.getBoundingClientRect();
            const tops = new Set(rects.map(rect => rect.top));
            const bounds = rects.reduce((result, rect) => ({ left: Math.min(result.left, rect.left), right: Math.max(result.right, rect.right) }), {
              left: Number.POSITIVE_INFINITY,
              right: Number.NEGATIVE_INFINITY
            });
            return { lines: tops.size, inside: parent !== undefined && bounds.left >= parent.left && bounds.right <= parent.right };
          })
        );
        assert.ok(
          stepLabels.every(label => label.lines === 1 && label.inside),
          `${language} ${theme} ${width}px flow labels fit: ${JSON.stringify(stepLabels)}`
        );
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
        const revenueText = await page.locator(".flow-steps").innerText();
        assert.match(revenueText, language === "en" ? /Collected|collect/i : /Riscosso|riscoss/i);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
        assert.equal(errors.length, 0, `${language} ${theme} ${width}px page errors after interaction: ${errors.map(error => error.message).join("; ")}`);
        console.log(`PASS execution ${language} ${theme} ${width}px`);
        await page.close();
      }
    }
  }
  for (const width of [390, 820, 1280]) {
    for (const theme of ["light", "dark"] as const) {
      const height = width === 390 ? 844 : width === 820 ? 1180 : 900;
      const page = await browser.newPage({ viewport: { width, height }, colorScheme: theme });
      const errors: Error[] = [];
      page.on("pageerror", error => errors.push(error));
      await page.goto(origin + "/analisi", { waitUntil: "networkidle" });
      assert.equal(errors.length, 0, `analisi ${theme} ${width}px page errors: ${errors.map(error => error.message).join("; ")}`);
      assert.equal(await page.locator(".flow-step").count(), 4);
      const labels = await page.locator(".flow-step b").evaluateAll(nodes =>
        nodes.map(node => {
          const range = document.createRange();
          range.selectNodeContents(node);
          const rects = [...range.getClientRects()];
          const parent = node.closest(".flow-step")?.getBoundingClientRect();
          const tops = new Set(rects.map(rect => rect.top));
          return {
            lines: tops.size,
            inside: parent !== undefined && rects.every(rect => rect.left >= parent.left && rect.right <= parent.right)
          };
        })
      );
      assert.ok(
        labels.every(label => label.lines === 1 && label.inside),
        `analisi ${theme} ${width}px flow labels fit`
      );
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      if (width >= 992) {
        const positions = await page.evaluate(() => {
          const readout = document.querySelector(".playground-readout")?.getBoundingClientRect();
          const head = document.querySelector(".playground-head")?.getBoundingClientRect();
          const stage = document.querySelector(".playground-stage")?.getBoundingClientRect();
          return { readout, head, stage };
        });
        assert.ok(positions.readout && positions.head && positions.stage);
        assert.ok(positions.readout.top >= positions.head.bottom && positions.readout.top >= positions.stage.bottom, JSON.stringify(positions));
      }
      console.log(`PASS analisi ${theme} ${width}px`);
      await page.close();
    }
  }
} finally {
  await browser.close();
}
