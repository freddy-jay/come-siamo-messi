// La scheda leggera di D38 «Un grafico, un messaggio» (docs/comportamento-atteso.md, «Schede leggere»):
// un solo «Dettagli, metodo e fonte» per scheda (SITO-76), al massimo 675 px a 390 (SITO-77), nessuna
// legenda (SITO-78), il commutatore dei valori solo nell'apertura (SITO-79), la cifra della risposta
// che segue l'anno scelto sul grafico (SITO-80), la riga di un elenco che si tocca e apre il suo
// dettaglio (SITO-81); e l'indirizzo profondo che apre una scheda spostata in «Altre domande» (SITO-75).
import assert from "node:assert/strict";
import type { Page } from "playwright";
import { SITE_PAGES, check, settle, startCompare, startE2E } from "./harness.ts";

const run = await startE2E();

const LIGHT = "main article.playground-light";

// Le domande spostate in «Altre domande su …» (details.page-detail) restano schede: si aprono
// prima di misurare, e i «Dettagli» delle schede restano chiusi.
async function openMoreQuestions(page: Page): Promise<void> {
  await page.evaluate(() => {
    for (const details of document.querySelectorAll("main details.page-detail")) if (details instanceof HTMLDetailsElement) details.open = true;
  });
  await page.waitForTimeout(50);
  await settle(page);
}

// ─── SITO-76: un solo «Dettagli, metodo e fonte» per scheda ──────────────────────────────────

for (const entry of SITE_PAGES) {
  for (const lang of ["it", "en"] as const) {
    check(run, "SITO-76", `${entry.path} (${lang}): ogni scheda leggera ha un solo «Dettagli, metodo e fonte» e nessun altro dettaglio`, async ({ open }) => {
      const page = await open(entry.path, { lang, width: 390, height: 844 });
      await openMoreQuestions(page);
      const problems = await page.evaluate(
        ({ selector, label }) =>
          [...document.querySelectorAll(selector)].flatMap(card => {
            const name = card.id === "" ? (card.querySelector("h2")?.textContent ?? "scheda").trim().slice(0, 40) : card.id;
            const own = [...card.querySelectorAll("details")];
            const details = own.filter(item => item.classList.contains("card-details"));
            const others = own.filter(item => !item.classList.contains("card-details") && item.closest(".card-details") === null);
            const found: string[] = [];
            if (details.length !== 1) found.push(`${name}: ${details.length} «Dettagli»`);
            const summary = (details[0]?.querySelector("summary")?.textContent ?? "").replace(/\s+/g, " ").trim();
            if (details.length === 1 && summary !== label) found.push(`${name}: il dettaglio si chiama «${summary}»`);
            for (const item of others) found.push(`${name}: un altro dettaglio, «${(item.querySelector("summary")?.textContent ?? "").trim().slice(0, 40)}»`);
            return found;
          }),
        { selector: LIGHT, label: lang === "en" ? "Details, method and source" : "Dettagli, metodo e fonte" }
      );
      assert.deepEqual(problems, []);
    });
  }
}

// ─── SITO-77: una scheda sta in 0,8 schermi del telefono ─────────────────────────────────────

for (const entry of SITE_PAGES) {
  const limit = entry.path === "/regioni" ? 844 : 675;
  check(run, "SITO-77", `${entry.path} a 390 px: ogni scheda leggera, con i dettagli chiusi, è alta al massimo ${limit} px`, async ({ open }) => {
    const page = await open(entry.path, { width: 390, height: 844 });
    await openMoreQuestions(page);
    const tall = await page.evaluate(
      ({ selector, max }) =>
        [...document.querySelectorAll(selector)]
          .map(card => ({
            name: card.id === "" ? (card.querySelector("h2")?.textContent ?? "scheda").trim().slice(0, 40) : card.id,
            height: card.getBoundingClientRect().height
          }))
          .filter(card => card.height > max + 0.5)
          .map(card => `${card.name}: ${Math.round(card.height)} px`),
      { selector: LIGHT, max: limit }
    );
    assert.deepEqual(tall, []);
  });
}

// ─── SITO-78: nessuna legenda ────────────────────────────────────────────────────────────────

