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
  valueSwitch,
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
// In cima con gli altri snapshot: un await a livello di file dopo che i test sono registrati lascia
// partire e finire i test (e chiudere il browser) prima che arrivi, con --test-name-pattern.
const stateSpending = await loadStateSpending();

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

// Apre «Dettagli, metodo e fonte» di una scheda leggera (D38), se è chiuso: lì stanno «Tutti gli
// anni ▾», le cifre di contorno, le note, la tabella, il metodo, la fonte e «Condividi».
async function openCardDetails(page: Page, card: string): Promise<void> {
  const details = page.locator(`${card} details.card-details`).first();
  if (await details.evaluate(element => element instanceof HTMLDetailsElement && element.open)) return;
  await details.locator("summary").first().click();
  await settle(page);
}

// Sceglie un anno di una scheda. Con D38 l'unico comando dell'anno fuori dal grafico è «Tutti gli
// anni ▾», dentro «Dettagli, metodo e fonte»: sul telefono è una finestra dal basso, sullo schermo
// largo un riquadro. Se una scheda ha ancora la fila degli ultimi anni, si usa quella.
async function pickYear(page: Page, card: string, year: number): Promise<void> {
  await openCardDetails(page, card);
  const chip = page.locator(`${card} .recent-years [data-year="${year}"]`);
  if (await chip.isVisible()) await chip.click();
  else {
    await page.locator(`${card} [data-all-years]`).click();
    await page.locator(`${card} .year-picker:visible .year-chip[data-year="${year}"]`).click();
  }
  await settle(page);
}

// L'anno scelto in una scheda: il pulsante dell'anno con aria-pressed, oppure l'anno scritto
// nell'etichetta di «Tutti gli anni ▾» («Tutti gli anni, scelto il 2020»).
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

