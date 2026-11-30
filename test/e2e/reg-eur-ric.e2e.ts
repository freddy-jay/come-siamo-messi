// I controlli di /regioni (REG), /europa (EUR) e /ricchezza (RIC) di docs/comportamento-atteso.md.
// Le cifre attese si calcolano qui dagli snapshot di public/data/, scritti a mano e non con i
// modelli del sito, così un errore del sito non si copia nel test. Le attese che il documento dice
// «(da confermare)» stanno in toConfirm(); la parte ferma dello stesso codice resta in check().
import assert from "node:assert/strict";
import { assertComposition } from "./composition-geometry.ts";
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
  openAllDetails,
  blockSnapshot,
  settle,
  startE2E,
  toConfirm,
  waitForData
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

// Apre «Dettagli, metodo e fonte» di una scheda leggera (D38), se è chiuso: lì stanno «Tutti gli
// anni ▾», le cifre di contorno, le note, la tabella, il metodo, la fonte e «Condividi».
async function openCardDetails(page: Page, card: string): Promise<void> {
  const details = page.locator(`${card} details.card-details`).first();
  if (await details.evaluate(element => element instanceof HTMLDetailsElement && element.open)) return;
  await details.locator("summary").first().click();
  await settle(page);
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
// /regioni sul modello A2 (consegna in docs/design/developer-handoff, «Regioni»): il residuo per
// abitante dei 21 territori CPT, [entrate − (spese − interessi)] × 1.000.000 ÷ abitanti Eurostat al
// 1° gennaio dello stesso anno, arrotondato all'euro dopo la divisione. Le attese si rifanno qui da
// territorial-accounts.json, senza src/site/regioni-model.ts. Ritirati con il modello A2: REG-02,
// REG-05, REG-06, REG-08, REG-10, REG-11, REG-12, REG-13, REG-16 e REG-17.

const REG_PATH = "/regioni";
const REG_DEFAULT = "01";

interface RegionRow {
  readonly code: string;
  readonly name: string;
  readonly year: number;
  readonly population: number;
  readonly revenue: number;
  readonly spending: number;
  readonly residual: number;
}

// Un territorio in un anno, o null se mancano gli abitanti: nessuna stima.
function regionRow(code: string, year: number): RegionRow | null {
  const region = must(
    territorial.regions.find(item => item.code === code),
    `territorio ${code}`
  );
  const index = territorial.years.indexOf(year);
  const population = region.population[index];
  if (index === -1 || typeof population !== "number") return null;
  const revenue = must(region.revenue.total[index], `entrate ${code} ${year}`);
  const withoutInterest = must(region.spending.total[index], `spese ${code} ${year}`) - must(region.interest[index], `interessi ${code} ${year}`);
  const head = (millions: number): number => Math.round((millions * 1_000_000) / population);
  return {
    code,
    name: region.name,
    year,
    population,
    revenue: head(revenue),
    spending: head(withoutInterest),
    residual: head(revenue - withoutInterest)
  };
}

// L'ultimo anno con gli abitanti di tutti i territori, e il primo.
const REG_FULL_YEARS = territorial.years.filter(year => territorial.regions.every(region => regionRow(region.code, year) !== null));
const REG_YEAR = must(REG_FULL_YEARS.at(-1), "ultimo anno con gli abitanti di tutti");
const REG_FIRST = must(REG_FULL_YEARS[0], "primo anno con gli abitanti di tutti");
const REG_RANKING = territorial.regions
  .map(region => must(regionRow(region.code, REG_YEAR), region.code))
  .sort((a, b) => b.residual - a.residual || a.code.localeCompare(b.code));

function regionHistory(code: string): readonly RegionRow[] {
  return territorial.years.filter(year => year >= REG_FIRST).flatMap(year => regionRow(code, year) ?? []);
}

// «+6.966», «−4.213»: il residuo con il segno, come nelle righe.
const regSigned = (value: number): string => (value === 0 ? "0" : `${value < 0 ? MINUS : "+"}${italian(Math.abs(value), 0)}`);
// «6.966 euro», «−4.213 euro»: dentro una frase.
const regEuros = (value: number): string => `${value < 0 ? MINUS : ""}${italian(Math.abs(value), 0)} euro`;

check(run, "REG-01", "l'h1 è la domanda del menu, con l'occhiello della fonte sopra, in italiano e in inglese", async ({ open }) => {
  for (const lang of ["it", "en"] as const) {
    const page = await open(REG_PATH, { lang });
    const heading = await openerHeading(page);
    assert.equal(
      normalizeText(heading.h1),
      lang === "it" ? "Quali territori versano più di quanto ricevono?" : "Which territories contribute more than they receive?"
    );
    assert.equal((await firstScreen(page)).menuQuestion, normalizeText(heading.h1), `${lang}: la domanda del menu`);
    assert.deepEqual(heading.children.slice(0, 2), ["p.eyebrow", "h1"], `${lang}: l'occhiello subito prima dell'h1`);
    assert.match(normalizeText(heading.eyebrow), /^(Conti Pubblici Territoriali|Territorial Public Accounts) · /, `${lang}: l'occhiello dice la fonte`);
  }
});

check(run, "REG-23", "la prima frase conta i territori con il residuo positivo e dà i due estremi per abitante, già nell'HTML", async ({ open }) => {
  const top = must(REG_RANKING[0], "primo");
  const bottom = must(REG_RANKING.at(-1), "ultimo");
  const above = REG_RANKING.filter(row => row.residual > 0).length;
  const expected = `Nel ${String(REG_YEAR)}, in ${String(above)} territori su 21 le entrate pubbliche attribuite superano le spese senza interessi. Il residuo per abitante, calcolo del portale, va da ${regEuros(top.residual)} (${top.name}) a ${regEuros(bottom.residual)} (${bottom.name}).`;
  const page = await open(REG_PATH);
  assert.equal(plain(await page.locator("#regions-answer").innerText()), expected);
  const staticHtml = await readFile(new URL("../../public/regioni.html", import.meta.url), "utf8");
  const prerendered = must(/<b id="regions-answer" data-lead="regions-lead">([^<]*)<\/b>/.exec(staticHtml)?.[1], "la frase nell'HTML statico");
  assert.equal(plain(prerendered), expected, "la frase dell'HTML è quella dei dati");
});

check(run, "REG-03", "subito dopo la frase il residuo è spiegato come calcolo del portale, con il vocabolario, anche senza JavaScript", async ({ open }) => {
  for (const lang of ["it", "en"] as const) {
    const page = await open(REG_PATH, { lang, javaScript: false });
    const source = page.locator("#regioni .home-source");
    assert.match(plain(await source.innerText()), lang === "it" ? /calcolo del portale/ : /calculation by this portal/);
    assert.equal(await source.locator('a[href$="/vocabolario#residuo-fiscale"]').count(), 1, `${lang}: «residuo fiscale» porta al vocabolario`);
  }
});

check(run, "REG-04", "a 390×844 il primo schermo ha h1 e frase, e prima della frase nessun comando, in italiano e in inglese", async ({ open }) => {
  for (const lang of ["it", "en"] as const) {
    const screen = await firstScreen(await open(REG_PATH, { ...FIRST_SCREEN, lang }));
    assert.deepEqual(screen.controlsBeforeAnswer, [], lang);
    assert.equal(screen.answerInFirstScreen, true, `${lang}: la frase finisce a ${String(screen.answerBottom)} px`);
  }
});

check(run, "REG-24", "in ordine le tre domande, numerate, senza scheda scura e senza «Rivalutato a oggi»", async ({ open }) => {
  const page = await open(REG_PATH, { width: 1280, height: HEIGHTS[1280] });
  assert.deepEqual(await page.locator("main .thread-question").allInnerTexts(), ["Domanda 1 di 3", "Domanda 2 di 3", "Domanda 3 di 3"]);
  assert.deepEqual((await page.locator("main .thread-step > h2").allInnerTexts()).map(plain), ["E nel territorio scelto?", "È sempre stato così?"]);
  assert.deepEqual(await page.locator("main #residuo, main #componenti, main #storia").evaluateAll(nodes => nodes.map(node => node.id)), [
    "residuo",
    "componenti",
    "storia"
  ]);
  assert.equal(await page.locator("main .analysis-card-dark").count(), 0, "nessuna scheda scura");
  assert.equal(await page.getByText("Rivalutato a oggi").count(), 0, "gli euro restano correnti");
});

check(
  run,
  "REG-25",
  "domanda 1: i 21 territori dal residuo per abitante più alto, con il segno, sulla stessa scala, e il limite di lettura fuori dai dettagli",
  async ({ open }) => {
    const page = await open(REG_PATH, { width: 1280, height: HEIGHTS[1280] });
    const card = page.locator("#residuo");
    assert.deepEqual(
      (await card.locator(".gap-row-name").allInnerTexts()).map(plain),
      REG_RANKING.map(row => row.name)
    );
    assert.deepEqual(
      (await card.locator(".gap-row-figure").allInnerTexts()).map(plain),
      REG_RANKING.map(row => regSigned(row.residual))
    );
    assert.equal(plain(await card.locator(".playground-answer b").innerText()), `${regSigned(must(REG_RANKING[0], "primo").residual)} €`);
    const callout = plain(await card.locator(".card-callout").innerText());
    assert.match(callout, /non dice quanto pagano e ricevono i residenti/);
    assert.match(callout, /quanto passa fra regioni/);
    assert.match(callout, /come funzionano i servizi/);
    // Una sola scala: la mezza barra di ogni riga è il valore sul limite scritto in cima.
    const limit = Math.abs(parseItalian(await card.locator(".gap-scale-ticks > span").last().innerText()));
    const halves = await card.locator(".gap-row-track").evaluateAll(tracks =>
      tracks.map(track => {
        const [left, right] = [...track.children].map(
          half => (half.firstElementChild?.getBoundingClientRect().width ?? 0) / half.getBoundingClientRect().width
        );
        return (right ?? 0) - (left ?? 0);
      })
    );
    halves.forEach((share, index) => {
      const row = must(REG_RANKING[index], `riga ${String(index)}`);
      assert.ok(Math.abs(share - row.residual / limit) < 0.02, `${row.name}: ${share.toFixed(3)} contro ${(row.residual / limit).toFixed(3)}`);
    });
  }
);

check(run, "REG-07", "a 390 px tutti i 21 nomi e i 21 valori della classifica sono scritti, col meno vero", async ({ open }) => {
  const page = await open(REG_PATH, FIRST_SCREEN);
  const card = page.locator("#residuo");
  const names = (await card.locator(".gap-row-name").allInnerTexts()).map(plain);
  const figures = (await card.locator(".gap-row-figure").allInnerTexts()).map(plain);
  assert.equal(names.length, 21);
  assert.equal(figures.length, 21);
  assert.ok(
    figures.every(figure => /^[+−]?\d/.test(figure) && !figure.includes("-")),
    figures.join(" ")
  );
  assert.equal((await horizontalOverflow(page)).overflows, false);
});

// Ogni territorio, scelto dal menu in italiano e in inglese: risposta, barre, titoli, storia, tabelle,
// file e indirizzo seguono insieme, e la scala delle due barre non cambia.
check(run, "REG-26", "scegliere ognuno dei 21 territori aggiorna insieme risposta, barre, storia, tabelle, file e indirizzo", async ({ open }) => {
  for (const lang of ["it", "en"] as const) {
    const page = await open(REG_PATH, { width: 1280, height: HEIGHTS[1280], lang });
    await openAllDetails(page);
    const select = page.locator("#regions-territory");
    assert.equal(await select.isDisabled(), false, `${lang}: il menu si accende con i dati`);
    const scale = plain(await page.locator('#componenti [data-lead="regions-territory-scale-high"]').innerText());
    for (const region of territorial.regions) {
      const row = must(regionRow(region.code, REG_YEAR), region.code);
      await select.selectOption(region.code);
      await settle(page);
      const where = `${lang} ${region.code}`;
      assert.ok(plain(await page.locator('[data-lead="regions-territory-label"]').innerText()).includes(region.name), `${where}: la risposta`);
      const figures = (await page.locator("#componenti .bar-row-figure").allInnerTexts()).map(text => Math.abs(parseItalian(text.replace(/,/g, "."))));
      assert.deepEqual(figures, [row.revenue, row.spending], `${where}: entrate e spese per abitante`);
      assert.equal(plain(await page.locator('#componenti [data-lead="regions-territory-scale-high"]').innerText()), scale, `${where}: la scala non cambia`);
      assert.ok(plain(await page.locator('[data-lead="regions-history-title"]').innerText()).includes(region.name), `${where}: la storia`);
      assert.equal(await page.locator('[data-regions-table="history"] tbody tr').count(), regionHistory(region.code).length, `${where}: la tabella`);
      assert.ok(
        plain(
          await page.locator('[data-regions-table="territory"] caption, [data-regions-table="territory"] .scroll-table-caption').first().innerText()
        ).includes(region.name)
      );
      const file = page.locator('#storia a[data-regions-csv="territory"]');
      assert.equal(await file.getAttribute("download"), `regioni-${region.code}.csv`, `${where}: il file`);
      const csv = decodeURIComponent(must(await file.getAttribute("href"), "indirizzo del file").replace(/^data:text\/csv;charset=utf-8,/, "")).trim();
      assert.ok(must(csv.split("\n").at(-1), "ultima riga").endsWith(`,${String(row.residual)}`), `${where}: il file ha il residuo`);
      const url = new URL(page.url());
      assert.equal(url.searchParams.get("regione"), region.code === REG_DEFAULT ? null : region.code, `${where}: l'indirizzo`);
    }
  }
});

check(run, "REG-27", "un link con ?regione= riapre il territorio; un codice ignoto torna al Piemonte e sparisce dall'indirizzo", async ({ open }) => {
  const page = await open(`${REG_PATH}?regione=22`);
  assert.equal(await page.locator("#regions-territory").inputValue(), "22");
  assert.ok(plain(await page.locator('[data-lead="regions-territory-label"]').innerText()).includes("Bolzano"));
  for (const asked of ["04", "99"]) {
    const unknown = await open(`${REG_PATH}?regione=${asked}`);
    assert.equal(await unknown.locator("#regions-territory").inputValue(), REG_DEFAULT, `?regione=${asked}`);
    assert.equal(new URL(unknown.url()).searchParams.has("regione"), false, `?regione=${asked} sparisce`);
    assert.deepEqual(await consoleErrors(unknown), []);
  }
});

check(
  run,
  "REG-28",
  "domanda 3: la storia parte dallo stesso anno per tutti, segue il territorio e il grafico e la tabella dicono le stesse cifre",
  async ({ open }) => {
    const page = await open(`${REG_PATH}?regione=19`, { width: 1280, height: HEIGHTS[1280] });
    await openAllDetails(page);
    const history = regionHistory("19");
    assert.equal(must(history[0], "primo anno").year, REG_FIRST);
    const rows = await page
      .locator('[data-regions-table="history"] tbody tr')
      .evaluateAll(trs => trs.map(tr => [...tr.children].map(cell => cell.textContent.trim())));
    assert.deepEqual(
      rows.map(cells => [Number(cells[0]), cells.at(-1)]),
      [...history].reverse().map(row => [row.year, regSigned(row.residual)])
    );
    assert.equal(plain(await page.locator("#storia .playground-answer b").innerText()), `${regSigned(must(history.at(-1), "ultimo").residual)} €`);
    await page.locator("#regions-history-chart svg, #regions-history-chart canvas").first().waitFor();
  }
);

check(run, "REG-29", "i link della pagina di prima portano alla domanda giusta, senza i parametri di prima", async ({ open }) => {
  const page = await open(`${REG_PATH}?anno=2010&misura=total#regions-history`);
  await settleScroll(page);
  const url = new URL(page.url());
  assert.equal(url.hash, "#storia");
  assert.equal(url.searchParams.has("anno") || url.searchParams.has("misura"), false);
});

check(run, "REG-09", "la didascalia della classifica rimanda al Lazio; nei dettagli la regola della guida CPT, con il paragrafo 5.1", async ({ open }) => {
  const page = await open(REG_PATH);
  assert.match(
    plain(await page.locator("#residuo > .card-caption, #residuo > .step-visual > .card-caption").innerText()),
    /Il Lazio conta anche la spesa dei ministeri con sede a Roma: vedi Dettagli\.$/
  );
  const link = page.locator('#residuo-dettagli a[href*="guida-ai-conti-pubblici-territoriali-cpt.pdf#page=91"]');
  assert.equal(await link.count(), 1);
  assert.equal(await link.getAttribute("target"), "_blank");
});

check(run, "REG-14", "le tabelle dei dettagli scorrono dentro il loro riquadro, senza allargare la pagina", async ({ open }) => {
  const page = await open(REG_PATH, FIRST_SCREEN);
  await openAllDetails(page);
  assert.equal((await horizontalOverflow(page)).overflows, false);
  assert.ok((await page.locator("#residuo .card-table").count()) === 1);
});

check(run, "REG-15", "i dettagli della classifica dicono la formula e il paragrafo 5.3 della guida CPT", async ({ open }) => {
  const page = await open(REG_PATH);
  await openAllDetails(page);
  const text = plain(await page.locator("#residuo-dettagli").innerText());
  assert.match(text, /\[entrate CPT − \(spese CPT − interessi CPT\)\]/);
  assert.match(text, /5\.3/);
});

check(run, "REG-18", "non c'è «← Tutte le regioni» né un mazzo di schede", async ({ open }) => {
  const page = await open(REG_PATH);
  assert.equal(await page.getByText("Tutte le regioni").count(), 0);
  assert.equal(await page.locator('main [role="tablist"], main .question-deck').count(), 0);
});

check(run, "REG-19", "il menu del territorio sta dopo la classifica, non prima", async ({ open }) => {
  const page = await open(REG_PATH);
  const after = await page.evaluate(() => {
    const ranking = document.querySelector("#residuo .gap-rows");
    const menu = document.querySelector("#regions-territory");
    return ranking !== null && menu !== null && (ranking.compareDocumentPosition(menu) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
  });
  assert.equal(after, true);
});

check(run, "REG-20", "nessuna percentuale del residuo, che cambia segno", async ({ open }) => {
  const page = await open(REG_PATH);
  await openAllDetails(page);
  for (const selector of ["#residuo", "#componenti", "#storia"])
    assert.doesNotMatch(plain(await page.locator(selector).innerText()), /residuo[^.]{0,40}\d+(,\d+)?\s?%/i, selector);
});

check(run, "REG-21", "nella classifica a 390 px nessun nome e nessun valore manca, in italiano e in inglese", async ({ open }) => {
  for (const lang of ["it", "en"] as const) {
    const page = await open(REG_PATH, { ...FIRST_SCREEN, lang });
    const empty = await page
      .locator("#residuo .gap-row")
      .evaluateAll(
        rows => rows.filter(row => !row.querySelector(".gap-row-name")?.textContent.trim() || !row.querySelector(".gap-row-figure")?.textContent.trim()).length
      );
    assert.equal(empty, 0, lang);
  }
});

check(run, "REG-22", "nessuna frase dice quanto pesa l'effetto delle sedi centrali sul Lazio", async ({ open }) => {
  const page = await open(REG_PATH);
  await openAllDetails(page);
  assert.doesNotMatch(plain(await page.locator("main").innerText()), /(?:vale|pesa|pari a|circa)[^.]{0,60}(?:sedi centrali|ministeri)[^.]{0,60}\d/i);
});

// ─── EUR: /europa ────────────────────────────────────────────────────────────────────────────
// /europa sul modello A2 (consegna in docs/design/developer-handoff, «Europa»): la spesa delle
// amministrazioni pubbliche in % del PIL (Eurostat gov_10a_exp, TE e COFOG). Le attese si rifanno qui
// da europe.json, senza src/site/europe-page-model.ts. Ritirati con il modello A2: EUR-02, EUR-05…14,
// EUR-15 (le scelte nell'indirizzo), EUR-19, EUR-20, EUR-22…25.

const EUR_PATH = "/europa";
const EU27 = "EU27_2020";
const COUNTRY_CODES: readonly string[] = Object.keys(europe.geographies).filter(code => code !== EU27 && code !== "EA21");
const COFOG = ["GF01", "GF02", "GF03", "GF04", "GF05", "GF06", "GF07", "GF08", "GF09", "GF10"] as const;
type Cofog = (typeof COFOG)[number];

function totalShare(geo: string, year: number): number | null {
  const value = europe.series.TOTAL?.PC_GDP?.[geo]?.[String(year)]?.value;
  return value === undefined || value === null || !Number.isFinite(value) ? null : value;
}

function cofogShare(code: Cofog, geo: string, year: number): number | null {
  const value = europe.series[code]?.PC_GDP?.[geo]?.[String(year)]?.value;
  return value === undefined || value === null || !Number.isFinite(value) ? null : value;
}

// Il nome di un paese in italiano: «EL» è la Grecia, ISO la scrive GR.
function countryName(code: string): string {
  return must(new Intl.DisplayNames("it", { type: "region" }).of(code === "EL" ? "GR" : code), `nome di ${code}`);
}

const tenths = (value: number): number => Math.round(value * 10) / 10;
const eurPercent = (value: number): string => `${italian(value, 1)}%`;
// L'articolo davanti a una percentuale segue la pronuncia del numero: «il 50,4%», «l’8,0%», «lo 0,5%».
function eurThe(value: number): string {
  const whole = Math.floor(tenths(Math.abs(value)));
  const elided = whole === 1 || whole === 8 || whole === 11 || (whole >= 80 && whole <= 89);
  return `${whole === 0 ? "lo " : elided ? "l’" : "il "}${eurPercent(value)}`;
}

// L'ultimo anno che hanno tutti i 27 paesi e l'UE-27.
const EUR_YEAR = ((): number => {
  for (let year = 2030; year >= 2000; year -= 1) if ([...COUNTRY_CODES, EU27].every(geo => totalShare(geo, year) !== null)) return year;
  throw new E2EError("Nessun anno comune della spesa totale");
})();
const EUR_ITALY = must(totalShare("IT", EUR_YEAR), "spesa italiana");
const EUR_EU = must(totalShare(EU27, EUR_YEAR), "spesa UE-27");
const EUR_RANKING = COUNTRY_CODES.map(geo => ({ geo, value: must(totalShare(geo, EUR_YEAR), geo) })).sort(
  (a, b) => b.value - a.value || a.geo.localeCompare(b.geo)
);

// L'ultimo anno in cui l'Italia e l'UE-27 hanno tutte e dieci le voci, e le differenze sulle cifre pubblicate.
const EUR_COFOG_YEAR = ((): number => {
  for (let year = 2030; year >= 2000; year -= 1)
    if (COFOG.every(code => cofogShare(code, "IT", year) !== null && cofogShare(code, EU27, year) !== null)) return year;
  throw new E2EError("Nessun anno con tutte le voci COFOG");
})();
const EUR_GAPS = COFOG.map(code => ({
  code,
  gap: tenths(must(cofogShare(code, "IT", EUR_COFOG_YEAR), code) - must(cofogShare(code, EU27, EUR_COFOG_YEAR), code))
}));

// «+1,8 punti», «−0,7 punti», «±0,0 punti».
const eurPoints = (value: number): string => `${value > 0 ? "+" : value < 0 ? MINUS : "±"}${italian(Math.abs(value), 1)} punti`;

check(run, "EUR-01", "l'h1 è la domanda del menu, con l'occhiello della fonte sopra, in italiano e in inglese", async ({ open }) => {
  for (const lang of ["it", "en"] as const) {
    const page = await open(EUR_PATH, { lang });
    const heading = await openerHeading(page);
    assert.equal(
      normalizeText(heading.h1),
      lang === "it" ? "La spesa pubblica italiana è più alta che negli altri paesi UE?" : "Is Italian public spending higher than in other EU countries?"
    );
    assert.equal((await firstScreen(page)).menuQuestion, normalizeText(heading.h1), `${lang}: la domanda del menu`);
    assert.deepEqual(heading.children.slice(0, 2), ["p.eyebrow", "h1"], `${lang}: l'occhiello subito prima dell'h1`);
    assert.match(normalizeText(heading.eyebrow), /^Eurostat · /, `${lang}: l'occhiello dice la fonte`);
  }
});

check(run, "EUR-26", "la prima frase dà la spesa pubblica dell'Italia e dell'UE-27 nello stesso anno, con il PIL sciolto, già nell'HTML", async ({ open }) => {
  const expected = `Nel ${String(EUR_YEAR)} la spesa delle amministrazioni pubbliche era ${eurThe(EUR_ITALY)} del prodotto interno lordo (PIL) in Italia e ${eurThe(EUR_EU)} nell’UE-27. Stesso anno e stessa definizione per tutti i paesi.`;
  const page = await open(EUR_PATH);
  assert.equal(plain(await page.locator("#europa-intro-answer").innerText()), expected);
  const staticHtml = await readFile(new URL("../../public/europa.html", import.meta.url), "utf8");
  const prerendered = must(/<b id="europa-intro-answer" data-lead="eu-lead">([^<]*)<\/b>/.exec(staticHtml)?.[1], "la frase nell'HTML statico");
  assert.equal(plain(prerendered), plain(await page.locator("#europa-intro-answer").innerText()), "la frase dell'HTML è quella dei dati");
});

check(run, "EUR-03", "a 390×844 il primo schermo ha h1 e frase, e prima della frase nessun comando", async ({ open }) => {
  const screen = await firstScreen(await open(EUR_PATH, FIRST_SCREEN));
  assert.deepEqual(screen.controlsBeforeAnswer, []);
  assert.equal(screen.answerInFirstScreen, true);
});

check(run, "EUR-04", "in inglese a 390 px la risposta sta nella prima schermata", async ({ open }) => {
  const screen = await firstScreen(await open(EUR_PATH, { ...FIRST_SCREEN, lang: "en" }));
  assert.equal(screen.answerInFirstScreen, true, `la frase finisce a ${String(screen.answerBottom)} px`);
});

check(run, "EUR-27", "in ordine le tre domande, numerate, senza scheda scura, poi «Continua» e le altre domande del gruppo", async ({ open }) => {
  const page = await open(EUR_PATH, { width: 1280, height: HEIGHTS[1280] });
  const order = ["#europa-intro-answer", "#spesa-ue", "#storia", "#funzioni", ".related-questions"];
  const positions = await page.evaluate(selectors => {
    const nodes = selectors.map(selector => document.querySelector(selector));
    return nodes.map((node, index) => {
      const next = nodes[index + 1];
      if (node === null) return "manca";
      if (next === undefined) return "ultimo";
      if (next === null) return "manca il successivo";
      return node.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING ? "prima" : "dopo";
    });
  }, order);
  assert.deepEqual(positions, [...order.slice(0, -1).map(() => "prima"), "ultimo"]);
  assert.deepEqual(await page.locator("main .thread-question").allInnerTexts(), ["Domanda 1 di 3", "Domanda 2 di 3", "Domanda 3 di 3"]);
  assert.deepEqual((await page.locator("main .thread-step > h2").allInnerTexts()).map(plain), [
    "È sempre stato così?",
    "In quali voci si concentra la differenza?"
  ]);
  assert.equal(await page.locator("main .analysis-card-dark").count(), 0, "nessuna scheda scura");
});

check(
  run,
  "EUR-28",
  "domanda 1: la quota italiana, otto righe dichiarate (sette paesi e l'UE-27) su una scala da zero, il limite di lettura visibile, i 27 in tabella",
  async ({ open }) => {
    const page = await open(EUR_PATH, { width: 1280, height: HEIGHTS[1280] });
    const card = page.locator("#spesa-ue");
    assert.equal(plain(await card.locator(".playground-answer b").innerText()), eurPercent(EUR_ITALY));
    assert.ok(plain(await card.locator(".playground-answer span").innerText()).endsWith(String(EUR_YEAR)));
    const higher = EUR_RANKING.filter(row => row.value > EUR_ITALY).length;
    assert.match(
      plain(await card.locator(".playground-answer small").innerText()),
      new RegExp(`punti percentuali (sopra|sotto)\\. ${String(higher)} degli altri 26 paesi`)
    );
    const names = (await card.locator(".bar-row-name").allInnerTexts()).map(plain);
    assert.equal(names.length, 8, "otto righe");
    for (const name of [
      "Italia",
      "UE-27",
      "Francia",
      "Germania",
      "Spagna",
      countryName(must(EUR_RANKING[0], "primo").geo),
      countryName(must(EUR_RANKING.at(-1), "ultimo").geo)
    ])
      assert.ok(names.includes(name), `${name} fra le righe`);
    assert.match(plain(await card.locator(".chart-panel h3").innerText()), /7 paesi su 27 e l’UE-27$/, "la selezione è nel titolo");
    assert.match(plain(await card.locator(".bar-reference-note").innerText()), /Tutti i 27 paesi sono nella tabella/);
    assert.equal(await card.locator(".bar-row-bar.is-answer").count(), 1, "una barra sola in primario");
    assert.equal(await card.locator(".bar-row-bar.is-aggregate").count(), 1, "l'UE-27 a righe");
    // Le barre partono da zero, sulla stessa scala: la larghezza è il valore sul limite scritto sotto.
    const limit = Number(
      plain(await card.locator(".bar-scale > span").last().innerText())
        .split("%")[0]
        ?.replace(",", ".")
    );
    assert.ok(EUR_RANKING.every(row => row.value <= limit) && EUR_EU <= limit, `la scala (${String(limit)}) contiene tutti`);
    const shares = await card
      .locator(".bar-row-track")
      .evaluateAll(tracks => tracks.map(track => (track.firstElementChild?.getBoundingClientRect().width ?? 0) / track.getBoundingClientRect().width));
    const figures = (await card.locator(".bar-row-figure").allInnerTexts()).map(text => Number(plain(text).split("%")[0]?.replace(",", ".")));
    shares.forEach((share, index) => {
      assert.ok(Math.abs(share - must(figures[index], "cifra") / limit) < 0.01, `riga ${String(index + 1)}: ${share.toFixed(3)}`);
    });
    const callout = card.locator(".card-callout");
    assert.equal(await callout.isVisible(), true, "il limite di lettura si vede senza aprire nulla");
    const scope = plain(await callout.innerText());
    assert.match(scope, /Stato, regioni, comuni ed enti di previdenza insieme/);
    assert.match(scope, /bilancio dello Stato.*regole diverse.*solo una parte/);
    await openCardDetails(page, "#spesa-ue");
    assert.equal(await card.locator('[data-europe-table="countries"] tbody tr').count(), 28, "i 27 paesi e, in fondo, l'UE-27");
  }
);

check(
  run,
  "EUR-30",
  "domanda 2: gli anni sopra l'UE-27 contati dove ci sono tutti e due i dati; la linea dell'UE-27 comincia dove comincia il suo dato",
  async ({ open }) => {
    const years = Object.keys(europe.series.TOTAL?.PC_GDP?.["IT"] ?? {})
      .map(Number)
      .sort((a, b) => a - b);
    const both = years.filter(year => totalShare("IT", year) !== null && totalShare(EU27, year) !== null);
    const above = both.filter(year => must(totalShare("IT", year), "IT") > must(totalShare(EU27, year), "UE")).length;
    const page = await open(EUR_PATH, { width: 1280, height: HEIGHTS[1280] });
    const card = page.locator("#storia");
    assert.equal(plain(await card.locator(".playground-answer b").innerText()), `${String(above)} su ${String(both.length)}`);
    await page.locator("#europe-history-chart svg").waitFor();
    const lines = await page.evaluate(() => {
      const library: unknown = Reflect.get(window, "echarts");
      const node = document.getElementById("europe-history-chart");
      if (
        node === null ||
        typeof library !== "object" ||
        library === null ||
        !("getInstanceByDom" in library) ||
        typeof library.getInstanceByDom !== "function"
      )
        return [];
      const instance: unknown = Reflect.apply(library.getInstanceByDom, library, [node]);
      if (typeof instance !== "object" || instance === null || !("getOption" in instance) || typeof instance.getOption !== "function") return [];
      const option: unknown = Reflect.apply(instance.getOption, instance, []);
      const series: unknown = typeof option === "object" && option !== null && "series" in option ? option.series : null;
      if (!Array.isArray(series)) return [];
      return series.map((item: unknown) => {
        const id = typeof item === "object" && item !== null && "id" in item ? String(item.id) : "";
        const raw: unknown = typeof item === "object" && item !== null && "data" in item ? item.data : [];
        return { id, data: Array.isArray(raw) ? raw.map((value: unknown) => (typeof value === "number" ? value : null)) : [] };
      });
    });
    const byId = new Map(lines.map(line => [line.id, line.data]));
    assert.deepEqual(
      byId.get("IT"),
      years.map(year => totalShare("IT", year))
    );
    assert.deepEqual(
      byId.get(EU27),
      years.map(year => totalShare(EU27, year)),
      "la linea dell'UE-27 ha i suoi buchi, non zeri"
    );
    await card.locator(".chart-panel > details.card-details > summary").click();
    assert.equal(await card.locator('[data-europe-table="history"] tbody tr').count(), years.length, "un anno per riga, tutti");
  }
);

check(
  run,
  "EUR-29",
  "domanda 3: Italia meno UE-27 per voce, otto differenze su una scala con lo zero al centro, la stessa per tutte le righe; le dieci in tabella",
  async ({ open }) => {
    const page = await open(EUR_PATH, { width: 1280, height: HEIGHTS[1280] });
    const card = page.locator("#funzioni");
    const largest = Math.max(...EUR_GAPS.map(row => Math.abs(row.gap)));
    assert.equal(Math.abs(parseItalian(await card.locator(".playground-answer b").innerText())), largest, "la risposta è la differenza più grande");
    const figures = (await card.locator(".gap-row-figure").allInnerTexts()).map(plain);
    assert.equal(figures.length, 8);
    const sizes = [...EUR_GAPS].sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap));
    const smallest = Math.abs(must(sizes[7], "ottava").gap);
    for (const figure of figures) assert.match(figure, /^[+−±]\d+,\d punti$/, figure);
    assert.ok(
      figures.every(figure => Math.abs(parseItalian(figure)) >= smallest),
      "le otto più grandi in valore assoluto"
    );
    const values = figures.map(parseItalian);
    assert.deepEqual(
      values,
      [...values].sort((a, b) => b - a),
      "dalla differenza più alta"
    );
    const limit = Number(
      plain(await card.locator('[data-lead="eu-functions-scale-high"]').innerText())
        .replace("+", "")
        .replace(",", ".")
    );
    const measured = await card.locator(".gap-row").evaluateAll(rows =>
      rows.map(row => {
        const halves = [...row.querySelectorAll(".gap-row-half")];
        const bars = halves.map(half => half.querySelector(".gap-row-bar")?.getBoundingClientRect().width ?? 0);
        return { half: halves[0]?.getBoundingClientRect().width ?? 0, left: bars[0] ?? 0, right: bars[1] ?? 0 };
      })
    );
    measured.forEach((row, index) => {
      const value = must(values[index], "valore");
      assert.equal(value < 0 ? row.right : row.left, 0, `${String(value)}: una mezza barra sola, dal lato del segno`);
      assert.ok(Math.abs(Math.max(row.left, row.right) - (Math.abs(value) / limit) * row.half) <= 1.5, `${String(value)} sulla scala ±${String(limit)}`);
    });
    assert.match(plain(await card.locator(".bar-reference-note").innerText()), /A sinistra dello zero/);
    await openCardDetails(page, "#funzioni");
    const rows = card.locator('[data-europe-table="functions"] tbody tr');
    assert.equal(await rows.count(), 10, "tutte e dieci le voci");
    const cells = (await rows.first().locator("td").allInnerTexts()).map(plain);
    assert.equal(cells.at(-1), eurPoints(Math.max(...EUR_GAPS.map(row => row.gap))));
  }
);

