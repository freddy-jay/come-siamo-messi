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
import { chartReports, clippedBoxes, perturbAllSnapshots, wrappedFigures } from "./sito-support.ts";
import { PROJECT_ROOT } from "./services.ts";
import { isStateAccountSnapshot } from "../../src/site/types.ts";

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
        const chartLabels = await page
          .locator("main .bar-row-name:visible, main .bar-row-figure:visible, main .gap-row-name:visible, main .gap-row-figure:visible")
          .allInnerTexts();
        assert.doesNotMatch(
          chartLabels.join(" "),
          /n\.d\.|n\/a|\((?:p|e|d|b)\)|\b(?:OLD|SRV|AOLD|DIS|ERLM|ERRC|PART|D51B_C2|P1_NCH_AW100|[pP][1-9]0)\b|S80\/S20/,
          "grafici principali senza codici tecnici o abbreviazioni di dati mancanti"
        );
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
// snapshot cambia la frase cambia (SITO-03). Le misure cambiano con fattori deterministici;
// le composizioni mantengono la coerenza fra parti e totale. Una frase che cita un valore,
// un primato o un conteggio non resta uguale per caso.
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
    if (entry.path === "/") {
      const snapshot: unknown = JSON.parse(await readFile(`${PROJECT_ROOT}public/data/state-account.json`, "utf8"));
      assert.ok(isStateAccountSnapshot(snapshot));
      const row = snapshot.series.at(-1);
      assert.ok(row);
      const amounts = [row.actual.finalSpending, row.actual.finalRevenue, row.actual.finalSpending - row.actual.finalRevenue];
      const decimal = new Intl.NumberFormat("it-IT", { useGrouping: "always", minimumFractionDigits: 1, maximumFractionDigits: 1 });
      for (const amount of amounts) {
        assert.ok(
          after.includes(`${decimal.format((amount * 1.2) / 1_000_000_000)}\u00a0mld\u00a0€`),
          "spese, entrate e differenza seguono gli importi cambiati, non solo una frase diversa"
        );
      }
      assert.deepEqual(await consoleErrors(changed), [], "lo snapshot modificato resta valido per la pagina");
    }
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

