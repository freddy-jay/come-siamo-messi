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
// con una fascia vuota o una cifra ripetuta, un disegno che dal computer lascia vuoto più del 30%
// del suo posto (SITO-95), il contenuto a meno di 16 px dalla riga dei dettagli (SITO-96), o (sotto i 768 px) un comando più piccolo di 44×44
// px o un campo che scrive sotto i 16 px (scripts/control-checks.ts). Per la build del deploy: npm run build, poi
// SITE_ROOT=dist node server.ts, poi questo script sulla stessa porta.
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { chromium, type Browser, type Page } from "playwright";
import { loadSitePage, siteOrigin, sitePages, stubAnalytics } from "./browser-pages.ts";
import {
  CARD_SELECTOR,
  chartTableMismatches,
  deadSpace,
  detailsGap,
  drawingFill,
  halfEmptyBlocks,
  narrowRun,
  OPENER_GAP_WARN_PX,
  PAGE_BAND_WARN_PX,
  pageBand,
  repeatedFigures,
  type Box,
  type CardGeometry,
  type ChartLabel,
  type DeadSpaceFinding,
  type DetailsGapFinding,
  type DrawingFillFinding,
  type DrawingSample,
  type RepeatedFigure,
  type TableRow,
  type ValueMismatch
} from "./card-checks.ts";
import { controlFindings, PHONE_MAX_WIDTH, type ControlFinding, type ControlSample } from "./control-checks.ts";
import { clippedLabels, scrollFindings, type ClipSample, type OverflowFinding, type ScrollSample } from "./overflow-checks.ts";
import { ScriptError } from "./errors.ts";

type ThemeName = "light" | "dark";
type DetailsState = "chiusi" | "aperti";

interface DeadSpaceReport extends DeadSpaceFinding {
  readonly details: DetailsState;
}

interface DrawingFillReport extends DrawingFillFinding {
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
  // SITO-95: disegni che lasciano vuoto più del 30% del loro posto su una scheda larga.
  readonly drawingFill: readonly DrawingFillReport[];
  // SITO-96: contenuto a meno di 16 px dalla riga dei dettagli, o sotto.
  readonly detailsGap: readonly DetailsGapFinding[];
  // Le schede-vetrina in griglia con una fascia vuota: avvisi, da giudicare a occhio.
  readonly tileWarnings: readonly DeadSpaceReport[];
  // Sotto i 768 px: comandi più piccoli di 44×44 e campi che scrivono sotto i 16 px (E17).
  readonly controls: readonly ControlFinding[];
  // Riquadri che scorrono di lato senza segnale, etichette tagliate.
  readonly overflow: readonly OverflowFinding[];
  // Lo stesso dato con due valori fra grafico e tabella.
  readonly mismatches: readonly ValueMismatch[];
  // Avvisi da guardare: blocchi mezzi vuoti, contenuto stretto a sinistra, vuoti fuori dalle schede.
  readonly layoutWarnings: readonly string[];
  readonly screenshot: string;
}

interface ViewMeasure {
  readonly overflowPx: number;
  readonly appliedTheme: string | null;
}

