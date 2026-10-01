// «Tutto il sito», seconda parte (docs/comportamento-atteso.md): comandi (SITO-31…33), cifre e testi
// (SITO-34…41), «da non vedere mai» (SITO-63…71). La prima parte è in sito.e2e.ts, i grafici e le
// schede in sito-schede.e2e.ts.
import assert from "node:assert/strict";
import type { Page } from "playwright";
import {
  FIELD_BOX_SELECTOR,
  HEIGHTS,
  SITE_PAGES,
  WIDTHS,
  check,
  firstScreen,
  knownDefect,
  normalizeText,
  openAllDetails,
  openPage,
  scrollToTop,
  settle,
  startE2E,
  tapTargets,
  toConfirm,
  type Lang,
  type SitePage
} from "./harness.ts";
import { checkHealthyCell, chartReports, figureProblems, visibleBlocks, wrappedFigures } from "./sito-support.ts";

const run = await startE2E();

const ALL_LANGS = ["it", "en"] as const satisfies readonly Lang[];

function sizeFor(width: number): { readonly width: number; readonly height: number } {
  return { width, height: width === 390 ? HEIGHTS[390] : width === 820 ? HEIGHTS[820] : width === 1280 ? HEIGHTS[1280] : HEIGHTS[1440] };
}

type OpenFn = (path: string, options?: Parameters<typeof openPage>[2]) => Promise<Page>;

// ─── SITO-31: bersagli da 44×44 px ───────────────────────────────────────────────────────────

// Difetto noto sulla home: i punti del carosello delle domande misurano 20×44 px.
const TAP_DEFECTS: readonly string[] = ["/"];

for (const entry of SITE_PAGES) {
  for (const width of WIDTHS) {
    const title = `${entry.path} a ${width} px: ogni comando visibile è almeno 44×44 px (anche con i details aperti)`;
    const body = async ({ open }: { readonly open: OpenFn }): Promise<void> => {
      const page = await open(entry.path, sizeFor(width));
      const small = [...(await tapTargets(page))].filter(target => !target.ok && target.measuredOn !== "label");
      await openAllDetails(page);
      small.push(...(await tapTargets(page)).filter(target => !target.ok && target.measuredOn !== "label"));
      const seen = new Set<string>();
      const lines = small
        .map(target => `${target.control} (${target.measuredOn}) ${target.width}×${target.height}${target.detail === "" ? "" : ` ${target.detail}`}`)
        .filter(line => !seen.has(line) && seen.add(line));
      assert.deepEqual(lines, []);
    };
    if (TAP_DEFECTS.includes(entry.path)) knownDefect(run, "SITO-31", title, body);
    else checkHealthyCell(run, "SITO-31", title, body);
  }
}

toConfirm(run, "SITO-31", "le caselle di spunta si misurano sull'etichetta che le contiene: l'etichetta è almeno 44×44 px", async ({ open, observe }) => {
  const found: string[] = [];
  for (const entry of SITE_PAGES) {
    for (const width of WIDTHS) {
      const page = await open(entry.path, sizeFor(width));
      await openAllDetails(page);
      for (const target of await tapTargets(page)) {
        if (target.measuredOn === "label") found.push(`${entry.path} ${width}: ${target.control} ${target.width}×${target.height}${target.ok ? "" : " TROPPO PICCOLA"}`);
      }
      await page.context().close();
    }
  }
  observe("caselle di spunta", found);
  assert.deepEqual(
    found.filter(line => line.endsWith("TROPPO PICCOLA")),
    []
  );
});

// ─── SITO-32: tastiera e anello del fuoco ────────────────────────────────────────────────────

interface FocusStop {
  readonly control: string;
  readonly y: number;
  readonly x: number;
  readonly ring: string;
  readonly offset: string;
  readonly inTable: boolean;
  readonly onDarkPanel: boolean;
  readonly ownerIsFieldBox: boolean;
  readonly ownerIsSelf: boolean;
  // true se il comando aveva già avuto il fuoco: il giro è tornato su se stesso.
  readonly visited: boolean;
}

interface TabWalk {
  readonly stops: readonly FocusStop[];
  readonly unreached: readonly string[];
}

