// Controlli della pagina /disuguaglianza: numeri derivati dagli snapshot e interazioni IT/EN.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Page } from "playwright";
import { must } from "../../src/site/errors.ts";
import { EN } from "../../src/site/i18n/en.ts";
import { inequalityTexts } from "../../src/site/inequality-model.ts";
import { translator } from "../../src/site/leads.ts";
import { isInequalitySnapshot } from "../../src/site/types.ts";
import type { InequalityPoint, InequalitySnapshot, Translate } from "../../src/site/types.ts";
import { check, coinPilesShape, firstScreen, openAllDetails, settle, startE2E } from "./harness.ts";
import { assertCoinPilesAnswerAt } from "./harness-f.ts";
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
// Sul modello A2 dal 29 ottobre 2026 (consegna in docs/design/developer-handoff, «Disuguaglianza»);
// dal 14 dicembre 2026 su «Il dato parla da sé»: una forma per domanda, nessuna .bar-row, riquadro o
// didascalia, l'anno dei redditi nelle schede e quello dell'indagine nei dettagli.
// Le cifre attese si rifanno qui a mano dallo snapshot (la classifica S80/S20, le medie stimate dei
// quinti, la somma delle quote); il modello serve solo per le frasi intere, tradotte.

const DIS_PATH = "/disuguaglianza";
const DIS_QUESTION: Readonly<Record<Lang, string>> = { it: "Quanto distano i redditi alti da quelli bassi?", en: "How far apart are high and low incomes?" };
const DIS_STEPS: Readonly<Record<Lang, readonly string[]>> = {
  it: ["E gli altri paesi dell’UE?", "In Italia la distanza si sta riducendo?", "Come si dividono 100 euro di reddito?", "Quanti sono a rischio di povertà?"],
  en: [
    "What about the other EU countries?",
    "Is the gap getting smaller in Italy?",
    "How is €100 of income divided?",
    "How many people are at risk of poverty?"
  ]
};
const EU27 = "EU27_2020";
const QUINTILE_CODES = ["QU1", "QU2", "QU3", "QU4", "QU5"] as const;

function disValue(points: readonly InequalityPoint[], year: number): number | null {
  return points.find(point => point.year === year)?.value ?? null;
}

// L'ultima indagine che hanno tutti i 27 paesi e l'UE-27, e la posizione dell'Italia dal rapporto più alto.
const DIS_RATIO = ((): { readonly year: number; readonly italy: number; readonly eu: number; readonly rank: number } => {
  for (let year = 2030; year >= 2004; year -= 1) {
    const values = inequality.ratio.countries.map(country => disValue(country.points, year));
    const eu = disValue(inequality.ratio.eu27, year);
    if (eu === null || values.some(value => value === null)) continue;
    const italy = must(disValue(inequality.ratio.italy, year), "Italia");
    const known = values.filter((value): value is number => value !== null);
    const rank = 1 + known.filter(value => Math.round(value * 100) > Math.round(italy * 100)).length;
    return { year, italy, eu, rank };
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
    `/disuguaglianza (${lang}): la prima frase dà il rapporto S80/S20 dell'Italia e dell'UE in euro per ogni euro, con l'anno dei redditi, già nell'HTML`,
    async ({ open }) => {
      const page = await open(DIS_PATH, { lang });
      const expected = disText(lang, "ineq-lead");
      for (const figure of [twoDecimals(lang, DIS_RATIO.italy), twoDecimals(lang, DIS_RATIO.eu), String(DIS_RATIO.year - 1)])
        assert.ok(expected.includes(figure), `${figure} nella frase «${expected}»`);
      assert.ok(!expected.includes(String(DIS_RATIO.year)), "l'anno dell'indagine resta nei dettagli");
      assert.equal(await servedText(page, "#disuguaglianza-intro-answer"), expected, "la frase è già nell'HTML servito");
      assert.equal(norm(await page.locator("#disuguaglianza-intro-answer").innerText()), expected, "e a dati arrivati resta la stessa");
      assert.equal(await page.locator("#disuguaglianza-intro-answer").evaluate(node => node.tagName), "B", "in grassetto");
    }
  );
}

for (const lang of LANG_LIST) {
  check(run, "DIS-20", `/disuguaglianza (${lang}): cinque domande in ordine, numerate, ognuna con la sua forma, senza scheda scura`, async ({ open }) => {
    const page = await open(DIS_PATH, { lang, width: 1280, height: 900 });
    const order = ["#disuguaglianza-intro-answer", "#distanza", "#paesi", "#storia", "#quinti", "#poverta", ".related-questions"];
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
      [1, 2, 3, 4, 5].map(n => (lang === "it" ? `Domanda ${String(n)} di 5` : `Question ${String(n)} of 5`))
    );
    assert.deepEqual((await page.locator("main .thread-step > h2").allInnerTexts()).map(norm), DIS_STEPS[lang]);
    assert.equal(await page.locator("main .analysis-card-dark").count(), 0, "nessuna scheda scura");
    // Una forma per domanda: quadrati che si contano, una classifica con i nomi, una linea, pile di monete sopra le persone, 100 quadratini.
    assert.equal(await page.locator("#distanza .ratio-blocks").count(), 1);
    assert.equal(await page.locator("#paesi .rank-bars").count(), 1);
    assert.equal(await page.locator("#storia #inequality-ratio-chart").count(), 1);
    assert.equal(await page.locator("#quinti .coin-stacks.is-five.has-who").count(), 1);
    assert.equal(await page.locator("#poverta .unit-blocks").count(), 1);
    assert.equal(await page.locator("main [data-reveal]").count(), 5, "i cinque disegni entrano allo scorrimento");
    assert.equal(await page.locator("main :is(.bar-row, .card-callout, .card-caption)").count(), 0, "nessuna barra, riquadro o didascalia");
  });
}