// Con D38 la storia di un territorio sta in «Di più: com'è cambiato ogni territorio dal 2000»,
// chiuso: lo apre se serve e aspetta che il grafico nasca.
async function openRegionHistory(page: Page): Promise<Locator> {
  const more = page.locator("#regions-more");
  if (!(await more.evaluate(element => element instanceof HTMLDetailsElement && element.open))) {
    await page.locator("#regions-more > summary").click();
  }
  await page.locator("#regions-history [data-chart] svg").waitFor();
  await settle(page);
  return page.locator("#regions-history");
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
  "a 390×844 nessun comando prima della frase; la classifica non ha comandi sopra il grafico, parte sotto la frase, e il primo comando è «Dettagli, metodo e fonte» sotto la didascalia",
  async ({ open }) => {
    const page = await open("/regioni", FIRST_SCREEN);
    const screen = await firstScreen(page);
    assert.deepEqual(screen.controlsBeforeAnswer, []);
    // La scheda leggera (D38): la domanda e la risposta, il grafico, la didascalia, poi l'unico
    // «Dettagli, metodo e fonte»; nessuna fila di comandi sopra la classifica.
    const order = await page.evaluate(() => {
      const first = [...document.querySelectorAll('main :is(button, select, input:not([type="hidden"]), summary, [role="slider"])')]
        .filter(element => element.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
        .map(element => ({ element, rect: element.getBoundingClientRect() }))
        .filter(({ rect }) => rect.width > 0 && rect.height > 0)
        .sort((a, b) => a.rect.top - b.rect.top || a.rect.left - b.rect.left)[0];
      const caption = document.querySelector("#regions-residual [data-caption]")?.getBoundingClientRect();
      return {
        isDetails: first?.element.matches("#regions-residual > details.card-details > summary") === true,
        controlTop: Math.round(first?.rect.top ?? Number.NaN),
        captionBottom: Math.round(caption?.bottom ?? Number.NaN),
        controlRows: document.querySelectorAll("#regions-residual .playground-controls").length,
        leadBottom: Math.round(document.querySelector(".section-heading > p")?.getBoundingClientRect().bottom ?? Number.NaN)
      };
    });
    assert.equal(order.controlRows, 0, "nessuna fila di comandi sopra la classifica");
    assert.equal(order.isDetails, true, `il primo comando è «Dettagli, metodo e fonte» della classifica: ${screen.firstControl?.control}`);
    assert.ok(order.controlTop >= order.captionBottom, `i dettagli (a ${order.controlTop} px) stanno sotto la didascalia (${order.captionBottom} px)`);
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
  assert.ok(answer.includes(`${year}:`), answer);
  // D38: niente più «Residuo più alto / più basso» nella scheda (le estremità le dice la frase in
  // cima); le cifre dell'anno stanno nella tabella dei dettagli, dal più alto al più basso.
  const tableRows = await page
    .locator("#regions-residual [data-table] tbody tr")
    .evaluateAll(trs => trs.map(tr => [...tr.querySelectorAll("th, td")].map(cell => cell.textContent.trim())));
  assert.equal(tableRows.length, rows.length, "una riga per territorio");
  const first = must(tableRows[0], "prima riga");
  const last = must(tableRows.at(-1), "ultima riga");
  assert.deepEqual([first[0], plain(must(first.at(-1), "residuo"))], [top.name, billionsText(top.residual, true)], "la riga più alta della tabella");
  assert.deepEqual([last[0], plain(must(last.at(-1), "residuo"))], [bottom.name, billionsText(bottom.residual, true)], "la riga più bassa della tabella");
  assert.ok(plain(await page.locator("#regions-residual [data-caption]").innerText()).includes(`${year}:`), "la didascalia dice l'anno");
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
    // D38: niente tacche dell'asse dei valori, le cifre sono scritte accanto a ogni barra.
    assert.deepEqual(
      ticks.map(label => label.text),
      [],
      "nessuna tacca: le cifre stanno sulle righe"
    );
    // Un asse solo: ogni barra (azzurra o rossa, non la traccia grigia di fondo) è lunga quanto il suo
    // valore, con lo stesso numero di pixel per miliardo in tutte le righe, anche nelle corte.
    const fills = [await resolvedColor(page, "var(--primary)"), await resolvedColor(page, "var(--negative)")];
    const bars = await page.locator("#regions-residual [data-chart] svg path").evaluateAll(
      (elements, colors) =>
        elements
          .filter(element => element instanceof SVGGraphicsElement && element.getBBox().height > 4)
          .filter(element => {
            const probe = document.createElement("span");
            probe.style.color = element.getAttribute("fill") ?? "none";
            document.body.append(probe);
            const color = getComputedStyle(probe).color;
            probe.remove();
            return colors.includes(color);
          })
          .map(element => {
            const rect = element.getBoundingClientRect();
            return { top: rect.top, width: rect.width };
          })
          .sort((a, b) => a.top - b.top),
      fills
    );
    assert.equal(bars.length, 21, `le barre disegnate: ${bars.length}`);
    const widthOf = (millions: number): number => Math.abs(millions / 1000);
    const perBillion = must(bars[0], "la barra più alta").width / widthOf(must(rows[0], "prima").residual);
    rows.forEach((row, index) => {
      const drawn = must(bars[index], `la barra di ${row.name}`).width;
      const expectedWidth = widthOf(row.residual) * perBillion;
      assert.ok(Math.abs(drawn - expectedWidth) < 1.5, `${row.name}: barra di ${drawn.toFixed(1)} px, attesi ${expectedWidth.toFixed(1)} px`);
    });
    const shortest = Math.min(...bars.map(bar => bar.width));
    assert.ok(shortest < 3, `almeno una barra resta corta, sotto i 3 px: la più corta è ${shortest.toFixed(1)} px`);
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
  // La storia è una domanda sola («Com'è cambiata dal 2000?», 7ae503b3): il territorio lo dicono il
  // nome accessibile del grafico («<regione>: residuo fiscale …») e il menu «Territorio».
  const title = page.locator("#regions-history [data-chart]");
  const regionOf = async (): Promise<string> => ((await title.getAttribute("aria-label")) ?? "").split(":")[0] ?? "";
  // D38: la storia sta in «Di più», chiuso; il tocco lo apre sul territorio toccato.
  const more = page.locator("#regions-more");
  assert.equal(await more.evaluate(element => (element instanceof HTMLDetailsElement ? element.open : null)), false, "«Di più» parte chiuso");
  assert.equal(await page.locator("#regions-history [data-title]").evaluate(element => element.textContent), `Com’è cambiata dal ${REG_FIRST}?`);
  assert.equal(await regionOf(), "Lombardia", "all'inizio la storia è quella della Lombardia");
  // Sul nome nell'asse.
  await page.locator("#regions-residual [data-chart] svg text", { hasText: new RegExp(`^${chartName(target.name)}$`) }).click();
  await settleScroll(page);
  assert.equal(await more.evaluate(element => (element instanceof HTMLDetailsElement ? element.open : null)), true, "il tocco apre «Di più»");
  assert.equal(await regionOf(), target.name);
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
  assert.equal(await regionOf(), other.name, "il clic dentro la riga, non sul nome, apre la regione");
  assert.equal(
    await page.locator('#regions-history [data-control="region"]').inputValue(),
    territorial.regions.find(region => region.name === other.name)?.code
  );
});

check(
  run,
  "REG-09",
  "sotto la classifica una riga di didascalia sul Lazio rimanda ai dettagli, dove la nota dice la regola e rimanda alla guida CPT, paragrafo 5.1, in una scheda nuova",
  async ({ open }) => {
    const page = await open("/regioni");
    // D38: una riga sola nella didascalia, la regola con la guida dentro «Dettagli, metodo e fonte».
    assert.ok(
      plain(await page.locator("#regions-residual [data-caption]").innerText()).endsWith(
        "Il Lazio conta anche la spesa dei ministeri con sede a Roma: vedi Dettagli."
      ),
      "la didascalia chiude con la riga sul Lazio"
    );
    await openCardDetails(page, "#regions-residual");
    const note = page.locator("#regions-residual [data-notes] .chart-note", { hasText: "Lazio" });
    assert.equal(await note.count(), 1);
    const text = plain(await note.innerText());
    assert.match(text, /spesa per il personale, gli acquisti e gli investimenti va alla regione in cui si trovano uffici e opere/);
    assert.match(text, /sedi centrali dei ministeri, a Roma, conta come spesa del Lazio/);
    const guide = note.locator("a", { hasText: "paragrafo 5.1" });
    assert.equal(await guide.count(), 1);
    assert.equal(await guide.getAttribute("target"), "_blank");
    assert.match((await guide.getAttribute("href")) ?? "", /^https:\/\/.+#page=\d+$/);
  }
);

check(
  run,
  "REG-10",
  "nella storia di un territorio (in «Di più») «Territorio» e l'anno cambiano grafico, risposta e cifre; il menu è l'unica fila di comandi, sopra il grafico",
  async ({ open }) => {
    const page = await open("/regioni");
    const history = await openRegionHistory(page);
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
    assert.equal(await history.locator("[data-title]").innerText(), `Com’è cambiata dal ${REG_FIRST}?`);
    assert.ok(((await history.locator("[data-chart]").getAttribute("aria-label")) ?? "").startsWith("Sicilia: residuo fiscale"), "il grafico è della Sicilia");
    const answer = plain(await history.locator("[data-answer]").innerText());
    assert.ok(answer.includes(`${billionsText(revenue - spending, true)} mld €`) && answer.includes("2015"), `risposta: ${answer}`);
    // Entrate e spese dell'anno stanno fra le cifre dei dettagli (D38: una serie sola nel grafico,
    // il residuo; «Mostra» con «Entrate e spese» non c'è più).
    const readout = plain(await history.locator("[data-readout]").innerText());
    assert.ok(readout.includes(`${billionsText(revenue, false)} mld €`) && readout.includes(`${billionsText(spending, false)} mld €`), `cifre: ${readout}`);
    assert.match(
      plain(
        await history
          .locator("[data-chart]")
          .getAttribute("aria-label")
          .then(value => value ?? "")
      ),
      new RegExp(`^Sicilia: residuo fiscale dal ${REG_FIRST} al ${REG_LAST}`)
    );
    assert.equal(await history.locator("[data-regions-show]").count(), 0, "niente «Mostra»");
    // Una fila sola di comandi, sopra il grafico: il menu del territorio (D38).
    const order = await history.evaluate(article => {
      const chart = article.querySelector("[data-chart]")?.getBoundingClientRect();
      const controls = [...article.querySelectorAll(".playground-controls")];
      return {
        chartTop: chart?.top ?? 0,
        rows: controls.length,
        rowBottom: controls[0]?.getBoundingClientRect().bottom ?? Number.NaN,
        selects: controls[0]?.querySelectorAll("select").length ?? 0
      };
    });
    assert.equal(order.rows, 1, "una fila di comandi");
    assert.equal(order.selects, 1, "un menu solo, il territorio");
    assert.ok(order.rowBottom <= order.chartTop + 1, "la fila dei comandi sta sopra il grafico");
  }
);

// Apre «Altre domande sulle regioni», dove con D38 sta «Quanto spende lo Stato in ogni regione?», e
// aspetta che il grafico nasca.
async function openStateSpending(page: Page): Promise<Locator> {
  const detail = page.locator("#regions-state");
  assert.equal(await detail.evaluate(element => (element instanceof HTMLDetailsElement ? element.open : null)), false, "il dettaglio parte chiuso");
  assert.equal(plain(await page.locator("#regions-state > summary").innerText()), "Altre domande sulle regioni");
  await page.locator("#regions-state > summary").click();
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

check(run, "REG-11", "«Quanto spende lo Stato in ogni regione?» disegna il grafico all'apertura e segue «Misura» e «Anno»", async ({ open }) => {
  const page = await open("/regioni");
  const card = await openStateSpending(page);
  // Valore più alto e più basso stanno fra le cifre dei dettagli (D38).
  await openCardDetails(page, "#regions-state-card");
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

// D38 (caadc4cc): l'asse non ha più etichette, le cifre stanno sulle barre; le «tacche intere» sono
// ritirate. Resta la regola della scala, letta dal massimo dell'asse del grafico.
check(run, "REG-12", "nella spesa dello Stato in miliardi l'asse si ferma alla regione più alta, non al totale Italia", async ({ open }) => {
  const page = await open("/regioni", { width: 1280, height: HEIGHTS[1280] });
  const card = await openStateSpending(page);
  await card.locator('[data-regions-measure="total"]').click();
  await settle(page);
  const lastYear = must(stateSpending.years.at(-1), "ultimo anno BDAP");
  const regions = stateSpending.territories.filter(territory => territory.kind === "region");
  const highest = Math.max(...regions.map(territory => must(territory.values["total"]?.[String(lastYear)], territory.name))) / 1000;
  const italyTotal = Math.max(...stateSpending.territories.map(territory => territory.values["total"]?.[String(lastYear)] ?? 0)) / 1000;
  const axisMax = await page.locator("#regions-state-card [data-chart]").evaluate(element => {
    const library: unknown = Reflect.get(window, "echarts");
    if (typeof library !== "object" || library === null || !("getInstanceByDom" in library) || typeof library.getInstanceByDom !== "function") return null;
    const instance: unknown = Reflect.apply(library.getInstanceByDom, library, [element]);
    if (typeof instance !== "object" || instance === null || !("getOption" in instance) || typeof instance.getOption !== "function") return null;
    const option: unknown = Reflect.apply(instance.getOption, instance, []);
    const axes: unknown = typeof option === "object" && option !== null && "xAxis" in option ? option.xAxis : null;
    const list: readonly unknown[] = Array.isArray(axes) ? axes : [];
    const first = list[0];
    const max: unknown = typeof first === "object" && first !== null && "max" in first ? first.max : null;
    return typeof max === "number" ? max : null;
  });
  assert.ok(axisMax !== null, "il grafico dichiara il massimo dell'asse");
  assert.ok(axisMax >= highest, `l'asse arriva alla regione più alta (${highest.toFixed(1)}): massimo ${axisMax}`);
  assert.ok(axisMax < italyTotal / 2, `l'asse si ferma molto prima del totale Italia (${italyTotal.toFixed(1)}): massimo ${axisMax}`);
  assert.ok(axisMax <= highest * 1.25, `l'asse non si allunga oltre la regione più alta: ${axisMax} contro ${highest.toFixed(1)}`);
});

check(
  run,
  "REG-13",
  "nella spesa dello Stato la didascalia avverte che è solo il bilancio dello Stato e che il grafico non si confronta con il residuo",
  async ({ open }) => {
    const page = await open("/regioni");
    const card = await openStateSpending(page);
    // D38: l'avvertenza è la riga di didascalia sotto il grafico.
    const warning = plain(await card.locator("[data-caption]").innerText());
    assert.match(warning, /Solo il bilancio dello Stato/);
    assert.match(warning, /non la spesa pubblica totale/);
    assert.match(warning, /non si confronta con il residuo/);
  }
);

toConfirm(run, "REG-13", "la frase esatta dell'avvertenza", async ({ open, observe }) => {
  const page = await open("/regioni");
  const card = await openStateSpending(page);
  const warning = plain(await card.locator("[data-caption]").innerText());
  observe("avvertenza", warning);
  assert.match(warning, /^Solo il bilancio dello Stato \(BDAP\): non la spesa pubblica totale, quindi non si confronta con il residuo\./);
});

check(run, "REG-14", "la tabella dei dettagli scorre dentro il suo riquadro e il piede della scheda resta dentro la scheda", async ({ open }) => {
  for (const width of [390, 1280] as const) {
    const page = await open("/regioni", { width, height: HEIGHTS[width] });
    await openRegionHistory(page);
    await openStateSpending(page);
    for (const selector of ["#regions-residual", "#regions-history", "#regions-state-card"]) {
      const card = page.locator(selector);
      // D38: la tabella sta dentro «Dettagli, metodo e fonte», senza un dettaglio suo.
      await openCardDetails(page, selector);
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

check(run, "REG-15", "il metodo sta nei dettagli di ogni scheda; nella classifica e nella storia dice del paragrafo 5.3 della guida CPT", async ({ open }) => {
  const page = await open("/regioni");
  await openRegionHistory(page);
  await openStateSpending(page);
  // D38: il metodo è nel piede dentro l'unico «Dettagli, metodo e fonte» di ogni scheda.
  const cards = ["#regions-residual", "#regions-history", "#regions-state-card"];
  assert.equal(await page.locator("main details.card-details [data-method]").count(), 3, "uno per scheda");
  for (const card of cards) {
    await openCardDetails(page, card);
    assert.ok((await visibleText(page.locator(`${card} details.card-details [data-method]`))).length > 60, `${card}: il metodo c'è`);
  }
  // Il metodo dei Conti Pubblici Territoriali sta nel piede delle due schede che li usano (D36).
  for (const card of ["#regions-residual", "#regions-history"]) {
    const text = plain(await page.locator(`${card} details.card-details [data-method]`).innerText());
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
  await openRegionHistory(page);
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
  await openRegionHistory(page);
  for (const selector of ["#regions-residual", "#regions-history"]) {
    const card = page.locator(selector);
    await openCardDetails(page, selector);
    const pieces = [
      ...(await textsOf(card.locator("[data-answer], [data-readout]"))),
      ...(await textsOf(card.locator("[data-chart] svg text"))),
      ...(await textsOf(card.locator("table td, table th"))),
      ...(await textsOf(card.locator("[data-caption]")))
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
  // La nota sta nei dettagli (D38): chiusi, innerText sarebbe vuoto e il controllo passerebbe da sé.
  await openCardDetails(page, "#regions-residual");
  const note = page.locator("#regions-residual [data-notes] .chart-note", { hasText: "Lazio" });
  const text = plain(await note.innerText());
  assert.match(text, /Lazio/);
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

// La frase d'apertura (66c326a7) è la risposta della prima scheda, «Dove spendiamo più e meno degli altri?»:
// dove l'Italia spende più e dove meno della UE-27, in punti di PIL, sull'ultimo anno in cui l'Italia e la
// UE-27 hanno tutte e dieci le voci COFOG. Lo scarto è Italia meno UE-27 sulle cifre a un decimale.
const SPENDING_FUNCTIONS = ["GF01", "GF02", "GF03", "GF04", "GF05", "GF06", "GF07", "GF08", "GF09", "GF10"] as const;
type SpendingFunction = (typeof SPENDING_FUNCTIONS)[number];

const SPENDING_NAMES: Readonly<Record<SpendingFunction, string>> = {
  GF01: "servizi pubblici generali",
  GF02: "difesa",
  GF03: "ordine pubblico e sicurezza",
  GF04: "affari economici",
  GF05: "protezione dell’ambiente",
  GF06: "abitazioni e servizi collettivi",
  GF07: "sanità",
  GF08: "cultura, ricreazione e religione",
  GF09: "istruzione",
  GF10: "protezione sociale"
};

const tenths = (value: number): number => Math.round(value * 10) / 10;

interface LeadSentence {
  readonly answer: string;
  readonly context: string;
}

// «sanità e istruzione», «a, b e c»: i nomi delle voci a pari scarto.
function joinNames(names: readonly string[]): string {
  const last = names.at(-1);
  if (last === undefined || names.length === 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} e ${last}`;
}

// La risposta dell'apertura, ricalcolata qui da europe.json senza il codice del sito.
function expectedLead(): LeadSentence {
  const complete = Object.keys(europe.series.GF01?.PC_GDP?.["IT"] ?? {})
    .map(Number)
    .filter(year => SPENDING_FUNCTIONS.every(fn => europeValue(fn, "PC_GDP", "IT", year) !== null && europeValue(fn, "PC_GDP", "EU27_2020", year) !== null))
    .sort((a, b) => a - b);
  const year = must(complete.at(-1), "un anno con tutte e dieci le voci");
  const gaps = SPENDING_FUNCTIONS.map(fn => ({
    fn,
    gap: tenths(tenths(must(europeValue(fn, "PC_GDP", "IT", year), `${fn} Italia`)) - tenths(must(europeValue(fn, "PC_GDP", "EU27_2020", year), `${fn} UE-27`)))
  })).sort((a, b) => b.gap - a.gap || SPENDING_FUNCTIONS.indexOf(a.fn) - SPENDING_FUNCTIONS.indexOf(b.fn));
  const top = Math.max(...gaps.map(row => row.gap));
  const bottom = Math.min(...gaps.map(row => row.gap));
  assert.ok(top > 0 && bottom < 0, "serve uno scarto positivo e uno negativo per la frase intera");
  // 3e1eebea: la cifra segue il nome dopo una virgola e PIL è sciolto la prima volta, dopo «punti
  // percentuali di PIL» (AGENTS.md, punto 4); la seconda cifra dice solo «punti».
  const part = (gap: number, wording: string, unit: string, gloss: string): string => {
    const functions = gaps.filter(row => row.gap === gap).map(row => row.fn);
    const each = functions.length > 1 ? " ciascuna" : "";
    return `${wording} ${joinNames(functions.map(fn => SPENDING_NAMES[fn]))}, ${signed(gap, 1)} ${unit}${each}${gloss}`;
  };
  const pil = " (prodotto interno lordo: il valore di tutto ciò che il paese produce)";
  return {
    answer: `Nel ${year} l’Italia spende più della UE-27 ${part(top, "soprattutto in", "punti percentuali di PIL", pil)}, e ${part(bottom, "meno soprattutto in", "punti", "")}.`,
    context: "Scarti in punti di PIL: calcolo del portale su dati Eurostat. Più sotto, la classifica dei 27 Stati a partire dal debito pubblico."
  };
}

const EUR_LEAD = expectedLead();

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

check(run, "EUR-02", "la prima frase è la risposta in grassetto (dove spendiamo più e meno della UE-27), scritta dai dati già nell'HTML", async ({ open }) => {
  const page = await open("/europa");
  const lead = plain(await page.locator("[data-europe-lead]").innerText());
  assert.ok(lead.startsWith(EUR_LEAD.answer), `attesa «${EUR_LEAD.answer}», letta «${lead}»`);
  assert.ok(lead.includes(EUR_LEAD.context), `manca «${EUR_LEAD.context}»: ${lead}`);
  assert.equal(plain(await page.locator("[data-europe-lead] b").innerText()), EUR_LEAD.answer, "la risposta è in grassetto");
  // La risposta è già nell'HTML (D33), scritta dallo snapshot (npm run build:leads): la stessa frase
  // che la pagina mostra, non un testo di riserva rimasto indietro.
  const staticHtml = await readFile(new URL("../../public/europa.html", import.meta.url), "utf8");
  const prerendered = must(/<b data-lead="europe">([^<]*)<\/b>/.exec(staticHtml)?.[1], "la risposta nell'HTML statico");
  assert.equal(plain(prerendered), EUR_LEAD.answer, "la frase dell'HTML statico è quella dei dati");
});

// Il PIL si scioglie la prima volta che compare (AGENTS.md p.4; DEB-03, CRE-02). Era parte di EUR-02: a sé,
// perché il resto della frase non dipende da lei.
check(run, "EUR-02", "la prima volta che compare, il PIL è sciolto («prodotto interno lordo»)", async ({ open }) => {
  const page = await open("/europa");
  const lead = plain(await page.locator("[data-europe-lead]").innerText());
  assert.match(lead, /prodotto interno lordo/, `il PIL non è sciolto nella frase d'apertura: ${lead}`);
});

// La scheda della classifica su /europa e i suoi dettagli (D38): lì stanno anno, misura e tabella.
const EUR_RANKING = "#europe-comparison-classifica";
const EUR_HISTORY = "#europe-comparison-storia";

async function openRankingDetails(page: Page): Promise<void> {
  await openCardDetails(page, EUR_RANKING);
}

// Una cifra di /europa senza la segnalazione della fonte che può seguirla («4,0% [p]» → «4,0%»).
function withoutFlag(text: string): string {
  return plain(text).replace(/\s\[[^\]]*\]$/, "");
}

// Il valore dell'Italia come lo scrive la tabella della classifica, nei dettagli.
async function italyCell(page: Page): Promise<string> {
  return withoutFlag(
    await page
      .locator(`${EUR_RANKING} .europe-ranking-table tbody tr.is-italy td`)
      .last()
      .evaluate(cell => cell.textContent)
  );
}

check(
  run,
  "EUR-03",
  "a 390×844 nessun comando fra titolo e risposta; nella scheda una fila sola di comandi («Voce») sopra le barre, poi la didascalia, poi i dettagli con anno e misura",
  async ({ open }) => {
    const page = await open("/europa", FIRST_SCREEN);
    const screen = await firstScreen(page);
    assert.deepEqual(screen.controlsBeforeAnswer, []);
    assert.equal(screen.answerInFirstScreen, true);
    // D38: niente riquadro della risposta nella scheda (la frase in cima la dice già).
    assert.equal(await page.locator(".europe-answer").count(), 0, "nessun riquadro della risposta separato");
    const layout = await page.evaluate(card => {
      const article = document.querySelector(card);
      const top = (selector: string): number => article?.querySelector(selector)?.getBoundingClientRect().top ?? Number.NaN;
      const rows = [...(article?.querySelectorAll(".playground-controls") ?? [])];
      return {
        rows: rows.length,
        rowControls: rows[0]?.querySelectorAll("select, button, input").length ?? 0,
        rowLabel: rows[0]?.querySelector(".field-box > span")?.textContent ?? "",
        controls: top(".playground-controls"),
        bars: top("[data-bars]"),
        caption: top("[data-ranking-caption]"),
        details: top(":scope > details.card-details"),
        yearInDetails: article?.querySelector('details.card-details [data-control="year"]') !== null,
        unitsInDetails: article?.querySelector("details.card-details [data-unit-switch]") !== null
      };
    }, EUR_RANKING);
    assert.equal(layout.rows, 1, "una fila di comandi");
    assert.equal(layout.rowControls, 1, "un comando solo nella fila");
    assert.equal(layout.rowLabel, "Voce");
    assert.ok(
      layout.controls < layout.bars && layout.bars < layout.caption && layout.caption < layout.details,
      `ordine voce, barre, didascalia, dettagli: ${JSON.stringify(layout)}`
    );
    assert.equal(layout.yearInDetails && layout.unitsInDetails, true, "anno e misura stanno nei dettagli");
  }
);

check(run, "EUR-04", "in inglese a 390 px la risposta sta nella prima schermata", async ({ open }) => {
  const page = await open("/europa", { ...FIRST_SCREEN, lang: "en" });
  const screen = await firstScreen(page);
  assert.equal(screen.answerInFirstScreen, true, `la frase finisce a ${screen.answerBottom} px`);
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

// La posizione scritta sulla riga dell'Italia nelle barre («2», «11=»), letta come numero.
async function italyPositionInBars(page: Page): Promise<number> {
  const measure = await measureBars(page);
  const italyLabel = must(
    rowLabels(measure).find(label => label.text === "Italia"),
    "il nome dell'Italia nelle barre"
  );
  const position = must(
    positionLabels(measure).find(label => Math.abs(label.top - italyLabel.top) < 4),
    "la posizione sulla riga dell'Italia"
  );
  return Number.parseInt(position.text, 10);
}

check(
  run,
  "EUR-05",
  "cambiare «Voce» porta classifica e serie storica alla voce scelta; la frase in cima, che non dipende dalla voce, resta",
  async ({ open }) => {
    const page = await open("/europa");
    const options = await metricOptions(page);
    assert.equal(plain(await page.locator(`${EUR_RANKING} .playground-controls .field-box > span`).innerText()), "Voce");
    assert.equal(options.length, 13);
    // Dal 66c326a7 la frase in cima è la risposta della prima scheda (spesa per funzione) e non segue la
    // voce della classifica: la scrive npm run build:leads e la pagina non la riscrive.
    const lead = plain(await page.locator("[data-europe-lead]").innerText());
    assert.ok(lead.startsWith(EUR_LEAD.answer), `la frase d'apertura: ${lead}`);
    for (const option of options) {
      if (option.value === "debt") continue;
      await pickMetric(page, option.value);
      assert.ok(isEurMetric(option.value), option.value);
      const year = Number(await page.locator('select[data-control="year"]').inputValue());
      const expected = italyRank(option.value, "PC_GDP", year);
      assert.equal(plain(await page.locator("[data-europe-lead]").innerText()), lead, `${option.label}: la frase in cima non cambia con la voce`);
      // Senza la frase che diceva «il secondo valore più alto», la posizione dell'Italia la dicono le barre.
      assert.equal(await italyPositionInBars(page), expected.rank, `${option.label}: la posizione dell'Italia sulla sua riga`);
      // D38: la cifra dell'Italia sta sulla sua barra e nella tabella dei dettagli; la didascalia nomina la voce.
      const barTexts = (await textsOf(page.locator(`${EUR_RANKING} [data-bars] svg text`))).map(withoutFlag);
      assert.ok(barTexts.includes(percent(expected.value)), `${option.label}: la barra dell'Italia dice ${percent(expected.value)}: ${barTexts.join(" | ")}`);
      assert.equal(await italyCell(page), percent(expected.value), `${option.label}: la riga dell'Italia nella tabella`);
      assert.ok(plain(await page.locator("[data-ranking-caption]").innerText()).startsWith(option.label), `${option.label}: la classifica`);
      // Il titolo della scheda storica è una domanda («Com'è cambiato dal 2000?», D38): la voce la nomina
      // la didascalia sotto il grafico, che si legge anche con la serie chiusa.
      assert.ok(
        plain(await page.locator("[data-history-caption]").evaluate(element => element.textContent)).startsWith(option.label),
        `${option.label}: la serie storica`
      );
    }
  }
);

check(run, "EUR-06", "cambiare «Anno» (nei dettagli) porta la classifica a quell'anno", async ({ open }) => {
  const page = await open("/europa");
  await openRankingDetails(page);
  await page.locator('select[data-control="year"]').selectOption("2020");
  await settle(page);
  const expected = italyRank("debt", "PC_GDP", 2020);
  assert.equal(await italyCell(page), percent(expected.value));
  assert.match(plain(await page.locator("[data-ranking-caption]").innerText()), /, 2020: /);
  // La frase in cima non dipende dall'anno della classifica (66c326a7): resta l'anno della spesa per funzione.
  assert.ok(plain(await page.locator("[data-europe-lead]").innerText()).startsWith(EUR_LEAD.answer), "la frase in cima resta quella dei dati");
  // Una voce che non ha l'anno scelto: la pagina passa all'ultimo anno comune.
  await page.locator('select[data-control="year"]').selectOption("2025");
  await pickMetric(page, "pensions");
  const common = latestFullYear("pensions", "PC_GDP");
  assert.ok(common < 2025, "le pensioni non arrivano al 2025: serve per la prova");
  assert.equal(await page.locator('select[data-control="year"]').inputValue(), String(common));
  assert.equal(await italyCell(page), percent(italyRank("pensions", "PC_GDP", common).value));
});

toConfirm(run, "EUR-06", "il passaggio all'ultimo anno comune dice quale anno e perché", async ({ open, observe }) => {
  const page = await open("/europa");
  await pickMetric(page, "pensions");
  const announcement = plain(await page.locator("[data-announcement]").innerText());
  observe("avviso", announcement);
  assert.match(announcement, /Anno aggiornato da 2025 a \d{4}: è l’ultimo anno comune disponibile per questa selezione\./);
});

check(run, "EUR-07", "le pillole della misura (nei dettagli) cambiano classifica e didascalia; la scelta ha aria-pressed", async ({ open }) => {
  const page = await open("/europa");
  await pickMetric(page, "GF07");
  await openRankingDetails(page);
  const year = Number(await page.locator('select[data-control="year"]').inputValue());
  const pressed = async (unit: string): Promise<string | null> => page.locator(`[data-europe-unit="${unit}"]`).getAttribute("aria-pressed");
  assert.equal(await pressed("gdp"), "true");
  // La frase in cima (spesa per funzione, 66c326a7) non segue la misura della classifica: resta uguale.
  const lead = plain(await page.locator("[data-europe-lead]").innerText());
  assert.ok(lead.startsWith(EUR_LEAD.answer), `la frase d'apertura: ${lead}`);
  await page.locator('[data-europe-unit="spending"]').click();
  await settle(page);
  assert.equal(await pressed("spending"), "true");
  assert.equal(await pressed("gdp"), "false");
  const expected = italyRank("GF07", "PC_TOT", year);
  assert.equal(await italyCell(page), percent(expected.value));
  assert.match(plain(await page.locator("[data-ranking-caption]").innerText()), /% della spesa pubblica totale/);
  assert.equal(plain(await page.locator("[data-europe-lead]").innerText()), lead, "la frase in cima non cambia con la misura");
  await page.locator('[data-europe-unit="perCapita"]').click();
  await settle(page);
  assert.equal(await pressed("perCapita"), "true");
  assert.match(plain(await page.locator("[data-ranking-caption]").innerText()), /Euro per abitante/);
  assert.equal(plain(await page.locator("[data-europe-lead]").innerText()), lead, "e nemmeno con gli euro per abitante");
  assert.match(plain(await page.locator("[data-ranking-caption]").innerText()), /calcolo del portale/);
});

const NO_SHARE_METRICS = ["debt", "TOTAL", "pensions"] as const;

// D38 ha tolto la nota «% della spesa» accanto alle pillole: resta la pillola nascosta.
check(run, "EUR-08", "per debito, spesa totale e pensioni la pillola della quota sulla spesa non si mostra, in italiano e in inglese", async ({ open }) => {
  for (const lang of ["it", "en"] as const) {
    const page = await open("/europa", { lang });
    await openRankingDetails(page);
    for (const metric of NO_SHARE_METRICS) {
      await pickMetric(page, metric);
      assert.equal(await page.locator('[data-europe-unit="spending"]').isVisible(), false, `${lang} ${metric}: la pillola non si vede`);
      assert.equal(await page.locator('[data-europe-unit="gdp"]').isVisible(), true, `${lang} ${metric}: le altre pillole sì`);
    }
    await pickMetric(page, "GF07");
    assert.equal(await page.locator('[data-europe-unit="spending"]').isVisible(), true, `${lang}: per la sanità la pillola c'è`);
  }
});

toConfirm(
  run,
  "EUR-08",
  "se la quota sulla spesa era scelta, passando al debito la misura torna alla quota sul PIL e la pagina lo dice",
  async ({ open, observe }) => {
    const page = await open("/europa");
    await pickMetric(page, "GF07");
    await openRankingDetails(page);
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

// La riga di buco della classifica breve (D38): «… altri 6 paesi …», «… un altro paese …».
const GAP_ROW = /^… .* …$/;

// Le etichette dei paesi nelle barre: tutto tranne le cifre, le posizioni, il riferimento UE-27 e le righe di buco.
function rowLabels(measure: BarsMeasure): BarsMeasure["labels"] {
  return measure.labels.filter(label => !/[%€]/.test(label.text) && label.text !== "UE-27" && !POSITION.test(label.text) && !GAP_ROW.test(label.text));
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
    // Cinque righe della classifica breve più l'ultimo paese, dopo la riga di buco (integrazione aaf06e26).
    const rows = closedRanking(EUR_DEBT.order).length;
    assert.ok(rows > 5, "la classifica breve: cinque righe e l'ultimo paese");
    assert.equal(labels.length, rows, "i nomi");
    assert.equal(positionLabels(measure).length, rows, "le posizioni");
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

// D38 ha tolto la riga «Differenza Italia-UE27» e il riquadro della risposta: il valore UE-27 lo dice
// la frase in cima, la linea tratteggiata porta il nome, la scheda non ripete la cifra.
check(
  run,
  "EUR-10",
  "la linea tratteggiata è etichettata UE-27; il valore UE-27 sta solo nella didascalia della tabella (nei dettagli), la scheda non lo ripete sotto le barre",
  async ({ open }) => {
    const page = await open("/europa");
    const measure = await measureBars(page);
    assert.equal(measure.shapes.filter(shape => shape.dashed).length, 1, "una linea tratteggiata");
    assert.ok(
      measure.labels.some(label => label.text === "UE-27"),
      "la linea è etichettata UE-27"
    );
    // Dal 66c326a7 la frase in cima parla della spesa per funzione e non cita il debito UE-27.
    assert.ok(
      !plain(await page.locator("[data-europe-lead]").innerText()).includes(percent(EUR_DEBT_EU)),
      "la frase in cima non ripete il valore della classifica"
    );
    const caption = plain(await page.locator("[data-ranking-caption]").innerText());
    assert.ok(!caption.includes(italian(EUR_DEBT_EU, 1)), `la didascalia non ripete la cifra: ${caption}`);
    assert.equal(await page.locator("[data-benchmark]").count(), 0, "niente riga dello scarto");
    await openRankingDetails(page);
    assert.match(plain(await page.locator(".europe-ranking-table caption").innerText()), new RegExp(`UE-27 nel complesso: ${percent(EUR_DEBT_EU)}`));
  }
);

// I nomi dei paesi scritti nelle barre, dall'alto in basso.
function barNames(measure: BarsMeasure): string[] {
  return [...rowLabels(measure)].sort((a, b) => a.top - b.top).map(label => label.text);
}

// I paesi della domanda della pagina: stanno sempre nella classifica chiusa (D22).
const EUR_ANCHORS: readonly string[] = ["IT", "FR", "DE"];

// La classifica chiusa: Italia, Francia e Germania, e fino a cinque righe i primi della
// classifica, tutti nell'ordine vero; in fondo l'ultimo paese, dopo una riga di buco, così si vede
// tutto il ventaglio dei valori (integrazione aaf06e26).
function closedRanking(order: readonly string[]): string[] {
  const picked = new Set(EUR_ANCHORS.filter(code => order.includes(code)));
  for (const code of order) {
    if (picked.size >= 5) break;
    picked.add(code);
  }
  const last = order.at(-1);
  if (last !== undefined) picked.add(last);
  return order.filter(code => picked.has(code)).map(countryName);
}

check(
  run,
  "EUR-11",
  "cinque righe (Italia, Francia, Germania e i primi della classifica, nell'ordine vero) e l'ultimo paese, una riga «… altri N paesi …» dove la classifica salta dei posti; la tabella dei dettagli ne ha 27",
  async ({ open }) => {
    // Le righe di buco attese fra i paesi della classifica breve, dall'alto in basso.
    const gaps = (order: readonly string[]): string[] => {
      const shown = closedRanking(order);
      const names = order.map(countryName);
      return shown.slice(1).flatMap((name, index) => {
        const skipped = names.indexOf(name) - names.indexOf(must(shown[index], "riga precedente")) - 1;
        return skipped === 0 ? [] : [skipped === 1 ? "… un altro paese …" : `… altri ${skipped} paesi …`];
      });
    };
    const gapLabels = (measure: BarsMeasure): string[] =>
      measure.labels
        .filter(label => GAP_ROW.test(label.text))
        .sort((a, b) => a.top - b.top)
        .map(label => label.text);
    const page = await open("/europa");
    const debt = await measureBars(page);
    assert.deepEqual(barNames(debt), closedRanking(EUR_DEBT.order), "debito: i paesi della domanda e i primi della classifica");
    assert.deepEqual(gapLabels(debt), gaps(EUR_DEBT.order), "debito: le righe di buco");
    assert.ok(gaps(EUR_DEBT.order).length > 0, "il debito salta dei posti: serve per la prova");
    const gfYear = latestFullYear("GF07", "PC_GDP");
    const health = italyRank("GF07", "PC_GDP", gfYear);
    await pickMetric(page, "GF07");
    const healthBars = await measureBars(page);
    const closedHealth = barNames(healthBars);
    assert.deepEqual(closedHealth, closedRanking(health.order), "sanità: i paesi della domanda e i primi della classifica");
    assert.deepEqual(gapLabels(healthBars), gaps(health.order), "sanità: le righe di buco");
    assert.equal(closedHealth.length, 6, "cinque righe e l'ultimo paese");
    for (const name of ["Italia", "Francia", "Germania"]) assert.ok(closedHealth.includes(name), `${name} sta nella classifica breve`);
    // D38: la classifica completa è la tabella dei dettagli, non un pulsante che allunga le barre.
    assert.equal(await page.locator("[data-expand]").count(), 0, "niente «Apri la classifica completa»");
    await openRankingDetails(page);
    assert.equal(await page.locator(".europe-ranking-table tbody tr").count(), health.count, "la classifica completa in tabella");
    assert.equal(health.count, 27);
  }
);

check(run, "EUR-12", "la tabella dei dettagli è la classifica completa, con i valori dello snapshot", async ({ open }) => {
  const page = await open("/europa");
  await openRankingDetails(page);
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

// Apre «Come è cambiato nel tempo?» (chiuso con D38), poi i dettagli della sua scheda, dove stanno
// «Aggiungi paesi», i paesi aggiunti, la tabella e il metodo.
async function openEuropeHistory(page: Page): Promise<void> {
  const disclosure = page.locator("details[data-history-disclosure]");
  if (!(await disclosure.evaluate(element => element instanceof HTMLDetailsElement && element.open))) {
    await page.locator("details[data-history-disclosure] > summary").click();
  }
  await page.locator("[data-history] svg").waitFor();
  await settle(page);
  await openCardDetails(page, EUR_HISTORY);
}

// Le linee disegnate nella serie storica.
async function historyLines(page: Page): Promise<number> {
  return page
    .locator("[data-history] svg path")
    .evaluateAll(
      paths =>
        paths.filter(path => path.getAttribute("fill") === "none" && path.getAttribute("stroke") !== "none" && (path.getAttribute("stroke-width") ?? "") !== "")
          .length
    );
}

// I paesi (non gli aggregati) che il menu «Aggiungi paesi» offre ancora.
async function offeredCountries(page: Page): Promise<string[]> {
  const values = await page
    .locator("[data-history-add] option")
    .evaluateAll(options => options.map(option => (option instanceof HTMLOptionElement ? option.value : "")));
  return values.filter(value => value !== "" && !AGGREGATE_CODES.includes(value));
}

async function addHistoryCountry(page: Page, geo: string): Promise<void> {
  await page.locator("[data-history-add]").selectOption(geo);
  await settle(page);
}

check(
  run,
  "EUR-13",
  "«Come è cambiato nel tempo?» parte chiuso, con Italia e UE-27; «Aggiungi paesi» aggiunge una linea fino a un massimo, «×» la toglie, e la tabella dà i valori",
  async ({ open }) => {
    const page = await open("/europa", { width: 1280, height: HEIGHTS[1280] });
    assert.equal(
      await page.locator("details[data-history-disclosure]").evaluate(element => (element instanceof HTMLDetailsElement ? element.open : null)),
      false,
      "la serie parte chiusa"
    );
    await openEuropeHistory(page);
    // D38: di partenza l'Italia e la UE-27, gli altri paesi li aggiunge il lettore.
    assert.deepEqual(
      await page.locator("[data-history-remove]").evaluateAll(buttons => buttons.map(button => button.getAttribute("data-history-remove"))),
      ["EU27_2020"],
      "di partenza solo la UE-27 oltre all'Italia"
    );
    const before = await historyLines(page);
    await addHistoryCountry(page, "FR");
    assert.ok((await historyLines(page)) > before, "la linea della Francia compare");
    assert.equal(await page.locator('[data-history-remove="FR"]').count(), 1, "e la Francia fra i paesi aggiunti");
    await page.locator('[data-history-remove="FR"]').click();
    await settle(page);
    assert.equal(await historyLines(page), before, "«×» la toglie");
    // Il massimo: quattro oltre l'Italia, poi il menu non offre altri paesi e la nota dice perché.
    for (const geo of ["FR", "DE", "ES", "NL"]) await addHistoryCountry(page, geo);
    assert.deepEqual(await offeredCountries(page), [], "al massimo il menu non offre altri paesi");
    const note = page.locator("[data-history-note]");
    assert.equal(await note.isVisible(), true, "la nota si vede");
    assert.match(plain(await note.innerText()), /fino a 4 paesi oltre all’Italia/);
    await page.locator('[data-history-remove="FR"]').click();
    await settle(page);
    assert.ok((await offeredCountries(page)).includes("FR"), "togliendone uno il menu li offre di nuovo");
    assert.equal(await note.isVisible(), false, "e la nota sparisce");
    // I valori storici.
    const row2025 = await page
      .locator("[data-history-table] tbody tr")
      .first()
      .evaluate(tr => [...tr.querySelectorAll("th, td")].map(cell => cell.textContent.trim()));
    assert.equal(row2025[0], "2025", "gli anni scendono dal più recente");
    assert.ok(
      row2025.map(withoutFlag).includes(percent(must(europeValue("debt", "PC_GDP", "IT", 2025), "IT 2025"))),
      `valore dell'Italia nel 2025: ${row2025.join(" | ")}`
    );
  }
);

toConfirm(run, "EUR-13", "oltre il limite di paesi il menu non ne offre altri e una nota dice perché", async ({ open, observe }) => {
  const page = await open("/europa");
  await openEuropeHistory(page);
  for (const geo of ["FR", "DE", "ES", "NL"]) await addHistoryCountry(page, geo);
  const note = plain(await page.locator("[data-history-note]").innerText());
  observe("nota", note);
  observe("limite", 4);
  assert.match(note, /Puoi confrontare fino a 4 paesi oltre all’Italia: per aggiungerne un altro togline uno\./);
});

check(run, "EUR-14", "il metodo della classifica, nei dettagli, dice che la fonte è solo Eurostat, con i collegamenti alle tabelle", async ({ open }) => {
  const page = await open("/europa");
  // Il metodo sta nel piede, dentro l'unico «Dettagli, metodo e fonte» della scheda (D38).
  await openRankingDetails(page);
  const method = page.locator(`${EUR_RANKING} details.card-details [data-method]`);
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
  await openRankingDetails(page);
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
  assert.match(plain(await page.locator("[data-ranking-caption]").innerText()), /Euro per abitante/);
  assert.deepEqual(await consoleErrors(page), []);
});

check(run, "EUR-16", "le cifre hanno il formato del sito, col meno vero", async ({ open }) => {
  const page = await open("/europa");
  // D38 ha tolto la riga «Differenza Italia-UE27», l'unica cifra negativa della pagina: resta il
  // controllo che nessun trattino stia al posto del meno e che le migliaia abbiano il punto.
  await openRankingDetails(page);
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
    // D38: la risposta è la frase in cima, non c'è più un riquadro della risposta nella scheda.
    if (h1 === null || lead === null) return { error: "mancano h1 o frase" };
    const controls = [...document.querySelectorAll("main :is(button, select, input, summary, [role='tab'])")];
    const before = controls.filter(control => Boolean(control.compareDocumentPosition(lead) & Node.DOCUMENT_POSITION_FOLLOWING));
    return { error: "", before: before.map(control => control.tagName), cards: document.querySelectorAll(".topic-card, .theme-pill, [role='tablist']").length };
  });
  assert.equal(between.error, "");
  assert.deepEqual(between.before, []);
  assert.equal(between.cards, 0);
});

check(run, "EUR-19", "la pillola della quota sulla spesa non si vede per debito, spesa totale e pensioni", async ({ open }) => {
  const page = await open("/europa");
  await openRankingDetails(page);
  for (const metric of NO_SHARE_METRICS) {
    await pickMetric(page, metric);
    assert.equal(await page.locator('[data-europe-unit="spending"]').isVisible(), false, metric);
    assert.equal(await page.locator(".europe-unit-switch button:visible").count(), 2, `${metric}: restano due pillole`);
  }
});

// Dal 66c326a7 la prima schermata a 390 px è la frase d'apertura e la scheda della spesa per funzione: la
// classifica sta più sotto e il valore UE-27 del debito non è nella frase. Il controllo guarda quindi tutto
// ciò che si vede della pagina (dettagli chiusi) e non chiede più che il valore compaia almeno una volta.
check(run, "EUR-20", "il valore UE-27 della classifica non compare tre volte fra ciò che si vede della pagina", async ({ open }) => {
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
          if (rect.height === 0) continue;
          const text = (node.textContent ?? "").replaceAll(" ", " ");
          found += text.split(target).length - 1;
        }
        return found;
      },
      lang === "it" ? percent(EUR_DEBT_EU) : `${EUR_DEBT_EU.toFixed(1)}%`
    );
    assert.ok(count <= 2, `${lang}: il valore UE-27 compare ${count} volte fra ciò che si vede della pagina`);
  }
});

check(run, "EUR-21", "«primo» non vale «migliore»: la classifica dice sempre dal valore più alto al più basso", async ({ open }) => {
  const page = await open("/europa");
  for (const metric of ["debt", "pensions", "GF07", "TOTAL"]) {
    await pickMetric(page, metric);
    assert.match(plain(await page.locator("[data-ranking-caption]").innerText()), /dal valore più alto al più basso, non dal migliore al peggiore/, metric);
    const lead = plain(await page.locator("[data-europe-lead]").innerText());
    assert.doesNotMatch(lead, /\b(?:migliore|peggiore|il primo paese|è il primo)\b/i, `${metric}: ${lead}`);
  }
  // D38: la nota sopra le barre (quali paesi restano, quanti ne salta) è diventata la riga di buco
  // «… altri N paesi …», controllata da EUR-11; l'ordine lo dice la didascalia, letta qui sopra.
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
  "la prima frase dà la mediana, spiegata fra parentesi, senza promesse; la prima scheda è la mediana, le quote delle fasce sono la risposta e le righe di «Quanto ne ha il 10% più ricco?»",
  async ({ open }) => {
    const page = await open("/ricchezza");
    const lead = plain(await page.locator("[data-wealth-lead]").innerText());
    assert.ok(lead.startsWith(WEALTH_LEAD_ANSWER), lead);
    assert.equal(plain(await page.locator("[data-wealth-lead] b").innerText()), WEALTH_LEAD_ANSWER, "la risposta è in grassetto");
    assert.ok(lead.includes(WEALTH_LEAD_GLOSS), "la mediana è spiegata fra parentesi");
    assert.doesNotMatch(lead, /Qui puoi|Qui vedi|Qui potrai|scopri|esplora/i);
    // D38: la prima scheda risponde alla domanda della frase, la famiglia di mezzo.
    assert.equal(plain(await page.locator("#wealth-playground-title").innerText()), "Quanto possiede la famiglia di mezzo?");
    assert.equal(
      plain(await page.locator("#wealth-playground [data-playground-answer] b").innerText()),
      euros(WEALTH_MEDIAN),
      "la prima scheda dice la mediana"
    );
    // Le quote del 10% più ricco e della metà meno ricca non si ripetono nella frase (D27): la prima
    // la dice la risposta di «Quanto ne ha il 10% più ricco?», la seconda la sua riga.
    assert.ok(!lead.includes(`${italian(WEALTH_TOP, 1)}%`), `la quota del 10% più ricco non è nella frase: ${lead}`);
    const topAnswer = plain(await page.locator("#wealth-distribuzione [data-playground-answer] b").innerText());
    assert.equal(topAnswer, `${italian(WEALTH_TOP, 1)}%`);
    const bottomRow = page.locator('#wealth-distribuzione .bar-row[data-stage-value="b50"]');
    assert.equal(plain(await bottomRow.locator(".bar-row-name").innerText()), "Metà meno ricca");
    assert.ok(
      plain(await bottomRow.locator(".bar-row-figure").innerText()).startsWith(`${italian(WEALTH_BOTTOM, 1)}%`),
      "la quota della metà meno ricca sta sulla sua riga"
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
  "a 390×844 h1 e frase vengono prima di qualunque comando; il primo è «Come pubblicato / Rivalutato a oggi» sotto la frase; nella prima scheda la cifra viene prima di ogni comando e sopra il grafico non c'è la fila degli anni",
  async ({ open }) => {
    const page = await open("/ricchezza", FIRST_SCREEN);
    const screen = await firstScreen(page);
    assert.equal(screen.answerInFirstScreen, true);
    assert.deepEqual(screen.controlsBeforeAnswer, []);
    // D38: il commutatore dei valori sta una volta sola nell'apertura, sotto la frase; nella scheda
    // l'anno si sceglie sul grafico e «Tutti gli anni ▾» sta nei dettagli.
    const boxes = await page.evaluate(() => {
      const card = document.querySelector("#wealth-playground");
      const rect = (selector: string): DOMRect | undefined => card?.querySelector(selector)?.getBoundingClientRect();
      const visible = (root: ParentNode | null): Element[] =>
        [...(root?.querySelectorAll(":is(button, select, input, summary)") ?? [])].filter(control => control.checkVisibility());
      const firstControl = visible(document.querySelector("main"))[0];
      const firstInCard = visible(card)[0];
      return {
        firstIsSwitch: firstControl?.closest("#value-mode-switch") !== null && firstControl !== undefined,
        switchTop: document.querySelector("#value-mode-switch")?.getBoundingClientRect().top ?? Number.NaN,
        answerBottom: rect("[data-playground-answer]")?.bottom ?? Number.NaN,
        chartTop: rect(".stage-echart")?.top ?? Number.NaN,
        chartBottom: rect(".stage-echart")?.bottom ?? Number.NaN,
        firstInCardTop: firstInCard?.getBoundingClientRect().top ?? Number.NaN,
        yearsAboveChart: [...(card?.querySelectorAll(".timeline-controls") ?? [])].some(row => row.checkVisibility())
      };
    });
    assert.equal(boxes.firstIsSwitch, true, `il primo comando è il commutatore dei valori: ${screen.firstControl?.control}`);
    assert.ok(boxes.switchTop >= screen.answerBottom, `il commutatore (a ${Math.round(boxes.switchTop)} px) sta sotto la frase (${screen.answerBottom} px)`);
    assert.ok(boxes.answerBottom <= FIRST_SCREEN.height, `la cifra della prima scheda finisce a ${Math.round(boxes.answerBottom)} px`);
    assert.ok(boxes.answerBottom <= boxes.chartTop, "nella scheda la cifra sta sopra il grafico");
    assert.ok(
      boxes.firstInCardTop >= boxes.chartBottom,
      `nella scheda il primo comando (a ${Math.round(boxes.firstInCardTop)} px) viene dopo il grafico (${Math.round(boxes.chartBottom)} px)`
    );
    assert.equal(boxes.yearsAboveChart, false, "nessuna fila degli anni in vista: «Tutti gli anni ▾» sta nei dettagli");
    assert.equal(plain(await page.locator("#wealth-playground [data-playground-answer] b").innerText()), euros(WEALTH_MEDIAN));
  }
);

check(run, "RIC-04", "tre domande in vista nell'ordine giusto, poi un dettaglio chiuso, in fondo «Continua» e le altre domande", async ({ open }) => {
  const page = await open("/ricchezza");
  // D38: la mediana, «Dove ti collochi?», il 10% più ricco; il resto in «Altre domande sulla ricchezza».
  const order = await page.evaluate(() => {
    const top = (selector: string): number => (document.querySelector(selector)?.getBoundingClientRect().top ?? Number.NaN) + window.scrollY;
    const more = document.querySelector("#wealth-more");
    const title = (selector: string): string => document.querySelector(selector)?.textContent ?? "";
    return {
      first: top("#wealth-playground"),
      locator: top("#wealth-locator"),
      distribution: top("#wealth-distribuzione"),
      more: top("#wealth-more"),
      next: top(".next-chapter"),
      related: top(".related-questions"),
      moreOpen: more instanceof HTMLDetailsElement ? more.open : null,
      summary: more?.querySelector("summary")?.textContent ?? "",
      titles: [title("#wealth-playground-title"), title("#wealth-locator-title"), title("#wealth-distribuzione-title")]
    };
  });
  assert.ok(
    order.first < order.locator &&
      order.locator < order.distribution &&
      order.distribution < order.more &&
      order.more < order.next &&
      order.next < order.related,
    JSON.stringify(order)
  );
  assert.equal(order.moreOpen, false);
  assert.deepEqual(order.titles, ["Quanto possiede la famiglia di mezzo?", "Dove ti collochi?", "Quanto ne ha il 10% più ricco?"]);
  assert.equal(order.summary.trim(), "Altre domande sulla ricchezza");
});

// La scheda «Quanto ne ha il 10% più ricco?» (D38): un elenco solo, una riga per fascia.
const WEALTH_TOP_CARD = "#wealth-distribuzione";

// La cifra di una riga dell'elenco: «60,4% · 6.822,0 mld €».
async function rowFigure(page: Page, key: string): Promise<string> {
  return plain(await page.locator(`${WEALTH_TOP_CARD} .bar-row[data-stage-value="${key}"] .bar-row-figure`).innerText());
}

check(
  run,
  "RIC-05",
  "nell'elenco del 10% più ricco toccare una riga (anche sulla barra) la segna e ne dà la quota nei dettagli; la risposta resta il 10% più ricco; cambiare anno porta righe e cifra all'anno",
  async ({ open }) => {
    const page = await open("/ricchezza", { width: 1280, height: HEIGHTS[1280] });
    const card = page.locator(WEALTH_TOP_CARD);
    const answer = (): Promise<string> => card.locator("[data-playground-answer]").evaluate(element => element.textContent.replace(/\s+/g, " ").trim());
    assert.ok((await answer()).endsWith(`${italian(WEALTH_TOP, 1)}%`), await answer());
    await openCardDetails(page, WEALTH_TOP_CARD);
    const readout = async (): Promise<string> => plain(await card.locator(".playground-readout").innerText());
    const share9 = must(wealthShare("d9", WEALTH_YEAR), "quota d9");
    await card.locator('.bar-row[data-stage-value="d9"]').click();
    await settle(page);
    assert.equal(await card.locator('.bar-row[data-stage-value="d9"]').getAttribute("aria-pressed"), "true");
    assert.ok((await readout()).includes(`${italian(share9, 1)}%`), `la riga toccata nei dettagli: ${await readout()}`);
    // D38: la risposta della scheda non cambia toccando una riga.
    assert.ok((await answer()).endsWith(`${italian(WEALTH_TOP, 1)}%`), `la risposta resta il 10% più ricco: ${await answer()}`);
    // Sulla barra della riga, non sul nome.
    const target = must(wealthShare("d8", WEALTH_YEAR), "quota d8");
    await card.locator('.bar-row[data-stage-value="d8"] .bar-row-track').click();
    await settle(page);
    assert.equal(await card.locator('.bar-row[data-stage-value="d8"]').getAttribute("aria-pressed"), "true");
    assert.ok((await readout()).includes(`${italian(target, 1)}%`), `dopo il clic sulla barra: ${await readout()}`);
    // L'anno.
    const year = WEALTH_YEAR - 1;
    await pickYear(page, WEALTH_TOP_CARD, year);
    assert.ok((await answer()).includes(String(year)), await answer());
    assert.ok((await answer()).endsWith(`${italian(must(wealthShare("d10", year), "quota d10 un anno prima"), 1)}%`), `anno ${year}: ${await answer()}`);
    const shareThen = must(wealthShare("d8", year), "quota d8 un anno prima");
    assert.ok((await rowFigure(page, "d8")).startsWith(`${italian(shareThen, 1)}%`), `anno ${year}: ${await rowFigure(page, "d8")}`);
  }
);

// La risposta della scheda del 10% più ricco porta la sua quota: la frase in cima dice la mediana e
// le quote non le ripete (D27), quindi il confronto è fra la riga e la risposta della scheda.
// RIC-06 (era un DIFETTO NOTO, corretto con la #45): anche con la libreria dei grafici in ritardo la
// riga dice la quota pubblicata. Con D38 l'elenco è HTML; il ritardo resta, e si legge dopo che il
// grafico della prima scheda è arrivato, così un ridisegno tardivo non cambia la quota.
check(
  run,
  "RIC-06",
  "la riga del 10% più ricco e la risposta della sua scheda dicono la stessa quota, quella pubblicata, anche con i grafici in ritardo",
  async ({ open }) => {
    const page = await open("/ricchezza", { prepare: target => delayRequests(target, isEchartsScript, 800) });
    await page.locator("#wealth-playground .stage-echart svg text").first().waitFor();
    await settle(page);
    const topText = `${italian(WEALTH_TOP, 1)}%`;
    assert.equal(plain(await page.locator(`${WEALTH_TOP_CARD} [data-playground-answer] b`).innerText()), topText);
    const row = await rowFigure(page, "d10");
    assert.ok(row.startsWith(`${topText} ·`), `la riga dice ${topText}: ${row}`);
    assert.equal(plain(await page.locator(`${WEALTH_TOP_CARD} .bar-row[data-stage-value="d10"] .bar-row-name`).innerText()), "10% più ricco");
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
  const card = page.locator(WEALTH_TOP_CARD);
  const text = plain(await card.innerText());
  assert.match(
    text,
    new RegExp(`Per il ${WEALTH_YEAR} la ripartizione per fasce è incompleta: non ricalcoliamo le quote sulle sole fasce disponibili\\.`),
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
  // L'anno prima la fascia c'è: la scheda torna a disegnare le righe come pubblicate.
  await pickYear(page, WEALTH_TOP_CARD, WEALTH_YEAR - 1);
  for (const key of ["b50", "d6", "d7", "d8", "d9", "d10"]) {
    const figure = await rowFigure(page, key);
    assert.ok(figure.startsWith(`${italian(must(wealthShare(key, WEALTH_YEAR - 1), key), 1)}%`), `${key}: ${figure}`);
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

check(run, "RIC-13", "«Come stimiamo la posizione» spiega il metodo; «Rivalutato a oggi» della pagina non cambia questa scheda", async ({ open }) => {
  const page = await open("/ricchezza");
  const before = plain(await page.locator("#wealth-placement").innerText());
  const method = page.locator("#wealth-estimate-method details");
  await method.locator("summary").click();
  const text = plain(await method.innerText());
  assert.match(text, /la posizione è stimata dal portale per interpolazione: per questo diciamo “circa”/);
  assert.match(text, /Questa scheda resta come pubblicata, senza rivalutazione/);
  // D38: il commutatore dei valori è uno solo, nell'apertura della pagina.
  await toggleEuroSwitch(valueSwitch(page));
  await settle(page);
  assert.equal(await euroSwitchChecked(valueSwitch(page)), "true");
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
  // D38: la scheda sta in «Altre domande sulla ricchezza»; le cifre di contorno nei suoi dettagli.
  await openMore(page);
  await openCardDetails(page, "#wealth-composizione");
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
  await settle(page);
  await card.locator('.bar-row[data-stage-value="deposits"]').click();
  await settle(page);
  assert.equal(await card.locator('.bar-row[data-stage-value="deposits"]').getAttribute("aria-pressed"), "true");
  assert.match(await answer(), /Conti e depositi, 2026/);
  const year = WEALTH_YEAR - 1;
  await pickYear(page, "#wealth-composizione", year);
  assert.match(await answer(), new RegExp(`Conti e depositi, ${year}`));
  // Negli importi vale «Rivalutato a oggi» della pagina: su un anno che l'indice ISTAT copre, gli importi cambiano.
  await pickYear(page, "#wealth-composizione", 2018);
  const nominal = plain(await card.locator(".playground-readout").innerText());
  await toggleEuroSwitch(valueSwitch(page));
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

// Le cinque schede con un grafico di «Altre domande sulla ricchezza» (D38), nell'ordine della pagina;
// la prima del dettaglio, per età, è una tabella (RIC-27).
const WEALTH_MORE_CARDS = ["wealth-composizione", "wealth-distanza", "wealth-scenario", "wealth-gradino", "wealth-conti"] as const;

check(run, "RIC-15", "«Altre domande sulla ricchezza» disegna le sei schede all'apertura, nell'ordine", async ({ open }) => {
  const page = await open("/ricchezza");
  assert.equal(plain(await page.locator("#wealth-more > summary").innerText()), "Altre domande sulla ricchezza");
  assert.equal(await page.locator("#wealth-more article").first().isVisible(), false, "chiuse: non si vedono");
  await openMore(page);
  const titles = await textsOf(page.locator("#wealth-more article h2"));
  assert.deepEqual(titles.map(plain), [
    "Come cambia la ricchezza con l’età?",
    "Com’è fatta questa ricchezza?",
    "Quanto è lontana la cima?",
    "E se le case valessero di più?",
    "Chi fatica a pagare la casa?",
    "Quanto c’è su conti e depositi?"
  ]);
  // Ogni scheda ha il suo grafico disegnato: una serie (SVG di ECharts) o un elenco di righe (D38).
  for (const id of WEALTH_MORE_CARDS) {
    const size = await page.locator(`#${id} .playground-stage`).evaluate(stage => {
      const svg = stage.querySelector("svg");
      const rect = svg?.getBoundingClientRect();
      return {
        width: rect?.width ?? 0,
        height: rect?.height ?? 0,
        shapes: svg?.querySelectorAll("path, rect, circle, line").length ?? 0,
        rows: [...stage.querySelectorAll(".bar-row")].filter(row => row.getBoundingClientRect().height > 0).length
      };
    });
    assert.ok((size.width > 100 && size.height > 50 && size.shapes > 3) || size.rows >= 3, `${id}: grafico disegnato ${JSON.stringify(size)}`);
  }
  assert.equal(await page.locator("#wealth-eta-table tbody tr").count(), 10, "la tabella per età è disegnata");
});

// D38: «Com'è cambiata nel tempo?» è diventata la prima scheda, «Quanto possiede la famiglia di
// mezzo?», con una linea sola (la mediana): media e totale stanno fra le cifre dei dettagli, il
// commutatore delle misure non c'è più.
check(
  run,
  "RIC-16",
  "«Quanto possiede la famiglia di mezzo?» disegna la mediana, dà media e totale nei dettagli e si rivaluta con «Rivalutato a oggi»; la mediana porta al vocabolario",
  async ({ open }) => {
    const page = await open("/ricchezza", { width: 1280, height: HEIGHTS[1280] });
    const card = page.locator("#wealth-playground");
    const answer = async (): Promise<string> => plain(await card.locator("[data-playground-answer]").innerText());
    assert.ok((await answer()).endsWith(euros(WEALTH_MEDIAN)), await answer());
    assert.equal(await card.locator("[data-stage-value]").count(), 0, "nessun commutatore di misura");
    await openCardDetails(page, "#wealth-playground");
    const readout = plain(await card.locator(".playground-readout").innerText());
    const mean = must(WEALTH_LATEST.meanWealth, "media");
    const total = must(WEALTH_LATEST.netWealth, "totale");
    assert.ok(readout.includes(`Media per famiglia, ${WEALTH_YEAR} ${euros(mean)}`), readout);
    assert.ok(readout.includes(`${italian(total / 1e9, 1)} mld €`), readout);
    const nominal = await answer();
    await toggleEuroSwitch(valueSwitch(page));
    await settle(page);
    assert.equal(await euroSwitchChecked(valueSwitch(page)), "true");
    assert.notEqual(await answer(), nominal, "rivalutata");
    const links = await card.locator("a.term-link").evaluateAll(anchors => anchors.map(anchor => anchor.getAttribute("href")));
    assert.deepEqual(links, ["/vocabolario#mediana"]);
  }
);

check(run, "RIC-17", "in «E se le case valessero di più?» il rincaro (10, 20, 30%) cambia la simulazione, detta simulazione del portale", async ({ open }) => {
  const page = await open("/ricchezza", { width: 1280, height: HEIGHTS[1280] });
  await openMore(page);
  const card = page.locator("#wealth-scenario");
  // D38: la didascalia sotto le righe dice che è una simulazione del portale.
  assert.match(plain(await card.locator(".card-caption").innerText()), /^Simulazione del portale/);
  const housing = must(wealthGroup("b50").years.find(row => row.year === WEALTH_YEAR)?.perHousehold.housing, "case della metà meno ricca");
  const seen: string[] = [];
  for (const percentValue of [10, 20, 30]) {
    // Il rincaro è una fila di tre pillole sopra l'elenco (f4b0ef64: la scheda entra in un telefono).
    const pill = card.locator(`[data-stage-key="pct"][data-stage-value="${percentValue}"]`);
    await pill.click();
    await settle(page);
    assert.equal(
      await card.locator(`[data-stage-key="pct"][data-stage-value="${percentValue}"]`).getAttribute("aria-pressed"),
      "true",
      `+${percentValue}% è scelto`
    );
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

// D38: la scena «quanto» è la prima scheda, fuori dal dettaglio; la seconda prova usa la composizione.
const SCENE_PROBES: readonly SceneProbe[] = [
  { path: "/ricchezza?scene=conti&misura=d10&anno=2020", card: "#wealth-conti", expectText: /Media nel 10% più ricco|2020/ },
  { path: "/ricchezza?scene=composizione&voce=deposits&anno=2015", card: "#wealth-composizione", expectText: /Conti e depositi, 2015/ }
];

// RIC-18 (era un DIFETTO NOTO, corretto con la #45).
check(run, "RIC-18", "un indirizzo con ?scene=…&misura=…&anno=… apre il dettaglio e porta alla scheda, con misura e anno scelti", async ({ open }) => {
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
  const composition = await open(SCENE_PROBES[1]?.path ?? "/ricchezza");
  assert.equal(
    await composition.locator('#wealth-composizione .bar-row[data-stage-value="deposits"]').getAttribute("aria-pressed"),
    "true",
    "voce: conti e depositi"
  );
  const conti = await open(SCENE_PROBES[0]?.path ?? "/ricchezza");
  assert.equal(await conti.locator('#wealth-conti [data-control="measure"]').inputValue(), "d10", "misura: media del 10% più ricco");
  assert.ok(plain(await conti.locator("#wealth-conti [data-playground-answer]").innerText()).includes("2020"), "anno 2020");
  // La prima scheda sta fuori dal dettaglio: il suo anno arriva dall'indirizzo e il dettaglio resta chiuso.
  const first = await open("/ricchezza?scene=quanto&anno=2015");
  assert.ok(plain(await first.locator("#wealth-playground [data-playground-answer]").innerText()).includes("2015"), "la prima scheda sul 2015");
  assert.equal(await first.locator("#wealth-more").evaluate(element => (element instanceof HTMLDetailsElement ? element.open : null)), false);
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
  const card = page.locator(WEALTH_TOP_CARD);
  await card.locator('.bar-row[data-stage-value="d9"]').click();
  await settle(page);
  await pickYear(page, WEALTH_TOP_CARD, WEALTH_YEAR - 1);
  // «Condividi» sta nel piede, dentro «Dettagli, metodo e fonte» (D38), aperto da pickYear.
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
  assert.equal(await second.locator(`${WEALTH_TOP_CARD} .bar-row[data-stage-value="d9"]`).getAttribute("aria-pressed"), "true");
  assert.ok(plain(await second.locator(`${WEALTH_TOP_CARD} [data-playground-answer]`).innerText()).includes(String(WEALTH_YEAR - 1)));
});

// La scheda per età (ottobre 2026): la tabella a calore di /redditi, sul patrimonio, dall'Indagine sui
// bilanci delle famiglie della Banca d'Italia (wealth.json, byAge). È la prima del dettaglio «Altre
// domande sulla ricchezza», e una fonte diversa dal resto della pagina.
const AGE = wealth.byAge;
const AGE_PEAK = AGE.groups.reduce((best, group) => (group.medianNetWealth > best.medianNetWealth ? group : best));
const AGE_YOUNGEST = must(AGE.groups[0], "classe d'età più giovane");
const DWA_SAME_YEAR = must(
  wealth.series.find(row => row.year === AGE.surveyYear)?.medianWealth ?? null,
  "mediana dei conti distributivi nell'anno dell'indagine"
);

// Le quote della tabella, colonna per colonna, come le legge il lettore: «20,1%».
async function ageTableColumns(page: Page): Promise<string[][]> {
  return page
    .locator("#wealth-eta-table tbody")
    .evaluate(body => [...body.querySelectorAll("tr")].map(row => [...row.querySelectorAll("td")].map(cell => (cell.lastChild?.textContent ?? "").trim())));
}

check(run, "RIC-27", "la scheda per età risponde con la mediana più alta e mostra cinque età per dieci decimi, ogni colonna a 100", async ({ open }) => {
  for (const width of WIDTHS) {
    const page = await open("/ricchezza", { width, height: HEIGHTS[width] });
    await openMore(page);
    const answer = plain(await page.locator("#wealth-eta-answer").innerText());
    assert.ok(answer.includes(`${AGE.surveyYear},`), `${width}: l'anno dell'indagine nella risposta: ${answer}`);
    assert.ok(answer.includes(euros(AGE_PEAK.medianNetWealth)), `${width}: la mediana più alta è la risposta: ${answer}`);
    assert.ok(answer.includes(euros(AGE_YOUNGEST.medianNetWealth)), `${width}: accanto, la mediana sotto i 35 anni: ${answer}`);
    assert.equal(await page.locator("#wealth-eta-answer b").count(), 1, `${width}: una cifra sola come risposta`);
    const rows = await ageTableColumns(page);
    assert.equal(rows.length, 10, `${width}: dieci decimi`);
    rows.forEach((row, decile) => {
      assert.deepEqual(
        row,
        AGE.groups.map(group => `${italian(must(group.decileShares[decile], "quota"), 1)}%`),
        `${width}: decimo ${decile + 1} come nello snapshot`
      );
    });
    for (const group of AGE.groups) {
      const sum = group.decileShares.reduce((total, share) => total + share, 0);
      assert.ok(Math.abs(sum - 100) <= 0.5, `${group.key}: la colonna somma 100 (${sum})`);
    }
    // Le cinque colonne in vista, nessuna larga zero e nessuna fuori dalla scheda.
    const columns = await page.locator("#wealth-eta").evaluate(card => {
      const box = card.getBoundingClientRect();
      return [...card.querySelectorAll("#wealth-eta-table thead th:not(.income-corner)")].map(cell => {
        const rect = cell.getBoundingClientRect();
        return { width: rect.width, inside: rect.left >= box.left - 1 && rect.right <= box.right + 1 };
      });
    });
    assert.equal(columns.length, 5, `${width}: cinque età`);
    assert.ok(
      columns.every(column => column.width > 30 && column.inside),
      `${width}: le cinque colonne si vedono ${JSON.stringify(columns)}`
    );
    const overflow = await horizontalOverflow(page);
    assert.equal(overflow.overflows, false, `${width}: nessuno scorrimento orizzontale`);
  }
});

check(run, "RIC-28", "didascalia e dettagli della scheda per età dicono la fonte, il suo anno e le due mediane", async ({ open }) => {
  const page = await open("/ricchezza", { width: 1280, height: HEIGHTS[1280] });
  await openMore(page);
  const caption = plain(await page.locator("#wealth-eta-boundary").innerText());
  assert.match(caption, new RegExp(`Indagine della Banca d’Italia sul ${AGE.surveyYear}, non i conti del resto della pagina`));
  await openCardDetails(page, "#wealth-eta");
  const details = plain(await page.locator("#wealth-eta-details").innerText());
  assert.ok(details.includes("Indagine sui bilanci delle famiglie italiane"), "il nome della fonte");
  assert.ok(details.includes(euros(DWA_SAME_YEAR)) && details.includes(euros(AGE.medianNetWealth)), "le due mediane dello stesso anno");
  assert.match(details, /sono due misure diverse/);
  for (const group of AGE.groups) assert.ok(details.includes(group.label), `il nome ufficiale «${group.label}»`);
  assert.ok(details.includes(euros(must(AGE.decileUpperBounds[0], "primo limite"))), "i limiti dei decimi in euro");
  const links = await page
    .locator("#wealth-eta-source a")
    .evaluateAll(anchors => anchors.map(anchor => (anchor instanceof HTMLAnchorElement ? anchor.href : "")));
  assert.ok(
    links.length >= 2 && links.every(href => new URL(href).hostname.endsWith("bancaditalia.it")),
    `la fonte porta a bancaditalia.it: ${links.join(", ")}`
  );
});

check(run, "RIC-29", "«Rivalutato a oggi» non cambia le cifre della scheda per età, e i dettagli lo dicono", async ({ open }) => {
  const page = await open("/ricchezza", { width: 1280, height: HEIGHTS[1280] });
  await openMore(page);
  const before = plain(await page.locator("#wealth-eta").innerText());
  await toggleEuroSwitch(valueSwitch(page));
  await settle(page);
  assert.equal(await euroSwitchChecked(valueSwitch(page)), "true");
  assert.equal(plain(await page.locator("#wealth-eta").innerText()), before, "le cifre restano quelle pubblicate");
  await openCardDetails(page, "#wealth-eta");
  assert.match(plain(await page.locator("#wealth-eta-details").innerText()), /«Rivalutato a oggi», in cima alla pagina, non li cambia/);
});

check(run, "RIC-30", "/ricchezza#wealth-eta apre il dettaglio e porta alla scheda per età", async ({ open }) => {
  const page = await open("/ricchezza#wealth-eta");
  await settle(page);
  const state = await page.evaluate(() => {
    const more = document.getElementById("wealth-more");
    const card = document.getElementById("wealth-eta");
    return {
      open: more instanceof HTMLDetailsElement && more.open,
      top: card?.getBoundingClientRect().top ?? Number.NaN,
      rows: document.querySelectorAll("#wealth-eta-table tbody tr").length
    };
  });
  assert.equal(state.open, true, "il dettaglio si apre");
  assert.ok(state.top >= 0 && state.top < HEIGHTS[390] / 2, `la scheda arriva nella metà alta: ${state.top}`);
  assert.equal(state.rows, 10, "la tabella è disegnata");
});

check(run, "RIC-31", "le cifre della scheda per età non si confondono con quelle dei conti distributivi", async ({ open }) => {
  for (const lang of ["it", "en"] as const) {
    const page = await open("/ricchezza", { lang, width: 1280, height: HEIGHTS[1280] });
    await openMore(page);
    await openCardDetails(page, "#wealth-eta");
    const text = plain(await page.locator("#wealth-eta").innerText());
    const source =
      lang === "it"
        ? /Fonte: Banca d’Italia, Indagine sui bilanci delle famiglie italiane/
        : /Source: Banca d’Italia, Indagine sui bilanci delle famiglie italiane/;
    assert.match(text, source, `${lang}: la riga della fonte`);
    const twoSources = lang === "it" ? /due misure diverse/ : /two different measures/;
    assert.match(text, twoSources, `${lang}: le due mediane dette di due fonti`);
    // Il resto della pagina parla dei conti distributivi: la mediana dell'indagine non vi compare.
    const outside = plain(
      await page.locator("main").evaluate(main => {
        const copy = main.cloneNode(true);
        if (copy instanceof HTMLElement) copy.querySelector("#wealth-eta")?.remove();
        return copy.textContent ?? "";
      })
    );
    const digits = lang === "it" ? italian(AGE.medianNetWealth, 0) : AGE.medianNetWealth.toLocaleString("en-GB");
    assert.ok(!outside.includes(digits), `${lang}: la mediana dell'indagine (${digits}) resta nella sua scheda`);
  }
});

check(run, "RIC-21", "la frase in cima non promette («Qui puoi vedere…»)", async ({ open }) => {
  for (const lang of ["it", "en"] as const) {
    const page = await open("/ricchezza", { lang });
    const lead = plain(await page.locator("[data-wealth-lead]").innerText());
    assert.doesNotMatch(lead, /Qui puoi|Qui vedi|Qui potrai|scopri|esplora|Here you can|discover|explore/i);
    assert.match(lead, /\d/);
  }
});

check(run, "RIC-22", "fuori dal dettaglio «Altre domande sulla ricchezza» le domande in vista sono tre", async ({ open }) => {
  for (const width of [390, 1280] as const) {
    const page = await open("/ricchezza", { width, height: HEIGHTS[width] });
    const visibleCards = await page
      .locator("main article")
      .evaluateAll(articles => articles.filter(article => article.checkVisibility()).map(article => article.id));
    assert.deepEqual(visibleCards, ["wealth-playground", "wealth-locator", "wealth-distribuzione"], `a ${width} px`);
  }
});

// RIC-23 (era un DIFETTO NOTO, corretto con la #45): lo stesso di RIC-06, a ogni larghezza e nei due temi.
check(
  run,
  "RIC-23",
  "la riga del 10% più ricco non ha una quota diversa dalla risposta della sua scheda, a ogni larghezza e nei due temi, anche con i grafici in ritardo",
  async ({ open }) => {
    for (const width of WIDTHS) {
      for (const theme of ["light", "dark"] as const) {
        const page = await open("/ricchezza", { width, height: HEIGHTS[width], theme, prepare: target => delayRequests(target, isEchartsScript, 800) });
        await page.locator("#wealth-playground .stage-echart svg text").first().waitFor();
        await settle(page);
        const topText = `${italian(WEALTH_TOP, 1)}%`;
        assert.equal(plain(await page.locator(`${WEALTH_TOP_CARD} [data-playground-answer] b`).innerText()), topText, `${width} ${theme}: la risposta`);
        const row = await rowFigure(page, "d10");
        assert.ok(row.startsWith(`${topText} ·`), `${width} ${theme}: ${row}`);
      }
    }
  }
);

// D38 ha spostato «Come pubblicato / Rivalutato a oggi» dalle schede all'apertura della pagina,
// una volta sola, sotto la frase.
check(
  run,
  "RIC-24",
  "«Come pubblicato / Rivalutato a oggi» c'è una volta sola, nell'apertura sotto la frase e in nessuna scheda; niente mazzo né «Una domanda alla volta»",
  async ({ open }) => {
    const page = await open("/ricchezza");
    assert.doesNotMatch(plain(await page.locator("main").innerText()), /Una domanda alla volta/);
    assert.equal(await page.locator("main [data-value-mode='real']").count(), 1, "un commutatore solo nella pagina");
    assert.equal(await page.locator(".section-heading #value-mode-switch [data-value-mode]").count(), 2, "nell'apertura");
    assert.equal(await page.locator("main article .euro-switch, main article [data-value-mode]").count(), 0, "nessun commutatore nelle schede");
    const topControls = await page.evaluate(() => {
      const heading = document.querySelector("main h1")?.getBoundingClientRect().bottom ?? 0;
      const card = document.querySelector("#wealth-playground")?.getBoundingClientRect().top ?? 0;
      return [...document.querySelectorAll("main :is(button, select, [role='tab'], [role='switch'])")]
        .filter(control => {
          const rect = control.getBoundingClientRect();
          return rect.top >= heading && rect.bottom <= card && control.checkVisibility();
        })
        .map(control => control.closest("#value-mode-switch") !== null);
    });
    assert.deepEqual(topControls, [true, true], "fra il titolo e la prima scheda solo i due pulsanti del commutatore");
    assert.equal(await page.locator("main .question-deck, main [role='tablist'], main .scene-deck").count(), 0);
  }
);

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
  const lead = plain(await page.locator("[data-wealth-lead]").innerText());
  assert.match(lead, /patrimonio mediano \(metà delle famiglie ha di meno, metà di più\)/);
  // D38: nella prima scheda la mediana è spiegata nella didascalia, la media fra le cifre dei dettagli.
  const card = page.locator("#wealth-playground");
  assert.match(plain(await card.locator(".card-caption").innerText()), /\(mediana\): metà possiede meno, metà di più/);
  await openCardDetails(page, "#wealth-playground");
  assert.match(
    plain(await card.locator(".playground-readout").innerText()),
    /Media per famiglia, \d{4} [\d.]+ € il totale nazionale diviso per il numero di famiglie/,
    "la media ha la sua spiegazione"
  );
  assert.equal(await card.locator('a.term-link[href="/vocabolario#mediana"]').count(), 1, "la mediana porta all'esempio del vocabolario");
});