// Eseguita nella pagina dopo ogni Tab: descrive il comando che ha il fuoco e il suo anello. Il
// proprietario dell'anello è il comando stesso, o la sua scatola (.field-box) per i campi.
function describeFocus(fieldBoxSelector: string): FocusStop | null {
  const element = document.activeElement;
  if (element === null || element === document.body || element === document.documentElement) return null;
  const visited = element.hasAttribute("data-e2e-stop");
  element.setAttribute("data-e2e-stop", "1");
  const rect = element.getBoundingClientRect();
  const isField = element.matches("select, input:not([type='checkbox']):not([type='radio'])");
  const box = isField ? element.closest(fieldBoxSelector) : null;
  const owner = box ?? element;
  const style = getComputedStyle(owner);
  const probe = document.createElement("i");
  document.body.append(probe);
  probe.style.color = "var(--focus)";
  const focus = getComputedStyle(probe).color;
  probe.style.color = "var(--focus-inverse)";
  const inverse = getComputedStyle(probe).color;
  probe.remove();
  // Su un pannello scuro (sfondo di un antenato con luminanza bassa) l'anello è --focus-inverse.
  let dark = false;
  for (let node: Element | null = owner.parentElement; node !== null; node = node.parentElement) {
    const background = getComputedStyle(node).backgroundColor;
    const parts = /rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)/.exec(background);
    if (parts === null) continue;
    if (parts[4] !== undefined && Number.parseFloat(parts[4]) < 0.5) continue;
    const luminance = (0.2126 * Number(parts[1]) + 0.7152 * Number(parts[2]) + 0.0722 * Number(parts[3])) / 255;
    dark = luminance < 0.35;
    break;
  }
  const colorName = style.outlineColor === focus ? "--focus" : style.outlineColor === inverse ? "--focus-inverse" : style.outlineColor;
  const label = (element.getAttribute("aria-label") ?? element.textContent).replace(/\s+/g, " ").trim().slice(0, 30);
  return {
    control: `${element.tagName.toLowerCase()}${element.classList.length > 0 ? `.${[...element.classList].slice(0, 2).join(".")}` : ""} «${label}»`,
    y: Math.round(rect.top + window.scrollY),
    x: Math.round(rect.left),
    ring: `${style.outlineStyle} ${style.outlineWidth} ${colorName}`,
    offset: style.outlineOffset,
    inTable: element.closest("table, .income-heat, [class*='income-']") !== null,
    onDarkPanel: dark,
    ownerIsFieldBox: box !== null,
    ownerIsSelf: owner === element,
    visited
  };
}

// Eseguita nella pagina prima del giro: segna i comandi visibili e attivi, quelli che Tab deve raggiungere.
function markExpectedControls(): number {
  let count = 0;
  const selector = 'button, select, input:not([type="hidden"]), summary, a[href], [role="slider"], textarea, [tabindex="0"]';
  for (const element of document.querySelectorAll(selector)) {
    if (!element.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const rect = element.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) continue;
    if (element.closest("[inert]") !== null || element.matches(":disabled")) continue;
    if (element.getAttribute("tabindex") === "-1") continue;
    if (element instanceof HTMLAnchorElement && element.getAttribute("href") === "#") continue;
    element.setAttribute("data-e2e-expect", "1");
    count += 1;
  }
  return count;
}

// Eseguita nella pagina dopo il giro: i comandi segnati che nessun Tab ha raggiunto.
function findUnreached(): string[] {
  const missed: string[] = [];
  for (const element of document.querySelectorAll("[data-e2e-expect]")) {
    if (element.hasAttribute("data-e2e-stop")) continue;
    const label = (element.getAttribute("aria-label") ?? element.textContent).replace(/\s+/g, " ").trim().slice(0, 30);
    missed.push(`${element.tagName.toLowerCase()}${element.classList.length > 0 ? `.${[...element.classList].slice(0, 2).join(".")}` : ""} «${label}»`);
  }
  return missed;
}

async function walkWithTab(page: Page): Promise<TabWalk> {
  await scrollToTop(page);
  await page.evaluate(markExpectedControls);
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });
  const stops: FocusStop[] = [];
  for (let index = 0; index < 600; index += 1) {
    await page.keyboard.press("Tab");
    const stop = await page.evaluate(describeFocus, FIELD_BOX_SELECTOR);
    if (stop === null) break;
    if (stop.visited) break;
    stops.push(stop);
  }
  return { stops, unreached: await page.evaluate(findUnreached) };
}

