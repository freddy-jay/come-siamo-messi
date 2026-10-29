// Le funzioni nuove sulle pagine che esistono già, arrivate con l'integrazione c488ad51 (docs/comportamento-atteso.md):
// il percorso «Il bilancio in 4 domande» (SITO-82…87, #51), una nota per ogni salto delle serie su /pensioni,
// /debito-pubblico (PEN-31…33, DEB-26…27, #53; LAV-14 e CRE-14…15 ritirati con /lavoro e /crescita sul modello A2) e la riga per
// abitante della home (HOME-43…45, #53). Le cifre attese si calcolano qui dagli snapshot di public/data/,
// scritti a mano e non con i modelli del sito, così un errore del sito non si copia nel test.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import type { Page } from "playwright";
import { check, openAllDetails, settle, startE2E, toggleEuroSwitch, valueSwitch, waitForData, type Lang } from "./harness.ts";
import { E2EError } from "./services.ts";
import { decodeEuropeSnapshot } from "../../src/site/europe-wire.ts";
import {
  isDebtSnapshot,
  isEuropeWireSnapshot,
  isPensionsSnapshot,
  isStateAccountSnapshot,
  type DebtSnapshot,
  type EuropeSnapshot,
  type PensionsSnapshot,
  type StateAccountSnapshot
} from "../../src/site/types.ts";

const run = await startE2E();

// ─── Snapshot e formati ──────────────────────────────────────────────────────────────────────

async function loadSnapshot<Snapshot>(name: string, guard: (value: unknown) => value is Snapshot): Promise<Snapshot> {
  const parsed: unknown = JSON.parse(await readFile(new URL(`../../public/data/${name}.json`, import.meta.url), "utf8"));
  if (!guard(parsed)) throw new E2EError(`public/data/${name}.json non ha la forma del suo tipo in src/site/types.ts`);
  return parsed;
}

// Tutti in cima: un await a livello di file dopo che i test sono registrati lascia partire e finire i
// test (e chiudere il browser) prima che arrivi, con --test-name-pattern.
const europe: EuropeSnapshot = decodeEuropeSnapshot(await loadSnapshot("europe", isEuropeWireSnapshot));
const pensions: PensionsSnapshot = await loadSnapshot("pensions", isPensionsSnapshot);
const debt: DebtSnapshot = await loadSnapshot("debt", isDebtSnapshot);
const stateAccount: StateAccountSnapshot = await loadSnapshot("state-account", isStateAccountSnapshot);

const NBSP = " ";
const MINUS = "−";

// Spazi indivisibili e a capo ridotti a uno spazio, e il meno vero e il trattino scritti allo stesso modo:
// per confrontare testi senza guardare l'impaginazione.
function plain(text: string): string {
  return text.replaceAll(NBSP, " ").replaceAll(MINUS, "-").replace(/\s+/g, " ").trim();
}

// Il numero con la virgola decimale all'italiana o con il punto all'inglese.
function formatted(value: number, decimals: number, locale: "it-IT" | "en-GB"): string {
  return new Intl.NumberFormat(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals, useGrouping: true }).format(value);
}

function italian(value: number, decimals: number): string {
  return formatted(value, decimals, "it-IT");
}

// ─── Il percorso «Il bilancio in 4 domande» (#51) ────────────────────────────────────────────

type StopId = "revenue" | "spending" | "gap" | "debt";

interface Stop {
  readonly id: StopId;
  // L'indirizzo con cui si apre la pagina del passo (italiano: apri() lo traduce per l'inglese).
  readonly path: string;
  readonly href: Readonly<Record<Lang, string>>;
  readonly label: Readonly<Record<Lang, string>>;
  readonly question: Readonly<Record<Lang, string>>;
}

