// Una sola visita per lingua: il risultato della ricerca segue l'intera sequenza (reddito, errore,
// campo vuoto), anche quando il cambio di tema ridisegna la pagina. La scheda non ha un esempio in
// grande: si apre con il campo, e l'invito dice che il reddito scritto resta nella pagina.
import assert from "node:assert/strict";
import { LANGS, check, settle, startE2E } from "./harness.ts";

const run = await startE2E();

for (const lang of LANGS) {
  check(run, "TAS-31", `il risultato segue reddito, errori, campo vuoto e tema (${lang})`, async ({ open }) => {
    const page = await open("/le-mie-tasse", { lang, width: 1280, theme: "light" });
    const field = page.locator("#tax-search-amount");
    const card = page.locator("#fascia");
    const result = page.locator("#tax-search-result");
    // Il gruppo di cui la cifra è la media sta sopra la cifra (gruppo C, 14 dicembre 2026).
    const label = result.locator(".income-search-label");
    const title = result.locator(".income-search-title");
    const normalized = (text: string): string => text.replaceAll("\u00a0", " ");
    const money = (amount: number): string =>
      lang === "it"
        ? `${new Intl.NumberFormat("it-IT", { useGrouping: "always" }).format(amount)} €`
        : `€${new Intl.NumberFormat("en-GB", { useGrouping: "always" }).format(amount)}`;
    const hint =
      lang === "it"
        ? /^Vedrai l’IRPEF media di chi ha dichiarato un reddito simile.*non viene inviato né salvato\.$/
        : /^You will see the average IRPEF.*not sent or saved\.$/;
    assert.equal(await card.locator(".playground-answer").count(), 0, "nessun esempio in grande");
    assert.match(normalized(await result.innerText()), hint);

    await field.fill("30000");
    await field.press("Enter");
    assert.match(normalized(await label.innerText()), lang === "it" ? /tra 29\.000 e 35\.000 euro/ : /between 29,000 and 35,000 euros/);
    assert.ok(normalized(await result.innerText()).includes(money(5341)), "la media della classe");
    await field.fill("0");
    await page.waitForFunction(() => document.querySelector("#tax-search-result .income-search-label")?.textContent.includes("zero"));
    assert.ok(normalized(await result.innerText()).includes(money(0)), "il risultato segue la classe zero");
    assert.doesNotMatch(await result.innerText(), /5[.,]341/);

    await page.locator(".theme-switch-header").click();
    await settle(page);
    assert.equal(await page.locator("html").getAttribute("data-theme"), "dark");
    assert.match(await label.innerText(), /zero/, "il tema non toglie il risultato");

    await field.fill("abc");
    await field.press("Enter");
    assert.equal(await field.getAttribute("aria-invalid"), "true");
    assert.equal(await title.count(), 0, "nessuna vecchia risposta accanto all'errore");
    await page.locator(".theme-switch-header").click();
    await settle(page);
    assert.equal(await title.count(), 0, "il tema non ripristina una risposta non valida");

    await field.fill("");
    await field.press("Enter");
    assert.equal(await field.getAttribute("aria-invalid"), "false");
    assert.equal(await title.count(), 0, "svuotare toglie il risultato");
    assert.match(normalized(await result.innerText()), hint);

    await field.fill("35001");
    await field.press("Enter");
    assert.match(normalized(await label.innerText()), lang === "it" ? /tra 35\.000 e 40\.000 euro/ : /between 35,000 and 40,000 euros/);
    assert.ok(normalized(await result.innerText()).includes(money(7330)));
    assert.match(await result.innerText(), lang === "it" ? /non è il calcolo della tua imposta/ : /not the calculation of your tax/);
    assert.equal(new URL(page.url()).search, "", "il reddito non entra nell'indirizzo");
  });
}
