// Quanto si sposta la pagina mentre si carica (CLS), in cinque condizioni per pagina, perché ognuna
// ne scopre una parte: 390 px come un telefono (isMobile, tocco), 390 px con un browser da computer,
// 1280 px, e due volte su una rete lenta (i dati /data/*.json in ritardo, 1,2 s di partenza, e i
// caratteri di 0,6 s), a 390 come un telefono e a 1280. Soglia 0,05 (reviewing-design, A3 e G22).
// Con --filmstrip <cartella> fotografa anche la prima schermata a 300, 700 e 1500 ms con dati, script
// e caratteri in ritardo: il riquadro bianco, il «stanno arrivando…», il piede a metà schermo che un
// numero di CLS da solo nasconde. Non fa parte di npm run check: serve un server acceso e un browser.
// Esce con 1 se una misura supera la soglia.
//
//   npm run misura:cls -- --port 4173 --pages home,pensioni
//   npm run misura:cls -- --port 4173 --pages regioni --ritardo-dati 600
//   npm run misura:cls -- --port 4173 --pages regioni --filmstrip verifica/filmstrip
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { chromium, type Browser, type BrowserContext, type BrowserContextOptions } from "playwright";
import { siteOrigin, sitePages, stubAnalytics } from "./browser-pages.ts";
import { ScriptError } from "./errors.ts";
import { summarizeShifts, type ShiftEntry, type ShiftSummary } from "./layout-shift.ts";

interface Condition {
  readonly name: string;
  readonly options: BrowserContextOptions;
  readonly slow: boolean;
}

const PHONE: Readonly<BrowserContextOptions> = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const DESKTOP: Readonly<BrowserContextOptions> = { viewport: { width: 1280, height: 800 } };

const CONDITIONS: readonly Condition[] = [
  { name: "390 telefono", options: PHONE, slow: false },
  { name: "390 computer", options: { viewport: { width: 390, height: 844 } }, slow: false },
  { name: "1280", options: DESKTOP, slow: false },
  { name: "390 telefono, rete lenta", options: PHONE, slow: true },
  { name: "1280 rete lenta", options: DESKTOP, slow: true }
];

const FONT_DELAY_MS = 600;
const SCRIPT_DELAY_MS = 800;
const FILMSTRIP_MS = [300, 700, 1500] as const;

// Eseguita nella pagina prima di ogni suo script: raccoglie gli spostamenti in window.__shifts.
function observeShifts(): void {
  const store: ShiftEntry[] = [];
  Object.defineProperty(window, "__shifts", { value: store });
  new PerformanceObserver(list => {
    for (const entry of list.getEntries()) {
      const value = "value" in entry && typeof entry.value === "number" ? entry.value : 0;
      const hadRecentInput = "hadRecentInput" in entry && entry.hadRecentInput === true;
      const sources: string[] = [];
      if ("sources" in entry && Array.isArray(entry.sources)) {
        const list: readonly unknown[] = entry.sources;
        for (const source of list) {
          const node: unknown = typeof source === "object" && source !== null && "node" in source ? source.node : null;
          const element = node instanceof Element ? node : node instanceof Node ? node.parentElement : null;
          if (element !== null)
            sources.push(
              `${element.tagName.toLowerCase()}${element.id === "" ? "" : `#${element.id}`}${element.classList[0] ? `.${element.classList[0]}` : ""}`
            );
        }
      }
      store.push({ value, hadRecentInput, sources });
    }
  }).observe({ type: "layout-shift", buffered: true });
}

function readShifts(): ShiftEntry[] {
  const store: unknown = Reflect.get(window, "__shifts");
  return Array.isArray(store) ? store.filter((entry): entry is ShiftEntry => typeof entry === "object" && entry !== null && "value" in entry) : [];
}

const wait = (ms: number): Promise<void> =>
  new Promise(resolve => {
    setTimeout(resolve, ms);
  });