check(
  run,
  "EUR-31",
  "i link della pagina di prima (#europa-spesa, ?voce=, #europe-comparison) portano alle domande nuove, senza parametri",
  async ({ open }) => {
    for (const [address, hash] of [
      [`${EUR_PATH}#europa-spesa`, "#funzioni"],
      [`${EUR_PATH}?voce=GF07&misura=perCapita`, "#funzioni"],
      [`${EUR_PATH}?voce=debt&anno=2020`, "#spesa-ue"],
      [`${EUR_PATH}#europe-comparison`, "#spesa-ue"]
    ] as const) {
      const page = await open(address, { width: 1280, height: HEIGHTS[1280] });
      await settle(page);
      const url = new URL(page.url());
      assert.equal(url.search, "", `${address}: i parametri di prima si tolgono`);
      assert.equal(url.hash, hash, address);
    }
  }
);

check(run, "EUR-16", "le cifre hanno il formato del sito, col meno vero", async ({ open }) => {
  const page = await open(EUR_PATH);
  const texts = (await textsOf(page.locator("main :is(.playground-answer, .bar-rows, .gap-rows, .bar-scale)"))).map(plain);
  const wrong = texts.filter(text => /(?<![\w.])-\d/.test(text) || /\d\.\d%/.test(text));
  assert.deepEqual(wrong, [], "nessun trattino al posto del meno, la virgola decimale");
  assert.ok(
    texts.some(text => text.includes(MINUS)),
    "le voci sotto l’UE-27 hanno il meno vero"
  );
});

