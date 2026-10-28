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
import {
  gapPoints,
  giniChangeFigure,
  giniFigure,
  giniRanking,
  inequalityFormat,
  inequalityLead,
  latestCommonYear,
  pointAt,
  povertyFigure,
  rankFigure,
  rankingCaption,
  rankingYears,
  shortRanking,
  signedPoints,
  stateName
} from "../../src/site/inequality-model.ts";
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

const DIS_SCENES = ["gini", "poverty", "europe"] as const;
type DisScene = (typeof DIS_SCENES)[number];
const DIS_CARD: Readonly<Record<DisScene, string>> = { gini: "#inequality-gini", poverty: "#inequality-poverty", europe: "#inequality-europe" };
const DIS_QUESTION: Readonly<Record<Lang, string>> = { it: "Quanto è diseguale l’Italia?", en: "How unequal is Italy?" };
const DIS_CARD_QUESTIONS: Readonly<Record<Lang, readonly string[]>> = {
  it: ["Come cambia la disuguaglianza dei redditi?", "Quante persone sono a rischio di povertà?", "Dove sta l’Italia fra i 27 Stati UE?"],
  en: ["How is income inequality changing?", "How many people are at risk of poverty?", "Where does Italy stand among the 27 EU countries?"]
};

interface CardAnswer {
  readonly label: string;
  readonly value: string;
}

const ITALY_GEO = "IT";

// La posizione dell'Italia nell'anno, rifatta a mano: 1 più gli Stati con un indice a un decimale
// più alto; pari merito se un altro Stato ha la stessa cifra.
function italyPosition(year: number): { readonly rank: number; readonly tied: boolean; readonly count: number } | null {
  const keyed = inequality.gini.countries.flatMap(country => {
    const point = country.points.find(item => item.year === year);
    return point === undefined ? [] : [{ geo: country.geo, key: Math.round(point.value * 10) }];
  });
  const italy = keyed.find(item => item.geo === ITALY_GEO);
  if (italy === undefined) return null;
  return {
    rank: 1 + keyed.filter(item => item.key > italy.key).length,
    tied: keyed.some(item => item.geo !== ITALY_GEO && item.key === italy.key),
    count: keyed.length
  };
}

function englishOrdinal(rank: number): string {
  const tail = rank % 100;
  if (tail >= 11 && tail <= 13) return `${rank}th`;
  const last = rank % 10;
  return `${rank}${last === 1 ? "st" : last === 2 ? "nd" : last === 3 ? "rd" : "th"}`;
}

// La risposta della scheda di una serie nel tempo: etichetta dal modello, cifra rifatta dal file.
function seriesAnswer(lang: Lang, scene: "gini" | "poverty", year: number): CardAnswer {
  const series = scene === "gini" ? inequality.gini.italy : inequality.poverty.italy;
  const point = must(
    series.find(item => item.year === year),
    `${scene} ${year}`
  );
  const format = inequalityFormat(LOCALE[lang]);
  // La scheda del Gini dà quanto l'indice è cambiato dal primo anno della serie; scelto il primo anno,
  // l'indice di quell'anno.
  const first = must(series[0], `primo anno di ${scene}`);
  if (scene === "gini" && year !== first.year) {
    const change = giniChangeFigure(TRANSLATE[lang], format, first.year, year, gapPoints(point.value, first.value));
    return { label: change.label, value: change.value };
  }
  const label = (scene === "gini" ? giniFigure(TRANSLATE[lang], format, year, point.value) : povertyFigure(TRANSLATE[lang], format, year, point.value)).label;
  return { label, value: `${oneDecimal(lang, point.value)}${scene === "poverty" ? "%" : ""}` };
}

// La risposta della classifica: la frase è del modello, la posizione e il totale sono rifatti a mano.
function europeAnswer(lang: Lang, year: number): CardAnswer {
  const position = must(italyPosition(year), `posizione dell'Italia nel ${year}`);
  const figure = rankFigure(TRANSLATE[lang], LOCALE[lang], giniRanking(inequality, year));
  const prefix = lang === "it" ? `${position.rank}ª su ${position.count}` : `${englishOrdinal(position.rank)} of ${position.count}`;
  assert.ok(figure.value.startsWith(prefix), `la posizione dice «${figure.value}», dallo snapshot «${prefix}»`);
  assert.equal(figure.value.length > prefix.length, position.tied, "«a pari merito» c'è se e solo se un altro Stato ha la stessa cifra");
  return { label: figure.label, value: figure.value };
}

function answerFor(lang: Lang, scene: DisScene, year: number): CardAnswer {
  return scene === "europe" ? europeAnswer(lang, year) : seriesAnswer(lang, scene, year);
}

