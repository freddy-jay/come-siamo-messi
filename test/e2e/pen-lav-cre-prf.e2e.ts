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
import { isComeVaSnapshot, isPensionsSnapshot } from "../../src/site/types.ts";
import type { ComeVaSnapshot, Government, PensionsSnapshot, Translate } from "../../src/site/types.ts";
import { LANGS, THEMES, check, firstScreen, horizontalOverflow, openAllDetails, settle, startE2E } from "./harness.ts";
import type { Lang } from "./harness.ts";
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
// risposta in apertura, poi quattro domande. Le cifre attese si rifanno qui dallo snapshot (l'ultimo
// anno con Italia e UE-27, i beneficiari per 100 occupati dei quattro paesi nello stesso anno); il
// modello serve solo per le frasi intere, tradotte.

const PEN_PATH = "/pensioni";
const PEN_QUESTION: Readonly<Record<Lang, string>> = { it: "Quanto pesano le pensioni?", en: "How much do pensions weigh?" };
const PEN_STEPS: Readonly<Record<Lang, readonly string[]>> = {
  it: ["Come è cambiato questo peso?", "Quali pensioni formano il totale?", "Quanti pensionati e quante persone che lavorano?"],
  en: ["How has this share changed?", "Which pensions make up the total?", "How many pensioners and how many people in work?"]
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
    `/pensioni (${lang}): quattro domande in ordine, numerate, poi «Altre domande» chiuso, senza commutatore e senza scheda scura`,
    async ({ open }) => {
      const page = await open(PEN_PATH, { lang, width: 1280, height: 900 });
      const order = ["#pensioni-intro-answer", "#peso", "#storia", "#composizione", "#persone", "#pensioni-altre", ".related-questions"];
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
        [1, 2, 3, 4].map(n => (lang === "it" ? `Domanda ${String(n)} di 4` : `Question ${String(n)} of 4`))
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
  "/pensioni: domanda 1, Italia e UE-27 come due punti sulla stessa scala da zero, il tratto fra i due, il limite visibile senza aprire nulla",
  async ({ open }) => {
    const page = await open(PEN_PATH, { width: 1280, height: 900 });
    const card = page.locator("#peso");
    const italy = must(PEN_WEIGHT.italy, "Italia");
    const eu = must(PEN_WEIGHT.eu27, "UE-27");
    // La quota del PIL è detta in euro ogni 100 euro prodotti: la stessa cifra che Eurostat pubblica in %.
    assert.equal(norm(await card.locator(".playground-answer b").innerText()), `${FORMATS.it.two.format(italy)} €`);
    assert.match(norm(await card.locator(".playground-answer span").innerText()), new RegExp(String(PEN_WEIGHT.year)));
    assert.match(norm(await card.locator(".playground-answer span").innerText()), /in pensioni ogni 100 euro prodotti$/);
    assert.equal(
      norm(await card.locator(".playground-answer small").innerText()),
      "Tutte le pensioni, non solo quelle pagate dallo Stato.",
      "il limite si legge senza aprire nulla"
    );
    assert.deepEqual((await card.locator(".dot-strip-name").allInnerTexts()).map(norm), ["Italia", "UE"]);
    assert.deepEqual((await card.locator(".dot-strip-label b").allInnerTexts()).map(norm), [
      `${FORMATS.it.two.format(italy)} €`,
      `${FORMATS.it.two.format(eu)} €`
    ]);
    // La distanza è scritta sul tratto, con il segno e l'unità: nessuno deve fare la sottrazione.
    assert.equal(norm(await card.locator(".dot-strip-gap-label b").innerText()), `${italy > eu ? "+" : ""}${FORMATS.it.two.format(italy - eu)} €`);
    assert.equal(await card.locator(".dot-strip-mark.is-answer").count(), 1, "l'Italia in primario");
    assert.equal(await card.locator(".dot-strip-mark.is-aggregate").count(), 1, "l'UE-27 con il cerchio vuoto");
    assert.equal(await card.locator(".bar-row").count(), 0, "nessuna barra: due punti e il tratto fra i due");
    const ticks = (await card.locator(".dot-strip-scale .bar-scale > span").allInnerTexts()).map(text => Number.parseFloat(norm(text).replace(",", ".")));
    const limit = must(ticks.at(-1), "il limite della scala");
    assert.equal(ticks[0], 0, "la scala parte da zero");
    assert.equal(ticks[1], limit / 2, "la tacca di mezzo è la metà");
    assert.ok(limit >= italy && limit >= eu, `la scala (${String(limit)}) contiene i due punti`);
    // Dove stanno i punti (il bordo destro di ogni valore) e il tratto fra i due, in quota della scala.
    const geometry = await card.locator(".dot-strip").evaluate(strip => {
      const box = strip.getBoundingClientRect();
      const at = (selector: string): number => ((strip.querySelector(selector)?.getBoundingClientRect().right ?? 0) - box.left) / box.width;
      const bar = strip.querySelector(".dot-strip-gap-bar")?.getBoundingClientRect();
      return {
        italy: at(".dot-strip-mark.is-answer"),
        eu: at(".dot-strip-mark.is-aggregate"),
        gapFrom: ((bar?.left ?? 0) - box.left) / box.width,
        gapTo: ((bar?.right ?? 0) - box.left) / box.width
      };
    });
    assert.ok(Math.abs(geometry.italy - italy / limit) < 0.01, "il punto dell'Italia");
    assert.ok(Math.abs(geometry.eu - eu / limit) < 0.01, "il punto dell'UE-27");
    assert.ok(Math.abs(geometry.gapFrom - Math.min(geometry.italy, geometry.eu)) < 0.005, "il tratto comincia al punto più basso");
    assert.ok(Math.abs(geometry.gapTo - Math.max(geometry.italy, geometry.eu)) < 0.005, "il tratto finisce al punto più alto");
    // Il tratto porta la cifra accanto: l'etichetta comincia dove comincia il tratto.
    const label = await card.locator(".dot-strip-gap-label b").evaluate(node => {
      const strip = node.closest(".dot-strip")?.getBoundingClientRect();
      const box = node.getBoundingClientRect();
      return strip === undefined ? null : { from: (box.left - strip.left) / strip.width, inside: box.right <= strip.right + 0.5 };
    });
    assert.ok(label !== null && label.from >= geometry.gapFrom - 0.005 && label.inside, "la cifra della distanza sta sotto il tratto, dentro la striscia");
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
      norm(`${FORMATS.it.two.format(must(first.italy, "primo"))} → ${FORMATS.it.two.format(must(PEN_WEIGHT.italy, "ultimo"))} €`)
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
  "/pensioni: domanda 3, le categorie pubblicate come tasselli in proporzione sotto il totale, i mancanti e gli importi completi nei dettagli",
  async ({ open }) => {
    const page = await open(PEN_PATH, { width: 1280, height: 900 });
    const card = page.locator("#composizione");
    const row = must(pensions.expenditure.at(-1), "ultimo anno della spesa");
    const parts = SPENDING_CATEGORIES.flatMap(key => (row[key] === null ? [] : [row[key]])).sort((left, right) => right - left);
    const covered = parts.reduce<number>((sum, value) => sum + value, 0);
    const lead = must(parts[0], "la categoria più grande");
    const money = (value: number): string => `${FORMATS.it.one.format(value / 1e9)} mld €`;
    assert.equal(norm(await card.locator(".playground-answer b").innerText()), `${FORMATS.it.one.format((lead / row.total) * 100)}%`);
    assert.equal(norm(await card.locator(".playground-answer small").innerText()), penText("it", "pens-mix-note"));
    assert.ok(
      penText("it", "pens-mix-note").startsWith(
        `Percentuale calcolata da questo sito: ${FORMATS.it.one.format(lead / 1e9)} miliardi di euro su ${FORMATS.it.one.format(row.total / 1e9)}.`
      ),
      "i due importi, con l'unità per esteso, e la quota detta calcolo del sito"
    );
    const longMoney = (value: number): string => `${FORMATS.it.one.format(value / 1e9)} miliardi di euro`;
    assert.equal(
      norm(await card.locator(".treemap-total").innerText()),
      `Il riquadro intero è il totale: ${longMoney(row.total)} (mld €)`,
      "sopra i tasselli: che cosa è il riquadro, il totale e la sigla dei tasselli piccoli"
    );
    assert.equal(await card.locator(".bar-row").count(), 0, "nessuna barra: tasselli");
    // I tasselli che si vedono: nome e importo dello snapshot, il più grande in primario.
    const tiles = card.locator(".treemap-tile:visible");
    const shown = await tiles.evaluateAll(nodes =>
      nodes.map(node => {
        const box = node.getBoundingClientRect();
        return {
          name: node.querySelector(".treemap-name")?.textContent ?? "",
          figure: (node.querySelector(".treemap-figure")?.textContent ?? "").replace(/\s+/g, " "),
          area: box.width * box.height,
          answer: node.classList.contains("is-answer")
        };
      })
    );
    assert.deepEqual(
      shown.map(tile => tile.name),
      ["A chi ha raggiunto l’età della pensione", "Ai familiari di chi è morto", "A chi va in pensione prima dell’età", "Invalidità", "Altre pensioni"],
      "i tasselli dicono chi riceve la pensione, non la parola della fonte"
    );
    assert.deepEqual(
      shown.map(tile => tile.answer),
      [true, false, false, false, false],
      "solo il tassello più grande in primario"
    );
    const values = [...parts.slice(0, 4), parts.slice(4).reduce((sum, value) => sum + value, 0)];
    assert.deepEqual(
      shown.map(tile => norm(tile.figure)),
      values.map((value, index) => (index === 0 ? longMoney(value) : money(value))),
      "il tassello più grande per esteso, gli altri con «mld €»"
    );
    // L'area di ogni tassello è la sua parte del totale (il riquadro intero): entro un punto.
    const whole = await card.locator(".treemap").evaluate(node => node.getBoundingClientRect().width * node.getBoundingClientRect().height);
    shown.forEach((tile, index) => {
      const share = must(values[index], "importo") / row.total;
      assert.ok(Math.abs(tile.area / whole - share) < 0.01, `${tile.name}: area ${(tile.area / whole).toFixed(3)}, quota ${share.toFixed(3)}`);
    });
    assert.doesNotMatch(
      norm(await card.locator(".treemap").innerText()),
      /\((?:OLD|SRV|AOLD|DIS|ERLM|ERRC|PART|p)\)|n\.d\./,
      "niente codici o abbreviazioni nel disegno"
    );
    // Il tassello troppo basso per il suo nome lo porta scritto sotto, nella sua colonna, come un tassello.
    assert.equal(norm(await card.locator(".treemap-key-label").innerText()), `Altre pensioni ${money(must(values[4], "le altre"))}`);
    const key = await card.locator(".treemap-key-label").evaluate(node => {
      const column = node.closest(".chart-panel")?.querySelector(".treemap-tile:not(.is-answer)")?.getBoundingClientRect();
      return column === undefined ? null : node.getBoundingClientRect().left - column.left;
    });
    assert.ok(key !== null && key >= -4 && key < 24, `l'etichetta sta sotto la colonna dei tasselli piccoli: ${String(key)}`);
    assert.equal(await card.locator(".card-callout").count(), 0, "nessuna avvertenza sotto il disegno");
    assert.match(penText("it", "pens-mix-note"), /Dati che possono ancora cambiare\.$/, "la nota di Eurostat è detta in parole accanto alla cifra");
    assert.equal(covered, row.total, "i sei importi pubblicati riconciliano al totale; PART resta mancante");
    await card.locator("details.card-details > summary").click();
    assert.equal(await card.locator('[data-pensions-table="mix"] tbody tr').count(), 10, "totale, sette categorie, somma e differenza");
    const missing = card.locator('[data-pensions-table="mix"] tbody tr', { hasText: "Pensioni parziali" });
    assert.match(norm(await missing.innerText()), /non (?:pubblicat|disponibil)/i, "la categoria senza dato resta nei dettagli, scritta per esteso");
    const details = norm(await card.locator(".card-details-body").innerText());
    assert.match(details, /Le 6 categorie disponibili sommano il totale/, "la somma è detta nei dettagli");
    for (const name of ["Vecchiaia (OLD)", "Superstiti (SRV)", "Pensioni anticipate (AOLD)"])
      assert.ok(details.includes(name), `il nome ufficiale resta nei dettagli: ${name}`);
  }
);

check(
  run,
  "PEN-39",
  "/pensioni: domanda 4, beneficiari per 100 occupati di Italia, Francia, Germania e Spagna come quadrati che si contano, i limiti dichiarati, nessun totale UE",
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
    const countries = card.locator(".unit-block");
    assert.deepEqual(
      (await countries.locator(".unit-name").allInnerTexts()).map(norm),
      PEN_PEOPLE.rows.map(row => (row.geo === "IT" || row.geo === "FR" || row.geo === "DE" || row.geo === "ES" ? names[row.geo] : row.geo))
    );
    // Ogni paese ha due strisce, ciascuna con il suo nome a sinistra, numero e parola: le 100 persone
    // che lavorano e i suoi pensionati. Nessuna chiave da cercare altrove.
    assert.deepEqual(
      (await countries.locator(".unit-count").allInnerTexts()).map(norm),
      PEN_PEOPLE.rows.flatMap(row => ["100 persone che lavorano", `${FORMATS.it.one.format(row.value)} pensionati`]),
      "ogni striscia dice che cosa conta"
    );
    assert.equal(await card.locator(".unit-block.is-answer").count(), 1, "solo l'Italia in primario");
    assert.equal(await card.locator(".bar-row").count(), 0, "nessuna barra: quadrati");
    // La prima striscia sono 100 quadrati vuoti; nella seconda i quadrati pieni sono il rapporto
    // arrotondato all'unità: la somma delle righe, in venticinquesimi della striscia. Le due strisce
    // cominciano dalla stessa linea e hanno la stessa larghezza: la seconda si legge contro la prima.
    const strips = await card.locator(".unit-pair").evaluateAll(pairs =>
      pairs.map(pair => {
        const grid = pair.querySelector(".unit-grid")?.getBoundingClientRect();
        const width = grid?.width ?? 0;
        return {
          squares: [...pair.querySelectorAll(".unit-row")].reduce((sum, row) => sum + Math.round((row.getBoundingClientRect().width / width) * 25), 0),
          reference: pair.classList.contains("is-reference"),
          left: Math.round(grid?.left ?? 0),
          width: Math.round(width)
        };
      })
    );
    assert.deepEqual(
      strips.map(strip => strip.squares),
      PEN_PEOPLE.rows.flatMap(row => [100, Math.round(row.value)]),
      "per ogni paese 100 persone che lavorano, poi i suoi beneficiari"
    );
    assert.deepEqual(
      strips.map(strip => strip.reference),
      PEN_PEOPLE.rows.flatMap(() => [true, false])
    );
    PEN_PEOPLE.rows.forEach((row, index) => {
      const [workers, pensioners] = [must(strips[index * 2], "striscia"), must(strips[index * 2 + 1], "striscia")];
      assert.deepEqual([pensioners.left, pensioners.width], [workers.left, workers.width], `${row.geo}: le due strisce sono allineate`);
    });
    assert.doesNotMatch(norm(await card.locator(".unit-blocks").innerText()), /UE/, "nessun totale UE fra i blocchi");
    assert.equal(await card.locator(".card-callout").count(), 0, "nessuna avvertenza sotto il disegno");
    assert.equal(norm(await card.locator(".playground-answer small").innerText()), "Numero calcolato da questo sito. Non dice chi paga le pensioni.");
    await card.locator("article > details.card-details > summary").click();
    const details = norm(await card.locator("article > details.card-details .card-details-body").innerText());
    assert.match(details, /^Note di Eurostat per il \d{4}/, "le note di Eurostat dell'anno aprono i dettagli, per esteso");
    assert.match(details, /«pensionati» sono i beneficiari di almeno una pensione e «persone che lavorano» gli occupati da 15 a 64 anni/);
    for (const rule of [/31 dicembre/, /all’estero/, /media dei quattro trimestri/, /Il totale UE non è usato come riferimento/, /arrotondati all’unità/])
      assert.match(details, rule, details);
    assert.equal(await card.locator('[data-pensions-table="people"] tbody tr').count(), 4, "i quattro paesi");
  }
);

// I disegni sotto il primo schermo entrano quando arrivano in vista, una volta sola; con «riduci
// movimento» sono fermi e finiti dall'inizio.
check(run, "PEN-43", "/pensioni: i disegni sotto il primo schermo entrano allo scorrimento, e con «riduci movimento» sono già finiti", async ({ open }) => {
  const page = await open(PEN_PATH, { width: 390, height: 844 });
  const states = (): Promise<readonly (string | null)[]> =>
    page.locator("main [data-reveal]").evaluateAll(nodes => nodes.map(node => node.getAttribute("data-reveal")));
  assert.deepEqual(await states(), ["pending", "pending", "pending"], "linea, tasselli e quadrati aspettano fuori dallo schermo");
  assert.equal(await page.locator("#peso .dot-strip").isVisible(), true, "il primo disegno, in vista, non aspetta");
  const hidden = await page.locator(".treemap-tile.is-answer").evaluate(node => getComputedStyle(node).clipPath);
  assert.notEqual(hidden, "none", "in attesa il tassello è ritagliato, non tolto dalla pagina");
  const before = await page.locator("#composizione").evaluate(node => node.getBoundingClientRect().height);
  await page.locator(".treemap").scrollIntoViewIfNeeded();
  await page.locator('.treemap[data-reveal="in"]').waitFor();
  await settle(page);
  assert.equal(await page.locator("#composizione").evaluate(node => node.getBoundingClientRect().height), before, "entrando, la scheda non cambia altezza");
  assert.match(
    await page.locator(".treemap-tile.is-answer").evaluate(node => getComputedStyle(node).clipPath),
    /^inset\(0px(?: 0(?:px|%)){0,3}\)$/,
    "finita l'entrata il tassello è intero"
  );
  await page.locator(".unit-blocks").scrollIntoViewIfNeeded();
  await page.locator('.unit-blocks[data-reveal="in"]').waitFor();
  const calm = await open(PEN_PATH, { width: 390, height: 844, reducedMotion: "reduce" });
  assert.deepEqual(
    await calm.locator("main [data-reveal]").evaluateAll(nodes => nodes.map(node => node.getAttribute("data-reveal"))),
    ["", "", ""],
    "con «riduci movimento» nessun disegno aspetta"
  );
  assert.equal(await calm.locator(".treemap-tile.is-answer").evaluate(node => getComputedStyle(node).clipPath), "none");
  assert.equal(await calm.locator(".dot-strip-gap-bar").evaluate(node => getComputedStyle(node).animationName), "none");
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

check(run, "PEN-41", "/pensioni: i link della pagina di prima portano alla domanda nuova, e l'indirizzo resta senza parametri", async ({ open }) => {
  const cases: readonly (readonly [string, string])[] = [
    ["/pensioni?scene=spend&anno=2010", "peso"],
    ["/pensioni?scene=workers&anno=2015", "persone"],
    ["/pensioni#pensions-workers", "persone"],
    ["/pensioni?scene=funding&anno=2015&voce=generalGovernment", "finanziamento"],
    ["/pensioni?euro=oggi&scene=spend&anno=2010&da.pensioni.spend=2008&a.pensioni.spend=2023", "peso"]
  ];
  for (const [path, id] of cases) {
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
  }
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

check(
  run,
  "LAV-15",
  "la prima frase dà il tasso di occupazione dell'Italia e dell'UE-27 nell'ultimo trimestre comune, scritto per esteso",
  async ({ open }) => {
    const italy = lavAt("employment", "IT", "T");
    const eu = lavAt("employment", "EU27_2020", "T");
    for (const lang of LANGS) {
      const sentence = await readText((await open(LAV_PATH, { lang })).locator("#lavoro-intro-answer"));
      if (lang === "it")
        assert.equal(
          sentence,
          `Nel ${quarterWords(LAV_QUARTER, "it")} in Italia lavorava ${lavThe(italy)} delle persone fra 15 e 64 anni; nell’UE-27 ${lavThe(eu)}.`
        );
      else {
        assert.ok(sentence.startsWith(`In the ${quarterWords(LAV_QUARTER, "en")},`), sentence);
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

check(run, "LAV-17", "in ordine le quattro domande, numerate, senza scheda scura, poi «Continua» e le altre domande del gruppo", async ({ open }) => {
  const page = await open(LAV_PATH, { width: 1280, height: 800 });
  const order = ["#lavoro-intro-answer", "#tasso-occupazione", "#storia", "#donne-uomini", "#chi-non-lavora", ".related-questions"];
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
  assert.deepEqual(await page.locator("main .thread-question").allInnerTexts(), ["Domanda 1 di 4", "Domanda 2 di 4", "Domanda 3 di 4", "Domanda 4 di 4"]);
  assert.deepEqual((await page.locator("main .thread-step > h2").allInnerTexts()).map(norm), [
    "È sempre stato così?",
    "Dove si concentra la distanza?",
    "E chi non lavora?"
  ]);
  assert.equal(await page.locator("main .analysis-card-dark").count(), 0, "nessuna scheda scura");
  assert.equal(await page.locator(".related-questions .next-chapter").count(), 1, "«Continua» in fondo, con le altre domande");
});

// Le barre di una lista: larghezza della barra sulla larghezza della riga, in %.
async function barShares(list: Locator): Promise<readonly number[]> {
  return list.locator(".bar-row").evaluateAll(rows =>
    rows.map(row => {
      const bar = row.querySelector(".bar-row-bar");
      const track = row.querySelector(".bar-row-track");
      return bar && track ? (bar.getBoundingClientRect().width / track.getBoundingClientRect().width) * 100 : -1;
    })
  );
}

check(run, "LAV-18", "domanda 1: la cifra è il tasso italiano; Italia e UE-27 su una riga da 0 a 100, distanza in punti percentuali", async ({ open }) => {
  const page = await open(LAV_PATH, { width: 1280, height: 800 });
  const card = page.locator("#tasso-occupazione");
  const italy = lavAt("employment", "IT", "T");
  const eu = lavAt("employment", "EU27_2020", "T");
  assert.equal(await readText(card.locator(".playground-answer b")), lavPercent(italy));
  assert.equal(await readText(card.locator(".playground-answer span")), `Persone fra 15 e 64 anni che lavorano in Italia, ${quarterLabel(LAV_QUARTER)}`);
  const gap = round1(eu - italy);
  assert.equal(
    await readText(card.locator(".playground-answer small")),
    `Nell’UE-27 ${lavThe(eu)}: ${FORMATS.it.one.format(Math.abs(gap))} punti percentuali ${gap > 0 ? "in più" : "in meno"}.`
  );
  assert.deepEqual((await card.locator(".bar-row-name").allInnerTexts()).map(norm), ["Italia", "UE-27"]);
  assert.deepEqual((await card.locator(".bar-row-figure").allInnerTexts()).map(norm), [lavPercent(italy), lavPercent(eu)]);
  const shares = await barShares(card.locator(".answer-bars"));
  assert.ok(Math.abs((shares[0] ?? 0) - italy) < 0.5 && Math.abs((shares[1] ?? 0) - eu) < 0.5, `le barre stanno sulla riga da 0 a 100: ${shares.join(", ")}`);
});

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
  "domanda 2: la variazione è in punti; la linea italiana si interrompe alla rottura di serie e il punto resta; la tabella ha tutti i trimestri",
  async ({ open }) => {
    const page = await open(LAV_PATH, { width: 1280, height: 800 });
    const card = page.locator("#storia");
    const italy = labourRate("employment", "IT", "T");
    let first = 0;
    while (first < LABOUR.quarters.length && (italy[first] == null || labourRate("employment", "EU27_2020", "T")[first] == null)) first += 1;
    const change = round1(lavAt("employment", "IT", "T") - lavAt("employment", "IT", "T", first));
    assert.equal(await readText(card.locator(".playground-answer b")), `${signText(change)}${FORMATS.it.one.format(Math.abs(change))} punti`);
    assert.doesNotMatch(await readText(card.locator(".playground-answer")), /\d%\s*in più/, "la variazione di un tasso non è detta in percentuale");
    // Il grafico: l'Italia in tratti separati dalla rottura, l'UE-27 intera.
    const lines = await chartSeries(page, "labour-total-chart");
    const italyParts = lines.filter(line => line.id.startsWith("IT-T-"));
    assert.equal(italyParts.length, LAV_BREAKS.length + 1, "un tratto in più per ogni rottura di serie");
    for (const quarter of LAV_BREAKS) {
      const at = LABOUR.quarters.indexOf(quarter);
      const holding = italyParts.filter(line => line.data[at] != null);
      assert.equal(holding.length, 1, `${quarter}: il valore segnalato resta, in un tratto solo`);
      assert.equal(must(holding[0], "tratto").data[at - 1], null, `${quarter}: il tratto non lo unisce al trimestre prima`);
    }
    assert.equal(lines.filter(line => line.id.startsWith("EU27_2020-T-")).length, 1, "l'UE-27 non ha rotture");
    for (const quarter of LAV_BREAKS)
      assert.match(await readText(card.locator(".card-caption")), new RegExp(quarterLabel(quarter)), "la didascalia dice dove si interrompe");
    // La distanza: UE-27 meno Italia, trimestre per trimestre.
    const gap = (await chartSeries(page, "labour-gap-chart")).flatMap(line => line.data);
    LABOUR.quarters.forEach((_, index) => {
      const expected = round1(lavAt("employment", "EU27_2020", "T", index) - lavAt("employment", "IT", "T", index));
      assert.ok(
        gap.some(value => value !== null && Math.abs(value - expected) < 1e-9),
        `distanza nel trimestre ${String(index)}`
      );
    });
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
  "domanda 3: donne e uomini, ognuno con il proprio dato UE-27 nello stesso trimestre; i due grafici sulla stessa scala",
  async ({ open }) => {
    const page = await open(LAV_PATH, { width: 1280, height: 800 });
    const card = page.locator("#donne-uomini");
    const women = round1(lavAt("employment", "IT", "F") - lavAt("employment", "EU27_2020", "F"));
    const men = round1(lavAt("employment", "IT", "M") - lavAt("employment", "EU27_2020", "M"));
    assert.equal(await readText(card.locator(".playground-answer b")), `${FORMATS.it.one.format(Math.abs(women))} punti`);
    assert.equal(
      await readText(card.locator(".playground-answer span")),
      `Donne, ${quarterLabel(LAV_QUARTER)}: Italia ${women < 0 ? "sotto" : "sopra"} l’UE-27 di`
    );
    assert.match(
      await readText(card.locator(".playground-answer small")),
      new RegExp(`^Uomini: Italia ${men < 0 ? "sotto" : "sopra"} l’UE-27 di ${FORMATS.it.one.format(Math.abs(men))} punti\\.`)
    );
    assert.deepEqual((await card.locator(".bar-row-name").allInnerTexts()).map(norm), ["Donne, Italia", "Donne, UE-27", "Uomini, Italia", "Uomini, UE-27"]);
    assert.deepEqual(
      (await card.locator(".bar-row-figure").allInnerTexts()).map(norm),
      [lavAt("employment", "IT", "F"), lavAt("employment", "EU27_2020", "F"), lavAt("employment", "IT", "M"), lavAt("employment", "EU27_2020", "M")].map(
        value => lavPercent(value)
      )
    );
    await chartSeries(page, "labour-women-chart");
    await chartSeries(page, "labour-men-chart");
    assert.deepEqual(
      await valueAxisRange(page, "labour-women-chart"),
      await valueAxisRange(page, "labour-men-chart"),
      "la stessa altezza vuol dire lo stesso tasso"
    );
  }
);

check(
  run,
  "LAV-21",
  "domanda 4: occupate, in cerca e inattive su 100 persone sommano a 100; il limite sul tasso di disoccupazione si legge senza aprire nulla",
  async ({ open }) => {
    const page = await open(LAV_PATH, { width: 390, height: 844 });
    const card = page.locator("#chi-non-lavora");
    const employed = lavAt("employment", "IT", "T");
    const active = lavAt("activity", "IT", "T");
    const looking = round1(active - employed);
    const inactive = round1(100 - active);
    assert.ok(Math.abs(employed + looking + inactive - 100) < 0.05 + 1e-9, "le tre quote fanno 100");
    assert.equal(await readText(card.locator(".playground-answer b")), FORMATS.it.one.format(round1(looking + inactive)));
    assert.deepEqual((await card.locator(".bar-row-figure").allInnerTexts()).map(norm), [
      "100",
      ...[employed, looking, inactive].map(value => FORMATS.it.one.format(value))
    ]);
    await assertComposition(card.locator(".answer-bars"), 100, [employed, looking, inactive]);
    const callout = card.locator(".card-callout");
    assert.ok(await callout.isVisible(), "il limite si vede senza aprire i dettagli");
    const denominator = await readText(callout);
    assert.match(denominator, /su tutte le persone fra 15 e 64 anni/);
    assert.match(denominator, /tasso di disoccupazione.*sole forze di lavoro: occupate più disoccupate/);
    const table = card.locator('[data-labour-table="groups"] tbody tr');
    assert.equal(await table.count(), 4, "occupate, in cerca, inattive, totale");
    const overflow = await horizontalOverflow(page, { openAllDetails: true });
    assert.equal(overflow.overflows, false, `a 390 px nessuno scorrimento di lato: ${overflow.offenders.join("; ")}`);
  }
);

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
    const text = norm((await page.locator("#lavoro, main .question-thread").allTextContents()).join(" "));
    assert.doesNotMatch(text, /perché|per colpa|grazie a|covid|pandemi|crisi|because|thanks to|crisis/i);
    assert.doesNotMatch(text, /\d\s?(mila|mln|thousand|million)\b/, "nessun conteggio di persone: la pagina parla di tassi");
    assert.doesNotMatch(text, /governo|government/i, "la risposta non dipende dai governi");
  }
});

// ─── CRE ─────────────────────────────────────────────────────────────────────────────────────
// /crescita sul modello A2 (29 ottobre 2026, consegna in docs/design/developer-handoff, «Crescita»):
// l'apertura con la risposta, poi quattro domande. Le cifre attese si rifanno qui a mano da
// come-va.json, senza src/site/growth-model.ts, così un errore del modello non si copia nel test.

const CRE_PATH = "/crescita";
const GDP_IT = must(comeVa.gdp.series["IT"], "PIL dell'Italia");
const GDP_EU = must(comeVa.gdp.series["EU27_2020"], "PIL dell'UE-27");
const GDP_QUARTERS = comeVa.gdp.quarters;
const COUNTRY_CODES = comeVa.geographies.filter(geo => /^[A-Z]{2}$/.test(geo));
const QUARTER_WORDS: Readonly<Record<Lang, readonly string[]>> = {
  it: ["primo trimestre", "secondo trimestre", "terzo trimestre", "quarto trimestre"],
  en: ["first quarter of", "second quarter of", "third quarter of", "fourth quarter of"]
};

function signedPercent(value: number, lang: Lang = "it"): string {
  return `${signText(value)}${FORMATS[lang].one.format(Math.abs(value))}%`;
}

function quarterLabel(key: string, lang: Lang = "it"): string {
  return periodText(quarterPeriod(key), lang);
}

function quarterWords(key: string, lang: Lang): string {
  const period = quarterPeriod(key);
  return `${must(QUARTER_WORDS[lang][(period.quarter ?? 1) - 1], "trimestre")} ${String(period.year)}`;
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
const RANKING = ((): readonly { readonly geo: string; readonly value: number }[] => {
  const lines = COUNTRY_CODES.map(geo => must(comeVa.gdp.series[geo], `PIL ${geo}`));
  let start = 0;
  while (lines.some(line => line[start] == null)) start += 1;
  let end = GDP_QUARTERS.length - 1;
  while (lines.some(line => line[end] == null)) end -= 1;
  return COUNTRY_CODES.map(geo => ({ geo, value: growthBetween(must(comeVa.gdp.series[geo], geo), start, end) })).sort((a, b) => b.value - a.value);
})();

// L'ultimo trimestre concluso entro una data: la sua fine (il primo giorno del trimestre dopo) non la supera.
function quarterEndedBy(date: string): number {
  const time = Date.parse(`${date}T00:00:00Z`);
  let found = -1;
  GDP_QUARTERS.forEach((key, index) => {
    if (quarterPeriod(key).end <= time) found = index;
  });
  return found;
}

const governmentCards = async (page: Page): Promise<readonly string[]> => (await page.locator("#governi .government-period").allInnerTexts()).map(norm);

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
  "la prima frase dà la crescita del PIL reale dell'Italia e dell'UE-27 negli stessi trimestri, col PIL glossato fra parentesi",
  async ({ open }) => {
    const first = must(GDP_QUARTERS[PAIR_RANGE.start], "primo trimestre comune");
    const last = must(GDP_QUARTERS[PAIR_RANGE.end], "ultimo trimestre comune");
    const italy = growthBetween(GDP_IT, PAIR_RANGE.start, PAIR_RANGE.end);
    const eu = growthBetween(GDP_EU, PAIR_RANGE.start, PAIR_RANGE.end);
    for (const lang of LANGS) {
      const sentence = await readText((await open(CRE_PATH, { lang })).locator("#crescita-intro-answer"));
      const opening =
        lang === "it"
          ? `Tra il ${quarterWords(first, lang)} e il ${quarterWords(last, lang)} il prodotto interno lordo (PIL) reale italiano`
          : `Between the ${quarterWords(first, lang)} and the ${quarterWords(last, lang)}, Italian real gross domestic product (GDP)`;
      assert.ok(sentence.startsWith(opening), `${lang}: «${sentence}»`);
      assert.ok(sentence.includes(`${FORMATS[lang].one.format(Math.abs(italy))}%`), `${lang}: la crescita dell'Italia in «${sentence}»`);
      assert.ok(sentence.includes(`${FORMATS[lang].one.format(Math.abs(eu))}%`), `${lang}: la crescita dell'UE-27 in «${sentence}»`);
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

check(run, "CRE-18", "in ordine le quattro domande, numerate, senza scheda scura, poi «Continua» e le altre domande del gruppo", async ({ open }) => {
  const page = await open(CRE_PATH, { width: 1280, height: 800 });
  // L'ordine del documento, che è l'ordine di lettura sul telefono: dal computer la prima domanda sta
  // accanto alla frase, nella colonna di destra.
  const order = ["#crescita-intro-answer", "#italia-ue", "#recupero-2008", "#paesi", "#governi", ".related-questions"];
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
  assert.deepEqual(await page.locator("main .thread-question").allInnerTexts(), ["Domanda 1 di 4", "Domanda 2 di 4", "Domanda 3 di 4", "Domanda 4 di 4"]);
  assert.deepEqual((await page.locator("main .thread-step > h2").allInnerTexts()).map(norm), [
    "Quando siamo tornati al livello del 2008?",
    "E gli altri paesi?",
    "Il divario cambia nei periodi dei governi?"
  ]);
  assert.equal(await page.locator("main .analysis-card-dark").count(), 0, "nessuna scheda scura");
  // «Continua» viaggia nel blocco finale con le altre domande del gruppo (renderRelatedQuestions).
  assert.equal(await page.locator(".related-questions .next-chapter").count(), 1, "«Continua» in fondo, con le altre domande");
});

check(run, "CRE-19", "domanda 1: la cifra è la crescita dell'Italia; Italia e UE-27 sugli stessi trimestri, sulla stessa scala", async ({ open }) => {
  const page = await open(CRE_PATH, { width: 1280, height: 800 });
  const card = page.locator("#italia-ue");
  const italy = signedPercent(growthBetween(GDP_IT, PAIR_RANGE.start, PAIR_RANGE.end));
  const eu = signedPercent(growthBetween(GDP_EU, PAIR_RANGE.start, PAIR_RANGE.end));
  assert.equal(await readText(card.locator(".playground-answer b")), italy);
  assert.equal(
    await readText(card.locator(".playground-answer span")),
    `Italia, dal ${quarterLabel(must(GDP_QUARTERS[PAIR_RANGE.start], "primo"))} al ${quarterLabel(must(GDP_QUARTERS[PAIR_RANGE.end], "ultimo"))}`
  );
  assert.match(await readText(card.locator(".playground-answer small")), /calcolo del portale/);
  assert.deepEqual((await card.locator(".bar-row-name").allInnerTexts()).map(norm), ["Italia", "UE-27"]);
  assert.deepEqual((await card.locator(".bar-row-figure").allInnerTexts()).map(norm), [italy, eu]);
  const widths = await card.locator(".bar-row-bar").evaluateAll(bars => bars.map(bar => bar.getBoundingClientRect().width));
  const track = must(await card.locator(".bar-row-track").first().boundingBox(), "la riga").width;
  const [italyWidth = 0, euWidth = 0] = widths;
  const ratio = growthBetween(GDP_IT, PAIR_RANGE.start, PAIR_RANGE.end) / growthBetween(GDP_EU, PAIR_RANGE.start, PAIR_RANGE.end);
  const limit = Number.parseFloat(await readText(card.locator('[data-lead="growth-pair-scale-high"]')));
  const values = [growthBetween(GDP_IT, PAIR_RANGE.start, PAIR_RANGE.end), growthBetween(GDP_EU, PAIR_RANGE.start, PAIR_RANGE.end)];
  assert.equal(await readText(card.locator('[data-lead="growth-pair-scale-low"]')), "0");
  values.forEach((value, index) => {
    const expected = Math.round((value / limit) * 1000) / 10;
    assert.ok(Math.abs(must(widths[index], "larghezza") - (track * expected) / 100) <= 1, "barra sulla scala numerica dichiarata");
  });
  assert.ok(Math.abs(italyWidth / euWidth - ratio) < 0.02, `le due barre stanno nel rapporto dei valori (${String(italyWidth)} / ${String(euWidth)})`);
});

check(
  run,
  "CRE-20",
  "domanda 2: il trimestre del ritorno sopra il T1 2008 viene dai punti veri; il grafico parte da 100 al T1 2008 e la tabella ha tutti i trimestri",
  async ({ open }) => {
    const base = GDP_QUARTERS.indexOf("2008-Q1");
    const level = must(GDP_IT[base], "PIL italiano nel T1 2008");
    let fell = false;
    let back = -1;
    for (let index = base + 1; index < GDP_IT.length && back < 0; index += 1) {
      const value = GDP_IT[index];
      if (value == null) continue;
      if (value < level) fell = true;
      else if (fell && value > level) back = index;
    }
    assert.ok(back > base, "il PIL italiano è tornato sopra il livello del T1 2008");
    const page = await open(CRE_PATH, { width: 1280, height: 800 });
    const card = page.locator("#recupero-2008");
    assert.equal(await readText(card.locator(".playground-answer b")), quarterLabel(must(GDP_QUARTERS[back], "trimestre del ritorno")));
    assert.match(await readText(card.locator(".playground-answer span")), /livello del T1 2008/);
    // Il grafico: l'Italia e l'UE-27, tutte e due a 100 nel T1 2008.
    await page.locator("#growth-recovery-chart svg").waitFor();
    const lines = await page.evaluate(() => {
      const library: unknown = Reflect.get(window, "echarts");
      const node = document.getElementById("growth-recovery-chart");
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
    assert.deepEqual(lines.map(line => line.id).sort(), ["EU27_2020", "IT"]);
    for (const line of lines) assert.ok(Math.abs((line.data[base] ?? NaN) - 100) < 1e-9, `${line.id}: 100 nel T1 2008`);
    const rows = await card.locator('[data-growth-table="recovery"] tbody tr').count();
    assert.equal(rows, GDP_QUARTERS.length, "un trimestre per riga, tutti");
    const baseRow = await card.locator('[data-growth-table="recovery"] tbody tr', { hasText: "T1 2008" }).first().locator("th, td").allTextContents();
    assert.deepEqual(baseRow.map(norm), ["T1 2008", "100,0", "100,0"]);
  }
);

check(
  run,
  "CRE-21",
  "domanda 3: la posizione dell'Italia fra i 27; la prima vista ha 8 paesi dal più basso, Italia compresa e in primario",
  async ({ open }) => {
    const page = await open(CRE_PATH, { width: 1280, height: 800 });
    const card = page.locator("#paesi");
    const rank = RANKING.findIndex(row => row.geo === "IT") + 1;
    assert.equal(RANKING.length, 27);
    assert.equal(await readText(card.locator(".playground-answer b")), `${String(rank)}ª su 27`);
    assert.match(
      await readText(card.locator(".playground-answer small")),
      new RegExp(`${signedPercent(must(RANKING[0], "primo").value).replace("+", "\\+")}\\.$`)
    );
    const shown = card.locator(".ranking-shown");
    assert.match(await readText(shown.locator("h3")), /8 paesi su 27$/);
    const lowest = [...RANKING].reverse().slice(0, 8);
    assert.ok(
      lowest.some(row => row.geo === "IT"),
      "con lo snapshot di oggi l'Italia è fra gli otto più bassi"
    );
    assert.deepEqual(
      (await shown.locator(".bar-row-figure").allInnerTexts()).map(norm),
      lowest.map(row => signedPercent(row.value))
    );
    const italyRow = shown.locator(".bar-row", { has: page.locator(".bar-row-name", { hasText: /^Italia$/ }) });
    assert.match((await italyRow.locator(".bar-row-bar").getAttribute("class")) ?? "", /is-answer/, "la barra dell'Italia è la risposta");
    assert.equal(await shown.locator(".bar-row-bar.is-answer").count(), 1, "una barra sola in primario");
  }
);

check(run, "CRE-22", "«Mostra tutti i 27 paesi» si apre e si chiude con il clic, Invio e Spazio; il fuoco resta sul pulsante", async ({ open }) => {
  const page = await open(CRE_PATH, { width: 390, height: 844 });
  const details = page.locator("#paesi-tutti");
  const summary = details.locator("> summary");
  const isOpen = async (): Promise<boolean> => details.evaluate(node => node instanceof HTMLDetailsElement && node.open);
  assert.equal(await readText(summary), "Mostra tutti i 27 paesi");
  await summary.click();
  assert.equal(await isOpen(), true, "il clic apre");
  assert.equal(await details.locator(".bar-row:visible").count(), 27, "aperto: tutti i 27 paesi");
  assert.equal(await page.locator("#paesi .ranking-shown").isVisible(), false, "la prima vista lascia il posto all'elenco completo");
  assert.equal(await readText(summary), "Mostra solo 8 paesi");
  await summary.click();
  assert.equal(await isOpen(), false, "il secondo clic chiude");
  assert.equal(await page.locator("#paesi .ranking-shown").isVisible(), true, "chiuso: torna la prima vista");
  await summary.focus();
  await page.keyboard.press("Enter");
  assert.equal(await isOpen(), true, "Invio apre");
  await page.keyboard.press("Space");
  assert.equal(await isOpen(), false, "Spazio chiude");
  assert.equal(await summary.evaluate(node => node === document.activeElement), true, "il fuoco resta sul pulsante");
  const overflow = await horizontalOverflow(page, { openAllDetails: true });
  assert.equal(overflow.overflows, false, `a 390 px nessuno scorrimento di lato: ${overflow.offenders.join("; ")}`);
});

check(run, "CRE-23", "domanda 3: nei dettagli la tabella ha tutti i 27 paesi, anche con l'elenco chiuso", async ({ open }) => {
  const page = await open(CRE_PATH, { width: 1280, height: 800 });
  const table = page.locator('#paesi [data-growth-table="countries"] tbody tr');
  assert.equal(await table.count(), 27);
  const first = norm((await table.first().textContent()) ?? "");
  assert.ok(first.endsWith(signedPercent(must(RANKING[0], "primo").value)), `la prima riga è la crescita più alta: ${first}`);
  assert.equal(await page.locator("#paesi-tutti").evaluate(node => node instanceof HTMLDetailsElement && node.open), false, "l'elenco resta chiuso");
});

check(
  run,
  "CRE-24",
  "domanda 4: una scheda per governo in ordine di tempo, durata dalle date e trimestri conclusi distinti, ultimo periodo parziale, stessa scala",
  async ({ open }) => {
    const page = await open(CRE_PATH, { width: 1280, height: 800 });
    const cards = await governmentCards(page);
    assert.equal(cards.length, GOVERNMENTS.length);
    GOVERNMENTS.forEach((government, index) => {
      const text = must(cards[index], `scheda ${government.name}`);
      assert.ok(text.startsWith(government.name), `in ordine di tempo: ${text.slice(0, 40)}`);
      const from = quarterEndedBy(government.start);
      const to = government.end === null ? PAIR_RANGE.end : quarterEndedBy(government.end);
      const until = government.end === null ? quarterPeriod(must(GDP_QUARTERS[to], "ultimo trimestre")).end : Date.parse(`${government.end}T00:00:00Z`);
      const months = Math.round((until - Date.parse(`${government.start}T00:00:00Z`)) / 864e5 / (365.25 / 12));
      assert.ok(text.includes(`${String(months)} mesi`), `${government.name}: ${String(months)} mesi in «${text}»`);
      assert.ok(
        text.includes(`Confronto fra il ${quarterLabel(must(GDP_QUARTERS[from], "da"))} e il ${quarterLabel(must(GDP_QUARTERS[to], "a"))}`),
        `${government.name}: i trimestri confrontati`
      );
      // Nessuna annualizzazione: la variazione è fra i due trimestri, qualunque sia la durata.
      const italy = growthBetween(GDP_IT, from, to);
      const eu = growthBetween(GDP_EU, from, to);
      assert.ok(text.includes(signedPercent(italy)) && text.includes(signedPercent(eu)), `${government.name}: Italia e UE-27`);
      assert.equal(text.includes("in carica"), government.end === null, `${government.name}: in carica solo l'ultimo`);
      assert.equal(text.includes("periodo parziale"), government.end === null, `${government.name}: parziale solo l'ultimo`);
    });
    // La stessa scala in ogni scheda: le tacche uguali, e ogni barra lunga quanto il suo valore sul limite comune.
    const ticks = await page.locator("#governi .gap-scale-ticks").allInnerTexts();
    assert.equal(new Set(ticks.map(norm)).size, 1, `le tacche: ${[...new Set(ticks)].join(" | ")}`);
    const limit = Number(norm(must(ticks[0], "tacche")).split(" ").at(-1)?.replace("+", ""));
    const measured = await page.locator("#governi .gap-row").evaluateAll(rows =>
      rows.map(row => {
        const half = row.querySelector(".gap-row-half")?.getBoundingClientRect().width ?? 0;
        const bars = [...row.querySelectorAll(".gap-row-bar")].map(bar => bar.getBoundingClientRect().width);
        return { half, bar: Math.max(...bars), figure: row.querySelector(".gap-row-figure")?.textContent ?? "" };
      })
    );
    for (const row of measured) {
      const value = Math.abs(Number(row.figure.replace(/[+−%]/g, "").replace(",", ".")));
      assert.ok(
        Math.abs(row.bar - (value / limit) * row.half) <= 1.5,
        `${row.figure}: ${String(row.bar)} px su ${String(row.half)} px, limite ${String(limit)}`
      );
    }
    const callout = page.locator("#governi .card-callout");
    assert.equal(await callout.isVisible(), true, "il limite di lettura si vede senza aprire nulla");
    assert.match(await readText(callout), /non (?:l’effetto di un governo|quanto dipenda dal governo)/);
  }
);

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
// mano da come-va.json (blocchi taxes e corporateTaxes), senza src/site/tax-burden-model.ts, così un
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
const prfPercent = (value: number, lang: Lang = "it"): string => `${FORMATS[lang].one.format(value)}%`;
const prfThe = (value: number): string => `${["lo ", "l’", "il "][articleKind(value)] ?? "il "}${prfPercent(value)}`;
const prfPoints = (value: number): string => (value === 0 ? "invariata" : `${signText(value)}${FORMATS.it.one.format(Math.abs(value))} punti`);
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

// La larghezza di una barra rispetto alla sua riga.
async function barShare(bar: Locator, track: Locator): Promise<number> {
  const width = must(await bar.boundingBox(), "barra").width;
  const whole = must(await track.boundingBox(), "riga").width;
  return width / whole;
}

// Il limite della scala da zero, letto dalla tacca a destra sotto le barre («50% del PIL»).
async function scaleLimit(locator: Locator): Promise<number> {
  const text = await readText(locator.locator(".bar-scale > span").last());
  return Number(text.split("%")[0]?.replace(",", "."));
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
  "la prima frase dà la pressione fiscale dell'Italia e dell'UE-27 nello stesso anno, scioglie la sigla PIL e dice che non è un'aliquota personale",
  async ({ open }) => {
    const year = must(TAX_YEARS[TAX_COMMON], "ultimo anno comune");
    const italy = taxAt(TAX_IT, TAX_COMMON);
    const eu = taxAt(TAX_EU, TAX_COMMON);
    const italian = await readText((await open(PRF_PATH)).locator("#pressione-fiscale-intro-answer"));
    assert.ok(
      italian.startsWith(
        `Nel ${year} imposte e contributi sociali erano ${prfThe(italy)} del prodotto interno lordo (PIL) in Italia e ${prfThe(eu)} nell’UE-27.`
      ),
      italian
    );
    assert.match(italian, /non (?:l’aliquota pagata da una singola persona|le tasse pagate da ciascuno)/);
    const english = await readText((await open(PRF_PATH, { lang: "en" })).locator("#pressione-fiscale-intro-answer"));
    assert.ok(
      english.startsWith(
        `In ${year}, taxes and social contributions were ${prfPercent(italy, "en")} of gross domestic product (GDP) in Italy and ${prfPercent(eu, "en")} in the EU-27.`
      ),
      english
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

check(run, "PRF-11", "in ordine le cinque domande, numerate, senza scheda scura, poi «Continua» e le altre domande del gruppo", async ({ open }) => {
  const page = await open(PRF_PATH, { width: 1280, height: 800 });
  const order = ["#pressione-fiscale-intro-answer", "#livello", "#storia", "#paesi", "#governi", "#imprese", ".related-questions"];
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
    "È sempre stata sopra l’UE-27?",
    "E negli altri paesi?",
    "Come cambia nei periodi dei governi?",
    "Quanto pesano le imposte sui redditi delle società?"
  ]);
  assert.equal(await page.locator("main .analysis-card-dark").count(), 0, "nessuna scheda scura");
  assert.equal(await page.locator(".related-questions .next-chapter").count(), 1, "«Continua» in fondo, con le altre domande");
});

check(
  run,
  "PRF-12",
  "domanda 1: la cifra è la pressione fiscale italiana; Italia e UE-27 nello stesso anno su una scala che parte da zero",
  async ({ open }) => {
    const page = await open(PRF_PATH, { width: 1280, height: 800 });
    const card = page.locator("#livello");
    const italy = taxAt(TAX_IT, TAX_COMMON);
    const eu = taxAt(TAX_EU, TAX_COMMON);
    assert.equal(await readText(card.locator(".playground-answer b")), prfPercent(italy));
    assert.ok((await readText(card.locator(".playground-answer span"))).endsWith(must(TAX_YEARS[TAX_COMMON], "anno")));
    assert.match(await readText(card.locator(".playground-answer small")), /punti percentuali/);
    assert.deepEqual((await card.locator(".bar-row-name").allInnerTexts()).map(norm), ["Italia", "UE-27"]);
    assert.deepEqual((await card.locator(".bar-row-figure").allInnerTexts()).map(norm), [prfPercent(italy), prfPercent(eu)]);
    const limit = await scaleLimit(card);
    assert.ok(limit >= Math.max(italy, eu), `la scala (${String(limit)}) contiene i due valori`);
    const tracks = card.locator(".bar-row-track");
    const bars = card.locator(".bar-row-bar");
    for (const [index, value] of [italy, eu].entries()) {
      const share = await barShare(bars.nth(index), tracks.nth(index));
      assert.ok(
        Math.abs(share - value / limit) < 0.01,
        `la barra ${String(index + 1)} è lunga ${share.toFixed(3)} della riga, il valore ${(value / limit).toFixed(3)}`
      );
    }
  }
);

check(
  run,
  "PRF-13",
  "domanda 2: gli anni sotto l'UE-27 contati sui soli anni con tutti e due i dati; il grafico e la tabella hanno tutti gli anni, i buchi restano buchi",
  async ({ open }) => {
    const both = TAX_YEARS.map((_, index) => index).filter(index => TAX_IT[index] != null && TAX_EU[index] != null);
    const below = both.filter(index => taxAt(TAX_IT, index) < taxAt(TAX_EU, index)).length;
    const page = await open(PRF_PATH, { width: 1280, height: 800 });
    const card = page.locator("#storia");
    assert.equal(await readText(card.locator(".playground-answer b")), `${String(below)} su ${String(both.length)}`);
    await page.locator("#tax-history-chart svg").waitFor();
    const lines = await page.evaluate(() => {
      const library: unknown = Reflect.get(window, "echarts");
      const node = document.getElementById("tax-history-chart");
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
    assert.deepEqual(byId.get("IT"), [...TAX_IT], "la linea dell'Italia è la serie Eurostat");
    assert.deepEqual(byId.get("EU27_2020"), [...TAX_EU], "la linea dell'UE-27 ha i suoi buchi, non zeri");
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
      assert.ok((await readText(card.locator(".playground-answer small"))).includes(must(TAX_YEARS[missing], "anno")), "la nota dice quale anno manca");
    }
  }
);

check(
  run,
  "PRF-14",
  "domanda 3: otto paesi dal rapporto più alto con l'Italia in primario, la linea dell'UE-27 nello stesso anno e sulla stessa scala, i 27 nella tabella",
  async ({ open }) => {
    const page = await open(PRF_PATH, { width: 1280, height: 800 });
    const card = page.locator("#paesi");
    const italy = must(
      TAX_RANKING.find(row => row.geo === "IT"),
      "Italia"
    );
    assert.equal(await readText(card.locator(".playground-answer b")), `${String(TAX_RANKING.filter(row => row.value > italy.value).length)} su 26`);
    const top = TAX_RANKING.slice(0, 8);
    const shown = top.some(row => row.geo === "IT") ? top : [...TAX_RANKING.slice(0, 7), italy];
    assert.deepEqual(
      (await card.locator(".bar-row-figure").allInnerTexts()).map(norm),
      shown.map(row => prfPercent(row.value))
    );
    assert.match(await readText(card.locator(".chart-panel h3")), new RegExp(`^8 paesi su 27, .*${must(TAX_YEARS[TAX_ALL], "anno")}$`));
    assert.equal(await card.locator(".bar-row-bar.is-answer").count(), 1, "una barra sola in primario");
    const italyRow = card.locator(".bar-row", { has: page.locator(".bar-row-name", { hasText: /^Italia$/ }) });
    assert.match((await italyRow.locator(".bar-row-bar").getAttribute("class")) ?? "", /is-answer/);
    const limit = await scaleLimit(card);
    const eu = taxAt(TAX_EU, TAX_ALL);
    const shares = await card.locator(".bar-row-track").evaluateAll(tracks =>
      tracks.map(track => {
        const line = track.querySelector(".bar-row-reference");
        return line === null ? -1 : line.getBoundingClientRect().width / track.getBoundingClientRect().width;
      })
    );
    assert.equal(shares.length, 8);
    for (const share of shares)
      assert.ok(Math.abs(share - eu / limit) < 0.01, `la linea dell'UE-27 a ${share.toFixed(3)} della riga, attesa ${(eu / limit).toFixed(3)}`);
    assert.ok((await readText(card.locator(".bar-reference-note"))).includes(prfPercent(eu)), "la frase nomina l'UE-27 e il suo valore");
    const table = card.locator('[data-tax-table="countries"] tbody tr');
    assert.equal(await table.count(), 27, "la tabella ha sempre tutti i 27 paesi");
  }
);

check(
  run,
  "PRF-15",
  "domanda 4: una scheda per governo in ordine di tempo, durata dalle date e anni confrontati distinti, ultimo periodo parziale, stessa scala",
  async ({ open }) => {
    const page = await open(PRF_PATH, { width: 1280, height: 800 });
    const cards = (await page.locator("#governi .government-period").allInnerTexts()).map(norm);
    assert.equal(cards.length, GOVERNMENTS.length);
    TAX_PERIODS.forEach((item, index) => {
      const text = must(cards[index], `scheda ${item.government.name}`);
      assert.ok(text.startsWith(item.government.name), `in ordine di tempo: ${text.slice(0, 40)}`);
      assert.ok(text.includes(`${String(item.months)} mesi`), `${item.government.name}: ${String(item.months)} mesi in «${text}»`);
      assert.ok(
        text.includes(`Confronto fra il ${must(TAX_YEARS[item.from], "da")} e il ${must(TAX_YEARS[item.to], "a")}`),
        `${item.government.name}: gli anni confrontati`
      );
      // Nessuna annualizzazione: la variazione è la differenza fra i due anni, qualunque sia la durata.
      assert.ok(text.includes(prfPoints(item.change)), `${item.government.name}: ${prfPoints(item.change)} in «${text}»`);
      assert.equal(text.includes("in carica"), item.government.end === null, `${item.government.name}: in carica solo l'ultimo`);
      assert.equal(text.includes("periodo parziale"), item.government.end === null, `${item.government.name}: parziale solo l'ultimo`);
    });
    const current = must(TAX_PERIODS.at(-1), "governo in carica");
    assert.equal(await readText(page.locator("#governi .playground-answer b")), prfPoints(current.change));
    const ticks = await page.locator("#governi .gap-scale-ticks").allInnerTexts();
    assert.equal(new Set(ticks.map(norm)).size, 1, `le tacche: ${[...new Set(ticks)].join(" | ")}`);
    const limit = Number(norm(must(ticks[0], "tacche")).split(" ").at(-1)?.replace("+", "").replace(",", "."));
    const measured = await page.locator("#governi .gap-row").evaluateAll(rows =>
      rows.map(row => {
        const half = row.querySelector(".gap-row-half")?.getBoundingClientRect().width ?? 0;
        const bars = [...row.querySelectorAll(".gap-row-bar")].map(bar => bar.getBoundingClientRect().width);
        return { half, bar: Math.max(...bars) };
      })
    );
    measured.forEach((row, index) => {
      const value = Math.abs(must(TAX_PERIODS[index], "periodo").change);
      assert.ok(
        Math.abs(row.bar - (value / limit) * row.half) <= 1.5,
        `${String(value)}: ${String(row.bar)} px su ${String(row.half)} px, limite ${String(limit)}`
      );
    });
    const callout = page.locator("#governi .card-callout");
    assert.equal(await callout.isVisible(), true, "il limite di lettura si vede senza aprire nulla");
    assert.match(await readText(callout), /non (?:l’effetto di un governo|quanto dipenda dal governo)/);
    const table = page.locator('#governi [data-tax-table="governments"] tbody tr');
    assert.equal(await table.count(), GOVERNMENTS.length);
  }
);

check(run, "PRF-06", "le variazioni della pressione fiscale sono in punti, non in percentuale", async ({ open }) => {
  const page = await open(PRF_PATH);
  const figures = (await page.locator("#governi .gap-row-figure").allInnerTexts()).map(norm);
  assert.equal(figures.length, GOVERNMENTS.length);
  for (const figure of [...figures, await readText(page.locator("#governi .playground-answer b"))])
    assert.match(figure, /^([+−±][0-9]+,[0-9] punti|invariata)$/, `variazione «${figure}»`);
  // «punti percentuali» per esteso dove la differenza compare la prima volta, nella domanda 1.
  assert.match(await readText(page.locator("#livello .playground-answer small")), /punti percentuali/);
});

check(
  run,
  "PRF-16",
  "domanda 5: cinque paesi nello stesso anno, valori puliti nel grafico, provvisorietà spiegata e flag conservati nei dettagli",
  async ({ open }) => {
    const block = comeVa.corporateTaxes;
    const geos = ["IT", "DE", "FR", "ES", "EU27_2020"] as const;
    let index = block.years.length - 1;
    while (index >= 0 && geos.some(geo => block.series[geo][index] == null)) index -= 1;
    const year = must(block.years[index], "anno comune delle imposte societarie");
    const page = await open(PRF_PATH, { width: 1280, height: 800 });
    const card = page.locator("#imprese");
    const italy = must(block.series.IT[index], "Italia");
    assert.equal(await readText(card.locator(".playground-answer b")), `${prfPercent(italy)} del PIL`);
    assert.ok((await readText(card.locator(".playground-answer span"))).endsWith(year));
    const expected = geos.map(geo => FORMATS.it.one.format(must(block.series[geo][index], geo))).sort();
    assert.deepEqual((await card.locator(".bar-row-figure").allInnerTexts()).map(norm).sort(), expected, "i cinque valori ufficiali senza flag nel grafico");
    const expectedDetailValues = geos
      .map(geo => {
        const value = must(block.series[geo][index], geo);
        const flag = block.flags[geo][year] ?? "";
        const figure = FORMATS.it.one.format(value);
        return flag ? `${figure} (${flag})` : figure;
      })
      .sort();
    assert.equal(await card.locator(".bar-row-bar.is-answer").count(), 1, "una barra sola in primario");
    const provisional = geos.filter(geo => (block.flags[geo][year] ?? "").includes("p"));
    const caption = await readText(card.locator(".card-caption"));
    assert.ok(provisional.length ? caption.startsWith("Dato provvisorio secondo Eurostat:") : caption.startsWith("Nessuno dei"), caption);
    const countryNames = { IT: "Italia", DE: "Germania", FR: "Francia", ES: "Spagna", EU27_2020: "UE-27" };
    for (const geo of provisional) assert.ok(caption.includes(countryNames[geo]), `la nota nomina ${countryNames[geo]}`);
    assert.doesNotMatch(caption, /\([pde]\)/, "la qualità è spiegata senza flag tecnici");
    const callout = card.locator(".card-callout");
    assert.equal(await callout.isVisible(), true, "il limite di lettura si vede senza aprire nulla");
    assert.doesNotMatch(await readText(callout), /D51B_C2/, "il codice della fonte resta nei dettagli");
    assert.match(await readText(callout), /plusvalenze comprese/, "resta il perimetro delle imposte confrontate");
    assert.match(await readText(callout), /non è l’aliquota/);
    const table = card.locator('[data-tax-table="corporate"]');
    assert.equal(await table.locator("tbody tr").count(), 5);
    await card.locator("details > summary").click();
    assert.deepEqual(
      (await table.locator("tbody tr td:last-child").allInnerTexts()).map(norm).sort(),
      expectedDetailValues,
      "la tabella conserva valori e flag ufficiali"
    );
    assert.match(await readText(table), /D51B_C2/, "il codice della fonte è consultabile nei dettagli");
  }
);

// D38 ha fissato la regola: Italia e UE-27 si confrontano sullo stesso anno; l'anno con il solo dato
// italiano non entra nel confronto e la pagina lo dice.
check(run, "PRF-07", "Italia e UE-27 sullo stesso anno: l'anno con il solo dato italiano non entra nel confronto della domanda 1", async ({ open }) => {
  const page = await open(PRF_PATH);
  const lastItaly = lastUntil(TAX_IT, TAX_IT.length - 1);
  const label = await readText(page.locator("#livello .playground-answer span"));
  assert.ok(label.endsWith(must(TAX_YEARS[TAX_COMMON], "ultimo anno comune")), label);
  if (lastItaly > TAX_COMMON) assert.ok(!label.endsWith(must(TAX_YEARS[lastItaly], "ultimo anno italiano")), "la domanda 1 non va oltre l'ultimo anno comune");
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