check(run, "EUR-17", "fra l'h1 e la risposta non ci sono schede di argomento né comandi", async ({ open }) => {
  const page = await open(EUR_PATH);
  const before = await page.evaluate(() => {
    const lead = document.querySelector("#europa-intro-answer");
    if (lead === null) return null;
    return [...document.querySelectorAll("main :is(button, select, input, summary, [role='tab'])")]
      .filter(control => Boolean(control.compareDocumentPosition(lead) & Node.DOCUMENT_POSITION_FOLLOWING))
      .map(control => control.tagName);
  });
  assert.deepEqual(before, []);
});

check(run, "EUR-18", "il nome dell'Italia ha lo stesso peso degli altri paesi", async ({ open }) => {
  const page = await open(EUR_PATH);
  const weights = await page.locator("#spesa-ue .bar-row-name").evaluateAll(names => names.map(name => getComputedStyle(name).fontWeight));
  assert.equal(new Set(weights).size, 1, `pesi: ${weights.join(", ")}`);
});

check(run, "EUR-21", "«primo» non vale «migliore»: nessuna classifica di merito, nessuna causa; a 390 px nessuno scorrimento di lato", async ({ open }) => {
  const page = await open(EUR_PATH, FIRST_SCREEN);
  await openAllDetails(page);
  const text = plain(await page.locator("main").innerText());
  assert.doesNotMatch(text, /perché|per colpa|grazie a|covid|pandemi|crisi|miglior[ei] (?:paese|paesi)|peggior[ei] (?:paese|paesi)/i);
  assert.match(text, /la prima è la più alta, non la migliore/);
  const overflow = await horizontalOverflow(page, { openAllDetails: true });
  assert.equal(overflow.overflows, false, `a 390 px nessuno scorrimento di lato: ${overflow.offenders.join("; ")}`);
});

