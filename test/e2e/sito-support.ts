// Gli attrezzi dei tre file di test di «Tutto il sito» (sito.e2e.ts, sito-formato.e2e.ts,
// sito-schede.e2e.ts). Il harness (harness.ts) ha le misure delle «Misure comuni»; qui stanno quelle
// che servono solo ai controlli SITO-*: leggere il testo visibile a blocchi, trovare i grafici e le
// etichette tagliate, cercare le cifre scritte male. Ogni funzione che gira nella pagina è
// autonoma (Playwright ne serializza il testo, quindi non può chiamare altro in questo modulo).
import { test } from "node:test";
import type { Page } from "playwright";
import {
  isIncomeMapSnapshot,
  isIncomeSnapshot,
  isIrpefSnapshot,
  isPopulationGridSnapshot,
  isStateAccountSnapshot,
  type IncomeSnapshot,
  type StateAccountSnapshot
} from "../../src/site/types.ts";
import { openAllDetails, testOptions, openPage, shot, type CheckId, type CheckScope, type E2ERun } from "./harness.ts";
import { E2EError } from "./services.ts";

// ─── Testo visibile ──────────────────────────────────────────────────────────────────────────

export interface VisibleBlock {
  // Il testo del blocco, spazi ridotti a uno solo; lo spazio indivisibile (U+00A0) e il meno vero restano.
  readonly text: string;
  // Dove sta, per il messaggio d'errore: «p.lead», «text», «b».
  readonly where: string;
}

// Eseguita nella pagina. Il testo visibile raccolto per blocchi (un elemento che non è inline, un
// pulsante, un <text> SVG): «<b>324</b> mila» resta un blocco solo. Il testo nascosto (display,
// visibility, opacità, .visually-hidden, un antenato largo o alto un pixel) non conta, e nemmeno
// script, stile e noscript. Con ogni details aperto, se chiesto prima, vede anche quello che i
// details nascondono.
function measureVisibleBlocks(): VisibleBlock[] {
  const visible = (element: Element): boolean => element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const hiddenAway = (element: Element): boolean => {
    for (let node: Element | null = element; node !== null && node !== document.body; node = node.parentElement) {
      const rect = node.getBoundingClientRect();
      if (node.tagName !== "svg" && !(node instanceof SVGElement) && (rect.width <= 1 || rect.height <= 1)) return true;
    }
    return false;
  };
  const blockOf = (element: Element): Element => {
    const svgText = element.closest("text");
    if (svgText !== null) return svgText;
    for (let node: Element | null = element; node !== null && node !== document.body; node = node.parentElement) {
      const display = getComputedStyle(node).display;
      if (display !== "inline" && display !== "contents") return node;
    }
    return document.body;
  };
  const describe = (element: Element): string => {
    const classes = [...element.classList]
      .slice(0, 2)
      .map(name => `.${name}`)
      .join("");
    return `${element.tagName.toLowerCase()}${element.id === "" ? "" : `#${element.id}`}${classes}`;
  };
  const blocks = new Map<Element, string>();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (parent === null || node.textContent === null || node.textContent.trim() === "") continue;
    if (parent.closest("script, style, noscript, template") !== null) continue;
    if (!visible(parent) || hiddenAway(parent)) continue;
    const block = blockOf(parent);
    blocks.set(block, `${blocks.get(block) ?? ""}${node.textContent}`);
  }
  return [...blocks.entries()].map(([element, text]) => ({ text: text.replace(/[ \t\r\n]+/g, " ").trim(), where: describe(element) }));
}

// Il testo visibile della pagina intera, a blocchi. Con openDetails apre prima ogni details.
export async function visibleBlocks(page: Page, options: { readonly openDetails?: boolean } = {}): Promise<readonly VisibleBlock[]> {
  if (options.openDetails === true) await openAllDetails(page);
  return page.evaluate(measureVisibleBlocks);
}

// ─── Grafici ─────────────────────────────────────────────────────────────────────────────────

export interface ChartReport {
  readonly chart: string;
  readonly boxWidth: number;
  readonly boxHeight: number;
  readonly svgWidth: number;
  // Segni disegnati: tracciati, rettangoli e cerchi con una superficie (non assi, non sfondo).
  readonly marks: number;
  // Etichette (<text>) che escono dal disegno a destra, a sinistra, in alto o in basso.
  readonly clipped: readonly string[];
}