function latestYear(scene: DisScene): number {
  return scene === "poverty" ? lastOf(inequality.poverty.italy, "serie della povertà").year : lastOf(inequality.gini.italy, "serie del Gini").year;
}

// La risposta come si legge nella scheda.
async function readAnswer(card: Locator): Promise<CardAnswer> {
  const box = card.locator("[data-playground-answer]").first();
  return { label: norm(await box.locator("span").first().innerText()), value: norm(await box.locator("b").first().innerText()) };
}

// La risposta con gli spazi ridotti, come la legge readAnswer.
function normalized(answer: CardAnswer): CardAnswer {
  return { label: norm(answer.label), value: norm(answer.value) };
}

const SERVED_ANSWER: Readonly<Record<DisScene, { readonly label: string; readonly value: string }>> = {
  gini: { label: '[data-lead="inequality-gini-card-label"]', value: '[data-lead="inequality-gini-card-value"]' },
  poverty: { label: '[data-lead="inequality-poverty-card-label"]', value: '[data-lead="inequality-poverty-card-value"]' },
  europe: { label: '[data-lead="inequality-europe-card-label"]', value: '[data-lead="inequality-europe-card-value"]' }
};

// ─── All'apertura ────────────────────────────────────────────────────────────────────────────

for (const lang of LANG_LIST) {
  check(run, "DIS-01", `/disuguaglianza (${lang}): l'h1 è la domanda del menu e sta già nell'HTML servito`, async ({ open }) => {
    const page = await open("/disuguaglianza", { lang });
    const screen = await firstScreen(page);
    assert.equal(screen.h1, DIS_QUESTION[lang]);
    assert.equal(screen.menuQuestion, DIS_QUESTION[lang], "e il menu la dice uguale");
    assert.equal(await servedText(page, "main h1"), DIS_QUESTION[lang], "nell'HTML servito, prima di ogni script");
  });
}

// La frase d'apertura rifatta a mano: l'ultimo anno con le due serie, un decimale, il confronto in parole.
function leadParts(lang: Lang): { readonly year: number; readonly italy: string; readonly union: string; readonly sign: number } {
  const year = must(latestCommonYear(inequality.gini.italy, inequality.gini.eu27), "anno comune delle due serie");
  const italy = must(pointAt(inequality.gini.italy, year), "Italia").value;
  const union = must(pointAt(inequality.gini.eu27, year), "UE-27").value;
  return { year, italy: oneDecimal(lang, italy), union: oneDecimal(lang, union), sign: Math.sign(Math.round(italy * 10) - Math.round(union * 10)) };
}

for (const lang of LANG_LIST) {
  check(
    run,
    "DIS-02",
    `/disuguaglianza (${lang}): la prima frase dà l'indice dell'Italia e dell'UE-27 dello stesso anno, già nell'HTML e uguale dopo il caricamento`,
    async ({ open }) => {
      const page = await open("/disuguaglianza", { lang });
      const parts = leadParts(lang);
      const expected = must(inequalityLead(TRANSLATE[lang], LOCALE[lang], inequality), "frase d'apertura");
      const head =
        lang === "it"
          ? `Nel ${parts.year} (redditi del ${parts.year - 1}) l’indice di Gini dell’Italia è ${parts.italy}:`
          : `In ${parts.year} (${parts.year - 1} incomes) Italy’s Gini index is ${parts.italy}:`;
      assert.ok(expected.startsWith(head), `la frase dice «${expected}», lo snapshot «${head}»`);
      if (parts.sign !== 0) assert.ok(expected.includes(`(${parts.union})`), `e cita l'UE-27: ${parts.union}`);
      const word =
        lang === "it"
          ? parts.sign > 0
            ? "più alto"
            : parts.sign < 0
              ? "più basso"
              : "uguale"
          : parts.sign > 0
            ? "higher"
            : parts.sign < 0
              ? "lower"
              : "the same";
      assert.ok(expected.includes(word), `il confronto è «${word}»`);
      assert.equal(await servedText(page, "b[data-lead='inequality']"), norm(expected), "la frase è già nell'HTML servito");
      const shown = norm(await page.locator("#inequality-intro-answer").innerText());
      assert.equal(shown, norm(expected), "a dati arrivati la pagina mostra la stessa frase");
      assert.equal(await page.locator("#inequality-intro-answer").evaluate(node => node.tagName), "B", "in grassetto");
    }
  );
}

