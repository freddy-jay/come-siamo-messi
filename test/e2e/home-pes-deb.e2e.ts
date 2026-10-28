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
import { decodeEuropeSnapshot } from "../../src/site/europe-wire.ts";
import {
  isEuropeWireSnapshot,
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
const europe = decodeEuropeSnapshot(await readSnapshot("europe", isEuropeWireSnapshot));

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
    assert.equal(await textOf(page.locator("#confronto-europeo h2").first()), "Dove si colloca l’Italia?");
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

// La risposta del conto (D38), come la legge chi guarda: etichetta, cifra grande e una riga sotto.
// Le entrate previste sono uscite dalla riga (7d754339: stanno nel conto dei dettagli). Sotto la cifra,
// sull'ultimo anno e «Come pubblicato», la spesa per abitante (b9dfd24d, HOME-43); con «Rivalutato a
// oggi» «importi rivalutati a euro <anno>»; con un altro anno «Come pubblicato» niente.
function accountSentence(year: number, factor = 1, revalued = false): string {
  const actual = accountRow(year).actual;
  const head = `${year}, spese autorizzate dal bilancio dello Stato ${billions(actual.finalSpending * factor)}`;
  if (revalued) return `${head} importi rivalutati a euro ${LATEST_INFLATION_YEAR}`;
  if (year !== stateAccount.series.at(-1)?.year) return head;
  const cell = europe.series.populationJanuary?.NR?.["IT"]?.[String(year)];
  const population = cell?.value;
  if (typeof population !== "number" || cell?.flag !== "") return head;
  const perResident = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0 }).format(Math.round(actual.finalSpending / population / 10) * 10);
  return `${head} circa ${perResident}${NBSP}€ di spese autorizzate per abitante · calcolo del portale`;
}

const CAROUSEL_PAGES = ["/debito-pubblico", "/pensioni", "/lavoro", "/ricchezza", "/redditi"] as const;
const HOME_PHONE = { width: 390, height: HEIGHTS[390] } as const;
const HOME_DESKTOP = { width: 1280, height: HEIGHTS[1280] } as const;

// D38 (#49, c56e8426): anno, «Come pubblicato / Rivalutato a oggi», l'elenco completo con le due colonne
// e la nota sugli interessi stanno nell'unico «Dettagli, metodo e fonte» della scheda del conto
// (#account-details); «Un dato, tanti anni» sta dietro «Di più: la serie storica» (#history-more).
async function openDisclosure(page: Page, selector: string): Promise<void> {
  const details = page.locator(selector);
  if (!(await details.evaluate(element => element instanceof HTMLDetailsElement && element.open))) {
    await details.locator("> summary").click();
    await settle(page);
  }
}

async function openAccountDetails(page: Page): Promise<void> {
  await openDisclosure(page, "#account-details");
}

async function openHistory(page: Page): Promise<void> {
  await openDisclosure(page, "#history-more");
}

async function chooseAccountYear(page: Page, year: number): Promise<void> {
  await openAccountDetails(page);
  await page.locator("#account-year").selectOption(String(year));
  await settle(page);
}

async function chooseValueMode(page: Page, mode: "nominal" | "real"): Promise<void> {
  await openAccountDetails(page);
  await page.locator(`#value-mode-switch [data-value-mode="${mode}"]`).click();
  await settle(page);
}

// Il numero di voci di spesa di un anno: spesa corrente più conto capitale.
function spendingItems(year: number): number {
  const row = accountRow(year);
  return row.details.currentSpending.length + row.details.capitalSpending.length;
}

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
    // Anno e commutatore stanno nei dettagli della scheda (D38): chiusi non hanno posizione, quindi si apre prima.
    await openAccountDetails(page);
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
    // La risposta ha tre parti (etichetta, cifra, nota), ognuna con il suo data-lead: si leggono in ordine.
    const paragraph = must(/<p [^>]*data-account-answer[^>]*>(.*?)<\/p>/s.exec(body), "il testo di riserva nell'HTML")[1];
    // La nota del valore (<small data-account-value-note hidden>) è vuota nell'HTML: restano etichetta,
    // cifra e la riga per abitante (b9dfd24d).
    const parts = [...must(paragraph, "risposta").matchAll(/<(?:span|b|small)[^>]*>([^<]*)<\/(?:span|b|small)>/g)]
      .map(match => must(match[1], "parte"))
      .filter(part => part.trim() !== "");
    assert.equal(parts.length, 3, "etichetta, cifra e riga per abitante");
    assert.equal(parts.join(" ").replaceAll("&nbsp;", NBSP), accountSentence(LATEST_ACCOUNT.year), "il testo di riserva è quello dello snapshot");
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

