// Le funzioni nuove sulle pagine che esistono già, arrivate con l'integrazione c488ad51 (docs/comportamento-atteso.md):
// il percorso «Il bilancio in 4 domande» (SITO-82…87, #51), la scheda a punti di /europa e le linee di
// contesto della sua serie storica (EUR-22…25, #52), una nota per ogni salto delle serie su /pensioni,
// /debito-pubblico, /lavoro e /crescita (PEN-31…33, DEB-26…27, LAV-14, CRE-14…15, #53) e la riga per
// abitante della home (HOME-43…45, #53). Le cifre attese si calcolano qui dagli snapshot di public/data/,
// scritti a mano e non con i modelli del sito, così un errore del sito non si copia nel test.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import type { Page } from "playwright";
import { check, openAllDetails, settle, startE2E, toggleEuroSwitch, valueSwitch, waitForData, type Lang } from "./harness.ts";
import { E2EError } from "./services.ts";
import { decodeEuropeSnapshot } from "../../src/site/europe-wire.ts";
import { COUNTRIES } from "../../src/site/europe-model.ts";
import {
  isComeVaSnapshot,
  isDebtSnapshot,
  isEuropeWireSnapshot,
  isPensionsSnapshot,
  isStateAccountSnapshot,
  type ComeVaSnapshot,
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
const comeVa: ComeVaSnapshot = await loadSnapshot("come-va", isComeVaSnapshot);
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

// Con il segno, il meno vero (come /europa: «+1,7», «−0,3»).
function signed(value: number, decimals: number, locale: "it-IT" | "en-GB" = "it-IT"): string {
  const text = formatted(Math.abs(value), decimals, locale);
  if (Number(text.replace(/[.,](?=\d{3}\b)/g, "").replace(",", ".")) === 0) return text;
  return `${value < 0 ? MINUS : "+"}${text}`;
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
    question: { it: "Da dove arrivano i soldi e dove finiscono?", en: "Where does the money come from, and where does it go?" }
  },
  {
    id: "spending",
    path: "/previsto-e-speso",
    href: { it: "/previsto-e-speso", en: "/en/previsto-e-speso" },
    label: { it: "Spese", en: "Spending" },
    question: { it: "Lo Stato spende davvero quello che mette in bilancio?", en: "Does the State really spend what it puts in the budget?" }
  },
  {
    id: "gap",
    path: "/?detail=financingGap",
    href: { it: "/?detail=financingGap", en: "/en?detail=financingGap" },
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
  await page.waitForFunction(expected => document.querySelector("nav.budget-path")?.getAttribute("data-budget-path") === expected, id, { timeout: 8000 });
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
  for (const stop of STOPS) {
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
  for (const stop of STOPS) {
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
        await waitStrip(page, next.id);
        await waitForData(page);
        assertLanded(page, next.href[lang]);
        assertStripFor(await readStrip(page), next, lang);
      }
    );
  }
}

for (const lang of ["it", "en"] as const) {
  for (const from of STOPS) {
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
          await waitStrip(page, target.id);
          await waitForData(page);
          assertLanded(page, target.href[lang]);
          assertStripFor(await readStrip(page), target, lang);
          if (target.id === "revenue") {
            // Dalla tappa 1 in poi: «#conti» è la sezione del conto e arriva in vista, non resta sotto.
            const top = await page.locator("#conti").evaluate(element => element.getBoundingClientRect().top);
            assert.ok(top > -400 && top < 800, `#conti è in vista (bordo superiore a ${Math.round(top)} px)`);
          }
        }
      }
    );
  }
}

// ─── SITO-84: il rimando in testa alla home ──────────────────────────────────────────────────

for (const lang of ["it", "en"] as const) {
  check(
    run,
    "SITO-84",
    `/ (${lang}): in testa c'è «Il bilancio in 4 domande →» che porta alla striscia nella sezione del conto, solo sulla home`,
    async ({ open }) => {
      const page = await open("/", { lang, width: 390, height: 844 });
      const entry = page.locator(".budget-path-entry a");
      assert.equal(await entry.count(), 1, "un solo rimando");
      assert.equal(await entry.getAttribute("href"), "#conti");
      assert.equal(plain(await entry.innerText()), `${lang === "en" ? "The budget in 4 questions" : "Il bilancio in 4 domande"} →`);
      assert.equal(await entry.isVisible(), true, "si vede");
      assert.ok((await entry.evaluate(element => element.getBoundingClientRect().height)) >= 44, "bersaglio di almeno 44 px");
      await entry.click();
      await settle(page);
      assert.equal(new URL(page.url()).hash, "#conti");
      const reading = await readStrip(page);
      assert.equal(reading.insideContiSection, true, "la striscia sta nella sezione del conto");
      // Lo scorrimento verso «#conti» è morbido e dura una frazione di secondo: si aspetta che arrivi.
      await page.waitForFunction(() => Math.abs(document.querySelector("#conti")?.getBoundingClientRect().top ?? 9999) < 200, undefined, { timeout: 4000 });
      for (const other of ["/previsto-e-speso", "/debito-pubblico"] as const) {
        const second = await open(other, { lang, width: 390, height: 844 });
        assert.equal(await second.locator(".budget-path-entry").count(), 0, `${other}: nessun rimando in testa`);
      }
    }
  );
}

