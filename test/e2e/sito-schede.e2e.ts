// «Tutto il sito», terza parte (docs/comportamento-atteso.md): i grafici a serie storica e le
// schede che li contengono (SITO-42…62, SITO-72). Si provavano su /pensioni, /debito-pubblico e /ricchezza; dal
// modello A2 (29 ottobre 2026) nessuna pagina pubblicata ha più le schede con ?scene= e «Condividi»: i
// controlli del grafico girano sulla linea della quarta domanda di /ricchezza (la mediana dal 2010, «Tutti
// gli anni» e il confronto nei dettagli del grafico, la risposta che segue l'anno), quelli della
// rivalutazione sulla scheda scura della home, l'unica con «Come pubblicato / Rivalutato a oggi».
// Ritirati con il modello A2 di /ricchezza: SITO-48 (nessuna serie in euro con anni fuori dall'indice
// ISTAT e il commutatore), SITO-58 e SITO-59 («Condividi»), le istanze ?scene= di SITO-60. Le pagine hanno ognuna le sue prove in <pagina>.e2e.ts; qui sta quello che il documento
// chiede a ogni scheda. Dalla D38 («Un grafico, un messaggio») la scheda leggera tiene comandi degli
// anni, confronto, tabella, metodo, fonte e Condividi dentro un solo «Dettagli, metodo e fonte», e il
// commutatore «Come pubblicato / Rivalutato a oggi» è uno per pagina, nell'apertura. Ritirate con la
// D38: SITO-56 sulle schede che contano persone («Quanti beneficiari» è tolta) e l'istanza
// ?scene=pensioners di SITO-60.
import assert from "node:assert/strict";
import type { Locator, Page } from "playwright";
import {
  HEIGHTS,
  check,
  normalizeText,
  openAllDetails,
  openPage,
  settle,
  startE2E,
  toConfirm,
  waitForData,
  type Lang,
  toggleEuroSwitch,
  euroSwitchChecked,
  startCompare,
  valueSwitch
} from "./harness.ts";

const run = await startE2E();

type OpenFn = (path: string, options?: Parameters<typeof openPage>[2]) => Promise<Page>;

function sizeFor(width: number): { readonly width: number; readonly height: number } {
  return { width, height: width === 390 ? HEIGHTS[390] : width === 820 ? HEIGHTS[820] : width === 1280 ? HEIGHTS[1280] : HEIGHTS[1440] };
}

// ─── Attrezzi: grafico, anni, confronto ──────────────────────────────────────────────────────

interface ChartYears {
  readonly min: number;
  readonly max: number;
  readonly selected: number;
}

async function chartYears(chart: Locator): Promise<ChartYears> {
  return chart.evaluate(element => ({
    min: Number(element.getAttribute("aria-valuemin")),
    max: Number(element.getAttribute("aria-valuemax")),
    selected: Number(element.getAttribute("aria-valuenow"))
  }));
}

// Dove cade un anno sulla pagina (px), letto dall'istanza ECharts: il clic e il trascinamento
// vanno dati al grafico sul punto vero, non su una stima.
async function pointFor(chart: Locator, year: number): Promise<{ readonly x: number; readonly y: number }> {
  await chart.scrollIntoViewIfNeeded();
  // Un grafico che entra quando arriva in vista (data-reveal, src/site/reveal.ts) resta ritagliato finché
  // non si è scoperto, e la parte ritagliata non riceve il tocco: si aspetta che sia entrato e fermo.
  await chart
    .page()
    .waitForFunction(element => element instanceof HTMLElement && element.dataset["reveal"] !== "pending", await chart.elementHandle(), { timeout: 2000 });
  await settle(chart.page());
  return chart.evaluate((element, wanted: number) => {
    const library: unknown = Reflect.get(window, "echarts");
    if (typeof library !== "object" || library === null) throw new Error("ECharts non c'è");
    const getInstance: unknown = Reflect.get(library, "getInstanceByDom");
    if (typeof getInstance !== "function") throw new Error("getInstanceByDom manca");
    const instance: unknown = Reflect.apply(getInstance, library, [element]);
    if (typeof instance !== "object" || instance === null) throw new Error("nessuna istanza sul grafico");
    const convert: unknown = Reflect.get(instance, "convertToPixel");
    if (typeof convert !== "function") throw new Error("convertToPixel manca");
    const index = wanted - Number(element.getAttribute("aria-valuemin"));
    const pixel: unknown = Reflect.apply(convert, instance, [{ seriesIndex: 0 }, [index, 0]]);
    if (!Array.isArray(pixel)) throw new Error("convertToPixel non ha dato una coordinata");
    const box = element.getBoundingClientRect();
    return { x: box.left + Number(pixel[0]), y: box.top + box.height * 0.45 };
  }, year);
}

