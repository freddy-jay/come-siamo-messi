// Verifica visiva: fotografa a pagina intera le pagine indicate, a ogni larghezza e in ogni
// tema (con ogni <details> aperto), e scrive accanto alle immagini un JSON con, per ogni vista,
// lo scorrimento orizzontale, gli errori della console, le richieste fallite e i due controlli
// sulle schede di scripts/card-checks.ts, con le stesse regole di test/e2e/harness.ts (SITO-73,
// fascia vuota, con i <details> aperti e anche chiusi; SITO-74, cifra ripetuta, con i <details>
// aperti). Le schede-vetrina in griglia danno solo un avviso. Non fa parte di npm run check (serve
// un server acceso e un browser): si lancia a mano, e le immagini vanno poi aperte e guardate una
// per una, perché i numeri non vedono un'etichetta tagliata.
//
//   npm run verifica:visiva -- --port 4173 --pages pensioni,debito-pubblico
//   npm run verifica:visiva -- --port 4173 --pages en/pensioni --widths 390 --themes light
//   npm run verifica:visiva -- --origin https://www.comesiamomessi.it --pages pensioni --widths 390
//
// Valori di partenza: --widths 390,820,1280,1440, --themes light,dark, --out verifica, --port 4173.
// Esce con 1 se una vista scorre di lato, scrive un errore in console, risponde con un codice
// HTTP di errore, chiede un file che risponde 4xx o 5xx, non prende il tema chiesto, ha una scheda
// con una fascia vuota o una cifra ripetuta, o (sotto i 768 px) un comando più piccolo di 44×44
// px o un campo che scrive sotto i 16 px (scripts/control-checks.ts). Per la build del deploy: npm run build, poi
// SITE_ROOT=dist node server.ts, poi questo script sulla stessa porta.
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { chromium, type Browser, type Page } from "playwright";
import { loadSitePage, siteOrigin, sitePages, stubAnalytics } from "./browser-pages.ts";
import { CARD_SELECTOR, deadSpace, repeatedFigures, type Box, type CardGeometry, type DeadSpaceFinding, type RepeatedFigure } from "./card-checks.ts";
import { controlFindings, PHONE_MAX_WIDTH, type ControlFinding, type ControlSample } from "./control-checks.ts";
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
  // Le schede-vetrina in griglia con una fascia vuota: avvisi, da giudicare a occhio.
  readonly tileWarnings: readonly DeadSpaceReport[];
  // Sotto i 768 px: comandi più piccoli di 44×44 e campi che scrivono sotto i 16 px (E17).
  readonly controls: readonly ControlFinding[];
  readonly screenshot: string;
}

interface ViewMeasure {
  readonly overflowPx: number;
  readonly appliedTheme: string | null;
}

interface CardSample {
  readonly geometry: CardGeometry;
  readonly blocks: readonly string[];
  // true per una scheda di CARD_SELECTOR, false per una scheda-vetrina in griglia.
  readonly checked: boolean;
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
  for (const details of document.querySelectorAll("details")) details.open = true;
}

