// I controlli di docs/comportamento-atteso.md per la home (HOME-01…42), /previsto-e-speso (PES-01…15)
// e /debito-pubblico (DEB-01…25). Ogni test porta il codice del suo controllo. I numeri attesi si
// leggono da public/data/*.json, mai da una cifra scritta qui: la #34 e ogni sincronizzazione futura
// li cambiano (docs/comportamento-atteso.md, «Cifre»).
//
// Ogni codice ha almeno un test. Un limite: HOME-13 («scorrere la fila col dito») si prova con
// scrollLeft sulla fila, perché Playwright non fa un gesto di scorrimento con inerzia e aggancio:
// la cosa provata è che contatore e punti seguono la scheda in testa.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Locator, Page } from "playwright";
import {
  FIRST_SCREEN,
  HEIGHTS,
  check,
  firstScreen,
  normalizeText,
  scrollToTop,
  settle,
  sharedUrls,
  startE2E,
  toConfirm,
  waitForData,
  type OpenOptions,
  toggleEuroSwitch,
  euroSwitchChecked,
  knownDefect
} from "./harness.ts";
import { E2EError, PROJECT_ROOT } from "./services.ts";
import {
  isAnalysesSnapshot,
  isDebtSnapshot,
  isInflationSnapshot,
  isStateAccountSnapshot,
  type AnalysesSnapshot,
  type DebtSnapshot,
  type InflationSnapshot,
  type StateAccountSnapshot
} from "../../src/site/types.ts";

const run = await startE2E();

// ─── Gli snapshot, letti dal disco e tipati come il sito li tipa ─────────────────────────────

async function readSnapshot<T>(name: string, guard: (value: unknown) => value is T): Promise<T> {
  const parsed: unknown = JSON.parse(await readFile(join(PROJECT_ROOT, "public", "data", `${name}.json`), "utf8"));
  if (!guard(parsed)) throw new E2EError(`public/data/${name}.json non ha la forma del suo tipo in src/site/types.ts`);
  return parsed;
}

const analyses: AnalysesSnapshot = await readSnapshot("analyses", isAnalysesSnapshot);
const debt: DebtSnapshot = await readSnapshot("debt", isDebtSnapshot);
const inflation: InflationSnapshot = await readSnapshot("inflation", isInflationSnapshot);
const stateAccount: StateAccountSnapshot = await readSnapshot("state-account", isStateAccountSnapshot);

// ─── Come si scrivono i numeri (SITO-34, SITO-35) ────────────────────────────────────────────

const NBSP = " ";
const MINUS = "−";
const GROUPED = { useGrouping: "always" } as const;

// Un numero come lo scrive il sito: separatore delle migliaia sempre, virgola (o punto) decimale.
function num(value: number, digits: number, lang: "it" | "en" = "it"): string {
  return value.toLocaleString(lang === "it" ? "it-IT" : "en-GB", { minimumFractionDigits: digits, maximumFractionDigits: digits, ...GROUPED });
}

// 941600000000 → «941,6 mld €» (con gli spazi indivisibili).
function billions(euro: number, lang: "it" | "en" = "it"): string {
  return lang === "it" ? `${num(euro / 1e9, 1)}${NBSP}mld${NBSP}€` : `€${num(euro / 1e9, 1, "en")}bn`;
}

// «941,6 mld €» → 941.6; l'unità si ignora, il segno U+2212 vale come meno.
function figureOf(text: string): number {
  const match = /[+−-]?\d[\d.]*(?:,\d+)?/.exec(text);
  if (match === null) throw new E2EError(`Nessun numero in «${text}»`);
  return Number(match[0].replaceAll(".", "").replace(",", ".").replace(MINUS, "-"));
}

function must<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) throw new E2EError(`Manca ${what}`);
  return value;
}

// Il testo visibile di un elemento, con spazi e a capo ridotti a uno spazio (gli spazi indivisibili restano).
async function textOf(locator: Locator): Promise<string> {
  return normalizeText(await locator.innerText());
}

async function pageText(page: Page): Promise<string> {
  return textOf(page.locator("main"));
}

// ─── Misure comuni, scritte una volta per i tre gruppi di pagine ─────────────────────────────

const LATEST_DEBT = must(debt.stock.at(-1), "debt.stock");

// Le parole che il sito non deve scrivere mai (SITO-63, SITO-66, PES-13).
const BROKEN_WORDS = /\b(NaN|undefined|null|Infinity)\b|\[object Object\]/;

// Il numero del bordo inferiore di un elemento, in px dalla cima della pagina in cima.
async function bottomOf(locator: Locator): Promise<number> {
  return locator.evaluate(element => Math.round(element.getBoundingClientRect().bottom));
}

// ─── /previsto-e-speso ───────────────────────────────────────────────────────────────────────

const SPENDING_EXCLUDED = "61";
const REVENUE_EXCLUDED = "4";

const latestExecution = must(analyses.budgetExecution.at(-1), "analyses.budgetExecution");
const latestRevenue = must(analyses.revenueCollection.find(row => row.year === latestExecution.year) ?? analyses.revenueCollection.at(-1), "revenueCollection");

function sumSpending(year: number, field: "initial" | "definitive" | "paidCompetence" | "paidResiduals", code: string | null): number {
  const row = must(
    analyses.budgetExecution.find(item => item.year === year),
    `budgetExecution ${year}`
  );
  return row.categories.filter(item => (code === null ? item.code !== SPENDING_EXCLUDED : item.code === code)).reduce((sum, item) => sum + item[field], 0);
}

const AUTHORISED = sumSpending(latestExecution.year, "definitive", null);
const PAID = sumSpending(latestExecution.year, "paidCompetence", null);

const PES_HEIGHT = FIRST_SCREEN.height;

// La scheda delle spese (anatomia comune D26): la risposta è il pagato nell'anno, con la nota della
// proporzione sotto; le altre cifre (legge di bilancio, autorizzato, arretrati) stanno nella riga di lettura.
function spendingCard(page: Page): Locator {
  return page.locator("#execution-summary #spese-finali");
}

function spendingAnswerFigure(page: Page): Locator {
  return spendingCard(page).locator(".playground-answer b").first();
}

function spendingAnswerNote(page: Page): Locator {
  return spendingCard(page).locator(".playground-answer small").first();
}

check(run, "PES-01", "l'h1 è «Quanto era previsto e quanto è uscito davvero?»", async ({ open }) => {
  const page = await open("/previsto-e-speso");
  assert.equal((await firstScreen(page)).h1, "Quanto era previsto e quanto è uscito davvero?");
});

check(run, "PES-02", "la frase in grassetto dà autorizzato, pagato e rimasto sulla carta dell'ultimo anno, dai valori dello snapshot", async ({ open }) => {
  const page = await open("/previsto-e-speso");
  const answer = page.locator("#execution-answer");
  assert.equal(await answer.evaluate(element => element.tagName), "B", "la frase è in grassetto");
  const parts = new RegExp(
    `^Nel (\\d{4}) lo Stato aveva autorizzato ([\\d.,]+)${NBSP}mld${NBSP}€ di spese e nell’anno ne ha pagati ([\\d.,]+)${NBSP}mld${NBSP}€: ([\\d.,]+)${NBSP}mld${NBSP}€ sono rimasti sulla carta\\.$`
  ).exec(await textOf(answer));
  assert.notEqual(parts, null, `forma della frase: ${await textOf(answer)}`);
  const [, year, authorised, paid, unspent] = must(parts, "frase");
  assert.equal(Number(year), latestExecution.year, "l'anno è l'ultimo del rendiconto");
  assert.equal(`${authorised}${NBSP}mld${NBSP}€`, billions(AUTHORISED), "autorizzato = previsione definitiva delle spese finali");
  assert.equal(`${paid}${NBSP}mld${NBSP}€`, billions(PAID), "pagato = pagato di competenza delle spese finali");
  const expected = (AUTHORISED - PAID) / 1e9;
  assert.ok(
    Math.abs(figureOf(must(unspent, "rimasto")) - expected) <= 0.1 + 1e-9,
    `rimasto sulla carta ${String(unspent)} vs ${expected.toFixed(2)} (scarto ammesso 0,1)`
  );
});

check(
  run,
  "PES-03",
  "subito dopo la frase: «autorizzato» spiegato come previsione definitiva, somme e differenza dette calcoli del portale",
  async ({ open }) => {
    const page = await open("/previsto-e-speso");
    const paragraph = page.locator("#execution-answer").locator("xpath=..");
    const after = (await textOf(paragraph)).replace(await textOf(page.locator("#execution-answer")), "").trim();
    assert.match(after, /^Autorizzato vuol dire previsione definitiva/);
    assert.match(after, /Somme e differenza sono calcoli del portale\.$/);
  }
);

