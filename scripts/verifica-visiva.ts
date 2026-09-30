// Verifica visiva: fotografa a pagina intera le pagine indicate, a ogni larghezza e in ogni
// tema, e scrive accanto alle immagini un JSON con lo scorrimento orizzontale e gli errori
// della console di ogni vista. Non fa parte di npm run check (serve un server acceso e un
// browser): si lancia a mano, e le immagini vanno poi aperte e guardate una per una, perché
// i numeri del JSON non vedono un'etichetta tagliata o un grafico vuoto.
//
//   npm run verifica:visiva -- --port 4173 --pages pensioni,debito-pubblico
//   npm run verifica:visiva -- --port 4173 --pages en/pensioni --widths 390 --themes light
//   npm run verifica:visiva -- --origin https://www.comesiamomessi.it --pages pensioni --widths 390
//
// Valori di partenza: --widths 390,820,1280, --themes light,dark, --out verifica, --port 4173.
// Esce con 1 se una vista scorre di lato, scrive un errore in console, risponde con un codice
// HTTP di errore o non prende il tema chiesto.
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { chromium, type Browser } from "playwright";
import { loadSitePage, siteOrigin, sitePages, stubAnalytics } from "./browser-pages.ts";
import { ScriptError } from "./errors.ts";

type ThemeName = "light" | "dark";

interface ViewReport {
  readonly page: string;
  readonly url: string;
  readonly width: number;
  readonly theme: ThemeName;
  readonly appliedTheme: string | null;
  readonly httpStatus: number | null;
  readonly overflowPx: number;
  readonly consoleErrors: readonly string[];
  readonly screenshot: string;
}

interface ViewMeasure {
  readonly overflowPx: number;
  readonly appliedTheme: string | null;
}

// Eseguita nella pagina prima di ogni suo script (addInitScript): la stessa chiave che legge lo
// script in linea nell'<head> di ogni pagina. Niente riferimenti esterni, perché Playwright la
// serializza; la guardia sul protocollo evita il localStorage di about:blank, che lo rifiuta.
function storeTheme(theme: ThemeName): void {
  if (location.protocol === "http:" || location.protocol === "https:") localStorage.setItem("come-siamo-messi:tema", theme);
}

// Eseguita nella pagina: quanto il documento è più largo della finestra, e il tema applicato.
function measureView(): ViewMeasure {
  const root = document.documentElement;
  return { overflowPx: Math.max(0, root.scrollWidth - root.clientWidth), appliedTheme: root.dataset["theme"] ?? null };
}

function listOption(value: string | undefined, fallback: string): string[] {
  return (value ?? fallback)
    .split(",")
    .map(item => item.trim())
    .filter(item => item !== "");
}

function parseWidth(value: string): number {
  const width = Number(value);
  if (!Number.isInteger(width) || width < 280 || width > 2560) throw new ScriptError(`larghezza non valida: ${value}`);
  return width;
}

function parseThemeName(value: string): ThemeName {
  if (value === "light" || value === "dark") return value;
  throw new ScriptError(`tema non valido: ${value} (light o dark)`);
}

// "/" diventa "home", "/en/pensioni" diventa "en-pensioni": un nome di file per vista.
function fileSlug(page: string): string {
  const slug = page
    .replace(/^\/+|\/+$/g, "")
    .replace(/[^a-z0-9]+/gi, "-")
    .replace(/^-|-$/g, "");
  return slug === "" ? "home" : slug;
}

async function captureView(browser: Browser, origin: string, page: string, width: number, theme: ThemeName, out: string): Promise<ViewReport> {
  const phone = width < 768;
  const context = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: "reduce" });
  try {
    await context.addInitScript(storeTheme, theme);
    await stubAnalytics(context);
    const tab = await context.newPage();
    const consoleErrors: string[] = [];
    tab.on("console", message => {
      if (message.type() === "error") consoleErrors.push(message.text());
    });
    tab.on("pageerror", error => consoleErrors.push(error.message));
    const url = new URL(page, origin).href;
    const httpStatus = await loadSitePage(tab, url);
    const measure = await tab.evaluate(measureView);
    const screenshot = join(out, `${fileSlug(page)}-${width}-${theme}.png`);
    await tab.screenshot({ path: screenshot, fullPage: true });
    return { page, url, width, theme, appliedTheme: measure.appliedTheme, httpStatus, overflowPx: measure.overflowPx, consoleErrors, screenshot };
  } finally {
    await context.close();
  }
}

// "1 errore", "2 errori": anche l'uscita di uno script è italiano letto da qualcuno.
function countOf(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

function problemsOf(view: ViewReport): string[] {
  const problems: string[] = [];
  if (view.httpStatus === null || view.httpStatus >= 400) problems.push(`HTTP ${view.httpStatus ?? "senza risposta"}`);
  if (view.appliedTheme !== view.theme) problems.push(`tema applicato ${view.appliedTheme ?? "nessuno"}`);
  if (view.overflowPx > 0) problems.push(`scorre di lato di ${view.overflowPx} px`);
  if (view.consoleErrors.length > 0) problems.push(`${countOf(view.consoleErrors.length, "errore", "errori")} in console`);
  return problems;
}

async function runVisualCheck(): Promise<void> {
  const { values } = parseArgs({
    options: {
      pages: { type: "string" },
      widths: { type: "string" },
      themes: { type: "string" },
      port: { type: "string" },
      origin: { type: "string" },
      out: { type: "string" }
    },
    strict: true
  });
  const pages = sitePages(values.pages);
  const widths = listOption(values.widths, "390,820,1280").map(parseWidth);
  const themes = listOption(values.themes, "light,dark").map(parseThemeName);
  const origin = siteOrigin(values.origin, values.port);
  const out = values.out ?? "verifica";
  await mkdir(out, { recursive: true });

  const browser = await chromium.launch();
  const views: ViewReport[] = [];
  try {
    for (const page of pages) {
      for (const width of widths) {
        for (const theme of themes) views.push(await captureView(browser, origin, page, width, theme, out));
      }
    }
  } finally {
    await browser.close();
  }

  const report = join(out, "verifica-visiva.json");
  await writeFile(report, `${JSON.stringify({ origin, views }, null, 2)}\n`);
  let failing = 0;
  for (const view of views) {
    const problems = problemsOf(view);
    if (problems.length > 0) failing += 1;
    console.log(
      `${problems.length > 0 ? "NO" : "ok"}  ${view.page}  ${view.width}  ${view.theme}  ${problems.join("; ") || "nessun problema"}  ${view.screenshot}`
    );
    for (const message of view.consoleErrors) console.log(`      console: ${message}`);
  }
  console.log(`${countOf(views.length, "vista", "viste")}, ${failing} con problemi. Dati in ${report}. Ora apri e guarda ogni immagine.`);
  if (failing > 0) process.exitCode = 1;
}

await runVisualCheck();