// Eseguita nella pagina, autosufficiente perché Playwright la serializza. Misura come
// measureDeadSpace() e measureRepeatedFigures() di test/e2e/harness.ts, non decide: i giudizi stanno
// in card-checks.ts. Le schede sono quelle di cardSelector; con checked false tornano anche le
// schede-vetrina (un article, o una classe che finisce in -card, -panel, -shell), per gli avvisi.
// Colonne: i figli diretti raggruppati per bordo sinistro, scendendo nei contenitori con un figlio
// solo. Contenuto: pezzi di testo, immagini, SVG e canvas, comandi, elementi senza figli che
// dipingono uno sfondo o un bordo; non conta quello che è nascosto o dentro un antenato largo o alto
// un pixel (.visually-hidden). Testo per le cifre: per blocchi (un elemento non inline, un <text>
// SVG), senza celle di tabella.
function collectCards(cardSelector: string): CardSample[] {
  const visible = (element: Element): boolean => element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const describe = (element: Element): string => {
    const classes = [...element.classList]
      .slice(0, 2)
      .map(name => `.${name}`)
      .join("");
    const heading = (element.querySelector("h1, h2, h3, h4")?.textContent ?? "").replace(/\s+/g, " ").trim();
    const name = `${element.tagName.toLowerCase()}${element.id === "" ? "" : `#${element.id}`}${classes}`;
    return heading === "" ? name : `${name} «${heading.length > 60 ? `${heading.slice(0, 60)}…` : heading}»`;
  };
  const clippedAway = (element: Element, card: Element): boolean => {
    for (let node: Element | null = element; node !== null && node !== card; node = node.parentElement) {
      const rect = node.getBoundingClientRect();
      if (rect.width <= 1 || rect.height <= 1) return true;
    }
    return false;
  };
  const paints = (element: Element): boolean => {
    const style = getComputedStyle(element);
    const hasBackground = style.backgroundColor !== "rgba(0, 0, 0, 0)" && style.backgroundColor !== "transparent";
    const hasBorder = [style.borderTopWidth, style.borderRightWidth, style.borderBottomWidth, style.borderLeftWidth].some(
      width => Number.parseFloat(width) > 0
    );
    return hasBackground || style.backgroundImage !== "none" || hasBorder;
  };
  const page = (rect: DOMRect): Box => ({ top: rect.top + scrollY, bottom: rect.bottom + scrollY, left: rect.left, right: rect.right });
  const graphic = "img, svg, canvas, video, iframe, input, select, textarea, button, hr, progress, meter, object";
  const blockOf = (element: Element, card: Element): Element => {
    const svgText = element.closest("text");
    if (svgText !== null && card.contains(svgText)) return svgText;
    for (let node: Element | null = element; node !== null && node !== card; node = node.parentElement) {
      const display = getComputedStyle(node).display;
      if (display !== "inline" && display !== "contents") return node;
    }
    return card;
  };
  const measure = (card: Element, checked: boolean): CardSample | null => {
    if (!visible(card)) return null;
    const rect = card.getBoundingClientRect();
    if (rect.width < 50 || rect.height < 50) return null;
    const style = getComputedStyle(card);
    const innerTop = rect.top + scrollY + Number.parseFloat(style.paddingTop) + Number.parseFloat(style.borderTopWidth);
    const innerBottom = rect.bottom + scrollY - Number.parseFloat(style.paddingBottom) - Number.parseFloat(style.borderBottomWidth);
    const laidOut = (element: Element): Element[] =>
      [...element.children].filter(child => {
        const position = getComputedStyle(child).position;
        return visible(child) && child.getBoundingClientRect().height > 0 && position !== "absolute" && position !== "fixed";
      });
    let children = laidOut(card);
    while (children.length === 1 && children[0] !== undefined) children = laidOut(children[0]);
    const columns = new Map<number, { left: number; right: number }>();
    for (const child of children) {
      const box = child.getBoundingClientRect();
      const key = Math.round(box.left);
      const known = columns.get(key);
      if (known === undefined || box.right < known.right) columns.set(key, { left: box.left, right: box.right });
    }
    const content: Box[] = [];
    const blocks = new Map<Element, string>();
    const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      const parent = node.parentElement;
      const text = node.textContent ?? "";
      if (parent === null || text.trim() === "" || !visible(parent) || clippedAway(parent, card)) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const box = range.getBoundingClientRect();
      if (box.width >= 1 && box.height >= 1) content.push(page(box));
      if (parent.closest("td, th") !== null) continue;
      const block = blockOf(parent, card);
      blocks.set(block, `${blocks.get(block) ?? ""}${text}`);
    }
    for (const element of card.querySelectorAll("*")) {
      if (!element.matches(graphic) && (element.children.length > 0 || !paints(element))) continue;
      if (!visible(element) || clippedAway(element, card)) continue;
      const box = element.getBoundingClientRect();
      if (box.width >= 2 && box.height >= 2) content.push(page(box));
    }
    return {
      geometry: { label: describe(card), box: page(rect), innerTop, innerBottom, columns: [...columns.values()], content },
      blocks: [...blocks.values()],
      checked
    };
  };
  const checkedCards = [...document.querySelectorAll(cardSelector)];
  const tileClass = /-(card|panel|shell)$/;
  const tiles = [...document.querySelectorAll("main *")].filter(
    element =>
      (element.tagName === "ARTICLE" || [...element.classList].some(name => tileClass.test(name))) &&
      !element.matches(cardSelector) &&
      element.querySelector(cardSelector) === null &&
      element.closest(cardSelector) === null
  );
  return [...checkedCards.map(card => measure(card, true)), ...tiles.map(tile => measure(tile, false))].filter(sample => sample !== null);
}

