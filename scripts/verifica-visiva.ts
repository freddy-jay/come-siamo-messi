// Verifica visiva: fotografa a pagina intera le pagine indicate, a ogni larghezza e in ogni
// tema (con ogni <details> aperto), e scrive accanto alle immagini un JSON con, per ogni vista,
// lo scorrimento orizzontale, gli errori della console e i due controlli sulle schede di
// scripts/card-checks.ts: lo spazio vuoto dentro una scheda (con i <details> chiusi e aperti) e
// la stessa cifra mostrata tre volte nella stessa scheda (com'è al primo arrivo). Non fa parte di
// npm run check (serve un server acceso e un browser): si lancia a mano, e le immagini vanno poi
// aperte e guardate una per una, perché i numeri non vedono un'etichetta tagliata.
//
//   npm run verifica:visiva -- --port 4173 --pages pensioni,debito-pubblico
//   npm run verifica:visiva -- --port 4173 --pages en/pensioni --widths 390 --themes light
//   npm run verifica:visiva -- --origin https://www.comesiamomessi.it --pages pensioni --widths 390
//
// Valori di partenza: --widths 390,820,1280,1440, --themes light,dark, --out verifica, --port 4173.
// Esce con 1 se una vista scorre di lato, scrive un errore in console, risponde con un codice
// HTTP di errore, chiede un file che risponde 4xx o 5xx, non prende il tema chiesto, ha una scheda
// con spazio vuoto o una cifra ripetuta. Per la build del deploy: npm run build, poi
// SITE_ROOT=dist node server.ts, poi questo script sulla stessa porta.
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { chromium, type Browser, type Page } from "playwright";
import { loadSitePage, siteOrigin, sitePages, stubAnalytics } from "./browser-pages.ts";
import {
  deadSpaceFinding,
  repeatedFigures,
  type Box,
  type CardGeometry,
  type CardText,
  type ColumnSample,
  type DeadSpaceFinding,
  type RepeatedFigure
} from "./card-checks.ts";
import { ScriptError } from "./errors.ts";

type ThemeName = "light" | "dark";
type DetailsState = "chiusi" | "aperti";

interface DeadSpaceReport extends DeadSpaceFinding {
  readonly details: DetailsState;
}

interface ViewReport {
  readonly page: string;
  readonly url: string;
  readonly width: number;
  readonly theme: ThemeName;
  readonly appliedTheme: string | null;
  readonly httpStatus: number | null;
  readonly overflowPx: number;
  readonly consoleErrors: readonly string[];
  readonly failedRequests: readonly string[];
  readonly deadSpace: readonly DeadSpaceReport[];
  readonly repeatedFigures: readonly RepeatedFigure[];
  readonly screenshot: string;
}

interface ViewMeasure {
  readonly overflowPx: number;
  readonly appliedTheme: string | null;
}