// Le verifiche di resa e le unità non separate dai numeri guardano gli stessi stati: una sola navigazione per cella,
// prima e dopo l’apertura dei dettagli. Ogni errore conserva il proprio codice.
for (const lang of ALL_LANGS) {
  for (const entry of SITE_PAGES) {
    for (const cell of CELLS) {
      check(
        run,
        ["SITO-05", "SITO-06", "SITO-07", "SITO-08", "SITO-65"],
        `${entry.path} (${lang}) a ${cell.label}: scorrimento, console, grafici, etichette e unità`,
        async ({ open }) => {
          const page = await open(entry.path, { lang, theme: cell.theme, ...sizeFor(cell.width) });
          const failures: string[] = [];
          const atLoad = await horizontalOverflow(page);
          if (atLoad.overflows) failures.push(`SITO-05, caricamento: ${atLoad.scrollWidth} > ${atLoad.clientWidth} (${atLoad.offenders.join("; ")})`);
          const initialCharts = await chartReports(page);
          for (const chart of initialCharts) if (chart.marks === 0) failures.push(`SITO-07, caricamento: ${chart.chart} senza segni`);
          await openAllDetails(page);
          const allOpen = await horizontalOverflow(page);
          if (allOpen.overflows) failures.push(`SITO-05, dettagli aperti: ${allOpen.scrollWidth} > ${allOpen.clientWidth} (${allOpen.offenders.join("; ")})`);
          for (const error of await consoleErrors(page)) failures.push(`SITO-06: ${error}`);
          for (const chart of await chartReports(page)) {
            if (chart.marks === 0) failures.push(`SITO-07, dettagli aperti: ${chart.chart} senza segni`);
            if (chart.svgWidth < chart.boxWidth - 2) failures.push(`SITO-07: ${chart.chart} largo ${chart.svgWidth} px in ${chart.boxWidth} px`);
            for (const label of chart.clipped)
              if (!(entry.path === "/" && cell.width === 390 && `${chart.chart}${label}`.includes("sankey")))
                failures.push(`SITO-08, ${chart.chart}: ${label}`);
          }
          for (const box of await clippedBoxes(page)) failures.push(`SITO-08: ${box}`);
          for (const item of await wrappedFigures(page)) failures.push(`SITO-65: «${item.figure}» in ${item.where}`);
          assert.deepEqual(failures, []);
        }
      );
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
  { path: "/pensioni", scope: "#pensions-history-chart" },
  // La storia sta nella scheda sempre scura; gli interessi seguono invece il tema della pagina.
  { path: "/debito-pubblico", scope: "#debt-interest-pa" },
  { path: "/lavoro", scope: "#labour-total-chart" },
  { path: "/regioni", scope: "#regions-history-chart" }
];

for (const chart of THEMED_CHARTS) {
  check(run, "SITO-10", `${chart.path}: cambiando tema i colori del grafico passano a quelli del tema nuovo`, async ({ open }) => {
    const page = await open(chart.path, { theme: "light", ...sizeFor(1280) });
    // Si aspetta il grafico A2 visibile, non il vecchio playground nascosto nei dettagli.
    await page.locator(`${chart.scope} svg`).first().waitFor({ state: "attached" });
    const before = await mainSeriesColors(page, chart.scope);
    assert.notDeepEqual(before, [], "il grafico ha una serie con un colore");
    await pressThemeToggle(page);
    await settle(page);
    assert.equal(await currentTheme(page), "dark");
    await page.locator(`${chart.scope} svg`).first().waitFor({ state: "attached" });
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

// SITO-13: le scelte del lettore dopo un cambio di tema. Si prova sulla quarta domanda di /ricchezza
// (sul modello A2 dal 29 ottobre 2026: l'anno si sceglie sulla linea e la risposta lo segue).
check(run, "SITO-13", "/ricchezza: l'anno scelto resta dopo un cambio di tema", async ({ open }) => {
  const page = await open("/ricchezza", { ...sizeFor(1280) });
  await pickYearFromAll(page, page.locator("#storia"), 2022);
  assert.equal(await answerYearOf(page.locator("#storia")), "2022", "2022 è scelto");
  await pressThemeToggle(page);
  await waitForData(page);
  assert.equal(
    await page.locator('#storia .year-chip[data-year="2022"]').first().getAttribute("aria-pressed"),
    "true",
    "2022 è ancora scelto dopo il cambio di tema"
  );
  assert.equal(await answerYearOf(page.locator("#storia")), "2022", "la cifra grande è ancora quella del 2022");
});

check(run, "SITO-13", "/debito-pubblico: l'anno scelto su un grafico resta dopo un cambio di tema", async ({ open }) => {
  const page = await open("/debito-pubblico", { ...sizeFor(1280) });
  const panel = page.locator("#sempre-cosi .chart-panel").last();
  await pickYearFromAll(page, panel, 2010);
  const chip = panel.locator('.year-chip[data-year="2010"]').first();
  assert.equal(await chip.getAttribute("aria-pressed"), "true", "2010 è scelto");
  await pressThemeToggle(page);
  await waitForData(page);
  assert.equal(await chip.getAttribute("aria-pressed"), "true", "2010 è ancora scelto dopo il cambio di tema");
});

// /regioni tiene la scelta del lettore dopo un cambio di tema: la pagina si rimonta,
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

for (const entry of [{ path: "/regioni", control: "main select#regions-territory" }] as const) {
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

// /lavoro (modello A2): la scelta del lettore è una tabella dei valori aperta, un <details> che il cambio
// di tema non tocca (si ridisegnano solo i grafici).
check(run, "SITO-13", "/lavoro: la tabella dei valori aperta resta aperta dopo un cambio di tema", async ({ open }) => {
  const page = await open("/lavoro", { ...sizeFor(1280) });
  const details = page.locator("#storia details.card-details", { has: page.locator('[data-labour-table="history"]') });
  await details.locator(":scope > summary").click();
  await pressThemeToggle(page);
  await waitForData(page);
  assert.equal(await details.evaluate(node => node instanceof HTMLDetailsElement && node.open), true, "la tabella resta aperta");
});

// /crescita: la scelta del lettore è «I valori, trimestre per trimestre» aperto, un <details> che il
// cambio di tema non tocca (la pagina non ha grafici da ridisegnare).
check(run, "SITO-13", "/crescita: «I valori, trimestre per trimestre» aperto resta aperto dopo un cambio di tema", async ({ open }) => {
  const page = await open("/crescita", { ...sizeFor(1280) });
  const details = page.locator("#recupero-2008 details.card-details", { has: page.locator('[data-growth-table="recovery"]') });
  await details.locator("> summary").click();
  await pressThemeToggle(page);
  await waitForData(page);
  assert.equal(await details.evaluate(node => node instanceof HTMLDetailsElement && node.open), true, "la tabella resta aperta");
});

check(run, "SITO-13", "/europa: «I valori, anno per anno» aperto resta aperto dopo un cambio di tema", async ({ open }) => {
  const page = await open("/europa", { ...sizeFor(1280) });
  const details = page.locator("#storia details.card-details", { has: page.locator('[data-europe-table="history"]') });
  await details.locator(":scope > summary").click();
  await pressThemeToggle(page);
  await waitForData(page);
  assert.equal(await details.evaluate(node => node instanceof HTMLDetailsElement && node.open), true, "la tabella resta aperta");
});

check(run, "SITO-13", "/pressione-fiscale: «I valori, anno per anno» aperto resta aperto dopo un cambio di tema", async ({ open }) => {
  const page = await open("/pressione-fiscale", { ...sizeFor(1280) });
  const details = page.locator("#storia details.card-details", { has: page.locator('[data-tax-table="history"]') });
  await details.locator(":scope > summary").click();
  await pressThemeToggle(page);
  await waitForData(page);
  assert.equal(await details.evaluate(node => node instanceof HTMLDetailsElement && node.open), true, "la tabella resta aperta");
});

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

// SITO-17 e SITO-19 con una scelta fatta: l'anno della quarta domanda di /ricchezza (fino al 29 ottobre 2026
// /pensioni, poi la prima scheda di /ricchezza prima del modello A2).
check(run, "SITO-17", "/ricchezza: l'anno scelto nella seconda domanda arriva sulla pagina inglese, che resta sul titolo", async ({ open }) => {
  const page = await open("/ricchezza", { ...sizeFor(1280) });
  await pickYearFromAll(page, page.locator("#storia"), 2022);
  await page.locator('.lang-toggle a[hreflang="en"]').click();
  await page.waitForURL(url => url.pathname === "/en/ricchezza");
  await waitForData(page);
  const search = new URL(page.url()).searchParams;
  assert.equal(search.get("anno"), "2022", `l'indirizzo porta l'anno: ${page.url()}`);
  assert.equal(await page.locator('#storia .year-chip[data-year="2022"]').first().getAttribute("aria-pressed"), "true", "la pagina inglese ha lo stesso anno");
  assert.equal(await answerYearOf(page.locator("#storia")), "2022", "e la cifra grande della pagina inglese è quella del 2022");
  const scrollY = await page.evaluate(() => window.scrollY);
  assert.ok(scrollY < 200, `la pagina inglese resta sul titolo (scrollY ${scrollY})`);
});

// SITO-93: l'anno scelto su una linea nel tempo arriva sulla pagina dell'altra lingua anche dove la pagina
// non lo scrive da sé (revisione del 14 dicembre 2026: home, debito, regioni e previsto tornavano all'ultimo
// anno). Lo porta il grafico, con ?anno.<chiave>= (src/site/app/charts.ts), che resta nell'indirizzo:
// ricaricare la pagina inglese o aprirne l'indirizzo copiato riapre lo stesso anno.
for (const entry of [
  { path: "/", card: "#sempre-cosi" },
  { path: "/debito-pubblico", card: "#sempre-cosi" },
  { path: "/regioni", card: "#storia" },
  { path: "/previsto-e-speso", card: "#storia" }
] as const) {
  check(run, "SITO-93", `${entry.path}: l'anno scelto sulla linea arriva sulla pagina inglese`, async ({ open }) => {
    const page = await open(entry.path, { ...sizeFor(1280) });
    const slider = page.locator(`${entry.card} [role="slider"]`).first();
    await slider.scrollIntoViewIfNeeded();
    await settle(page);
    const last = Number(await slider.getAttribute("aria-valuemax"));
    await slider.focus();
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowLeft");
    await settle(page);
    const picked = Number(await slider.getAttribute("aria-valuenow"));
    assert.ok(picked < last, `si è scelto un anno prima dell'ultimo (${picked} su ${last})`);
    await page.locator('.lang-toggle a[hreflang="en"]').click();
    await page.waitForURL(url => url.pathname === localizedPath(entry.path, "en") || url.pathname === "/en/");
    await waitForData(page);
    const english = page.locator(`${entry.card} [role="slider"]`).first();
    await english.scrollIntoViewIfNeeded();
    await settle(page);
    assert.equal(Number(await english.getAttribute("aria-valuenow")), picked, "la pagina inglese ha lo stesso anno");
    const address = new URL(page.url());
    assert.deepEqual(
      [...address.searchParams.entries()].filter(([key]) => key.startsWith("anno.")).map(([, value]) => value),
      [String(picked)],
      `l'anno resta nell'indirizzo della pagina inglese: ${address.href}`
    );
    const yearAfter = async (target: Page, where: string): Promise<void> => {
      await waitForData(target);
      const slider = target.locator(`${entry.card} [role="slider"]`).first();
      await slider.scrollIntoViewIfNeeded();
      await settle(target);
      assert.equal(Number(await slider.getAttribute("aria-valuenow")), picked, where);
    };
    await page.reload();
    await yearAfter(page, "ricaricata, la pagina inglese ha ancora lo stesso anno");
    await yearAfter(await open(`${address.pathname}${address.search}`, { ...sizeFor(1280) }), "l'indirizzo copiato riapre lo stesso anno");
  });
}

// SITO-99: il territorio scelto e l'anno della sua linea passano all'altra lingua e restano dopo una
// ricarica e in un indirizzo copiato; gli importi scritti nei tre campi personali non entrano mai
// nell'indirizzo, in nessuna delle due lingue (revisione del 14 dicembre 2026).
check(run, "SITO-99", "/regioni: territorio e anno passano all'inglese e restano ricaricando e copiando l'indirizzo", async ({ open }) => {
  const page = await open("/regioni", { ...sizeFor(1280) });
  await page.locator("#regions-territory").selectOption("15");
  await settle(page);
  const slider = page.locator('#storia [role="slider"]').first();
  await slider.scrollIntoViewIfNeeded();
  await settle(page);
  await slider.focus();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await settle(page);
  const picked = Number(await slider.getAttribute("aria-valuenow"));
  assert.ok(picked < Number(await slider.getAttribute("aria-valuemax")), "si è scelto un anno prima dell'ultimo");
  await page.locator('.lang-toggle a[hreflang="en"]').click();
  await page.waitForURL(url => url.pathname === "/en/regioni");
  const same = async (target: Page, where: string): Promise<void> => {
    await waitForData(target);
    assert.equal(await target.locator("#regions-territory").inputValue(), "15", `${where}: il territorio`);
    assert.match(await target.locator('[data-lead="regions-territory-label"]').innerText(), /^Campania/, `${where}: la risposta`);
    const line = target.locator('#storia [role="slider"]').first();
    await line.scrollIntoViewIfNeeded();
    await settle(target);
    assert.equal(Number(await line.getAttribute("aria-valuenow")), picked, `${where}: l'anno`);
  };
  await same(page, "pagina inglese");
  const address = new URL(page.url());
  assert.equal(address.searchParams.get("regione"), "15", `l'indirizzo: ${address.href}`);
  await page.reload();
  await same(page, "pagina inglese ricaricata");
  await same(await open(`${address.pathname}${address.search}`, { ...sizeFor(1280) }), "indirizzo copiato");
});

for (const form of [
  { path: "/redditi", field: "#income-amount", amount: "43000" },
  { path: "/le-mie-tasse", field: "#tax-search-amount", amount: "43000" },
  { path: "/ricchezza", field: "#wealth-amount", amount: "150000" }
] as const) {
  check(run, "SITO-99", `${form.path}: l'importo scritto non entra nell'indirizzo, neanche cambiando lingua`, async ({ open }) => {
    const page = await open(form.path, { width: 390, height: 844 });
    const field = page.locator(form.field);
    await field.scrollIntoViewIfNeeded();
    await field.fill(form.amount);
    await field.press("Enter");
    await settle(page);
    const digits = (href: string): boolean => decodeURIComponent(href).replace(/[^\d]/g, "").includes(form.amount);
    assert.equal(digits(page.url()), false, `l'indirizzo italiano: ${page.url()}`);
    await page.locator('.lang-toggle a[hreflang="en"]').dispatchEvent("contextmenu");
    const link = (await page.locator('.lang-toggle a[hreflang="en"]').getAttribute("href")) ?? "";
    assert.equal(digits(link), false, `il link dell'altra lingua: ${link}`);
    await page.locator('.lang-toggle a[hreflang="en"]').click();
    await page.waitForURL(url => url.pathname === localizedPath(form.path, "en"));
    await waitForData(page);
    assert.equal(digits(page.url()), false, `l'indirizzo inglese: ${page.url()}`);
    assert.equal(await page.locator(form.field).inputValue(), "", "il campo inglese parte vuoto");
  });
}

// SITO-94: sotto i 992 px l'intestazione riappare scorrendo verso l'alto, quindi si cambia lingua a metà
// pagina: la pagina inglese si apre sulla domanda che si stava leggendo, non in cima.
check(run, "SITO-94", "a 390 px, cambiando lingua a metà pagina, la pagina inglese si apre sulla domanda che si stava leggendo", async ({ open }) => {
  const page = await open("/pensioni", { width: 390, height: 844 });
  const card = page.locator("#composizione");
  await card.evaluate(element => {
    element.scrollIntoView({ block: "start", behavior: "instant" });
  });
  await page.mouse.wheel(0, 200);
  await settle(page);
  await page.mouse.wheel(0, -120);
  await settle(page);
  await page.locator('.lang-toggle a[hreflang="en"]').click();
  await page.waitForURL(url => url.pathname === "/en/pensioni");
  await waitForData(page);
  assert.equal(new URL(page.url()).hash, "#composizione", `l'indirizzo porta la domanda: ${page.url()}`);
  const top = await page.locator("#composizione").evaluate(element => element.getBoundingClientRect().top);
  assert.ok(top >= -2 && top < 200, `la domanda è in cima allo schermo (${Math.round(top)} px)`);
});

// SITO-18 (?scene= della scheda della distribuzione nel link dell'altra lingua) è ritirato: dal modello A2 di
// /ricchezza (29 ottobre 2026) nessuna pagina pubblicata ha più schede con ?scene=.

check(
  run,
  "SITO-19",
  "/ricchezza: dopo una scelta il link dell'altra lingua porta solo quella scelta, e i valori di partenza non finiscono nell'indirizzo",
  async ({ open }) => {
    const page = await open("/ricchezza", { ...sizeFor(1280) });
    await pickYearFromAll(page, page.locator("#storia"), 2022);
    await page.locator('.lang-toggle a[hreflang="en"]').dispatchEvent("contextmenu");
    const href = (await page.locator('.lang-toggle a[hreflang="en"]').getAttribute("href")) ?? "";
    const params = new URL(href, page.url()).searchParams;
    assert.deepEqual([...params.keys()].sort(), ["anno"], `il link porta solo l'anno scelto: ${href}`);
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
  { id: "nav-group-confronti", label: "L’Italia e gli altri" }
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
        // Da tastiera: Tab oltre l'ultima voce chiude la tendina, e il fuoco resta dove è andato.
        await toggle.focus();
        await page.keyboard.press("Enter");
        assert.equal(await toggle.getAttribute("aria-expanded"), "true", "Invio apre");
        for (let index = 0; index <= count; index += 1) await page.keyboard.press("Tab");
        assert.equal(await toggle.getAttribute("aria-expanded"), "false", "uscire col fuoco chiude la tendina");
        assert.equal(
          await page.evaluate((id: string) => document.getElementById(id)?.contains(document.activeElement) ?? true, group.id),
          false,
          "il fuoco è oltre la tendina"
        );
        await page.keyboard.press("Escape");
        assert.equal(
          await page.evaluate((id: string) => document.activeElement?.getAttribute("aria-controls") === id, group.id),
          false,
          "Esc a tendina chiusa non riporta il fuoco nel menu"
        );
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

// SITO-97: aprire il menu a metà pagina, dopo essere risaliti quanto basta perché l'hamburger torni.
// Con <html> bloccato e il corpo a overflow-x: hidden l'intestazione sticky saltava in cima alla pagina,
// sopra lo schermo, con il pulsante per chiudere, e chiudendo si tornava in cima (14 dicembre 2026, 74
// casi su 74 a 390 e 820 px). Ogni pagina, al tocco: il pulsante resta nello schermo, il pannello si
// apre sotto la barra, la pagina non scorre, e chiudendo si resta dove si era.
for (const width of [390, 820] as const) {
  for (const entry of SITE_PAGES) {
    check(run, "SITO-97", `${entry.path} a ${String(width)} px: il menu aperto a metà pagina resta nello schermo e chiudendo si resta lì`, async ({ open }) => {
      const page = await open(entry.path, { width, height: 844, touch: true });
      const middle = await page.evaluate(() => Math.round(Math.max(0, document.documentElement.scrollHeight * 0.6 - innerHeight)));
      await page.evaluate((y: number) => {
        window.scrollTo({ top: y, behavior: "instant" });
      }, middle + 300);
      await page.mouse.wheel(0, 200);
      await page.waitForTimeout(150);
      await page.mouse.wheel(0, -150);
      await page
        .waitForFunction(() => (document.querySelector("header.site-header")?.getBoundingClientRect().bottom ?? 0) > 20, undefined, { timeout: 3000 })
        .catch(() => undefined);
      // Lo scorrimento con la rotella è animato: la posizione si legge quando è ferma da cinque fotogrammi.
      const still = async (): Promise<number> =>
        page.evaluate(
          () =>
            new Promise<number>(resolve => {
              let last = -1;
              let same = 0;
              const tick = (): void => {
                const y = Math.round(window.scrollY);
                same = y === last ? same + 1 : 0;
                last = y;
                if (same >= 5) resolve(y);
                else requestAnimationFrame(tick);
              };
              tick();
            })
        );
      await page.waitForTimeout(600);
      const before = await still();
      const toggle = page.locator(".nav-toggle");
      await toggle.tap();
      await page.waitForFunction(() => document.querySelector("#primary-nav")?.classList.contains("open") ?? false);
      const opened = await page.evaluate(() => {
        const button = document.querySelector(".nav-toggle")?.getBoundingClientRect();
        const nav = document.querySelector("#primary-nav")?.getBoundingClientRect();
        return { top: button?.top ?? -1, bottom: button?.bottom ?? -1, navTop: nav?.top ?? -1, height: innerHeight, y: Math.round(window.scrollY) };
      });
      assert.ok(
        opened.top >= 0 && opened.bottom <= opened.height,
        `il pulsante per chiudere è nello schermo (da ${String(opened.top)} a ${String(opened.bottom)} px)`
      );
      assert.ok(opened.navTop >= opened.bottom - 1 && opened.navTop < opened.height / 2, `il pannello si apre sotto la barra (a ${String(opened.navTop)} px)`);
      assert.ok(Math.abs(opened.y - before) <= 2, `a menu aperto la pagina resta dov'era (${String(opened.y)} invece di ${String(before)})`);
      assert.equal(await toggle.getAttribute("aria-label"), "Chiudi il menu");
      await toggle.tap();
      await page.waitForFunction(() => !(document.querySelector("#primary-nav")?.classList.contains("open") ?? true));
      const after = await still();
      assert.ok(Math.abs(after - before) <= 2, `chiudendo si resta dove si era (${String(after)} invece di ${String(before)})`);
      assert.equal(await page.evaluate(() => document.documentElement.classList.contains("nav-locked")), false, "la pagina torna a scorrere");
    });
  }
}

check(run, "SITO-97", "alla chiusura del menu si recupera la riga anche se il browser ha spostato la pagina bloccata", async ({ open }) => {
  const page = await open("/", { width: 390, height: 844, touch: true, reducedMotion: "reduce" });
  await page.evaluate(() => {
    window.scrollTo({ top: 800, behavior: "instant" });
  });
  await page.waitForSelector(".site-header.header-hidden");
  await page.evaluate(() => {
    window.scrollTo({ top: 650, behavior: "instant" });
  });
  await page.waitForSelector(".site-header:not(.header-hidden)");
  const toggle = page.locator(".nav-toggle");
  await toggle.tap();
  await page.waitForSelector("html.nav-locked");
  await page.evaluate(() => {
    window.scrollBy({ top: 120, behavior: "instant" });
  });
  await toggle.tap();
  await page.waitForSelector("html:not(.nav-locked)");
  assert.equal(await page.evaluate(() => window.scrollY), 650);
});

// SITO-98: un disegno si vede dal primo pixel che entra nello schermo. Fino al 14 dicembre 2026 un
// disegno sotto il primo schermo aspettava nascosto (clip-path, opacity 0) finché non si poteva leggere
// tutto: fermandosi a metà, su /europa domanda 2 con 440 px su 614 si vedevano 19 nomi e nessuna
// barra, su /debito-pubblico domanda 2 un grafico vuoto con 210 px su 240. A ogni fermata dello
// scorrimento, ogni segno dei disegni che toccano lo schermo è visibile: nessun ritaglio e nessuna
// opacità a zero, movimento o no.
for (const entry of SITE_PAGES) {
  check(run, "SITO-98", `${entry.path} a 390 px: a ogni fermata dello scorrimento i disegni in vista mostrano i loro dati`, async ({ open }) => {
    const page = await open(entry.path, { width: 390, height: 844, reducedMotion: "no-preference" });
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    const hidden: string[] = [];
    for (let y = 0; y < height; y += 300) {
      await page.evaluate((top: number) => {
        window.scrollTo({ top, behavior: "instant" });
      }, y);
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const found = await page.evaluate(() => {
        const problems: string[] = [];
        for (const drawing of document.querySelectorAll("main [data-reveal]")) {
          const box = drawing.getBoundingClientRect();
          if (box.bottom <= 0 || box.top >= window.innerHeight || box.height === 0) continue;
          // I ritagli interni dei grafici SVG (la griglia di ECharts) sono disegno, non attesa: si
          // guardano solo gli elementi HTML.
          for (const node of [drawing, ...drawing.querySelectorAll("*")]) {
            if (!(node instanceof HTMLElement)) continue;
            const style = getComputedStyle(node);
            if (style.clipPath !== "none" || style.opacity === "0") {
              const name = node.getAttribute("class") ?? node.tagName.toLowerCase();
              problems.push(`${drawing.closest("[id]")?.id ?? "?"} ${name}: clip-path ${style.clipPath}, opacity ${style.opacity}`);
              break;
            }
          }
        }
        return problems;
      });
      for (const problem of found) hidden.push(`a ${String(y)} px: ${problem}`);
    }
    assert.deepEqual([...new Set(hidden)], [], "nessun segno nascosto in un disegno in vista");
  });
}

const SOURCE_HOSTS: Readonly<Record<string, RegExp>> = {
  mef: /(^|\.)rgs\.mef\.gov\.it$/,
  eurostat: /(^|\.)ec\.europa\.eu$/,
  istat: /^www\.istat\.it$/,
  bancaditalia: /(^|\.)bancaditalia\.it$/,
  finanze: /(^|\.)finanze\.gov\.it$/,
  cpt: /(^|\.)politichecoesione\.governo\.it$/,
  siope: /(^|\.)siope\.it$/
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
  "/le-mie-tasse": "finanze",
  "/redditi": "finanze",
  "/ricchezza": "bancaditalia",
  "/comuni": "siope",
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

// Una pagina e una lingua per test: ogni gruppo resta entro il limite di tempo,
// e lo stesso caricamento controlla sia il piè di pagina sia i link e gli asset.
for (const lang of ALL_LANGS) {
  const prefix = lang === "en" ? "/en" : "";
  const expectedGroups = [
    ["/#conti", "/previsto-e-speso", "/debito-pubblico", "/risparmio-e-debito", "/pensioni", "/lavoro"],
    ["/le-mie-tasse", "/viaggio-di-un-euro", "/redditi", "/ricchezza", "/risparmi", "/tobin-tax", "/comuni", "/disuguaglianza"],
    ["/italia-in-numeri", "/regioni", "/mappa-italia", "/italiani-nel-mondo", "/europa", "/crescita", "/pressione-fiscale"]
  ].map(group => group.map(path => (prefix !== "" && path.startsWith("/#") ? `${prefix}${path.slice(1)}` : `${prefix}${path}`)));
  for (const entry of SITE_PAGES) {
    check(run, ["SITO-26", "SITO-27"], `${entry.path} (${lang}): piè di pagina, domande, fonti, link interni e asset completi`, async ({ open }) => {
      const assets = await siteAssets();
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
      const nav = await page
        .locator(".footer-group")
        .evaluateAll(groups => groups.map(group => [...group.querySelectorAll("a")].map(anchor => anchor.getAttribute("href") ?? "")));
      assert.equal(nav.length, 3, "tre gruppi nel piè di pagina");
      assert.deepEqual(nav, expectedGroups, "le pagine del menu, per gruppo e in ordine");
      assert.equal(expectedGroups.flat().length, 21);
      const headerQuestions = await page
        .locator("#primary-nav .nav-group-links a")
        .evaluateAll(anchors => anchors.map(anchor => (anchor.querySelector("span")?.textContent ?? "").trim()));
      assert.deepEqual(
        (await footerLinks(page, ".footer-pages")).map(link => link.question),
        headerQuestions,
        "le domande del piè di pagina sono quelle del menu"
      );
      const extra = await page
        .locator("footer[data-footer] > a:not(.footer-brand)")
        .evaluateAll(anchors => anchors.map(anchor => anchor.getAttribute("href") ?? ""));
      for (const needed of [`${prefix}/vocabolario`, `${prefix}/catalogo`, `${prefix}/catalogo#atlante`, `${prefix}/catalogo#copertura`])
        assert.ok(extra.includes(needed), `manca il link ${needed}`);
      assert.ok(
        extra.some(href => href.startsWith("https://")),
        "la fonte della pagina è presente"
      );
      const problems: string[] = [];
      for (const pathname of loaded) {
        if (pathname.startsWith("/_vercel/")) continue;
        if (!assets.has(fileForPath(pathname))) problems.push(`${pathname} non è in site-assets.json`);
      }
      const links = await page
        .locator("header.site-header a[href]:not(.lang-toggle a), footer[data-footer] a[href], .related-questions a[href]")
        .evaluateAll(anchors => anchors.map(anchor => anchor.getAttribute("href") ?? "").filter(href => href.startsWith("/") || href.startsWith("#")));
      const unique = new Map<string, URL>();
      for (const href of links) {
        if (href.startsWith("#")) continue;
        if (lang === "en" && !(href === "/en" || href.startsWith("/en/") || href.startsWith("/en#") || href.startsWith("/en?")))
          problems.push(`il link ${href} esce da /en/`);
        const url = new URL(href, page.url());
        unique.set(url.pathname, url);
      }
      await Promise.all(
        [...unique.values()].map(async url => {
          const response = await page.request.get(url.href);
          if (response.status() >= 400) problems.push(`${url.pathname} risponde ${response.status()}`);
          if (!assets.has(fileForPath(url.pathname))) problems.push(`${url.pathname} manca da site-assets.json`);
        })
      );
      assert.deepEqual(problems, []);
    });
  }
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
  check(run, "SITO-29", `${path}: un solo blocco di domande utili, con link interni`, async ({ open }) => {
    const page = await open(path);
    const related = page.locator(".related-questions");
    assert.equal(await related.count(), 1);
    const links = await related.locator("a").evaluateAll(nodes => nodes.map(node => node.getAttribute("href") ?? ""));
    assert.ok(links.length > 0, "le domande hanno collegamenti");
    assert.ok(
      links.every(href => href.startsWith("/") && href !== path),
      "i link rimandano ad altre pagine del sito"
    );
  });
}

// SITO-30: i collegamenti al vocabolario portano a una parola che esiste, nella lingua della pagina. Un
// controllo per pagina e lingua, così ognuno sta nei 10 secondi: la parola d'arrivo si cerca nell'HTML
// del vocabolario (le voci sono scritte nella pagina da scripts/build-vocabulary.ts).
for (const lang of ALL_LANGS) {
  for (const entry of SITE_PAGES) {
    check(
      run,
      "SITO-30",
      `${entry.path} (${lang}): ogni collegamento al vocabolario porta a una parola che esiste, nella lingua della pagina`,
      async ({ open }) => {
        const page = await open(entry.path, { lang });
        await openAllDetails(page);
        const hrefs = [
          ...new Set(await page.evaluate(() => [...document.querySelectorAll('a[href*="vocabolario#"]')].map(anchor => anchor.getAttribute("href") ?? "")))
        ];
        const problems: string[] = [];
        const expectedPrefix = lang === "en" ? "/en/vocabolario#" : "/vocabolario#";
        const vocabulary = await (await page.request.get(new URL(expectedPrefix.slice(0, -1), page.url()).href)).text();
        for (const href of hrefs) {
          if (!href.startsWith(expectedPrefix)) problems.push(`«${href}» non è nella lingua della pagina`);
          const id = href.slice(href.indexOf("#") + 1);
          if (!vocabulary.includes(`id="${id}"`)) problems.push(`${href} non porta a una parola del vocabolario`);
        }
        assert.deepEqual(problems, []);
      }
    );
  }
}

// Su /pressione-fiscale la glossa è nella frase d'apertura, con parole di tutti i giorni («quello che
// il paese produce in un anno (il PIL)»), e la riga subito sotto porta la sigla al vocabolario.
check(run, "SITO-30", "/pressione-fiscale: la frase d'apertura spiega il PIL fra parentesi e la riga sotto lo collega al vocabolario", async ({ open }) => {
  const page = await open("/pressione-fiscale");
  const copy = page.locator(".home-hero", { has: page.locator(`a[href="/vocabolario#pil"]`) });
  const lead = (await copy.locator(".home-lead").innerText()).replace(/\s+/g, " ");
  assert.match(lead, /che il paese produce in un anno \(il PIL\)/, `la glossa fra parentesi: «${lead.slice(0, 160)}»`);
  assert.equal((await copy.locator(`.home-source a[href="/vocabolario#pil"]`).innerText()).trim(), "PIL");
});

// Su /crescita la frase d'apertura dice il PIL con parole di tutti i giorni e mette la sigla fra parentesi
// la prima volta che compare: «quello che l’Italia produce in un anno (il PIL)».
check(run, "SITO-30", "/crescita: la frase d'apertura spiega il PIL a parole la prima volta che compare", async ({ open }) => {
  const page = await open("/crescita");
  const text = (await page.locator("#crescita-intro-answer").innerText()).replace(/\s+/g, " ");
  const first = text.indexOf("PIL");
  assert.ok(first >= 0, `la frase nomina il PIL: «${text.slice(0, 160)}»`);
  assert.ok(text.slice(0, first).endsWith("quello che l’Italia produce in un anno (il "), `la sigla spiegata alla prima volta: «${text.slice(0, 200)}»`);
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
