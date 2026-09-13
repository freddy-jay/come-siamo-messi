import assert from "node:assert/strict";
import { chromium } from "playwright";
import { readFile } from "node:fs/promises";
import { isComeVaSnapshot, type ComeVaSnapshot } from "../src/site/types.ts";

const parsed: unknown = JSON.parse(await readFile(new URL("../public/data/come-va.json", import.meta.url), "utf8"));
assert.ok(isComeVaSnapshot(parsed));
const snapshot: ComeVaSnapshot = parsed;
const number = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

const browser = await chromium.launch({ headless: true });
const origin = process.env["DESIGN_ORIGIN"] ?? "http://127.0.0.1:4184";
try {
  for (const width of [390, 820, 1280])
    for (const path of ["lavoro", "crescita", "pressione-fiscale"]) {
      const annual = path === "pressione-fiscale";
      const page = await browser.newPage({
        viewport: { width, height: width === 390 ? 844 : width === 820 ? 1180 : 900 },
        colorScheme: width === 820 ? "dark" : "light"
      });
      const errors: string[] = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.goto(`${origin}/${path}?periodo=${annual ? "2020" : "2020-Q1"}`, { waitUntil: "networkidle" });
      const readout = page.locator("[data-period-readout]");
      assert.equal(await readout.isVisible(), true);
      assert.match(await readout.innerText(), /2020/);
      const readBox = await readout.boundingBox();
      const chartBox = await page.locator("[data-chart]").boundingBox();
      assert.ok(readBox && chartBox && readBox.y + readBox.height <= chartBox.y + 1);
      const instance = await page.locator("[data-chart]").getAttribute("_echarts_instance_");
      const government = await page.locator("[data-government]").inputValue();
      if (annual) await page.locator('[data-period-controls] [data-year="2025"]').first().click();
      else {
        const range = page.locator("[data-period-range]");
        const box = await range.boundingBox();
        assert.ok(box && box.height >= 44 && box.width >= 44);
        await range.focus();
        await range.press("ArrowRight");
        assert.equal(new URL(page.url()).searchParams.get("periodo"), "2020-Q2");
      }
      assert.equal(await page.locator("[data-government]").inputValue(), government);
      const selected = new URL(page.url()).searchParams.get("periodo");
      const value = await readout.innerText();
      if (path === "lavoro") {
        const index = snapshot.labour.quarters.indexOf(String(selected));
        const employed: number | undefined = snapshot.labour.employed[index];
        assert.ok(employed !== undefined);
        assert.equal(await readout.locator('[data-period-geo="employed"] dd').innerText(), `${number.format(employed / 1000)} mln`);
      } else {
        const series: readonly (number | null)[] | undefined = annual ? snapshot.taxes.series["IT"] : snapshot.gdp.series["IT"];
        const index = annual ? snapshot.taxes.years.indexOf(String(selected)) : snapshot.gdp.quarters.indexOf(String(selected));
        const italy: number | null | undefined = series?.[index];
        assert.ok(italy != null);
        assert.equal(await readout.locator('[data-period-geo="IT"] dd').innerText(), `${number.format(italy)}${annual ? "%" : ""}`);
        if (annual) assert.equal(await readout.locator('[data-period-geo="EU27_2020"] dd').innerText(), "n.d.");
      }
      assert.equal(await page.locator("[data-chart]").getAttribute("_echarts_instance_"), instance);
      if (path !== "lavoro") {
        await page.locator('[data-toggle-geo="IT"]').click();
        assert.equal(await readout.locator('[data-period-geo="IT"]').count(), 0);
        await page.locator('[data-toggle-geo="IT"]').click();
      }
      await page.locator('.lang-toggle a[lang="en"]').click();
      await page.waitForLoadState("networkidle");
      assert.equal(new URL(page.url()).searchParams.get("periodo"), selected);
      assert.match(await readout.innerText(), annual ? /2025/ : /2020/);
      await page.reload({ waitUntil: "networkidle" });
      await page.evaluate(() => document.fonts.ready);
      assert.equal(new URL(page.url()).searchParams.get("periodo"), selected);
      if (path === "lavoro") {
        const clipped = await page.locator("[data-chart]").evaluate(node => {
          const edge = node.getBoundingClientRect().left;
          return [...node.querySelectorAll("svg text")]
            .filter(text => /million|thousand/.test(text.textContent) && text.getBoundingClientRect().left < edge - 1)
            .map(text => text.textContent);
        });
        assert.deepEqual(clipped, [], "English axis labels stay inside the chart");
      }
      const beforeHover = await readout.locator(":scope > b").innerText();
      await page.locator("[data-chart]").scrollIntoViewIfNeeded();
      const plot = await page.locator("[data-chart]").boundingBox();
      assert.ok(plot);
      await page.mouse.move(plot.x + plot.width * 0.4, plot.y + plot.height * 0.55);
      await page.waitForFunction(previous => document.querySelector("[data-period-readout] > b")?.textContent !== previous, beforeHover);
      assert.ok(value.length > 10);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      assert.deepEqual(errors, []);
      console.log(`PASS ${path}/${width}: period, keyboard, values, visibility, reload and language`);
      await page.close();
    }
} finally {
  await browser.close();
}