for (const lang of LANG_LIST) {
  check(run, "DIS-03", `/disuguaglianza (${lang}): tre schede con le domande e gli id giusti, nell'ordine`, async ({ open }) => {
    const page = await open("/disuguaglianza", { lang });
    const cards = await page
      .locator("main article.analysis-playground")
      .evaluateAll(list => list.map(node => ({ id: node.id, title: (node.querySelector("h2")?.textContent ?? "").trim() })));
    assert.deepEqual(
      cards.map(card => card.id),
      ["inequality-gini", "inequality-poverty", "inequality-europe"]
    );
    assert.deepEqual(
      cards.map(card => card.title),
      DIS_CARD_QUESTIONS[lang]
    );
    const text = await page.locator("main").textContent();
    if (lang === "en") {
      // Nessuna parola italiana nel testo del lettore: i nomi degli Stati sono quelli inglesi.
      const left =
        /\b(indice|persone|rischio|povertà|fonte|calcolo|portale|dettagli|metodo|redditi|reddito|classifica|dati|anno|anni|aggiornata|letti)\b/i.exec(
          text ?? ""
        );
      assert.equal(left, null, `parola italiana nella pagina inglese: «${left?.[0] ?? ""}»`);
    }
  });
}

for (const lang of LANG_LIST) {
  for (const scene of DIS_SCENES) {
    check(
      run,
      "DIS-04",
      `/disuguaglianza (${lang}): la risposta della scheda «${scene}» è l'ultimo anno pubblicato, già nell'HTML e uguale dopo il caricamento`,
      async ({ open }) => {
        const page = await open("/disuguaglianza", { lang });
        const expected = answerFor(lang, scene, latestYear(scene));
        assert.equal(await servedText(page, SERVED_ANSWER[scene].label), norm(expected.label), "etichetta nell'HTML servito");
        assert.equal(await servedText(page, SERVED_ANSWER[scene].value), norm(expected.value), "cifra nell'HTML servito");
        const shown = await readAnswer(page.locator(DIS_CARD[scene]));
        assert.deepEqual(shown, normalized(expected), "dopo il caricamento");
      }
    );
  }
}

const SOURCE_CODE: Readonly<Record<DisScene, string>> = { gini: "ilc_di12", poverty: "ilc_li02", europe: "ilc_di12" };

for (const lang of LANG_LIST) {
  check(
    run,
    "DIS-05",
    `/disuguaglianza (${lang}): didascalia, dettagli e fonte di ogni scheda dicono che cosa misurano e da dove vengono`,
    async ({ open }) => {
      const page = await open("/disuguaglianza", { lang });
      await openAllDetails(page);
      const t = TRANSLATE[lang];
      const caption = async (scene: DisScene): Promise<string> => norm((await page.locator(`${DIS_CARD[scene]} .card-caption`).textContent()) ?? "");
      assert.ok(
        (await caption("gini")).includes(
          norm(t`Indice di Gini del reddito disponibile: 0 se tutti hanno lo stesso reddito, 100 se uno solo ha tutto. In grigio tratteggiato l’UE-27.`)
        ),
        "la didascalia del Gini dice che cosa misura"
      );
      assert.ok(
        (await caption("poverty")).includes(
          norm(t`Quota di persone con un reddito sotto il 60% della mediana nazionale (il reddito di chi sta a metà). In grigio tratteggiato l’UE-27.`)
        ),
        "la didascalia della povertà spiega la mediana fra parentesi"
      );
      const europeYear = lastOf(rankingYears(inequality), "anni della classifica");
      assert.ok(
        (await caption("europe")).includes(norm(rankingCaption(t, europeYear))),
        "la didascalia della classifica dice che primo non è peggiore e che le posizioni sono un calcolo del portale"
      );
      const retrievedYear = String(new Date(inequality.source.retrievedAt).getUTCFullYear());
      for (const scene of DIS_SCENES) {
        const source = page.locator(`${DIS_CARD[scene]}-source`);
        const text = norm((await source.textContent()) ?? "");
        assert.match(text, /Eurostat/, `${scene}: nomina Eurostat`);
        assert.match(text, /EU-SILC/, `${scene}: nomina l'indagine`);
        assert.match(text, /ISTAT/, `${scene}: nomina l'ISTAT`);
        assert.ok(text.includes(SOURCE_CODE[scene]), `${scene}: dà il codice ${SOURCE_CODE[scene]}`);
        assert.ok(text.includes(retrievedYear), `${scene}: dà l'anno di lettura ${retrievedYear}`);
        const dataset = must(
          inequality.source.datasets.find(item => item.code === SOURCE_CODE[scene]),
          `dataset ${SOURCE_CODE[scene]}`
        );
        const hrefs = await source.locator("a[target='_blank']").evaluateAll(list => list.map(node => (node instanceof HTMLAnchorElement ? node.href : "")));
        assert.deepEqual(hrefs, [dataset.apiUrl], `${scene}: il collegamento porta alla serie su Eurostat`);
        assert.equal(new URL(dataset.apiUrl).hostname, "ec.europa.eu");
      }
      for (const scene of ["gini", "poverty"] as const) {
        const readout = norm((await page.locator(`${DIS_CARD[scene]} .playground-readout`).textContent()) ?? "");
        assert.ok(readout.includes(t`Differenza dall’UE-27`), `${scene}: la differenza c'è`);
        assert.ok(readout.includes(norm(t`Italia meno UE-27, calcolo del portale sulle cifre mostrate`)), `${scene}: ed è dichiarata calcolo del portale`);
      }
    }
  );
}

