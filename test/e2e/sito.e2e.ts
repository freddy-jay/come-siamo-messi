// «Tutto il sito», prima parte (docs/comportamento-atteso.md): apertura (SITO-01…08), tema
// (SITO-09…14), lingua (SITO-15…19), menu (SITO-20…25), piè di pagina e link (SITO-26…30). I
// controlli di formato, di tocco e di tastiera sono in sito-formato.e2e.ts; quelli dei grafici e delle
// schede in sito-schede.e2e.ts. SITO-05 (la home), SITO-06 (/pensioni), SITO-16 (/pensioni), SITO-73,
// SITO-74 e SITO-75 stanno già in smoke.e2e.ts e layout.e2e.ts; qui SITO-05, 06 e 16 vengono estesi a
// tutte le pagine.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import type { Locator, Page } from "playwright";
import {
  HEIGHTS,
  MENU_PAGES,
  SITE_PAGES,
  THEMES,
  WIDTHS,
  check,
  consoleErrors,
  firstScreen,
  horizontalOverflow,
  localizedPath,
  normalizeText,
  openAllDetails,
  openPage,
  settle,
  startE2E,
  toConfirm,
  waitForData,
  type Lang,
  type SitePage,
  type Theme
} from "./harness.ts";
import { chartReports, clippedBoxes, perturbAllSnapshots } from "./sito-support.ts";
import { PROJECT_ROOT } from "./services.ts";

const run = await startE2E();

const ALL_LANGS = ["it", "en"] as const satisfies readonly Lang[];
const MENU_WITHOUT_HOME: readonly SitePage[] = MENU_PAGES.filter(entry => entry.path !== "/");
const COMBO_WIDTHS = WIDTHS;

function sizeFor(width: number): { readonly width: number; readonly height: number } {
  const height = width === 390 ? HEIGHTS[390] : width === 820 ? HEIGHTS[820] : width === 1280 ? HEIGHTS[1280] : width === 1440 ? HEIGHTS[1440] : 900;
  return { width, height };
}

// ─── Apertura ────────────────────────────────────────────────────────────────────────────────

for (const lang of ALL_LANGS) {
  const id = lang === "it" ? "SITO-01" : "SITO-02";
  for (const entry of MENU_WITHOUT_HOME) {
    check(
      run,
      id,
      `${entry.path} (${lang}) a 390×844: l'h1 è la domanda del menu e la frase-risposta ha una cifra, tutte e due prima di ogni comando`,
      async ({ open }) => {
        const page = await open(entry.path, { lang });
        const screen = await firstScreen(page);
        assert.equal(screen.h1Visible, true, "l'h1 è visibile");
        assert.equal(screen.h1InFirstScreen, true, `l'h1 sta nella prima schermata`);
        assert.notEqual(screen.menuQuestion, null, "il menu ha la pagina corrente");
        assert.equal(screen.h1, screen.menuQuestion, "l'h1 è la domanda del menu, parola per parola");
        assert.equal(screen.answerInFirstScreen, true, `la frase-risposta sta nella prima schermata (bordo inferiore a ${screen.answerBottom} px)`);
        assert.match(screen.answer, /\d/, "la frase-risposta ha almeno una cifra");
        assert.deepEqual(
          screen.controlsBeforeAnswer.map(control => control.control),
          [],
          "nessun comando prima della frase-risposta"
        );
      }
    );
  }
}

// La frase-risposta la scrive il codice: l'HTML statico non ha la stessa frase, e quando lo
// snapshot cambia la frase cambia (SITO-03). Lo snapshot cambiato è quello vero con ogni numero
// moltiplicato per un fattore diverso (perturbNumbers): una frase che cita un valore, un primato o
// un conteggio non resta uguale per caso.
for (const entry of MENU_PAGES) {
  check(run, "SITO-03", `${entry.path}: la frase-risposta segue lo snapshot, non l'HTML`, async ({ open }) => {
    const normal = await open(entry.path);
    const original = normalizeText(await normal.locator(entry.answer).first().innerText());
    const staticText = await normal.evaluate(async (selector: string) => {
      const html = await (await fetch(location.pathname, { cache: "no-store" })).text();
      const parsed = new DOMParser().parseFromString(html, "text/html");
      return (parsed.querySelector(selector)?.textContent ?? "").replace(/\s+/g, " ").trim();
    }, entry.answer);
    const changed = await open(entry.path, { prepare: perturbAllSnapshots });
    const after = normalizeText(await changed.locator(entry.answer).first().innerText());
    assert.notEqual(after, original, `con lo snapshot cambiato la frase resta «${original.slice(0, 80)}»`);
    assert.notEqual(after, staticText, "con lo snapshot cambiato la frase non è quella dell'HTML statico: la scrive il codice");
    assert.match(after, /\d/, "la frase cambiata ha ancora una cifra");
  });
}

const PROMISES: Readonly<Record<Lang, RegExp>> = {
  it: /\bqui\s+(?:puoi|potrai|vedi\s+come)\b|\bscopri\b|\besplora\b|\bimpara\b/i,
  en: /\bhere\s+you\s+(?:can|will)\b|\bdiscover\b|\bexplore\b/i
};

for (const lang of ALL_LANGS) {
  for (const entry of SITE_PAGES) {
    check(run, "SITO-04", `${entry.path} (${lang}): la frase-risposta dice un fatto, non promette`, async ({ open }) => {
      const page = await open(entry.path, { lang });
      const answer = normalizeText(await page.locator(entry.answer).first().innerText());
      assert.notEqual(answer, "", "la frase-risposta c'è");
      assert.doesNotMatch(answer, PROMISES[lang], `promessa nella frase: «${answer.slice(0, 120)}»`);
    });
  }
}

// ─── Larghezze, temi, lingue: SITO-05…08 ─────────────────────────────────────────────────────

interface Cell {
  readonly width: number;
  readonly theme: Theme;
  readonly label: string;
}

const CELLS: readonly Cell[] = COMBO_WIDTHS.flatMap(width =>
  THEMES.map(theme => ({ width, theme, label: `${width} px, tema ${theme === "light" ? "chiaro" : "scuro"}` }))
);

for (const lang of ALL_LANGS) {
  for (const entry of SITE_PAGES) {
    check(
      run,
      "SITO-05",
      `${entry.path} (${lang}): nessuno scorrimento orizzontale a 390, 820 e 1280 px, nei due temi, anche con i details aperti`,
      async ({ open }) => {
        const failures: string[] = [];
        for (const cell of CELLS) {
          const page = await open(entry.path, { lang, theme: cell.theme, ...sizeFor(cell.width) });
          const atLoad = await horizontalOverflow(page);
          if (atLoad.overflows) failures.push(`${cell.label}, al caricamento: ${atLoad.scrollWidth} > ${atLoad.clientWidth} (${atLoad.offenders.join("; ")})`);
          const allOpen = await horizontalOverflow(page, { openAllDetails: true });
          if (allOpen.overflows)
            failures.push(`${cell.label}, details aperti: ${allOpen.scrollWidth} > ${allOpen.clientWidth} (${allOpen.offenders.join("; ")})`);
          await page.context().close();
        }
        assert.deepEqual(failures, []);
      }
    );
    check(
      run,
      "SITO-06",
      `${entry.path} (${lang}): nessun errore in console a 390, 820 e 1280 px, nei due temi, anche con i details aperti`,
      async ({ open }) => {
        const failures: string[] = [];
        for (const cell of CELLS) {
          const page = await open(entry.path, { lang, theme: cell.theme, ...sizeFor(cell.width) });
          await openAllDetails(page);
          for (const error of await consoleErrors(page)) failures.push(`${cell.label}: ${error}`);
          await page.context().close();
        }
        assert.deepEqual(failures, []);
      }
    );
    check(
      run,
      "SITO-07",
      `${entry.path} (${lang}): ogni grafico visibile ha segni disegnati, anche dentro i details aperti, alla larghezza giusta`,
      async ({ open }) => {
        const failures: string[] = [];
        for (const cell of CELLS) {
          const page = await open(entry.path, { lang, theme: cell.theme, ...sizeFor(cell.width) });
          const atLoad = await chartReports(page);
          await openAllDetails(page);
          const opened = await chartReports(page);
          for (const chart of atLoad) {
            if (chart.marks === 0) failures.push(`${cell.label}, al caricamento: ${chart.chart} senza segni`);
          }
          for (const chart of opened) {
            if (chart.marks === 0) failures.push(`${cell.label}, details aperti: ${chart.chart} senza segni`);
            if (chart.svgWidth < chart.boxWidth - 2)
              failures.push(`${cell.label}, details aperti: ${chart.chart} largo ${chart.svgWidth} px in una scatola di ${chart.boxWidth} px`);
          }
          await page.context().close();
        }
        assert.deepEqual(failures, []);
      }
    );
  }
}

