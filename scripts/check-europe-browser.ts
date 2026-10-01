// Optional browser regression check. Requires Playwright, not a production dependency.
// PLAYWRIGHT_MODULE can point to a bundled playwright/index.mjs.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { isEuropeWireSnapshot, type EuropeMetric, type EuropeSnapshot, type EuropeUnit } from "../src/site/types.ts";
import { decodeEuropeSnapshot, encodeEuropeSnapshot } from "../src/site/europe-wire.ts";
import { ScriptError, SnapshotShapeError } from "./errors.ts";

// La sola parte dell'API di Playwright che questo script usa. È locale (non i tipi del
// pacchetto vero) perché PLAYWRIGHT_MODULE può puntare a una copia diversa da quella in
// node_modules, e perché l'import dinamico sotto ha una specificazione non letterale:
// tsc non può risolvere i tipi reali di un modulo scelto a runtime.
interface Keyboard {
  press(key: string): Promise<void>;
}

interface Route {
  fulfill(options: { readonly json?: unknown; readonly status?: number; readonly body?: string }): Promise<void>;
}

interface Locator {
  first(): Locator;
  waitFor(): Promise<void>;
  count(): Promise<number>;
  allTextContents(): Promise<string[]>;
  focus(): Promise<void>;
  click(): Promise<void>;
  isVisible(): Promise<boolean>;
  innerText(): Promise<string>;
  selectOption(value: string): Promise<readonly string[]>;
  inputValue(): Promise<string>;
  check(): Promise<void>;
  uncheck(): Promise<void>;
  isChecked(): Promise<boolean>;
  getAttribute(name: string): Promise<string | null>;
  evaluate<T>(pageFunction: (element: HTMLElement) => T): Promise<T>;
  evaluateAll<T>(pageFunction: (elements: HTMLElement[]) => T): Promise<T>;
}

interface Page {
  on(event: "pageerror", handler: (error: Error) => void): void;
  goto(url: string): Promise<void>;
  locator(selector: string): Locator;
  setViewportSize(size: { readonly width: number; readonly height: number }): Promise<void>;
  readonly keyboard: Keyboard;
  evaluate<T>(pageFunction: () => T): Promise<T>;
  waitForFunction(pageFunction: () => unknown): Promise<unknown>;
  close(): Promise<void>;
  route(urlPattern: string, handler: (route: Route) => Promise<void> | void): Promise<void>;
  unroute(urlPattern: string): Promise<void>;
  reload(): Promise<void>;
}

interface Browser {
  newPage(options?: { readonly viewport?: { readonly width: number; readonly height: number } }): Promise<Page>;
  close(): Promise<void>;
}

interface BrowserType {
  launch(options?: { readonly headless?: boolean }): Promise<Browser>;
}

interface PlaywrightModule {
  readonly chromium: BrowserType;
}

// La forma minima che ci basta riconoscere: un chromium con un launch() richiamabile.
// Non è una validazione completa del pacchetto, solo il confine minimo per non lasciar
// lasciar passare un valore senza tipo oltre l'import dinamico.
function isPlaywrightModule(value: unknown): value is PlaywrightModule {
  if (typeof value !== "object" || value === null || !("chromium" in value)) return false;
  const chromium = value.chromium;
  return typeof chromium === "object" && chromium !== null && "launch" in chromium && typeof chromium.launch === "function";
}

async function loadPlaywright(specifier: string): Promise<PlaywrightModule> {
  const playwrightModule: unknown = await import(specifier);
  if (!isPlaywrightModule(playwrightModule)) throw new ScriptError(`Modulo Playwright non nella forma attesa: ${specifier}`);
  return playwrightModule;
}