const STOPS: readonly Stop[] = [
  {
    id: "revenue",
    path: "/#conti",
    href: { it: "/#conti", en: "/en#conti" },
    label: { it: "Entrate", en: "Revenue" },
    question: { it: "Le entrate bastano per le spese?", en: "Does revenue cover spending?" }
  },
  {
    id: "spending",
    path: "/previsto-e-speso",
    href: { it: "/previsto-e-speso", en: "/en/previsto-e-speso" },
    label: { it: "Spese", en: "Spending" },
    question: { it: "Quanto era previsto e quanto è uscito davvero?", en: "How much was planned, and how much actually went out?" }
  },
  {
    id: "gap",
    path: "/#da-finanziare",
    href: { it: "/#da-finanziare", en: "/en#da-finanziare" },
    label: { it: "Da finanziare", en: "To be financed" },
    question: { it: "Quanto resta da finanziare?", en: "How much is left to be financed?" }
  },
  {
    id: "debt",
    path: "/debito-pubblico",
    href: { it: "/debito-pubblico", en: "/en/debito-pubblico" },
    label: { it: "Debito", en: "Debt" },
    question: { it: "Quanto debito abbiamo e chi lo possiede?", en: "How much debt do we have, and who holds it?" }
  }
];

function stopAfter(stop: Stop): Stop | undefined {
  return STOPS[STOPS.indexOf(stop) + 1];
}

// Le tappe che portano la striscia: la home (capitoli 1 e 3) è il racconto in quattro domande del
// modello A2 e non la ha, le sue tappe puntano alle sue domande (#conti, #da-finanziare).
const STRIP_STOPS = STOPS.filter(stop => stop.id === "spending" || stop.id === "debt");

// Arrivati su una tappa della home: l'ancora c'è ed è in vista.
async function assertHomeStop(page: Page, stop: Stop): Promise<void> {
  const anchor = /#([\w-]+)$/.exec(stop.path)?.[1];
  if (anchor === undefined) throw new E2EError(`la tappa ${stop.id} non ha un'ancora: ${stop.path}`);
  await page.waitForFunction(
    id => {
      const top = document.getElementById(id)?.getBoundingClientRect().top;
      return top !== undefined && top > -400 && top < 800;
    },
    anchor,
    { timeout: 4000 }
  );
  assert.equal(await page.locator(".budget-path").count(), 0, "la home non porta la striscia");
}

// «Continua: quanto era previsto…?» come lo scrive il sito: dopo i due punti la domanda riparte minuscola.
function continueText(next: Stop, lang: Lang): string {
  const question = next.question[lang];
  return `Continua: ${question.charAt(0).toLowerCase()}${question.slice(1)} →`.replace("Continua", lang === "en" ? "Continue" : "Continua");
}

interface StripLink {
  readonly href: string;
  readonly text: string;
  readonly current: string | null;
  readonly height: number;
  readonly width: number;
}

interface StripReading {
  readonly count: number;
  readonly navLabel: string;
  readonly chapter: string;
  readonly head: string;
  readonly steps: readonly StripLink[];
  readonly next: StripLink | null;
  readonly dataId: string;
  readonly insideContiSection: boolean;
}

// Eseguita nella pagina: la striscia com'è disegnata ora, senza interpretarla.
function readStripIn(): StripReading | null {
  const strips = document.querySelectorAll("nav.budget-path");
  const strip = strips[0];
  if (strip === undefined) return null;
  const linkOf = (anchor: Element): StripLink => {
    const box = anchor.getBoundingClientRect();
    return {
      href: anchor.getAttribute("href") ?? "",
      text: anchor.textContent.replace(/\s+/g, " ").trim(),
      current: anchor.getAttribute("aria-current"),
      height: box.height,
      width: box.width
    };
  };
  const next = strip.querySelector(".next-chapter a");
  return {
    count: strips.length,
    navLabel: strip.getAttribute("aria-label") ?? "",
    chapter: (strip.querySelector(".eyebrow")?.textContent ?? "").replace(/\s+/g, " ").trim(),
    head: (strip.querySelector(".budget-path-head")?.textContent ?? "").replace(/\s+/g, " ").trim(),
    steps: [...strip.querySelectorAll(".budget-path-steps a")].map(linkOf),
    next: next === null ? null : linkOf(next),
    dataId: strip.getAttribute("data-budget-path") ?? "",
    insideContiSection: strip.closest("#conti") !== null
  };
}