// SITO-08: etichette dei grafici e testo nelle scatole. DIFETTI: /lavoro in inglese a 390 px (le tacche
// «24 million» perdono la prima cifra, la scatola della scheda ritaglia i comandi e la tabella a destra),
// elencati qui sotto con la loro pagina; sulla home il diagramma a 390 px è HOME-42, già noto.
interface LabelFinding {
  readonly where: string;
  readonly text: string;
}

async function labelFindings(page: Page, entry: SitePage, width: number): Promise<readonly LabelFinding[]> {
  await openAllDetails(page);
  const findings: LabelFinding[] = [];
  for (const chart of await chartReports(page)) for (const label of chart.clipped) findings.push({ where: chart.chart, text: label });
  for (const box of await clippedBoxes(page)) findings.push({ where: "scatola", text: box });
  return findings.filter(item => !(entry.path === "/" && width === 390 && `${item.where}${item.text}`.includes("sankey")));
}

for (const lang of ALL_LANGS) {
  for (const entry of SITE_PAGES) {
    for (const cell of CELLS) {
      const title = `${entry.path} (${lang}) a ${cell.label}: nessuna etichetta tagliata nei grafici e nessun testo tagliato nelle scatole`;
      const body = async ({ open }: { readonly open: (path: string, options?: Parameters<typeof openPage>[2]) => Promise<Page> }): Promise<void> => {
        const page = await open(entry.path, { lang, theme: cell.theme, ...sizeFor(cell.width) });
        const findings = await labelFindings(page, entry, cell.width);
        assert.deepEqual(
          findings.map(item => `${item.where}: ${item.text}`),
          []
        );
      };
      check(run, "SITO-08", title, body);
    }
  }
}

// ─── Tema ────────────────────────────────────────────────────────────────────────────────────

const THEME_KEY = "come-siamo-messi:tema";

async function currentTheme(page: Page): Promise<string | undefined> {
  return page.evaluate(() => document.documentElement.dataset["theme"]);
}

async function storedTheme(page: Page): Promise<string | null> {
  return page.evaluate((key: string) => window.localStorage.getItem(key), THEME_KEY);
}

// Il bottone da premere: sul computer quello della barra, sul telefono quello del pannello (che va aperto).
async function pressThemeToggle(page: Page): Promise<void> {
  const width = page.viewportSize()?.width ?? 1280;
  if (width < 992) {
    await page.locator(".nav-toggle").click();
    await page.locator(".theme-switch-panel").click();
    await page.locator(".nav-toggle").click();
  } else {
    await page.locator(".theme-switch-header").click();
  }
  await settle(page);
}

function visibleToggleLocator(page: Page): ReturnType<Page["locator"]> {
  return page.locator("button[data-theme-toggle]:visible");
}

const NEXT_LABEL: Readonly<Record<Lang, Readonly<Record<Theme, string>>>> = {
  it: { light: "Passa alla pagina scura", dark: "Passa alla pagina chiara" },
  en: { light: "Switch to the dark page", dark: "Switch to the light page" }
};

for (const width of [1280, 390] as const) {
  for (const from of THEMES) {
    const to: Theme = from === "light" ? "dark" : "light";
    check(run, "SITO-09", `a ${width} px l'interruttore porta da ${from} a ${to}: attributo, etichetta, memoria e ricaricamento`, async ({ open }) => {
      const page = await open("/pensioni", { theme: from, ...sizeFor(width) });
      assert.equal(await currentTheme(page), from, "la pagina parte nel tema salvato");
      if (width >= 992) {
        assert.equal(await visibleToggleLocator(page).getAttribute("aria-label"), NEXT_LABEL.it[from], "l'etichetta dice dove si va");
      }
      await pressThemeToggle(page);
      assert.equal(await currentTheme(page), to, "html[data-theme] è passato all'altro tema");
      assert.equal(await storedTheme(page), to, `localStorage["${THEME_KEY}"] vale il tema nuovo`);
      if (width >= 992) {
        assert.equal(await visibleToggleLocator(page).getAttribute("aria-label"), NEXT_LABEL.it[to], "l'etichetta accessibile è cambiata");
      } else {
        assert.equal(await page.locator(".theme-switch-panel").getAttribute("aria-label"), NEXT_LABEL.it[to], "l'etichetta del pannello è cambiata");
      }
      await page.reload({ waitUntil: "load" });
      await waitForData(page);
      assert.equal(await currentTheme(page), to, "ricaricando la pagina riparte nel tema scelto");
    });
  }
}

check(run, "SITO-09", "in inglese l'etichetta dell'interruttore dice dove si va", async ({ open }) => {
  const page = await open("/pensioni", { lang: "en", ...sizeFor(1280) });
  const label = await visibleToggleLocator(page).getAttribute("aria-label");
  assert.match(label ?? "", /dark/i, `etichetta inglese: «${label ?? ""}»`);
  await pressThemeToggle(page);
  assert.equal(await currentTheme(page), "dark");
  assert.match((await visibleToggleLocator(page).getAttribute("aria-label")) ?? "", /light/i);
});

// SITO-10: il colore della serie principale cambia nell'SVG, senza ricaricare.
async function mainSeriesColors(page: Page, scope: string): Promise<readonly string[]> {
  return page.evaluate((selector: string) => {
    const colors: string[] = [];
    for (const shape of document.querySelectorAll(`${selector} svg path, ${selector} svg rect`)) {
      const stroke = shape.getAttribute("stroke");
      const fill = shape.getAttribute("fill");
      const width = Number.parseFloat(shape.getAttribute("stroke-width") ?? "0");
      if (shape.tagName === "path" && stroke !== null && stroke !== "none" && width >= 2) colors.push(`stroke ${stroke}`);
      // Dalla #45 le barre sono path pieni (angoli arrotondati), non più rect: contano come i rect.
      else if (
        (shape.tagName === "rect" || shape.tagName === "path") &&
        fill !== null &&
        fill !== "none" &&
        shape.getBoundingClientRect().width > 3 &&
        shape.getBoundingClientRect().width < 400
      )
        colors.push(`fill ${fill}`);
    }
    return [...new Set(colors)].sort();
  }, scope);
}

const THEMED_CHARTS: readonly { readonly path: string; readonly scope: string }[] = [
  { path: "/pensioni", scope: "#pensions-playground-stage" },
  { path: "/debito-pubblico", scope: "main .analysis-playground" },
  { path: "/lavoro", scope: ".come-va-chart" },
  { path: "/regioni", scope: "main [_echarts_instance_]" },
  { path: "/europa", scope: "#europe-comparison" }
];

for (const chart of THEMED_CHARTS) {
  check(run, "SITO-10", `${chart.path}: cambiando tema i colori del grafico passano a quelli del tema nuovo`, async ({ open }) => {
    const page = await open(chart.path, { theme: "light", ...sizeFor(1280) });
    // La libreria dei grafici arriva dopo i dati (D35): su una macchina lenta il grafico si disegna dopo
    // che la pagina ha i suoi dati. Si aspetta che ci sia una serie, fino a 15 secondi.
    for (let waited = 0; waited < 15_000 && (await mainSeriesColors(page, chart.scope)).length === 0; waited += 250) await page.waitForTimeout(250);
    const before = await mainSeriesColors(page, chart.scope);
    assert.notDeepEqual(before, [], "il grafico ha una serie con un colore");
    await pressThemeToggle(page);
    await settle(page);
    assert.equal(await currentTheme(page), "dark");
    for (let waited = 0; waited < 15_000 && (await mainSeriesColors(page, chart.scope)).length === 0; waited += 250) await page.waitForTimeout(250);
    const after = await mainSeriesColors(page, chart.scope);
    assert.notDeepEqual(after, [], "dopo il cambio il grafico ha ancora una serie");
    assert.notDeepEqual(after, before, `i colori della serie non sono cambiati: ${before.join(", ")}`);
  });
}

// SITO-11: un solo interruttore visibile.
interface ToggleReport {
  readonly visible: number;
  readonly insideNav: boolean;
  readonly besideLang: boolean;
  readonly label: string;
}