// Il Gini del reddito non si scambia per quello del patrimonio: il metodo dice che sono due misure.
for (const lang of LANG_LIST) {
  check(
    run,
    "DIS-17",
    `/disuguaglianza (${lang}): il metodo del Gini dice che l'indice del patrimonio, in /ricchezza, è un'altra misura e i due numeri non si confrontano`,
    async ({ open }) => {
      const page = await open("/disuguaglianza", { lang });
      const method = norm((await page.locator("#inequality-gini-method").textContent()) ?? "");
      assert.ok(
        method.includes(
          norm(
            TRANSLATE[
              lang
            ]`Questo è l’indice di Gini del reddito. La pagina «Ricchezza» mostra quello del patrimonio, calcolato dalla Banca d’Italia: misura un’altra cosa, e i due numeri non si confrontano.`
          )
        ),
        "il metodo dice che il Gini del patrimonio è un'altra misura"
      );
      for (const scene of DIS_SCENES) {
        const label = (await readAnswer(page.locator(DIS_CARD[scene]))).label;
        assert.match(label, /\b\d{4}\b/, `${scene}: la cifra di risposta ha il suo anno («${label}»)`);
      }
    }
  );
}

// ─── Controlli ───────────────────────────────────────────────────────────────────────────────

// La classifica di un anno rifatta a mano: geo → posizione, dal più alto al più basso.
function independentRanks(year: number): ReadonlyMap<string, { readonly rank: number; readonly tied: boolean }> {
  const keyed = inequality.gini.countries.flatMap(country => {
    const point = country.points.find(item => item.year === year);
    return point === undefined ? [] : [{ geo: country.geo, key: Math.round(point.value * 10) }];
  });
  return new Map(
    keyed.map(
      item =>
        [
          item.geo,
          { rank: 1 + keyed.filter(other => other.key > item.key).length, tied: keyed.some(other => other.geo !== item.geo && other.key === item.key) }
        ] as const
    )
  );
}

interface ListedRow {
  readonly gap: boolean;
  readonly rank: string;
  readonly name: string;
  readonly figure: string;
  readonly text: string;
}

async function readShortRanking(page: Page): Promise<readonly ListedRow[]> {
  return page.locator("#inequality-europe .inequality-ranking > li").evaluateAll(items =>
    items.map(item => {
      const rank = item.querySelector(".inequality-rank")?.textContent ?? "";
      const name = (item.querySelector(".bar-row-name")?.textContent ?? "").replace(rank, "").replace(/\s+/g, " ").trim();
      return {
        gap: item.classList.contains("inequality-gap"),
        rank: rank.trim(),
        name,
        figure: (item.querySelector(".bar-row-figure")?.textContent ?? "").replace(/\s+/g, " ").trim(),
        text: item.textContent.replace(/\s+/g, " ").trim()
      };
    })
  );
}

