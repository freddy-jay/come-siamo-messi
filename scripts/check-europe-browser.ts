// Optional browser regression check. Requires Playwright, not a production dependency.
// PLAYWRIGHT_MODULE can point to a bundled playwright/index.mjs.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "playwright");

const origin = process.env.EUROPE_ORIGIN ?? "http://127.0.0.1:4174";
const snapshot = JSON.parse(await readFile(new URL("../public/data/europe.json", import.meta.url), "utf8"));
const browser = await chromium.launch({ headless: true });
try {
  for (const lang of ["", "/en"]) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(`${origin}${lang}/europa`);
    await page.locator("[data-bars] svg").first().waitFor();
    assert.equal(await page.locator("[data-ranking] tbody tr").count(), 27);
    assert.equal(await page.locator(".europe-question").count(), 0);
    assert.equal(await page.locator('[data-control="extra"], [data-control="aggregate"]').count(), 0);
    const labels = await page.locator('[data-control="metric"] option').allTextContents();
    assert.deepEqual(
      labels,
      [...labels].sort((a, b) => a.localeCompare(b, lang ? "en" : "it"))
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('[data-control="metric"]').focus();
    for (const expected of ["unit"]) {
      await page.keyboard.press("Tab");
      assert.equal(await page.evaluate(() => document.activeElement.dataset.control), expected, "keyboard order follows the visible controls");
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    assert.equal(await page.locator("[data-bars]").evaluate(node => window.echarts.getInstanceByDom(node).getOption().series[0].data.length), 5);
    for (const metric of ["pensions", "GF07", "GF09", "GF01", "GF02", "GF03", "GF04", "GF05", "GF06", "GF08", "GF10", "TOTAL", "debt"]) {
      await page.locator('[data-control="metric"]').selectOption(metric);
      for (const unit of ["gdp", "perCapita", ...(["TOTAL", "debt", "pensions"].includes(metric) ? [] : ["spending"])]) {
        await page.locator('[data-control="unit"]').selectOption(unit);
        assert.equal(await page.locator("[data-output]").isVisible(), true, `${metric}/${unit}`);
        assert.equal(await page.locator("[data-bars]").evaluate(node => window.echarts.getInstanceByDom(node).getOption().series[0].data.length), 5);
        const barValues = await page.locator("[data-bars]").evaluate(node =>
          window.echarts
            .getInstanceByDom(node)
            .getOption()
            .series[0].data.map(row => row.value)
        );
        assert.ok(
          barValues.every(
            (value, i) => i === 0 || Math.round(barValues[i - 1] * (unit === "perCapita" ? 1 : 10)) >= Math.round(value * (unit === "perCapita" ? 1 : 10))
          ),
          `${metric}/${unit}: comparison bars must be sorted from highest to lowest`
        );
        assert.doesNotMatch(await page.locator("[data-answer]").innerText(), /NaN|undefined/);
      }
    }
    await page.locator("[data-expand]").click();
    assert.equal(await page.locator("[data-bars]").evaluate(node => window.echarts.getInstanceByDom(node).getOption().series[0].data.length), 27);
    await page.locator("[data-expand]").click();

    await page.locator('[data-control="year"]').focus();
    await page.locator('[data-control="year"]').selectOption("2020");
    assert.equal(await page.locator('[data-control="year"]').inputValue(), "2020");
    assert.equal(await page.locator('[data-control="year"]').evaluate(node => node === document.activeElement), true);
    await page.locator('[data-control="metric"]').selectOption("GF09");
    await page.locator('[data-control="unit"]').selectOption("spending");
    await page.locator('[data-control="metric"]').selectOption("debt");
    assert.match(await page.locator("[data-announcement]").innerText(), /% (del PIL|of GDP)/);
    await page.locator("[data-history] svg").waitFor();
    const selected = await page.locator("[data-history-geo]:checked").evaluateAll(nodes => nodes.map(node => node.dataset.historyGeo));
    assert.equal(selected.length, 5);
    assert.ok(selected.includes("IT"));
    assert.equal(await page.locator("[data-history]").evaluate(node => window.echarts.getInstanceByDom(node).getOption().series.length), 5);
    await page.locator(".europe-country-picker > summary").click();
    const unchecked = page.locator("[data-history-geo]:not(:checked)").first();
    const extra = await unchecked.getAttribute("data-history-geo");
    await page.locator('[data-history-geo="' + extra + '"]').check();
    assert.equal(await page.locator("[data-history]").evaluate(node => window.echarts.getInstanceByDom(node).getOption().series.length), 6);
    await page.locator('[data-history-geo="' + extra + '"]').uncheck();
    assert.equal(await page.locator("[data-history]").evaluate(node => window.echarts.getInstanceByDom(node).getOption().series.length), 5);
    await page.locator('[data-remove-geo="IT"]').click();
    assert.equal(await page.locator('[data-history-geo="IT"]').isChecked(), false);
    assert.equal(await page.locator("[data-history-legend] button").count(), 4);
    await page.locator('[data-history-geo="IT"]').check();
    for (const geo of selected) await page.locator('[data-history-geo="' + geo + '"]').uncheck();
    assert.equal(await page.locator("[data-history]").evaluate(node => window.echarts.getInstanceByDom(node).getOption().series.length), 0);
    await page.locator('[data-history-geo="IT"]').check();
    await page.locator("[data-history-disclosure] > summary").click();
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await page.waitForFunction(() => document.documentElement.scrollWidth <= window.innerWidth);
      await page.evaluate(() => window.scrollTo(0, 0));
      const controlsBottom = await page.locator(".europe-controls").evaluate(node => node.getBoundingClientRect().bottom);
      const positions = await page.locator(".europe-controls select").evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().top));
      assert.ok(Math.abs(positions[0] - positions[1]) < 1, "primary filters align inline on mobile");
      assert.ok(controlsBottom < 650, `filters must be reachable in first mobile viewport: ${controlsBottom}`);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, `${lang}/${width}: page overflow`);
    }
    await page.goto(lang ? origin + "/en" : origin + "/");
    await page.waitForFunction(() => document.querySelector("#hero-intro").textContent.includes("2025"));
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await page.evaluate(() => window.scrollTo(0, 0));
      for (const box of await page
        .locator(".home-mobile-explore a")
        .evaluateAll(nodes => nodes.map(node => ({ bottom: node.getBoundingClientRect().bottom, height: node.getBoundingClientRect().height })))) {
        assert.ok(box.bottom <= 844 && box.height >= 44, "home actions fit first mobile viewport");
      }
      assert.equal(await page.locator("#hero-intro").isVisible(), false);
    }
    await page.locator(".home-scroll-cue").click();
    await page.waitForFunction(() => location.hash === "#conti");
    await page.setViewportSize({ width: 1280, height: 900 });
    assert.equal(await page.locator(".home-mobile-explore").isVisible(), false);
    assert.equal(await page.locator("#hero-intro").isVisible(), true);
    await page.goto(`${origin}${lang}/debito-pubblico`);
    await page.locator("[data-bars] svg").first().waitFor();
    assert.equal(await page.locator("#debt-playground-stage").isVisible(), true);
    assert.equal(await page.locator('[data-control="metric"]').count(), 0);
    assert.deepEqual(errors, []);
    await page.close();
  }
  // A partial population release changes the common year, never mixes country years.
  const page = await browser.newPage();
  const partial = structuredClone(snapshot);
  const latest = Math.max(...Object.keys(partial.series.debt.PC_GDP.IT).map(Number));
  partial.series.populationJanuary.NR.IT[latest + 1] = { value: null, flag: "m" };
  await page.route("**/data/europe.json", route => route.fulfill({ json: partial }));
  await page.goto(`${origin}/europa`);
  await page.locator("[data-bars] svg").first().waitFor();
  await page.locator('[data-control="unit"]').selectOption("perCapita");
  assert.ok(Number(await page.locator('[data-control="year"]').inputValue()) < latest);
  assert.match(await page.locator("[data-announcement]").innerText(), /Anno aggiornato/);
  await page.unroute("**/data/europe.json");
  const empty = structuredClone(snapshot);
  delete empty.series.debt.PC_GDP.IT;
  await page.route("**/data/europe.json", route => route.fulfill({ json: empty }));
  await page.reload();
  await page.locator("[data-announcement]").waitFor();
  assert.equal(await page.locator("[data-output]").isVisible(), false);
  assert.match(await page.locator("[data-announcement]").innerText(), /Nessun anno comune/);
  await page.unroute("**/data/europe.json");
  await page.route("**/data/europe.json", route => route.fulfill({ status: 503, body: "Unavailable" }));
  await page.goto(`${origin}/debito-pubblico`);
  await page.locator('[data-europe][role="alert"]').waitFor();
  await page.locator("#debt-playground-stage svg").first().waitFor();
  assert.match(await page.locator("[data-europe]").innerText(), /non è disponibile/);
  await page.close();
  console.log(
    "Browser checks passed: IT/EN, all metrics and units, top five/full ranking, editable history countries, year next to chart, filters in first viewport, 390/320px, coverage gaps and isolated fetch failure."
  );
} finally {
  await browser.close();
}