async function toggleReport(page: Page): Promise<ToggleReport> {
  return page.evaluate(() => {
    const shown = [...document.querySelectorAll("button[data-theme-toggle]")].filter(
      button => button.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && button.getBoundingClientRect().width > 0
    );
    const first = shown[0];
    return {
      visible: shown.length,
      insideNav: first?.closest("#primary-nav") != null,
      besideLang: first?.parentElement?.querySelector(".lang-toggle") != null,
      label: first?.textContent.trim() ?? ""
    };
  });
}

for (const width of [390, 820, 991, 992, 1280] as const) {
  check(
    run,
    "SITO-11",
    `a ${width} px è visibile un solo interruttore del tema${width >= 992 ? ", nella barra accanto a IT/EN" : " (a pannello aperto)"}`,
    async ({ open }) => {
      const page = await open("/pensioni", { ...sizeFor(width) });
      if (width < 992) {
        assert.equal((await toggleReport(page)).visible, 0, "a pannello chiuso l'interruttore sta nel pannello, non nella barra");
        await page.locator(".nav-toggle").click();
        await settle(page);
      }
      const report = await toggleReport(page);
      assert.equal(report.visible, 1, "un solo interruttore visibile");
      if (width >= 992) {
        assert.equal(report.besideLang, true, "sta accanto a IT/EN");
        assert.equal(report.insideNav, false, "non è dentro il menu");
      }
    }
  );
}

for (const width of [390, 820, 991] as const) {
  toConfirm(run, "SITO-11", `a ${width} px l'interruttore sta nel pannello, con l'etichetta scritta`, async ({ open, observe }) => {
    const page = await open("/pensioni", { ...sizeFor(width) });
    await page.locator(".nav-toggle").click();
    await settle(page);
    const report = await toggleReport(page);
    observe("interruttore nel pannello", report.insideNav);
    observe("etichetta", report.label);
    assert.equal(report.insideNav, true, "sotto i 992 px l'interruttore sta dentro il pannello");
    assert.match(report.label, /^Passa alla pagina (scura|chiara)$/, "con l'etichetta scritta");
  });
}

// SITO-12: il dispositivo al buio, nessuna scelta salvata.
check(
  run,
  "SITO-12",
  "con il dispositivo al buio e nessuna scelta salvata la pagina è scura già al primo disegno, e dopo il primo tocco vince la scelta",
  async ({ open }) => {
    const page = await open("/pensioni", {
      theme: "none",
      colorScheme: "dark",
      ...sizeFor(1280),
      prepare: async prepared => {
        await prepared.addInitScript(() => {
          const log: string[] = [];
          Object.defineProperty(window, "e2eThemeLog", { value: log });
          const note = (when: string): void => {
            const body = document.querySelector("body");
            const background = body === null ? "n/d" : getComputedStyle(body).backgroundColor;
            log.push(`${when}: ${document.documentElement.dataset["theme"] ?? "nessuno"} ${background}`);
          };
          new MutationObserver(() => {
            note("mutazione");
          }).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-theme"] });
          new PerformanceObserver(list => {
            for (const entry of list.getEntries()) if (entry.name === "first-contentful-paint") note("primo disegno");
          }).observe({ type: "paint", buffered: true });
        });
      }
    });
    const log = await page.evaluate(() => {
      const value: unknown = Reflect.get(window, "e2eThemeLog");
      return Array.isArray(value) ? value.map(String) : [];
    });
    const firstPaint = log.find(line => line.startsWith("primo disegno"));
    assert.notEqual(firstPaint, undefined, `il primo disegno è stato registrato (${log.join(" | ")})`);
    assert.match(firstPaint ?? "", /: dark /, `al primo disegno la pagina è già scura: ${firstPaint ?? ""}`);
    assert.equal(log.filter(line => line.startsWith("mutazione") && line.includes(" light ")).length, 0, `nessun passaggio dal chiaro: ${log.join(" | ")}`);
    assert.equal(await currentTheme(page), "dark");
    assert.equal(await storedTheme(page), null, "senza scelta, niente in memoria");
    await pressThemeToggle(page);
    assert.equal(await currentTheme(page), "light", "il primo tocco porta al chiaro");
    assert.equal(await storedTheme(page), "light");
    await page.reload({ waitUntil: "load" });
    await waitForData(page);
    assert.equal(await currentTheme(page), "light", "dopo il primo tocco la scelta salvata vince sul dispositivo al buio");
  }
);

// Con D38 i comandi dell'anno stanno dentro «Dettagli, metodo e fonte» e le schede spostate dietro
// «Altre domande su …» o «Di più: …»: prima di toccare un comando si aprono, come farebbe il
// lettore, tutti i <details> che lo contengono.
async function openDetailsAround(control: Locator): Promise<void> {
  await control.first().evaluate(node => {
    for (let parent = node.parentElement; parent !== null; parent = parent.parentElement) {
      if (parent instanceof HTMLDetailsElement) parent.open = true;
    }
  });
}

// Sceglie un anno da «Tutti gli anni ▾»: nei dettagli, è il comando dell'anno di una scheda (D38:
// niente fila di anni).
async function pickYearFromAll(page: Page, card: Locator, year: number): Promise<void> {
  const all = card.locator("[data-all-years]").first();
  await openDetailsAround(all);
  await all.click();
  await card.locator(`.year-picker .year-chip[data-year="${year}"]:visible`).first().click();
  await settle(page);
}

// L'anno scelto nella cifra grande di una scheda: l'ultimo anno dell'etichetta («2022, spesa…», oppure
// «Dal 1990 al 2022, spesa…» quando la cifra è la variazione dal primo anno).
async function answerYearOf(card: Locator): Promise<string> {
  const label = await card.locator("[data-playground-answer] span").first().innerText();
  return [...label.matchAll(/\d{4}/g)].at(-1)?.[0] ?? `etichetta senza anno: «${label}»`;
}

// SITO-13: le scelte del lettore dopo un cambio di tema.
check(run, "SITO-13", "/pensioni: l'anno scelto resta dopo un cambio di tema", async ({ open }) => {
  const page = await open("/pensioni", { ...sizeFor(1280) });
  await pickYearFromAll(page, page.locator("#pensions-playground"), 2022);
  assert.equal(await answerYearOf(page.locator("#pensions-playground")), "2022", "2022 è scelto");
  await pressThemeToggle(page);
  await waitForData(page);
  assert.equal(
    await page.locator('#pensions-playground .year-chip[data-year="2022"]').first().getAttribute("aria-pressed"),
    "true",
    "2022 è ancora scelto dopo il cambio di tema"
  );
  assert.equal(await answerYearOf(page.locator("#pensions-playground")), "2022", "la cifra grande è ancora quella del 2022");
});

check(run, "SITO-13", "/debito-pubblico: l'anno scelto resta dopo un cambio di tema", async ({ open }) => {
  const page = await open("/debito-pubblico", { ...sizeFor(1280) });
  await pickYearFromAll(page, page.locator("#debt-playground"), 2010);
  assert.equal(await answerYearOf(page.locator("#debt-playground")), "2010", "2010 è scelto");
  await pressThemeToggle(page);
  await waitForData(page);
  assert.equal(await page.locator('#debt-playground .year-chip[data-year="2010"]').first().getAttribute("aria-pressed"), "true", "2010 è ancora scelto");
  assert.equal(await answerYearOf(page.locator("#debt-playground")), "2010", "la cifra grande è ancora quella del 2010");
});

// /regioni e /europa tengono la scelta del lettore dopo un cambio di tema: la pagina si rimonta,
// ma la scelta sta nell'indirizzo (D30) e il montaggio la rilegge. Il riquadro europeo di
// /debito-pubblico non scrive l'indirizzo e torna alle scelte iniziali, comportamento dichiarato [#40].
// Con D38 i menu stanno dentro i dettagli (il territorio di /regioni dietro «Di più», l'anno europeo
// nei «Dettagli, metodo e fonte»): chooseOther li apre prima di scegliere.
async function chooseOther(page: Page, control: string): Promise<{ readonly initial: string; readonly chosen: string }> {
  const select = page.locator(control).first();
  await openDetailsAround(select);
  const initial = await select.inputValue();
  const options = await select.locator("option").evaluateAll(nodes => nodes.map(node => (node instanceof HTMLOptionElement ? node.value : "")));
  const other = options.find(value => value !== "" && value !== initial);
  assert.notEqual(other, undefined, "il menu ha un'altra scelta");
  await select.selectOption(other ?? initial);
  const chosen = await select.inputValue();
  assert.notEqual(chosen, initial);
  return { initial, chosen };
}