// La lista corta e la tabella intera della classifica di un anno devono dire quello dello snapshot.
async function assertRanking(page: Page, lang: Lang, year: number): Promise<void> {
  const ranking = giniRanking(inequality, year);
  const ranks = independentRanks(year);
  assert.equal(ranking.rows.length, ranks.size, "la classifica ha gli Stati che hanno il dato");
  for (const row of ranking.rows) {
    const mine = must(ranks.get(row.geo), `posizione di ${row.geo}`);
    assert.equal(`${row.rank}${row.tied ? "=" : ""}`, `${mine.rank}${mine.tied ? "=" : ""}`, `${row.geo}: posizione rifatta a mano`);
  }
  const format = inequalityFormat(LOCALE[lang]);
  const lines = shortRanking(ranking.rows);
  const listed = await readShortRanking(page);
  assert.equal(listed.length, lines.length, "la lista corta ha le righe attese");
  let counted = 0;
  lines.forEach((line, index) => {
    const shown = must(listed[index], `riga ${index}`);
    if (line.kind === "gap") {
      assert.equal(shown.gap, true, `riga ${index}: un salto`);
      assert.equal(Number(/\d+/.exec(shown.text)?.[0]), line.count, `riga ${index}: dice quanti Stati salta`);
      counted += line.count;
      return;
    }
    assert.equal(shown.gap, false);
    assert.equal(shown.rank, `${line.row.rank}${line.row.tied ? "=" : ""}`, `riga ${index}: posizione`);
    assert.equal(shown.name, stateName(LOCALE[lang], line.row.geo), `riga ${index}: nome`);
    assert.ok(shown.figure.startsWith(format.format(line.row.value)), `riga ${index}: indice «${shown.figure}»`);
    counted += 1;
  });
  assert.equal(counted, ranking.rows.length, "righe e salti contano tutti gli Stati");
  const first = must(listed[0], "prima riga");
  assert.equal(first.rank, "1", "la prima riga è il primo posto");
  const top = Math.max(...ranking.rows.map(row => Math.round(row.value * 10)));
  assert.equal(Math.round(must(ranking.rows[0], "primo").value * 10), top, "il primo ha l'indice più alto");
  const table = await page.locator("#inequality-europe .inequality-ranking-table tbody tr").evaluateAll(rows =>
    rows.map(row => ({
      rank: (row.querySelector("td")?.textContent ?? "").trim(),
      name: (row.querySelector("th")?.textContent ?? "").trim(),
      figure: (row.querySelectorAll("td")[1]?.textContent ?? "").replace(/\s+/g, " ").trim(),
      italy: row.classList.contains("is-italy")
    }))
  );
  assert.equal(table.length, ranking.rows.length, "la tabella ha tutti gli Stati con il dato");
  ranking.rows.forEach((row, index) => {
    const shown = must(table[index], `riga di tabella ${index}`);
    assert.equal(shown.rank, `${row.rank}${row.tied ? "=" : ""}`, `tabella ${index}: posizione, con «=» a pari cifra`);
    assert.equal(shown.name, stateName(LOCALE[lang], row.geo), `tabella ${index}: nome`);
    assert.ok(shown.figure.startsWith(format.format(row.value)), `tabella ${index}: indice`);
    assert.equal(shown.italy, row.geo === ITALY_GEO, `tabella ${index}: solo l'Italia è evidenziata`);
  });
  for (let index = 1; index < table.length; index += 1) {
    const before = must(ranking.rows[index - 1], "riga precedente");
    const here = must(ranking.rows[index], "riga");
    assert.ok(Math.round(before.value * 10) >= Math.round(here.value * 10), `tabella ${index}: dal più alto al più basso`);
  }
}

for (const lang of LANG_LIST) {
  check(run, "DIS-06", `/disuguaglianza (${lang}): la classifica breve e la tabella intera dicono le posizioni dello snapshot`, async ({ open }) => {
    const page = await open("/disuguaglianza", { lang });
    await openAllDetails(page);
    await assertRanking(page, lang, lastOf(rankingYears(inequality), "anni della classifica"));
  });
}

// Un anno in cui l'Italia è a pari merito con un altro Stato, se c'è.
function tiedYear(): number | null {
  return rankingYears(inequality).find(year => italyPosition(year)?.tied === true) ?? null;
}

// Preme il comando «Tutti gli anni» dentro i «Dettagli» della scheda e sceglie l'anno nell'elenco.
async function pickYear(card: Locator, year: number): Promise<void> {
  const details = card.locator("details.card-details").first();
  if (!(await details.evaluate(node => node instanceof HTMLDetailsElement && node.open))) await details.locator(":scope > summary").click();
  await card.locator("[data-all-years]").first().click();
  await card.locator(`.year-picker .year-chip[data-year="${year}"]:visible`).first().click();
  await settle(card.page());
}

for (const lang of LANG_LIST) {
  check(
    run,
    "DIS-07",
    `/disuguaglianza (${lang}): l'anno scelto sul grafico del Gini porta la risposta, la differenza dall'UE-27 e l'indirizzo`,
    async ({ open }) => {
      const page = await open("/disuguaglianza", { lang });
      const card = page.locator("#inequality-gini");
      const slider = card.locator("[role=slider]").first();
      await slider.focus();
      await slider.press("ArrowLeft");
      await settle(page);
      const points = inequality.gini.italy;
      const chosen = must(points.at(-2), "penultimo anno");
      assert.deepEqual(await readAnswer(card), normalized(seriesAnswer(lang, "gini", chosen.year)));
      const union = must(pointAt(inequality.gini.eu27, chosen.year), "UE-27 dell'anno scelto");
      const gap = (Math.round(chosen.value * 10) - Math.round(union.value * 10)) / 10;
      const readout = norm((await card.locator(".playground-readout").textContent()) ?? "");
      assert.ok(readout.includes(oneDecimal(lang, union.value)), `la lettura dà l'UE-27 dello stesso anno: ${oneDecimal(lang, union.value)}`);
      assert.ok(readout.includes(norm(signedPoints(TRANSLATE[lang], inequalityFormat(LOCALE[lang]), gap))), `e la differenza sulle cifre mostrate: ${gap}`);
      const search = new URL(page.url()).searchParams;
      assert.equal(search.get("scene"), "gini", `l'indirizzo porta la scheda: ${page.url()}`);
      assert.equal(search.get("anno"), String(chosen.year), "e l'anno scelto");
    }
  );
}