for (const width of [390, 1280] as const) {
  check(
    run,
    "DIS-21",
    `/disuguaglianza a ${String(width)} px: domanda 1, un quadrato per ogni euro, uno al 20% più povero e il rapporto al più ricco, Italia sopra l'UE con lo stesso quadrato`,
    async ({ open }) => {
      const page = await open(DIS_PATH, { width, height: 900 });
      const card = page.locator("#distanza");
      // La frase d'apertura dice già il rapporto: la scheda non lo ripete sopra i quadrati.
      assert.equal(await card.locator(".playground-answer").count(), 0, "nessuna risposta ripetuta nella scheda");
      assert.deepEqual((await card.locator(".ratio-name").allInnerTexts()).map(norm), ["Italia", "UE"]);
      // Sotto ogni gruppo di quadrati una graffa con i suoi euro: 1 € al più povero, il rapporto al più ricco.
      assert.deepEqual((await card.locator(".ratio-brace").allInnerTexts()).map(norm), [
        "1 €",
        `${twoDecimals("it", DIS_RATIO.italy)} €`,
        "1 €",
        `${twoDecimals("it", DIS_RATIO.eu)} €`
      ]);
      const braces = await card.locator(".ratio-block").evaluateAll(blocks =>
        blocks.map(block =>
          [
            [".ratio-track.is-base .ratio-fill", ".ratio-sum.is-base .ratio-brace"],
            [".ratio-track:not(.is-base) .ratio-fill", ".ratio-sum:not(.is-base) .ratio-brace"]
          ].map(([fillSelector, braceSelector]) => {
            const fill = block.querySelector(fillSelector ?? "")?.getBoundingClientRect();
            const brace = block.querySelector(braceSelector ?? "")?.getBoundingClientRect();
            return {
              left: (brace?.left ?? 0) - (fill?.left ?? 0),
              width: (brace?.width ?? 0) - (fill?.width ?? 0),
              below: (brace?.top ?? 0) - (fill?.bottom ?? 0)
            };
          })
        )
      );
      for (const pair of braces.flat())
        assert.ok(
          Math.abs(pair.left) < 1 && Math.abs(pair.width) < 1 && pair.below >= 0,
          `la graffa sta sotto il suo gruppo, larga quanto lui: ${JSON.stringify(pair)}`
        );
      assert.equal(await card.locator(".ratio-block.is-answer").count(), 1, "solo la fila dell'Italia in primario");
      // Un quadrato del 20% più povero e sette di scala per il più ricco, tutti dello stesso lato nelle due
      // righe: la parte piena è larga quanto i suoi euro, i quadrati sono quadrati, le due file partono
      // dallo stesso punto.
      const rows = await card.locator(".ratio-block").evaluateAll(blocks =>
        blocks.map(block => {
          const base = block.querySelector(".ratio-track.is-base .ratio-fill")?.getBoundingClientRect();
          const track = block.querySelector(".ratio-track:not(.is-base)")?.getBoundingClientRect();
          const fill = block.querySelector(".ratio-track:not(.is-base) .ratio-fill")?.getBoundingClientRect();
          return {
            base: base?.width ?? 0,
            baseHeight: base?.height ?? 0,
            left: track?.left ?? 0,
            share: (fill?.width ?? 0) / (track?.width ?? 1),
            cell: (track?.width ?? 0) / 7,
            height: fill?.height ?? 0
          };
        })
      );
      [DIS_RATIO.italy, DIS_RATIO.eu].forEach((value, index) => {
        const row = must(rows[index], "fila");
        assert.ok(Math.abs(row.share - value / 7) < 0.005, `fila ${String(index + 1)}: ${String(row.share)}`);
        assert.ok(Math.abs(row.height - (row.cell - 2)) < 1, `fila ${String(index + 1)}: quadrati alti quanto larghi`);
        assert.ok(Math.abs(row.base - row.cell) < 1 && Math.abs(row.baseHeight - (row.cell - 2)) < 1, `fila ${String(index + 1)}: un euro, un quadrato`);
      });
      assert.ok(Math.abs(must(rows[0], "Italia").left - must(rows[1], "UE").left) < 0.5, "Italia e UE sulla stessa linea di partenza");
      assert.equal(await card.locator(".unit-key").isVisible(), true, "la riga che dice che cos'è un quadrato");
      await card.locator("details.card-details > summary").click();
      const details = norm(await card.locator(".card-details-body").innerText());
      assert.match(details, /due gruppi di persone, non due persone/);
    }
  );

  check(
    run,
    "DIS-28",
    `/disuguaglianza a ${String(width)} px: domanda 2, i 27 paesi con i nomi dal rapporto più alto, l'Italia in primario, l'UE tratteggiata, posizione e tabella nei dettagli`,
    async ({ open }) => {
      const page = await open(DIS_PATH, { width, height: 900 });
      const card = page.locator("#paesi");
      assert.equal(norm(await card.locator(".playground-answer b").innerText()), `${String(DIS_RATIO.rank)}ª più alta`);
      const bars = card.locator(".rank-bars");
      await bars.scrollIntoViewIfNeeded();
      await settle(page);
      const rows = await bars.locator(".rank-bar").evaluateAll(items =>
        items.map(item => ({
          answer: item.classList.contains("is-answer"),
          name: item.querySelector(".rank-bar-name")?.textContent ?? "",
          figure: item.querySelector(".rank-bar-value")?.textContent ?? "",
          left: item.querySelector(".rank-bar-fill")?.getBoundingClientRect().left ?? 0,
          width: item.querySelector(".rank-bar-fill")?.getBoundingClientRect().width ?? 0
        }))
      );
      const values = inequality.ratio.countries.map(country => must(disValue(country.points, DIS_RATIO.year), country.geo)).sort((a, b) => b - a);
      assert.deepEqual(
        rows.map(row => norm(row.figure)),
        values.map(value => `${twoDecimals("it", value)} €`)
      );
      assert.deepEqual(
        rows.filter(row => row.answer).map(row => row.name),
        ["Italia"]
      );
      const longest = must(rows[0], "prima riga");
      rows.forEach((row, index) => {
        assert.ok(Math.abs(row.left - longest.left) < 1, `${row.name}: la barra parte da zero`);
        assert.ok(
          Math.abs(row.width / longest.width - must(values[index], row.name) / must(values[0], "primo")) < 0.01,
          `${row.name}: lunghezza in proporzione`
        );
      });
      const label = bars.locator(".rank-bars-guide b");
      assert.equal(norm(await label.innerText()), `UE ${twoDecimals("it", DIS_RATIO.eu)} €`);
      await card.locator("details.card-details > summary").click();
      const rank = norm(await card.locator('[data-lead="ineq-ratio-rank"]').innerText());
      assert.ok(rank.includes(`${String(DIS_RATIO.rank)}ª`) && rank.includes("calcolata dal portale"), rank);
      assert.equal(await card.locator('[data-inequality-table="countries"] tbody tr').count(), 28, "i 27 paesi e, in fondo, l'UE-27");
    }
  );
}