// Eseguita nella pagina, autosufficiente: i comandi visibili dentro <main>, con il riquadro e, per
// i campi, la dimensione del carattere. Decide control-checks.ts.
function collectControls(): ControlSample[] {
  const main = document.querySelector("main") ?? document.body;
  const samples: ControlSample[] = [];
  for (const element of main.querySelectorAll(
    "a[href], button, select, input:not([type='hidden']), textarea, summary, [role='button'], [role='tab'], [role='switch'], [role='slider']"
  )) {
    if (!element.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const own = element.getBoundingClientRect();
    if (own.width === 0 || own.height === 0) continue;
    const style = getComputedStyle(element);
    const field = element.matches("select, input, textarea");
    // Un campo dentro la sua scatola (<label class="field-box">…</label>) si tocca su tutta la
    // scatola: la misura è quella dell'etichetta che lo contiene.
    const box = field ? element.closest("label") : null;
    const rect = box === null ? own : box.getBoundingClientRect();
    const classes = [...element.classList]
      .slice(0, 2)
      .map(name => `.${name}`)
      .join("");
    const ownText = field ? "" : element.textContent.replace(/\s+/g, " ").trim();
    const boxText =
      box === null
        ? ""
        : [...box.childNodes]
            .filter(node => !(node instanceof Element && node.matches("select, input, textarea")))
            .map(node => node.textContent ?? "")
            .join(" ");
    const named = element.getAttribute("aria-label") ?? element.getAttribute("name") ?? boxText.replace(/\s+/g, " ").trim();
    const text = (ownText === "" ? named : ownText).slice(0, 30);
    samples.push({
      label: `${element.tagName.toLowerCase()}${element.id === "" ? "" : `#${element.id}`}${classes}${text === "" ? "" : ` «${text}»`}`,
      width: rect.width,
      height: rect.height,
      inlineLink: element.tagName === "A" && style.display === "inline" && element.closest("p, li, dd, td, figcaption") !== null,
      fieldFontPx: field ? Number.parseFloat(style.fontSize) : null
    });
  }
  return samples;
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

interface CardResults {
  readonly cards: readonly DeadSpaceReport[];
  readonly tiles: readonly DeadSpaceReport[];
  readonly repeated: readonly RepeatedFigure[];
}

async function checkCards(tab: Page, details: DetailsState): Promise<CardResults> {
  const samples = await tab.evaluate(collectCards, CARD_SELECTOR);
  const failing = (checked: boolean): DeadSpaceReport[] =>
    samples
      .filter(sample => sample.checked === checked)
      .map(sample => ({ ...deadSpace(sample.geometry), details }))
      .filter(finding => !finding.ok);
  return {
    cards: failing(true),
    tiles: failing(false),
    repeated: samples.filter(sample => sample.checked).flatMap(sample => repeatedFigures(sample.geometry.label, sample.blocks))
  };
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
    // Come in harness.ts si misura con i <details> aperti; la fascia vuota anche prima, chiusi.
    const controls = width <= PHONE_MAX_WIDTH ? controlFindings(await tab.evaluate(collectControls)) : [];
    const closed = await checkCards(tab, "chiusi");
    await tab.evaluate(openAllDetails);
    await tab.waitForTimeout(800);
    const open = await checkCards(tab, "aperti");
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
      deadSpace: [...closed.cards, ...open.cards],
      repeatedFigures: open.repeated,
      tileWarnings: [...closed.tiles, ...open.tiles],
      controls,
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
  if (view.deadSpace.length > 0) problems.push(`${countOf(view.deadSpace.length, "fascia vuota", "fasce vuote")} in una scheda`);
  if (view.repeatedFigures.length > 0) problems.push(countOf(view.repeatedFigures.length, "cifra ripetuta", "cifre ripetute"));
  if (view.controls.length > 0) problems.push(countOf(view.controls.length, "comando troppo piccolo", "comandi troppo piccoli"));
  return problems;
}

function describeDeadSpace(finding: DeadSpaceReport): string {
  return `${finding.card}, dettagli ${finding.details}: ${Math.round(finding.emptyPx)} px vuoti (${Math.round(finding.share * 100)}% di ${Math.round(finding.height)} px), ${finding.where}`;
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
    for (const finding of view.deadSpace) console.log(`      fascia vuota: ${describeDeadSpace(finding)}`);
    for (const figure of view.repeatedFigures) console.log(`      cifra ripetuta: ${figure.card}: «${figure.figure}» ${figure.count} volte`);
    for (const finding of view.controls) console.log(`      comando: ${finding.label}: ${finding.problem}`);
    for (const finding of view.tileWarnings) console.log(`      avviso, scheda in griglia (da guardare): ${describeDeadSpace(finding)}`);
  }
  console.log(`${countOf(views.length, "vista", "viste")}, ${failing} con problemi. Dati in ${report}. Ora apri e guarda ogni immagine.`);
  if (failing > 0) process.exitCode = 1;
}

await runVisualCheck();