interface RingProblem {
  readonly stop: FocusStop;
  readonly why: string;
}

function ringProblems(stops: readonly FocusStop[]): { readonly firm: readonly string[]; readonly insetInTables: readonly string[] } {
  const firm: string[] = [];
  const insetInTables: string[] = [];
  const problems: RingProblem[] = [];
  for (const stop of stops) {
    const expected = stop.onDarkPanel ? "solid 2px --focus-inverse" : "solid 2px --focus";
    if (stop.ring !== expected) problems.push({ stop, why: `anello «${stop.ring}», atteso «${expected}»` });
    if (stop.offset !== "2px") {
      if (stop.inTable) insetInTables.push(`${stop.control}: distanza ${stop.offset}`);
      else problems.push({ stop, why: `distanza ${stop.offset}, attesa 2px` });
    }
    if (!stop.ownerIsSelf && !stop.ownerIsFieldBox) problems.push({ stop, why: "anello su un proprietario inatteso" });
  }
  for (const problem of problems) firm.push(`${problem.stop.control} (y ${problem.stop.y}): ${problem.why}`);
  return { firm, insetInTables };
}

for (const entry of SITE_PAGES) {
  for (const width of [390, 1280] as const) {
    check(run, "SITO-32", `${entry.path} a ${width} px: Tab raggiunge ogni comando, dall'alto in basso, e ogni comando ha l'anello del fuoco da 2 px`, async ({ open }) => {
      const page = await open(entry.path, sizeFor(width));
      const walk = await walkWithTab(page);
      assert.ok(walk.stops.length >= 8, `il giro ha ${walk.stops.length} tappe`);
      assert.deepEqual(walk.unreached, [], "comandi visibili che Tab non raggiunge");
      const rings = ringProblems(walk.stops);
      assert.deepEqual(rings.firm, []);
      // L'ordine: ogni tappa sta sotto la precedente, o sulla stessa riga (a meno di 60 px), tranne la barra.
      const backwards: string[] = [];
      let previous: FocusStop | undefined;
      for (const stop of walk.stops) {
        const inHeader = stop.y < 120;
        const newColumn = previous !== undefined && stop.x > previous.x + 100;
        if (previous !== undefined && !inHeader && !newColumn && stop.y < previous.y - 60 && previous.y >= 120) backwards.push(`${previous.control} (y ${previous.y}) → ${stop.control} (y ${stop.y})`);
        previous = stop;
      }
      assert.deepEqual(backwards, [], "il fuoco torna indietro nella pagina");
    });
  }
}

toConfirm(run, "SITO-32", "dove un comando sta in una tabella compatta l'anello può stare dentro (distanza negativa): il documento chiede 2 px di distanza ovunque", async ({ open, observe }) => {
  const deviations: string[] = [];
  for (const entry of SITE_PAGES) {
    const page = await open(entry.path, sizeFor(1280));
    const walk = await walkWithTab(page);
    for (const line of ringProblems(walk.stops).insetInTables) deviations.push(`${entry.path}: ${line}`);
    await page.context().close();
  }
  observe("anelli con distanza diversa da 2px dentro le tabelle", deviations.slice(0, 12));
  assert.deepEqual(deviations, []);
});

toConfirm(run, "SITO-32", "sotto i 992 px l'hamburger prende il fuoco prima di IT/EN, che sulla barra gli sta a sinistra", async ({ open, observe }) => {
  const page = await open("/pensioni", sizeFor(390));
  const walk = await walkWithTab(page);
  const order = walk.stops.slice(0, 5).map(stop => stop.control);
  observe("prime tappe", order);
  const hamburger = order.findIndex(item => /nav-toggle/.test(item));
  const language = order.findIndex(item => /«EN»/.test(item));
  assert.ok(hamburger >= 0 && language >= 0, "tutti e due raggiunti");
  assert.ok(hamburger < language, "l'hamburger prima di IT/EN");
});

// ─── SITO-33: Esc chiude e riporta il fuoco ──────────────────────────────────────────────────