async function readStrip(page: Page): Promise<StripReading> {
  const reading = await page.evaluate(readStripIn);
  assert.ok(reading !== null, "la pagina ha la striscia «Il bilancio in 4 domande»");
  return reading;
}

// La striscia della home passa dal capitolo 1 al 3 quando i dati sono arrivati: si aspetta che dica il capitolo voluto.
async function waitStrip(page: Page, id: StopId): Promise<void> {
  await page.waitForFunction(expected => document.querySelector("nav.budget-path")?.getAttribute("data-budget-path") === expected, id, { timeout: 5000 });
}

// Il capitolo di una striscia già letta: tappa con aria-current e testo dei quattro link.
function assertStripFor(reading: StripReading, stop: Stop, lang: Lang): void {
  const index = STOPS.indexOf(stop);
  assert.equal(reading.count, 1, "una sola striscia nella pagina");
  assert.equal(reading.navLabel, lang === "en" ? "The budget in 4 questions" : "Il bilancio in 4 domande");
  assert.equal(plain(reading.chapter), lang === "en" ? "The budget in 4 questions" : "Il bilancio in 4 domande");
  assert.equal(plain(reading.head), `${lang === "en" ? "Chapter" : "Capitolo"} ${index + 1} ${lang === "en" ? "of" : "di"} 4 · ${stop.question[lang]}`);
  assert.deepEqual(
    reading.steps.map(step => [step.href, plain(step.text)]),
    STOPS.map((item, position) => [item.href[lang], `${position + 1} ${item.label[lang]}`]),
    "le quattro tappe nell'ordine, con gli indirizzi"
  );
  assert.deepEqual(
    reading.steps.map(step => step.current),
    STOPS.map(item => (item === stop ? "step" : null)),
    "solo la tappa di questa pagina ha aria-current=step"
  );
  assert.equal(reading.dataId, stop.id);
  const next = stopAfter(stop);
  if (next === undefined) assert.equal(reading.next, null, "la quarta tappa non ha «Continua»");
  else {
    assert.ok(reading.next !== null, "c'è «Continua»");
    assert.equal(reading.next.href, next.href[lang]);
    assert.equal(plain(reading.next.text), plain(continueText(next, lang)));
  }
}

// La pagina dove si è arrivati dopo un clic: stesso percorso, stessa query, stesso frammento del link.
function assertLanded(page: Page, href: string): void {
  const want = new URL(href, page.url());
  const got = new URL(page.url());
  assert.equal(got.pathname, want.pathname, `la pagina è ${want.pathname}`);
  assert.equal(got.search, want.search, "con la sua query");
  assert.equal(got.hash, want.hash, "e il suo frammento");
}

for (const lang of ["it", "en"] as const) {
  for (const stop of STRIP_STOPS) {
    check(
      run,
      "SITO-82",
      `${stop.path} (${lang}): la striscia ha le quattro tappe nell'ordine e la tappa «${stop.label[lang]}» con aria-current=step`,
      async ({ open }) => {
        const page = await open(stop.path, { lang, width: 390, height: 844 });
        await waitStrip(page, stop.id);
        assertStripFor(await readStrip(page), stop, lang);
      }
    );
  }
}

// ─── SITO-83: «Continua» e le tappe portano dove dicono ──────────────────────────────────────

