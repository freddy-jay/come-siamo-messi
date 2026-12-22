// I controlli di docs/comportamento-atteso.md per /pensioni (PEN), /lavoro (LAV), /crescita (CRE) e
// /pressione-fiscale (PRF), tutte sul modello A2 dal 29 ottobre 2026. I numeri attesi si ricavano da
// public/data/pensions.json e come-va.json (a mano, o con le funzioni pure del sito per le frasi intere),
// non si scrivono a mano: la prossima sincronizzazione li cambia. Gli strumenti di misura comuni stanno in
// harness.ts; qui ci sono solo i comandi di queste pagine.
import assert from "node:assert/strict";
import { assertComposition } from "./composition-geometry.ts";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Locator, Page } from "playwright";
import { must } from "../../src/site/errors.ts";
import { quarterPeriod } from "../../src/site/come-va-model.ts";
import type { Period } from "../../src/site/come-va-model.ts";
import { EN } from "../../src/site/i18n/en.ts";
import { translator } from "../../src/site/leads.ts";
import { pensionsTexts, SPENDING_CATEGORIES } from "../../src/site/pensions-model.ts";
import { numberFormat } from "../../src/site/text.ts";
import { isComeVaSnapshot, isGrowthRatesSnapshot, isPensionsSnapshot, isTaxItemsSnapshot } from "../../src/site/types.ts";
import type { ComeVaSnapshot, Government, PensionsSnapshot, TaxItemsSnapshot, Translate } from "../../src/site/types.ts";
import { LANGS, THEMES, assertPairBars, check, firstScreen, horizontalOverflow, openAllDetails, scaleBarRows, settle, startE2E } from "./harness.ts";
import { assertCrowdGrid, assertRefBar, crowdGridShape, refBarsShape } from "./harness-c.ts";
import type { Lang } from "./harness.ts";
import { assertRankBars, rankBarsShape } from "./harness-d.ts";
import { E2EError, PROJECT_ROOT } from "./services.ts";

const run = await startE2E();

// ─── Dati e formati ──────────────────────────────────────────────────────────────────────────

async function loadSnapshot<T>(name: string, guard: (value: unknown) => value is T): Promise<T> {
  const parsed: unknown = JSON.parse(await readFile(join(PROJECT_ROOT, "public", "data", `${name}.json`), "utf8"));
  if (!guard(parsed)) throw new E2EError(`public/data/${name}.json non ha la forma del suo tipo in src/site/types.ts`);
  return parsed;
}

const pensions: PensionsSnapshot = await loadSnapshot("pensions", isPensionsSnapshot);
const comeVa: ComeVaSnapshot = await loadSnapshot("come-va", isComeVaSnapshot);
const taxItems: TaxItemsSnapshot = await loadSnapshot("tax-items", isTaxItemsSnapshot);
const growthRates = await loadSnapshot("growth-rates", isGrowthRatesSnapshot);

const MINUS = String.fromCharCode(0x2212);