check(
  run,
  "HOME-18",
  "cambiare «Anno» nei dettagli porta frase, elenco o diagramma e «Un dato, tanti anni» all'anno scelto; all'apertura è l'ultimo del rendiconto",
  async ({ open }) => {
    const page = await open("/", HOME_DESKTOP);
    const select = page.locator("#account-year");
    assert.equal(await select.inputValue(), String(LATEST_ACCOUNT.year), "all'apertura l'anno è l'ultimo del rendiconto");
    // La serie storica si apre prima: un grafico dentro un «Dettagli» chiuso non ha larghezza.
    await openHistory(page);
    await chooseAccountYear(page, 2023);
    assert.equal(await textOf(page.locator("[data-account-answer]")), accountSentence(2023));
    assert.equal(await textOf(page.locator("#account-edition")), "Rendiconto 2023");
    const actual = accountRow(2023).actual;
    const sankeyLabels = await page.locator("#account-sankey svg text").allTextContents();
    assert.ok(sankeyLabels.includes(billions(actual.finalSpending)), "il diagramma mostra le spese del 2023");
    assert.equal(await page.locator("#history-chart").getAttribute("aria-valuenow"), "2023", "«Un dato, tanti anni» segue l'anno");
    assert.ok((await textOf(page.locator("#history-comparison"))).startsWith("2023,"), "la cifra sotto il grafico è del 2023");
    const phone = await open("/", HOME_PHONE);
    await chooseAccountYear(phone, 2023);
    const totals = await phone.locator("[data-account-ledger-full] .account-ledger-group h3 strong").allTextContents();
    assert.deepEqual(
      totals.map(total => total.trim()),
      [billions(actual.finalRevenue), billions(actual.finalSpending)],
      "l'elenco completo del telefono segue l'anno"
    );
    const shown = await phone.locator("[data-account-ledger] > button[data-ledger-row] b").allTextContents();
    assert.ok(
      // La riga porta «% · €» (D38): l'importo è in coda.
      shown.some(text =>
        text.endsWith(
          billions(
            must(
              accountRow(2023).details.currentSpending.find(item => item.code === "7"),
              "voce 7 nel 2023"
            ).value
          )
        )
      ),
      "l'elenco in vista segue l'anno"
    );
  }
);