check(
  run,
  "DIS-08",
  "/disuguaglianza: in un anno senza il dato dell'UE-27 la pagina scrive «n.d.» con il motivo, non zero, e non scrive la differenza",
  async ({ open }) => {
    const missing = inequality.poverty.italy.find(point => pointAt(inequality.poverty.eu27, point.year) === null);
    if (missing === undefined) return;
    for (const lang of LANG_LIST) {
      const page = await open(`/disuguaglianza?scene=poverty&anno=${missing.year}`, { lang });
      const card = page.locator("#inequality-poverty");
      const t = TRANSLATE[lang];
      assert.deepEqual(await readAnswer(card), normalized(seriesAnswer(lang, "poverty", missing.year)), `${lang}: la risposta è quella dell'Italia`);
      const blocks = await card.locator(".playground-readout > div").evaluateAll(list =>
        list.map(node => ({
          label: (node.querySelector("span")?.textContent ?? "").trim(),
          value: (node.querySelector("b")?.textContent ?? "").trim(),
          note: (node.querySelector("small")?.textContent ?? "").trim()
        }))
      );
      const union = must(
        blocks.find(block => block.label === t`UE-27`),
        "la cifra dell'UE-27"
      );
      assert.equal(union.value, t`n.d.`, `${lang}: l'UE-27 è «n.d.»`);
      assert.equal(union.note, t`Eurostat non pubblica il dato dell’UE-27 per il ${missing.year}`, `${lang}: con il motivo`);
      const difference = must(
        blocks.find(block => block.label === t`Differenza dall’UE-27`),
        "la differenza"
      );
      assert.equal(difference.value, t`n.d.`, `${lang}: nessuna differenza scritta`);
      assert.doesNotMatch(
        norm((await card.locator(".playground-readout").textContent()) ?? ""),
        /(?<![\d.,])0(?:[.,]0)?\s?%/,
        `${lang}: nessuno zero al posto del dato`
      );
    }
  }
);

for (const lang of LANG_LIST) {
  check(
    run,
    "DIS-09",
    `/disuguaglianza (${lang}): scegliendo un anno nella classifica cambiano posizione, lista, tabella e indirizzo, e i pari merito lo dicono`,
    async ({ open }) => {
      const years = rankingYears(inequality);
      const picks = [...new Set([must(years.at(-3), "terzultimo anno"), ...(tiedYear() === null ? [] : [must(tiedYear(), "anno a pari merito")])])];
      const page = await open("/disuguaglianza", { lang, width: 1280, height: 800 });
      const card = page.locator("#inequality-europe");
      for (const year of picks) {
        await pickYear(card, year);
        const expected = europeAnswer(lang, year);
        assert.deepEqual(await readAnswer(card), normalized(expected), `${year}: la posizione dell'Italia`);
        await assertRanking(page, lang, year);
        const search = new URL(page.url()).searchParams;
        assert.equal(search.get("scene"), "europe", `${year}: scena nell'indirizzo`);
        assert.equal(search.get("anno"), String(year), `${year}: anno nell'indirizzo`);
      }
    }
  );
}

for (const lang of LANG_LIST) {
  for (const scene of DIS_SCENES) {
    check(
      run,
      "DIS-10",
      `/disuguaglianza?scene=${scene}&anno=… (${lang}): porta alla scheda giusta, in vista, con la risposta di quell'anno`,
      async ({ open }) => {
        const years =
          scene === "europe"
            ? rankingYears(inequality)
            : scene === "gini"
              ? inequality.gini.italy.map(point => point.year)
              : inequality.poverty.italy.map(point => point.year);
        const year = must(years.at(-3), "terzultimo anno");
        const page = await open(`/disuguaglianza?scene=${scene}&anno=${year}`, { lang });
        const id = DIS_CARD[scene].slice(1);
        const top = await cardTop(page, id);
        // La prima scheda non fa scorrere la pagina (SITO-60): resta in cima, con la scheda nella prima
        // schermata sotto l'apertura, che con i caratteri di Linux in CI è più alta (scheda a 439 px).
        if (scene === DIS_SCENES[0]) {
          assert.equal(await page.evaluate(() => window.scrollY), 0, "con la prima scheda la pagina resta in cima");
          assert.ok(top >= 0 && top < 844, `la prima scheda è nella prima schermata (bordo superiore a ${Math.round(top)} px)`);
        } else {
          assert.ok(top >= 0 && top < 844 / 2, `la scheda è in vista (bordo superiore a ${Math.round(top)} px)`);
        }
        const expected = answerFor(lang, scene, year);
        assert.deepEqual(await readAnswer(page.locator(DIS_CARD[scene])), normalized(expected), "con la risposta di quell'anno");
        for (const other of DIS_SCENES.filter(item => item !== scene)) {
          const latest = answerFor(lang, other, latestYear(other));
          assert.deepEqual(await readAnswer(page.locator(DIS_CARD[other])), normalized(latest), `la scheda «${other}» resta sull'ultimo anno`);
        }
      }
    );
  }
}