// Spazi indivisibili e a capo ridotti a uno spazio: si confronta il testo che si legge.
function norm(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

const FORMATS = {
  it: {
    whole: numberFormat("it-IT", { maximumFractionDigits: 0 }),
    one: numberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
    two: numberFormat("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  },
  en: {
    whole: numberFormat("en-GB", { maximumFractionDigits: 0 }),
    one: numberFormat("en-GB", { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
    two: numberFormat("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  }
} as const;

// Il testo che si legge (nascosto escluso), con gli spazi ridotti.
async function readText(locator: Locator): Promise<string> {
  return norm(await locator.innerText());
}

// ─── /pensioni ───────────────────────────────────────────────────────────────────────────────
// Sul modello A2 dal 29 ottobre 2026 (consegna in docs/design/developer-handoff, «Pensioni»): la
// risposta in apertura, poi cinque domande. Le cifre attese si rifanno qui dallo snapshot (l'ultimo
// anno con Italia e UE-27, i beneficiari per 100 occupati dei quattro paesi nello stesso anno); il
// modello serve solo per le frasi intere, tradotte.

const PEN_PATH = "/pensioni";
const PEN_QUESTION: Readonly<Record<Lang, string>> = { it: "Quanto pesano le pensioni?", en: "How much of GDP goes to pensions?" };
const PEN_STEPS: Readonly<Record<Lang, readonly string[]>> = {
  it: [
    "Come è cambiato questo peso?",
    "Quali pensioni formano il totale?",
    "Quanti pensionati e quante persone che lavorano?",
    "Quanto riceve in media un pensionato?"
  ],
  en: [
    "How has this share changed?",
    "Which pensions make up the total?",
    "How many pensioners and how many people in work?",
    "How much does a pensioner receive on average?"
  ]
};
const PEN_TRANSLATE: Readonly<Record<Lang, Translate>> = { it: translator({}), en: translator(EN) };
const PEN_LOCALE: Readonly<Record<Lang, string>> = { it: "it-IT", en: "en-GB" };

function penText(lang: Lang, key: string): string {
  return norm(must(must(pensionsTexts(PEN_TRANSLATE[lang], PEN_LOCALE[lang], pensions), "le frasi di /pensioni")[key], key));
}

// L'ultimo anno con la quota sul PIL dell'Italia e dell'UE-27.
const PEN_WEIGHT = must(pensions.gdpShare.filter(row => row.italy !== null && row.eu27 !== null).at(-1), "l'ultimo anno con Italia e UE-27");

// I quattro paesi nell'ultimo anno che hanno tutti, con beneficiari e occupati: beneficiari / occupati × 100.
const PEN_PEOPLE = ((): { readonly year: number; readonly rows: readonly { readonly geo: string; readonly value: number }[] } => {
  const years = [...new Set(pensions.countries.map(row => row.year))].sort((left, right) => right - left);
  for (const year of years) {
    const rows = ["IT", "FR", "DE", "ES"].flatMap(geo => {
      const row = pensions.countries.find(item => item.geo === geo && item.year === year);
      return row?.beneficiaries != null && row.employed !== null ? [{ geo, value: (row.beneficiaries / row.employed) * 100 }] : [];
    });
    if (rows.length === 4) return { year, rows: [...rows].sort((left, right) => right.value - left.value) };
  }
  throw new E2EError("pensions.json non ha un anno comune ai quattro paesi");
})();

async function servedPenText(page: Page, selector: string): Promise<string> {
  return page.evaluate(async (target: string) => {
    const html = await (await fetch(location.pathname, { cache: "no-store" })).text();
    return new DOMParser().parseFromString(html, "text/html").querySelector(target)?.textContent.replace(/\s+/g, " ").trim() ?? "";
  }, selector);
}

interface PenChart {
  readonly dashed: number;
  readonly yMin: number | null;
}

function readPenChart(selector: string): PenChart | null {
  const library: unknown = Reflect.get(window, "echarts");
  const node = document.querySelector(`${selector} [_echarts_instance_]`) ?? document.querySelector(`${selector}[_echarts_instance_]`);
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
  let dashed = 0;
  for (const entry of Array.isArray(rawSeries) ? rawSeries : []) {
    if (typeof entry !== "object" || entry === null) continue;
    const style: unknown = Reflect.get(entry, "lineStyle");
    if (typeof style === "object" && style !== null && Reflect.get(style, "type") === "dashed") dashed += 1;
  }
  const rawAxis: unknown = Reflect.get(option, "yAxis");
  const axis: unknown = Array.isArray(rawAxis) ? rawAxis[0] : rawAxis;
  const min: unknown = typeof axis === "object" && axis !== null ? Reflect.get(axis, "min") : null;
  return { dashed, yMin: typeof min === "number" ? min : null };
}

async function penCardTop(page: Page, id: string): Promise<number> {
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

for (const lang of LANGS) {
  check(run, "PEN-01", `/pensioni (${lang}): l'h1 è la domanda del menu e sta già nell'HTML servito`, async ({ open }) => {
    const page = await open(PEN_PATH, { lang });
    const screen = await firstScreen(page);
    assert.equal(screen.h1, PEN_QUESTION[lang]);
    assert.equal(screen.menuQuestion, PEN_QUESTION[lang], "e il menu la dice uguale");
    assert.equal(await servedPenText(page, "main h1"), PEN_QUESTION[lang], "nell'HTML servito, prima di ogni script");
  });
}

for (const lang of LANGS) {
  check(
    run,
    "PEN-34",
    `/pensioni (${lang}): la prima frase dà la spesa in euro, poi quella ogni 100 euro di PIL dell'Italia e dell'UE-27 nello stesso anno, già nell'HTML`,
    async ({ open }) => {
      const page = await open(PEN_PATH, { lang });
      const expected = penText(lang, "pens-lead");
      for (const figure of [
        FORMATS[lang].two.format(must(PEN_WEIGHT.italy, "Italia")),
        FORMATS[lang].two.format(must(PEN_WEIGHT.eu27, "UE-27")),
        String(PEN_WEIGHT.year)
      ])
        assert.ok(expected.includes(norm(figure)), `${figure} nella frase «${expected}»`);
      assert.equal(await servedPenText(page, "#pensioni-intro-answer"), expected, "la frase è già nell'HTML servito");
      assert.equal(norm(await page.locator("#pensioni-intro-answer").innerText()), expected, "e a dati arrivati resta la stessa");
      assert.equal(await page.locator("#pensioni-intro-answer").evaluate(node => node.tagName), "B", "in grassetto");
    }
  );
}

for (const lang of LANGS) {
  check(
    run,
    "PEN-35",
    `/pensioni (${lang}): cinque domande in ordine, numerate, poi «Altre domande» chiuso, senza commutatore e senza scheda scura`,
    async ({ open }) => {
      const page = await open(PEN_PATH, { lang, width: 1280, height: 900 });
      const order = ["#pensioni-intro-answer", "#peso", "#storia", "#composizione", "#persone", "#media", "#pensioni-altre", ".related-questions"];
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
      assert.deepEqual(
        (await page.locator("main .thread-question").allInnerTexts()).map(norm),
        [1, 2, 3, 4, 5].map(n => (lang === "it" ? `Domanda ${String(n)} di 5` : `Question ${String(n)} of 5`))
      );
      assert.deepEqual((await page.locator("main .thread-step > h2").allInnerTexts()).map(norm), PEN_STEPS[lang]);
      assert.equal(await page.locator("main .analysis-card-dark").count(), 0, "nessuna scheda scura");
      assert.equal(await page.locator("#value-mode-switch, [data-value-mode]").count(), 0, "nessun «Come pubblicato / Rivalutato a oggi»");
      assert.equal(
        await page.locator("#pensioni-altre").evaluate(node => node instanceof HTMLDetailsElement && node.open),
        false,
        "«Altre domande» parte chiuso"
      );
      const next = page.locator("p.next-chapter a");
      assert.equal(await next.getAttribute("href"), lang === "it" ? "/debito-pubblico" : "/en/debito-pubblico");
    }
  );
}

check(
  run,
  "PEN-36",
  "/pensioni: domanda 1, Italia e UE-27 come due barre sulla stessa scala da zero, la distanza come tratto della barra italiana, il limite visibile senza aprire nulla",
  async ({ open }) => {
    const page = await open(PEN_PATH, { width: 1280, height: 900 });
    const card = page.locator("#peso");
    const italy = must(PEN_WEIGHT.italy, "Italia");
    const eu = must(PEN_WEIGHT.eu27, "UE-27");
    // La quota del PIL è detta in euro ogni 100 euro di PIL, sopra le due barre, con l'anno e il limite:
    // la cifra dell'Italia sta nella frase d'apertura e sulla sua barra, non una terza volta nella scheda.
    assert.equal(
      norm(await card.locator(".unit-key").innerText()),
      `${String(PEN_WEIGHT.year)}: euro in pensioni ogni 100 euro di PIL. Tutte le pensioni, non solo quelle pagate dallo Stato.`,
      "il limite si legge senza aprire nulla"
    );
    assert.equal(await card.locator(".playground-answer").count(), 0, "la cifra non si ripete nella scheda");
    assert.equal(
      await card.locator(".scale-bars").getAttribute("class"),
      italy < eu ? "scale-bars is-pair is-below has-marks" : "scale-bars is-pair has-marks"
    );
    const rows = await scaleBarRows(card);
    assert.deepEqual(
      rows.map(row => norm(row.name)),
      ["Italia", "UE"]
    );
    assert.deepEqual(
      rows.map(row => norm(row.value)),
      [`${FORMATS.it.two.format(italy)} €`, `${FORMATS.it.two.format(eu)} €`]
    );
    assert.equal(
      norm(must(rows[1], "UE").note),
      (PEN_WEIGHT.flags?.["eu27"] ?? "").includes("p") ? "Il dato UE può ancora cambiare" : "",
      "la nota di Eurostat sta accanto alla barra dell'UE"
    );
    // La distanza è scritta sotto il suo tratto, a parole: nessuno deve fare la sottrazione.
    assert.equal(norm(must(rows[0], "Italia").note), `${FORMATS.it.two.format(Math.abs(italy - eu))} € in ${italy < eu ? "meno" : "più"} dell’UE`);
    assert.equal(await card.locator(".bar-row, .dot-strip").count(), 0, "due barre da zero, non punti");
    const ticks = (await card.locator(".dot-strip-scale .bar-scale > span").allInnerTexts()).map(text => Number.parseFloat(norm(text).replace(",", ".")));
    const limit = must(ticks.at(-1), "il limite della scala");
    assert.equal(ticks[0], 0, "la scala parte da zero");
    assert.equal(ticks[1], limit / 2, "la tacca di mezzo è la metà");
    assert.ok(limit >= italy && limit >= eu, `la scala (${String(limit)}) contiene i due valori`);
    // La barra dell'UE è lunga il suo valore; quella dell'Italia arriva al più basso dei due e il tratto
    // che segue è la distanza, sulla stessa scala.
    assertPairBars(rows, italy, eu, limit, "/pensioni, domanda 1");
    // La cifra della distanza comincia dove comincia il suo tratto e resta dentro la barra.
    const label = await card.locator(".scale-bar-note > b").evaluate(node => {
      const track = node.closest(".scale-bar")?.querySelector(".scale-bar-track")?.getBoundingClientRect();
      const gap = node.closest(".scale-bar")?.querySelector(".scale-bar-gap")?.getBoundingClientRect();
      const box = node.getBoundingClientRect();
      return track === undefined || gap === undefined ? null : { from: box.left - gap.left, inside: box.right <= track.right + 0.5 };
    });
    assert.ok(label !== null && label.from >= -1 && label.inside, "la cifra della distanza sta sotto il suo tratto, dentro la barra");
    assert.equal(await card.locator(".card-callout").count(), 0, "nessuna avvertenza sotto il disegno");
    await card.locator("details.card-details > summary").click();
    const details = norm(await card.locator(".card-details-body").innerText());
    assert.match(details, /ESSPROS, il sistema con cui/, "ESSPROS spiegato nei dettagli");
    assert.match(details, /valore dei 27 paesi di oggi \(UE-27\)/, "che cos'è «UE» è detto nei dettagli");
    assert.match(details, /quota del PIL \(prodotto interno lordo\) che Eurostat pubblica in percentuale \(PC_GDP\), detta in euro/);
    assert.match(details, /differenza fra le due quote: calcolo del portale/, "la distanza è un calcolo del portale");
  }
);

check(
  run,
  "PEN-37",
  "/pensioni: domanda 2, la serie della quota sul PIL da zero con il massimo segnato, l'UE-27 tratteggiata da quando c'è, i buchi restano buchi",
  async ({ open }) => {
    const page = await open(PEN_PATH, { width: 1280, height: 900 });
    const card = page.locator("#storia");
    const first = must(
      pensions.gdpShare.find(row => row.italy !== null),
      "primo anno"
    );
    assert.equal(
      norm(await card.locator(".playground-answer b").innerText()),
      norm(`Da ${FORMATS.it.two.format(must(first.italy, "primo"))} a ${FORMATS.it.two.format(must(PEN_WEIGHT.italy, "ultimo"))} €`)
    );
    assert.equal(norm(await card.locator(".playground-answer small").innerText()), penText("it", "pens-history-note"));
    assert.equal(await card.locator(".card-callout").count(), 0, "nessuna avvertenza sotto il grafico");
    assert.match(
      norm((await card.locator("article > details.card-details .card-details-body").textContent()) ?? ""),
      /È una quota del PIL: cambia quando cambia la spesa, ma anche quando cambia il PIL\./,
      "che è una quota, e cambia anche con il PIL, resta nei dettagli"
    );
    assert.equal(await card.locator(".card-caption").count(), 0, "nessuna didascalia che descrive il grafico");
    await page.locator("#pensions-history-chart svg, #pensions-history-chart canvas").first().waitFor();
    const chart = await page.evaluate(readPenChart, "#pensions-history-chart");
    assert.ok(chart !== null, "il grafico c'è");
    assert.equal(chart.yMin, 0, "l'asse parte da zero");
    assert.ok(chart.dashed >= 1, "l'UE-27 tratteggiata");
    // Il massimo della frase è scritto sul disegno, con anno e valore.
    const peak = pensions.gdpShare.reduce((best, row) => ((row.italy ?? 0) > (best.italy ?? 0) ? row : best));
    const peakLabel = norm(`${String(peak.year)} · ${FORMATS.it.two.format(must(peak.italy, "massimo"))} €`);
    const labels = (await page.locator("#pensions-history-chart svg text").allTextContents()).map(norm);
    if (peak.year !== PEN_WEIGHT.year) assert.ok(labels.includes(peakLabel), `«${peakLabel}» sul grafico: ${labels.join(" | ")}`);
    await card.locator(".chart-panel details.card-details > summary").click();
    const rows = (await card.locator('[data-pensions-table="history"] tbody tr').allInnerTexts()).map(norm);
    assert.equal(rows.length, pensions.gdpShare.length, "una riga per anno");
    const euFirst = must(
      pensions.gdpShare.find(row => row.eu27 !== null),
      "primo anno UE-27"
    ).year;
    const before = must(
      rows.find(row => row.startsWith(String(euFirst - 1))),
      "l'anno prima dell'UE-27"
    );
    assert.match(before, /n\.d\.$/, "un anno senza dato è «n.d.», non zero");
  }
);

check(
  run,
  "PEN-38",
  "/pensioni: domanda 3, le categorie pubblicate come barre da zero su una scala da 0 a 100 euro di pensioni, dalla più grande, i mancanti e gli importi completi nei dettagli",
  async ({ open }) => {
    const page = await open(PEN_PATH, { width: 1280, height: 900 });
    const card = page.locator("#composizione");
    const row = must(pensions.expenditure.at(-1), "ultimo anno della spesa");
    const parts = SPENDING_CATEGORIES.flatMap(key => (row[key] === null ? [] : [row[key]])).sort((left, right) => right - left);
    const covered = parts.reduce<number>((sum, value) => sum + value, 0);
    const lead = must(parts[0], "la categoria più grande");
    const perHundred = (value: number): number => (value / Math.max(row.total, covered)) * 100;
    const euros = (value: number): string => `${FORMATS.it.one.format(perHundred(value))} €`;
    assert.equal(norm(await card.locator(".playground-answer b").innerText()), euros(lead));
    assert.equal(
      norm(await card.locator(".playground-answer span").innerText()),
      `A chi ha raggiunto l’età della pensione, ${String(row.year)}`,
      "sopra la cifra, a chi va"
    );
    assert.equal(norm(await card.locator(".playground-answer small").innerText()), norm(penText("it", "pens-mix-note")));
    assert.ok(
      norm(penText("it", "pens-mix-note")).startsWith(
        `ogni 100 euro di pensioni, la parte più grande. Calcolo di questo sito: ${FORMATS.it.one.format(lead / 1e9)} miliardi di euro su ${FORMATS.it.one.format(row.total / 1e9)}.`
      ),
      "i due importi, con l'unità per esteso, e la cifra detta calcolo del sito"
    );
    assert.equal(await card.locator(".bar-row, .treemap, .coin-stacks").count(), 0, "né righe, né tasselli, né pile");
    // Una barra per parte, dalla più grande, sulla scala da 0 a 100 euro di pensioni: lunga quanto i suoi
    // euro ogni 100, senza minimo (una faccia di moneta intera faceva sembrare grande 0,6 €).
    const values = [...parts.slice(0, 4), parts.slice(4).reduce((sum, value) => sum + value, 0)];
    const bars = await scaleBarRows(card);
    assert.deepEqual(
      bars.map(bar => bar.name),
      ["A chi ha raggiunto l’età della pensione", "Ai familiari di chi è morto", "A chi va in pensione in anticipo", "Invalidità", "Altre pensioni"],
      "le barre dicono chi riceve la pensione, non la parola della fonte"
    );
    assert.deepEqual(
      bars.map(bar => norm(bar.value)),
      values.map(value => euros(value)),
      "accanto a ogni nome i suoi euro ogni 100 di pensioni"
    );
    bars.forEach((bar, index) => {
      const expected = perHundred(must(values[index], "valore"));
      assert.ok(Math.abs(bar.fill - expected) <= 0.5, `barra ${String(index + 1)}: ${String(bar.fill)}%, attesi ${String(expected)}`);
      assert.equal(bar.answer, index === 0, "solo la parte più grande in primario");
    });
    assert.deepEqual((await card.locator(".dot-strip-scale .bar-scale > span").allInnerTexts()).map(norm), ["0", "50", "100 €"], "la scala è 0-100 euro");
    assert.equal(norm(await card.locator(".chart-axis-title").innerText()), "Euro ogni 100 euro di pensioni");
    assert.doesNotMatch(
      norm(await card.locator(".scale-bars").innerText()),
      /\((?:OLD|SRV|AOLD|DIS|ERLM|ERRC|PART|p)\)|n\.d\./,
      "niente codici o abbreviazioni nel disegno"
    );
    assert.equal(await card.locator(".card-callout").count(), 0, "nessuna avvertenza sotto il disegno");
    assert.match(penText("it", "pens-mix-note"), /Dati che possono ancora cambiare\.$/, "la nota di Eurostat è detta in parole accanto alla cifra");
    assert.equal(covered, row.total, "i sei importi pubblicati riconciliano al totale; PART resta mancante");
    await card.locator("details.card-details > summary").click();
    assert.equal(await card.locator('[data-pensions-table="mix"] tbody tr').count(), 10, "totale, sette categorie, somma e differenza");
    const missing = card.locator('[data-pensions-table="mix"] tbody tr', { hasText: "Pensioni parziali" });
    assert.match(norm(await missing.innerText()), /non (?:pubblicat|disponibil)/i, "la categoria senza dato resta nei dettagli, scritta per esteso");
    const details = norm(await card.locator(".card-details-body").innerText());
    assert.match(details, /Le 6 categorie disponibili sommano il totale/, "la somma è detta nei dettagli");
    assert.match(details, /possono sommare 100,1 o 99,9/, "l'arrotondamento delle cifre è detto nei dettagli");
    for (const name of ["Vecchiaia (OLD)", "Superstiti (SRV)", "Pensioni anticipate (AOLD)"])
      assert.ok(details.includes(name), `il nome ufficiale resta nei dettagli: ${name}`);
  }
);

check(
  run,
  "PEN-39",
  "/pensioni: domanda 4, beneficiari per 100 occupati di Italia, Francia, Germania e Spagna come quattro barre su una scala da 0 a 100, dal rapporto più alto, i limiti dichiarati, nessun totale UE",
  async ({ open }) => {
    const page = await open(PEN_PATH, { width: 1280, height: 900 });
    const card = page.locator("#persone");
    const italy = must(
      PEN_PEOPLE.rows.find(row => row.geo === "IT"),
      "Italia"
    );
    assert.equal(norm(await card.locator(".playground-answer b").innerText()), FORMATS.it.one.format(italy.value));
    assert.equal(
      norm(await card.locator(".playground-answer span").innerText()),
      `Italia, ${String(PEN_PEOPLE.year)}: pensionati ogni 100 persone che lavorano`
    );
    const names = { IT: "Italia", FR: "Francia", DE: "Germania", ES: "Spagna" } as const;
    // Una barra per paese su una scala da 0 a 100, dal rapporto più alto: lunga quanto i pensionati
    // ogni 100 persone che lavorano, con il nome e il numero sopra. Solo l'Italia in primario.
    const sorted = [...PEN_PEOPLE.rows].sort((a, b) => b.value - a.value);
    assert.equal(await card.locator(".scale-bars").getAttribute("class"), "scale-bars is-share is-tight");
    const bars = await scaleBarRows(card);
    assert.deepEqual(
      bars.map(bar => norm(bar.name)),
      sorted.map(row => (row.geo === "IT" || row.geo === "FR" || row.geo === "DE" || row.geo === "ES" ? names[row.geo] : row.geo))
    );
    assert.deepEqual(
      bars.map(bar => norm(bar.value)),
      sorted.map(row => `${FORMATS.it.one.format(row.value)} pensionati`),
      "ogni barra dice quanti pensionati conta"
    );
    assert.deepEqual(
      bars.map(bar => bar.answer),
      sorted.map(row => row.geo === "IT"),
      "solo l'Italia in primario"
    );
    sorted.forEach((row, index) => {
      const fill = must(bars[index], row.geo).fill;
      assert.ok(Math.abs(fill - Math.min(100, row.value)) <= 0.5, `${row.geo}: barra al ${String(fill)}%, attesi ${String(row.value)}`);
    });
    assert.deepEqual((await card.locator(".dot-strip-scale .bar-scale > span").allInnerTexts()).map(norm), ["0", "50", "100"], "la scala è 0-100");
    assert.equal(await card.locator(".bar-row, .unit-block").count(), 0, "barre da zero, non quadratini");
    assert.doesNotMatch(norm(await card.locator(".scale-bars").innerText()), /UE/, "nessun totale UE fra le barre");
    assert.equal(await card.locator(".card-callout").count(), 0, "nessuna avvertenza sotto il disegno");
    assert.equal(norm(await card.locator(".playground-answer small").innerText()), norm(penText("it", "pens-people-note")));
    assert.equal(norm(await card.locator(".chart-axis-title").innerText()), "Pensionati ogni 100 persone che lavorano", "la scala dice che cosa vale 100");
    assert.match(
      penText("it", "pens-people-note"),
      /milioni di pensionati e .* fra 15 e 64 anni che lavorano\. Calcolo di questo sito\.$/,
      "i due conteggi e l'età"
    );
    await card.locator("article > details.card-details > summary").click();
    const details = norm(await card.locator("article > details.card-details .card-details-body").innerText());
    assert.match(details, /^Note di Eurostat per il \d{4}/, "le note di Eurostat dell'anno aprono i dettagli, per esteso");
    assert.match(details, /«pensionati» sono i beneficiari di almeno una pensione e «persone che lavorano» gli occupati da 15 a 64 anni/);
    for (const rule of [/31 dicembre/, /all’estero/, /media dei quattro trimestri/, /Il totale UE non è usato come riferimento/, /dal rapporto più alto/])
      assert.match(details, rule, details);
    assert.equal(await card.locator('[data-pensions-table="people"] tbody tr').count(), 4, "i quattro paesi");
  }
);

check(
  run,
  "PEN-44",
  "/pensioni: domanda 5, la spesa per pensionato al mese dei quattro paesi come barre da zero, dall'importo più alto, detta media e calcolo del sito",
  async ({ open }) => {
    const page = await open(PEN_PATH, { width: 1280, height: 900 });
    const card = page.locator("#media");
    const names: Readonly<Record<string, string>> = { IT: "Italia", FR: "Francia", DE: "Germania", ES: "Spagna" };
    const rows = pensions.countries
      .filter(row => row.year === PEN_PEOPLE.year)
      .map(row => ({ geo: row.geo, value: must(row.expenditure, "spesa") / must(row.beneficiaries, "beneficiari") / 12 }))
      .sort((left, right) => right.value - left.value);
    const digits = (text: string): string => text.replace(/[^\d]/g, "");
    const italy = must(
      rows.find(row => row.geo === "IT"),
      "Italia"
    );
    assert.equal(digits(await card.locator(".playground-answer b").innerText()), String(Math.round(italy.value)));
    assert.match(norm(await card.locator(".playground-answer small").innerText()), /^È una media, con la tredicesima .*Calcolo di questo sito\.$/);
    const bars = await scaleBarRows(card);
    assert.deepEqual(
      bars.map(bar => norm(bar.name)),
      rows.map(row => names[row.geo])
    );
    assert.deepEqual(
      bars.map(bar => digits(bar.value)),
      rows.map(row => String(Math.round(row.value)))
    );
    const limit = Number(digits(must((await card.locator(".bar-scale > span").allInnerTexts()).at(-1), "limite")));
    bars.forEach((bar, index) => {
      const row = must(rows[index], "paese");
      assert.ok(Math.abs(bar.fill - (row.value / limit) * 100) <= 0.5, `${row.geo}: barra al ${String(bar.fill)}%`);
      assert.equal(bar.answer, row.geo === "IT", "solo l'Italia in primario");
    });
    await card.locator("article > details.card-details > summary").click();
    const details = norm(await card.locator(".card-details-body").innerText());
    for (const rule of [/Calcolo del portale/, /prima delle tasse/, /31 dicembre/, /prezzi diversi/, /Il totale UE non è usato/]) assert.match(details, rule);
    assert.equal(await card.locator('[data-pensions-table="average"] tbody tr').count(), 4, "i quattro paesi");
  }
);

// I disegni sotto il primo schermo entrano quando arrivano in vista, una volta sola; con «riduci
// movimento» sono fermi e finiti dall'inizio.
check(run, "PEN-43", "/pensioni: i disegni sotto il primo schermo entrano allo scorrimento, e con «riduci movimento» sono già finiti", async ({ open }) => {
  const page = await open(PEN_PATH, { width: 390, height: 844 });
  const states = (): Promise<readonly (string | null)[]> =>
    page.locator("main [data-reveal]").evaluateAll(nodes => nodes.map(node => node.getAttribute("data-reveal")));
  assert.deepEqual(
    await states(),
    ["", "pending", "pending", "pending", "pending"],
    "le prime barre sono in vista; linea, barre delle parti e le due file di barre dei paesi aspettano fuori dallo schermo"
  );
  assert.equal(await page.locator("#peso .scale-bars").isVisible(), true, "il primo disegno, in vista, non aspetta");
  const mixFill = page.locator("#composizione .scale-bar.is-answer .scale-bar-fill");
  // Revisione del 14 dicembre 2026: un disegno che aspetta si vede già intero, dal primo pixel che entra
  // nello schermo (SITO-98); l'entrata è solo un accento breve sul segno della risposta.
  const waiting = await mixFill.evaluate(node => ({ clip: getComputedStyle(node).clipPath, opacity: getComputedStyle(node).opacity }));
  assert.deepEqual(waiting, { clip: "none", opacity: "1" }, "in attesa la barra si vede già intera");
  const before = await page.locator("#composizione").evaluate(node => node.getBoundingClientRect().height);
  await page.locator("#composizione .scale-bars").scrollIntoViewIfNeeded();
  await page.locator('#composizione .scale-bars[data-reveal="in"]').waitFor();
  await settle(page);
  assert.equal(await page.locator("#composizione").evaluate(node => node.getBoundingClientRect().height), before, "entrando, la scheda non cambia altezza");
  assert.equal(await mixFill.evaluate(node => getComputedStyle(node).clipPath), "none", "entrata, la barra resta intera");
  assert.equal(await mixFill.evaluate(node => getComputedStyle(node).animationName), "mark-emphasis", "l'entrata è un accento sulla barra della risposta");
  await page.locator("#persone .scale-bars").scrollIntoViewIfNeeded();
  await page.locator('#persone .scale-bars[data-reveal="in"]').waitFor();
  const calm = await open(PEN_PATH, { width: 390, height: 844, reducedMotion: "reduce" });
  assert.deepEqual(
    await calm.locator("main [data-reveal]").evaluateAll(nodes => nodes.map(node => node.getAttribute("data-reveal"))),
    ["", "", "", "", ""],
    "con «riduci movimento» nessun disegno aspetta"
  );
  assert.equal(await calm.locator("#composizione .scale-bar.is-answer .scale-bar-fill").evaluate(node => getComputedStyle(node).clipPath), "none");
  assert.equal(await calm.locator("#peso .scale-bar-gap").evaluate(node => getComputedStyle(node).animationName), "none");
});

check(
  run,
  "PEN-40",
  "/pensioni: «Altre domande» apre la scheda delle entrate della protezione sociale, detta di tutta la protezione sociale",
  async ({ open }) => {
    const page = await open(PEN_PATH, { width: 1280, height: 900 });
    await page.locator("#pensioni-altre > summary").click();
    const card = page.locator("#finanziamento");
    assert.equal(await card.isVisible(), true);
    const row = must(pensions.receipts.at(-1), "ultimo anno delle entrate");
    const share = (value: number): string => `${FORMATS.it.one.format((value / row.total) * 100)}%`;
    const figures = (await card.locator(".bar-row-figure").allInnerTexts()).map(norm);
    assert.equal(figures.length, 4);
    assert.ok(must(figures[0], "totale").startsWith("100%"));
    [row.contributions, row.generalGovernment, row.other].forEach((value, index) => {
      assert.ok(must(figures[index + 1], "riga").startsWith(share(value)), `riga ${String(index + 1)}: ${must(figures[index + 1], "riga")}`);
    });
    await assertComposition(card.locator(".bar-rows"), row.total, [row.contributions, row.generalGovernment, row.other]);
    assert.match(norm(await card.locator(".card-callout").innerText()), /non solo delle pensioni/);
  }
);

// Una prova per indirizzo: tutte in una sola sfioravano il limite di tempo.
for (const [path, id] of [
  ["/pensioni?scene=spend&anno=2010", "peso"],
  ["/pensioni?scene=workers&anno=2015", "persone"],
  ["/pensioni#pensions-workers", "persone"],
  ["/pensioni?scene=funding&anno=2015&voce=generalGovernment", "finanziamento"],
  ["/pensioni?euro=oggi&scene=spend&anno=2010&da.pensioni.spend=2008&a.pensioni.spend=2023", "peso"]
] as const) {
  check(run, "PEN-41", `il link della pagina di prima ${path} porta alla domanda nuova, e l'indirizzo resta senza parametri`, async ({ open }) => {
    const page = await open(path);
    await settle(page);
    const url = new URL(page.url());
    assert.ok(
      ![...url.searchParams.keys()].some(key => key === "scene" || key === "anno" || key === "voce" || key.startsWith("da.") || key.startsWith("a.")),
      `${path}: nessun parametro di prima (${url.search})`
    );
    assert.equal(url.hash, `#${id}`, path);
    if (id === "finanziamento")
      assert.equal(await page.locator("#pensioni-altre").evaluate(node => node instanceof HTMLDetailsElement && node.open), true, "«Altre domande» si apre");
    const top = await penCardTop(page, id);
    assert.ok(top >= -1 && top < 450, `${path}: #${id} in vista (${String(top)})`);
  });
}

check(run, "PEN-41", "/pensioni: il link alle previsioni di popolazione, che non ci sono più, resta in cima, senza parametri", async ({ open }) => {
  const page = await open("/pensioni?scene=retirement&eta=65&anno=2030");
  await settle(page);
  assert.equal(new URL(page.url()).search, "", "le previsioni di popolazione non ci sono più: la pagina resta in cima, senza parametri");
});

check(run, "PEN-26", "niente mazzo di schede, fila di ancore sotto la prima scheda né occhiello «Analisi interattiva»", async ({ open }) => {
  const page = await open(PEN_PATH, { width: 1280, height: 900 });
  await openAllDetails(page);
  const report = await page.evaluate(() => ({
    eyebrow: /Analisi interattiva/i.test(document.body.innerText),
    anchors: document.querySelectorAll("main nav a[href^='#'], main [role='tablist'], #pensions-deck").length
  }));
  assert.deepEqual(report, { eyebrow: false, anchors: 0 });
});

for (const lang of LANGS) {
  check(run, "PEN-42", `/pensioni (${lang}): nessuna causa, nessun rapporto di finanziamento, nessun totale UE dei beneficiari`, async ({ open }) => {
    const page = await open(PEN_PATH, { lang, width: 1280, height: 900 });
    await openAllDetails(page);
    const text = norm(await page.locator("main").innerText());
    const causes = lang === "it" ? /per colpa|grazie a|a causa|covid|pandemi|crisi|riforma/i : /because of|thanks to|due to|covid|pandemic|crisis|reform/i;
    // «due to» appartiene al nome ufficiale di una categoria, non a una spiegazione del portale.
    const withoutOfficialCategory = text.replaceAll("Early retirement benefit due to reduced capacity to work", "");
    assert.doesNotMatch(withoutOfficialCategory, causes, "nessuna causa fuori dal nome ufficiale della categoria");
    const funding =
      lang === "it"
        ? /occupati per (ogni )?pensionato|lavorano per (ogni )?pensionato|pagano le pensioni/i
        : /workers per pensioner|employed per pensioner|pay for (the )?pensions/i;
    assert.doesNotMatch(text, funding, "il rapporto non è detto come finanziamento");
    assert.equal(await page.locator('#persone [data-pensions-table="people"] tbody tr').count(), 4, "nella tabella solo i quattro paesi, nessun totale UE");
  });
}

// ─── Governi e periodi (/crescita) ───────────────────────────────────────────────────────────

const GOVERNMENTS: readonly Government[] = comeVa.governments;

// Le serie disegnate in un grafico, lette dall'istanza di ECharts.
interface DrawnSeries {
  readonly id: string;
  readonly data: readonly (number | null)[];
}

function periodText(period: Period, lang: Lang): string {
  return period.quarter === null ? String(period.year) : `${lang === "it" ? "T" : "Q"}${period.quarter} ${period.year}`;
}

function signText(value: number): string {
  return value > 0 ? "+" : value < 0 ? MINUS : "±";
}

// L'articolo segue la pronuncia del numero: «dello 0,9%», «dell'8%», «del 12%»; così «dal/dall'/dallo»
// e «al/all'/allo».
function articleKind(value: number): 0 | 1 | 2 {
  const n = Math.floor(Math.abs(value));
  if (n === 0) return 0;
  return n === 1 || n === 8 || n === 11 || (n >= 80 && n <= 89) ? 1 : 2;
}

// ─── LAV ─────────────────────────────────────────────────────────────────────────────────────
// /lavoro sul modello A2 (29 ottobre 2026, consegna in docs/design/developer-handoff, «Lavoro»): l'apertura
// con la risposta, poi quattro domande. Le cifre attese si rifanno qui a mano dai tassi Eurostat di
// come-va.json (blocco labour), senza src/site/labour-model.ts, così un errore del modello non si copia
// nel test.

const LAV_PATH = "/lavoro";
const LABOUR = comeVa.labour;

function labourRate(indicator: "employment" | "activity", geo: "IT" | "EU27_2020", sex: "T" | "F" | "M"): readonly (number | null)[] {
  return LABOUR[indicator][geo][sex].values;
}

// L'ultimo trimestre in cui ci sono tutti i tassi che la pagina confronta: occupati per sesso in Italia e
// nell'UE-27, forze di lavoro totali di tutti e due.
const LAV_LAST = ((): number => {
  const lines = [
    ...(["IT", "EU27_2020"] as const).flatMap(geo => (["T", "F", "M"] as const).map(sex => labourRate("employment", geo, sex))),
    labourRate("activity", "IT", "T"),
    labourRate("activity", "EU27_2020", "T")
  ];
  let index = LABOUR.quarters.length - 1;
  while (index >= 0 && lines.some(line => line[index] == null)) index -= 1;
  return index;
})();
const LAV_QUARTER = must(LABOUR.quarters[LAV_LAST], "ultimo trimestre comune del lavoro");

function lavAt(indicator: "employment" | "activity", geo: "IT" | "EU27_2020", sex: "T" | "F" | "M", index: number = LAV_LAST): number {
  return must(labourRate(indicator, geo, sex)[index], `${indicator} ${geo} ${sex} al trimestre ${String(index)}`);
}

const round1 = (value: number): number => Math.round(value * 10) / 10;
const lavPercent = (value: number, lang: Lang = "it"): string => `${FORMATS[lang].one.format(value)}%`;

// L'articolo davanti alla percentuale, come lo dice la frase: «il 63,2%», «l’8,0%», «lo 0,5%».
function lavThe(value: number): string {
  return `${["lo ", "l’", "il "][articleKind(value)] ?? "il "}${lavPercent(value)}`;
}

// La rottura di serie italiana: i trimestri con il flag «b» di Eurostat.
const LAV_BREAKS = Object.entries(LABOUR.employment.IT.T.flags ?? {})
  .filter(([, flag]) => flag.includes("b"))
  .map(([quarter]) => quarter);

check(run, "LAV-01", "l'h1 è «Quante persone lavorano in Italia?» e in inglese è la domanda del menu, nei due temi", async ({ open }) => {
  for (const theme of THEMES) {
    const italian = await firstScreen(await open(LAV_PATH, { theme }));
    assert.equal(italian.h1, "Quante persone lavorano in Italia?");
    const english = await firstScreen(await open(LAV_PATH, { theme, lang: "en" }));
    assert.equal(english.h1, english.menuQuestion);
    assert.notEqual(english.h1, italian.h1);
  }
});

// I mesi del trimestre, come li scrive la pagina: «aprile-giugno 2026».
const QUARTER_MONTHS: Readonly<Record<Lang, readonly string[]>> = {
  it: ["gennaio-marzo", "aprile-giugno", "luglio-settembre", "ottobre-dicembre"],
  en: ["January to March", "April to June", "July to September", "October to December"]
};

function lavMonths(key: string, lang: Lang = "it"): string {
  const period = quarterPeriod(key);
  return `${must(QUARTER_MONTHS[lang][(period.quarter ?? 1) - 1], "mesi del trimestre")} ${String(period.year)}`;
}

check(
  run,
  "LAV-15",
  "la prima frase dà il tasso di occupazione dell'Italia e dell'UE nell'ultimo trimestre comune, detto con i suoi mesi",
  async ({ open }) => {
    const italy = lavAt("employment", "IT", "T");
    const eu = lavAt("employment", "EU27_2020", "T");
    for (const lang of LANGS) {
      const sentence = await readText((await open(LAV_PATH, { lang })).locator("#lavoro-intro-answer"));
      if (lang === "it")
        assert.equal(
          sentence,
          `Nel trimestre ${lavMonths(LAV_QUARTER)} in Italia lavorava ${lavThe(italy)} delle persone fra 15 e 64 anni. Nell’Unione europea (UE) ${lavThe(eu)}.`
        );
      else {
        assert.ok(sentence.startsWith(`In the quarter ${lavMonths(LAV_QUARTER, "en")},`), sentence);
        assert.ok(sentence.includes(lavPercent(italy, "en")) && sentence.includes(lavPercent(eu, "en")), sentence);
      }
    }
  }
);

check(run, "LAV-16", "a 390×844 il primo schermo ha h1 e frase, e prima della frase nessun comando", async ({ open }) => {
  const page = await open(LAV_PATH, { width: 390, height: 844 });
  const screen = await firstScreen(page);
  assert.equal(screen.h1, "Quante persone lavorano in Italia?");
  assert.ok(screen.answerInFirstScreen, "la frase sta nel primo schermo");
  assert.deepEqual(screen.controlsBeforeAnswer, [], "nessun comando prima della frase");
});

check(run, "LAV-17", "in ordine le cinque domande, numerate, senza scheda scura, poi «Continua» e le altre domande del gruppo", async ({ open }) => {
  const page = await open(LAV_PATH, { width: 1280, height: 800 });
  const order = ["#lavoro-intro-answer", "#tasso-occupazione", "#storia", "#donne-uomini", "#chi-non-lavora", "#perche-inattive", ".related-questions"];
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
  assert.deepEqual(positions, [...order.slice(0, -1).map(() => "prima"), "ultimo"], `in ordine: ${order.join(", ")}`);
  assert.deepEqual(
    await page.locator("main .thread-question").allInnerTexts(),
    [1, 2, 3, 4, 5].map(n => `Domanda ${String(n)} di 5`)
  );
  assert.deepEqual((await page.locator("main .thread-step > h2").allInnerTexts()).map(norm), [
    "È sempre stato così?",
    "E fra donne e uomini?",
    "E chi non lavora?",
    "Perché le persone inattive non lavorano?"
  ]);
  assert.equal(await page.locator("main .analysis-card-dark").count(), 0, "nessuna scheda scura");
  // Una forma per domanda: una barra con la linea dell'UE, una linea, due barre con la loro linea UE,
  // una griglia di 100 persone, una classifica. Nessuna riga a barre, nessun callout e nessuna didascalia sotto un disegno.
  assert.equal(await page.locator("main .bar-row").count(), 0, "nessuna barra");
  assert.equal(await page.locator("main .card-callout, main .analysis-card > .card-caption, main .step-visual .card-caption").count(), 0);
  assert.equal(await page.locator("main .stage-echart").count(), 1, "un solo grafico a linee");
  assert.equal(await page.locator("main .ref-bar").count(), 3, "l'Italia nella domanda 1, donne e uomini nella 3");
  assert.equal(await page.locator("main .crowd-grid").count(), 1, "una sola griglia di 100 persone");
  assert.equal(await page.locator(".related-questions .next-chapter").count(), 1, "«Continua» in fondo, con le altre domande");
});

check(
  run,
  "LAV-18",
  "domanda 1: la barra dell'Italia sulla scala da 0 a 100, la linea dell'UE sulla stessa scala e la parentesi della distanza, detta a parole",
  async ({ open }) => {
    for (const width of [390, 1280]) {
      const page = await open(LAV_PATH, { width, height: 844 });
      const card = page.locator("#tasso-occupazione");
      const italy = lavAt("employment", "IT", "T");
      const eu = lavAt("employment", "EU27_2020", "T");
      // La frase d'apertura ha già la cifra: la scheda la disegna e non la ripete in grande.
      assert.equal(await card.locator(".playground-answer").count(), 0, "nessuna cifra grande che ripete la frase");
      const [bar] = await refBarsShape(card.locator(".ref-bars"));
      const shape = must(bar, "la barra dell'Italia");
      assert.equal(norm(shape.name), "Italia");
      assert.equal(norm(shape.value), lavPercent(italy));
      assert.equal(norm(shape.reference), `UE ${lavPercent(eu)}`);
      const gap = round1(italy - eu);
      assert.equal(
        norm(shape.gap),
        gap === 0 ? "come l’UE" : `${FORMATS.it.one.format(Math.abs(gap))} su 100 in ${gap < 0 ? "meno" : "più"} dell’UE`,
        "la distanza a parole, senza «punti»"
      );
      assertRefBar(shape, italy, eu, `/lavoro domanda 1 a ${String(width)} px`);
      assert.deepEqual((await card.locator(".dot-strip-scale .bar-scale > span").allInnerTexts()).map(norm), ["0", "50", "100"], "la scala è 0-100");
      assert.equal(await card.locator(".unit-block, .dot-strip, .scale-bars").count(), 0, "una barra con la sua linea, non quadratini né due barre");
    }
  }
);

// Le serie disegnate in un grafico della pagina, lette dall'istanza di ECharts.
async function chartSeries(page: Page, id: string): Promise<readonly DrawnSeries[]> {
  await page.locator(`#${id} svg`).waitFor();
  return page.evaluate(nodeId => {
    const node = document.getElementById(nodeId);
    const library: unknown = Reflect.get(window, "echarts");
    if (node === null || typeof library !== "object" || library === null || !("getInstanceByDom" in library) || typeof library.getInstanceByDom !== "function")
      return [];
    const instance: unknown = Reflect.apply(library.getInstanceByDom, library, [node]);
    if (typeof instance !== "object" || instance === null || !("getOption" in instance) || typeof instance.getOption !== "function") return [];
    const option: unknown = Reflect.apply(instance.getOption, instance, []);
    const series: unknown = typeof option === "object" && option !== null && "series" in option ? option.series : null;
    if (!Array.isArray(series)) return [];
    return series.map((item: unknown) => {
      const seriesId = typeof item === "object" && item !== null && "id" in item ? String(item.id) : "";
      const raw: unknown = typeof item === "object" && item !== null && "data" in item ? item.data : [];
      return { id: seriesId, data: Array.isArray(raw) ? raw.map((value: unknown) => (typeof value === "number" ? value : null)) : [] };
    });
  }, id);
}

// Il minimo e il massimo dell'asse dei valori di un grafico.
async function valueAxisRange(page: Page, id: string): Promise<readonly [number, number]> {
  return page.evaluate(nodeId => {
    const node = document.getElementById(nodeId);
    const library: unknown = Reflect.get(window, "echarts");
    if (node === null || typeof library !== "object" || library === null || !("getInstanceByDom" in library) || typeof library.getInstanceByDom !== "function")
      return [NaN, NaN] as const;
    const instance: unknown = Reflect.apply(library.getInstanceByDom, library, [node]);
    if (typeof instance !== "object" || instance === null || !("getOption" in instance) || typeof instance.getOption !== "function") return [NaN, NaN] as const;
    const option: unknown = Reflect.apply(instance.getOption, instance, []);
    const axes: unknown = typeof option === "object" && option !== null && "yAxis" in option ? option.yAxis : null;
    const axis: unknown = Array.isArray(axes) ? axes[0] : null;
    const read = (key: string): number => (typeof axis === "object" && axis !== null && key in axis ? Number(Reflect.get(axis, key)) : NaN);
    return [read("min"), read("max")] as const;
  }, id);
}

check(
  run,
  "LAV-19",
  "domanda 2: da dove parte e dove arriva il tasso italiano; due linee intere da zero, la rottura di serie solo nei dettagli; la tabella ha tutti i trimestri",
  async ({ open }) => {
    const page = await open(LAV_PATH, { width: 1280, height: 800 });
    const card = page.locator("#storia");
    const italy = labourRate("employment", "IT", "T");
    const eu = labourRate("employment", "EU27_2020", "T");
    let first = 0;
    while (first < LABOUR.quarters.length && (italy[first] == null || eu[first] == null)) first += 1;
    assert.equal(
      await readText(card.locator(".playground-answer b")),
      `Da ${FORMATS.it.one.format(lavAt("employment", "IT", "T", first))} a ${lavPercent(lavAt("employment", "IT", "T"))}`
    );
    assert.doesNotMatch(await readText(card.locator(".playground-answer")), /\d%\s*in più|punti/, "nessuna variazione detta in percentuale o in punti");
    // «In ogni trimestre» si dice solo se è vero, rifatto qui sullo snapshot.
    const always = LABOUR.quarters.every((_, index) => {
      const a = eu[index];
      const b = italy[index];
      return index < first || index > LAV_LAST || a == null || b == null || a > b;
    });
    const gapAt = (index: number): string =>
      FORMATS.it.one.format(round1(lavAt("employment", "EU27_2020", "T", index) - lavAt("employment", "IT", "T", index)));
    assert.equal(
      await readText(card.locator(".playground-answer small")),
      always ? `La distanza dall’UE è passata da ${gapAt(first)} a ${gapAt(LAV_LAST)} su 100.` : ""
    );
    // Il grafico: una linea intera per l'Italia e una per l'UE, con tutti i valori, su un asse che parte
    // da zero. La rottura di serie non è un tratto mancante né un segno sulla tela.
    const lines = await chartSeries(page, "labour-total-chart");
    assert.deepEqual(lines.map(line => line.id).sort(), ["EU27_2020-T", "IT-T"]);
    const drawn = must(
      lines.find(line => line.id === "IT-T"),
      "linea dell'Italia"
    );
    LABOUR.quarters.forEach((_, index) => {
      assert.equal(drawn.data[index] ?? null, italy[index] ?? null, `Italia al trimestre ${String(index)}`);
    });
    assert.equal((await valueAxisRange(page, "labour-total-chart"))[0], 0, "l'asse dei valori parte da zero");
    assert.equal(await card.locator(".step-visual .card-caption").count(), 0, "nessuna didascalia sotto il grafico");
    const breakNote = await card.locator('[data-lead="labour-history-break"]').textContent();
    for (const quarter of LAV_BREAKS) assert.match(norm(breakNote ?? ""), new RegExp(quarterLabel(quarter)), "i dettagli dicono dove la serie si interrompe");
    const rows = card.locator('[data-labour-table="history"] tbody tr');
    assert.equal(await rows.count(), LABOUR.quarters.length, "un trimestre per riga, tutti");
    for (const quarter of LAV_BREAKS) {
      const cells = (
        await rows
          .filter({ hasText: quarterLabel(quarter) })
          .first()
          .locator("th, td")
          .allTextContents()
      ).map(norm);
      assert.equal(
        cells[1],
        `${FORMATS.it.one.format(lavAt("employment", "IT", "T", LABOUR.quarters.indexOf(quarter)))} (b)`,
        "il valore segnalato porta il suo flag"
      );
    }
  }
);

check(
  run,
  "LAV-20",
  "domanda 3: donne e uomini, ognuno sulla sua barra da 0 a 100 con la linea del proprio dato UE; la distanza a parole, e chi è più lontano",
  async ({ open }) => {
    const page = await open(LAV_PATH, { width: 390, height: 844 });
    const card = page.locator("#donne-uomini");
    const groups = [
      { name: "Donne, Italia", italy: lavAt("employment", "IT", "F"), eu: lavAt("employment", "EU27_2020", "F") },
      { name: "Uomini, Italia", italy: lavAt("employment", "IT", "M"), eu: lavAt("employment", "EU27_2020", "M") }
    ];
    const [women, men] = groups;
    const one = (value: number): string => FORMATS.it.one.format(value);
    assert.equal(await readText(card.locator(".playground-answer b")), `${one(must(women, "donne").italy)} e ${lavPercent(must(men, "uomini").italy)}`);
    assert.equal(await readText(card.locator(".playground-answer span")), `Italia, ${lavMonths(LAV_QUARTER)}: donne e uomini fra 15 e 64 anni che lavorano`);
    const womenGap = Math.abs(round1(must(women, "donne").italy - must(women, "donne").eu));
    const menGap = Math.abs(round1(must(men, "uomini").italy - must(men, "uomini").eu));
    assert.equal(
      await readText(card.locator(".playground-answer small")),
      womenGap > menGap
        ? "Le donne sono più lontane dall’UE degli uomini."
        : womenGap < menGap
          ? "Gli uomini sono più lontani dall’UE delle donne."
          : "Donne e uomini sono alla stessa distanza dall’UE."
    );
    const bars = await refBarsShape(card.locator(".ref-bars"));
    assert.equal(bars.length, 2);
    for (const [index, group] of groups.entries()) {
      const shape = must(bars[index], group.name);
      const gap = round1(group.italy - group.eu);
      assert.equal(norm(shape.name), group.name);
      assert.equal(norm(shape.value), lavPercent(group.italy));
      assert.equal(norm(shape.reference), `UE ${lavPercent(group.eu)}`);
      assert.equal(norm(shape.gap), gap === 0 ? "come l’UE" : `${one(Math.abs(gap))} su 100 in ${gap < 0 ? "meno" : "più"} dell’UE`, group.name);
      assertRefBar(shape, group.italy, group.eu, `/lavoro domanda 3, ${group.name}`);
    }
    assert.equal(await card.locator(".bar-row, .dot-strip").count(), 0, "barre con la loro linea, non punti");
    assert.equal(await card.locator('[data-labour-table="sex"] tbody tr').count(), LABOUR.quarters.length, "la tabella ha tutti i trimestri");
  }
);

check(
  run,
  "LAV-21",
  "domanda 4: le stesse 100 persone in una griglia sola, chi lavora, chi cerca e chi non cerca; la parentesi di chi non lavora; il tasso ufficiale è un'altra divisione",
  async ({ open }) => {
    for (const width of [390, 1280]) {
      const page = await open(LAV_PATH, { width, height: 844 });
      const card = page.locator("#chi-non-lavora");
      const employed = lavAt("employment", "IT", "T");
      const active = lavAt("activity", "IT", "T");
      const looking = round1(active - employed);
      const inactive = round1(100 - active);
      const one = (value: number): string => FORMATS.it.one.format(value);
      assert.ok(Math.abs(employed + looking + inactive - 100) < 0.05 + 1e-9, "le tre quote fanno 100");
      // La cifra grande è chi non lavora, tutti; sotto, le due parti (revisione dell'anteprima, 14 dicembre 2026).
      assert.equal(await readText(card.locator(".playground-answer b")), one(round1(looking + inactive)));
      assert.equal(await readText(card.locator(".playground-answer small")), `Di queste, ${one(looking)} sono disoccupate e ${one(inactive)} inattive.`);
      // Disoccupato vuol dire che cerca e può cominciare subito: chi non può cominciare subito è inattivo.
      assert.deepEqual((await card.locator(".crowd-key li span").allInnerTexts()).map(norm), [
        "lavorano",
        "disoccupate: cercano lavoro e possono iniziare subito",
        "inattive: non cercano lavoro, o non possono iniziare subito"
      ]);
      assert.equal(norm(await card.locator(".unit-key").innerText()), "Ogni figura è una di queste 100 persone.");
      assert.equal(await card.locator(".treemap, .crowd-groups").count(), 0, "nessun riquadro a fasce, nessun gruppo separato");
      const groups = await crowdGridShape(card.locator(".crowd-grid"));
      assertCrowdGrid(groups, [employed, looking, inactive], `/lavoro domanda 4 a ${String(width)} px`);
      assert.deepEqual(
        groups.map(group => group.kind),
        ["tone-primary", "is-second tone-2", "tone-1"],
        "da sinistra chi lavora (nel blu delle domande 1-3), chi cerca e chi non cerca: ogni gruppo ha il suo colore fisso nella pagina, e la risposta è la parentesi dei due a destra"
      );
      // La parentesi parte dove finiscono le figure di chi lavora e dice quanti non lavorano.
      assert.equal(norm(await card.locator(".crowd-bracket b").innerText()), `${one(round1(looking + inactive))} non lavorano`);
      const bracket = await card.locator(".crowd-figure").evaluate(node => {
        const grid = node.querySelector(".crowd-grid")?.getBoundingClientRect();
        const b = node.querySelector(".crowd-bracket b")?.getBoundingClientRect();
        return grid && b ? { start: ((b.left - grid.left) / grid.width) * 100, end: ((b.right - grid.left) / grid.width) * 100 } : null;
      });
      const counts = groups.map(group => Math.round(group.figures));
      assert.ok(bracket && Math.abs(bracket.start - (counts[0] ?? 0)) < 1.5 && Math.abs(bracket.end - 100) < 1.5, `la parentesi: ${JSON.stringify(bracket)}`);
      assert.deepEqual(
        (await card.locator(".crowd-key li b").allInnerTexts()).map(norm),
        [employed, looking, inactive].map(one),
        "le cifre esatte nella chiave"
      );
      // Il tasso di disoccupazione è un altro numero, pubblicato da Eurostat: sta nei dettagli, con la sua base.
      assert.match(
        norm((await card.locator('.card-details [data-lead="labour-groups-rate-note"]').textContent()) ?? ""),
        /^Il tasso di disoccupazione è (invece (il |l’|lo )\d+,\d%: conta solo chi lavora o cerca lavoro, fra 15 e 74 anni|un altro numero: conta solo chi lavora o cerca lavoro)\.$/
      );
      assert.equal(await card.locator(".card-callout").count(), 0, "nessuna avvertenza sotto il disegno");
      const details = norm((await card.locator(".card-details-body").textContent()) ?? "");
      assert.match(details, /su tutte le persone fra 15 e 64 anni/);
      assert.match(details, /tasso di disoccupazione usa invece le sole forze di lavoro, occupate più disoccupate/);
      const table = card.locator('[data-labour-table="groups"] tbody tr');
      assert.equal(await table.count(), 4, "occupate, in cerca, inattive, totale");
      const overflow = await horizontalOverflow(page, { openAllDetails: true });
      assert.equal(overflow.overflows, false, `a ${String(width)} px nessuno scorrimento di lato: ${overflow.offenders.join("; ")}`);
    }
  }
);

check(run, "LAV-24", "domanda 5: i sei motivi delle persone inattive, dal più frequente, «Altri motivi» in fondo, le quote fanno 100", async ({ open }) => {
  for (const width of [390, 1280]) {
    const page = await open(LAV_PATH, { width, height: 844 });
    const card = page.locator("#perche-inattive");
    const shares = (await card.locator(".rank-bar-value").allInnerTexts()).map(text => Number(text.replace(",", ".")));
    const names = (await card.locator(".rank-bar-name").allInnerTexts()).map(norm);
    assert.equal(names.length, 6);
    assert.equal(names.at(-1), "Altri motivi");
    const ranked = shares.slice(0, -1);
    assert.deepEqual(
      ranked,
      [...ranked].sort((a, b) => b - a),
      "in ordine"
    );
    assert.ok(Math.abs(shares.reduce((sum, value) => sum + value, 0) - 100) < 0.35, "le quote arrotondate fanno 100");
    assert.equal(await readText(card.locator(".playground-answer b")), `${FORMATS.it.one.format(must(shares[0], "primo motivo"))} su 100 inattivi`);
    assert.ok((await readText(card.locator(".playground-answer span"))).endsWith(`«${must(names[0], "primo motivo")}»`));
    // Le lunghezze sono sulla stessa scala, da zero.
    const widths = await card.locator(".rank-bar-fill").evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().width));
    widths.forEach((length, index) => {
      assert.ok(
        Math.abs(length / must(widths[0], "prima barra") - must(shares[index], "quota") / must(shares[0], "quota")) < 0.02,
        `barra ${String(index + 1)}`
      );
    });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, "nessuno scorrimento di lato");
  }
});

check(run, "LAV-22", "un link della pagina di prima (?governo=, ?serie=, #come-va-card) porta alla domanda nuova, senza parametri", async ({ open }) => {
  for (const [path, anchor] of [
    ["/lavoro?governo=renzi", "tasso-occupazione"],
    ["/lavoro?serie=inattivi", "chi-non-lavora"],
    ["/lavoro#come-va-card", "tasso-occupazione"]
  ] as const) {
    const page = await open(path, { width: 1280, height: 800 });
    await settle(page);
    const url = new URL(page.url());
    assert.equal(url.search, "", `${path}: nessun parametro`);
    assert.equal(url.hash, `#${anchor}`, `${path}: l'ancora nuova`);
  }
});

check(run, "LAV-23", "nessuna causa, nessun conteggio in migliaia e nessun tasso di disoccupazione come quota su 100 persone", async ({ open }) => {
  for (const lang of LANGS) {
    const page = await open(LAV_PATH, { lang });
    // «Perché» si chiede solo nella quinta domanda, a cui rispondono i motivi dichiarati all'ISTAT.
    const text = norm((await page.locator("#lavoro, main .thread-step:not(#perche-inattive)").allTextContents()).join(" "));
    assert.doesNotMatch(text, /perché|per colpa|grazie a|covid|pandemi|crisi|because|thanks to|crisis/i);
    assert.doesNotMatch(text, /\d\s?(mila|mln|thousand|million)\b/, "nessun conteggio di persone: la pagina parla di tassi");
    assert.doesNotMatch(text, /governo|government/i, "la risposta non dipende dai governi");
  }
});

// ─── CRE ─────────────────────────────────────────────────────────────────────────────────────
// /crescita sul modello A2 (29 ottobre 2026, consegna in docs/design/developer-handoff, «Crescita»); dal
// 13 dicembre 2026 su «Il dato parla da sé»: l'apertura con la risposta, poi quattro domande, ognuna con
// la sua forma (barre, classifica, due linee, righe per governo). Le cifre attese si rifanno
// qui a mano da come-va.json e growth-rates.json, senza src/site/growth-model.ts, così un errore del modello non si copia
// nel test.

const CRE_PATH = "/crescita";
const GDP_IT = must(comeVa.gdp.series["IT"], "PIL dell'Italia");
const GDP_EU = must(comeVa.gdp.series["EU27_2020"], "PIL dell'UE-27");
const GDP_QUARTERS = comeVa.gdp.quarters;
const COUNTRY_CODES = comeVa.geographies.filter(geo => /^[A-Z]{2}$/.test(geo));
function signedPercent(value: number, lang: Lang = "it"): string {
  return `${signText(value)}${FORMATS[lang].one.format(Math.abs(value))}%`;
}

function quarterLabel(key: string, lang: Lang = "it"): string {
  return periodText(quarterPeriod(key), lang);
}

function growthBetween(values: readonly (number | null)[], from: number, to: number): number {
  return (must(values[to], "ultimo trimestre") / must(values[from], "primo trimestre") - 1) * 100;
}

// Il tratto comune all'Italia e all'UE-27: dal primo all'ultimo trimestre che hanno tutti e due.
const PAIR_RANGE = ((): { readonly start: number; readonly end: number } => {
  let start = 0;
  while (start < GDP_QUARTERS.length && (GDP_IT[start] == null || GDP_EU[start] == null)) start += 1;
  let end = GDP_QUARTERS.length - 1;
  while (end > start && (GDP_IT[end] == null || GDP_EU[end] == null)) end -= 1;
  return { start, end };
})();

// La classifica dei 27 paesi sul tratto comune a tutti, dalla crescita più alta.
const RANKING_RANGE = ((): { readonly start: number; readonly end: number } => {
  const lines = COUNTRY_CODES.map(geo => must(comeVa.gdp.series[geo], `PIL ${geo}`));
  let start = 0;
  while (lines.some(line => line[start] == null)) start += 1;
  let end = GDP_QUARTERS.length - 1;
  while (lines.some(line => line[end] == null)) end -= 1;
  return { start, end };
})();
const RANKING = COUNTRY_CODES.map(geo => ({ geo, value: growthBetween(must(comeVa.gdp.series[geo], geo), RANKING_RANGE.start, RANKING_RANGE.end) })).sort(
  (a, b) => b.value - a.value
);
// L'UE-27 fra gli stessi due trimestri: la linea tratteggiata sopra le colonne dei paesi.
const RANKING_EU = growthBetween(GDP_EU, RANKING_RANGE.start, RANKING_RANGE.end);

// L'ultimo trimestre concluso entro una data: la sua fine (il primo giorno del trimestre dopo) non la supera.
function quarterEndedBy(date: string): number {
  const time = Date.parse(`${date}T00:00:00Z`);
  let found = -1;
  GDP_QUARTERS.forEach((key, index) => {
    if (quarterPeriod(key).end <= time) found = index;
  });
  return found;
}

// Per ogni governo della cronologia i due trimestri confrontati (l'ultimo concluso prima dell'insediamento
// e della fine, o l'ultimo comune per quello in carica) e la crescita di Italia e UE fra i due.
const GOVERNMENT_GROWTH = GOVERNMENTS.map(government => {
  const from = quarterEndedBy(government.start);
  const to = government.end === null ? PAIR_RANGE.end : quarterEndedBy(government.end);
  return {
    government,
    italy: growthBetween(GDP_IT, from, to),
    eu: growthBetween(GDP_EU, from, to)
  };
});

// Il primo trimestre dopo il T1 2008 in cui una serie torna sopra quel livello dopo esserci scesa sotto.
function backAbove(values: readonly (number | null)[], base: number): number {
  const level = must(values[base], "livello nel T1 2008");
  let fell = false;
  for (let index = base + 1; index < values.length; index += 1) {
    const value = values[index];
    if (value == null) continue;
    if (value < level) fell = true;
    else if (fell && value > level) return index;
  }
  return -1;
}

check(run, "CRE-01", "l'h1 è «Cresciamo quanto gli altri?» e in inglese è la domanda del menu, nei due temi", async ({ open }) => {
  for (const theme of THEMES) {
    const italian = await firstScreen(await open(CRE_PATH, { theme }));
    assert.equal(italian.h1, "Cresciamo quanto gli altri?");
    const english = await firstScreen(await open(CRE_PATH, { theme, lang: "en" }));
    assert.equal(english.h1, english.menuQuestion);
    assert.notEqual(english.h1, italian.h1);
  }
});

check(
  run,
  "CRE-16",
  "la prima frase dà la crescita di Italia e UE fra gli stessi anni, con il PIL detto a parole e la sigla fra parentesi",
  async ({ open }) => {
    const first = quarterPeriod(must(GDP_QUARTERS[PAIR_RANGE.start], "primo trimestre comune")).year;
    const last = quarterPeriod(must(GDP_QUARTERS[PAIR_RANGE.end], "ultimo trimestre comune")).year;
    const italy = growthBetween(GDP_IT, PAIR_RANGE.start, PAIR_RANGE.end);
    const eu = growthBetween(GDP_EU, PAIR_RANGE.start, PAIR_RANGE.end);
    for (const lang of LANGS) {
      const sentence = await readText((await open(CRE_PATH, { lang })).locator("#crescita-intro-answer"));
      const opening =
        lang === "it"
          ? `Dal ${String(first)} al ${String(last)} quello che l’Italia produce in un anno (il PIL) è cresciuto`
          : `From ${String(first)} to ${String(last)} what Italy produces in a year (its GDP) grew`;
      assert.ok(sentence.startsWith(opening), `${lang}: «${sentence}»`);
      assert.match(sentence, lang === "it" ? /tolti gli aumenti dei prezzi/ : /once price rises are removed/, `${lang}: i prezzi tolti, detto a parole`);
      assert.match(sentence, lang === "it" ? /Nell’Unione europea \(UE\)/ : /In the European Union \(EU\)/, `${lang}: la sigla UE sciolta`);
      assert.ok(sentence.includes(`${FORMATS[lang].one.format(Math.abs(italy))}%`), `${lang}: la crescita dell'Italia in «${sentence}»`);
      assert.ok(sentence.includes(`${FORMATS[lang].one.format(Math.abs(eu))}%`), `${lang}: la crescita dell'UE in «${sentence}»`);
    }
  }
);

check(run, "CRE-17", "a 390×844 il primo schermo ha h1 e frase, e prima della frase nessun comando", async ({ open }) => {
  const page = await open(CRE_PATH, { width: 390, height: 844 });
  const screen = await firstScreen(page);
  assert.equal(screen.h1, "Cresciamo quanto gli altri?");
  assert.ok(screen.answerInFirstScreen, "la frase sta nel primo schermo");
  assert.deepEqual(screen.controlsBeforeAnswer, [], "nessun comando prima della frase");
});

check(
  run,
  "CRE-18",
  "in ordine le sei domande, numerate, un disegno per domanda, senza scheda scura, poi «Continua» e le altre domande del gruppo",
  async ({ open }) => {
    const page = await open(CRE_PATH, { width: 1280, height: 800 });
    // L'ordine del documento, che è l'ordine di lettura sul telefono: dal computer la prima domanda sta
    // accanto alla frase, nella colonna di destra.
    const order = ["#crescita-intro-answer", "#italia-ue", "#per-abitante", "#paesi", "#recupero-2008", "#governi", "#per-ora", ".related-questions"];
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
    assert.deepEqual(positions, [...order.slice(0, -1).map(() => "prima"), "ultimo"], `in ordine: ${order.join(", ")}`);
    assert.deepEqual(
      await page.locator("main .thread-question").allInnerTexts(),
      Array.from({ length: 6 }, (_, index) => `Domanda ${String(index + 1)} di 6`)
    );
    assert.deepEqual((await page.locator("main .thread-step > h2").allInnerTexts()).map(norm), [
      "E per abitante?",
      "E gli altri paesi?",
      "Quando siamo rimasti indietro?",
      "Con tutti i governi?",
      "E per ogni ora di lavoro?"
    ]);
    assert.equal(await page.locator("main .analysis-card-dark").count(), 0, "nessuna scheda scura");
    // «Il dato parla da sé»: un disegno per domanda, nessun grafico ECharts, nessuna riga a barre e nessun
    // riquadro o didascalia sotto un disegno.
    assert.equal(await page.locator("main [data-reveal]").count(), 6, "un disegno per domanda");
    assert.equal(await page.locator("main .stage-echart, main canvas, main .bar-row").count(), 0, "nessun grafico a linee e nessuna riga a barre");
    assert.equal(await page.locator("main .card-callout, main .analysis-card > .card-caption, main .step-visual .card-caption").count(), 0);
    // «Continua» viaggia nel blocco finale con le altre domande del gruppo (renderRelatedQuestions).
    assert.equal(await page.locator(".related-questions .next-chapter").count(), 1, "«Continua» in fondo, con le altre domande");
  }
);

check(
  run,
  "CRE-19",
  "domanda 1: la cifra è la crescita dell'Italia; Italia e UE come due barre da zero sulla stessa scala, lunghe quanto le due crescite",
  async ({ open }) => {
    const page = await open(CRE_PATH, { width: 1280, height: 800 });
    const card = page.locator("#italia-ue");
    const values = [growthBetween(GDP_IT, PAIR_RANGE.start, PAIR_RANGE.end), growthBetween(GDP_EU, PAIR_RANGE.start, PAIR_RANGE.end)];
    const first = String(quarterPeriod(must(GDP_QUARTERS[PAIR_RANGE.start], "primo")).year);
    const last = String(quarterPeriod(must(GDP_QUARTERS[PAIR_RANGE.end], "ultimo")).year);
    // La cifra dell'Italia è nella frase d'apertura: la scheda non la ripete in un riquadro. Sotto le barre
    // la scala dice i due trimestri confrontati, con i loro mesi.
    assert.equal(await card.locator(".playground-answer").count(), 0);
    assert.ok((await readText(page.locator("#crescita-intro-answer"))).includes(`Dal ${first} al ${last}`));
    assert.equal(
      await readText(card.locator(".chart-axis-title")),
      `Crescita fra ${lavMonths(must(GDP_QUARTERS[PAIR_RANGE.start], "primo"))} e ${lavMonths(must(GDP_QUARTERS[PAIR_RANGE.end], "ultimo"))}, tolti gli aumenti dei prezzi`
    );
    const rows = await scaleBarRows(card);
    assert.deepEqual(
      rows.map(row => norm(row.name)),
      ["Italia", "UE"]
    );
    assert.deepEqual(
      rows.map(row => norm(row.value)),
      values.map(value => signedPercent(value))
    );
    assert.deepEqual(
      rows.map(row => row.answer),
      [true, false],
      "solo l'Italia in primario"
    );
    // Le due barre partono da zero sulla stessa scala: la tacca di mezzo è la metà dell'ultima, che porta l'unità.
    const ticks = (await card.locator(".dot-strip-scale .bar-scale > span").allInnerTexts()).map(norm);
    assert.equal(ticks[0], "0", "la scala parte da zero");
    assert.ok(must(ticks.at(-1), "ultima tacca").endsWith("%"), "l'unità sull'ultima tacca");
    const limit = Number.parseFloat(must(ticks.at(-1), "ultima tacca").replace(",", "."));
    assert.equal(Number.parseFloat(must(ticks[1], "tacca di mezzo").replace(",", ".")), limit / 2);
    values.forEach((value, index) => {
      const row = must(rows[index], "barra");
      // Un calo non diventa una barra né uno zero: la riga resta con la sua cifra e senza barra.
      const expected = value < 0 ? 0 : (value / limit) * 100;
      assert.ok(limit >= value, `la scala (${String(limit)}) contiene ${String(value)}`);
      assert.ok(Math.abs(row.fill - expected) <= 0.5, `barra ${String(index + 1)}: ${String(row.fill)}%, attesa ${expected.toFixed(1)}%`);
    });
    assert.equal(await card.locator(".unit-block, .unit-key").count(), 0, "barre da zero, non quadratini");
    const details = norm((await card.locator(".card-details-body").textContent()) ?? "");
    assert.match(details, /Il portale prende il primo e l’ultimo trimestre .* e calcola la variazione/, "la variazione è detta calcolo del portale");
    assert.ok(details.includes(lavMonths(must(GDP_QUARTERS[PAIR_RANGE.start], "primo"))), "i trimestri confrontati stanno nei dettagli");
  }
);

check(
  run,
  "CRE-20",
  "domanda 4: l'anno del ritorno viene dai punti veri; due linee dal 2000 con la scala e il livello di inizio 2008; i trimestri nei dettagli",
  async ({ open }) => {
    const base = GDP_QUARTERS.indexOf("2008-Q1");
    const total = GDP_QUARTERS.length - base;
    const back = [backAbove(GDP_IT, base), backAbove(GDP_EU, base)];
    assert.ok(
      back.every(index => index > base),
      "con lo snapshot di oggi Italia e UE sono tornate sopra il livello del T1 2008"
    );
    let behind = PAIR_RANGE.end;
    while (growthBetween(GDP_IT, PAIR_RANGE.start, behind - 1) < growthBetween(GDP_EU, PAIR_RANGE.start, behind - 1)) behind -= 1;
    const [italy, eu] = back.map(index => must(GDP_QUARTERS[index], "trimestre del ritorno"));
    for (const width of [390, 1280]) {
      const page = await open(CRE_PATH, { width, height: 844 });
      const card = page.locator("#recupero-2008");
      await card.scrollIntoViewIfNeeded();
      assert.equal(await readText(card.locator(".playground-answer b")), must(GDP_QUARTERS[behind], "sotto l'UE").slice(0, 4));
      assert.equal(
        await readText(card.locator(".playground-answer span")),
        `Contando dal ${must(GDP_QUARTERS[PAIR_RANGE.start], "primo").slice(0, 4)}, siamo sempre dietro all’UE dal`
      );
      assert.equal(
        await readText(card.locator(".playground-answer small")),
        `L’Italia è tornata a produrre più che a inizio 2008 solo nel ${must(italy, "Italia").slice(0, 4)}, l’UE già nel ${must(eu, "UE").slice(0, 4)}.`
      );
      const pair = card.locator(".line-pair");
      const ends = [growthBetween(GDP_EU, PAIR_RANGE.start, PAIR_RANGE.end), growthBetween(GDP_IT, PAIR_RANGE.start, PAIR_RANGE.end)];
      assert.deepEqual((await pair.locator(".line-pair-end").allInnerTexts()).map(norm), [
        `UE ${signedPercent(must(ends[0], "UE"))}`,
        `Italia ${signedPercent(must(ends[1], "Italia"))}`
      ]);
      assert.deepEqual((await pair.locator("em").allInnerTexts()).map(norm), ["Inizio 2008"]);
      assert.deepEqual((await pair.locator(".line-pair-scale").allInnerTexts()).map(norm), ["0", "+20%", "+40%"]);
      // I due punti del tratto stanno al trimestre di confronto e a quello del ritorno, alla stessa altezza.
      const box = must(await pair.locator("svg").boundingBox(), "disegno");
      const dots = await pair.locator("i").evaluateAll(nodes =>
        nodes.map(node => {
          const dot = node.getBoundingClientRect();
          return { x: dot.left + dot.width / 2, y: dot.top + dot.height / 2 };
        })
      );
      const steps = PAIR_RANGE.end - PAIR_RANGE.start;
      [base, must(back[0], "Italia")].forEach((index, at) => {
        const expected = box.x + ((index - PAIR_RANGE.start) / steps) * box.width;
        assert.ok(Math.abs(must(dots[at], "punto").x - expected) <= 1.5, `a ${String(width)} px il punto ${String(at + 1)} sta al suo trimestre`);
      });
      assert.ok(Math.abs(must(dots[0], "primo").y - must(dots[1], "secondo").y) <= 1, "stesso livello");
      const rows = card.locator('[data-growth-table="recovery"] tbody tr');
      assert.equal(await rows.count(), total, "un trimestre per riga, dal T1 2008");
      const level = must(GDP_IT[base], "livello");
      const row = await rows
        .filter({ hasText: new RegExp(lavMonths(must(italy, "Italia")), "i") })
        .first()
        .locator("th, td")
        .allTextContents();
      assert.equal(norm(must(row[1], "Italia")), signedPercent((must(GDP_IT[must(back[0], "Italia")], "ritorno") / level - 1) * 100));
      const details = norm((await card.locator(".card-details-body").last().textContent()) ?? "");
      assert.match(details, /calcolo del portale/);
      for (const quarter of [italy, eu]) assert.ok(details.includes(lavMonths(must(quarter, "ritorno"))), "i trimestri esatti stanno nei dettagli");
    }
  }
);

check(
  run,
  "CRE-21",
  "domanda 3: il posto dell'Italia fra i 27; una riga per paese in ordine con il nome, una barra da zero lunga quanto la sua crescita, quella dell'Italia in primario, la linea dell'UE; l'estremo più lungo non è tagliato",
  async ({ open }) => {
    const name = (geo: string): string => new Intl.DisplayNames(["it-IT"], { type: "region" }).of(geo === "EL" ? "GR" : geo) ?? geo;
    const place = RANKING.findIndex(row => row.geo === "IT");
    assert.equal(RANKING.length, 27);
    for (const width of [390, 1280]) {
      const page = await open(CRE_PATH, { width, height: 844 });
      const card = page.locator("#paesi");
      await card.scrollIntoViewIfNeeded();
      assert.equal(await readText(card.locator(".playground-answer b")), `${String(place + 1)}º su 27`);
      assert.match(
        await readText(card.locator(".playground-answer span")),
        /^Posto dell’Italia per crescita di tutto il paese fra i 27 paesi dell’UE, dal \d{4} al \d{4}$/
      );
      const bars = card.locator(".rank-bars");
      assert.equal(await bars.getAttribute("class"), "rank-bars has-reference has-wide-values");
      await settle(page);
      const shape = await rankBarsShape(bars);
      assert.deepEqual(
        shape.rows.map(row => [row.name, row.value]),
        RANKING.map(row => [name(row.geo), signedPercent(row.value)]),
        "ogni paese con il suo nome e la sua crescita; l'UE non è una riga"
      );
      // Ogni barra è lunga quanto la sua crescita, tutte da zero sulla stessa scala, anche la più lunga;
      // la linea tratteggiata è l'UE.
      assertRankBars(
        shape,
        RANKING.map(row => row.value),
        RANKING_EU,
        place,
        `/crescita a ${String(width)} px`
      );
      assert.equal(norm(await bars.locator(".rank-bars-guide b").innerText()), `UE ${signedPercent(RANKING_EU)}`);
      const label = await bars.locator(".rank-bars-guide b").boundingBox();
      const zero = await bars.locator(".rank-bars-guide .is-zero").boundingBox();
      assert.ok(label && zero && zero.y >= label.y + label.height, "la linea dello zero comincia sotto il valore UE");
      const details = norm((await card.locator(".card-details-body").textContent()) ?? "");
      assert.match(details, /non (?:il )?migliore/, "primo vuol dire crescita più alta, non migliore");
    }
  }
);

check(run, "CRE-22", "l'elenco che si apriva non c'è più: il link di prima porta alla domanda, e a 390 px niente scorre di lato", async ({ open }) => {
  const page = await open(`${CRE_PATH}#paesi-tutti`, { width: 390, height: 844 });
  await settle(page);
  assert.equal(new URL(page.url()).hash, "#paesi", "l'ancora dell'elenco di prima porta alla domanda dei paesi");
  assert.equal(await page.locator("#paesi-tutti").count(), 0, "nessun «Mostra tutti i 27 paesi»: i 27 sono i quadratini e la tabella");
  assert.deepEqual(
    await page.locator("main button, main select, main input").evaluateAll(nodes => nodes.map(node => node.outerHTML.slice(0, 80))),
    [],
    "nella pagina si aprono solo i dettagli"
  );
  const overflow = await horizontalOverflow(page, { openAllDetails: true });
  assert.equal(overflow.overflows, false, `a 390 px nessuno scorrimento di lato: ${overflow.offenders.join("; ")}`);
});

check(run, "CRE-23", "domanda 3: nei dettagli la tabella ha tutti i 27 paesi, dal più alto", async ({ open }) => {
  const page = await open(CRE_PATH, { width: 1280, height: 800 });
  const table = page.locator('#paesi [data-growth-table="countries"] tbody tr');
  assert.equal(await table.count(), 27);
  const first = norm((await table.first().textContent()) ?? "");
  assert.ok(first.endsWith(signedPercent(must(RANKING[0], "primo").value)), `la prima riga è la crescita più alta: ${first}`);
});

check(
  run,
  "CRE-24",
  "domanda 5: una riga per periodo di governo in ordine di tempo, con gli anni in carica e le due crescite, in primario dove l'Italia è cresciuta meno dell'UE",
  async ({ open }) => {
    const lower = GOVERNMENT_GROWTH.map(row => row.italy < row.eu);
    const others = lower.flatMap((less, index) => (less ? [] : [index]));
    assert.equal(others.length, 1, "con lo snapshot di oggi l'eccezione è una sola");
    const pick = must(GOVERNMENT_GROWTH[must(others[0], "eccezione")], "eccezione");
    const lastYear = must(GDP_QUARTERS[PAIR_RANGE.end], "ultimo trimestre").slice(0, 4);
    for (const width of [390, 1280]) {
      const page = await open(CRE_PATH, { width, height: 844 });
      const card = page.locator("#governi");
      await card.scrollIntoViewIfNeeded();
      assert.equal(await readText(card.locator(".playground-answer b")), `${String(lower.filter(Boolean).length)} su ${String(GOVERNMENTS.length)}`);
      assert.equal(await readText(card.locator(".playground-answer span")), "Periodi di governo in cui l’Italia è cresciuta meno dell’UE");
      assert.equal(await readText(card.locator(".playground-answer small")), `L’eccezione è il periodo del governo ${pick.government.name}.`);
      assert.equal(norm(await card.locator(".unit-key").innerText()), "L’Italia è cresciuta meno dell’UE Più dell’UE");
      const periods = card.locator(".period-rows .period-row");
      assert.deepEqual(
        await periods.evaluateAll(nodes => nodes.map(node => node.classList.contains("is-answer"))),
        lower,
        "il numero grande conta le righe in primario"
      );
      assert.deepEqual(
        (await periods.allInnerTexts()).map(norm),
        GOVERNMENT_GROWTH.map(({ government, italy, eu }) => {
          const from = government.start.slice(0, 4);
          const to = government.end === null ? lastYear : government.end.slice(0, 4);
          const years = `${from === to ? from : `${from}-${to}`}${government.end === null ? ", in carica" : ""}`;
          return `${government.name} ${years} ${signedPercent(italy)} ${signedPercent(eu)}`;
        })
      );
      assert.match(await readText(card.locator(".rank-bars-foot")), /durata diversa.*non un governo con un altro/);
      // Nei dettagli: le cifre di ogni periodo, la durata dalle date, il periodo in corso detto, e i limiti di lettura.
      const rows = (await card.locator('[data-growth-table="governments"] tbody tr').allTextContents()).map(norm);
      assert.equal(rows.length, GOVERNMENTS.length);
      GOVERNMENT_GROWTH.forEach((row, index) => {
        const text = must(rows[index], `riga ${row.government.name}`);
        assert.ok(text.startsWith(row.government.name), `in ordine di tempo: ${text.slice(0, 40)}`);
        // Nessuna annualizzazione: la variazione è fra i due trimestri, qualunque sia la durata.
        assert.ok(text.includes(signedPercent(row.italy)) && text.includes(signedPercent(row.eu)), `${row.government.name}: Italia e UE in «${text}»`);
        assert.equal(text.includes("(in carica)"), row.government.end === null, `${row.government.name}: in carica solo l'ultimo`);
      });
      const details = norm((await card.locator(".card-details-body").textContent()) ?? "");
      assert.match(details, /non quanto dipenda dal governo/);
      assert.match(details, /periodi di durata diversa, non un singolo anno/);
    }
  }
);

check(run, "CRE-27", "domande 2 e 6: per abitante e per ora lavorata, due barre da zero sulla stessa scala, e la tabella anno per anno", async ({ open }) => {
  const page = await open(CRE_PATH, { width: 390, height: 844 });
  const scales: string[] = [];
  for (const [id, table, series] of [
    ["#per-abitante", "person", growthRates.perPerson],
    ["#per-ora", "hour", growthRates.perHour]
  ] as const) {
    const card = page.locator(id);
    const at = (geo: string): number => {
      const { values } = must(series[geo], geo);
      return (must(values.at(-1), "ultimo anno") / must(values[0], "primo anno") - 1) * 100;
    };
    const values = [at("IT"), at("EU27_2020")];
    assert.equal(await readText(card.locator(".playground-answer b")), signedPercent(must(values[0], "Italia")));
    const limit = Number.parseFloat(norm(await card.locator(".bar-scale > span").last().innerText()));
    scales.push(String(limit));
    const rows = await scaleBarRows(card);
    assert.deepEqual(
      rows.map(row => [norm(row.name), norm(row.value), row.answer]),
      [
        ["Italia", signedPercent(must(values[0], "Italia")), true],
        ["UE", signedPercent(must(values[1], "UE")), false]
      ]
    );
    rows.forEach((row, index) => {
      assert.ok(Math.abs(row.fill - (must(values[index], "valore") / limit) * 100) <= 0.5, `${id}: barra ${String(index + 1)} lunga quanto la crescita`);
    });
    assert.equal(await card.locator(`[data-growth-table="${table}"] tbody tr`).count(), growthRates.years.length, "una riga per anno");
  }
  assert.equal(new Set(scales).size, 1, "una scala sola per le due domande");
});

check(run, "CRE-25", "i link della pagina di prima (?governo=, ?paesi=, #come-va-card) portano alle domande nuove", async ({ open }) => {
  for (const [address, hash] of [
    [`${CRE_PATH}?governo=renzi`, "#governi"],
    [`${CRE_PATH}?paesi=EU27_2020,PL`, "#paesi"],
    [`${CRE_PATH}#come-va-card`, "#governi"]
  ] as const) {
    const page = await open(address, { width: 1280, height: 800 });
    await settle(page);
    const url = new URL(page.url());
    assert.equal(url.search, "", `${address}: i parametri di prima si tolgono`);
    assert.equal(url.hash, hash, address);
  }
});

check(run, "CRE-26", "nessuna causa e nessuna classifica dei governi: la pagina descrive variazioni osservate", async ({ open }) => {
  const page = await open(CRE_PATH, { width: 1280, height: 800 });
  await openAllDetails(page);
  const text = norm(await page.locator("main").innerText());
  assert.doesNotMatch(text, /perché|per colpa|grazie a|covid|pandemi|\bcrisi\b|merito/i);
  assert.doesNotMatch(text, /miglior governo|peggior governo|classifica dei governi/i);
});

// ─── PRF ─────────────────────────────────────────────────────────────────────────────────────
// /pressione-fiscale sul modello A2 (29 ottobre 2026, consegna in docs/design/developer-handoff,
// «Pressione fiscale»): l'apertura con la risposta, poi cinque domande. Le cifre attese si rifanno qui a
// mano da come-va.json (blocchi taxes e corporateTaxes) e da tax-items.json, senza src/site/tax-burden-model.ts, così un
// errore del modello non si copia nel test.

const PRF_PATH = "/pressione-fiscale";
const TAX_YEARS = comeVa.taxes.years;
const TAX_IT = must(comeVa.taxes.series["IT"], "pressione fiscale dell'Italia");
const TAX_EU = must(comeVa.taxes.series["EU27_2020"], "pressione fiscale dell'UE-27");
const TAX_COUNTRIES = comeVa.geographies.filter(geo => geo.length === 2 && geo === geo.toUpperCase());

// L'ultimo anno in cui tutte le serie date hanno un dato.
function lastShared(lines: readonly (readonly (number | null)[])[]): number {
  let index = TAX_YEARS.length - 1;
  while (index >= 0 && lines.some(line => line[index] == null)) index -= 1;
  return index;
}

// L'ultimo anno con un dato, fino a until compreso.
function lastUntil(values: readonly (number | null)[], until: number): number {
  let index = Math.min(until, values.length - 1);
  while (index >= 0 && values[index] == null) index -= 1;
  return index;
}

const TAX_COMMON = lastShared([TAX_IT, TAX_EU]);
const TAX_ALL = lastShared([...TAX_COUNTRIES.map(geo => must(comeVa.taxes.series[geo], geo)), TAX_EU]);
const taxAt = (values: readonly (number | null)[], index: number): number => must(values[index], `pressione fiscale all'anno ${String(index)}`);
// «42,9 €»: la percentuale del PIL pubblicata, detta in euro ogni 100 euro prodotti.
const prfEuro = (value: number): string => `${FORMATS.it.one.format(value)} €`;
const prfChange = (value: number): string => (value === 0 ? "nessun cambio" : `${signText(value)}${prfEuro(Math.abs(value))}`);
const tenth = (value: number): number => Math.round(value * 10) / 10;

// I paesi nell'anno comune a tutti, dal rapporto più alto (a parità, in ordine di sigla).
const TAX_RANKING = TAX_COUNTRIES.map(geo => ({ geo, value: taxAt(must(comeVa.taxes.series[geo], geo), TAX_ALL) })).sort(
  (a, b) => b.value - a.value || a.geo.localeCompare(b.geo)
);

// I periodi dei governi: l'ultimo anno con il dato italiano non successivo all'anno dell'insediamento e
// l'ultimo non successivo all'anno della fine (per il governo in carica, l'ultimo pubblicato).
function yearUntil(isoDate: string): number {
  return TAX_YEARS.reduce((found, year, index) => (Number(year) <= Number(isoDate.slice(0, 4)) ? index : found), -1);
}

const TAX_PERIODS = GOVERNMENTS.map(government => {
  const from = lastUntil(TAX_IT, yearUntil(government.start));
  const to = government.end === null ? lastUntil(TAX_IT, TAX_IT.length - 1) : lastUntil(TAX_IT, yearUntil(government.end));
  const lastYear = Number(TAX_YEARS[to]);
  const until = government.end === null ? Date.UTC(lastYear + 1, 0, 1) : Date.parse(`${government.end}T00:00:00Z`);
  const months = Math.round((until - Date.parse(`${government.start}T00:00:00Z`)) / 864e5 / (365.25 / 12));
  return { government, from, to, months, change: tenth(taxAt(TAX_IT, to) - taxAt(TAX_IT, from)) };
});

// Una striscia a due punti (Italia e UE) su una scala che parte da zero: le scritte, il posto dei due
// punti sulla riga, il tratto che li unisce e la distanza detta a parole sotto il tratto.
async function checkTaxBars(card: Locator, italy: number, eu: number, what: string): Promise<void> {
  const strip = card.locator(".scale-bars");
  assert.equal(await strip.count(), 1, "un disegno solo");
  assert.equal(await strip.getAttribute("class"), italy < eu ? "scale-bars is-pair is-below" : "scale-bars is-pair");
  const rows = await scaleBarRows(card);
  assert.deepEqual(
    rows.map(row => `${norm(row.name)} ${norm(row.value)}`),
    [`Italia ${prfEuro(italy)}`, `UE ${prfEuro(eu)}`]
  );
  const gap = tenth(italy - eu);
  assert.equal(
    norm(must(rows[0], "Italia").note),
    gap === 0 ? "" : `${prfEuro(Math.abs(gap))} in ${gap < 0 ? "meno" : "più"} dell’UE`,
    "la distanza a parole, senza il solo segno e senza «punti»"
  );
  const ticks = (await card.locator(".dot-strip-scale .bar-scale > span").allInnerTexts()).map(norm);
  assert.equal(ticks[0], "0", "la scala parte da zero");
  const limit = Number(must(ticks.at(-1), "ultima tacca").split(" ")[0]?.replace(",", "."));
  assert.ok(limit >= Math.max(italy, eu), `la scala (${String(limit)}) contiene i due valori`);
  assert.ok(must(ticks.at(-1), "ultima tacca").endsWith("€"), "l'unità sull'ultima tacca");
  // La barra dell'UE è lunga il suo valore; quella dell'Italia arriva al più basso dei due e il tratto
  // che segue è la distanza.
  assertPairBars(rows, italy, eu, limit, what);
  const inside = await strip.evaluate(node => {
    const box = node.getBoundingClientRect();
    return [...node.querySelectorAll(".scale-bar-name, .scale-bar-value, .scale-bar-note > b")]
      .map(label => label.getBoundingClientRect())
      .every(label => label.left >= box.left - 1 && label.right <= box.right + 1);
  });
  assert.ok(inside, "le scritte restano dentro il disegno");
  assert.equal(await card.locator(".dot-strip").count(), 0, "due barre da zero, non punti");
}

check(run, "PRF-01", "l'h1 è «Quanto pesano tasse e contributi sul PIL?» e in inglese è la domanda del menu, nei due temi", async ({ open }) => {
  for (const theme of THEMES) {
    const italian = await firstScreen(await open(PRF_PATH, { theme }));
    assert.equal(italian.h1, "Quanto pesano tasse e contributi sul PIL?");
    const english = await firstScreen(await open(PRF_PATH, { theme, lang: "en" }));
    assert.equal(english.h1, english.menuQuestion);
    assert.notEqual(english.h1, italian.h1);
  }
});

check(
  run,
  "PRF-09",
  "la prima frase dà la pressione fiscale dell'Italia e dell'UE nello stesso anno in euro ogni 100 euro prodotti, nomina il PIL, e la riga sotto dice che non è quanto paga ciascuno",
  async ({ open }) => {
    const year = must(TAX_YEARS[TAX_COMMON], "ultimo anno comune");
    const italy = taxAt(TAX_IT, TAX_COMMON);
    const eu = taxAt(TAX_EU, TAX_COMMON);
    const page = await open(PRF_PATH);
    assert.equal(
      await readText(page.locator("#pressione-fiscale-intro-answer")),
      `Nel ${year} in Italia tasse e contributi erano ${FORMATS.it.one.format(italy)} euro ogni 100 euro che il paese produce in un anno (il PIL). Nell’Unione europea (UE) ${FORMATS.it.one.format(eu)} euro.`
    );
    // A ogni larghezza lo si legge una volta sola: sul telefono sotto la cifra grande, più in largo nella riga sotto.
    for (const [width, height] of [
      [390, 844],
      [1280, 800]
    ] as const) {
      const main = (await open(PRF_PATH, { width, height })).locator("main");
      assert.equal((norm(await main.innerText()).match(/non è quanto paga ciascuno|non quanto paga ciascuno/gi) ?? []).length, 1, `a ${String(width)} px`);
    }
    assert.equal(
      await readText((await open(PRF_PATH, { lang: "en" })).locator("#pressione-fiscale-intro-answer")),
      `In ${year} taxes and contributions in Italy were ${FORMATS.en.one.format(italy)} euros per 100 euros the country produces in a year (its GDP). In the European Union (EU), ${FORMATS.en.one.format(eu)} euros.`
    );
  }
);

check(run, "PRF-10", "a 390×844 il primo schermo ha h1 e frase, e prima della frase nessun comando", async ({ open }) => {
  const page = await open(PRF_PATH, { width: 390, height: 844 });
  const screen = await firstScreen(page);
  assert.equal(screen.h1, "Quanto pesano tasse e contributi sul PIL?");
  assert.ok(screen.answerInFirstScreen, "la frase sta nel primo schermo");
  assert.deepEqual(screen.controlsBeforeAnswer, [], "nessun comando prima della frase");
});

check(run, "PRF-11", "in ordine le quattro domande, numerate, senza scheda scura, poi «Continua» e le altre domande del gruppo", async ({ open }) => {
  const page = await open(PRF_PATH, { width: 1280, height: 800 });
  const order = ["#pressione-fiscale-intro-answer", "#livello", "#paesi", "#storia", "#composizione", ".related-questions"];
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
  assert.deepEqual(positions, [...order.slice(0, -1).map(() => "prima"), "ultimo"], `in ordine: ${order.join(", ")}`);
  assert.deepEqual(
    await page.locator("main .thread-question").allInnerTexts(),
    [1, 2, 3, 4].map(n => `Domanda ${String(n)} di 4`)
  );
  assert.deepEqual((await page.locator("main .thread-step > h2").allInnerTexts()).map(norm), [
    "E negli altri paesi?",
    "È sempre stato così?",
    `Di che cosa sono fatti i ${prfEuro(taxAt(TAX_IT, TAX_COMMON))}?`
  ]);
  assert.equal(await page.locator("main .analysis-card-dark").count(), 0, "nessuna scheda scura");
  // Una forma per domanda: nessuna riga di barre, nessun riquadro e nessuna didascalia sotto un disegno.
  assert.equal(await page.locator("main :is(.bar-rows, .card-callout, .card-caption, .government-period)").count(), 0);
  assert.equal(await page.locator(".related-questions .next-chapter").count(), 1, "«Continua» in fondo, con le altre domande");
});

check(
  run,
  "PRF-12",
  "domanda 1: la pressione fiscale italiana in euro ogni 100 prodotti è nella frase d'apertura; Italia e UE nello stesso anno come due barre su una scala da zero, la distanza come tratto",
  async ({ open }) => {
    for (const width of [390, 1280]) {
      const page = await open(PRF_PATH, { width, height: 844 });
      const card = page.locator("#livello");
      const italy = taxAt(TAX_IT, TAX_COMMON);
      const eu = taxAt(TAX_EU, TAX_COMMON);
      // La cifra è detta una volta, nella frase sopra il disegno, con l'anno.
      assert.equal(await card.locator(".playground-answer").count(), 0);
      const lead = await readText(page.locator("#pressione-fiscale-intro-answer"));
      assert.ok(lead.startsWith(`Nel ${must(TAX_YEARS[TAX_COMMON], "anno")} in Italia`), lead);
      assert.ok(lead.includes(`${prfEuro(italy).replace(/ €$/, "")} euro ogni 100 euro`), lead);
      await checkTaxBars(card, italy, eu, `/pressione-fiscale, domanda 1 a ${String(width)} px`);
    }
  }
);

check(
  run,
  "PRF-13",
  "domanda 3: il livello italiano nel primo e nell'ultimo anno, e da quando è sopra l'UE; coppie di colonne da zero ogni dieci anni, tutti gli anni nella tabella",
  async ({ open }) => {
    const both = TAX_YEARS.map((_, index) => index).filter(index => TAX_IT[index] != null && TAX_EU[index] != null);
    const below = both.filter(index => taxAt(TAX_IT, index) < taxAt(TAX_EU, index)).length;
    // Il primo degli ultimi anni di fila strettamente sopra (alla pari interrompe); -1 se l'ultimo non lo è.
    let since = -1;
    for (const index of [...both].reverse()) {
      if (!(taxAt(TAX_IT, index) > taxAt(TAX_EU, index))) break;
      since = index;
    }
    const first = must(both[0], "primo anno comune");
    const year = (index: number): string => must(TAX_YEARS[index], "anno");
    const page = await open(PRF_PATH, { width: 1280, height: 800 });
    const card = page.locator("#storia");
    const answer = await readText(card.locator(".playground-answer b"));
    const note = norm(await card.locator(".playground-answer small").innerText());
    const lastBoth = must(both.at(-1), "ultimo anno comune");
    assert.equal(answer, `Da ${FORMATS.it.one.format(taxAt(TAX_IT, first))} a ${prfEuro(taxAt(TAX_IT, lastBoth))}`);
    assert.equal(
      note,
      since === -1
        ? `Anni in cui era sotto l’UE: ${String(below)} su ${String(both.length)}.`
        : since === first
          ? "In tutti questi anni è sopra l’UE."
          : `Dal ${year(since)} è sempre sopra l’UE.`
    );
    // Una coppia per l'ultimo anno comune e, all'indietro, una ogni dieci: Italia e UE, alte quanto il valore da zero.
    const shown = both.filter(index => (Number(year(lastBoth)) - Number(year(index))) % 10 === 0);
    const chart = card.locator("#tax-history-chart");
    await chart.locator(".column-bar").first().waitFor();
    assert.deepEqual((await chart.locator("li > small").allInnerTexts()).map(norm), shown.map(year));
    const values = shown.flatMap(index => [taxAt(TAX_IT, index), taxAt(TAX_EU, index)]);
    assert.deepEqual(
      (await chart.locator(".column-bar b").allInnerTexts()).map(norm),
      values.map(value => FORMATS.it.one.format(value))
    );
    const drawn = await chart
      .locator(".column-bar")
      .evaluateAll(nodes => nodes.map(node => ({ height: node.getBoundingClientRect().height, answer: node.classList.contains("is-answer") })));
    const top = Math.max(...values);
    const tallest = Math.max(...drawn.map(bar => bar.height));
    drawn.forEach((bar, at) => {
      assert.equal(bar.answer, at % 2 === 0, "in ogni coppia l'Italia è la risposta");
      assert.ok(Math.abs(bar.height - (must(values[at], "valore") / top) * tallest) <= 1, `colonna ${String(at + 1)}: alta quanto il suo valore`);
    });
    assert.equal(await card.locator("#tax-history-chart svg, #tax-history-chart canvas").count(), 0, "nessun grafico a linee: colonne in HTML");
    const rows = card.locator('[data-tax-table="history"] tbody tr');
    assert.equal(await rows.count(), TAX_YEARS.length, "un anno per riga, tutti");
    const missing = TAX_YEARS.findIndex((_, index) => TAX_IT[index] != null && TAX_EU[index] == null);
    if (missing >= 0) {
      const cells = (
        await rows
          .filter({ hasText: must(TAX_YEARS[missing], "anno") })
          .first()
          .locator("th, td")
          .allTextContents()
      ).map(norm);
      assert.equal(cells[2], "n.d.", "l'anno senza UE-27 è «n.d.», non zero");
      const said = await card.locator('[data-lead="tax-history-missing"]').textContent();
      assert.ok(norm(said ?? "").includes(must(TAX_YEARS[missing], "anno")), "i dettagli dicono quale anno manca");
    }
  }
);

check(
  run,
  "PRF-14",
  "domanda 2: il posto dell'Italia fra i 27 paesi; una riga per paese in ordine con il nome, una barra da zero lunga quanto il suo valore, quella dell'Italia in primario, la linea dell'UE; i 27 nella tabella",
  async ({ open }) => {
    const name = (geo: string): string => new Intl.DisplayNames(["it-IT"], { type: "region" }).of(geo === "EL" ? "GR" : geo) ?? geo;
    const place = TAX_RANKING.findIndex(row => row.geo === "IT");
    const italy = must(TAX_RANKING[place], "Italia");
    for (const width of [390, 1280]) {
      const page = await open(PRF_PATH, { width, height: 844 });
      const card = page.locator("#paesi");
      await card.scrollIntoViewIfNeeded();
      assert.equal(
        await readText(card.locator(".playground-answer b")),
        `${String(TAX_RANKING.filter(row => row.value > italy.value).length + 1)}º su ${String(TAX_RANKING.length)}`
      );
      assert.equal(await readText(card.locator(".playground-answer span")), `Posto dell’Italia fra i 27 paesi dell’UE, ${must(TAX_YEARS[TAX_ALL], "anno")}`);
      const bars = card.locator(".rank-bars");
      assert.equal(await bars.getAttribute("class"), "rank-bars has-reference");
      await settle(page);
      const shape = await rankBarsShape(bars);
      assert.deepEqual(
        shape.rows.map(row => [row.name, row.value]),
        TAX_RANKING.map(row => [name(row.geo), prfEuro(row.value)]),
        "ogni paese con il suo nome e la sua cifra"
      );
      const union = taxAt(TAX_EU, TAX_ALL);
      assertRankBars(
        shape,
        TAX_RANKING.map(row => row.value),
        union,
        place,
        `/pressione-fiscale a ${String(width)} px`
      );
      assert.equal(norm(await bars.locator(".rank-bars-guide b").innerText()), `UE ${prfEuro(union)}`);
      const details = norm((await card.locator(".card-details-body").textContent()) ?? "");
      assert.match(details, /Primo vuol dire rapporto più alto, non migliore né peggiore/);
      assert.equal(await card.locator('[data-tax-table="countries"] tbody tr').count(), 27, "la tabella ha sempre tutti i 27 paesi");
    }
  }
);

check(
  run,
  "PRF-15",
  "domanda 3, nei dettagli: una riga per governo in ordine di tempo, con gli anni confrontati e il cambio con il segno sulla stessa scala attorno allo zero; durata e limiti nei dettagli",
  async ({ open }) => {
    const page = await open(PRF_PATH, { width: 1280, height: 800 });
    await page.locator("#governi > summary").click();
    const rows = page.locator("#governi .gap-row");
    assert.equal(await rows.count(), GOVERNMENTS.length);
    const names = (await rows.locator(".gap-row-name").allInnerTexts()).map(norm);
    const figures = (await rows.locator(".gap-row-figure").allInnerTexts()).map(norm);
    TAX_PERIODS.forEach((item, index) => {
      // Nessuna annualizzazione: la variazione è la differenza fra i due anni scritti, qualunque sia la durata.
      assert.equal(names[index], `${item.government.name} ${must(TAX_YEARS[item.from], "da")}-${must(TAX_YEARS[item.to], "a")}`, "in ordine di tempo");
      assert.equal(figures[index], prfChange(item.change), `${item.government.name}: ${prfChange(item.change)}`);
    });
    const ticks = (await page.locator("#governi .gap-scale-ticks > span").allInnerTexts()).map(norm);
    assert.equal(ticks.length, 3, "una scala sola per tutte le righe");
    assert.equal(ticks[1], "0");
    const limit = Number(must(ticks[2], "tacca alta").replace("+", "").replace("€", "").trim().replace(",", "."));
    assert.equal(ticks[0], `−${String(limit).replace(".", ",")}`);
    const measured = await rows.evaluateAll(nodes =>
      nodes.map(row => {
        const halves = [...row.querySelectorAll(".gap-row-half")];
        const half = halves[0]?.getBoundingClientRect().width ?? 0;
        const [negative = 0, positive = 0] = halves.map(node => node.querySelector(".gap-row-bar")?.getBoundingClientRect().width ?? 0);
        return { half, negative, positive };
      })
    );
    measured.forEach((row, index) => {
      const change = must(TAX_PERIODS[index], "periodo").change;
      const bar = change < 0 ? row.negative : row.positive;
      const other = change < 0 ? row.positive : row.negative;
      assert.ok(
        Math.abs(bar - (Math.abs(change) / limit) * row.half) <= 1.5,
        `${String(change)}: ${String(bar)} px su ${String(row.half)} px, limite ${String(limit)}`
      );
      assert.ok(other <= 0.5, `${String(change)}: nessuna barra dalla parte sbagliata dello zero`);
    });
    // I limiti di lettura e la durata stanno nei dettagli della scheda, con la tabella.
    const details = norm((await page.locator("#governi .card-details-body").textContent()) ?? "");
    assert.match(details, /non quanto dipenda dal governo/);
    assert.match(details, /nessun governo è messo in classifica/);
    const table = page.locator('#governi [data-tax-table="governments"] tbody tr');
    assert.equal(await table.count(), GOVERNMENTS.length);
    const firstRow = norm((await table.first().textContent()) ?? "");
    assert.ok(firstRow.includes(`${String(must(TAX_PERIODS[0], "primo periodo").months)} mesi`), `la durata in mesi nella tabella: ${firstRow}`);
  }
);

check(run, "PRF-06", "un cambio della pressione fiscale è scritto in euro ogni 100 prodotti con il segno, mai in percentuale né in punti", async ({ open }) => {
  const page = await open(PRF_PATH);
  await page.locator("#governi > summary").click();
  const figures = (await page.locator("#governi .gap-row-figure").allInnerTexts()).map(norm);
  assert.equal(figures.length, GOVERNMENTS.length);
  for (const figure of figures) assert.match(figure, /^([+−][0-9]+,[0-9] €|nessun cambio)$/, `variazione «${figure}»`);
  await page.locator("#governi > summary").click();
  // A dettagli chiusi, quello che si legge non dice «punti» né «% del PIL»: i termini restano nei dettagli.
  assert.doesNotMatch(norm(await page.locator("main").innerText()), /\bpunti\b|% del PIL/);
});

check(
  run,
  "PRF-16",
  "domanda 4: di che cosa sono fatti tasse e contributi, cinque voci con la barra dell'Italia e la linea dell'UE sulla stessa scala; le società nei cinque paesi, i flag e i limiti nei dettagli",
  async ({ open }) => {
    const block = comeVa.corporateTaxes;
    const geos = ["IT", "DE", "FR", "ES", "EU27_2020"] as const;
    let index = block.years.length - 1;
    while (index >= 0 && geos.some(geo => block.series[geo][index] == null)) index -= 1;
    const year = must(block.years[index], "anno comune delle imposte societarie");
    const page = await open(PRF_PATH, { width: 1280, height: 800 });
    const composition = page.locator("#composizione");
    await composition.scrollIntoViewIfNeeded();
    // Le voci si rifanno a mano da tax-items.json: quattro pubblicate, il resto è il totale meno le quattro.
    const points = (key: "total" | "contributions" | "personal" | "vat" | "corporate"): readonly [number, number] => {
      const last = must(taxItems.items.total.italy.at(-1), "ultimo anno").year;
      const pick = (geo: "italy" | "eu27"): number =>
        must(
          taxItems.items[key][geo].find(point => point.year === last),
          `${key} ${geo}`
        ).value;
      return [pick("italy"), pick("eu27")];
    };
    const named = (["contributions", "personal", "vat", "corporate"] as const).map(points).sort((a, b) => b[0] - a[0]);
    const total = points("total");
    const rest = [0, 1].map(at => Math.round(((total[at] ?? 0) - named.reduce((sum, item) => sum + (item[at] ?? 0), 0)) * 10) / 10);
    const expected = [...named, [must(rest[0], "resto Italia"), must(rest[1], "resto UE")] as const];
    const rows = composition.locator(".ref-bar");
    assert.deepEqual(
      (await rows.locator(".ref-bar-value").allInnerTexts()).map(norm),
      expected.map(([own]) => prfEuro(own))
    );
    const drawn = await rows.evaluateAll(nodes =>
      nodes.map(node => [".ref-bar-track", ".ref-bar-fill", ".ref-bar-line"].map(selector => node.querySelector(selector)?.getBoundingClientRect().width ?? 0))
    );
    const unit = must(must(drawn[0], "prima voce")[1], "barra") / must(expected[0], "prima voce")[0];
    drawn.forEach(([track = 0, fill = 0, line = 0], at) => {
      const [own, other] = must(expected[at], "voce");
      assert.ok(Math.abs(fill - own * unit) <= 1.5, `voce ${String(at + 1)}: barra ${String(fill)} px`);
      assert.ok(Math.abs(line - other * unit) <= 2.5, `voce ${String(at + 1)}: linea UE ${String(line)} px`);
      assert.ok(fill <= track + 0.5 && line <= track + 2.5, "dentro la scala");
    });
    assert.equal(await readText(composition.locator(".playground-answer b")), prfEuro(must(expected[0], "prima voce")[0]));
    const card = page.locator("#imprese");
    const expectedDetailValues = geos
      .map(geo => {
        const value = must(block.series[geo][index], geo);
        const flag = block.flags[geo][year] ?? "";
        const figure = FORMATS.it.one.format(value);
        return flag ? `${figure} (${flag})` : figure;
      })
      .sort();
    const provisional = geos.filter(geo => (block.flags[geo][year] ?? "").includes("p"));
    const flags = norm((await card.locator('[data-lead="tax-corporate-flags"]').textContent()) ?? "");
    assert.ok(provisional.length ? flags.startsWith("Per Eurostat il dato può ancora cambiare") : flags === "", flags);
    const countryNames = { IT: "Italia", DE: "Germania", FR: "Francia", ES: "Spagna", EU27_2020: "UE-27" };
    for (const geo of provisional) assert.ok(flags.includes(countryNames[geo]), `i dettagli nominano ${countryNames[geo]}`);
    const details = norm((await card.locator(".card-details-body").textContent()) ?? "");
    assert.match(details, /plusvalenze comprese/, "resta il perimetro delle imposte confrontate");
    assert.match(details, /non è l’aliquota/);
    assert.match(details, /D51B_C2/, "il codice della fonte è consultabile nei dettagli");
    const table = card.locator('[data-tax-table="corporate"]');
    assert.equal(await table.locator("tbody tr").count(), 5);
    await card.locator("summary").click();
    assert.deepEqual(
      (await table.locator("tbody tr td:last-child").allInnerTexts()).map(norm).sort(),
      expectedDetailValues,
      "la tabella conserva i cinque valori e i flag ufficiali"
    );
  }
);

// D38 ha fissato la regola: Italia e UE-27 si confrontano sullo stesso anno; l'anno con il solo dato
// italiano non entra nel confronto e la pagina lo dice.
check(run, "PRF-07", "Italia e UE-27 sullo stesso anno: l'anno con il solo dato italiano non entra nel confronto della domanda 1", async ({ open }) => {
  const page = await open(PRF_PATH);
  const lastItaly = lastUntil(TAX_IT, TAX_IT.length - 1);
  const lead = await readText(page.locator("#pressione-fiscale-intro-answer"));
  assert.ok(lead.startsWith(`Nel ${must(TAX_YEARS[TAX_COMMON], "ultimo anno comune")} `), lead);
  if (lastItaly > TAX_COMMON) assert.ok(!lead.includes(must(TAX_YEARS[lastItaly], "ultimo anno italiano")), "la domanda 1 non va oltre l'ultimo anno comune");
});

check(run, "PRF-08", "la glossa della pressione fiscale sta sopra il grafico, a tutte le larghezze", async ({ open }) => {
  for (const width of [390, 820, 1280]) {
    const page = await open(PRF_PATH, { width, height: width === 820 ? 1180 : 844 });
    const link = page.locator('main a.term-link[href="/vocabolario#pressione-fiscale"]');
    assert.equal(await link.count(), 1);
    const gloss = must(await link.boundingBox(), "glossa");
    const chart = must(await page.locator("#tax-history-chart").boundingBox(), "grafico");
    assert.ok(gloss.y + gloss.height <= chart.y, `a ${String(width)} px la glossa sta sopra il grafico`);
  }
});

check(run, "PRF-17", "i link della pagina di prima (?governo=, ?paesi=, #come-va-card, #come-va) portano alle domande nuove", async ({ open }) => {
  for (const [address, hash] of [
    [`${PRF_PATH}?governo=renzi`, "#governi"],
    [`${PRF_PATH}?paesi=EU27_2020,PL`, "#paesi"],
    [`${PRF_PATH}#come-va-card`, "#governi"],
    [`${PRF_PATH}#come-va`, "#livello"]
  ] as const) {
    const page = await open(address, { width: 1280, height: 800 });
    await settle(page);
    const url = new URL(page.url());
    assert.equal(url.search, "", `${address}: i parametri di prima si tolgono`);
    assert.equal(url.hash, hash, address);
  }
});

check(run, "PRF-18", "nessuna causa e nessuna classifica dei governi; a 390 px nessuno scorrimento di lato", async ({ open }) => {
  const page = await open(PRF_PATH, { width: 390, height: 844 });
  await openAllDetails(page);
  const text = norm(await page.locator("main").innerText());
  assert.doesNotMatch(text, /per colpa|grazie a|covid|pandemi|\bcrisi\b|\bmerito\b/i);
  assert.doesNotMatch(text, /miglior governo|peggior governo|classifica dei governi/i);
  const overflow = await horizontalOverflow(page, { openAllDetails: true });
  assert.equal(overflow.overflows, false, `a 390 px nessuno scorrimento di lato: ${overflow.offenders.join("; ")}`);
});
