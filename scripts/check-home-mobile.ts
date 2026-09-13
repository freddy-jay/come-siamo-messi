// Optional browser check; use the same Playwright runtime as check-europe-browser.ts.
import assert from "node:assert/strict";
import { ScriptError } from "./errors.ts";
// La forma della libreria è quella condivisa da src/site/echarts.ts, come nelle pagine.
// L'import è di solo tipo: sparisce alla compilazione, quindi la funzione qui sotto resta
// serializzabile e in Node non viene caricato nulla.
import type { EChartsLike } from "../src/site/echarts.ts";

// Eseguita dentro la pagina via evaluate: nessun riferimento esterno oltre a window/Error,
// così Playwright può serializzare la funzione ed eseguirla nel browser così com'è. Per
// questo il controllo di forma è ripetuto qui dentro invece di arrivare da echarts.ts: un
// riferimento a una funzione importata, nella pagina, non esisterebbe.
function readFirstSeriesValue(node: Element): unknown {
  function isEchartsLibrary(value: unknown): value is EChartsLike {
    if (typeof value !== "object" || value === null) return false;
    if (!("init" in value) || !("getInstanceByDom" in value)) return false;
    return typeof value.init === "function" && typeof value.getInstanceByDom === "function";
  }
  const echarts = window.echarts;
  if (!isEchartsLibrary(echarts)) throw new Error("echarts non disponibile su window");
  const instance = echarts.getInstanceByDom(node);
  if (!instance) throw new Error("nessun grafico sul nodo");
  const firstSeries = instance.getOption().series[0];
  if (!firstSeries) throw new Error("nessuna serie nel grafico");
  return firstSeries.data[0];
}

// Stessa ragione: solo document/Error/innerHeight, niente chiusure sullo scope di Node.
function sankeyDetailReachedTop(): boolean {
  const node = document.querySelector("#sankey-detail");
  if (!node) throw new Error("#sankey-detail non trovato");
  return node.getBoundingClientRect().top < innerHeight;
}

// import() con un percorso non letterale restituisce una promessa senza tipo: si passa
// da unknown, mai da un valore non tipizzato, per arrivare al modulo Playwright con un
// tipo verificato.
function isPlaywrightModule(value: unknown): value is typeof import("playwright") {
  if (typeof value !== "object" || value === null) return false;
  if (!("chromium" in value)) return false;
  return typeof value.chromium === "object" && value.chromium !== null;
}

const playwrightModule: unknown = await import(process.env["PLAYWRIGHT_MODULE"] ?? "playwright");
if (!isPlaywrightModule(playwrightModule)) throw new ScriptError("modulo playwright non disponibile");
const { chromium } = playwrightModule;
const browser = await chromium.launch();
try {
  for (const language of ["", "/en"]) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(`${process.env["DESIGN_ORIGIN"] ?? "http://127.0.0.1:4184"}${language}/`);
    await page.locator("[data-account-ledger] button").first().waitFor({ timeout: 5000 });
    assert.equal(await page.locator("#account-sankey").isVisible(), false);
    assert.equal(await page.locator("#account-kpis").isVisible(), false);
    assert.equal(await page.locator("[data-ledger-row]").count(), 10);
    assert.equal(await page.locator('[data-ledger-row][data-account-id="financingGap"]').count(), 1);
    const before = await page.locator("[data-account-ledger]").innerText();
    await page.locator("#account-years [data-all-years]").click();
    await page.locator('#account-years [data-year="2020"]:visible').first().click();
    assert.notEqual(await page.locator("[data-account-ledger]").innerText(), before);
    const nominal = await page.locator("#history-chart").evaluate(readFirstSeriesValue);
    await page.locator('[data-value-mode="real"]').click();
    const adjusted = await page.locator("#history-chart").evaluate(readFirstSeriesValue);
    assert.notEqual(adjusted, nominal);
    assert.match(await page.locator(".account-ledger-change").first().innerText(), language ? /inflation/i : /inflazione/i);
    await page.locator('[data-value-mode="nominal"]').click();
    await page.locator('[data-ledger-row][data-account-id="taxRevenue"]').click();
    assert.ok(await page.locator("#sankey-detail").isVisible());
    await page.waitForFunction(sankeyDetailReachedTop);
    await page.locator("#detail-close").click();
    await page.locator("[data-flow-toggle]").click();
    assert.ok(await page.locator("#account-sankey svg").isVisible());
    assert.equal(await page.locator("[data-account-ledger]").isVisible(), false);
    await page.locator("[data-flow-toggle]").click();
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      assert.ok(await page.locator("[data-account-ledger]").isVisible());
      await page.waitForFunction(() => document.documentElement.scrollWidth <= innerWidth);
    }
    for (const width of [820, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      assert.ok(await page.locator("[data-account-ledger]").isVisible());
      assert.equal(await page.locator("#account-sankey").isVisible(), false);
      assert.equal(await page.locator("#account-kpis").isVisible(), false);
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log("Mobile accounts passed: IT/EN ledger, year, drilldown, full-flow toggle, 320/390 and 820/1280 desktop.");
} finally {
  await browser.close();
}
