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
  getAttribute(name: string): Promise<string | null>;
  evaluate<T>(pageFunction: (element: HTMLElement) => T): Promise<T>;
}

interface Page {
  on(event: "pageerror", handler: (error: Error) => void): void;
  goto(url: string): Promise<void>;
  locator(selector: string): Locator;
  setViewportSize(size: { readonly width: number; readonly height: number }): Promise<void>;
  evaluate<T>(pageFunction: () => T): Promise<T>;
  waitForFunction(pageFunction: () => unknown): Promise<unknown>;
  close(): Promise<void>;
  route(urlPattern: string, handler: (route: Route) => Promise<void> | void): Promise<void>;
  unroute(urlPattern: string): Promise<void>;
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

// La funzione sotto è passata direttamente a locator.evaluate(): Playwright la serializza con
// toString() e la esegue nel browser, quindi non può vedere né gli import di questo modulo né
// altre funzioni di questo file. Resta perciò autonoma, con la verifica della forma di
// window.echarts scritta in loco.
//
// I valori della prima serie delle barre, nell'ordine disegnato. Una riga di buco della classifica
// breve («… altri N paesi …») è un punto senza valore: qui diventa null.
function chartFirstSeriesValues(node: HTMLElement): readonly (number | null)[] {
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
    if (typeof row !== "object" || row === null || !("value" in row)) throw new Error("punto della serie senza valore");
    if (row.value === null) return null;
    if (typeof row.value !== "number") throw new Error("punto della serie con un valore non numerico");
    return row.value;
  });
}

const snapshotPath = fileURLToPath(new URL("../public/data/europe.json", import.meta.url));
const parsedSnapshot: unknown = JSON.parse(await readFile(snapshotPath, "utf8"));
if (!isEuropeWireSnapshot(parsedSnapshot)) throw new SnapshotShapeError(snapshotPath, "Snapshot europe.json non nella forma attesa");
const snapshot: EuropeSnapshot = decodeEuropeSnapshot(parsedSnapshot);

// I punti della pagina, come li scrive src/site/europe.ts. Su /europa il confronto completo sta in
// [data-europe-full]; dentro /debito-pubblico la versione ridotta (solo il debito, nessun menu della
// voce) sta in [data-europe-debt] e legge europe-debt.json. Anno, misura, tabella e fonte stanno nei
// «Dettagli, metodo e fonte» della scheda (D38), la misura è una fila di pillole
// ([data-europe-unit]) e la serie storica è un dettaglio della pagina, chiuso, con un menu per
// aggiungere paesi e un pulsante per toglierli.
const FULL = "[data-europe-full]";
const RANKING_DETAILS = `${FULL} .europe-ranking > .card-details`;
const HISTORY = `${FULL} [data-history-disclosure]`;

// Le pillole e il menu dell'anno stanno nei dettagli chiusi: si aprono una volta, prima di toccarli.
async function openDetails(page: Page, selector: string): Promise<void> {
  const open = await page.locator(selector).evaluate(node => node instanceof HTMLDetailsElement && node.open);
  if (!open) await page.locator(`${selector} > summary`).click();
}

// Le barre come le legge chi guarda: i paesi disegnati, in ordine, con le righe di buco a null.
async function barValues(page: Page, scope: string): Promise<readonly (number | null)[]> {
  return page.locator(`${scope} [data-bars]`).evaluate(chartFirstSeriesValues);
}

async function announcement(page: Page): Promise<string> {
  return page.locator(`${FULL} [data-announcement]`).innerText();
}

// Le colonne di paesi della tabella storica (la prima è l'anno).
async function historyColumns(page: Page): Promise<number> {
  return (await page.locator(`${HISTORY} [data-history-table] thead th`).count()) - 1;
}