for (const entry of [
  { path: "/regioni", control: 'main select[data-control="region"]' },
  { path: "/europa", control: "#europe-comparison select:visible" }
] as const) {
  check(run, "SITO-13", `${entry.path}: dopo un cambio di tema la pagina si rimonta e tiene la scelta del lettore`, async ({ open }) => {
    const page = await open(entry.path, { ...sizeFor(1280) });
    const { chosen } = await chooseOther(page, entry.control);
    await pressThemeToggle(page);
    await waitForData(page);
    assert.equal(await page.locator(entry.control).first().inputValue(), chosen, "dopo il cambio di tema il menu tiene la scelta");
  });
}

check(
  run,
  "SITO-13",
  "/debito-pubblico: dopo un cambio di tema il riquadro europeo torna alle scelte iniziali (comportamento dichiarato)",
  async ({ open }) => {
    const page = await open("/debito-pubblico", { ...sizeFor(1280) });
    const { initial } = await chooseOther(page, "[data-europe] select");
    await pressThemeToggle(page);
    await waitForData(page);
    assert.equal(await page.locator("[data-europe] select").first().inputValue(), initial, "dopo il cambio di tema il menu è tornato alla scelta iniziale");
  }
);

// /lavoro: con D38 la scelta del lettore non è più un menu ma il gruppo di persone («Occupati»,
// «Disoccupati», «Inattivi»), tre pulsanti in un gruppo; la scelta sta in ?serie=.
toConfirm(run, "SITO-13", "/lavoro: le scelte del lettore restano dopo un cambio di tema", async ({ open, observe }) => {
  const page = await open("/lavoro", { ...sizeFor(1280) });
  const other = page.locator('#come-va [data-series][aria-pressed="false"]').first();
  const chosen = await other.getAttribute("data-series");
  assert.notEqual(chosen, null, "il gruppo ha un'altra scelta");
  await other.click();
  await settle(page);
  await pressThemeToggle(page);
  await waitForData(page);
  const pressed = await page.locator('#come-va [data-series][aria-pressed="true"]').first().getAttribute("data-series");
  observe("scelta prima", chosen);
  observe("scelta dopo", pressed);
  assert.equal(pressed, chosen, "la scelta resta");
});

for (const entry of [{ path: "/crescita" }, { path: "/pressione-fiscale" }] as const) {
  toConfirm(run, "SITO-13", `${entry.path}: le scelte del lettore restano dopo un cambio di tema`, async ({ open, observe }) => {
    const page = await open(entry.path, { ...sizeFor(1280) });
    const select = page.locator("#come-va select").first();
    const initial = await select.inputValue();
    const options = await select.locator("option").evaluateAll(nodes => nodes.map(node => (node instanceof HTMLOptionElement ? node.value : "")));
    const other = options.find(value => value !== "" && value !== initial);
    assert.notEqual(other, undefined, "il menu ha un'altra scelta");
    await select.selectOption(other ?? initial);
    const chosen = await select.inputValue();
    await pressThemeToggle(page);
    await waitForData(page);
    const after = await page.locator("#come-va select").first().inputValue();
    observe("scelta prima", chosen);
    observe("scelta dopo", after);
    assert.equal(after, chosen, "la scelta resta");
  });
}

// SITO-14: cambiare tema e ridimensionare non scrive errori in console.
for (const entry of [{ path: "/regioni" }, { path: "/europa" }, { path: "/lavoro" }] as const) {
  check(run, "SITO-14", `${entry.path}: cambiare tema e ridimensionare 1280 → 390 → 1280 px non scrive errori in console`, async ({ open }) => {
    const page = await open(entry.path, { ...sizeFor(1280) });
    await pressThemeToggle(page);
    await page.setViewportSize(sizeFor(390));
    await settle(page);
    await page.setViewportSize(sizeFor(1280));
    await settle(page);
    await pressThemeToggle(page);
    await page.setViewportSize(sizeFor(390));
    await settle(page);
    await page.setViewportSize(sizeFor(1280));
    await settle(page);
    const errors = await consoleErrors(page);
    assert.deepEqual(errors, []);
    assert.equal(
      errors.some(error => /getWidth/.test(error)),
      false
    );
  });
}

// ─── Lingua ──────────────────────────────────────────────────────────────────────────────────

for (const width of [390, 820, 991, 992, 1280] as const) {
  check(run, "SITO-15", `a ${width} px il selettore IT/EN è visibile nella barra, mai dentro il pannello del menu`, async ({ open }) => {
    const page = await open("/pensioni", { ...sizeFor(width) });
    const inBar = async (): Promise<boolean> =>
      page.evaluate(() => {
        const toggle = document.querySelector(".lang-toggle");
        return (
          toggle !== null &&
          toggle.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
          toggle.getBoundingClientRect().width > 0 &&
          toggle.closest("#primary-nav") === null &&
          toggle.closest(".header-tools") !== null
        );
      });
    assert.equal(await inBar(), true, "visibile nella barra");
    assert.equal(await page.locator("#primary-nav .lang-toggle").count(), 0, "il pannello non contiene il selettore");
    if (width < 992) {
      await page.locator(".nav-toggle").click();
      await settle(page);
      assert.equal(await inBar(), true, "con il pannello aperto resta in barra");
      assert.equal(await page.locator("#primary-nav .lang-toggle").count(), 0);
    }
  });
}

// SITO-16 su tutte le pagine tranne /pensioni (già in smoke.e2e.ts).
for (const entry of SITE_PAGES.filter(item => item.path !== "/pensioni" && item.path !== "/")) {
  check(run, "SITO-16", `${entry.path}: EN porta alla gemella inglese senza parametri, in cima, e IT riporta indietro`, async ({ open }) => {
    const page = await open(entry.path);
    const italianPath = new URL(page.url()).pathname;
    await page.locator('.lang-toggle a[hreflang="en"]').click();
    const englishPath = localizedPath(entry.path, "en");
    await page.waitForURL(url => url.pathname === englishPath);
    await waitForData(page);
    assert.equal(new URL(page.url()).search, "", "nessun parametro ? dopo EN");
    assert.equal(await page.evaluate(() => window.scrollY), 0, "la pagina inglese si apre in cima");
    assert.equal(await page.evaluate(() => document.documentElement.lang), "en");
    const h1 = normalizeText(await page.locator("main h1").first().innerText());
    assert.notEqual(h1, "", "l'h1 inglese c'è");
    await page.locator('.lang-toggle a[hreflang="it"]').click();
    await page.waitForURL(url => url.pathname === italianPath);
    await waitForData(page);
    assert.equal(new URL(page.url()).search, "", "nessun parametro ? dopo IT");
    assert.equal(await page.evaluate(() => window.scrollY), 0, "la pagina italiana si riapre in cima");
  });
}

// La home: il documento dice che la home inglese è `/en`, senza barra finale (vercel.json ha
// trailingSlash: false). Il link EN della home porta a `/en/`: il server locale la serve e la produzione
// la riporta a `/en`, quindi il lettore non se ne accorge; se il documento intende il link o l'indirizzo
// finale è da confermare.
toConfirm(run, "SITO-16", "la home: EN porta a /en, senza parametri e in cima, e IT riporta a /", async ({ open, observe }) => {
  const page = await open("/");
  await page.locator('.lang-toggle a[hreflang="en"]').click();
  await page.waitForURL(url => url.pathname === "/en" || url.pathname === "/en/");
  await waitForData(page);
  const englishPath = new URL(page.url()).pathname;
  observe("indirizzo dopo EN", englishPath);
  assert.equal(new URL(page.url()).search, "", "nessun parametro ? dopo EN");
  assert.equal(await page.evaluate(() => window.scrollY), 0, "la pagina inglese si apre in cima");
  assert.equal(await page.evaluate(() => document.documentElement.lang), "en");
  await page.locator('.lang-toggle a[hreflang="it"]').click();
  await page.waitForURL(url => url.pathname === "/");
  await waitForData(page);
  assert.equal(new URL(page.url()).search, "", "nessun parametro ? dopo IT");
  // Si confronta l'indirizzo letto dopo EN: quello di adesso, dopo IT, è la home italiana.
  assert.equal(englishPath, "/en", "il documento dice /en, senza barra finale");
});