// ─── RIC: /ricchezza ─────────────────────────────────────────────────────────────────────────
// /ricchezza sul modello A2 (consegna in docs/design/developer-handoff, «Ricchezza»): la mediana del
// patrimonio netto, la mediana dal 2010, la quota del 10% più ricco e la ricerca dell'intervallo fra le
// soglie pubblicate, senza percentile interpolato. Le attese si rifanno qui da wealth.json, senza
// src/site/wealth-model.ts. Ritirati con il modello A2: RIC-05, RIC-07, RIC-08, RIC-09, RIC-12…RIC-18,
// RIC-20, RIC-22…RIC-25.

const WEALTH_PATH = "/ricchezza";
const WEALTH_LATEST = must(
  [...wealth.series].reverse().find(row => row.medianWealth !== null),
  "ultimo periodo con la mediana"
);
const WEALTH_YEAR = WEALTH_LATEST.year;
const WEALTH_MEDIAN = must(WEALTH_LATEST.medianWealth, "mediana");
const WEALTH_MEAN = must(WEALTH_LATEST.meanWealth, "media");
const WEALTH_THRESHOLDS = must(wealth.thresholds.at(-1), "soglie");
const WEALTH_FIRST = must(
  wealth.series.find(row => row.medianWealth !== null),
  "primo anno con la mediana"
);
const WEALTH_TOP = must(WEALTH_LATEST.top10Share, "quota del 10% più ricco");
const WEALTH_BOTTOM = must(WEALTH_LATEST.bottom50Share, "quota della metà meno ricca");