async function clickYear(page: Page, chart: Locator, year: number): Promise<void> {
  const point = await pointFor(chart, year);
  await page.mouse.click(point.x, point.y);
  await settle(page);
}

async function dragYears(page: Page, chart: Locator, from: number, to: number): Promise<void> {
  const start = await pointFor(chart, from);
  const end = await pointFor(chart, to);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  const steps = 8;
  for (let step = 1; step <= steps; step += 1) await page.mouse.move(start.x + ((end.x - start.x) * step) / steps, start.y);
  await page.mouse.up();
  await settle(page);
}

// Sceglie un anno da tastiera: Home e poi tante frecce quante servono (il fuoco resta sul grafico).
async function keyYear(page: Page, chart: Locator, year: number): Promise<void> {
  await chart.focus();
  await page.keyboard.press("Home");
  const { min } = await chartYears(chart);
  for (let step = 0; step < year - min; step += 1) await page.keyboard.press("ArrowRight");
  await settle(page);
}

// Il pannello del confronto: nella scheda leggera sta dentro «Dettagli, metodo e fonte» (D38), nel
// pannello storico scuro della home accanto al grafico. Si prende l'antenato più vicino che lo contiene.
function comparePanel(chart: Locator): Locator {
  return chart.locator("xpath=ancestor::*[.//div[contains(@class,'timeline-compare')]][1]//div[contains(@class,'timeline-compare')]").first();
}

// «Dettagli, metodo e fonte» di una scheda leggera (D38): comandi degli anni, confronto, tabella,
// metodo, fonte e Condividi stanno lì dentro, e da chiuso il suo contenuto non si vede né si preme.
async function openDetails(card: Locator): Promise<void> {
  await card
    .locator("details.card-details")
    .first()
    .evaluate(element => {
      if (element instanceof HTMLDetailsElement) element.open = true;
    });
}

async function compareText(chart: Locator): Promise<string> {
  const panel = comparePanel(chart);
  return (await panel.isVisible()) ? normalizeText(await panel.innerText()) : "";
}

// Il numero di segni piccoli (simboli) disegnati sul punto di un anno: il «punto scelto» è segnato.
async function markersAt(chart: Locator, year: number): Promise<number> {
  const point = await pointFor(chart, year);
  return chart.evaluate((element, x: number) => {
    const svg = element.querySelector("svg");
    if (svg === null) return 0;
    let count = 0;
    for (const shape of svg.querySelectorAll("path, circle")) {
      const rect = shape.getBoundingClientRect();
      if (rect.width > 3 && rect.width <= 16 && rect.height > 3 && rect.height <= 16 && Math.abs(rect.left + rect.width / 2 - x) < 4) count += 1;
    }
    return count;
  }, point.x);
}

// Quante fasce evidenziate (markArea) ha la prima serie del grafico: col confronto aperto, almeno una.
async function markBands(chart: Locator): Promise<number> {
  return chart.evaluate(element => {
    const library: unknown = Reflect.get(window, "echarts");
    const getInstance: unknown = typeof library === "object" && library !== null ? Reflect.get(library, "getInstanceByDom") : undefined;
    const instance: unknown = typeof getInstance === "function" ? Reflect.apply(getInstance, library, [element]) : null;
    const getOption: unknown = typeof instance === "object" && instance !== null ? Reflect.get(instance, "getOption") : undefined;
    const option: unknown = typeof getOption === "function" ? Reflect.apply(getOption, instance, []) : null;
    const series: unknown = typeof option === "object" && option !== null ? Reflect.get(option, "series") : null;
    const first: unknown = Array.isArray(series) ? series[0] : null;
    const markArea: unknown = typeof first === "object" && first !== null ? Reflect.get(first, "markArea") : null;
    const data: unknown = typeof markArea === "object" && markArea !== null ? Reflect.get(markArea, "data") : null;
    return Array.isArray(data) ? data.length : 0;
  });
}

interface Timeline {
  readonly name: string;
  readonly path: string;
  readonly card: string;
  // Un anno lontano dall'ultimo (non fra gli ultimi tre) e due per il confronto.
  readonly far: number;
  readonly pair: readonly [number, number];
  // L'ultimo anno della serie.
  readonly last: number;
  // La serie è in euro (la rivalutazione la tocca).
  readonly money: boolean;
}