check(
  run,
  "DIS-22",
  "/disuguaglianza: domanda 3, i due capi della linea dell'Italia, una linea da zero con l'UE tratteggiata, le medie stimate solo nei dettagli e dette stime del portale",
  async ({ open }) => {
    const page = await open(DIS_PATH, { width: 1280, height: 900 });
    const card = page.locator("#storia");
    const first = must(inequality.ratio.italy[0], "prima indagine");
    const last = lastOf(inequality.ratio.italy, "ultima indagine");
    assert.equal(norm(await card.locator(".playground-answer b").innerText()), `Da ${twoDecimals("it", first.value)} € a ${twoDecimals("it", last.value)} €`);
    assert.equal(norm(await card.locator(".playground-answer span").innerText()), `In Italia, nel ${String(first.year - 1)} e nel ${String(last.year - 1)}`);
    // I due capi non dicono che cosa c'è in mezzo: la nota dice il punto più alto della linea.
    const peak = inequality.ratio.italy.reduce((best, point) => (point.value > best.value ? point : best), first);
    // Se l'ultimo valore è il più basso della serie la nota risponde anche «Sì».
    const ending = `${twoDecimals("it", peak.value)} €, nel ${String(peak.year - 1)}.`;
    const lowest = inequality.ratio.italy.every(point => point.year === last.year || point.value > last.value);
    assert.equal(
      norm(await card.locator(".playground-answer small").innerText()),
      lowest
        ? `Sì, con alti e bassi: è il valore più basso dal ${String(first.year - 1)}. Il più alto è ${ending}`
        : `In mezzo è salita e scesa: il valore più alto è ${ending}`
    );
    assert.equal(await card.locator(".stage-echart").count(), 1, "un grafico solo");
    await page.locator("#inequality-ratio-chart svg").waitFor();
    const chart = await page.evaluate(readChart, "#storia .chart-panel");
    assert.ok(chart !== null && chart.dashed >= 1, "l'UE tratteggiata");
    assert.equal(chart.yMin, 0, "l'asse parte da zero");
    const visible = norm(await card.innerText());
    assert.doesNotMatch(visible, /stimat|euro correnti/, "nessuna media stimata in vista");
    await openAllDetails(page);
    const details = norm((await card.locator(".card-details-body").allInnerTexts()).join(" "));
    assert.match(details, /stime del portale.*euro correnti, non corretti per l’inflazione/);
    assert.ok((await card.locator('[data-inequality-table="estimates"] tbody tr').count()) > 10, "la tabella delle medie stimate");
    const euFirst = must(inequality.ratio.eu27[0], "UE-27").year;
    const euRow = must(
      (await card.locator('[data-inequality-table="ratio"] tbody tr').allInnerTexts()).map(norm).find(row => row.startsWith(String(euFirst - 1))),
      "riga prima dell'UE-27"
    );
    assert.match(euRow, /n\.d\.$/, "un anno senza dato è «n.d.», non zero");
  }
);

