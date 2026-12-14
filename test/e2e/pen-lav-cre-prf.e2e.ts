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
import {
  LANGS,
  THEMES,
  assertPairBars,
  assertRankColumns,
  check,
  firstScreen,
  horizontalOverflow,
  openAllDetails,
  rankColumnsShape,
  scaleBarRows,
  settle,
  signedColumnsShape,
  startE2E
} from "./harness.ts";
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
  "/pensioni: domanda 1, Italia e UE-27 come due barre sulla stessa scala da zero, la distanza come tratto della barra italiana, il limite visibile senza aprire nulla",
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
    assert.equal(await card.locator(".scale-bars").getAttribute("class"), italy < eu ? "scale-bars is-pair is-below" : "scale-bars is-pair");
    const rows = await scaleBarRows(card);
    assert.deepEqual(
      rows.map(row => norm(row.name)),
      ["Italia", "UE"]
    );
    assert.deepEqual(
      rows.map(row => norm(row.value)),
      [`${FORMATS.it.two.format(italy)} €`, `${FORMATS.it.two.format(eu)} €`]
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
    assert.equal(norm(await card.locator(".playground-answer small").innerText()), "Numero calcolato da questo sito. Non dice chi paga le pensioni.");
    await card.locator("article > details.card-details > summary").click();
    const details = norm(await card.locator("article > details.card-details .card-details-body").innerText());
    assert.match(details, /^Note di Eurostat per il \d{4}/, "le note di Eurostat dell'anno aprono i dettagli, per esteso");
    assert.match(details, /«pensionati» sono i beneficiari di almeno una pensione e «persone che lavorano» gli occupati da 15 a 64 anni/);
    for (const rule of [/31 dicembre/, /all’estero/, /media dei quattro trimestri/, /Il totale UE non è usato come riferimento/, /dal rapporto più alto/])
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
  assert.deepEqual(
    await states(),
    ["", "pending", "pending", "pending"],
    "le prime barre sono in vista; linea, tasselli e barre dei paesi aspettano fuori dallo schermo"
  );
  assert.equal(await page.locator("#peso .scale-bars").isVisible(), true, "il primo disegno, in vista, non aspetta");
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
  await page.locator("#persone .scale-bars").scrollIntoViewIfNeeded();
  await page.locator('#persone .scale-bars[data-reveal="in"]').waitFor();
  const calm = await open(PEN_PATH, { width: 390, height: 844, reducedMotion: "reduce" });
  assert.deepEqual(
    await calm.locator("main [data-reveal]").evaluateAll(nodes => nodes.map(node => node.getAttribute("data-reveal"))),
    ["", "", "", ""],
    "con «riduci movimento» nessun disegno aspetta"
  );
  assert.equal(await calm.locator(".treemap-tile.is-answer").evaluate(node => getComputedStyle(node).clipPath), "none");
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
    "E fra donne e uomini?",
    "E chi non lavora?"
  ]);
  assert.equal(await page.locator("main .analysis-card-dark").count(), 0, "nessuna scheda scura");
  // Una forma per domanda: quadrati, una linea, punti su due strisce, tasselli. Nessuna riga a barre,
  // nessun callout e nessuna didascalia sotto un disegno.
  assert.equal(await page.locator("main .bar-row").count(), 0, "nessuna barra");
  assert.equal(await page.locator("main .card-callout, main .analysis-card > .card-caption, main .step-visual .card-caption").count(), 0);
  assert.equal(await page.locator("main .stage-echart").count(), 1, "un solo grafico a linee");
  assert.equal(await page.locator(".related-questions .next-chapter").count(), 1, "«Continua» in fondo, con le altre domande");
});

