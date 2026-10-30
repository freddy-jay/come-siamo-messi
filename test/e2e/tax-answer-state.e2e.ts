// Una sola visita per lingua: la risposta in grande segue l'intera sequenza della ricerca,
// anche quando il cambio di tema ridisegna la pagina. Il riquadro piccolo da solo non basta.
import assert from "node:assert/strict";
import { LANGS, check, settle, startE2E } from "./harness.ts";

const run = await startE2E();

for (const lang of LANGS) {
  check(run, "TAS-31", `la risposta in grande segue reddito, errori, campo vuoto e tema (${lang})`, async ({ open }) => {
    const page = await open("/le-mie-tasse", { lang, width: 1280, theme: "light" });
    const field = page.locator("#tax-search-amount");
    const card = page.locator("#fascia");
    const headline = card.locator(".playground-answer");
    const value = card.locator('[data-lead="tax-class-value"]');
    const label = card.locator('[data-lead="tax-class-label"]');
    const note = card.locator('[data-lead="tax-class-note"]');
    const normalized = (text: string): string => text.replaceAll("\u00a0", " ");
    const expected = (amount: number): string =>
      lang === "it"
        ? `${new Intl.NumberFormat("it-IT", { useGrouping: "always" }).format(amount)} €`
        : `€${new Intl.NumberFormat("en-GB", { useGrouping: "always" }).format(amount)}`;
    assert.equal(normalized(await value.innerText()), expected(5341));
    assert.match(await label.innerText(), lang === "it" ? /Esempio.*anno d’imposta 2024/ : /Example.*tax year 2024/);

    await field.fill("30000");
    await field.press("Enter");
    assert.equal(normalized(await value.innerText()), expected(5341));
    await field.fill("0");
    await page.waitForFunction(() => document.querySelector("#tax-search-result .income-search-title")?.textContent.includes("«zero»"));
    assert.equal(normalized(await value.innerText()), expected(0), "la cifra grande deve seguire la classe zero");
    assert.match(await label.innerText(), /«zero»/);
    assert.match(await label.innerText(), /2024/);
    assert.doesNotMatch(await headline.innerText(), /30[.,]000|5[.,]341/);

    await page.locator(".theme-switch-header").click();
    await settle(page);
    assert.equal(await page.locator("html").getAttribute("data-theme"), "dark");
    assert.equal(normalized(await value.innerText()), expected(0), "il tema non ripristina l'esempio");
    assert.match(await label.innerText(), /«zero»/);

    await field.fill("abc");
    await field.press("Enter");
    assert.equal(await field.getAttribute("aria-invalid"), "true");
    assert.equal(await headline.isVisible(), false, "nessuna vecchia risposta accanto all'errore");
    assert.equal(await value.textContent(), "");
    assert.equal(await note.textContent(), "");
    await page.locator(".theme-switch-header").click();
    await settle(page);
    assert.equal(await headline.isVisible(), false, "il tema non ripristina una risposta non valida");

    await field.fill("");
    await field.press("Enter");
    assert.equal(await field.getAttribute("aria-invalid"), "false");
    assert.equal(await headline.isVisible(), false, "svuotare non ripristina l'esempio iniziale");
    assert.equal(await value.textContent(), "");
    assert.match(await page.locator("#tax-search-result").innerText(), lang === "it" ? /^Scrivi un reddito/ : /^Type an annual total income/);

    await field.fill("35001");
    await field.press("Enter");
    assert.equal(await headline.isVisible(), true);
    assert.equal(normalized(await value.innerText()), expected(7330));
    assert.match(await label.innerText(), /«da 35\.000 a 40\.000»/);
    assert.match(await note.innerText(), lang === "it" ? /calcolo del portale/ : /portal calculation/);
    assert.doesNotMatch(await headline.innerText(), /30[.,]000|5[.,]341/);
    assert.equal(new URL(page.url()).search, "", "il reddito non entra nell'indirizzo");
  });
}