interface CardSamples {
  readonly geometry: readonly CardGeometry[];
  readonly texts: readonly CardText[];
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

function openAllDetails(): void {
  for (const details of document.querySelectorAll("main details:not([open])")) {
    if (details instanceof HTMLDetailsElement) details.open = true;
  }
}

// Eseguita nella pagina, autosufficiente perché Playwright la serializza. Misura, non decide:
// per ogni scheda dentro <main> restituisce i rettangoli del contenuto visibile, le colonne e i
// testi visibili; i giudizi stanno in card-checks.ts.
//
// Una scheda è un article, section o aside, o un elemento con una classe che finisce in card,
// panel, shell o playground (analysis-card, europe-panel, sankey-shell, analysis-playground…),
// largo almeno 240 px e alto almeno 120. Ogni contenuto appartiene alla scheda più interna che lo
// contiene: per la scheda madre una scheda figlia è un blocco pieno. Contenuto visibile vuol dire
// righe di testo, svg, canvas, immagini, campi e pulsanti, e i rettangoli colorati senza figli,
// tagliati dagli antenati che nascondono quello che sborda. Una colonna è un elemento affiancato
// a un fratello, largo almeno un quinto della scheda: la sua altezza è quella della riga, cioè del
// più alto fra i fratelli affiancati. Il testo delle tabelle non entra nel conteggio delle cifre:
// in una tabella due celle uguali sono due dati, non una cifra ripetuta.
function collectCards(): CardSamples {
  const main = document.querySelector("main") ?? document.body;
  const cardClass = /(^|-)(card|panel|shell|playground)$/;
  const graphic = "svg, canvas, img, video, iframe, input, select, textarea, button, progress, meter, hr";
  const isCard = (element: Element): boolean => {
    if (!element.matches("article, section, aside") && ![...element.classList].some(name => cardClass.test(name))) return false;
    const rect = element.getBoundingClientRect();
    return rect.width >= 240 && rect.height >= 120;
  };
  const cards = [...main.querySelectorAll("*")].filter(isCard);
  const cardSet = new Set(cards);
  const innermostCard = (element: Element): Element | null => {
    for (let node: Element | null = element; node !== null; node = node.parentElement) if (cardSet.has(node)) return node;
    return null;
  };
  const transparent = (colour: string): boolean => colour === "transparent" || colour === "rgba(0, 0, 0, 0)";
  const painted = (style: CSSStyleDeclaration): boolean =>
    !transparent(style.backgroundColor) ||
    [style.borderTopWidth, style.borderRightWidth, style.borderBottomWidth, style.borderLeftWidth].some(width => Number.parseFloat(width) > 0);
  // La parte visibile di un rettangolo: niente se l'elemento è nascosto o largo un pixel (il testo
  // per i lettori di schermo), tagliato dagli antenati con overflow fino alla scheda.
  const visibleBox = (element: Element, card: Element, rect: DOMRect): Box | null => {
    if (!element.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return null;
    let { top, bottom, left, right } = rect;
    for (let node: Element | null = element; node !== null && node !== card.parentElement; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.display === "contents") continue;
      const box = node.getBoundingClientRect();
      if (box.width <= 1 || box.height <= 1) return null;
      if (node !== element && (style.overflowX !== "visible" || style.overflowY !== "visible")) {
        top = Math.max(top, box.top);
        bottom = Math.min(bottom, box.bottom);
        left = Math.max(left, box.left);
        right = Math.min(right, box.right);
      }
    }
    return bottom > top && right > left ? { top: top + scrollY, bottom: bottom + scrollY, left, right } : null;
  };
  const textRects = (element: Element): DOMRect[] => {
    const rects: DOMRect[] = [];
    for (const node of element.childNodes) {
      if (node.nodeType !== Node.TEXT_NODE || (node.textContent ?? "").trim() === "") continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const rect of range.getClientRects()) if (rect.width > 0 && rect.height > 0) rects.push(rect);
    }
    return rects;
  };
  const label = (element: Element): string => {
    const name = `${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ""}${element.classList[0] ? `.${element.classList[0]}` : ""}`;
    const heading = (element.querySelector("h1, h2, h3, h4")?.textContent ?? "").replace(/\s+/g, " ").trim();
    return heading === "" ? name : `${name} «${heading.length > 60 ? `${heading.slice(0, 60)}…` : heading}»`;
  };
  const geometry: CardGeometry[] = [];
  const texts: CardText[] = [];
  for (const card of cards) {
    const cardRect = card.getBoundingClientRect();
    const content: Box[] = [];
    const add = (element: Element, rect: DOMRect): void => {
      const box = visibleBox(element, card, rect);
      if (box) content.push(box);
    };
    const visit = (element: Element): void => {
      for (const rect of textRects(element)) add(element, rect);
      for (const child of element.children) {
        if (cardSet.has(child) || child.matches(graphic)) {
          add(child, child.getBoundingClientRect());
          continue;
        }
        if (child.children.length === 0 && painted(getComputedStyle(child))) add(child, child.getBoundingClientRect());
        visit(child);
      }
    };
    visit(card);
    const limit = Math.min(0.2 * cardRect.height, 200);
    const columns: ColumnSample[] = [];
    const cardBox = { top: cardRect.top + scrollY, bottom: cardRect.bottom + scrollY, left: cardRect.left, right: cardRect.right };
    for (const element of card.querySelectorAll("*")) {
      const parent = element.parentElement;
      if (parent === null || innermostCard(element) !== card || element.closest("svg") !== null) continue;
      const box = visibleBox(element, card, element.getBoundingClientRect());
      if (box === null || box.bottom - box.top <= limit || box.right - box.left < 0.2 * cardRect.width) continue;
      let rowTop = box.top;
      let rowBottom = box.bottom;
      let beside = false;
      for (const sibling of parent.children) {
        if (sibling === element) continue;
        const other = visibleBox(sibling, card, sibling.getBoundingClientRect());
        if (other === null) continue;
        const vertical = Math.min(box.bottom, other.bottom) - Math.max(box.top, other.top);
        const horizontal = Math.min(box.right, other.right) - Math.max(box.left, other.left);
        if (vertical > 0 && horizontal <= 1) {
          beside = true;
          rowTop = Math.min(rowTop, other.top);
          rowBottom = Math.max(rowBottom, other.bottom);
        }
      }
      if (beside) columns.push({ label: label(element), top: rowTop, bottom: rowBottom, left: box.left, right: box.right });
    }
    geometry.push({ label: label(card), ...cardBox, columns, content });
    const cardTexts: string[] = [];
    const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      const parent = node.parentElement;
      const text = node.textContent ?? "";
      if (parent === null || text.trim() === "" || innermostCard(parent) !== card || parent.closest("table") !== null) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const rect = range.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0 && visibleBox(parent, card, rect) !== null) cardTexts.push(text);
    }
    texts.push({ label: label(card), texts: cardTexts });
  }
  return { geometry, texts };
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