check(
  run,
  "DIS-11",
  "/disuguaglianza?scene=…&anno=1999: un anno che la serie non ha è ignorato, la scheda mostra l'ultimo anno, senza errori in console",
  async ({ open }) => {
    for (const scene of ["gini", "poverty"] as const) {
      const page = await open(`/disuguaglianza?scene=${scene}&anno=1999`);
      const expected = answerFor("it", scene, latestYear(scene));
      assert.deepEqual(await readAnswer(page.locator(DIS_CARD[scene])), normalized(expected), `${scene}: ultimo anno`);
      const logged = (await page.consoleMessages({ filter: "all" })).filter(
        message => message.type() === "error" && !message.location().url.includes("/_vercel/")
      );
      assert.deepEqual(
        logged.map(message => message.text()),
        [],
        `${scene}: console pulita`
      );
      assert.deepEqual(await page.pageErrors({ filter: "all" }), [], `${scene}: nessuna eccezione`);
    }
  }
);

check(
  run,
  "DIS-12",
  "/disuguaglianza: un anno scelto nella scheda della povertà, poi EN: il link porta solo scene e anno, e la pagina inglese resta su quella scheda e quell'anno; IT riporta indietro",
  async ({ open }) => {
    const page = await open("/disuguaglianza", { width: 1280, height: 800 });
    const card = page.locator("#inequality-poverty");
    const slider = card.locator("[role=slider]").first();
    await slider.focus();
    await slider.press("ArrowLeft");
    await slider.press("ArrowLeft");
    await settle(page);
    const chosen = must(inequality.poverty.italy.at(-3), "terzultimo anno della povertà");
    await page.locator('.lang-toggle a[hreflang="en"]').dispatchEvent("contextmenu");
    const href = (await page.locator('.lang-toggle a[hreflang="en"]').getAttribute("href")) ?? "";
    const params = new URL(href, page.url()).searchParams;
    assert.deepEqual([...params.keys()].sort(), ["anno", "scene"], `il link porta solo scheda e anno: ${href}`);
    assert.equal(params.get("anno"), String(chosen.year));
    await page.locator('.lang-toggle a[hreflang="en"]').click();
    await page.waitForURL(url => url.pathname === "/en/disuguaglianza");
    await page.waitForSelector("#inequality-poverty:not([aria-busy='true'])");
    await settle(page);
    const search = new URL(page.url()).searchParams;
    assert.equal(search.get("scene"), "poverty", `la pagina inglese porta la scheda: ${page.url()}`);
    assert.equal(search.get("anno"), String(chosen.year), "e l'anno");
    const expected = seriesAnswer("en", "poverty", chosen.year);
    assert.deepEqual(await readAnswer(page.locator("#inequality-poverty")), normalized(expected), "la risposta inglese è dello stesso anno");
    const top = await cardTop(page, "inequality-poverty");
    assert.ok(top >= -5 && top < 800 / 2, `e la pagina scorre fino alla scheda (bordo superiore a ${Math.round(top)} px)`);
    await page.locator('.lang-toggle a[hreflang="it"]').click();
    await page.waitForURL(url => url.pathname === "/disuguaglianza");
    await page.waitForSelector("#inequality-poverty:not([aria-busy='true'])");
    await settle(page);
    const back = seriesAnswer("it", "poverty", chosen.year);
    assert.deepEqual(await readAnswer(page.locator("#inequality-poverty")), normalized(back), "IT riporta allo stesso anno");
  }
);