check(
  run,
  "HOME-19",
  "«Rivalutato a oggi»: importi in euro di oggi, la frase aggiunge la nota, si apre il pannello con i suoi due passaggi",
  async ({ open }) => {
    const page = await open("/", HOME_DESKTOP);
    await chooseAccountYear(page, 2023);
    await chooseValueMode(page, "real");
    const factor = must(revaluation(2023), "fattore 2023");
    assert.equal(await textOf(page.locator("[data-account-answer]")), accountSentence(2023, factor, true));
    assert.equal(await page.locator('#value-mode-switch [data-value-mode="real"]').getAttribute("aria-pressed"), "true");
    const panel = page.locator("#inflation-panel");
    assert.equal(await panel.isVisible(), true, "il pannello si apre");
    assert.equal(await textOf(panel.locator("h2")), "100 euro di ieri non sono 100 euro di oggi.");
    const steps = panel.locator("#inflation-example .flow-step");
    assert.equal(await steps.count(), 2, "l'esempio disegna i suoi due passaggi");
    const start = inflation.startYear;
    const expected = (100 * must(inflation.index[String(LATEST_INFLATION_YEAR)], "indice")) / must(inflation.index[String(start)], "indice");
    // Dalla #45 cifra e unità sono legate dallo spazio indivisibile (SITO-34).
    assert.equal(await textOf(steps.nth(0)), `${start} 100${NBSP}€ prezzo di riferimento`);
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
    await chooseValueMode(page, "real");
    assert.equal(await page.locator("#inflation-panel").isVisible(), true);
    assert.equal(new URL(page.url()).searchParams.get("euro"), "oggi", "la scelta esplicita diventa condivisibile");
    await page.locator("#inflation-panel-close").click();
    await settle(page);
    assert.equal(await page.locator("#inflation-panel").isVisible(), false, "la × chiude il pannello");
    assert.ok(
      (await textOf(page.locator("[data-account-answer]"))).endsWith(`importi rivalutati a euro ${LATEST_INFLATION_YEAR}`),
      "chiuso il pannello la rivalutazione resta"
    );
    await chooseValueMode(page, "nominal");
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
  // La riga sta nei dettagli della scheda del conto (D38): si misura aperta, come la vede chi legge.
  await openAccountDetails(page);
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

// D38 (#49, c56e8426): sul telefono in vista restano le quattro voci di spesa più grandi e una riga per
// entrate e «da finanziare»; l'elenco completo con le due colonne sta nei dettagli. Il sommario «Tutte le
// N voci di spesa» non c'è più.
check(
  run,
  "HOME-22",
  "sotto i 768 px al posto del diagramma c'è l'elenco: le quattro voci di spesa più grandi in vista, entrate previste e spese autorizzate con tutte le voci nei dettagli",
  async ({ open }) => {
    const page = await open("/", HOME_PHONE);
    assert.equal(await page.locator("[data-account-ledger]").isVisible(), true, "l'elenco c'è");
    assert.equal(await page.locator("#account-flow-visual").isVisible(), false, "il diagramma no");
    const shown = await page
      .locator("[data-account-ledger] > button[data-ledger-row]")
      .evaluateAll(rows => rows.map(row => row.querySelector("span")?.firstChild?.textContent?.trim()));
    assert.deepEqual(
      shown,
      ["Interventi e trasferimenti", "Investimenti", "Funzionamento dello Stato", "Interessi e oneri sul debito"],
      "le quattro più grandi, con i nomi riscritti"
    );
    assert.match(
      await textOf(page.locator("[data-account-ledger] .account-ledger-cover")),
      /entrate previste.*da finanziare/i,
      "una riga per entrate e «da finanziare»"
    );
    await openAccountDetails(page);
    const groups = page.locator("[data-account-ledger-full] .account-ledger-group");
    assert.deepEqual(await groups.locator("h3").evaluateAll(headings => headings.map(heading => heading.firstChild?.textContent?.trim())), [
      "Entrate previste",
      "Spese autorizzate"
    ]);
    assert.equal(await groups.nth(1).locator("> button[data-ledger-row]").count(), spendingItems(LATEST_ACCOUNT.year), "nei dettagli tutte le voci di spesa");
  }
);

check(run, "HOME-23", "scegliendo un anno con un numero diverso di voci l'elenco completo lo segue", async ({ open }) => {
  const page = await open("/", HOME_PHONE);
  const years = stateAccount.series.map(row => ({ year: row.year, count: spendingItems(row.year) }));
  const other = must(
    years.find(item => item.count !== must(years.at(-1), "anno").count),
    "un anno con un numero di voci diverso"
  );
  await chooseAccountYear(page, other.year);
  assert.equal(
    await page.locator("[data-account-ledger-full] .account-ledger-group").nth(1).locator("> button[data-ledger-row]").count(),
    other.count,
    `nel ${other.year}`
  );
  const doc = years.find(item => item.year === 2005);
  assert.equal(doc?.count, 8, "nel 2005 le voci sono 8, come dice il documento");
});

check(run, "HOME-24", "aperti i dettagli del conto, cambiare anno li lascia aperti con l'elenco completo", async ({ open }) => {
  const page = await open("/", HOME_PHONE);
  await chooseAccountYear(page, 2023);
  assert.equal(
    await page.locator("#account-details").evaluate(details => details instanceof HTMLDetailsElement && details.open),
    true,
    "i dettagli restano aperti"
  );
  assert.equal(await page.locator("[data-account-ledger-full] .account-ledger-group").first().isVisible(), true, "l'elenco completo si vede");
});

check(
  run,
  "HOME-25",
  "toccare «Interessi e oneri sul debito» apre il dettaglio col nome riscritto, «Nel rendiconto: …» col nome ufficiale e il suo importo, uguale a quello della riga",
  async ({ open }) => {
    const page = await open("/", HOME_PHONE);
    const row = page.locator('[data-account-ledger] button[data-ledger-row][data-child-code="7"]');
    const official = must(
      accountRow(LATEST_ACCOUNT.year).details.currentSpending.find(item => item.code === "7"),
      "voce 7 del conto"
    );
    // D38: la riga in vista porta «% · €» sulla stessa riga (nome, barra, quota sulle spese autorizzate, importo).
    const share = percent((100 * official.value) / LATEST_ACCOUNT.actual.finalSpending);
    assert.equal(await textOf(row.locator("b")), `${share} · ${billions(official.value)}`);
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
  // Su schermo largo, dove il diagramma si disegna: è un cursore da tastiera con la sua posizione già
  // prima del primo tasto (un role="slider" senza aria-valuenow non dice dove si trova).
  const wide = await open("/", { width: 1280, height: 900 });
  await wide.locator("#account-sankey svg").first().waitFor({ state: "attached" });
  assert.equal(await wide.locator("#account-sankey").getAttribute("role"), "slider");
  assert.equal(await wide.locator("#account-sankey").getAttribute("aria-valuenow"), "1");
  assert.ok(Number(await wide.locator("#account-sankey").getAttribute("aria-valuemax")) > 1);
  const page = await open("/", HOME_PHONE);
  // Le righe delle entrate stanno nell'elenco completo dei dettagli (D38).
  await openAccountDetails(page);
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
      // Le righe di variazione stanno nell'elenco completo dei dettagli (D38).
      await chooseAccountYear(page, 2023);
      const a = accountRow(2023).actual;
      const b = accountRow(2022).actual;
      const change = (now: number, before: number): string => {
        const value = 100 * (now / before - 1);
        return `${value > 0 ? "+" : value < 0 ? MINUS : ""}${num(Math.abs(value), 1)}% rispetto al 2022`;
      };
      const groups = page.locator("[data-account-ledger-full] .account-ledger-group");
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

// HOME-28 è ritirato con D38 (#49): sul telefono il pulsante «Apri il flusso completo» non c'è più, il
// conto è il solo elenco (il diagramma ridivideva lo stesso totale in un secondo disegno).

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
    if (target.id === "history-chart") await openHistory(page);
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
  await openHistory(page);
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
  await openHistory(page);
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
    // La nota di fonte sta nei dettagli della scheda del conto (D38): chiusa, il suo testo non si legge.
    await openAccountDetails(page);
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
  "nel conto niente tessere che ripetono la frase, niente nota di nove righe, una sola definizione di «Da finanziare», anche con i dettagli aperti",
  async ({ open }) => {
    for (const width of [390, 820, 1280] as const) {
      const page = await open("/", { width, height: HEIGHTS[width] });
      // D38: sul telefono il diagramma non c'è più e la definizione sta sotto l'elenco completo, nei
      // dettagli; da 768 px resta la frase sotto il diagramma. Con i dettagli aperti deve restare una sola.
      await openAccountDetails(page);
      const note = page.locator("#conti :is([data-account-flow-note], .account-ledger-balance p)").filter({ visible: true });
      assert.equal(await note.count(), 1, `una sola nota su «Da finanziare» in vista a ${width} px`);
      const lines = await note.evaluate(element =>
        Math.round(element.getBoundingClientRect().height / Number.parseFloat(getComputedStyle(element).lineHeight))
      );
      assert.ok(Number.isFinite(lines) && lines >= 1 && lines < 9, `la nota è di ${lines} righe a ${width} px`);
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

// D38 (#49): sul telefono il diagramma non c'è più; la larghezza più stretta in cui si disegna è 820 px.
check(run, "HOME-42", "alla larghezza più stretta col diagramma (820 px) il diagramma non taglia i nomi", async ({ open }) => {
  const page = await open("/", { width: 820, height: HEIGHTS[820] });
  assert.equal(await page.locator("#account-flow-visual").isVisible(), true, "a 820 px il diagramma c'è");
  const labels = await page.locator("#account-sankey svg text").allTextContents();
  assert.ok(labels.length > 0, "il diagramma ha i suoi nomi");
  const cut = labels.filter(label => label.includes("…") || label.includes("..."));
  assert.deepEqual(cut, [], "nomi tagliati nel diagramma");
});