// Uno snapshot mutabile di public/data/europe.json, solo per i rami toccati dal fixture
// più sotto (source e geographies restano quelli letti, mai riscritti). EuropeSnapshot e
// i suoi campi sono tutti in sola lettura (src/site/types.ts): qui serve poterli
// modificare per simulare una pubblicazione parziale o mancante.
type MutableEuropeYearSeries = Record<string, { value: number | null; flag: string }>;
type MutableEuropeGeoSeries = Record<string, MutableEuropeYearSeries>;
type MutableEuropeUnitSeries = Partial<Record<EuropeUnit, MutableEuropeGeoSeries>>;
interface MutableEuropeSnapshot {
  readonly source: EuropeSnapshot["source"];
  readonly geographies: EuropeSnapshot["geographies"];
  series: Partial<Record<EuropeMetric, MutableEuropeUnitSeries>>;
}

function cloneEuropeSnapshot(value: EuropeSnapshot): MutableEuropeSnapshot {
  return structuredClone(value);
}

// Un valore che ci si aspetta presente: se manca lo snapshot, o l'elemento di pagina, non
// ha la forma su cui il fixture conta, ed è meglio fermarsi con un errore leggibile che
// proseguire con null/undefined.
function required<T>(value: T | null | undefined, message: string): T {
  if (value === null || value === undefined) throw new ScriptError(message);
  return value;
}

function geoSeriesFor(snapshot: MutableEuropeSnapshot, metric: EuropeMetric, unit: EuropeUnit): MutableEuropeGeoSeries {
  const unitSeries = required(snapshot.series[metric], `Serie mancante per ${metric}`);
  return required(unitSeries[unit], `Unita' mancante per ${metric}/${unit}`);
}

// Le tre funzioni sotto sono passate direttamente a locator.evaluate(): Playwright le
// serializza con toString() e le esegue nel browser, quindi non possono vedere né gli
// import di questo modulo né altre funzioni di questo file (una chiamata a una funzione
// sorella non sopravvive alla serializzazione). Restano perciò completamente autonome,
// ripetendo ciascuna in loco la verifica della forma di window.echarts.
function chartFirstSeriesLength(node: HTMLElement): number {
  function isLibrary(value: unknown): value is { getInstanceByDom: (element: HTMLElement) => unknown } {
    return typeof value === "object" && value !== null && "getInstanceByDom" in value && typeof value.getInstanceByDom === "function";
  }
  function isInstance(value: unknown): value is { getOption: () => unknown } {
    return typeof value === "object" && value !== null && "getOption" in value && typeof value.getOption === "function";
  }
  const library: unknown = window.echarts;
  if (!isLibrary(library)) throw new Error("echarts non e' caricato in pagina");
  const instance = library.getInstanceByDom(node);
  if (!isInstance(instance)) throw new Error("nessuna istanza echarts su questo nodo");
  const option: unknown = instance.getOption();
  if (typeof option !== "object" || option === null || !("series" in option) || !Array.isArray(option.series)) {
    throw new Error("opzioni del grafico senza serie");
  }
  const first: unknown = option.series[0];
  if (typeof first !== "object" || first === null || !("data" in first) || !Array.isArray(first.data)) {
    throw new Error("prima serie senza dati");
  }
  const data: readonly unknown[] = first.data;
  return data.length;
}

function chartFirstSeriesValues(node: HTMLElement): readonly number[] {
  function isLibrary(value: unknown): value is { getInstanceByDom: (element: HTMLElement) => unknown } {
    return typeof value === "object" && value !== null && "getInstanceByDom" in value && typeof value.getInstanceByDom === "function";
  }
  function isInstance(value: unknown): value is { getOption: () => unknown } {
    return typeof value === "object" && value !== null && "getOption" in value && typeof value.getOption === "function";
  }
  const library: unknown = window.echarts;
  if (!isLibrary(library)) throw new Error("echarts non e' caricato in pagina");
  const instance = library.getInstanceByDom(node);
  if (!isInstance(instance)) throw new Error("nessuna istanza echarts su questo nodo");
  const option: unknown = instance.getOption();
  if (typeof option !== "object" || option === null || !("series" in option) || !Array.isArray(option.series)) {
    throw new Error("opzioni del grafico senza serie");
  }
  const first: unknown = option.series[0];
  if (typeof first !== "object" || first === null || !("data" in first) || !Array.isArray(first.data)) {
    throw new Error("prima serie senza dati");
  }
  const data: readonly unknown[] = first.data;
  return data.map(row => {
    if (typeof row !== "object" || row === null || !("value" in row) || typeof row.value !== "number") {
      throw new Error("punto della serie senza valore numerico");
    }
    return row.value;
  });
}