// La serie su cui si provano i controlli di una sola pagina: la mediana del patrimonio di /ricchezza, dal
// 2010, ai prezzi del 2025 (senza il commutatore degli euro).
const SERIES = { path: "/ricchezza", card: "#storia" } as const;

const TIMELINES: readonly Timeline[] = [
  { name: "la mediana di /ricchezza", path: "/ricchezza", card: "#storia", far: 2012, pair: [2012, 2020], last: 2025, money: false }
];

// La serie in euro con «Come pubblicato / Rivalutato a oggi»: lo «Da finanziare» della scheda scura della home.
const MONEY_SERIES = { path: "/", card: "#sempre-cosi" } as const;

function openTimeline(open: OpenFn, timeline: Timeline, width: number): Promise<Page> {
  return open(timeline.path, sizeFor(width));
}

function chartOf(page: Page, card: string): Locator {
  return page.locator(`${card} [role="slider"]`).first();
}

// ─── SITO-42…45: il grafico ──────────────────────────────────────────────────────────────────

for (const timeline of TIMELINES) {
  for (const width of [1280, 390] as const) {
    check(
      run,
      "SITO-42",
      `${timeline.name} a ${width} px: toccare un anno porta la cifra grande e il nome di «Tutti gli anni» a quell'anno`,
      async ({ open }) => {
        const page = await openTimeline(open, timeline, width);
        const chart = chartOf(page, timeline.card);
        const before = await chartYears(chart);
        const target = timeline.far;
        assert.notEqual(before.selected, target);
        await clickYear(page, chart, target);
        const after = await chartYears(chart);
        assert.equal(after.selected, target, "il grafico segna l'anno toccato");
        const valuetext = (await chart.getAttribute("aria-valuetext")) ?? "";
        assert.ok(valuetext.startsWith(String(target)), `valuetext: ${valuetext}`);
        const answer = normalizeText(await page.locator(`${timeline.card} [data-playground-answer]`).first().innerText());
        assert.ok(answer.includes(String(target)), `la cifra grande porta il ${target}: «${answer.slice(0, 80)}»`);
        assert.equal(
          await page.locator(`${timeline.card} .timeline-controls [data-all-years]`).first().getAttribute("aria-label"),
          `Tutti gli anni, scelto il ${target}`
        );
        if (width === 1280) assert.ok((await markersAt(chart, target)) >= 1, "il punto scelto è segnato sul grafico");
      }
    );
  }
}

// SITO-42 sulla home è ritirato con la home A2: il grafico «Un dato, tanti anni» non c'è più.

// SITO-72 (corretto, D31): a 390 px il punto dell'anno scelto è disegnato anche sulle serie lunghe.
for (const timeline of TIMELINES.slice(0, 2)) {
  check(run, "SITO-72", `${timeline.name} a 390 px: il punto dell'anno scelto è disegnato per ogni anno`, async ({ open }) => {
    const page = await open(timeline.path, sizeFor(390));
    const chart = chartOf(page, timeline.card);
    const { min, max } = await chartYears(chart);
    const missing: number[] = [];
    for (let year = max; year >= min; year -= 1) {
      await keyYear(page, chart, year);
      if ((await markersAt(chart, year)) < 1) missing.push(year);
    }
    assert.deepEqual(missing, [], "anni senza il punto disegnato");
  });
}

for (const timeline of TIMELINES.slice(0, 2)) {
  check(
    run,
    "SITO-43",
    `${timeline.name}: trascinare da un anno all'altro evidenzia la fascia e mostra il confronto «<anno> → <anno>» con la differenza`,
    async ({ open }) => {
      const page = await open(timeline.path, sizeFor(1280));
      const chart = chartOf(page, timeline.card);
      const [from, to] = timeline.pair;
      await dragYears(page, chart, from, to);
      const panel = await compareText(chart);
      assert.match(panel, new RegExp(`${from} → ${to}`), `pannello: «${panel}»`);
      assert.match(panel, /[+−-]\s?[\d.,]+/, "la differenza");
      const bands = await markBands(chart);
      assert.ok(bands >= 1, "la fascia fra i due anni è evidenziata (markArea)");
      assert.match(page.url(), /[?&]da\./, "il confronto sta nell'indirizzo");
    }
  );
}

check(run, "SITO-43", "il confronto fra due anni di una serie in euro dà anche la variazione percentuale quando ha senso", async ({ open }) => {
  const page = await open(SERIES.path, sizeFor(1280));
  const chart = chartOf(page, SERIES.card);
  await dragYears(page, chart, 2012, 2020);
  assert.match(await compareText(chart), /%/, "la variazione percentuale c'è fra due valori positivi");
});