// ─── SITO-85: bersagli di almeno 44 px ───────────────────────────────────────────────────────

for (const width of [390, 820, 1280] as const) {
  for (const stop of STOPS) {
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

// ─── SITO-86: aprire «Da finanziare» sulla home sposta il capitolo ───────────────────────────

for (const lang of ["it", "en"] as const) {
  check(
    run,
    "SITO-86",
    `/ a 390 px (${lang}): aprire «Da finanziare» porta la striscia al capitolo 3, chiuderlo la riporta al capitolo 1`,
    async ({ open }) => {
      const page = await open("/", { lang, width: 390, height: 844 });
      await waitStrip(page, "revenue");
      // Sul telefono l'elenco corto non ha «Da finanziare»: la riga sta nell'elenco completo, nei «Dettagli» del conto.
      await page.locator("#account-details > summary").click();
      await settle(page);
      await page.locator('[data-account-ledger-full] button[data-account-id="financingGap"]').click();
      await settle(page);
      assert.equal(new URL(page.url()).searchParams.get("detail"), "financingGap", "l'indirizzo scrive ?detail=financingGap");
      assert.equal(await page.locator("#sankey-detail").isVisible(), true, "il dettaglio si apre");
      await waitStrip(page, "gap");
      const gap = STOPS[2];
      assert.ok(gap !== undefined);
      assertStripFor(await readStrip(page), gap, lang);
      await page.locator("#detail-close").click();
      await settle(page);
      await waitStrip(page, "revenue");
      const revenue = STOPS[0];
      assert.ok(revenue !== undefined);
      assertStripFor(await readStrip(page), revenue, lang);
      assert.equal(new URL(page.url()).searchParams.get("detail"), null, "l'indirizzo non ha più ?detail=");
    }
  );
}

// ─── SITO-87: senza JavaScript la striscia è già nell'HTML ───────────────────────────────────

for (const stop of STOPS.filter(item => item.id !== "gap")) {
  for (const lang of ["it", "en"] as const) {
    check(run, "SITO-87", `${stop.path} (${lang}) senza JavaScript: la striscia c'è già, tappa e «Continua» giusti`, async ({ open }) => {
      const page = await open(stop.path, { lang, javaScript: false });
      assertStripFor(await readStrip(page), stop, lang);
    });
  }
}

// ─── /europa: la scheda a punti della spesa per funzione (#52) ───────────────────────────────

const SPENDING_FUNCTIONS = ["GF01", "GF02", "GF03", "GF04", "GF05", "GF06", "GF07", "GF08", "GF09", "GF10"] as const;
type SpendingFunction = (typeof SPENDING_FUNCTIONS)[number];

const SPENDING_NAMES: Readonly<Record<SpendingFunction, string>> = {
  GF01: "Servizi pubblici generali",
  GF02: "Difesa",
  GF03: "Ordine pubblico e sicurezza",
  GF04: "Affari economici",
  GF05: "Protezione dell’ambiente",
  GF06: "Abitazioni e servizi collettivi",
  GF07: "Sanità",
  GF08: "Cultura, ricreazione e religione",
  GF09: "Istruzione",
  GF10: "Protezione sociale"
};

// La quota sul PIL pubblicata da Eurostat per una voce, un paese e un anno; null dove manca.
function spendingShare(fn: SpendingFunction, geo: string, year: number): number | null {
  const cell = europe.series[fn]?.PC_GDP?.[geo]?.[String(year)];
  const value = cell?.value ?? null;
  return value !== null && Number.isFinite(value) ? value : null;
}

interface ExpectedRow {
  readonly fn: SpendingFunction;
  readonly italy: number;
  readonly aggregate: number;
  readonly gap: number;
  // Le quote degli altri Stati che hanno il dato, in ordine crescente.
  readonly others: readonly number[];
}

const tenths = (value: number): number => Math.round(value * 10) / 10;

// L'anno della scheda: l'ultimo in cui l'Italia e la UE-27 hanno tutte e dieci le voci.
function expectedSpendingYear(): number {
  const years = Object.keys(europe.series.GF01?.PC_GDP?.["IT"] ?? {}).map(Number);
  const complete = years.filter(year =>
    SPENDING_FUNCTIONS.every(fn => spendingShare(fn, "IT", year) !== null && spendingShare(fn, "EU27_2020", year) !== null)
  );
  const latest = complete.sort((a, b) => a - b).at(-1);
  if (latest === undefined) throw new E2EError("europe.json non ha un anno con tutte e dieci le voci per l'Italia e la UE-27");
  return latest;
}

const SPENDING_YEAR = expectedSpendingYear();

// Le righe dalla voce in cui l'Italia sta più sopra la UE-27 a quella in cui sta più sotto; a pari scarto l'ordine dei codici.
function expectedSpendingRows(): readonly ExpectedRow[] {
  const rows = SPENDING_FUNCTIONS.map((fn): ExpectedRow => {
    const italy = spendingShare(fn, "IT", SPENDING_YEAR);
    const aggregate = spendingShare(fn, "EU27_2020", SPENDING_YEAR);
    if (italy === null || aggregate === null) throw new E2EError(`manca ${fn} per l'Italia o la UE-27 nel ${SPENDING_YEAR}`);
    const others = COUNTRIES.filter(geo => geo !== "IT")
      .map(geo => spendingShare(fn, geo, SPENDING_YEAR))
      .filter((value): value is number => value !== null)
      .sort((a, b) => a - b);
    return { fn, italy, aggregate, gap: tenths(tenths(italy) - tenths(aggregate)), others };
  });
  return rows.sort((a, b) => b.gap - a.gap || SPENDING_FUNCTIONS.indexOf(a.fn) - SPENDING_FUNCTIONS.indexOf(b.fn));
}

const SPENDING_ROWS = expectedSpendingRows();

// La voce (o le voci a pari merito) più lontana dalla UE-27, in valore assoluto; a pari distanza vince lo scarto positivo.
function widestRows(): readonly ExpectedRow[] {
  const widest = Math.max(...SPENDING_ROWS.map(row => Math.abs(row.gap)));
  const first = SPENDING_ROWS.find(row => Math.abs(row.gap) === widest);
  return first === undefined ? [] : SPENDING_ROWS.filter(row => row.gap === first.gap);
}

const share = (value: number): string => `${italian(value, 1)}%`;

interface SpendingCardReading {
  readonly firstArticle: string;
  readonly cardBeforeRanking: boolean;
  readonly cardBeforeHistory: boolean;
  readonly title: string;
  readonly label: string;
  readonly value: string;
}

// Eseguita nella pagina: la scheda nell'ordine del documento, con titolo e risposta.
function spendingCardIn(): SpendingCardReading {
  const card = document.querySelector("#europa-spesa");
  const ranking = document.querySelector("#europe-comparison-classifica");
  const history = document.querySelector("#europe-comparison-storia");
  const before = (other: Element | null): boolean =>
    card !== null && other !== null && Boolean(card.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING);
  const text = (selector: string): string => (card?.querySelector(selector)?.textContent ?? "").replace(/\s+/g, " ").trim();
  return {
    firstArticle: document.querySelector("main article")?.id ?? "",
    cardBeforeRanking: before(ranking),
    cardBeforeHistory: before(history),
    title: text("h2"),
    label: text('[data-lead="europe-spending-card-label"]'),
    value: text('[data-lead="europe-spending-card-value"]')
  };
}

for (const lang of ["it", "en"] as const) {
  check(
    run,
    "EUR-22",
    `/europa (${lang}): la prima scheda è «Dove spendiamo più e meno degli altri?» e la sua risposta dice la voce più lontana dalla UE-27, calcolata sullo snapshot`,
    async ({ open }) => {
      const page = await open("/europa", { lang, width: 390, height: 844 });
      const reading = await page.evaluate(spendingCardIn);
      assert.equal(reading.firstArticle, "europa-spesa", "la prima scheda della pagina");
      assert.equal(reading.cardBeforeRanking, true, "prima della classifica");
      assert.equal(reading.cardBeforeHistory, true, "prima della serie storica");
      assert.equal(reading.title, lang === "en" ? "Where do we spend more and less than the others?" : "Dove spendiamo più e meno degli altri?");
      const head = SPENDING_ROWS.find(row => row === widestRows()[0]);
      assert.ok(head !== undefined);
      const gap = lang === "en" ? signed(head.gap, 1, "en-GB") : signed(head.gap, 1);
      assert.ok(plain(reading.label).includes(String(SPENDING_YEAR)), `l'etichetta dice l'anno ${SPENDING_YEAR}: «${reading.label}»`);
      if (lang === "it") {
        const names = widestRows().map(row => SPENDING_NAMES[row.fn]);
        assert.ok(plain(reading.label).includes("in punti percentuali di PIL (calcolo del portale)"), "l'etichetta dice che è un calcolo del portale");
        assert.ok(
          plain(reading.label).includes(head.gap >= 0 ? "la voce più sopra la UE-27" : "la voce più sotto la UE-27"),
          "l'etichetta dice se la voce sta sopra o sotto la UE-27"
        );
        if (names.length === 1) assert.equal(plain(reading.value), plain(`${names[0]}: ${gap} punti`));
        else
          assert.ok(
            plain(reading.value).startsWith(plain(names[0] ?? "")) && plain(reading.value).endsWith(plain(`${gap} punti`)),
            `voci a pari merito: «${reading.value}»`
          );
      } else {
        assert.ok(plain(reading.value).endsWith(plain(`${gap} points`)), `la cifra dice ${gap} points: «${reading.value}»`);
      }
    }
  );
}

interface SpendingChartReading {
  readonly italy: readonly (readonly number[])[];
  readonly aggregate: readonly (readonly number[])[];
  readonly others: readonly (readonly number[])[];
  readonly italyColor: string;
  readonly aggregateColor: string;
  readonly xMin: number | null;
  readonly legendShown: boolean;
  readonly texts: readonly string[];
  // Il bordo superiore di ogni nome di voce, nell'ordine in cui il grafico li disegna.
  readonly nameTops: readonly (readonly [string, number])[];
  readonly clipped: readonly string[];
  readonly css: { readonly italyBlue: string; readonly aggregateGrey: string };
}

// Eseguita nella pagina: il grafico a punti com'è ora, dal suo stesso oggetto ECharts e dal suo SVG.
function spendingChartIn(names: readonly string[]): SpendingChartReading {
  const library: unknown = Reflect.get(window, "echarts");
  const box = document.querySelector("[data-spending-chart]");
  const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
  const list = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);
  const instance: unknown =
    box === null || !isRecord(library) || typeof library["getInstanceByDom"] !== "function" ? null : Reflect.apply(library["getInstanceByDom"], library, [box]);
  const option: unknown = isRecord(instance) && typeof instance["getOption"] === "function" ? Reflect.apply(instance["getOption"], instance, []) : null;
  const series = isRecord(option) ? list(option["series"]) : [];
  const pointsOf = (index: number): (readonly number[])[] =>
    list(isRecord(series[index]) ? series[index]["data"] : []).map(point => {
      const value = isRecord(point) ? point["value"] : null;
      return list(value).filter((item): item is number => typeof item === "number");
    });
  const colorOf = (index: number): string => {
    const first = list(isRecord(series[index]) ? series[index]["data"] : [])[0];
    const style = isRecord(first) ? first["itemStyle"] : null;
    const color = isRecord(style) ? style["color"] : null;
    return typeof color === "string" ? color : "";
  };
  const xAxis = isRecord(option) ? list(option["xAxis"])[0] : null;
  const legends = isRecord(option) ? list(option["legend"]) : [];
  const boxRect = box?.getBoundingClientRect();
  const nodes = [...(box?.querySelectorAll("text") ?? [])];
  const texts = nodes.map(node => node.textContent.replace(/\s+/g, " ").trim());
  const css = getComputedStyle(document.documentElement);
  return {
    italy: pointsOf(0),
    aggregate: pointsOf(1),
    others: pointsOf(2),
    italyColor: colorOf(0),
    aggregateColor: colorOf(1),
    xMin: isRecord(xAxis) && typeof xAxis["min"] === "number" ? xAxis["min"] : null,
    legendShown: legends.some(legend => isRecord(legend) && legend["show"] !== false && list(legend["data"]).length > 0),
    texts,
    nameTops: names.map((name): readonly [string, number] => {
      const node = nodes.find(item => item.textContent.trim() === name);
      return [name, node === undefined ? -1 : node.getBoundingClientRect().top];
    }),
    clipped:
      boxRect === undefined
        ? []
        : nodes
            .filter(node => {
              const rect = node.getBoundingClientRect();
              // Una scritta allineata al bordo (le voci a x=0, le colonne a destra) sporge di circa 1 px per il
              // tratto del testo SVG (misurato 1,01 px dopo D39): un'etichetta tagliata perde glifi interi.
              return rect.width > 0 && (rect.left < boxRect.left - 2 || rect.right > boxRect.right + 2);
            })
            .map(node => node.textContent.trim()),
    css: { italyBlue: css.getPropertyValue("--italy-blue").trim(), aggregateGrey: css.getPropertyValue("--aggregate-grey").trim() }
  };
}

check(
  run,
  "EUR-23",
  "/europa a 1280 px: il grafico a punti ha dieci righe in ordine di scarto, con i punti dell'Italia, della UE-27 e degli altri Stati alle quote di europe.json",
  async ({ open }) => {
    const page = await open("/europa", { width: 1280, height: 800 });
    await page.locator("#europa-spesa [data-spending-chart] svg").waitFor();
    await settle(page);
    const names = SPENDING_ROWS.map(row => SPENDING_NAMES[row.fn]);
    const chart = await page.evaluate(spendingChartIn, names);
    assert.equal(SPENDING_ROWS.length, 10, "dieci funzioni di spesa");
    // Le righe sono dieci: il centro verticale di ogni punto cade nella sua (la parte intera dell'ordinata).
    const byRow = (points: readonly (readonly number[])[]): (readonly number[])[] => [...points].sort((a, b) => (a[1] ?? 0) - (b[1] ?? 0));
    assert.deepEqual(
      byRow(chart.italy).map(point => point[0]),
      SPENDING_ROWS.map(row => row.italy),
      "i punti dell'Italia, riga per riga"
    );
    assert.deepEqual(
      byRow(chart.aggregate).map(point => point[0]),
      SPENDING_ROWS.map(row => row.aggregate),
      "i punti della UE-27, riga per riga"
    );
    assert.deepEqual(
      chart.italy.map(point => Math.floor(point[1] ?? -1)),
      [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
      "una riga per voce"
    );
    SPENDING_ROWS.forEach((row, index) => {
      const found = chart.others
        .filter(point => Math.floor(point[1] ?? -1) === index)
        .map(point => point[0] ?? Number.NaN)
        .sort((a, b) => a - b);
      assert.deepEqual(found, row.others, `${SPENDING_NAMES[row.fn]}: i punti degli altri Stati`);
    });
    assert.equal(chart.xMin, 0, "l'asse parte da zero");
    assert.equal(chart.legendShown, false, "nessuna legenda: i nomi stanno sul grafico");
    // I nomi delle voci stanno uno sotto l'altro, nell'ordine dello scarto.
    const tops = chart.nameTops.map(([, top]) => top);
    assert.ok(
      tops.every(top => top >= 0),
      `ogni voce è scritta sul grafico: ${chart.nameTops.map(([name, top]) => `${name}=${Math.round(top)}`).join(", ")}`
    );
    assert.deepEqual(
      [...tops].sort((a, b) => a - b),
      tops,
      "i nomi vanno dall'alto in basso nell'ordine dello scarto"
    );
    // Italia in blu, UE-27 grigio scuro: i colori del tema, non una tinta scritta a mano.
    assert.equal(chart.italyColor, chart.css.italyBlue, "il punto dell'Italia è del blu del sito");
    assert.equal(chart.aggregateColor, chart.css.aggregateGrey, "il punto della UE-27 è del grigio del sito");
  }
);

for (const width of [390, 820, 1280] as const) {
  check(
    run,
    "EUR-24",
    `/europa a ${width} px: valori di Italia e UE-27 in due colonne intestate, unità una volta sola, nessuna etichetta esce dal riquadro`,
    async ({ open }) => {
      const page = await open("/europa", { width, height: width === 390 ? 844 : width === 820 ? 1180 : 800 });
      await page.locator("#europa-spesa [data-spending-chart] svg").waitFor();
      await settle(page);
      const chart = await page.evaluate(
        spendingChartIn,
        SPENDING_ROWS.map(row => SPENDING_NAMES[row.fn])
      );
      // D39 (#56, e02ec4d1): i valori stanno in due colonne intestate «Italia» e «UE-27», numeri nudi
      // con un decimale; l'unità «% del PIL» è scritta una volta sola in testa al grafico.
      const texts = chart.texts.map(plain);
      const joined = texts.join(" | ");
      assert.equal(texts.filter(text => text === "Italia").length, 1, `l'intestazione «Italia»: ${joined}`);
      assert.equal(texts.filter(text => text === "UE-27").length, 1, `l'intestazione «UE-27»: ${joined}`);
      assert.equal(texts.filter(text => text === "% del PIL").length, 1, `l'unità «% del PIL» una volta sola: ${joined}`);
      assert.ok(!texts.some(text => /\d%/.test(text)), `nessun valore con la sua unità attaccata: ${joined}`);
      const bare = (value: number): string => plain(share(value).replace("%", ""));
      for (const row of SPENDING_ROWS) {
        assert.ok(texts.includes(bare(row.italy)), `${SPENDING_NAMES[row.fn]}: il valore dell'Italia ${bare(row.italy)} è sul grafico`);
        assert.ok(texts.includes(bare(row.aggregate)), `${SPENDING_NAMES[row.fn]}: il valore della UE-27 ${bare(row.aggregate)} è sul grafico`);
      }
      assert.deepEqual(chart.clipped, [], "nessuna etichetta fuori dal riquadro");
      // La tabella dei dettagli dà le stesse dieci voci con lo scarto.
      await page.locator("#europa-spesa details.card-details").evaluate(element => {
        if (element instanceof HTMLDetailsElement) element.open = true;
      });
      await settle(page);
      const rows = await page
        .locator("#europa-spesa [data-spending-details] tbody tr")
        .evaluateAll(trs => trs.map(tr => [...tr.querySelectorAll("th, td")].map(cell => cell.textContent.replace(/\s+/g, " ").trim())));
      assert.deepEqual(
        rows.map(cells => cells.map(plain)),
        SPENDING_ROWS.map(row => [SPENDING_NAMES[row.fn], share(row.italy), share(row.aggregate), signed(row.gap, 1)].map(plain)),
        "la tabella: voce, Italia, UE-27 e scarto"
      );
    }
  );
}

interface HistoryReading {
  readonly series: readonly {
    readonly name: string;
    readonly color: string;
    readonly width: number;
    readonly dash: string;
    readonly z: number;
    readonly labelled: boolean;
    readonly symbol: string;
  }[];
  readonly css: { readonly italyBlue: string; readonly contextMark: string };
}

// Eseguita nella pagina: le linee del grafico della serie storica, dall'oggetto ECharts.
function historyIn(): HistoryReading {
  const library: unknown = Reflect.get(window, "echarts");
  const box = document.querySelector("#europe-comparison-storia [data-history]");
  const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
  const list = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);
  const instance: unknown =
    box === null || !isRecord(library) || typeof library["getInstanceByDom"] !== "function" ? null : Reflect.apply(library["getInstanceByDom"], library, [box]);
  const option: unknown = isRecord(instance) && typeof instance["getOption"] === "function" ? Reflect.apply(instance["getOption"], instance, []) : null;
  const css = getComputedStyle(document.documentElement);
  return {
    series: list(isRecord(option) ? option["series"] : []).map(item => {
      const line = isRecord(item) ? item : {};
      const style = isRecord(line["lineStyle"]) ? line["lineStyle"] : {};
      const end = isRecord(line["endLabel"]) ? line["endLabel"] : {};
      return {
        name: typeof line["name"] === "string" ? line["name"] : "",
        color: typeof style["color"] === "string" ? style["color"] : "",
        width: typeof style["width"] === "number" ? style["width"] : 0,
        dash: typeof style["type"] === "string" ? style["type"] : "",
        z: typeof line["z"] === "number" ? line["z"] : 0,
        labelled: end["show"] === true,
        symbol: typeof line["symbol"] === "string" ? line["symbol"] : ""
      };
    }),
    css: { italyBlue: css.getPropertyValue("--italy-blue").trim(), contextMark: css.getPropertyValue("--context-mark").trim() }
  };
}

check(
  run,
  "EUR-25",
  "/europa: la serie storica disegna gli altri 26 Stati come linee grigie di contesto, nomina solo il più alto e il più basso, e tiene l'Italia in blu e più spessa",
  async ({ open }) => {
    const page = await open("/europa", { width: 1280, height: 800 });
    await page.locator("#europe-comparison-storia > summary").click();
    await settle(page);
    const history = await page.evaluate(historyIn);
    const context = history.series.filter(line => line.color === history.css.contextMark);
    assert.equal(context.length, COUNTRIES.length - 1, "un filo di contesto per ogni Stato diverso dall'Italia");
    assert.ok(
      context.every(line => line.width <= 1.5 && line.symbol === "none" && line.z <= 1),
      "fili sottili, senza punti, sotto tutto il resto"
    );
    // Il più alto e il più basso dell'ultimo anno (stesso anno per tutti), dallo snapshot.
    const lastYear = Math.max(...Object.keys(europe.series.debt?.PC_GDP?.["IT"] ?? {}).map(Number));
    const lastValues = COUNTRIES.filter(geo => geo !== "IT")
      .map(geo => ({ geo, value: europe.series.debt?.PC_GDP?.[geo]?.[String(lastYear)]?.value ?? null }))
      .filter((item): item is { geo: string; value: number } => item.value !== null)
      .sort((a, b) => a.value - b.value);
    assert.equal(context.filter(line => line.labelled).length, 2, "nominati solo due Stati: il più alto e il più basso");
    const nameOf = (geo: string): string => new Intl.DisplayNames(["it"], { type: "region" }).of(geo === "EL" ? "GR" : geo) ?? geo;
    const labelled = context.filter(line => line.labelled).map(line => line.name);
    assert.deepEqual(
      [...labelled].sort(),
      [lastValues.at(-1), lastValues[0]].map(item => nameOf(item?.geo ?? "")).sort(),
      "i due nominati sono il più alto e il più basso dell'ultimo anno"
    );
    const italy = history.series.find(line => line.name === "Italia");
    assert.ok(italy !== undefined, "la linea dell'Italia c'è");
    assert.equal(italy.color, history.css.italyBlue, "l'Italia è nel blu del sito");
    assert.ok(italy.width > Math.max(...context.map(line => line.width)), "la linea dell'Italia è la più spessa");
    assert.ok(italy.z > Math.max(...context.map(line => line.z)), "e sta sopra");
    const aggregate = history.series.find(line => line.name === "UE-27");
    assert.ok(aggregate?.dash === "dashed", "la UE-27 è tratteggiata");
    assert.equal(history.series.length, context.length + 2, "contesto, Italia e UE-27: nessun altro Stato con una tinta propria");
  }
);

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
  // La nota di /crescita è corta («T2 2020: −12,5%»): niente «in un trimestre», lo dice il nome del grafico.
  const pattern = / in (un anno|un trimestre|one year|one quarter)$|^[TQ][1-4] \d{4}: \S+%$/;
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

// «T2 2020» da una chiave «2020-Q2».
function quarterName(key: string): string {
  const found = /^(\d{4})-Q([1-4])$/.exec(key);
  if (found === null) throw new E2EError(`trimestre non riconosciuto: «${key}»`);
  return `T${found[2]} ${found[1]}`;
}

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

// Gli occupati sono in migliaia: da mille in su si scrivono in milioni, sotto in migliaia.
const labourNote = ((): ExpectedNote => {
  const step = largestJump(comeVa.labour.employed);
  const key = step === null ? undefined : comeVa.labour.quarters[step.index];
  if (step === null || key === undefined) throw new E2EError("come-va.json non ha due trimestri consecutivi di occupati");
  const size = Math.abs(step.change);
  const people = size >= 1000 ? `${italian(size / 1000, 1)} mln` : `${italian(size, 0)} mila`;
  return { year: Number(key.slice(0, 4)), text: `${quarterName(key)}: ${sign(step.change)}${people} in un trimestre` };
})();

// Il calo percentuale più forte fra due trimestri consecutivi dell'indice del PIL dell'Italia.
const growthNote = ((): ExpectedNote => {
  const series = comeVa.gdp.series["IT"] ?? [];
  let best: { index: number; change: number } | null = null;
  for (let index = 1; index < series.length; index += 1) {
    const before = series[index - 1];
    const after = series[index];
    if (before === null || before === undefined || after === null || after === undefined || !(before > 0)) continue;
    const change = ((after - before) / before) * 100;
    if (change < 0 && (best === null || change < best.change)) best = { index, change };
  }
  const key = best === null ? undefined : comeVa.gdp.quarters[best.index];
  if (best === null || key === undefined) throw new E2EError("come-va.json: il PIL dell'Italia non scende mai fra due trimestri");
  return { year: Number(key.slice(0, 4)), text: `${quarterName(key)}: ${sign(best.change)}${italian(Math.abs(best.change), 1)}%` };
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
      text.includes(String(expected.year)) && (/ in one (year|quarter)$/.test(text) || /^Q[1-4] \d{4}: \S+%$/.test(text)),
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
    `/debito-pubblico (${lang}): sul grafico dello stock c'è una sola nota, sul salto più ampio della quota sul PIL, calcolata su debt.json`,
    async ({ open }) => {
      const page = await open("/debito-pubblico", { lang, width: 1280, height: 800 });
      await openAllDetails(page);
      assertOneNote(await pageNotes(page), debtNote, lang, "/debito-pubblico");
    }
  );
}

check(run, "DEB-27", "/debito-pubblico: con «Rivalutato a oggi» la nota sul salto della quota sul PIL resta, la stessa", async ({ open }) => {
  const page = await open("/debito-pubblico", { width: 1280, height: 800 });
  await toggleEuroSwitch(valueSwitch(page));
  await settle(page);
  assert.equal(await valueSwitch(page).locator('[data-value-mode="real"]').getAttribute("aria-pressed"), "true", "«Rivalutato a oggi» è scelto");
  assertOneNote(await pageNotes(page), debtNote, "it", "/debito-pubblico, rivalutato");
});

for (const lang of ["it", "en"] as const) {
  check(
    run,
    "LAV-14",
    `/lavoro (${lang}): sul grafico degli occupati c'è una sola nota, sul salto più ampio fra due trimestri; disoccupati e inattivi non ce l'hanno`,
    async ({ open }) => {
      const page = await open("/lavoro", { lang, width: 1280, height: 800 });
      await openAllDetails(page);
      // La didascalia di /lavoro, su due righe, dice «variazione e nota: calcolo del portale» (66c326a7).
      assertOneNote(
        await pageNotes(page),
        labourNote,
        lang,
        "/lavoro",
        lang === "it" ? /variazione e nota: calcolo del portale/ : /change and note: portal calculations/
      );
      for (const series of ["unemployed", "inactive"] as const) {
        await page.locator(`button[data-series="${series}"]`).click();
        await settle(page);
        assert.deepEqual(
          (await pageNotes(page)).flatMap(chart => chart.notes),
          [],
          `${series}: nessuna nota`
        );
      }
    }
  );
}

for (const lang of ["it", "en"] as const) {
  check(
    run,
    "CRE-14",
    `/crescita?governo=conte-ii (${lang}): sulla linea dell'Italia c'è una sola nota, sul calo più forte del PIL fra due trimestri`,
    async ({ open }) => {
      const page = await open("/crescita?governo=conte-ii", { lang, width: 1280, height: 800 });
      await openAllDetails(page);
      assertOneNote(await pageNotes(page), growthNote, lang, "/crescita, Conte II");
    }
  );
}

check(
  run,
  "CRE-15",
  "/crescita?governo=conte-i: il grafico non contiene i due trimestri del calo, quindi nessuna nota e nessuna «Nota sul grafico» nella didascalia",
  async ({ open }) => {
    const page = await open("/crescita?governo=conte-i", { width: 1280, height: 800 });
    await settle(page);
    const charts = await pageNotes(page);
    assert.deepEqual(
      charts.flatMap(chart => chart.notes),
      [],
      "nessuna nota"
    );
    for (const chart of charts)
      assert.ok(
        !chart.aria.includes("Nota sul grafico") && !chart.caption.includes("Nota sul grafico"),
        "né il nome del grafico né la didascalia parlano di una nota"
      );
  }
);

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
      assert.equal(await perHeadVisible(page), true, "la riga si vede sull'ultimo anno, con «Come pubblicato»");
      const line = plain(await page.locator(PER_HEAD).innerText());
      if (lang === "it") assert.equal(line, plain(`circa ${italian(perResident.euro, 0)} € di spese autorizzate per abitante · calcolo del portale`));
      else assert.equal(line, plain(`about €${formatted(perResident.euro, 0, "en-GB")} of authorised spending per resident · a portal calculation`));
      await page.locator("#account-details > summary").click();
      await settle(page);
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
  assert.equal(await perHeadVisible(page), true);
  assert.equal(
    plain(await page.locator(PER_HEAD).innerText()),
    plain(`circa ${italian(perResident.euro, 0)} € di spese autorizzate per abitante · calcolo del portale`)
  );
});