check(
  run,
  "DIS-13",
  "/disuguaglianza: «Condividi» nei «Dettagli» copia un indirizzo con scene e anno, e aprirlo riporta alla stessa scheda e allo stesso anno",
  async ({ open }) => {
    const first = await open("/disuguaglianza", { width: 1280, height: 800, share: "clipboard" });
    const card = first.locator("#inequality-gini");
    const slider = card.locator("[role=slider]").first();
    await slider.focus();
    await slider.press("ArrowLeft");
    await settle(first);
    const chosen = must(inequality.gini.italy.at(-2), "penultimo anno");
    await card.locator("details.card-details > summary").click();
    await card.locator(".playground-share").click();
    await first.waitForFunction(() => document.documentElement.dataset["e2eShared"] !== undefined);
    const copied = new URL(must((await sharedUrls(first))[0], "indirizzo copiato"), first.url());
    assert.equal(copied.searchParams.get("scene"), "gini", `l'indirizzo copiato: ${copied.search}`);
    assert.equal(copied.searchParams.get("anno"), String(chosen.year));
    const second = await open(`${copied.pathname}${copied.search}`, { width: 1280, height: 800 });
    const expected = seriesAnswer("it", "gini", chosen.year);
    assert.deepEqual(await readAnswer(second.locator("#inequality-gini")), normalized(expected));
  }
);

check(
  run,
  "DIS-14",
  "/disuguaglianza: i grafici nel tempo hanno l'Italia e l'UE-27 tratteggiata sullo stesso grafico, asse da zero, senza legenda",
  async ({ open }) => {
    const page = await open("/disuguaglianza", { width: 1280, height: 800 });
    for (const scene of ["gini", "poverty"] as const) {
      const report = must(await page.evaluate(readChart, DIS_CARD[scene]), `${scene}: il grafico è disegnato`);
      assert.ok(
        report.lengths.length >= 2 && report.lengths.every(length => length > 0),
        `${scene}: più di una serie disegnata (${report.lengths.join(", ")})`
      );
      assert.ok(report.dashed >= 1, `${scene}: l'UE-27 è tratteggiata`);
      assert.equal(report.yMin, 0, `${scene}: l'asse parte da zero`);
      assert.equal(await page.locator(`${DIS_CARD[scene]} [class*='legend']`).count(), 0, `${scene}: nessuna legenda HTML`);
      const text = norm(await page.locator(`${DIS_CARD[scene]} .playground-stage`).innerText());
      assert.ok(text.includes("UE-27") && text.includes("Italia"), `${scene}: i nomi stanno sul grafico («${text.slice(-40)}»)`);
    }
  }
);

check(
  run,
  "DIS-15",
  "/disuguaglianza a 390 px: con i «Dettagli» aperti le righe della classifica non tagliano nome, cifra e nota, e la tabella resta dentro la scheda",
  async ({ open }) => {
    for (const lang of LANG_LIST) {
      const page = await open("/disuguaglianza", { lang, width: 390, height: 844 });
      await openAllDetails(page);
      const problems = await page.evaluate(() => {
        const found: string[] = [];
        const card = document.getElementById("inequality-europe");
        if (card === null) return ["manca la scheda"];
        const cardBox = card.getBoundingClientRect();
        for (const row of card.querySelectorAll(".inequality-row")) {
          for (const part of [row, ...row.querySelectorAll(".bar-row-name, .bar-row-figure")]) {
            if (part.scrollWidth > part.clientWidth + 1)
              found.push(`${part.className}: contenuto più largo del riquadro (${part.scrollWidth} su ${part.clientWidth})`);
            if (part.getBoundingClientRect().right > cardBox.right + 0.5) found.push(`${part.className}: esce dalla scheda`);
          }
        }
        for (const table of card.querySelectorAll(".card-table")) {
          const box = table.getBoundingClientRect();
          if (box.right > cardBox.right + 0.5 || box.left < cardBox.left - 0.5) found.push("la tabella esce dalla scheda");
        }
        return found;
      });
      assert.deepEqual(problems, [], lang);
    }
  }
);

for (const lang of LANG_LIST) {
  check(run, "DIS-16", `/disuguaglianza (${lang}): il rimando in fondo porta a /ricchezza, nella lingua della pagina, e risponde`, async ({ open }) => {
    const page = await open("/disuguaglianza", { lang });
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
    const page = await open("/disuguaglianza", { lang });
    await openAllDetails(page);
    // L'unica frase con «peggiore» è la negazione della didascalia: «non il peggiore».
    const text = norm((await page.locator("main").textContent()) ?? "").replace(
      norm(rankingCaption(TRANSLATE[lang], lastOf(rankingYears(inequality), "anni"))),
      ""
    );
    assert.doesNotMatch(text, /\b(migliore|migliori|peggiore|peggiori|best|worst|worse|better)\b/i, lang);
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
  interest: "/debito-pubblico#debt-interest",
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

    // Il residuo di /regioni: entrate meno spese senza gli interessi sul debito (guida CPT, 5.3).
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
        assert.ok(link.text.startsWith(TRANSLATE[lang]`Apri la pagina`), `${id}: il testo («${link.text}»)`);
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
      assert.equal(new URL(page.url()).hash, "#debt-interest");
      await page.waitForSelector("#debt-interest");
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