for (const lang of ["it", "en"] as const) {
  for (const stop of STRIP_STOPS) {
    const next = stopAfter(stop);
    check(
      run,
      "SITO-83",
      `${stop.path} (${lang}): ${next === undefined ? "la quarta tappa non ha «Continua»" : `«Continua» porta alla tappa «${next.label[lang]}» e la striscia lì dice il capitolo seguente`}`,
      async ({ open }) => {
        const page = await open(stop.path, { lang, width: 1280, height: 800 });
        await waitStrip(page, stop.id);
        if (next === undefined) {
          assert.equal(await page.locator("nav.budget-path .next-chapter").count(), 0);
          return;
        }
        await page.locator("nav.budget-path .next-chapter a").click();
        if (STRIP_STOPS.includes(next)) {
          await waitStrip(page, next.id);
          await waitForData(page);
          assertLanded(page, next.href[lang]);
          assertStripFor(await readStrip(page), next, lang);
        } else {
          await waitForData(page);
          assertLanded(page, next.href[lang]);
          await assertHomeStop(page, next);
        }
      }
    );
  }
}

for (const lang of ["it", "en"] as const) {
  for (const from of STRIP_STOPS) {
    check(
      run,
      "SITO-83",
      `${from.path} (${lang}): ognuna delle altre tre tappe della striscia porta alla sua pagina, con la striscia su quella tappa`,
      async ({ open }) => {
        const page = await open(from.path, { lang, width: 1280, height: 800 });
        await waitStrip(page, from.id);
        const origin = new URL(page.url()).origin;
        for (const target of STOPS.filter(item => item !== from)) {
          await page.goto(`${origin}${from.href[lang]}`, { waitUntil: "load" });
          await waitStrip(page, from.id);
          await page.locator(`nav.budget-path .budget-path-steps a[href="${target.href[lang]}"]`).click();
          await waitForData(page);
          assertLanded(page, target.href[lang]);
          if (STRIP_STOPS.includes(target)) {
            await waitStrip(page, target.id);
            assertStripFor(await readStrip(page), target, lang);
          } else await assertHomeStop(page, target);
        }
      }
    );
  }
}

// ─── SITO-84: la home non porta la striscia ──────────────────────────────────────────────────

// Dal modello A2 (28 ottobre 2026) la home è lei stessa il racconto in quattro domande: niente striscia
// e niente rimando in testa; le tappe 1 e 3 delle altre pagine puntano alle sue domande.
for (const lang of ["it", "en"] as const) {
  check(run, "SITO-84", `/ (${lang}): niente striscia «Il bilancio in 4 domande» e niente rimando in testa`, async ({ open }) => {
    const page = await open("/", { lang, width: 390, height: 844 });
    assert.equal(await page.locator(".budget-path, .budget-path-entry").count(), 0);
    for (const id of ["conti", "da-finanziare"]) assert.equal(await page.locator(`#${id}`).count(), 1, `#${id} c'è`);
  });
}

// ─── SITO-85: bersagli di almeno 44 px ───────────────────────────────────────────────────────

for (const width of [390, 820, 1280] as const) {
  for (const stop of STRIP_STOPS) {
    check(
      run,
      "SITO-85",
      `${stop.path} a ${width} px: le tappe e «Continua» hanno almeno 44 px d'altezza${width === 1280 ? ", «Continua» circa 45" : ""}`,
      async ({ open }) => {
        const page = await open(stop.path, { width, height: width === 390 ? 844 : width === 820 ? 1180 : 800 });
        await waitStrip(page, stop.id);
        const reading = await readStrip(page);
        for (const step of reading.steps) {
          assert.ok(step.height >= 44, `la tappa «${plain(step.text)}» è alta ${Math.round(step.height)} px`);
          assert.ok(step.width >= 44, `la tappa «${plain(step.text)}» è larga ${Math.round(step.width)} px`);
        }
        if (reading.next !== null) {
          assert.ok(reading.next.height >= 44, `«Continua» è alto ${Math.round(reading.next.height)} px`);
          // A 1280 px la domanda sta su una riga sola: l'altezza è quella di un solo rigo più il margine.
          if (width === 1280) assert.ok(reading.next.height <= 50, `«Continua» su una riga è alto ${Math.round(reading.next.height)} px, circa 45`);
        }
      }
    );
  }
}