for (const lang of ["it", "en"] as const) {
  check(run, "PES-04", `a 390×844 (${lang}) si vedono titolo, frase e la prima cifra delle tessere, e nessun comando`, async ({ open }) => {
    const page = await open("/previsto-e-speso", { lang });
    const screen = await firstScreen(page);
    assert.ok(screen.h1InFirstScreen, "titolo nella prima schermata");
    assert.ok(screen.answerInFirstScreen, "frase nella prima schermata");
    const firstFigure = spendingAnswerFigure(page);
    assert.ok((await bottomOf(firstFigure)) <= PES_HEIGHT, "la prima cifra delle tessere sta nella prima schermata");
    const reachable = await page.locator("main").evaluate((main, height) => {
      return [...main.querySelectorAll('button, select, input:not([type="hidden"]), summary, [role="slider"]')]
        .filter(element => element.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
        .filter(element => element.getBoundingClientRect().top < height)
        .map(element => element.tagName.toLowerCase());
    }, PES_HEIGHT);
    assert.deepEqual(reachable, [], "nessun comando nella prima schermata");
  });
}

check(run, "PES-05", "«autorizzato» e «pagato» della frase sono quelli della tessera delle spese", async ({ open }) => {
  const page = await open("/previsto-e-speso");
  const card = spendingCard(page);
  const year = String(latestExecution.year);
  const cell = async (label: string): Promise<string> =>
    textOf(
      card
        .locator(".playground-answer > div, .playground-readout > div", { has: page.locator("span", { hasText: new RegExp(`^${label} · ${year}$`) }) })
        .locator("b")
    );
  const sentence = await textOf(page.locator("#execution-answer"));
  assert.ok(sentence.includes(`autorizzato ${await cell("Autorizzato")} di spese`), "autorizzato della frase = tessera");
  assert.ok(sentence.includes(`ne ha pagati ${await cell("Pagato nell’anno")}:`), "pagato della frase = tessera");
});

check(run, "PES-06", "la nota della tessera delle spese tiene la proporzione e non ripete l'importo rimasto sulla carta", async ({ open }) => {
  const page = await open("/previsto-e-speso");
  const note = await textOf(spendingAnswerNote(page));
  const share = (100 * (AUTHORISED - PAID)) / AUTHORISED;
  assert.ok(note.toLowerCase().startsWith(`su 100 euro autorizzati, ${num(share, 1)} non sono stati pagati nell’anno`), note);
  const unspentShown = billions(Math.round((AUTHORISED - PAID) / 1e8) * 1e8);
  assert.ok(!note.includes(unspentShown) && !note.includes("mld"), `la nota non ripete l'importo: ${note}`);
});

async function chooseControl(page: Page, control: "mode" | "year" | "category", value: string): Promise<void> {
  await page.locator(`#playground-controls [data-control="${control}"]`).selectOption(value);
  await settle(page);
}

check(run, "PES-07", "scegliere spesa o entrate cambia il percorso: dal piano di partenza ai soldi davvero mossi per quell'ambito", async ({ open }) => {
  const page = await open("/previsto-e-speso");
  const stage = page.locator("#playground-stage");
  assert.match(await textOf(stage), /Previsione iniziale.*Previsione definitiva.*Pagato nell’anno/);
  await chooseControl(page, "mode", "entrate");
  const revenue = await textOf(stage);
  assert.match(revenue, /Previsione definitiva.*Accertato.*Riscosso.*Versato/);
  const row = latestRevenue.categories.filter(item => item.code !== REVENUE_EXCLUDED);
  const collected = row.reduce((sum, item) => sum + item.collected, 0);
  assert.ok(revenue.includes(billions(collected)), `il riscosso (${billions(collected)}) è nel percorso delle entrate`);
  await chooseControl(page, "mode", "spesa");
  assert.match(await textOf(stage), /Pagato nell’anno/, "tornando a «Spesa» il percorso torna quello della spesa");
});

check(run, "PES-08", "cambiare l'anno porta percorso e cifre a quell'anno", async ({ open }) => {
  const page = await open("/previsto-e-speso");
  const earlier = must(analyses.budgetExecution.at(-2), "analyses.budgetExecution").year;
  await chooseControl(page, "year", String(earlier));
  const stage = await textOf(page.locator("#playground-stage"));
  assert.ok(stage.includes(billions(sumSpending(earlier, "definitive", null))), "la previsione definitiva è quella dell'anno scelto");
  assert.ok(stage.includes(billions(sumSpending(earlier, "paidCompetence", null))), "il pagato è quello dell'anno scelto");
  assert.ok((await textOf(page.locator("#playground-readout"))).includes(`· ${String(earlier)}`), "il pannello dice l'anno scelto");
  assert.ok((await textOf(page.locator("[data-playground-answer]"))).includes(String(earlier)));
});

check(run, "PES-09", "cambiare la voce porta percorso e cifre a quella voce; la voce di partenza è il totale", async ({ open }) => {
  const page = await open("/previsto-e-speso");
  const category = page.locator('#playground-controls [data-control="category"]');
  assert.equal(await category.inputValue(), "total", "la voce di partenza è il totale");
  await chooseControl(page, "category", "9");
  const stage = await textOf(page.locator("#playground-stage"));
  assert.ok(stage.includes(billions(sumSpending(latestExecution.year, "definitive", "9"))), "la previsione definitiva è quella degli interessi");
  assert.ok(stage.includes(billions(sumSpending(latestExecution.year, "paidCompetence", "9"))), "il pagato è quello degli interessi");
  assert.ok(!stage.includes(billions(AUTHORISED)), "non è più il totale");
});

check(run, "PES-10", "ogni quota o differenza sotto il percorso porta «calcolo del portale»; dove la base è zero la quota è «n.d.»", async ({ open }) => {
  const page = await open("/previsto-e-speso");
  const foot = async (): Promise<string> =>
    `${await textOf(page.locator("#playground-readout"))} ${await textOf(page.locator("[data-playground-answer]"))} ${await textOf(page.locator("#playground-source"))}`;
  assert.match(await textOf(page.locator("[data-playground-answer]")), /calcolo del portale/);
  assert.match(await textOf(page.locator("#playground-readout")), /calcolo del portale/);
  assert.ok((await textOf(page.locator("#playground-source"))).includes("calcol"), "la fonte dice che quota e rimasto sono calcoli del portale");
  // Una voce e un anno con previsione definitiva a zero: la quota non può essere un numero.
  const zero = analyses.budgetExecution
    .flatMap(row => row.categories.map(item => ({ year: row.year, code: item.code, definitive: item.definitive })))
    .find(item => item.definitive === 0);
  if (zero === undefined) {
    // Nessuna base a zero nello snapshot di oggi: si prova solo che non esce mai NaN o Infinity.
    await chooseControl(page, "category", "13");
    assert.doesNotMatch(await foot(), BROKEN_WORDS);
    return;
  }
  await chooseControl(page, "year", String(zero.year));
  await chooseControl(page, "category", zero.code);
  assert.match(await textOf(page.locator("[data-playground-answer]")), /n\.d\./);
});

toConfirm(run, "PES-11", "i collegamenti «apri la pubblicazione» si aprono in una scheda nuova sulla pubblicazione BDAP", async ({ open, observe }) => {
  const page = await open("/previsto-e-speso");
  const links = page.locator("#execution-summary a[data-source-link]");
  observe("etichette", await links.allInnerTexts());
  assert.deepEqual(await links.allInnerTexts(), ["apri la pubblicazione sulle spese ↗", "apri la pubblicazione sulle entrate ↗"]);
  for (const link of await links.all()) {
    assert.equal(await link.getAttribute("target"), "_blank");
    assert.match(must(await link.getAttribute("href"), "href"), /^https:\/\/bdap-opendata\.rgs\.mef\.gov\.it\//);
  }
  const playground = page.locator("#playground-source a");
  assert.equal(await playground.getAttribute("target"), "_blank");
});

toConfirm(run, "PES-12", "«previsione definitiva», «impegni», «accertato» portano al vocabolario, e la parola esiste", async ({ open, observe }) => {
  const page = await open("/previsto-e-speso");
  const hrefs = await page.locator("#execution-summary a.term-link").evaluateAll(links => links.map(link => link.getAttribute("href") ?? ""));
  observe("collegamenti", hrefs);
  for (const word of ["previsione-definitiva", "impegno", "accertato"]) {
    assert.ok(hrefs.includes(`/vocabolario#${word}`), `manca il collegamento a #${word}`);
  }
  const glossary = await open("/vocabolario");
  for (const word of ["previsione-definitiva", "impegno", "accertato"]) {
    assert.equal(await glossary.locator(`[id="${word}"]`).count(), 1, `nel vocabolario non c'è #${word}`);
  }
});

check(run, "PES-13", "mai «ha speso» o «ha incassato» detti dell'autorizzato o del previsto", async ({ open }) => {
  for (const lang of ["it", "en"] as const) {
    const page = await open("/previsto-e-speso", { lang });
    const text = await pageText(page);
    assert.doesNotMatch(text, /\bha speso\b|\bha incassato\b|\bhas spent\b|\bhas collected\b|\bspent\b/i, `testo ${lang}`);
    assert.doesNotMatch(await textOf(page.locator("#execution-answer")), /ha speso/);
  }
});

check(run, "PES-14", "il rimasto sulla carta non è ripetuto in euro nella nota della tessera delle spese", async ({ open }) => {
  const page = await open("/previsto-e-speso");
  const answer = await textOf(page.locator("#execution-answer"));
  const unspent = must(/: ([\d.,]+)\smld\s€ sono rimasti/.exec(answer), "rimasto sulla carta")[1];
  const note = await textOf(spendingAnswerNote(page));
  assert.ok(!note.includes(must(unspent, "importo")), `la nota ripete ${String(unspent)}: ${note}`);
});

check(run, "PES-15", "in inglese a 390 px la cifra pagata sta sopra la piega", async ({ open }) => {
  const page = await open("/previsto-e-speso", { lang: "en" });
  await scrollToTop(page);
  const paid = spendingAnswerFigure(page);
  assert.ok((await paid.count()) > 0, "la cifra pagata c'è");
  assert.match(await textOf(spendingCard(page).locator(".playground-answer span").first()), /^Paid/, "la risposta della scheda è il pagato");
  assert.ok((await bottomOf(paid)) <= PES_HEIGHT, `la cifra pagata finisce a ${String(await bottomOf(paid))} px, sotto i ${String(PES_HEIGHT)}`);
});

// ─── /debito-pubblico ────────────────────────────────────────────────────────────────────────

const DEB_PATH = "/debito-pubblico";
const LATEST_INFLATION_YEAR = inflation.latestYear;
const INFLATION_START_YEAR = inflation.startYear;

function debtRow(year: number): DebtSnapshot["stock"][number] {
  return must(
    debt.stock.find(row => row.year === year),
    `debt.stock ${year}`
  );
}

// Quanto vale un euro di quell'anno in euro di oggi (indice ISTAT); null dove l'indice non arriva.
function revaluation(year: number): number | null {
  const base = inflation.index[String(LATEST_INFLATION_YEAR)];
  const at = inflation.index[String(year)];
  return base === undefined || at === undefined ? null : base / at;
}

function stockCard(page: Page): Locator {
  return page.locator("#debt-playground");
}

// «137,1%» come lo scrive il sito.
function percent(value: number): string {
  return `${num(value, 1)}%`;
}

// Sceglie un anno nella fila degli anni di una scheda: il pulsante se è fra gli ultimi tre, altrimenti «Tutti gli anni».
async function pickYear(page: Page, card: Locator, year: number): Promise<void> {
  const chip = card.locator(`.recent-years .year-chip[data-year="${year}"]`);
  if ((await chip.count()) > 0) {
    await chip.click();
  } else {
    await card.locator("[data-all-years]").click();
    await card.locator(`.year-picker:visible .year-chip[data-year="${year}"]`).click();
  }
  await settle(page);
}

// La cifra grande di una scheda: il testo di .playground-answer (anno, cifra, nota), a righe.
async function bigFigure(card: Locator): Promise<readonly string[]> {
  const raw = await card.locator("[data-playground-answer]").first().innerText();
  return raw
    .split("\n")
    .map(line => line.trim())
    .filter(line => line !== "");
}

async function clickChart(page: Page, chart: Locator, fractionX: number, fractionY = 0.5): Promise<void> {
  await chart.scrollIntoViewIfNeeded();
  const box = must(await chart.boundingBox(), "il riquadro del grafico");
  await page.mouse.click(box.x + box.width * fractionX, box.y + box.height * fractionY);
  await settle(page);
}

async function dragChart(page: Page, chart: Locator, fromX: number, toX: number): Promise<void> {
  await chart.scrollIntoViewIfNeeded();
  const box = must(await chart.boundingBox(), "il riquadro del grafico");
  const y = box.y + box.height * 0.5;
  await page.mouse.move(box.x + box.width * fromX, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * ((fromX + toX) / 2), y, { steps: 8 });
  await page.mouse.move(box.x + box.width * toX, y, { steps: 8 });
  await page.mouse.up();
  await settle(page);
}

check(run, "DEB-01", "l'h1 è «Quanto debito abbiamo e chi lo possiede?»", async ({ open }) => {
  const page = await open(DEB_PATH);
  assert.equal((await firstScreen(page)).h1, "Quanto debito abbiamo e chi lo possiede?");
});

check(
  run,
  "DEB-02",
  "la prima frase dà l'importo e poi la quota sul PIL dell'ultimo anno, come pubblicata anche con «In euro di oggi» acceso",
  async ({ open }) => {
    const expected = `A fine ${LATEST_DEBT.year} il debito pubblico italiano vale ${billions(LATEST_DEBT.euro)}, il ${percent(LATEST_DEBT.gdpShare)} del PIL.`;
    const plain = await open(DEB_PATH);
    assert.equal(await textOf(plain.locator("#debito-intro-answer")), expected);
    const revalued = await open(`${DEB_PATH}?euro=oggi`);
    assert.equal((await revalued.locator('.euro-switch[data-euro-state="real"]').count()) > 0, true, "la pagina si apre in euro di oggi");
    assert.equal(await textOf(revalued.locator("#debito-intro-answer")), expected, "la frase resta come pubblicata");
  }
);

check(run, "DEB-03", "subito dopo la frase il PIL è spiegato fra parentesi («prodotto interno lordo»)", async ({ open }) => {
  const page = await open(DEB_PATH);
  const paragraph = page.locator("#debito-intro-answer").locator("xpath=..");
  const text = await textOf(paragraph);
  const after = text.slice(text.indexOf("del PIL.") + "del PIL.".length).trim();
  assert.match(after, /^Il PIL \(prodotto interno lordo\)/);
});

check(
  run,
  "DEB-04",
  "a 390×844 si vedono h1, frase e il grafico dello stock tutto intero; la fila degli anni viene dopo, e prima di lei nessun comando tranne il grafico",
  async ({ open }) => {
    const page = await open(DEB_PATH);
    const screen = await firstScreen(page);
    assert.ok(screen.h1InFirstScreen && screen.answerInFirstScreen, "titolo e frase nella prima schermata");
    const chart = page.locator("#debt-playground-stage .stage-echart");
    const box = must(await chart.boundingBox(), "il grafico");
    assert.ok(
      box.y >= 0 && box.y + box.height <= FIRST_SCREEN.height,
      `il grafico sta tutto nella prima schermata (da ${Math.round(box.y)} a ${Math.round(box.y + box.height)} px)`
    );
    const years = must(await page.locator("#debt-playground-stage .timeline-controls").boundingBox(), "la fila degli anni");
    assert.ok(years.y >= box.y + box.height - 1, "la fila degli anni viene dopo il grafico");
    const before = await page.locator("main").evaluate((main, limit) => {
      return [...main.querySelectorAll('button, select, input:not([type="hidden"]), summary, [role="slider"]')]
        .filter(element => element.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
        .filter(element => element.getBoundingClientRect().top < limit)
        .map(element => element.getAttribute("role") ?? element.tagName.toLowerCase());
    }, years.y);
    assert.deepEqual(before, ["slider"], "prima della fila degli anni c'è solo il grafico");
  }
);

check(run, "DEB-05", "in ordine: stock, interessi, detentori, due dettagli chiusi, confronto europeo, poi «Continua» e le altre domande", async ({ open }) => {
  const page = await open(DEB_PATH);
  const order = [
    "#debt-playground",
    "#debt-interest",
    "#debt-holders",
    "#debt-instruments-detail",
    "#debt-maturity-detail",
    "#confronto-europeo",
    ".next-chapter",
    ".related-questions"
  ];
  const absolute = await page.evaluate(
    selectors => selectors.map(selector => ([...document.querySelectorAll(selector)].at(-1)?.getBoundingClientRect().top ?? Number.NaN) + window.scrollY),
    order
  );
  for (let index = 1; index < absolute.length; index += 1) {
    assert.ok(
      must(absolute[index], "posizione") > must(absolute[index - 1], "posizione"),
      `${must(order[index], "selettore")} deve venire dopo ${must(order[index - 1], "selettore")}`
    );
  }
  for (const id of ["#debt-instruments-detail", "#debt-maturity-detail"]) {
    assert.equal(await page.locator(id).evaluate(details => details instanceof HTMLDetailsElement && details.open), false, `${id} parte chiuso`);
  }
  assert.equal(await textOf(page.locator("#debt-instruments-detail > summary")), "In che forma è il debito: titoli, prestiti, depositi");
  assert.equal(await textOf(page.locator("#debt-maturity-detail > summary")), "Con quale durata è emesso il debito");
  assert.equal(await textOf(page.locator("#confronto-europeo h2").first()), "Siamo davvero i più indebitati d’Europa?");
  assert.equal(await textOf(page.locator("#debt-interest h2")), "Quanto ci costano gli interessi?");
  assert.equal(await textOf(page.locator("#debt-holders h2")), "Chi possiede il debito pubblico italiano?");
});

check(run, "DEB-06", "«In euro» e «In % del PIL» cambiano grafico e cifra grande; sotto la cifra c'è l'altra misura dello stesso anno", async ({ open }) => {
  const page = await open(DEB_PATH, { width: 1280, height: HEIGHTS[1280] });
  const card = stockCard(page);
  const chart = card.locator(".stage-echart");
  assert.equal(await card.locator('[data-stage-value="gdpShare"]').getAttribute("aria-pressed"), "true", "la misura di partenza è la quota");
  assert.equal(await chart.getAttribute("aria-valuetext"), `${LATEST_DEBT.year}: ${percent(LATEST_DEBT.gdpShare)}`);
  assert.deepEqual((await bigFigure(card)).slice(0, 2), [String(LATEST_DEBT.year), percent(LATEST_DEBT.gdpShare)]);
  assert.ok((await textOf(card.locator("#debt-playground-readout"))).startsWith(`In euro ${billions(LATEST_DEBT.euro)}`), "sotto c'è la misura in euro");
  await card.locator('[data-stage-value="euro"]').click();
  await settle(page);
  assert.equal(await card.locator('[data-stage-value="euro"]').getAttribute("aria-pressed"), "true");
  assert.equal(await chart.getAttribute("aria-valuetext"), `${LATEST_DEBT.year}: ${billions(LATEST_DEBT.euro)}`);
  assert.deepEqual((await bigFigure(card)).slice(0, 2), [String(LATEST_DEBT.year), billions(LATEST_DEBT.euro)]);
  assert.ok((await textOf(card.locator("#debt-playground-readout"))).startsWith(`In % del PIL ${percent(LATEST_DEBT.gdpShare)}`), "sotto c'è la quota");
  await card.locator('[data-stage-value="gdpShare"]').click();
  await settle(page);
  assert.equal(
    await chart.getAttribute("aria-valuetext"),
    `${LATEST_DEBT.year}: ${percent(LATEST_DEBT.gdpShare)}`,
    "tornando alla quota il grafico torna com'era"
  );
});

check(run, "DEB-07", "scegliere un anno dalla fila degli anni, dal grafico o dalla tastiera porta la cifra grande a quell'anno", async ({ open }) => {
  const page = await open(DEB_PATH, { width: 1280, height: HEIGHTS[1280] });
  const card = stockCard(page);
  const chart = card.locator(".stage-echart");
  await card.locator('.recent-years .year-chip[data-year="2023"]').click();
  await settle(page);
  assert.deepEqual((await bigFigure(card)).slice(0, 2), ["2023", percent(debtRow(2023).gdpShare)], "fila degli anni");
  assert.equal(await card.locator('.recent-years .year-chip[data-year="2023"]').getAttribute("aria-pressed"), "true");
  await pickYear(page, card, 2000);
  assert.deepEqual((await bigFigure(card)).slice(0, 2), ["2000", percent(debtRow(2000).gdpShare)], "elenco di tutti gli anni");
  assert.equal(await card.locator("[data-all-years]").getAttribute("aria-label"), "Tutti gli anni, scelto il 2000");
  await clickChart(page, chart, 0.5);
  const clicked = must(/^(\d{4}): /.exec(must(await chart.getAttribute("aria-valuetext"), "aria-valuetext")), "anno")[1];
  assert.deepEqual((await bigFigure(card)).slice(0, 2), [must(clicked, "anno"), percent(debtRow(Number(clicked)).gdpShare)], "clic sul grafico");
  await chart.focus();
  await page.keyboard.press("ArrowLeft");
  await settle(page);
  assert.equal((await bigFigure(card))[0], String(Number(clicked) - 1), "freccia sinistra: un anno prima");
  await page.keyboard.press("ArrowRight");
  await settle(page);
  assert.equal((await bigFigure(card))[0], clicked, "freccia destra: un anno dopo");
});

check(
  run,
  "DEB-07",
  "trascinare da un anno a un altro apre il confronto, Maiusc+frecce lo allargano, Esc lo chiude; «Confronta due anni» ha i menu Da e A",
  async ({ open }) => {
    const page = await open(DEB_PATH, { width: 1280, height: HEIGHTS[1280] });
    const card = stockCard(page);
    const chart = card.locator(".stage-echart");
    const panel = card.locator(".timeline-compare");
    await dragChart(page, chart, 0.2, 0.7);
    assert.equal(await panel.isVisible(), true, "il pannello del confronto compare");
    const text = await textOf(panel);
    const range = must(/^(\d{4}) → (\d{4})/.exec(text), `«anno → anno» in «${text}»`);
    const from = Number(range[1]);
    const to = Number(range[2]);
    const points = (to === from ? 0 : debtRow(to).gdpShare - debtRow(from).gdpShare).toFixed(1).replace(".", ",").replace("-", MINUS);
    assert.ok(
      text.includes(`${Number(points.replace(MINUS, "-").replace(",", ".")) > 0 ? "+" : ""}${points}`) || text.includes(points),
      `la differenza in punti (${points}) è nel pannello: ${text}`
    );
    await chart.focus();
    await page.keyboard.press("Shift+ArrowRight");
    await settle(page);
    assert.notEqual(await textOf(panel), text, "Maiusc+freccia cambia l'intervallo");
    await page.keyboard.press("Escape");
    await settle(page);
    assert.equal(await panel.isVisible(), false, "Esc chiude il confronto");
    await card.locator("[data-compare-start]").click();
    await settle(page);
    assert.equal(await card.locator("[data-compare-from]").isVisible(), true, "compare il menu Da");
    assert.equal(await card.locator("[data-compare-to]").isVisible(), true, "compare il menu A");
    assert.equal(await panel.isVisible(), true, "il confronto parte");
    await card.locator("[data-compare-exit]").click();
    await settle(page);
    assert.equal(await panel.isVisible(), false, "«Esci dal confronto» lo toglie");
  }
);

check(run, "DEB-07", "a 390 px la finestra «Tutti gli anni» sceglie un anno e la misura «In euro» segue", async ({ open }) => {
  const page = await open(DEB_PATH);
  const card = stockCard(page);
  await card.locator('[data-stage-value="euro"]').click();
  await pickYear(page, card, 2000);
  assert.deepEqual((await bigFigure(card)).slice(0, 2), ["2000", billions(debtRow(2000).euro)]);
  assert.equal(await card.locator("[data-all-years]").getAttribute("aria-label"), "Tutti gli anni, scelto il 2000");
  await card.locator('[data-stage-value="gdpShare"]').click();
  await settle(page);
  assert.deepEqual((await bigFigure(card)).slice(0, 2), ["2000", percent(debtRow(2000).gdpShare)], "l'anno scelto resta cambiando misura");
});

check(run, "DEB-08", "in «In % del PIL» al posto di «In euro di oggi» c'è la riga che dice perché una quota non cambia con l'inflazione", async ({ open }) => {
  const page = await open(DEB_PATH);
  const card = stockCard(page);
  assert.equal(await card.locator('[data-stage-value="gdpShare"]').getAttribute("aria-pressed"), "true");
  assert.equal(await card.locator(".euro-switch").count(), 0, "nessun interruttore «In euro di oggi»");
  assert.equal(await textOf(card.locator("#debt-playground-euro")), "Una quota non cambia con l’inflazione: questa scheda resta uguale.");
});

async function openRealStock(open: (path: string, options?: OpenOptions) => Promise<Page>): Promise<{ page: Page; card: Locator }> {
  const page = await open(DEB_PATH, { width: 1280, height: HEIGHTS[1280] });
  const card = stockCard(page);
  await card.locator('[data-stage-value="euro"]').click();
  await settle(page);
  await toggleEuroSwitch(card.locator(".euro-switch"));
  await settle(page);
  assert.equal(await euroSwitchChecked(card.locator(".euro-switch")), "true", "«In euro di oggi» acceso");
  return { page, card };
}

check(
  run,
  "DEB-09",
  "in «In euro» con «In euro di oggi» gli anni prima dell'indice ISTAT restano disegnati e tratteggiati; sotto la cifra rivalutata c'è quella pubblicata",
  async ({ open }) => {
    const { page, card } = await openRealStock(open);
    const chart = card.locator(".stage-echart");
    assert.ok(INFLATION_START_YEAR > debt.coverage.startYear, "lo snapshot ha anni prima dell'indice");
    assert.ok((await chart.locator("svg path[stroke-dasharray]").count()) > 0, "c'è un tratto tratteggiato");
    assert.equal(
      await card.locator(".timeline-controls").getAttribute("data-years"),
      debt.stock.map(row => row.year).join(","),
      "tutti gli anni pubblicati restano"
    );
    await clickChart(page, chart, 0.12);
    assert.match(
      must(await chart.getAttribute("aria-valuetext"), "aria-valuetext"),
      new RegExp(`^${String(debt.coverage.startYear)}|^199\\d`),
      "un anno senza indice si sceglie ancora"
    );
    await pickYear(page, card, 2015);
    const nominal = debtRow(2015).euro;
    const factor = must(revaluation(2015), "fattore 2015");
    const big = await bigFigure(card);
    assert.equal(big[1], billions(nominal * factor), "la cifra grande è rivalutata");
    assert.ok((await textOf(card)).includes(`Come pubblicato: ${billions(nominal)}`), "sotto c'è la cifra come pubblicata");
  }
);

check(run, "DEB-10", "con «In euro di oggi» acceso il 2000 resta in euro come pubblicati, e lo dice", async ({ open }) => {
  const { page, card } = await openRealStock(open);
  await pickYear(page, card, 2000);
  const big = await bigFigure(card);
  assert.equal(big[0], "2000");
  assert.equal(big[1], billions(debtRow(2000).euro), "la cifra è quella pubblicata");
  assert.match(await textOf(card), /euro come pubblicati: l’indice ISTAT dei prezzi non copre il 2000/);
});

check(run, "DEB-11", "con «In euro di oggi» acceso confrontare il 2000 con un anno coperto: il confronto è rifiutato", async ({ open }) => {
  const { page, card } = await openRealStock(open);
  await card.locator("[data-compare-start]").click();
  await settle(page);
  await card.locator("[data-compare-from]").selectOption("2000");
  await card.locator("[data-compare-to]").selectOption("2010");
  await settle(page);
  const text = await textOf(card.locator(".timeline-compare"));
  assert.match(text, /^2000 → 2010/);
  assert.match(text, /fra due basi diverse la differenza non si calcola/);
  assert.match(text, /Scegli due anni coperti dall’indice ISTAT dei prezzi, oppure torna a «Come pubblicato»\./);
});

check(
  run,
  "DEB-12",
  "nella scheda degli interessi: fila degli anni, «In euro di oggi» e, con la rivalutazione accesa, la cifra pubblicata sotto quella rivalutata",
  async ({ open }) => {
    const page = await open(DEB_PATH, { width: 1280, height: HEIGHTS[1280] });
    const card = page.locator("#debt-interest");
    assert.ok((await card.locator(".recent-years .year-chip").count()) >= 3, "la fila degli anni c'è");
    await toggleEuroSwitch(card.locator(".euro-switch"));
    await settle(page);
    assert.equal(await euroSwitchChecked(card.locator(".euro-switch")), "true");
    await card.locator('.recent-years .year-chip[data-year="2023"]').click();
    await settle(page);
    const row = must(
      stateAccount.series.find(item => item.year === 2023),
      "state-account 2023"
    );
    const nominal = row.actual.interestSpending;
    const factor = must(revaluation(2023), "fattore 2023");
    // La scheda degli interessi ha l'anatomia comune (D26): la cifra grande sta in [data-playground-answer].
    const big = await bigFigure(card);
    assert.deepEqual(big.slice(0, 2), ["Interessi, 2023", billions(nominal * factor)], `la cifra rivalutata ${billions(nominal * factor)} è la cifra grande`);
    assert.ok((await textOf(card.locator("[data-playground-answer]"))).includes(`Come pubblicato: ${billions(nominal)}`), "la cifra come pubblicata sta sotto");
    await dragChart(page, card.locator(".stage-echart"), 0.3, 0.8);
    assert.equal(await card.locator(".timeline-compare").isVisible(), true, "il trascinamento apre il confronto");
  }
);

toConfirm(
  run,
  "DEB-13",
  "«In % delle spese finali» dà la quota (calcolo del portale); il saldo primario resta in euro, detto a parole",
  async ({ open, observe }) => {
    const page = await open(DEB_PATH, { width: 1280, height: HEIGHTS[1280] });
    const card = page.locator("#debt-interest");
    const latest = must(stateAccount.series.at(-1), "state-account").actual;
    const share = (100 * latest.interestSpending) / latest.finalSpending;
    const primary = latest.primaryBalance;
    const primaryText = `${primary < 0 ? "In rosso di" : "In attivo di"} ${billions(Math.abs(primary))}`;
    // Cifra grande e riga di lettura dell'anatomia comune (D26): la quota sta nella risposta, il saldo primario sotto.
    const value = card.locator("[data-playground-answer], .playground-readout");
    const all = async (): Promise<string> => (await value.allInnerTexts()).map(normalizeText).join(" ");
    assert.ok((await all()).includes(billions(latest.interestSpending)), "in euro la cifra è l'importo");
    await card.locator('[data-stage-key="unit"][data-stage-value="share"]').click();
    await settle(page);
    const shown = await all();
    observe("cifra in quota", shown);
    assert.ok(shown.includes(percent(share)), `la quota ${percent(share)} è nella scheda: ${shown}`);
    assert.ok(shown.includes(billions(latest.interestSpending)), "l'importo resta nella nota");
    assert.ok(shown.includes(primaryText), `il saldo primario resta in euro, in parole: «${primaryText}»`);
    assert.match(await textOf(card), /calcolo del portale|calcoli del portale/);
    await card.locator('[data-stage-key="unit"][data-stage-value="euro"]').click();
    await settle(page);
    const back = await all();
    assert.ok(back.includes(billions(latest.interestSpending)) && back.includes(primaryText), `«In euro» torna agli importi: ${back}`);
  }
);

// L'etichetta e i valori di una voce della legenda dei detentori, e la cifra grande che deve diventare.
async function legendEntry(card: Locator, key: string): Promise<{ label: string; button: Locator }> {
  const button = card.locator(`[data-stage-key="slice"][data-stage-value="${key}"]`);
  return { label: must(await button.locator("b").textContent(), `etichetta di ${key}`), button };
}

const HOLDERS_LATEST = must(debt.holders.at(-1), "debt.holders");
const HOLDER_KEYS = ["restOfWorld", "otherBanks", "centralBank", "householdsOther", "otherFinancial", "nonFinancialCorp"] as const;

check(
  run,
  "DEB-14",
  "toccare una barra dei detentori, o il suo pulsante sotto il grafico, porta la cifra grande alla voce con i suoi euro",
  async ({ open }) => {
    const page = await open(DEB_PATH, { width: 1280, height: HEIGHTS[1280] });
    const card = page.locator("#debt-holders");
    const total = debtRow(HOLDERS_LATEST.year).euro;
    for (const key of HOLDER_KEYS) {
      const { label, button } = await legendEntry(card, key);
      await button.click();
      await settle(page);
      const big = await bigFigure(card);
      const value = HOLDERS_LATEST[key];
      assert.equal(big[0], `${label}, ${HOLDERS_LATEST.year}`, key);
      assert.equal(big[1], percent((100 * value) / total), `${key}: quota`);
      assert.ok(
        big[2]?.startsWith(`${billions(value)} su ${billions(total)}`),
        `${key}: «${String(big[2])}» deve cominciare con «${billions(value)} su ${billions(total)}»`
      );
      assert.equal(await button.getAttribute("aria-pressed"), "true");
    }
    // Una barra del grafico, non il suo pulsante.
    const chart = card.locator(".stage-echart");
    const before = await card.locator('[data-stage-key="slice"][aria-pressed="true"]').getAttribute("data-stage-value");
    await clickChart(page, chart, 0.3, 0.15);
    const after = await card.locator('[data-stage-key="slice"][aria-pressed="true"]').getAttribute("data-stage-value");
    assert.notEqual(after, before, "toccare un'altra barra sceglie un'altra voce");
    const { label } = await legendEntry(card, must(after, "voce scelta"));
    assert.equal((await bigFigure(card))[0], `${label}, ${HOLDERS_LATEST.year}`, "la cifra grande è la voce toccata");
  }
);

check(run, "DEB-15", "con una voce scelta, cambiare anno lascia la voce quella scelta", async ({ open }) => {
  const page = await open(DEB_PATH, { width: 1280, height: HEIGHTS[1280] });
  const card = page.locator("#debt-holders");
  const { label, button } = await legendEntry(card, "householdsOther");
  await button.click();
  await settle(page);
  await card.locator('.recent-years .year-chip[data-year="2023"]').click();
  await settle(page);
  assert.equal(await button.getAttribute("aria-pressed"), "true", "la voce resta scelta");
  const big = await bigFigure(card);
  assert.equal(big[0], `${label}, 2023`);
  assert.equal(
    big[1],
    percent(
      (100 *
        must(
          debt.holders.find(row => row.year === 2023),
          "holders 2023"
        ).householdsOther) /
        debtRow(2023).euro
    )
  );
});

for (const scene of ["instruments", "maturity"] as const) {
  check(run, "DEB-16", `aprire il dettaglio «${scene}» disegna la scheda alla larghezza giusta e la fa funzionare come i detentori`, async ({ open }) => {
    const page = await open(DEB_PATH, { width: 1280, height: HEIGHTS[1280] });
    const details = page.locator(`#debt-${scene}-detail`);
    await details.locator("> summary").click();
    await settle(page);
    const card = page.locator(`#debt-${scene}`);
    assert.equal(await card.isVisible(), true, "la scheda si vede");
    const chart = card.locator(".stage-echart");
    const box = must(await chart.boundingBox(), "il grafico");
    assert.ok(box.width > 200 && box.height > 100, `il grafico non è a larghezza zero (${box.width}×${box.height})`);
    assert.ok((await chart.locator("svg path, svg rect").count()) > 0, "il grafico ha segni disegnati");
    const buttons = card.locator('[data-stage-key="slice"]');
    const count = await buttons.count();
    assert.ok(count >= 3, "ci sono le voci");
    const second = buttons.nth(1);
    const label = must(await second.locator("b").textContent(), "etichetta");
    await second.click();
    await settle(page);
    assert.equal(await second.getAttribute("aria-pressed"), "true");
    assert.ok((await bigFigure(card))[0]?.startsWith(label), "la cifra grande è la voce scelta");
    await card.locator('.recent-years .year-chip[data-year="2023"]').click();
    await settle(page);
    assert.equal(await second.getAttribute("aria-pressed"), "true", "la voce resta dopo il cambio di anno");
    assert.ok(must((await bigFigure(card))[0], "cifra").endsWith("2023"));
  });
}

// Lo scorrimento verso la scheda è morbido (html { scroll-behavior: smooth }) e dura più di un'attesa
// fissa: si aspetta che scrollY resti fermo per dieci fotogrammi di fila (al più 5 s).
async function waitForScrollEnd(page: Page): Promise<void> {
  await page.evaluate(
    async () =>
      new Promise<void>(resolve => {
        const started = performance.now();
        let last = window.scrollY;
        let still = 0;
        const tick = (): void => {
          still = window.scrollY === last ? still + 1 : 0;
          last = window.scrollY;
          if (still >= 10 || performance.now() - started > 5000) resolve();
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      })
  );
}

// DIFETTO NOTO [#39]: lo scorrimento verso la scheda parte una volta sola, prima che i grafici sopra
// prendano la loro altezza (lo scheletro riserva 60 px in meno per grafico a 1280 px), e la scheda si
// ferma circa 120 px sotto il punto giusto. Il difetto dipende dall'ordine di arrivo e non si presenta a
// ogni apertura: il controllo apre l'indirizzo quattro volte e vuole la scheda al suo posto ogni volta.
// Così il difetto noto non «sparisce» per caso, e il giorno in cui è corretto davvero il test lo dice.
const DEB_DEEP_LINK_TRIES = 4;

knownDefect(
  run,
  "DEB-17",
  "?scene=holders&anno=2021&voce=householdsOther scorre ai detentori con quell'anno e quella voce, a ogni apertura",
  async ({ open }) => {
    for (let attempt = 1; attempt <= DEB_DEEP_LINK_TRIES; attempt += 1) {
      const page = await open(`${DEB_PATH}?scene=holders&anno=2021&voce=householdsOther`, { width: 1280, height: HEIGHTS[1280] });
      const card = page.locator("#debt-holders");
      await page.waitForTimeout(300);
      await waitForScrollEnd(page);
      const top = await card.evaluate(element => element.getBoundingClientRect().top);
      assert.ok(Math.abs(top - 96) <= 24, `apertura ${attempt}: il bordo superiore della scheda sta a circa 96 px (è a ${Math.round(top)})`);
      const big = await bigFigure(card);
      assert.equal(big[0], `${must(await card.locator('[data-stage-key="slice"][data-stage-value="householdsOther"] b').textContent(), "etichetta")}, 2021`);
      assert.equal(
        await card.locator('.recent-years .year-chip[aria-pressed="true"], .year-picker .year-chip[aria-pressed="true"]').first().getAttribute("data-year"),
        "2021"
      );
      await page.context().close();
    }
  }
);

knownDefect(run, "DEB-17", "?scene=maturity apre il dettaglio della durata e la pagina ci scorre, a ogni apertura", async ({ open }) => {
  for (let attempt = 1; attempt <= DEB_DEEP_LINK_TRIES; attempt += 1) {
    const page = await open(`${DEB_PATH}?scene=maturity&anno=2022&voce=y10to30`, { width: 1280, height: HEIGHTS[1280] });
    await page.waitForTimeout(300);
    await waitForScrollEnd(page);
    assert.equal(
      await page.locator("#debt-maturity-detail").evaluate(details => details instanceof HTMLDetailsElement && details.open),
      true,
      "il dettaglio si apre"
    );
    const top = await page.locator("#debt-maturity").evaluate(element => element.getBoundingClientRect().top);
    assert.ok(Math.abs(top - 96) <= 24, `apertura ${attempt}: il bordo superiore della scheda sta a circa 96 px (è a ${Math.round(top)})`);
    assert.equal(await page.locator('#debt-maturity [data-stage-key="slice"][data-stage-value="y10to30"]').getAttribute("aria-pressed"), "true");
    await page.context().close();
  }
});

toConfirm(
  run,
  "DEB-18",
  "«Condividi» su una scheda porta l'indirizzo con lo stato, e aperto in una pagina nuova rifà la stessa vista; la scheda degli interessi ha «Condividi»",
  async ({ open, observe }) => {
    const page = await open(DEB_PATH, { width: 1280, height: HEIGHTS[1280], share: "clipboard" });
    const card = stockCard(page);
    await card.locator('[data-stage-value="euro"]').click();
    await pickYear(page, card, 2020);
    await card.locator(".playground-share").click();
    await page.waitForTimeout(300);
    const [shared] = await sharedUrls(page);
    assert.ok(shared !== undefined, "l'indirizzo è stato copiato");
    const url = new URL(shared);
    observe("indirizzo condiviso", shared);
    assert.equal(url.searchParams.get("scene"), "stock");
    assert.equal(url.searchParams.get("misura"), "euro");
    assert.equal(url.searchParams.get("anno"), "2020");
    const reopened = await open(`${url.pathname}${url.search}`, { width: 1280, height: HEIGHTS[1280] });
    const twin = stockCard(reopened);
    assert.deepEqual((await bigFigure(twin)).slice(0, 2), ["2020", billions(debtRow(2020).euro)]);
    assert.equal(await twin.locator('[data-stage-value="euro"]').getAttribute("aria-pressed"), "true");
    observe("«Condividi» nella scheda degli interessi", (await page.locator("#debt-interest .playground-share").count()) > 0);
    assert.ok((await page.locator("#debt-interest .playground-share").count()) > 0, "la scheda degli interessi ha «Condividi»");
  }
);

check(run, "DEB-19", "su una pagina appena aperta premere EN non porta parametri e lascia la pagina inglese in cima", async ({ open }) => {
  const page = await open(DEB_PATH);
  await page.locator('.lang-toggle a[hreflang="en"]').click();
  await page.waitForURL(url => url.pathname === "/en/debito-pubblico");
  await waitForData(page);
  const url = new URL(page.url());
  assert.equal(url.search, "", "nessun parametro nell'indirizzo");
  assert.ok(!url.search.includes("scene=stock") && !url.search.includes("misura=gdpShare"));
  assert.equal(await page.evaluate(() => window.scrollY), 0, "la pagina inglese è in cima");
});

check(
  run,
  "DEB-20",
  "il riquadro europeo ha anno e misura, niente menu «Che cosa confrontiamo», la classifica si apre intera, la serie storica ha i suoi paesi",
  async ({ open }) => {
    const page = await open(DEB_PATH, { width: 1280, height: HEIGHTS[1280] });
    const europe = page.locator('[data-europe="debt"]');
    await europe.scrollIntoViewIfNeeded();
    assert.equal(await europe.getByText("Che cosa confrontiamo").count(), 0, "nessun menu «Che cosa confrontiamo»");
    assert.equal(await europe.locator('select[data-control="year"]').count(), 1, "il menu dell'anno");
    assert.ok((await europe.locator("[data-europe-unit]:visible").count()) >= 2, "le pillole della misura");
    const expand = europe.locator("[data-expand]");
    assert.equal(await expand.getAttribute("aria-expanded"), "false");
    await expand.click();
    await settle(page);
    assert.equal(await expand.getAttribute("aria-expanded"), "true", "la classifica si apre intera");
    const years = europe.locator('select[data-control="year"] option');
    const earlier = must(await years.nth(3).getAttribute("value"), "anno");
    await europe.locator('select[data-control="year"]').selectOption(earlier);
    await settle(page);
    assert.match(await textOf(europe.locator("[data-answer]")), new RegExp(earlier), "la risposta segue l'anno scelto");
    assert.match(await textOf(europe.locator("[data-ranking-subject]")), new RegExp(earlier));
    await europe.locator("[data-europe-unit='perCapita']").click();
    await settle(page);
    assert.match(await textOf(europe.locator("[data-ranking-subject]")), /abitante/, "la misura segue");
    assert.ok((await europe.locator(".europe-country-picker").count()) > 0, "la serie storica ha il suo elenco di paesi");
    assert.match(await textOf(europe.locator("[data-history-selection]")), /paesi/);
  }
);

check(run, "DEB-21", "nel riquadro europeo la pillola «% della spesa» non c'è e la nota dice perché", async ({ open }) => {
  const page = await open(DEB_PATH, { width: 1280, height: HEIGHTS[1280] });
  const europe = page.locator('[data-europe="debt"]');
  assert.equal(await europe.locator('[data-europe-unit="spending"]').isVisible(), false, "la pillola non si vede");
  assert.equal(await europe.locator('[data-europe-unit="gdp"]').isVisible(), true);
  assert.match(await textOf(europe.locator("[data-share-help]")), /la % della spesa non si applica/);
});

check(run, "DEB-22", "niente «Come pubblicato / Rivalutato a oggi» in cima, niente mazzo di schede, niente «Una domanda alla volta»", async ({ open }) => {
  const page = await open(DEB_PATH);
  assert.equal(await page.locator("#value-mode-switch, [data-value-mode]").count(), 0, "il comando della home non c'è");
  // «Come pubblicato / Rivalutato a oggi» è la parola unica del commutatore di scheda (D36): può stare
  // dentro le schede in euro, non in cima alla pagina né fuori da una scheda.
  assert.doesNotMatch(await textOf(page.locator("#debito > .section-heading")), /Come pubblicato|Rivalutato a oggi/, "niente commutatore in cima");
  const loose = await page.locator("main .euro-switch").evaluateAll(list => list.filter(element => element.closest(".analysis-playground") === null).length);
  assert.equal(loose, 0, "ogni commutatore sta dentro una scheda");
  const text = await pageText(page);
  assert.doesNotMatch(text, /Una domanda alla volta/);
  assert.equal(await page.locator("main .analysis-deck, main [data-scene-deck], main .scene-tabs, main [role='tablist']").count(), 0, "nessun mazzo di schede");
});

check(run, "DEB-23", "la prima frase apre con l'importo e la quota sul PIL, mai con un rapporto o una differenza", async ({ open }) => {
  const page = await open(DEB_PATH);
  const sentence = await textOf(page.locator("#debito-intro-answer"));
  assert.match(sentence, /^A fine \d{4} il debito pubblico italiano vale [\d.]+,\d\smld\s€, il [\d.]+,\d% del PIL\.$/);
  assert.doesNotMatch(sentence, /punti|sotto il|\+\d/);
});

check(run, "DEB-24", "con «In euro di oggi» acceso gli anni pubblicati restano tutti nel grafico", async ({ open }) => {
  const { card } = await openRealStock(open);
  const years = debt.stock.map(row => row.year);
  assert.equal(await card.locator(".timeline-controls").getAttribute("data-years"), years.join(","), "la fila degli anni ha tutti gli anni");
  const options = await card.locator("[data-compare-from] option").evaluateAll(list => list.map(option => option.getAttribute("value") ?? ""));
  assert.deepEqual(options.map(Number), years, "il confronto offre tutti gli anni pubblicati");
  assert.match(
    must(await card.locator(".stage-echart").getAttribute("aria-label"), "aria-label"),
    new RegExp(`dal ${String(years[0])} al ${String(years.at(-1))}`)
  );
});

check(run, "DEB-25", "toccando una barra dei detentori la cifra grande non resta sul totale dell'anno", async ({ open }) => {
  const page = await open(DEB_PATH, { width: 1280, height: HEIGHTS[1280] });
  const card = page.locator("#debt-holders");
  await clickChart(page, card.locator(".stage-echart"), 0.3, 0.65);
  const big = await bigFigure(card);
  assert.notEqual(big[1], "100%");
  assert.ok(!big.includes(billions(debtRow(HOLDERS_LATEST.year).euro)), "la cifra grande non è il totale dell'anno");
  assert.ok(must(big[0], "etichetta").includes(","), "la cifra grande porta il nome della voce toccata");
});

// ─── Home (/) ────────────────────────────────────────────────────────────────────────────────

const LATEST_ACCOUNT = must(
  stateAccount.series.find(row => row.year === stateAccount.coverage.latestActualYear),
  "state-account: l'ultimo anno del rendiconto"
);

function accountRow(year: number): StateAccountSnapshot["series"][number] {
  return must(
    stateAccount.series.find(row => row.year === year),
    `state-account ${year}`
  );
}

// La frase del conto, come la scrive il codice per un anno; con real=true gli importi sono in euro di oggi.
function accountSentence(year: number, factor = 1): string {
  const actual = accountRow(year).actual;
  return `Nel ${year} il bilancio dello Stato autorizzava ${billions(actual.finalSpending * factor)} di spese a fronte di ${billions(actual.finalRevenue * factor)} di entrate previste.`;
}

const CAROUSEL_PAGES = ["/debito-pubblico", "/pensioni", "/lavoro", "/ricchezza", "/redditi"] as const;
const HOME_PHONE = { width: 390, height: HEIGHTS[390] } as const;
const HOME_DESKTOP = { width: 1280, height: HEIGHTS[1280] } as const;

async function counterText(page: Page): Promise<string> {
  return textOf(page.locator("[data-question-counter]"));
}

async function waitForCounter(page: Page, index: number): Promise<void> {
  await page.waitForFunction(
    expected => document.querySelector("[data-question-counter]")?.textContent.trim() === expected,
    `Domanda ${index} di ${CAROUSEL_PAGES.length}`,
    { timeout: 5000 }
  );
}

// Il comando che il browser ha in vista al momento (dentro la finestra, non nascosto).
interface ControlInView {
  readonly kind: string;
  readonly name: string;
}

async function controlsInFirstScreen(page: Page): Promise<readonly ControlInView[]> {
  return page.locator("main").evaluate(main => {
    return [...main.querySelectorAll('button, select, input:not([type="hidden"]), summary, [role="slider"]')]
      .filter(element => element.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
      .filter(element => {
        const rect = element.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 && rect.top < window.innerHeight && rect.right > 0 && rect.left < window.innerWidth;
      })
      .map(element => ({
        kind: element.classList[0] ?? element.tagName.toLowerCase(),
        name: element.getAttribute("aria-label") ?? element.textContent.trim()
      }));
  });
}

// D34: la home dice che cos'è il sito, con un h1 visibile e una riga sulle fonti sopra il carosello.
check(run, "HOME-01", "l'h1 «Come siamo messi?» si vede, e sotto una riga nomina le fonti ufficiali, sopra il carosello", async ({ open }) => {
  const page = await open("/");
  const h1 = page.locator("main h1");
  assert.equal(await h1.count(), 1, "un solo h1");
  assert.equal(await textOf(h1), "Come siamo messi?");
  const screen = await firstScreen(page);
  assert.equal(screen.h1Visible, true, "l'h1 si vede a schermo");
  assert.ok(screen.h1InFirstScreen, "l'h1 sta nella prima schermata");
  const lead = await textOf(page.locator(".hero .hero-lead"));
  for (const source of ["Ragioneria generale dello Stato", "ISTAT", "Eurostat", "Banca d’Italia"]) {
    assert.ok(lead.includes(source), `la riga delle fonti nomina ${source}: ${lead}`);
  }
  const order = await page.evaluate(() =>
    ["main h1", ".hero .hero-lead", "[data-question-carousel]"].map(selector => document.querySelector(selector)?.getBoundingClientRect().top ?? Number.NaN)
  );
  assert.ok(must(order[0], "h1") < must(order[1], "fonti") && must(order[1], "fonti") < must(order[2], "carosello"), `ordine: ${order.join(" < ")}`);
});

check(
  run,
  "HOME-02",
  "a 390×844 sotto titolo e fonti c'è il carosello: «Domanda 1 di 5», la prima scheda con la sua cifra, cinque punti; i comandi sono frecce e punti",
  async ({ open }) => {
    const page = await open("/", HOME_PHONE);
    await scrollToTop(page);
    assert.equal(await counterText(page), "Domanda 1 di 5");
    const slide = page.locator('.question-slide[data-slide="0"]');
    // I titoli delle schede sono h2, sotto l'h1 visibile della home (D34).
    assert.equal(await textOf(slide.locator("h2")), "Quanto debito abbiamo e chi lo possiede?");
    assert.equal(await textOf(slide.locator("[data-slide-value]")), billions(LATEST_DEBT.euro));
    assert.equal(
      await textOf(slide.locator("[data-slide-lead]")),
      `a fine ${LATEST_DEBT.year}: il ${Math.round(LATEST_DEBT.gdpShare)}% di quello che l’Italia produce in un anno.`
    );
    assert.ok((await bottomOf(slide.locator("[data-slide-lead]"))) <= FIRST_SCREEN.height, "la cifra e la sua frase stanno nella prima schermata");
    assert.equal(await page.locator("[data-question-dots] .question-dot").count(), 5, "cinque punti");
    const arrows = await page.locator(".question-steps").boundingBox();
    const slideBox = must(await slide.boundingBox(), "la prima scheda");
    assert.ok(must(arrows, "le frecce").y + must(arrows, "le frecce").height <= slideBox.y + 1, "le frecce stanno sopra la prima scheda");
    const controls = await controlsInFirstScreen(page);
    assert.deepEqual(
      controls.map(control => control.kind).sort(),
      ["question-dot", "question-dot", "question-dot", "question-dot", "question-dot", "question-step", "question-step"],
      `i comandi della prima schermata: ${controls.map(control => control.name).join(", ")}`
    );
  }
);

check(
  run,
  "HOME-03",
  "sotto il carosello la sezione del conto apre con la domanda del menu e la frase, prima dell'anno e della rivalutazione",
  async ({ open }) => {
    const page = await open("/", HOME_PHONE);
    const heading = page.locator("#conti .account-head h2");
    assert.equal(await heading.evaluate(element => element.tagName), "H2");
    assert.equal(await textOf(heading), "Da dove arrivano i soldi e dove finiscono?");
    assert.equal(await textOf(page.locator("[data-account-answer]")), accountSentence(LATEST_ACCOUNT.year));
    const order = await page.evaluate(() => {
      const top = (selector: string): number => (document.querySelector(selector)?.getBoundingClientRect().top ?? Number.NaN) + window.scrollY;
      return [top("#conti .account-head h2"), top("[data-account-answer]"), top("#account-year"), top("#value-mode-switch")];
    });
    assert.ok(
      must(order[0], "h2") < must(order[1], "frase") &&
        must(order[1], "frase") < must(order[2], "anno") &&
        must(order[2], "anno") <= must(order[3], "rivalutazione"),
      `ordine sullo schermo: ${order.join(" < ")}`
    );
    const sentenceBeforeControls = await page.evaluate(() => {
      const sentence = document.querySelector("[data-account-answer]");
      const year = document.querySelector("#account-year");
      return sentence !== null && year !== null && Boolean(sentence.compareDocumentPosition(year) & Node.DOCUMENT_POSITION_FOLLOWING);
    });
    assert.equal(sentenceBeforeControls, true, "frase prima del menu «Anno» nell'ordine del documento");
    // Aperta dal menu («I conti» porta a /#conti): la domanda sta nella prima schermata, la frase tocca al più la piega.
    const anchored = await open("/#conti", HOME_PHONE);
    await anchored.waitForTimeout(500);
    const box = must(await anchored.locator("#conti .account-head h2").boundingBox(), "il titolo del conto");
    assert.ok(
      box.y >= 0 && box.y + box.height <= FIRST_SCREEN.height,
      `a 390 px la domanda del conto sta nella prima schermata (da ${Math.round(box.y)} a ${Math.round(box.y + box.height)} px)`
    );
  }
);

check(
  run,
  "HOME-04",
  "a 820 e 1280 px la stessa frase c'è, scritta dal codice; nell'HTML resta il testo di riserva con i numeri dello snapshot",
  async ({ open }) => {
    for (const width of [820, 1280] as const) {
      const page = await open("/", { width, height: HEIGHTS[width] });
      assert.equal(await textOf(page.locator("[data-account-answer]")), accountSentence(LATEST_ACCOUNT.year), `a ${width} px`);
    }
    const html = await (await run.browser.newContext()).request.get(`${run.origin}/`);
    const body = await html.text();
    const fallback = must(/<p data-account-answer>([^<]*)<\/p>/.exec(body), "il testo di riserva nell'HTML")[1];
    assert.equal(must(fallback, "testo").replaceAll("&nbsp;", NBSP), accountSentence(LATEST_ACCOUNT.year), "il testo di riserva è quello dello snapshot");
  }
);

check(run, "HOME-05", "all'apertura la home chiede solo gli snapshot delle cinque schede, state-account e inflation, mai analyses", async ({ open }) => {
  const requested: string[] = [];
  await open("/", {
    ...HOME_PHONE,
    prepare: async page => {
      page.on("request", request => {
        const url = new URL(request.url());
        if (url.pathname.startsWith("/data/")) requested.push(url.pathname);
      });
      await Promise.resolve();
    }
  });
  assert.deepEqual([...new Set(requested)].sort(), [
    "/data/come-va.json",
    "/data/debt.json",
    "/data/income.json",
    "/data/inflation.json",
    "/data/pensions.json",
    "/data/state-account.json",
    "/data/wealth.json"
  ]);
  assert.equal(requested.includes("/data/analyses.json"), false);
});

toConfirm(run, "HOME-06", "cinque schede, una per pagina, nell'ordine debito, pensioni, lavoro, ricchezza, redditi", async ({ open, observe }) => {
  const page = await open("/", HOME_PHONE);
  const hrefs = await page.locator(".question-slide .question-slide-open").evaluateAll(links => links.map(link => link.getAttribute("href") ?? ""));
  observe("pagine delle schede", hrefs);
  assert.equal(await page.locator(".question-slide[data-slide]").count(), 5);
  assert.deepEqual(hrefs, [...CAROUSEL_PAGES]);
});

check(run, "HOME-07", "ogni scheda ha fonte, domanda in h2, cifra, frase, piccolo grafico e «Apri la pagina», senza ↗", async ({ open }) => {
  const page = await open("/", HOME_PHONE);
  const slides = page.locator(".question-slide");
  assert.equal(await slides.count(), 5);
  for (let index = 0; index < 5; index += 1) {
    const slide = slides.nth(index);
    const where = `scheda ${index + 1}`;
    assert.match(await textOf(slide.locator(".question-slide-source")), /\S · \S/, `${where}: la fonte`);
    assert.match(await textOf(slide.locator("h2")), /\?$/, `${where}: la domanda`);
    assert.match(await textOf(slide.locator("[data-slide-value]")), /\d/, `${where}: la cifra`);
    assert.notEqual(await textOf(slide.locator("[data-slide-lead]")), "", `${where}: la frase`);
    assert.ok((await slide.locator("[data-slide-spark] svg path").count()) > 0, `${where}: il piccolo grafico ha segni disegnati`);
    assert.equal(await textOf(slide.locator(".question-slide-open")), "Apri la pagina", `${where}: «Apri la pagina»`);
    // ↗ solo per i collegamenti che escono dalla pagina (D36): la scheda non ha più il cerchio di condivisione.
    assert.equal(await slide.locator("[data-slide-share], .question-slide-share").count(), 0, `${where}: niente ↗ di condivisione`);
  }
});

check(run, "HOME-08", "› passa alla scheda dopo: «Domanda 2 di 5» e il secondo punto attivo", async ({ open }) => {
  const page = await open("/", HOME_PHONE);
  await page.locator('[data-question-step="1"]').click();
  await waitForCounter(page, 2);
  assert.equal(await page.locator('.question-dot[data-dot="1"]').getAttribute("aria-current"), "true");
  assert.equal(await page.locator('.question-dot[data-dot="0"]').getAttribute("aria-current"), "false");
});

check(run, "HOME-09", "‹ torna alla scheda prima, contatore e punti seguono", async ({ open }) => {
  const page = await open("/", HOME_PHONE);
  await page.locator('[data-question-step="1"]').click();
  await waitForCounter(page, 2);
  await page.locator('[data-question-step="-1"]').click();
  await waitForCounter(page, 1);
  assert.equal(await page.locator('.question-dot[data-dot="0"]').getAttribute("aria-current"), "true");
});

toConfirm(run, "HOME-10", "sulla prima scheda ‹ e sull'ultima › non portano oltre e risultano disattivati", async ({ open, observe }) => {
  const page = await open("/", HOME_PHONE);
  const previous = page.locator('[data-question-step="-1"]');
  const next = page.locator('[data-question-step="1"]');
  observe("sulla prima: ‹ disattivato", await previous.isDisabled());
  assert.equal(await previous.isDisabled(), true, "‹ disattivato sulla prima scheda");
  assert.equal(await next.isDisabled(), false);
  await page.locator('.question-dot[data-dot="4"]').click();
  await waitForCounter(page, 5);
  await page.waitForTimeout(300);
  observe("sull'ultima: › disattivato", await next.isDisabled());
  assert.equal(await next.isDisabled(), true, "› disattivato sull'ultima scheda");
  assert.equal(await previous.isDisabled(), false);
});

check(run, "HOME-11", "il punto N («Vai alla domanda N») porta alla scheda N", async ({ open }) => {
  const page = await open("/", HOME_PHONE);
  for (const index of [3, 1, 4, 0]) {
    await page.locator(`.question-dot[data-dot="${index}"]`).click();
    await waitForCounter(page, index + 1);
    assert.equal(await page.locator(`.question-dot[data-dot="${index}"]`).getAttribute("aria-label"), `Vai alla domanda ${index + 1}`);
  }
});

toConfirm(run, "HOME-12", "con il fuoco sulla fila ← e → muovono il carosello; fuori dalla fila le stesse frecce non lo muovono", async ({ open, observe }) => {
  const page = await open("/", HOME_PHONE);
  await page.locator("[data-question-track]").focus();
  await page.keyboard.press("ArrowRight");
  await waitForCounter(page, 2);
  await page.keyboard.press("ArrowLeft");
  await waitForCounter(page, 1);
  await page.locator("[data-question-track]").evaluate(element => {
    element.blur();
  });
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(500);
  observe("dopo → fuori dalla fila", await counterText(page));
  assert.equal(await counterText(page), "Domanda 1 di 5", "→ fuori dalla fila non muove il carosello");
});

check(run, "HOME-13", "scorrere la fila porta contatore e punti sulla scheda in testa", async ({ open }) => {
  const page = await open("/", HOME_PHONE);
  for (const index of [2, 4, 1]) {
    await page.locator("[data-question-track]").evaluate((track, target) => {
      const slide = track.querySelector(`[data-slide="${target}"]`);
      if (!(slide instanceof HTMLElement) || !(track instanceof HTMLElement)) throw new Error("scheda mancante");
      track.scrollTo({ left: slide.offsetLeft - track.offsetLeft, behavior: "instant" });
    }, index);
    await waitForCounter(page, index + 1);
    assert.equal(await page.locator(`.question-dot[data-dot="${index}"]`).getAttribute("aria-current"), "true");
  }
});

for (const lang of ["it", "en"] as const) {
  check(run, "HOME-14", `«Apri la pagina» apre la pagina della scheda, nella lingua della home (${lang})`, async ({ open }) => {
    const page = await open("/", { ...HOME_PHONE, lang });
    const link = page.locator('.question-slide[data-slide="0"] .question-slide-open');
    assert.equal(await link.getAttribute("href"), lang === "it" ? "/debito-pubblico" : "/en/debito-pubblico");
    await link.click();
    await page.waitForURL(url => url.pathname === (lang === "it" ? "/debito-pubblico" : "/en/debito-pubblico"));
    await waitForData(page);
  });
}

for (const lang of ["it", "en"] as const) {
  // Il cerchio ↗ «Condividi questa domanda» è stato tolto dalle schede (D36: ↗ solo per i collegamenti
  // che lasciano la pagina, e la condivisione si chiama «Condividi»). Resta da provare che nessun ↗
  // sia rimasto nel carosello e che l'unico collegamento di ogni scheda porti alla sua pagina, senza stato.
  check(run, "HOME-15", `nel carosello nessun ↗ di condivisione; ogni scheda porta alla sua pagina senza stato (${lang})`, async ({ open }) => {
    const page = await open("/", { ...HOME_PHONE, lang });
    const carousel = page.locator("[data-question-carousel]");
    assert.equal(await carousel.locator("[data-slide-share], .question-slide-share").count(), 0, "niente pulsante di condivisione");
    assert.doesNotMatch(await textOf(carousel), /↗/, "niente ↗ nel carosello");
    const hrefs = await carousel.locator(".question-slide a").evaluateAll(links => links.map(link => link.getAttribute("href") ?? ""));
    assert.deepEqual(
      hrefs,
      CAROUSEL_PAGES.map(path => `${lang === "it" ? "" : "/en"}${path}`),
      "un collegamento per scheda, alla pagina e senza parametri"
    );
  });
}

toConfirm(
  run,
  "HOME-16",
  "con lo snapshot di una scheda bloccato quella scheda resta con domanda e fonte e senza cifra; le altre rispondono",
  async ({ open, observe }) => {
    const page = await open("/", {
      ...HOME_PHONE,
      waitForData: false,
      prepare: async blocked => {
        await blocked.route(
          url => url.pathname === "/data/pensions.json",
          route => route.abort("failed")
        );
      }
    });
    // Le cifre sono già scritte nell'HTML (D33): la scheda bloccata si svuota solo quando la sua
    // richiesta fallisce, quindi si aspetta quel momento e non solo le quattro cifre delle altre.
    await page
      .waitForFunction(
        () =>
          document.querySelectorAll("[data-slide-value]:not(:empty)").length >= 4 &&
          document.querySelector('.question-slide[data-slide="1"] [data-slide-value]:empty') !== null,
        undefined,
        { timeout: 5000 }
      )
      .catch(() => undefined);
    const blockedSlide = page.locator('.question-slide[data-slide="1"]');
    observe("scheda bloccata: domanda", await textOf(blockedSlide.locator("h2")));
    observe("scheda bloccata: cifra", await textOf(blockedSlide.locator("[data-slide-value]")));
    assert.notEqual(await textOf(blockedSlide.locator("h2")), "");
    assert.notEqual(await textOf(blockedSlide.locator(".question-slide-source")), "");
    assert.equal(await textOf(blockedSlide.locator("[data-slide-value]")), "", "nessuna cifra");
    for (const index of [0, 2, 3, 4]) {
      assert.notEqual(await textOf(page.locator(`.question-slide[data-slide="${index}"] [data-slide-value]`)), "", `la scheda ${index + 1} risponde`);
    }
    assert.equal(await page.locator("[data-question-carousel]").count(), 1, "la home non si rompe");
    assert.equal(await page.locator("#conti [data-account-answer]").isVisible(), true, "il conto sotto si legge");
  }
);

toConfirm(
  run,
  "HOME-17",
  "toccando il piccolo grafico di una scheda il suggerimento dà la cifra nel formato del sito, mai il numero grezzo",
  async ({ open, observe }) => {
    const page = await open("/", HOME_PHONE);
    const spark = page.locator('.question-slide[data-slide="0"] [data-slide-spark]');
    const box = must(await spark.boundingBox(), "il piccolo grafico");
    await page.mouse.move(box.x + box.width * 0.95, box.y + box.height * 0.5);
    await page.waitForTimeout(500);
    const tips = await page.evaluate(() =>
      [...document.querySelectorAll("div")]
        .filter(element => element.style.position === "absolute" && /\d{4}: /.test(element.textContent))
        .filter(element => element.children.length < 6)
        .map(element => element.textContent.trim())
    );
    observe("suggerimento", tips);
    assert.ok(
      tips.some(tip => tip === `${LATEST_DEBT.year}: ${billions(LATEST_DEBT.euro)}`),
      `il suggerimento dice «${LATEST_DEBT.year}: ${billions(LATEST_DEBT.euro)}»: ${tips.join(" / ")}`
    );
  }
);

check(
  run,
  "HOME-18",
  "cambiare «Anno» porta frase, elenco o diagramma e «Un dato, tanti anni» all'anno scelto; all'apertura è l'ultimo del rendiconto",
  async ({ open }) => {
    const page = await open("/", HOME_DESKTOP);
    const select = page.locator("#account-year");
    assert.equal(await select.inputValue(), String(LATEST_ACCOUNT.year), "all'apertura l'anno è l'ultimo del rendiconto");
    await select.selectOption("2023");
    await settle(page);
    assert.equal(await textOf(page.locator("[data-account-answer]")), accountSentence(2023));
    assert.equal(await textOf(page.locator("#account-edition")), "Rendiconto 2023");
    const actual = accountRow(2023).actual;
    const sankeyLabels = await page.locator("#account-sankey svg text").allTextContents();
    assert.ok(sankeyLabels.includes(billions(actual.finalSpending)), "il diagramma mostra le spese del 2023");
    assert.equal(await page.locator("#history-chart").getAttribute("aria-valuenow"), "2023", "«Un dato, tanti anni» segue l'anno");
    assert.ok((await textOf(page.locator("#history-comparison"))).startsWith("2023,"), "la cifra sotto il grafico è del 2023");
    const phone = await open("/", HOME_PHONE);
    await phone.locator("#account-year").selectOption("2023");
    await settle(phone);
    const totals = await phone.locator(".account-ledger-group h3 strong").allTextContents();
    assert.deepEqual(
      totals.map(total => total.trim()),
      [billions(actual.finalRevenue), billions(actual.finalSpending)],
      "l'elenco del telefono segue l'anno"
    );
  }
);

check(
  run,
  "HOME-19",
  "«Rivalutato a oggi»: importi in euro di oggi, la frase aggiunge la nota, si apre il pannello con i suoi due passaggi",
  async ({ open }) => {
    const page = await open("/", HOME_DESKTOP);
    await page.locator("#account-year").selectOption("2023");
    await settle(page);
    await page.locator('#value-mode-switch [data-value-mode="real"]').click();
    await settle(page);
    const factor = must(revaluation(2023), "fattore 2023");
    assert.equal(await textOf(page.locator("[data-account-answer]")), `${accountSentence(2023, factor)} Importi rivalutati a euro ${LATEST_INFLATION_YEAR}.`);
    assert.equal(await page.locator('#value-mode-switch [data-value-mode="real"]').getAttribute("aria-pressed"), "true");
    const panel = page.locator("#inflation-panel");
    assert.equal(await panel.isVisible(), true, "il pannello si apre");
    assert.equal(await textOf(panel.locator("h2")), "100 euro di ieri non sono 100 euro di oggi.");
    const steps = panel.locator("#inflation-example .flow-step");
    assert.equal(await steps.count(), 2, "l'esempio disegna i suoi due passaggi");
    const start = inflation.startYear;
    const expected = (100 * must(inflation.index[String(LATEST_INFLATION_YEAR)], "indice")) / must(inflation.index[String(start)], "indice");
    assert.equal(await textOf(steps.nth(0)), `${start} 100 € prezzo di riferimento`);
    assert.ok((await textOf(steps.nth(1))).replaceAll(NBSP, " ").startsWith(`${LATEST_INFLATION_YEAR} ≈ ${num(expected, 1)} €`), await textOf(steps.nth(1)));
  }
);

check(
  run,
  "HOME-20",
  "la × chiude il pannello; «Rivalutato a oggi» scrive ?euro=oggi; «Come pubblicato» riporta gli importi, toglie la nota ed euro dall'indirizzo",
  async ({ open }) => {
    const page = await open("/", HOME_DESKTOP);
    assert.equal(new URL(page.url()).searchParams.get("euro"), null, "una pagina non toccata non scrive l'indirizzo");
    await page.locator('#value-mode-switch [data-value-mode="real"]').click();
    await settle(page);
    assert.equal(await page.locator("#inflation-panel").isVisible(), true);
    assert.equal(new URL(page.url()).searchParams.get("euro"), "oggi", "la scelta esplicita diventa condivisibile");
    await page.locator("#inflation-panel-close").click();
    await settle(page);
    assert.equal(await page.locator("#inflation-panel").isVisible(), false, "la × chiude il pannello");
    assert.ok(
      (await textOf(page.locator("[data-account-answer]"))).endsWith(`Importi rivalutati a euro ${LATEST_INFLATION_YEAR}.`),
      "chiuso il pannello la rivalutazione resta"
    );
    await page.locator('#value-mode-switch [data-value-mode="nominal"]').click();
    await settle(page);
    assert.equal(
      await textOf(page.locator("[data-account-answer]")),
      accountSentence(LATEST_ACCOUNT.year),
      "come pubblicato: gli importi tornano e la nota sparisce"
    );
    assert.equal(new URL(page.url()).searchParams.get("euro"), null, "«Come pubblicato» toglie euro dall'indirizzo");
  }
);

check(run, "HOME-21", "a 820 px la riga dell'anno e della rivalutazione va a capo intera e nessuna parola si spezza dentro una pillola", async ({ open }) => {
  const page = await open("/", { width: 820, height: HEIGHTS[820] });
  const lines = await page.locator("#value-mode-switch [data-value-mode]").evaluateAll(buttons =>
    buttons.map(button => {
      const range = document.createRange();
      range.selectNodeContents(button);
      const rows = new Set([...range.getClientRects()].map(rect => Math.round(rect.top)));
      return {
        label: button.textContent.trim(),
        lines: rows.size,
        width: Math.round(button.getBoundingClientRect().width),
        scroll: button.scrollWidth - button.clientWidth
      };
    })
  );
  for (const pill of lines) {
    assert.equal(pill.lines, 1, `«${pill.label}» sta su una riga (è su ${pill.lines})`);
    assert.ok(pill.scroll <= 1, `«${pill.label}» non esce dalla pillola`);
  }
  const toolbar = await page.locator(".sankey-toolbar").evaluate(element => {
    const bounds = element.getBoundingClientRect();
    return [...element.querySelectorAll(".sankey-year, #value-mode-switch")].map(child => {
      const rect = child.getBoundingClientRect();
      return { name: child.id === "" ? child.className : child.id, left: Math.round(rect.left - bounds.left), right: Math.round(bounds.right - rect.right) };
    });
  });
  for (const item of toolbar) assert.ok(item.left >= -1 && item.right >= -1, `${item.name} resta dentro la barra (${item.left}, ${item.right})`);
});

check(
  run,
  "HOME-22",
  "sotto i 768 px al posto del diagramma c'è l'elenco: entrate previste e spese autorizzate, quattro voci subito e le altre dietro «Tutte le 7 voci di spesa»",
  async ({ open }) => {
    const page = await open("/", HOME_PHONE);
    assert.equal(await page.locator("[data-account-ledger]").isVisible(), true, "l'elenco c'è");
    assert.equal(await page.locator("#account-flow-visual").isVisible(), false, "il diagramma no");
    const groups = page.locator(".account-ledger-group");
    assert.deepEqual(await groups.locator("h3").evaluateAll(headings => headings.map(heading => heading.firstChild?.textContent?.trim())), [
      "Entrate previste",
      "Spese autorizzate"
    ]);
    const spending = groups.nth(1);
    const shown = await spending
      .locator("> button[data-ledger-row]")
      .evaluateAll(rows => rows.map(row => row.querySelector("span")?.firstChild?.textContent?.trim()));
    assert.deepEqual(
      shown,
      ["Interventi e trasferimenti", "Investimenti", "Funzionamento dello Stato", "Interessi e oneri sul debito"],
      "le quattro più grandi, con i nomi riscritti"
    );
    const more = spending.locator("details.account-ledger-more");
    const count = accountRow(LATEST_ACCOUNT.year).details.currentSpending.length + accountRow(LATEST_ACCOUNT.year).details.capitalSpending.length;
    assert.equal(await textOf(more.locator("summary")), `Tutte le ${count} voci di spesa`);
    assert.equal(await more.evaluate(details => details instanceof HTMLDetailsElement && details.open), false, "le altre sono chiuse");
    const style = await more.locator("summary").evaluate(summary => {
      const own = getComputedStyle(summary);
      const toggle = document.querySelector(".account-flow-toggle");
      return { display: own.display, color: own.color, controlColor: toggle === null ? "" : getComputedStyle(toggle).color };
    });
    assert.equal(style.display, "list-item", "col triangolo del browser");
    assert.equal(style.color, style.controlColor, "nel colore dei comandi");
  }
);

check(run, "HOME-23", "scegliendo un anno con un numero diverso di voci il sommario lo dice", async ({ open }) => {
  const page = await open("/", HOME_PHONE);
  const years = stateAccount.series.map(row => ({ year: row.year, count: row.details.currentSpending.length + row.details.capitalSpending.length }));
  const other = must(
    years.find(item => item.count !== must(years.at(-1), "anno").count),
    "un anno con un numero di voci diverso"
  );
  await page.locator("#account-year").selectOption(String(other.year));
  await settle(page);
  assert.equal(await textOf(page.locator(".account-ledger-more summary")), `Tutte le ${other.count} voci di spesa`, `nel ${other.year}`);
  const doc = years.find(item => item.year === 2005);
  assert.equal(doc?.count, 8, "nel 2005 le voci sono 8, come dice il documento");
});

check(run, "HOME-24", "aperto «Tutte le voci di spesa», cambiare anno lascia l'elenco aperto", async ({ open }) => {
  const page = await open("/", HOME_PHONE);
  await page.locator(".account-ledger-more summary").click();
  assert.equal(await page.locator(".account-ledger-more").evaluate(details => details instanceof HTMLDetailsElement && details.open), true);
  await page.locator("#account-year").selectOption("2023");
  await settle(page);
  assert.equal(
    await page.locator(".account-ledger-more").evaluate(details => details instanceof HTMLDetailsElement && details.open),
    true,
    "l'elenco resta aperto"
  );
});

check(
  run,
  "HOME-25",
  "toccare «Interessi e oneri sul debito» apre il dettaglio col nome riscritto, «Nel rendiconto: …» col nome ufficiale e il suo importo, uguale a quello della riga",
  async ({ open }) => {
    const page = await open("/", HOME_PHONE);
    const row = page.locator('button[data-ledger-row][data-child-code="7"]');
    const official = must(
      accountRow(LATEST_ACCOUNT.year).details.currentSpending.find(item => item.code === "7"),
      "voce 7 del conto"
    );
    const rowFigure = must(/^(.*?) · /.exec(await textOf(row.locator("b"))), "cifra della riga")[1];
    assert.equal(rowFigure, billions(official.value));
    await row.click();
    await settle(page);
    const detail = page.locator("#sankey-detail");
    assert.equal(await detail.isVisible(), true, "il dettaglio si apre");
    const copy = await textOf(page.locator("#detail-copy"));
    assert.ok(copy.includes(`Nel rendiconto: “${official.label}”`), `il nome ufficiale è raggiungibile sotto il titolo: ${copy}`);
    assert.ok(copy.includes(billions(official.value)), `l'importo ${billions(official.value)} è nel dettaglio: ${copy}`);
    assert.equal(await textOf(page.locator("#detail-copy h3")), "Interessi e oneri sul debito", "il titolo è il nome riscritto");
  }
);

check(run, "HOME-26", "toccare «Entrate tributarie» apre il dettaglio e la × lo chiude", async ({ open }) => {
  const page = await open("/", HOME_PHONE);
  await page.locator('button[data-ledger-row][data-account-id="taxRevenue"]').click();
  await settle(page);
  assert.equal(await page.locator("#sankey-detail").isVisible(), true);
  assert.equal(new URL(page.url()).searchParams.get("detail"), "taxRevenue");
  await page.locator("#detail-close").click();
  await settle(page);
  assert.equal(await page.locator("#sankey-detail").isVisible(), false);
  assert.equal(new URL(page.url()).searchParams.get("detail"), null);
});

for (const theme of ["light", "dark"] as const) {
  check(
    run,
    "HOME-27",
    `nel 2023 le righe di variazione sono tutte e due in --muted, la entrata col meno vero e la parola; «Da finanziare» resta nell'inchiostro, il rosso sta nella barra (tema ${theme})`,
    async ({ open }) => {
      const page = await open("/", { ...HOME_PHONE, theme });
      await page.locator("#account-year").selectOption("2023");
      await settle(page);
      const a = accountRow(2023).actual;
      const b = accountRow(2022).actual;
      const change = (now: number, before: number): string => {
        const value = 100 * (now / before - 1);
        return `${value > 0 ? "+" : value < 0 ? MINUS : ""}${num(Math.abs(value), 1)}% rispetto al 2022`;
      };
      const groups = page.locator(".account-ledger-group");
      const revenue = groups.nth(0).locator(".account-ledger-change");
      const spending = groups.nth(1).locator(".account-ledger-change");
      assert.equal(await textOf(revenue), change(a.finalRevenue, b.finalRevenue));
      assert.equal(await textOf(spending), change(a.finalSpending, b.finalSpending));
      assert.ok((await textOf(revenue)).startsWith(MINUS), "col meno vero");
      const colors = await page.evaluate(() => {
        const probe = (name: string): string => {
          const element = document.createElement("span");
          element.style.color = `var(${name})`;
          document.body.append(element);
          const color = getComputedStyle(element).color;
          element.remove();
          return color;
        };
        const colorOf = (selector: string): string => getComputedStyle(document.querySelector(selector) ?? document.body).color;
        return {
          negativeInk: probe("--negative-ink"),
          muted: probe("--muted"),
          revenueChange: colorOf(".account-ledger-group:nth-of-type(1) .account-ledger-change"),
          spendingChange: colorOf(".account-ledger-group:nth-of-type(2) .account-ledger-change"),
          gap: colorOf('button[data-account-id="financingGap"] b'),
          taxes: colorOf('button[data-account-id="taxRevenue"] b'),
          gapBar: getComputedStyle(document.querySelector('button[data-account-id="financingGap"] .account-ledger-bar i') ?? document.body).backgroundColor,
          negative: probe("--negative")
        };
      });
      assert.equal(colors.revenueChange, colors.muted, "entrate: --muted, come ogni variazione ordinaria");
      assert.equal(colors.spendingChange, colors.muted, "spese: --muted");
      assert.notEqual(colors.revenueChange, colors.negativeInk, "entrate: non in --negative-ink");
      assert.equal(colors.gap, colors.taxes, "«Da finanziare» nell'inchiostro delle altre voci");
      assert.notEqual(colors.gap, colors.negativeInk, "l'importo non è rosso");
      assert.equal(colors.gapBar, colors.negative, "il rosso sta nella barra");
    }
  );
}

async function openSankeyPhone(page: Page): Promise<void> {
  await page.locator("[data-flow-toggle]").click();
  await settle(page);
}

check(run, "HOME-28", "sotto i 768 px «Apri il flusso completo» sostituisce l'elenco col diagramma e la frase su «Da finanziare»", async ({ open }) => {
  const page = await open("/", HOME_PHONE);
  const toggle = page.locator("[data-flow-toggle]");
  assert.equal(await toggle.getAttribute("aria-expanded"), "false");
  assert.equal(await textOf(toggle), "Apri il flusso completo");
  await openSankeyPhone(page);
  assert.equal(await toggle.getAttribute("aria-expanded"), "true");
  assert.equal(await page.locator("[data-account-ledger]").isVisible(), false, "l'elenco sparisce");
  assert.equal(await page.locator("#account-flow-visual").isVisible(), true, "compare il diagramma");
  assert.ok((await page.locator("#account-sankey svg path").count()) > 5, "il diagramma ha i suoi tratti");
  const note = page.locator("[data-account-flow-note]");
  assert.equal(await note.isVisible(), true);
  assert.equal(
    await textOf(note),
    "“Da finanziare” è la differenza tra spese autorizzate ed entrate previste: non è un’entrata e non è automaticamente nuovo debito."
  );
});

toConfirm(run, "HOME-28", "premuto di nuovo («Torna all'elenco») il pulsante riporta l'elenco", async ({ open, observe }) => {
  const page = await open("/", HOME_PHONE);
  const toggle = page.locator("[data-flow-toggle]");
  await openSankeyPhone(page);
  observe("etichetta con il diagramma aperto", await textOf(toggle));
  assert.equal(await textOf(toggle), "Torna all’elenco");
  await toggle.click();
  await settle(page);
  assert.equal(await page.locator("[data-account-ledger]").isVisible(), true, "l'elenco torna");
  assert.equal(await toggle.getAttribute("aria-expanded"), "false");
});

for (const width of [820, 1280] as const) {
  check(
    run,
    "HOME-29",
    `a ${width} px il diagramma si vede subito, sotto c'è la frase su «Da finanziare» e nessuna tessera ripete le cifre`,
    async ({ open }) => {
      const page = await open("/", { width, height: HEIGHTS[width] });
      assert.equal(await page.locator("#account-flow-visual").isVisible(), true, "il diagramma si vede subito");
      assert.equal(await page.locator("[data-account-ledger]").isVisible(), false, "l'elenco del telefono non c'è");
      assert.equal(await page.locator("[data-flow-toggle]").isVisible(), false, "nessun pulsante «Apri il flusso completo»");
      const note = page.locator("[data-account-flow-note]");
      assert.equal(await note.isVisible(), true);
      assert.match(await textOf(note), /^“Da finanziare” è la differenza tra spese autorizzate ed entrate previste/);
      const sentence = await textOf(page.locator("[data-account-answer]"));
      const figures = sentence.match(/[\d.]+,\d\smld\s€/g) ?? [];
      const visibleFigures = await page.locator("#conti").evaluate((section, wanted) => {
        const hidden = (element: Element): boolean => !element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
        let found = 0;
        const walker = document.createTreeWalker(section, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
          const parent = node.parentElement;
          if (parent === null || hidden(parent) || parent.closest("svg, .visually-hidden, [data-account-answer]") !== null) continue;
          for (const figure of wanted) if ((node.textContent ?? "").includes(figure)) found += 1;
        }
        return found;
      }, figures);
      assert.equal(visibleFigures, 0, "le cifre della frase non si ripetono in tessere sotto il diagramma");
    }
  );
}

// Il centro del nodo di un diagramma: i nodi sono i tratti pieni larghi 18 px.
async function clickSankeyNode(page: Page, index: number): Promise<void> {
  const target = await page.locator("#account-sankey svg").evaluate((svg, wanted) => {
    const nodes = [...svg.querySelectorAll("path")]
      .map(path => ({ path, rect: path.getBoundingClientRect(), fill: path.getAttribute("fill") }))
      .filter(item => item.fill !== null && item.fill !== "none" && Math.round(item.rect.width) <= 20 && item.rect.height > 10)
      .sort((a, b) => a.rect.left - b.rect.left || a.rect.top - b.rect.top);
    const chosen = nodes[wanted];
    return chosen === undefined ? null : { x: chosen.rect.left + chosen.rect.width / 2, y: chosen.rect.top + chosen.rect.height / 2 };
  }, index);
  const point = must(target, `il nodo ${index} del diagramma`);
  await page.mouse.click(point.x, point.y);
  await settle(page);
}

check(
  run,
  "HOME-30",
  "toccare un nodo del diagramma apre il dettaglio con grafico e scomposizione, ?detail=…; «← Indietro» risale, la × chiude",
  async ({ open }) => {
    const page = await open("/", HOME_DESKTOP);
    await page.locator("#account-sankey").scrollIntoViewIfNeeded();
    await clickSankeyNode(page, 0);
    const detail = page.locator("#sankey-detail");
    assert.equal(await detail.isVisible(), true, "il dettaglio si apre");
    const id = must(new URL(page.url()).searchParams.get("detail"), "?detail= nell'indirizzo");
    assert.match(id, /^[A-Za-z]+$/);
    assert.ok((await page.locator("#detail-chart svg path").count()) > 0, "il grafico nel tempo");
    assert.ok((await page.locator("#detail-breakdown li, #detail-breakdown button").count()) > 0, "la scomposizione");
    const items = page.locator("#detail-breakdown button, #detail-breakdown [data-child-code], #detail-breakdown [data-leaf]");
    if ((await items.count()) > 0) {
      await items.first().click();
      await settle(page);
      assert.ok(new URL(page.url()).searchParams.has("child"), "il secondo livello scrive ?child=");
      assert.equal(await page.locator("#sankey-back").isVisible(), true, "«← Indietro» compare");
      await page.locator("#sankey-back").click();
      await settle(page);
      assert.equal(new URL(page.url()).searchParams.get("child"), null, "«← Indietro» risale di un livello");
      assert.equal(await detail.isVisible(), true, "e il primo livello resta aperto");
    }
    await page.locator("#detail-close").click();
    await settle(page);
    assert.equal(await detail.isVisible(), false, "la × chiude");
    assert.equal(new URL(page.url()).searchParams.get("detail"), null);
  }
);

check(run, "HOME-31", "un indirizzo con ?detail=<voce> apre la home col dettaglio già aperto", async ({ open }) => {
  const page = await open("/?detail=taxRevenue", HOME_DESKTOP);
  await settle(page);
  assert.equal(await page.locator("#sankey-detail").isVisible(), true, "il dettaglio è aperto");
  assert.ok((await textOf(page.locator("#detail-copy"))).includes(billions(LATEST_ACCOUNT.actual.taxRevenue)), "è quello delle entrate tributarie");
});

for (const target of [
  { id: "history-chart", name: "«Un dato, tanti anni»" },
  { id: "detail-chart", name: "il grafico del dettaglio" }
] as const) {
  check(run, "HOME-32", `su ${target.name} valgono i gesti di SITO-42…50: anno con un clic, frecce, trascinamento, Esc`, async ({ open }) => {
    const page = await open(target.id === "detail-chart" ? "/?detail=taxRevenue" : "/", HOME_DESKTOP);
    const chart = page.locator(`#${target.id}`);
    await chart.scrollIntoViewIfNeeded();
    await settle(page);
    const start = Number(await chart.getAttribute("aria-valuenow"));
    await clickChart(page, chart, 0.5);
    const clicked = Number(await chart.getAttribute("aria-valuenow"));
    assert.notEqual(clicked, start, "un clic sceglie un altro anno");
    await chart.focus();
    await page.keyboard.press("ArrowLeft");
    await settle(page);
    assert.equal(Number(await chart.getAttribute("aria-valuenow")), clicked - 1, "freccia sinistra");
    const panel = chart.locator("xpath=following::div[contains(@class,'timeline-compare')][1]");
    await dragChart(page, chart, 0.3, 0.8);
    assert.equal(await panel.isVisible(), true, "il trascinamento apre il confronto");
    assert.match(await textOf(panel), /^\d{4} → \d{4}/);
    await chart.focus();
    await page.keyboard.press("Escape");
    await settle(page);
    assert.equal(await panel.isVisible(), false, "Esc chiude il confronto");
  });
}

check(run, "HOME-33", "«Scegli il dato» porta grafico e spiegazione di «Un dato, tanti anni» al dato scelto", async ({ open }) => {
  const page = await open("/", HOME_DESKTOP);
  const select = page.locator("#history-measure");
  const before = { explanation: await textOf(page.locator("#history-explanation")), label: await page.locator("#history-chart").getAttribute("aria-label") };
  const options = await select
    .locator("option")
    .evaluateAll(list => list.map(option => ({ value: option.getAttribute("value") ?? "", label: option.textContent.trim() })));
  const other = must(
    options.find(option => option.value !== "" && option.value !== (page.url() && "")),
    "un altro dato"
  );
  const chosen = must(options.at(-1), "ultimo dato");
  await select.selectOption(chosen.value);
  await settle(page);
  assert.ok(must(await page.locator("#history-chart").getAttribute("aria-label"), "aria-label").startsWith(chosen.label), `il grafico è «${chosen.label}»`);
  assert.notEqual(await textOf(page.locator("#history-explanation")), before.explanation, "la spiegazione cambia");
  assert.notEqual(await page.locator("#history-chart").getAttribute("aria-label"), before.label);
  assert.ok(other.label.length > 0);
});

check(run, "HOME-34", "sotto il grafico di «Un dato, tanti anni» la cifra dell'anno scelto è detta come previsione definitiva", async ({ open }) => {
  const page = await open("/", HOME_DESKTOP);
  const text = await textOf(page.locator("#history-comparison"));
  const spending = LATEST_ACCOUNT.actual.finalSpending;
  assert.match(text, new RegExp(`^${LATEST_ACCOUNT.year}, previsione definitiva:? ${billions(spending)}`), text);
});

toConfirm(
  run,
  "HOME-35",
  "sotto il conto: la nota su previsioni definitive e il collegamento a Previsto e speso; le glosse portano al vocabolario",
  async ({ open, observe }) => {
    const page = await open("/", HOME_DESKTOP);
    const note = page.locator(".account-source-note");
    const text = await textOf(note.locator("p").first());
    assert.match(
      text,
      /^Le cifre sono previsioni definitive: le spese autorizzate e le entrate previste a fine anno, non quello che lo Stato ha davvero pagato o incassato/
    );
    assert.equal(await note.locator('a[href="/previsto-e-speso"]').count(), 1);
    assert.equal(
      (await textOf(note.locator('a[href="/previsto-e-speso"]'))).replaceAll(NBSP, " "),
      "Il confronto con quanto è stato pagato e incassato è in Previsto e speso →"
    );
    const terms = await page
      .locator("#conti a.term-link")
      .evaluateAll(links => links.map(link => `${link.textContent.trim()} → ${link.getAttribute("href") ?? ""}`));
    observe("glosse", terms);
    assert.ok(terms.includes("previsioni definitive → /vocabolario#previsione-definitiva"));
    assert.ok(
      terms.some(term => term.startsWith("Da finanziare →")),
      "«Da finanziare» porta al vocabolario"
    );
    assert.ok(
      terms.some(term => term.startsWith("spese autorizzate →")),
      "«spese autorizzate» porta al vocabolario"
    );
  }
);

check(run, "HOME-36", "il carosello ha cinque schede: niente sesta, niente «Dove vanno le mie tasse?», niente «Domanda N di 6»", async ({ open }) => {
  const page = await open("/", HOME_PHONE);
  assert.equal(await page.locator(".question-slide").count(), 5);
  const text = await pageText(page);
  assert.doesNotMatch(text, /Dove vanno le mie tasse\?/);
  assert.doesNotMatch(await counterText(page), /di 6/);
  assert.doesNotMatch(text, /Domanda \d di 6/);
});

check(run, "HOME-37", "sopra il carosello non ci sono le pastiglie dei temi", async ({ open }) => {
  const page = await open("/", HOME_PHONE);
  const buttons = await page.locator(".hero button").evaluateAll(list => list.map(button => button.textContent.trim()));
  for (const label of ["Tutte", "Lo Stato", "Dove ti collochi?", "E rispetto agli altri?"]) {
    assert.ok(!buttons.includes(label), `la pastiglia «${label}» non c'è`);
  }
  assert.equal(await page.locator(".hero [role='tablist'], .hero .topic-pills, .hero .question-filters").count(), 0);
});

check(run, "HOME-38", "niente «Quali movimenti meritano attenzione?» né bolle delle anomalie", async ({ open }) => {
  for (const width of [390, 1280] as const) {
    const page = await open("/", { width, height: HEIGHTS[width] });
    assert.doesNotMatch(await pageText(page), /Quali movimenti meritano attenzione\?|anomali/i);
    assert.equal(await page.locator("[data-anomaly], #anomaly-chart, .anomaly-bubbles").count(), 0);
  }
});

check(run, "HOME-39", "niente griglia «Le altre domande» né blocco «Altre domande» sulla home, nemmeno con la scheda del viaggio", async ({ open }) => {
  for (const width of [390, 1280] as const) {
    const page = await open("/", { width, height: HEIGHTS[width] });
    assert.equal(await page.locator(".related-questions, [data-related-questions], .other-questions").count(), 0);
    const text = await pageText(page);
    assert.doesNotMatch(text, /Le altre domande|Altre domande/);
    assert.equal(await page.locator('main a[href="/viaggio-di-un-euro"]').count(), 0, "nessuna scheda del viaggio di un euro nel corpo della home");
  }
});

check(
  run,
  "HOME-40",
  "sotto il diagramma niente tessere che ripetono la frase, niente nota di nove righe, una sola definizione di «Da finanziare»",
  async ({ open }) => {
    for (const width of [390, 820, 1280] as const) {
      const page = await open("/", { width, height: HEIGHTS[width] });
      if (width === 390) await openSankeyPhone(page);
      const note = page.locator("[data-account-flow-note]");
      const lines = await note.evaluate(element =>
        Math.round(element.getBoundingClientRect().height / Number.parseFloat(getComputedStyle(element).lineHeight))
      );
      assert.ok(lines < 9, `la nota è di ${lines} righe a ${width} px`);
      const definitions = await page.locator("#conti").evaluate(section => {
        let found = 0;
        const walker = document.createTreeWalker(section, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
          const parent = node.parentElement;
          if (!parent?.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
          if ((node.textContent ?? "").includes("è la differenza tra")) found += 1;
        }
        return found;
      });
      assert.equal(definitions, 1, `una sola definizione di «Da finanziare» a ${width} px`);
      assert.equal(await page.locator("#conti .account-stats, #conti .stat-tiles, #conti .account-tiles, #conti .sankey-tiles").count(), 0, "nessuna tessera");
    }
  }
);

for (const theme of ["light", "dark"] as const) {
  check(run, "HOME-41", `l'importo «Da finanziare» non è scritto in rosso, né nell'elenco né nel diagramma (tema ${theme})`, async ({ open }) => {
    const phone = await open("/", { ...HOME_PHONE, theme });
    const colors = await phone.evaluate(() => {
      const probe = document.createElement("span");
      probe.style.color = "var(--negative-ink)";
      document.body.append(probe);
      const negativeInk = getComputedStyle(probe).color;
      probe.style.color = "var(--negative)";
      const negative = getComputedStyle(probe).color;
      probe.remove();
      const amount = document.querySelector('button[data-account-id="financingGap"] b');
      return { negativeInk, negative, amount: amount === null ? "" : getComputedStyle(amount).color };
    });
    assert.notEqual(colors.amount, colors.negativeInk);
    assert.notEqual(colors.amount, colors.negative);
    const desktop = await open("/", { ...HOME_DESKTOP, theme });
    const fills = await desktop
      .locator("#account-sankey svg text")
      .evaluateAll(texts => texts.map(text => ({ text: text.textContent, fill: text.getAttribute("fill") ?? getComputedStyle(text).fill })));
    const negativeFills = await desktop.evaluate(() => {
      const probe = document.createElement("span");
      const read = (name: string): string => {
        probe.style.color = `var(${name})`;
        document.body.append(probe);
        const color = getComputedStyle(probe).color;
        probe.remove();
        return color;
      };
      return [read("--negative-ink"), read("--negative"), read("--sankey-gap")];
    });
    const gapAmount = must(
      fills.find(item => item.text === billions(LATEST_ACCOUNT.actual.netBalance * -1)),
      `l'importo di «Da finanziare» nel diagramma (${billions(LATEST_ACCOUNT.actual.netBalance * -1)})`
    );
    const rgb = (value: string | null): string => (value ?? "").replace(/\s+/g, "").toLowerCase();
    assert.ok(!negativeFills.map(rgb).includes(rgb(gapAmount.fill)), `l'importo nel diagramma ha fill ${gapAmount.fill}, che è un rosso`);
  });
}

check(run, "HOME-42", "a 390 px col flusso completo aperto il diagramma non taglia i nomi", async ({ open }) => {
  const page = await open("/", HOME_PHONE);
  await openSankeyPhone(page);
  const labels = await page.locator("#account-sankey svg text").allTextContents();
  assert.ok(labels.length > 0, "il diagramma ha i suoi nomi");
  const cut = labels.filter(label => label.includes("…") || label.includes("..."));
  assert.deepEqual(cut, [], "nomi tagliati nel diagramma");
});