function euros(value: number): string {
  return `${value < 0 ? MINUS : ""}${italian(Math.abs(value), 0)} €`;
}

// Il periodo della frase in cima: «Nel primo trimestre 2026» se l'ultimo anno si ferma prima del quarto.
const QUARTER_WORDS: Readonly<Record<number, string>> = { 1: "primo", 2: "secondo", 3: "terzo" };
const WEALTH_QUARTER = wealth.coverage.latestQuarter === null ? undefined : QUARTER_WORDS[wealth.coverage.latestQuarter];
const WEALTH_PERIOD =
  WEALTH_YEAR === wealth.coverage.latestYear && WEALTH_QUARTER !== undefined ? `Nel ${WEALTH_QUARTER} trimestre ${WEALTH_YEAR}` : `A fine ${WEALTH_YEAR}`;
const WEALTH_LEAD = `${WEALTH_PERIOD}, metà delle famiglie italiane aveva un patrimonio netto fino a ${italian(WEALTH_MEDIAN, 0)} euro, l’altra metà da lì in su.`;

// Scrive un patrimonio nel campo della quarta domanda e legge il risultato, dopo la pausa della scrittura.
async function typeWealth(page: Page, text: string): Promise<string> {
  const input = page.locator("#wealth-amount");
  await input.fill(text);
  await input.press("Enter");
  await settle(page);
  return plain(await page.locator("#wealth-search-result").innerText());
}