// ─── SITO-86: ritirato con la home A2 (la home non porta la striscia, SITO-84) ───────────────

// ─── SITO-87: senza JavaScript la striscia è già nell'HTML ───────────────────────────────────

for (const stop of STRIP_STOPS) {
  for (const lang of ["it", "en"] as const) {
    check(run, "SITO-87", `${stop.path} (${lang}) senza JavaScript: la striscia c'è già, tappa e «Continua» giusti`, async ({ open }) => {
      const page = await open(stop.path, { lang, javaScript: false });
      assertStripFor(await readStrip(page), stop, lang);
    });
  }
}

// ─── /europa: EUR-22…25 ritirati con /europa sul modello A2 (la scheda a punti e la serie storica di
// contesto non ci sono più; le voci di spesa sono la terza domanda, EUR-29 in reg-eur-ric.e2e.ts) ───────

// ─── Le note sui salti delle serie (#53) ─────────────────────────────────────────────────────

interface ChartReading {
  readonly aria: string;
  readonly caption: string;
  readonly notes: readonly string[];
}

// Eseguita nella pagina: per ogni grafico, il nome per lo screen reader, la didascalia e il testo dei punti con una nota
// su un salto («2023: +22,6 mld € in un anno»). Il punto dell'anno scelto («2024 · 350,4 mld €») non è una nota.
function chartNotesIn(): readonly ChartReading[] {
  const library: unknown = Reflect.get(window, "echarts");
  const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
  const list = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);
  const pattern = / in (un anno|un trimestre|one year|one quarter)$/;
  const readings: ChartReading[] = [];
  for (const node of document.querySelectorAll("[_echarts_instance_]")) {
    const instance: unknown =
      !isRecord(library) || typeof library["getInstanceByDom"] !== "function" ? null : Reflect.apply(library["getInstanceByDom"], library, [node]);
    const option: unknown = isRecord(instance) && typeof instance["getOption"] === "function" ? Reflect.apply(instance["getOption"], instance, []) : null;
    const notes: string[] = [];
    for (const series of list(isRecord(option) ? option["series"] : [])) {
      const marks = isRecord(series) && isRecord(series["markPoint"]) ? list(series["markPoint"]["data"]) : [];
      for (const mark of marks) {
        const label = isRecord(mark) && isRecord(mark["label"]) ? mark["label"] : null;
        if (label?.["show"] !== true || typeof label["formatter"] !== "function") continue;
        const text: unknown = Reflect.apply(label["formatter"], null, [{}]);
        if (typeof text === "string" && pattern.test(text.replaceAll(" ", " "))) notes.push(text);
      }
    }
    readings.push({
      aria: node.getAttribute("aria-label") ?? "",
      caption: (node.closest("article")?.querySelector(".card-caption")?.textContent ?? "").replace(/\s+/g, " ").trim(),
      notes
    });
  }
  return readings;
}

// Tutte le note della pagina, dopo aver aperto ogni «Dettagli»: la regola è una nota per salto, non una per grafico.
async function pageNotes(page: Page): Promise<readonly ChartReading[]> {
  return page.evaluate(chartNotesIn);
}

interface Step {
  readonly index: number;
  readonly change: number;
}

// La variazione più ampia in valore assoluto fra due punti consecutivi; un buco non fa da estremo di un salto.
function largestJump(values: readonly (number | null)[]): Step | null {
  let best: Step | null = null;
  for (let index = 1; index < values.length; index += 1) {
    const before = values[index - 1];
    const after = values[index];
    if (before === null || before === undefined || after === null || after === undefined) continue;
    const change = after - before;
    if (best === null || Math.abs(change) > Math.abs(best.change)) best = { index, change };
  }
  return best;
}

