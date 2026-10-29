// I controlli di docs/comportamento-atteso.md per le due pagine nate dopo il 30 settembre 2026:
// /disuguaglianza (DIS, #54) e /in-un-grafico (GRA, #55). Le cifre attese si ricavano da
// public/data/*.json, rifacendo a mano i conti essenziali (la posizione dell'Italia, la crescita del
// PIL, il rapporto occupati-pensionati…) e usando i modelli puri del sito solo per le frasi
// tradotte, mai per decidere quale cifra è giusta. Le regole comuni a ogni pagina (SITO-01…81:
// domanda del menu, scorrimento orizzontale, bersagli da 44 px, schede leggere di D38) le coprono
// già i controlli SITO, perché le due pagine sono in SITE_PAGES: qui c'è solo quello che è loro.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Locator, Page } from "playwright";
import { must } from "../../src/site/errors.ts";
import { EN } from "../../src/site/i18n/en.ts";
import { inequalityTexts } from "../../src/site/inequality-model.ts";
import {
  INSIGHT_IDS,
  debtRankInsight,
  growthInsight,
  incomeFigures,
  incomeInsight,
  insightsLead,
  interestInsight,
  regionsInsight,
  wealthInsight,
  workersInsight
} from "../../src/site/insights-model.ts";
import type { Insight, InsightId } from "../../src/site/insights-model.ts";
import { translator } from "../../src/site/leads.ts";
import {
  isComeVaSnapshot,
  isEuropeDebtSnapshot,
  isIncomeSnapshot,
  isInequalitySnapshot,
  isPensionsSnapshot,
  isStateAccountSnapshot,
  isTerritorialAccountsSnapshot,
  isWealthSnapshot
} from "../../src/site/types.ts";
import type {
  ComeVaSnapshot,
  EuropeWireSnapshot,
  IncomeSnapshot,
  InequalityPoint,
  InequalitySnapshot,
  PensionsSnapshot,
  StateAccountSnapshot,
  TerritorialAccountsSnapshot,
  Translate,
  WealthSnapshot
} from "../../src/site/types.ts";
import { check, firstScreen, openAllDetails, settle, sharedUrls, startE2E } from "./harness.ts";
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
const stateAccount: StateAccountSnapshot = await loadSnapshot("state-account", isStateAccountSnapshot);
const comeVa: ComeVaSnapshot = await loadSnapshot("come-va", isComeVaSnapshot);
const europeDebt: EuropeWireSnapshot = await loadSnapshot("europe-debt", isEuropeDebtSnapshot);
const pensions: PensionsSnapshot = await loadSnapshot("pensions", isPensionsSnapshot);
const income: IncomeSnapshot = await loadSnapshot("income", isIncomeSnapshot);
const wealth: WealthSnapshot = await loadSnapshot("wealth", isWealthSnapshot);
const territorial: TerritorialAccountsSnapshot = await loadSnapshot("territorial-accounts", isTerritorialAccountsSnapshot);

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
        return top >= 0 && top < window.innerHeight / 2;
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
    assert.match(norm(await callout.innerText()), /Non è il reddito delle persone all’80° e al 20° percentile/);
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
  "/disuguaglianza: domanda 3, cinque quote su 100 da zero, il quinto più ricco è la risposta, «su 100 €» spiegato senza aprire nulla",
  async ({ open }) => {
    const page = await open(DIS_PATH, { width: 1280, height: 900 });
    const card = page.locator("#quinti");
    const year = Math.min(...QUINTILE_CODES.map(code => lastOf(inequality.shares[code], code).year));
    const values = QUINTILE_CODES.map(code => must(disValue(inequality.shares[code], year), code));
    const sum = values.reduce((total, value) => total + value, 0);
    assert.ok(Math.abs(sum - 100) <= 0.3, String(sum));
    const figures = (await card.locator(".bar-row-figure").allInnerTexts()).map(norm);
    assert.deepEqual(
      figures,
      values.map(value => `${oneDecimal("it", value)} €`)
    );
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
    const note = norm(await card.locator(".playground-answer small").innerText());
    assert.ok(note.includes(`${oneDecimal("it", must(disValue(inequality.poverty.eu27, year), "UE-27"))}%`), note);
    assert.ok(note.includes(`${must(disValue(inequality.threshold.A1, year), "persona sola").toLocaleString("de-DE")} € l’anno`), note);
    assert.ok(note.includes(`${must(disValue(inequality.threshold.A2_CH2_LT14, year), "famiglia").toLocaleString("de-DE")} €`), note);
    assert.match(norm(await card.locator(".card-callout").innerText()), /Non è la povertà assoluta/);
    await page.locator("#inequality-threshold-chart svg").waitFor();
    for (const selector of ["#poverta .chart-panel:first-child", "#poverta .chart-panel:last-child"]) {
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
    assert.ok(top >= 0 && top < 450, `${path}: #${id} in vista (${String(top)})`);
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

// ═══ /in-un-grafico ══════════════════════════════════════════════════════════════════════════

const GRA_QUESTION: Readonly<Record<Lang, string>> = { it: "Che cosa dicono i conti, in un grafico?", en: "What do the accounts say, in one chart?" };
const VISIBLE_IDS = ["interest", "growth", "debtRank"] as const satisfies readonly InsightId[];
const MORE_IDS = ["workers", "income", "wealth", "regions"] as const satisfies readonly InsightId[];

function insightsFor(lang: Lang): Readonly<Record<InsightId, Insight>> {
  const t = TRANSLATE[lang];
  const locale = LOCALE[lang];
  return {
    interest: must(interestInsight(t, locale, stateAccount), "scheda degli interessi"),
    growth: must(growthInsight(t, locale, comeVa), "scheda del PIL"),
    debtRank: must(debtRankInsight(t, locale, europeDebt), "scheda del debito"),
    workers: must(workersInsight(t, locale, pensions), "scheda degli occupati"),
    income: must(incomeInsight(t, locale, income), "scheda dei redditi"),
    wealth: must(wealthInsight(t, locale, wealth), "scheda della ricchezza"),
    regions: must(regionsInsight(t, locale, territorial), "scheda dei territori")
  };
}

const INSIGHTS: Readonly<Record<Lang, Readonly<Record<InsightId, Insight>>>> = { it: insightsFor("it"), en: insightsFor("en") };

// Dove porta «Apri la pagina» di ogni scheda: la pagina che spiega il fatto per intero.
const GRA_TARGET: Readonly<Record<InsightId, string>> = {
  interest: "/debito-pubblico#interessi",
  growth: "/crescita",
  debtRank: "/europa",
  workers: "/pensioni",
  income: "/redditi",
  wealth: "/ricchezza",
  regions: "/regioni"
};

// Una delle quattro schede dietro «Altri quattro fatti».
function isBehind(id: InsightId): boolean {
  return MORE_IDS.some(item => item === id);
}

const cardOf = (page: Page, id: InsightId): Locator => page.locator(`#insight-${id}`);

// Apre «Altri quattro fatti» e aspetta che le quattro schede si riempiano (i dati arrivano solo ora).
async function openMoreFacts(page: Page): Promise<void> {
  const more = page.locator("#insights-more");
  if (!(await more.evaluate(node => node instanceof HTMLDetailsElement && node.open))) await more.locator(":scope > summary").click();
  await page.waitForFunction(ids => ids.every(id => document.querySelector(`#insight-${id}`)?.getAttribute("aria-busy") !== "true"), [...MORE_IDS]);
  await settle(page);
}

for (const lang of LANG_LIST) {
  check(run, "GRA-01", `/in-un-grafico (${lang}): l'h1 è la domanda del menu e sta già nell'HTML servito`, async ({ open }) => {
    const page = await open("/in-un-grafico", { lang });
    const screen = await firstScreen(page);
    assert.equal(screen.h1, GRA_QUESTION[lang]);
    assert.equal(screen.menuQuestion, GRA_QUESTION[lang], "e il menu la dice uguale");
    assert.equal(await servedText(page, "main h1"), GRA_QUESTION[lang], "nell'HTML servito, prima di ogni script");
  });
}

// Gli interessi e la somma delle missioni 022 e 023 dell'ultimo anno, rifatti dal rendiconto.
function interestFacts(): {
  readonly year: number;
  readonly interest: number;
  readonly education: number;
  readonly school: number;
  readonly university: number;
} {
  const row = must(stateAccount.series.filter(item => item.actual.interestSpending > 0).at(-1), "ultimo anno con gli interessi");
  let school = 0;
  let university = 0;
  for (const group of [row.deepDetails.currentSpending, row.deepDetails.capitalSpending]) {
    for (const items of Object.values(group)) {
      for (const item of items) {
        if (item.code === "022") school += item.value;
        if (item.code === "023") university += item.value;
      }
    }
  }
  return { year: row.year, interest: row.actual.interestSpending, education: school + university, school, university };
}

// «104,8 mld €» in italiano, «€104.8bn» in inglese.
function billions(lang: Lang, value: number): string {
  return lang === "it" ? `${oneDecimal(lang, value / 1e9)} mld €` : `€${oneDecimal(lang, value / 1e9)}bn`;
}

for (const lang of LANG_LIST) {
  check(
    run,
    "GRA-02",
    `/in-un-grafico (${lang}): la prima frase dice interessi e scuola con università dal rendiconto, già nell'HTML e uguale dopo il caricamento`,
    async ({ open }) => {
      const page = await open("/in-un-grafico", { lang });
      const facts = interestFacts();
      const expected = norm(must(insightsLead(TRANSLATE[lang], LOCALE[lang], stateAccount), "frase d'apertura"));
      assert.ok(expected.includes(String(facts.year)), `l'anno ${facts.year}`);
      assert.ok(expected.includes(billions(lang, facts.interest)), `gli interessi ${billions(lang, facts.interest)} in «${expected}»`);
      assert.ok(expected.includes(billions(lang, facts.education)), `scuola e università ${billions(lang, facts.education)} in «${expected}»`);
      assert.ok(facts.interest > facts.education, "il fatto è vero: più interessi che scuola e università");
      assert.equal(await servedText(page, "b[data-lead='insights']"), expected, "la frase è già nell'HTML servito");
      assert.equal(norm(await page.locator("[data-lead='insights']").innerText()), expected, "a dati arrivati la pagina mostra la stessa frase");
      assert.equal(await page.locator("[data-lead='insights']").evaluate(node => node.tagName), "B", "in grassetto");
    }
  );
}

for (const lang of LANG_LIST) {
  check(
    run,
    "GRA-03",
    `/in-un-grafico (${lang}): sette schede nell'ordine, tre in vista e quattro dietro «Altri quattro fatti», chiuso all'apertura`,
    async ({ open }) => {
      const page = await open("/in-un-grafico", { lang });
      const ids = await page.locator("main article.insight-card").evaluateAll(list => list.map(node => node.id));
      assert.deepEqual(
        ids,
        INSIGHT_IDS.map(id => `insight-${id}`)
      );
      assert.deepEqual(
        await page.locator("main > section > article.insight-card").evaluateAll(list => list.map(node => node.id)),
        VISIBLE_IDS.map(id => `insight-${id}`),
        "le prime tre stanno fuori dal dettaglio"
      );
      assert.deepEqual(
        await page.locator("#insights-more article.insight-card").evaluateAll(list => list.map(node => node.id)),
        MORE_IDS.map(id => `insight-${id}`),
        "le altre quattro stanno nel dettaglio"
      );
      assert.equal(
        await page.locator("#insights-more").evaluate(node => (node instanceof HTMLDetailsElement ? node.open : null)),
        false,
        "chiuso all'apertura"
      );
      const summary = norm((await page.locator("#insights-more > summary").textContent()) ?? "");
      assert.equal(
        summary,
        lang === "it" ? "Altri quattro fatti: pensionati, redditi, ricchezza e regioni" : "Four more facts: pensioners, income, wealth and regions",
        "il titolo del dettaglio dice quali sono i quattro fatti"
      );
    }
  );
}

for (const lang of LANG_LIST) {
  check(
    run,
    "GRA-04",
    `/in-un-grafico (${lang}): titolo e didascalia di ogni scheda sono quelli dello snapshot, già nell'HTML e uguali dopo il caricamento`,
    async ({ open }) => {
      const page = await open("/in-un-grafico", { lang });
      for (const id of INSIGHT_IDS) {
        const insight = INSIGHTS[lang][id];
        assert.match(insight.title, /\d/, `${id}: il titolo ha la sua cifra`);
        assert.equal(await servedText(page, `[data-insight="${id}"] h2`), norm(insight.title), `${id}: titolo nell'HTML servito`);
        assert.equal(await servedText(page, `[data-insight="${id}"] [data-insight-caption]`), norm(insight.caption), `${id}: didascalia nell'HTML servito`);
      }
      await openMoreFacts(page);
      for (const id of INSIGHT_IDS) {
        const insight = INSIGHTS[lang][id];
        assert.equal(norm(await cardOf(page, id).locator("h2").innerText()), norm(insight.title), `${id}: titolo dopo il caricamento`);
        assert.equal(
          norm(await cardOf(page, id).locator("[data-insight-caption]").innerText()),
          norm(insight.caption),
          `${id}: didascalia dopo il caricamento`
        );
      }
    }
  );
}

// I numeri dei titoli, rifatti dagli snapshot per un'altra strada.
function growthFacts(): { readonly italy: number; readonly eu: number } {
  const italy = must(comeVa.gdp.series["IT"], "PIL Italia");
  const eu = must(comeVa.gdp.series["EU27_2020"], "PIL UE-27");
  let end = comeVa.gdp.quarters.length - 1;
  while (end > 0 && (italy[end] == null || eu[end] == null)) end -= 1;
  return {
    italy: (must(italy[end], "fine Italia") / must(italy[0], "inizio Italia") - 1) * 100,
    eu: (must(eu[end], "fine UE-27") / must(eu[0], "inizio UE-27") - 1) * 100
  };
}

function debtFacts(): { readonly year: number; readonly value: number; readonly rank: number; readonly count: number } {
  const series = must(europeDebt.series.debt?.PC_GDP, "debito in % del PIL");
  const geos = Object.keys(series).filter(geo => geo.length === 2);
  const italyEntry = must(series["IT"], "debito Italia");
  const year = italyEntry.from + italyEntry.values.length - 1;
  const valueOf = (geo: string): number | null => {
    const entry = series[geo];
    return entry === undefined ? null : (entry.values[year - entry.from] ?? null);
  };
  const italy = must(valueOf("IT"), "debito dell'Italia nell'ultimo anno");
  const valued = geos.filter(geo => valueOf(geo) !== null);
  return { year, value: italy, rank: 1 + valued.filter(geo => Math.round(must(valueOf(geo), geo) * 10) > Math.round(italy * 10)).length, count: valued.length };
}

for (const lang of LANG_LIST) {
  check(run, "GRA-05", `/in-un-grafico (${lang}): la cifra di ogni titolo si rifà a mano dallo snapshot da cui viene`, async ({ open }) => {
    const page = await open("/in-un-grafico", { lang });
    await openMoreFacts(page);
    const title = async (id: InsightId): Promise<string> => norm(await cardOf(page, id).locator("h2").innerText());
    const figures = async (id: InsightId): Promise<readonly string[]> => (await cardOf(page, id).locator(".bar-row-figure").allInnerTexts()).map(norm);

    const interest = interestFacts();
    assert.ok(
      (await title("interest")).includes(billions(lang, interest.interest)) && (await title("interest")).includes(String(interest.year)),
      `interessi: ${await title("interest")}`
    );
    assert.deepEqual(await figures("interest"), [norm(billions(lang, interest.interest)), norm(billions(lang, interest.education))], "interessi: le due barre");
    assert.equal(interest.education, interest.school + interest.university, "scuola e università sono le due missioni sommate");

    const growth = growthFacts();
    const growthTitle = await title("growth");
    assert.ok(growthTitle.includes(`${oneDecimal(lang, growth.italy)}%`) && growthTitle.includes(`${oneDecimal(lang, growth.eu)}%`), `PIL: ${growthTitle}`);
    const growthStage = norm(await cardOf(page, "growth").locator("[data-insight-stage]").innerText());
    assert.ok(
      growthStage.includes(oneDecimal(lang, 100 + growth.italy)) && growthStage.includes(oneDecimal(lang, 100 + growth.eu)),
      `PIL: le etichette di fine linea sono la crescita più 100 («${growthStage}»)`
    );

    const debt = debtFacts();
    const debtTitle = await title("debtRank");
    assert.ok(debtTitle.includes(`${oneDecimal(lang, debt.value)}%`) && debtTitle.includes(String(debt.year)), `debito: ${debtTitle}`);
    const debtFigures = await figures("debtRank");
    assert.ok(debtFigures.includes(`${oneDecimal(lang, debt.value)}%`), "debito: l'Italia è fra le barre");
    assert.equal(debt.count, 27, "debito: ventisette Stati");
    const rankWords: Readonly<Record<Lang, readonly string[]>> = {
      it: ["", "secondo", "terzo", "quarto", "quinto"],
      en: ["", "second", "third", "fourth", "fifth"]
    };
    const rankWord = rankWords[lang][debt.rank - 1];
    if (rankWord !== undefined) {
      assert.equal(rankWord === "" || debtTitle.toLowerCase().includes(rankWord), true, `debito: la posizione ${debt.rank} è nel titolo («${debtTitle}»)`);
      for (const other of rankWords[lang].filter(word => word !== "" && word !== rankWord))
        assert.ok(!debtTitle.toLowerCase().includes(other), `debito: il titolo non dice «${other}»`);
    }

    const row = must(
      pensions.workersAndPensioners.filter(item => item.employed !== null && item.pensioners !== null && item.pensioners > 0).at(-1),
      "occupati e pensionati"
    );
    const ratio = must(row.employed, "occupati") / must(row.pensioners, "pensionati");
    const workersTitle = await title("workers");
    assert.ok(
      workersTitle.includes(twoDecimals(lang, ratio)) && workersTitle.includes(String(row.year)),
      `occupati: ${workersTitle} (${twoDecimals(lang, ratio)})`
    );

    const shares = incomeFigures(income);
    const incomeTitle = await title("income");
    assert.ok(shares !== null && incomeTitle.includes(String(shares.underShare)), `redditi: ${incomeTitle}`);
    const incomeBars = (await figures("income")).map(text => Number.parseInt(text, 10));
    assert.equal(
      incomeBars.reduce((sum, value) => sum + value, 0),
      100,
      "redditi: la quota sotto e quella sopra i 20.000 euro fanno 100"
    );

    const published = wealth.series.filter(item => item.top10Share !== null);
    const first = must(published[0], "primo anno");
    const latest = lastOf(published, "ultimo anno");
    const wealthTitle = await title("wealth");
    assert.ok(
      wealthTitle.includes(`${oneDecimal(lang, must(latest.top10Share, "quota"))}%`) &&
        wealthTitle.includes(`${oneDecimal(lang, must(first.top10Share, "quota"))}%`),
      `ricchezza: ${wealthTitle}`
    );

    const index = territorial.years.length - 1;
    const positive = territorial.regions.filter(
      region => must(region.revenue.total[index], "entrate") - (must(region.spending.total[index], "spese") - must(region.interest[index], "interessi")) > 0
    ).length;
    const regionsTitle = await title("regions");
    assert.match(regionsTitle, new RegExp(`\\b${positive}\\b.*\\b${territorial.regions.length}\\b`), `territori: ${regionsTitle}`);
    assert.ok(regionsTitle.includes(String(territorial.years[index])), "territori: l'anno");
  });
}

for (const lang of LANG_LIST) {
  check(
    run,
    "GRA-06",
    `/in-un-grafico (${lang}): ogni grafico mostra solo il suo fatto, con le cifre dello snapshot e l'etichetta accessibile`,
    async ({ open }) => {
      const page = await open("/in-un-grafico", { lang, width: 1280, height: 800 });
      await openMoreFacts(page);
      for (const id of INSIGHT_IDS) {
        const insight = INSIGHTS[lang][id];
        const card = cardOf(page, id);
        assert.equal(await card.getAttribute("aria-busy"), null, `${id}: caricata`);
        assert.equal(await card.locator("[class*='legend']").count(), 0, `${id}: nessuna legenda`);
        const chart = insight.chart;
        if (chart.kind === "bars") {
          const rows = await card.locator(".bar-row-static").evaluateAll(list =>
            list.map(node => ({
              name: (node.querySelector(".bar-row-name")?.textContent ?? "").trim(),
              figure: (node.querySelector(".bar-row-figure")?.textContent ?? "").trim(),
              width: Number.parseFloat((node.querySelector(".bar-row-bar")?.getAttribute("style") ?? "").replace(/.*width:\s*/, "")),
              context: node.querySelector(".bar-row-bar")?.classList.contains("is-context") ?? false
            }))
          );
          assert.equal(rows.length, chart.bars.length, `${id}: una riga per barra`);
          chart.bars.forEach((bar, index) => {
            const shown = must(rows[index], `${id}: riga ${index}`);
            assert.equal(norm(shown.name), norm(bar.label), `${id}: nome`);
            assert.equal(norm(shown.figure), norm(bar.figure), `${id}: cifra`);
            assert.ok(Math.abs(shown.width - (bar.value / chart.scale) * 100) < 0.05, `${id}: larghezza ${shown.width} per ${bar.value} su ${chart.scale}`);
            assert.equal(shown.context, bar.role === "context", `${id}: in primario solo la risposta`);
          });
          assert.equal(await card.locator("ul.bar-rows").getAttribute("aria-label"), insight.ariaLabel, `${id}: etichetta accessibile`);
        } else {
          const report = must(await page.evaluate(readChart, `#insight-${id}`), `${id}: grafico disegnato`);
          assert.equal(await card.locator("[role='img']").first().getAttribute("aria-label"), insight.ariaLabel, `${id}: etichetta accessibile`);
          if (chart.kind === "lines") {
            assert.equal(report.lengths.length, chart.lines.length, `${id}: una serie per linea`);
            assert.ok(
              report.lengths.every(length => length === chart.categories.length),
              `${id}: ogni linea ha un punto per periodo (${report.lengths.join(", ")})`
            );
            if (chart.zeroBased) assert.equal(report.yMin, 0, `${id}: l'asse parte da zero`);
          } else {
            assert.ok(
              report.lengths.length >= 1 && report.lengths.some(length => length >= chart.columns.length),
              `${id}: una colonna per territorio (${report.lengths.join(", ")})`
            );
          }
        }
      }
    }
  );
}

for (const lang of LANG_LIST) {
  check(
    run,
    "GRA-07",
    `/in-un-grafico (${lang}): i «Dettagli» di ogni scheda hanno metodo, tabella dove c'è, fonte con codici e data, e «Condividi»`,
    async ({ open }) => {
      const page = await open("/in-un-grafico", { lang });
      await openMoreFacts(page);
      for (const id of INSIGHT_IDS) {
        const insight = INSIGHTS[lang][id];
        const body = cardOf(page, id).locator(".card-details-body");
        const method = (await body.locator(".card-method-text p").allTextContents()).map(norm);
        assert.deepEqual(method, insight.method.map(norm), `${id}: il metodo`);
        if (insight.table === null) assert.equal(await body.locator("table").count(), 0, `${id}: nessuna tabella`);
        else {
          assert.equal(norm((await body.locator("table caption").textContent()) ?? ""), norm(insight.table.caption), `${id}: didascalia della tabella`);
          assert.equal(await body.locator("tbody tr").count(), insight.table.rows.length, `${id}: righe della tabella`);
        }
        const source = norm((await body.locator("footer p").textContent()) ?? "");
        assert.ok(source.startsWith(TRANSLATE[lang]`Fonte:`), `${id}: la fonte («${source}»)`);
        assert.ok(source.includes(norm(insight.source.label)), `${id}: nomina ${insight.source.label}`);
        assert.ok(source.includes(norm(insight.source.date)), `${id}: dà la data`);
        for (const link of insight.source.links) assert.ok(source.includes(link.code), `${id}: dà il codice ${link.code}`);
        const hrefs = await body.locator("footer p a").evaluateAll(list => list.map(node => (node instanceof HTMLAnchorElement ? node.href : "")));
        assert.deepEqual(
          hrefs,
          insight.source.links.map(link => link.url),
          `${id}: i collegamenti ai dataset`
        );
        assert.ok(
          hrefs.every(href => href.startsWith("https://")),
          `${id}: https`
        );
        assert.equal(await body.locator("button.playground-share").getAttribute("data-share-card"), `insight-${id}`, `${id}: «Condividi»`);
      }
    }
  );
}

// Chi pubblica ogni cifra: il dominio dei collegamenti di una scheda è quello della fonte dichiarata.
const SOURCE_HOSTS: Readonly<Record<InsightId, RegExp>> = {
  interest: /(^|\.)rgs\.mef\.gov\.it$/,
  growth: /^ec\.europa\.eu$/,
  debtRank: /^ec\.europa\.eu$/,
  workers: /^ec\.europa\.eu$/,
  income: /(^|\.)finanze\.gov\.it$/,
  wealth: /(^|\.)bancaditalia\.it$/,
  regions: /(^|\.)politichecoesione\.governo\.it$/
};

check(run, "GRA-07", "/in-un-grafico: i collegamenti dei «Dettagli» stanno sul dominio ufficiale della fonte che la scheda dichiara", async ({ open }) => {
  const page = await open("/in-un-grafico");
  await openMoreFacts(page);
  for (const id of INSIGHT_IDS) {
    const hrefs = await cardOf(page, id)
      .locator(".card-details-body footer p a")
      .evaluateAll(list => list.map(node => (node instanceof HTMLAnchorElement ? node.href : "")));
    assert.ok(hrefs.length > 0, `${id}: almeno un collegamento`);
    for (const href of hrefs) assert.match(new URL(href).hostname, SOURCE_HOSTS[id], `${id}: ${href}`);
  }
});

// Le didascalie delle schede con una cifra elaborata dal portale lo dicono; quella della ricchezza dice di chi è la quota.
const COMPUTED_CAPTION: Readonly<Record<Lang, RegExp>> = { it: /calcolo del portale|dal portale/, en: /portal calculation|by the portal/ };

for (const lang of LANG_LIST) {
  check(
    run,
    "GRA-08",
    `/in-un-grafico (${lang}): le didascalie delle cifre elaborate dicono «calcolo del portale», quella della ricchezza dice che la quota è della Banca d'Italia`,
    async ({ open }) => {
      const page = await open("/in-un-grafico", { lang });
      await openMoreFacts(page);
      const undeclared: string[] = [];
      for (const id of ["interest", "growth", "debtRank", "workers", "income", "regions"] as const) {
        const caption = norm(await cardOf(page, id).locator("[data-insight-caption]").innerText());
        if (!COMPUTED_CAPTION[lang].test(caption)) undeclared.push(`${id}: «${caption}»`);
      }
      assert.deepEqual(undeclared, [], "didascalie con una cifra elaborata che non dicono «calcolo del portale»");
      const wealthCaption = norm(await cardOf(page, "wealth").locator("[data-insight-caption]").innerText());
      assert.match(
        wealthCaption,
        lang === "it" ? /come la pubblica la Banca d’Italia/ : /as Banca d’Italia publishes it/,
        "ricchezza: la quota è quella pubblicata"
      );
    }
  );
}

for (const lang of LANG_LIST) {
  check(
    run,
    "GRA-09",
    `/in-un-grafico (${lang}): «Apri la pagina» di ogni scheda porta alla pagina giusta, nella stessa lingua, e risponde`,
    async ({ open }) => {
      const page = await open("/in-un-grafico", { lang });
      const links = await page.locator("a.insight-open").evaluateAll(list =>
        list.map(node => ({
          id: node.closest("article")?.id ?? "",
          href: node.getAttribute("href") ?? "",
          text: node.textContent.replace(/\s+/g, " ").trim()
        }))
      );
      assert.deepEqual(
        links.map(link => link.id),
        INSIGHT_IDS.map(id => `insight-${id}`),
        "un rimando per scheda"
      );
      for (const id of INSIGHT_IDS) {
        const link = must(
          links.find(item => item.id === `insight-${id}`),
          id
        );
        const [path = "", hash = ""] = pathFor(GRA_TARGET[id], lang).split("#");
        assert.equal(link.href, hash === "" ? path : `${path}#${hash}`, `${id}: l'indirizzo`);
        assert.ok(link.text.startsWith(lang === "en" ? "Open the page" : "Apri la pagina"), `${id}: il testo («${link.text}»)`);
        const response = await page.request.get(new URL(path, page.url()).href);
        assert.equal(response.status(), 200, `${id}: ${path} risponde`);
        const body = await response.text();
        assert.match(body, new RegExp(`<html[^>]*\\blang="${lang}"`), `${id}: la pagina d'arrivo è ${lang}`);
        if (hash !== "") assert.ok(body.includes(`id="${hash}"`), `${id}: l'ancora #${hash} esiste nella pagina d'arrivo`);
      }
      // Un rimando premuto davvero: porta sulla pagina e sull'ancora.
      await page.locator("#insight-interest a.insight-open").click();
      await page.waitForURL(url => url.pathname === pathFor("/debito-pubblico", lang));
      assert.equal(await page.evaluate(() => document.documentElement.lang), lang, "la pagina d'arrivo è nella lingua della pagina");
      assert.equal(new URL(page.url()).hash, "#interessi");
      await page.waitForSelector("#interessi");
    }
  );
}

for (const lang of LANG_LIST) {
  for (const id of INSIGHT_IDS) {
    check(
      run,
      "GRA-10",
      `/in-un-grafico#insight-${id} (${lang}): porta alla scheda${isBehind(id) ? ", apre «Altri quattro fatti» e riempie i dati" : ", con il dettaglio chiuso"}`,
      async ({ open }) => {
        const page = await open(`/in-un-grafico#insight-${id}`, { lang });
        const behind = isBehind(id);
        if (behind) await page.waitForFunction(target => document.querySelector(target)?.getAttribute("aria-busy") !== "true", `#insight-${id}`);
        const top = await cardTop(page, `insight-${id}`);
        assert.ok(top >= 0 && top < 844 / 2, `la scheda è in vista (bordo superiore a ${Math.round(top)} px)`);
        assert.equal(
          await page.locator("#insights-more").evaluate(node => (node instanceof HTMLDetailsElement ? node.open : null)),
          behind,
          behind ? "«Altri quattro fatti» si apre da solo" : "il dettaglio resta chiuso"
        );
        assert.equal(norm(await cardOf(page, id).locator("h2").innerText()), norm(INSIGHTS[lang][id].title), "e il titolo è quello dei dati");
      }
    );
  }
}

check(
  run,
  "GRA-11",
  "/in-un-grafico: pensions, income, wealth e territorial-accounts non si scaricano finché «Altri quattro fatti» è chiuso; premendo arrivano e le quattro schede si riempiono",
  async ({ open }) => {
    const requested: string[] = [];
    const page = await open("/in-un-grafico", {
      prepare: async target => {
        target.on("request", request => {
          requested.push(new URL(request.url()).pathname);
        });
        await Promise.resolve();
      }
    });
    const lazy = ["/data/pensions.json", "/data/income.json", "/data/wealth.json", "/data/territorial-accounts.json"];
    await page.waitForTimeout(500);
    for (const file of lazy) assert.ok(!requested.includes(file), `${file} scaricato prima dell'apertura`);
    for (const file of ["/data/state-account.json", "/data/come-va.json", "/data/europe-debt.json"])
      assert.ok(requested.includes(file), `${file} serve alle prime tre schede`);
    for (const id of MORE_IDS) assert.equal(await cardOf(page, id).locator(".bar-row, [role='img']").count(), 0, `${id}: ancora vuota`);
    await openMoreFacts(page);
    for (const file of lazy) assert.ok(requested.includes(file), `${file} non arriva all'apertura`);
    for (const id of MORE_IDS) assert.ok((await cardOf(page, id).locator(".bar-row, [role='img']").count()) > 0, `${id}: riempita`);
  }
);

check(
  run,
  "GRA-12",
  "/in-un-grafico: «Condividi» in una scheda copia la pagina con l'ancora della scheda, e aprirla porta a quella scheda",
  async ({ open }) => {
    for (const id of ["interest", "wealth"] as const) {
      const first = await open("/in-un-grafico", { width: 1280, height: 800, share: "clipboard" });
      await openMoreFacts(first);
      await cardOf(first, id).locator("details.card-details > summary").click();
      await cardOf(first, id).locator("button.playground-share").click();
      await first.waitForFunction(() => document.documentElement.dataset["e2eShared"] !== undefined);
      const copied = new URL(must((await sharedUrls(first))[0], "indirizzo copiato"), first.url());
      assert.equal(copied.pathname, "/in-un-grafico", `${id}: la pagina`);
      assert.equal(copied.hash, `#insight-${id}`, `${id}: l'ancora della scheda`);
      const second = await open(`${copied.pathname}${copied.search}${copied.hash}`, { width: 1280, height: 800 });
      const top = await cardTop(second, `insight-${id}`);
      assert.ok(top >= 0 && top < 400, `${id}: la scheda è in vista (bordo superiore a ${Math.round(top)} px)`);
    }
  }
);

check(run, "GRA-13", "/in-un-grafico#insight-wealth: premendo EN e poi IT l'ancora resta e la pagina porta alla stessa scheda", async ({ open }) => {
  const page = await open("/in-un-grafico#insight-wealth", { width: 1280, height: 800 });
  await page.waitForFunction(() => document.querySelector("#insight-wealth")?.getAttribute("aria-busy") !== "true");
  const href = (await page.locator('.lang-toggle a[hreflang="en"]').getAttribute("href")) ?? "";
  assert.equal(new URL(href, page.url()).hash, "#insight-wealth", `il link inglese tiene l'ancora: ${href}`);
  await page.locator('.lang-toggle a[hreflang="en"]').click();
  await page.waitForURL(url => url.pathname === "/en/in-un-grafico");
  await page.waitForFunction(() => document.querySelector("#insight-wealth")?.getAttribute("aria-busy") !== "true");
  await settle(page);
  assert.equal(new URL(page.url()).hash, "#insight-wealth");
  assert.equal(norm(await cardOf(page, "wealth").locator("h2").innerText()), norm(INSIGHTS.en.wealth.title), "il titolo è inglese e dello snapshot");
  assert.equal(await page.locator("#insights-more").evaluate(node => (node instanceof HTMLDetailsElement ? node.open : null)), true, "il dettaglio è aperto");
  const top = await cardTop(page, "insight-wealth");
  assert.ok(top >= 0 && top < 400, `la scheda è in vista (bordo superiore a ${Math.round(top)} px)`);
  await page.locator('.lang-toggle a[hreflang="it"]').click();
  await page.waitForURL(url => url.pathname === "/in-un-grafico");
  assert.equal(new URL(page.url()).hash, "#insight-wealth", "IT riporta con l'ancora");
});

check(run, "GRA-14", "/in-un-grafico a 390 px: ogni «Apri la pagina →» è alto almeno 44 px e le barre non tagliano nome e cifra", async ({ open }) => {
  for (const lang of LANG_LIST) {
    const page = await open("/in-un-grafico", { lang, width: 390, height: 844 });
    await openMoreFacts(page);
    const report = await page.evaluate(() => {
      const found: string[] = [];
      for (const link of document.querySelectorAll("a.insight-open")) {
        const box = link.getBoundingClientRect();
        if (box.height + 0.01 < 44 || box.width + 0.01 < 44)
          found.push(`${link.closest("article")?.id ?? "?"}: «Apri la pagina» misura ${Math.round(box.width)}×${Math.round(box.height)} px`);
      }
      for (const row of document.querySelectorAll(".bar-row-static")) {
        const card = row.closest("article")?.getBoundingClientRect();
        for (const part of [row, ...row.querySelectorAll(".bar-row-name, .bar-row-figure")]) {
          if (part.scrollWidth > part.clientWidth + 1)
            found.push(`${row.closest("article")?.id ?? "?"}: ${part.className} è tagliato (${part.scrollWidth} su ${part.clientWidth})`);
          if (card !== undefined && part.getBoundingClientRect().right > card.right + 0.5)
            found.push(`${row.closest("article")?.id ?? "?"}: ${part.className} esce dalla scheda`);
        }
      }
      return found;
    });
    assert.deepEqual(report, [], lang);
  }
});

for (const lang of LANG_LIST) {
  check(
    run,
    "GRA-15",
    `/in-un-grafico (${lang}): il rimando in fondo porta alla home sull'ancora #conti, nella lingua della pagina, e risponde`,
    async ({ open }) => {
      const page = await open("/in-un-grafico", { lang });
      const link = page.locator("p.next-chapter a");
      assert.equal(await link.count(), 1);
      const href = must(await link.getAttribute("href"), "href");
      assert.equal(href, lang === "it" ? "/#conti" : "/en#conti");
      const response = await page.request.get(new URL(href, page.url()).href);
      assert.equal(response.status(), 200);
      assert.match(await response.text(), new RegExp(`<html[^>]*\\blang="${lang}"`));
    }
  );
}

for (const lang of LANG_LIST) {
  check(
    run,
    "GRA-16",
    `/in-un-grafico (${lang}): nessuna scheda dice «ha speso» o «ha incassato» per cifre che sono spese autorizzate o entrate previste`,
    async ({ open }) => {
      const page = await open("/in-un-grafico", { lang });
      await openMoreFacts(page);
      await openAllDetails(page);
      const text = norm((await page.locator("main").textContent()) ?? "");
      assert.doesNotMatch(text, lang === "it" ? /\bha speso\b|\bha incassato\b|\bhanno speso\b/i : /\bhas spent\b|\bhas collected\b|\bhave spent\b/i);
      assert.ok(text.includes(lang === "it" ? "autorizza" : "authorise"), "gli interessi sono spese autorizzate");
    }
  );
}

for (const lang of LANG_LIST) {
  check(run, "GRA-17", `/in-un-grafico (${lang}): all'arrivo le quattro schede dietro il dettaglio non hanno cifre né grafici`, async ({ open }) => {
    const page = await open("/in-un-grafico", { lang });
    assert.equal(await page.locator("#insights-more").evaluate(node => (node instanceof HTMLDetailsElement ? node.open : null)), false);
    for (const id of MORE_IDS) {
      assert.equal(await cardOf(page, id).locator(".bar-row, [role='img'], table").count(), 0, `${id}: niente grafico né tabella prima dell'apertura`);
    }
  });
}