check(run, "HOME-44", "/: scegliendo un altro anno la riga per abitante non si vede, tornando all'ultimo si vede di nuovo, la stessa", async ({ open }) => {
  const page = await open("/", { width: 390, height: 844 });
  const latest = String(perResident.year);
  await page.locator("#account-details > summary").click();
  await settle(page);
  const years = await page.locator("#account-year option").evaluateAll(options => options.map(option => option.getAttribute("value") ?? ""));
  const other = years.find(year => year !== latest);
  assert.ok(other !== undefined, "c'è un altro anno da scegliere");
  const before = plain(await page.locator(PER_HEAD).innerText());
  await page.locator("#account-year").selectOption(other);
  await settle(page);
  assert.equal(await perHeadVisible(page), false, `col ${other} la riga non si vede`);
  await page.locator("#account-year").selectOption(latest);
  await settle(page);
  assert.equal(await perHeadVisible(page), true, `col ${latest} la riga si vede di nuovo`);
  assert.equal(plain(await page.locator(PER_HEAD).innerText()), before, "ed è la stessa");
});

check(run, "HOME-45", "/: con «Rivalutato a oggi» la riga per abitante non si vede, con «Come pubblicato» sì", async ({ open }) => {
  const page = await open("/", { width: 390, height: 844 });
  const before = plain(await page.locator(PER_HEAD).innerText());
  await page.locator("#account-details > summary").click();
  await settle(page);
  await toggleEuroSwitch(valueSwitch(page));
  await settle(page);
  assert.equal(await valueSwitch(page).locator('[data-value-mode="real"]').getAttribute("aria-pressed"), "true", "«Rivalutato a oggi» è scelto");
  assert.equal(await perHeadVisible(page), false, "rivalutato: la riga non si vede");
  await toggleEuroSwitch(valueSwitch(page));
  await settle(page);
  assert.equal(await perHeadVisible(page), true, "come pubblicato: la riga si vede di nuovo");
  assert.equal(plain(await page.locator(PER_HEAD).innerText()), before, "ed è la stessa");
});