// La serie annuale densa, dal primo all'ultimo anno: l'anno che manca resta null.
function denseByYear(rows: readonly { readonly year: number; readonly value: number | null }[]): { years: number[]; values: (number | null)[] } {
  const first = rows[0]?.year;
  const last = rows.at(-1)?.year;
  if (first === undefined || last === undefined) return { years: [], values: [] };
  const years = Array.from({ length: last - first + 1 }, (_, offset) => first + offset);
  return { years, values: years.map(year => rows.find(row => row.year === year)?.value ?? null) };
}

const sign = (value: number): string => (value > 0 ? "+" : value < 0 ? MINUS : "±");

interface ExpectedNote {
  readonly year: number;
  readonly text: string;
}

const pensionsNote = ((): ExpectedNote => {
  const rows = pensions.expenditure.map(row => ({ year: row.year, value: Number.isFinite(row.total) ? row.total : null }));
  const { years, values } = denseByYear(rows);
  const step = largestJump(values);
  const year = step === null ? undefined : years[step.index];
  if (step === null || year === undefined) throw new E2EError("pensions.json non ha due anni consecutivi con il totale");
  return { year, text: `${year}: ${sign(step.change)}${italian(Math.abs(step.change) / 1e9, 1)} mld € in un anno` };
})();

const debtNote = ((): ExpectedNote => {
  const { years, values } = denseByYear(debt.stock.map(row => ({ year: row.year, value: Number.isFinite(row.gdpShare) ? row.gdpShare : null })));
  const step = largestJump(values);
  const year = step === null ? undefined : years[step.index];
  if (step === null || year === undefined) throw new E2EError("debt.json non ha due anni consecutivi con la quota sul PIL");
  return { year, text: `${year}: ${sign(step.change)}${italian(Math.abs(Math.round(step.change * 10) / 10), 1)} punti in un anno` };
})();

// Una nota in italiano sta nel testo uguale all'atteso; in inglese si controlla la forma e l'anno (le parole sono tradotte).
function assertOneNote(
  notes: readonly ChartReading[],
  expected: ExpectedNote,
  lang: Lang,
  where: string,
  captionRule: RegExp = lang === "it" ? /Nota sul grafico: calcolo del portale\./ : /Note on the chart: a portal calculation\./
): ChartReading {
  const all = notes.flatMap(chart => chart.notes);
  assert.equal(all.length, 1, `${where}: una sola nota nella pagina, trovate ${all.length}: ${JSON.stringify(all)}`);
  const chart = notes.find(item => item.notes.length === 1);
  assert.ok(chart !== undefined);
  const text = plain(chart.notes[0] ?? "");
  if (lang === "it") assert.equal(text, plain(expected.text), `${where}: il testo della nota`);
  else
    assert.ok(
      text.includes(String(expected.year)) && / in one (year|quarter)$/.test(text),
      `${where}: la nota inglese dice l'anno ${expected.year}: «${text}»`
    );
  assert.equal(
    (chart.aria.match(lang === "it" ? /Nota sul grafico:/g : /Note on the chart:/g) ?? []).length,
    1,
    `${where}: il nome del grafico ripete la nota una volta: «${chart.aria}»`
  );
  assert.match(plain(chart.caption), captionRule, `${where}: la didascalia dice chi ha calcolato la nota`);
  return chart;
}

for (const lang of ["it", "en"] as const) {
  check(
    run,
    "PEN-31",
    `/pensioni (${lang}): sul grafico della spesa c'è una sola nota, sul salto più ampio fra due anni, calcolata su pensions.json`,
    async ({ open }) => {
      const page = await open("/pensioni", { lang, width: 1280, height: 800 });
      await openAllDetails(page);
      assertOneNote(await pageNotes(page), pensionsNote, lang, "/pensioni");
      const card = await page.evaluate(() => document.querySelector("#pensions-playground [_echarts_instance_]") !== null);
      assert.equal(card, true, "la nota è sul grafico della prima scheda");
    }
  );
}