for (const width of [390, 1280] as const) {
  check(
    run,
    "DIS-23",
    `/disuguaglianza a ${String(width)} px: domanda 4, cinque pile di monete alte quanto le quote sopra venti persone ciascuna, dalle 20 più povere alle 20 più ricche, la più ricca è la risposta`,
    async ({ open }) => {
      const page = await open(DIS_PATH, { width, height: 900 });
      const card = page.locator("#quinti");
      const year = Math.min(...QUINTILE_CODES.map(code => lastOf(inequality.shares[code], code).year));
      const values = QUINTILE_CODES.map(code => must(disValue(inequality.shares[code], year), code));
      const sum = values.reduce((total, value) => total + value, 0);
      assert.ok(Math.abs(sum - 100) <= 0.3, String(sum));
      assert.equal(norm(await card.locator(".playground-answer b").innerText()), `${oneDecimal("it", must(values[4], "QU5"))} €`);
      await card.locator(".coin-stacks").scrollIntoViewIfNeeded();
      await settle(page);
      // Le quote pubblicate, senza riproporzionarle: ogni pila ha tante monete quanta è la sua quota.
      const piles = await coinPilesShape(card.locator(".coin-stacks"));
      assertCoinPilesAnswerAt(piles, values, 4, "DIS-23");
      assert.deepEqual(
        piles.map(pile => norm(pile.figure)),
        values.map(value => `${oneDecimal("it", value)} €`)
      );
      assert.deepEqual(
        piles.map(pile => norm(pile.name)),
        ["Le 20 più povere", "Le 20 medio-basse", "Le 20 in mezzo", "Le 20 medio-alte", "Le 20 più ricche"]
      );
      // Sotto ogni pila le sue venti persone, una figura per ciascuna: quattro righe da cinque, larghe
      // cinque figure e dentro la colonna della pila.
      const people = await card.locator(".coin-stack").evaluateAll(stacks =>
        stacks.map(stack => {
          const who = stack.querySelector(".coin-who");
          const rows = [...(who?.querySelectorAll("i") ?? [])].map(row => row.getBoundingClientRect());
          const figure = who ? parseFloat(getComputedStyle(who).getPropertyValue("--who")) : 0;
          const box = stack.getBoundingClientRect();
          return {
            rows: rows.length,
            perRow: rows.map(row => (figure > 0 ? Math.round(row.width / figure) : 0)),
            inside: rows.every(row => row.left >= box.left - 0.5 && row.right <= box.right + 0.5)
          };
        })
      );
      for (const [index, group] of people.entries()) {
        assert.equal(group.rows, 4, `gruppo ${String(index + 1)}: quattro righe`);
        assert.deepEqual(group.perRow, [5, 5, 5, 5], `gruppo ${String(index + 1)}: cinque figure per riga, venti in tutto`);
        assert.ok(group.inside, `gruppo ${String(index + 1)}: le figure stanno nella colonna della pila`);
      }
      assert.doesNotMatch(norm(await card.locator(".unit-key").innerText()), /10 persone/, "nessuna figura vale dieci persone");
      await card.locator("details.card-details > summary").click();
      assert.match(norm(await card.locator(".card-details-body").innerText()), /Non sono 100 euro a testa/);
      assert.equal(await card.locator('[data-inequality-table="shares"] tbody tr').count(), 6, "i cinque quinti e la somma");
    }
  );
}

