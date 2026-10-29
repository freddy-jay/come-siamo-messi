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
  openAllDetails,
  routeSnapshot,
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
    for (const words of ["residenti", "trasferimenti fra regioni", "qualità dei servizi"]) assert.ok(callout.includes(words), `il riquadro dice: ${words}`);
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
  assert.deepEqual(await horizontalOverflow(page), []);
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
    plain(await page.locator("#residuo > .card-caption").innerText()),
    /Il Lazio conta anche la spesa dei ministeri con sede a Roma: vedi Dettagli\.$/
  );
  const link = page.locator('#residuo-dettagli a[href*="guida-ai-conti-pubblici-territoriali-cpt.pdf#page=91"]');
  assert.equal(await link.count(), 1);
  assert.equal(await link.getAttribute("target"), "_blank");
});

check(run, "REG-14", "le tabelle dei dettagli scorrono dentro il loro riquadro, senza allargare la pagina", async ({ open }) => {
  const page = await open(REG_PATH, FIRST_SCREEN);
  await openAllDetails(page);
  assert.deepEqual(await horizontalOverflow(page), []);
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
    assert.match(plain(await callout.innerText()), /non quella del bilancio dello Stato/);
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

// La cifra grande della prima scheda: quanto è cambiata la mediana dal primo anno del grafico.
const WEALTH_FIRST = must(
  wealth.series.find(row => row.medianWealth !== null),
  "primo anno con la mediana"
);
const WEALTH_CHANGE = `${signed(WEALTH_MEDIAN - must(WEALTH_FIRST.medianWealth, "prima mediana"), 0)} €`;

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
const WEALTH_LEAD_ANSWER = `${WEALTH_PERIOD} la famiglia italiana a metà classifica possiede ${euros(WEALTH_MEDIAN)} fra casa, conti e titoli, tolti i debiti.`;
const WEALTH_LEAD_GLOSS = "È il patrimonio mediano (metà delle famiglie ha di meno, metà di più).";

check(
  run,
  "RIC-02",
  "la prima frase dà la mediana, spiegata fra parentesi, senza promesse; la prima scheda è la mediana, le quote delle fasce sono la risposta e le righe di «Quanta ricchezza ha il 10% più ricco?»",
  async ({ open }) => {
    const page = await open("/ricchezza");
    const lead = plain(await page.locator("[data-wealth-lead]").innerText());
    assert.ok(lead.startsWith(WEALTH_LEAD_ANSWER), lead);
    assert.equal(plain(await page.locator("[data-wealth-lead] b").innerText()), WEALTH_LEAD_ANSWER, "la risposta è in grassetto");
    assert.ok(lead.includes(WEALTH_LEAD_GLOSS), "la mediana è spiegata fra parentesi");
    assert.doesNotMatch(lead, /Qui puoi|Qui vedi|Qui potrai|scopri|esplora/i);
    // D38: la prima scheda risponde alla domanda della frase, la famiglia di mezzo.
    assert.equal(plain(await page.locator("#wealth-playground-title").innerText()), "Quanto possiede la famiglia a metà classifica?");
    assert.equal(
      plain(await page.locator("#wealth-playground [data-playground-answer] b").innerText()),
      WEALTH_CHANGE,
      "la prima scheda dice quanto è cambiata la mediana dal primo anno"
    );
    // Le quote del 10% più ricco e della metà meno ricca non si ripetono nella frase (D27): la prima
    // la dice la risposta di «Quanta ricchezza ha il 10% più ricco?», la seconda la sua riga.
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
    assert.equal(plain(await page.locator("#wealth-playground [data-playground-answer] b").innerText()), WEALTH_CHANGE);
  }
);

check(run, "RIC-04", "tre domande in vista nell'ordine giusto, poi un dettaglio chiuso, in fondo «Continua» e le altre domande", async ({ open }) => {
  const page = await open("/ricchezza");
  // D38: la mediana, «Dove si colloca la tua famiglia?», il 10% più ricco; il resto in «Altre domande sulla ricchezza».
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
      order.more < order.related &&
      order.related <= order.next,
    JSON.stringify(order)
  );
  assert.equal(order.moreOpen, false);
  assert.deepEqual(order.titles, [
    "Quanto possiede la famiglia a metà classifica?",
    "Dove si colloca la tua famiglia?",
    "Quanta ricchezza ha il 10% più ricco?"
  ]);
  assert.equal(order.summary.trim(), "Altre domande sulla ricchezza");
});

// La scheda «Quanta ricchezza ha il 10% più ricco?» (D38): un elenco solo, una riga per fascia.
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
    // Sopra l'ultima soglia la famiglia ha più patrimonio del 90% delle famiglie: non «possiede» il
    // 90% delle famiglie, come diceva la frase (e, in inglese, «It owns more than 90% of Italian
    // households»).
    // L'ultimo importo del giro qui sopra è già quello sopra l'ultima soglia: riscriverlo uguale non
    // cambierebbe la frase, e typeWealth aspetta un cambio.
    assert.match(plain(await page.locator("#wealth-placement-headline").innerText()), /Ha un patrimonio più alto del 90% delle famiglie italiane/);
    const english = await open("/ricchezza", { lang: "en" });
    assert.match(await typeWealth(english, 2_000_000), /It has more wealth than 90% of Italian households/);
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

// Le cinque schede di «Altre domande sulla ricchezza» (D38), nell'ordine della pagina.
const WEALTH_MORE_CARDS = ["wealth-composizione", "wealth-distanza", "wealth-scenario", "wealth-gradino", "wealth-conti"] as const;

check(run, "RIC-15", "«Altre domande sulla ricchezza» disegna le cinque schede all'apertura, nell'ordine", async ({ open }) => {
  const page = await open("/ricchezza");
  assert.equal(plain(await page.locator("#wealth-more > summary").innerText()), "Altre domande sulla ricchezza");
  assert.equal(await page.locator("#wealth-more article").first().isVisible(), false, "chiuse: non si vedono");
  await openMore(page);
  const titles = await textsOf(page.locator("#wealth-more article h2"));
  assert.deepEqual(titles.map(plain), [
    "Di che cosa è fatta la ricchezza delle famiglie?",
    "Quanta distanza c’è fra il 10% più ricco e la metà meno ricca?",
    "Chi guadagnerebbe se le case valessero di più?",
    "Chi spende per la casa più del 40% del reddito?",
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
});

// D38: «Com'è cambiata nel tempo?» è diventata la prima scheda, «Quanto possiede la famiglia di
// mezzo?», con una linea sola (la mediana): media e totale stanno fra le cifre dei dettagli, il
// commutatore delle misure non c'è più.
check(
  run,
  "RIC-16",
  "«Quanto possiede la famiglia a metà classifica?» disegna la mediana, dà media e totale nei dettagli e si rivaluta con «Rivalutato a oggi»; la mediana porta al vocabolario",
  async ({ open }) => {
    const page = await open("/ricchezza", { width: 1280, height: HEIGHTS[1280] });
    const card = page.locator("#wealth-playground");
    const answer = async (): Promise<string> => plain(await card.locator("[data-playground-answer]").innerText());
    assert.ok((await answer()).includes(WEALTH_CHANGE), await answer());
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

check(
  run,
  "RIC-17",
  "in «Chi guadagnerebbe se le case valessero di più?» il rincaro (10, 20, 30%) cambia la simulazione, detta simulazione del portale",
  async ({ open }) => {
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
  }
);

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