check(run, "PEN-32", "/pensioni: con «Rivalutato a oggi» la nota sul salto sparisce, con «Come pubblicato» torna la stessa", async ({ open }) => {
  const page = await open("/pensioni", { width: 1280, height: 800 });
  const before = await pageNotes(page);
  assertOneNote(before, pensionsNote, "it", "/pensioni, come pubblicato");
  await toggleEuroSwitch(valueSwitch(page));
  await settle(page);
  assert.equal(await valueSwitch(page).locator('[data-value-mode="real"]').getAttribute("aria-pressed"), "true", "«Rivalutato a oggi» è scelto");
  const real = await pageNotes(page);
  assert.deepEqual(
    real.flatMap(chart => chart.notes),
    [],
    "nessuna nota con «Rivalutato a oggi»"
  );
  const first = real.find(chart => chart.caption.includes("rivalutati"));
  assert.ok(first !== undefined, "la scheda della spesa è quella rivalutata");
  assert.ok(
    !first.aria.includes("Nota sul grafico") && !first.caption.includes("Nota sul grafico"),
    "né il nome del grafico né la didascalia parlano di una nota"
  );
  await toggleEuroSwitch(valueSwitch(page));
  await settle(page);
  assertOneNote(await pageNotes(page), pensionsNote, "it", "/pensioni, di nuovo come pubblicato");
});

check(
  run,
  "PEN-33",
  "/pensioni: la spesa è in moneta nazionale (MIO_NAC) e la cifra grande della scheda dice «Dal 1990 al 2024 … +260,2 mld €» calcolato sul primo e sull'ultimo totale dello snapshot",
  async ({ open }) => {
    const datasets = pensions.source.datasets.filter(item => item.id.startsWith("expenditure"));
    assert.ok(datasets.length >= 4, "i quattro dataset della spesa");
    for (const dataset of datasets) assert.ok(dataset.apiUrl.includes(".MIO_NAC."), `${dataset.id} è in moneta nazionale: ${dataset.apiUrl}`);
    const rows = pensions.expenditure.filter(row => Number.isFinite(row.total));
    const first = rows[0];
    const last = rows.at(-1);
    assert.ok(first !== undefined && last !== undefined);
    const page = await open("/pensioni", { width: 1280, height: 800 });
    await page.locator("#pensions-playground details.card-details").evaluate(element => {
      if (element instanceof HTMLDetailsElement) element.open = true;
    });
    await settle(page);
    // La variazione dal primo anno è la cifra grande della scheda (docs/storia-e-focus.md, punto 1).
    const answer = plain(await page.locator("#pensions-playground [data-playground-answer]").first().innerText());
    const delta = `${sign(last.total - first.total)}${italian(Math.abs(last.total - first.total) / 1e9, 1)} mld €`;
    assert.ok(answer.includes(`Dal ${first.year} al ${last.year}`), `la cifra grande è «Dal ${first.year} al ${last.year}»: «${answer}»`);
    assert.ok(answer.includes(plain(delta)), `la differenza è ${delta}: «${answer}»`);
    const method = plain(await page.locator("#pensions-playground .card-method-text").innerText());
    assert.ok(
      method.includes("Gli anni della lira sono convertiti in euro al cambio fisso"),
      "il metodo dice che gli anni della lira sono convertiti al cambio fisso"
    );
  }
);

for (const lang of ["it", "en"] as const) {
  check(
    run,
    "DEB-26",
    `/debito-pubblico (${lang}): sul grafico della quota sul PIL c'è una sola nota, sul salto più ampio, calcolata su debt.json`,
    async ({ open }) => {
      const page = await open("/debito-pubblico", { lang, width: 1280, height: 800 });
      await openAllDetails(page);
      assertOneNote(await pageNotes(page), debtNote, lang, "/debito-pubblico");
    }
  );
}

// ─── Home: la riga per abitante (#53) ────────────────────────────────────────────────────────