// Eseguita nella pagina. Ogni grafico ECharts visibile (il contenitore ha l'attributo
// _echarts_instance_): quanto è largo lui e il suo SVG, quanti segni ha disegnati, quali etichette
// escono dal disegno.
function measureCharts(): ChartReport[] {
  const describe = (element: Element): string => {
    const classes = [...element.classList]
      .slice(0, 2)
      .map(name => `.${name}`)
      .join("");
    return `${element.tagName.toLowerCase()}${element.id === "" ? "" : `#${element.id}`}${classes}`;
  };
  const reports: ChartReport[] = [];
  for (const box of document.querySelectorAll("[_echarts_instance_]")) {
    if (!box.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const boxRect = box.getBoundingClientRect();
    if (boxRect.width < 2 || boxRect.height < 2) continue;
    const svg = box.querySelector("svg");
    const svgRect = svg?.getBoundingClientRect() ?? null;
    let marks = 0;
    const clipped: string[] = [];
    if (svg !== null && svgRect !== null) {
      for (const shape of svg.querySelectorAll("path, rect, circle, ellipse, polygon, polyline")) {
        if (!(shape instanceof SVGGraphicsElement)) continue;
        const rect = shape.getBoundingClientRect();
        const fullSize = rect.width >= svgRect.width - 1 && rect.height >= svgRect.height - 1;
        if (rect.width >= 1 && rect.height >= 1 && !fullSize) marks += 1;
      }
      for (const text of svg.querySelectorAll("text")) {
        if (!(text instanceof SVGGraphicsElement)) continue;
        const rect = text.getBoundingClientRect();
        if (rect.width < 1 || rect.height < 1) continue;
        if (text.textContent.trim() === "") continue;
        // Orizzontale: 1,5 px. Verticale: 4 px, perché il riquadro di un testo SVG include l'interlinea
        // e i segni veri (cifre, lettere senza discendenti) non arrivano ai suoi bordi.
        const tolerance = 1.5;
        const verticalTolerance = 4;
        const outside =
          rect.left < svgRect.left - tolerance ||
          rect.right > svgRect.right + tolerance ||
          rect.top < svgRect.top - verticalTolerance ||
          rect.bottom > svgRect.bottom + verticalTolerance;
        if (outside) {
          clipped.push(
            `«${text.textContent.trim().slice(0, 40)}» (da ${Math.round(rect.left - svgRect.left)} a ${Math.round(rect.right - svgRect.left)} su ${Math.round(svgRect.width)} px)`
          );
        }
      }
    }
    reports.push({
      chart: describe(box),
      boxWidth: Math.round(boxRect.width),
      boxHeight: Math.round(boxRect.height),
      svgWidth: Math.round(svgRect?.width ?? 0),
      marks,
      clipped
    });
  }
  return reports;
}

export async function chartReports(page: Page): Promise<readonly ChartReport[]> {
  return page.evaluate(measureCharts);
}

// Testo tagliato nelle scatole: un elemento che ritaglia il suo contenuto (overflow diverso da
// visible) e ha più testo di quello che mostra.
function measureClippedBoxes(): string[] {
  const found: string[] = [];
  for (const element of document.body.querySelectorAll("*")) {
    if (element instanceof SVGElement || !(element instanceof HTMLElement)) continue;
    if (!element.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    if (element.closest(".visually-hidden, [_echarts_instance_], script, style") !== null) continue;
    const style = getComputedStyle(element);
    const clips = style.overflowX !== "visible" || style.overflowY !== "visible";
    if (!clips) continue;
    if (!/\S/.test(element.textContent)) continue;
    const rect = element.getBoundingClientRect();
    if (rect.width <= 1 || rect.height <= 1) continue;
    // Una zona che scorre di proposito (overflow: auto/scroll) non taglia: si legge scorrendola.
    const scrolls = style.overflowX === "auto" || style.overflowX === "scroll" || style.overflowY === "auto" || style.overflowY === "scroll";
    if (scrolls) continue;
    // Un'anteprima accorciata di proposito (line-clamp o text-overflow: ellipsis) dice da sé che
    // continua con i puntini: le descrizioni delle schede del catalogo, il cui testo intero sta
    // nella finestra di dettaglio.
    const clamped = style.getPropertyValue("-webkit-line-clamp") !== "" && style.getPropertyValue("-webkit-line-clamp") !== "none";
    if (clamped || style.textOverflow === "ellipsis") continue;
    const cutX = element.scrollWidth > element.clientWidth + 1;
    const cutY = element.scrollHeight > element.clientHeight + 1;
    if (!cutX && !cutY) continue;
    const classes = [...element.classList]
      .slice(0, 2)
      .map(name => `.${name}`)
      .join("");
    found.push(
      `${element.tagName.toLowerCase()}${element.id === "" ? "" : `#${element.id}`}${classes} «${element.textContent.replace(/\s+/g, " ").trim().slice(0, 40)}» (${element.scrollWidth}×${element.scrollHeight} in ${element.clientWidth}×${element.clientHeight})`
    );
  }
  return found;
}

export async function clippedBoxes(page: Page): Promise<readonly string[]> {
  return page.evaluate(measureClippedBoxes);
}

// ─── Cifre scritte male ──────────────────────────────────────────────────────────────────────

export interface FigureProblem {
  readonly rule: string;
  readonly found: string;
  readonly where: string;
}

const NBSP = " ";
const NARROW_NBSP = " ";
// Le unità che seguono una cifra scritta come dato.
const UNIT = "(?:mld|mln|mila|milioni|miliardi|bn|k|€|%|punti|points|pp)";

// Le regole di formato dei numeri scritti dal portale, sul testo di un blocco (la lingua dice se
// vale il formato italiano o l'inglese). Le regole sono quelle di SITO-34, SITO-35, SITO-64:
// ogni problema porta il nome della regola e la cifra che la rompe.
export function figureProblems(block: VisibleBlock, lang: "it" | "en"): readonly FigureProblem[] {
  const problems: FigureProblem[] = [];
  const add = (rule: string, found: string): void => {
    problems.push({ rule, found: found.trim(), where: block.where });
  };
  const text = block.text;
  // Un numero con 4 o più cifre intere, senza separatore delle migliaia, seguito da una unità o
  // da una virgola decimale: «3095,9 mld €», «8859 €». Gli anni (1900–2100) senza unità restano.
  if (lang === "it") {
    for (const match of text.matchAll(new RegExp(`(?<![\\p{L}\\p{N}.,])(\\d{4,})(?:,\\d+)?[ ${NBSP}${NARROW_NBSP}]?${UNIT}(?![\\p{L}])`, "gu"))) {
      add("migliaia senza il punto", match[0]);
    }
    // Un decimale con il punto («3.5 mld»): il punto italiano è delle migliaia e ha tre cifre dopo.
    for (const match of text.matchAll(new RegExp(`(?<![\\p{L}\\p{N}.,])\\d{1,3}\\.\\d{1,2}[ ${NBSP}${NARROW_NBSP}]?${UNIT}(?![\\p{L}])`, "gu"))) {
      add("punto al posto della virgola decimale", match[0]);
    }
  } else {
    for (const match of text.matchAll(new RegExp(`(?<![\\p{L}\\p{N}.,])(\\d{4,})(?:\\.\\d+)?[ ${NBSP}]?${UNIT}(?![\\p{L}])`, "gu"))) {
      add("migliaia senza la virgola", match[0]);
    }
  }
  // Il trattino al posto del meno vero: un trattino (o meno ASCII) subito prima di una cifra, dopo
  // uno spazio, una parentesi, un inizio di frase o di blocco, dove ci si aspetta un segno.
  for (const match of text.matchAll(/(?:^|[\s(«"“])(-)(\d[\d.,]*(?:\s?(?:mld|mln|mila|€|%|punti|points|pp|bn|k))?)/gu)) {
    // «T3 2022 - 2023» e gli intervalli non passano di qui: lì il trattino ha spazi su tutti e due i lati.
    add("trattino al posto del meno (U+2212)", `${match[1] ?? ""}${match[2] ?? ""}`);
  }
  // Una cifra separata dall'unità da uno spazio normale: l'unità può andare a capo da sola.
  if (lang === "it") {
    for (const match of text.matchAll(
      new RegExp(`(?<![\\p{L}\\p{N}.,])[−+]?\\d[\\d.]*(?:,\\d+)? (?:mld|mln|mila|milioni|miliardi|€|%|punti)(?![\\p{L}])`, "gu")
    )) {
      add("spazio semplice fra cifra e unità (serve U+00A0)", match[0]);
    }
  }
  return problems;
}

export interface WrappedFigure {
  readonly figure: string;
  readonly where: string;
}

// Eseguita nella pagina. Una cifra separata dalla sua unità su due righe («324 / mila»,
// «3.095,9 / mld €»): per ogni blocco di testo si cerca «cifra, spazio, unità» e si guarda se i due
// pezzi stanno su righe diverse (il bordo alto dell'unità sotto il bordo basso della cifra).
function measureWrappedFigures(): WrappedFigure[] {
  const wrapped: WrappedFigure[] = [];
  const visible = (element: Element): boolean => element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const blockOf = (element: Element): Element => {
    for (let node: Element | null = element; node !== null && node !== document.body; node = node.parentElement) {
      const display = getComputedStyle(node).display;
      if (display !== "inline" && display !== "contents") return node;
    }
    return document.body;
  };
  const pattern = /(?<![\p{L}\p{N}.,])([\u2212+-]?\d[\d.]*(?:,\d+)?)(\s)(mld|mln|mila|milioni|miliardi|€|%|punti)(?![\p{L}])/gu;
  const blocks = new Map<Element, Text[]>();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node instanceof Text; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (parent === null || node.textContent.trim() === "") continue;
    if (parent.closest("script, style, noscript, svg, template, .visually-hidden") !== null || !visible(parent)) continue;
    const rect = parent.getBoundingClientRect();
    if (rect.width <= 1 || rect.height <= 1) continue;
    const block = blockOf(parent);
    blocks.set(block, [...(blocks.get(block) ?? []), node]);
  }
  for (const [block, nodes] of blocks) {
    const full = nodes.map(node => node.textContent).join("");
    const rectAt = (start: number, end: number): DOMRect | null => {
      let offset = 0;
      let first: { node: Text; at: number } | null = null;
      let last: { node: Text; at: number } | null = null;
      for (const node of nodes) {
        const length = node.textContent.length;
        if (first === null && start < offset + length) first = { node, at: start - offset };
        if (end <= offset + length) {
          last = { node, at: end - offset };
          break;
        }
        offset += length;
      }
      if (first === null || last === null) return null;
      const range = document.createRange();
      range.setStart(first.node, first.at);
      range.setEnd(last.node, last.at);
      return range.getBoundingClientRect();
    };
    for (const match of full.matchAll(pattern)) {
      const figure = match[1] ?? "";
      const space = match[2] ?? "";
      const unit = match[3] ?? "";
      const start = match.index;
      const numberEnd = start + figure.length;
      const unitStart = numberEnd + space.length;
      const numberRect = rectAt(start, numberEnd);
      const unitRect = rectAt(unitStart, unitStart + unit.length);
      if (numberRect === null || unitRect === null) continue;
      if (unitRect.top >= numberRect.bottom - 2) {
        const classes = [...block.classList]
          .slice(0, 2)
          .map(name => `.${name}`)
          .join("");
        wrapped.push({ figure: `${figure}${space === " " ? "␣" : " "}${unit}`, where: `${block.tagName.toLowerCase()}${classes}` });
      }
    }
  }
  return wrapped;
}

export async function wrappedFigures(page: Page): Promise<readonly WrappedFigure[]> {
  return page.evaluate(measureWrappedFigures);
}

// ─── Un controllo che convive con un DIFETTO NOTO ────────────────────────────────────────────

// Il harness vieta check() su un codice elencato fra i «Difetti noti»: tutto il codice diventa un
// fallimento atteso. Per un controllo che vale su molte celle (pagina × larghezza × lingua) e ha
// il difetto solo su alcune, le celle in difetto stanno sotto knownDefect() e le altre sotto questa
// funzione, che fa quello che fa check() (schermata se fallisce, chiusura alla fine) senza
// il divieto: il codice deve comunque esistere nel documento.
export function checkHealthyCell(run: E2ERun, id: CheckId, title: string, body: (scope: CheckScope) => Promise<void>): void {
  if (!run.oracle.ids.has(id)) throw new E2EError(`${id} non è in docs/comportamento-atteso.md`);
  const name = `${id}: ${title}`;
  void test(name, testOptions(name), async t => {
    const opened: { readonly page: Page; readonly label: string }[] = [];
    try {
      await body({
        open: async (path, options = {}) => {
          const page = await openPage(run, path, options);
          const name = path.replace(/[?#].*$/, "").replace(/^\/+/, "");
          opened.push({
            page,
            label: `${name === "" ? "home" : name}-${options.width ?? 390}-${options.theme ?? "light"}-${options.lang ?? "it"}-${opened.length}`
          });
          return page;
        }
      });
    } catch (error) {
      for (const { page, label } of opened) {
        if (page.isClosed()) continue;
        try {
          t.diagnostic(`schermata: ${await shot(page, id, label)}`);
        } catch {
          t.diagnostic(`schermata non salvata (${label})`);
        }
      }
      throw error;
    } finally {
      await Promise.all(opened.map(({ page }) => page.context().close()));
    }
  });
}

// ─── Snapshot cambiati per SITO-03 ───────────────────────────────────────────────────────────

function isYear(value: number): boolean {
  return Number.isInteger(value) && value >= 1900 && value <= 2100;
}

// Cambia ogni numero di uno snapshot (anni e interi piccoli di struttura a parte) con un fattore
// deterministico fra 0,6 e 1,6, diverso da numero a numero: così una frase che cita un valore, un
// primato o un conteggio non può restare uguale per caso. I limiti delle classi MEF restano
// invariati: descrivono la classificazione, non una misura. Nessun numero diventa NaN.
export function perturbNumbers(value: unknown, counter: { n: number } = { n: 0 }): unknown {
  if (typeof value === "number") {
    if (isYear(value)) return value;
    counter.n += 1;
    const factor = 0.6 + ((counter.n * 37) % 101) / 100;
    return Number.isInteger(value) && Math.abs(value) < 200 ? value : Math.round(value * factor * 1000) / 1000;
  }
  if (Array.isArray(value)) return value.map(item => perturbNumbers(item, counter));
  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, key === "lower" || key === "upper" ? item : perturbNumbers(item, counter)]));
  }
  return value;
}

// Una distribuzione mantiene classi, celle nascoste e totali coerenti. Cambiare ogni
// conteggio indipendentemente può rendere impossibile trovare la mediana, e il test
// finirebbe per provare dati corrotti invece della risposta aggiornata.
function perturbIncome(data: IncomeSnapshot): IncomeSnapshot {
  const groups = data.groups.map(group => {
    const factor = (index: number): number => ((data.bands[index]?.upper ?? Infinity) <= 20_000 ? 1.25 : 0.75);
    const counts = group.counts.map((count, index) => (count === null ? null : Math.round(count * factor(index))));
    const before = group.counts.reduce<number>((sum, count) => sum + (count ?? 0), 0);
    const after = counts.reduce<number>((sum, count) => sum + (count ?? 0), 0);
    return {
      ...group,
      counts,
      total: group.total + after - before,
      amounts: group.amounts.map((amount, index) => (amount === null ? null : amount * factor(index)))
    };
  });
  return { ...data, groups, total: groups.reduce((sum, group) => sum + group.total, 0) };
}

// Totali, saldi e dettagli del conto dello Stato devono cambiare insieme: fattori
// indipendenti possono far superare il totale alle missioni e invalidare la composizione.
function perturbStateAccount(data: StateAccountSnapshot): unknown {
  const scaleAmounts = (value: unknown): unknown => {
    if (typeof value === "number") return value * 1.2;
    if (Array.isArray(value)) return value.map(scaleAmounts);
    if (typeof value === "object" && value !== null) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, scaleAmounts(item)]));
    return value;
  };
  return {
    ...data,
    series: data.series.map(row => ({
      ...row,
      actual: scaleAmounts(row.actual),
      budget: scaleAmounts(row.budget),
      details: scaleAmounts(row.details),
      deepDetails: scaleAmounts(row.deepDetails)
    }))
  };
}