interface CardSample {
  readonly geometry: CardGeometry;
  readonly blocks: readonly string[];
  readonly innerLeft: number;
  readonly innerRight: number;
  readonly chartLabels: readonly ChartLabel[];
  readonly tableRows: readonly TableRow[];
  // I disegni della scheda ([data-reveal]) con il loro posto, e dove comincia la riga dei dettagli.
  readonly drawings: readonly DrawingSample[];
  readonly detailsTop: number | null;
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
  // Una colonna piena (.column-bar) porta dentro la sua cifra: è disegno anche se ha un figlio.
  const graphic = "img, svg, canvas, video, iframe, input, select, textarea, button, hr, progress, meter, object, .column-bar";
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
      if (parent.closest("td, th, [data-category-label]") !== null) continue;
      const block = blockOf(parent, card);
      blocks.set(block, `${blocks.get(block) ?? ""}${text}`);
    }
    for (const element of card.querySelectorAll("*")) {
      if (!element.matches(graphic) && (element.children.length > 0 || !paints(element))) continue;
      if (!visible(element) || clippedAway(element, card)) continue;
      const box = element.getBoundingClientRect();
      if (box.width >= 2 && box.height >= 2) content.push(page(box));
    }
    // Le righe delle tabelle (nome nella prima cella, numeri nelle altre) e, nei grafici SVG, le
    // etichette con lo stesso nome di una riga accanto al numero scritto sulla stessa linea.
    const tableRows: TableRow[] = [];
    for (const row of card.querySelectorAll("tr")) {
      const cells = [...row.querySelectorAll("th, td")].map(cell => cell.textContent.replace(/\s+/g, " ").trim());
      const [name, ...rest] = cells;
      if (name !== undefined && name !== "") tableRows.push({ name, values: rest.filter(value => /\d/.test(value)) });
    }
    const names = new Set(tableRows.map(row => row.name.toLowerCase()));
    const chartLabels: ChartLabel[] = [];
    for (const svg of card.querySelectorAll("svg")) {
      const texts = [...svg.querySelectorAll("text")]
        .filter(text => visible(text))
        .map(text => {
          const box = text.getBoundingClientRect();
          return { text: text.textContent.replace(/\s+/g, " ").trim(), middle: (box.top + box.bottom) / 2 };
        });
      for (const label of texts) {
        if (!names.has(label.text.toLowerCase())) continue;
        const value = texts.find(other => other !== label && /\d/.test(other.text) && Math.abs(other.middle - label.middle) <= 4);
        if (value !== undefined) chartLabels.push({ name: label.text, value: value.text });
      }
    }
    const inner = (element: Element): { readonly left: number; readonly right: number } => {
      const box = element.getBoundingClientRect();
      const own = getComputedStyle(element);
      return {
        left: box.left + Number.parseFloat(own.paddingLeft) + Number.parseFloat(own.borderLeftWidth),
        right: box.right - Number.parseFloat(own.paddingRight) - Number.parseFloat(own.borderRightWidth)
      };
    };
    const drawings: DrawingSample[] = [];
    for (const drawing of card.querySelectorAll("[data-reveal]")) {
      if (!visible(drawing) || clippedAway(drawing, card)) continue;
      const slotElement = drawing.closest(".step-visual") ?? card;
      const slot = inner(card.contains(slotElement) ? slotElement : card);
      const name = `${drawing.tagName.toLowerCase()}${[...drawing.classList]
        .slice(0, 2)
        .map(className => `.${className}`)
        .join("")}`;
      let extentLeft = Number.POSITIVE_INFINITY;
      let extentRight = Number.NEGATIVE_INFINITY;
      for (const part of drawing.querySelectorAll("*")) {
        const hasText = [...part.childNodes].some(node => node.nodeType === Node.TEXT_NODE && (node.textContent ?? "").trim() !== "");
        if (!hasText && !part.matches(graphic) && !paints(part)) continue;
        if (!visible(part) || clippedAway(part, card)) continue;
        const box = part.getBoundingClientRect();
        if (box.width < 1 || box.height < 1) continue;
        extentLeft = Math.min(extentLeft, box.left);
        extentRight = Math.max(extentRight, box.right);
      }
      if (extentRight <= extentLeft) continue;
      drawings.push({ label: name, box: page(drawing.getBoundingClientRect()), extentLeft, extentRight, slotLeft: slot.left, slotRight: slot.right });
    }
    const details = [...card.querySelectorAll(".card-details")].find(element => element.parentElement?.closest("details") === null && visible(element));
    return {
      drawings,
      detailsTop: details === undefined ? null : details.getBoundingClientRect().top + scrollY,
      geometry: {
        label: describe(card),
        box: page(rect),
        innerTop,
        innerBottom,
        columns: [...columns.values()],
        content,
        blocks: children.map(child => page(child.getBoundingClientRect()))
      },
      blocks: [...blocks.values()],
      innerLeft: rect.left + Number.parseFloat(style.paddingLeft) + Number.parseFloat(style.borderLeftWidth),
      innerRight: rect.right - Number.parseFloat(style.paddingRight) - Number.parseFloat(style.borderRightWidth),
      chartLabels,
      tableRows,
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
      element.closest(cardSelector) === null &&
      // Le voci di un elenco di definizioni (il vocabolario) sono righe di testo, non schede.
      element.closest("dl") === null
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

interface OverflowSamples {
  readonly scroll: readonly ScrollSample[];
  readonly clips: readonly ClipSample[];
}

// Eseguita nella pagina: i riquadri che scorrono di lato dentro <main>, con l'eventuale segnale che
// il contenuto continua, e i testi tagliati dal loro elemento. Decide overflow-checks.ts.
function collectOverflow(): OverflowSamples {
  const main = document.querySelector("main") ?? document.body;
  const describe = (element: Element): string =>
    `${element.tagName.toLowerCase()}${element.id === "" ? "" : `#${element.id}`}${[...element.classList]
      .slice(0, 2)
      .map(name => `.${name}`)
      .join("")}`;
  const scroll: ScrollSample[] = [];
  const clips: ClipSample[] = [];
  for (const element of main.querySelectorAll("*")) {
    if (!(element instanceof HTMLElement) || !element.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    if (element.clientWidth <= 1) continue;
    const style = getComputedStyle(element);
    if (style.overflowX === "auto" || style.overflowX === "scroll") {
      // Solo i riquadri con una tabella: un carosello o una fila di pillole scorre per scelta, con
      // le sue frecce e i suoi puntini.
      if (element.querySelector("table") === null) continue;
      const parent = element.parentElement;
      const painted = (node: Element | null, pseudo: "::before" | "::after"): boolean =>
        node !== null && getComputedStyle(node, pseudo).backgroundImage !== "none";
      const masked = (node: Element | null): boolean => node !== null && getComputedStyle(node).maskImage !== "none";
      const parentWords = parent === null ? "" : parent.textContent.replace(element.textContent, "");
      const hasHint =
        painted(element, "::before") ||
        painted(element, "::after") ||
        painted(parent, "::before") ||
        painted(parent, "::after") ||
        masked(element) ||
        masked(parent) ||
        /scorri|scroll|→|↔/iu.test(parentWords);
      scroll.push({ label: describe(element), scrollWidth: element.scrollWidth, clientWidth: element.clientWidth, hasHint });
      continue;
    }
    const ownText = [...element.childNodes]
      .filter(node => node.nodeType === Node.TEXT_NODE)
      .map(node => node.textContent ?? "")
      .join("")
      .replace(/\s+/g, " ")
      .trim();
    const clipping = style.overflowX === "hidden" || style.overflowX === "clip" || style.textOverflow === "ellipsis";
    if (ownText !== "" && clipping)
      clips.push({ label: describe(element), text: ownText.slice(0, 40), scrollWidth: element.scrollWidth, clientWidth: element.clientWidth });
  }
  return { scroll, clips };
}

interface PageSample {
  readonly content: readonly Box[];
  readonly left: number;
  readonly right: number;
  readonly headerBottom: number | null;
  readonly h1Top: number | null;
}

// Eseguita nella pagina: il contenuto visibile di tutto <main> (testo, grafici, comandi, elementi
// dipinti senza figli), per le fasce vuote fuori dalle schede, e dove finiscono l'intestazione e
// comincia l'h1, per il vuoto sopra l'apertura.
function collectPage(): PageSample {
  const main = document.querySelector("main") ?? document.body;
  const visible = (element: Element): boolean => element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const tiny = (element: Element): boolean => {
    for (let node: Element | null = element; node !== null && node !== main; node = node.parentElement) {
      const rect = node.getBoundingClientRect();
      if (rect.width <= 1 || rect.height <= 1) return true;
    }
    return false;
  };
  const page = (rect: DOMRect): Box => ({ top: rect.top + scrollY, bottom: rect.bottom + scrollY, left: rect.left, right: rect.right });
  const content: Box[] = [];
  const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (parent === null || (node.textContent ?? "").trim() === "" || !visible(parent) || tiny(parent)) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    const box = range.getBoundingClientRect();
    if (box.width >= 1 && box.height >= 1) content.push(page(box));
  }
  for (const element of main.querySelectorAll("*")) {
    const style = getComputedStyle(element);
    const paints =
      (style.backgroundColor !== "rgba(0, 0, 0, 0)" && style.backgroundColor !== "transparent") ||
      style.backgroundImage !== "none" ||
      [style.borderTopWidth, style.borderBottomWidth].some(width => Number.parseFloat(width) > 0);
    if (!element.matches("img, svg, canvas, video, iframe, input, select, textarea, button, hr, .column-bar") && (element.children.length > 0 || !paints))
      continue;
    if (!visible(element) || tiny(element)) continue;
    const box = element.getBoundingClientRect();
    if (box.width >= 2 && box.height >= 2) content.push(page(box));
  }
  const mainRect = main.getBoundingClientRect();
  const header = document.querySelector(".site-header");
  const h1 = main.querySelector("h1");
  return {
    content,
    left: mainRect.left,
    right: mainRect.right,
    headerBottom: header === null ? null : header.getBoundingClientRect().bottom + scrollY,
    h1Top: h1 === null || !visible(h1) || tiny(h1) ? null : h1.getBoundingClientRect().top + scrollY
  };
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
  readonly fills: readonly DrawingFillReport[];
  readonly gaps: readonly DetailsGapFinding[];
  readonly tiles: readonly DeadSpaceReport[];
  readonly repeated: readonly RepeatedFigure[];
  // Avvisi: blocchi vuoti per più del 40% sommando le fasce, contenuto stretto a sinistra.
  readonly layoutWarnings: readonly string[];
  readonly mismatches: readonly ValueMismatch[];
}

async function checkCards(tab: Page, details: DetailsState, lang: "it" | "en"): Promise<CardResults> {
  const samples = await tab.evaluate(collectCards, CARD_SELECTOR);
  const failing = (checked: boolean): DeadSpaceReport[] =>
    samples
      .filter(sample => sample.checked === checked)
      .map(sample => ({ ...deadSpace(sample.geometry), details }))
      .filter(finding => !finding.ok);
  const checked = samples.filter(sample => sample.checked);
  const layoutWarnings = checked.flatMap(sample => {
    const top = sample.geometry.box.top;
    const half = halfEmptyBlocks(sample.geometry).map(
      found =>
        `${sample.geometry.label}, dettagli ${details}: un blocco da ${Math.round(found.block.top - top)} a ${Math.round(found.block.bottom - top)} px è vuoto per ${Math.round(found.emptyPx)} px (${Math.round(found.share * 100)}%), in più fasce`
    );
    const narrow = narrowRun(sample.geometry, sample.innerLeft, sample.innerRight);
    return narrow === null
      ? half
      : [
          ...half,
          `${sample.geometry.label}, dettagli ${details}: per ${Math.round(narrow.height)} px, da ${Math.round(narrow.from - top)} px, il contenuto occupa solo il ${Math.round(narrow.usedShare * 100)}% della larghezza`
        ];
  });
  const fills = checked.flatMap(sample =>
    sample.drawings
      .map(drawing => drawingFill(sample.geometry, sample.innerRight - sample.innerLeft, drawing))
      .filter((finding): finding is DrawingFillFinding => finding !== null && !finding.ok)
      .map(finding => ({ ...finding, details }))
  );
  const gaps = checked
    .map(sample => detailsGap(sample.geometry, sample.detailsTop))
    .filter((finding): finding is DetailsGapFinding => finding !== null && !finding.ok);
  return {
    cards: failing(true),
    fills,
    gaps,
    tiles: failing(false),
    repeated: checked.flatMap(sample => repeatedFigures(sample.geometry.label, sample.blocks)),
    layoutWarnings,
    mismatches: checked.flatMap(sample => chartTableMismatches(sample.geometry.label, sample.chartLabels, sample.tableRows, lang))
  };
}

// Le fasce vuote fuori dalle schede, come avvisi: la più alta di <main> e quella sopra l'h1.
async function pageWarnings(tab: Page): Promise<string[]> {
  const sample = await tab.evaluate(collectPage);
  const warnings: string[] = [];
  const band = pageBand(sample.content, sample.left, sample.right);
  if (band.size > PAGE_BAND_WARN_PX)
    warnings.push(`fascia vuota fra le sezioni: ${Math.round(band.size)} px, da ${Math.round(band.from)} px dall'alto della pagina`);
  if (sample.headerBottom !== null && sample.h1Top !== null && sample.h1Top - sample.headerBottom > OPENER_GAP_WARN_PX) {
    warnings.push(`sopra l'h1: ${Math.round(sample.h1Top - sample.headerBottom)} px vuoti fra l'intestazione e il titolo`);
  }
  return warnings;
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
    const lang = page === "/en" || page.startsWith("/en/") ? "en" : "it";
    const controls = width <= PHONE_MAX_WIDTH ? controlFindings(await tab.evaluate(collectControls)) : [];
    const closed = await checkCards(tab, "chiusi", lang);
    await tab.evaluate(openAllDetails);
    await tab.waitForTimeout(800);
    const open = await checkCards(tab, "aperti", lang);
    // Con i <details> aperti: le tabelle che scorrono stanno quasi tutte dentro un dettaglio.
    const overflowSamples = await tab.evaluate(collectOverflow);
    const overflow = [...scrollFindings(overflowSamples.scroll), ...clippedLabels(overflowSamples.clips)];
    const pageLevel = await pageWarnings(tab);
    const measure = await tab.evaluate(measureView);
    const screenshot = join(out, `${fileSlug(page)}-${width}-${theme}.png`);
    // Due fotogrammi prima dello scatto. Con «riduci movimento» la pagina ferma non chiede fotogrammi
    // nuovi, e lo scatto a pagina intera del telefono (isMobile) dipingeva le tele SVG fuori dallo
    // schermo com'erano prima dell'ultimo ridisegno: linee assenti o schiacciate a sinistra in tre
    // catture su quattro, con il DOM giusto e la pagina dal vivo giusta.
    await tab.evaluate(
      () =>
        new Promise<void>(resolve => {
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              resolve();
            });
          });
        })
    );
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
      drawingFill: [...closed.fills, ...open.fills],
      detailsGap: closed.gaps,
      tileWarnings: [...closed.tiles, ...open.tiles],
      controls,
      overflow,
      mismatches: open.mismatches,
      layoutWarnings: [...closed.layoutWarnings, ...open.layoutWarnings, ...pageLevel],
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
  if (view.drawingFill.length > 0) problems.push(countOf(view.drawingFill.length, "disegno stretto nel suo posto", "disegni stretti nel loro posto"));
  if (view.detailsGap.length > 0) problems.push(countOf(view.detailsGap.length, "scheda con i dettagli attaccati", "schede con i dettagli attaccati"));
  if (view.controls.length > 0) problems.push(countOf(view.controls.length, "comando troppo piccolo", "comandi troppo piccoli"));
  if (view.overflow.length > 0) problems.push(countOf(view.overflow.length, "contenuto tagliato o nascosto di lato", "contenuti tagliati o nascosti di lato"));
  if (view.mismatches.length > 0)
    problems.push(countOf(view.mismatches.length, "valore discorde fra grafico e tabella", "valori discordi fra grafico e tabella"));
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
    for (const found of view.drawingFill)
      console.log(
        `      disegno stretto: ${found.card}, ${found.drawing}, dettagli ${found.details}: ${Math.round(found.share * 100)}% di ${Math.round(found.slotWidth)} px`
      );
    for (const found of view.detailsGap) console.log(`      dettagli attaccati: ${found.card}: ${Math.round(found.gap)} px sopra la riga dei dettagli`);
    for (const finding of view.controls) console.log(`      comando: ${finding.label}: ${finding.problem}`);
    for (const finding of view.overflow) console.log(`      di lato: ${finding.label}: ${finding.problem}`);
    for (const found of view.mismatches)
      console.log(`      due valori: ${found.card}: «${found.name}» ${found.chart} nel grafico, ${found.table} nella tabella`);
    for (const warning of view.layoutWarnings) console.log(`      avviso (da guardare): ${warning}`);
    for (const finding of view.tileWarnings) console.log(`      avviso, scheda in griglia (da guardare): ${describeDeadSpace(finding)}`);
  }
  console.log(`${countOf(views.length, "vista", "viste")}, ${failing} con problemi. Dati in ${report}. Ora apri e guarda ogni immagine.`);
  if (failing > 0) process.exitCode = 1;
}

await runVisualCheck();