check(
  run,
  "LAV-18",
  "domanda 1: la cifra è il tasso italiano; Italia e UE come due barre su una scala da 0 a 100, la distanza come tratto della barra italiana",
  async ({ open }) => {
    const page = await open(LAV_PATH, { width: 1280, height: 800 });
    const card = page.locator("#tasso-occupazione");
    const italy = lavAt("employment", "IT", "T");
    const eu = lavAt("employment", "EU27_2020", "T");
    assert.equal(await readText(card.locator(".playground-answer b")), lavPercent(italy));
    assert.equal(await readText(card.locator(".playground-answer span")), `Italia, ${lavMonths(LAV_QUARTER)}: persone fra 15 e 64 anni che lavorano`);
    assert.equal(await card.locator(".scale-bars").getAttribute("class"), italy < eu ? "scale-bars is-share is-pair is-below" : "scale-bars is-share is-pair");
    const rows = await scaleBarRows(card);
    assert.deepEqual(
      rows.map(row => norm(row.name)),
      ["Italia", "UE"]
    );
    assert.deepEqual(
      rows.map(row => norm(row.value)),
      [lavPercent(italy), lavPercent(eu)]
    );
    // La distanza a parole sotto il suo tratto: «su 100», non «punti».
    const gap = Math.round(Math.abs(italy - eu) * 10) / 10;
    assert.equal(norm(must(rows[0], "Italia").note), `${FORMATS.it.one.format(gap)} su 100 in ${italy < eu ? "meno" : "più"} dell’UE`);
    assert.deepEqual((await card.locator(".dot-strip-scale .bar-scale > span").allInnerTexts()).map(norm), ["0", "50", "100"], "la scala è 0-100");
    assertPairBars(rows, italy, eu, 100, "/lavoro, domanda 1");
    assert.equal(await card.locator(".unit-block, .dot-strip").count(), 0, "due barre da zero, non quadratini");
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
    assert.equal((await readText(card.locator(".playground-answer small"))) === "L’UE è sopra l’Italia in ogni trimestre.", always);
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
  "domanda 3: donne e uomini, ognuno con il proprio dato UE nello stesso trimestre, come due punti su una scala da 0 a 100; la distanza a parole",
  async ({ open }) => {
    const page = await open(LAV_PATH, { width: 390, height: 844 });
    const card = page.locator("#donne-uomini");
    const groups = [
      { name: "Donne", italy: lavAt("employment", "IT", "F"), eu: lavAt("employment", "EU27_2020", "F") },
      { name: "Uomini", italy: lavAt("employment", "IT", "M"), eu: lavAt("employment", "EU27_2020", "M") }
    ];
    const [women, men] = groups;
    assert.equal(await readText(card.locator(".playground-answer b")), lavPercent(must(women, "donne").italy));
    assert.equal(await readText(card.locator(".playground-answer span")), `Italia, ${lavMonths(LAV_QUARTER)}: donne fra 15 e 64 anni che lavorano`);
    assert.equal(await readText(card.locator(".playground-answer small")), `Uomini: ${lavPercent(must(men, "uomini").italy)}.`);
    assert.deepEqual((await card.locator(".dot-strip-title").allInnerTexts()).map(norm), ["Donne", "Uomini"]);
    const strips = card.locator(".dot-strip");
    assert.equal(await strips.count(), 2);
    for (const [index, group] of groups.entries()) {
      const strip = strips.nth(index);
      const gap = round1(group.italy - group.eu);
      assert.deepEqual((await strip.locator(".dot-strip-label").allInnerTexts()).map(norm), [
        `Italia ${lavPercent(group.italy)}`,
        `UE ${lavPercent(group.eu)}`
      ]);
      assert.equal(
        norm(await strip.locator(".dot-strip-gap-label").innerText()),
        gap === 0 ? "" : `${FORMATS.it.one.format(Math.abs(gap))} su 100 in ${gap < 0 ? "meno" : "più"} dell’UE`,
        `${group.name}: la distanza a parole, senza segno e senza «punti»`
      );
      // I due punti stanno dove dicono i tassi, sulla riga da 0 a 100, e il tratto li unisce.
      const shape = await strip.evaluate(node => {
        const box = node.getBoundingClientRect();
        const at = (selector: string): number => ((node.querySelector(selector)?.getBoundingClientRect().right ?? NaN) - box.left) / box.width;
        const bar = node.querySelector(".dot-strip-gap-bar")?.getBoundingClientRect();
        const labels = [...node.querySelectorAll(".dot-strip-label, .dot-strip-gap-label > b")].map(label => label.getBoundingClientRect());
        return {
          italy: at(".dot-strip-mark.is-answer") * 100,
          eu: at(".dot-strip-mark.is-aggregate") * 100,
          barLeft: bar ? ((bar.left - box.left) / box.width) * 100 : NaN,
          barRight: bar ? ((bar.right - box.left) / box.width) * 100 : NaN,
          inside: labels.every(label => label.left >= box.left - 1 && label.right <= box.right + 1),
          apart: labels.every((label, a) =>
            labels.every(
              (other, b) => a >= b || label.right <= other.left || other.right <= label.left || label.bottom <= other.top || other.bottom <= label.top
            )
          )
        };
      });
      assert.ok(Math.abs(shape.italy - group.italy) < 0.5 && Math.abs(shape.eu - group.eu) < 0.5, `${group.name}: i punti sulla riga da 0 a 100`);
      assert.ok(
        Math.abs(shape.barLeft - Math.min(group.italy, group.eu)) < 0.5 && Math.abs(shape.barRight - Math.max(group.italy, group.eu)) < 0.5,
        `${group.name}: il tratto va da un punto all'altro`
      );
      assert.ok(shape.inside, `${group.name}: a 390 px le scritte stanno dentro la striscia`);
      assert.ok(shape.apart, `${group.name}: a 390 px le scritte non si toccano`);
    }
    assert.equal(await card.locator(".bar-row").count(), 0, "nessuna barra: punti");
    assert.equal(await card.locator('[data-labour-table="sex"] tbody tr').count(), LABOUR.quarters.length, "la tabella ha tutti i trimestri");
  }
);

check(
  run,
  "LAV-21",
  "domanda 4: chi lavora, inattive e disoccupate come tasselli alti quanto la loro quota su 100; la cifra è la somma di chi non lavora, detta; il limite sul tasso di disoccupazione nei dettagli",
  async ({ open }) => {
    const page = await open(LAV_PATH, { width: 390, height: 844 });
    const card = page.locator("#chi-non-lavora");
    const employed = lavAt("employment", "IT", "T");
    const active = lavAt("activity", "IT", "T");
    const looking = round1(active - employed);
    const inactive = round1(100 - active);
    const one = (value: number): string => FORMATS.it.one.format(value);
    assert.ok(Math.abs(employed + looking + inactive - 100) < 0.05 + 1e-9, "le tre quote fanno 100");
    assert.equal(await readText(card.locator(".playground-answer b")), one(round1(looking + inactive)));
    assert.equal(await readText(card.locator(".playground-answer small")), `Sono ${one(inactive)} inattive più ${one(looking)} disoccupate.`);
    const tiles = card.locator(".treemap-tile");
    assert.deepEqual(
      (await tiles.locator(".treemap-name").allTextContents()).map(norm),
      ["Lavorano", "Inattive (non cercano lavoro o non possono iniziare subito)", "Disoccupate (cercano lavoro)"],
      "dall'alto: chi lavora, poi chi non lavora"
    );
    assert.deepEqual((await tiles.locator(".treemap-figure").allTextContents()).map(norm), [employed, inactive, looking].map(one));
    // Ogni tassello è alto quanto la sua quota del riquadro; chi non lavora ha il colore della risposta.
    const shape = await card.locator(".treemap").evaluate(node => {
      const box = node.getBoundingClientRect();
      return [...node.querySelectorAll(".treemap-tile")].map(tile => ({
        share: (tile.getBoundingClientRect().height / box.height) * 100,
        answer: tile.classList.contains("is-answer")
      }));
    });
    [employed, inactive, looking].forEach((value, index) => {
      assert.ok(Math.abs((shape[index]?.share ?? 0) - value) < 1.5, `tassello ${String(index + 1)} alto ${String(value)}% del riquadro`);
    });
    assert.deepEqual(
      shape.map(tile => tile.answer),
      [false, true, true]
    );
    // Il tassello troppo basso per il suo nome lo ha scritto sotto la colonna, con la sua cifra.
    if (looking < 10) assert.equal(norm(await card.locator(".treemap-key").innerText()), `In fondo: Disoccupate (cercano lavoro) ${one(looking)}`);
    assert.equal(await card.locator(".card-callout").count(), 0, "nessuna avvertenza sotto il disegno");
    const details = norm((await card.locator(".card-details-body").textContent()) ?? "");
    assert.match(details, /su tutte le persone fra 15 e 64 anni/);
    assert.match(details, /tasso di disoccupazione usa invece le sole forze di lavoro, occupate più disoccupate/);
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
// /crescita sul modello A2 (29 ottobre 2026, consegna in docs/design/developer-handoff, «Crescita»); dal
// 13 dicembre 2026 su «Il dato parla da sé»: l'apertura con la risposta, poi quattro domande, ognuna con
// la sua forma (quadratini, due strisce nel tempo, due file di quadratini). Le cifre attese si rifanno
// qui a mano da come-va.json, senza src/site/growth-model.ts, così un errore del modello non si copia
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
  const years = [from, to].map(index => String(quarterPeriod(must(GDP_QUARTERS[index], "trimestre")).year));
  return {
    government,
    years: years[0] === years[1] ? must(years[0], "anno") : years.join("-"),
    italy: growthBetween(GDP_IT, from, to),
    eu: growthBetween(GDP_EU, from, to)
  };
});

// Anni e mesi fra due trimestri, come li scrive la pagina: «14 anni e 3 mesi».
function quartersSpan(quarters: number): string {
  const years = Math.floor(quarters / 4);
  const months = (quarters % 4) * 3;
  const yearWords = years === 1 ? "1 anno" : `${String(years)} anni`;
  if (years === 0) return `${String(months)} mesi`;
  return months === 0 ? yearWords : `${yearWords} e ${String(months)} mesi`;
}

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
  "in ordine le quattro domande, numerate, un disegno per domanda, senza scheda scura, poi «Continua» e le altre domande del gruppo",
  async ({ open }) => {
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
      "Quando siamo tornati a produrre quanto nel 2008?",
      "E gli altri paesi?",
      "E nei periodi dei governi?"
    ]);
    assert.equal(await page.locator("main .analysis-card-dark").count(), 0, "nessuna scheda scura");
    // «Il dato parla da sé»: un disegno per domanda, nessun grafico ECharts, nessuna riga a barre e nessun
    // riquadro o didascalia sotto un disegno.
    assert.equal(await page.locator("main [data-reveal]").count(), 4, "un disegno per domanda");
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
    assert.equal(await readText(card.locator(".playground-answer b")), signedPercent(must(values[0], "Italia")));
    assert.equal(await readText(card.locator(".playground-answer span")), `Italia, dal ${first} al ${last}`);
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
  "domanda 2: il trimestre del ritorno viene dai punti veri; due strisce piene fino al ritorno, con la durata, la data e una scala di anni",
  async ({ open }) => {
    const base = GDP_QUARTERS.indexOf("2008-Q1");
    const total = GDP_QUARTERS.length - base;
    const back = [backAbove(GDP_IT, base), backAbove(GDP_EU, base)];
    assert.ok(
      back.every(index => index > base),
      "con lo snapshot di oggi Italia e UE sono tornate sopra il livello del T1 2008"
    );
    for (const width of [390, 1280]) {
      const page = await open(CRE_PATH, { width, height: 844 });
      const card = page.locator("#recupero-2008");
      await card.scrollIntoViewIfNeeded();
      const answer = lavMonths(must(GDP_QUARTERS[must(back[0], "Italia")], "trimestre del ritorno"));
      assert.equal(await readText(card.locator(".playground-answer b")), answer.charAt(0).toUpperCase() + answer.slice(1));
      assert.equal(await readText(card.locator(".playground-answer span")), `Italia: quando è tornata a produrre più che a ${lavMonths("2008-Q1")}`);
      assert.equal(norm(await card.locator(".unit-key").innerText()), "Il tempo che ci è voluto per tornare.");
      const strips = card.locator(".time-strip");
      assert.equal(await strips.count(), 2);
      assert.deepEqual(
        (await strips.locator(".time-strip-head").allInnerTexts()).map(norm),
        back.map((index, at) => `${at === 0 ? "Italia" : "UE"} ${quartersSpan(index - base)}`)
      );
      assert.deepEqual(
        (await strips.locator(".time-strip-label").allInnerTexts()).map(norm),
        back.map(index => lavMonths(must(GDP_QUARTERS[index], "ritorno")))
      );
      assert.equal(await card.locator(".time-strip.is-answer").count(), 1, "solo l'Italia in primario");
      // Il tratto pieno arriva al trimestre del ritorno, sulla stessa scala di tempo per le due strisce,
      // e la data sta dove finisce il tratto pieno senza uscire dalla striscia.
      const shapes = await strips.evaluateAll(nodes =>
        nodes.map(node => {
          const track = node.querySelector(".time-strip-track")?.getBoundingClientRect();
          const fill = node.querySelector(".time-fill")?.getBoundingClientRect();
          const mark = node.querySelector(".time-strip-mark");
          const label = node.querySelector(".time-strip-label")?.getBoundingClientRect();
          if (!track || !fill || !mark || !label) return null;
          const end = mark.classList.contains("is-end");
          return {
            left: track.left,
            width: track.width,
            share: fill.width / track.width,
            offset: (end ? label.right : label.left) - fill.right,
            inside: label.left >= track.left - 1 && label.right <= track.right + 1
          };
        })
      );
      shapes.forEach((shape, at) => {
        const found = must(shape, "striscia");
        const expected = (must(back[at], "ritorno") - base) / total;
        assert.ok(Math.abs(found.share - expected) * found.width <= 1, `a ${String(width)} px il tratto pieno è ${String(found.share)} della striscia`);
        assert.ok(Math.abs(found.offset) <= 2, `a ${String(width)} px la data sta dove finisce il tratto pieno (${String(found.offset)} px)`);
        assert.ok(found.inside, "la data resta dentro la striscia");
      });
      // La scala: tre anni dove comincia il loro primo trimestre, a passo uguale, e l'anno dell'ultimo trimestre.
      const years = GDP_QUARTERS.slice(base).flatMap((key, at) => (key.endsWith("-Q1") ? [{ year: key.slice(0, 4), at }] : []));
      const step = Math.max(1, Math.round((years.length - 1) / 3));
      const ticks = years.filter((_, index) => index % step === 0).slice(0, 3);
      const ends = must(GDP_QUARTERS.at(-1), "ultimo trimestre").slice(0, 4);
      assert.deepEqual((await card.locator(".time-tick").allInnerTexts()).map(norm), [
        ...ticks.slice(0, 2).map(tick => tick.year),
        `${must(ticks[2], "terzo anno").year} ${ends}`
      ]);
      const lefts = await card.locator(".time-tick").evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().left));
      const track = must(shapes[0], "striscia");
      ticks.forEach((tick, at) => {
        assert.ok(Math.abs(must(lefts[at], "segno") - (track.left + (tick.at / total) * track.width)) <= 1.5, `${tick.year} sta dove comincia`);
      });
      assert.equal(await card.locator("#growth-recovery-chart").count(), 0, "nessun grafico a linee");
      const rows = card.locator('[data-growth-table="recovery"] tbody tr');
      assert.equal(await rows.count(), total, "un trimestre per riga, dal T1 2008");
      const level = must(GDP_IT[base], "livello");
      const row = await rows.filter({ hasText: answer }).first().locator("th, td").allTextContents();
      assert.equal(norm(must(row[1], "Italia")), signedPercent((must(GDP_IT[must(back[0], "Italia")], "ritorno") / level - 1) * 100));
      const details = norm((await card.locator(".card-details-body").last().textContent()) ?? "");
      assert.match(details, /calcolo del portale/, "anni e mesi sono un calcolo del portale");
    }
  }
);