check(run, "SITO-33", "Esc chiude il pannello del menu (telefono) e la tendina (computer) e il fuoco torna sul comando che li ha aperti", async ({ open }) => {
  const phone = await open("/pensioni", sizeFor(390));
  await phone.locator(".nav-toggle").click();
  await phone.locator("#primary-nav.open").waitFor();
  await phone.keyboard.press("Escape");
  assert.equal(await phone.locator("#primary-nav.open").count(), 0, "Esc chiude il pannello");
  assert.equal(await phone.evaluate(() => document.activeElement?.classList.contains("nav-toggle") ?? false), true, "il fuoco torna sull'hamburger");
  const desktop = await open("/pensioni", sizeFor(1280));
  const toggle = desktop.locator('.nav-group-toggle[aria-controls="nav-group-confronti"]');
  await toggle.click();
  assert.equal(await toggle.getAttribute("aria-expanded"), "true");
  await desktop.keyboard.press("Escape");
  assert.equal(await toggle.getAttribute("aria-expanded"), "false", "Esc chiude la tendina");
  assert.equal(await desktop.evaluate(() => document.activeElement?.getAttribute("aria-controls") === "nav-group-confronti"), true, "il fuoco torna sul pulsante del gruppo");
});

for (const width of [390, 1280] as const) {
  toConfirm(run, "SITO-33", `a ${width} px Esc chiude l'elenco degli anni e il fuoco torna su «Tutti gli anni»; la × chiude senza cambiare`, async ({ open, observe }) => {
    const page = await open("/pensioni", sizeFor(width));
    const card = page.locator("#pensions-playground");
    const opener = card.locator("[data-all-years]");
    await opener.click();
    const picker = card.locator(width < 768 ? "dialog.year-picker" : "[popover].year-picker");
    assert.equal(await picker.isVisible(), true, "l'elenco si apre");
    await page.keyboard.press("Escape");
    assert.equal(await picker.isVisible(), false, "Esc lo chiude");
    const focused = await page.evaluate(() => document.activeElement?.hasAttribute("data-all-years") ?? false);
    observe("fuoco su «Tutti gli anni»", focused);
    assert.equal(focused, true);
    const before = await card.locator('.year-chip[aria-pressed="true"]').first().getAttribute("data-year");
    await opener.click();
    await picker.locator("[data-years-close]").click();
    assert.equal(await picker.isVisible(), false, "la × lo chiude");
    assert.equal(await card.locator('.year-chip[aria-pressed="true"]').first().getAttribute("data-year"), before, "l'anno non cambia");
  });
}

toConfirm(run, "SITO-33", "la finestra di dettaglio del catalogo si chiude con Esc e il fuoco torna sulla scheda che l'ha aperta", async ({ open, observe }) => {
  const page = await open("/catalogo", sizeFor(1280));
  const opener = page.locator("#dataset-grid button, #dataset-grid [data-dataset], #dataset-grid article").first();
  await opener.click();
  const dialog = page.locator("#dataset-dialog");
  assert.equal(await dialog.evaluate(element => element instanceof HTMLDialogElement && element.open), true, "la finestra si apre");
  await page.keyboard.press("Escape");
  assert.equal(await dialog.evaluate(element => element instanceof HTMLDialogElement && element.open), false, "Esc la chiude");
  const returned = await opener.evaluate(element => document.activeElement === element || element.contains(document.activeElement));
  observe("fuoco di nuovo sulla scheda", returned);
  assert.equal(returned, true);
});

// ─── Cifre e testi: SITO-34, 35, 63…71 ───────────────────────────────────────────────────────

// Le celle in difetto di SITO-34 (spazio semplice fra cifra e unità): vedi docs/comportamento-atteso.md.
const SPACING_DEFECTS: readonly string[] = ["/debito-pubblico", "/europa", "/le-mie-tasse", "/viaggio-di-un-euro"];

async function allBlocks(page: Page): Promise<readonly { readonly text: string; readonly where: string }[]> {
  return visibleBlocks(page, { openDetails: true });
}