check(run, "SITO-44", "col fuoco sul grafico: ← e → spostano l'anno di uno, Maiusc+frecce aprono e allargano il confronto, Esc lo toglie", async ({ open }) => {
  const page = await open(SERIES.path, sizeFor(1280));
  const chart = chartOf(page, SERIES.card);
  await chart.focus();
  const start = (await chartYears(chart)).selected;
  await page.keyboard.press("ArrowLeft");
  assert.equal((await chartYears(chart)).selected, start - 1, "← sposta di un anno indietro");
  await page.keyboard.press("ArrowRight");
  assert.equal((await chartYears(chart)).selected, start, "→ sposta di un anno avanti");
  await page.keyboard.press("ArrowLeft");
  const base = (await chartYears(chart)).selected;
  await page.keyboard.press("Shift+ArrowLeft");
  const opened = await compareText(chart);
  assert.match(opened, new RegExp(`${base - 1} → ${base}`), `Maiusc+← apre il confronto: «${opened}»`);
  await page.keyboard.press("Shift+ArrowLeft");
  const widened = await compareText(chart);
  assert.match(widened, new RegExp(`${base - 2} → ${base}`), `Maiusc+← lo allarga: «${widened}»`);
  await page.keyboard.press("Escape");
  assert.equal(await comparePanel(chart).isVisible(), false, "Esc toglie il confronto");
});

toConfirm(run, "SITO-44", "Home e Fine portano al primo e all'ultimo anno", async ({ open, observe }) => {
  const page = await open(SERIES.path, sizeFor(1280));
  const chart = chartOf(page, SERIES.card);
  await chart.focus();
  const years = await chartYears(chart);
  await page.keyboard.press("Home");
  const first = (await chartYears(chart)).selected;
  await page.keyboard.press("End");
  const last = (await chartYears(chart)).selected;
  observe("Home e Fine", [first, last]);
  assert.deepEqual([first, last], [years.min, years.max]);
});

toConfirm(
  run,
  "SITO-45",
  "con il confronto aperto un tocco senza trascinare lo toglie e sceglie l'anno toccato; la × lo toglie e il fuoco va su «Confronta due anni»",
  async ({ open, observe }) => {
    const page = await open(SERIES.path, sizeFor(1280));
    const chart = chartOf(page, SERIES.card);
    await dragYears(page, chart, 2012, 2020);
    assert.notEqual(await compareText(chart), "");
    await clickYear(page, chart, 2016);
    const afterTap = { compare: await compareText(chart), year: (await chartYears(chart)).selected };
    observe("dopo il tocco", afterTap);
    assert.equal(afterTap.compare, "", "il tocco toglie il confronto");
    assert.equal(afterTap.year, 2016, "e sceglie l'anno toccato");
    await dragYears(page, chart, 2012, 2020);
    await comparePanel(chart).locator("[data-compare-clear]").click();
    assert.equal(await comparePanel(chart).isVisible(), false, "la × toglie il confronto");
    const focused = await page.evaluate(() => document.activeElement?.hasAttribute("data-compare-start") ?? false);
    observe("fuoco su «Confronta due anni»", focused);
    assert.equal(focused, true);
  }
);

check(run, "SITO-45", "la × del pannello ha il nome accessibile «Azzera il confronto» e toglie il confronto", async ({ open }) => {
  const page = await open(SERIES.path, sizeFor(1280));
  const chart = chartOf(page, SERIES.card);
  await dragYears(page, chart, 2012, 2020);
  const clear = comparePanel(chart).locator("[data-compare-clear]");
  assert.equal(await clear.getAttribute("aria-label"), "Azzera il confronto");
  await clear.click();
  assert.equal(await comparePanel(chart).isVisible(), false);
});

// ─── SITO-46…50: che cosa dice il pannello del confronto ────────────────────────────────────

check(
  run,
  "SITO-46",
  "serie in euro (la home), «Rivalutato a oggi» spento: il pannello aggiunge la differenza al netto dell'inflazione; acceso, dice che i valori sono già rivalutati",
  async ({ open }) => {
    const page = await open(MONEY_SERIES.path, sizeFor(1280));
    const chart = chartOf(page, MONEY_SERIES.card);
    await dragYears(page, chart, 2012, 2020);
    const covered = await compareText(chart);
    assert.match(covered, /Rivalutato a oggi, il 2012 vale/, `anni coperti: «${covered}»`);
    assert.match(covered, /al netto dell’inflazione la differenza è/);
    await openDetails(page.locator(MONEY_SERIES.card));
    await toggleEuroSwitch(valueSwitch(page));
    await settle(page);
    await dragYears(page, chart, 2012, 2020);
    const real = await compareText(chart);
    assert.match(real, /già rivalutati/, `con «In euro di oggi» acceso: «${real}»`);
  }
);