check(run, "RIC-01", "l'h1 è la domanda, in italiano e in inglese", async ({ open }) => {
  for (const lang of ["it", "en"] as const) {
    const page = await open(WEALTH_PATH, { lang });
    assert.equal(
      await visibleText(page.locator("main h1")),
      lang === "it" ? "Quanto possiede una famiglia italiana?" : "How much does an Italian household own?"
    );
  }
});

check(run, "RIC-02", "la prima frase dice la mediana del patrimonio netto, con il periodo, già nell'HTML", async ({ open }) => {
  const page = await open(WEALTH_PATH);
  assert.equal(plain(await page.locator("#ricchezza-intro-answer").innerText()), WEALTH_LEAD);
  assert.equal(plain(await page.locator('#mediana [data-lead="wealth-median-value"]').innerText()), euros(WEALTH_MEDIAN));
  assert.equal(plain(await page.locator('[data-lead="wealth-threshold-p50"]').innerText()), euros(WEALTH_THRESHOLDS.p50), "la soglia p50 è la stessa mediana");
  assert.equal(WEALTH_THRESHOLDS.p50, WEALTH_MEDIAN);
});

check(
  run,
  "RIC-03",
  "h1 e frase prima di ogni comando; nessun «Come pubblicato / Rivalutato a oggi»; la cifra della prima domanda sta sopra le barre",
  async ({ open }) => {
    const page = await open(WEALTH_PATH);
    assert.equal(await page.locator("#value-mode-switch, [data-value-mode]").count(), 0, "la pagina non rivaluta");
    const order = await page.evaluate(() => {
      const top = (selector: string): number => document.querySelector(selector)?.getBoundingClientRect().top ?? -1;
      const firstControl = document.querySelector("main :is(button, select, input):not([type=hidden])");
      return {
        h1: top("main h1"),
        lead: top("#ricchezza-intro-answer"),
        figure: top('#mediana [data-lead="wealth-median-value"]'),
        bars: top("#mediana .bar-rows"),
        control: firstControl?.getBoundingClientRect().top ?? Number.POSITIVE_INFINITY
      };
    });
    assert.ok(order.h1 < order.lead && order.lead < order.control, JSON.stringify(order));
    assert.ok(order.figure < order.bars, "la cifra prima delle barre");
  }
);