// Eseguita nella pagina: le legende HTML visibili e le legende ECharts accese nelle schede leggere.
function legendsIn(selector: string): string[] {
  const found: string[] = [];
  const library: unknown = Reflect.get(window, "echarts");
  const instanceOf = (node: Element): unknown => {
    if (typeof library !== "object" || library === null || !("getInstanceByDom" in library) || typeof library.getInstanceByDom !== "function") return null;
    const read: unknown = Reflect.apply(library.getInstanceByDom, library, [node]);
    return read;
  };
  for (const card of document.querySelectorAll(selector)) {
    const name = card.id === "" ? (card.querySelector("h2")?.textContent ?? "scheda").trim().slice(0, 40) : card.id;
    for (const element of card.querySelectorAll("[class*='legend']")) {
      if (
        element.closest(".card-details") === null &&
        element.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
        element.getBoundingClientRect().height > 0
      )
        found.push(`${name}: legenda HTML ${element.tagName.toLowerCase()}.${[...element.classList].join(".")}`);
    }
    for (const node of card.querySelectorAll("[_echarts_instance_]")) {
      if (node.closest(".card-details") !== null) continue;
      const instance = instanceOf(node);
      if (typeof instance !== "object" || instance === null || !("getOption" in instance) || typeof instance.getOption !== "function") continue;
      const option: unknown = Reflect.apply(instance.getOption, instance, []);
      const legends: unknown = typeof option === "object" && option !== null && "legend" in option ? option.legend : null;
      const list: readonly unknown[] = Array.isArray(legends) ? legends : [];
      for (const legend of list) {
        if (typeof legend !== "object" || legend === null) continue;
        const shown = !("show" in legend) || legend.show !== false;
        const data: unknown = "data" in legend ? legend.data : [];
        if (shown && Array.isArray(data) && data.length > 0) found.push(`${name}: legenda ECharts con ${data.length} voci`);
      }
    }
  }
  return found;
}

for (const entry of SITE_PAGES) {
  check(run, "SITO-78", `${entry.path}: nessuna scheda leggera ha una legenda (le etichette stanno sul grafico)`, async ({ open }) => {
    const page = await open(entry.path, { width: 1280, height: 800 });
    await openMoreQuestions(page);
    assert.deepEqual(await page.evaluate(legendsIn, LIGHT), []);
  });
}

// ─── SITO-79: il commutatore dei valori una volta sola, nell'apertura ────────────────────────

for (const entry of SITE_PAGES) {
  check(run, "SITO-79", `${entry.path}: «Come pubblicato / Rivalutato a oggi» c'è al massimo una volta, nell'apertura, mai nelle schede`, async ({ open }) => {
    const page = await open(entry.path, { width: 1280, height: 800 });
    await openMoreQuestions(page);
    const report = await page.evaluate(() => {
      // Il commutatore della pagina (#value-mode-switch, .value-switch) e quello di scheda di prima (.euro-switch).
      const switches = [...document.querySelectorAll("main :is(.value-switch, .euro-switch)")];
      return {
        total: switches.length,
        inCards: switches.filter(element => element.closest("article") !== null).length,
        // Sulla home A2 il commutatore sta nei dettagli della scheda scura «È sempre stato così?»: è la sola
        // serie in euro su più anni della pagina, le altre domande dicono solo l'ultimo rendiconto.
        inOpener: switches.filter(element => element.closest(".section-heading, #sempre-cosi") !== null).length
      };
    });
    if (entry.path !== "/") assert.equal(report.inCards, 0, "nessun commutatore dentro una scheda");
    assert.ok(report.total <= 1, `${report.total} commutatori nella pagina`);
    assert.equal(report.inOpener, report.total, "il commutatore sta nell'apertura");
  });
}

// DEB-15 verifica che il debito A2 non rivaluta; DEB-12 verifica le righe native
// espandibili dei detentori. Non ripetiamo qui i controlli del vecchio playground.

// Il grafico del debito seleziona l'anno; la frase editoriale continua a descrivere l'intera serie.
check(run, "SITO-80", "/debito-pubblico: la tastiera sceglie un anno sui due grafici senza riscrivere la risposta della scheda", async ({ open }) => {
  const page = await open("/debito-pubblico", { width: 390, height: 844 });
  const story = page.locator('[data-lead="debt-history-value"]');
  const narrative = await story.innerText();
  for (const id of ["#debt-history-ratio", "#debt-interest-pa"]) {
    const chart = page.locator(id);
    await chart.scrollIntoViewIfNeeded();
    await chart.locator("svg").first().waitFor();
    const before = Number(await chart.getAttribute("aria-valuenow"));
    await chart.focus();
    await chart.press("ArrowLeft");
    await settle(page);
    assert.equal(Number(await chart.getAttribute("aria-valuenow")), before - 1, `${id}: la freccia sposta l'anno`);
    assert.match((await chart.getAttribute("aria-valuetext")) ?? "", new RegExp(`^${before - 1}:`));
    assert.equal(await story.innerText(), narrative, "la risposta continua a descrivere la serie intera");
  }
});