for (const entry of SITE_PAGES) {
  const title = `${entry.path} (it): cifre in formato italiano (migliaia, virgola decimale, spazio indivisibile, meno vero)`;
  const body = async ({ open }: { readonly open: OpenFn }): Promise<void> => {
    const found: string[] = [];
    for (const width of [390, 1280] as const) {
      const page = await open(entry.path, sizeFor(width));
      for (const block of await allBlocks(page)) for (const problem of figureProblems(block, "it")) found.push(`${problem.rule}: «${problem.found}» in ${problem.where}`);
    }
    assert.deepEqual([...new Set(found)], []);
  };
  if (SPACING_DEFECTS.includes(entry.path)) knownDefect(run, "SITO-34", title, body);
  else checkHealthyCell(run, "SITO-34", title, body);
}

for (const entry of SITE_PAGES) {
  check(run, "SITO-35", `${entry.path} (en): i negativi hanno il meno vero (U+2212), mai il trattino`, async ({ open }) => {
    const page = await open(entry.path, { lang: "en", ...sizeFor(1280) });
    const found: string[] = [];
    for (const block of await allBlocks(page)) {
      for (const problem of figureProblems(block, "en")) if (problem.rule.startsWith("trattino")) found.push(`«${problem.found}» in ${problem.where}`);
    }
    assert.deepEqual([...new Set(found)], []);
  });
}

toConfirm(run, "SITO-35", "in inglese il resto del formato: virgola delle migliaia, punto decimale, unità attaccate o staccate in modo uniforme", async ({ open, observe }) => {
  const samples: string[] = [];
  const problems: string[] = [];
  for (const entry of SITE_PAGES) {
    const page = await open(entry.path, { lang: "en", ...sizeFor(1280) });
    for (const block of await allBlocks(page)) {
      for (const match of block.text.matchAll(/(?:€\s?)?\d[\d.,]*\s?(?:bn|mn|k|m|billion|million|thousand|€|%)/g)) {
        if (samples.length < 40) samples.push(match[0]);
        // il formato italiano in inglese: «1.962,5» o «3.095,9»
        if (/\d\.\d{3},\d/.test(match[0]) || /\d,\d{1,2}(?!\d)\s?(bn|mn|%)/.test(match[0])) problems.push(`${entry.path}: «${match[0]}»`);
      }
    }
    await page.context().close();
  }
  observe("esempi", samples);
  assert.deepEqual(problems, [], "numeri in formato italiano nelle pagine inglesi");
});

// SITO-63: «NaN», «undefined», «null», «Infinity», «[object Object]» nel testo visibile e nei
// suggerimenti dei grafici.
const BROKEN_VALUE = /(?<![\p{L}\p{N}_])(?:NaN|undefined|null|Infinity|\[object Object\])(?![\p{L}\p{N}_])/u;