// SITO-19: il link dell'altra lingua porta solo le scelte del lettore.
for (const lang of ALL_LANGS) {
  for (const entry of SITE_PAGES) {
    check(run, "SITO-19", `${entry.path} (${lang}): a pagina appena aperta né l'indirizzo né il link dell'altra lingua hanno parametri`, async ({ open }) => {
      const page = await open(entry.path, { lang });
      await page.waitForTimeout(300);
      assert.equal(new URL(page.url()).search, "", "l'indirizzo della pagina non ha parametri");
      const href = await page.locator(".lang-toggle a").getAttribute("href");
      assert.notEqual(href, null);
      assert.equal(new URL(href ?? "", page.url()).search, "", `il link dell'altra lingua porta parametri: ${href ?? ""}`);
      await page.mouse.wheel(0, 1500);
      await settle(page);
      assert.equal(new URL(page.url()).search, "", "scorrere non scrive parametri");
    });
  }
}

// SITO-17, SITO-18, SITO-19 con una scelta fatta: /pensioni.
check(run, "SITO-17", "/pensioni: l'anno scelto nella prima scheda arriva sulla pagina inglese, che resta sul titolo", async ({ open }) => {
  const page = await open("/pensioni", { ...sizeFor(1280) });
  await pickYearFromAll(page, page.locator("#pensions-playground"), 2022);
  await page.locator('.lang-toggle a[hreflang="en"]').click();
  await page.waitForURL(url => url.pathname === "/en/pensioni");
  await waitForData(page);
  const search = new URL(page.url()).searchParams;
  assert.equal(search.get("anno"), "2022", `l'indirizzo porta l'anno: ${page.url()}`);
  assert.equal(
    await page.locator('#pensions-playground .year-chip[data-year="2022"]').first().getAttribute("aria-pressed"),
    "true",
    "la pagina inglese ha lo stesso anno"
  );
  assert.equal(await answerYearOf(page.locator("#pensions-playground")), "2022", "e la cifra grande della pagina inglese è quella del 2022");
  const scrollY = await page.evaluate(() => window.scrollY);
  assert.ok(scrollY < 200, `la pagina inglese resta sul titolo (scrollY ${scrollY})`);
});

check(
  run,
  "SITO-18",
  "/pensioni: l'anno scelto nella scheda del finanziamento, poi EN: ?scene=funding&anno=…, senza la voce di partenza, e scorre fino alla scheda",
  async ({ open }) => {
    const page = await open("/pensioni", { ...sizeFor(1280) });
    await page.locator("#pensions-funding").scrollIntoViewIfNeeded();
    await pickYearFromAll(page, page.locator("#pensions-funding"), 2022);
    await page.locator('.lang-toggle a[hreflang="en"]').click();
    await page.waitForURL(url => url.pathname === "/en/pensioni");
    await waitForData(page);
    await settle(page);
    const search = new URL(page.url()).searchParams;
    assert.equal(search.get("scene"), "funding", `l'indirizzo porta la scheda: ${page.url()}`);
    assert.equal(search.get("anno"), "2022", "e l'anno");
    assert.equal(search.has("voce"), false, "senza la voce di partenza");
    assert.equal(
      await page.locator('#pensions-funding .year-chip[data-year="2022"]').first().getAttribute("aria-pressed"),
      "true",
      "stesso anno nella pagina inglese"
    );
    const top = await page.locator("#pensions-funding").evaluate(element => element.getBoundingClientRect().top);
    assert.ok(top >= -5 && top < 400, `la pagina scorre fino alla scheda (bordo superiore a ${Math.round(top)} px)`);
  }
);

check(
  run,
  "SITO-19",
  "/pensioni: dopo una scelta il link dell'altra lingua porta solo quella scelta, e i valori di partenza non finiscono nell'indirizzo",
  async ({ open }) => {
    const page = await open("/pensioni", { ...sizeFor(1280) });
    await pickYearFromAll(page, page.locator("#pensions-playground"), 2022);
    await page.locator('.lang-toggle a[hreflang="en"]').dispatchEvent("contextmenu");
    const href = (await page.locator('.lang-toggle a[hreflang="en"]').getAttribute("href")) ?? "";
    const params = new URL(href, page.url()).searchParams;
    assert.deepEqual([...params.keys()].sort(), ["anno", "scene"], `il link porta solo la scheda e l'anno scelti: ${href}`);
    assert.equal(params.get("anno"), "2022");
  }
);

// ─── Menu ────────────────────────────────────────────────────────────────────────────────────

interface GroupState {
  readonly label: string;
  readonly expanded: string | null;
  readonly linksHidden: boolean;
  readonly count: string;
}

async function groupStates(page: Page): Promise<readonly GroupState[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll(".nav-group")].map(group => {
      const button = group.querySelector(".nav-group-toggle");
      const links = group.querySelector(".nav-group-links");
      return {
        label: group.querySelector(".nav-group-label")?.textContent.trim() ?? "",
        expanded: button?.getAttribute("aria-expanded") ?? null,
        linksHidden: links === null || links.hasAttribute("hidden") || !links.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
        count: group.querySelector(".nav-group-count")?.textContent.trim() ?? ""
      };
    })
  );
}

async function openPanel(page: Page): Promise<void> {
  await page.locator(".nav-toggle").click();
  await page.locator("#primary-nav.open").waitFor();
  await settle(page);
}

check(run, "SITO-20", "sotto i 992 px l'hamburger apre il pannello: «Chiudi il menu», solo il gruppo della pagina corrente aperto", async ({ open }) => {
  for (const width of [390, 820, 991] as const) {
    const page = await open("/pensioni", { ...sizeFor(width) });
    const toggle = page.locator(".nav-toggle");
    assert.equal(await toggle.getAttribute("aria-expanded"), "false", `a ${width} px il menu parte chiuso`);
    assert.equal(await toggle.getAttribute("aria-label"), "Apri il menu");
    await openPanel(page);
    assert.equal(await toggle.getAttribute("aria-expanded"), "true", `a ${width} px il pulsante dice che il menu è aperto`);
    assert.equal(await toggle.getAttribute("aria-label"), "Chiudi il menu");
    const groups = await groupStates(page);
    assert.equal(groups.length, 3, "tre gruppi");
    const opened = groups.filter(group => group.expanded === "true").map(group => group.label);
    assert.deepEqual(opened, ["Lo Stato"], `a ${width} px è aperto solo il gruppo della pagina corrente`);
    for (const group of groups) assert.equal(group.linksHidden, group.expanded !== "true", `${group.label}: l'elenco segue il pulsante`);
    // Un tocco su un altro gruppo lo apre.
    await page.locator('.nav-group-toggle[aria-controls="nav-group-tu"]').click();
    assert.equal(await page.locator('.nav-group-toggle[aria-controls="nav-group-tu"]').getAttribute("aria-expanded"), "true");
  }
});

toConfirm(run, "SITO-20", "ogni riga chiusa del pannello dice quante pagine contiene", async ({ open, observe }) => {
  const page = await open("/pensioni", { ...sizeFor(390) });
  await openPanel(page);
  const groups = await groupStates(page);
  observe(
    "righe",
    groups.map(group => `${group.label}: ${group.count}`)
  );
  for (const group of groups) assert.match(group.count, /^\d+ pagin[ae]$/, `${group.label}: «${group.count}»`);
});

check(
  run,
  "SITO-21",
  "col pannello aperto: un gruppo si apre o si chiude da solo, Esc chiude e riporta il fuoco sull'hamburger, un tocco fuori chiude, un link porta alla pagina",
  async ({ open }) => {
    const page = await open("/pensioni", { ...sizeFor(390) });
    await openPanel(page);
    const tu = page.locator('.nav-group-toggle[aria-controls="nav-group-tu"]');
    const confronti = page.locator('.nav-group-toggle[aria-controls="nav-group-confronti"]');
    await tu.click();
    assert.deepEqual(
      (await groupStates(page)).map(group => group.expanded),
      ["true", "true", "false"],
      "aprire «Dove ti collochi?» non chiude gli altri"
    );
    await confronti.click();
    await tu.click();
    assert.deepEqual(
      (await groupStates(page)).map(group => group.expanded),
      ["true", "false", "true"],
      "chiudere un gruppo non tocca gli altri"
    );
    await page.keyboard.press("Escape");
    assert.equal(await page.locator("#primary-nav.open").count(), 0, "Esc chiude il pannello");
    assert.equal(await page.evaluate(() => document.activeElement?.classList.contains("nav-toggle") ?? false), true, "il fuoco torna sull'hamburger");
    assert.equal(await page.locator(".nav-toggle").getAttribute("aria-expanded"), "false");

    await openPanel(page);
    await page.locator(".lang-toggle [aria-current]").click();
    assert.equal(await page.locator("#primary-nav.open").count(), 0, "un tocco fuori dal pannello lo chiude");

    await openPanel(page);
    await page.locator('#primary-nav a[href="/debito-pubblico"]').click();
    await page.waitForURL(url => url.pathname === "/debito-pubblico");
    await waitForData(page);
    assert.equal(await page.locator("#primary-nav.open").count(), 0, "arrivati sulla pagina il pannello è chiuso");
  }
);

