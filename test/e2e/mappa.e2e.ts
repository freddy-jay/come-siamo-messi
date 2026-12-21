// Controlli della pagina /mappa-italia: il rilievo degli abitanti, le parti da accendere e il tocco.
import assert from "node:assert/strict";
import { must } from "../../src/site/errors.ts";
import { check, startE2E } from "./harness.ts";
import type { Lang } from "./harness.ts";

const run = await startE2E();
const LANG_LIST = ["it", "en"] as const satisfies readonly Lang[];

for (const lang of LANG_LIST) {
  check(
    run,
    "MAP-01",
    `/mappa-italia (${lang}): risposta, nomi e immagine sono nell'HTML servito, poi il disegno prende il posto dell'immagine`,
    async ({ open }) => {
      const page = await open("/mappa-italia", { lang });
      const served = await page.evaluate(async () => {
        const html = await (await fetch(location.pathname, { cache: "no-store" })).text();
        const parsed = new DOMParser().parseFromString(html, "text/html");
        return {
          answer: parsed.querySelector("#mappa-answer")?.textContent.trim() ?? "",
          images: parsed.querySelectorAll("[data-relief] img").length,
          names: parsed.querySelector("[data-relief]")?.textContent ?? ""
        };
      });
      assert.match(served.answer, lang === "it" ? /1,8%/ : /1\.8%/);
      assert.ok(served.images > 0, "l'immagine nell'HTML servito");
      assert.ok(served.names.includes(lang === "it" ? "Roma" : "Rome"), "i nomi delle città nell'HTML servito");
      await page.locator('[data-relief="ready"] .relief-canvas').waitFor();
    }
  );
}

check(run, "MAP-02", "/mappa-italia: la parte scelta cambia la risposta e sta nell'indirizzo", async ({ open }) => {
  const page = await open("/mappa-italia");
  await page.locator('[data-relief="ready"]').waitFor();
  const answer = page.locator("#mappa-answer");
  const first = await answer.textContent();
  const button = page.locator('[data-map-focus="nineTenths"]');
  await button.click();
  assert.equal(await button.getAttribute("aria-pressed"), "true");
  assert.equal(new URL(page.url()).searchParams.get("abitanti"), "nineTenths");
  const second = await answer.textContent();
  assert.notEqual(second, first);

  const linked = await open("/mappa-italia?abitanti=nineTenths");
  await linked.locator('[data-relief="ready"]').waitFor();
  assert.equal(await linked.locator("#mappa-answer").textContent(), second);

  await page.locator('[data-map-focus="half"]').click();
  assert.equal(new URL(page.url()).searchParams.get("abitanti"), null);
  assert.equal(await answer.textContent(), first);
});

check(run, "MAP-03", "/mappa-italia: un tocco sulla terra dice gli abitanti, sul mare no; il cursore gira con le frecce", async ({ open }) => {
  const page = await open("/mappa-italia", { width: 1280, height: 900 });
  await page.locator('[data-relief="ready"]').waitFor();
  const canvas = page.locator(".relief-canvas");
  const readout = page.locator("[data-relief-readout]");
  const box = must(await canvas.boundingBox(), "il riquadro della mappa");
  await canvas.click({ position: { x: box.width * 0.03, y: box.height * 0.9 } });
  assert.doesNotMatch((await readout.textContent()) ?? "", /\d/, "il mare non ha una cifra");
  await canvas.click({ position: { x: box.width * 0.18, y: box.height * 0.25 } });
  assert.match((await readout.textContent()) ?? "", /\d/, "la terra dice gli abitanti");
  const turn = page.locator("[data-relief-turn]");
  await turn.focus();
  await page.keyboard.press("ArrowRight");
  assert.equal(await turn.inputValue(), "5");
});