function chartSeriesCount(node: HTMLElement): number {
  function isLibrary(value: unknown): value is { getInstanceByDom: (element: HTMLElement) => unknown } {
    return typeof value === "object" && value !== null && "getInstanceByDom" in value && typeof value.getInstanceByDom === "function";
  }
  function isInstance(value: unknown): value is { getOption: () => unknown } {
    return typeof value === "object" && value !== null && "getOption" in value && typeof value.getOption === "function";
  }
  const library: unknown = window.echarts;
  if (!isLibrary(library)) throw new Error("echarts non e' caricato in pagina");
  const instance = library.getInstanceByDom(node);
  if (!isInstance(instance)) throw new Error("nessuna istanza echarts su questo nodo");
  const option: unknown = instance.getOption();
  if (typeof option !== "object" || option === null || !("series" in option) || !Array.isArray(option.series)) {
    throw new Error("opzioni del grafico senza serie");
  }
  return option.series.length;
}

const snapshotPath = fileURLToPath(new URL("../public/data/europe.json", import.meta.url));
const parsedSnapshot: unknown = JSON.parse(await readFile(snapshotPath, "utf8"));
if (!isEuropeWireSnapshot(parsedSnapshot)) throw new SnapshotShapeError(snapshotPath, "Snapshot europe.json non nella forma attesa");
const snapshot: EuropeSnapshot = decodeEuropeSnapshot(parsedSnapshot);

