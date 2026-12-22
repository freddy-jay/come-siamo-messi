// Controlli della pagina /italiani-nel-mondo: il rilievo dei paesi, il menu della regione, l'Europa da vicino e il tocco.
import assert from "node:assert/strict";
import { must } from "../../src/site/errors.ts";
import { check, startE2E } from "./harness.ts";
import type { Lang } from "./harness.ts";

const run = await startE2E();
const LANG_LIST = ["it", "en"] as const satisfies readonly Lang[];
const DRAWN = '[data-world-map][data-relief="ready"]';

for (const lang of LANG_LIST) {
  check(run, "MON-01", `/italiani-nel-mondo (${lang}): risposta, nomi e immagine nell'HTML servito, poi il disegno`, async ({ open }) => {
    const page = await open("/italiani-nel-mondo", { lang });
    const served = await page.evaluate(async () => {
      const html = await (await fetch(location.pathname, { cache: "no-store" })).text();
      const parsed = new DOMParser().parseFromString(html, "text/html");
      return {
        answer: parsed.querySelector("#mondo-answer")?.textContent.trim() ?? "",
        images: parsed.querySelectorAll("[data-world-map] img").length,
        names: parsed.querySelector("[data-world-map]")?.textContent ?? ""
      };
    });
    assert.match(served.answer, lang === "it" ? /6\.603\.579/ : /6,603,579/);
    assert.ok(served.images > 0, "l'immagine nell'HTML servito");
    assert.match(served.names, lang === "it" ? /Germania/ : /Germany/);
    await page.locator(DRAWN).waitFor();
  });
}

check(run, "MON-02", "/italiani-nel-mondo: la regione scelta cambia rilievo, frase e tabella, e sta nell'indirizzo", async ({ open }) => {
  const page = await open("/italiani-nel-mondo");
  await page.locator(DRAWN).waitFor();
  const pick = page.locator('[data-lead="abroad-pick"]');
  const key = page.locator('[data-lead="abroad-key"]');
  const before = [await pick.textContent(), await key.textContent()];
  await page.locator("#abroad-region").selectOption("Veneto");
  assert.match((await pick.textContent()) ?? "", /^Veneto: .*Brasile/);
  assert.notEqual(await key.textContent(), before[1]);
  assert.match((await page.locator(".scroll-table-caption").first().textContent()) ?? "", /Veneto/);
  assert.equal(new URL(page.url()).searchParams.get("regione"), "Veneto");
  await page.locator("#abroad-region").selectOption("");
  assert.deepEqual([await pick.textContent(), await key.textContent()], before);
  assert.equal(new URL(page.url()).searchParams.get("regione"), null);
  const linked = await open("/italiani-nel-mondo?regione=Sicilia");
  await linked.locator(DRAWN).waitFor();
  assert.equal(await linked.locator("#abroad-region").inputValue(), "Sicilia");
  assert.match((await linked.locator('[data-lead="abroad-pick"]').textContent()) ?? "", /^Sicilia: .*Germania/);
});

check(run, "MON-03", "/italiani-nel-mondo: un tocco legge il paese, il secondo e il mare lo spengono, i pulsanti girano la carta", async ({ open }) => {
  const page = await open("/italiani-nel-mondo?vista=europa", { width: 1280, height: 900 });
  await page.locator(DRAWN).waitFor();
  const canvas = page.locator(".relief-canvas");
  const readout = page.locator("[data-relief-readout]");
  const empty = await readout.textContent();
  const box = must(await canvas.boundingBox(), "il riquadro della mappa");
  const name = must(await page.locator('[data-country="FR"]').boundingBox(), "il nome della Francia");
  const france = { x: name.x + name.width / 2 - box.x, y: name.y + name.height / 2 - box.y };
  await canvas.click({ position: france });
  assert.match((await readout.textContent()) ?? "", /^Francia: 475\.733/);
  await canvas.click({ position: france });
  assert.equal(await readout.textContent(), empty);
  await canvas.click({ position: { x: 8, y: box.height - 8 } });
  assert.equal(await readout.textContent(), empty);
  const before = await canvas.screenshot();
  await page.locator('[data-relief-turn="right"]').focus();
  await page.keyboard.press("Enter");
  await page.waitForTimeout(900);
  assert.notDeepEqual(await canvas.screenshot(), before, "il pulsante gira la carta");
});

check(run, "MON-04", "/italiani-nel-mondo: «Europa» mostra i paesi europei da vicino, «Mondo» torna indietro", async ({ open }) => {
  const page = await open("/italiani-nel-mondo");
  await page.locator(DRAWN).waitFor();
  const pick = page.locator('[data-lead="abroad-pick"]');
  await page.locator('[data-world-view="europe"]').click();
  assert.equal(await page.locator('[data-world-view="europe"]').getAttribute("aria-pressed"), "true");
  assert.equal(new URL(page.url()).searchParams.get("vista"), "europa");
  assert.match((await pick.textContent()) ?? "", /Germania, 851\.409/);
  await page.locator('[data-country="AR"]').waitFor({ state: "detached" });
  await page.locator('[data-country="FR"]').waitFor();
  await page.locator('[data-world-view="world"]').click();
  assert.equal(new URL(page.url()).searchParams.get("vista"), null);
  assert.match((await pick.textContent()) ?? "", /Argentina/);
  await page.locator('[data-country="AR"]').waitFor();
});

check(run, "MON-05", "/italiani-nel-mondo: senza le forme dei paesi resta l'immagine, e la pagina lo dice", async ({ open }) => {
  const page = await open("/italiani-nel-mondo");
  await page.route("**/data/world-shapes.json", route => route.abort());
  await page.reload();
  await page.getByText("I dati non sono arrivati").waitFor();
  assert.equal(await page.locator(".relief-image.is-light").isVisible(), true);
  await page.unroute("**/data/world-shapes.json");
});
