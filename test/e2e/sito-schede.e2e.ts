// «Tutto il sito», terza parte (docs/comportamento-atteso.md): i grafici a serie storica e le
// schede che li contengono (SITO-42…62, SITO-72). Si provano su /pensioni, /debito-pubblico, /ricchezza
// e sul grafico dell'andamento della home, che hanno tutti la fila degli anni, il confronto e
// Condividi. Le pagine hanno ognuna le sue prove in <pagina>.e2e.ts; qui sta quello che il documento
// chiede a ogni scheda.
import assert from "node:assert/strict";
import type { Locator, Page } from "playwright";
import {
  HEIGHTS,
  check,
  normalizeText,
  openAllDetails,
  openPage,
  settle,
  sharedUrls,
  startE2E,
  toConfirm,
  waitForData,
  type Lang,
  toggleEuroSwitch,
  euroSwitchChecked,
  startCompare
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

function comparePanel(chart: Locator): Locator {
  return chart.locator("xpath=following-sibling::div[contains(@class,'timeline-compare')][1]");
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
  // La scheda sta in un details chiuso: va aperto prima.
  readonly inDetails?: boolean;
}

const TIMELINES: readonly Timeline[] = [
  { name: "la spesa pensionistica di /pensioni", path: "/pensioni", card: "#pensions-playground", far: 2000, pair: [2005, 2015], last: 2024, money: true },
  { name: "il debito di /debito-pubblico", path: "/debito-pubblico", card: "#debt-playground", far: 2005, pair: [2000, 2010], last: 2025, money: false },
  { name: "la ricchezza di /ricchezza", path: "/ricchezza", card: "#wealth-quanto", far: 2012, pair: [2012, 2020], last: 2026, money: true, inDetails: true }
];

async function openTimeline(open: OpenFn, timeline: Timeline, width: number): Promise<Page> {
  const page = await open(timeline.path, sizeFor(width));
  if (timeline.inDetails === true) {
    await page.locator(timeline.card).evaluate(element => {
      for (let node = element.closest("details"); node !== null; node = node.parentElement?.closest("details") ?? null) node.open = true;
    });
    await settle(page);
  }
  return page;
}

function chartOf(page: Page, card: string): Locator {
  return page.locator(`${card} [role="slider"]`).first();
}

// ─── SITO-42…45: il grafico ──────────────────────────────────────────────────────────────────

for (const timeline of TIMELINES) {
  for (const width of [1280, 390] as const) {
    check(run, "SITO-42", `${timeline.name} a ${width} px: toccare un anno porta la cifra grande e la fila degli anni a quell'anno`, async ({ open }) => {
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
    });
  }
}

toConfirm(run, "SITO-42", "/pensioni, scheda del finanziamento: scegliendo un anno dopo aver scelto una voce, la voce resta", async ({ open, observe }) => {
  const page = await open("/pensioni", sizeFor(1280));
  const card = page.locator("#pensions-funding");
  await card.scrollIntoViewIfNeeded();
  await card.locator('[data-stage-value="generalGovernment"]').click();
  await card.locator('.recent-years .year-chip[data-year="2022"]').click();
  await settle(page);
  const pressed = await card.locator("[data-stage-value][aria-pressed=true]").evaluateAll(nodes => nodes.map(node => node.getAttribute("data-stage-value")));
  observe("voce dopo il cambio di anno", pressed);
  observe("indirizzo", page.url());
  assert.deepEqual(pressed, ["generalGovernment"]);
});

check(run, "SITO-42", "la home, andamento: toccare un anno porta la cifra e il confronto a quell'anno", async ({ open }) => {
  const page = await open("/", sizeFor(1280));
  const chart = page.locator("#history-chart");
  await chart.scrollIntoViewIfNeeded();
  const before = await chartYears(chart);
  await clickYear(page, chart, 2010);
  assert.equal((await chartYears(chart)).selected, 2010);
  assert.notEqual(before.selected, 2010);
  assert.match(normalizeText(await page.locator("#history-comparison").innerText()), /2010/);
});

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
      const bands = await chart.evaluate(element => {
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
      assert.ok(bands >= 1, "la fascia fra i due anni è evidenziata (markArea)");
      assert.match(page.url(), /[?&]da\./, "il confronto sta nell'indirizzo");
    }
  );
}

