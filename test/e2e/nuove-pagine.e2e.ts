// Controlli della pagina /disuguaglianza: numeri derivati dagli snapshot e interazioni IT/EN.
import assert from "node:assert/strict";
import { assertComposition } from "./composition-geometry.ts";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Page } from "playwright";
import { must } from "../../src/site/errors.ts";
import { EN } from "../../src/site/i18n/en.ts";
import { inequalityTexts } from "../../src/site/inequality-model.ts";
import { translator } from "../../src/site/leads.ts";
import { isInequalitySnapshot } from "../../src/site/types.ts";
import type { InequalityPoint, InequalitySnapshot, Translate } from "../../src/site/types.ts";
import { check, firstScreen, openAllDetails, settle, startE2E } from "./harness.ts";
import type { Lang } from "./harness.ts";
import { E2EError, PROJECT_ROOT } from "./services.ts";

const run = await startE2E();

// ─── Dati e formati ──────────────────────────────────────────────────────────────────────────

async function loadSnapshot<T>(name: string, guard: (value: unknown) => value is T): Promise<T> {
  const parsed: unknown = JSON.parse(await readFile(join(PROJECT_ROOT, "public", "data", `${name}.json`), "utf8"));
  if (!guard(parsed)) throw new E2EError(`public/data/${name}.json non ha la forma del suo tipo in src/site/types.ts`);
  return parsed;
}

const inequality: InequalitySnapshot = await loadSnapshot("inequality", isInequalitySnapshot);
const LANG_LIST = ["it", "en"] as const satisfies readonly Lang[];
const TRANSLATE: Readonly<Record<Lang, Translate>> = { it: translator({}), en: translator(EN) };
const LOCALE: Readonly<Record<Lang, string>> = { it: "it-IT", en: "en-GB" };

