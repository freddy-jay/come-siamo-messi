// I controlli di /regioni (REG), /europa (EUR) e /ricchezza (RIC) di docs/comportamento-atteso.md.
// Le cifre attese si calcolano qui dagli snapshot di public/data/, scritti a mano e non con i
// modelli del sito, così un errore del sito non si copia nel test. Le attese che il documento dice
// «(da confermare)» stanno in toConfirm(); la parte ferma dello stesso codice resta in check().
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import type { Locator, Page } from "playwright";
import {
  FIRST_SCREEN,
  HEIGHTS,
  WIDTHS,
  check,
  consoleErrors,
  firstScreen,
  horizontalOverflow,
  normalizeText,
  routeSnapshot,
  scrollToTop,
  settle,
  startE2E,
  toConfirm,
  waitForData,
  toggleEuroSwitch,
  euroSwitchChecked,
  knownDefect,
  delayRequests,
  isEchartsScript
} from "./harness.ts";
import { decodeEuropeSnapshot } from "../../src/site/europe-wire.ts";
import { E2EError } from "./services.ts";
import {
  isEuropeWireSnapshot,
  isTerritorialAccountsSnapshot,
  isWealthSnapshot,
  type EuropeSnapshot,
  type TerritorialAccountsSnapshot,
  type WealthSnapshot
} from "../../src/site/types.ts";

const run = await startE2E();

// ─── Snapshot e formati ──────────────────────────────────────────────────────────────────────

async function loadSnapshot<Snapshot>(name: string, guard: (value: unknown) => value is Snapshot): Promise<Snapshot> {
  const parsed: unknown = JSON.parse(await readFile(new URL(`../../public/data/${name}.json`, import.meta.url), "utf8"));
  if (!guard(parsed)) throw new E2EError(`public/data/${name}.json non ha la forma del suo tipo in src/site/types.ts`);
  return parsed;
}

const territorial: TerritorialAccountsSnapshot = await loadSnapshot("territorial-accounts", isTerritorialAccountsSnapshot);
// europe.json è il formato compatto di trasporto: le serie si ricavano con la stessa funzione del sito.
const europe: EuropeSnapshot = decodeEuropeSnapshot(await loadSnapshot("europe", isEuropeWireSnapshot));
const wealth: WealthSnapshot = await loadSnapshot("wealth", isWealthSnapshot);

const NBSP = " ";
const MINUS = "−";

// Spazi indivisibili e a capo ridotti a uno spazio: per confrontare testi senza guardare l'impaginazione.
function plain(text: string): string {
  return text.replaceAll(NBSP, " ").replace(/\s+/g, " ").trim();
}

// Il numero all'italiana: punto delle migliaia, virgola decimale.
function italian(value: number, decimals: number): string {
  return new Intl.NumberFormat("it-IT", { minimumFractionDigits: decimals, maximumFractionDigits: decimals, useGrouping: true }).format(value);
}

// Con il segno, il meno vero e senza segno sullo zero (come /regioni: «+52,5», «−17,5»).
function signed(value: number, decimals: number): string {
  const text = italian(Math.abs(value), decimals);
  if (Number(text.replace(/\./g, "").replace(",", ".")) === 0) return text;
  return `${value < 0 ? MINUS : "+"}${text}`;
}

// Il numero scritto in una pagina italiana, letto come numero: «1.234,5» → 1234.5, «−3,6» → -3.6.
function parseItalian(text: string): number {
  const cleaned = plain(text)
    .replace(MINUS, "-")
    .replace(/[^\d,.-]/g, "")
    .replace(/\./g, "")
    .replace(",", ".");
  return Number(cleaned);
}

function must<Value>(value: Value | null | undefined, what: string): Value {
  if (value === null || value === undefined) throw new E2EError(`Manca ${what}`);
  return value;
}

// Aspetta che lo scorrimento (il foglio di stile ha scroll-behavior: smooth, e settle() non lo
// aspetta) si fermi: due letture uguali a 120 ms di distanza.
async function settleScroll(page: Page): Promise<void> {
  let previous = Number.NaN;
  for (let round = 0; round < 50; round += 1) {
    const current = await page.evaluate(() => window.scrollY);
    if (current === previous) break;
    previous = current;
    await page.waitForTimeout(120);
  }
  await settle(page);
}

async function textsOf(locator: Locator): Promise<string[]> {
  return locator.evaluateAll(elements => elements.map(element => element.textContent));
}

async function visibleText(locator: Locator): Promise<string> {
  return normalizeText(await locator.innerText());
}

// Il pulsante del tema che si vede: da 992 px sta nella barra, sotto dentro il pannello del menu.
async function toggleTheme(page: Page): Promise<void> {
  await page.locator("button[data-theme-toggle]:visible").first().click();
  await settle(page);
}

// Le mutazioni dei figli di un elemento da ora in poi: quante volte la pagina lo riscrive. Il conto sta
// in un attributo di <html>, così non serve nessuna proprietà aggiunta a window.
async function watchRewrites(page: Page, selector: string): Promise<void> {
  await page.evaluate(target => {
    const node = document.querySelector(target);
    if (node === null) throw new Error(`manca ${target}`);
    document.documentElement.dataset["e2eRewrites"] = "0";
    new MutationObserver(records => {
      document.documentElement.dataset["e2eRewrites"] = String(Number(document.documentElement.dataset["e2eRewrites"] ?? "0") + records.length);
    }).observe(node, { childList: true, subtree: true, characterData: true });
  }, selector);
}

async function rewrites(page: Page): Promise<number> {
  await page.waitForTimeout(250);
  return page.evaluate(() => Number(document.documentElement.dataset["e2eRewrites"] ?? "0"));
}

// Sceglie un anno dalla fila degli anni di una scheda (D26): gli ultimi tre a un tocco, gli altri
// da «Tutti gli anni ▾», che sul telefono è una finestra dal basso e sullo schermo largo un riquadro.
async function pickYear(page: Page, card: string, year: number): Promise<void> {
  const chip = page.locator(`${card} .recent-years [data-year="${year}"]`);
  if (await chip.isVisible()) await chip.click();
  else {
    await page.locator(`${card} [data-all-years]`).click();
    await page.locator(`${card} .year-picker:visible .year-chip[data-year="${year}"]`).click();
  }
  await settle(page);
}

// L'anno scelto in una scheda: il pulsante dell'anno con aria-pressed, oppure l'anno scritto in
// «Tutti gli anni ▾» quando non è fra gli ultimi tre.
async function pickedYear(page: Page, card: string): Promise<number> {
  const pressed = page.locator(`${card} .recent-years [data-year][aria-pressed="true"]`);
  if ((await pressed.count()) === 1) return Number(await pressed.getAttribute("data-year"));
  const label = (await page.locator(`${card} [data-all-years]`).getAttribute("aria-label")) ?? "";
  return Number(must(/(\d{4})/.exec(label)?.[1], `l'anno scelto in ${card}: «${label}»`));
}

// L'occhiello sopra l'h1 (D9): un <p class="eyebrow"> subito prima dell'h1, nello stesso contenitore,
// con fonte e ambito separati da «·»; prima del contenitore non c'è nulla.
async function openerHeading(page: Page): Promise<{
  readonly h1: string;
  readonly children: readonly string[];
  readonly eyebrow: string;
  readonly previousOfBox: string | null;
}> {
  return page.evaluate(() => {
    const h1 = document.querySelector("main h1");
    const box = h1?.parentElement ?? null;
    const previous = h1?.previousElementSibling ?? null;
    return {
      h1: h1 instanceof HTMLElement ? h1.innerText : "",
      children: box === null ? [] : [...box.children].map(child => `${child.tagName.toLowerCase()}${child.classList.contains("eyebrow") ? ".eyebrow" : ""}`),
      eyebrow: previous instanceof HTMLElement && previous.classList.contains("eyebrow") ? previous.innerText : "",
      previousOfBox: box?.previousElementSibling?.tagName ?? null
    };
  });
}

// ─── REG: /regioni ───────────────────────────────────────────────────────────────────────────

const REG_YEARS = territorial.years;
const REG_LAST = must(REG_YEARS.at(-1), "ultimo anno dei CPT");
const REG_FIRST = must(REG_YEARS[0], "primo anno dei CPT");

interface RegionRow {
  readonly code: string;
  readonly name: string;
  // Milioni di euro dell'anno: entrate meno spese.
  readonly residual: number;
  readonly revenue: number;
  readonly spending: number;
}

// Il residuo di ogni territorio in un anno, dal più alto al più basso: entrate meno spese, calcolo del portale.
function regionRows(year: number): readonly RegionRow[] {
  const index = REG_YEARS.indexOf(year);
  if (index === -1) throw new E2EError(`L'anno ${year} non è nei CPT`);
  return territorial.regions
    .map(region => {
      const revenue = must(region.revenue.total[index], `entrate di ${region.name} nel ${year}`);
      const spending = must(region.spending.total[index], `spese di ${region.name} nel ${year}`);
      return { code: region.code, name: region.name, residual: revenue - spending, revenue, spending };
    })
    .sort((a, b) => b.residual - a.residual);
}

function billionsText(millions: number, withSign: boolean): string {
  return withSign ? signed(millions / 1000, 1) : italian(millions / 1000, 1);
}

// Il nome come sta nell'asse del grafico a 390 px (le abbreviazioni di shortName in regioni.ts).
function chartName(name: string): string {
  return name.replace("Provincia Autonoma di ", "Prov. aut. ").replace(/Friuli[ -]Venezia Giulia/, "Friuli V. G.");
}

// La frase in cima, riscritta dai dati (REG-02): la risposta, in grassetto, e le due estremità
// della classifica, con la cifra e l'unità come nel resto della pagina («+52,5 mld €»).
function regionLead(year: number): { readonly answer: string; readonly ends: string } {
  const rows = regionRows(year);
  const positive = rows.filter(row => row.residual > 0).length;
  const top = must(rows[0], "primo territorio");
  const bottom = must(rows.at(-1), "ultimo territorio");
  return {
    answer: `Nel ${year}, ${positive} territori su ${rows.length} (19 regioni più Trento e Bolzano) hanno versato più di quanto hanno ricevuto.`,
    ends: `In cima ${top.name}, con un residuo di ${billionsText(top.residual, true)} mld €; in fondo ${bottom.name}, con ${billionsText(bottom.residual, true)} mld €.`
  };
}

// La frase in cima come la legge il lettore: la risposta in grassetto ([data-regions-lead]) e le due
// estremità ([data-lead="regions-ends"]).
async function readRegionLead(page: Page): Promise<{ readonly answer: string; readonly ends: string }> {
  return {
    answer: plain(await page.locator("[data-regions-lead]").innerText()),
    ends: plain(await page.locator('[data-lead="regions-ends"]').innerText())
  };
}

check(run, "REG-01", "l'h1 è la domanda, con l'occhiello della fonte sopra, in italiano e in inglese", async ({ open }) => {
  for (const lang of ["it", "en"] as const) {
    const page = await open("/regioni", { lang });
    const heading = await openerHeading(page);
    assert.equal(normalizeText(heading.h1), lang === "it" ? "Quali regioni versano più di quanto ricevono?" : "Which regions pay in more than they receive?");
    assert.deepEqual(heading.children, ["p.eyebrow", "h1"], `${lang}: nel contenitore dell'h1 solo l'occhiello, subito prima`);
    assert.equal(normalizeText(heading.eyebrow), "Conti Pubblici Territoriali · Presidenza del Consiglio", `${lang}: l'occhiello dice fonte · ambito`);
    assert.equal(heading.previousOfBox, null, `${lang}: niente prima del contenitore dell'h1`);
  }
});

check(run, "REG-02", `la prima frase dice quanti territori su 21 versano di più e chi sta in cima e in fondo, per il ${REG_LAST}`, async ({ open }) => {
  const page = await open("/regioni");
  const expected = regionLead(REG_LAST);
  assert.deepEqual(await readRegionLead(page), expected);
  assert.equal(await page.locator("[data-regions-lead]").evaluate(element => element.tagName), "B", "la risposta è in grassetto");
  const paragraph = plain(await page.locator(".section-heading > p").innerText());
  assert.ok(paragraph.startsWith(`${expected.answer} ${expected.ends}`), `il grassetto apre la frase, poi le estremità: ${paragraph}`);
  const english = await open("/regioni", { lang: "en" });
  const rows = regionRows(REG_LAST);
  const englishLead = plain(await english.locator(".section-heading > p").innerText());
  assert.ok(
    englishLead.includes(String(REG_LAST)) && englishLead.includes(must(rows[0], "primo").name),
    `la frase inglese cita l'anno e il primo territorio: ${englishLead}`
  );
});

check(run, "REG-03", "la definizione del residuo viene subito dopo, è detta calcolo del portale e si legge anche senza JavaScript", async ({ open }) => {
  for (const lang of ["it", "en"] as const) {
    const page = await open("/regioni", { lang });
    const paragraph = await visibleText(page.locator(".section-heading > p"));
    assert.match(
      paragraph,
      lang === "it" ? /residuo fiscale: è un calcolo del portale sui Conti Pubblici Territoriali \(CPT\)/ : /fiscal residual.*calculation by this portal.*CPT/
    );
    const link = page.locator(".section-heading a.term-link");
    assert.equal(await link.getAttribute("href"), lang === "it" ? "/vocabolario#residuo-fiscale" : "/en/vocabolario#residuo-fiscale");
    await link.click();
    await page.waitForURL(url => url.hash === "#residuo-fiscale");
    await waitForData(page);
    assert.equal(await page.locator("#residuo-fiscale").count(), 1, `${lang}: la parola del vocabolario esiste`);
  }
  const noScript = await open("/regioni", { javaScript: false });
  const definition = await visibleText(noScript.locator(".section-heading > p"));
  assert.match(definition, /residuo fiscale: è un calcolo del portale sui Conti Pubblici Territoriali/, "la definizione c'è anche senza JavaScript");
});