// SITO-47 (valori di segno opposto) girava su «Un dato, tanti anni» della home, uscito con la home A2: docs/comportamento-atteso.md.

toConfirm(run, "SITO-49", "su una serie in quota la differenza è nell'unità della linea, non in percentuale", async ({ open, observe }) => {
  const page = await open("/debito-pubblico", sizeFor(1280));
  // Il grafico del debito ogni 100 euro di PIL di /debito-pubblico, quello della scheda scura: la quota
  // è detta in euro ogni 100 euro prodotti, e la differenza fra due anni resta in quella unità.
  const chart = chartOf(page, "#sempre-cosi .chart-panel:last-child");
  await dragYears(page, chart, 2000, 2010);
  const panel = await compareText(chart);
  observe("pannello", panel);
  assert.match(panel, /[+−]\d+[.,]\d+\s€/);
  assert.match(panel, /calcolo del portale/);
  assert.doesNotMatch(panel, /[+−]\d+[.,]\d+\s?%/, "nessuna variazione percentuale della quota");
});

// SITO-50 (un intervallo con anni di previsione) girava sulle previsioni di popolazione di /pensioni,
// uscite con il modello A2: nessuna pagina ha oggi una serie con anni di previsione da confrontare.

// ─── SITO-51…54: i comandi degli anni, dentro «Dettagli» ─────────────────────────────────

for (const timeline of TIMELINES) {
  check(
    run,
    "SITO-51",
    `${timeline.name}: dentro «Dettagli, metodo e fonte» ci sono «Tutti gli anni ▾» e «Confronta due anni», senza fila di anni recenti; l'anno scelto è premuto nell'elenco`,
    async ({ open }) => {
      const page = await openTimeline(open, timeline, 1280);
      const card = page.locator(timeline.card);
      const details = card.locator("details.card-details").first();
      assert.equal(await details.evaluate(element => element instanceof HTMLDetailsElement && element.open), false, "i dettagli partono chiusi");
      assert.equal(await card.locator(".timeline-controls").first().isVisible(), false, "i comandi degli anni non stanno fuori dai dettagli");
      await openDetails(card);
      const controls = card.locator(".timeline-controls").first();
      assert.equal(await controls.locator(".recent-years .year-chip").count(), 0, "nessuna fila di anni recenti (D38)");
      assert.match(normalizeText(await controls.locator("[data-all-years]").innerText()), /^Tutti gli anni/);
      assert.equal(
        await controls.locator("[data-all-years]").getAttribute("aria-label"),
        `Tutti gli anni, scelto il ${timeline.last}`,
        "il nome dice l'anno scelto"
      );
      // A 1280 px «Confronta due anni» sta in fila (#45: sotto i 768 px sta nell'elenco degli anni).
      assert.equal(normalizeText(await controls.locator("[data-compare-start].compare-inline").innerText()), "Confronta due anni");
      await controls.locator("[data-all-years]").click();
      const popover = controls.locator("[popover].year-picker");
      assert.equal(await popover.locator(`.year-chip[data-year="${timeline.last}"]`).getAttribute("aria-pressed"), "true", "l'ultimo anno è scelto");
      assert.equal(await popover.locator(`.year-chip[data-year="${timeline.last - 2}"]`).getAttribute("aria-pressed"), "false");
      await popover.locator(`.year-chip[data-year="${timeline.last - 2}"]`).click();
      await settle(page);
      assert.equal((await chartYears(chartOf(page, timeline.card))).selected, timeline.last - 2, "il tocco sceglie l'anno");
      await controls.locator("[data-all-years]").click();
      assert.equal(await popover.locator(`.year-chip[data-year="${timeline.last - 2}"]`).getAttribute("aria-pressed"), "true", "ora l'anno scelto è premuto");
      assert.equal(await popover.locator(`.year-chip[data-year="${timeline.last}"]`).getAttribute("aria-pressed"), "false");
    }
  );
}