toConfirm(run, "SITO-21", "col pannello aperto la pagina sotto non scorre e non prende il fuoco", async ({ open, observe }) => {
  const page = await open("/pensioni", { ...sizeFor(390) });
  await openPanel(page);
  const state = await page.evaluate(() => ({
    locked: document.documentElement.classList.contains("nav-locked"),
    mainInert: document.querySelector("main")?.hasAttribute("inert") ?? false,
    overflow: getComputedStyle(document.documentElement).overflow
  }));
  observe("stato", state);
  assert.equal(state.locked, true, "html.nav-locked");
  assert.equal(state.mainInert, true, "main è inert");
  const before = await page.evaluate(() => window.scrollY);
  await page.mouse.move(195, 700);
  await page.mouse.wheel(0, 600);
  await page.waitForTimeout(150);
  assert.equal(await page.evaluate(() => window.scrollY), before, "la pagina non scorre");
});

toConfirm(
  run,
  "SITO-22",
  "allargando la finestra a 992 px con il pannello aperto il pannello si chiude e la pagina torna a scorrere",
  async ({ open, observe }) => {
    const page = await open("/pensioni", { ...sizeFor(390) });
    await openPanel(page);
    await page.setViewportSize(sizeFor(992));
    await settle(page);
    const state = await page.evaluate(() => ({
      open: document.querySelector("#primary-nav")?.classList.contains("open") ?? false,
      locked: document.documentElement.classList.contains("nav-locked"),
      inert: document.querySelector("main")?.hasAttribute("inert") ?? false
    }));
    observe("stato", state);
    assert.deepEqual(state, { open: false, locked: false, inert: false });
    await page.mouse.wheel(0, 600);
    await page.waitForTimeout(200);
    assert.ok((await page.evaluate(() => window.scrollY)) > 0, "la pagina scorre");
  }
);

for (const group of [
  { id: "nav-group-stato", label: "Lo Stato" },
  { id: "nav-group-tu", label: "Dove ti collochi?" },
  { id: "nav-group-confronti", label: "E rispetto agli altri?" }
] as const) {
  check(
    run,
    "SITO-23",
    `da 992 px il gruppo «${group.label}» apre la sua tendina con etichetta e domanda di ogni pagina; Esc la chiude e rimette il fuoco; un clic fuori la chiude`,
    async ({ open }) => {
      for (const width of [992, 1280] as const) {
        const page = await open("/pensioni", { ...sizeFor(width) });
        const toggle = page.locator(`.nav-group-toggle[aria-controls="${group.id}"]`);
        await toggle.click();
        assert.equal(await toggle.getAttribute("aria-expanded"), "true");
        const links = page.locator(`#${group.id} a`);
        const count = await links.count();
        assert.ok(count >= 4, `la tendina ha ${count} pagine`);
        for (let index = 0; index < count; index += 1) {
          const link = links.nth(index);
          assert.ok(await link.isVisible(), "ogni voce è visibile");
          assert.notEqual(normalizeText(await link.locator("strong").innerText()), "", "l'etichetta c'è");
          assert.ok(normalizeText(await link.locator("span").innerText()).endsWith("?"), "la domanda c'è");
        }
        const openGroups = (await groupStates(page)).filter(item => item.expanded === "true");
        assert.equal(openGroups.length, 1, "una tendina alla volta");
        // Un'altra tendina chiude questa.
        const other = page.locator(`.nav-group-toggle:not([aria-controls="${group.id}"])`).first();
        await other.click();
        assert.equal(await toggle.getAttribute("aria-expanded"), "false", "aprire un'altra tendina chiude la prima");
        await other.click();
        await toggle.click();
        await page.keyboard.press("Escape");
        assert.equal(await toggle.getAttribute("aria-expanded"), "false", "Esc chiude");
        assert.equal(
          await page.evaluate((id: string) => document.activeElement?.getAttribute("aria-controls") === id, group.id),
          true,
          "il fuoco torna sul pulsante del gruppo"
        );
        await toggle.click();
        await page.mouse.click(width - 6, 700);
        assert.equal(await toggle.getAttribute("aria-expanded"), "false", "un clic fuori la chiude");
      }
    }
  );
}

check(run, "SITO-24", "sotto i 992 px scorrendo verso il basso l'intestazione si ritira, verso l'alto riappare", async ({ open }) => {
  const page = await open("/pensioni", { ...sizeFor(390) });
  const headerBottom = async (): Promise<number> => page.locator("header.site-header").evaluate(element => Math.round(element.getBoundingClientRect().bottom));
  assert.ok((await headerBottom()) > 20, "all'inizio l'intestazione si vede");
  for (let step = 0; step < 4; step += 1) {
    await page.mouse.wheel(0, 300);
    await page.waitForTimeout(80);
  }
  await settle(page);
  assert.ok((await headerBottom()) <= 0, `scorrendo in basso l'intestazione si ritira (bordo inferiore a ${await headerBottom()} px)`);
  await page.mouse.wheel(0, -120);
  await page
    .waitForFunction(() => (document.querySelector("header.site-header")?.getBoundingClientRect().bottom ?? 0) > 20, undefined, { timeout: 3000 })
    .catch(() => undefined);
  assert.ok((await headerBottom()) > 20, `scorrendo in alto riappare (bordo inferiore a ${await headerBottom()} px)`);
});

const SOURCE_HOSTS: Readonly<Record<string, RegExp>> = {
  mef: /(^|\.)rgs\.mef\.gov\.it$/,
  eurostat: /(^|\.)ec\.europa\.eu$/,
  bancaditalia: /(^|\.)bancaditalia\.it$/,
  finanze: /(^|\.)finanze\.gov\.it$/,
  cpt: /(^|\.)politichecoesione\.governo\.it$/
};

const EXPECTED_SOURCE: Readonly<Record<string, string>> = {
  "/": "mef",
  "/previsto-e-speso": "mef",
  "/debito-pubblico": "eurostat",
  "/pensioni": "eurostat",
  "/lavoro": "eurostat",
  "/regioni": "cpt",
  "/europa": "eurostat",
  "/crescita": "eurostat",
  "/pressione-fiscale": "eurostat",
  "/le-mie-tasse": "mef",
  "/redditi": "finanze",
  "/ricchezza": "bancaditalia",
  "/viaggio-di-un-euro": "eurostat",
  "/catalogo": "mef",
  "/vocabolario": "mef"
};

for (const entry of SITE_PAGES) {
  check(run, "SITO-25", `${entry.path}: «Fonte: …» si apre in una scheda nuova sulla fonte dichiarata dalla pagina`, async ({ open }) => {
    const page = await open(entry.path, { ...sizeFor(1280) });
    const header = page.locator("header.site-header");
    const declared = await header.getAttribute("data-source");
    assert.ok(declared !== null && Object.hasOwn(SOURCE_HOSTS, declared), `data-source dichiarato: «${declared ?? ""}»`);
    const expected = EXPECTED_SOURCE[entry.path];
    if (expected !== undefined) assert.equal(declared, expected, "la pagina dichiara la fonte attesa");
    const link = page.locator(".source-link");
    assert.equal(await link.getAttribute("target"), "_blank");
    const href = (await link.getAttribute("href")) ?? "";
    const host = new URL(href).hostname;
    assert.match(host, SOURCE_HOSTS[declared] ?? /^$/, `il link va a ${host}`);
    await page.context().route(/^https?:\/\/(?!127\.0\.0\.1)/, route => route.fulfill({ status: 200, contentType: "text/html", body: "<title>fonte</title>" }));
    const [popup] = await Promise.all([page.context().waitForEvent("page"), link.click()]);
    await popup.waitForLoadState("domcontentloaded");
    assert.equal(new URL(popup.url()).hostname, host, "la scheda nuova si apre sulla fonte");
    assert.equal(new URL(page.url()).pathname, entry.path, "la pagina di partenza resta dov'è");
  });
}

// ─── Piè di pagina, link, JavaScript spento, altre domande, vocabolario ──────────────────────

interface FooterLink {
  readonly href: string;
  readonly text: string;
  readonly question: string;
}