check(
  run,
  "REG-04",
  "a 390×844 nessun comando prima della frase; il primo è la fila degli anni sotto la risposta della classifica, e la classifica parte sotto la frase",
  async ({ open }) => {
    const page = await open("/regioni", FIRST_SCREEN);
    const screen = await firstScreen(page);
    assert.deepEqual(screen.controlsBeforeAnswer, []);
    // L'anatomia della scheda (D26): la domanda e la risposta, poi la fila degli anni, poi il grafico.
    const order = await page.evaluate(() => {
      const first = [...document.querySelectorAll('main :is(button, select, input:not([type="hidden"]), summary, [role="slider"])')]
        .filter(element => element.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
        .map(element => ({ element, rect: element.getBoundingClientRect() }))
        .filter(({ rect }) => rect.width > 0 && rect.height > 0)
        .sort((a, b) => a.rect.top - b.rect.top || a.rect.left - b.rect.left)[0];
      const answer = document.querySelector("#regions-residual [data-answer]")?.getBoundingClientRect();
      return {
        inYears: first !== undefined && first.element.closest("#regions-residual [data-years]") !== null,
        controlTop: Math.round(first?.rect.top ?? Number.NaN),
        cardAnswerBottom: Math.round(answer?.bottom ?? Number.NaN),
        leadBottom: Math.round(document.querySelector(".section-heading > p")?.getBoundingClientRect().bottom ?? Number.NaN)
      };
    });
    assert.equal(order.inYears, true, `il primo comando è la fila degli anni della classifica: ${screen.firstControl?.control}`);
    assert.ok(
      order.controlTop >= order.cardAnswerBottom,
      `la fila degli anni (a ${order.controlTop} px) sta sotto la risposta della scheda (${order.cardAnswerBottom} px)`
    );
    const chartTop = await page.locator("#regions-residual [data-chart]").evaluate(element => Math.round(element.getBoundingClientRect().top));
    assert.ok(chartTop > order.leadBottom, `la classifica (a ${chartTop} px) parte sotto la frase (che finisce a ${order.leadBottom} px)`);
  }
);

check(run, "REG-05", "a 1280 px l'apertura sta su due colonne: occhiello e titolo a sinistra, frase a destra, allineati in alto", async ({ open }) => {
  const page = await open("/regioni", { width: 1280, height: HEIGHTS[1280] });
  const tracks = await page.evaluate(() => {
    const heading = document.querySelector(".section-heading");
    return heading === null ? "" : getComputedStyle(heading).gridTemplateColumns;
  });
  const widths = tracks.split(" ").map(Number.parseFloat);
  assert.equal(widths.length, 2, `titolo e frase sono due colonne: ${tracks}`);
  const tops = await page.evaluate(() => {
    const top = (selector: string): number => document.querySelector(selector)?.getBoundingClientRect().top ?? Number.NaN;
    return {
      title: top(".section-heading > div"),
      lead: top(".section-heading > p"),
      h1: top(".section-heading h1"),
      eyebrow: top(".section-heading .eyebrow")
    };
  });
  // Apertura allineata in alto (D9): il blocco del titolo, che parte dall'occhiello, e la frase partono insieme.
  assert.ok(Math.abs(tops.title - tops.lead) <= 8, `titolo e frase partono alla stessa altezza: ${Math.round(tops.title)} e ${Math.round(tops.lead)} px`);
  assert.ok(tops.eyebrow < tops.h1, "l'occhiello sta sopra l'h1");
});

check(run, "REG-06", "cambiare l'anno nella classifica porta classifica, frase in cima, cifre e indirizzo a quell'anno", async ({ open }) => {
  const page = await open("/regioni");
  const year = must(REG_YEARS.at(-4), "un anno per provare");
  await pickYear(page, "#regions-residual", year);
  assert.deepEqual(await readRegionLead(page), regionLead(year));
  assert.equal(new URL(page.url()).searchParams.get("anno"), String(year), "l'anno scelto va nell'indirizzo (D30)");
  const rows = regionRows(year);
  const top = must(rows[0], "primo territorio");
  const bottom = must(rows.at(-1), "ultimo territorio");
  const answer = plain(await page.locator("#regions-residual [data-answer]").innerText());
  assert.ok(answer.includes(`${rows.filter(row => row.residual > 0).length} su ${rows.length}`), `la risposta in cifre: ${answer}`);
  assert.ok(answer.includes(`nel ${year}`), answer);
  const readout = plain(await page.locator("#regions-residual [data-readout]").innerText());
  assert.ok(readout.includes(`${billionsText(top.residual, true)} mld €`) && readout.includes(top.name), `cifra più alta: ${readout}`);
  assert.ok(
    readout.includes(`${billionsText(bottom.residual, true).replace("-", MINUS)} mld €`) && readout.includes(bottom.name),
    `cifra più bassa: ${readout}`
  );
  assert.match(plain(await page.locator("#regions-residual [data-hint]").innerText()), new RegExp(`nel ${year}\\.`));
  const caption = plain(await page.locator("#regions-residual caption").evaluate(element => element.textContent));
  assert.ok(caption.includes(`nel ${year}`), caption);
});

interface LabelBox {
  readonly text: string;
  readonly top: number;
}

// I testi dell'SVG del grafico con la loro altezza sulla pagina, dall'alto in basso.
async function chartLabels(page: Page, selector: string): Promise<readonly LabelBox[]> {
  return page.locator(`${selector} svg text`).evaluateAll(elements =>
    elements
      .map(element => ({ text: element.textContent.trim(), top: element.getBoundingClientRect().top }))
      .filter(label => label.text !== "")
      .sort((a, b) => a.top - b.top)
  );
}

interface RankedLabels {
  readonly names: readonly LabelBox[];
  readonly values: readonly LabelBox[];
  readonly ticks: readonly LabelBox[];
}

function splitRankingLabels(labels: readonly LabelBox[]): RankedLabels {
  // I valori hanno una cifra decimale; le tacche dell'asse sono interi con il segno; il resto sono nomi.
  const isValue = (text: string): boolean => /^[+−-]?\d+[.,]\d$/.test(text);
  const isTick = (text: string): boolean => /^[+−-]?\d+$/.test(text);
  return {
    names: labels.filter(label => !isValue(label.text) && !isTick(label.text)),
    values: labels.filter(label => isValue(label.text)),
    ticks: labels.filter(label => isTick(label.text))
  };
}

// REG-07 era un DIFETTO NOTO (doppio arrotondamento), corretto nell'integrazione del 1° ottobre 2026.
check(
  run,
  "REG-07",
  "la classifica a 390 px scrive tutti i 21 nomi e i 21 valori col meno vero, su un asse solo; le barre corte restano corte",
  async ({ open }) => {
    const page = await open("/regioni", FIRST_SCREEN);
    const { names, values, ticks } = splitRankingLabels(await chartLabels(page, "#regions-residual [data-chart]"));
    const rows = regionRows(REG_LAST);
    assert.equal(names.length, 21);
    assert.equal(values.length, 21);
    assert.deepEqual(
      names.map(label => label.text),
      rows.map(row => chartName(row.name)),
      "i nomi, dal più alto (in cima alla pagina) al più basso"
    );
    // Un asse solo: le tacche sono una successione sola, a passo costante, che contiene tutti i valori.
    const tickValues = ticks.map(label => parseItalian(label.text));
    assert.equal(new Set(tickValues).size, tickValues.length, "nessuna tacca ripetuta: un asse solo");
    const sorted = [...tickValues].sort((a, b) => a - b);
    const steps = new Set(sorted.slice(1).map((value, index) => value - must(sorted[index], "tacca")));
    assert.equal(steps.size, 1, `tacche a passo costante: ${sorted.join(", ")}`);
    assert.ok(must(sorted[0], "prima tacca") <= must(rows.at(-1), "ultima").residual / 1000, "l'asse arriva sotto il valore più basso");
    assert.ok(must(sorted.at(-1), "ultima tacca") >= must(rows[0], "prima").residual / 1000, "l'asse arriva sopra il valore più alto");
    // Le barre hanno la lunghezza del loro valore: lo stesso numero di pixel per miliardo in tutte, anche nelle corte.
    const bars = await page.locator("#regions-residual [data-chart] svg path").evaluateAll(elements =>
      elements
        .filter(element => {
          const fill = element.getAttribute("fill") ?? "";
          return fill !== "none" && element instanceof SVGGraphicsElement && element.getBBox().height > 15 && element.getBBox().height < 22;
        })
        .map(element => (element instanceof SVGGraphicsElement ? element.getBBox().width : 0))
    );
    assert.ok(bars.length >= 21, `le barre disegnate: ${bars.length}`);
    const widthOf = (millions: number): number => Math.abs(millions / 1000);
    const perBillion =
      must(
        bars.find(width => width > 30),
        "una barra lunga"
      ) / widthOf(must(rows[0], "prima").residual);
    for (const row of rows.filter(item => widthOf(item.residual) < 3)) {
      const expectedWidth = widthOf(row.residual) * perBillion;
      assert.ok(expectedWidth < 10, `${row.name}: dovrebbe essere una barra corta (${expectedWidth.toFixed(1)} px)`);
    }
    assert.ok(Math.min(...bars) < 3, `almeno una barra resta corta, sotto i 3 px: la più corta è ${Math.min(...bars).toFixed(1)} px`);
    // Il valore scritto è quello della tabella: stessa cifra, stesso segno, meno vero.
    const expected = rows.map(row => billionsText(row.residual, true));
    assert.deepEqual(
      values.map(label => label.text),
      expected
    );
    assert.ok(
      values.every(label => !label.text.includes("-")),
      "il meno è quello vero (U+2212)"
    );
  }
);

check(run, "REG-21", "nella classifica a 390 px nessun nome e nessun valore manca, in italiano e in inglese", async ({ open }) => {
  for (const lang of ["it", "en"] as const) {
    const page = await open("/regioni", { ...FIRST_SCREEN, lang });
    const { names, values } = splitRankingLabels(await chartLabels(page, "#regions-residual [data-chart]"));
    assert.equal(names.length, 21, `${lang}: i nomi`);
    assert.equal(values.length, 21, `${lang}: i valori`);
    assert.equal(new Set(names.map(label => label.text)).size, 21, `${lang}: nessun nome ripetuto`);
    const rows = regionRows(REG_LAST);
    for (const row of rows) {
      const label = values[rows.indexOf(row)];
      assert.ok(label !== undefined);
      // Il valore si legge con la sua cifra: lo stesso a meno dell'ultimo decimale.
      const written = lang === "it" ? parseItalian(label.text) : Number(label.text.replace(MINUS, "-"));
      assert.ok(Math.abs(written - row.residual / 1000) < 0.06, `${row.name}: scritto ${label.text}, dato ${(row.residual / 1000).toFixed(2)}`);
    }
    assert.doesNotMatch(names.map(label => label.text).join("|"), /undefined|NaN|n\.d\./);
  }
});

check(run, "REG-08", "toccare una regione nella classifica, sul nome o in un punto della riga, apre la sua storia", async ({ open }) => {
  const page = await open("/regioni", FIRST_SCREEN);
  const rows = regionRows(REG_LAST);
  const target = must(rows[3], "una regione");
  const title = page.locator("#regions-history [data-title]");
  assert.match(await title.innerText(), /^Lombardia/, "all'inizio la storia è quella della Lombardia");
  // Sul nome nell'asse.
  await page.locator("#regions-residual [data-chart] svg text", { hasText: new RegExp(`^${chartName(target.name)}$`) }).click();
  await settleScroll(page);
  assert.equal(await title.innerText(), `${target.name}: com’è cambiato dal ${REG_FIRST}?`);
  const top = await page.locator("#regions-history").evaluate(element => element.getBoundingClientRect().top);
  assert.ok(top >= -8 && top < FIRST_SCREEN.height / 2, `la pagina porta alla storia: bordo superiore a ${Math.round(top)} px`);
  // In un punto qualsiasi della riga, dentro la griglia: a sinistra della barra, dove non c'è nient'altro.
  await scrollToTop(page);
  await page.evaluate(() => {
    const chart = document.querySelector("#regions-residual [data-chart]");
    window.scrollTo({ top: window.scrollY + (chart?.getBoundingClientRect().top ?? 0) - 40, behavior: "instant" });
  });
  await settle(page);
  const other = must(rows[5], "un'altra regione");
  const point = await page.locator("#regions-residual [data-chart] svg text", { hasText: new RegExp(`^${chartName(other.name)}$`) }).evaluate(element => {
    const rect = element.getBoundingClientRect();
    return { y: rect.top + rect.height / 2 };
  });
  const chartBox = must(await page.locator("#regions-residual [data-chart]").boundingBox(), "il riquadro del grafico");
  await page.mouse.click(chartBox.x + chartBox.width - 70, point.y);
  await settleScroll(page);
  assert.equal(await title.innerText(), `${other.name}: com’è cambiato dal ${REG_FIRST}?`, "il clic dentro la riga, non sul nome, apre la regione");
  assert.equal(
    await page.locator('#regions-history [data-control="region"]').inputValue(),
    territorial.regions.find(region => region.name === other.name)?.code
  );
});

check(run, "REG-09", "sotto la classifica la riga sul Lazio dice la regola e rimanda alla guida CPT, paragrafo 5.1, in una scheda nuova", async ({ open }) => {
  const page = await open("/regioni");
  const note = page.locator("#regions-residual [data-notes] .chart-note", { hasText: "Lazio" });
  assert.equal(await note.count(), 1);
  const text = plain(await note.innerText());
  assert.match(text, /spesa per il personale, gli acquisti e gli investimenti va alla regione in cui si trovano uffici e opere/);
  assert.match(text, /sedi centrali dei ministeri, a Roma, conta come spesa del Lazio/);
  const guide = note.locator("a", { hasText: "paragrafo 5.1" });
  assert.equal(await guide.count(), 1);
  assert.equal(await guide.getAttribute("target"), "_blank");
  assert.match((await guide.getAttribute("href")) ?? "", /^https:\/\/.+#page=\d+$/);
});

check(
  run,
  "REG-10",
  "nella storia di una regione «Regione», «Anno» e «Mostra» cambiano grafico, risposta e cifre, e i comandi stanno sotto il grafico",
  async ({ open }) => {
    const page = await open("/regioni");
    const history = page.locator("#regions-history");
    const sicilia = must(
      territorial.regions.find(region => region.name === "Sicilia"),
      "la Sicilia"
    );
    const index = REG_YEARS.indexOf(2015);
    await history.locator('[data-control="region"]').selectOption(sicilia.code);
    await settle(page);
    await pickYear(page, "#regions-history", 2015);
    assert.equal(await pickedYear(page, "#regions-history"), 2015, "la fila degli anni dice il 2015");
    const revenue = must(sicilia.revenue.total[index], "entrate");
    const spending = must(sicilia.spending.total[index], "spese");
    assert.equal(await history.locator("[data-title]").innerText(), `Sicilia: com’è cambiato dal ${REG_FIRST}?`);
    const answer = plain(await history.locator("[data-answer]").innerText());
    assert.ok(answer.includes(`${billionsText(revenue - spending, true)} mld €`) && answer.includes("2015"), `risposta: ${answer}`);
    const readout = plain(await history.locator("[data-readout]").innerText());
    assert.ok(readout.includes(`${billionsText(revenue, false)} mld €`) && readout.includes(`${billionsText(spending, false)} mld €`), `cifre: ${readout}`);
    // «Mostra»: Entrate e spese.
    const before = plain(await history.locator("[data-hint]").innerText());
    await history.locator('[data-regions-show="flussi"]').click();
    await settle(page);
    assert.equal(await history.locator('[data-regions-show="flussi"]').getAttribute("aria-pressed"), "true");
    assert.equal(await history.locator('[data-regions-show="residuo"]').getAttribute("aria-pressed"), "false");
    const after = plain(await history.locator("[data-hint]").innerText());
    assert.notEqual(after, before);
    assert.match(after, /Entrate e spese pubbliche nella regione, anno per anno/);
    assert.match(
      plain(
        await history
          .locator("[data-chart]")
          .getAttribute("aria-label")
          .then(value => value ?? "")
      ),
      /entrate e spese pubbliche dal 2000 al 2023/
    );
    // I comandi stanno subito sotto il grafico, prima delle cifre.
    const order = await history.evaluate(article => {
      const chart = article.querySelector("[data-chart]")?.getBoundingClientRect();
      const controls = article.querySelector(".regions-controls")?.getBoundingClientRect();
      const readout = article.querySelector("[data-readout]")?.getBoundingClientRect();
      return {
        chartBottom: chart?.bottom ?? 0,
        controlsTop: controls?.top ?? 0,
        readoutTop: readout?.top ?? 0,
        readoutLeft: readout?.left ?? 0,
        controlsLeft: controls?.left ?? 0
      };
    });
    assert.ok(order.controlsTop >= order.chartBottom - 1, "i comandi vengono dopo il grafico");
    assert.ok(order.controlsTop - order.chartBottom < 160, `i comandi sono subito sotto il grafico: ${Math.round(order.controlsTop - order.chartBottom)} px`);
  }
);

// Apre «Quanto spende lo Stato in ogni regione?» e aspetta che il grafico nasca.
async function openStateSpending(page: Page): Promise<Locator> {
  const detail = page.locator("#regions-state");
  assert.equal(await detail.evaluate(element => (element instanceof HTMLDetailsElement ? element.open : null)), false, "il dettaglio parte chiuso");
  await page.locator("#regions-state-title").click();
  await page.locator("#regions-state-card [data-chart] svg").waitFor();
  await settle(page);
  return page.locator("#regions-state-card");
}

interface StateTerritory {
  readonly name: string;
  readonly kind: string;
  readonly values: Readonly<Record<string, Readonly<Record<string, number | null>>>>;
}

interface StateSpendingJson {
  readonly years: readonly number[];
  readonly territories: readonly StateTerritory[];
}

function isStateTerritory(value: unknown): value is StateTerritory {
  return typeof value === "object" && value !== null && "name" in value && "kind" in value && "values" in value;
}

async function loadStateSpending(): Promise<StateSpendingJson> {
  const parsed: unknown = JSON.parse(await readFile(new URL("../../public/data/state-spending-regions.json", import.meta.url), "utf8"));
  if (typeof parsed !== "object" || parsed === null || !("years" in parsed) || !("territories" in parsed))
    throw new E2EError("state-spending-regions.json: forma inattesa");
  const { years, territories } = parsed;
  if (!Array.isArray(years) || !Array.isArray(territories) || !territories.every(isStateTerritory))
    throw new E2EError("state-spending-regions.json: forma inattesa");
  return { years: years.filter((year): year is number => typeof year === "number"), territories };
}

const stateSpending = await loadStateSpending();

check(run, "REG-11", "«Quanto spende lo Stato in ogni regione?» disegna il grafico all'apertura e segue «Misura» e «Anno»", async ({ open }) => {
  const page = await open("/regioni");
  const card = await openStateSpending(page);
  const lastYear = must(stateSpending.years.at(-1), "ultimo anno BDAP");
  const regions = stateSpending.territories.filter(territory => territory.kind === "region");
  const italy = must(
    stateSpending.territories.find(territory => territory.kind !== "region" && /^italia$/i.test(territory.name)),
    "il totale Italia"
  );
  const valueOf = (territory: StateTerritory, measure: string, year: number): number =>
    must(territory.values[measure]?.[String(year)], `${territory.name} ${measure} ${year}`);
  const checkMeasure = async (measure: "perCapita" | "total" | "gdpShare", year: number): Promise<void> => {
    const answer = plain(await card.locator("[data-answer]").innerText());
    const best = regions.reduce((a, b) => (valueOf(a, measure, year) >= valueOf(b, measure, year) ? a : b));
    const readout = plain(await card.locator("[data-readout]").innerText());
    const bestName = must(best.name.split("/")[0], "nome").toLowerCase();
    assert.ok(readout.toLowerCase().replaceAll("’", "'").includes(bestName), `il valore più alto è ${best.name}: ${readout}`);
    const expected = valueOf(italy, measure, year);
    const digits = measure === "perCapita" ? 0 : measure === "total" ? 1 : 1;
    const shown = measure === "total" ? expected / 1000 : expected;
    assert.ok(answer.includes(italian(shown, digits)), `${measure} ${year}: la risposta dice ${italian(shown, digits)} per l'Italia: ${answer}`);
    assert.ok(answer.includes(String(year)), answer);
  };
  await checkMeasure("perCapita", lastYear);
  await card.locator('[data-regions-measure="total"]').click();
  await settle(page);
  assert.equal(await card.locator('[data-regions-measure="total"]').getAttribute("aria-pressed"), "true");
  await checkMeasure("total", lastYear);
  await card.locator('[data-regions-measure="gdpShare"]').click();
  await settle(page);
  await checkMeasure("gdpShare", lastYear);
  const earlier = must(stateSpending.years.at(-5), "un anno BDAP");
  await pickYear(page, "#regions-state-card", earlier);
  await checkMeasure("gdpShare", earlier);
  const url = new URL(page.url()).searchParams;
  assert.equal(url.get("misura"), "gdpShare", "la misura scelta va nell'indirizzo (D30)");
});

check(run, "REG-12", "nella spesa dello Stato in miliardi l'asse si ferma alla regione più alta, non al totale Italia, con tacche intere", async ({ open }) => {
  const page = await open("/regioni", { width: 1280, height: HEIGHTS[1280] });
  const card = await openStateSpending(page);
  await card.locator('[data-regions-measure="total"]').click();
  await settle(page);
  const lastYear = must(stateSpending.years.at(-1), "ultimo anno BDAP");
  const regions = stateSpending.territories.filter(territory => territory.kind === "region");
  const highest = Math.max(...regions.map(territory => must(territory.values["total"]?.[String(lastYear)], territory.name))) / 1000;
  const italyTotal = Math.max(...stateSpending.territories.map(territory => territory.values["total"]?.[String(lastYear)] ?? 0)) / 1000;
  const labels = await chartLabels(page, "#regions-state-card [data-chart]");
  const ticks = labels.filter(label => /^\d+(?:\.\d{3})*$/.test(label.text));
  const tickValues = ticks.map(label => parseItalian(label.text)).sort((x, y) => x - y);
  assert.ok(tickValues.length >= 3, `tacche lette: ${labels.map(label => label.text).join(" | ")}`);
  const step = must(tickValues[1], "seconda tacca") - must(tickValues[0], "prima tacca");
  const highestTick = must(tickValues.at(-1), "ultima tacca");
  assert.ok(highestTick + step > highest, `l'asse arriva alla regione più alta (${highest.toFixed(1)}): ultima tacca ${highestTick}, passo ${step}`);
  assert.ok(highestTick < italyTotal / 2, `l'asse si ferma molto prima del totale Italia (${italyTotal.toFixed(1)}): ultima tacca ${highestTick}`);
  assert.ok(highestTick <= highest, `l'asse non si allunga oltre la regione più alta: ${highestTick} contro ${highest.toFixed(1)}`);
  assert.ok(
    tickValues.every(value => Number.isInteger(value)),
    `tacche intere: ${tickValues.join(", ")}`
  );
});

check(
  run,
  "REG-13",
  "nella spesa dello Stato una riga avverte che è solo il bilancio dello Stato e che il grafico non si confronta con quelli sopra",
  async ({ open }) => {
    const page = await open("/regioni");
    const card = await openStateSpending(page);
    const warning = plain(await card.locator("[data-hint]").innerText());
    assert.match(warning, /solo il bilancio dello Stato, non la spesa pubblica totale/);
    assert.match(warning, /non si confronta con la classifica e con la storia del residuo/);
  }
);

toConfirm(run, "REG-13", "la frase esatta dell'avvertenza", async ({ open, observe }) => {
  const page = await open("/regioni");
  const card = await openStateSpending(page);
  observe("avvertenza", plain(await card.locator("[data-hint]").innerText()));
  assert.match(plain(await card.locator("[data-hint]").innerText()), /^Attenzione: qui c’è solo il bilancio dello Stato/);
});

check(run, "REG-14", "«Tutti i valori in tabella» scorre dentro il suo riquadro e il piede della scheda resta dentro la scheda", async ({ open }) => {
  for (const width of [390, 1280] as const) {
    const page = await open("/regioni", { width, height: HEIGHTS[width] });
    await openStateSpending(page);
    for (const selector of ["#regions-residual", "#regions-history", "#regions-state-card"]) {
      const card = page.locator(selector);
      await card.locator(".regions-table-details summary").click();
      await settle(page);
      const measure = await card.evaluate(article => {
        const scroll = article.querySelector(".europe-table-scroll");
        const table = article.querySelector(".europe-table");
        const footer = article.querySelector(".playground-foot");
        const box = article.getBoundingClientRect();
        const scrollBox = scroll?.getBoundingClientRect();
        return {
          overflowX: scroll === null ? "" : getComputedStyle(scroll).overflowX,
          scrollRight: scrollBox?.right ?? 0,
          cardRight: box.right,
          cardLeft: box.left,
          scrollLeft: scrollBox?.left ?? 0,
          tableWidth: table?.getBoundingClientRect().width ?? 0,
          scrollWidth: scrollBox?.width ?? 0,
          footerBottom: footer?.getBoundingClientRect().bottom ?? 0,
          cardBottom: box.bottom
        };
      });
      assert.ok(
        ["auto", "scroll"].includes(measure.overflowX),
        `${selector} a ${width} px: la tabella scorre nel suo riquadro (overflow-x ${measure.overflowX})`
      );
      assert.ok(
        measure.scrollRight <= measure.cardRight + 1 && measure.scrollLeft >= measure.cardLeft - 1,
        `${selector} a ${width} px: il riquadro sta dentro la scheda`
      );
      assert.ok(measure.footerBottom <= measure.cardBottom + 1, `${selector} a ${width} px: il piede resta dentro la scheda`);
    }
    const overflow = await horizontalOverflow(page);
    assert.equal(overflow.overflows, false, `a ${width} px la pagina non scorre di lato: ${overflow.offenders.join("; ")}`);
  }
});

check(run, "REG-15", "«Metodo e limiti» si apre in ogni scheda; nella classifica e nella storia dice del paragrafo 5.3 della guida CPT", async ({ open }) => {
  const page = await open("/regioni");
  await openStateSpending(page);
  const methods = page.locator("details.card-method");
  assert.equal(await methods.count(), 3, "una per scheda");
  for (let index = 0; index < 3; index += 1) {
    const method = methods.nth(index);
    await method.locator("summary").click();
    assert.equal(await method.evaluate(element => (element instanceof HTMLDetailsElement ? element.open : null)), true);
    assert.ok((await visibleText(method.locator("[data-method]"))).length > 60, "il metodo c'è");
  }
  // Il metodo dei Conti Pubblici Territoriali sta nel piede delle due schede che li usano (D36).
  for (const card of ["#regions-residual", "#regions-history"]) {
    const text = plain(await page.locator(`${card} details.card-method [data-method]`).innerText());
    assert.match(text, /paragrafi 5\.1 e 5\.3/, card);
    assert.match(text, /la differenza fra entrate e spese non è un residuo fiscale in senso stretto/, card);
    assert.match(text, /senza quelle correzioni/, card);
  }
});

check(run, "REG-16", "dopo un cambio di tema la pagina si rimonta con le scelte del lettore e ogni cambio risponde una volta sola", async ({ open }) => {
  const page = await open("/regioni", { width: 1280, height: HEIGHTS[1280] });
  const first = await firstScreen(page);
  const chosenYear = must(REG_YEARS.at(-5), "anno");
  const chosenRegion = must(territorial.regions[3], "regione").code;
  assert.notEqual(chosenRegion, "03", "una regione diversa dalla Lombardia di partenza");
  await pickYear(page, "#regions-residual", chosenYear);
  await page.locator('#regions-history [data-control="region"]').selectOption(chosenRegion);
  await settle(page);
  await toggleTheme(page);
  await page.locator('#regions-history [data-control="region"]').waitFor();
  await settle(page);
  // Le scelte stanno nell'indirizzo (D30) e il montaggio nuovo le rilegge da lì (SITO-13).
  assert.equal(await pickedYear(page, "#regions-residual"), chosenYear, "l'anno scelto resta");
  assert.equal(await page.locator('#regions-history [data-control="region"]').inputValue(), chosenRegion, "la regione scelta resta");
  assert.deepEqual(await readRegionLead(page), regionLead(chosenYear));
  // Dopo, ogni cambio risponde una volta sola.
  const nextYear = must(REG_YEARS.at(-3), "anno");
  await watchRewrites(page, "[data-regions-lead]");
  await pickYear(page, "#regions-residual", nextYear);
  assert.equal(await rewrites(page), 1, "la frase in cima si riscrive una volta sola per ogni cambio");
  assert.deepEqual(await readRegionLead(page), regionLead(nextYear));
  const second = await firstScreen(page);
  assert.equal(second.h1, first.h1);
  assert.equal(second.menuQuestion, first.menuQuestion);
  assert.deepEqual(await consoleErrors(page), []);
});

check(
  run,
  "REG-17",
  "qui non ci sono «Come pubblicato / Rivalutato a oggi» né «Confronta due anni»; le scelte vanno nell'indirizzo, «Condividi» sta nel piede e il link IT/EN le porta",
  async ({ open }) => {
    const page = await open("/regioni");
    assert.equal(await page.locator(".euro-switch").count(), 0, "i valori restano come pubblicati: nessun commutatore");
    assert.equal(await page.locator("main [data-compare-start]:visible").count(), 0, "niente «Confronta due anni»");
    assert.equal(
      await page.locator("#regions-residual .playground-foot .playground-share, #regions-history .playground-foot .playground-share").count(),
      2,
      "«Condividi» nel piede delle due schede"
    );
    assert.equal(new URL(page.url()).search, "", "una pagina non toccata non scrive l'indirizzo");
    const fresh = await page.locator('.lang-toggle a[hreflang="en"]').getAttribute("href");
    assert.equal(new URL(must(fresh, "il link EN"), page.url()).search, "", "su una pagina non toccata il link IT/EN non porta scelte");
    // Una scelta deliberata va nell'indirizzo (D30): qui l'anno, letto anche dalla pagina inglese.
    const year = must(REG_YEARS.at(-4), "anno");
    await pickYear(page, "#regions-residual", year);
    await page.locator('#regions-history [data-regions-show="flussi"]').click();
    await settle(page);
    assert.equal(new URL(page.url()).searchParams.get("anno"), String(year), "l'anno scelto è nell'indirizzo");
    await page.locator('.lang-toggle a[hreflang="en"]').click();
    await page.waitForURL(url => url.pathname === "/en/regioni");
    await waitForData(page);
    assert.equal(new URL(page.url()).searchParams.get("anno"), String(year), "la pagina inglese riceve l'anno scelto");
    assert.equal(await pickedYear(page, "#regions-residual"), year, "e lo applica");
  }
);

check(run, "REG-18", "non c'è «← Tutte le regioni» né un mazzo di tre domande", async ({ open }) => {
  for (const lang of ["it", "en"] as const) {
    const page = await open("/regioni", { lang });
    const text = plain(await page.locator("main").innerText());
    assert.doesNotMatch(text, /Tutte le regioni|All regions/);
    assert.doesNotMatch(text, /←/);
    // Il mazzo: una fila di schede da scegliere. Qui due schede (classifica, storia) e un dettaglio.
    assert.equal(await page.locator("main article.analysis-playground").count(), 3);
    assert.equal(await page.locator("main [role='tablist'], main .question-deck, main .topic-deck").count(), 0);
  }
});

check(run, "REG-19", "il menu della regione sta dopo la classifica, non prima", async ({ open }) => {
  const page = await open("/regioni");
  const order = await page.evaluate(() => {
    const regionSelect = document.querySelector('[data-control="region"]');
    const ranking = document.querySelector("#regions-residual");
    const firstSelect = document.querySelector("main select");
    return {
      after: regionSelect !== null && ranking !== null && Boolean(ranking.compareDocumentPosition(regionSelect) & Node.DOCUMENT_POSITION_FOLLOWING),
      firstSelectInRanking: ranking?.contains(firstSelect) === true
    };
  });
  assert.equal(order.after, true, "il menu «Regione» viene dopo la scheda della classifica");
  assert.equal(order.firstSelectInRanking, true, "il primo menu della pagina è quello dell'anno, dentro la classifica");
});

check(run, "REG-20", "nessuna percentuale del residuo fiscale, che cambia segno", async ({ open }) => {
  const page = await open("/regioni");
  for (const selector of ["#regions-residual", "#regions-history"]) {
    const card = page.locator(selector);
    await card.locator(".regions-table-details summary").click();
    const pieces = [
      ...(await textsOf(card.locator("[data-answer], [data-readout]"))),
      ...(await textsOf(card.locator("[data-chart] svg text"))),
      ...(await textsOf(card.locator("table td, table th"))),
      ...(await textsOf(card.locator("[data-boundary]")))
    ];
    assert.ok(pieces.length > 40, `${selector}: letti ${pieces.length} pezzi di testo`);
    assert.deepEqual(
      pieces.filter(text => text.includes("%") && !/\d+ su \d+/.test(text)),
      [],
      `${selector}: nessun «%» fra le cifre del residuo`
    );
  }
});

check(run, "REG-22", "nessuna frase dice quanto pesa l'effetto delle sedi centrali sul Lazio", async ({ open }) => {
  const page = await open("/regioni");
  const note = page.locator("#regions-residual [data-notes] .chart-note", { hasText: "Lazio" });
  const text = plain(await note.innerText());
  // Nessuna cifra con unità (€, mld, milioni, %) nella nota sul Lazio, salvo l'anno della guida e il paragrafo.
  assert.doesNotMatch(text, /\d[\d.,]*\s?(?:%|€|mld|mln|miliardi|milioni)/);
  assert.doesNotMatch(plain(await page.locator("main").innerText()), /(?:vale|pesa|pari a|circa)[^.]{0,60}(?:sedi centrali|ministeri)[^.]{0,60}\d/i);
});

// ─── EUR: /europa ────────────────────────────────────────────────────────────────────────────

type EurMetric = keyof EuropeSnapshot["series"];

const AGGREGATE_CODES: readonly string[] = ["EU27_2020", "EA21"];
const COUNTRY_CODES: readonly string[] = Object.keys(europe.geographies).filter(code => !AGGREGATE_CODES.includes(code));
const ITALIAN_NAMES = new Intl.DisplayNames("it", { type: "region" });

// Il nome del paese in italiano: «EL» è la Grecia, ISO la scrive GR.
function countryName(code: string): string {
  return must(ITALIAN_NAMES.of(code === "EL" ? "GR" : code), `nome di ${code}`);
}

function europeValue(metric: EurMetric, unit: "PC_GDP" | "PC_TOT", geo: string, year: number): number | null {
  const value = europe.series[metric]?.[unit]?.[geo]?.[String(year)]?.value;
  return value === undefined || value === null || !Number.isFinite(value) ? null : value;
}

// L'ultimo anno in cui tutti i 27 Stati hanno il dato: quello che la pagina sceglie.
function latestFullYear(metric: EurMetric, unit: "PC_GDP" | "PC_TOT"): number {
  for (let year = 2030; year >= 2000; year -= 1) {
    if (COUNTRY_CODES.every(code => europeValue(metric, unit, code, year) !== null)) return year;
  }
  throw new E2EError(`Nessun anno comune per ${metric} ${unit}`);
}

interface EurRank {
  readonly value: number;
  readonly rank: number;
  readonly count: number;
  readonly topGeo: string;
  // I codici dei paesi dal valore più alto al più basso (ordine stabile per codice sui pari).
  readonly order: readonly string[];
}

// La posizione dell'Italia sulla cifra mostrata a un decimale (come dice la pagina).
function italyRank(metric: EurMetric, unit: "PC_GDP" | "PC_TOT", year: number): EurRank {
  const rows = COUNTRY_CODES.flatMap(code => {
    const value = europeValue(metric, unit, code, year);
    return value === null ? [] : [{ code, value, key: Math.round(value * 10) }];
  }).sort((a, b) => b.key - a.key || a.code.localeCompare(b.code));
  const italy = must(
    rows.find(row => row.code === "IT"),
    "l'Italia in classifica"
  );
  return {
    value: italy.value,
    rank: 1 + rows.filter(row => row.key > italy.key).length,
    count: rows.length,
    topGeo: must(rows[0], "il primo paese").code,
    order: rows.map(row => row.code)
  };
}

function percent(value: number): string {
  return `${italian(value, 1)}%`;
}

const EUR_DEBT_YEAR = latestFullYear("debt", "PC_GDP");
const EUR_DEBT = italyRank("debt", "PC_GDP", EUR_DEBT_YEAR);
const EUR_DEBT_EU = must(europeValue("debt", "PC_GDP", "EU27_2020", EUR_DEBT_YEAR), "debito UE-27");
const ORDINALS: Readonly<Record<number, string>> = { 2: "secondo" };

check(run, "EUR-01", "l'h1 è la domanda, con l'occhiello della fonte sopra, in italiano e in inglese", async ({ open }) => {
  for (const lang of ["it", "en"] as const) {
    const page = await open("/europa", { lang });
    const heading = await openerHeading(page);
    assert.equal(normalizeText(heading.h1), lang === "it" ? "E rispetto ai francesi? Ai tedeschi?" : "And compared with the French? The Germans?");
    assert.deepEqual(heading.children, ["p.eyebrow", "h1"], `${lang}: nel contenitore dell'h1 solo l'occhiello, subito prima`);
    assert.equal(
      normalizeText(heading.eyebrow),
      lang === "it" ? "Eurostat · 27 Stati UE" : "Eurostat · 27 EU countries",
      `${lang}: l'occhiello dice fonte · ambito`
    );
    assert.equal(heading.previousOfBox, null, `${lang}: niente prima del contenitore dell'h1`);
  }
});

check(run, "EUR-02", "la prima frase è la risposta in grassetto, con il PIL sciolto la prima volta, scritta dai dati già nell'HTML", async ({ open }) => {
  const page = await open("/europa");
  const lead = plain(await page.locator("[data-europe-lead]").innerText());
  const ordinal = must(ORDINALS[EUR_DEBT.rank], `la posizione ${EUR_DEBT.rank} non è nel test: aggiungila a ORDINALS`);
  const sentence = `Nel ${EUR_DEBT_YEAR} il debito pubblico italiano vale il ${percent(EUR_DEBT.value)} del prodotto interno lordo (PIL): il ${ordinal} valore più alto tra i ${EUR_DEBT.count} Stati UE (il più alto: ${countryName(EUR_DEBT.topGeo)}).`;
  assert.ok(lead.startsWith(sentence), `attesa «${sentence}», letta «${lead}»`);
  assert.ok(lead.includes(`UE-27 nel complesso: ${percent(EUR_DEBT_EU)}`), lead);
  assert.equal(plain(await page.locator("[data-europe-lead] b").innerText()), sentence, "la risposta è in grassetto");
  // La risposta è già nell'HTML (D33), scritta dallo snapshot: la stessa frase che la pagina
  // mostra dopo il caricamento, non un testo di riserva rimasto indietro.
  const staticHtml = await readFile(new URL("../../public/europa.html", import.meta.url), "utf8");
  const prerendered = must(/<b data-lead="europe">([^<]*)<\/b>/.exec(staticHtml)?.[1], "la risposta nell'HTML statico");
  assert.equal(plain(prerendered), sentence, "la frase dell'HTML statico è quella dei dati");
});

check(run, "EUR-03", "a 390×844 nessun comando fra titolo e risposta; nella scheda prima la risposta, poi le barre, poi i comandi", async ({ open }) => {
  const page = await open("/europa", FIRST_SCREEN);
  const screen = await firstScreen(page);
  assert.deepEqual(screen.controlsBeforeAnswer, []);
  assert.equal(screen.answerInFirstScreen, true);
  const tops = await page.evaluate(() => {
    const top = (selector: string): number => document.querySelector(selector)?.getBoundingClientRect().top ?? Number.NaN;
    return { answer: top(".europe-answer"), bars: top("[data-bars]"), controls: top(".europe-controls") };
  });
  assert.ok(tops.answer < tops.bars && tops.bars < tops.controls, `ordine risposta, barre, comandi: ${JSON.stringify(tops)}`);
});

check(run, "EUR-04", "in inglese a 390 px la risposta sta nella prima schermata", async ({ open }) => {
  const page = await open("/europa", { ...FIRST_SCREEN, lang: "en" });
  const screen = await firstScreen(page);
  assert.equal(screen.answerInFirstScreen, true, `la frase finisce a ${screen.answerBottom} px`);
  const box = await page.locator(".europe-answer").evaluate(element => element.getBoundingClientRect().bottom);
  assert.ok(box <= FIRST_SCREEN.height, `il riquadro della risposta finisce a ${Math.round(box)} px`);
});

// Le 13 voci del menu: valore dell'opzione e nome letto dalla pagina.
async function metricOptions(page: Page): Promise<readonly { readonly value: string; readonly label: string }[]> {
  return page
    .locator('select[data-control="metric"] option')
    .evaluateAll(options => options.map(option => ({ value: option instanceof HTMLOptionElement ? option.value : "", label: option.textContent.trim() })));
}

function isEurMetric(value: string): value is EurMetric {
  return Object.keys(europe.series).includes(value);
}

async function pickMetric(page: Page, value: string): Promise<void> {
  await page.locator('select[data-control="metric"]').selectOption(value);
  await settle(page);
}

check(run, "EUR-05", "cambiare «Che cosa confrontiamo» porta classifica, frase in cima e serie storica alla voce scelta", async ({ open }) => {
  const page = await open("/europa");
  const options = await metricOptions(page);
  assert.equal(options.length, 13);
  let previousLead = plain(await page.locator("[data-europe-lead]").innerText());
  for (const option of options) {
    if (option.value === "debt") continue;
    await pickMetric(page, option.value);
    assert.ok(isEurMetric(option.value), option.value);
    const year = Number(await page.locator('select[data-control="year"]').inputValue());
    const expected = italyRank(option.value, "PC_GDP", year);
    const lead = plain(await page.locator("[data-europe-lead]").innerText());
    assert.notEqual(lead, previousLead, `${option.label}: la frase cambia`);
    previousLead = lead;
    assert.ok(lead.includes(percent(expected.value)), `${option.label}: la frase dice ${percent(expected.value)}: ${lead}`);
    assert.equal(plain(await page.locator(".europe-result-main strong").innerText()), percent(expected.value), `${option.label}: la cifra grande`);
    assert.ok(plain(await page.locator(".europe-result-main").innerText()).includes(option.label), `${option.label}: la risposta nomina la voce`);
    assert.ok(plain(await page.locator("[data-ranking-subject]").innerText()).startsWith(option.label), `${option.label}: la classifica`);
    assert.ok(plain(await page.locator("[data-history-subject]").innerText()).startsWith(option.label), `${option.label}: la serie storica`);
  }
});

check(run, "EUR-06", "cambiare «Anno» porta la classifica a quell'anno", async ({ open }) => {
  const page = await open("/europa");
  await page.locator('select[data-control="year"]').selectOption("2020");
  await settle(page);
  const expected = italyRank("debt", "PC_GDP", 2020);
  assert.equal(plain(await page.locator(".europe-result-main strong").innerText()), percent(expected.value));
  assert.match(plain(await page.locator("[data-ranking-subject]").innerText()), /2020$/);
  assert.match(plain(await page.locator("[data-europe-lead]").innerText()), /^Nel 2020 /);
  // Una voce che non ha l'anno scelto: la pagina passa all'ultimo anno comune.
  await page.locator('select[data-control="year"]').selectOption("2025");
  await pickMetric(page, "pensions");
  const common = latestFullYear("pensions", "PC_GDP");
  assert.ok(common < 2025, "le pensioni non arrivano al 2025: serve per la prova");
  assert.equal(await page.locator('select[data-control="year"]').inputValue(), String(common));
  assert.equal(plain(await page.locator(".europe-result-main strong").innerText()), percent(italyRank("pensions", "PC_GDP", common).value));
});

toConfirm(run, "EUR-06", "il passaggio all'ultimo anno comune dice quale anno e perché", async ({ open, observe }) => {
  const page = await open("/europa");
  await pickMetric(page, "pensions");
  const announcement = plain(await page.locator("[data-announcement]").innerText());
  observe("avviso", announcement);
  assert.match(announcement, /Anno aggiornato da 2025 a \d{4}: è l’ultimo anno comune disponibile per questa selezione\./);
});

check(run, "EUR-07", "le pillole della misura cambiano classifica e frase; la scelta ha aria-pressed", async ({ open }) => {
  const page = await open("/europa");
  await pickMetric(page, "GF07");
  const year = Number(await page.locator('select[data-control="year"]').inputValue());
  const pressed = async (unit: string): Promise<string | null> => page.locator(`[data-europe-unit="${unit}"]`).getAttribute("aria-pressed");
  assert.equal(await pressed("gdp"), "true");
  const lead = plain(await page.locator("[data-europe-lead]").innerText());
  await page.locator('[data-europe-unit="spending"]').click();
  await settle(page);
  assert.equal(await pressed("spending"), "true");
  assert.equal(await pressed("gdp"), "false");
  const expected = italyRank("GF07", "PC_TOT", year);
  assert.equal(plain(await page.locator(".europe-result-main strong").innerText()), percent(expected.value));
  assert.match(plain(await page.locator(".europe-result-main").innerText()), /% della spesa pubblica totale/);
  assert.notEqual(plain(await page.locator("[data-europe-lead]").innerText()), lead);
  await page.locator('[data-europe-unit="perCapita"]').click();
  await settle(page);
  assert.equal(await pressed("perCapita"), "true");
  assert.match(plain(await page.locator(".europe-result-main").innerText()), /Euro per abitante/);
  assert.match(plain(await page.locator("[data-europe-lead]").innerText()), /per abitante/);
  assert.match(plain(await page.locator("[data-ranking-subject]").innerText()), /calcolo del portale/);
});

const NO_SHARE_METRICS = ["debt", "TOTAL", "pensions"] as const;

check(run, "EUR-08", "per debito, spesa totale e pensioni la pillola della quota sulla spesa non si mostra e la nota dice perché", async ({ open }) => {
  for (const lang of ["it", "en"] as const) {
    const page = await open("/europa", { lang });
    for (const metric of NO_SHARE_METRICS) {
      await pickMetric(page, metric);
      assert.equal(await page.locator('[data-europe-unit="spending"]').isVisible(), false, `${lang} ${metric}: la pillola non si vede`);
      assert.ok(plain(await page.locator("[data-share-help]").innerText()).length > 25, `${lang} ${metric}: la nota dice perché`);
    }
    await pickMetric(page, "GF07");
    assert.equal(await page.locator('[data-europe-unit="spending"]').isVisible(), true, `${lang}: per la sanità la pillola c'è`);
    assert.equal(plain(await page.locator("[data-share-help]").innerText()), "", `${lang}: e la nota no`);
  }
});

toConfirm(
  run,
  "EUR-08",
  "se la quota sulla spesa era scelta, passando al debito la misura torna alla quota sul PIL e la pagina lo dice",
  async ({ open, observe }) => {
    const page = await open("/europa");
    await pickMetric(page, "GF07");
    await page.locator('[data-europe-unit="spending"]').click();
    await pickMetric(page, "debt");
    assert.equal(await page.locator('[data-europe-unit="gdp"]').getAttribute("aria-pressed"), "true");
    const announcement = plain(await page.locator("[data-announcement]").innerText());
    observe("avviso", announcement);
    assert.match(announcement, /Misura aggiornata a % del PIL: la quota sulla spesa totale non si applica a questo indicatore\./);
  }
);

// Il colore di un valore CSS (anche var(--x)) nella forma che il browser calcola, per confrontarlo con un fill SVG.
async function resolvedColor(page: Page, css: string): Promise<string> {
  return page.evaluate(value => {
    const probe = document.createElement("span");
    probe.style.color = value;
    document.body.append(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  }, css);
}

interface BarsMeasure {
  readonly svgWidth: number;
  readonly labels: readonly { readonly text: string; readonly weight: string; readonly size: string; readonly left: number; readonly top: number }[];
  readonly shapes: readonly {
    readonly fill: string;
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    readonly dashed: boolean;
  }[];
}

async function measureBars(page: Page): Promise<BarsMeasure> {
  return page.locator("[data-bars] svg").evaluate(svg => {
    const labels = [...svg.querySelectorAll("text")]
      .filter(text => text.textContent.trim() !== "")
      .map(text => {
        const style = getComputedStyle(text);
        const rect = text.getBoundingClientRect();
        return { text: text.textContent.trim(), weight: style.fontWeight, size: style.fontSize, left: rect.left, top: rect.top + rect.height / 2 };
      });
    const base = svg.getBoundingClientRect();
    const shapes = [...svg.querySelectorAll("path")].map(path => {
      const box = path.getBoundingClientRect();
      const probe = document.createElement("span");
      probe.style.color = path.getAttribute("fill") ?? "none";
      document.body.append(probe);
      const fill = getComputedStyle(probe).color;
      probe.remove();
      return {
        fill,
        x: box.left - base.left,
        y: box.top + box.height / 2,
        width: box.width,
        height: box.height,
        dashed: path.hasAttribute("stroke-dasharray")
      };
    });
    return { svgWidth: base.width, labels, shapes };
  });
}

const POSITION = /^\d+=?$/;

// Le etichette dei paesi nelle barre: tutto tranne le cifre, le posizioni e il riferimento UE-27.
function rowLabels(measure: BarsMeasure): BarsMeasure["labels"] {
  return measure.labels.filter(label => !/[%€]/.test(label.text) && label.text !== "UE-27" && !POSITION.test(label.text));
}

// Le posizioni scritte accanto ai nomi («1», «2=»).
function positionLabels(measure: BarsMeasure): BarsMeasure["labels"] {
  return measure.labels.filter(label => POSITION.test(label.text));
}

// Un peso e una misura sola per tutte le etichette di un tipo: l'Italia non pesa più degli altri.
function styles(labels: BarsMeasure["labels"]): string[] {
  return [...new Set(labels.map(label => `${label.weight}/${label.size}`))];
}

check(
  run,
  "EUR-09",
  "nomi e posizioni hanno tutti lo stesso peso; l'Italia si riconosce dal pallino e dalla fascia larga quanto il grafico",
  async ({ open }) => {
    const page = await open("/europa");
    const measure = await measureBars(page);
    const labels = rowLabels(measure);
    assert.equal(labels.length, 5, "cinque nomi");
    assert.equal(positionLabels(measure).length, 5, "cinque posizioni");
    assert.deepEqual(styles(labels).length, 1, `tutti i nomi con lo stesso peso e la stessa misura: ${styles(labels).join(", ")}`);
    assert.deepEqual(
      styles(positionLabels(measure)).length,
      1,
      `tutte le posizioni con lo stesso peso e la stessa misura: ${styles(positionLabels(measure)).join(", ")}`
    );
    const italyLabel = must(
      labels.find(label => label.text === "Italia"),
      "il nome dell'Italia"
    );
    const primary = await resolvedColor(page, "var(--primary)");
    const band = await resolvedColor(page, "var(--row-italy)");
    const dot = measure.shapes.find(shape => shape.fill === primary && shape.width < 12 && Math.abs(shape.y - italyLabel.top) < 4);
    assert.ok(dot !== undefined, "il pallino azzurro accanto al nome dell'Italia");
    const stripe = measure.shapes.find(shape => shape.fill === band && Math.abs(shape.y - italyLabel.top) < 4);
    assert.ok(stripe !== undefined, "la fascia della riga dell'Italia");
    assert.ok(stripe.width >= measure.svgWidth - 12, `la fascia è larga quanto il grafico: ${Math.round(stripe.width)} su ${Math.round(measure.svgWidth)} px`);
    assert.ok(stripe.x <= 8, "la fascia parte dal bordo sinistro, nomi compresi");
  }
);

check(run, "EUR-18", "il nome dell'Italia ha lo stesso peso degli altri paesi, anche quando non è fra i primi cinque", async ({ open }) => {
  const page = await open("/europa");
  for (const metric of ["debt", "GF07"]) {
    await pickMetric(page, metric);
    const measure = await measureBars(page);
    const labels = rowLabels(measure);
    assert.ok(
      labels.some(label => label.text === "Italia"),
      `${metric}: l'Italia è in classifica`
    );
    assert.equal(styles(labels).length, 1, `${metric}: un peso solo per tutti i nomi: ${styles(labels).join(", ")}`);
    assert.equal(styles(positionLabels(measure)).length, 1, `${metric}: un peso solo per tutte le posizioni: ${styles(positionLabels(measure)).join(", ")}`);
  }
});

check(run, "EUR-10", "la linea tratteggiata porta il valore UE-27 e lo scarto dall'Italia; il riquadro della risposta non li ripete", async ({ open }) => {
  const page = await open("/europa");
  const measure = await measureBars(page);
  assert.equal(measure.shapes.filter(shape => shape.dashed).length, 1, "una linea tratteggiata");
  assert.ok(
    measure.labels.some(label => label.text === "UE-27"),
    "la linea è etichettata UE-27"
  );
  const benchmark = plain(await page.locator("[data-benchmark]").innerText());
  assert.ok(benchmark.includes(percent(EUR_DEBT_EU)), benchmark);
  const gap = EUR_DEBT.value - EUR_DEBT_EU;
  assert.ok(benchmark.includes(`${signed(gap, 1)} punti percentuali`), `lo scarto ${signed(gap, 1)}: ${benchmark}`);
  assert.ok(benchmark.includes("calcolo del portale"), "lo scarto è detto calcolo del portale");
  const answer = plain(await page.locator(".europe-answer").innerText());
  assert.ok(!answer.includes(italian(EUR_DEBT_EU, 1)) && !answer.includes("UE-27"), `la risposta non ripete il riferimento: ${answer}`);
});

// I nomi dei paesi scritti nelle barre, dall'alto in basso.
function barNames(measure: BarsMeasure): string[] {
  return [...rowLabels(measure)].sort((a, b) => a.top - b.top).map(label => label.text);
}

// I paesi della domanda della pagina: stanno sempre nella classifica chiusa (D22).
const EUR_ANCHORS: readonly string[] = ["IT", "FR", "DE"];

// La classifica chiusa: Italia, Francia e Germania, e fino a cinque righe i primi della
// classifica, tutti nell'ordine vero.
function closedRanking(order: readonly string[]): string[] {
  const picked = new Set(EUR_ANCHORS.filter(code => order.includes(code)));
  for (const code of order) {
    if (picked.size >= 5) break;
    picked.add(code);
  }
  return order.filter(code => picked.has(code)).map(countryName);
}

check(
  run,
  "EUR-11",
  "a classifica chiusa cinque righe (Italia, Francia, Germania e i primi della classifica, nell'ordine vero); «Apri la classifica completa» ne mostra 27",
  async ({ open }) => {
    const page = await open("/europa");
    const closedDebt = barNames(await measureBars(page));
    assert.deepEqual(closedDebt, closedRanking(EUR_DEBT.order), "debito: i paesi della domanda e i primi della classifica");
    const gfYear = latestFullYear("GF07", "PC_GDP");
    const health = italyRank("GF07", "PC_GDP", gfYear);
    await pickMetric(page, "GF07");
    const closedHealth = barNames(await measureBars(page));
    assert.deepEqual(closedHealth, closedRanking(health.order), "sanità: i paesi della domanda e i primi della classifica");
    assert.equal(closedHealth.length, 5, "cinque righe");
    for (const name of ["Italia", "Francia", "Germania"]) assert.ok(closedHealth.includes(name), `${name} sta nella classifica chiusa`);
    await page.locator("[data-expand]").click();
    await settle(page);
    assert.equal(barNames(await measureBars(page)).length, health.count, "la classifica completa");
    assert.equal(health.count, 27);
  }
);

toConfirm(run, "EUR-11", "il pulsante dice come richiudere la classifica e ha aria-expanded", async ({ open, observe }) => {
  const page = await open("/europa");
  const button = page.locator("[data-expand]");
  await button.click();
  await settle(page);
  observe("testo", plain(await button.innerText()));
  assert.equal(await button.getAttribute("aria-expanded"), "true");
  assert.equal(plain(await button.innerText()), "Mostra solo 5 paesi");
});

check(run, "EUR-12", "«Tutti i valori in tabella» è la tabella della classifica, con i valori dello snapshot", async ({ open }) => {
  const page = await open("/europa");
  await page.locator(".europe-ranking details.europe-history-details summary").click();
  const rows = await page
    .locator(".europe-ranking-table tbody tr")
    .evaluateAll(trs => trs.map(tr => [...tr.querySelectorAll("th, td")].map(cell => cell.textContent.trim())));
  assert.equal(rows.length, EUR_DEBT.count);
  const written = rows.map(row => must(row.at(-1), "valore")).map(plain);
  const expected = EUR_DEBT.order.map(code => percent(must(europeValue("debt", "PC_GDP", code, EUR_DEBT_YEAR), code)));
  assert.deepEqual(written, expected, "i valori, dal più alto al più basso");
  const italyRow = must(
    rows.find(row => row.some(cell => cell === "Italia")),
    "la riga dell'Italia"
  );
  assert.equal(plain(must(italyRow.at(-1), "valore")), percent(EUR_DEBT.value));
  assert.match(plain(await page.locator(".europe-ranking-table caption").innerText()), /UE-27 nel complesso/);
});

check(
  run,
  "EUR-13",
  "nella serie storica le pastiglie accendono e spengono le linee, i paesi si scelgono fino a un massimo e la tabella dà i valori",
  async ({ open }) => {
    const page = await open("/europa", { width: 1280, height: HEIGHTS[1280] });
    assert.equal(
      await page.locator("details[data-history-disclosure]").evaluate(element => (element instanceof HTMLDetailsElement ? element.open : null)),
      true,
      "la serie parte aperta"
    );
    const lines = async (): Promise<number> =>
      page
        .locator("[data-history] svg path")
        .evaluateAll(
          paths =>
            paths.filter(
              path => path.getAttribute("fill") === "none" && path.getAttribute("stroke") !== "none" && (path.getAttribute("stroke-width") ?? "") !== ""
            ).length
        );
    const chips = page.locator("[data-toggle-geo]");
    assert.equal(await chips.count(), 5, "l'Italia più quattro paesi");
    const before = await lines();
    await page.locator('[data-toggle-geo="FR"]').click();
    await settle(page);
    assert.equal(await page.locator('[data-toggle-geo="FR"]').getAttribute("aria-pressed"), "false");
    assert.ok((await lines()) < before, "la linea della Francia sparisce");
    await page.locator('[data-toggle-geo="FR"]').click();
    await settle(page);
    assert.equal(await page.locator('[data-toggle-geo="FR"]').getAttribute("aria-pressed"), "true");
    assert.equal(await lines(), before, "e torna");
    // Il massimo: quattro oltre l'Italia, poi le altre caselle si spengono.
    await page.locator(".europe-country-picker summary").click();
    const boxes = page.locator("[data-history-geo]");
    const state = await boxes.evaluateAll(inputs =>
      inputs.map(input =>
        input instanceof HTMLInputElement
          ? { geo: input.dataset["historyGeo"] ?? "", checked: input.checked, disabled: input.disabled }
          : { geo: "", checked: false, disabled: false }
      )
    );
    const checked = state.filter(item => item.checked && item.geo !== "EU27_2020" && item.geo !== "EA21" && item.geo !== "IT");
    assert.equal(checked.length, 4, "quattro paesi oltre l'Italia");
    const others = state.filter(item => !item.checked && !AGGREGATE_CODES.includes(item.geo));
    assert.ok(
      others.every(item => item.disabled),
      "al massimo le altre caselle dei paesi sono spente"
    );
    assert.match(plain(await page.locator(".europe-country-picker .europe-chart-hint").innerText()), /fino a 4 paesi oltre all’Italia/);
    await page.locator('[data-history-geo="FR"]').uncheck();
    await settle(page);
    assert.equal(await page.locator('[data-history-geo="DE"]').isDisabled(), false, "togliendone uno le altre si riaccendono");
    await page.locator('[data-history-geo="DE"]').check();
    await settle(page);
    assert.ok((await page.locator('[data-toggle-geo="DE"]').count()) === 1, "la Germania compare fra le pastiglie");
    // I valori storici.
    await page.locator("details.europe-history-details", { hasText: "Apri tutti i valori storici" }).locator("summary").click();
    const row2025 = await page
      .locator("[data-history-table] tbody tr")
      .first()
      .evaluate(tr => [...tr.querySelectorAll("th, td")].map(cell => cell.textContent.trim()));
    assert.equal(row2025[0], "2025", "gli anni scendono dal più recente");
    assert.ok(
      row2025.map(plain).includes(percent(EUR_DEBT.value)) ||
        row2025.map(plain).some(cell => cell === percent(must(europeValue("debt", "PC_GDP", "IT", 2025), "IT 2025"))),
      `valore dell'Italia nel 2025: ${row2025.join(" | ")}`
    );
  }
);

toConfirm(run, "EUR-13", "oltre il limite di paesi le altre caselle si spengono e una nota dice perché", async ({ open, observe }) => {
  const page = await open("/europa");
  await page.locator(".europe-country-picker summary").click();
  const note = plain(await page.locator(".europe-country-picker .europe-chart-hint").innerText());
  observe("nota", note);
  observe("limite", 4);
  assert.match(note, /Puoi confrontare fino a 4 paesi oltre all’Italia: per aggiungerne un altro togline uno\./);
});

check(run, "EUR-14", "«Metodo e limiti» della classifica dice che la fonte è solo Eurostat, con i collegamenti alle tabelle", async ({ open }) => {
  const page = await open("/europa");
  // Il metodo sta nel piede della scheda (D36), come in tutte le schede del sito.
  const method = page.locator(".europe-ranking details.card-method");
  await method.locator("summary").click();
  const text = plain(await method.innerText());
  assert.match(text, /Stesso anno e stessa definizione per tutti/);
  assert.match(text, /Fonte esclusiva: Eurostat/);
  const tables = await method.locator("a[href^='http']").evaluateAll(anchors => anchors.map(anchor => anchor.getAttribute("href") ?? ""));
  assert.ok(
    tables.some(href => href.includes("/eurostat/databrowser/view/")),
    `il metodo porta alle tabelle Eurostat: ${tables.join(" | ")}`
  );
  const hrefs = await page.locator("main a[href^='http']").evaluateAll(anchors => anchors.map(anchor => anchor.getAttribute("href") ?? ""));
  assert.ok(hrefs.length > 0);
  assert.deepEqual(
    hrefs.filter(href => new URL(href).hostname !== "ec.europa.eu"),
    [],
    "ogni collegamento esterno è di Eurostat"
  );
});

check(run, "EUR-15", "dopo un cambio di tema la pagina si ridisegna e tiene le scelte del lettore", async ({ open }) => {
  const page = await open("/europa", { width: 1280, height: HEIGHTS[1280] });
  await pickMetric(page, "GF07");
  await page.locator('[data-europe-unit="perCapita"]').click();
  await settle(page);
  const year = await page.locator('select[data-control="year"]').inputValue();
  const lead = plain(await page.locator("[data-europe-lead]").innerText());
  await toggleTheme(page);
  await page.locator('#europe-comparison [data-control="metric"]').waitFor();
  await settle(page);
  // Le scelte stanno nell'indirizzo (D30) e il montaggio nuovo le rilegge da lì (SITO-13).
  assert.equal(await page.locator('select[data-control="metric"]').inputValue(), "GF07", "la voce scelta resta");
  assert.equal(await page.locator('[data-europe-unit="perCapita"]').getAttribute("aria-pressed"), "true", "la misura scelta resta");
  assert.equal(await page.locator('select[data-control="year"]').inputValue(), year, "l'anno resta");
  assert.equal(plain(await page.locator("[data-europe-lead]").innerText()), lead, "la frase in cima resta quella della scelta");
  assert.match(plain(await page.locator(".europe-result-main").innerText()), /Euro per abitante/);
  assert.deepEqual(await consoleErrors(page), []);
});

check(run, "EUR-16", "le cifre hanno il formato del sito, col meno vero", async ({ open }) => {
  const page = await open("/europa");
  const lower = ["GF01", "GF02", "GF03", "GF04", "GF05", "GF06", "GF07", "GF08", "GF09", "GF10", "TOTAL", "pensions", "debt"].flatMap(metric => {
    if (!isEurMetric(metric)) return [];
    const year = latestFullYear(metric, "PC_GDP");
    const eu = europeValue(metric, "PC_GDP", "EU27_2020", year);
    const gap = eu === null ? null : italyRank(metric, "PC_GDP", year).value - eu;
    return gap !== null && gap < 0 ? [metric] : [];
  });
  assert.ok(lower.length > 0, "una voce in cui l'Italia sta sotto la media UE: serve per provare il meno");
  await pickMetric(page, must(lower[0], "voce"));
  const benchmark = plain(await page.locator("[data-benchmark]").innerText());
  assert.match(benchmark, /Differenza Italia-UE27: −\d+,\d punti percentuali/);
  await page.locator('[data-europe-unit="perCapita"]').click();
  await settle(page);
  const texts = [
    ...(await textsOf(page.locator("#europe-comparison p, #europe-comparison strong, #europe-comparison caption"))),
    ...(await textsOf(page.locator("[data-bars] svg text")))
  ].map(plain);
  assert.ok(
    texts.some(text => /\d\.\d{3}\s€/.test(text)),
    "le migliaia hanno il punto"
  );
  const wrong = texts.filter(text => /(?<![\w.])-\d/.test(text) || /\d{4,}\s?€/.test(text));
  assert.deepEqual(wrong, [], "nessun trattino al posto del meno, nessun importo senza punto");
});

check(run, "EUR-17", "fra l'h1 e la risposta non ci sono schede di argomento né comandi", async ({ open }) => {
  const page = await open("/europa");
  const between = await page.evaluate(() => {
    const h1 = document.querySelector("main h1");
    const lead = document.querySelector("[data-europe-lead]");
    const answer = document.querySelector(".europe-answer");
    if (h1 === null || lead === null || answer === null) return { error: "mancano h1, frase o risposta" };
    const controls = [...document.querySelectorAll("main :is(button, select, input, summary, [role='tab'])")];
    const before = controls.filter(control => Boolean(control.compareDocumentPosition(answer) & Node.DOCUMENT_POSITION_FOLLOWING));
    return { error: "", before: before.map(control => control.tagName), cards: document.querySelectorAll(".topic-card, .theme-pill, [role='tablist']").length };
  });
  assert.equal(between.error, "");
  assert.deepEqual(between.before, []);
  assert.equal(between.cards, 0);
});

check(run, "EUR-19", "la pillola della quota sulla spesa non si vede per debito, spesa totale e pensioni", async ({ open }) => {
  const page = await open("/europa");
  for (const metric of NO_SHARE_METRICS) {
    await pickMetric(page, metric);
    assert.equal(await page.locator('[data-europe-unit="spending"]').isVisible(), false, metric);
    assert.equal(await page.locator(".europe-unit-switch button:visible").count(), 2, `${metric}: restano due pillole`);
  }
});

check(run, "EUR-20", "il valore UE-27 non compare tre volte nella prima schermata", async ({ open }) => {
  for (const lang of ["it", "en"] as const) {
    const page = await open("/europa", { ...FIRST_SCREEN, lang });
    await scrollToTop(page);
    const count = await page.evaluate(
      target => {
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        let found = 0;
        for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
          const parent = node.parentElement;
          if (!parent?.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
          const range = document.createRange();
          range.selectNodeContents(node);
          const rect = range.getBoundingClientRect();
          if (rect.height === 0 || rect.top >= window.innerHeight) continue;
          const text = (node.textContent ?? "").replaceAll(" ", " ");
          found += text.split(target).length - 1;
        }
        return found;
      },
      lang === "it" ? percent(EUR_DEBT_EU) : `${EUR_DEBT_EU.toFixed(1)}%`
    );
    assert.ok(count >= 1 && count <= 2, `${lang}: il valore UE-27 compare ${count} volte nella prima schermata`);
  }
});

check(run, "EUR-21", "«primo» non vale «migliore»: la classifica dice sempre dal valore più alto al più basso", async ({ open }) => {
  const page = await open("/europa");
  for (const metric of ["debt", "pensions", "GF07", "TOTAL"]) {
    await pickMetric(page, metric);
    assert.match(plain(await page.locator(".europe-result-context").innerText()), /dal valore più alto al più basso/, metric);
    const lead = plain(await page.locator("[data-europe-lead]").innerText());
    assert.doesNotMatch(lead, /\b(?:migliore|peggiore|il primo paese|è il primo)\b/i, `${metric}: ${lead}`);
  }
  await pickMetric(page, "debt");
  // A classifica chiusa la nota dice quali paesi restano e quanti ne salta; aperta, dice l'ordine.
  assert.match(
    plain(await page.locator("[data-ranking-note]").innerText()),
    /restano sempre l’Italia, la Francia e la Germania, nella loro posizione reale: \d+ paes[ei] non (?:è mostrato|sono mostrati)\./
  );
  await page.locator("[data-expand]").click();
  await settle(page);
  assert.match(plain(await page.locator("[data-ranking-note]").innerText()), /Dal valore più alto al più basso, non dal migliore al peggiore\./);
});

// ─── RIC: /ricchezza ─────────────────────────────────────────────────────────────────────────

const WEALTH_LATEST = must(wealth.series.at(-1), "ultimo anno della ricchezza");
const WEALTH_YEAR = WEALTH_LATEST.year;
const WEALTH_MEDIAN = must(WEALTH_LATEST.medianWealth, "mediana");
const WEALTH_THRESHOLDS = must(wealth.thresholds.at(-1), "soglie dei decili");

function wealthGroup(key: string): WealthSnapshot["groups"][number] {
  return must(
    wealth.groups.find(group => group.key === key),
    `fascia ${key}`
  );
}

function wealthShare(key: string, year: number): number | null {
  return wealthGroup(key).years.find(row => row.year === year)?.shareOfNetWealth ?? null;
}

function euros(value: number): string {
  return `${italian(value, 0)} €`;
}

const WEALTH_TOP = must(wealthShare("d10", WEALTH_YEAR), "quota del 10% più ricco");
const WEALTH_BOTTOM = must(wealthShare("b50", WEALTH_YEAR), "quota della metà meno ricca");

check(run, "RIC-01", "l'h1 è la domanda, in italiano e in inglese", async ({ open }) => {
  for (const lang of ["it", "en"] as const) {
    const page = await open("/ricchezza", { lang });
    assert.equal(
      await visibleText(page.locator("main h1")),
      lang === "it" ? "Quanto sono ricche le famiglie italiane?" : "How wealthy are Italian households?"
    );
  }
});

// Il periodo della frase in cima: l'ultimo anno della serie può fermarsi a un trimestre prima del
// quarto, e allora la frase dice quale («Nel primo trimestre 2026»), altrimenti «A fine <anno>».
const QUARTER_WORDS: Readonly<Record<number, string>> = { 1: "primo", 2: "secondo", 3: "terzo" };
const WEALTH_QUARTER = wealth.coverage.latestQuarter === null ? undefined : QUARTER_WORDS[wealth.coverage.latestQuarter];
const WEALTH_PERIOD =
  WEALTH_YEAR === wealth.coverage.latestYear && WEALTH_QUARTER !== undefined ? `Nel ${WEALTH_QUARTER} trimestre ${WEALTH_YEAR}` : `A fine ${WEALTH_YEAR}`;
const WEALTH_LEAD_ANSWER = `${WEALTH_PERIOD} la famiglia italiana di mezzo possiede ${euros(WEALTH_MEDIAN)} fra casa, conti e titoli, tolti i debiti.`;
const WEALTH_LEAD_GLOSS = "È il patrimonio mediano (metà delle famiglie ha di meno, metà di più).";

check(
  run,
  "RIC-02",
  "la prima frase dà la mediana, spiegata fra parentesi, senza promesse; le quote delle fasce sono la risposta della prima scheda",
  async ({ open }) => {
    const page = await open("/ricchezza");
    const lead = plain(await page.locator("[data-wealth-lead]").innerText());
    assert.ok(lead.startsWith(WEALTH_LEAD_ANSWER), lead);
    assert.equal(plain(await page.locator("[data-wealth-lead] b").innerText()), WEALTH_LEAD_ANSWER, "la risposta è in grassetto");
    assert.ok(lead.includes(WEALTH_LEAD_GLOSS), "la mediana è spiegata fra parentesi");
    assert.doesNotMatch(lead, /Qui puoi|Qui vedi|Qui potrai|scopri|esplora/i);
    // Le quote del 10% più ricco e della metà meno ricca non si ripetono nella frase (D27): la prima
    // la dice la risposta della prima scheda, subito sotto, la seconda la sua barra.
    assert.ok(!lead.includes(`${italian(WEALTH_TOP, 1)}%`), `la quota del 10% più ricco non è nella frase: ${lead}`);
    const firstAnswer = plain(await page.locator("#wealth-playground [data-playground-answer]").innerText());
    assert.match(firstAnswer, new RegExp(`10% più ricco.*${italian(WEALTH_TOP, 1)}%`), firstAnswer);
    const labels = (await textsOf(page.locator("#wealth-playground .stage-echart svg text"))).map(plain);
    assert.ok(labels.includes("Metà meno ricca"), `la barra della metà meno ricca: ${labels.join(" | ")}`);
    assert.ok(
      plain((await page.locator("#wealth-playground .stage-echart").getAttribute("aria-label")) ?? "").includes(
        `Metà meno ricca ${italian(WEALTH_BOTTOM, 1)}%`
      ),
      "la quota della metà meno ricca sta sulla sua barra"
    );
  }
);

toConfirm(run, "RIC-02", "le parole esatte della frase in cima", async ({ open, observe }) => {
  const page = await open("/ricchezza");
  const lead = plain(await page.locator("[data-wealth-lead]").innerText());
  observe("frase", lead);
  assert.equal(lead, `${WEALTH_LEAD_ANSWER} ${WEALTH_LEAD_GLOSS}`);
});

check(
  run,
  "RIC-03",
  "a 390×844 h1, frase e cifra della prima scheda vengono prima di qualunque comando; la fila degli anni sta sopra le barre",
  async ({ open }) => {
    const page = await open("/ricchezza", FIRST_SCREEN);
    const screen = await firstScreen(page);
    assert.equal(screen.answerInFirstScreen, true);
    assert.deepEqual(screen.controlsBeforeAnswer, []);
    const boxes = await page.evaluate(() => {
      const card = document.querySelector("#wealth-playground");
      const rect = (selector: string): DOMRect | undefined => card?.querySelector(selector)?.getBoundingClientRect();
      const firstControl = [...document.querySelectorAll("main :is(button, select, input, summary)")].find(control => control.checkVisibility());
      return {
        answerBottom: rect("[data-playground-answer]")?.bottom ?? Number.NaN,
        yearsTop: rect(".timeline-controls")?.top ?? Number.NaN,
        barsTop: rect(".stage-echart")?.top ?? Number.NaN,
        firstControlTop: firstControl?.getBoundingClientRect().top ?? Number.NaN
      };
    });
    assert.ok(boxes.answerBottom <= FIRST_SCREEN.height, `la cifra della prima scheda finisce a ${Math.round(boxes.answerBottom)} px`);
    assert.ok(
      boxes.answerBottom <= boxes.firstControlTop,
      `la cifra (fino a ${Math.round(boxes.answerBottom)}) viene prima del primo comando (${Math.round(boxes.firstControlTop)})`
    );
    assert.ok(boxes.yearsTop < boxes.barsTop, "la fila degli anni sta sopra le barre");
    assert.equal(plain(await page.locator("#wealth-playground [data-playground-answer] b").innerText()), `${italian(WEALTH_TOP, 1)}%`);
  }
);

check(run, "RIC-04", "tre domande in vista nell'ordine giusto, poi un dettaglio chiuso, in fondo «Continua» e le altre domande", async ({ open }) => {
  const page = await open("/ricchezza");
  const order = await page.evaluate(() => {
    const top = (selector: string): number => (document.querySelector(selector)?.getBoundingClientRect().top ?? Number.NaN) + window.scrollY;
    const more = document.querySelector("#wealth-more");
    return {
      first: top("#wealth-playground"),
      locator: top("#wealth-locator"),
      composition: top("#wealth-composizione"),
      more: top("#wealth-more"),
      next: top(".next-chapter"),
      related: top(".related-questions"),
      moreOpen: more instanceof HTMLDetailsElement ? more.open : null,
      summary: more?.querySelector("summary")?.textContent ?? "",
      locatorTitle: document.querySelector("#wealth-locator-title")?.textContent ?? "",
      compositionTitle: document.querySelector("#wealth-composizione-title")?.textContent ?? ""
    };
  });
  assert.ok(
    order.first < order.locator && order.locator < order.composition && order.composition < order.more && order.more < order.next && order.next < order.related,
    JSON.stringify(order)
  );
  assert.equal(order.moreOpen, false);
  assert.equal(order.locatorTitle, "Dove si colloca la tua famiglia nella classifica?");
  assert.equal(order.compositionTitle, "Com’è fatta questa ricchezza?");
  assert.equal(order.summary.trim(), "Altre 5 domande sulla ricchezza");
});

check(
  run,
  "RIC-05",
  "toccare una barra o il suo pulsante porta la cifra grande a quella fascia; cambiare anno porta barre e cifra all'anno",
  async ({ open }) => {
    const page = await open("/ricchezza", { width: 1280, height: HEIGHTS[1280] });
    const card = page.locator("#wealth-playground");
    const answer = (): Promise<string> => card.locator("[data-playground-answer]").evaluate(element => element.textContent.replace(/\s+/g, " ").trim());
    assert.match(await answer(), new RegExp(`10% più ricco.*${italian(WEALTH_TOP, 1)}%`));
    const share9 = must(wealthShare("d9", WEALTH_YEAR), "quota d9");
    await card.locator('[data-stage-value="d9"]').click();
    await settle(page);
    assert.equal(await card.locator('[data-stage-value="d9"]').getAttribute("aria-pressed"), "true");
    assert.ok((await answer()).includes(`${italian(share9, 1)}%`), await answer());
    // Sulla barra: il clic sulla riga del grafico.
    const target = must(wealthShare("d8", WEALTH_YEAR), "quota d8");
    const row = card.locator(".stage-echart svg text", { hasText: "Fascia 70–80%" }).first();
    const box = must(await row.boundingBox(), "l'etichetta della fascia 70–80%");
    const chart = must(await card.locator(".stage-echart").boundingBox(), "il grafico");
    await page.mouse.click(chart.x + chart.width * 0.6, box.y + box.height / 2);
    await settle(page);
    assert.ok((await answer()).includes(`${italian(target, 1)}%`), `dopo il clic sulla barra: ${await answer()}`);
    // L'anno.
    const year = WEALTH_YEAR - 1;
    await card.locator(`.recent-years [data-year="${year}"]`).click();
    await settle(page);
    assert.ok((await answer()).includes(String(year)), await answer());
    const shareThen = must(wealthShare("d8", year), "quota d8 un anno prima");
    assert.ok((await answer()).includes(`${italian(shareThen, 1)}%`), `anno ${year}: ${await answer()}`);
  }
);

// La risposta della prima scheda porta la quota del 10% più ricco: la frase in cima dice la mediana
// e le quote non le ripete (D27), quindi il confronto è fra la barra e la risposta della scheda.
// DIFETTO NOTO [#39; causa in #44]: quando la libreria dei grafici arriva dopo la scheda, mountCategoryBars
// (src/site/app/charts.ts) ridisegna senza la base pubblicata e rifà le quote sul loro totale (100,1):
// la barra dice 60,3% e la risposta 60,4% (D29). La libreria in ritardo rende il difetto ripetibile.
knownDefect(
  run,
  "RIC-06",
  "la barra del 10% più ricco e la risposta della prima scheda dicono la stessa quota, quella pubblicata, anche con i grafici in ritardo",
  async ({ open }) => {
    const page = await open("/ricchezza", { prepare: target => delayRequests(target, isEchartsScript, 800) });
    // Le barre arrivano con la libreria in ritardo: si leggono dopo che sono disegnate.
    await page.locator("#wealth-playground .stage-echart svg text").first().waitFor();
    const topText = `${italian(WEALTH_TOP, 1)}%`;
    assert.equal(plain(await page.locator("#wealth-playground [data-playground-answer] b").innerText()), topText);
    const aria = plain((await page.locator("#wealth-playground .stage-echart").getAttribute("aria-label")) ?? "");
    assert.ok(aria.includes(`10% più ricco ${topText}`), aria);
    const labels = (await textsOf(page.locator("#wealth-playground .stage-echart svg text"))).map(plain);
    assert.ok(labels.includes(topText), `l'etichetta della barra dice ${topText}: ${labels.join(" | ")}`);
  }
);

// Un anno in cui una fascia manca: se lo snapshot non ne ha, se ne toglie uno dalla risposta che la pagina riceve.
check(run, "RIC-07", "se una fascia manca in un anno le altre non diventano un nuovo cento per cento e la scheda lo dice", async ({ open }) => {
  const page = await open("/ricchezza", {
    prepare: target =>
      routeSnapshot(target, "wealth", snapshot => ({
        ...snapshot,
        groups: snapshot.groups.map(group =>
          group.key === "d9" ? { ...group, years: group.years.map(row => (row.year === WEALTH_YEAR ? { ...row, shareOfNetWealth: null } : row)) } : group
        )
      }))
  });
  const card = page.locator("#wealth-playground");
  const text = plain(await card.innerText());
  assert.match(
    text,
    /Per il 2026 la ripartizione per fasce è incompleta: non ricalcoliamo le quote sulle sole fasce disponibili\./,
    "la scheda dice che mancano fasce e che non ricalcola"
  );
  assert.match(plain(await card.locator("[data-playground-answer]").innerText()), /n\.d\./, "il dato che manca è «n.d.», non uno zero");
  // Nessuna quota rinormalizzata: i valori delle altre fasce non compaiono al posto di quelli pubblicati.
  const renormalized = ["b50", "d6", "d7", "d8", "d10"].map(key =>
    italian((must(wealthShare(key, WEALTH_YEAR), key) * 100) / (100 - must(wealthShare("d9", WEALTH_YEAR), "d9")), 1)
  );
  assert.ok(
    renormalized.every(value => !text.includes(`${value}%`)),
    `nessuna quota ricalcolata sul resto: ${renormalized.join(", ")}`
  );
  // L'anno prima la fascia c'è: la scheda torna a disegnare le barre come pubblicate.
  await card.locator(`.recent-years [data-year="${WEALTH_YEAR - 1}"]`).click();
  await settle(page);
  const aria = plain((await card.locator(".stage-echart").getAttribute("aria-label")) ?? "");
  for (const key of ["b50", "d6", "d7", "d8", "d9", "d10"]) {
    assert.ok(aria.includes(`${italian(must(wealthShare(key, WEALTH_YEAR - 1), key), 1)}%`), `${key}: ${aria}`);
  }
});

// Scrive un patrimonio nel campo della scheda «Dove si colloca…» e aspetta il ricalcolo (500 ms dopo l'ultimo tasto).
async function typeWealth(page: Page, amount: number): Promise<string> {
  const before = plain(await page.locator("#wealth-placement-headline").innerText());
  await page.locator("#wealth-amount").fill(String(amount));
  await page.waitForFunction(previous => {
    const node = document.querySelector("#wealth-placement-headline");
    const text = (node instanceof HTMLElement ? node.innerText : "").replaceAll(" ", " ").replace(/\s+/g, " ").trim();
    return text !== previous && !text.includes("Scrivi");
  }, before);
  return plain(await page.locator("#wealth-placement-headline").innerText());
}

// La percentuale scritta nel titolo grande: «Più ricca di circa il 50%», «circa l’81%».
function writtenPercentile(headline: string): number {
  const match = /Più ricca di circa (?:il |l’)?(\d+)%/.exec(headline);
  return Number(must(match?.[1], `una posizione in «${headline}»`));
}

const THRESHOLD_ROWS: readonly (readonly [number, number])[] = [
  [20, WEALTH_THRESHOLDS.p20],
  [40, WEALTH_THRESHOLDS.p40],
  [50, WEALTH_THRESHOLDS.p50],
  [60, WEALTH_THRESHOLDS.p60],
  [70, WEALTH_THRESHOLDS.p70],
  [80, WEALTH_THRESHOLDS.p80],
  [90, WEALTH_THRESHOLDS.p90]
];

// La posizione stimata dalle soglie, interpolata fra due soglie vicine.
function estimatedPercentile(amount: number): number {
  for (let index = 1; index < THRESHOLD_ROWS.length; index += 1) {
    const [lowPercent, low] = must(THRESHOLD_ROWS[index - 1], "soglia");
    const [highPercent, high] = must(THRESHOLD_ROWS[index], "soglia");
    if (amount >= low && amount < high) return lowPercent + ((amount - low) / (high - low)) * (highPercent - lowPercent);
  }
  throw new E2EError(`${amount} non sta fra due soglie`);
}

check(run, "RIC-08", "«Dove si colloca…» all'apertura risponde, e «Usa il patrimonio mediano» scrive la mediana nel campo", async ({ open }) => {
  const page = await open("/ricchezza");
  const median = page.locator("#wealth-median");
  assert.equal(plain(await median.innerText()), `Usa il patrimonio mediano (${euros(WEALTH_MEDIAN)})`);
  assert.equal(writtenPercentile(plain(await page.locator("#wealth-placement-headline").innerText())), 50);
  await typeWealth(page, 90_000);
  assert.equal(await median.isDisabled(), false);
  await median.click();
  await page.waitForFunction(
    expected => (document.querySelector("#wealth-placement-headline")?.textContent ?? "").replaceAll(" ", " ").includes(expected),
    `Con ${euros(WEALTH_MEDIAN)}`
  );
  // Il campo scrive il patrimonio con il punto delle migliaia, come si legge (178.262, non 178262).
  assert.equal(await page.locator("#wealth-amount").inputValue(), italian(WEALTH_MEDIAN, 0));
  assert.equal(writtenPercentile(plain(await page.locator("#wealth-placement-headline").innerText())), 50);
});

toConfirm(run, "RIC-08", "il campo parte dal patrimonio mediano", async ({ open, observe }) => {
  const page = await open("/ricchezza");
  observe("campo", await page.locator("#wealth-amount").inputValue());
  assert.equal(await page.locator("#wealth-amount").inputValue(), italian(WEALTH_MEDIAN, 0));
});

check(
  run,
  "RIC-09",
  "un patrimonio fra due soglie dà una posizione con «circa», detta stima del portale sulle soglie della Banca d'Italia",
  async ({ open }) => {
    const page = await open("/ricchezza");
    const headline = await typeWealth(page, 500_000);
    const percentile = Math.round(estimatedPercentile(500_000));
    assert.equal(writtenPercentile(headline), percentile, headline);
    assert.match(headline, new RegExp(`E circa (?:il |l’)?${100 - percentile}%`), headline);
    assert.match(plain(await page.locator(".wealth-estimate-note").innerText()), /Posizione stimata dal portale sulle soglie della Banca d’Italia/);
  }
);

const BEYOND_THRESHOLDS = [
  { label: "sotto la prima soglia", amount: 10_000, headline: /^Con .* La tua famiglia è nel 20% meno ricco/ },
  { label: "sopra l'ultima soglia", amount: 2_000_000, headline: /^Con .* La tua famiglia è nel 10% più ricco/ }
] as const;

check(
  run,
  "RIC-10",
  "sotto la prima soglia o sopra l'ultima la scheda dice solo sotto o sopra, e che i dati pubblici non distinguono di più",
  async ({ open }) => {
    const page = await open("/ricchezza");
    assert.ok(10_000 < WEALTH_THRESHOLDS.p20 && 2_000_000 > WEALTH_THRESHOLDS.p90);
    for (const probe of BEYOND_THRESHOLDS) {
      const headline = await typeWealth(page, probe.amount);
      assert.doesNotMatch(headline, /circa \d+%/, `${probe.label}: nessuna posizione più fine`);
      assert.match(headline, /non distinguono di più/, probe.label);
    }
  }
);

toConfirm(run, "RIC-10", "le frasi sotto la prima soglia e sopra l'ultima", async ({ open, observe }) => {
  const page = await open("/ricchezza");
  for (const probe of BEYOND_THRESHOLDS) {
    const headline = await typeWealth(page, probe.amount);
    observe(probe.label, headline);
    assert.match(headline, probe.headline);
  }
});

toConfirm(run, "RIC-11", "svuotando il campo non c'è posizione e la scheda chiede un importo", async ({ open, observe }) => {
  const page = await open("/ricchezza");
  await page.locator("#wealth-amount").fill("");
  await page.waitForFunction(() => (document.querySelector("#wealth-placement-headline")?.textContent ?? "").includes("Scrivi"));
  const headline = plain(await page.locator("#wealth-placement-headline").innerText());
  observe("frase", headline);
  assert.equal(headline, "Scrivi il patrimonio netto della tua famiglia per vedere dove si colloca.");
  assert.doesNotMatch(plain(await page.locator("#wealth-locator").innerText()), /Più ricca di circa/);
});

check(run, "RIC-12", "«E senza contare la casa?» usa le medie ufficiali della fascia e dice che una classifica senza la casa non esiste", async ({ open }) => {
  const page = await open("/ricchezza");
  const group = wealthGroup("d6").years.find(row => row.year === WEALTH_YEAR)?.perHousehold;
  const averages = must(group, "medie della fascia 50–60%");
  const housing = must(averages.housing, "case della fascia");
  const detail = page.locator("#wealth-placement-group details");
  await detail.locator("summary").click();
  const text = plain(await detail.innerText());
  assert.match(text, /Una classifica ufficiale senza gli immobili non esiste/);
  assert.ok(text.includes(`possiedono in media ${euros(averages.totalAssets)}`), text);
  assert.ok(text.includes(`${euros(housing)} sono case e immobili`), text);
  assert.ok(text.includes(`${italian((housing / averages.totalAssets) * 100, 1)}%`), text);
  assert.ok(text.includes(`restano in media ${euros(averages.netWealth)}`), text);
  assert.ok(text.includes(`la media della fascia scende a ${euros(averages.netWealth - housing)}`), text);
});

check(run, "RIC-13", "«Come stimiamo la posizione» spiega il metodo; «In euro di oggi» delle altre schede non cambia questa scheda", async ({ open }) => {
  const page = await open("/ricchezza");
  const before = plain(await page.locator("#wealth-placement").innerText());
  const method = page.locator("#wealth-estimate-method details");
  await method.locator("summary").click();
  const text = plain(await method.innerText());
  assert.match(text, /la posizione è stimata dal portale per interpolazione: per questo diciamo “circa”/);
  assert.match(text, /Questa scheda resta come pubblicata, senza rivalutazione/);
  await toggleEuroSwitch(page.locator("#wealth-playground-euro .euro-switch"));
  await settle(page);
  assert.equal(await euroSwitchChecked(page.locator("#wealth-playground-euro .euro-switch")), "true");
  const after = plain(await page.locator("#wealth-placement").innerText());
  assert.equal(after, before, "la posizione resta com'era");
  assert.ok(
    plain(await page.locator("#wealth-locator").innerText()).includes(`Con ${euros(WEALTH_MEDIAN)}`),
    "gli importi della scheda restano quelli pubblicati"
  );
  assert.ok(plain(await page.locator("#wealth-locator").innerText()).includes(`Usa il patrimonio mediano (${euros(WEALTH_MEDIAN)})`));
});

check(run, "RIC-14", "nella scheda «Com'è fatta questa ricchezza?» fascia, confronto, voce e anno cambiano grafico e cifre", async ({ open }) => {
  const page = await open("/ricchezza", { width: 1280, height: HEIGHTS[1280] });
  const card = page.locator("#wealth-composizione");
  const answer = async (): Promise<string> => plain(await card.locator("[data-playground-answer]").innerText());
  const before = await answer();
  assert.match(before, /Case e immobili, 2026/);
  await card.locator('[data-control="band"]').selectOption("d10");
  await settle(page);
  const d10 = must(
    wealthGroup("d10").years.find(row => row.year === WEALTH_YEAR),
    "d10"
  ).perHousehold;
  const afterBand = await answer();
  assert.notEqual(afterBand, before);
  assert.ok(
    plain(await card.locator(".playground-readout").innerText()).includes(`${italian(d10.netWealth / 1e6, 1)} mln €`),
    `il patrimonio netto medio del 10% più ricco: ${plain(await card.locator(".playground-readout").innerText())}`
  );
  await card.locator('[data-control="band"]').selectOption("confronto");
  await settle(page);
  assert.notEqual(await answer(), afterBand, "«Confronta le fasce» cambia la risposta");
  await card.locator('[data-control="band"]').selectOption("all");
  await card.locator('[data-stage-value="deposits"]').click();
  await settle(page);
  assert.equal(await card.locator('[data-stage-value="deposits"]').getAttribute("aria-pressed"), "true");
  assert.match(await answer(), /Conti e depositi, 2026/);
  const year = WEALTH_YEAR - 1;
  await card.locator(`.recent-years [data-year="${year}"]`).click();
  await settle(page);
  assert.match(await answer(), new RegExp(`Conti e depositi, ${year}`));
  // Negli importi vale «In euro di oggi»: su un anno che l'indice ISTAT copre, gli importi cambiano.
  await card.locator("[data-all-years]").click();
  await card.locator('.year-picker:visible .year-chip[data-year="2018"]').click();
  await settle(page);
  const nominal = plain(await card.locator(".playground-readout").innerText());
  await toggleEuroSwitch(card.locator(".euro-switch"));
  await settle(page);
  assert.notEqual(plain(await card.locator(".playground-readout").innerText()), nominal, "gli importi passano agli euro di oggi");
});

async function openMore(page: Page): Promise<void> {
  await page.locator("#wealth-more > summary").click();
  for (let round = 0; round < 2; round += 1) {
    await page.waitForTimeout(50);
    await settle(page);
  }
}

check(run, "RIC-15", "«Altre 5 domande sulla ricchezza» disegna le cinque schede all'apertura, nell'ordine", async ({ open }) => {
  const page = await open("/ricchezza");
  assert.equal(await page.locator("#wealth-more article").first().isVisible(), false, "chiuse: non si vedono");
  await openMore(page);
  const titles = await textsOf(page.locator("#wealth-more article h2"));
  assert.deepEqual(titles.map(plain), [
    "Com’è cambiata nel tempo?",
    "Quanto è lontana la cima?",
    "E se le case valessero di più?",
    "Chi fatica a pagare la casa?",
    "Quanto c’è su conti e depositi?"
  ]);
  // Anche la simulazione delle case è un grafico a barre: prima era un tabellone a parte.
  for (const id of ["wealth-quanto", "wealth-distanza", "wealth-scenario", "wealth-gradino", "wealth-conti"]) {
    const size = await page
      .locator(`#${id} svg`)
      .first()
      .evaluate(svg => {
        const rect = svg.getBoundingClientRect();
        return { width: rect.width, height: rect.height, shapes: svg.querySelectorAll("path, rect, circle, line").length };
      });
    assert.ok(size.width > 100 && size.height > 50 && size.shapes > 3, `${id}: grafico disegnato ${JSON.stringify(size)}`);
  }
});

check(
  run,
  "RIC-16",
  "«Com'è cambiata nel tempo?» cambia misura (mediana, media, totale) e si rivaluta con «In euro di oggi»; «la famiglia di mezzo» e «media» portano al vocabolario",
  async ({ open }) => {
    const page = await open("/ricchezza", { width: 1280, height: HEIGHTS[1280] });
    await openMore(page);
    const card = page.locator("#wealth-quanto");
    const answer = async (): Promise<string> => plain(await card.locator("[data-playground-answer]").innerText());
    assert.ok((await answer()).includes(`Mediana per famiglia, ${WEALTH_YEAR} ${euros(WEALTH_MEDIAN)}`), await answer());
    const mean = must(WEALTH_LATEST.meanWealth, "media");
    await card.locator('[data-stage-value="mean"]').click();
    await settle(page);
    assert.equal(await card.locator('[data-stage-value="mean"]').getAttribute("aria-pressed"), "true");
    assert.ok((await answer()).includes(euros(mean)), await answer());
    const total = must(WEALTH_LATEST.netWealth, "totale");
    await card.locator('[data-stage-value="total"]').click();
    await settle(page);
    assert.ok((await answer()).includes(`${italian(total / 1e9, 1)} mld €`), await answer());
    const nominal = await answer();
    await toggleEuroSwitch(card.locator(".euro-switch"));
    await settle(page);
    assert.notEqual(await answer(), nominal, "rivalutata");
    assert.equal(await euroSwitchChecked(card.locator(".euro-switch")), "true");
    const links = await card
      .locator("#wealth-quanto-lead a.term-link")
      .evaluateAll(anchors => anchors.map(anchor => `${anchor.textContent}→${anchor.getAttribute("href")}`));
    assert.deepEqual(links, ["la famiglia di mezzo→/vocabolario#mediana", "media→/vocabolario#media"]);
  }
);

check(run, "RIC-17", "in «E se le case valessero di più?» il rincaro (10, 20, 30%) cambia la simulazione, detta simulazione del portale", async ({ open }) => {
  const page = await open("/ricchezza", { width: 1280, height: HEIGHTS[1280] });
  await openMore(page);
  const card = page.locator("#wealth-scenario");
  assert.match(plain(await card.locator("#wealth-scenario-lead").innerText()), /^Una simulazione del portale/);
  const housing = must(wealthGroup("b50").years.find(row => row.year === WEALTH_YEAR)?.perHousehold.housing, "case della metà meno ricca");
  const seen: string[] = [];
  for (const percentValue of [10, 20, 30]) {
    await card.locator('[data-control="pct"]').selectOption(String(percentValue));
    await settle(page);
    const answer = plain(await card.locator("[data-playground-answer]").innerText());
    seen.push(answer);
    assert.ok(
      answer.includes(`+${italian((housing * percentValue) / 100, 0)} €`),
      `con +${percentValue}% la metà meno ricca guadagna ${italian((housing * percentValue) / 100, 0)} €: ${answer}`
    );
  }
  assert.equal(new Set(seen).size, 3, "tre risposte diverse");
});

interface SceneProbe {
  readonly path: string;
  readonly card: string;
  readonly expectText: RegExp;
}

const SCENE_PROBES: readonly SceneProbe[] = [
  { path: "/ricchezza?scene=conti&misura=d10&anno=2020", card: "#wealth-conti", expectText: /Media nel 10% più ricco|2020/ },
  { path: "/ricchezza?scene=quanto&misura=total&anno=2015", card: "#wealth-quanto", expectText: /Totale.*2015|2015/ }
];

// DIFETTO NOTO [#39]: con ?scene=conti a 390 px lo scorrimento si calcola mentre le schede sopra crescono
// ancora, e la scheda si ferma a circa 490 px dal bordo invece di 96.
knownDefect(run, "RIC-18", "un indirizzo con ?scene=…&misura=…&anno=… apre il dettaglio e porta alla scheda, con misura e anno scelti", async ({ open }) => {
  for (const probe of SCENE_PROBES) {
    const page = await open(probe.path);
    await settleScroll(page);
    assert.equal(
      await page.locator("#wealth-more").evaluate(element => (element instanceof HTMLDetailsElement ? element.open : null)),
      true,
      `${probe.path}: il dettaglio è aperto`
    );
    const top = await page.locator(probe.card).evaluate(element => element.getBoundingClientRect().top);
    assert.ok(top > 40 && top < 160, `${probe.path}: la scheda sta a circa 96 px dal bordo (${Math.round(top)})`);
    const answer = plain(await page.locator(`${probe.card} [data-playground-answer]`).innerText());
    assert.match(answer, probe.expectText, probe.path);
  }
  const quanto = await open(SCENE_PROBES[1]?.path ?? "/ricchezza");
  assert.equal(await quanto.locator('#wealth-quanto [data-stage-value="total"]').getAttribute("aria-pressed"), "true", "misura: totale");
  assert.ok(plain(await quanto.locator("#wealth-quanto [data-playground-answer]").innerText()).includes("2015"), "anno 2015");
  const conti = await open(SCENE_PROBES[0]?.path ?? "/ricchezza");
  assert.equal(await conti.locator('#wealth-conti [data-control="measure"]').inputValue(), "d10", "misura: media del 10% più ricco");
  assert.ok(plain(await conti.locator("#wealth-conti [data-playground-answer]").innerText()).includes("2020"), "anno 2020");
});

check(run, "RIC-19", "su una pagina appena aperta premere EN non porta parametri e la pagina inglese resta in cima", async ({ open }) => {
  const page = await open("/ricchezza");
  await page.locator('.lang-toggle a[hreflang="en"]').click();
  await page.waitForURL(url => url.pathname === "/en/ricchezza");
  await waitForData(page);
  assert.equal(new URL(page.url()).search, "");
  assert.equal(await page.evaluate(() => window.scrollY), 0);
});

check(run, "RIC-20", "«Condividi» su una scheda dà un indirizzo che riapre la stessa scheda con le stesse scelte", async ({ open }) => {
  const page = await open("/ricchezza", { width: 1280, height: HEIGHTS[1280], share: "clipboard" });
  const card = page.locator("#wealth-playground");
  await card.locator('[data-stage-value="d9"]').click();
  await card.locator(`.recent-years [data-year="${WEALTH_YEAR - 1}"]`).click();
  await settle(page);
  await card.locator(".playground-share").click();
  await page.waitForTimeout(300);
  const urls = await page.evaluate(() => document.documentElement.dataset["e2eShared"] ?? "");
  const shared = urls
    .split("\n")
    .filter(line => line !== "")
    .at(-1);
  assert.ok(shared !== undefined, "un indirizzo è stato copiato");
  const url = new URL(shared);
  assert.equal(url.searchParams.get("scene"), "distribuzione");
  assert.equal(url.searchParams.get("anno"), String(WEALTH_YEAR - 1));
  assert.equal(url.searchParams.get("voce"), "d9");
  const second = await open(`${url.pathname}${url.search}`, { width: 1280, height: HEIGHTS[1280] });
  assert.equal(await second.locator('#wealth-playground [data-stage-value="d9"]').getAttribute("aria-pressed"), "true");
  assert.ok(plain(await second.locator("#wealth-playground [data-playground-answer]").innerText()).includes(String(WEALTH_YEAR - 1)));
});

check(run, "RIC-21", "la frase in cima non promette («Qui puoi vedere…»)", async ({ open }) => {
  for (const lang of ["it", "en"] as const) {
    const page = await open("/ricchezza", { lang });
    const lead = plain(await page.locator("[data-wealth-lead]").innerText());
    assert.doesNotMatch(lead, /Qui puoi|Qui vedi|Qui potrai|scopri|esplora|Here you can|discover|explore/i);
    assert.match(lead, /\d/);
  }
});

check(run, "RIC-22", "fuori dal dettaglio «Altre 5 domande» le domande in vista sono tre", async ({ open }) => {
  for (const width of [390, 1280] as const) {
    const page = await open("/ricchezza", { width, height: HEIGHTS[width] });
    const visibleCards = await page
      .locator("main article")
      .evaluateAll(articles => articles.filter(article => article.checkVisibility()).map(article => article.id));
    assert.deepEqual(visibleCards, ["wealth-playground", "wealth-locator", "wealth-composizione"], `a ${width} px`);
  }
});

// DIFETTO NOTO [#39; causa in #44]: lo stesso di RIC-06, a ogni larghezza e nei due temi.
knownDefect(
  run,
  "RIC-23",
  "la barra del 10% più ricco non ha una quota diversa dalla risposta della scheda, a ogni larghezza e nei due temi, anche con i grafici in ritardo",
  async ({ open }) => {
    for (const width of WIDTHS) {
      for (const theme of ["light", "dark"] as const) {
        const page = await open("/ricchezza", { width, height: HEIGHTS[width], theme, prepare: target => delayRequests(target, isEchartsScript, 800) });
        await page.locator("#wealth-playground .stage-echart svg text").first().waitFor();
        const labels = (await textsOf(page.locator("#wealth-playground .stage-echart svg text"))).map(plain);
        assert.equal(
          plain(await page.locator("#wealth-playground [data-playground-answer] b").innerText()),
          `${italian(WEALTH_TOP, 1)}%`,
          `${width} ${theme}: la risposta`
        );
        assert.ok(labels.includes(`${italian(WEALTH_TOP, 1)}%`), `${width} ${theme}: ${labels.join(" | ")}`);
      }
    }
  }
);

check(run, "RIC-24", "in cima non c'è «Come pubblicato / Rivalutato a oggi», né il mazzo né «Una domanda alla volta»", async ({ open }) => {
  const page = await open("/ricchezza");
  // Il commutatore vive dentro le schede (D36), non nell'apertura della pagina.
  assert.doesNotMatch(plain(await page.locator(".section-heading").innerText()), /Come pubblicato|Rivalutato a oggi|Una domanda alla volta/);
  assert.doesNotMatch(plain(await page.locator("main").innerText()), /Una domanda alla volta/);
  const loose = await page.locator(".euro-switch").evaluateAll(switches => switches.filter(element => element.closest("main article") === null).length);
  assert.equal(loose, 0, "ogni «Come pubblicato / Rivalutato a oggi» sta dentro una scheda");
  const topControls = await page.evaluate(() => {
    const heading = document.querySelector("main h1")?.getBoundingClientRect().bottom ?? 0;
    const card = document.querySelector("#wealth-playground")?.getBoundingClientRect().top ?? 0;
    return [...document.querySelectorAll("main :is(button, select, [role='tab'], [role='switch'])")].filter(control => {
      const rect = control.getBoundingClientRect();
      return rect.top >= heading && rect.bottom <= card && control.checkVisibility();
    }).length;
  });
  assert.equal(topControls, 0, "nessun comando fra il titolo e la prima scheda");
  assert.equal(await page.locator("main .question-deck, main [role='tablist'], main .scene-deck").count(), 0);
});

check(run, "RIC-25", "nessuna posizione precisa sotto la prima soglia o sopra l'ultima; fra due soglie sempre con «circa»", async ({ open }) => {
  const page = await open("/ricchezza");
  for (const amount of [1_000, WEALTH_THRESHOLDS.p20 - 1, WEALTH_THRESHOLDS.p90, 5_000_000]) {
    const headline = await typeWealth(page, amount);
    assert.doesNotMatch(headline, /circa \d+%/, `${amount}: nessuna posizione precisa`);
  }
  for (const amount of [WEALTH_THRESHOLDS.p20 + 1, 100_000, 300_000, 500_000, WEALTH_THRESHOLDS.p90 - 1]) {
    const headline = await typeWealth(page, amount);
    assert.ok(writtenPercentile(headline) > 0, `${amount}: «circa»`);
  }
});

check(run, "RIC-26", "«mediana» e «media» hanno la spiegazione la prima volta che compaiono", async ({ open }) => {
  const page = await open("/ricchezza");
  await openMore(page);
  const lead = plain(await page.locator("[data-wealth-lead]").innerText());
  assert.match(lead, /patrimonio mediano \(metà delle famiglie ha di meno, metà di più\)/);
  const quanto = page.locator("#wealth-quanto");
  assert.match(
    plain(await quanto.locator("[data-playground-answer]").innerText()),
    /Mediana per famiglia.*metà delle famiglie possiede meno, metà possiede di più/
  );
  assert.equal(await quanto.locator("#wealth-quanto-lead a.term-link").count(), 2, "«la famiglia di mezzo» e «media» portano alla spiegazione");
  await quanto.locator('[data-stage-value="mean"]').click();
  await settle(page);
  const meanAnswer = plain(await quanto.locator("[data-playground-answer]").innerText());
  assert.match(meanAnswer, /Media per famiglia/);
  assert.ok(meanAnswer.length > "Media per famiglia, 2026 450.767 €".length + 20, `la media ha la sua spiegazione: ${meanAnswer}`);
});