// /ricchezza sul modello A2: la risposta della seconda domanda segue l'anno scelto sulla linea.
check(run, "SITO-80", "/ricchezza a 390 px: scegliendo un anno sulla linea della seconda domanda, la risposta passa a quell'anno", async ({ open }) => {
  const page = await open("/ricchezza", { width: 390, height: 844 });
  const card = page.locator("#storia");
  const slider = card.locator("[role=slider]").first();
  const answer = card.locator("[data-playground-answer]").first();
  const beforeAnswer = ((await answer.textContent()) ?? "").replace(/\s+/g, " ");
  await slider.focus();
  await slider.press("ArrowLeft");
  await settle(page);
  const year = /^(\d{4})/.exec((await slider.getAttribute("aria-valuetext")) ?? "")?.[1] ?? "";
  const afterAnswer = ((await answer.textContent()) ?? "").replace(/\s+/g, " ");
  assert.ok(year !== "" && afterAnswer.includes(year), `la risposta dice ${year}: «${afterAnswer}»`);
  assert.notEqual(afterAnswer, beforeAnswer, "la risposta cambia");
});

// ─── SITO-75: l'indirizzo profondo apre anche una scheda spostata in «Altre domande» ─────────

const MOVED_CARDS = [
  ["/debito-pubblico", "instruments", "debt-instruments"],
  ["/debito-pubblico", "maturity", "debt-maturity"]
] as const;

for (const [path, scene, id] of MOVED_CARDS) {
  check(run, "SITO-75", `${path}?scene=${scene} a 390 px apre «Altre domande» e porta alla scheda #${id}`, async ({ open }) => {
    const page = await open(`${path}?scene=${scene}`, { width: 390, height: 844 });
    const card = page.locator(`#${id}`);
    // La pagina tiene la scheda in cima mentre le schede sopra finiscono di disegnarsi
    // (holdCardInView, fino a 4 s): si aspetta che ci arrivi, poi si misura.
    await page
      .waitForFunction(
        target => {
          const top = document.getElementById(target)?.getBoundingClientRect().top ?? -1;
          return top >= 0 && top < window.innerHeight / 2;
        },
        id,
        { timeout: 4000 }
      )
      .catch(() => undefined);
    const state = await card.evaluate(element => {
      const disclosure = element.closest("details.page-detail");
      return {
        open: disclosure instanceof HTMLDetailsElement ? disclosure.open : true,
        top: element.getBoundingClientRect().top
      };
    });
    assert.equal(state.open, true, "«Altre domande» è aperto");
    assert.ok(state.top >= 0 && state.top < 844 / 2, `la scheda è in vista (bordo superiore a ${Math.round(state.top)} px)`);
  });
}

// L'indirizzo con un confronto (?da.<chiave>=…&a.<chiave>=…) riapre il grafico con i suoi dettagli aperti e
// il pannello del confronto in vista: il pannello sta lì dentro (D38). Dal modello A2 di /ricchezza (29
// ottobre 2026) nessuna pagina pubblicata ha più «Condividi»: l'indirizzo è quello che il grafico scrive.
check(run, "SITO-75", "/ricchezza: un indirizzo con un confronto apre i dettagli del grafico della seconda domanda col pannello in vista", async ({ open }) => {
  const first = await open("/ricchezza", { width: 1280, height: 800 });
  const card = first.locator("#storia");
  await card
    .locator("details.card-details")
    .first()
    .evaluate(element => {
      if (element instanceof HTMLDetailsElement) element.open = true;
    });
  await startCompare(card);
  await settle(first);
  const copied = new URL(first.url());
  const keys = [...copied.searchParams.keys()];
  assert.ok(keys.some(key => key.startsWith("da.")) && keys.some(key => key.startsWith("a.")), `l'indirizzo porta il confronto: ${copied.search}`);
  const second = await open(`${copied.pathname}${copied.search}`, { width: 1280, height: 800 });
  await settle(second);
  const reopened = second.locator("#storia");
  assert.equal(
    await reopened
      .locator("details.card-details")
      .first()
      .evaluate(element => (element instanceof HTMLDetailsElement ? element.open : null)),
    true,
    "i dettagli del grafico sono aperti"
  );
  const panel = reopened.locator(".timeline-compare").first();
  assert.equal(await panel.isVisible(), true, "il pannello del confronto si vede");
  assert.match((await panel.innerText()).replace(/\s+/g, " "), /\d{4} → \d{4}/, "il pannello dice i due anni");
});

// SITO-81 sul debito A2 è coperto da DEB-12: il dettaglio si apre dentro la riga nativa.