for (const width of [390, 767, 768, 820, 1280] as const) {
  const phone = width < 768;
  check(
    run,
    "SITO-52",
    `a ${width} px «Tutti gli anni» apre ${phone ? "una finestra dal basso" : "un riquadro sotto il pulsante"}; scegliere un anno la chiude e lo sceglie`,
    async ({ open }) => {
      const page = await open(SERIES.path, { width, height: 900 });
      const card = page.locator(SERIES.card);
      await openDetails(card);
      const opener = card.locator("[data-all-years]");
      // Il pulsante a metà schermo, non in cima: sotto i 992 px in cima lo copre l'intestazione, e il
      // clic di Playwright fa scorrere la pagina per scoprirlo, con lo scorrimento morbido del foglio di
      // stile, mentre il riquadro si apre (in CI il riquadro e il pulsante si misuravano a metà corsa).
      await opener.evaluate(element => {
        element.scrollIntoView({ block: "center", behavior: "instant" });
      });
      await settle(page);
      await opener.click();
      await settle(page);
      const dialog = card.locator("dialog.year-picker");
      const popover = card.locator("[popover].year-picker");
      if (phone) {
        assert.equal(await dialog.evaluate(element => element instanceof HTMLDialogElement && element.open), true, "sul telefono si apre la finestra");
        assert.equal(await popover.isVisible(), false);
      } else {
        assert.equal(await popover.isVisible(), true, "sullo schermo largo si apre il riquadro");
        const box = await popover.boundingBox();
        const button = await opener.boundingBox();
        assert.ok(box !== null && button !== null, "il riquadro e il pulsante hanno una misura");
        const viewport = page.viewportSize()?.height ?? 0;
        assert.ok(box.y >= 0 && box.y + box.height <= viewport + 1, "il riquadro resta dentro la finestra");
        // Sotto il pulsante quando sotto c'è posto; altrimenti il riquadro si sposta per restare in finestra.
        if (button.y + button.height + 8 + box.height <= viewport) assert.ok(box.y >= button.y + button.height - 2, "il riquadro sta sotto il pulsante");
      }
      const picker = phone ? dialog : popover;
      const span = await chartYears(chartOf(page, SERIES.card));
      assert.equal(await picker.locator(".year-chip").count(), span.max - span.min + 1, "tutti gli anni");
      await picker.locator('.year-chip[data-year="2016"]').click();
      await settle(page);
      assert.equal((await chartYears(chartOf(page, SERIES.card))).selected, 2016, "l'anno scelto è il 2016");
      assert.equal(await picker.isVisible(), false, "il riquadro si chiude");
      // × e Esc chiudono senza cambiare l'anno.
      await opener.click();
      await picker.locator("[data-years-close]").click();
      assert.equal(await picker.isVisible(), false, "la × chiude");
      await opener.click();
      await page.keyboard.press("Escape");
      assert.equal(await picker.isVisible(), false, "Esc chiude");
      assert.equal((await chartYears(chartOf(page, SERIES.card))).selected, 2016, "l'anno non è cambiato");
    }
  );
}

toConfirm(run, "SITO-52", "all'apertura di «Tutti gli anni» il fuoco va sull'anno scelto, alla chiusura torna sul pulsante", async ({ open, observe }) => {
  const page = await open(SERIES.path, sizeFor(1280));
  const card = page.locator(SERIES.card);
  await openDetails(card);
  await card.locator("[data-all-years]").click();
  const onSelected = await page.evaluate(
    () => document.activeElement?.getAttribute("aria-pressed") === "true" && document.activeElement.classList.contains("year-chip")
  );
  observe("fuoco sull'anno scelto", onSelected);
  assert.equal(onSelected, true);
  await page.keyboard.press("Escape");
  const onOpener = await page.evaluate(() => document.activeElement?.hasAttribute("data-all-years") ?? false);
  observe("fuoco di nuovo sul pulsante", onOpener);
  assert.equal(onOpener, true);
});

toConfirm(
  run,
  "SITO-53",
  "scegliendo un anno che non è fra gli ultimi tre il nome accessibile di «Tutti gli anni» dice «Tutti gli anni, scelto il <anno>»",
  async ({ open, observe }) => {
    const page = await open(SERIES.path, sizeFor(1280));
    const card = page.locator(SERIES.card);
    await openDetails(card);
    await card.locator("[data-all-years]").click();
    await card.locator('[popover] .year-chip[data-year="2016"]').click();
    await settle(page);
    const label = await card.locator("[data-all-years]").getAttribute("aria-label");
    observe("nome accessibile", label);
    assert.equal(label, "Tutti gli anni, scelto il 2016");
  }
);

