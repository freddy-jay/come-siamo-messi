// HOME-54 e HOME-55: la scomposizione facoltativa sotto la domanda 1 della home, «Quali entrate si sommano
// e come si divide la spesa?», con le due barre (A) e, solo con ?prova=flusso, il diagramma di flusso (B)
// della prova con i lettori. Le cifre attese escono dallo snapshot con il modello della pagina, mai da una
// cifra scritta qui.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import type { Page } from "playwright";
import { budgetFlow } from "../../src/site/budget-flow.ts";
import { must } from "../../src/site/errors.ts";
import { isStateAccountSnapshot } from "../../src/site/types.ts";
import { check, normalizeText, startE2E } from "./harness.ts";

const run = await startE2E();
const parsed: unknown = JSON.parse(await readFile(new URL("../../public/data/state-account.json", import.meta.url), "utf8"));
assert.ok(isStateAccountSnapshot(parsed));
const flow = must(budgetFlow(must(parsed.series.at(-1), "latest account")), "breakdown");

// Le larghezze delle parti di una barra, in % della sua pista.
async function partShares(page: Page, row: number): Promise<readonly number[]> {
  return page
    .locator("#entrate-e-spese .flow-row")
    .nth(row)
    .evaluate(node => {
      const track = node.querySelector(".flow-track");
      if (!(track instanceof HTMLElement)) return [];
      const whole = track.getBoundingClientRect().width;
      return [...track.querySelectorAll(".flow-part")]
        .filter(part => part instanceof HTMLElement && part.offsetParent !== null)
        .map(part => (part.getBoundingClientRect().width / whole) * 100);
    });
}

for (const lang of ["it", "en"] as const) {
  check(run, "HOME-54", `${lang}: la scomposizione si apre, le parti sono larghe quanto gli importi e l'unità cambia solo le scritte`, async ({ open }) => {
    const page = await open("/", { lang, width: 390, height: 844 });
    const more = page.locator("#entrate-e-spese");
    assert.equal(await more.evaluate(node => node instanceof HTMLDetailsElement && node.open), false, "chiusa all'apertura");
    await more.locator(":scope > summary").click();
    const expected = [flow.sources, flow.uses].map(side => side.map(part => part.share));
    for (const [row, shares] of expected.entries()) {
      const drawn = await partShares(page, row);
      assert.equal(drawn.length, shares.length, `riga ${String(row + 1)}: parti`);
      // Un bordo di 2 px separa le parti: mezzo punto di tolleranza su una pista di 326 px.
      drawn.forEach((share, index) => {
        assert.ok(
          Math.abs(share - (shares[index] ?? -1)) < 1,
          `riga ${String(row + 1)}, parte ${String(index + 1)}: ${share.toFixed(2)} invece di ${(shares[index] ?? -1).toFixed(2)}`
        );
      });
    }
    const text = normalizeText(await more.innerText());
    assert.match(text, lang === "it" ? /Le entrate previste, .* spese correnti/ : /Expected revenue, .* current spending/);
    assert.match(text, lang === "it" ? /Da finanziare/ : /To be financed/);
    // L'unità: le larghezze restano, le cifre passano ai miliardi.
    const before = await partShares(page, 0);
    await more.getByRole("button", { name: lang === "it" ? "Miliardi" : "Billions" }).click();
    assert.equal(await more.getByRole("button", { name: lang === "it" ? "Miliardi" : "Billions" }).getAttribute("aria-pressed"), "true");
    assert.deepEqual(await partShares(page, 0), before);
    const keys = normalizeText(await more.locator(".flow-simple .flow-keys").first().innerText());
    assert.match(keys, lang === "it" ? /mld/ : /bn/);
    assert.doesNotMatch(keys, /ogni 100|per 100/);
    // Nessun diagramma di flusso senza il parametro della prova, e nessuno scorrimento orizzontale.
    assert.equal(await page.locator("#budget-flow-sankey, #account-sankey").count(), 0);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    // La tabella dei dettagli ha le stesse parti, più i due totali.
    await more.locator(".flow-details > summary").click();
    assert.equal(await more.locator(".flow-details tbody tr:visible").count(), flow.sources.length + flow.uses.length + 2);
  });

  check(
    run,
    "HOME-55",
    `${lang}: ?prova=flusso mostra il diagramma al posto delle barre, ?prova=barre le barre, sul telefono stretto restano le barre`,
    async ({ open }) => {
      const page = await open("/?prova=flusso", { lang, width: 390, height: 844, reducedMotion: "reduce" });
      const svg = page.locator("#budget-flow-sankey");
      await svg.waitFor({ state: "visible" });
      assert.equal(await page.locator("#entrate-e-spese [data-flow-simple]").isVisible(), false);
      assert.equal(await svg.locator(".flow-ribbon").count(), flow.sources.length + flow.uses.length);
      assert.equal(await svg.locator("animate, animateMotion, circle").count(), 0, "niente flusso animato né puntini");
      const words = normalizeText(
        await svg.evaluate(node =>
          [...node.querySelectorAll("text")]
            .filter(item => getComputedStyle(item).display !== "none")
            .map(item => item.textContent)
            .join(" ")
        )
      );
      assert.match(
        words,
        lang === "it" ? /Imposte .*Altre entrate .*Da finanziare .*nuovi prestiti/ : /Taxes .*Other revenue .*To be financed .*new borrowing/
      );
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
      const bars = await open("/?prova=barre", { lang, width: 390, height: 844 });
      assert.equal(await bars.locator("#entrate-e-spese").evaluate(node => node instanceof HTMLDetailsElement && node.open), true);
      assert.equal(await bars.locator("#budget-flow-sankey").count(), 0);
      const narrow = await open("/?prova=flusso", { lang, width: 320, height: 700 });
      await narrow.locator("#entrate-e-spese [data-flow-simple]").waitFor({ state: "visible" });
      assert.equal(await narrow.locator("#budget-flow-sankey").count(), 0);
    }
  );
}
