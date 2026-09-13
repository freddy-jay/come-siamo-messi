import assert from "node:assert/strict";
import { chromium } from "playwright";

async function main(): Promise<void> {
  const browser = await chromium.launch({ headless: true });
  const origin = process.env["DESIGN_ORIGIN"] ?? "http://127.0.0.1:4184";
  const width = Number(process.env["DESIGN_WIDTH"] ?? 1280);
  const theme = process.env["DESIGN_THEME"] === "dark" ? "dark" : "light";
  const language = process.env["DESIGN_LANGUAGE"] === "en" ? "en" : "it";
  const site = origin + (language === "en" ? "/en" : "");
  const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : width === 820 ? 1180 : 900 }, colorScheme: theme });
  await context.addInitScript(theme => {
    localStorage.setItem("come-siamo-messi:tema", theme);
  }, theme);
  try {
    for (const card of [
      { path: "/debito-pubblico", id: "interest" },
      { path: "/pensioni", id: "pension" }
    ]) {
      const page = await context.newPage();
      await page.goto(site + card.path, { waitUntil: "networkidle" });
      if (card.id === "pension") await page.locator("#pension-state-detail > summary").click();
      else await page.locator("#interest-history > summary").click();
      const toggle = page.locator(`#${card.id}-euro [role="switch"]`);
      assert.equal(await toggle.count(), 1, `${card.id}: inflation is directly available on the static euro card`);
      const chart = page.locator(`#${card.id}-chart`);
      await chart.press("End");
      for (let step = 0; step < 50 && (await chart.getAttribute("aria-valuenow")) !== "2020"; step++) await chart.press("ArrowLeft");
      assert.equal(await chart.getAttribute("aria-valuenow"), "2020");
      const figure = page.locator(`#${card.id}-value > div:first-child > b`);
      const nominal = await figure.innerText();
      await toggle.click();
      assert.equal(await toggle.getAttribute("aria-checked"), "true");
      assert.notEqual(await figure.innerText(), nominal, "Historical money must change exactly when inflation is enabled");
      const note = page.locator(`#${card.id}-value .amount-disclosure`).first();
      assert.ok((await note.innerText()).includes(nominal), "Published amount remains visible beside the adjusted amount");
      assert.match(await note.innerText(), /ISTAT NIC.*2025/);
      await toggle.click();
      assert.equal(await figure.innerText(), nominal, "Switching off restores the exact published display");
      await page.close();
    }
    for (const config of [
      { path: "/pensioni", prefix: "pensions" },
      { path: "/debito-pubblico", prefix: "debt" }
    ]) {
      const page = await context.newPage();
      await page.goto(site + config.path + "?scene=" + (config.prefix === "debt" ? "stock&modo=euro" : "spend"), { waitUntil: "networkidle" });
      const chart = page.locator(`#${config.prefix}-playground-stage [role="slider"]`);
      await chart.press("Home");
      for (let step = 0; step < 50 && (await chart.getAttribute("aria-valuenow")) !== "2000"; step++) await chart.press("ArrowRight");
      assert.equal(await chart.getAttribute("aria-valuenow"), "2000");
      const answer = page.locator(`#${config.prefix}-playground [data-playground-answer] b`).first();
      const nominal = await answer.innerText();
      await page.locator(`#${config.prefix}-playground-euro [role="switch"]`).click();
      assert.equal(await chart.getAttribute("aria-valuenow"), "2000", "An uncovered historical year must remain selectable");
      assert.equal(await answer.innerText(), nominal, "An uncovered value stays nominal");
      assert.match(await page.locator(`#${config.prefix}-playground .amount-disclosure`).innerText(), /2000.*nominal/);
      await chart.focus();
      for (let step = 0; step < 5; step++) await chart.press("Shift+ArrowRight");
      assert.match(await page.locator(`#${config.prefix}-playground .timeline-compare`).innerText(), /basi diverse|different price bases/);
      await chart.press("Escape");
      assert.equal(await page.locator(`#${config.prefix}-playground .timeline-compare`).isVisible(), false);
      await page.close();
    }
    for (const config of [
      { path: "/pensioni?scene=pensioners", prefix: "pensions", toggle: "pension" },
      { path: "/debito-pubblico?scene=stock", prefix: "debt", toggle: "interest" }
    ]) {
      const page = await context.newPage();
      await page.goto(site + config.path, { waitUntil: "networkidle" });
      if (config.toggle === "pension") await page.locator("#pension-state-detail > summary").click();
      else await page.locator("#interest-history > summary").click();
      const answer = page.locator(`${config.toggle === "pension" ? "#pensions-pensioners" : "#debt-playground"} [data-playground-answer] b`).first();
      const value = await answer.innerText();
      await page.locator(`#${config.toggle}-euro [role="switch"]`).click();
      assert.equal(await answer.innerText(), value, "Counts and percentages do not change with inflation");
      await page.close();
    }
    for (const scene of ["quanto", "composizione", "distribuzione", "scenario", "distanza", "conti"]) {
      const page = await context.newPage();
      await page.goto(site + `/ricchezza?scene=${scene}&anno=2020`, { waitUntil: "networkidle" });
      const id = scene === "quanto" ? "wealth-playground" : `wealth-${scene}`;
      const figure = page.locator(`#${id} [data-playground-answer] b`).first();
      const nominal = await figure.innerText();
      const housingCost = await page.locator("#wealth-gradino [data-playground-answer] b").first().textContent();
      const toggle = page.locator(`#${id}-euro [role="switch"]`);
      await toggle.click();
      const adjusted = await figure.innerText();
      if (scene !== "scenario" && scene !== "distribuzione") assert.notEqual(adjusted, nominal, `${scene}: historical euros are revalued`);
      if (scene === "distribuzione") assert.equal(adjusted, nominal, "The distribution share stays unchanged while its euro bars are revalued");
      const note = page.locator(`#${id} .amount-disclosure`).first();
      assert.match(await note.innerText(), /ISTAT NIC.*2025/);
      if (scene !== "distribuzione") assert.ok((await note.innerText()).includes(nominal.replace(/^\+/, "")), "The published amount is disclosed");
      assert.equal(await page.locator('#ricchezza [role="switch"][aria-checked="false"]').count(), 0, "Inflation state is shared by all euro cards");
      assert.equal(await page.locator("#wealth-gradino [data-playground-answer] b").first().textContent(), housingCost, "Housing cost shares stay unchanged");
      await toggle.click();
      assert.equal(await figure.innerText(), nominal);
      await page.close();
    }
    console.log(
      `PASS ${width}/${theme}/${language}: static euro cards, wealth scenes, nominal disclosure, uncovered years, mixed-basis comparison, counts and shares`
    );
  } finally {
    await browser.close();
  }
}

await main();