// La spesa per abitante dell'ultimo anno: le spese autorizzate diviso i residenti al 1° gennaio dello stesso anno, alle decine di euro.
const perResident = ((): { year: number; population: number; euro: number } => {
  const row = stateAccount.series.at(-1);
  if (row === undefined) throw new E2EError("state-account.json è vuoto");
  const cell = europe.series.populationJanuary?.NR?.["IT"]?.[String(row.year)];
  const population = cell?.value;
  if (typeof population !== "number" || cell?.flag !== "") throw new E2EError(`europe.json non ha la popolazione del ${row.year} senza segnalazioni`);
  return { year: row.year, population, euro: Math.round(row.actual.finalSpending / population / 10) * 10 };
})();

const PER_HEAD = '[data-lead="account-per-head"]';

// Dalla home A2 la riga per abitante sta nei dettagli della domanda 1 («Le entrate bastano per le spese?»).
// Senza JavaScript settle() non si può chiamare (valuta codice nella pagina): lì basta il clic.
async function openGapDetails(page: Page, javaScript = true): Promise<void> {
  await page.locator("#da-finanziare .card-details > summary").click();
  if (javaScript) await settle(page);
}

async function perHeadVisible(page: Page): Promise<boolean> {
  return page.locator(PER_HEAD).isVisible();
}

for (const lang of ["it", "en"] as const) {
  check(
    run,
    "HOME-43",
    `/ (${lang}): sotto la cifra del conto c'è «circa ${italian(perResident.euro, 0)} € di spese autorizzate per abitante», calcolata sullo snapshot, e i dettagli ne dicono i due ingressi`,
    async ({ open }) => {
      const page = await open("/", { lang, width: 390, height: 844 });
      await openGapDetails(page);
      assert.equal(await perHeadVisible(page), true, "la riga si vede nei dettagli della domanda 1");
      const line = plain(await page.locator(PER_HEAD).innerText());
      if (lang === "it") assert.equal(line, plain(`circa ${italian(perResident.euro, 0)} € di spese autorizzate per abitante · calcolo del portale`));
      else assert.equal(line, plain(`about €${formatted(perResident.euro, 0, "en-GB")} of authorised spending per resident · a portal calculation`));
      const method = plain(await page.locator('[data-lead="account-per-head-method"]').innerText());
      assert.ok(
        method.includes(lang === "it" ? italian(perResident.population, 0) : formatted(perResident.population, 0, "en-GB")),
        `il metodo dà i residenti, ${perResident.population}: «${method}»`
      );
      assert.ok(method.includes(String(perResident.year)), `il metodo dice l'anno ${perResident.year}`);
      assert.ok(method.includes("demo_pjan"), "il metodo nomina la fonte della popolazione");
    }
  );
}

check(run, "HOME-43", "/ senza JavaScript: la riga per abitante è già nell'HTML, con la cifra dello snapshot", async ({ open }) => {
  const page = await open("/", { javaScript: false });
  await openGapDetails(page, false);
  assert.equal(await perHeadVisible(page), true);
  assert.equal(
    plain(await page.locator(PER_HEAD).innerText()),
    plain(`circa ${italian(perResident.euro, 0)} € di spese autorizzate per abitante · calcolo del portale`)
  );
});

// HOME-44 è ritirato con la home A2: il menu «Anno» non c'è più, la home dice solo l'ultimo rendiconto.

check(run, "HOME-45", "/: «Rivalutato a oggi» nella scheda scura cambia il grafico, non la riga per abitante, che è come pubblicata", async ({ open }) => {
  const page = await open("/", { width: 390, height: 844 });
  await openGapDetails(page);
  const before = plain(await page.locator(PER_HEAD).innerText());
  await page.locator("#sempre-cosi .card-details > summary").click();
  await settle(page);
  await toggleEuroSwitch(valueSwitch(page));
  await settle(page);
  assert.equal(await valueSwitch(page).locator('[data-value-mode="real"]').getAttribute("aria-pressed"), "true", "«Rivalutato a oggi» è scelto");
  assert.equal(plain(await page.locator(PER_HEAD).innerText()), before, "la riga per abitante resta quella");
});
