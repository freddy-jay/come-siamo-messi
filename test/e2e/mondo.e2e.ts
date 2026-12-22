// Controlli della pagina /italiani-nel-mondo: i cerchi sulla carta, il menu della regione, l'Europa da vicino e il tocco.
import assert from "node:assert/strict";
import { check, startE2E } from "./harness.ts";
import type { Lang } from "./harness.ts";

const run = await startE2E();
const LANG_LIST = ["it", "en"] as const satisfies readonly Lang[];
const READY = '[data-abroad-table="countries"] table';

for (const lang of LANG_LIST) {
  check(run, "MON-01", `/italiani-nel-mondo (${lang}): risposta e cerchi nell'HTML servito, tutti dentro il riquadro`, async ({ open }) => {
    const page = await open("/italiani-nel-mondo", { lang });
    const served = await page.evaluate(async () => {
      const html = await (await fetch(location.pathname, { cache: "no-store" })).text();
      const parsed = new DOMParser().parseFromString(html, "text/html");
      return { answer: parsed.querySelector("#mondo-answer")?.textContent.trim() ?? "", bubbles: parsed.querySelectorAll("[data-country]").length };
    });
    assert.match(served.answer, lang === "it" ? /6\.603\.579/ : /6,603,579/);
    // 195 paesi e il cerchio dell'Europa intera.
    assert.equal(served.bubbles, 196);
    await page.locator(READY).waitFor({ state: "attached" });
    const outside = await page.evaluate(() => {
      const frame = document.querySelector("[data-world-map]")?.getBoundingClientRect();
      return [...document.querySelectorAll('[data-layer="world"] [data-country]')].filter(node => {
        const box = node.getBoundingClientRect();
        return frame === undefined || box.left < frame.left - 1 || box.right > frame.right + 1 || box.top < frame.top - 1 || box.bottom > frame.bottom + 1;
      }).length;
    });
    assert.equal(outside, 0);
  });
}

check(run, "MON-02", "/italiani-nel-mondo: la regione scelta cambia cerchi, frase e tabella, e sta nell'indirizzo", async ({ open }) => {
  const page = await open("/italiani-nel-mondo");
  await page.locator(READY).waitFor({ state: "attached" });
  const pick = page.locator('[data-lead="abroad-pick"]');
  const size = (): Promise<string> => page.locator('[data-country="BR"]').evaluate(node => (node instanceof HTMLElement ? node.style.width : ""));
  const before = [await pick.textContent(), await size()];
  await page.locator("#abroad-region").selectOption("Veneto");
  assert.match((await pick.textContent()) ?? "", /^Veneto: .*Brasile/);
  assert.notEqual(await size(), before[1]);
  assert.match((await page.locator(".scroll-table-caption").first().textContent()) ?? "", /Veneto/);
  assert.equal(new URL(page.url()).searchParams.get("regione"), "Veneto");
  await page.locator("#abroad-region").selectOption("");
  assert.deepEqual([await pick.textContent(), await size()], before);
  assert.equal(new URL(page.url()).searchParams.get("regione"), null);
  const linked = await open("/italiani-nel-mondo?regione=Sicilia");
  await linked.locator(READY).waitFor({ state: "attached" });
  assert.equal(await linked.locator("#abroad-region").inputValue(), "Sicilia");
  assert.match((await linked.locator('[data-lead="abroad-pick"]').textContent()) ?? "", /^Sicilia: .*Germania/);
});

check(run, "MON-03", "/italiani-nel-mondo: un tocco legge il paese, il secondo lo spegne", async ({ open }) => {
  const page = await open("/italiani-nel-mondo?vista=europa");
  await page.locator(READY).waitFor({ state: "attached" });
  const readout = page.locator("[data-bubble-readout]");
  const empty = await readout.textContent();
  await page.locator('[data-country="FR"]').click();
  assert.match((await readout.textContent()) ?? "", /^Francia: 475\.733/);
  await page.locator('[data-country="FR"]').click();
  assert.equal(await readout.textContent(), empty);
});

check(run, "MON-04", "/italiani-nel-mondo: il cerchio dell'Europa si apre nei suoi paesi, «Mondo» lo richiude", async ({ open }) => {
  const page = await open("/italiani-nel-mondo");
  await page.locator(READY).waitFor({ state: "attached" });
  const opacity = (): Promise<string> => page.locator('[data-layer="europe"]').evaluate(node => getComputedStyle(node).opacity);
  const pick = page.locator('[data-lead="abroad-pick"]');
  assert.equal(await opacity(), "0");
  await page.locator('[data-country="europa"]').click();
  assert.equal(await page.locator('[data-world-view="europe"]').getAttribute("aria-pressed"), "true");
  assert.equal(new URL(page.url()).searchParams.get("vista"), "europa");
  assert.match((await pick.textContent()) ?? "", /Germania, 851\.409/);
  await page.waitForFunction(() => getComputedStyle(document.querySelector('[data-layer="europe"]') ?? document.body).opacity === "1");
  await page.locator('[data-world-view="world"]').click();
  assert.equal(new URL(page.url()).searchParams.get("vista"), null);
  assert.match((await pick.textContent()) ?? "", /Argentina/);
});