const origin = process.env["EUROPE_ORIGIN"] ?? "http://127.0.0.1:4174";
const { chromium } = await loadPlaywright(process.env["PLAYWRIGHT_MODULE"] ?? "playwright");
const browser = await chromium.launch({ headless: true });
try {
  for (const lang of ["", "/en"]) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(`${origin}${lang}/europa`);
    await page.locator("[data-bars] svg").first().waitFor();
    assert.equal(await page.locator("[data-ranking] tbody tr").count(), 27);
    assert.equal(await page.locator(".europe-question").count(), 0);
    assert.equal(await page.locator('[data-control="extra"], [data-control="aggregate"]').count(), 0);
    const labels = await page.locator('[data-control="metric"] option').allTextContents();
    assert.deepEqual(
      labels,
      [...labels].sort((a, b) => a.localeCompare(b, lang ? "en" : "it"))
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('[data-control="metric"]').focus();
    for (const expected of ["unit"]) {
      await page.keyboard.press("Tab");
      assert.equal(
        await page.evaluate(() => {
          const active = document.activeElement;
          if (!(active instanceof HTMLElement)) throw new Error("nessun elemento attivo");
          return active.dataset["control"];
        }),
        expected,
        "keyboard order follows the visible controls"
      );
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    assert.equal(await page.locator("[data-bars]").evaluate(chartFirstSeriesLength), 5);
    for (const metric of ["pensions", "GF07", "GF09", "GF01", "GF02", "GF03", "GF04", "GF05", "GF06", "GF08", "GF10", "TOTAL", "debt"]) {
      await page.locator('[data-control="metric"]').selectOption(metric);
      for (const unit of ["gdp", "perCapita", ...(["TOTAL", "debt", "pensions"].includes(metric) ? [] : ["spending"])]) {
        await page.locator('[data-control="unit"]').selectOption(unit);
        assert.equal(await page.locator("[data-output]").isVisible(), true, `${metric}/${unit}`);
        assert.equal(await page.locator("[data-bars]").evaluate(chartFirstSeriesLength), 5);
        const barValues = await page.locator("[data-bars]").evaluate(chartFirstSeriesValues);
        assert.ok(
          barValues.every(
            (value, i) =>
              i === 0 ||
              Math.round(required(barValues[i - 1], "valore precedente mancante") * (unit === "perCapita" ? 1 : 10)) >=
                Math.round(value * (unit === "perCapita" ? 1 : 10))
          ),
          `${metric}/${unit}: comparison bars must be sorted from highest to lowest`
        );
        assert.doesNotMatch(await page.locator("[data-answer]").innerText(), /NaN|undefined/);
      }
    }
    await page.locator("[data-expand]").click();
    assert.equal(await page.locator("[data-bars]").evaluate(chartFirstSeriesLength), 27);
    await page.locator("[data-expand]").click();

    await page.locator('[data-control="year"]').focus();
    await page.locator('[data-control="year"]').selectOption("2020");
    assert.equal(await page.locator('[data-control="year"]').inputValue(), "2020");
    assert.equal(await page.locator('[data-control="year"]').evaluate(node => node === document.activeElement), true);
    await page.locator('[data-control="metric"]').selectOption("GF09");
    await page.locator('[data-control="unit"]').selectOption("spending");
    await page.locator('[data-control="metric"]').selectOption("debt");
    assert.match(await page.locator("[data-announcement]").innerText(), /% (del PIL|of GDP)/);
    await page.locator("[data-history] svg").waitFor();
    const selected = await page.locator("[data-history-geo]:checked").evaluateAll(nodes => nodes.map(node => node.dataset["historyGeo"]));
    assert.equal(selected.length, 5);
    assert.ok(selected.includes("IT"));
    assert.equal(await page.locator("[data-history]").evaluate(chartSeriesCount), 5);
    await page.locator(".europe-country-picker > summary").click();
    const unchecked = page.locator("[data-history-geo]:not(:checked)").first();
    const extra = required(await unchecked.getAttribute("data-history-geo"), "attributo data-history-geo mancante");
    await page.locator('[data-history-geo="' + extra + '"]').check();
    assert.equal(await page.locator("[data-history]").evaluate(chartSeriesCount), 6);
    await page.locator('[data-history-geo="' + extra + '"]').uncheck();
    assert.equal(await page.locator("[data-history]").evaluate(chartSeriesCount), 5);
    await page.locator('[data-remove-geo="IT"]').click();
    assert.equal(await page.locator('[data-history-geo="IT"]').isChecked(), false);
    assert.equal(await page.locator("[data-history-legend] button").count(), 4);
    await page.locator('[data-history-geo="IT"]').check();
    for (const geo of selected) await page.locator('[data-history-geo="' + required(geo, "codice paese mancante") + '"]').uncheck();
    assert.equal(await page.locator("[data-history]").evaluate(chartSeriesCount), 0);
    await page.locator('[data-history-geo="IT"]').check();
    await page.locator("[data-history-disclosure] > summary").click();
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await page.waitForFunction(() => document.documentElement.scrollWidth <= window.innerWidth);
      await page.evaluate(() => {
        window.scrollTo(0, 0);
      });
      const controlsBottom = await page.locator(".europe-controls").evaluate(node => node.getBoundingClientRect().bottom);
      const positions = await page.locator(".europe-controls select").evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().top));
      assert.ok(
        Math.abs(required(positions[0], "prima posizione mancante") - required(positions[1], "seconda posizione mancante")) < 1,
        "primary filters align inline on mobile"
      );
      assert.ok(controlsBottom < 650, `filters must be reachable in first mobile viewport: ${controlsBottom}`);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, `${lang}/${width}: page overflow`);
    }
    await page.goto(lang ? origin + "/en" : origin + "/");
    // La home apre sul carosello delle domande: si aspetta che la prima scheda abbia la sua
    // cifra, che è il segnale che gli snapshot sono arrivati. Prima si aspettava #hero-intro,
    // la frase sotto il titolo, che non esiste più.
    await page.waitForFunction(() => {
      const text = document.querySelector("[data-slide-value]")?.textContent;
      if (typeof text !== "string") throw new Error("[data-slide-value] mancante o senza testo");
      return /\d/.test(text);
    });
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await page.evaluate(() => {
        window.scrollTo(0, 0);
      });
      for (const box of await page
        .locator(".home-mobile-explore a")
        .evaluateAll(nodes => nodes.map(node => ({ bottom: node.getBoundingClientRect().bottom, height: node.getBoundingClientRect().height })))) {
        assert.ok(box.bottom <= 844 && box.height >= 44, "home actions fit first mobile viewport");
      }
      assert.equal(await page.locator("#hero-intro").isVisible(), false);
    }
    await page.locator(".home-scroll-cue").click();
    await page.waitForFunction(() => location.hash === "#conti");
    await page.setViewportSize({ width: 1280, height: 900 });
    assert.equal(await page.locator(".home-mobile-explore").isVisible(), false);
    assert.equal(await page.locator("#hero-intro").isVisible(), true);
    await page.goto(`${origin}${lang}/debito-pubblico`);
    await page.locator("[data-bars] svg").first().waitFor();
    assert.equal(await page.locator("#debt-playground-stage").isVisible(), true);
    assert.equal(await page.locator('[data-control="metric"]').count(), 0);
    assert.deepEqual(errors, []);
    await page.close();
  }
  // A partial population release changes the common year, never mixes country years.
  const page = await browser.newPage();
  const partial = cloneEuropeSnapshot(snapshot);
  const debtPCGDP = geoSeriesFor(partial, "debt", "PC_GDP");
  const debtIT = required(debtPCGDP["IT"], "Italia mancante in debt/PC_GDP");
  const latest = Math.max(...Object.keys(debtIT).map(Number));
  const populationNR = geoSeriesFor(partial, "populationJanuary", "NR");
  const populationIT = required(populationNR["IT"], "Italia mancante in populationJanuary/NR");
  populationIT[latest + 1] = { value: null, flag: "m" };
  await page.route("**/data/europe.json", route => route.fulfill({ json: encodeEuropeSnapshot(partial) }));
  await page.goto(`${origin}/europa`);
  await page.locator("[data-bars] svg").first().waitFor();
  await page.locator('[data-control="unit"]').selectOption("perCapita");
  assert.ok(Number(await page.locator('[data-control="year"]').inputValue()) < latest);
  assert.match(await page.locator("[data-announcement]").innerText(), /Anno aggiornato/);
  await page.unroute("**/data/europe.json");
  const empty = cloneEuropeSnapshot(snapshot);
  delete geoSeriesFor(empty, "debt", "PC_GDP")["IT"];
  await page.route("**/data/europe.json", route => route.fulfill({ json: encodeEuropeSnapshot(empty) }));
  await page.reload();
  await page.locator("[data-announcement]").waitFor();
  assert.equal(await page.locator("[data-output]").isVisible(), false);
  assert.match(await page.locator("[data-announcement]").innerText(), /Nessun anno comune/);
  await page.unroute("**/data/europe.json");
  await page.route("**/data/europe.json", route => route.fulfill({ status: 503, body: "Unavailable" }));
  await page.goto(`${origin}/debito-pubblico`);
  await page.locator('[data-europe][role="alert"]').waitFor();
  await page.locator("#debt-playground-stage svg").first().waitFor();
  assert.match(await page.locator("[data-europe]").innerText(), /non è disponibile/);
  await page.close();
  console.log(
    "Browser checks passed: IT/EN, all metrics and units, top five/full ranking, editable history countries, year next to chart, filters in first viewport, 390/320px, coverage gaps and isolated fetch failure."
  );
} finally {
  await browser.close();
}
