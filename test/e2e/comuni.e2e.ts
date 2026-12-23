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
    const values = await page.locator("#destinazioni .coin-stacks .coin-count").allTextContents();
    assert.equal(values.length, 5);
    const numbers = values.map(value => Number((/(\d+)[,.](\d)/.exec(value) ?? []).slice(1, 3).join(".")));
    assert.equal(Math.round(numbers.reduce((sum, value) => sum + value, 0) * 10), 1000);
    assert.equal(Math.max(...numbers), numbers[0]);
    assert.equal(
      await page
        .locator("#destinazioni .coin-stacks .coin-stack")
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

  check(run, "COM-04", `${path} (${lang}): «In totale» cambia risposta e disegno del posto`, async ({ open }) => {
    const page = await open(path, { lang, width: 1280 });
    const rank = page.locator('[data-lead="comuni-rank-value"]');
    const perResident = text(await rank.textContent());
    await page.locator('[data-comuni-measure="abs"]').click();
    assert.notEqual(text(await rank.textContent()), perResident);
  });

  check(run, "COM-05", `${path} (${lang}): la serie ha tutti gli anni con gli stessi comuni, e il titolo nomina la regione tolta`, async ({ open }) => {
    const page = await open(path, { lang, width: 1280 });
    const title = text(await page.locator('[data-lead="comuni-history-title"]').textContent());
    assert.match(title, lang === "it" ? /Sardegna esclusa$/ : /excluding Sardegna$/);
    const note = text(await page.locator('[data-lead="comuni-history-note"]').textContent());
    assert.match(note, lang === "it" ? /nel 2023 i suoi dati mancano/ : /its data for 2023 is missing/);
    await page.locator("#storia details").evaluate(node => {
      if (node instanceof HTMLDetailsElement) node.open = true;
    });
    const row = page.locator('[data-comuni-table="history"] tr', { hasText: "2023" });
    assert.doesNotMatch(text(await row.textContent()), /n\.d\.|n\/a|incomplet/);
  });

  check(run, "COM-07", `${path} (${lang}): l'istogramma di tutti i comuni segna la fascia del comune, poi i comuni della sua grandezza`, async ({ open }) => {
    const page = await open(path, { lang, width: 390 });
    await page.locator('[data-comuni-table="all"] table').waitFor({ state: "attached" });
    const chosen = page.locator(".comuni-histogram-columns > li.is-answer");
    assert.equal(await chosen.count(), 1);
    assert.match(text(await chosen.locator(".comuni-histogram-mark").textContent()), /Roma/);
    assert.match(text(await page.locator(".comuni-histogram-columns > li:last-child span").textContent()), lang === "it" ? /e più$/ : /and over$/);
    assert.match(text(await page.locator("#comuni-rank-unit").textContent()), lang === "it" ? /500\.000 residenti o più/ : /500,000 residents or more/);
    assert.equal(await page.locator("#comuni-rank-list .rank-bar.is-answer").count(), 1);
    await page.locator('[data-comuni-measure="abs"]').click();
    assert.doesNotMatch(text(await page.locator(".comuni-histogram-columns").innerText()), /e più|and over/, "in totale nessuna fascia aperta");
  });

  check(run, "COM-08", `${path} (${lang}): i suggerimenti partono dai comuni più grandi, si toccano e portano alla risposta`, async ({ open }) => {
    const page = await open(path, { lang, width: 390 });
    const search = page.locator("#comuni-search:enabled");
    await search.click();
    await search.pressSequentially("mil");
    const options = page.locator("#comuni-search-list [role=option]");
    await options.first().waitFor();
    assert.equal(text(await options.first().textContent()), "Milano (MI)");
    assert.ok((await options.count()) <= 5);
    for (const option of await options.all()) assert.ok(((await option.boundingBox())?.height ?? 0) >= 44, "riga da toccare");
    // Le righe si vedono tutte: la scheda non taglia la lista.
    assert.equal(
      await options.last().evaluate(node => {
        const box = node.getBoundingClientRect();
        return document.elementFromPoint(box.left + box.width / 2, box.bottom - 4) === node;
      }),
      true
    );
    await options.first().click();
    await page.locator('[data-lead="comuni-pair-name-1"]', { hasText: "Milano" }).waitFor();
    assert.equal(await search.inputValue(), "Milano (MI)");
    assert.equal(await page.locator("#comuni-search-list").isHidden(), true);
    await search.fill("tor");
    await options.first().waitFor();
    // Tastiera chiusa e campo toccato di nuovo: i nomi tornano.
    await search.blur();
    await options.first().waitFor({ state: "hidden" });
    await search.click();
    await options.first().waitFor();
    await search.press("ArrowDown");
    assert.equal(await search.getAttribute("aria-activedescendant"), "comuni-search-option-0");
    await search.press("Enter");
    await page.locator('[data-lead="comuni-pair-name-1"]', { hasText: "Torino" }).waitFor();
  });

  check(run, "COM-09", `${path} (${lang}): otto domande, nessuna sui mesi, e «Altri beni immobili» con un nome che si capisce`, async ({ open }) => {
    const page = await open(path, { lang, width: 390 });
    assert.equal(await page.locator(".thread-question").count(), 8);
    assert.match(text(await page.locator(".thread-question").last().textContent()), lang === "it" ? /8 di 8$/ : /8 of 8$/);
    const search = page.locator("#comuni-search:enabled");
    await search.fill("Modena (MO)");
    await search.press("Enter");
    await page.locator('[data-lead="comuni-receipt-head"]', { hasText: /Modena/i }).waitFor();
    assert.match(text(await page.locator("#voci").innerText()), lang === "it" ? /Altre opere e edifici/ : /Other works and buildings/);
  });

  check(run, "COM-10", `${path} (${lang}): lo scontrino ha accanto a ogni voce la mediana dei comuni della stessa grandezza`, async ({ open }) => {
    const page = await open(path, { lang, width: 390 });
    const key = page.locator('[data-lead="comuni-receipt-key"]');
    assert.match(text(await key.textContent()), lang === "it" ? /6 comuni con 500\.000 residenti o più$/ : /6 municipalities with 500,000 residents or more$/);
    const search = page.locator("#comuni-search:enabled");
    await search.fill("Cilavegna (PV)");
    await search.press("Enter");
    await page.locator('[data-lead="comuni-receipt-head"]', { hasText: /Cilavegna/i }).waitFor();
    assert.match(text(await key.textContent()), lang === "it" ? /da 5\.000 a 20\.000 residenti$/ : /5,000 to 20,000 residents$/);
    const lines = page.locator(".receipt-line:not([hidden]):not(.is-rest)");
    for (const line of await lines.all()) {
      assert.match(text(await line.locator(".receipt-amount").textContent()), lang === "it" ? /^simili [\d.,]+.€$/ : /^similar €[\d.,]+$/);
      // Il segno sta dentro lo scontrino, alla stessa scala della barra.
      const [mark, box] = [await line.locator(".receipt-peer").boundingBox(), await line.boundingBox()];
      assert.ok(mark !== null && box !== null && mark.x >= box.x - 1 && mark.x + mark.width <= box.x + box.width + 1);
    }
  });

  check(
    run,
    "COM-11",
    `${path} (${lang}): da dove vengono i soldi: le pile fanno 100, la fonte più alta nella risposta, e cambiano con il comune`,
    async ({ open }) => {
      const page = await open(path, { lang, width: 390 });
      const values = page.locator("#incassi .coin-stack:not(.is-absent) .coin-count");
      const read = async (): Promise<readonly number[]> =>
        (await values.allTextContents()).map(value => Number((/(\d+)[,.](\d)/.exec(value) ?? []).slice(1, 3).join(".")));
      const search = page.locator("#comuni-search:enabled");
      // A Roma la fonte più alta sono le tasse locali, a Bolzano la provincia autonoma e gli altri enti. A San Sosti
      // quasi tutto è ancora da classificare.
      for (const [query, first, piles] of [
        ["Roma (RM)", lang === "it" ? "Tasse locali" : "Local taxes", 6],
        ["Bolzano/Bozen (BZ)", lang === "it" ? "Regioni e altri enti" : "Regions and other bodies", 5],
        ["San Sosti (CS)", lang === "it" ? "Da classificare" : "Not yet classified", 6]
      ] as const) {
        await search.fill(query);
        await search.press("Enter");
        await page.locator("#incassi .coin-stack.is-answer .coin-name", { hasText: first }).waitFor();
        assert.match(text(await page.locator('[data-lead="comuni-income-label"]').textContent()), new RegExp(`^${query.replace(/[ /].*/, "")}`));
        const numbers = await read();
        assert.equal(numbers.length, piles, "la pila dei prestiti solo per chi ne ha presi");
        assert.equal(Math.round(numbers.reduce((sum, value) => sum + value, 0) * 10), 1000);
        assert.equal(Math.max(...numbers.slice(0, -1)), numbers[0]);
        assert.equal(text(await page.locator('[data-lead="comuni-income-value"]').textContent()), text(await values.first().textContent()));
      }
      assert.match(text(await page.locator('[data-comuni-table="income"]').textContent()), lang === "it" ? /Prestiti/ : /Loans/);
      assert.equal(await page.locator('a[data-comuni-csv="income"]').getAttribute("download"), "comune-078128-incassi-2025.csv");
    }
  );

  check(run, "COM-12", `${path} (${lang}): la ruota ha un raggio per ogni comune vicino, cambia con il comune e sta in una schermata`, async ({ open }) => {
    const page = await open(path, { lang, width: 390 });
    const wheel = page.locator("#comuni-wheel svg");
    await wheel.waitFor();
    assert.match(
      text(await page.locator('[data-lead="comuni-near-label"]').textContent()),
      lang === "it" ? /comune di Roma, per esempio/ : /municipality of Roma, for example/
    );
    assert.equal(await wheel.locator(".wheel-spoke.is-chosen").count(), 1);
    assert.ok((await wheel.locator(".wheel-spoke").count()) > 15);
    const search = page.locator("#comuni-search:enabled");
    await search.fill("Cilavegna (PV)");
    await search.press("Enter");
    await wheel.locator(".wheel-name.is-chosen", { hasText: "Cilavegna" }).waitFor();
    assert.equal(await wheel.locator(".wheel-ring").count(), 1);
    const names = await wheel.locator(".wheel-name").allTextContents();
    assert.ok(names.some(name => name.startsWith("Vigevano")));
    // Nessun nome esce dalla scheda.
    const card = await page.locator("#vicini .analysis-card").boundingBox();
    for (const name of await wheel.locator(".wheel-name").all()) {
      const box = await name.boundingBox();
      assert.ok(card !== null && box !== null && box.x >= card.x && box.x + box.width <= card.x + card.width);
    }
    assert.equal(await page.locator('a[data-comuni-csv="near"]').getAttribute("download"), "comune-018050-vicini-2025.csv");
    // Modena confina con tredici comuni: nessuno sparisce.
    await search.fill("Modena (MO)");
    await search.press("Enter");
    await wheel.locator(".wheel-name.is-chosen", { hasText: "Modena" }).waitFor();
    assert.equal(await wheel.locator(".wheel-spoke").count(), 14);
    assert.equal(await page.locator("#comuni-wheel-list li").count(), 14);
    assert.equal(text(await page.locator('[data-lead="comuni-near-value"]').textContent()), lang === "it" ? "tutti i 13 vicini" : "all 13 neighbours");
    // Un'isola non ha vicini: la scheda lo dice e non disegna.
    await search.fill("Lampedusa e Linosa (AG)");
    await search.press("Enter");
    await page.locator('[data-lead="comuni-near-label"]', { hasText: "Lampedusa" }).waitFor();
    assert.equal(await page.locator("#vicini .step-visual").isVisible(), false);
  });

  check(run, "COM-13", `${path} (${lang}): la mappa della fonte più alta segna il comune scelto e dice in quanti altri è così`, async ({ open }) => {
    const page = await open(path, { lang, width: 390 });
    const [value, mark] = [page.locator('[data-lead="comuni-top-value"]'), page.locator("#comuni-map-mark")];
    const count = async (key: string): Promise<string> => text(await page.locator(`[data-lead="comuni-top-${key}-count"]`).textContent());
    await mark.waitFor({ state: "attached" });
    assert.match(text(await mark.textContent()), /Roma/);
    assert.ok(text(await value.textContent()).startsWith(await count("taxes")));
    await page.locator("#fonti").scrollIntoViewIfNeeded();
    const image = page.locator("#fonti .relief-image.is-light");
    await image.evaluate(async node => {
      if (node instanceof HTMLImageElement) await node.decode();
    });
    const search = page.locator("#comuni-search:enabled");
    await search.fill("Bolzano/Bozen (BZ)");
    await search.press("Enter");
    await page.locator("#comuni-map-mark", { hasText: "Bolzano" }).waitFor({ state: "attached" });
    assert.ok(text(await value.textContent()).startsWith(await count("regions")));
    // Una misura sola: dopo la scelta la pagina scorre ancora, e due misure di seguito vedrebbero due punti diversi.
    const [box, map] = await page.evaluate(() =>
      ["#comuni-map-mark", "#fonti .relief-image.is-light"].map(selector => {
        const rect = document.querySelector(selector)?.getBoundingClientRect();
        return rect === undefined ? null : { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
      })
    );
    assert.ok(box && map && box.x >= map.x && box.x + box.width <= map.x + map.width && box.y >= map.y && box.y < map.y + map.height / 5);
  });

  check(run, "COM-06", `${path} (${lang}): mai «ha speso», mai un comune detto migliore o peggiore`, async ({ open }) => {
    const page = await open(path, { lang, width: 390 });
    const body = text(await page.locator("main").innerText());
    assert.doesNotMatch(body, lang === "it" ? /ha speso|hanno speso|migliore|peggiore/i : /\bspent\b|\bbetter\b|\bworse\b/i);
  });
}