// Spazi indivisibili e a capo ridotti a uno spazio: si confronta il testo che si legge.
function norm(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

// Una cifra a un decimale come la scrive la pagina: virgola in italiano, punto in inglese.
function oneDecimal(lang: Lang, value: number): string {
  const text = value.toFixed(1);
  return lang === "it" ? text.replace(".", ",") : text;
}

function twoDecimals(lang: Lang, value: number): string {
  const text = value.toFixed(2);
  return lang === "it" ? text.replace(".", ",") : text;
}

function lastOf<T>(items: readonly T[], what: string): T {
  return must(items.at(-1), what);
}

// L'indirizzo della gemella: «/disuguaglianza?x» → «/en/disuguaglianza?x».
function pathFor(path: string, lang: Lang): string {
  return lang === "it" ? path : `/en${path}`;
}

// Il testo che l'HTML servito ha prima di qualunque script: si rilegge la pagina con una richiesta e
// si legge con DOMParser, che non esegue niente (la stessa strada di SITO-03).
async function servedTexts(page: Page, selector: string): Promise<readonly string[]> {
  return page.evaluate(async (target: string) => {
    const html = await (await fetch(location.pathname, { cache: "no-store" })).text();
    const parsed = new DOMParser().parseFromString(html, "text/html");
    return [...parsed.querySelectorAll(target)].map(node => node.textContent.replace(/\s+/g, " ").trim());
  }, selector);
}

async function servedText(page: Page, selector: string): Promise<string> {
  return must((await servedTexts(page, selector))[0], `${selector} nell'HTML servito`);
}

// La scheda arriva in vista: la pagina la tiene in cima mentre quelle sopra finiscono di disegnarsi
// (holdCardInView, fino a 4 secondi), poi si misura come SITO-75.
async function cardTop(page: Page, id: string): Promise<number> {
  await page
    .waitForFunction(
      target => {
        const top = document.getElementById(target)?.getBoundingClientRect().top ?? -1;
        return top >= -1 && top < window.innerHeight / 2;
      },
      id,
      { timeout: 4000 }
    )
    .catch(() => undefined);
  return page.evaluate(target => document.getElementById(target)?.getBoundingClientRect().top ?? Number.NaN, id);
}

// Letta nella pagina: le serie di un grafico ECharts dentro `selector` (quante, di quanti punti,
// quante tratteggiate) e il minimo fissato dell'asse verticale.
interface ChartReport {
  readonly lengths: readonly number[];
  readonly dashed: number;
  readonly yMin: number | null;
}

function readChart(selector: string): ChartReport | null {
  const library: unknown = Reflect.get(window, "echarts");
  const node = document.querySelector(`${selector} [_echarts_instance_]`);
  if (typeof library !== "object" || library === null || node === null) return null;
  const getter: unknown = Reflect.get(library, "getInstanceByDom");
  if (typeof getter !== "function") return null;
  const instance: unknown = Reflect.apply(getter, library, [node]);
  if (typeof instance !== "object" || instance === null) return null;
  const reader: unknown = Reflect.get(instance, "getOption");
  if (typeof reader !== "function") return null;
  const option: unknown = Reflect.apply(reader, instance, []);
  if (typeof option !== "object" || option === null) return null;
  const rawSeries: unknown = Reflect.get(option, "series");
  const series: readonly unknown[] = Array.isArray(rawSeries) ? rawSeries : [];
  const lengths: number[] = [];
  let dashed = 0;
  for (const entry of series) {
    if (typeof entry !== "object" || entry === null) continue;
    const data: unknown = Reflect.get(entry, "data");
    lengths.push(Array.isArray(data) ? data.length : 0);
    const style: unknown = Reflect.get(entry, "lineStyle");
    const kind: unknown = typeof style === "object" && style !== null ? Reflect.get(style, "type") : null;
    if (kind === "dashed") dashed += 1;
  }
  const rawAxis: unknown = Reflect.get(option, "yAxis");
  const firstAxis: unknown = Array.isArray(rawAxis) ? rawAxis[0] : rawAxis;
  const min: unknown = typeof firstAxis === "object" && firstAxis !== null ? Reflect.get(firstAxis, "min") : null;
  return { lengths, dashed, yMin: typeof min === "number" ? min : null };
}

// ═══ /disuguaglianza ═════════════════════════════════════════════════════════════════════════
// Sul modello A2 dal 29 ottobre 2026 (consegna in docs/design/developer-handoff, «Disuguaglianza»).
// Le cifre attese si rifanno qui a mano dallo snapshot (la classifica S80/S20, le medie stimate dei
// quinti, la somma delle quote); il modello serve solo per le frasi intere, tradotte.

const DIS_PATH = "/disuguaglianza";
const DIS_QUESTION: Readonly<Record<Lang, string>> = { it: "Quanto distano i redditi alti da quelli bassi?", en: "How far apart are high and low incomes?" };
const DIS_STEPS: Readonly<Record<Lang, readonly string[]>> = {
  it: ["Questa distanza si sta riducendo?", "Come si dividono 100 euro di reddito?", "Quanti sono a rischio di povertà?"],
  en: ["Is this gap getting smaller?", "How is €100 of income divided?", "How many people are at risk of poverty?"]
};
const EU27 = "EU27_2020";
const QUINTILE_CODES = ["QU1", "QU2", "QU3", "QU4", "QU5"] as const;

function disValue(points: readonly InequalityPoint[], year: number): number | null {
  return points.find(point => point.year === year)?.value ?? null;
}

// L'ultima indagine che hanno tutti i 27 paesi e l'UE-27, e la posizione dell'Italia dal rapporto più alto.
const DIS_RATIO = ((): { readonly year: number; readonly italy: number; readonly eu: number; readonly rank: number; readonly limit: number } => {
  for (let year = 2030; year >= 2004; year -= 1) {
    const values = inequality.ratio.countries.map(country => disValue(country.points, year));
    const eu = disValue(inequality.ratio.eu27, year);
    if (eu === null || values.some(value => value === null)) continue;
    const italy = must(disValue(inequality.ratio.italy, year), "Italia");
    const known = values.filter((value): value is number => value !== null);
    const rank = 1 + known.filter(value => Math.round(value * 100) > Math.round(italy * 100)).length;
    const largest = Math.max(eu, ...known);
    return { year, italy, eu, rank, limit: largest };
  }
  throw new E2EError("Nessuna indagine comune ai 27 paesi");
})();

function disTexts(lang: Lang): Readonly<Record<string, string>> {
  return must(inequalityTexts(TRANSLATE[lang], LOCALE[lang], inequality), "le frasi di /disuguaglianza");
}

function disText(lang: Lang, key: string): string {
  return norm(must(disTexts(lang)[key], key));
}

for (const lang of LANG_LIST) {
  check(run, "DIS-01", `/disuguaglianza (${lang}): l'h1 è la domanda del menu e sta già nell'HTML servito`, async ({ open }) => {
    const page = await open(DIS_PATH, { lang });
    const screen = await firstScreen(page);
    assert.equal(screen.h1, DIS_QUESTION[lang]);
    assert.equal(screen.menuQuestion, DIS_QUESTION[lang], "e il menu la dice uguale");
    assert.equal(await servedText(page, "main h1"), DIS_QUESTION[lang], "nell'HTML servito, prima di ogni script");
  });
}

for (const lang of LANG_LIST) {
  check(
    run,
    "DIS-19",
    `/disuguaglianza (${lang}): la prima frase dà il rapporto S80/S20 dell'Italia e dell'UE-27 nella stessa indagine, con l'anno dei redditi, già nell'HTML`,
    async ({ open }) => {
      const page = await open(DIS_PATH, { lang });
      const expected = disText(lang, "ineq-lead");
      for (const figure of [twoDecimals(lang, DIS_RATIO.italy), twoDecimals(lang, DIS_RATIO.eu), String(DIS_RATIO.year), String(DIS_RATIO.year - 1)])
        assert.ok(expected.includes(figure), `${figure} nella frase «${expected}»`);
      assert.equal(await servedText(page, "#disuguaglianza-intro-answer"), expected, "la frase è già nell'HTML servito");
      assert.equal(norm(await page.locator("#disuguaglianza-intro-answer").innerText()), expected, "e a dati arrivati resta la stessa");
      assert.equal(await page.locator("#disuguaglianza-intro-answer").evaluate(node => node.tagName), "B", "in grassetto");
    }
  );
}

for (const lang of LANG_LIST) {
  check(run, "DIS-20", `/disuguaglianza (${lang}): quattro domande in ordine, numerate, senza scheda scura`, async ({ open }) => {
    const page = await open(DIS_PATH, { lang, width: 1280, height: 900 });
    const order = ["#disuguaglianza-intro-answer", "#distanza", "#storia", "#quinti", "#poverta", ".related-questions"];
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
    const numbers = (await page.locator("main .thread-question").allInnerTexts()).map(norm);
    assert.deepEqual(
      numbers,
      [1, 2, 3, 4].map(n => (lang === "it" ? `Domanda ${String(n)} di 4` : `Question ${String(n)} of 4`))
    );
    assert.deepEqual((await page.locator("main .thread-step > h2").allInnerTexts()).map(norm), DIS_STEPS[lang]);
    assert.equal(await page.locator("main .analysis-card-dark").count(), 0, "nessuna scheda scura");
  });
}

check(
  run,
  "DIS-21",
  "/disuguaglianza: domanda 1, il rapporto S80/S20 dell'Italia, l'UE-27 e la posizione fra i 27 su una scala da zero, il limite di lettura visibile, i 27 in tabella",
  async ({ open }) => {
    const page = await open(DIS_PATH, { width: 1280, height: 900 });
    const card = page.locator("#distanza");
    assert.equal(norm(await card.locator(".playground-answer b").innerText()), `${twoDecimals("it", DIS_RATIO.italy)} volte`);
    const note = norm(await card.locator(".playground-answer small").innerText());
    assert.ok(note.includes(twoDecimals("it", DIS_RATIO.eu)), note);
    assert.ok(note.includes(`${String(DIS_RATIO.rank)}ª`) && note.includes("calcolata dal portale"), note);
    assert.deepEqual((await card.locator(".bar-row-name").allInnerTexts()).map(norm), ["Italia", "UE-27"]);
    assert.equal(await card.locator(".bar-row-bar.is-answer").count(), 1);
    assert.equal(await card.locator(".bar-row-bar.is-aggregate").count(), 1, "l'UE-27 a righe");
    const limit = Number(norm(await card.locator(".bar-scale > span").last().innerText()).replace(",", "."));
    assert.ok(limit >= DIS_RATIO.limit, `la scala (${String(limit)}) contiene tutti i 27 paesi`);
    const shares = await card
      .locator(".bar-row-track")
      .evaluateAll(tracks => tracks.map(track => (track.firstElementChild?.getBoundingClientRect().width ?? 0) / track.getBoundingClientRect().width));
    [DIS_RATIO.italy, DIS_RATIO.eu].forEach((value, index) => {
      assert.ok(Math.abs(must(shares[index], "riga") - value / limit) < 0.01, `riga ${String(index + 1)}`);
    });
    const callout = card.locator(".card-callout");
    assert.equal(await callout.isVisible(), true, "il limite di lettura si vede senza aprire nulla");
    const definition = norm(await callout.innerText());
    assert.match(definition, /reddito totale del 20% più ricco.*20% più povero/);
    assert.match(definition, /due gruppi di persone, non due persone/);
    await card.locator("details.card-details > summary").click();
    assert.equal(await card.locator('[data-inequality-table="countries"] tbody tr').count(), 28, "i 27 paesi e, in fondo, l'UE-27");
  }
);

check(
  run,
  "DIS-22",
  "/disuguaglianza: domanda 2, le medie stimate dei quinti dette stime del portale in euro correnti, il rapporto e la sua prima indagine, due grafici senza zeri al posto dei buchi",
  async ({ open }) => {
    const page = await open(DIS_PATH, { width: 1280, height: 900 });
    const card = page.locator("#storia");
    const last = Math.max(...QUINTILE_CODES.map(code => lastOf(inequality.shares[code], code).year), lastOf(inequality.meanIncome, "media").year);
    const from = last - 11;
    const estimate = (year: number, code: "QU1" | "QU5"): number =>
      Math.round(((must(disValue(inequality.meanIncome, year), "media") * must(disValue(inequality.shares[code], year), code)) / 100) * 5);
    const value = norm(await card.locator(".playground-answer b").innerText());
    assert.equal(value, `${estimate(from, "QU1").toLocaleString("de-DE")} → ${estimate(last, "QU1").toLocaleString("de-DE")} €`);
    assert.match(
      norm(await card.locator(".playground-answer span").innerText()),
      new RegExp(`euro correnti, redditi ${String(from - 1)} e ${String(last - 1)}$`)
    );
    const note = norm(await card.locator(".playground-answer small").innerText());
    assert.ok(note.includes(twoDecimals("it", must(disValue(inequality.ratio.italy, from), "rapporto"))), note);
    assert.ok(note.includes(`Nella prima indagine EU-SILC, nel ${String(must(inequality.ratio.italy[0], "prima indagine").year)}`), note);
    const callout = card.locator(".card-callout");
    assert.equal(await callout.isVisible(), true);
    assert.match(norm(await callout.innerText()), /stime del portale.*euro correnti, non corretti per l’inflazione/);
    await page.locator("#inequality-ratio-chart svg").waitFor();
    const chart = await page.evaluate(readChart, "#storia .chart-panel:first-child");
    assert.ok(chart !== null && chart.dashed >= 1, "l'UE-27 tratteggiata");
    await openAllDetails(page);
    const euFirst = must(inequality.ratio.eu27[0], "UE-27").year;
    const euRow = must(
      (await card.locator('[data-inequality-table="ratio"] tbody tr').allInnerTexts()).map(norm).find(row => row.startsWith(String(euFirst - 1))),
      "riga prima dell'UE-27"
    );
    assert.match(euRow, /n\.d\.$/, "un anno senza dato è «n.d.», non zero");
  }
);

check(
  run,
  "DIS-23",
  "/disuguaglianza: domanda 3, totale e cinque quote su 100 con offset, il quinto più ricco è la risposta, «su 100 €» spiegato senza aprire nulla",
  async ({ open }) => {
    const page = await open(DIS_PATH, { width: 1280, height: 900 });
    const card = page.locator("#quinti");
    const year = Math.min(...QUINTILE_CODES.map(code => lastOf(inequality.shares[code], code).year));
    const values = QUINTILE_CODES.map(code => must(disValue(inequality.shares[code], year), code));
    const sum = values.reduce((total, value) => total + value, 0);
    assert.ok(Math.abs(sum - 100) <= 0.3, String(sum));
    const figures = (await card.locator(".bar-row-figure").allInnerTexts()).map(norm);
    assert.deepEqual(figures, ["100 €", ...values.map(value => `${oneDecimal("it", value)} €`)]);
    await assertComposition(card.locator(".bar-rows"), 100, values, Math.max(100, sum), sum);
    assert.equal(norm(await card.locator(".playground-answer b").innerText()), `${oneDecimal("it", must(values[4], "QU5"))} €`);
    assert.equal(await card.locator(".bar-row:last-child .bar-row-bar.is-answer").count(), 1, "il quinto più ricco in primario");
    assert.match(norm(await card.locator(".card-callout").innerText()), /Non sono 100 euro a testa/);
    await card.locator("details.card-details > summary").click();
    assert.equal(await card.locator('[data-inequality-table="shares"] tbody tr').count(), 6, "i cinque quinti e la somma");
  }
);

check(
  run,
  "DIS-24",
  "/disuguaglianza: domanda 4, il rischio di povertà di Italia e UE-27 nella stessa indagine, la soglia della persona sola e della famiglia, i grafici da zero",
  async ({ open }) => {
    const page = await open(DIS_PATH, { width: 1280, height: 900 });
    const card = page.locator("#poverta");
    const year = lastOf(inequality.threshold.A1, "soglia").year;
    assert.equal(
      norm(await card.locator(".playground-answer b").innerText()),
      `${oneDecimal("it", must(disValue(inequality.poverty.italy, year), "Italia"))}%`
    );
    assert.equal(
      norm(await card.locator('[data-lead="ineq-poverty-eu-value"]').innerText()),
      `${oneDecimal("it", must(disValue(inequality.poverty.eu27, year), "UE-27"))}%`
    );
    assert.ok(
      norm(await card.locator('[data-lead="ineq-threshold-example"]').innerText()).includes(
        `${must(disValue(inequality.threshold.A1, year), "persona sola").toLocaleString("de-DE")} € l’anno`
      )
    );
    assert.ok(
      norm(await card.locator('[data-lead="ineq-threshold-family"]').innerText()).includes(
        `${must(disValue(inequality.threshold.A2_CH2_LT14, year), "famiglia").toLocaleString("de-DE")} €`
      )
    );
    assert.equal(await card.locator("#poverty-history").getAttribute("open"), null);
    await card.locator("#poverty-history > summary").click();
    assert.match(norm(await card.locator(".card-callout").innerText()), /non (?:è )?la povertà assoluta/i);
    await page.locator("#inequality-threshold-chart svg").waitFor();
    for (const selector of ["#poverty-history .chart-panel:first-child", "#poverty-history .chart-panel:last-child"]) {
      const chart = await page.evaluate(readChart, selector);
      assert.equal(chart?.yMin, 0, `${selector}: l'asse parte da zero`);
    }
  }
);

for (const lang of LANG_LIST) {
  check(run, "DIS-25", `/disuguaglianza (${lang}): ogni risposta dice l'anno dell'indagine e quello dei redditi`, async ({ open }) => {
    const page = await open(DIS_PATH, { lang });
    const labels = (await page.locator("main .playground-answer span").allInnerTexts()).map(norm);
    assert.equal(labels.length, 4);
    labels.forEach((label, index) => {
      if (index === 1) assert.match(label, lang === "it" ? /redditi \d{4} e \d{4}$/ : /\d{4} and \d{4} incomes$/, label);
      else assert.match(label, lang === "it" ? /indagine (\d{4}) \(redditi \d{4}\)$/ : /(\d{4}) survey \(\d{4} incomes\)$/, label);
    });
  });
}

check(run, "DIS-26", "/disuguaglianza: i link della pagina di prima portano alla domanda nuova, e l'indirizzo resta senza parametri", async ({ open }) => {
  const cases: readonly (readonly [string, string])[] = [
    ["/disuguaglianza?scene=gini&anno=2020", "distanza"],
    ["/disuguaglianza?scene=europe", "distanza"],
    ["/disuguaglianza?scene=poverty&anno=2015", "poverta"],
    ["/disuguaglianza#inequality-poverty", "poverta"],
    ["/disuguaglianza#inequality-gini", "distanza"]
  ];
  for (const [path, id] of cases) {
    const page = await open(path);
    await settle(page);
    const url = new URL(page.url());
    assert.equal(url.search, "", `${path}: nessun parametro`);
    assert.equal(url.hash, `#${id}`, path);
    const top = await cardTop(page, id);
    assert.ok(top >= -1 && top < 450, `${path}: #${id} in vista (${String(top)})`);
  }
});

for (const lang of LANG_LIST) {
  check(run, "DIS-16", `/disuguaglianza (${lang}): il rimando in fondo porta a /ricchezza, nella lingua della pagina, e risponde`, async ({ open }) => {
    const page = await open(DIS_PATH, { lang });
    const link = page.locator("p.next-chapter a");
    assert.equal(await link.count(), 1);
    const href = must(await link.getAttribute("href"), "href");
    assert.equal(href, pathFor("/ricchezza", lang));
    const response = await page.request.get(new URL(href, page.url()).href);
    assert.equal(response.status(), 200);
    assert.match(await response.text(), new RegExp(`<html[^>]*\\blang="${lang}"`));
  });
}

check(run, "DIS-18", "/disuguaglianza: «primo» e «ultimo» non diventano migliore o peggiore", async ({ open }) => {
  for (const lang of LANG_LIST) {
    const page = await open(DIS_PATH, { lang });
    await openAllDetails(page);
    // Le uniche frasi con «peggiore» sono le negazioni: «non peggiore», «non il peggiore».
    const text = norm((await page.locator("main").textContent()) ?? "")
      .replace(/non (il )?peggiore/g, "")
      .replace(/not (the )?worst/g, "");
    assert.doesNotMatch(text, /\b(migliore|migliori|peggiore|peggiori|best|worst|worse|better)\b/i, lang);
  }
});

check(run, "DIS-27", "/disuguaglianza: le medie dei quinti non diventano importi pubblicati, minimi o massimi, né S80/S20 un percentile", async ({ open }) => {
  for (const lang of LANG_LIST) {
    const page = await open(DIS_PATH, { lang });
    await openAllDetails(page);
    const text = norm((await page.locator("main").textContent()) ?? "");
    assert.doesNotMatch(
      text,
      lang === "it"
        ? /S80\/S20 è il reddito|reddito minimo del quinto|reddito massimo del quinto/
        : /S80\/S20 is the income|minimum income of the|maximum income of the/
    );
    assert.match(text, lang === "it" ? /stime del portale/ : /portal estimates/);
    assert.ok(!text.includes(EU27), "nessun codice Eurostat al posto del nome");
  }
});