check(run, "SITO-43", "il confronto fra due anni di una serie in euro dà anche la variazione percentuale quando ha senso", async ({ open }) => {
  const page = await open("/pensioni", sizeFor(1280));
  const chart = chartOf(page, "#pensions-playground");
  await dragYears(page, chart, 2005, 2015);
  assert.match(await compareText(chart), /%/, "la variazione percentuale c'è fra due valori positivi");
});

check(run, "SITO-44", "col fuoco sul grafico: ← e → spostano l'anno di uno, Maiusc+frecce aprono e allargano il confronto, Esc lo toglie", async ({ open }) => {
  const page = await open("/pensioni", sizeFor(1280));
  const chart = chartOf(page, "#pensions-playground");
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
  const page = await open("/pensioni", sizeFor(1280));
  const chart = chartOf(page, "#pensions-playground");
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
    const page = await open("/pensioni", sizeFor(1280));
    const chart = chartOf(page, "#pensions-playground");
    await dragYears(page, chart, 2005, 2015);
    assert.notEqual(await compareText(chart), "");
    await clickYear(page, chart, 2010);
    const afterTap = { compare: await compareText(chart), year: (await chartYears(chart)).selected };
    observe("dopo il tocco", afterTap);
    assert.equal(afterTap.compare, "", "il tocco toglie il confronto");
    assert.equal(afterTap.year, 2010, "e sceglie l'anno toccato");
    await dragYears(page, chart, 2005, 2015);
    await comparePanel(chart).locator("[data-compare-clear]").click();
    assert.equal(await comparePanel(chart).isVisible(), false, "la × toglie il confronto");
    const focused = await page.evaluate(() => document.activeElement?.hasAttribute("data-compare-start") ?? false);
    observe("fuoco su «Confronta due anni»", focused);
    assert.equal(focused, true);
  }
);

check(run, "SITO-45", "la × del pannello ha il nome accessibile «Azzera il confronto» e toglie il confronto", async ({ open }) => {
  const page = await open("/pensioni", sizeFor(1280));
  const chart = chartOf(page, "#pensions-playground");
  await dragYears(page, chart, 2005, 2015);
  const clear = comparePanel(chart).locator("[data-compare-clear]");
  assert.equal(await clear.getAttribute("aria-label"), "Azzera il confronto");
  await clear.click();
  assert.equal(await comparePanel(chart).isVisible(), false);
});

// ─── SITO-46…50: che cosa dice il pannello del confronto ────────────────────────────────────

check(
  run,
  "SITO-46",
  "serie in euro, «In euro di oggi» spento: il pannello aggiunge la differenza al netto dell'inflazione, o dice che l'indice ISTAT non copre un anno; acceso, dice che i valori sono già rivalutati",
  async ({ open }) => {
    const page = await open("/pensioni", sizeFor(1280));
    const chart = chartOf(page, "#pensions-playground");
    await dragYears(page, chart, 2005, 2015);
    const covered = await compareText(chart);
    assert.match(covered, /Rivalutato a oggi, il 2005 vale/, `anni coperti: «${covered}»`);
    assert.match(covered, /al netto dell’inflazione la differenza è/);
    await dragYears(page, chart, 1995, 2015);
    const uncovered = await compareText(chart);
    assert.match(uncovered, /L’indice ISTAT non copre uno dei due anni/, `anno scoperto: «${uncovered}»`);
    await toggleEuroSwitch(page.locator("#pensions-playground .euro-switch"));
    await settle(page);
    await dragYears(page, chart, 2005, 2015);
    const real = await compareText(chart);
    assert.match(real, /già rivalutati/, `con «In euro di oggi» acceso: «${real}»`);
  }
);