check(
  run,
  "SITO-54",
  "«Confronta due anni» mostra i menu «Da» e «A» e fa partire il confronto; cambiare Da o A aggiorna il pannello; «Esci dal confronto» lo toglie",
  async ({ open }) => {
    const page = await open(SERIES.path, sizeFor(1280));
    const card = page.locator(SERIES.card);
    const chart = chartOf(page, SERIES.card);
    await openDetails(card);
    await startCompare(card);
    await settle(page);
    const from = card.locator("[data-compare-from]");
    const to = card.locator("[data-compare-to]");
    assert.equal(await from.isVisible(), true, "il menu Da");
    assert.equal(await to.isVisible(), true, "il menu A");
    const started = await compareText(chart);
    assert.match(started, /→/, `il confronto è partito: «${started}»`);
    await from.selectOption("2012");
    await to.selectOption("2016");
    await settle(page);
    assert.match(await compareText(chart), /2012 → 2016/, "il pannello segue i due menu");
    await to.selectOption("2020");
    assert.match(await compareText(chart), /2012 → 2020/, "e segue anche A");
    await card.locator("[data-compare-exit]").click();
    assert.equal(await comparePanel(chart).isVisible(), false, "«Esci dal confronto» toglie il pannello");
    assert.equal(await from.isVisible(), false, "e i menu");
  }
);

toConfirm(run, "SITO-54", "il confronto parte dall'anno prima di quello scelto, e in «A» gli anni fino a «Da» sono disattivati", async ({ open, observe }) => {
  const page = await open(SERIES.path, sizeFor(1280));
  const card = page.locator(SERIES.card);
  const chart = chartOf(page, SERIES.card);
  const chosen = (await chartYears(chart)).selected;
  await openDetails(card);
  await startCompare(card);
  await settle(page);
  const panel = await compareText(chart);
  observe("pannello", panel);
  assert.match(panel, new RegExp(`${chosen - 1} → ${chosen}`));
  const disabled = await card
    .locator("[data-compare-to] option")
    .evaluateAll(options =>
      options.filter(option => option instanceof HTMLOptionElement && option.disabled).map(option => (option instanceof HTMLOptionElement ? option.value : ""))
    );
  observe("anni disattivati in A", disabled.slice(-3));
  assert.ok(disabled.includes(String(chosen - 1)), "gli anni fino a «Da» sono disattivati");
});

// ─── SITO-55…57: «Rivalutato a oggi» ────────────────────────────────────────────────────

check(
  run,
  "SITO-55",
  "la home: «Rivalutato a oggi» è un commutatore solo, nei dettagli della scheda scura, e vale per la serie in euro; l'indirizzo prende ?euro=oggi, spegnendolo tutto torna come pubblicato",
  async ({ open }) => {
    // Dal modello A2 di /pensioni, /debito-pubblico e /ricchezza (29 ottobre 2026) la home è l'unica pagina
    // pubblicata che rivaluta euro: il commutatore sta nei dettagli di «È sempre stato così?».
    const page = await open(MONEY_SERIES.path, sizeFor(1280));
    assert.equal(await page.locator('[data-value-mode="real"]').count(), 1, "un solo commutatore sulla pagina");
    const card = page.locator(MONEY_SERIES.card);
    await openDetails(card);
    const chart = chartOf(page, MONEY_SERIES.card);
    await keyYear(page, chart, 2019); // Un anno diverso dalla base ISTAT: nell’anno base il valore resta uguale.
    const nominal = (await chart.getAttribute("aria-valuetext")) ?? "";
    assert.equal(await euroSwitchChecked(valueSwitch(page)), "false");
    await toggleEuroSwitch(valueSwitch(page));
    await settle(page);
    assert.equal(await euroSwitchChecked(valueSwitch(page)), "true", "il commutatore è su «Rivalutato a oggi»");
    assert.equal(new URL(page.url()).searchParams.get("euro"), "oggi", "l'indirizzo prende ?euro=oggi");
    assert.notEqual((await chart.getAttribute("aria-valuetext")) ?? "", nominal, "la serie in euro cambia");
    await toggleEuroSwitch(valueSwitch(page));
    await settle(page);
    assert.equal(await euroSwitchChecked(valueSwitch(page)), "false", "spegnendolo tutto torna come pubblicato");
    assert.equal((await chart.getAttribute("aria-valuetext")) ?? "", nominal, "la serie è tornata com'era");
    assert.equal(new URL(page.url()).searchParams.has("euro"), false, "euro esce dall'indirizzo");
  }
);

check(run, "SITO-57", "la home con ?euro=oggi si apre già in «Rivalutato a oggi»", async ({ open }) => {
  const page = await open("/?euro=oggi", sizeFor(1280));
  assert.equal(await page.locator('#value-mode-switch [data-value-mode="real"]').getAttribute("aria-pressed"), "true");
  assert.equal(await page.locator('#value-mode-switch [data-value-mode="nominal"]').getAttribute("aria-pressed"), "false");
});