check(
  run,
  "DIS-24",
  "/disuguaglianza: domanda 5, 100 quadratini per l'Italia e per l'UE nella stessa indagine, le soglie della persona sola e della famiglia nella nota, i grafici da zero nei dettagli",
  async ({ open }) => {
    const page = await open(DIS_PATH, { width: 1280, height: 900 });
    const card = page.locator("#poverta");
    const year = lastOf(inequality.threshold.A1, "soglia").year;
    const italy = must(disValue(inequality.poverty.italy, year), "Italia");
    const eu = must(disValue(inequality.poverty.eu27, year), "UE-27");
    assert.equal(norm(await card.locator(".playground-answer b").innerText()), oneDecimal("it", italy));
    assert.equal(norm(await card.locator(".playground-answer span").innerText()), `Su 100 persone in Italia nel ${String(year - 1)}, a rischio di povertà`);
    assert.ok(
      norm(await card.locator(".playground-answer small").innerText()).includes(
        `meno di ${must(disValue(inequality.threshold.A1, year), "persona sola").toLocaleString("de-DE")} € l’anno dopo le tasse; per una coppia con due figli sotto i 14 anni, meno di ${must(disValue(inequality.threshold.A2_CH2_LT14, year), "famiglia").toLocaleString("de-DE")} €`
      )
    );
    assert.deepEqual((await card.locator(".unit-name").allInnerTexts()).map(norm), ["Italia", "UE"]);
    assert.deepEqual((await card.locator(".unit-count").allInnerTexts()).map(norm), [`${oneDecimal("it", italy)} su 100`, `${oneDecimal("it", eu)} su 100`]);
    // La distanza fra le due griglie, scritta accanto alla cifra dell'Italia: differenza delle due quote
    // pubblicate a un decimale.
    const gap = (Math.round(italy * 10) - Math.round(eu * 10)) / 10;
    assert.equal(
      norm(await card.locator(".unit-gap").innerText()),
      gap === 0 ? "come l’UE" : `${oneDecimal("it", Math.abs(gap))} su 100 ${gap > 0 ? "in più" : "in meno"} dell’UE`
    );
    // I quadratini pieni sono la quota arrotondata all'unità: 25 per riga, quattro righe.
    const filled = await card.locator(".unit-block").evaluateAll(blocks =>
      blocks.map(block =>
        [...block.querySelectorAll(".unit-row")].reduce((total, row) => {
          const fill = row.firstElementChild?.getBoundingClientRect().width ?? 0;
          return total + Math.round((fill / row.getBoundingClientRect().width) * 25);
        }, 0)
      )
    );
    assert.deepEqual(filled, [Math.round(italy), Math.round(eu)]);
    assert.equal(await card.locator("#poverty-history").getAttribute("open"), null);
    await card.locator("#poverty-history > summary").click();
    await page.locator("#inequality-threshold-chart svg").waitFor();
    for (const selector of ["#poverty-history .chart-panel:first-child", "#poverty-history .chart-panel:last-child"]) {
      const chart = await page.evaluate(readChart, selector);
      assert.equal(chart?.yMin, 0, `${selector}: l'asse parte da zero`);
    }
    await openAllDetails(page);
    const details = norm((await card.locator(".card-details-body").allInnerTexts()).join(" "));
    assert.match(details, /non la povertà assoluta/);
    assert.ok(
      norm(await card.locator('[data-lead="ineq-threshold-family"]').innerText()).includes(
        `${must(disValue(inequality.threshold.A2_CH2_LT14, year), "famiglia").toLocaleString("de-DE")} €`
      )
    );
  }
);