check(
  run,
  "CRE-21",
  "domanda 3: il posto dell'Italia fra i 27; una colonna per paese in ordine, alta quanto la sua crescita, quella dell'Italia in primario con il nome sotto, la linea dell'UE, gli estremi scritti sopra",
  async ({ open }) => {
    const name = (geo: string): string => new Intl.DisplayNames(["it-IT"], { type: "region" }).of(geo === "EL" ? "GR" : geo) ?? geo;
    const place = RANKING.findIndex(row => row.geo === "IT");
    const italy = must(RANKING[place], "Italia");
    const top = must(RANKING[0], "primo");
    const bottom = must(RANKING.at(-1), "ultimo");
    assert.equal(RANKING.length, 27);
    for (const width of [390, 1280]) {
      const page = await open(CRE_PATH, { width, height: 844 });
      const card = page.locator("#paesi");
      await card.scrollIntoViewIfNeeded();
      assert.equal(await readText(card.locator(".playground-answer b")), `${String(place + 1)}º su 27`);
      assert.match(await readText(card.locator(".playground-answer span")), /^Posto dell’Italia per crescita fra i 27 paesi dell’UE, dal \d{4} al \d{4}$/);
      assert.match(await readText(card.locator(".unit-key")), /^27 colonne, una per paese: più alta dove la produzione è cresciuta di più/);
      assert.equal(await card.locator(".rank-strip").getAttribute("class"), "rank-strip is-columns");
      assert.equal(await card.locator(".rank-cell").count(), 27, "una colonna per paese; l'UE non è una colonna");
      assert.equal(await card.locator(".rank-cell.is-answer").count(), 1, "solo la colonna dell'Italia è in primario");
      // Ogni colonna è alta quanto la sua crescita, tutte da zero sulla stessa scala; la linea tratteggiata è l'UE.
      assertRankColumns(
        await rankColumnsShape(card.locator(".rank-strip")),
        RANKING.map(row => row.value),
        RANKING_EU,
        place,
        `/crescita a ${String(width)} px`
      );
      assert.equal(norm(await card.locator(".rank-reference > span").innerText()), `UE ${signedPercent(RANKING_EU)}`);
      assert.deepEqual((await card.locator(".rank-strip-ends > span").allInnerTexts()).map(norm), [
        `${name(top.geo)} ${signedPercent(top.value)}`,
        `${name(bottom.geo)} ${signedPercent(bottom.value)}`
      ]);
      // L'Italia a un estremo ha già nome e cifra sopra la fila: sotto la sua colonna non si ripetono.
      const atEnd: boolean = place === 0 || place === RANKING.length - 1;
      assert.equal(norm(await card.locator(".rank-pick-label").innerText()), atEnd ? "" : `Italia ${signedPercent(italy.value)}`);
      const shape = await card.locator(".rank-strip").evaluate(node => {
        const box = node.getBoundingClientRect();
        const boxes = [...node.querySelectorAll(".rank-cell")].map(cell => cell.getBoundingClientRect());
        const answer = node.querySelector(".rank-cell.is-answer")?.getBoundingClientRect();
        const label = node.querySelector(".rank-pick-label")?.getBoundingClientRect();
        const end = node.querySelector(".rank-strip-pick")?.classList.contains("is-end") ?? false;
        return {
          widths: boxes.map(cell => Math.round(cell.width * 10) / 10),
          offset: answer && label ? (end ? label.right - answer.right : label.left - answer.left) : NaN,
          inside: label ? label.left >= box.left - 1 && label.right <= box.right + 1 : false
        };
      });
      assert.ok(Math.max(...shape.widths) - Math.min(...shape.widths) <= 0.5, "colonne tutte larghe uguali: il valore è l'altezza");
      if (!atEnd) {
        assert.ok(Math.abs(shape.offset) <= 2, `a ${String(width)} px il nome dell'Italia sta sotto la sua colonna (${String(shape.offset)} px)`);
        assert.ok(shape.inside, "il nome resta dentro la fila");
      }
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
  "domanda 4: un quadratino per periodo di governo in ordine di tempo, in primario dove l'Italia è cresciuta meno dell'UE; le cifre di ogni periodo nei dettagli",
  async ({ open }) => {
    const lower = GOVERNMENT_GROWTH.map(row => row.italy < row.eu);
    const others = lower.flatMap((less, index) => (less ? [] : [index]));
    const first = must(GOVERNMENT_GROWTH[0], "primo governo");
    const last = must(GOVERNMENT_GROWTH.at(-1), "ultimo governo");
    assert.equal(others.length, 1, "con lo snapshot di oggi l'eccezione è una sola");
    const pick = must(GOVERNMENT_GROWTH[must(others[0], "eccezione")], "eccezione");
    for (const width of [390, 1280]) {
      const page = await open(CRE_PATH, { width, height: 844 });
      const card = page.locator("#governi");
      await card.scrollIntoViewIfNeeded();
      assert.equal(await readText(card.locator(".playground-answer b")), `${String(lower.filter(Boolean).length)} su ${String(GOVERNMENTS.length)}`);
      assert.equal(await readText(card.locator(".playground-answer span")), "Periodi di governo in cui l’Italia è cresciuta meno dell’UE");
      assert.equal(await readText(card.locator(".playground-answer small")), `L’eccezione è il periodo del governo ${pick.government.name}.`);
      assert.equal(
        norm(await card.locator(".unit-key").innerText()),
        `${String(GOVERNMENTS.length)} quadratini, uno per periodo di governo, dal più lontano al più recente. L’Italia è cresciuta meno dell’UE. Più dell’UE.`
      );
      // Il numero grande conta i quadratini in primario: quelli dei periodi in cui l'Italia è cresciuta meno.
      const cells = card.locator(".rank-cell");
      assert.equal(await cells.count(), GOVERNMENTS.length, "un quadratino per governo della cronologia");
      assert.deepEqual(await cells.evaluateAll(nodes => nodes.map(node => node.classList.contains("is-answer"))), lower);
      assert.deepEqual(await card.locator(".unit-key .rank-swatch").evaluateAll(nodes => nodes.map(node => node.classList.contains("is-answer"))), [
        true,
        false
      ]);
      assert.deepEqual((await card.locator(".rank-strip-ends > span").allInnerTexts()).map(norm), [
        `${first.government.name} ${first.years}`,
        `${last.government.name} ${last.years}, governo attuale`
      ]);
      assert.equal(norm(await card.locator(".rank-pick-label").innerText()), `${pick.government.name} ${pick.years}`);
      const shape = await card.locator(".rank-strip").evaluate(node => {
        const box = node.getBoundingClientRect();
        const boxes = [...node.querySelectorAll(".rank-cell")].map(cell => cell.getBoundingClientRect());
        const odd = node.querySelector(".rank-cell:not(.is-answer)")?.getBoundingClientRect();
        const label = node.querySelector(".rank-pick-label")?.getBoundingClientRect();
        const end = node.querySelector(".rank-strip-pick")?.classList.contains("is-end") ?? false;
        return {
          widths: boxes.map(cell => Math.round(cell.width * 10) / 10),
          offset: odd && label ? (end ? label.right - odd.right : label.left - odd.left) : NaN,
          inside: label ? label.left >= box.left - 1 && label.right <= box.right + 1 : false
        };
      });
      assert.ok(Math.max(...shape.widths) - Math.min(...shape.widths) <= 0.5, "quadratini tutti uguali: nessuna lunghezza dice un valore");
      assert.ok(Math.abs(shape.offset) <= 2, `a ${String(width)} px il nome dell'eccezione sta sotto il suo quadratino (${String(shape.offset)} px)`);
      assert.ok(shape.inside, "il nome resta dentro la fila");
      assert.equal(await card.locator(".card-callout:visible").count(), 0, "nessun riquadro sotto il disegno");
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
    assert.match(await readText(page.locator("main .home-source")), /Non è quanto paga ciascuno\.$/);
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
    "È sempre stata sopra l’UE?",
    "E negli altri paesi?",
    "Come cambia nei periodi dei governi?",
    "Quanto pesano le tasse sugli utili delle società?"
  ]);
  assert.equal(await page.locator("main .analysis-card-dark").count(), 0, "nessuna scheda scura");
  // Una forma per domanda: nessuna riga di barre, nessun riquadro e nessuna didascalia sotto un disegno.
  assert.equal(await page.locator("main :is(.bar-rows, .card-callout, .card-caption, .government-period)").count(), 0);
  assert.equal(await page.locator(".related-questions .next-chapter").count(), 1, "«Continua» in fondo, con le altre domande");
});

check(
  run,
  "PRF-12",
  "domanda 1: la cifra è la pressione fiscale italiana in euro ogni 100 prodotti; Italia e UE nello stesso anno come due barre su una scala da zero, la distanza come tratto",
  async ({ open }) => {
    for (const width of [390, 1280]) {
      const page = await open(PRF_PATH, { width, height: 844 });
      const card = page.locator("#livello");
      const italy = taxAt(TAX_IT, TAX_COMMON);
      const eu = taxAt(TAX_EU, TAX_COMMON);
      assert.equal(await readText(card.locator(".playground-answer b")), prfEuro(italy));
      assert.equal(
        await readText(card.locator(".playground-answer span")),
        `Italia, ${must(TAX_YEARS[TAX_COMMON], "anno")}: tasse e contributi ogni 100 euro prodotti`
      );
      await checkTaxBars(card, italy, eu, `/pressione-fiscale, domanda 1 a ${String(width)} px`);
    }
  }
);

check(
  run,
  "PRF-13",
  "domanda 2: da quando l'Italia è sopra l'UE e prima in quanti anni era sotto, contati sui soli anni con tutti e due i dati; una colonna per anno attorno allo zero, la distanza dall'UE, i buchi restano buchi",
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
    if (since === -1) {
      assert.equal(answer, `${String(below)} su ${String(both.length)}`);
      assert.equal(note, "");
    } else if (since === first) {
      assert.equal(answer, "Sempre sopra l’UE");
      assert.equal(note, "");
    } else {
      const before = both.filter(index => index < since);
      assert.equal(answer, `Sopra l’UE dal ${year(since)}`);
      const count = below === 1 ? "1 anno" : `${String(below)} anni`;
      assert.equal(
        note,
        below === 0 ? "" : `Dal ${year(first)} al ${year(must(before.at(-1), "anno prima"))} era sotto in ${count} su ${String(before.length)}.`
      );
    }
    // Una colonna per anno, dal primo all'ultimo anno che hanno tutti e due: sopra la riga dello zero di
    // quanto l'Italia supera l'UE, sotto di quanto è sotto; l'anno senza uno dei due dati resta vuoto.
    const strip = card.locator(".rank-strip");
    assert.equal(await strip.getAttribute("class"), "rank-strip is-columns is-signed");
    await strip.locator(".rank-strip-cells.is-years").waitFor({ state: "attached" });
    const lastBoth = must(both.at(-1), "ultimo anno comune");
    const span = TAX_YEARS.map((_, index) => index).filter(index => index >= first && index <= lastBoth);
    const gaps = span.map(index => (TAX_IT[index] != null && TAX_EU[index] != null ? tenth(taxAt(TAX_IT, index) - taxAt(TAX_EU, index)) : null));
    const top = Math.max(0, ...gaps.map(gap => gap ?? 0));
    const bottom = Math.max(0, ...gaps.map(gap => -(gap ?? 0)));
    const shape = await signedColumnsShape(strip);
    assert.equal(shape.rises.length, span.length, "una colonna per anno sopra lo zero");
    assert.equal(shape.falls.length, span.length, "e una sotto");
    const close = (drawn: number | undefined, expected: number, what: string): void => {
      assert.ok(drawn !== undefined && Math.abs(drawn - expected) <= 1.5, `${what}: ${String(drawn)}%, atteso ${expected.toFixed(1)}%`);
    };
    close(shape.up, (top / (top + bottom)) * 100, "la parte del riquadro sopra lo zero");
    gaps.forEach((gap, at) => {
      const label = year(must(span[at], "anno"));
      close(shape.rises[at], top > 0 ? (Math.max(0, gap ?? 0) / top) * 100 : 0, `${label}, sopra lo zero`);
      close(shape.falls[at], bottom > 0 ? (Math.max(0, -(gap ?? 0)) / bottom) * 100 : 0, `${label}, sotto lo zero`);
    });
    // Sotto le colonne gli anni: il primo, l'ultimo e i decenni tondi; mai un anno che non è quello della colonna.
    assert.equal(shape.years.length, span.length);
    assert.equal(shape.years[0], year(first));
    assert.equal(shape.years.at(-1), year(lastBoth));
    shape.years.forEach((text, at) => {
      if (text !== "") assert.equal(text, year(must(span[at], "anno")), "l'anno scritto è quello della sua colonna");
    });
    const words = (gap: number | null | undefined): string =>
      gap == null ? "" : gap === 0 ? "come l’UE" : `${prfEuro(Math.abs(gap))} in ${gap < 0 ? "meno" : "più"} dell’UE`;
    assert.deepEqual((await strip.locator(".rank-strip-ends > span").allInnerTexts()).map(norm), [words(gaps[0]), words(gaps.at(-1))]);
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
  "domanda 3: il posto dell'Italia fra i 27 paesi; una colonna per paese in ordine, alta quanto il suo valore, quella dell'Italia in primario con il nome sotto, la linea dell'UE, gli estremi scritti sopra, i 27 nella tabella",
  async ({ open }) => {
    const name = (geo: string): string => new Intl.DisplayNames(["it-IT"], { type: "region" }).of(geo === "EL" ? "GR" : geo) ?? geo;
    const place = TAX_RANKING.findIndex(row => row.geo === "IT");
    const italy = must(TAX_RANKING[place], "Italia");
    const top = must(TAX_RANKING[0], "primo");
    const bottom = must(TAX_RANKING.at(-1), "ultimo");
    for (const width of [390, 1280]) {
      const page = await open(PRF_PATH, { width, height: 844 });
      const card = page.locator("#paesi");
      await card.scrollIntoViewIfNeeded();
      assert.equal(
        await readText(card.locator(".playground-answer b")),
        `${String(TAX_RANKING.filter(row => row.value > italy.value).length + 1)}º su ${String(TAX_RANKING.length)}`
      );
      assert.equal(await readText(card.locator(".playground-answer span")), `Posto dell’Italia fra i 27 paesi dell’UE, ${must(TAX_YEARS[TAX_ALL], "anno")}`);
      assert.match(await readText(card.locator(".unit-key")), /^27 colonne, una per paese: più alta dove tasse e contributi pesano di più/);
      assert.equal(await card.locator(".rank-strip").getAttribute("class"), "rank-strip is-columns");
      assert.equal(await card.locator(".rank-cell").count(), TAX_RANKING.length, "una colonna per paese");
      assert.equal(await card.locator(".rank-cell.is-answer").count(), 1, "solo la colonna dell'Italia è in primario");
      const union = taxAt(TAX_EU, TAX_ALL);
      assertRankColumns(
        await rankColumnsShape(card.locator(".rank-strip")),
        TAX_RANKING.map(row => row.value),
        union,
        place,
        `/pressione-fiscale a ${String(width)} px`
      );
      assert.equal(norm(await card.locator(".rank-reference > span").innerText()), `UE ${prfEuro(union)}`);
      assert.deepEqual((await card.locator(".rank-strip-ends > span").allInnerTexts()).map(norm), [
        `${name(top.geo)} ${prfEuro(top.value)}`,
        `${name(bottom.geo)} ${prfEuro(bottom.value)}`
      ]);
      assert.equal(norm(await card.locator(".rank-pick-label").innerText()), `Italia ${prfEuro(italy.value)}`);
      // Le colonne sono larghe uguali; il nome dell'Italia parte dalla sua colonna (o ci finisce, nella
      // metà destra) e resta dentro la fila.
      const shape = await card.locator(".rank-strip").evaluate(node => {
        const box = node.getBoundingClientRect();
        const boxes = [...node.querySelectorAll(".rank-cell")].map(cell => cell.getBoundingClientRect());
        const answer = node.querySelector(".rank-cell.is-answer")?.getBoundingClientRect();
        const label = node.querySelector(".rank-pick-label")?.getBoundingClientRect();
        const end = node.querySelector(".rank-strip-pick")?.classList.contains("is-end") ?? false;
        return {
          widths: boxes.map(cell => Math.round(cell.width * 10) / 10),
          offset: answer && label ? (end ? label.right - answer.right : label.left - answer.left) : NaN,
          inside: label ? label.left >= box.left - 1 && label.right <= box.right + 1 : false,
          end
        };
      });
      assert.ok(Math.max(...shape.widths) - Math.min(...shape.widths) <= 0.5, "colonne tutte larghe uguali: il valore è l'altezza");
      assert.ok(Math.abs(shape.offset) <= 2, `a ${String(width)} px il nome dell'Italia sta sotto la sua colonna (${String(shape.offset)} px)`);
      assert.ok(shape.inside, "il nome resta dentro la fila");
      assert.equal(shape.end, place + 0.5 > TAX_RANKING.length / 2);
      const details = norm((await card.locator(".card-details-body").textContent()) ?? "");
      assert.match(details, /Primo vuol dire rapporto più alto, non migliore né peggiore/);
      assert.equal(await card.locator('[data-tax-table="countries"] tbody tr').count(), 27, "la tabella ha sempre tutti i 27 paesi");
    }
  }
);

check(
  run,
  "PRF-15",
  "domanda 4: una riga per governo in ordine di tempo, con gli anni confrontati e il cambio con il segno sulla stessa scala attorno allo zero; durata e limiti nei dettagli",
  async ({ open }) => {
    const page = await open(PRF_PATH, { width: 1280, height: 800 });
    const rows = page.locator("#governi .gap-row");
    assert.equal(await rows.count(), GOVERNMENTS.length);
    const names = (await rows.locator(".gap-row-name").allInnerTexts()).map(norm);
    const figures = (await rows.locator(".gap-row-figure").allInnerTexts()).map(norm);
    TAX_PERIODS.forEach((item, index) => {
      // Nessuna annualizzazione: la variazione è la differenza fra i due anni scritti, qualunque sia la durata.
      assert.equal(names[index], `${item.government.name} ${must(TAX_YEARS[item.from], "da")}-${must(TAX_YEARS[item.to], "a")}`, "in ordine di tempo");
      assert.equal(figures[index], prfChange(item.change), `${item.government.name}: ${prfChange(item.change)}`);
    });
    const current = must(TAX_PERIODS.at(-1), "governo in carica");
    assert.equal(
      await readText(page.locator("#governi .playground-answer span")),
      `Governo ${current.government.name}, in carica: dal ${must(TAX_YEARS[current.from], "da")} al ${must(TAX_YEARS[current.to], "a")}`
    );
    assert.equal(
      await readText(page.locator("#governi .playground-answer b")),
      `Da ${FORMATS.it.one.format(taxAt(TAX_IT, current.from))} a ${prfEuro(taxAt(TAX_IT, current.to))}`
    );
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
  const figures = (await page.locator("#governi .gap-row-figure").allInnerTexts()).map(norm);
  assert.equal(figures.length, GOVERNMENTS.length);
  for (const figure of figures) assert.match(figure, /^([+−][0-9]+,[0-9] €|nessun cambio)$/, `variazione «${figure}»`);
  assert.match(await readText(page.locator("#governi .playground-answer b")), /^Da [0-9]+,[0-9] a [0-9]+,[0-9] €$/);
  // A dettagli chiusi, quello che si legge non dice «punti» né «% del PIL»: i termini restano nei dettagli.
  assert.doesNotMatch(norm(await page.locator("main").innerText()), /\bpunti\b|% del PIL/);
});

check(
  run,
  "PRF-16",
  "domanda 5: le tasse sugli utili delle società, Italia e UE nello stesso anno come due barre su una scala da zero; gli altri tre paesi, i flag e i limiti nei dettagli",
  async ({ open }) => {
    const block = comeVa.corporateTaxes;
    const geos = ["IT", "DE", "FR", "ES", "EU27_2020"] as const;
    let index = block.years.length - 1;
    while (index >= 0 && geos.some(geo => block.series[geo][index] == null)) index -= 1;
    const year = must(block.years[index], "anno comune delle imposte societarie");
    const page = await open(PRF_PATH, { width: 1280, height: 800 });
    const card = page.locator("#imprese");
    await card.scrollIntoViewIfNeeded();
    const italy = must(block.series.IT[index], "Italia");
    const eu = must(block.series.EU27_2020[index], "UE-27");
    assert.equal(await readText(card.locator(".playground-answer b")), prfEuro(italy));
    assert.equal(await readText(card.locator(".playground-answer span")), `Italia, ${year}: tasse sugli utili delle società ogni 100 euro prodotti`);
    await checkTaxBars(card, italy, eu, "/pressione-fiscale, domanda 5");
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
    await card.locator("details > summary").click();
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
  const label = await readText(page.locator("#livello .playground-answer span"));
  assert.ok(label.startsWith(`Italia, ${must(TAX_YEARS[TAX_COMMON], "ultimo anno comune")}:`), label);
  if (lastItaly > TAX_COMMON) assert.ok(!label.includes(must(TAX_YEARS[lastItaly], "ultimo anno italiano")), "la domanda 1 non va oltre l'ultimo anno comune");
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