check(
  run,
  "SITO-47",
  "home, «Saldo primario»: valori di segno opposto, nessuna percentuale e una riga che dice perché; due negativi, la percentuale sulla grandezza con la sua nota",
  async ({ open }) => {
    const page = await open("/", sizeFor(1280));
    await page.locator("#history-measure").selectOption("primaryBalance");
    const chart = page.locator("#history-chart");
    await chart.scrollIntoViewIfNeeded();
    await keyYear(page, chart, 2019);
    await page.keyboard.press("Shift+ArrowRight");
    const opposite = await compareText(chart);
    assert.match(opposite, /2019 → 2020/, `confronto: «${opposite}»`);
    assert.doesNotMatch(opposite, /%/, "valori di segno opposto: nessuna percentuale");
    assert.match(opposite, /cambia segno/, "e una riga dice perché");
    await page.keyboard.press("Escape");
    await keyYear(page, chart, 2021);
    await page.keyboard.press("Shift+ArrowRight");
    const negative = await compareText(chart);
    assert.match(negative, /2021 → 2022/, `confronto: «${negative}»`);
    assert.match(negative, /%/, "due valori negativi: la percentuale c'è");
    assert.match(negative, /saldo negativo/, "con la sua nota");
  }
);

check(
  run,
  "SITO-48",
  "con «In euro di oggi» acceso, un anno coperto dall'indice ISTAT e uno scoperto: nessuna differenza fra basi diverse, e il pannello dice come fare",
  async ({ open }) => {
    const page = await open("/pensioni", sizeFor(1280));
    await toggleEuroSwitch(page.locator("#pensions-playground .euro-switch"));
    await settle(page);
    const chart = chartOf(page, "#pensions-playground");
    await dragYears(page, chart, 1995, 2010);
    const mixed = await compareText(chart);
    assert.match(mixed, /fra due basi diverse la differenza non si calcola/, `pannello: «${mixed}»`);
    assert.match(mixed, /Scegli due anni coperti dall’indice ISTAT dei prezzi, oppure torna a «Come pubblicato»/);
    assert.doesNotMatch(mixed, /[+−]\s?\d+[.,]?\d*\s?mld/, "nessuna differenza calcolata");
  }
);

toConfirm(run, "SITO-49", "su una serie in quota la differenza è in punti, non in percentuale", async ({ open, observe }) => {
  const page = await open("/debito-pubblico", sizeFor(1280));
  const chart = chartOf(page, "#debt-playground");
  await dragYears(page, chart, 2000, 2010);
  const panel = await compareText(chart);
  observe("pannello", panel);
  assert.match(panel, /punti/);
  assert.doesNotMatch(panel, /[+−]\d+[.,]\d+\s?%/, "nessuna variazione percentuale della quota");
});

toConfirm(run, "SITO-50", "un intervallo che contiene anni di previsione: il pannello dice che non sono solo dati osservati", async ({ open, observe }) => {
  const page = await open("/pensioni", sizeFor(1280));
  await page.locator("#pensions-retirement").scrollIntoViewIfNeeded();
  await openAllDetails(page);
  const chart = chartOf(page, "#pensions-retirement");
  const years = await chartYears(chart);
  await dragYears(page, chart, years.max - 8, years.max);
  const panel = await compareText(chart);
  observe("pannello", panel);
  assert.match(panel, /anni di previsione/);
});

// ─── SITO-51…54: la fila degli anni ──────────────────────────────────────────────────────────

