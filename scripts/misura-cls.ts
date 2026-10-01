// Quanto si sposta la pagina mentre si carica (CLS), in quattro condizioni per pagina, perché ognuna
// ne scopre una parte: 390 px come un telefono (isMobile, tocco), 390 px con un browser da computer,
// 1280 px, e 1280 px con i dati (/data/*.json) in ritardo di 1,2 s e i caratteri di 0,6 s, come su
// una rete lenta. Soglia 0,05 (reviewing-design, A3 e G22). Non fa parte di npm run check: serve un
// server acceso e un browser. Esce con 1 se una misura supera la soglia.
//
//   npm run misura:cls -- --port 4173 --pages home,pensioni
//   npm run misura:cls -- --origin https://www.comesiamomessi.it --pages home
import { parseArgs } from "node:util";
import { chromium, type Browser, type BrowserContextOptions } from "playwright";
import { siteOrigin, sitePages, stubAnalytics } from "./browser-pages.ts";
import { summarizeShifts, type ShiftEntry, type ShiftSummary } from "./layout-shift.ts";

interface Condition {
  readonly name: string;
  readonly options: BrowserContextOptions;
  readonly slow: boolean;
}

const CONDITIONS: readonly Condition[] = [
  { name: "390 telefono", options: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, slow: false },
  { name: "390 computer", options: { viewport: { width: 390, height: 844 } }, slow: false },
  { name: "1280", options: { viewport: { width: 1280, height: 800 } }, slow: false },
  { name: "1280 rete lenta", options: { viewport: { width: 1280, height: 800 } }, slow: true }
];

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

async function measureCondition(browser: Browser, url: string, condition: Condition): Promise<ShiftSummary> {
  const context = await browser.newContext({ ...condition.options, reducedMotion: "reduce" });
  try {
    await stubAnalytics(context);
    if (condition.slow) {
      await context.route("**/data/*.json", async route => {
        await wait(1200);
        await route.continue();
      });
      await context.route("**/fonts/**", async route => {
        await wait(600);
        await route.continue();
      });
    }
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

async function measurePagesCls(): Promise<void> {
  const { values } = parseArgs({ options: { pages: { type: "string" }, port: { type: "string" }, origin: { type: "string" } }, strict: true });
  const pages = sitePages(values.pages);
  const origin = siteOrigin(values.origin, values.port);
  const browser = await chromium.launch();
  try {
    for (const page of pages) {
      for (const condition of CONDITIONS) {
        const summary = await measureCondition(browser, new URL(page, origin).href, condition);
        if (!summary.ok) process.exitCode = 1;
        const worst = summary.worst.map(entry => `${entry.value.toFixed(3)} ${entry.sources.join(", ") || "?"}`).join(" | ");
        console.log(`${summary.ok ? "ok" : "NO"}  ${page}  ${condition.name}  CLS ${summary.cls.toFixed(3)}${worst === "" ? "" : `  (${worst})`}`);
      }
    }
  } finally {
    await browser.close();
  }
}

await measurePagesCls();
