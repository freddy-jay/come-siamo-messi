// I controlli di docs/comportamento-atteso.md per la home (HOME-01…42), /previsto-e-speso (PES-01…15)
// e /debito-pubblico (DEB-01…25). Ogni test porta il codice del suo controllo. I numeri attesi si
// leggono da public/data/*.json, mai da una cifra scritta qui: la #34 e ogni sincronizzazione futura
// li cambiano (docs/comportamento-atteso.md, «Cifre»).
//
// Ogni codice ha almeno un test, tranne quelli ritirati con D38 («Un grafico, un messaggio»): DEB-08
// (la scheda dello stock non ha più un commutatore da sostituire con la riga sulla quota), DEB-09 e
// DEB-11 (lo stock non si disegna più in euro, e nessun grafico in euro della pagina ha anni fuori
// dall'indice ISTAT), HOME-28 (sul telefono il pulsante «Apri il flusso completo» non c'è più), HOME-17 (la scheda del
// carosello è tutta un solo bersaglio di tocco, per scelta: il piccolo grafico non ha suggerimento). Un limite: HOME-13 («scorrere la fila col dito») si prova con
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
  startCompare,
  valueSwitch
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

// La scheda delle spese (scheda leggera, D38): la risposta è il rimasto sulla carta, il percorso ha due
// tappe (Autorizzato, Pagato nell'anno); le cifre di contorno (legge di bilancio, «Su 100 euro
// autorizzati», arretrati) stanno nell'unico «Dettagli, metodo e fonte».
function spendingCard(page: Page): Locator {
  return page.locator("#execution-summary #spese-finali");
}

function spendingAnswerFigure(page: Page): Locator {
  return spendingCard(page).locator(".playground-answer b").first();
}

// Apre l'unico «Dettagli, metodo e fonte» di una scheda leggera (D38), se non è già aperto.
async function openCardDetails(page: Page, card: Locator): Promise<void> {
  const details = card.locator("details.card-details").first();
  if (!(await details.evaluate(element => element instanceof HTMLDetailsElement && element.open))) {
    await details.locator("> summary").click();
    await settle(page);
  }
}

