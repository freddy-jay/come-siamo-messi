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
  startE2E,
  toConfirm,
  waitForData,
  toggleEuroSwitch,
  euroSwitchChecked,
  valueSwitch
} from "./harness.ts";
import { E2EError, PROJECT_ROOT } from "./services.ts";
import {
  isAnalysesSnapshot,
  isDebtSnapshot,
  isStateAccountSnapshot,
  type AnalysesSnapshot,
  type DebtSnapshot,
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
// Sul modello A2 (CLAUDE.md, «Il modello A2»): l'apertura con la risposta, poi quattro domande che si
// seguono, forma e durata dentro «Altre domande sul debito», il confronto europeo. Frasi, cifre e
// barre sono già nell'HTML (scripts/build-leads.ts da src/site/debt-model.ts).

const DEB_PATH = "/debito-pubblico";
const FIRST_DEBT = must(debt.stock[0], "primo anno dello stock");
const LATEST_INTEREST = must(debt.interest.at(-1), "ultimo anno degli interessi");
const LATEST_STATE_INTEREST = must(stateAccount.series.filter(row => row.actual.interestSpending > 0).at(-1), "ultimo anno degli interessi autorizzati");
const HOLDER_KEYS = ["centralBank", "otherBanks", "otherFinancial", "householdsOther", "nonFinancialCorp", "restOfWorld"] as const;
const LATEST_HOLDERS = must(debt.holders.at(-1), "ultimo anno dei detentori");

// «137,1%» come lo scrive il sito.
function percent(value: number): string {
  return `${num(value, 1)}%`;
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

// I nomi delle righe di un elenco di barre, nell'ordine della pagina.
async function rowNames(list: Locator): Promise<readonly string[]> {
  return list.locator(".bar-row-name").evaluateAll(names => names.map(name => name.textContent.trim()));
}

check(run, "DEB-01", "l'h1 è «Quanto debito abbiamo e chi lo possiede?»", async ({ open }) => {
  const page = await open(DEB_PATH);
  assert.equal((await firstScreen(page)).h1, "Quanto debito abbiamo e chi lo possiede?");
});

check(run, "DEB-02", "la prima frase dice l'importo e la quota sul PIL dell'ultimo anno, come pubblicati", async ({ open }) => {
  const page = await open(DEB_PATH);
  const expected = `A fine ${LATEST_DEBT.year} il debito pubblico italiano vale ${billions(LATEST_DEBT.euro)}, il ${percent(LATEST_DEBT.gdpShare)} del PIL.`;
  assert.equal(await textOf(page.locator("#debito-intro-answer")), expected);
});

check(run, "DEB-03", "subito dopo la frase il PIL è spiegato fra parentesi («prodotto interno lordo»)", async ({ open }) => {
  const page = await open(DEB_PATH);
  assert.match(await textOf(page.locator("#debito .home-source")), /PIL \(prodotto interno lordo\)/);
});

check(run, "DEB-04", "a 390 px il primo schermo ha h1 e frase, e prima della frase nessun comando", async ({ open }) => {
  const page = await open(DEB_PATH, { width: 390, height: HEIGHTS[390] });
  const screen = await firstScreen(page);
  assert.equal(screen.h1, "Quanto debito abbiamo e chi lo possiede?");
  const sentence = must(await page.locator("#debito-intro-answer").boundingBox(), "la frase");
  assert.ok(sentence.y + sentence.height <= FIRST_SCREEN.height, "la frase sta nel primo schermo");
  const controlsBefore = await page.evaluate(() => {
    const sentenceNode = document.getElementById("debito-intro-answer");
    if (!sentenceNode) return -1;
    return [...document.querySelectorAll("main button, main select, main input")].filter(
      control => control.compareDocumentPosition(sentenceNode) & Node.DOCUMENT_POSITION_FOLLOWING
    ).length;
  });
  assert.equal(controlsBefore, 0, "nessun comando prima della frase");
});

check(
  run,
  "DEB-05",
  "in ordine: le quattro domande, «Altre domande sul debito» chiuso, il confronto europeo, poi le altre domande del gruppo",
  async ({ open }) => {
    const page = await open(DEB_PATH, { width: 1280, height: HEIGHTS[1280] });
    const order = [
      "#quanto-debito",
      "#sempre-cosi",
      "#chi-lo-detiene",
      "#interessi",
      "#debt-more",
      "#confronto-europeo",
      ".related-questions",
      ".next-chapter"
    ];
    const tops = await Promise.all(order.map(async selector => must(await page.locator(selector).first().boundingBox(), selector).y));
    assert.deepEqual(
      tops,
      [...tops].sort((left, right) => left - right),
      `in ordine: ${order.join(", ")}`
    );
    const questions = await page.locator("main :is(#quanto-debito, .thread-step) > h2").evaluateAll(list => list.map(node => node.textContent.trim()));
    assert.deepEqual(questions, ["Quanto debito abbiamo?", "È sempre stato così?", "Chi detiene il debito?", "Quanto costano gli interessi?"]);
    const steps = await page.locator("main .thread-question").evaluateAll(list => list.map(node => node.textContent.trim()));
    assert.deepEqual(steps, ["Domanda 1 di 4", "Domanda 2 di 4", "Domanda 3 di 4", "Domanda 4 di 4"]);
    const more = page.locator("#debt-more");
    assert.equal(await more.evaluate(details => details instanceof HTMLDetailsElement && details.open), false, "«Altre domande sul debito» parte chiuso");
    assert.equal(await textOf(more.locator("> summary")), "Altre domande sul debito");
    assert.equal(await page.locator("main .analysis-card-dark").count(), 1, "una scheda scura sola");
  }
);

check(run, "DEB-06", "domanda 1: lo stock in euro, poi Italia e UE-27 in % del PIL sulla stessa scala, dello stesso anno", async ({ open }) => {
  const page = await open(DEB_PATH, { width: 1280, height: HEIGHTS[1280] });
  const card = page.locator("#quanto-debito");
  assert.equal(await textOf(card.locator('[data-lead="debt-stock-value"]')), billions(LATEST_DEBT.euro));
  assert.equal(await textOf(card.locator('[data-lead="debt-stock-label"]')), `Debito pubblico a fine ${LATEST_DEBT.year}`);
  assert.deepEqual(await rowNames(card.locator(".answer-bars")), ["Italia", "UE-27"]);
  assert.equal(await textOf(card.locator('[data-lead="debt-ratio-1-value"]')), percent(LATEST_DEBT.gdpShare));
  assert.match(await textOf(card.locator('[data-lead="debt-ratio-title"]')), new RegExp(`${LATEST_DEBT.year}$`), "il confronto è dell'anno dello stock");
  const widths = await card.locator(".bar-row-bar").evaluateAll(bars => bars.map(bar => bar.getBoundingClientRect().width));
  const track = must(await card.locator(".bar-row-track").first().boundingBox(), "la riga").width;
  assert.ok(Math.abs(Math.max(...widths) - track) <= 1, "la barra più lunga riempie la riga: la stessa scala per le due");
});

check(run, "DEB-07", "domanda 2: la scheda scura dice primo e ultimo anno e il salto più grande della quota, e disegna due grafici", async ({ open }) => {
  const page = await open(DEB_PATH, { width: 1280, height: HEIGHTS[1280] });
  const card = page.locator("#sempre-cosi .analysis-card-dark");
  const sentence = await textOf(card.locator('[data-lead="debt-history-answer"]'));
  assert.ok(sentence.includes(billions(FIRST_DEBT.euro)) && sentence.includes(billions(LATEST_DEBT.euro)), sentence);
  assert.ok(sentence.includes(percent(FIRST_DEBT.gdpShare)) && sentence.includes(percent(LATEST_DEBT.gdpShare)), sentence);
  const steps = debt.stock.slice(1).map((row, at) => ({ year: row.year, change: row.gdpShare - must(debt.stock[at], "anno prima").gdpShare }));
  const largest = steps.reduce((best, step) => (Math.abs(step.change) > Math.abs(best.change) ? step : best));
  assert.ok(sentence.includes(`nel ${largest.year}:`), `il salto più grande è del ${largest.year}: ${sentence}`);
  for (const id of ["#debt-history-euro", "#debt-history-ratio"]) assert.ok((await card.locator(`${id} :is(svg, canvas)`).count()) > 0, `${id} disegnato`);
});

check(run, "DEB-10", "domanda 2: la tabella dei valori di ogni grafico ha tutti gli anni dello snapshot, con gli stessi valori", async ({ open }) => {
  const page = await open(DEB_PATH, { width: 1280, height: HEIGHTS[1280] });
  const panel = page.locator("#debt-history-ratio").locator("xpath=..");
  await panel.locator("> details > summary").click();
  await settle(page);
  const rows = await panel.locator("table tbody tr").evaluateAll(list => list.map(row => row.textContent.replace(/\s+/g, " ").trim()));
  assert.equal(rows.length, debt.stock.length, "un anno per riga");
  for (const row of debt.stock)
    assert.ok(
      rows.some(line => line.includes(String(row.year)) && line.includes(num(row.gdpShare, 1))),
      `${row.year} con ${num(row.gdpShare, 1)}`
    );
});

check(run, "DEB-12", "domanda 3: sei gruppi dal più grande, quota e importo per riga; una riga aperta dice chi ci sta dentro", async ({ open }) => {
  const page = await open(DEB_PATH, { width: 1280, height: HEIGHTS[1280] });
  const card = page.locator("#chi-lo-detiene");
  const total = HOLDER_KEYS.reduce((sum, key) => sum + LATEST_HOLDERS[key], 0);
  const sorted = [...HOLDER_KEYS].sort((left, right) => LATEST_HOLDERS[right] - LATEST_HOLDERS[left]);
  const top = must(sorted[0], "gruppo più grande");
  assert.equal(await textOf(card.locator('[data-lead="debt-holders-value"]')), billions(LATEST_HOLDERS[top]));
  const figures = await card.locator(".bar-row-figure").evaluateAll(list => list.map(node => node.textContent.trim()));
  assert.equal(figures.length, 6);
  sorted.forEach((key, at) => {
    assert.equal(figures[at], `${percent((LATEST_HOLDERS[key] / total) * 100)} · ${billions(LATEST_HOLDERS[key])}`, key);
  });
  const row = card.locator("details.bar-row-more").first();
  await row.locator("> summary").click();
  assert.equal(await row.evaluate(details => details instanceof HTMLDetailsElement && details.open), true, "la riga si apre");
  assert.ok((await textOf(row.locator(".bar-row-official"))).length > 20, "la riga aperta dice chi ci sta dentro");
});

check(run, "DEB-13", "domanda 4: gli interessi di tutta la PA (Eurostat) e, separati, quelli autorizzati dallo Stato, mai sottratti", async ({ open }) => {
  const page = await open(DEB_PATH, { width: 1280, height: HEIGHTS[1280] });
  const card = page.locator("#interessi");
  assert.equal(await textOf(card.locator('[data-lead="debt-interest-value"]')), billions(LATEST_INTEREST.euro));
  const note = await textOf(card.locator('[data-lead="debt-interest-state"]'));
  assert.ok(note.includes(billions(LATEST_STATE_INTEREST.actual.interestSpending)), note);
  assert.match(note, /non un pagamento/);
  assert.match(note, /non si sottraggono/);
  for (const id of ["#debt-interest-pa", "#debt-interest-state"]) assert.ok((await card.locator(`${id} :is(svg, canvas)`).count()) > 0, `${id} disegnato`);
  const difference = billions(LATEST_STATE_INTEREST.actual.interestSpending - LATEST_INTEREST.euro);
  assert.ok(!(await pageText(page)).includes(difference), `nessuna differenza fra le due cifre (${difference})`);
});

check(run, "DEB-14", "aperto «Altre domande sul debito»: la forma dalla più grande, la durata in ordine di durata", async ({ open }) => {
  const page = await open(DEB_PATH, { width: 1280, height: HEIGHTS[1280] });
  await page.locator("#debt-more > summary").click();
  await settle(page);
  assert.match(await textOf(page.locator("#debt-instruments h3")), /^In che forma è il debito\?/);
  assert.match(await textOf(page.locator("#debt-maturity h3")), /^Con quale durata è emesso il debito\?/);
  assert.equal(await page.locator("#debt-instruments .bar-row").count(), 3);
  assert.deepEqual(await rowNames(page.locator("#debt-maturity")), ["Fino a 1 anno", "1-5 anni", "5-10 anni", "10-30 anni", "Oltre 30 anni"]);
});

check(run, "DEB-15", "tutte le cifre sono come pubblicate: nessun «Come pubblicato / Rivalutato a oggi» sulla pagina", async ({ open }) => {
  const page = await open(DEB_PATH);
  assert.equal(await page.locator("main #value-mode-switch, main [data-value-mode]").count(), 0);
});

check(run, "DEB-17", "un link della pagina di prima (?scene=holders&anno=2021&voce=…) porta alla domanda dei detentori", async ({ open }) => {
  const page = await open(`${DEB_PATH}?scene=holders&anno=2021&voce=householdsOther`, { width: 1280, height: HEIGHTS[1280] });
  await settle(page);
  const url = new URL(page.url());
  assert.equal(url.search, "", "i parametri di prima si tolgono");
  assert.equal(url.hash, "#chi-lo-detiene");
  const top = await page.locator("#chi-lo-detiene").evaluate(element => element.getBoundingClientRect().top);
  assert.ok(top >= 0 && top < 200, `la domanda è in cima allo schermo (${String(top)} px)`);
});

check(run, "DEB-17", "?scene=maturity apre «Altre domande sul debito» e porta alla durata", async ({ open }) => {
  const page = await open(`${DEB_PATH}?scene=maturity`, { width: 1280, height: HEIGHTS[1280] });
  await settle(page);
  assert.equal(
    await page.locator("#debt-more").evaluate(details => details instanceof HTMLDetailsElement && details.open),
    true,
    "«Altre domande sul debito» si apre"
  );
  const top = await page.locator("#debt-maturity").evaluate(element => element.getBoundingClientRect().top);
  assert.ok(top >= 0 && top < 200, `la durata è in cima allo schermo (${String(top)} px)`);
});

check(run, "DEB-19", "su una pagina appena aperta premere EN non porta parametri e lascia la pagina inglese in cima", async ({ open }) => {
  const page = await open(DEB_PATH);
  await page.locator('.lang-toggle a[hreflang="en"]').click();
  await page.waitForURL(url => url.pathname === "/en/debito-pubblico");
  await waitForData(page);
  const url = new URL(page.url());
  assert.equal(url.search, "", "nessun parametro nell'indirizzo");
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

check(run, "DEB-23", "la prima frase apre con l'importo e la quota sul PIL, mai con un rapporto o una differenza", async ({ open }) => {
  const page = await open(DEB_PATH);
  const sentence = await textOf(page.locator("#debito-intro-answer"));
  assert.match(sentence, /^A fine \d{4} il debito pubblico italiano vale [\d.]+,\d\smld\s€, il [\d.]+,\d% del PIL\.$/);
  assert.doesNotMatch(sentence, /punti|sotto il|\+\d/);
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