for (const timeline of TIMELINES) {
  check(
    run,
    "SITO-51",
    `${timeline.name}: sotto la serie la fila degli anni ha gli ultimi tre anni, «Tutti gli anni ▾» e «Confronta due anni»; l'anno scelto è premuto`,
    async ({ open }) => {
      const page = await openTimeline(open, timeline, 1280);
      const controls = page.locator(`${timeline.card} .timeline-controls`).first();
      const chips = controls.locator(".recent-years .year-chip");
      assert.equal(await chips.count(), 3, "tre anni");
      const years = await chips.evaluateAll(nodes => nodes.map(node => Number(node.getAttribute("data-year"))));
      assert.deepEqual(years, [timeline.last - 2, timeline.last - 1, timeline.last], "gli ultimi tre anni, in ordine");
      assert.equal(await chips.nth(2).getAttribute("aria-pressed"), "true", "l'ultimo è scelto");
      assert.equal(await chips.nth(0).getAttribute("aria-pressed"), "false");
      assert.match(normalizeText(await controls.locator("[data-all-years]").innerText()), /^Tutti gli anni/);
      // A 1280 px «Confronta due anni» sta in fila (#45: sotto i 768 px sta nell'elenco degli anni).
      assert.equal(normalizeText(await controls.locator("[data-compare-start].compare-inline").innerText()), "Confronta due anni");
      await chips.nth(0).click();
      await settle(page);
      assert.equal(await chips.nth(0).getAttribute("aria-pressed"), "true", "il tocco sceglie l'anno");
      assert.equal(await chips.nth(2).getAttribute("aria-pressed"), "false");
      assert.equal((await chartYears(chartOf(page, timeline.card))).selected, timeline.last - 2);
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
      const page = await open("/pensioni", { width, height: 900 });
      const card = page.locator("#pensions-playground");
      const opener = card.locator("[data-all-years]");
      await opener.evaluate(element => {
        element.scrollIntoView({ block: "start", behavior: "instant" });
      });
      await opener.click();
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
      assert.equal(await picker.locator(".year-chip").count(), 35, "tutti gli anni");
      await picker.locator('.year-chip[data-year="2010"]').click();
      await settle(page);
      assert.equal((await chartYears(chartOf(page, "#pensions-playground"))).selected, 2010, "l'anno scelto è il 2010");
      assert.equal(await picker.isVisible(), false, "il riquadro si chiude");
      // × e Esc chiudono senza cambiare l'anno.
      await opener.click();
      await picker.locator("[data-years-close]").click();
      assert.equal(await picker.isVisible(), false, "la × chiude");
      await opener.click();
      await page.keyboard.press("Escape");
      assert.equal(await picker.isVisible(), false, "Esc chiude");
      assert.equal((await chartYears(chartOf(page, "#pensions-playground"))).selected, 2010, "l'anno non è cambiato");
    }
  );
}

toConfirm(run, "SITO-52", "all'apertura di «Tutti gli anni» il fuoco va sull'anno scelto, alla chiusura torna sul pulsante", async ({ open, observe }) => {
  const page = await open("/pensioni", sizeFor(1280));
  const card = page.locator("#pensions-playground");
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
    const page = await open("/pensioni", sizeFor(1280));
    const card = page.locator("#pensions-playground");
    await card.locator("[data-all-years]").click();
    await card.locator('[popover] .year-chip[data-year="2010"]').click();
    await settle(page);
    const label = await card.locator("[data-all-years]").getAttribute("aria-label");
    observe("nome accessibile", label);
    assert.equal(label, "Tutti gli anni, scelto il 2010");
  }
);

check(
  run,
  "SITO-54",
  "«Confronta due anni» mostra i menu «Da» e «A» e fa partire il confronto; cambiare Da o A aggiorna il pannello; «Esci dal confronto» lo toglie",
  async ({ open }) => {
    const page = await open("/pensioni", sizeFor(1280));
    const card = page.locator("#pensions-playground");
    const chart = chartOf(page, "#pensions-playground");
    await startCompare(card);
    await settle(page);
    const from = card.locator("[data-compare-from]");
    const to = card.locator("[data-compare-to]");
    assert.equal(await from.isVisible(), true, "il menu Da");
    assert.equal(await to.isVisible(), true, "il menu A");
    const started = await compareText(chart);
    assert.match(started, /→/, `il confronto è partito: «${started}»`);
    await from.selectOption("2000");
    await to.selectOption("2010");
    await settle(page);
    assert.match(await compareText(chart), /2000 → 2010/, "il pannello segue i due menu");
    await to.selectOption("2020");
    assert.match(await compareText(chart), /2000 → 2020/, "e segue anche A");
    await card.locator("[data-compare-exit]").click();
    assert.equal(await comparePanel(chart).isVisible(), false, "«Esci dal confronto» toglie il pannello");
    assert.equal(await from.isVisible(), false, "e i menu");
  }
);