// Una tappa del percorso di una scheda leggera: la cifra sotto l'etichetta data.
function flowStep(card: Locator, label: string): Locator {
  return card.locator(".flow-step", { has: card.page().locator("span", { hasText: new RegExp(`^${label}$`) }) }).locator("b");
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

// D38: la scheda delle spese ha un percorso di due tappe (Autorizzato, Pagato nell'anno) e l'anno sta
// nell'etichetta della risposta («Spese, <anno>: …»), non più in ogni tessera.
check(run, "PES-05", "«autorizzato» e «pagato» della frase sono le due tappe del percorso della scheda delle spese, dello stesso anno", async ({ open }) => {
  const page = await open("/previsto-e-speso");
  const card = spendingCard(page);
  const year = String(latestExecution.year);
  assert.ok((await textOf(card.locator(".playground-answer span").first())).startsWith(`Spese, ${year}:`), "la risposta della scheda è dell'anno della frase");
  const sentence = await textOf(page.locator("#execution-answer"));
  assert.ok(sentence.includes(`autorizzato ${await textOf(flowStep(card, "Autorizzato"))} di spese`), "autorizzato della frase = tappa «Autorizzato»");
  assert.ok(sentence.includes(`ne ha pagati ${await textOf(flowStep(card, "Pagato nell’anno"))}:`), "pagato della frase = tappa «Pagato nell’anno»");
});

// D38: la risposta della scheda è il rimasto sulla carta senza nota; la proporzione è una cifra di
// contorno dentro «Dettagli, metodo e fonte».
check(
  run,
  "PES-06",
  "nei dettagli della scheda delle spese la proporzione («Su 100 euro autorizzati») è un calcolo del portale e non ripete l'importo rimasto sulla carta",
  async ({ open }) => {
    const page = await open("/previsto-e-speso");
    const card = spendingCard(page);
    await openCardDetails(page, card);
    const year = String(latestExecution.year);
    const cell = card.locator(".playground-readout > div", { has: page.locator("span", { hasText: new RegExp(`^Su 100 euro autorizzati · ${year}$`) }) });
    const share = (100 * (AUTHORISED - PAID)) / AUTHORISED;
    assert.equal(await textOf(cell.locator("b")), `${num(share, 1)} non pagati`);
    assert.match(await textOf(cell.locator("small")), /calcolo del portale/);
    const text = await textOf(cell);
    assert.ok(!text.includes("mld"), `la proporzione non ripete l'importo: ${text}`);
  }
);

// I tre menu della terza scheda stanno dietro «Scegli una voce» (D38): si apre prima il sommario.
async function chooseControl(page: Page, control: "mode" | "year" | "category", value: string): Promise<void> {
  const chooser = page.locator("#analysis-playground details.card-choose");
  if (!(await chooser.evaluate(element => element instanceof HTMLDetailsElement && element.open))) {
    await chooser.locator("> summary").click();
  }
  await page.locator(`#playground-controls [data-control="${control}"]`).selectOption(value);
  await settle(page);
}

function voiceCard(page: Page): Locator {
  return page.locator("#analysis-playground");
}

// Integrazione aaf06e26: il percorso della spesa è «Previsione iniziale + Variazioni» (quanto il piano votato
// è cambiato in corso d'anno); previsione definitiva e pagato, già detti dalle altre schede, stanno nei dettagli.
check(
  run,
  "PES-07",
  "scegliere spesa o entrate cambia il percorso: dal piano votato e dalle variazioni ai soldi davvero mossi per quell'ambito",
  async ({ open }) => {
    const page = await open("/previsto-e-speso");
    const stage = page.locator("#playground-stage");
    const initial = billions(sumSpending(latestExecution.year, "initial", null));
    assert.match(await textOf(stage), /Previsione iniziale.*Variazioni/);
    assert.ok((await textOf(stage)).includes(initial), `la previsione iniziale (${initial}) è nel percorso della spesa`);
    await chooseControl(page, "mode", "entrate");
    const revenue = await textOf(stage);
    assert.match(revenue, /Previsione definitiva.*Accertato.*Riscosso.*Versato/);
    const row = latestRevenue.categories.filter(item => item.code !== REVENUE_EXCLUDED);
    const collected = row.reduce((sum, item) => sum + item.collected, 0);
    assert.ok(revenue.includes(billions(collected)), `il riscosso (${billions(collected)}) è nel percorso delle entrate`);
    await chooseControl(page, "mode", "spesa");
    assert.match(await textOf(stage), /Previsione iniziale.*Variazioni/, "tornando a «Spesa» il percorso torna quello della spesa");
  }
);

check(run, "PES-08", "cambiare l'anno porta percorso e cifre a quell'anno", async ({ open }) => {
  const page = await open("/previsto-e-speso");
  const earlier = must(analyses.budgetExecution.at(-2), "analyses.budgetExecution").year;
  await chooseControl(page, "year", String(earlier));
  const stage = await textOf(page.locator("#playground-stage"));
  assert.ok(stage.includes(billions(sumSpending(earlier, "initial", null))), "la previsione iniziale del percorso è quella dell'anno scelto");
  // Previsione definitiva e pagato stanno nei dettagli della scheda (aaf06e26).
  await openCardDetails(page, voiceCard(page));
  const readout = await textOf(page.locator("#playground-readout"));
  assert.ok(readout.includes(billions(sumSpending(earlier, "definitive", null))), "la previsione definitiva è quella dell'anno scelto");
  assert.ok(readout.includes(billions(sumSpending(earlier, "paidCompetence", null))), "il pagato è quello dell'anno scelto");
  assert.ok(readout.includes(`· ${String(earlier)}`), "le cifre dei dettagli dicono l'anno scelto");
  assert.ok((await textOf(page.locator("[data-playground-answer]"))).includes(String(earlier)));
});

check(run, "PES-09", "cambiare la voce porta percorso e cifre a quella voce; la voce di partenza è il totale", async ({ open }) => {
  const page = await open("/previsto-e-speso");
  const category = page.locator('#playground-controls [data-control="category"]');
  assert.equal(await category.inputValue(), "total", "la voce di partenza è il totale");
  await chooseControl(page, "category", "9");
  const stage = await textOf(page.locator("#playground-stage"));
  assert.ok(stage.includes(billions(sumSpending(latestExecution.year, "initial", "9"))), "la previsione iniziale è quella degli interessi");
  assert.ok(!stage.includes(billions(sumSpending(latestExecution.year, "initial", null))), "non è più il totale");
  // Previsione definitiva e pagato stanno nei dettagli della scheda (aaf06e26).
  await openCardDetails(page, voiceCard(page));
  const readout = await textOf(page.locator("#playground-readout"));
  assert.ok(readout.includes(billions(sumSpending(latestExecution.year, "definitive", "9"))), "la previsione definitiva è quella degli interessi");
  assert.ok(readout.includes(billions(sumSpending(latestExecution.year, "paidCompetence", "9"))), "il pagato è quello degli interessi");
  assert.ok(!readout.includes(billions(AUTHORISED)), "non è più il totale");
});

check(
  run,
  "PES-10",
  "ogni quota o differenza della scheda voce per voce porta «calcolo del portale»; dove la base è zero la quota è «n.d.»",
  async ({ open }) => {
    const page = await open("/previsto-e-speso");
    // Le cifre di contorno e la fonte stanno in «Dettagli, metodo e fonte» (D38).
    await openCardDetails(page, voiceCard(page));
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
  }
);

check(run, "PES-11", "i collegamenti «apri la pubblicazione» si aprono in una scheda nuova sulla pubblicazione BDAP", async ({ open }) => {
  const page = await open("/previsto-e-speso");
  // Le fonti stanno nell'unico «Dettagli, metodo e fonte» di ogni scheda (D38): si aprono prima.
  for (const card of [spendingCard(page), page.locator("#entrate-finali"), voiceCard(page)]) await openCardDetails(page, card);
  const links = page.locator("#execution-summary a[data-source-link]");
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

// D38: la risposta della scheda delle spese è proprio il rimasto sulla carta; il divieto resta che
// l'importo non si ripeta dentro la scheda (nota, cifre di contorno, metodo): compare una volta sola.
check(
  run,
  "PES-14",
  "il rimasto sulla carta compare una volta sola nella scheda delle spese, nella risposta, e non si ripete nei dettagli",
  async ({ open }) => {
    const page = await open("/previsto-e-speso");
    const answer = await textOf(page.locator("#execution-answer"));
    const unspent = must(must(/: ([\d.,]+)\smld\s€ sono rimasti/.exec(answer), "rimasto sulla carta")[1], "importo");
    const card = spendingCard(page);
    await openCardDetails(page, card);
    assert.ok((await textOf(spendingAnswerFigure(page))).startsWith(unspent), "la risposta della scheda è il rimasto sulla carta");
    const times = (await textOf(card)).split(unspent).length - 1;
    assert.equal(times, 1, `${unspent} compare ${times} volte nella scheda delle spese`);
  }
);

// D38: la cifra della scheda delle spese è il rimasto sulla carta («€97.7bn left on paper»).
check(run, "PES-15", "in inglese a 390 px la cifra della scheda delle spese sta sopra la piega", async ({ open }) => {
  const page = await open("/previsto-e-speso", { lang: "en" });
  await scrollToTop(page);
  const figure = spendingAnswerFigure(page);
  assert.ok((await figure.count()) > 0, "la cifra della scheda c'è");
  assert.match(
    await textOf(spendingCard(page).locator(".playground-answer span").first()),
    /^Spending, \d{4}:/,
    "la risposta della scheda è quella delle spese"
  );
  assert.match(await textOf(figure), /left on paper$/, "la cifra è il rimasto sulla carta");
  assert.ok((await bottomOf(figure)) <= PES_HEIGHT, `la cifra della scheda finisce a ${String(await bottomOf(figure))} px, sotto i ${String(PES_HEIGHT)}`);
});

// ─── /debito-pubblico ────────────────────────────────────────────────────────────────────────

const DEB_PATH = "/debito-pubblico";
const LATEST_INFLATION_YEAR = inflation.latestYear;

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

// Sceglie un anno da «Tutti gli anni ▾»: con D38 la fila degli anni non c'è più e l'unico comando
// dell'anno sta dentro «Dettagli, metodo e fonte», che si apre se serve.
async function pickYear(page: Page, card: Locator, year: number): Promise<void> {
  const all = card.locator("[data-all-years]").first();
  if (!(await all.isVisible())) await openCardDetails(page, card);
  await all.click();
  await card.locator(`.year-picker:visible .year-chip[data-year="${year}"]`).click();
  await settle(page);
}

// La cifra grande della scheda dello stock, come la scrive il sito: dal primo anno del grafico all'anno
// scelto, la variazione della quota sul PIL in punti; scelto il primo anno, la quota di quell'anno.
function stockFigure(year: number): readonly string[] {
  const first = must(
    debt.stock.find(row => Number.isFinite(row.gdpShare)),
    "primo anno del debito"
  );
  if (year === first.year) return [`${year}, debito in % del PIL`, percent(debtRow(year).gdpShare)];
  const delta = Number((debtRow(year).gdpShare - first.gdpShare).toFixed(1));
  const sign = delta > 0 ? "+" : delta < 0 ? MINUS : "";
  return [`Dal ${first.year} al ${year}, debito in % del PIL`, `${sign}${num(Math.abs(delta), 1)}\u00a0punti`];
}

// Le cifre di contorno di una scheda, dentro «Dettagli, metodo e fonte» (lo apre se serve).
async function readoutOf(page: Page, card: Locator): Promise<string> {
  await openCardDetails(page, card);
  return textOf(card.locator(".playground-readout").first());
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
    // D38: il commutatore è uno per pagina, nell'apertura (#value-mode-switch).
    assert.equal(await euroSwitchChecked(valueSwitch(revalued)), "true", "la pagina si apre in euro di oggi");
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

// La prima schermata secondo il design system (03-page-anatomy): titolo, frase e l'inizio della risposta
// sopra la piega; del grafico basta l'inizio. Con D38 l'anno si sceglie sul grafico: fra la cifra e il
// grafico non c'è più la fila degli anni, e «Tutti gli anni ▾» sta dentro «Dettagli, metodo e fonte».
check(
  run,
  "DEB-04",
  "a 390×844 si vedono h1, frase, cifra della prima scheda e l'inizio del grafico; fra la cifra e il grafico nessun comando dell'anno, e prima della frase nessun comando",
  async ({ open }) => {
    const page = await open(DEB_PATH);
    const screen = await firstScreen(page);
    assert.ok(screen.h1InFirstScreen && screen.answerInFirstScreen, "titolo e frase nella prima schermata");
    assert.deepEqual(screen.controlsBeforeAnswer, [], "nessun comando prima della frase");
    const figure = must(await page.locator("#debt-playground [data-playground-answer] b").first().boundingBox(), "la cifra della prima scheda");
    assert.ok(figure.y + figure.height <= FIRST_SCREEN.height, `la cifra della prima scheda finisce a ${Math.round(figure.y + figure.height)} px`);
    const chart = must(await page.locator("#debt-playground-stage .stage-echart").boundingBox(), "il grafico");
    assert.ok(chart.y < FIRST_SCREEN.height, `il grafico parte a ${Math.round(chart.y)} px, fuori dalla prima schermata`);
    const loose = await page
      .locator("#debt-playground :is([data-all-years], .year-chip, [data-compare-start])")
      .evaluateAll(list => list.filter(element => element.closest("details.card-details") === null).length);
    assert.equal(loose, 0, "i comandi dell'anno stanno dentro «Dettagli, metodo e fonte»");
  }
);

// D38: tre schede in vista; forma e durata del debito stanno insieme dietro un solo «Altre domande sul
// debito», chiuso.
check(
  run,
  "DEB-05",
  "in ordine: stock, interessi, detentori, «Altre domande sul debito» chiuso, confronto europeo, poi «Continua» e le altre domande",
  async ({ open }) => {
    const page = await open(DEB_PATH);
    // «Continua» sta dentro il blocco «Dove andare adesso» (.related-questions), dopo il suo inizio.
    const order = ["#debt-playground", "#debt-interest", "#debt-holders", "#debt-more", "#confronto-europeo", ".related-questions", ".next-chapter"];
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
    const more = page.locator("#debt-more");
    assert.equal(await more.evaluate(details => details instanceof HTMLDetailsElement && details.open), false, "«Altre domande sul debito» parte chiuso");
    assert.equal(await textOf(more.locator("> summary")), "Altre domande sul debito");
    assert.deepEqual(
      (await more.locator("article h2").allTextContents()).map(normalizeText),
      ["In che forma è il debito?", "Con quale durata è emesso il debito?"],
      "dentro, le due domande su forma e durata"
    );
    // Il capitolo europeo non ha più un'apertura propria (integrazione aaf06e26): la sua sola domanda è quella della scheda.
    assert.equal(await textOf(page.locator("#confronto-europeo h2").first()), "Dove si colloca l’Italia fra i 27 Stati UE?");
    assert.equal(await textOf(page.locator("#debt-playground h2")), "Quanto è grande il debito?");
    assert.equal(await textOf(page.locator("#debt-interest h2")), "Quanto ci costano gli interessi?");
    assert.equal(await textOf(page.locator("#debt-holders h2")), "Chi possiede il debito?");
  }
);

// D38: la scheda dello stock disegna una linea sola, la quota sul PIL; l'interruttore «In euro / In %
// del PIL» non c'è più e il debito in euro dello stesso anno è una cifra di contorno nei dettagli.
check(
  run,
  "DEB-06",
  "la scheda dello stock disegna solo la quota sul PIL; nei dettagli c'è il debito in euro dello stesso anno, che segue l'anno scelto",
  async ({ open }) => {
    const page = await open(DEB_PATH, { width: 1280, height: HEIGHTS[1280] });
    const card = stockCard(page);
    const chart = card.locator(".stage-echart");
    assert.equal(await card.locator("[data-stage-value]").count(), 0, "nessun interruttore della misura");
    assert.equal(await chart.getAttribute("aria-valuetext"), `${LATEST_DEBT.year}: ${percent(LATEST_DEBT.gdpShare)}`);
    assert.deepEqual((await bigFigure(card)).slice(0, 2), stockFigure(LATEST_DEBT.year));
    assert.ok(
      (await readoutOf(page, card)).includes(`In euro, ${LATEST_DEBT.year} ${billions(LATEST_DEBT.euro)}`),
      "nei dettagli c'è il debito in euro dello stesso anno"
    );
    await pickYear(page, card, 2000);
    assert.equal(await chart.getAttribute("aria-valuetext"), `2000: ${percent(debtRow(2000).gdpShare)}`, "il grafico segue l'anno scelto");
    assert.deepEqual((await bigFigure(card)).slice(0, 2), stockFigure(2000));
    assert.ok((await readoutOf(page, card)).includes(`In euro, 2000 ${billions(debtRow(2000).euro)}`), "gli euro dei dettagli seguono l'anno scelto");
  }
);

check(run, "DEB-07", "scegliere un anno da «Tutti gli anni», dal grafico o dalla tastiera porta la cifra grande a quell'anno", async ({ open }) => {
  const page = await open(DEB_PATH, { width: 1280, height: HEIGHTS[1280] });
  const card = stockCard(page);
  const chart = card.locator(".stage-echart");
  await pickYear(page, card, 2023);
  assert.deepEqual((await bigFigure(card)).slice(0, 2), stockFigure(2023), "«Tutti gli anni»");
  assert.equal(await card.locator("[data-all-years]").getAttribute("aria-label"), "Tutti gli anni, scelto il 2023");
  await pickYear(page, card, 2000);
  assert.deepEqual((await bigFigure(card)).slice(0, 2), stockFigure(2000), "un anno lontano dall'elenco di tutti gli anni");
  assert.equal(await card.locator("[data-all-years]").getAttribute("aria-label"), "Tutti gli anni, scelto il 2000");
  await clickChart(page, chart, 0.5);
  const clicked = Number(must(must(/^(\d{4}): /.exec(must(await chart.getAttribute("aria-valuetext"), "aria-valuetext")), "anno")[1], "anno"));
  assert.notEqual(clicked, 2000, "il clic sul grafico sceglie un altro anno");
  assert.deepEqual((await bigFigure(card)).slice(0, 2), stockFigure(clicked), "clic sul grafico");
  await chart.focus();
  await page.keyboard.press("ArrowLeft");
  await settle(page);
  assert.deepEqual((await bigFigure(card)).slice(0, 2), stockFigure(clicked - 1), "freccia sinistra: un anno prima");
  await page.keyboard.press("ArrowRight");
  await settle(page);
  assert.deepEqual((await bigFigure(card)).slice(0, 2), stockFigure(clicked), "freccia destra: un anno dopo");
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
    await startCompare(card);
    await settle(page);
    assert.equal(await card.locator("[data-compare-from]").isVisible(), true, "compare il menu Da");
    assert.equal(await card.locator("[data-compare-to]").isVisible(), true, "compare il menu A");
    assert.equal(await panel.isVisible(), true, "il confronto parte");
    await card.locator("[data-compare-exit]").click();
    await settle(page);
    assert.equal(await panel.isVisible(), false, "«Esci dal confronto» lo toglie");
  }
);

check(run, "DEB-07", "a 390 px la finestra «Tutti gli anni» sceglie un anno e gli euro dei dettagli seguono", async ({ open }) => {
  const page = await open(DEB_PATH);
  const card = stockCard(page);
  await pickYear(page, card, 2000);
  assert.deepEqual((await bigFigure(card)).slice(0, 2), stockFigure(2000));
  assert.equal(await card.locator("[data-all-years]").getAttribute("aria-label"), "Tutti gli anni, scelto il 2000");
  assert.ok((await readoutOf(page, card)).includes(`In euro, 2000 ${billions(debtRow(2000).euro)}`), "gli euro dei dettagli sono dell'anno scelto");
});

// Con D38 il commutatore «Come pubblicato / Rivalutato a oggi» è uno per pagina, nell'apertura.
async function openRealStock(open: (path: string, options?: OpenOptions) => Promise<Page>): Promise<{ page: Page; card: Locator }> {
  const page = await open(DEB_PATH, { width: 1280, height: HEIGHTS[1280] });
  await toggleEuroSwitch(valueSwitch(page));
  await settle(page);
  assert.equal(await euroSwitchChecked(valueSwitch(page)), "true", "«Rivalutato a oggi» scelto");
  return { page, card: stockCard(page) };
}

check(
  run,
  "DEB-10",
  "con «Rivalutato a oggi» scelto la quota del 2000 resta uguale e il debito in euro del 2000 resta come pubblicato, e lo dice",
  async ({ open }) => {
    const { page, card } = await openRealStock(open);
    await pickYear(page, card, 2000);
    assert.deepEqual((await bigFigure(card)).slice(0, 2), stockFigure(2000), "la quota non cambia con la rivalutazione");
    const readout = await readoutOf(page, card);
    assert.ok(readout.includes(`In euro, 2000 ${billions(debtRow(2000).euro)}`), `la cifra è quella pubblicata: ${readout}`);
    assert.match(readout, /euro come pubblicati dalla fonte/);
  }
);

check(
  run,
  "DEB-12",
  "nella scheda degli interessi: «Tutti gli anni», e con «Rivalutato a oggi» scelto la cifra grande rivalutata e quella pubblicata nei dettagli",
  async ({ open }) => {
    const page = await open(DEB_PATH, { width: 1280, height: HEIGHTS[1280] });
    const card = page.locator("#debt-interest");
    await toggleEuroSwitch(valueSwitch(page));
    await settle(page);
    assert.equal(await euroSwitchChecked(valueSwitch(page)), "true");
    await pickYear(page, card, 2023);
    const row = must(
      stateAccount.series.find(item => item.year === 2023),
      "state-account 2023"
    );
    const nominal = row.actual.interestSpending;
    const factor = must(revaluation(2023), "fattore 2023");
    const big = await bigFigure(card);
    assert.deepEqual(
      big.slice(0, 2),
      ["2023, spesa per interessi nel bilancio dello Stato", billions(nominal * factor)],
      `la cifra rivalutata ${billions(nominal * factor)} è la cifra grande`
    );
    assert.match(must(big[2], "la nota della cifra"), /rivalutati a oggi/, "la nota dice che è rivalutata");
    assert.ok((await readoutOf(page, card)).includes(`Come pubblicato: ${billions(nominal)}`), "la cifra come pubblicata sta nei dettagli");
    await dragChart(page, card.locator(".stage-echart"), 0.3, 0.8);
    assert.equal(await card.locator(".timeline-compare").isVisible(), true, "il trascinamento apre il confronto");
  }
);

// D38: la scheda degli interessi non ha più l'interruttore «In euro / In % delle spese finali» né la
// riga del saldo primario; la quota sulle spese finali è una cifra di contorno nei dettagli.
check(
  run,
  "DEB-13",
  "la quota degli interessi sulle spese finali sta nei dettagli, detta calcolo del portale; nessun interruttore della misura",
  async ({ open }) => {
    const page = await open(DEB_PATH, { width: 1280, height: HEIGHTS[1280] });
    const card = page.locator("#debt-interest");
    const latest = must(stateAccount.series.at(-1), "state-account");
    const share = (100 * latest.actual.interestSpending) / latest.actual.finalSpending;
    assert.equal(await card.locator('[data-stage-key="unit"]').count(), 0, "nessun interruttore della misura");
    assert.deepEqual((await bigFigure(card)).slice(0, 2), [
      `${latest.year}, spesa per interessi nel bilancio dello Stato`,
      billions(latest.actual.interestSpending)
    ]);
    const cell = card.locator(".playground-readout > div", { has: page.locator("span", { hasText: `Sulle spese finali, ${latest.year}` }) });
    await openCardDetails(page, card);
    assert.equal(await textOf(cell.locator("b")), percent(share), "la quota sulle spese finali");
    assert.match(await textOf(cell.locator("small")), /calcolo del portale/);
  }
);

// D38: le scomposizioni sono un elenco solo; ogni riga è un pulsante con nome, barra e «% · €» sulla
// stessa riga. Toccare una riga ne mette il dettaglio in testa a «Dettagli, metodo e fonte».
async function rowEntry(card: Locator, key: string): Promise<{ label: string; button: Locator }> {
  const button = card.locator(`button.bar-row[data-stage-key="slice"][data-stage-value="${key}"]`);
  return { label: normalizeText(must(await button.locator(".bar-row-name").textContent(), `etichetta di ${key}`)), button };
}

// Il dettaglio della riga scelta: la prima cifra dei dettagli.
function rowDetail(card: Locator): Locator {
  return card.locator(".playground-readout > div").first();
}

async function detailsOpen(card: Locator): Promise<boolean> {
  return card
    .locator("details.card-details")
    .first()
    .evaluate(details => details instanceof HTMLDetailsElement && details.open);
}

const HOLDERS_LATEST = must(debt.holders.at(-1), "debt.holders");
const HOLDER_KEYS = ["restOfWorld", "otherBanks", "centralBank", "householdsOther", "otherFinancial", "nonFinancialCorp"] as const;

check(
  run,
  "DEB-14",
  "toccare una riga dei detentori (nome o barra) la sceglie e mette nei dettagli la voce con la sua quota e i suoi euro",
  async ({ open }) => {
    const page = await open(DEB_PATH, { width: 1280, height: HEIGHTS[1280] });
    const card = page.locator("#debt-holders");
    const total = debtRow(HOLDERS_LATEST.year).euro;
    for (const key of HOLDER_KEYS) {
      const { label, button } = await rowEntry(card, key);
      const value = HOLDERS_LATEST[key];
      const share = percent((100 * value) / total);
      assert.equal(await textOf(button.locator(".bar-row-figure")), `${share} · ${billions(value)}`, `${key}: «% · €» sulla stessa riga`);
      await button.click();
      await settle(page);
      assert.equal(await button.getAttribute("aria-pressed"), "true");
      assert.equal(await detailsOpen(card), true, `${key}: i dettagli si aprono`);
      assert.equal(await textOf(rowDetail(card).locator("span")), `${label}, ${HOLDERS_LATEST.year}`, key);
      assert.equal(await textOf(rowDetail(card).locator("b")), share, `${key}: quota`);
      const note = await textOf(rowDetail(card).locator("small"));
      assert.ok(note.startsWith(billions(value)), `${key}: «${note}» deve cominciare con «${billions(value)}»`);
    }
    // La barra della riga, non il suo nome.
    const { label, button } = await rowEntry(card, "otherBanks");
    await button.locator(".bar-row-track").click();
    await settle(page);
    assert.equal(await button.getAttribute("aria-pressed"), "true", "toccare la barra sceglie la sua voce");
    assert.equal(await textOf(rowDetail(card).locator("span")), `${label}, ${HOLDERS_LATEST.year}`, "il dettaglio è la voce toccata");
  }
);

check(run, "DEB-15", "con una voce scelta, cambiare anno lascia la voce quella scelta", async ({ open }) => {
  const page = await open(DEB_PATH, { width: 1280, height: HEIGHTS[1280] });
  const card = page.locator("#debt-holders");
  const { label, button } = await rowEntry(card, "householdsOther");
  await button.click();
  await settle(page);
  await pickYear(page, card, 2023);
  assert.equal(await button.getAttribute("aria-pressed"), "true", "la voce resta scelta");
  assert.equal(await textOf(rowDetail(card).locator("span")), `${label}, 2023`);
  assert.equal(
    await textOf(rowDetail(card).locator("b")),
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

// D38: forma e durata del debito stanno dietro «Altre domande sul debito» (#debt-more), chiuso.
for (const scene of ["instruments", "maturity"] as const) {
  check(
    run,
    "DEB-16",
    `aperto «Altre domande sul debito», la scheda «${scene}» si disegna alla larghezza giusta e funziona come i detentori`,
    async ({ open }) => {
      const page = await open(DEB_PATH, { width: 1280, height: HEIGHTS[1280] });
      await page.locator("#debt-more > summary").click();
      await settle(page);
      const card = page.locator(`#debt-${scene}`);
      assert.equal(await card.isVisible(), true, "la scheda si vede");
      const rows = card.locator('button.bar-row[data-stage-key="slice"]');
      assert.ok((await rows.count()) >= 3, "ci sono le voci");
      const widths = await rows.locator(".bar-row-bar").evaluateAll(bars => bars.map(bar => bar.getBoundingClientRect().width));
      assert.ok(
        widths.some(width => width > 20),
        `le barre non sono a larghezza zero (${widths.map(width => Math.round(width)).join(", ")})`
      );
      const second = rows.nth(1);
      const label = normalizeText(must(await second.locator(".bar-row-name").textContent(), "etichetta"));
      await second.click();
      await settle(page);
      assert.equal(await second.getAttribute("aria-pressed"), "true");
      assert.ok((await textOf(rowDetail(card).locator("span"))).startsWith(label), "il dettaglio è la voce scelta");
      await pickYear(page, card, 2023);
      assert.equal(await second.getAttribute("aria-pressed"), "true", "la voce resta dopo il cambio di anno");
      assert.ok((await textOf(rowDetail(card).locator("span"))).endsWith("2023"), "il dettaglio è dell'anno scelto");
    }
  );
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

// DEB-17 (era un DIFETTO NOTO, corretto con la #45): la scheda deve essere al suo posto a ogni apertura,
// non solo di solito; il controllo apre l'indirizzo quattro volte.
const DEB_DEEP_LINK_TRIES = 4;

// Il testo di un elemento anche dentro un «Dettagli» chiuso (innerText lì è vuoto).
async function contentOf(locator: Locator): Promise<string> {
  return normalizeText(must(await locator.textContent(), "testo"));
}

check(run, "DEB-17", "?scene=holders&anno=2021&voce=householdsOther scorre ai detentori con quell'anno e quella voce, a ogni apertura", async ({ open }) => {
  for (let attempt = 1; attempt <= DEB_DEEP_LINK_TRIES; attempt += 1) {
    const page = await open(`${DEB_PATH}?scene=holders&anno=2021&voce=householdsOther`, { width: 1280, height: HEIGHTS[1280] });
    const card = page.locator("#debt-holders");
    await page.waitForTimeout(300);
    await waitForScrollEnd(page);
    const top = await card.evaluate(element => element.getBoundingClientRect().top);
    assert.ok(Math.abs(top - 96) <= 24, `apertura ${attempt}: il bordo superiore della scheda sta a circa 96 px (è a ${Math.round(top)})`);
    const { label, button } = await rowEntry(card, "householdsOther");
    assert.equal(await button.getAttribute("aria-pressed"), "true", "la voce è scelta");
    // D38: il dettaglio della voce scelta sta in testa ai dettagli, l'anno in «Tutti gli anni».
    assert.equal(await contentOf(rowDetail(card).locator("span")), `${label}, 2021`);
    assert.equal(await card.locator("[data-all-years]").getAttribute("aria-label"), "Tutti gli anni, scelto il 2021");
    await page.context().close();
  }
});

check(run, "DEB-17", "?scene=maturity apre «Altre domande sul debito» e la pagina scorre alla scheda della durata, a ogni apertura", async ({ open }) => {
  for (let attempt = 1; attempt <= DEB_DEEP_LINK_TRIES; attempt += 1) {
    const page = await open(`${DEB_PATH}?scene=maturity&anno=2022&voce=y10to30`, { width: 1280, height: HEIGHTS[1280] });
    await page.waitForTimeout(300);
    await waitForScrollEnd(page);
    assert.equal(
      await page.locator("#debt-more").evaluate(details => details instanceof HTMLDetailsElement && details.open),
      true,
      "«Altre domande sul debito» si apre"
    );
    const top = await page.locator("#debt-maturity").evaluate(element => element.getBoundingClientRect().top);
    assert.ok(Math.abs(top - 96) <= 24, `apertura ${attempt}: il bordo superiore della scheda sta a circa 96 px (è a ${Math.round(top)})`);
    assert.equal(await page.locator('#debt-maturity [data-stage-key="slice"][data-stage-value="y10to30"]').getAttribute("aria-pressed"), "true");
    await page.context().close();
  }
});

check(
  run,
  "DEB-18",
  "«Condividi» su una scheda porta l'indirizzo con lo stato, e aperto in una pagina nuova rifà la stessa vista; la scheda degli interessi ha «Condividi»",
  async ({ open }) => {
    const page = await open(DEB_PATH, { width: 1280, height: HEIGHTS[1280], share: "clipboard" });
    const card = stockCard(page);
    await pickYear(page, card, 2020);
    // «Condividi» sta in «Dettagli, metodo e fonte» (D38), già aperto da pickYear.
    await card.locator(".playground-share").click();
    await page.waitForTimeout(300);
    const [shared] = await sharedUrls(page);
    assert.ok(shared !== undefined, "l'indirizzo è stato copiato");
    const url = new URL(shared);
    assert.equal(url.searchParams.get("scene"), "stock");
    assert.equal(url.searchParams.get("anno"), "2020");
    const reopened = await open(`${url.pathname}${url.search}`, { width: 1280, height: HEIGHTS[1280] });
    assert.deepEqual((await bigFigure(stockCard(reopened))).slice(0, 2), stockFigure(2020));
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

// D38 (#40, 5effc83a): il riquadro europeo è una scheda leggera di classifica, con la riga di buco
// «… altri N paesi …»; anno e misura stanno nei dettagli, la classifica completa è la tabella dei
// dettagli (niente più «Apri la classifica completa»), la storia è chiusa dietro «Come è cambiato nel tempo?».
function europeRanking(page: Page): Locator {
  return page.locator('[data-europe="debt"] article.europe-ranking');
}

check(
  run,
  "DEB-20",
  "il riquadro europeo: niente «Che cosa confrontiamo»; anno e misura nei dettagli, con la classifica completa in tabella; la serie storica ha i suoi paesi",
  async ({ open }) => {
    const page = await open(DEB_PATH, { width: 1280, height: HEIGHTS[1280] });
    const europe = page.locator('[data-europe="debt"]');
    await europe.scrollIntoViewIfNeeded();
    assert.equal(await europe.getByText("Che cosa confrontiamo").count(), 0, "nessun menu «Che cosa confrontiamo»");
    await openCardDetails(page, europeRanking(page));
    assert.equal(await europeRanking(page).locator('details.card-details select[data-control="year"]').count(), 1, "il menu dell'anno, nei dettagli");
    assert.ok((await europeRanking(page).locator("details.card-details [data-europe-unit]:visible").count()) >= 2, "le pillole della misura, nei dettagli");
    // 27 è il numero degli Stati dell'Unione, non una cifra dei dati.
    assert.equal(await europeRanking(page).locator("details.card-details table tbody tr").count(), 27, "la classifica completa dei 27 paesi");
    const years = europeRanking(page).locator('select[data-control="year"] option');
    const earlier = must(await years.nth(3).getAttribute("value"), "anno");
    await europeRanking(page).locator('select[data-control="year"]').selectOption(earlier);
    await settle(page);
    assert.match(await textOf(europeRanking(page).locator(".card-caption")), new RegExp(earlier), "la didascalia segue l'anno scelto");
    await openCardDetails(page, europeRanking(page));
    await europeRanking(page).locator("[data-europe-unit='perCapita']").click();
    await settle(page);
    assert.match(await textOf(europeRanking(page).locator(".card-caption")), /abitante/, "la misura segue");
    const history = europe.locator("details.europe-history-panel");
    assert.equal(await history.evaluate(details => details instanceof HTMLDetailsElement && details.open), false, "la serie storica parte chiusa");
    await history.locator("> summary").click();
    await settle(page);
    assert.ok((await history.locator("[data-history-add] option").count()) > 2, "la serie storica ha il suo elenco di paesi");
  }
);

check(run, "DEB-21", "nel riquadro europeo la pillola «% della spesa» non c'è", async ({ open }) => {
  const page = await open(DEB_PATH, { width: 1280, height: HEIGHTS[1280] });
  const europe = page.locator('[data-europe="debt"]');
  await openCardDetails(page, europeRanking(page));
  assert.equal(await europe.locator('[data-europe-unit="spending"]').isVisible(), false, "la pillola non si vede");
  assert.equal(await europe.locator('[data-europe-unit="gdp"]').isVisible(), true);
});

// D38: «Come pubblicato / Rivalutato a oggi» compare una volta per pagina, nell'apertura sotto la frase,
// mai dentro una scheda.
check(
  run,
  "DEB-22",
  "«Come pubblicato / Rivalutato a oggi» una volta sola, nell'apertura e in nessuna scheda; niente mazzo di schede, niente «Una domanda alla volta»",
  async ({ open }) => {
    const page = await open(DEB_PATH);
    assert.equal(await page.locator("main #value-mode-switch").count(), 1, "un solo commutatore");
    assert.equal(await page.locator("#debito > .section-heading #value-mode-switch").count(), 1, "sta nell'apertura");
    assert.equal(await page.locator("main .euro-switch, main .analysis-playground [data-value-mode]").count(), 0, "nessun commutatore nelle schede");
    const text = await pageText(page);
    assert.doesNotMatch(text, /Una domanda alla volta/);
    assert.equal(
      await page.locator("main .analysis-deck, main [data-scene-deck], main .scene-tabs, main [role='tablist']").count(),
      0,
      "nessun mazzo di schede"
    );
  }
);

check(run, "DEB-23", "la prima frase apre con l'importo e la quota sul PIL, mai con un rapporto o una differenza", async ({ open }) => {
  const page = await open(DEB_PATH);
  const sentence = await textOf(page.locator("#debito-intro-answer"));
  assert.match(sentence, /^A fine \d{4} il debito pubblico italiano vale [\d.]+,\d\smld\s€, il [\d.]+,\d% del PIL\.$/);
  assert.doesNotMatch(sentence, /punti|sotto il|\+\d/);
});

check(run, "DEB-24", "con «Rivalutato a oggi» scelto gli anni pubblicati restano tutti nel grafico dello stock", async ({ open }) => {
  const { card } = await openRealStock(open);
  const years = debt.stock.map(row => row.year);
  // data-years porta il prefisso «menu:» quando gli anni si scelgono da «Tutti gli anni».
  const listed = must(await card.locator(".timeline-controls").getAttribute("data-years"), "data-years").replace(/^menu:/, "");
  assert.equal(listed, years.join(","), "«Tutti gli anni» ha tutti gli anni");
  const options = await card.locator("[data-compare-from] option").evaluateAll(list => list.map(option => option.getAttribute("value") ?? ""));
  assert.deepEqual(options.map(Number), years, "il confronto offre tutti gli anni pubblicati");
  assert.match(
    must(await card.locator(".stage-echart").getAttribute("aria-label"), "aria-label"),
    new RegExp(`dal ${String(years[0])} al ${String(years.at(-1))}`)
  );
});

check(run, "DEB-25", "toccando una barra dei detentori né la cifra grande né il dettaglio restano sul totale dell'anno", async ({ open }) => {
  const page = await open(DEB_PATH, { width: 1280, height: HEIGHTS[1280] });
  const card = page.locator("#debt-holders");
  const total = billions(debtRow(HOLDERS_LATEST.year).euro);
  await card.locator('button.bar-row[data-stage-value="centralBank"] .bar-row-track').click();
  await settle(page);
  const big = await bigFigure(card);
  assert.ok(!big.includes("100%") && !big.includes(total), `la cifra grande non è il totale dell'anno: ${big.join(" / ")}`);
  assert.notEqual(await textOf(rowDetail(card).locator("b")), "100%");
  assert.ok(!(await textOf(rowDetail(card))).includes(total), "il dettaglio non è il totale dell'anno");
  assert.ok((await textOf(rowDetail(card).locator("span"))).includes(","), "il dettaglio porta il nome della voce toccata");
});

// ─── Home (/) ────────────────────────────────────────────────────────────────────────────────
// La home sul modello A2 (28 ottobre 2026): la domanda del sito, la risposta in una frase, poi quattro
// domande che si seguono. Le cifre attese si calcolano qui dallo snapshot, a mano.

const HOME_ROW = must(stateAccount.series.at(-1), "state-account: l'ultimo anno");
const HOME_SPENDING = HOME_ROW.actual.finalSpending;
const HOME_REVENUE = HOME_ROW.actual.finalRevenue;
const HOME_GAP = HOME_SPENDING - HOME_REVENUE;
const HOME_PHONE = { width: 390, height: HEIGHTS[390] } as const;
const HOME_DESKTOP = { width: 1280, height: HEIGHTS[1280] } as const;

// Le missioni dell'anno, sommando spesa corrente e in conto capitale, dalla più grande.
const HOME_MISSIONS = ((): readonly number[] => {
  const totals = new Map<string, number>();
  for (const group of ["currentSpending", "capitalSpending"] as const)
    for (const items of Object.values(HOME_ROW.deepDetails[group])) for (const item of items) totals.set(item.code, (totals.get(item.code) ?? 0) + item.value);
  return [...totals.values()].filter(value => value > 0).sort((a, b) => b - a);
})();

const HOME_LEAD = `Nel ${HOME_ROW.year} lo Stato ha autorizzato ${billions(HOME_SPENDING)} di spese e prevede ${billions(HOME_REVENUE)} di entrate: ${billions(HOME_GAP)} restano da finanziare.`;

check(run, "HOME-01", "l'h1 «Come siamo messi?» si vede, sotto la frase con le tre cifre e la riga della fonte", async ({ open }) => {
  const page = await open("/", HOME_PHONE);
  const h1 = page.locator("main h1");
  assert.equal(await textOf(h1), "Come siamo messi?");
  assert.equal(await h1.isVisible(), true);
  assert.equal(await textOf(page.locator(".home-lead")), normalizeText(HOME_LEAD));
  assert.match(await textOf(page.locator(".home-source")), /^Ragioneria generale dello Stato \(MEF\), rendiconto \d{4}\. Sono previsioni definitive/);
});

check(run, "HOME-05", "all'apertura la home chiede solo state-account e inflation", async ({ open }) => {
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
  assert.deepEqual([...new Set(requested)].sort(), ["/data/inflation.json", "/data/state-account.json"]);
});

check(
  run,
  "HOME-46",
  "a 390×844 la prima schermata ha h1, frase, «Domanda 1 di 4» e la cifra da finanziare; le due barre stanno sulla stessa scala",
  async ({ open }) => {
    const page = await open("/", HOME_PHONE);
    const screen = await firstScreen(page);
    assert.ok(screen.h1InFirstScreen && screen.answerInFirstScreen, "titolo e frase nella prima schermata");
    const card = page.locator("#da-finanziare");
    assert.equal(await textOf(card.locator(".thread-question")), "Domanda 1 di 4");
    const value = card.locator('[data-lead="home-gap-value"]');
    const figure = must(await value.boundingBox(), "la cifra da finanziare");
    assert.ok(figure.y + figure.height <= HOME_PHONE.height, `la cifra finisce a ${Math.round(figure.y + figure.height)} px`);
    assert.equal(await textOf(value), normalizeText(billions(HOME_GAP)));
    const [spending, revenue] = await card.locator(".answer-bars .bar-row-bar").evaluateAll(bars => bars.map(bar => bar.getBoundingClientRect().width));
    const track = await card
      .locator(".answer-bars .bar-row-track")
      .first()
      .evaluate(node => node.getBoundingClientRect().width);
    assert.ok(Math.abs(must(spending, "barra delle spese") - track) <= 1, "le spese sono la barra intera");
    assert.ok(Math.abs(must(revenue, "barra delle entrate") - track * (HOME_REVENUE / HOME_SPENDING)) <= 1.5, "le entrate stanno sulla stessa scala");
  }
);

check(run, "HOME-47", "le domande 2, 3 e 4 seguono nell'ordine, e la 2 e la 3 riprendono la cifra della risposta prima", async ({ open }) => {
  const page = await open("/", HOME_DESKTOP);
  const counters = (await page.locator("main .thread-question").allTextContents()).map(normalizeText);
  assert.deepEqual(counters, ["Domanda 1 di 4", "Domanda 2 di 4", "Domanda 3 di 4", "Domanda 4 di 4"]);
  assert.equal(await textOf(page.locator("#dove-vanno-title")), `E dove vanno i ${num(HOME_SPENDING / 1e9, 1)}${NBSP}miliardi?`);
  assert.equal(await textOf(page.locator("#da-dove-arrivano-title")), `E da dove arrivano i ${num(HOME_REVENUE / 1e9, 1)}?`);
  assert.equal(await textOf(page.locator("#sempre-cosi-title")), "È sempre stato così?");
});

check(
  run,
  "HOME-48",
  "«E dove vanno»: otto missioni dalla più grande, la prima sola in primario; una riga si apre col nome del rendiconto, anche da tastiera",
  async ({ open }) => {
    const page = await open("/", HOME_PHONE);
    const card = page.locator("#dove-vanno");
    const figures = (await card.locator(".answer-bars .bar-row-figure").allTextContents()).map(figureOf);
    assert.deepEqual(
      figures,
      HOME_MISSIONS.slice(0, 8).map(value => Number((value / 1e9).toFixed(1))),
      "le otto missioni più grandi, nell'ordine"
    );
    assert.equal(await card.locator(".answer-bars .bar-row-bar.is-answer").count(), 1, "una sola barra in primario");
    assert.equal(await textOf(card.locator('[data-lead="home-missions-value"]')), normalizeText(billions(must(HOME_MISSIONS[0], "prima missione"))));
    const second = card.locator(".bar-row-more").nth(1);
    await second.locator("> summary").click();
    await settle(page);
    assert.equal(await second.evaluate(node => node instanceof HTMLDetailsElement && node.open), true, "il tocco apre la riga");
    assert.match(await textOf(second.locator(".bar-row-official")), /^Nel rendiconto: «[^»]+»\./);
    await second.locator("> summary").focus();
    await page.keyboard.press("Enter");
    await settle(page);
    assert.equal(await second.evaluate(node => node instanceof HTMLDetailsElement && node.open), false, "Invio la richiude");
  }
);

check(run, "HOME-49", "«E da dove arrivano»: cinque imposte, l'IRPEF per prima; le altre imposte e le altre entrate nella frase sotto", async ({ open }) => {
  const page = await open("/", HOME_PHONE);
  const card = page.locator("#da-dove-arrivano");
  assert.equal(await card.locator(".answer-bars > li").count(), 5);
  assert.match(await textOf(card.locator(".bar-row-name").first()), /^IRPEF/);
  const figures = (await card.locator(".answer-bars .bar-row-figure").allTextContents()).map(figureOf);
  assert.deepEqual(
    figures,
    [...figures].sort((a, b) => b - a),
    "dalla più grande"
  );
  const rest = await textOf(card.locator('[data-lead="home-taxes-rest"]'));
  assert.match(rest, /^Le altre imposte insieme: .+\. Le altre entrate \(multe, dividendi, rimborsi\): /);
  assert.ok(rest.includes(normalizeText(billions(HOME_REVENUE - HOME_ROW.actual.taxRevenue))), rest);
});

// La frase della scheda scura, rifatta qui: il passo più grande fra due anni, il campo prima e il minimo dopo.
const HOME_HISTORY = ((): string => {
  const points = stateAccount.series.map(row => ({ year: row.year, value: row.actual.finalSpending - row.actual.finalRevenue }));
  const step = (at: number): number => Math.abs(must(points[at], "punto").value - must(points[at - 1], "punto").value);
  let index = 1;
  for (let at = 2; at < points.length; at += 1) if (step(at) > step(index)) index = at;
  const before = points.slice(0, index).map(point => point.value);
  const after = points.slice(index + 1).map(point => point.value);
  const pivot = must(points[index], "passo");
  const whole = (value: number): string => num(Math.round(value / 1e9), 0);
  const head = `Fino al ${must(points[index - 1], "anno prima").year} restavano da finanziare fra ${whole(Math.min(...before))} e ${whole(Math.max(...before))}${NBSP}mld${NBSP}€ l’anno.`;
  const tail = after.length
    ? `Nel ${pivot.year} ${num(pivot.value / 1e9, 1)}, e da allora mai meno di ${whole(Math.min(...after))}.`
    : `Nel ${pivot.year} ${num(pivot.value / 1e9, 1)}.`;
  return after.length && Math.min(...after) > Math.max(...before) ? `No. ${head} ${tail}` : `${head} ${tail}`;
})();

check(
  run,
  "HOME-50",
  "la scheda scura dice il campo prima del passo più grande, il passo e il minimo dopo, calcolati dallo snapshot; «Rivalutato a oggi» cambia il grafico, non la frase",
  async ({ open }) => {
    const page = await open("/", HOME_DESKTOP);
    const card = page.locator("#sempre-cosi");
    assert.equal(await card.locator(".analysis-card-dark").count(), 1, "una scheda scura");
    assert.equal(await page.locator("main .analysis-card-dark").count(), 1, "una sola per pagina");
    const answer = card.locator('[data-lead="home-history-answer"]');
    assert.equal(await textOf(answer), normalizeText(HOME_HISTORY));
    assert.doesNotMatch(await textOf(card), /covid|pandemia|crisi|guerra|crollo|perché|a causa/i, "cifre senza cause");
    const chart = card.locator("#home-history-chart");
    await chart.scrollIntoViewIfNeeded();
    await chart.locator("svg").first().waitFor({ state: "attached" });
    const label = await chart.getAttribute("aria-label");
    await card.locator(".card-details > summary").click();
    await settle(page);
    await toggleEuroSwitch(valueSwitch(page));
    await settle(page);
    assert.equal(await euroSwitchChecked(valueSwitch(page)), "true", "«Rivalutato a oggi» scelto");
    assert.equal(await textOf(answer), normalizeText(HOME_HISTORY), "la frase resta quella come pubblicata");
    assert.notEqual(await chart.getAttribute("aria-label"), label, "il grafico è ridisegnato");
  }
);

check(run, "HOME-32", "sul grafico della scheda scura trascinare da un anno a un altro apre il confronto, Esc lo chiude", async ({ open }) => {
  const page = await open("/", HOME_DESKTOP);
  const chart = page.locator("#home-history-chart");
  await chart.scrollIntoViewIfNeeded();
  await chart.locator("svg").first().waitFor({ state: "attached" });
  await settle(page);
  const panel = chart.locator("xpath=following::div[contains(@class,'timeline-compare')][1]");
  await dragChart(page, chart, 0.3, 0.8);
  assert.equal(await panel.isVisible(), true, "il trascinamento apre il confronto");
  assert.match(await textOf(panel), /^\d{4} → \d{4}/);
  await chart.focus();
  await page.keyboard.press("Escape");
  await settle(page);
  assert.equal(await panel.isVisible(), false, "Esc chiude il confronto");
});

check(run, "HOME-51", "senza JavaScript frase, cifre e larghezze delle barre sono già nell'HTML", async ({ open }) => {
  const page = await open("/", { javaScript: false });
  assert.equal(await textOf(page.locator(".home-lead")), normalizeText(HOME_LEAD));
  assert.equal(await textOf(page.locator('[data-lead="home-gap-value"]')), normalizeText(billions(HOME_GAP)));
  const widths = await page.locator(".answer-bars [data-lead-width]").evaluateAll(bars => bars.map(bar => bar.getAttribute("style") ?? ""));
  assert.equal(widths.length, 2 + 1 + 8 + 5, "barre delle spese e delle entrate, il pezzo che manca, otto missioni e cinque imposte");
  assert.ok(
    widths.every(style => /^width:\d+(?:\.\d)?%$/.test(style)),
    `larghezze scritte: ${widths.join(", ")}`
  );
  assert.ok(
    widths.some(style => style !== "width:0%"),
    "le larghezze non sono a zero"
  );
});

check(run, "HOME-52", "con «riduci movimento» le barre non si animano", async ({ open }) => {
  const page = await open("/", { ...HOME_PHONE, prepare: async target => target.emulateMedia({ reducedMotion: "reduce" }) });
  const animations = await page.locator(".answer-bars .bar-row-bar").evaluateAll(bars => bars.map(bar => getComputedStyle(bar).animationName));
  assert.ok(animations.length > 0);
  assert.deepEqual([...new Set(animations)], ["none"]);
});

check(run, "HOME-53", "niente carosello, diagramma di flusso, striscia del percorso né menu «Anno»", async ({ open }) => {
  const page = await open("/", HOME_DESKTOP);
  for (const selector of ["[data-question-carousel]", "#account-sankey", ".budget-path", ".budget-path-entry", "#account-year"])
    assert.equal(await page.locator(selector).count(), 0, `${selector} non c'è`);
});

for (const lang of ["it", "en"] as const) {
  check(
    run,
    "HOME-39",
    `in fondo «Altre domande che puoi fare»: le domande del menu tranne «I conti», «Previsto e speso» per prima (${lang})`,
    async ({ open }) => {
      const page = await open("/", { lang, ...HOME_DESKTOP });
      const section = page.locator(".home-questions");
      assert.equal(await textOf(section.locator("h2")), lang === "en" ? "More questions you can ask" : "Altre domande che puoi fare");
      const hrefs = await section.locator("a").evaluateAll(anchors => anchors.map(anchor => anchor.getAttribute("href") ?? ""));
      assert.equal(hrefs[0], lang === "en" ? "/en/previsto-e-speso" : "/previsto-e-speso");
      assert.equal(
        hrefs.some(href => href.includes("#conti")),
        false,
        "«I conti» è la home stessa"
      );
      assert.ok(hrefs.length >= 10, `${hrefs.length} domande`);
      if (lang === "en")
        assert.ok(
          hrefs.every(href => href.startsWith("/en/")),
          "i link inglesi restano sotto /en/"
        );
    }
  );
}