check(run, "SITO-57", "passando a un'altra pagina la scelta non si porta dietro: ogni pagina parte come pubblicata", async ({ open }) => {
  const page = await open("/?euro=oggi", sizeFor(1280));
  // Il marchio della home porta a #top: per cambiare davvero pagina si passa da Pensioni.
  await page.locator('footer a[href="/pensioni"]').first().click();
  await page.waitForURL(url => url.pathname === "/pensioni");
  await waitForData(page);
  assert.equal(new URL(page.url()).search, "", "la pagina di destinazione non eredita la rivalutazione");
  await page.locator("header.site-header a.brand").first().click();
  await page.waitForURL(url => url.pathname === "/" && url.search === "");
  await waitForData(page);
  const state = await euroSwitchChecked(valueSwitch(page));
  assert.equal(state, "false");
});

// ─── SITO-60: gli indirizzi ─────────────────────────────────────────────────────────────────
// SITO-58 e SITO-59 («Condividi») e le istanze ?scene= di SITO-60 sono ritirati con il modello A2 di
// /ricchezza: nessuna pagina pubblicata ha più schede con ?scene=. I link vecchi di /ricchezza sono RIC-29.

check(run, "SITO-60", "con la prima scheda, o senza ?scene=, la pagina resta in cima", async ({ open }) => {
  for (const path of ["/pensioni", "/debito-pubblico", "/ricchezza"]) {
    const page = await open(path, sizeFor(1280));
    await page.waitForTimeout(500);
    assert.equal(await page.evaluate(() => window.scrollY), 0, `${path} resta in cima`);
  }
});

// ─── SITO-61, SITO-62: dettagli della scheda, niente occhiello né ancore ────────────────────

for (const timeline of TIMELINES) {
  check(
    run,
    "SITO-61",
    `${timeline.name}: «Dettagli, metodo e fonte» è chiuso e si apre al tocco; dentro ci sono il metodo e la fonte con il suo collegamento`,
    async ({ open }) => {
      const page = await openTimeline(open, timeline, 1280);
      const card = page.locator(timeline.card);
      // Sul modello A2 il grafico ha i suoi dettagli («I valori, anno per anno»); quelli del metodo sono
      // l'ultimo dettaglio della domanda, figlio della scheda.
      const details = card.locator("article > details.card-details").last();
      await details.scrollIntoViewIfNeeded();
      assert.equal(await details.evaluate(element => element instanceof HTMLDetailsElement && element.open), false, "chiuso");
      assert.match(normalizeText(await details.locator("summary").innerText()), /^Dettagli, metodo e fonte/);
      await details.locator("summary").click();
      assert.equal(await details.evaluate(element => element instanceof HTMLDetailsElement && element.open), true, "si apre al tocco");
      const method = details.locator(".card-details-body > p").first();
      assert.equal(await method.isVisible(), true, "il metodo si legge");
      assert.notEqual(normalizeText(await method.innerText()), "", "il metodo ha un testo");
      const source = details.locator('a[href^="http"]').first();
      assert.equal(await source.isVisible(), true, "la fonte ha il suo collegamento");
      assert.match((await source.getAttribute("href")) ?? "", /^https:\/\//);
    }
  );
}

for (const lang of ["it", "en"] as const satisfies readonly Lang[]) {
  for (const path of ["/pensioni", "/debito-pubblico", "/ricchezza"] as const) {
    check(
      run,
      "SITO-62",
      `${path} (${lang}): nessun occhiello «Analisi interattiva», nessuna fila di ancore sotto la prima scheda, nessun mazzo di schede da scegliere`,
      async ({ open }) => {
        const page = await open(path, { lang, ...sizeFor(1280) });
        await openAllDetails(page);
        const report = await page.evaluate(() => {
          const text = document.body.innerText;
          const first = document.querySelector("main .analysis-playground");
          const anchors = [...document.querySelectorAll("main nav a[href^='#'], main .explorer-tabs a, main [role='tablist']")].filter(element =>
            element.checkVisibility({ opacityProperty: true, visibilityProperty: true })
          );
          return {
            eyebrow: /Analisi interattiva|Interactive analysis/i.test(text),
            anchorRow: anchors.length,
            tabs: document.querySelectorAll('main [role="tab"], main [role="tablist"]').length,
            firstCard: first?.id ?? ""
          };
        });
        assert.deepEqual({ eyebrow: report.eyebrow, anchorRow: report.anchorRow, tabs: report.tabs }, { eyebrow: false, anchorRow: 0, tabs: 0 });
      }
    );
  }
}