async function deadSpaceIn(tab: Page, details: DetailsState): Promise<DeadSpaceReport[]> {
  const samples = await tab.evaluate(collectCards);
  return samples.geometry.flatMap(card => {
    const finding = deadSpaceFinding(card);
    return finding ? [{ ...finding, details }] : [];
  });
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
    // Il registro delle richieste: ogni 4xx e 5xx e ogni richiesta senza risposta, con l'indirizzo.
    // Sulla build di npm run build è il modo di vedere un file che manca da site-assets.json. Web
    // Analytics di Vercel resta fuori: in locale non esiste, ed è comunque sostituito (stubAnalytics).
    const failedRequests: string[] = [];
    tab.on("response", response => {
      const path = new URL(response.url()).pathname;
      if (response.status() >= 400 && path !== "/_vercel/insights/script.js") failedRequests.push(`${response.status()} ${path}`);
    });
    // Un 404 su uno script arriva anche come richiesta interrotta: basta una riga per indirizzo.
    tab.on("requestfailed", request => {
      const path = new URL(request.url()).pathname;
      if (!failedRequests.some(entry => entry.endsWith(` ${path}`))) failedRequests.push(`senza risposta ${path}: ${request.failure()?.errorText ?? ""}`);
    });
    const url = new URL(page, origin).href;
    const httpStatus = await loadSitePage(tab, url);
    // Le cifre si contano come le vede chi arriva; lo spazio vuoto con i dettagli chiusi e aperti.
    const firstLook = await tab.evaluate(collectCards);
    const repeated = firstLook.texts.flatMap(repeatedFigures);
    const closedSpace = firstLook.geometry.flatMap(card => {
      const finding = deadSpaceFinding(card);
      return finding ? [{ ...finding, details: "chiusi" as const }] : [];
    });
    await tab.evaluate(openAllDetails);
    await tab.waitForTimeout(800);
    const openSpace = await deadSpaceIn(tab, "aperti");
    const measure = await tab.evaluate(measureView);
    const screenshot = join(out, `${fileSlug(page)}-${width}-${theme}.png`);
    await tab.screenshot({ path: screenshot, fullPage: true });
    return {
      page,
      url,
      width,
      theme,
      appliedTheme: measure.appliedTheme,
      httpStatus,
      overflowPx: measure.overflowPx,
      consoleErrors,
      failedRequests,
      deadSpace: [...closedSpace, ...openSpace],
      repeatedFigures: repeated,
      screenshot
    };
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
  if (view.failedRequests.length > 0) problems.push(countOf(view.failedRequests.length, "richiesta fallita", "richieste fallite"));
  if (view.deadSpace.length > 0) problems.push(`${countOf(view.deadSpace.length, "scheda", "schede")} con spazio vuoto`);
  if (view.repeatedFigures.length > 0) problems.push(countOf(view.repeatedFigures.length, "cifra ripetuta", "cifre ripetute"));
  return problems;
}

function describeDeadSpace(finding: DeadSpaceReport): string {
  const share = Math.round(finding.share * 100);
  return `vuoto: ${finding.card}, dettagli ${finding.details}: fascia di ${Math.round(finding.size)} px (${share}% di ${Math.round(finding.cardHeight)} px) da ${Math.round(finding.top)} a ${Math.round(finding.bottom)} px, colonna ${finding.column}`;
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
  const widths = listOption(values.widths, "390,820,1280,1440").map(parseWidth);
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
    for (const request of view.failedRequests) console.log(`      richiesta: ${request}`);
    for (const finding of view.deadSpace) console.log(`      ${describeDeadSpace(finding)}`);
    for (const figure of view.repeatedFigures) console.log(`      cifra ripetuta: ${figure.card}: «${figure.figure}» ${figure.count} volte`);
  }
  console.log(`${countOf(views.length, "vista", "viste")}, ${failing} con problemi. Dati in ${report}. Ora apri e guarda ogni immagine.`);
  if (failing > 0) process.exitCode = 1;
}

await runVisualCheck();