check(run, "RIC-04", "cinque domande in ordine, «Domanda n di 5», senza dettaglio «Altre domande» né scheda scura; in fondo «Continua»", async ({ open }) => {
  const page = await open(WEALTH_PATH);
  const ids = await page.locator("main :is(#mediana, .thread-step)").evaluateAll(nodes => nodes.map(node => node.id));
  assert.deepEqual(ids, ["mediana", "storia", "concentrazione", "composizione", "soglie"]);
  assert.deepEqual(
    (await textsOf(page.locator("main .thread-question"))).map(text => plain(text)),
    ["Domanda 1 di 5", "Domanda 2 di 5", "Domanda 3 di 5", "Domanda 4 di 5", "Domanda 5 di 5"]
  );
  assert.deepEqual(
    (await textsOf(page.locator("main .thread-step > h2"))).map(text => plain(text)),
    [
      "È più o meno che nel 2010?",
      "Quanto patrimonio ha il 10% più ricco?",
      "Di che cosa è fatto il patrimonio delle famiglie?",
      "E la tua famiglia, dove si colloca?"
    ]
  );
  assert.equal(await page.locator("main details.page-detail, main .analysis-card-dark").count(), 0);
  assert.equal(await page.locator("p.next-chapter a").getAttribute("href"), "/debito-pubblico");
});

check(run, "RIC-06", "la quota del 10% più ricco è la stessa nella risposta e nella sua riga; le tre righe sommano 100", async ({ open }) => {
  const page = await open(WEALTH_PATH);
  const answer = plain(await page.locator('[data-lead="wealth-top-value"]').innerText());
  assert.equal(answer, `${italian(WEALTH_TOP, 1)}%`);
  assert.equal(plain(await page.locator('[data-lead="wealth-share-top"]').innerText()), answer);
  const middle = Math.round((100 - WEALTH_TOP - WEALTH_BOTTOM) * 10) / 10;
  assert.equal(plain(await page.locator('[data-lead="wealth-share-bottom"]').innerText()), `${italian(WEALTH_BOTTOM, 1)}%`);
  assert.equal(plain(await page.locator('[data-lead="wealth-share-middle"]').innerText()), `${italian(middle, 1)}%`);
  assert.match(plain(await page.locator("#concentrazione .bar-rows").innerText()), /40% in mezzo, calcolo del portale/);
  await assertComposition(page.locator("#concentrazione .bar-rows"), 100, [WEALTH_BOTTOM, middle, WEALTH_TOP]);
});