async function footerLinks(page: Page, selector: string): Promise<readonly FooterLink[]> {
  return page.evaluate((scope: string) => {
    return [...document.querySelectorAll(`${scope} a`)].map(anchor => ({
      href: anchor.getAttribute("href") ?? "",
      text: (anchor.firstChild?.textContent ?? "").replace(/\s+/g, " ").trim(),
      question: (anchor.querySelector("span:not([class])")?.textContent ?? "").replace(/\s+/g, " ").trim()
    }));
  }, selector);
}

for (const lang of ALL_LANGS) {
  check(
    run,
    "SITO-26",
    `piè di pagina (${lang}): tutte le pagine del menu per gruppo con la loro domanda, più vocabolario, catalogo, atlante, copertura e la fonte`,
    async ({ open }) => {
      const prefix = lang === "en" ? "/en" : "";
      const expectedGroups = [
        ["/in-un-grafico", "/#conti", "/previsto-e-speso", "/debito-pubblico", "/pensioni", "/lavoro"],
        ["/le-mie-tasse", "/viaggio-di-un-euro", "/redditi", "/ricchezza", "/disuguaglianza"],
        ["/regioni", "/europa", "/crescita", "/pressione-fiscale"]
        // L'ancora della home in inglese è /en#conti, senza barra (trailingSlash: false, src/site/app/i18n.ts).
      ].map(group => group.map(path => (prefix !== "" && path.startsWith("/#") ? `${prefix}${path.slice(1)}` : `${prefix}${path}`)));
      const expectedMenu = expectedGroups.flat();
      for (const entry of SITE_PAGES) {
        const page = await open(entry.path, { lang });
        const nav = await page.evaluate(() =>
          [...document.querySelectorAll(".footer-group")].map(group => ({
            group: group.querySelector("p")?.textContent.trim() ?? "",
            hrefs: [...group.querySelectorAll("a")].map(anchor => anchor.getAttribute("href") ?? "")
          }))
        );
        assert.equal(nav.length, 3, `${entry.path}: tre gruppi nel piè di pagina`);
        assert.deepEqual(
          nav.map(group => group.hrefs),
          expectedGroups,
          `${entry.path}: le pagine del menu, per gruppo e in ordine`
        );
        assert.equal(expectedMenu.length, 15);
        const headerQuestions = await page.evaluate(() =>
          [...document.querySelectorAll("#primary-nav .nav-group-links a")].map(anchor => (anchor.querySelector("span")?.textContent ?? "").trim())
        );
        const footerQuestions = (await footerLinks(page, ".footer-pages")).map(link => link.question);
        assert.deepEqual(footerQuestions, headerQuestions, `${entry.path}: le domande del piè di pagina sono quelle del menu`);
        const extra = await page.evaluate(() =>
          [...document.querySelectorAll("footer[data-footer] > a:not(.footer-brand)")].map(anchor => anchor.getAttribute("href") ?? "")
        );
        for (const needed of [`${prefix}/vocabolario`, `${prefix}/catalogo`, `${prefix}/catalogo#atlante`, `${prefix}/catalogo#copertura`]) {
          assert.ok(extra.includes(needed), `${entry.path}: manca il link ${needed} (ci sono ${extra.join(", ")})`);
        }
        const source = extra.find(href => href.startsWith("https://"));
        assert.notEqual(source, undefined, `${entry.path}: manca la fonte della pagina`);
        await page.context().close();
      }
    }
  );
}

// SITO-27: ogni link interno risponde, in italiano e in inglese; e la cartella dist, quella che
// Vercel serve, ha ogni pagina e ogni file caricato (site-assets.json).
async function siteAssets(): Promise<ReadonlySet<string>> {
  const raw: unknown = JSON.parse(await readFile(`${PROJECT_ROOT}site-assets.json`, "utf8"));
  assert.ok(Array.isArray(raw) && raw.every(item => typeof item === "string"), "site-assets.json è un elenco di stringhe");
  return new Set(raw.map(String));
}

function fileForPath(pathname: string): string {
  const clean = pathname.replace(/\/+$/, "");
  if (clean === "") return "index.html";
  if (clean === "/en") return "en/index.html";
  if (/\.[a-z0-9]+$/i.test(clean)) return clean.slice(1);
  return `${clean.slice(1)}.html`;
}

for (const lang of ALL_LANGS) {
  check(
    run,
    "SITO-27",
    `link interni di intestazione e piè di pagina (${lang}): nessun 404, i link inglesi restano sotto /en/, e ogni file è in site-assets.json`,
    async ({ open }) => {
      const assets = await siteAssets();
      const seen = new Set<string>();
      const problems: string[] = [];
      for (const entry of SITE_PAGES) {
        const loaded = new Set<string>();
        const page = await open(entry.path, {
          lang,
          prepare: prepared => {
            prepared.on("response", response => {
              const url = new URL(response.url());
              if (url.hostname === "127.0.0.1") loaded.add(url.pathname);
            });
            return Promise.resolve();
          }
        });
        for (const pathname of loaded) {
          // Lo script di Vercel Analytics lo serve la piattaforma, non la cartella dist.
          if (pathname.startsWith("/_vercel/")) continue;
          const file = fileForPath(pathname);
          if (!assets.has(file)) problems.push(`${entry.path}: ${pathname} non è in site-assets.json (${file})`);
        }
        const links = await page.evaluate(() =>
          [...document.querySelectorAll("header.site-header a[href]:not(.lang-toggle a), footer[data-footer] a[href], .related-questions a[href]")]
            .map(anchor => anchor.getAttribute("href") ?? "")
            .filter(href => href.startsWith("/") || href.startsWith("#"))
        );
        for (const href of links) {
          if (href.startsWith("#")) continue;
          if (lang === "en" && !(href === "/en" || href.startsWith("/en/") || href.startsWith("/en#") || href.startsWith("/en?")))
            problems.push(`${entry.path}: il link «${href}» esce da /en/`);
          const url = new URL(href, page.url());
          const key = url.pathname;
          if (seen.has(key)) continue;
          seen.add(key);
          const response = await page.request.get(url.href);
          if (response.status() >= 400) problems.push(`${entry.path}: ${href} risponde ${response.status()}`);
          if (!assets.has(fileForPath(url.pathname))) problems.push(`${href}: ${fileForPath(url.pathname)} manca da site-assets.json`);
        }
        await page.context().close();
      }
      assert.deepEqual(problems, []);
    }
  );
}

// SITO-28: con JavaScript spento intestazione e piè di pagina hanno le copie statiche.
for (const lang of ALL_LANGS) {
  for (const entry of SITE_PAGES) {
    const title = `${entry.path} (${lang}) con JavaScript spento: copie statiche del menu e del piè di pagina, h1 leggibile`;
    const body = async ({ open }: { readonly open: (path: string, options?: Parameters<typeof openPage>[2]) => Promise<Page> }): Promise<void> => {
      const page = await open(entry.path, { lang, javaScript: false, width: 1280, height: 800 });
      const prefix = lang === "en" ? "/en" : "";
      const report = await page.evaluate(() => ({
        headerLinks: [...document.querySelectorAll("header.site-header a")].map(anchor => anchor.getAttribute("href") ?? ""),
        footerLinks: [...document.querySelectorAll("footer[data-footer] a")].map(anchor => anchor.getAttribute("href") ?? ""),
        h1: document.querySelector("main h1")?.textContent.replace(/\s+/g, " ").trim() ?? "",
        h1Visible: document.querySelector("main h1")?.checkVisibility({ opacityProperty: true, visibilityProperty: true }) ?? false
      }));
      const menu = MENU_PAGES.map(item => (item.path === "/" ? `${prefix}/` : `${prefix}${item.path}`));
      for (const href of menu) {
        const variants = href === `${prefix}/` ? [`${prefix}/`, `${prefix}/#conti`, prefix === "" ? "/" : "/en"] : [href];
        assert.ok(
          variants.some(variant => report.headerLinks.includes(variant)),
          `${entry.path}: l'intestazione statica non ha ${href} (ha ${report.headerLinks.join(", ")})`
        );
      }
      for (const href of [`${prefix}/vocabolario`, `${prefix}/catalogo`, `${prefix}/catalogo#atlante`, `${prefix}/catalogo#copertura`]) {
        assert.ok(report.footerLinks.includes(href), `${entry.path}: il piè di pagina statico non ha ${href} (ha ${report.footerLinks.join(", ")})`);
      }
      assert.notEqual(report.h1, "", "l'h1 si legge anche senza JavaScript");
      if (entry.path !== "/") assert.equal(report.h1Visible, true, "e si vede");
    };
    check(run, "SITO-28", title, body);
  }
}