for (const lang of LANG_LIST) {
  check(
    run,
    "DIS-25",
    `/disuguaglianza (${lang}): ogni risposta dice l'anno dei redditi, e i dettagli dicono che l'indagine è quella dell'anno dopo`,
    async ({ open }) => {
      const page = await open(DIS_PATH, { lang });
      const labels = (await page.locator("main .playground-answer span").allInnerTexts()).map(norm);
      // Quattro risposte nelle schede: la prima domanda la dice la frase d'apertura, che ha il suo anno.
      assert.equal(labels.length, 4);
      assert.match(norm(await page.locator("#disuguaglianza-intro-answer").innerText()), lang === "it" ? /^Nel \d{4}\b/ : /^In \d{4}\b/);
      for (const label of labels) assert.match(label, lang === "it" ? /\bnel \d{4}\b/ : /\bin \d{4}\b/, label);
      for (const label of labels) assert.doesNotMatch(label, /indagine|survey/, label);
      await openAllDetails(page);
      const text = norm((await page.locator("main").textContent()) ?? "");
      assert.match(text, lang === "it" ? /l’indagine è quella dell’anno dopo/ : /the survey is the one of the year after/);
      const row = norm(await page.locator('[data-inequality-table="ratio"] tbody tr').first().innerText());
      assert.match(row, lang === "it" ? /^\d{4} \(redditi \d{4}\)/ : /^\d{4} \(\d{4} incomes\)/, "la tabella dice tutti e due gli anni");
    }
  );
}

// Una prova per indirizzo: tutte in una sola sfioravano il limite di tempo.
for (const [path, id] of [
  ["/disuguaglianza?scene=gini&anno=2020", "distanza"],
  ["/disuguaglianza?scene=europe", "paesi"],
  ["/disuguaglianza?scene=poverty&anno=2015", "poverta"],
  ["/disuguaglianza#inequality-poverty", "poverta"],
  ["/disuguaglianza#inequality-gini", "distanza"]
] as const) {
  check(run, "DIS-26", `il link della pagina di prima ${path} porta alla domanda nuova, e l'indirizzo resta senza parametri`, async ({ open }) => {
    const page = await open(path);
    await settle(page);
    const url = new URL(page.url());
    assert.equal(url.search, "", `${path}: nessun parametro`);
    assert.equal(url.hash, `#${id}`, path);
    const top = await cardTop(page, id);
    assert.ok(top >= -1 && top < 450, `${path}: #${id} in vista (${String(top)})`);
  });
}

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