// La rete lenta: i dati in ritardo di dataDelay ms, i caratteri di 0,6 s, e con scripts anche gli
// script della pagina di 0,8 s (per vedere la pagina prima che il JavaScript arrivi).
async function slowDown(context: BrowserContext, dataDelay: number, scripts: boolean): Promise<void> {
  await context.route("**/data/*.json", async route => {
    await wait(dataDelay);
    await route.continue();
  });
  await context.route("**/fonts/**", async route => {
    await wait(FONT_DELAY_MS);
    await route.continue();
  });
  if (scripts) {
    await context.route("**/*.js", async route => {
      await wait(SCRIPT_DELAY_MS);
      await route.continue();
    });
  }
}

async function measureCondition(browser: Browser, url: string, condition: Condition, dataDelay: number): Promise<ShiftSummary> {
  const context = await browser.newContext({ ...condition.options, reducedMotion: "reduce" });
  try {
    await stubAnalytics(context);
    if (condition.slow) await slowDown(context, dataDelay, false);
    await context.addInitScript(observeShifts);
    const tab = await context.newPage();
    await tab.goto(url, { waitUntil: "networkidle" });
    await tab.evaluate(async () => {
      await document.fonts.ready;
    });
    await tab.waitForTimeout(1000);
    return summarizeShifts(await tab.evaluate(readShifts));
  } finally {
    await context.close();
  }
}

// La prima schermata a 300, 700 e 1500 ms dall'inizio della navigazione, con dati, script e
// caratteri in ritardo. Restituisce i percorsi delle immagini.
async function filmstrip(browser: Browser, url: string, slug: string, options: BrowserContextOptions, out: string, dataDelay: number): Promise<string[]> {
  const context = await browser.newContext({ ...options, reducedMotion: "reduce" });
  try {
    await stubAnalytics(context);
    await slowDown(context, dataDelay, true);
    const tab = await context.newPage();
    const width = options.viewport?.width ?? 0;
    const start = Date.now();
    await tab.goto(url, { waitUntil: "commit" });
    const paths: string[] = [];
    for (const ms of FILMSTRIP_MS) {
      await wait(Math.max(0, ms - (Date.now() - start)));
      const path = join(out, `${slug}-${width}-${ms}ms.png`);
      await tab.screenshot({ path });
      paths.push(path);
    }
    return paths;
  } finally {
    await context.close();
  }
}

async function measurePagesCls(): Promise<void> {
  const { values } = parseArgs({
    options: {
      pages: { type: "string" },
      port: { type: "string" },
      origin: { type: "string" },
      "ritardo-dati": { type: "string" },
      filmstrip: { type: "string" }
    },
    strict: true
  });
  const pages = sitePages(values.pages);
  const origin = siteOrigin(values.origin, values.port);
  const dataDelay = Number(values["ritardo-dati"] ?? "1200");
  if (!Number.isInteger(dataDelay) || dataDelay < 0 || dataDelay > 10000) throw new ScriptError(`ritardo dei dati non valido: ${values["ritardo-dati"] ?? ""}`);
  const browser = await chromium.launch();
  try {
    for (const page of pages) {
      const url = new URL(page, origin).href;
      for (const condition of CONDITIONS) {
        const summary = await measureCondition(browser, url, condition, dataDelay);
        if (!summary.ok) process.exitCode = 1;
        const worst = summary.worst.map(entry => `${entry.value.toFixed(3)} ${entry.sources.join(", ") || "?"}`).join(" | ");
        console.log(`${summary.ok ? "ok" : "NO"}  ${page}  ${condition.name}  CLS ${summary.cls.toFixed(3)}${worst === "" ? "" : `  (${worst})`}`);
      }
      if (values.filmstrip !== undefined) {
        await mkdir(values.filmstrip, { recursive: true });
        const slug = page.replace(/^\/+|\/+$/g, "").replace(/[^a-z0-9]+/gi, "-") || "home";
        for (const options of [PHONE, DESKTOP]) {
          for (const path of await filmstrip(browser, url, slug, options, values.filmstrip, dataDelay)) console.log(`      fotogramma: ${path}`);
        }
      }
    }
  } finally {
    await browser.close();
  }
}

await measurePagesCls();
