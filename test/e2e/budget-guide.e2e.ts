// Un viaggio per lingua verifica ciò che le sole ancore non provano: due risposte diverse,
// leggibili sotto l'header, e il percorso completo utilizzabile con la tastiera.
import assert from "node:assert/strict";
import type { Page } from "playwright";
import { LANGS, check, localizedPath, startE2E, waitForData } from "./harness.ts";

const run = await startE2E();

async function followWithKeyboard(page: Page, selector: string, destination: string): Promise<void> {
  const link = page.locator(selector);
  assert.equal(await link.getAttribute("href"), destination);
  await link.focus();
  assert.ok(await link.evaluate(element => element === document.activeElement), "il link riceve il focus");
  await link.press("Enter");
  await page.waitForURL(url => `${url.pathname}${url.hash}` === destination);
  await waitForData(page);
}

async function assertHomeAnswer(page: Page, anchor: string, answer: string): Promise<void> {
  await page.waitForFunction(id => {
    const top = document.getElementById(id)?.getBoundingClientRect().top;
    const headerBottom = document.querySelector(".site-header")?.getBoundingClientRect().bottom ?? 0;
    return top !== undefined && top >= Math.max(0, headerBottom) - 1 && top < innerHeight / 2;
  }, anchor);
  assert.match(await page.locator(`#${anchor} [data-lead="${answer}"]`).innerText(), /\d/, "l'ancora raggiunge la risposta con i dati");
  assert.equal(await page.locator(".budget-path").count(), 0, "la home conserva il proprio racconto");
}

for (const lang of LANGS) {
  check(run, ["SITO-82", "SITO-83"], `entrate, spese, da finanziare e debito formano un percorso da tastiera (${lang})`, async ({ open }) => {
    const page = await open("/previsto-e-speso", { lang, width: 390, reducedMotion: "reduce" });
    const revenue = localizedPath("/#da-dove-arrivano", lang);
    const gap = localizedPath("/#da-finanziare", lang);
    await followWithKeyboard(page, `.budget-path-steps a[href="${revenue}"]`, revenue);
    await assertHomeAnswer(page, "da-dove-arrivano", "home-taxes-value");
    assert.match(await page.locator('[data-budget-continue="revenue"]').innerText(), lang === "it" ? /^Percorso sul bilancio\./ : /^Budget guide\./);
    await followWithKeyboard(page, '[data-budget-continue="revenue"] a', localizedPath("/previsto-e-speso", lang));
    assert.equal(await page.locator('.budget-path a[aria-current="step"]').getAttribute("href"), localizedPath("/previsto-e-speso", lang));
    await followWithKeyboard(page, ".budget-path .next-chapter a", gap);
    await assertHomeAnswer(page, "da-finanziare", "home-gap-value");
    assert.match(await page.locator('[data-budget-continue="gap"]').innerText(), lang === "it" ? /^Percorso sul bilancio\./ : /^Budget guide\./);
    await followWithKeyboard(page, '[data-budget-continue="gap"] a', localizedPath("/debito-pubblico", lang));
    assert.equal(await page.locator('.budget-path a[aria-current="step"]').getAttribute("href"), localizedPath("/debito-pubblico", lang));
  });
}
