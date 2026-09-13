import { chromium } from "playwright";

const origin = process.env["DESIGN_ORIGIN"] ?? "http://127.0.0.1:4184";
const browser = await chromium.launch({ headless: true });
try {
  for (const locale of ["", "/en"]) {
    for (const theme of ["light", "dark"]) {
      const page = await browser.newPage({ viewport: { width: 390, height: 900 } });
      await page.goto(`${origin}${locale}/redditi?v=213`, { waitUntil: "networkidle" });
      await page.evaluate(value => (document.documentElement.dataset["theme"] = value), theme);
      await page.locator("#income-distribution .income-table").waitFor({ state: "visible" });
      const selector = page.locator("#income-distribution-age");
      if (!(await selector.isVisible()) || (await selector.inputValue()) !== "all") throw new Error(`${locale || "it"}/${theme}: selettore mobile errato`);
      if ((await selector.evaluate(node => node.getBoundingClientRect().height)) < 44) throw new Error(`${locale || "it"}/${theme}: target select sotto 44px`);
      if ((await page.locator("#income-distribution th[data-income-cohort]:visible").count()) !== 1)
        throw new Error(`${locale || "it"}/${theme}: colonne mobile errate`);
      const personalAge = page.locator("#income-age");
      await personalAge.selectOption("15 - 24");
      await selector.selectOption("25 - 44");
      if ((await personalAge.inputValue()) !== "15 - 24") throw new Error(`${locale || "it"}/${theme}: selettore distribuzione altera il confronto`);
      await page.setViewportSize({ width: 820, height: 900 });
      if ((await page.locator("#income-distribution th[data-income-cohort]:visible").count()) !== 6)
        throw new Error(`${locale || "it"}/${theme}: desktop incompleto`);
      await page.locator("#income-detail").click();
      if ((await page.locator("#income-distribution tbody .income-data-row").count()) !== 34)
        throw new Error(`${locale || "it"}/${theme}: 34 classi non visibili`);
      await page.locator(".income-band-button").first().click();
      if (!(await page.locator(".income-detail-row").first().isVisible())) throw new Error(`${locale || "it"}/${theme}: dettaglio riga non espandibile`);
      await page.locator("#income-amount").fill("30000");
      await page.locator("#income-form").evaluate(form => form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
      const result = page.locator(".income-result-card");
      await result.waitFor({ state: "visible" });
      if (!/[–-]|tra|between|range/i.test(await result.innerText())) throw new Error(`${locale || "it"}/${theme}: risultato senza intervallo`);
      for (const width of [390, 820, 1280]) {
        await page.setViewportSize({ width, height: 900 });
        if (await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1))
          throw new Error(`${locale || "it"}/${theme}/${width}: overflow orizzontale`);
      }
      await page.close();
    }
  }
  console.log("Redditi browser checks passed");
} finally {
  await browser.close();
}