check(
  run,
  "RIC-10",
  "sotto la prima soglia e sopra l'ultima nessuna posizione più fine: la ricerca dice solo nel 20% meno ricco o nel 10% più ricco",
  async ({ open }) => {
    const page = await open(WEALTH_PATH);
    const below = await typeWealth(page, "0");
    assert.match(below, /^Sotto la soglia 20% delle famiglie \(/, below);
    assert.match(below, /Nel 20% delle famiglie con il patrimonio netto più basso/);
    assert.ok(below.includes(euros(WEALTH_THRESHOLDS.p20)), "il limite inferiore pubblicato resta visibile");
    assert.match(below, /non si può dire di più/);
    const negative = await typeWealth(page, "\u221215.000");
    assert.match(negative, /^Sotto la soglia 20% delle famiglie/, "un patrimonio negativo sta sotto p20");
    const above = await typeWealth(page, "800.000");
    assert.ok(800_000 > WEALTH_THRESHOLDS.p90, "800.000 € sta sopra la soglia p90 dello snapshot");
    assert.match(above, /^Sopra la soglia 90% delle famiglie \(/, above);
    assert.match(above, /Nel 10% delle famiglie con il patrimonio netto più alto/);
    assert.ok(above.includes(euros(WEALTH_THRESHOLDS.p90)), "il limite superiore pubblicato resta visibile");
    assert.match(above, /non si può dire di più/);
    for (const result of [below, negative, above]) assert.doesNotMatch(result, /\bp(?:20|40|50|60|70|80|90)\b/, "nessun codice di percentile nella risposta");
  }
);

check(run, "RIC-11", "svuotando il campo non c'è risposta: la scheda chiede di scrivere un importo", async ({ open }) => {
  const page = await open(WEALTH_PATH);
  await typeWealth(page, "200.000");
  const empty = await typeWealth(page, "");
  assert.match(empty, /^Scrivi il patrimonio netto della tua famiglia/);
  assert.equal(await page.locator("#wealth-amount").getAttribute("aria-invalid"), "false");
});

check(run, "RIC-19", "su una pagina appena aperta premere EN non porta parametri e la pagina inglese resta in cima", async ({ open }) => {
  const page = await open(WEALTH_PATH);
  await page.locator(".lang-toggle a").click();
  await page.waitForURL(url => url.pathname === "/en/ricchezza");
  await waitForData(page);
  assert.equal(new URL(page.url()).search, "");
  assert.equal(await page.evaluate(() => window.scrollY), 0);
});

check(run, "RIC-21", "la frase in cima non promette («Qui puoi vedere…»)", async ({ open }) => {
  const page = await open(WEALTH_PATH);
  assert.doesNotMatch(plain(await page.locator("#ricchezza-intro-answer").innerText()), /Qui puoi|Qui vedi|Qui potrai|scopri|esplora/i);
});

check(
  run,
  "RIC-26",
  "«patrimonio netto», «mediana» e «media» hanno la spiegazione e il collegamento al vocabolario la prima volta che compaiono",
  async ({ open }) => {
    const page = await open(WEALTH_PATH);
    assert.match(plain(await page.locator(".home-source").innerText()), /patrimonio netto è quello che una famiglia possiede .* meno mutui e altri debiti/);
    const callout = plain(await page.locator("#mediana .card-callout").innerText());
    assert.match(callout, /La mediana: quanto ha la famiglia che sta a metà della fila\. La media: quanto avrebbe ogni famiglia/);
    for (const word of ["ricchezza-netta", "mediana", "media"])
      assert.equal(await page.locator(`main a.term-link[href="/vocabolario#${word}"]`).count(), 1, word);
    assert.match(
      plain(await page.locator('[data-lead="wealth-median-note"]').innerText()),
      new RegExp(`La media è ${italian(WEALTH_MEAN, 0)} euro: circa \\d,\\d volte la mediana, calcolo del portale`)
    );
  }
);

check(
  run,
  "RIC-27",
  "la ricerca dà l'intervallo ufficiale fra due soglie, senza «circa» né un percentile stimato; un patrimonio uguale a una soglia è quella soglia",
  async ({ open }) => {
    const page = await open(WEALTH_PATH);
    const between = await typeWealth(page, italian(WEALTH_THRESHOLDS.p40 + 1_000, 0));
    assert.equal(
      between,
      `Fra la soglia 40% delle famiglie (${euros(WEALTH_THRESHOLDS.p40)}) e la soglia 50% delle famiglie (${euros(WEALTH_THRESHOLDS.p50)}) Fra il 40% e il 50% delle famiglie ha un patrimonio netto più basso, 1° trimestre ${WEALTH_YEAR}. Le soglie non dicono in che punto dell’intervallo: fra l’una e l’altra la Banca d’Italia non pubblica altro, e il portale non stima una posizione.`
    );
    assert.doesNotMatch(between, /circa|\bp(?:20|40|50|60|70|80|90)\b/);
    const median = await typeWealth(page, italian(WEALTH_MEDIAN, 0));
    assert.match(median, /^Esattamente la soglia 50% delle famiglie \(/, median);
    assert.match(median, /Il 50% delle famiglie ha un patrimonio netto fino a questa cifra/);
    const gap = await typeWealth(page, italian(WEALTH_THRESHOLDS.p20 + 1, 0));
    assert.match(gap, /^Fra la soglia 20% delle famiglie .* e la soglia 40% delle famiglie /, "fra p20 e p40 la fonte non pubblica una soglia");
  }
);

check(
  run,
  "RIC-28",
  "scegliere un anno sulla linea della seconda domanda cambia la risposta (la differenza dal primo anno) e scrive ?anno=; l'ultimo anno non va nell'indirizzo",
  async ({ open }) => {
    const page = await open(WEALTH_PATH, { width: 1280, height: HEIGHTS[1280] });
    const chart = page.locator('#wealth-history-chart[role="slider"]');
    await chart.scrollIntoViewIfNeeded();
    await chart.focus();
    await page.keyboard.press("Home");
    await settle(page);
    assert.equal(await chart.getAttribute("aria-valuenow"), String(WEALTH_FIRST.year));
    assert.match(plain(await page.locator('[data-lead="wealth-history-label"]').innerText()), /^Patrimonio netto mediano per famiglia, 2010$/);
    assert.equal(new URL(page.url()).searchParams.get("anno"), String(WEALTH_FIRST.year));
    const target = 2016;
    for (let step = WEALTH_FIRST.year; step < target; step += 1) await page.keyboard.press("ArrowRight");
    await settle(page);
    const value = must(wealth.series.find(row => row.year === target)?.medianWealth, "mediana 2016");
    const delta = value - must(WEALTH_FIRST.medianWealth, "prima mediana");
    assert.equal(plain(await page.locator('[data-lead="wealth-history-value"]').innerText()), `${delta < 0 ? MINUS : "+"}${italian(Math.abs(delta), 0)} €`);
    assert.equal(new URL(page.url()).searchParams.get("anno"), String(target));
    await page.keyboard.press("End");
    await settle(page);
    assert.equal(new URL(page.url()).searchParams.has("anno"), false, "l'ultimo anno è quello di partenza");
  }
);

check(run, "RIC-29", "i link della pagina di prima portano alla domanda giusta", async ({ open }) => {
  for (const [path, id] of [
    ["/ricchezza?scene=distribuzione&voce=d10&anno=2015", "concentrazione"],
    ["/ricchezza#wealth-locator", "soglie"],
    ["/ricchezza?scene=quanto&anno=2015", "storia"]
  ] as const) {
    const page = await open(path, { width: 1280, height: HEIGHTS[1280] });
    await settleScroll(page);
    const url = new URL(page.url());
    assert.equal(url.hash, `#${id}`, `${path}: ${page.url()}`);
    for (const name of ["scene", "voce"]) assert.equal(url.searchParams.has(name), false, `${path}: ${name} esce dall'indirizzo`);
    const top = await page.locator(`#${id}`).evaluate(element => element.getBoundingClientRect().top);
    assert.ok(top > -10 && top < 400, `${path}: la domanda è in vista (${Math.round(top)} px)`);
    if (id === "storia") assert.equal(await page.locator("#wealth-history-chart").getAttribute("aria-valuenow"), "2015", "l'anno della mediana resta");
    if (id === "concentrazione") assert.equal(url.searchParams.has("anno"), false, "l'anno di un'altra scheda esce");
  }
});

check(
  run,
  "RIC-30",
  "un testo che non è un importo: la ricerca lo dice e il campo è aria-invalid; il patrimonio scritto non entra nell'indirizzo",
  async ({ open }) => {
    const page = await open(WEALTH_PATH);
    const invalid = await typeWealth(page, "tanti");
    assert.match(invalid, /^Questo non è un importo/);
    assert.equal(await page.locator("#wealth-amount").getAttribute("aria-invalid"), "true");
    await typeWealth(page, "250.000");
    assert.doesNotMatch(page.url(), /250/, "il patrimonio non è nell'indirizzo");
  }
);

for (const width of WIDTHS) {
  check(run, "RIC-31", `a ${width} px nessuno scorrimento di lato e nessun errore in console, anche con i dettagli aperti`, async ({ open }) => {
    const page = await open(WEALTH_PATH, { width, height: HEIGHTS[width] });
    await openAllDetails(page);
    await settle(page);
    assert.equal((await horizontalOverflow(page)).overflows, false);
    assert.deepEqual(await consoleErrors(page), []);
  });
}

toConfirm(run, "RIC-32", "senza wealth.json la ricerca e il grafico dicono che non sono disponibili", async ({ open, observe }) => {
  const page = await open(WEALTH_PATH, { prepare: target => blockSnapshot(target, "wealth"), waitForData: false });
  await page.waitForFunction(() => document.querySelector("#wealth-search")?.getAttribute("aria-busy") === null);
  const result = plain(await page.locator("#wealth-search-result").innerText());
  observe("ricerca", result);
  assert.match(result, /ricerca non è disponibile/);
  assert.equal(await page.locator("#wealth-search").getAttribute("aria-busy"), null);
});

check(run, "RIC-33", "patrimonio nominale e corretto per inflazione: anni comuni nella tabella, nessuna stima per il 2026", async ({ open }) => {
  const page = await open(WEALTH_PATH);
  const card = page.locator("#storia");
  assert.match(plain(await card.locator('[data-lead="wealth-real-note"]').innerText()), /Calcolo del portale.*ISTAT.*2025/);
  const details = card.locator(".chart-panel > details");
  await details.locator(":scope > summary").click();
  const headers = await details.locator("th").allInnerTexts();
  assert.ok(headers.some(text => text.includes("Euro del 2025")));
  const first = details.locator("tbody tr").filter({ has: page.getByText("2010", { exact: true }) });
  assert.match(plain(await first.innerText()), /263\.425/);
  const latest = details.locator("tbody tr").filter({ has: page.getByText("2026", { exact: true }) });
  assert.match(plain(await latest.innerText()), /Indice annuo dei prezzi non disponibile/);
  assert.doesNotMatch(plain(await latest.innerText()), /263\.425/);
});