toConfirm(run, "SITO-54", "il confronto parte dall'anno prima di quello scelto, e in «A» gli anni fino a «Da» sono disattivati", async ({ open, observe }) => {
  const page = await open("/pensioni", sizeFor(1280));
  const card = page.locator("#pensions-playground");
  const chart = chartOf(page, "#pensions-playground");
  const chosen = (await chartYears(chart)).selected;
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

// ─── SITO-55…57: «In euro di oggi» ──────────────────────────────────────────────────────────

check(
  run,
  "SITO-55",
  "/debito-pubblico: «In euro di oggi» si accende per tutte le schede in euro, l'indirizzo prende ?euro=oggi, spegnendolo tutto torna come pubblicato",
  async ({ open }) => {
    const page = await open("/debito-pubblico", sizeFor(1280));
    const switches = page.locator(".euro-switch");
    const count = await switches.count();
    assert.ok(count >= 3, `${count} interruttori`);
    const states = async (): Promise<readonly (string | null)[]> =>
      switches.evaluateAll(nodes =>
        nodes.map(node => (node.getAttribute("data-euro-state") === "real" ? "true" : node.getAttribute("data-euro-state") === "nominal" ? "false" : null))
      );
    assert.deepEqual(new Set(await states()), new Set(["false"]));
    await switches.first().click();
    await settle(page);
    assert.deepEqual(new Set(await states()), new Set(["true"]), "tutte le schede passano agli euro di oggi");
    assert.equal(new URL(page.url()).searchParams.get("euro"), "oggi", "l'indirizzo prende ?euro=oggi");
    await toggleEuroSwitch(page.locator(".euro-switch").nth(1));
    await settle(page);
    assert.deepEqual(new Set(await states()), new Set(["false"]), "spegnendolo tutto torna come pubblicato");
    assert.equal(new URL(page.url()).searchParams.has("euro"), false, "euro esce dall'indirizzo");
  }
);

check(
  run,
  "SITO-55",
  "/pensioni: acceso, sotto la cifra rivalutata compare quella come pubblicata, e gli anni non coperti dall'indice restano disegnati con una riga che lo dice",
  async ({ open }) => {
    const page = await open("/pensioni", sizeFor(1280));
    const card = page.locator("#pensions-playground");
    const before = normalizeText(await card.locator("[data-playground-answer]").innerText());
    await toggleEuroSwitch(card.locator(".euro-switch"));
    await settle(page);
    assert.equal(await euroSwitchChecked(card.locator(".euro-switch")), "true");
    const after = normalizeText(await card.locator("[data-playground-answer]").innerText());
    assert.notEqual(after, before, "la cifra grande è cambiata");
    assert.match(after, /come pubblicat/i, `sotto la cifra rivalutata c'è la cifra come pubblicata: «${after}»`);
    const coverage = card.locator(".timeline-price-coverage");
    assert.equal(await coverage.isVisible(), true, "la riga sugli anni non coperti");
    assert.match(normalizeText(await coverage.innerText()), /ISTAT/);
    const years = await chartYears(chartOf(page, "#pensions-playground"));
    assert.equal(years.min, 1990, "gli anni scoperti restano disegnati (la serie parte ancora dal 1990)");
  }
);

for (const entry of [
  { path: "/pensioni", name: "pensioni" },
  { path: "/debito-pubblico", name: "debito" },
  { path: "/ricchezza", name: "ricchezza" }
] as const) {
  check(run, "SITO-57", `${entry.path}?euro=oggi si apre già in euro di oggi`, async ({ open }) => {
    const page = await open(`${entry.path}?euro=oggi`, sizeFor(1280));
    const states = await page
      .locator(".euro-switch")
      .evaluateAll(nodes =>
        nodes.map(node => (node.getAttribute("data-euro-state") === "real" ? "true" : node.getAttribute("data-euro-state") === "nominal" ? "false" : null))
      );
    assert.ok(states.length >= 1);
    assert.deepEqual(new Set(states), new Set(["true"]), `${entry.name}: tutte le schede in euro di oggi`);
  });
}

check(run, "SITO-57", "la home con ?euro=oggi si apre già in «Rivalutato a oggi»", async ({ open }) => {
  const page = await open("/?euro=oggi", sizeFor(1280));
  assert.equal(await page.locator('#value-mode-switch [data-value-mode="real"]').getAttribute("aria-pressed"), "true");
  assert.equal(await page.locator('#value-mode-switch [data-value-mode="nominal"]').getAttribute("aria-pressed"), "false");
});

toConfirm(run, "SITO-57", "passando a un'altra pagina la scelta non si porta dietro: ogni pagina parte come pubblicata", async ({ open, observe }) => {
  const page = await open("/pensioni?euro=oggi", sizeFor(1280));
  await page.locator('header.site-header .nav-group-toggle[aria-controls="nav-group-stato"]').click();
  await page.locator('#nav-group-stato a[href="/debito-pubblico"]').click();
  await page.waitForURL(url => url.pathname === "/debito-pubblico");
  await waitForData(page);
  const states = await page
    .locator(".euro-switch")
    .evaluateAll(nodes =>
      nodes.map(node => (node.getAttribute("data-euro-state") === "real" ? "true" : node.getAttribute("data-euro-state") === "nominal" ? "false" : null))
    );
  observe("interruttori sull'altra pagina", states);
  observe("indirizzo", page.url());
  assert.deepEqual(new Set(states), new Set(["false"]));
});

// SITO-56: una quota non cambia con l'inflazione; nelle schede che contano persone una riga lo dice.
check(
  run,
  "SITO-56",
  "/debito-pubblico, scheda in quota: al posto dell'interruttore una riga dice che una quota non cambia con l'inflazione",
  async ({ open }) => {
    const page = await open("/debito-pubblico", sizeFor(1280));
    const card = page.locator("#debt-playground");
    assert.equal(await card.locator("[data-stage-value='gdpShare']").getAttribute("aria-pressed"), "true", "la scheda parte in quota");
    assert.equal(await card.locator(".euro-switch").count(), 0, "niente interruttore su una quota");
    const text = normalizeText(await card.innerText());
    assert.match(text, /inflazione/i, "una riga parla di inflazione");
    assert.match(text, /quota|rapporto|percentuale|PIL/i);
    await card.locator("[data-stage-value='euro']").click();
    await settle(page);
    assert.equal(await card.locator(".euro-switch").count(), 1, "in euro l'interruttore torna");
  }
);

toConfirm(run, "SITO-56", "nelle schede che contano persone una riga dice che l'inflazione non le cambia", async ({ open, observe }) => {
  const page = await open("/pensioni", sizeFor(1280));
  const card = page.locator("#pensions-pensioners");
  await card.scrollIntoViewIfNeeded();
  const text = normalizeText(await card.innerText());
  observe("testo", text.slice(0, 400));
  assert.match(text, /inflazione/i);
  assert.equal(await card.locator(".euro-switch").count(), 0);
});

// ─── SITO-58…60: Condividi e indirizzi ──────────────────────────────────────────────────────

check(
  run,
  "SITO-58",
  "/pensioni, sul computer: «Condividi» copia l'indirizzo con la scheda e le scelte, il pulsante dice «Link copiato» per circa due secondi",
  async ({ open }) => {
    const page = await open("/pensioni", { ...sizeFor(1280), share: "clipboard" });
    const card = page.locator("#pensions-funding");
    await card.scrollIntoViewIfNeeded();
    await card.locator('.recent-years .year-chip[data-year="2022"]').click();
    await card.locator('[data-stage-value="generalGovernment"]').click();
    await settle(page);
    const share = card.locator(".playground-share");
    const label = normalizeText(await share.innerText());
    await share.click();
    await page.waitForFunction(() => document.documentElement.dataset["e2eShared"] !== undefined);
    assert.match(normalizeText(await share.innerText()), /Link copiato/);
    const urls = await sharedUrls(page);
    assert.equal(urls.length, 1, "un solo indirizzo copiato");
    const params = new URL(urls[0] ?? "", page.url()).searchParams;
    assert.equal(params.get("scene"), "funding", `la scheda: ${urls[0] ?? ""}`);
    assert.equal(params.get("anno"), "2022");
    assert.equal(params.get("voce"), "generalGovernment");
    await page.waitForTimeout(2300);
    assert.equal(normalizeText(await share.innerText()), label, "dopo circa due secondi il pulsante torna com'era");
  }
);

check(
  run,
  "SITO-58",
  "/pensioni, sul telefono: «Condividi» apre la condivisione del sistema con lo stesso indirizzo; con euro di oggi e un confronto l'indirizzo li porta",
  async ({ open }) => {
    const page = await open("/pensioni", { ...sizeFor(390), share: "system", touch: true });
    const spend = page.locator("#pensions-playground");
    await spend.scrollIntoViewIfNeeded();
    await toggleEuroSwitch(spend.locator(".euro-switch"));
    await startCompare(spend);
    await settle(page);
    await spend.locator(".playground-share").click();
    await page.waitForFunction(() => document.documentElement.dataset["e2eShared"] !== undefined);
    const urls = await sharedUrls(page);
    assert.equal(urls.length, 1);
    const params = new URL(urls[0] ?? "", page.url()).searchParams;
    assert.equal(params.get("scene"), "spend", `la scheda: ${urls[0] ?? ""}`);
    assert.equal(params.get("euro"), "oggi", "euro di oggi");
    assert.ok(
      [...params.keys()].some(key => key.startsWith("da.pensioni")),
      "l'estremo di partenza del confronto"
    );
    assert.ok(
      [...params.keys()].some(key => key.startsWith("a.pensioni")),
      "l'estremo di arrivo del confronto"
    );
  }
);

check(run, "SITO-59", "/pensioni: l'indirizzo copiato, aperto in una pagina nuova, riapre stessa scheda, anno, voce e confronto", async ({ open }) => {
  const first = await open("/pensioni", { ...sizeFor(1280), share: "clipboard" });
  const funding = first.locator("#pensions-funding");
  await funding.scrollIntoViewIfNeeded();
  await funding.locator('.recent-years .year-chip[data-year="2023"]').click();
  await funding.locator('[data-stage-value="other"]').click();
  await funding.locator(".playground-share").click();
  await first.waitForFunction(() => document.documentElement.dataset["e2eShared"] !== undefined);
  const copied = (await sharedUrls(first))[0] ?? "";
  const second = await open(`${new URL(copied, first.url()).pathname}${new URL(copied, first.url()).search}`, sizeFor(1280));
  await settle(second);
  assert.equal(await second.locator('#pensions-funding [data-stage-value="other"]').getAttribute("aria-pressed"), "true", "stessa voce");
  assert.equal(await second.locator('#pensions-funding .recent-years .year-chip[data-year="2023"]').getAttribute("aria-pressed"), "true", "stesso anno");
  const top = await second.locator("#pensions-funding").evaluate(element => element.getBoundingClientRect().top);
  assert.ok(top > -10 && top < 400, `la pagina è sulla scheda (bordo superiore a ${Math.round(top)} px)`);
  // il confronto, su una serie
  const spendFirst = await open("/pensioni", { ...sizeFor(1280), share: "clipboard" });
  const spendChart = chartOf(spendFirst, "#pensions-playground");
  await dragYears(spendFirst, spendChart, 2005, 2015);
  const text = await compareText(spendChart);
  await spendFirst.locator("#pensions-playground .playground-share").click();
  await spendFirst.waitForFunction(() => document.documentElement.dataset["e2eShared"] !== undefined);
  const url = new URL((await sharedUrls(spendFirst))[0] ?? "", spendFirst.url());
  const third = await open(`${url.pathname}${url.search}`, sizeFor(1280));
  assert.equal(await compareText(chartOf(third, "#pensions-playground")), text, "stesso confronto, col suo pannello");
});

for (const scene of ["funding", "workers", "pensioners"] as const) {
  check(run, "SITO-60", `/pensioni?scene=${scene}: la pagina scorre fino alla scheda (bordo superiore a circa 96 px) e resta lì`, async ({ open }) => {
    const page = await open(`/pensioni?scene=${scene}`, sizeFor(1280));
    await page.waitForTimeout(600);
    await settle(page);
    const id = `#pensions-${scene}`;
    const top = await page.locator(id).evaluate(element => element.getBoundingClientRect().top);
    assert.ok(top > 96 - 40 && top < 96 + 40, `${id}: bordo superiore a ${Math.round(top)} px`);
    await page.waitForTimeout(800);
    const later = await page.locator(id).evaluate(element => element.getBoundingClientRect().top);
    assert.ok(Math.abs(later - top) < 4, `dopo un secondo la scheda non si è mossa (${Math.round(top)} → ${Math.round(later)})`);
  });
}

check(run, "SITO-60", "/pensioni?scene=retirement: apre il details chiuso che contiene la scheda e scorre fino a lei", async ({ open }) => {
  const page = await open("/pensioni?scene=retirement", sizeFor(1280));
  await page.waitForTimeout(600);
  await settle(page);
  const state = await page
    .locator("#pensions-retirement")
    .evaluate(element => ({ open: element.closest("details")?.open ?? true, top: element.getBoundingClientRect().top, visible: element.checkVisibility() }));
  assert.equal(state.open, true, "il details è aperto");
  assert.equal(state.visible, true);
  assert.ok(state.top > 0 && state.top < 400, `la scheda è in vista (bordo superiore a ${Math.round(state.top)} px)`);
});

check(run, "SITO-60", "con la prima scheda, o senza ?scene=, la pagina resta in cima", async ({ open }) => {
  for (const path of ["/pensioni", "/pensioni?scene=spend", "/debito-pubblico", "/ricchezza"]) {
    const page = await open(path, sizeFor(1280));
    await page.waitForTimeout(500);
    assert.equal(await page.evaluate(() => window.scrollY), 0, `${path} resta in cima`);
  }
});

// ─── SITO-61, SITO-62: piede della scheda, niente occhiello né ancore ───────────────────────

for (const timeline of TIMELINES) {
  check(
    run,
    "SITO-61",
    `${timeline.name}: nel piede della scheda «Metodo e limiti» è chiuso e si apre al tocco, accanto c'è la fonte con il suo collegamento`,
    async ({ open }) => {
      const page = await openTimeline(open, timeline, 1280);
      const foot = page.locator(`${timeline.card} .playground-foot`).first();
      await foot.scrollIntoViewIfNeeded();
      const details = foot.locator("details.card-method");
      assert.equal(await details.evaluate(element => element instanceof HTMLDetailsElement && element.open), false, "chiuso");
      assert.match(normalizeText(await details.locator("summary").innerText()), /^Metodo e limiti/);
      await details.locator("summary").click();
      assert.equal(await details.evaluate(element => element instanceof HTMLDetailsElement && element.open), true, "si apre al tocco");
      const source = foot.locator('a[href^="http"]').first();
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