// Ogni snapshot della pagina cambia nelle misure, mantenendo la struttura necessaria al modello.

export async function perturbAllSnapshots(page: Page): Promise<void> {
  await page.route(
    url => /^\/data\/[^/]+\.json$/.test(url.pathname) && !url.pathname.startsWith("/data/atlas"),
    async route => {
      const response = await route.fetch();
      const original: unknown = await response.json();
      const pathname = new URL(route.request().url()).pathname;
      const changed =
        pathname === "/data/state-account.json" && isStateAccountSnapshot(original)
          ? perturbStateAccount(original)
          : pathname === "/data/income.json" && isIncomeSnapshot(original)
            ? perturbIncome(original)
            : pathname === "/data/irpef.json" && isIrpefSnapshot(original)
              ? {
                  ...original,
                  total: { ...original.total, netTax: original.total.netTax * 1.2 },
                  classes: original.classes.map(row => ({ ...row, netTax: row.netTax * 1.2 }))
                }
              : pathname === "/data/population-grid.json" && isPopulationGridSnapshot(original)
                ? // Le righe della griglia sono compresse: cambiarne i numeri la romperebbe. Cambiano le quote.
                  { ...original, shares: original.shares.map(row => ({ ...row, land: row.land * 1.2 })) }
                : pathname === "/data/income-map.json" && isIncomeMapSnapshot(original)
                  ? // Anche qui le righe sono compresse: cambia la media italiana.
                    { ...original, italy: { ...original.italy, income: original.italy.income * 1.2, salary: original.italy.salary * 1.2 } }
                  : pathname === "/data/world-shapes.json"
                    ? // Le forme dei paesi sono righe compresse senza misure: restano com'erano.
                      original
                    : perturbNumbers(original);
      await route.fulfill({ response, json: changed });
    }
  );
}
