// Controlli della pagina /comuni (docs/comportamento-atteso.md, «Comuni»): apertura, ricerca,
// interruttori e il vuoto della serie, in italiano e in inglese.
import assert from "node:assert/strict";
import { LANGS, check, startE2E } from "./harness.ts";

const run = await startE2E();

const text = (value: string | null): string => (value ?? "").replace(/\s+/g, " ").trim();

for (const lang of LANGS) {
  const path = "/comuni";

  check(run, "COM-01", `${path} (${lang}): la domanda del menu e la frase con anno, miliardi ed euro per residente, già nell'HTML`, async ({ open }) => {
    const page = await open(path, { lang, width: 390, javaScript: false });
    assert.equal(text(await page.locator("main h1").textContent()), lang === "it" ? "Quanto spende il mio comune?" : "How much does my municipality spend?");
    const lead = text(await page.locator("#comuni-intro-answer").textContent());
    assert.match(lead, /20\d\d/);
    assert.match(lead, lang === "it" ? /miliardi di euro .*euro per residente/ : /billion .*per resident/);
  });

  check(run, "COM-02", `${path} (${lang}): cinque pile che fanno 100 con le cifre stampate, la più alta in primario`, async ({ open }) => {
    const page = await open(path, { lang, width: 390 });
    const values = await page.locator(".coin-stacks .coin-count").allTextContents();
    assert.equal(values.length, 5);
    const numbers = values.map(value => Number((/(\d+)[,.](\d)/.exec(value) ?? []).slice(1, 3).join(".")));
    assert.equal(Math.round(numbers.reduce((sum, value) => sum + value, 0) * 10), 1000);
    assert.equal(Math.max(...numbers), numbers[0]);
    assert.equal(
      await page
        .locator(".coin-stacks .coin-stack")
        .first()
        .evaluate(node => node.classList.contains("is-answer")),
      true
    );
  });

  check(run, "COM-03", `${path} (${lang}): cercare un comune aggiorna barre, scontrino e posto; un nome sconosciuto non cambia nulla`, async ({ open }) => {
    const page = await open(path, { lang, width: 390 });
    const search = page.locator("#comuni-search:enabled");
    await search.fill("Cilavegna (PV)");
    await search.press("Enter");
    await page.locator('[data-lead="comuni-pair-name-1"]', { hasText: "Cilavegna" }).waitFor();
    await page.locator('[data-lead="comuni-receipt-head"]', { hasText: /CILAVEGNA|Cilavegna/i }).waitFor();
    assert.match(text(await page.locator('[data-lead="comuni-rank-label"]').textContent()), /Cilavegna/);
    const lines = page.locator(".receipt-line:not([hidden])");
    assert.ok((await lines.count()) <= 13);
    const before = text(await page.locator('[data-lead="comuni-pair-label"]').textContent());
    await search.fill("Xyzzy");
    await search.press("Enter");
    assert.equal(
      text(await page.locator("#comuni-search-status").textContent()),
      lang === "it" ? "Nessun comune con questo nome." : "No municipality with this name."
    );
    assert.equal(text(await page.locator('[data-lead="comuni-pair-label"]').textContent()), before);
  });

  check(run, "COM-04", `${path} (${lang}): «Tutti i pagamenti» e «In totale» cambiano risposta e disegno, non la scala dei mesi`, async ({ open }) => {
    const page = await open(path, { lang, width: 1280 });
    const months = page.locator('[data-lead="comuni-months-value"]');
    const top = page.locator('[data-lead="comuni-months-tick-4"]');
    const [coreValue, coreTop] = [text(await months.textContent()), text(await top.textContent())];
    await page.locator('[data-comuni-scope="all"]').click();
    assert.notEqual(text(await months.textContent()), coreValue);
    assert.equal(text(await top.textContent()), coreTop);
    assert.equal(await page.locator('[data-comuni-scope="all"]').getAttribute("aria-pressed"), "true");
    const rank = page.locator('[data-lead="comuni-rank-value"]');
    const perResident = text(await rank.textContent());
    await page.locator('[data-comuni-measure="abs"]').click();
    assert.notEqual(text(await rank.textContent()), perResident);
  });

  check(run, "COM-05", `${path} (${lang}): l'anno senza tutte le regioni resta un vuoto, detto nella nota e nella tabella`, async ({ open }) => {
    const page = await open(path, { lang, width: 1280 });
    const note = text(await page.locator('[data-lead="comuni-history-note"]').textContent());
    assert.match(note, lang === "it" ? /Il 2023 manca per tutta l’Italia/ : /2023 is missing for all of Italy/);
    await page.locator("#storia details").evaluate(node => {
      if (node instanceof HTMLDetailsElement) node.open = true;
    });
    const row = page.locator('[data-comuni-table="history"] tr', { hasText: "2023" });
    assert.match(text(await row.textContent()), lang === "it" ? /incompleto/ : /incomplete/);
  });

  check(run, "COM-06", `${path} (${lang}): mai «ha speso», mai un comune detto migliore o peggiore`, async ({ open }) => {
    const page = await open(path, { lang, width: 390 });
    const body = text(await page.locator("main").innerText());
    assert.doesNotMatch(body, lang === "it" ? /ha speso|hanno speso|migliore|peggiore/i : /\bspent\b|\bbetter\b|\bworse\b/i);
  });
}
