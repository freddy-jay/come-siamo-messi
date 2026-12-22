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

check(run, "MAP-02", "/mappa-italia: il cursore degli abitanti cambia la frase e sta nell'indirizzo", async ({ open }) => {
  const page = await open("/mappa-italia");
  await page.locator('[data-relief="ready"]').waitFor();
  const answer = page.locator("#mappa-answer");
  const finding = page.locator('[data-lead="map-legend"]');
  const slider = page.locator("[data-map-tenths]");
  const before = [await answer.textContent(), await finding.textContent()];
  await slider.focus();
  for (let step = 0; step < 4; step += 1) await page.keyboard.press("ArrowRight");
  assert.match((await finding.textContent()) ?? "", /^9 abitanti su 10 .*12,1%/);
  assert.equal(new URL(page.url()).searchParams.get("abitanti"), "9");
  await page.keyboard.press("End");
  assert.match((await finding.textContent()) ?? "", /^Tutti .*nessuno/);
  assert.match((await answer.textContent()) ?? "", /56,7%/, "la risposta della pagina segue il cursore");

  const linked = await open("/mappa-italia?abitanti=9");
  await linked.locator('[data-relief="ready"]').waitFor();
  assert.match((await linked.locator('[data-lead="map-legend"]').textContent()) ?? "", /^9 abitanti/);
  assert.equal(await linked.locator("[data-map-tenths]").inputValue(), "9");

  await slider.fill("5");
  assert.equal(new URL(page.url()).searchParams.get("abitanti"), null);
  assert.equal(await finding.textContent(), before[1]);
});

check(run, "MAP-03", "/mappa-italia: un tocco sulla terra dice gli abitanti, sul mare no; i pulsanti girano la carta", async ({ open }) => {
  const page = await open("/mappa-italia", { width: 1280, height: 900 });
  await page.locator('[data-relief="ready"]').waitFor();
  const canvas = page.locator(".relief-canvas");
  const readout = page.locator("[data-relief-readout]");
  const box = must(await canvas.boundingBox(), "il riquadro della mappa");
  await canvas.click({ position: { x: box.width * 0.03, y: box.height * 0.9 } });
  assert.doesNotMatch((await readout.textContent()) ?? "", /\d/, "il mare non ha una cifra");
  await canvas.click({ position: { x: box.width * 0.18, y: box.height * 0.25 } });
  assert.match((await readout.textContent()) ?? "", /\d/, "la terra dice gli abitanti");
  const before = await canvas.screenshot();
  await page.locator('[data-relief-turn="right"]').focus();
  await page.keyboard.press("Enter");
  await page.waitForTimeout(900);
  assert.notDeepEqual(await canvas.screenshot(), before, "il pulsante gira la carta");
});

check(run, "MAP-04", "/mappa-italia: redditi e stipendi cambiano titolo, risposta e lettura, e stanno nell'indirizzo", async ({ open }) => {
  const page = await open("/mappa-italia", { width: 1280, height: 900 });
  await page.locator('[data-relief="ready"]').waitFor();
  const title = page.locator("h1");
  const answer = page.locator("#mappa-answer");
  const before = [await title.textContent(), await answer.textContent()];
  const income = page.locator('[data-map-view="income"][aria-pressed="true"]');
  await page.locator('[data-map-view="income"]').click();
  await income.waitFor();
  assert.equal(new URL(page.url()).searchParams.get("mappa"), "income");
  assert.match((await answer.textContent()) ?? "", /25\.816/);
  assert.notEqual(await title.textContent(), before[0]);
  assert.equal(await page.locator("[data-map-tenths-row]").isVisible(), false);
  const canvas = page.locator(".relief-canvas");
  const box = must(await canvas.boundingBox(), "il riquadro della mappa");
  await canvas.click({ position: { x: box.width * 0.4, y: box.height * 0.3 } });
  const readout = page.locator("[data-relief-readout]");
  assert.match((await readout.textContent()) ?? "", /\([A-Z]{2}\): .*€.*contribuenti/);
  await page.locator('[data-map-view="salary"]').click();
  await page.locator('[data-map-view="salary"][aria-pressed="true"]').waitFor();
  assert.match((await readout.textContent()) ?? "", /dipendenti/, "il comune toccato resta acceso");
  await page.locator('[data-map-view="residents"]').click();
  assert.equal(new URL(page.url()).searchParams.get("mappa"), null);
  assert.deepEqual([await title.textContent(), await answer.textContent()], before);
  const linked = await open("/mappa-italia?mappa=salary");
  await linked.locator('[data-map-view="salary"][aria-pressed="true"]').waitFor();
});

check(run, "MAP-05", "/mappa-italia: senza i redditi la mappa resta sugli abitanti e lo dice", async ({ open }) => {
  const page = await open("/mappa-italia");
  await page.route("**/data/income-map.json", route => route.abort());
  await page.locator('[data-relief="ready"]').waitFor();
  await page.locator('[data-map-view="income"]').click();
  await page.getByText("I redditi dei comuni non sono arrivati").waitFor();
  assert.equal(await page.locator('[data-map-view="residents"]').getAttribute("aria-pressed"), "true");
  await page.unroute("**/data/income-map.json");
  await page.locator('[data-map-view="income"]').click();
  await page.locator('[data-map-view="income"][aria-pressed="true"]').waitFor();
});

check(run, "MAP-06", "/mappa-italia: il comune scritto entra fra le regioni, uno che non c'è viene detto, vuoto torna com'era", async ({ open }) => {
  const page = await open("/mappa-italia");
  const field = page.locator("#map-comune");
  const rows = page.locator("[data-region-rows] li");
  const readout = page.locator("[data-comune-readout]");
  assert.equal(await rows.count(), 20);
  await field.click();
  await field.pressSequentially("monza");
  await page.locator('#map-comuni option[value="Monza (MB)"]').waitFor({ state: "attached" });
  await field.press("Enter");
  await page.locator("[data-region-rows] .is-picked").waitFor();
  assert.equal(await rows.count(), 21);
  assert.match((await readout.textContent()) ?? "", /^Monza \(MB\): .*€/);
  assert.equal(new URL(page.url()).search, "", "il comune non finisce nell'indirizzo");
  await field.fill("zzz");
  await field.press("Enter");
  await page.getByText("Nessun comune comincia con «zzz».").waitFor();
  await field.fill("");
  await page.locator("[data-region-rows] .is-picked").waitFor({ state: "detached" });
  assert.equal(await readout.textContent(), "");
});

for (const lang of LANG_LIST) {
  check(run, "MAP-07", `/mappa-italia (${lang}): la carta di dove non abita nessuno e il reddito per densità`, async ({ open }) => {
    const page = await open("/mappa-italia", { lang });
    assert.equal(await page.locator('[data-lead="map-empty-value"]').textContent(), lang === "it" ? "43,3%" : "43.3%");
    const shown = page.locator("#vuota .relief-image:visible");
    assert.equal(await shown.count(), 1);
    await shown.scrollIntoViewIfNeeded();
    await page.waitForFunction(() =>
      [...document.querySelectorAll("#vuota img")].some(image => image instanceof HTMLImageElement && image.naturalWidth === 994)
    );
    assert.equal(await page.locator("#redditi .chart-panel .rank-bar").count(), 5);
  });
}