const origin = process.env["EUROPE_ORIGIN"] ?? "http://127.0.0.1:4174";
const { chromium } = await loadPlaywright(process.env["PLAYWRIGHT_MODULE"] ?? "playwright");
const browser = await chromium.launch({ headless: true });
try {
  for (const lang of ["", "/en"]) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(`${origin}${lang}/europa`);
    await page.locator(`${FULL} [data-bars] svg`).first().waitFor();
    // La tabella dei dettagli è la classifica completa: ha preso il posto del vecchio pulsante
    // «mostra tutti» ([data-expand]), che allargava le barre a ventisette righe.
    assert.equal(await page.locator(`${FULL} [data-ranking] tbody tr`).count(), 27);
    // Comandi tolti: la domanda in un menu, aggregato e paesi extra, e la misura come menu a
    // tendina (oggi sono pillole). Se tornano, qualcuno ha rimesso una versione vecchia.
    assert.equal(await page.locator('.europe-question, [data-control="extra"], [data-control="aggregate"], [data-control="unit"]').count(), 0);
    const labels = await page.locator(`${FULL} [data-control="metric"] option`).allTextContents();
    assert.deepEqual(
      labels,
      [...labels].sort((a, b) => a.localeCompare(b, lang ? "en" : "it"))
    );
    await openDetails(page, RANKING_DETAILS);
    for (const metric of ["pensions", "GF07", "GF09", "GF01", "GF02", "GF03", "GF04", "GF05", "GF06", "GF08", "GF10", "TOTAL", "debt"]) {
      await page.locator(`${FULL} [data-control="metric"]`).selectOption(metric);
      const shareInapplicable = ["TOTAL", "debt", "pensions"].includes(metric);
      // La quota sulla spesa non vale per debito, spesa totale e pensioni: la pillola sparisce.
      assert.equal(await page.locator(`${FULL} [data-europe-unit="spending"]`).isVisible(), !shareInapplicable, `${metric}: pillola della quota sulla spesa`);
      for (const unit of ["gdp", "perCapita", ...(shareInapplicable ? [] : ["spending"])]) {
        await page.locator(`${FULL} [data-europe-unit="${unit}"]`).click();
        assert.equal(await page.locator(`${FULL} [data-europe-unit="${unit}"]`).getAttribute("aria-pressed"), "true", `${metric}/${unit}: pillola premuta`);
        assert.equal(await page.locator(`${FULL} [data-bars]`).isVisible(), true, `${metric}/${unit}`);
        // La classifica breve: i paesi della domanda (Italia, Francia, Germania) e i primi fino a
        // cinque, più l'ultimo della classifica; fra un gruppo e l'altro una riga di buco senza valore.
        const drawn = (await barValues(page, FULL)).filter((value): value is number => value !== null);
        assert.ok(drawn.length >= 5 && drawn.length <= 6, `${metric}/${unit}: ${drawn.length} paesi disegnati`);
        const precision = unit === "perCapita" ? 1 : 10;
        assert.ok(
          drawn.every((value, i) => i === 0 || Math.round(required(drawn[i - 1], "valore precedente mancante") * precision) >= Math.round(value * precision)),
          `${metric}/${unit}: comparison bars must be sorted from highest to lowest`
        );
        assert.equal(await page.locator(`${FULL} [data-ranking] tbody tr.is-italy`).count(), 1, `${metric}/${unit}: Italia nella tabella`);
        for (const text of [await page.locator(`${FULL} [data-ranking-caption]`).innerText(), await announcement(page)])
          assert.doesNotMatch(text, /NaN|undefined|null/, `${metric}/${unit}`);
      }
    }

    // L'anno si sceglie dai dettagli; il fuoco resta sul menu.
    const year = page.locator(`${FULL} [data-control="year"]`);
    await year.focus();
    await year.selectOption("2020");
    assert.equal(await year.inputValue(), "2020");
    assert.equal(await year.evaluate(node => node === document.activeElement), true);
    // Dalla quota sulla spesa al debito la misura torna a % del PIL, e l'annuncio lo dice.
    await page.locator(`${FULL} [data-control="metric"]`).selectOption("GF09");
    await page.locator(`${FULL} [data-europe-unit="spending"]`).click();
    await page.locator(`${FULL} [data-control="metric"]`).selectOption("debt");
    assert.match(await announcement(page), /% (del PIL|of GDP)/);
    assert.equal(await page.locator(`${FULL} [data-europe-unit="gdp"]`).getAttribute("aria-pressed"), "true");

    // La serie storica parte da Italia e UE-27; un paese si aggiunge dal menu e si toglie con il
    // suo pulsante. Le caselle di prima ([data-history-geo], .europe-country-picker, [data-remove-geo])
    // non esistono più, e il numero di serie del grafico non conta più i paesi scelti: le linee
    // chiare di contesto sono tutti gli altri Stati. Si contano le colonne della tabella.
    await page.locator(`${HISTORY} > summary`).click();
    await page.locator(`${HISTORY} [data-history] svg`).waitFor();
    await openDetails(page, `${HISTORY} .card-details`);
    assert.equal(await historyColumns(page), 2, "Italia e UE-27 di partenza");
    const add = page.locator(`${HISTORY} [data-history-add]`);
    const extra = required(await page.locator(`${HISTORY} [data-history-add] option[value="DE"]`).getAttribute("value"), "Germania non offerta");
    await add.selectOption(extra);
    assert.equal(await historyColumns(page), 3, `${extra} aggiunto`);
    assert.equal(await add.evaluate(node => node === document.activeElement), true, "il fuoco resta sul menu");
    await page.locator(`${HISTORY} [data-history-remove="${extra}"]`).click();
    assert.equal(await historyColumns(page), 2, `${extra} tolto`);
    assert.equal(await page.locator(`${HISTORY} [data-history-remove="${extra}"]`).count(), 0);

    // Telefono: niente scorrimento orizzontale, con i dettagli aperti. Il vecchio controllo sui
    // filtri nella prima schermata non vale più: sopra il confronto c'è la scheda della spesa per
    // funzione, e anno e misura stanno nei dettagli.
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await page.waitForFunction(() => document.documentElement.scrollWidth <= window.innerWidth);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, `${lang}/${width}: page overflow`);
    }
    await page.setViewportSize({ width: 1440, height: 1000 });

    // La home non si controlla più da qui: i suoi selettori (.home-mobile-explore, #hero-intro,
    // .home-scroll-cue) sono spariti con il carosello delle domande, che ha i suoi controlli nella
    // suite e2e (test/e2e/home-pes-deb.e2e.ts).

    // Dentro /debito-pubblico il confronto è ridotto al debito: nessun menu della voce.
    await page.goto(`${origin}${lang}/debito-pubblico`);
    await page.locator("[data-europe-debt] [data-bars] svg").first().waitFor();
    assert.equal(await page.locator("#debt-playground-stage").isVisible(), true);
    assert.equal(await page.locator('[data-europe-debt] [data-control="metric"]').count(), 0);
    assert.ok((await barValues(page, "[data-europe-debt]")).some(value => value !== null));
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
  await page.locator(`${FULL} [data-bars] svg`).first().waitFor();
  await openDetails(page, RANKING_DETAILS);
  await page.locator(`${FULL} [data-europe-unit="perCapita"]`).click();
  assert.ok(Number(await page.locator(`${FULL} [data-control="year"]`).inputValue()) < latest);
  assert.match(await announcement(page), /Anno aggiornato/);
  await page.unroute("**/data/europe.json");
  const empty = cloneEuropeSnapshot(snapshot);
  delete geoSeriesFor(empty, "debt", "PC_GDP")["IT"];
  await page.route("**/data/europe.json", route => route.fulfill({ json: encodeEuropeSnapshot(empty) }));
  // Un indirizzo pulito, non reload(): il passo prima ha scritto ?misura=perCapita nell'indirizzo,
  // e il valore per abitante non legge la serie in % del PIL che qui manca.
  await page.goto(`${origin}/europa`);
  await page.locator(`${FULL} [data-announcement]`).waitFor();
  // Senza anni comuni il riquadro delle barre si nasconde (hidden su [data-output]), invece di
  // restare una tela vuota alta quanto la classifica.
  assert.equal(await page.locator(`${FULL} .europe-ranking > [data-output]`).first().isVisible(), false, "riquadro delle barre senza anni");
  assert.match(await announcement(page), /Nessun anno comune/);
  await page.unroute("**/data/europe.json");
  // Il confronto dentro /debito-pubblico legge europe-debt.json, non europe.json: è quello il file
  // da far mancare. La scheda del debito resta in piedi.
  await page.route("**/data/europe-debt.json", route => route.fulfill({ status: 503, body: "Unavailable" }));
  await page.goto(`${origin}/debito-pubblico`);
  await page.locator('[data-europe-debt][role="alert"]').waitFor();
  await page.locator("#debt-playground-stage svg").first().waitFor();
  assert.match(await page.locator("[data-europe-debt]").innerText(), /non è disponibile/);
  await page.close();
  console.log(
    "Browser checks passed: IT/EN, all metrics and unit pills, short ranking and full table, year in the details, history countries added and removed, 390/320px, coverage gaps and isolated fetch failure."
  );
} finally {
  await browser.close();
}