async function hoverEveryChart(page: Page): Promise<void> {
  const boxes = await page.locator("[_echarts_instance_]").evaluateAll(elements =>
    elements
      .filter(element => element.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
      .map(element => {
        element.scrollIntoView({ block: "center", behavior: "instant" });
        const rect = element.getBoundingClientRect();
        return { index: elements.indexOf(element), width: rect.width, height: rect.height };
      })
  );
  for (const box of boxes) {
    const chart = page.locator("[_echarts_instance_]").nth(box.index);
    await chart.scrollIntoViewIfNeeded();
    for (const fraction of [0.2, 0.5, 0.8]) {
      await chart.hover({ position: { x: box.width * fraction, y: box.height * 0.5 } });
      await page.waitForTimeout(40);
    }
  }
}

for (const lang of ALL_LANGS) {
  for (const entry of SITE_PAGES) {
    check(run, "SITO-63", `${entry.path} (${lang}): nessun «NaN», «undefined», «null», «Infinity» o «[object Object]» nel testo visibile e nei suggerimenti dei grafici`, async ({ open }) => {
      const found: string[] = [];
      for (const width of [390, 1280] as const) {
        const page = await open(entry.path, { lang, ...sizeFor(width) });
        for (const block of await allBlocks(page)) if (BROKEN_VALUE.test(block.text)) found.push(`${width}: «${block.text.slice(0, 80)}» in ${block.where}`);
        if (width === 1280) {
          await hoverEveryChart(page);
          for (const block of await visibleBlocks(page)) if (BROKEN_VALUE.test(block.text)) found.push(`suggerimento: «${block.text.slice(0, 80)}» in ${block.where}`);
          const attributes = await page.evaluate(() =>
            [...document.querySelectorAll("[aria-label], [title], [aria-valuetext]")].flatMap(element => [element.getAttribute("aria-label"), element.getAttribute("title"), element.getAttribute("aria-valuetext")]).filter((value): value is string => value !== null)
          );
          for (const value of attributes) if (BROKEN_VALUE.test(value)) found.push(`attributo: «${value.slice(0, 80)}»`);
        }
      }
      assert.deepEqual(found, []);
    });
  }
}

// SITO-64: migliaia senza separatore o trattino al posto del meno.
for (const lang of ALL_LANGS) {
  for (const entry of SITE_PAGES) {
    check(run, "SITO-64", `${entry.path} (${lang}): nessun importo da 1.000 in su senza separatore, nessun trattino al posto del meno`, async ({ open }) => {
      const found: string[] = [];
      for (const width of [390, 1280] as const) {
        const page = await open(entry.path, { lang, ...sizeFor(width) });
        for (const block of await allBlocks(page)) {
          for (const problem of figureProblems(block, lang)) {
            if (problem.rule.startsWith("migliaia") || problem.rule.startsWith("trattino")) found.push(`${problem.rule}: «${problem.found}» in ${problem.where}`);
          }
        }
      }
      assert.deepEqual([...new Set(found)], []);
    });
  }
}

// SITO-65: una cifra separata dalla sua unità su due righe, a tutte le larghezze.
for (const lang of ALL_LANGS) {
  for (const entry of SITE_PAGES) {
    check(run, "SITO-65", `${entry.path} (${lang}): nessuna cifra separata dalla sua unità su due righe a 390, 820 e 1280 px`, async ({ open }) => {
      const found: string[] = [];
      for (const width of WIDTHS) {
        const page = await open(entry.path, { lang, ...sizeFor(width) });
        await openAllDetails(page);
        for (const item of await wrappedFigures(page)) found.push(`${width}: «${item.figure}» in ${item.where}`);
        await page.context().close();
      }
      assert.deepEqual(found, []);
    });
  }
}

// SITO-66: il trattino lungo e le formule da pubblicità.
const PROMO = {
  it: [/\bscopri\b/i, /\besplora l[’']incredibile\b/i, /\bscoprirai\b/i, /\bincredibile\b/i],
  en: [/\bdiscover\b/i, /\bexplore the incredible\b/i, /\bincredible\b/i]
} as const satisfies Readonly<Record<Lang, readonly RegExp[]>>;

for (const lang of ALL_LANGS) {
  for (const entry of SITE_PAGES) {
    check(run, "SITO-66", `${entry.path} (${lang}): nessun trattino lungo (U+2014) e nessuna formula da pubblicità nel testo del portale`, async ({ open }) => {
      const found: string[] = [];
      for (const width of [390, 1280] as const) {
        const page = await open(entry.path, { lang, ...sizeFor(width) });
        for (const block of await allBlocks(page)) {
          if (block.text.includes("—")) found.push(`trattino lungo in ${block.where}: «${block.text.slice(0, 90)}»`);
          for (const pattern of PROMO[lang]) if (pattern.test(block.text)) found.push(`formula ${String(pattern)} in ${block.where}: «${block.text.slice(0, 90)}»`);
        }
        await page.context().close();
      }
      assert.deepEqual([...new Set(found)], []);
    });
  }
}

check(run, "SITO-66", "il solo «esplora» ammesso è l'invito sopra il riquadro europeo di /debito-pubblico, e dice «poi esplora la classifica completa»", async ({ open }) => {
  const page = await open("/debito-pubblico", sizeFor(1280));
  const blocks = (await allBlocks(page)).filter(block => /\besplora\b/i.test(block.text));
  for (const block of blocks) assert.match(block.text, /poi esplora la classifica completa/i, `«esplora» fuori dall'invito: «${block.text.slice(0, 120)}»`);
});

// SITO-67: nel menu né pastiglie né strisce di schede né ricerca; la lingua non sta nel pannello.
for (const lang of ALL_LANGS) {
  for (const width of [390, 1280] as const) {
    check(run, "SITO-67", `(${lang}) a ${width} px il menu non ha pastiglie, strisce di schede o campi di ricerca, e la lingua non è nel pannello`, async ({ open }) => {
      const page = await open("/pensioni", { lang, ...sizeFor(width) });
      if (width < 992) {
        await page.locator(".nav-toggle").click();
        await settle(page);
      }
      const report = await page.evaluate(() => {
        const nav = document.querySelector("#primary-nav");
        const header = document.querySelector("header.site-header");
        return {
          searchFields: header?.querySelectorAll('input, [role="search"], [type="search"], form').length ?? 0,
          tablists: header?.querySelectorAll('[role="tablist"], [role="tab"], .chip, .chips, .pill, .tab-strip').length ?? 0,
          languageInPanel: nav?.querySelector(".lang-toggle, [hreflang]") != null,
          groupButtons: nav?.querySelectorAll(".nav-group-toggle").length ?? 0
        };
      });
      assert.deepEqual(report, { searchFields: 0, tablists: 0, languageInPanel: false, groupButtons: 3 });
    });
  }
}

// SITO-68: l'indicazione ↔ solo dove il trascinamento c'è.
for (const lang of ALL_LANGS) {
  for (const entry of SITE_PAGES) {
    check(run, "SITO-68", `${entry.path} (${lang}): l'indicazione ↔ compare solo accanto a un grafico che si trascina`, async ({ open }) => {
      const page = await open(entry.path, sizeFor(1280));
      await openAllDetails(page);
      const hints = await page.evaluate(() => {
        const found: string[] = [];
        for (const element of document.querySelectorAll("p, small, span, div, li")) {
          if (element.children.length > 2) continue;
          const own = [...element.childNodes].filter(node => node.nodeType === Node.TEXT_NODE || node instanceof Element).map(node => node.textContent).join("");
          if (!own.includes("↔")) continue;
          if (!element.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
          if (element.parentElement !== null && [...element.parentElement.children].some(sibling => sibling !== element && sibling.contains(element))) continue;
          const card = element.closest(".analysis-playground, .analysis-card, .execution-card, .europe-panel, article, section") ?? document.body;
          const draggable = card.querySelector('[role="slider"]') !== null;
          found.push(`${draggable ? "ok" : "SENZA GRAFICO TRASCINABILE"}: «${own.replace(/\s+/g, " ").trim().slice(0, 80)}»`);
        }
        return found;
      });
      assert.deepEqual(
        hints.filter(line => line.startsWith("SENZA")),
        []
      );
    });
  }
}

// SITO-69: nessuna animazione di barre o linee quando cambia l'anno.
check(run, "SITO-69", "i grafici ECharts non animano: animation spento in ogni opzione", async ({ open }) => {
  const found: string[] = [];
  for (const entry of SITE_PAGES) {
    const page = await open(entry.path, sizeFor(1280));
    await openAllDetails(page);
    const options = await page.evaluate(() => {
      const library: unknown = Reflect.get(window, "echarts");
      if (typeof library !== "object" || library === null) return [];
      const getInstance: unknown = Reflect.get(library, "getInstanceByDom");
      if (typeof getInstance !== "function") return [];
      return [...document.querySelectorAll("[_echarts_instance_]")].map(element => {
        const instance: unknown = Reflect.apply(getInstance, library, [element]);
        const getOption: unknown = typeof instance === "object" && instance !== null ? Reflect.get(instance, "getOption") : undefined;
        const option: unknown = typeof getOption === "function" ? Reflect.apply(getOption, instance, []) : null;
        const animation = typeof option === "object" && option !== null ? Reflect.get(option, "animation") : undefined;
        const duration = typeof option === "object" && option !== null ? Reflect.get(option, "animationDuration") : undefined;
        const updateDuration = typeof option === "object" && option !== null ? Reflect.get(option, "animationDurationUpdate") : undefined;
        return { id: `${element.className.split(" ")[0] ?? ""}`, animation: String(animation), duration: String(duration), updateDuration: String(updateDuration) };
      });
    });
    for (const option of options) {
      const off = option.animation === "false" || (option.duration === "0" && option.updateDuration === "0");
      if (!off) found.push(`${entry.path}: ${option.id} animation=${option.animation} durata=${option.duration}/${option.updateDuration}`);
    }
    await page.context().close();
  }
  assert.deepEqual(found, []);
});

// Le animazioni di ingresso (stage-in: dissolvenza e scorrimento) che girano subito dopo una
// scelta, su un grafico o su una barra. Se questo conti come «barre che si animano» è da confermare.
async function animationsAfterChoices(page: Page): Promise<readonly string[]> {
  const found: string[] = [];
  const probe = async (what: string): Promise<void> => {
    const running = await page.evaluate(() =>
      document
        .getAnimations()
        .filter(animation => animation.playState === "running" && animation.effect instanceof KeyframeEffect)
        .flatMap(animation => {
          const target = animation.effect instanceof KeyframeEffect ? animation.effect.target : null;
          if (target === null) return [];
          const inside = target.closest("[_echarts_instance_], .stage-echart, .bar-list-legend, .bar-list-detail, [class*='bar-'], [class*='stack']") !== null;
          return inside ? [`${target.tagName.toLowerCase()}.${[...target.classList].slice(0, 2).join(".")}`] : [];
        })
    );
    for (const item of new Set(running)) found.push(`${what}: animazione su ${item}`);
  };
  const unchosen = page.locator('main .year-chip[aria-pressed="false"]:visible');
  if ((await unchosen.count()) > 0) {
    await unchosen.first().click({ noWaitAfter: true });
    await probe("cambio anno");
  }
  const voice = page.locator('main [data-stage-value][aria-pressed="false"]:visible').first();
  if ((await voice.count()) > 0) {
    await voice.click({ noWaitAfter: true });
    await probe("cambio voce");
  }
  return found;
}

for (const path of ["/pensioni", "/debito-pubblico", "/ricchezza"] as const) {
  toConfirm(run, "SITO-69", `${path}: cambiando anno o voce nessuna animazione corre su grafici e barre`, async ({ open, observe }) => {
    const page = await open(path, sizeFor(1280));
    const found = await animationsAfterChoices(page);
    observe("animazioni dopo la scelta", found);
    assert.deepEqual(found, []);
  });
}

// SITO-70: «ha speso» o «ha incassato» detti di previsioni definitive.
const SPENT = {
  it: /\b(?:ha|hanno)\s+(?:speso|incassato)\b/i,
  en: /\b(?:has|have)\s+(?:spent|collected|taken in)\b/i
} as const satisfies Readonly<Record<Lang, RegExp>>;

for (const lang of ALL_LANGS) {
  for (const entry of SITE_PAGES) {
    check(run, "SITO-70", `${entry.path} (${lang}): mai «ha speso» o «ha incassato» detti di previsioni definitive`, async ({ open }) => {
      const page = await open(entry.path, { lang, ...sizeFor(1280) });
      const found = (await allBlocks(page)).filter(block => SPENT[lang].test(block.text)).map(block => `«${block.text.slice(0, 120)}» in ${block.where}`);
      assert.deepEqual(found, []);
    });
  }
}

// SITO-71: un comando fra l'h1 e la frase-risposta.
for (const entry of SITE_PAGES.filter(item => item.path !== "/")) {
  for (const lang of ALL_LANGS) {
    check(run, "SITO-71", `${entry.path} (${lang}): nessun comando fra l'h1 e la frase-risposta`, async ({ open }) => {
      for (const width of [390, 1280] as const) {
        const page = await open(entry.path, { lang, ...sizeFor(width) });
        const between = await page.evaluate(
          (answerSelector: string) => {
            const h1 = document.querySelector("main h1") ?? document.querySelector("h1");
            const answer = document.querySelector(answerSelector);
            if (h1 === null || answer === null) return ["manca h1 o frase-risposta"];
            const found: string[] = [];
            const after = (first: Element, second: Element): boolean => (first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
            for (const element of document.querySelectorAll('main :is(button, select, input:not([type="hidden"]), summary, [role="slider"], [tabindex="0"])')) {
              if (!element.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
              if (after(h1, element) && after(element, answer) && !answer.contains(element)) found.push(`${element.tagName.toLowerCase()}.${[...element.classList].slice(0, 2).join(".")}`);
            }
            return found;
          },
          entry.answer
        );
        assert.deepEqual(between, [], `${width} px: comandi fra h1 e frase`);
      }
    });
  }
}

void firstScreen;
void normalizeText;
void chartReports;
void (undefined as SitePage | undefined);