// SITO-29: altre domande in fondo alle pagine del menu.
for (const entry of MENU_WITHOUT_HOME) {
  for (const lang of ALL_LANGS) {
    check(
      run,
      "SITO-29",
      `${entry.path} (${lang}): in fondo c'è un blocco solo «Dove andare adesso»: la prossima tappa, poi al più tre altre domande dello stesso gruppo che la tappa non nomina`,
      async ({ open }) => {
        const page = await open(entry.path, { lang });
        const expected = await page.evaluate(() => {
          const group = document.querySelector(".nav-group:has(a[aria-current='page'])");
          return {
            label: group?.querySelector(".nav-group-label")?.textContent.trim() ?? "",
            others: [...(group?.querySelectorAll("a:not([aria-current])") ?? [])].map(anchor => ({
              href: anchor.getAttribute("href") ?? "",
              question: (anchor.querySelector("span")?.textContent ?? "").trim()
            }))
          };
        });
        assert.ok(expected.others.length >= 3, "il gruppo ha altre pagine");
        const block = page.locator(".related-questions");
        assert.equal(await block.count(), 1, "il blocco c'è, una volta");
        await block.scrollIntoViewIfNeeded();
        assert.ok(
          (await block.locator("#related-title").innerText()).includes(lang === "it" ? "Dove andare adesso" : "Where to go next"),
          "il blocco si chiama «Dove andare adesso»"
        );
        // La prossima tappa (striscia del percorso, link al capitolo dopo) sta dentro il blocco, e le
        // altre domande non ripetono le pagine che la tappa nomina già.
        const linked = await block
          .locator(":scope > .budget-path a, :scope > .next-chapter a")
          .evaluateAll(anchors => anchors.map(anchor => new URL(anchor.getAttribute("href") ?? "", window.location.href).pathname));
        const wanted = expected.others.filter(other => !linked.includes(other.href)).slice(0, 3);
        const shown = await block
          .locator(".next-grid a")
          .evaluateAll(anchors =>
            anchors.map(anchor => ({ href: anchor.getAttribute("href") ?? "", question: (anchor.querySelector("h3")?.textContent ?? "").trim() }))
          );
        assert.deepEqual(shown, wanted, "al più tre altre pagine dello stesso gruppo, con la loro domanda, nell'ordine del menu");
        if (shown.length)
          assert.ok((await block.locator(".related-group").innerText()).includes(expected.label), `il blocco nomina il gruppo «${expected.label}»`);
        assert.equal(await page.locator("main .budget-path, main .next-chapter").count(), 0, "la prossima tappa non resta anche dentro la pagina");
        const footerTop = await page.locator("footer[data-footer]").evaluate(element => element.getBoundingClientRect().top);
        const blockBottom = await block.evaluate(element => element.getBoundingClientRect().bottom);
        assert.ok(blockBottom <= footerTop + 1, "sta sopra il piè di pagina");
      }
    );
  }
}

for (const path of ["/catalogo", "/vocabolario"] as const) {
  toConfirm(run, "SITO-29", `${path}: il blocco «Altre domande» non c'è`, async ({ open, observe }) => {
    const page = await open(path);
    const count = await page.locator(".related-questions").count();
    observe("blocchi", count);
    assert.equal(count, 0);
  });
}

// SITO-30: i collegamenti al vocabolario portano a una parola che esiste, nella lingua della pagina.
for (const lang of ALL_LANGS) {
  check(run, "SITO-30", `(${lang}) ogni collegamento al vocabolario porta a una parola che esiste, nella lingua della pagina`, async ({ open }) => {
    const targets = new Map<string, string>();
    for (const entry of SITE_PAGES) {
      const page = await open(entry.path, { lang });
      await openAllDetails(page);
      const hrefs = await page.evaluate(() => [...document.querySelectorAll('a[href*="vocabolario#"]')].map(anchor => anchor.getAttribute("href") ?? ""));
      for (const href of hrefs) if (!targets.has(href)) targets.set(href, entry.path);
      await page.context().close();
    }
    assert.ok(targets.size >= 8, `ci sono collegamenti al vocabolario (${targets.size})`);
    const problems: string[] = [];
    for (const [href, from] of targets) {
      const expectedPrefix = lang === "en" ? "/en/vocabolario#" : "/vocabolario#";
      if (!href.startsWith(expectedPrefix)) problems.push(`${from}: «${href}» non è nella lingua della pagina`);
      const page = await open(href.slice(0, href.indexOf("#")), { lang: "it", waitForData: false });
      await page.goto(`${new URL(page.url()).origin}${href}`, { waitUntil: "load" });
      await waitForData(page);
      const id = href.slice(href.indexOf("#") + 1);
      const target = await page.evaluate((anchor: string) => {
        const element = document.getElementById(anchor);
        return {
          exists: element !== null,
          visible: element?.checkVisibility({ opacityProperty: true, visibilityProperty: true }) ?? false,
          text: (element?.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 60),
          lang: document.documentElement.lang
        };
      }, id);
      if (!target.exists || !target.visible || target.text === "") problems.push(`${from}: ${href} non porta a una parola (${JSON.stringify(target)})`);
      if (target.lang !== lang) problems.push(`${from}: ${href} apre una pagina in «${target.lang}»`);
      await page.context().close();
    }
    assert.deepEqual(problems, []);
  });
}

check(run, "SITO-30", "/pressione-fiscale: nel testo di partenza la glossa fra parentesi resta accanto al collegamento «PIL»", async ({ open }) => {
  const page = await open("/pressione-fiscale");
  const text = await page
    .locator(`a[href="/vocabolario#pil"]`)
    .first()
    .evaluate(anchor => (anchor.closest("p, div, li")?.textContent ?? "").replace(/\s+/g, " "));
  assert.match(text, /PIL \(prodotto interno lordo/, `la glossa fra parentesi: «${text.slice(0, 160)}»`);
});

// Su /crescita la riga di glossa col collegamento è entrata nella frase d'apertura (743faaa0): il PIL
// è glossato fra parentesi la prima volta che compare, dentro la frase.
check(run, "SITO-30", "/crescita: la frase d'apertura glossa il PIL fra parentesi la prima volta che compare", async ({ open }) => {
  const page = await open("/crescita");
  const text = (await page.locator("[data-come-va-lead]").innerText()).replace(/\s+/g, " ");
  const first = text.indexOf("PIL");
  assert.ok(first >= 0, `la frase nomina il PIL: «${text.slice(0, 160)}»`);
  assert.match(text.slice(first), /^PIL italiano \(prodotto interno lordo/, `la glossa fra parentesi alla prima volta: «${text.slice(0, 200)}»`);
});

check(run, "SITO-90", "a 390 px, se i dati non arrivano, il riquadro d'errore compare e il menu si apre lo stesso", async ({ open }) => {
  const page = await open("/pensioni", {
    waitForData: false,
    prepare: async blocked => {
      await blocked.route(
        url => url.pathname === "/data/pensions.json",
        route => route.abort("failed")
      );
    }
  });
  await page.locator("#error-toast").waitFor({ state: "visible" });
  await page.locator(".nav-toggle").click();
  assert.equal(await page.locator(".nav-toggle").getAttribute("aria-expanded"), "true", "l'hamburger apre il menu");
  assert.ok(await page.locator("#primary-nav.open").isVisible(), "il pannello del menu è aperto");
});

for (const path of ["/#2024", "/catalogo#2024"] as const) {
  check(run, "SITO-91", `${path}: un'ancora che non è un selettore valido non fa fallire la pagina`, async ({ open }) => {
    const page = await open(path);
    await settle(page);
    assert.equal(await page.locator("#error-toast").isVisible(), false, "nessun riquadro d'errore");
    assert.equal(await page.locator(".grid-error").count(), 0, "il catalogo non dice «non disponibile»");
  });
}

check(run, "SITO-92", "con la memoria del browser bloccata il bottone del tema alterna scuro e chiaro", async ({ open }) => {
  const page = await open("/pensioni", {
    theme: "none",
    colorScheme: "light",
    ...sizeFor(1280),
    prepare: async blocked => {
      await blocked.addInitScript(() => {
        Object.defineProperty(window, "localStorage", {
          get() {
            throw new DOMException("memoria bloccata", "SecurityError");
          }
        });
      });
    }
  });
  const button = page.locator("button.theme-switch-header");
  const seen: string[] = [];
  for (let press = 0; press < 3; press++) {
    await button.click();
    seen.push((await page.locator("html").getAttribute("data-theme")) ?? "nessuno");
  }
  assert.deepEqual(seen, ["dark", "light", "dark"]);
});
